# Plan: Fix Critical Production Blockers + Infinite Fetch Loop + robots.txt

## Problem Analysis

The diagnostic (DIAGNOSTIC_FINAL_V2.md) reveals **5 critical production blockers** that must be fixed before the infinite fetch loop and robots.txt issues. The app is currently **not deployable to production**.

### Critical Blockers (Must Fix First)

| # | Issue | File | Root Cause |
|---|-------|------|------------|
| **1** | **Backend server.cjs is UTF-16 LE + BOM** | `server.cjs` | File encoding corruption - `node server.cjs` throws SyntaxError |
| **2** | **Manual item addition - NO server sync** | `App.tsx:1090-1112` | Handler missing `sync.updateSession` + `enqueuePush` |
| **3** | **Colis modification - stale closure** | `App.tsx:1114-1120` | Uses stale `colisMap` closure, no validation |
| **3** | **Colis modification - NO server sync** | `App.tsx:1114-1120` | Handler doesn't call `sync.updateSession` or `enqueuePush` |
| **4** | **Palette assignment - partial sync** | `App.tsx:1122-1153` | Only syncs `paletteStates`, omits `colisMap` + `scannedItems` |
| **5** | **SyncContext.updateSession uses stale ref** | `SyncContext.tsx:498` | Uses `sessionsRef.current` instead of `sessions` state |

### Root Cause: Architecture Duplication
- **App.tsx** = Main view with full local state (invoiceItems, scannedItems, colisMap, paletteStates)
- **SessionDetailPage.tsx** = Detail view with correct handlers (validation, pruning, sync)
- **SyncContext** = Single Source of Truth but `updateSession` reads stale `sessionsRef.current`
- **No bridge**: App.tsx handlers modify local state but don't propagate correctly to SyncContext → server

### Secondary Issues (Already Partially Addressed)
1. **Infinite fetch loop** (POST /api/sync) - flushNow retries indefinitely
2. **robots.txt serving issue** - SPA fallback serves index.html instead of text/plain

## Solution Design

### Phase 1: Fix Backend Server Encoding (BLOCKER #1)
**File: `pointage-pro---livraison/server.cjs`**
- Convert from UTF-16 LE + BOM to UTF-8
- Verify `node server.cjs` runs without SyntaxError

### Phase 2: Fix SyncContext.updateSession Stale Ref (BLOCKER #5)
**File: `pointage-pro---livraison/services/SyncContext.tsx`**
- Line 498: Replace `sessionsRef.current.find()` with `sessions.find()` (use state, not ref)
- This ensures `updateSession` reads current state when building push payload

### Phase 3: Consolidate Handlers - Use SessionDetailPage Logic in App.tsx (BLOCKERS #2, #3, #4)
**File: `pointage-pro---livraison/App.tsx`**
Replace broken handlers with correct logic from `SessionDetailPage.tsx`:
- **handleManualAddItem** (App.tsx:1090-1112) → Copy from SessionDetailPage.tsx:573-616
- **handleUpdateColis** (App.tsx:1114-1120) → Copy from SessionDetailPage.tsx:400-447
- **handleAssignPalette** (App.tsx:1122-1153) → Copy from SessionDetailPage.tsx:494-553

Key fixes needed:
- Add validation (`validateColisData`)
- Add palette closed state check
- Add `lineId` parameter for precise targeting
- Use functional setState callbacks (`setColisMap`, `setScannedItems`)
- Call `sync.updateSession` with full payload (colisMap + scannedItems + paletteStates)
- Add `reduceScansByQty` for removed colis lines
- Add `addSessionPrunes` for prune tracking

### Phase 4: Fix SyncContext Infrastructure
**File: `pointage-pro---livraison/services/SyncContext.tsx`**
- Line 125-139: Fix `setColisMap` wrapper to use functional update correctly
- Ensure all setters properly call `enqueuePush` with complete session data

### Phase 5: Fix Infinite Fetch Loop (Already Planned)
**Files: `services/sync.ts`, `services/SyncContext.tsx`**
- Add failure tracking, exponential backoff, MAX_RETRIES to `flushNow()`
- Remove redundant `flushNow()` calls in SyncContext

**Detailed Implementation for `services/sync.ts`:**

