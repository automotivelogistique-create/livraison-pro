# Plan: Fix CORS/Timeout Blocking /api/sync Requests on Mobile

## Root Cause Analysis

The frontend at `http://localhost:8080` (or host IP:8080) makes **cross-origin requests** to `http://172.22.224.1:3025/api/sync`. The mobile device cannot reach `172.22.224.1` (VPN/WSL2 virtual interface), so:

1. **OPTIONS preflight hangs in `(pending)`** — the target IP is unreachable
2. **POST times out at 15s** — `AbortController` fires → request cancelled
3. **Chrome shows "Provisional headers are shown"** — client-side abort

**CORS middleware and `0.0.0.0` binding are already correct** in `server.cjs:310-317,450`. The issue is the frontend bypassing the Nginx reverse proxy by using a direct host IP.

## Key Fact

The Nginx config already proxies `/api/` → `http://backend:3025` (same-origin). Using **relative URLs** (`/api/sync`) eliminates CORS entirely. The code just needs to support empty `serverUrl` for same-origin mode.

## Changes Required

### 1. Enable same-origin mode (empty serverUrl → relative URLs)

**`services/sync.ts`** — Remove early-return guards that block empty URLs:

- **L342 `flushNow`**: Change `if (flushRunning || !ctxUrl) return;` → allow empty `ctxUrl`
- **L423 `enqueuePush`**: Change `if (!ctxUrl) return;` → allow empty `ctxUrl`  
- **L394 `setPushContext`**: Change `if (url) ctxUrl = url;` → always set `ctxUrl` (even if `""`)

`pushDelta` (L280), `pullState` (L252), and `subscribeSSE` (L492) already handle empty `baseUrl` correctly — `"".replace(/\/$/, '')` produces `""`, and `"${url}/api/sync"` becomes `"/api/sync"` (relative = same-origin). No changes needed there.

### 2. SyncContext — Allow empty serverUrl

**`services/SyncContext.tsx`** — Change guards from checking falsy `serverUrl` to checking explicit `null`:

- **L84, L127**: `getServerUrl()` already returns `""` for empty localStorage — fine
- **L126-137 `applyServerUrl`**: When `normalized` is `""`, still call `setPushContext("", ...)` and `flushNow()` to set up relative-URL sync
- **L145 `pullNow`**: Change `if (!syncEnabled || !serverUrl) return;` → allow `serverUrl === ""`
- **L155 `forcePullNow`**: Same — allow empty `serverUrl`
- **L275 SSE effect**: Change `if (!syncEnabled || !serverUrl)` → allow empty
- **L310 poll**: Change `if (!syncEnabled || !serverUrl) return;` → allow empty
- **L322 auto-detect**: Add same-origin health check: `checkServerHealth('')` → probes `/api/health` via relative URL

### 3. autoDetectServerUrl — Check same-origin first

**`services/sync.ts` L136-192** — Before scanning network IPs, test same-origin:
```javascript
if (typeof window !== 'undefined') {
  candidates.push('');  // empty = relative URL = same origin via Nginx proxy
}
```
`checkServerHealth('')` will fetch `/api/health` (relative), which goes through Nginx → backend. If it responds, use same-origin mode (no CORS, no IP needed).

### 4. Timeout tuning

**`services/sync.ts`** — Increase for mobile network robustness:

- **`pushDelta` L282**: 15000 → 30000 (30s for POST with multiple DB queries)
- **`pullState` L254**: 15000 → 30000 (30s for GET with full state payload)
- **`checkServerHealth` L312**: Keep 5000 (health check should be fast)

### 5. Nginx proxy timeouts

**`frontend/nginx.conf` L8-15** — Add explicit timeouts to prevent premature proxy closure:

```nginx
location /api/ {
    proxy_pass http://backend:3025;
    proxy_read_timeout 60s;      # ADD
    proxy_connect_timeout 10s;   # ADD
    proxy_send_timeout 60s;      # ADD
    ...
}
```

### 6. Reduce polling frequency

**`services/SyncContext.tsx` L310-315** — Reduce from 3s to 30s. SSE handles real-time updates; polling is a last-resort fallback.

```diff
- const pollInterval = setInterval(() => {
-   ...pullNow();
- }, 3000);
+ }, 30000);
```

### 7. Network error UX

**`services/SyncContext.tsx`** — When `pushDelta` returns `false` (network failure), set `syncConnected(false)` and show a notification. Currently no user feedback when sync fails.

## Files to Modify

| File | Lines | Change |
|------|-------|--------|
| `services/sync.ts` | L282 | Timeout 15s → 30s |
| `services/sync.ts` | L254 | Timeout 15s → 30s |
| `services/sync.ts` | L340-345 | `setPushContext` always set ctxUrl |
| `services/sync.ts` | L419-434 | `enqueuePush` allow empty ctxUrl |
| `services/sync.ts` | L438-440 | `flushNow` allow empty ctxUrl |
| `services/sync.ts` | L136-145 | `autoDetectServerUrl` try same-origin first |
| `services/SyncContext.tsx` | L126-137 | `applyServerUrl` support empty serverUrl |
| `services/SyncContext.tsx` | L145, L155 | `pullNow`/`forcePullNow` allow empty serverUrl |
| `services/SyncContext.tsx` | L275, L310, L322 | Effects allow empty serverUrl |
| `frontend/nginx.conf` | L8-15 | Add proxy timeouts |

## Validation

1. **Same-origin mode**: Access `http://localhost:8080`, set server URL to empty → verify `POST /api/sync` resolves via Nginx proxy (Network tab: no CORS preflight, 200 OK in <100ms)
2. **OPTIONS preflight**: Verify disappears from Network tab when using relative URLs
3. **Timeout**: Simulate slow server — verify 30s timeout doesn't fire for normal operations
4. **Polling**: Verify polling interval is 30s (not 3s)
5. **Auto-detect**: Verify `autoDetectServerUrl()` tries same-origin `/api/health` first
6. **Tests**: Run `npx vitest run` — all 28 tests must pass
7. **Docker**: Rebuild and restart both containers; verify health check passes
