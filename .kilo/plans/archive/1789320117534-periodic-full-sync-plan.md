# Plan: 30s Periodic Global Sync Broadcast

## Objective
Add a server-initiated periodic full-sync broadcast every 30 seconds via SSE to force all connected platforms/devices to re-sync their state, ensuring consistency even when SSE real-time events are missed or clients are temporarily disconnected.

## Current Architecture Analysis
- **SSE Endpoint** (`server.cjs:541`): `/api/events` streams SSE events to all connected clients
- **SSE Broadcast** (`server.cjs:412`): `sseBroadcast(event, payload)` writes to all `clients` Set
- **Client SSE Handler** (`services/sync.ts:502-583`): Subscribes to `sync` events, filters by source/clientId
- **Polling Fallback** (`SyncContext.tsx:311-316`): 10s interval calling `pullNow()` if sync enabled
- **Heartbeat** (`server.cjs:550-554`): 10s ping to keep connections alive

## Proposed Changes

### 1. Server: Add periodic "full-sync" SSE broadcast (`server.cjs`)
- Add a new SSE event type: `full-sync`
- Server broadcasts every 30 seconds: `sseBroadcast('sync', { type: 'full-sync', payload: {}, updatedAt: Date.now() })`
- Add a `setInterval` in the SSE section to emit every 30000ms
- This is a lightweight heartbeat-style broadcast — no DB query needed, just a trigger for clients to pull

### 2. Client: Handle "full-sync" event type (`services/sync.ts`)
- In `subscribeSSE`, the `sync` event handler already parses `type` and calls `onSync(data)`
- The handler in `SyncContext.tsx:284-293` needs to recognize `type === 'full-sync'`
- When `full-sync` is received → trigger `pullNow()` on that client

### 3. Client: Add "full-sync" to SSE handler (`SyncContext.tsx:284-293`)
- Add `'full-sync'` to the list of recognized types in the debounced handler
- When received, call `forcePullNow()` (not `pullNow` which checks syncEnabled)

## Detailed Implementation

### File: `server.cjs` (around line 555, after heartbeat setup)
```javascript
// Periodic full-sync broadcast every 30s to ensure all clients stay in sync
const fullSyncInterval = setInterval(() => {
  sseBroadcast('sync', { type: 'full-sync', payload: {}, updatedAt: Date.now() });
}, 30000);
```
Cleanup: add `fullSyncInterval` to the `req.on('close')` handler.

### File: `SyncContext.tsx` (line 284-293)
Add `'full-sync'` to the type check:
```typescript
if (type === 'session' || type === 'session-deleted' || type === 'article' ||
    type === 'client' || type === 'expediteur' || type === 'article-deleted' ||
    type === 'client-deleted' || type === 'expediteur-deleted' || type === 'full') {
```
Add handling:
```typescript
if (type === 'full-sync') {
  setLastSyncAt(Date.now());
  forcePullNow();
}
```

### File: `services/sync.ts` (optional)
No change needed — SSE handler already passes all event types to `onSync`. The client-side handler in SyncContext.tsx will need to recognize it.

## Conflict Resolution Analysis (concurrent edits)

The merge logic uses **two distinct strategies** depending on the data type:

### Session Header Fields (id, closed, deliveryDate, client, etc.)
- **Strategy**: Last-write-wins (`...payload` overrides `...stored` in `upsertSessionMerged` at server.cjs:370-375)
- If two devices edit the same field simultaneously, whichever push reaches the server first wins; the second overwrites it
- The 30s periodic sync does NOT change this behavior — `pullState` simply applies the same merge

### Item Collections (scannedItems, invoiceItems, colis)
- **Strategy**: Union by ID (additive merge)
  - `scannedItems`: `scanMap` merges local + remote by ID (server.cjs:354-357)
  - `invoiceItems`: `invMap` merges by ID (server.cjs:359-362)
  - `colis`: `{ ...stored.colis, ...payload.colis }` — remote wins per key (server.cjs:367)
- If two devices add **different** items at the same time, both are preserved
- If two devices modify the **same** colis key simultaneously, remote (incoming payload) wins
- **Prunes** (`_pruneScanIds`, `_pruneInvoiceIds`, `_pruneColisIds`) ensure deletions are permanent and won't resurrect on merge

### What this means for the 30s sync:
- **No additional conflict** is introduced — the periodic pull uses the same merge logic
- If Device A edits field X and Device B also edits field X within the same 30s window, the server has already resolved it via last-write-wins. The periodic pull just fetches the resolved state.
- If Device A edits field X and Device B edits field Y (different fields) simultaneously, both edits are preserved correctly since the spread merge applies all payload fields.

## Validation Steps
1. Start server, connect via two browser tabs
2. Observe `: ping` every 10s (heartbeat)
3. Observe `full-sync` event every 30s
4. Verify both tabs call `pullNow` on `full-sync`
5. Modify data on tab A → verify tab B syncs within 100ms (existing SSE) + within 30s (fallback)
6. Check `DEBUG_SYNC` logs show periodic pullState calls
7. Test on Android APK: verify sync works over mobile network
8. **Concurrency test**: Two devices edit same session field within same 30s window → verify last-write-wins resolves correctly, no data corruption
9. **Concurrent colis test**: Two devices edit different colis keys simultaneously → verify both preserved

## Configuration
- Interval: 30 seconds (as requested)
- Event name: `full-sync` (clear, descriptive)
- Broadcast: lightweight, no DB query at server level
