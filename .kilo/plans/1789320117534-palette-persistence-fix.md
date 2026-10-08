# Plan: Fix Palette Selection Persistence After Scan/Manual Entry

## Problem Analysis

**User Report**: After selecting a palette and scanning (via barcode scanner/douchette) or manual entry (Enter key), the palette selector resets to "Tous" (ALL_PALETTES) instead of staying on the selected palette.

**Current Behavior**: 
- User selects palette (e.g., "PAL-001")
- Scans barcode OR manually enters data + Enter
- After validation (auto for scanner, Enter for manual), palette selector shows "Tous" instead of selected palette

**Expected Behavior**: Palette selection should persist on the chosen palette after scan/manual entry.

## Root Cause Analysis

Based on code review of `SessionDetailPage.tsx` and related components:

### Current Architecture
- `currentPalette` state in `SessionDetailPage` (line 107): `useState<string>(ALL_PALETTES)`
- Palette selector at lines 716-726 with `value={currentPalette}` and `onChange={e => setCurrentPalette(e.target.value)}`
- `handleScan` (line 248) uses `currentPalette` from closure for validation (line 265) and scanned item creation (line 277)
- `handleManualAddItem` receives `paletteId` parameter and uses `currentPalette` as fallback (line 412)

### Potential Root Causes Identified

1. **Stale Closure in `handleScan`** (lines 248-309)
   - `currentPalette` is in dependency array (line 309), but there may be a timing race where scan fires before new callback is created
   - The callback uses `currentPalette` from closure at line 265 (validation) and line 277 (item creation)

2. **`ManualAddModal` Local State Reset** (ManualAddModal.tsx lines 19, 71)
   - Modal has local `palette` state initialized from `defaultPalette` (prop from parent's `currentPalette`)
   - When modal opens/closes, it manages its own state but shouldn't affect parent's `currentPalette`

3. **BarcodeScanner Focus Effect** (BarcodeScanner.tsx lines 61-65)
   - `useEffect` focuses input when `disabled` changes (depends on `currentPalette`)
   - Focus change during re-render might cause visual glitch

5. **No Explicit Reset Found**: No code explicitly calls `setCurrentPalette(ALL_PALETTES)` after scan/manual add

## Hypothesis

The most likely cause is a **stale closure race condition** in `handleScan`/`handleManualAddItem` where:
1. User selects palette → `currentPalette` updates → re-render → new `handleScan` created
2. Scan fires before new callback is fully ready → old closure with `ALL_PALETTES` used
3. Or visual glitch during re-render shows "Tous" briefly

## Proposed Fix Plan

### Phase 1: Immediate Fix - Stabilize Palette State Access

**File**: `components/SessionDetailPage.tsx`

1. **Add `currentPalette` to `handleScan` dependency array** (already present, verify)
2. **Add `currentPalette` to `handleManualAddItem` dependency array** (currently missing at line 430)
3. **Use ref for current palette in scan handlers** to avoid stale closures

### Phase 2: Stabilize Palette Selector

**File**: `components/SessionDetailPage.tsx`

1. **Add `key` to palette selector** to force proper re-render when palette changes
2. **Ensure `currentPalette` is never reset to `ALL_PALETTES`** except explicit user action

### Phase 3: ManualAddModal Fix

**File**: `components/ManualAddModal.tsx`

1. **Ensure modal doesn't reset parent palette** - verify `onClose` doesn't trigger parent state changes
2. **Pass `currentPalette` as `defaultPalette` correctly** (already done at line 820)

### Phase 4: Add Persistence Verification

**File**: `components/SessionDetailPage.tsx`

1. **Add debug logging** (temporary) to track `currentPalette` changes
2. **Verify sessionStorage persistence** works correctly

## Implementation Priority

| Priority | Task | Files | Effort |
|----------|------|-------|--------|
| P0 | Add `currentPalette` to `handleManualAddItem` deps | SessionDetailPage.tsx | 5 min |
| P0 | Add `currentPaletteRef` ref for stable access in scan handlers | SessionDetailPage.tsx | 15 min |
| P1 | Clean up duplicate `colisQtyFor` calls in renderRow | ReconciliationTable.tsx | 10 min |
| P1 | Verify `ManualAddModal` doesn't reset parent palette | ManualAddModal.tsx | 10 min |
| P2 | Add `key` to palette selector for stable rendering | SessionDetailPage.tsx | 5 min |

## Acceptance Criteria

- [ ] User selects palette (e.g., "PAL-001")
- [ ] Scans barcode with douchette → palette stays on "PAL-001"
- [ ] Manual entry + Enter → palette stays on "PAL-001"
- [ ] Palette persists across re-renders and session reloads
- [ ] No visual "flash" to "Tous" during scan/manual entry
- [ ] All existing tests pass (80/80)

## Files to Modify

1. `components/SessionDetailPage.tsx` - Main fixes
2. `components/ManualAddModal.tsx` - Verify no parent state interference
3. `components/ReconciliationTable.tsx` - Clean up duplicate calls (related cleanup)

---

**Note**: This plan addresses the palette persistence issue. The fix should be implemented by the code agent.