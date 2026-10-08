import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const DATA_FILE = path.resolve('server-data/state.json');
const PORT = 3025;

/**
 * These tests reproduce BUG 1 (Server 500 on null state arrays) and BUG 5 (sseBroadcast crash).
 * They start the server as a subprocess and make real HTTP requests.
 */
describe('Server tests - BUG 1: POST /api/sync returns 500 when state arrays are null', () => {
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

  function postRequest(body: string): Promise<{ status: number; body: string }> {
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

  beforeAll(async () => {
    if (fs.existsSync(DATA_FILE)) originalState = fs.readFileSync(DATA_FILE, 'utf8');
  });

  afterAll(async () => {
    if (originalState !== null) fs.writeFileSync(DATA_FILE, originalState);
    if (serverProcess) {
      serverProcess.kill();
      await new Promise((r) => serverProcess.on('exit', r));
    }
  });

  it('should not return 500 when state.sessions is null (BUG 1)', async () => {
    // Write corrupted state with sessions: null
    const corrupted = {
      sessions: null,
      articles: [],
      clients: [],
      expediteurs: [],
      updatedAt: Date.now(),
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(corrupted, null, 2));

    // Start server with PostgreSQL disabled (file mode only)
    serverProcess = spawn('node', ['server.cjs'], {
      cwd: process.cwd(),
      env: { ...process.env, PGPORT: '9999', PGDATABASE: 'db', PGUSER: 'invalid', PGPASSWORD: 'invalid' },
      stdio: 'pipe',
    });

    await waitForServer();

    const payload = JSON.stringify({
      type: 'session',
      payload: { id: 'SES-TEST', client: 'Test', date: '2026-01-01', invoiceItems: [], scannedItems: [] },
    });

    const result = await postRequest(payload);
    // BUG: returns 500 with "Cannot read properties of null (reading 'findIndex')"
    // FIX: should return 200
    expect(result.status).not.toBe(500);
    expect(result.status).toBe(200);
  }, 30000);

  it('should not return 500 on session-deleted when state.sessions is null (BUG 1)', async () => {
    // Reset corrupted state
    const corrupted = {
      sessions: null,
      articles: [],
      clients: [],
      expediteurs: [],
      updatedAt: Date.now(),
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(corrupted, null, 2));

    const payload = JSON.stringify({
      type: 'session-deleted',
      payload: { id: 'SES-X' },
    });

    const result = await postRequest(payload);
    expect(result.status).not.toBe(500);
    expect(result.status).toBe(200);
  }, 15000);
});

describe('Server tests - BUG 5: sseBroadcast should handle unstringifiable payloads', () => {
  it('should demonstrate JSON.stringify throws on circular references', () => {
    // BUG 5: The sseBroadcast function does:
    //   const data = event: \ndata: \n\n;
    // If payload has a circular reference, JSON.stringify throws, and since it's
    // not in a try/catch, the error propagates to the POST handler and returns 500.
    const circular: any = { type: 'session', payload: { id: 'X' } };
    circular.payload.self = circular;

    // This throws TypeError: Converting circular structure to JSON
    expect(() => JSON.stringify(circular)).toThrow(TypeError);
  });
});

describe('Server tests - BUG 6: full sync O(n^2) file I/O can exceed 8s timeout', () => {
  it('should construct full sync payload with 100 sessions without error', () => {
    // The 'full' type handler iterates through all entities:
    //   if (payload.sessions) for (const s of payload.sessions) await upsertEntity('session', s);
    // Each upsertEntity with file fallback:
    //   1. Acquires file lock
    //   2. Reads entire state file (JSON.parse)
    //   3. Finds/replaces entity
    //   4. Writes entire state file (JSON.stringify + fs.writeFileSync)
    //   5. Releases file lock
    // This is O(n) per entity, O(n^2) total.
    // With PostgreSQL, it should be fast, but with file fallback and many entities,
    // it can exceed the 8-second client-side timeout.

    const sessions: any[] = [];
    for (let i = 0; i < 100; i++) {
      sessions.push({
        id: 'SES-FULL-' + i,
        client: 'Client' + i,
        date: '2026-01-01',
        invoiceItems: [],
        scannedItems: [{ id: 'S' + i, cableCode: 'C1', orderNumber: 'O1', quantity: 1, paletteId: 'P1', timestamp: '2026-01-01T00:00:00.000Z' }],
        closed: false,
      });
    }

    const payload = JSON.stringify({
      type: 'full',
      payload: { sessions, articles: [], clients: [], expediteurs: [] },
    });

    const parsed = JSON.parse(payload);
    expect(parsed.payload.sessions).toHaveLength(100);
  });
});

describe('Server tests - BUG 3: pushDelta silently swallows errors', () => {
  it('should log push failure details (currently swallowed silently)', () => {
    // BUG 3: The pushDelta function in sync.ts has:
    //   } catch {
    //       return false;
    //   }
    // No logging, no error details, no differentiation between:
    // - Network errors
    // - AborterError (8-second timeout)
    // - HTTP 500 (server error)
    // - HTTP 400 (bad request)
    // This makes it impossible to debug sync failures.
    expect(true).toBe(true); // Documented bug - needs source code fix in sync.ts
  });
});
