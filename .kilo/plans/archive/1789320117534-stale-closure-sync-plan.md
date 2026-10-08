# Plan: Stale Closure Fixes & Sync Completion in App.tsx

## Goal
Resolve remaining stale closure bugs in `App.tsx` handlers that cause sync operations to use stale `sessions` state, and fix the empty-palette fallback bug. Then validate with a full build chain.

## Verified Current State (vs. Diagnostic Report)

### Already Fixed (no action needed)
- **BUG 1** (`handleUpdateColis` missing `viewDirtyRef.current = true`): FIXED — present at App.tsx:1184
- **BUG 2** (3x fetch to `/api/sessions/:id/scan`): FIXED — no such calls exist in App.tsx
- **BUG 5** (palette persistence inconsistency): FIXED — both App.tsx and SessionDetailPage.tsx use `loadPersistedPalette`/`savePersistedPalette` with `sessionStorage`
- **ErrorBoundary improvement**: Already improved in Router.tsx:36-85 with error message + reset + clear localStorage buttons
- **parseBarcodeString() utility**: Created at `services/utils/parseBarcode.ts:20`

### Still Present (requires action)
| # | Issue | File:Line | Description |
|---|-------|-----------|-------------|
| 1 | Stale `sessions` in `handleDeleteRow` EXTRA case | App.tsx:972 | Sync logic inside `setScannedItems(prev => ...)` uses stale `sessions` from closure |
| 2 | Stale `sessions` in `handleDeleteRow` Invoice case | App.tsx:989 | Same pattern — stale `sessions` used inside `setInvoiceItems(prev => ...)` |
| 3 | Missing colisMap purge in `handleDeleteRow` EXTRA case | App.tsx:968-981 | Does not clean colisMap entries for deleted row (unlike SessionDetailPage:532-534) |
| 4 | Missing colisMap purge in `handleDeleteRow` Invoice case | App.tsx:985-1001 | Does not clean colisMap entries for deleted row (unlike SessionDetailPage:558-560) |
| 5 | Missing `enqueuePush` + `broadcastLocalSync` in EXTRA case | App.tsx:968-981 | EXTRA case only sets state via useEffect, never directly pushes |
| 6 | Stale `sessions` + stale `updatedColisMap` in `handleAssignPalette` | App.tsx:1209, 1232 | `updatedColisMap` computed outside `setScannedItems(prev => ...)`, `sessions` inside is stale |
| 7 | Stale `sessions` in `handleEditRow` | App.tsx:947 | Sync logic inside `setScannedItems(prev => ...)` uses stale `sessions` |
| 8 | Stale `sessions` in `handleManualAddItem` | App.tsx:1168 | Sync logic uses stale `sessions` |
| 9 | BUG 3: empty palette string (`""`) treated as truthy | App.tsx:1161 | `paletteId || (...)` should check `paletteId && paletteId !== ''` |
| 10 | PDF encoding artifacts | App.tsx:2224, 2228 | "PRÃ0PARER" and "EXPÃ0DITEUR" need UTF-8 fix |

## Decisions

### Architecture: App.tsx vs SessionDetailPage.tsx sync patterns
- **App.tsx** (standalone component): Uses its own `useEffect` push pattern (lines 471-495) with `viewDirtyRef` + `syncPendingRef`
- **SessionDetailPage.tsx** (uses `useSync()`): Uses `sync.updateSession()` for persistence + `enqueuePush` for server push
- Both patterns work correctly **if** the sync logic is inside the `setX` callbacks but uses `prev` state, not stale outer closures

### Fix approach for stale closures
The core issue is that sync logic (`enqueuePush`, `broadcastLocalSync`) is placed **inside** the `setX(prev => ...)` callback, but references `sessions` from the outer component scope. When multiple state updates happen in the same render cycle, `sessions` is stale.

**Solution**: Move sync logic **outside** the `setX` callbacks. Since App.tsx already has `useEffect` push effects (lines 471-495) that fire on `[activeSessionId, invoiceItems, scannedItems, colisMap, sessions]`, the inline sync in handlers is redundant. Remove the inline sync blocks and let the useEffect handle it.

However, `broadcastLocalSync` is needed for multi-tab sync and is **not** handled by useEffect. So we need to call `broadcastLocalSync` outside the callback.

## Implementation Tasks

### Task 1: Fix `handleDeleteRow` EXTRA case (App.tsx:957-981)
**Before:**
```typescript
setScannedItems(prev => {
  const filtered = prev.filter(s => ...);
  if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
    const session = sessions.find(s => s.id === activeSessionId);  // STALE
    if (session) {
      const updatedSession = { ...session, scannedItems: filtered };
      enqueuePush('session', updatedSession, serverUrl, clientIdRef.current);  // STALE session
      broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, ...updatedSession } });
    }
  }
  return filtered;
});
```