**1. Add constants and tracking structures (after `entityQueue` declaration, before `flushNow`):**
```javascript
// --- Failure tracking & backoff configuration ---
const failureCount = new Map<string, number>();
const MAX_RETRIES = 5;
const RETRY_BASE_DELAY = 2000; // 2 seconds base
const MAX_RETRY_DELAY = 60000; // 60 seconds max

const DEAD_LETTER_KEY = 'pointagepro_dead_letter_v1';

function getRetryDelay(failureCount: number): number {
  const delay = RETRY_BASE_DELAY * Math.pow(2, failureCount - 1);
  return Math.min(delay, MAX_RETRY_DELAY);
}
```

**2. Add dead letter queue persistence functions:**
```javascript
function getDeadLetters(): Array<{ sessionId: string; payload: any; errorCount: number; lastError: string; timestamp: number }> {
  try {
    const raw = localStorage.getItem('pointagepro_dead_letter_v1');
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveDeadLetters(deadLetters: Array<{ sessionId: string; payload: any; errorCount: number; lastError: string; timestamp: number }>) {
  try {
    localStorage.setItem('pointagepro_dead_letter_v1', JSON.stringify(deadLetters));
  } catch {
    /* ignore */
  }
}

function addToDeadLetter(sessionId: string, payload: any, errorCount: number, lastError: string) {
  const deadLetters = getDeadLetters();
  deadLetters.push({
    sessionId,
    payload,
    errorCount,
    lastError,
    timestamp: Date.now(),
  });
  try {
    localStorage.setItem('pointagepro_dead_letter_v1', JSON.stringify(deadLetters));
  } catch {
    /* ignore */
  }
}

export function getDeadLetterQueue() {
  return getDeadLetters();
}

export function retryDeadLetter(sessionId: string) {
  const deadLetters = getDeadLetters();
  const idx = deadLetters.findIndex(d => d.sessionId === sessionId);
  if (idx >= 0) {
    const item = deadLetters[idx];
    deadLetters.splice(idx, 1);
    saveDeadLetters(deadLetters);
    // Re-enqueue for retry
    sessionSnapshots.set(sessionId, item.payload);
    failureCount.set(sessionId, 0);
    flushNow();
  }
}

function clearDeadLetter(sessionId: string) {
  const deadLetters = getDeadLetters().filter(d => d.sessionId !== sessionId);
  saveDeadLetters(deadLetters);
}

function getRetryDelay(failureCount: number): number {
  const delay = RETRY_BASE_DELAY * Math.pow(2, failureCount - 1);
  return Math.min(delay, MAX_RETRY_DELAY);
}
```

**3. Update `flushNow()` to use failure tracking and exponential backoff:**

Key changes to `flushNow()`:
- Track `failureCount` per sessionId
- On failure: increment count, if >= MAX_RETRIES → move to dead letter queue, remove from sessionSnapshots
- On success: reset failure count for that session
- Add exponential backoff delay between retries using `setTimeout`
- Use `pushFailed` flag + delay before continuing loop

```javascript
export async function flushNow(): Promise<void> {
  if (flushRunning) return;
  flushRunning = true;
  try {
    let pushFailed = false;
    do {
      for (const [sid, snapshot] of Array.from(sessionSnapshots.entries())) {
        const prunes = pruneStore.get(sid);
        let payload = snapshot;
        if (prunes && (prunes.scanIds.size > 0 || prunes.invoiceIds.size > 0 || prunes.colisIds.size > 0)) {
          payload = {
            ...snapshot,
            _pruneScanIds: Array.from(prunes.scanIds),
            _pruneInvoiceIds: Array.from(prunes.invoiceIds),
            _pruneColisIds: Array.from(prunes.colisIds),
          };
        }
        const ok = await pushDelta(ctxUrl, 'session', payload, ctxClientId);
        if (ok) {
          sessionSnapshots.delete(sid);
          failureCount.delete(sid); // Reset on success
        } else {
          const failures = (failureCount.get(sid) || 0) + 1;
          failureCount.set(sid, failures);
          if (failures >= MAX_RETRIES) {
            // Move to dead letter queue
            addToDeadLetter(sid, snapshot, failures, 'Max retries exceeded');
            sessionSnapshots.delete(sid);
            failureCount.delete(sid);
            console.warn(`[sync] Session ${sid} moved to dead letter after ${MAX_RETRIES} failures`);
          } else {
            pushFailed = true;
            break; // Exit for loop, will retry after delay
          }
        }
      }
      if (pushFailed) {
        // Exponential backoff before next attempt
        const maxFailures = Math.max(...Array.from(failureCount.values()));
        if (maxFailures > 0) {
          const delay = getRetryDelay(maxFailures);
          console.log(`[sync] Push failed, retrying in ${delay}ms (attempt ${maxFailures}/${MAX_RETRIES})`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
        pushFailed = false;
        continue; // Skip entityQueue processing, retry sessions first
      }

      while (entityQueue.length > 0) {
        const entry = entityQueue[0];
        const ok = await pushDelta(ctxUrl, entry.type as any, entry.payload, ctxClientId);
        if (!ok) {
          pushFailed = true;
          break;
        }
        entityQueue.shift();
      }
      if (pushFailed) break;

      // If new snapshots were enqueued during this flush cycle (by concurrent
      // enqueuePush calls that found flushRunning=true), loop again to ensure
      // they are sent with their prune data attached.
    } while (sessionSnapshots.size > 0 && !pushFailed);
  } finally {
    flushRunning = false;
    persistPending();
  }
}
```

