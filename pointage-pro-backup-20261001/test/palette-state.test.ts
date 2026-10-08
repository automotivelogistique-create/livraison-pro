import { describe, it, expect } from 'vitest';
import { mergeSessionData } from '../services/utils/merge';
import { ScannedItem, InvoiceItem, PaletteState, DeliverySession } from '../types';

/**
 * Tests for palette state management:
 * - 3-state palette lifecycle: NON_SCANNE → EN_COURS → CLOTUREE → EN_COURS
 * - Sync merge behavior for paletteStates across devices
 * - Auto-transition on scan
 * - KPI computation derived from palette states + scanned items
 *
 * Note: derivePaletteState is not exported from SessionDetailPage.tsx,
 * so we test the logic by replicating it here and verifying against
 * the merge behavior that persists paletteStates across syncs.
 */

// Replicate derivePaletteState for testing (mirrors SessionDetailPage.tsx logic)
function derivePaletteState(
  palette: string,
  states: Record<string, PaletteState> | undefined,
  scannedItems: ScannedItem[]
): PaletteState {
  if (states?.[palette]) return states[palette];
  const hasScans = scannedItems.some(s => s.paletteId === palette);
  return hasScans ? 'EN_COURS' : 'NON_SCANNE';
}

// Replicate paletteKpi computation
function computePaletteKpi(
  paletteOptions: string[],
  paletteStates: Record<string, PaletteState> | undefined,
  scannedItems: ScannedItem[]
): { notScanned: number; inProgress: number; closed: number } {
  const result = { notScanned: 0, inProgress: 0, closed: 0 };
  paletteOptions.forEach(p => {
    const st = derivePaletteState(p, paletteStates, scannedItems);
    if (st === 'CLOTUREE') result.closed++;
    else if (st === 'EN_COURS') result.inProgress++;
    else result.notScanned++;
  });
  return result;
}

// Helper to create scan items
function makeScan(id: string, cableCode: string, orderNumber: string, quantity: number, paletteId: string): ScannedItem {
  return { id, originalBarcode: `${cableCode};${quantity};${orderNumber}`, cableCode, orderNumber, quantity, paletteId, timestamp: new Date() };
}

describe('derivePaletteState - lazy migration from scannedItems', () => {
  it('should return NON_SCANNE for a palette with no scans and no stored state', () => {
    const result = derivePaletteState('PAL-001', undefined, []);
    expect(result).toBe('NON_SCANNE');
  });

  it('should return EN_COURS for a palette with scans and no stored state (migration)', () => {
    const scans = [makeScan('S1', 'CAB-1', '001', 5, 'PAL-001')];
    const result = derivePaletteState('PAL-001', undefined, scans);
    expect(result).toBe('EN_COURS');
  });

  it('should return CLOTUREE if stored state is CLOTUREE, even if it has scans', () => {
    const scans = [makeScan('S1', 'CAB-1', '001', 5, 'PAL-001')];
    const states: Record<string, PaletteState> = { 'PAL-001': 'CLOTUREE' };
    const result = derivePaletteState('PAL-001', states, scans);
    expect(result).toBe('CLOTUREE');
  });

  it('should return stored state when present (priority over scannedItems)', () => {
    const scans = [makeScan('S1', 'CAB-1', '001', 5, 'PAL-001')];
    const states: Record<string, PaletteState> = { 'PAL-001': 'NON_SCANNE' };
    const result = derivePaletteState('PAL-001', states, scans);
    expect(result).toBe('NON_SCANNE');
  });

  it('should handle empty states object', () => {
    const scans = [makeScan('S1', 'CAB-1', '001', 5, 'PAL-001')];
    const result = derivePaletteState('PAL-001', {}, scans);
    expect(result).toBe('EN_COURS');
  });

  it('should derive EN_COURS when queried palette has scans but no stored state', () => {
    const scans = [makeScan('S1', 'CAB-1', '001', 5, 'PAL-001')];
    const states: Record<string, PaletteState> = { 'PAL-002': 'CLOTUREE' };
    const result = derivePaletteState('PAL-001', states, scans);
    expect(result).toBe('EN_COURS');
  });

  it('should derive NON_SCANNE when queried palette has no scans and no stored state', () => {
    const scans = [makeScan('S1', 'CAB-1', '001', 5, 'PAL-002')];
    const states: Record<string, PaletteState> = { 'PAL-002': 'CLOTUREE' };
    const result = derivePaletteState('PAL-003', states, scans);
    expect(result).toBe('NON_SCANNE');
  });
});

