# Diagnostic: Blank Page on "Session de Livraison"

## Problem Description
On application startup (web or APK), when opening a session, a blank page appears titled "session de livraison" (Session Detail). The page renders but shows no content. Refreshing doesn't help.

## Root Cause Analysis

### Primary Root Cause: Race Condition in SessionDetailPage

**Location**: `components/SessionDetailPage.tsx:683-685`

```typescript
if (!activeSessionId) {
    return null;
}
```

**The race condition:**
1. User navigates to `/sessions/{sessionId}` route
2. `Router.tsx:140` renders `<SessionDetailPageWrapped />` with `sessionId` from URL params
3. `SessionDetailPage` reads `sync.activeSessionId` from `SyncContext` — this is `null` on first render
4. Component hits `if (!activeSessionId) return null;` → **returns null (blank page)**
5. The `useEffect` at line 129-143 that would set `activeSessionId` fires AFTER the first render
6. React re-renders, but by then the component has already returned `null`

**This is a render-before-state race condition. The component needs synchronous access to the session ID, not async via useEffect.**

### Secondary Root Cause: SessionsPage Doesn't Use SyncContext

**Location**: `components/SessionsPage.tsx:27`

```typescript
const [sessions, setSessions] = useState<any[]>([]); // Injected via props in real app
```

**The problem:**
- `SessionsPage` initializes `sessions` as an empty array `[]`
- It passes `sessions={[]}` (line 97) to `SessionList` — this is hardcoded empty
- When user clicks a session in `SessionList`, it calls `navigate('/sessions/${session.id}')`
- But the session list is empty because it never reads from `sync.sessions`
- Even if it read from `SyncContext`, the `SessionDetailPage` would still need `sync.activeSessionId` to be set

### Tertiary Issue: Two Competing App Implementations

There are **two** App implementations:
- `App.tsx` — The original monolithic App with its own state management (1288+ lines)
- `components/SessionDetailPage.tsx` + `components/SessionsPage.tsx` — Router-based pages used by `Router.tsx`

The `Router.tsx` (used by `index.tsx`) renders `SessionsPage` → `SessionDetailPage`, but:
- `SessionsPage` doesn't connect to `SyncContext` properly (empty sessions array)
- `SessionDetailPage` has the `activeSessionId` race condition
- The old `App.tsx` is never directly rendered by the router (only via `<AppPageWrapped />` at `/app` route)

## Impact
- Users see a blank white page when opening any session
- Navigation to `/sessions/{id}` always results in blank
- The "session de livraison" title appears in browser tab but page is empty
- Happens consistently across web and APK (same codebase)

## Diagnostic Evidence

### File: `components/SessionDetailPage.tsx`
- Line 57-58: `const { sessionId } = useParams<{ sessionId: string }>()` — reads URL param
- Line 61: `const sync = useSync()` — gets context
- Line 87: `const activeSessionId = sync.activeSessionId` — reads from context (null initially)
- Line 83: `const sessions = sync.sessions` — reads sessions from context
- Line 129-143: useEffect that finds session by `sessionId` and calls `setActiveSessionId` — **fires AFTER render**
- Line 683-685: `if (!activeSessionId) return null;` — **THE BLANK PAGE TRIGGER**

### File: `components/SessionsPage.tsx`
- Line 27: `const [sessions, setSessions] = useState<any[]>([])` — local empty state
- Line 97: `sessions={sessions}` — passes empty array to SessionList
- Line 33: `navigate('/sessions/${session.id}')` — navigates but sessions list is empty

### File: `services/SyncContext.tsx`
- Line 96: `const [activeSessionId, setActiveSessionId] = useState<string | null>(() => loadActiveSessionId())` — lazily loads from localStorage
- If no session ID was previously saved, this returns `null`

## User Preferences (Confirmed)
1. **Architecture**: Option A — Fix Router/SessionDetailPage (keep existing router architecture)
2. **Loading UX**: Spinner — Show "Chargement de la session..." during initialization
3. **Offline**: Offline-first — SessionDetailPage reads from `sync.sessions` (localStorage)
4. **Tests**: Run existing test suite (39 tests: merge, sync, colis-sync, server, deletion)

## Fix Recommendations (NO CODE CHANGES — planning only)

### Fix 1: SessionDetailPage — Replace `return null` with loading spinner
At `SessionDetailPage.tsx:683-685`, replace:
```typescript
if (!activeSessionId) {
    return null;
}
```
With:
```typescript
if (!activeSessionId) {
    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
            <div className="text-center">
                <div className="w-12 h-12 border-4 border-indigo-200 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                <p className="text-slate-600">Chargement de la session...</p>
            </div>
        </div>
    );
}
```

### Fix 2: SessionDetailPage — Set activeSessionId synchronously from URL param
Replace the useEffect at `SessionDetailPage.tsx:129-143` to add a guard checking `sync.activeSessionId !== session.id` to prevent redundant state updates:
```typescript
useEffect(() => {
    if (sessionId) {
      const session = sessions.find(s => s.id === sessionId);
      if (session) {
        if (sync.activeSessionId !== session.id) {
          setActiveSessionId(session.id);
          setInvoiceItems(session.invoiceItems || []);
          setScannedItems(session.scannedItems || []);
          setColisMap(session.colis || {});
          setCurrentPalette(loadPersistedPalette(session.id));
        }
      } else {
        navigate('/sessions');
      }
    }
  }, [sessionId, sessions, sync.activeSessionId, navigate, setActiveSessionId, setInvoiceItems, setScannedItems, setColisMap]);
```

### Fix 3: SessionsPage — Connect to SyncContext
Replace the local empty sessions state at `SessionsPage.tsx:27` with:
```typescript
const sync = useSync();
const sessions = sync.sessions;  // Use context sessions instead of local empty array
```
Remove `const [sessions, setSessions] = useState<any[]>([])` entirely.

### Fix 4: SessionsPage — Use sync handlers for CRUD operations
Replace placeholder handlers (`handleAddSession`, `handleUpdateSession`, `handleDeleteSession`, `handleCloseSession`, `handleReopenSession`) with calls to `sync.addSession`, `sync.updateSession`, `sync.deleteSession`, `sync.closeSession`, `sync.reopenSession` respectively.

## Verification Steps
1. Start dev server: `npm run dev`
2. Navigate to `/sessions/{any-session-id}` directly
3. Observe spinner loading state (not blank page)
4. Verify session data loads correctly after spinner
5. Navigate from SessionsPage to a session via click
6. Verify sessions list is populated from SyncContext (not empty)
7. Run existing test suite: `npm test` — all 39 tests should pass
8. Test on Android APK: verify same behavior on mobile

## Test Suite to Run
- `test/merge.test.ts` — 11 merge tests
- `test/sync.test.ts` — 9 sync tests (may need adjustment)
- `test/colis-sync.test.ts` — 11 colis-sync tests
- `test/server.test.ts` — server API tests
- `test/deletion.test.ts` — deletion/prune tests
Total: 39 tests expected to pass

## Related Files
- `components/SessionDetailPage.tsx` — main broken component (lines 87, 129-143, 683-685)
- `components/SessionsPage.tsx` — does not use SyncContext (line 27, 97)
- `services/SyncContext.tsx` — provides `activeSessionId` and `setActiveSessionId` (lines 96, 416-429)
- `services/Router.tsx` — routes to SessionDetailPage with URL param (line 140)
- `App.tsx` — monolithic App that has working `openSession` (line 1168-1176)
- `test/sync.test.ts` — existing sync tests that may need updating
