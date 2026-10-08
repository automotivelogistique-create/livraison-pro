import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const DATA_FILE = path.resolve('server-data/state.json');
const PORT = 3025;

/**
 * Tests for BUG 7: Line deletion not persisting after refresh.
 * Verifies that when a session is pushed with _pruneInvoiceIds or _pruneScanIds,
 * the server correctly removes those items from the stored session.
 * Also verifies server-side defense-in-depth (prevent re-adding pruned items).
 */
describe('Server tests - BUG 7: Line deletion persistence', () => {
  let serverProcess: any;
  let originalState: string | null = null;

  function waitForServer(maxMs = 10000): Promise<void> {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const tryConnect = () => {
        const req = http.get('http://localhost:' + PORT + '/api/health', (res) => {
          res.resume();
          resolve();
        });
        req.on('error', () => {
          if (Date.now() - start > maxMs) reject(new Error('Server did not start in time'));
          else setTimeout(tryConnect, 200);
        });
        req.setTimeout(1000, () => {
          req.destroy();
          if (Date.now() - start > maxMs) reject(new Error('Server did not start in time'));
          else setTimeout(tryConnect, 200);
        });
      };
      tryConnect();
    });
  }

  function postSyncRequest(body: string): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const payload = Buffer.from(body);
      const req = http.request(
        'http://localhost:' + PORT + '/api/sync',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': payload.length.toString() },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => resolve({ status: res.statusCode || 0, body: data }));
        }
      );
      req.on('error', reject);
      req.setTimeout(10000, () => { req.destroy(); reject(new Error('request timeout')); });
      req.write(payload);
      req.end();
    });
  }

  function getSyncRequest(): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const req = http.get('http://localhost:' + PORT + '/api/sync', (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => resolve({ status: res.statusCode || 0, body: data }));
      });
      req.on('error', reject);
      req.setTimeout(10000, () => { req.destroy(); reject(new Error('request timeout')); });
    });
  }

  beforeAll(async () => {
    if (fs.existsSync(DATA_FILE)) originalState = fs.readFileSync(DATA_FILE, 'utf8');

    // Reset state for clean test
    const initialState = {
      sessions: [],
      articles: [],
      clients: [],
      expediteurs: [],
      updatedAt: Date.now(),
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initialState, null, 2));

    // Start server with PostgreSQL disabled (file mode only)
    serverProcess = spawn('node', ['server.cjs'], {
      cwd: process.cwd(),
      env: { ...process.env, PGPORT: '9999', PGDATABASE: 'db', PGUSER: 'invalid', PGPASSWORD: 'invalid' },
      stdio: 'pipe',
    });

    await waitForServer();
  });

  afterAll(async () => {
    if (originalState !== null) fs.writeFileSync(DATA_FILE, originalState);
    else fs.unlinkSync(DATA_FILE);
    if (serverProcess) {
      serverProcess.kill();
      await new Promise((r) => serverProcess.on('exit', r));
    }
  });

  it('should persist invoice item deletion with _pruneInvoiceIds (BUG 7)', async () => {
    // Step 1: Push a session with invoice items
    const session = {
      id: 'SES-DEL-TEST-1',
      client: 'Test Client',
      date: '2026-01-01',
      invoiceItems: [
        { id: 'INV-TO-KEEP', cableCode: 'C1', orderNumber: 'O1', expectedQuantity: 10 },
        { id: 'INV-TO-DELETE', cableCode: 'C1', orderNumber: 'O1', expectedQuantity: 5 },
      ],
      scannedItems: [],
      colis: {},
      closed: false,
    };

    const pushResult = await postSyncRequest(
      JSON.stringify({ type: 'session', payload: session })
    );
    expect(pushResult.status).toBe(200);

    // Step 2: Push the same session with the deleted item removed from invoiceItems
    // AND _pruneInvoiceIds to signal the deletion
    const sessionUpdated = {
      ...session,
      invoiceItems: [{ id: 'INV-TO-KEEP', cableCode: 'C1', orderNumber: 'O1', expectedQuantity: 10 }],
      _pruneInvoiceIds: ['INV-TO-DELETE'],
    };

    const updateResult = await postSyncRequest(
      JSON.stringify({ type: 'session', payload: sessionUpdated })
    );
    expect(updateResult.status).toBe(200);

    // Step 3: Pull state and verify the deleted item is NOT present
    const pullResult = await getSyncRequest();
    expect(pullResult.status).toBe(200);
    const state = JSON.parse(pullResult.body);
    const storedSession = state.sessions.find((s: any) => s.id === 'SES-DEL-TEST-1');
    expect(storedSession).toBeDefined();

    // BUG: Without prune handling, INV-TO-DELETE reappears because the server
    // merges stored items (which still have it) with payload items (which don't).
    // The server starts from stored data, and without _pruneInvoiceIds, the
    // stored item is never removed from the merge map.
    const invoiceIds = storedSession.invoiceItems.map((i: any) => i.id);
    expect(invoiceIds).toContain('INV-TO-KEEP');
    expect(invoiceIds).not.toContain('INV-TO-DELETE');
  }, 30000);

  it('should persist scan deletion with _pruneScanIds (BUG 7 - scan variant)', async () => {
    const session = {
      id: 'SES-DEL-TEST-2',
      client: 'Test Client 2',
      date: '2026-01-01',
      invoiceItems: [],
      scannedItems: [
        { id: 'SCAN-TO-KEEP', originalBarcode: 'BC1', cableCode: 'C1', orderNumber: 'O1', quantity: 3, paletteId: 'P1', timestamp: new Date() },
        { id: 'SCAN-TO-DELETE', originalBarcode: 'BC2', cableCode: 'C1', orderNumber: 'O1', quantity: 2, paletteId: 'P1', timestamp: new Date() },
      ],
      colis: {},
      closed: false,
    };

    await postSyncRequest(JSON.stringify({ type: 'session', payload: session }));

    const sessionUpdated = {
      ...session,
      scannedItems: [{ id: 'SCAN-TO-KEEP', originalBarcode: 'BC1', cableCode: 'C1', orderNumber: 'O1', quantity: 3, paletteId: 'P1', timestamp: new Date() }],
      _pruneScanIds: ['SCAN-TO-DELETE'],
    };

    const updateResult = await postSyncRequest(
      JSON.stringify({ type: 'session', payload: sessionUpdated })
    );
    expect(updateResult.status).toBe(200);

    const pullResult = await getSyncRequest();
    const state = JSON.parse(pullResult.body);
    const storedSession = state.sessions.find((s: any) => s.id === 'SES-DEL-TEST-2');
    expect(storedSession).toBeDefined();

    const scanIds = storedSession.scannedItems.map((s: any) => s.id);
    expect(scanIds).toContain('SCAN-TO-KEEP');
    expect(scanIds).not.toContain('SCAN-TO-DELETE');
  }, 30000);

  it('should not re-add pruned items from stored data even without prune info (defense-in-depth)', async () => {
    // First, push a session with invoice items
    const session = {
      id: 'SES-DEL-TEST-3',
      client: 'Test Client 3',
      date: '2026-01-01',
      invoiceItems: [
        { id: 'KEEP-1', cableCode: 'C1', orderNumber: 'O1', expectedQuantity: 10 },
        { id: 'PRUNED-1', cableCode: 'C2', orderNumber: 'O2', expectedQuantity: 5 },
      ],
      scannedItems: [],
      colis: {},
      closed: false,
    };

    await postSyncRequest(JSON.stringify({ type: 'session', payload: session }));

    // Now push with pruned item removed AND prune info
    const sessionPruned = {
      ...session,
      invoiceItems: [{ id: 'KEEP-1', cableCode: 'C1', orderNumber: 'O1', expectedQuantity: 10 }],
      _pruneInvoiceIds: ['PRUNED-1'],
    };

    await postSyncRequest(JSON.stringify({ type: 'session', payload: sessionPruned }));

    // Verify it's gone
    let pullResult = await getSyncRequest();
    let state = JSON.parse(pullResult.body);
    let stored = state.sessions.find((s: any) => s.id === 'SES-DEL-TEST-3');
    expect(stored.invoiceItems.map((i: any) => i.id)).not.toContain('PRUNED-1');

    // Now push the same session again WITHOUT prune info but with invoiceItems
    // that do NOT include PRUNED-1. The server should NOT re-add PRUNED-1
    // from the previously stored data (defense-in-depth fix).
    const sessionRePush = {
      ...sessionPruned,
      invoiceItems: [{ id: 'KEEP-1', cableCode: 'C1', orderNumber: 'O1', expectedQuantity: 10 }],
      // No _pruneInvoiceIds this time
    };

    const rePushResult = await postSyncRequest(JSON.stringify({ type: 'session', payload: sessionRePush }));
    expect(rePushResult.status).toBe(200);

    // Pull again and verify PRUNED-1 is still NOT present
    pullResult = await getSyncRequest();
    state = JSON.parse(pullResult.body);
    stored = state.sessions.find((s: any) => s.id === 'SES-DEL-TEST-3');
    const invoiceIds = stored.invoiceItems.map((i: any) => i.id);
    expect(invoiceIds).toContain('KEEP-1');
    expect(invoiceIds).not.toContain('PRUNED-1');
  }, 30000);
});
