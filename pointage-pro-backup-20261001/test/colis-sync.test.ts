import { describe, it, expect } from 'vitest';
import { mergeSessionData } from '../services/utils/merge';
import { ColisGroupLine } from '../types';

/**
 * Tests for colis synchronization across devices.
 *
 * BUG: When device A modifies colis for a session, the SSE broadcast reaches
 * device B, but device B's stale local colis overrides the remote update.
 *
 * Root cause: mergeSessionData uses `{ ...(remote.colis || {}), ...(local.colis || {}) }`
 * which means local colis fully overrides remote colis for ALL keys.
 *
 * Fix: Deep-merge colis by key — remote takes priority for keys it has,
 * local-only keys are preserved.
 */
describe('mergeSessionData - colis synchronization across devices', () => {
  const makeColis = (qtyPerColis: number, nbColis: number, palette: string = ''): ColisGroupLine[] => [
    { qtyPerColis, nbColis, palette }
  ];

  it('should propagate remote colis updates for existing keys (not overridden by stale local)', () => {
    const localColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-1'), // stale local
    };
    const remoteColis = {
      'CAB-001-001': makeColis(10, 5, 'PAL-2'), // remote update — nbColis changed from 2 to 5
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: localColis };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: remoteColis };
    const result = mergeSessionData(local, remote);
    // Remote should win for this key
    expect(result.colis['CAB-001-001']).toEqual(makeColis(10, 5, 'PAL-2'));
  });

  it('should preserve local colis for keys not present in remote', () => {
    const localColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-1'),
      'CAB-002-002': makeColis(5, 1, 'PAL-3'),
    };
    const remoteColis = {
      'CAB-001-001': makeColis(10, 5, 'PAL-2'), // remote update
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: localColis };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: remoteColis };
    const result = mergeSessionData(local, remote);
    // Remote wins for CAB-001-001
    expect(result.colis['CAB-001-001']).toEqual(makeColis(10, 5, 'PAL-2'));
    // Local preserved for CAB-002-002
    expect(result.colis['CAB-002-002']).toEqual(makeColis(5, 1, 'PAL-3'));
  });

  it('should add new colis keys from remote', () => {
    const localColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-1'),
    };
    const remoteColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-1'),
      'CAB-001-002': makeColis(5, 1, 'PAL-2'), // new key from remote
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: localColis };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: remoteColis };
    const result = mergeSessionData(local, remote);
    expect(result.colis['CAB-001-001']).toEqual(makeColis(10, 2, 'PAL-1'));
    expect(result.colis['CAB-001-002']).toEqual(makeColis(5, 1, 'PAL-2'));
  });

  it('should handle empty remote colis (local preserved)', () => {
    const localColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-1'),
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: localColis };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: {} };
    const result = mergeSessionData(local, remote);
    expect(result.colis['CAB-001-001']).toEqual(makeColis(10, 2, 'PAL-1'));
  });

  it('should handle null local colis (remote preserved)', () => {
    const remoteColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-1'),
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: null };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: remoteColis };
    const result = mergeSessionData(local, remote);
    expect(result.colis['CAB-001-001']).toEqual(makeColis(10, 2, 'PAL-1'));
  });

  it('should handle both null colis', () => {
    const local: any = { scannedItems: [], invoiceItems: [], colis: null };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: undefined };
    const result = mergeSessionData(local, remote);
    expect(result.colis).toEqual({});
  });

   it('should handle undefined colis on both sides', () => {
    const local: any = { scannedItems: [], invoiceItems: [] };
    const remote: any = { scannedItems: [], invoiceItems: [] };
    const result = mergeSessionData(local, remote);
    expect(result.colis).toEqual({});
  });

  it('should propagate palette assignment via SSE', () => {
    // Simulate: device A assigns palette to a row, device B receives SSE
    const localColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-OLD'), // device B hasn't seen the change yet
    };
    const remoteColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-NEW'), // device A assigned new palette
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: localColis };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: remoteColis };
    const result = mergeSessionData(local, remote);
    // Device B should see the new palette
    expect(result.colis['CAB-001-001'][0].palette).toBe('PAL-NEW');
  });

  it('should propagate colis quantity update via SSE', () => {
    // Simulate: device A changes quantity per package, device B receives SSE
    const localColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-1'), // device B stale: qtyPerColis=10
    };
    const remoteColis = {
      'CAB-001-001': makeColis(15, 2, 'PAL-1'), // device A updated: qtyPerColis=15
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: localColis };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: remoteColis };
    const result = mergeSessionData(local, remote);
    // Device B should see the updated quantity
    expect(result.colis['CAB-001-001'][0].qtyPerColis).toBe(15);
  });

  it('should not let stale local colis override remote after SSE', () => {
    // Simulate race: device B edits colis locally (stale), device A pushes SSE
    const localColis = {
      'CAB-001-001': makeColis(20, 3, 'PAL-STALE'), // device B's stale local edit
    };
    const remoteColis = {
      'CAB-001-001': makeColis(10, 5, 'PAL-2'), // device A's committed remote value
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: localColis };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: remoteColis };
    const result = mergeSessionData(local, remote);
    // Remote wins — device B sees device A's committed value
    expect(result.colis['CAB-001-001']).toEqual(makeColis(10, 5, 'PAL-2'));
  });

  it('should handle multiple colis groups independently', () => {
    const localColis = {
      'CAB-001-001': makeColis(10, 2, 'PAL-1'),
      'CAB-002-001': makeColis(5, 1, 'PAL-3'),
    };
    const remoteColis = {
      'CAB-001-001': makeColis(15, 2, 'PAL-1'), // remote updated qtyPerColis
      'CAB-002-001': makeColis(5, 1, 'PAL-3'), // same — no change
    };
    const local: any = { scannedItems: [], invoiceItems: [], colis: localColis };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: remoteColis };
    const result = mergeSessionData(local, remote);
    expect(result.colis['CAB-001-001'][0].qtyPerColis).toBe(15); // remote wins
    expect(result.colis['CAB-002-001'][0].qtyPerColis).toBe(5); // unchanged
  });
});