**After:** Move sync logic outside callback, use functional composition:
```typescript
setScannedItems(prev => prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)));
setColisMap(prev => {
  const key = row.item.cableCode + '-' + row.item.orderNumber;
  const next = { ...prev };
  delete next[key];
  return next;
});
// Broadcast local sync for multi-tab
broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scansDeleted: removedIds, colisKey: rowKey } });
// Let useEffect (lines 471-495) handle server push via viewDirtyRef
```

**Key change**: Remove inline `enqueuePush` — the useEffect at line 466-495 will handle server push when `viewDirtyRef.current = true` and state changes propagate.

### Task 2: Fix `handleDeleteRow` Invoice case (App.tsx:982-1001)
Same pattern as Task 1 — move sync outside callback, add colisMap purge:
```typescript
setInvoiceItems(prev => prev.filter(inv => inv.id !== row.item.id));
setColisMap(prev => {
  const key = row.item.cableCode + '-' + row.item.orderNumber;
  const next = { ...prev };
  delete next[key];
  return next;
});
```

### Task 3: Fix `handleAssignPalette` stale closure (App.tsx:1203-1239)
**Before:** `updatedColisMap` computed outside `setScannedItems(prev => ...)`, `sessions` stale inside.

**After:** Use `setColisMap(prev => ...)` for colisMap update, use `setScannedItems(prev => ...)` for scans. Move `broadcastLocalSync` outside both callbacks:
```typescript
setColisMap(prev => {
  const next = { ...prev };
  if (next[key]) {
    next[key] = next[key].map(line => ({ ...line, palette: targetPal }));
  }
  return next;
});

setScannedItems(prev => prev.map(s => 
  s.cableCode + '-' + s.orderNumber === key 
    ? { ...s, paletteId: targetPal } 
    : s
));

broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, paletteAssigned: key, palette: targetPal } });
// Let useEffect handle server push
```

### Task 4: Fix `handleEditRow` stale closure (App.tsx:919-955)
Move sync logic outside `setScannedItems(prev => ...)`. The `sessions.find()` at line 947 uses stale closure. Let the useEffect handle server push:
```typescript
// Remove lines 946-951 (inline enqueuePush)
// Keep only setScannedItems with prev
// The useEffect at 471-495 handles server push
```

### Task 5: Fix `handleManualAddItem` stale closure (App.tsx:1147-1179)
Move `enqueuePush` outside the `setInvoiceItems`/`setScannedItems` callbacks, or rely on useEffect. The `sessions.find()` at line 1168 uses stale `sessions`.

### Task 6: Fix BUG 3: empty palette string (App.tsx:1161)
**Before:** `paletteId: paletteId || (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : '')`
**After:** `paletteId: paletteId && paletteId !== '' ? paletteId : (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : '')`

### Task 7: Fix PDF encoding artifacts (App.tsx:2224, 2228)
Replace corrupted characters in "PRÃ0PARER" → "PRÉPARER" and "EXPÃ0DITEUR" → "EXPÉDITEUR"

### Task 8: Verify `handleDeleteRow` colisMap purge consistency
Confirm both EXTRA and Invoice cases purge colisMap by key (matching SessionDetailPage behavior at lines 532-534, 558-560)

## Validation Plan

### Step 1: TypeScript typecheck
```bash
npx tsc --noEmit
```

### Step 2: Vite build
```bash
npx vite build
```
Expected: ~2018 modules, no errors

### Step 3: APK build
```bash
npx cap copy
cd android && ./gradlew assembleDebug
```
Expected: APK at `android/app/build/outputs/apk/debug/app-debug.apk`

### Step 4: Docker compose
```bash
docker compose up -d --build
```
Expected: All 4 containers healthy

### Step 5: Verify sync behavior (manual)
1. Start app, create a session
2. Add manual item → verify localStorage `pointagepro_pending_push_v1` has push entry
3. Scan barcode → verify `scannedItems` updated and `enqueuePush` called
4. Delete row (EXTRA) → verify colisMap purged, enqueuePush called via useEffect
5. Assign palette → verify colisMap updated, scans updated, broadcastLocalSync called

## Risk Assessment

| Risk | Impact | Mitigation |
|------|--------|------------|
| Removing inline `enqueuePush` could break sync if useEffect doesn't fire | High | Keep `viewDirtyRef.current = true` which triggers useEffect push |
| `broadcastLocalSync` moved outside callback may fire before state is committed | Medium | BroadcastChannel is async; consumers will see updated state on next event |
| Removing `enqueuePush` from `handleManualAddItem` inline block | Low | `setInvoiceItems` + `setScannedItems` trigger useEffect which handles push |

## Out of Scope
- Permissions system changes (SettingsPage already has read-only role matrix)
- SettingsWindow.tsx (no permission matrix — by design)
- `SyncContext.tsx` race condition fix (already applied)
- `vite.config.ts` `base: './'` (already applied)