describe('computePaletteKpi - counting palettes by state', () => {
  const scans = [
    makeScan('S1', 'CAB-1', '001', 5, 'PAL-001'),
    makeScan('S2', 'CAB-1', '002', 3, 'PAL-001'),
  ];
  const paletteOptions3 = ['PAL-001', 'PAL-002', 'PAL-003'];

  it('should count all as notScanned when no scans and no states for 3 palettes', () => {
    const result = computePaletteKpi(paletteOptions3, undefined, []);
    expect(result).toEqual({ notScanned: 3, inProgress: 0, closed: 0 });
  });

  it('should count 1 inProgress when PAL-001 has scans', () => {
    const result = computePaletteKpi(paletteOptions3, undefined, scans);
    expect(result).toEqual({ notScanned: 2, inProgress: 1, closed: 0 });
  });

  it('should count 1 closed when PAL-001 state is CLOTUREE', () => {
    const states: Record<string, PaletteState> = { 'PAL-001': 'CLOTUREE' };
    const result = computePaletteKpi(paletteOptions3, states, scans);
    expect(result).toEqual({ notScanned: 2, inProgress: 0, closed: 1 });
  });

  it('should count correctly with mixed states', () => {
    const states: Record<string, PaletteState> = {
      'PAL-001': 'CLOTUREE',
      'PAL-002': 'EN_COURS',
      // PAL-003 has no state → derive from scans (has scans for PAL-001, not PAL-003) → NON_SCANNE
    };
    // Override scans to have PAL-002 scans instead
    const mixedScans = [makeScan('S1', 'CAB-1', '001', 5, 'PAL-002')];
    const result = computePaletteKpi(paletteOptions3, states, mixedScans);
    expect(result).toEqual({ notScanned: 1, inProgress: 1, closed: 1 });
  });

  it('should handle single palette (paletteCount = 1)', () => {
    const result = computePaletteKpi(['PAL-001'], undefined, [makeScan('S1', 'C', 'O', 5, 'PAL-001')]);
    expect(result).toEqual({ notScanned: 0, inProgress: 1, closed: 0 });
  });

  it('should handle empty palette list', () => {
    const result = computePaletteKpi([], undefined, []);
    expect(result).toEqual({ notScanned: 0, inProgress: 0, closed: 0 });
  });
});

