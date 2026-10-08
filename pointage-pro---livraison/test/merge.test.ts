import { describe, it, expect } from 'vitest';
import { mergeSessionData, mergeById } from '../services/utils/merge';
import { ScannedItem, InvoiceItem, PaletteState } from '../types';

/**
 * Tests for mergeSessionData - normal merge behavior
 * Note: BUG 2 tests (crash on undefined fields) are in sync.test.ts
 */
describe('mergeSessionData - normal merge behavior', () => {
  const localScans: ScannedItem[] = [
    { id: 'S1', originalBarcode: 'BC1', cableCode: 'C1', orderNumber: 'O1', quantity: 5, paletteId: 'P1', timestamp: new Date() },
  ];
  const localInvoices: InvoiceItem[] = [
    { id: 'INV1', cableCode: 'C1', orderNumber: 'O1', expectedQuantity: 10 },
  ];
  const remoteScans: ScannedItem[] = [
    { id: 'S2', originalBarcode: 'BC2', cableCode: 'C2', orderNumber: 'O2', quantity: 3, paletteId: 'P1', timestamp: new Date() },
  ];
  const remoteInvoices: InvoiceItem[] = [
    { id: 'INV2', cableCode: 'C2', orderNumber: 'O2', expectedQuantity: 8 },
  ];

  it('should merge scannedItems from local and remote (union)', () => {
    const local: any = { scannedItems: localScans, invoiceItems: localInvoices, colis: {} };
    const remote: any = { scannedItems: remoteScans, invoiceItems: remoteInvoices, colis: {} };
    const result = mergeSessionData(local, remote);
    expect(result.scannedItems).toHaveLength(2);
    expect(result.scannedItems.map((s: ScannedItem) => s.id)).toEqual(expect.arrayContaining(['S1', 'S2']));
  });

  it('should merge invoiceItems from local and remote (union)', () => {
    const local: any = { scannedItems: localScans, invoiceItems: localInvoices, colis: {} };
    const remote: any = { scannedItems: remoteScans, invoiceItems: remoteInvoices, colis: {} };
    const result = mergeSessionData(local, remote);
    expect(result.invoiceItems).toHaveLength(2);
    expect(result.invoiceItems.map((i: InvoiceItem) => i.id)).toEqual(expect.arrayContaining(['INV1', 'INV2']));
  });

  it('should merge colis (remote first, then local overrides)', () => {
    const local: any = { scannedItems: [], invoiceItems: [], colis: { a: [{ qtyPerColis: 1, nbColis: 2 }] } };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: { b: [{ qtyPerColis: 3, nbColis: 4 }] } };
    const result = mergeSessionData(local, remote);
    expect(result.colis).toHaveProperty('a');
    expect(result.colis).toHaveProperty('b');
  });

  it('should apply prune scan IDs correctly', () => {
    const local: any = { scannedItems: localScans, invoiceItems: localInvoices, colis: {} };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: {}, _pruneScanIds: ['S1'] };
    const result = mergeSessionData(local, remote);
    expect(result.scannedItems).toHaveLength(0);
  });

  it('should apply prune invoice IDs correctly', () => {
    const local: any = { scannedItems: localScans, invoiceItems: localInvoices, colis: {} };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: {}, _pruneInvoiceIds: ['INV1'] };
    const result = mergeSessionData(local, remote);
    expect(result.invoiceItems).toHaveLength(0);
  });

  it('should handle remote having no scannedItems', () => {
    const local: any = { scannedItems: localScans, invoiceItems: localInvoices, colis: {} };
    const remote: any = { invoiceItems: [] };
    const result = mergeSessionData(local, remote);
    expect(result.scannedItems).toHaveLength(1);
    expect(result.scannedItems[0].id).toBe('S1');
  });

  it('should handle remote having no invoiceItems', () => {
    const local: any = { scannedItems: localScans, invoiceItems: localInvoices, colis: {} };
    const remote: any = { scannedItems: [] };
    const result = mergeSessionData(local, remote);
    expect(result.invoiceItems).toHaveLength(1);
    expect(result.invoiceItems[0].id).toBe('INV1');
  });

  it('should not duplicate items with same id (remote wins - Option b)', () => {
    const dupScan: ScannedItem = { id: 'S1', originalBarcode: 'BC-DUP', cableCode: 'C1', orderNumber: 'O1', quantity: 99, paletteId: 'P1', timestamp: new Date() };
    const local: any = { scannedItems: [dupScan], invoiceItems: [], colis: {} };
    const remote: any = { scannedItems: localScans, invoiceItems: [], colis: {} };
    const result = mergeSessionData(local, remote);
    expect(result.scannedItems).toHaveLength(1);
    expect(result.scannedItems[0].id).toBe('S1');
    // Remote wins: originalBarcode should be 'BC1' (from remote)
    expect(result.scannedItems[0].originalBarcode).toBe('BC1');
  });
});

describe('mergeById', () => {
  it('should merge arrays by id, remote takes priority', () => {
    const local = [{ id: 'A', name: 'local' }, { id: 'B', name: 'local' }];
    const remote = [{ id: 'B', name: 'remote' }, { id: 'C', name: 'remote' }];
    const result = mergeById(local, remote as any);
    expect(result).toHaveLength(3);
    const ids = result.map(x => x.id);
    expect(ids).toEqual(expect.arrayContaining(['A', 'B', 'C']));
    const bItem = result.find(x => x.id === 'B');
    expect(bItem.name).toBe('remote');
  });

  it('should return local if remote is empty', () => {
    const local = [{ id: 'A', name: 'local' }];
    const result = mergeById(local, []);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('local');
  });

  it('should return local if remote is undefined', () => {
    const local = [{ id: 'A', name: 'local' }];
    const result = mergeById(local, undefined);
    expect(result).toHaveLength(1);
  });
});

describe('mergeSessionData - paletteStates merge', () => {
  it('should merge paletteStates with remote priority per-palette-key', () => {
    const local: any = { scannedItems: [], invoiceItems: [], colis: {}, paletteStates: { 'PAL-001': 'EN_COURS' as PaletteState } };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: {}, paletteStates: { 'PAL-001': 'CLOTUREE' as PaletteState } };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({ 'PAL-001': 'CLOTUREE' });
  });

  it('should merge paletteStates preserving local-only keys', () => {
    const local: any = { scannedItems: [], invoiceItems: [], colis: {}, paletteStates: { 'PAL-001': 'EN_COURS' as PaletteState, 'PAL-002': 'CLOTUREE' as PaletteState } };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: {}, paletteStates: { 'PAL-003': 'NON_SCANNE' as PaletteState } };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({
      'PAL-001': 'EN_COURS',
      'PAL-002': 'CLOTUREE',
      'PAL-003': 'NON_SCANNE',
    });
  });

  it('should handle missing paletteStates on local', () => {
    const local: any = { scannedItems: [], invoiceItems: [], colis: {} };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: {}, paletteStates: { 'PAL-001': 'CLOTUREE' as PaletteState } };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({ 'PAL-001': 'CLOTUREE' });
  });

  it('should handle missing paletteStates on remote', () => {
    const local: any = { scannedItems: [], invoiceItems: [], colis: {}, paletteStates: { 'PAL-001': 'EN_COURS' as PaletteState } };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: {} };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({ 'PAL-001': 'EN_COURS' });
  });

  it('should handle undefined paletteStates on both sides', () => {
    const local: any = { scannedItems: [], invoiceItems: [], colis: {} };
    const remote: any = { scannedItems: [], invoiceItems: [], colis: {} };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({});
  });
});
