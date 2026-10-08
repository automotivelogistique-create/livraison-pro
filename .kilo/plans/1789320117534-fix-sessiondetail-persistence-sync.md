# Fix SessionDetailPage Persistence & Sync Issues

## Problems Identified

### 1. ColisEditor: modifications lost after save/close
**Root cause**: When ColisEditor saves, it calls THREE handlers in sequence:
- `onUpdateColis` → `handleUpdateColis` → sets `colisMap` + `viewDirtyRef=true`
- `onRemoveColis` → `handleRemoveColis` → sets `colisMap` + `viewDirtyRef=true` + adds prunes
- `onAssignPalette` (per line) → `handleAssignPalette` → sets `scannedItems` + `colisMap` + `paletteStates` + `viewDirtyRef=true`

Each sets `viewDirtyRef.current = true` and triggers separate renders. The SessionDetailPage persistence effect (lines 190-208) fires multiple times with stale closures, and the last write wins. Additionally, **none of these include `paletteStates`** in their localStorage push.

### 2. SessionDetail: scan/edit changes not reflected in UI
**Root cause**: `handleScan` (line ~290) has stale closure:
```javascript
sync.updateSession(activeSessionId, { scannedItems: [newItem, ...scannedItems], lastScanAt: now });
```
`scannedItems` is from render closure, not including the new item. The `setScannedItems(prev => [newItem, ...prev])` is correct, but the direct `sync.updateSession` call uses stale data.

### 3. Sync: server push failing / race conditions
**Root cause**: TWO competing persistence flows:

| Location | PaletteStates | Debounce | Trigger |
|----------|--------------|----------|---------|
| **SessionDetailPage** (lines 190-208) | ❌ Missing | ❌ None | Every `invoiceItems`, `scannedItems`, `colisMap` change |
| **SyncContext** (lines 400-416) | ✅ Included | ✅ 100ms | Same dependencies + `sessions` |

The SessionDetailPage effect fires on EVERY change (no debounce), overwriting the correct SyncContext flow. The 100ms debounce in SyncContext's `pushSessionDebounced` is too short for rapid multi-field edits.

### 4. paletteStates never persisted through normal flow
The SessionDetailPage effects (lines 190-208) create `updated = { ...session, invoiceItems, scannedItems, colis: colisMap }` — **paletteStates is missing**. Only explicit `sync.updateSession({ paletteStates: ... })` calls in `handleTogglePaletteState`, `handleAssignPalette`, `handleScan`, `handleManualAddItem` persist palette state.

---

## Plan

### Task 1: Remove SessionDetailPage duplicate persistence effects
**File**: `components/SessionDetailPage.tsx`
- Remove lines ~190-208 (the two `useEffect` blocks that call `sync.updateSession` and `enqueuePush`)
- These conflict with SyncContext's correct flow and lack `paletteStates`

### Task 2: Fix handleScan stale closure
**File**: `components/SessionDetailPage.tsx` (line ~290)
- Remove the direct `sync.updateSession(activeSessionId, { scannedItems: [newItem, ...scannedItems], ... })` call
- Keep only `setScannedItems(prev => [newItem, ...prev])` and `viewDirtyRef.current = true`
- The SyncContext persistence effect will handle persistence and push

### Task 3: Fix ColisEditor handlers to not duplicate persistence
**File**: `components/SessionDetailPage.tsx`
- `handleUpdateColis`: Keep only `setColisMap` + `viewDirtyRef.current = true`
- `handleRemoveColis`: Keep only `setColisMap` + `viewDirtyRef.current = true` + `addSessionPrunes`
- `handleAssignPalette`: Keep only state setters (`setScannedItems`, `setColisMap`) + `viewDirtyRef.current = true` + `paletteStates` update via `sync.updateSession` (since paletteStates isn't in the automatic flow yet)
- **Remove all** `broadcastLocalSync`, `enqueuePush`, `flushNow` calls from these handlers

### Task 4: Add paletteStates to SyncContext automatic persistence
**File**: `services/SyncContext.tsx` (line ~407)
- The `updated` object already includes `paletteStates: session.paletteStates` ✅
- But `paletteStates` is not in the effect's dependency array (line 416)
- Add `paletteStates` to the effect's dependency array? **No** - `paletteStates` is derived from `activeSession` which comes from `sessions`. When `paletteStates` changes, `sessions` changes (via `sync.updateSession`), which IS in the dependency array. This should work.

**However**: The SessionDetailPage calls `sync.updateSession({ paletteStates: ... })` directly. This updates `sessions` state, which triggers the SyncContext effect. But the effect reads `paletteStates: session.paletteStates` from the session object. This should work.

**Issue**: The SessionDetailPage's `paletteStates` variable is memoized from `activeSession?.paletteStates`. When `sync.updateSession({ paletteStates: ... })` is called, it updates the session in `sessions` state, which triggers the mirror effect (lines 418-427) that copies `session.paletteStates` back to... nothing (no local state for paletteStates in SessionDetailPage). The SessionDetailPage reads `paletteStates` from `activeSession` via memo, so it should reflect the change.

### Task 5: Increase push debounce in SyncContext
**File**: `services/SyncContext.tsx` (line 396)
- Change debounce from `100` to `500` ms to batch rapid multi-field edits (colis + palette + scan)

### Task 6: Ensure paletteStates changes trigger SyncContext push
**File**: `services/SyncContext.tsx`
- The `pushSessionDebounced` is called when `syncPendingRef.current = true` (line 415)
- `syncPendingRef.current = true` is set when `viewDirtyRef.current = true` and the effect runs
- `viewDirtyRef.current = true` is set by SessionDetailPage handlers
- This chain should work once SessionDetailPage stops calling its own persistence

---

## Validation Steps

1. **ColisEditor**: Open session → edit colis lines (qty, palette) → save → reopen modal → verify values persisted
2. **SessionDetail**: Scan barcode → verify scan appears in table immediately → refresh page (F5) → verify scan still there
3. **Palette state**: Toggle palette CLOTUREE/EN_COURS → refresh page → verify state persisted
4. **Sync**: Open two browser tabs → edit in one → verify other tab receives update via SSE within 500ms
5. **Offline**: Disconnect network → make changes → reconnect → verify push succeeds

---

## Files to Modify

1. `components/SessionDetailPage.tsx` - Remove duplicate effects, fix handlers
2. `services/SyncContext.tsx` - Increase push debounce to 500ms

---

## Out of Scope

- Server-side auth/JWT (separate security task)
- CRDT/operational transforms for conflict resolution (current union-by-ID is fine for scans)
- Major UI redesign
- paletteStates in dependency array of SyncContext effect (not needed, triggered via sessions change)