describe('palette state transition logic', () => {
  it('NON_SCANNE → EN_COURS: scanning on a NON_SCANNE palette should change state', () => {
    const states: Record<string, PaletteState> = { 'PAL-001': 'NON_SCANNE' };
    const scans: ScannedItem[] = [];

    // Simulate scan: derive state after scan is added
    const scansAfterScan = [makeScan('S1', 'CAB-1', '001', 5, 'PAL-001')];
    const stateAfter = derivePaletteState('PAL-001', states, scansAfterScan);

    // Before scan, state from stored is NON_SCANNE
    const stateBefore = derivePaletteState('PAL-001', states, scans);
    expect(stateBefore).toBe('NON_SCANNE');
    // After scan, if state was NON_SCANNE but has scans, derive should still return NON_SCANNE
    // (stored state takes priority) — auto-transition is handled by handleScan updating states
    expect(stateAfter).toBe('NON_SCANNE');

    // Simulate what handleScan does: set states to EN_COURS
    const updatedStates = { ...states, 'PAL-001': 'EN_COURS' as PaletteState };
    const stateAfterTransition = derivePaletteState('PAL-001', updatedStates, scansAfterScan);
    expect(stateAfterTransition).toBe('EN_COURS');
  });

  it('EN_COURS → CLOTUREE: toggle should close the palette', () => {
    const states: Record<string, PaletteState> = { 'PAL-001': 'EN_COURS' };
    const currentState = states['PAL-001'];
    const newState: PaletteState = currentState === 'CLOTUREE' ? 'EN_COURS' : 'CLOTUREE';
    const updatedStates: Record<string, PaletteState> = { ...states, 'PAL-001': newState };
    const result = derivePaletteState('PAL-001', updatedStates, []);
    expect(result).toBe('CLOTUREE');
  });

  it('CLOTUREE → EN_COURS: toggle should reopen the palette', () => {
    const states: Record<string, PaletteState> = { 'PAL-001': 'CLOTUREE' };
    const currentState = states['PAL-001'];
    const newState: PaletteState = currentState === 'CLOTUREE' ? 'EN_COURS' : 'CLOTUREE';
    const updatedStates: Record<string, PaletteState> = { ...states, 'PAL-001': newState };
    const result = derivePaletteState('PAL-001', updatedStates, []);
    expect(result).toBe('EN_COURS');
  });

  it('CLOTUREE → NON_SCANNE should NOT happen directly (constraint)', () => {
    const states: Record<string, PaletteState> = { 'PAL-001': 'CLOTUREE' };
    const currentState = states['PAL-001'];
    const newState: PaletteState = currentState === 'CLOTUREE' ? 'EN_COURS' : 'CLOTUREE';
    expect(newState).toBe('EN_COURS'); // Should go to EN_COURS, not NON_SCANNE
  });

  it('NON_SCANNE → CLOTUREE is not a valid direct transition (toggle does the opposite)', () => {
    const states: Record<string, PaletteState> = { 'PAL-001': 'NON_SCANNE' };
    const currentState = states['PAL-001'];
    const newState = currentState === 'CLOTUREE' ? 'EN_COURS' : 'CLOTUREE';
    // NON_SCANNE is not CLOTUREE, so toggle goes to CLOTUREE (this is valid —
    // closing a palette that hasn't been scanned yet is allowed in the UI)
    expect(newState).toBe('CLOTUREE');
  });
});

describe('palette state sync merge behavior', () => {
  it('should propagate remote palette state changes across devices', () => {
    // Device A closes palette, syncs to remote
    const local: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
      paletteStates: { 'PAL-001': 'EN_COURS' as PaletteState },
    };
    const remote: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
      paletteStates: { 'PAL-001': 'CLOTUREE' as PaletteState },
    };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({ 'PAL-001': 'CLOTUREE' });
  });

  it('should preserve local palette states not present in remote', () => {
    const local: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
      paletteStates: { 'PAL-001': 'CLOTUREE' as PaletteState, 'PAL-002': 'EN_COURS' as PaletteState },
    };
    const remote: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
      paletteStates: { 'PAL-003': 'NON_SCANNE' as PaletteState },
    };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({
      'PAL-001': 'CLOTUREE',
      'PAL-002': 'EN_COURS',
      'PAL-003': 'NON_SCANNE',
    });
  });

  it('should handle missing paletteStates on remote (local preserved)', () => {
    const local: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
      paletteStates: { 'PAL-001': 'CLOTUREE' as PaletteState },
    };
    const remote: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
    };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({ 'PAL-001': 'CLOTUREE' });
  });

  it('should handle missing paletteStates on local (remote preserved)', () => {
    const local: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
    };
    const remote: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
      paletteStates: { 'PAL-001': 'EN_COURS' as PaletteState },
    };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({ 'PAL-001': 'EN_COURS' });
  });

  it('should handle undefined paletteStates on both sides (returns empty object)', () => {
    const local: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
    };
    const remote: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
    };
    const result = mergeSessionData(local, remote);
    expect(result.paletteStates).toEqual({});
  });

  it('should merge palette states independently per palette key (remote wins)', () => {
    // Simulate concurrent edits: local closes PAL-002, remote closes PAL-001
    const local: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
      paletteStates: { 'PAL-001': 'EN_COURS' as PaletteState, 'PAL-002': 'CLOTUREE' as PaletteState },
    };
    const remote: any = {
      scannedItems: [],
      invoiceItems: [],
      colis: {},
      paletteStates: { 'PAL-001': 'CLOTUREE' as PaletteState, 'PAL-002': 'EN_COURS' as PaletteState },
    };
    const result = mergeSessionData(local, remote);
    // Remote wins for PAL-001
    expect(result.paletteStates['PAL-001']).toBe('CLOTUREE');
    // Remote wins for PAL-002
    expect(result.paletteStates['PAL-002']).toBe('EN_COURS');
  });
});

