# Plan: Real-Time Cross-Device Sync for All Manual Mutations

## Current Architecture

**Two parallel architectures:**
1. **App.tsx** (legacy monolith): Own `useState` for sessions/invoiceItems/scannedItems/colisMap/articles/clients/expediteurs. Persistence via direct `saveSessions()` etc. Sync via `schedulePush()` which calls `enqueuePush()`. SSE listener for remote events. Does NOT subscribe to BroadcastChannel.
2. **SessionDetailPage.tsx**: Uses `SyncContext` (useSync) for global state. Persistence via `sync.updateSession()`. Push via direct `enqueuePush()` + `broadcastLocalSync()` calls.

**Critical insight**: `enqueuePush()` in `sync.ts:407` ALWAYS calls `broadcastLocalSync()` BEFORE checking for server URL. BroadcastChannel delivers to sibling browser tabs instantly. Server push only happens if `ctxUrl` is set.

## Root Cause: Cross-tab broadcast gated behind server sync

**All handlers gate BOTH broadcast AND server push behind `syncEnabled && serverUrl`:**

| Location | Handler | Gate |
|----------|---------|------|
| `App.tsx:488` | `schedulePush` | `if (!syncEnabled \|\| !serverUrl) return;` — blocks entire enqueuePush |
| `SessionDetailPage:291` | handleDeleteScan | `if (sync.syncEnabled && sync.serverUrl && clientIdRef.current)` |
| `SessionDetailPage:476,496` | handleEditRow | `if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current)` |
| `SessionDetailPage:390` | handleManualAddItem | `if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current)` |
| `SessionDetailPage:313` | handleUpdateColis | `if (sync.syncEnabled && sync.serverUrl && clientIdRef.current)` |
| `SessionDetailPage:346,352` | handleAssignPalette | `if (sync.syncEnabled && sync.serverUrl && clientIdRef.current)` |
| `SessionDetailPage:209` | backToList | `if (sync.syncEnabled && sync.serverUrl)` |

**Result**: When sync is OFF (offline, no server URL), mutations are saved to localStorage but NEVER broadcast to other open tabs. Cross-tab sync requires server to be enabled.

**App.tsx also doesn't subscribe to BroadcastChannel** — it relies on SSE for remote events.

## Additional Issues Found

1. **Double-push pattern**: 7/9 handlers set `viewDirtyRef` (triggers EFFET 1+EFFET 2 auto-push) AND directly call `enqueuePush`+`broadcastLocalSync`
2. **handleScan triple-write**: Direct `sync.updateSession` (line 278) + viewDirtyRef-triggered EFFET 1 + EFFET 2 = 3 writes
3. **handleScan stale closure**: Line 278 uses pre-`setScannedItems` `scannedItems` value
4. **handleAssignPalette**: `updatedColis` computed but NEVER passed to `setColisMap`
5. **handleDeleteRow non-extra**: Line 554 uses stale `invoiceItems` closure
6. **handleDeleteRow Invoice** (App.tsx:998): Fetch to `/delete-invoice-item` (non-existent endpoint)

## Plan: Fixes

### F1: Decouple BroadcastChannel from server sync (CRITICAL)

**App.tsx — Fix `schedulePush` (~line 488):**
```javascript
enqueuePush(type, payload, syncEnabled ? (serverUrl || undefined) : undefined, clientIdRef.current);
```
`enqueuePush` calls `broadcastLocalSync` unconditionally, then `if (!ctxUrl) return` skips server push.

**App.tsx — Add BroadcastChannel subscription in SSE effect (~line 420):**
```javascript
const unsubLocal = subscribeLocalSync((data) => {
  applyRemoteState({ [data.type]: data.payload } as SyncState);
});
```

**SessionDetailPage — Move broadcastLocalSync outside sync guard in all handlers:**
```javascript
broadcastLocalSync({ type: 'session', payload: ... });  // always
if (sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
  enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);  // server only
}
```

### F2: Eliminate duplicate pushes
Remove direct enqueuePush/broadcastLocalSync from handlers that set viewDirtyRef — useEffect handles it. Keep direct calls only where needed (addSessionPrunes must precede push).

### F3: Fix stale closures and missing state updates
- `handleAssignPalette`: Add `setColisMap(updatedColis)` in colisMap[key] branch
- `handleDeleteRow` Invoice: Fix stale `invoiceItems` closure
- `handleScan`: Remove redundant direct sync.updateSession (EFFECT 1 now persists)

### F4: Remove non-existent fetch
- App.tsx `handleDeleteRow:998`: Remove `fetch('/api/sessions/:id/delete-invoice-item')`

## Files to modify
| File | Changes |
|------|---------|
| `App.tsx` | F1 schedulePush, F1 subscribeLocalSync, F3 handleScan, F4 delete-invoice-item fetch |
| `components/SessionDetailPage.tsx` | F1 broadcast outside guard (all handlers), F2 dedup, F3 handleAssignPalette setColisMap, F3 handleDeleteRow stale closure |