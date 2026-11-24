# Plan: Fix Multi-PC Session List Divergence

## Goal
Ensure all PCs/browsers accessing the PointagePro app via the same Docker backend IP see identical session lists (same 9 sessions including F26-051).

## Current Context / Assumptions
- Docker stack: `postgres:16` (db), `sinedtyi/gd_tunis:backend-latest` (port 3025), `sinedtyi/gd_tunis:frontend-latest` (port 8080 nginx proxy)
- Backend serves PostgreSQL data via `/api/sync` — confirmed 9 sessions on server
- Each browser has isolated `localStorage` (key `pointagepro_server_url`, `pointagepro_sessions`, etc.)
- SSE real-time sync exists (`/api/events`) but may not handle initial load correctly across devices
- The auto-cleanup logic in `services/sync.ts:getServerUrl()` handles port-based URL correction but only runs on app mount

## Architecture / Proposed Approach
The root cause is likely **localStorage divergence**: each PC/browser stores its own `pointagepro_server_url` and cached sessions. The fix requires:
1. **Force server-authoritative sessions on initial load** — always pull from `/api/sync` on mount, merge with local (server wins for missing sessions)
2. **Unify server URL detection** — use relative URL (`''`) via nginx proxy so all devices hit same backend regardless of IP
3. **Ensure SSE reconnection pulls full state** — on SSE connect, trigger a full `pullState()` if local session count differs from server

## Step-by-Step Tasks

### Task 1: Diagnose localStorage differences across devices
**File**: `services/sync.ts` (read-only inspection)
**Action**: Add debug logging to `getServerUrl()` and `pullState()` to see what each device sends
```typescript
// In getServerUrl(), add:
console.log('[Sync Debug] getServerUrl:', { port: window.location.port, raw: localStorage.getItem('pointagepro_server_url'), normalized: normalized });

// In pullState(), add:
console.log('[Sync Debug] pullState called, url:', url);
```
**Verification**: Open browser console on PC1 and PC2, compare logs.

### Task 2: Force server-authoritative initial pull (fix race condition)
**File**: `App.tsx` (lines 336-344)
**Current**: Two `useEffect` pulls race; `pullInProgress` guard in `sync.ts` blocks second call
**Fix**: Single guaranteed pull with `resetPullGuard()` before, await completion, then start SSE
```typescript
// Replace both useEffect pulls (lines 325-344) with:
useEffect(() => {
  let cancelled = false;
  setPushContext(serverUrl, clientIdRef.current);
  (async () => {
    await flushNow();
    resetPullGuard(); // Ensure guard is clear
    const remote = await pullState(serverUrl);
    if (!cancelled && remote) applyRemoteState(remote);
    // Start SSE after initial pull completes
    if (syncEnabled && !cancelled) {
      const unsub = subscribeSSE(serverUrl, handleSSEEvent);
      return () => unsub();
    }
  })();
  return () => { cancelled = true; };
}, []); // Run once on mount
```
**Verification**: `npm run build` passes; both PCs show 9 sessions on first load.

### Task 3: Use relative API URL (nginx proxy) by default
**File**: `services/sync.ts` — `normalizeServerUrl()` and `getServerUrl()`
**Change**: Default to `''` (same-origin) when accessed via frontend port 8080, so all devices use nginx proxy `/api/* → backend:3025`
```typescript
// In getServerUrl(), ensure:
if (!raw) {
  if (typeof window !== 'undefined' && window.location.port === '8080') {
    return ''; // nginx proxy
  }
  return 'http://localhost:3025'; // fallback for direct backend access
}
```
**Verification**: Both PCs show `localStorage.getItem('pointagepro_server_url') === ''` after reload.

### Task 4: SSE reconnection triggers full state sync
**File**: `services/sync.ts` — `subscribeSSE()` 
**Add**: On SSE `open` event, if local session count < server count, call `pullState()`
```typescript
// In subscribeSSE handler, add:
eventSource.onopen = () => {
  if (syncEnabled) {
    const localCount = JSON.parse(localStorage.getItem('pointagepro_sessions_v1') || '[]').length;
    pullState(baseUrl).then(remote => {
      if (remote && remote.sessions.length > localCount) {
        applyRemoteState(remote); // Server has more sessions
      }
    });
  }
};
```
**Verification**: Disconnect/reconnect network tab → sessions sync.

### Task 5: Add "Force Sync" button in Settings for manual recovery
**File**: `components/SettingsWindow.tsx`
**Add**: Button calling `sync.pullNow()` then `applyRemoteState()`
```typescript
<button onClick={async () => {
  const remote = await pullState(getServerUrl());
  if (remote) applyRemoteState(remote);
  showAlert('Sync forcé effectué', { type: 'success' });
}}>
  🔄 Forcer la synchronisation complète
</button>
```
**Verification**: Click button → toast "Sync forcé effectué" → session list updates.

### Task 6: Verify PostgreSQL is single source of truth
**Command**: 
```bash
docker exec pointagepro-db psql -U pointagepro -d pointagepro_db -c "SELECT id, invoiceNumber, updated_at FROM sessions ORDER BY updated_at DESC;"
```
**Expected**: 9 rows, F26-051 present with recent `updated_at`.

### Task 7: Test multi-PC scenario
**Steps**:
1. PC1: Open `http://<SERVER_IP>:8080` → note session count
2. PC2: Open `http://<SERVER_IP>:8080` → note session count
3. Both should show 9 sessions
4. Create new session on PC1 → should appear on PC2 within 3s (SSE)
5. Refresh both → both show 10 sessions

## Tests / Validation

| Test | Command / Action | Expected Output |
|------|------------------|-----------------|
| Backend health | `curl http://<IP>:3025/api/health` | `{"ok":true,"db":"postgres"}` |
| API sync (9 sessions) | `curl http://<IP>:8080/api/sync | jq '.sessions.length'` | `9` |
| F26-051 present | `curl http://<IP>:8080/api/sync | jq '.sessions[] | select(.invoiceNumber=="F26-051")'` | Object with F26-051 |
| localStorage URL | Browser console: `localStorage.getItem('pointagepro_server_url')` | `""` (empty = nginx proxy) |
| SSE connection | Browser console: Network tab → `/api/events` → status 200, `retry: 3000` | Connected |
| Multi-PC sync | Open on 2 PCs, create session on PC1 | Appears on PC2 within 3s |

## Risks, Tradeoffs, Open Questions

| Risk | Mitigation |
|------|------------|
| `pullState()` guard blocks legitimate concurrent pulls | `resetPullGuard()` only on initial mount; subsequent pulls use normal guard |
| Relative URL `''` fails if nginx proxy misconfigured | Fallback to `localhost:3025` in `getServerUrl()`; health check verifies proxy |
| SSE reconnection storm on many clients | Add debounce (2s) before `pullState()` on `onopen` |
| localStorage `pointagepro_sessions` stale data | `applyRemoteState()` merges server→local (server wins for new sessions) |

## Open Questions
1. Should we persist `pointagepro_server_url` per-device or force relative always?
2. Do we need a version/timestamp in `/api/sync` response for cache invalidation?
3. Is the backup container affecting DB writes? (Unlikely — read-only pg_dump)