**4. Export dead letter functions for future UI:**
```javascript
export { getDeadLetterQueue, retryDeadLetter, clearDeadLetter };
```

### Phase 6: Fix robots.txt Serving (Already Planned)
**File: `server.cjs`**
- Add explicit `/robots.txt` route before SPA fallback

## Implementation Tasks

### Phase 1: Backend Encoding Fix (Do First)
- [ ] Convert `server.cjs` from UTF-16 LE + BOM to UTF-8
- [ ] Verify `node server.cjs` runs without SyntaxError

### Phase 2: SyncContext Stale Ref Fix
- [ ] SyncContext.tsx line 498: Replace `sessionsRef.current.find(s => s.id === id)` with `sessions.find(s => s.id === id)`

### Phase 3: Consolidate App.tsx Handlers (Critical)
- [ ] Replace `handleManualAddItem` (App.tsx:1090-1112) with SessionDetailPage logic
- [ ] Replace `handleUpdateColis` (App.tsx:1114-1120) with SessionDetailPage logic  
- [ ] Replace `handleAssignPalette` (App.tsx:1122-1153) with SessionDetailPage logic
- [ ] Add `validateColisData` import and usage
- [ ] Add `reduceScansByQty` import and usage
- [ ] Add `addSessionPrunes` import and usage

### Phase 4: SyncContext Infrastructure
- [ ] Fix `setColisMap` wrapper (line 125-139) to use correct functional update pattern
- [ ] Verify all setters properly call `enqueuePush`

### Phase 5: Infinite Fetch Loop Fix
- [ ] Add `failureCount` Map, `MAX_RETRIES = 5`, `RETRY_BASE_DELAY = 2000`, `MAX_RETRY_DELAY = 60000` constants in `services/sync.ts`
- [ ] Add `failureCount` Map and `DEAD_LETTER_KEY` constant after `entityQueue` declaration
- [ ] Add `getRetryDelay()` helper function
- [ ] Add dead letter queue functions: `getDeadLetters()`, `saveDeadLetters()`, `addToDeadLetter()`, `getDeadLetterQueue()`, `retryDeadLetter()`, `clearDeadLetter()`
- [ ] Export `getDeadLetterQueue`, `retryDeadLetter`, `clearDeadLetter` for future UI
- [ ] Update `flushNow()` to:
  - Track `failureCount` per sessionId
  - On failure: increment count, if >= MAX_RETRIES → move to dead letter queue, delete from sessionSnapshots
  - On success: reset failure count for that session
  - Add exponential backoff delay between retries using `setTimeout` + `getRetryDelay()`
  - Use `pushFailed` flag + delay before continuing loop
- [ ] Remove redundant `flushNow()` calls in SyncContext.tsx (setColisMap wrapper, forcePullNow effect, online event listener)

### Phase 6: robots.txt Fix
- [ ] Add explicit `/robots.txt` route in `server.cjs` before SPA fallback

## Validation Plan

1. **Backend**: `node server.cjs` starts without SyntaxError
2. **Build**: `npm run build` succeeds
3. **APK**: `./gradlew assembleRelease` succeeds
4. **Manual sync test**: 
   - Add manual item → verify server receives update
   - Edit colis → verify server receives full session (colisMap + scannedItems + paletteStates)
   - Assign palette → verify colisMap + scannedItems + paletteStates all sync