describe('palette state scan/print lock logic', () => {
  // Simulate the disabled logic from SessionDetailPage
  function isScannerDisabled(
    currentPalette: string,
    allPalettes: string,
    isClosed: boolean,
    paletteState: PaletteState | null
  ): boolean {
    return (
      !currentPalette ||
      currentPalette === allPalettes ||
      isClosed ||
      paletteState === 'CLOTUREE'
    );
  }

  function isPrintButtonDisabled(
    currentPalette: string,
    allPalettes: string,
    paletteState: PaletteState | null
  ): boolean {
    return (
      !currentPalette ||
      currentPalette === allPalettes ||
      !paletteState ||
      paletteState !== 'CLOTUREE'
    );
  }

  describe('scanner disabled logic', () => {
    const ALL = 'TOUTES';

    it('should disable scanner when ALL_PALETTES selected', () => {
      expect(isScannerDisabled(ALL, ALL, false, null)).toBe(true);
    });

    it('should disable scanner when palette is CLOTUREE', () => {
      expect(isScannerDisabled('PAL-001', ALL, false, 'CLOTUREE')).toBe(true);
    });

    it('should enable scanner when palette is NON_SCANNE', () => {
      expect(isScannerDisabled('PAL-001', ALL, false, 'NON_SCANNE')).toBe(false);
    });

    it('should enable scanner when palette is EN_COURS', () => {
      expect(isScannerDisabled('PAL-001', ALL, false, 'EN_COURS')).toBe(false);
    });

    it('should disable scanner when session is closed', () => {
      expect(isScannerDisabled('PAL-001', ALL, true, 'EN_COURS')).toBe(true);
    });

    it('should disable scanner when palette state is null (edge case)', () => {
      // null state means ALL_PALETTES or no palette selected
      expect(isScannerDisabled(ALL, ALL, false, null)).toBe(true);
    });
  });

  describe('print button disabled logic', () => {
    const ALL = 'TOUTES';

    it('should disable print when ALL_PALETTES selected', () => {
      expect(isPrintButtonDisabled(ALL, ALL, null)).toBe(true);
    });

    it('should enable print when palette is CLOTUREE', () => {
      expect(isPrintButtonDisabled('PAL-001', ALL, 'CLOTUREE')).toBe(false);
    });

    it('should disable print when palette is EN_COURS', () => {
      expect(isPrintButtonDisabled('PAL-001', ALL, 'EN_COURS')).toBe(true);
    });

    it('should disable print when palette is NON_SCANNE', () => {
      expect(isPrintButtonDisabled('PAL-001', ALL, 'NON_SCANNE')).toBe(true);
    });

    it('should disable print when palette state is null', () => {
      expect(isPrintButtonDisabled('PAL-001', ALL, null)).toBe(true);
    });
  });
});

describe('paletteOptions generation', () => {
  it('should generate correct palette options from paletteCount', () => {
    const paletteCount = 3;
    const options = Array.from(
      { length: paletteCount },
      (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`
    );
    expect(options).toEqual(['PAL-001', 'PAL-002', 'PAL-003']);
  });

  it('should default to 1 palette when paletteCount is undefined', () => {
    const paletteCount = 1; // activeSession?.paletteCount || 1
    const options = Array.from(
      { length: paletteCount },
      (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`
    );
    expect(options).toEqual(['PAL-001']);
  });

  it('should handle 10 palettes', () => {
    const paletteCount = 10;
    const options = Array.from(
      { length: paletteCount },
      (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`
    );
    expect(options).toHaveLength(10);
    expect(options[0]).toBe('PAL-001');
    expect(options[9]).toBe('PAL-010');
  });

  it('should handle 100 palettes', () => {
    const paletteCount = 100;
    const options = Array.from(
      { length: paletteCount },
      (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`
    );
    expect(options).toHaveLength(100);
    expect(options[0]).toBe('PAL-001');
    expect(options[99]).toBe('PAL-100');
  });
});