5. **Network tab**: No infinite `/api/sync` polling at idle
6. **robots.txt**: `curl /robots.txt` returns text/plain

## Files to Modify

### Critical Blockers (Do First)
1. `pointage-pro---livraison/server.cjs` - UTF-8 encoding + robots.txt route
2. `pointage-pro---livraison/services/SyncContext.tsx` - Stale ref fix + handler fixes
3. `pointage-pro---livraison/App.tsx` - Replace 3 broken handlers with correct logic

### Secondary
4. `pointage-pro---livraison/services/sync.ts` - flushNow failure tracking + backoff
5. `pointage-pro---livraison/services/SyncContext.tsx` - Remove redundant flushNow calls

## Risk Assessment

### Critical Blockers (High Risk if Not Fixed)
- **Production undeployable** - backend won't start, sync doesn't work
- **Data loss risk** - stale refs push wrong data to server

### Secondary (Medium Risk)
- **Performance** - infinite fetch loop kills battery/CPU
- **SEO** - invalid robots.txt

## Rollback Plan
1. Revert individual file changes
2. Clear localStorage `pointagepro_pending_push_v1`
3. For server.cjs encoding: restore from git

## Problem Analysis

The application exhibits an infinite loop of `/api/sync` POST requests (visible in Network tab). Multiple factors contribute:

### Root Causes Identified

1. **`flushNow()` do...while loop retries indefinitely on failure** (sync.ts:453-499)
   - When `pushDelta` fails (network error), `pushFailed = true` breaks the inner loops
   - But items remain in `sessionSnapshots` Map
   - Next `flushNow()` call retries the same failed items
   - Multiple call sites trigger `flushNow()` continuously

2. **Multiple uncontrolled `flushNow()` call sites** (SyncContext.tsx):
   - Line 340: Initial pull - `flushNow()` → `pullState()`
   - Line 359: SSE reconnect - `flushNow()` → `pullState()`
   - Line 360: Capacitor resume - `flushNow()` → `pullState()`
   - Line 407: `online` event - `flushNow()`
   - Line 442: Debounced push - `flushNow()`
   - Line 133-134: `setColisMap` wrapper - `enqueuePush` → `flushNow()`
   - Line 508 in sync.ts: `online` event listener calls `flushNow()`

3. **No exponential backoff on failure** - immediate retries on network failure

4. **Missing cleanup of failed snapshots** - items stay in `sessionSnapshots` after failed push

## Solution Design

### Phase 1: Fix `flushNow()` - Add Exponential Backoff & Failure Handling (Issue 1)

**File: `pointage-pro---livraison/services/sync.ts`**

Changes to `flushNow()`:
- Track consecutive failures per session snapshot
- After N consecutive failures, stop retrying that specific snapshot (move to dead letter or clear)
- Add exponential backoff between retry attempts (not immediate retry)
- Add a maximum retry limit per item before giving up

### Phase 2: Reduce Uncontrolled `flushNow()` Calls (Issue 1)

**File: `pointage-pro---livraison/services/SyncContext.tsx`**

- Remove `flushNow()` from `setColisMap` wrapper (line 133-134) - debounced push already handles it
- Consolidate initial pull logic - avoid double flush on mount
- Remove `forcePullNow()` call in empty effect (line 400-402) - already handled by initial pull
- Add guard to prevent `flushNow()` during SSE reconnect if already running

### Phase 3: Add Failure Tracking & Dead Letter Queue (Issue 1)

**File: `pointage-pro---livraison/services/sync.ts`**

- Add `failureCount` Map to track consecutive failures per session ID
- After MAX_RETRIES (e.g., 5), move failed item to dead letter or clear it
- Reset failure count on successful push

### Phase 4: Add Exponential Backoff to `pushDelta` (Issue 1)

**File: `pointage-pro---livraison/services/sync.ts`**

- Add optional delay parameter to `pushDelta`
- Implement exponential backoff in `flushNow` between retries

### Phase 5: Fix robots.txt Serving (Issue 2)

**File: `pointage-pro---livraison/server.cjs`**

The SPA fallback at line 595-600 catches all routes including `/robots.txt` and serves `index.html`. Need to add explicit route BEFORE the SPA fallback.

Add explicit `/robots.txt` route:
```javascript
// Add BEFORE the SPA fallback (around line 595)
app.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *
Disallow: /api/
Allow: /`);
});
```

This must be placed before the `if (SERVE_STATIC)` block that contains the SPA fallback.

## Implementation Tasks

### Task 1: Fix `flushNow()` with Failure Tracking & Backoff (Issue 1)
- [ ] Add `failureCount` Map to track retries per session ID
- [ ] Add `MAX_RETRIES = 5` constant
- [ ] Add `RETRY_BASE_DELAY = 2000` (2 seconds base)
- [ ] On push failure: increment failure count, if >= MAX_RETRIES, delete from sessionSnapshots and log warning
- [ ] On push success: reset failure count for that session
- [ ] Add exponential backoff delay between retry attempts in the loop

### Task 2: Reduce Uncontrolled `flushNow()` Calls (Issue 1)
- [ ] Remove `flushNow()` from `setColisMap` wrapper (SyncContext.tsx:133-134)
- [ ] Remove `forcePullNow()` call in empty effect (SyncContext.tsx:400-402)
- [ ] Remove `flushNow()` from online event listener in SyncContext (line 407) - sync.ts already has one
- [ ] Guard initial pull to not call `flushNow()` if already running

### Task 3: Fix SSE Reconnect Logic (Issue 1)
- [ ] In `subscribeSSE` onReconnect, don't call `flushNow()` + `pullState()` if already connected
- [ ] Use a flag to prevent concurrent pullState calls during reconnect

### Task 4: Clean Up Dead Letter / Persistent Failures (Issue 1)
- [ ] After MAX_RETRIES exceeded, remove from `sessionSnapshots` and persist failure to localStorage for debugging
- [ ] Add manual "retry failed" button in Settings UI (future enhancement)

### Task 5: Fix robots.txt Serving (Issue 2)
- [ ] Add explicit `/robots.txt` route in `server.cjs` BEFORE the SPA fallback (around line 595)
- [ ] Route should return `text/plain` with proper robots.txt content
- [ ] Verify route is placed before the `if (SERVE_STATIC)` SPA fallback block

## Validation Plan

### Issue 1: Infinite Fetch Loop
1. **Manual Test**: 
   - Start app, verify no `/api/sync` requests in Network tab at idle
   - Make a change (scan, edit colis), verify single sync request
   - Disconnect network, make change, verify retries with backoff (not immediate)
   - Reconnect network, verify sync completes

2. **Automated Test**:
   - Add test for `flushNow` failure handling with mocked `pushDelta` returning false
   - Verify failure count increments and item removed after MAX_RETRIES
   - Verify dead letter queue receives item after MAX_RETRIES exceeded
   - Verify `getDeadLetterQueue()` returns failed items
   - Verify `retryDeadLetter()` re-enqueues item for retry

3. **Exponential Backoff Test**:
   - Mock `pushDelta` to fail 3 times then succeed
   - Verify delays: ~2s, ~4s, ~8s between retries
   - Verify success resets failure count

### Issue 2: robots.txt
1. **Manual Test**:
   - `curl http://localhost:8080/robots.txt` returns proper `text/plain` content
   - Verify content: `User-agent: *`, `Disallow: /api/`, `Allow: /`
   - Validate with robots.txt validator tool

## Files to Modify

### Issue 1 (Infinite Fetch Loop)
1. `pointage-pro---livraison/services/sync.ts` - Core fix (flushNow, failure tracking, backoff)
2. `pointage-pro---livraison/services/SyncContext.tsx` - Remove redundant flushNow calls

### Issue 2 (robots.txt)
3. `pointage-pro---livraison/server.cjs` - Add explicit /robots.txt route before SPA fallback

## Risk Assessment

### Issue 1 (Infinite Fetch Loop)
- **Low Risk**: Changes are localized to sync module
- **Medium Risk**: Removing `flushNow()` from setColisMap could delay colis sync - mitigated by debounced push (500ms)
- **Low Risk**: Exponential backoff adds delay but prevents server overload
- **Low Risk**: Dead letter queue adds localStorage writes but minimal overhead

### Issue 2 (robots.txt)
- **Very Low Risk**: Simple static route addition
- **No Risk**: Does not affect any existing API endpoints or functionality
- **Low Risk**: Only serves static text content

## Rollback Plan

### Issue 1
If issues arise:
1. Revert sync.ts and SyncContext.tsx changes
2. Clear localStorage `pointagepro_pending_push_v1` to reset pending state

### Issue 2
If issues arise:
1. Remove the `/robots.txt` route from server.cjs
2. Restart backend container