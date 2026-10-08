# Plan: Fix Colis Synchronization Across Devices

## Problem Statement

Colis modifications (quantity per package, number of packages, palette assignment) made on one device do NOT propagate to other devices via SSE. Scan additions/deletions and invoice item edits sync correctly in real-time, but colis updates are silently dropped on the receiving device.

## Root Cause Analysis

### Issue 1: mergeSessionData colis merge order (PRIMARY - CRITICAL)

File: services/utils/merge.ts, line 27

`	ypescript
colis: { ...(remote.colis || {}), ...(local.colis || {}) }
`
Local colis overrides remote colis for ALL keys. When device B receives SSE from device A, device B stale local colis overrides the remote update.

### Issue 2: Null guards (SECONDARY)
File: services/utils/merge.ts, lines 11 and 18
local.scannedItems.forEach crashes if scannedItems is undefined
local.invoiceItems.forEach crashes if invoiceItems is undefined

### Issue 3: Race in push effect (KNOWN)
File: services/SyncContext.tsx, line 384
Push effect uses stale sessions closure instead of sessionsRef.current

### Issue 4: No colis prune support (MISSING)
ColisGroupLine has no id field for prune tracking.

## Implementation Steps

Step 1: Fix colis merge + null guards in services/utils/merge.ts
  1a. Replace colis spread with shallow merge (remote wins)
  1b. Add null guards with || [] on lines 11 and 18

Step 2: Fix race in push effect in services/SyncContext.tsx
  2a. Use sessionsRef.current instead of sessions in push effect
  2b. Merge persistence + push effects into single effect

Step 3: Clean up handleUpdateColis in SessionDetailPage.tsx
  Remove redundant enqueuePush/broadcastLocalSync calls

Step 4: Add colis prune support (Option 3 - add id to ColisGroupLine)
  A. Add id?: string to ColisGroupLine in types.ts
  B. Generate ids when creating colis lines
  C. Add colisIds to pruneStore in services/sync.ts
  D. Handle colis-pruned in SyncContext.applyRemoteState
  E. Extend sync_session_prunes schema in server.cjs
  F. Update recordPrunes + getPersistentPrunes + upsertSessionMerged
  G. Call addSessionPrunes for deleted colis lines in SessionDetailPage

Step 5: Minimize sync latency
  A. SSE debounce: 500ms to 100ms
  B. Poll interval: 30s to 10s
  C. Heartbeat: 15s to 10s
  Result: latency drops from ~2-3s to ~100-300ms

Step 6: 11 colis-sync tests

## Implementation Order

Phase 1 - Critical Fixes (Steps 1-3)
  1. services/utils/merge.ts
  2. services/SyncContext.tsx
  3. components/SessionDetailPage.tsx

Phase 2 - Prune Support (Step 4)
  4a. types.ts
  4b. services/utils/merge.ts
  4c. services/colis.ts
  4d. components/ReconciliationTable.tsx
  4e. services/sync.ts
  4f. services/SyncContext.tsx
  4g. server.cjs

Phase 3 - Latency (Step 5)
  5a. services/SyncContext.tsx
  5b. server.cjs

Phase 4 - Tests (Step 6)
  6. test/sync.test.ts

## Files to Modify

| File | Changes |
|------|---------|
| services/utils/merge.ts | colis merge + null guards + preserve IDs |
| services/SyncContext.tsx | merge effects + sessionsRef + debounce + poll + colis-pruned |
| components/SessionDetailPage.tsx | clean handleUpdateColis + addSessionPrunes colis |
| types.ts | Add id?: string to ColisGroupLine |
| services/colis.ts | Preserve IDs in computeColisGroups |
| components/ReconciliationTable.tsx | Generate ID at line creation |
| services/sync.ts | pruneStore colis + persistPending + heartbeat 10s |
| server.cjs | colis prune schema + merge logic |
| test/sync.test.ts | 11 colis-sync tests |

## Decision Log

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Colis merge | Shallow merge (remote wins) | Consistent with server-side upsertSessionMerged |
| Colis prune ID | Option 3: add id?: string | Robust, consistent with InvoiceItem/ScannedItem |
| SSE debounce | 100ms | Balances responsiveness vs server load |
| Poll interval | 10s | Reduces load vs 5s |
| Heartbeat | 10s | Reduces proxy timeout risk |

## Validation Points

Phase 1: Manual test 2 devices - colis modification under 300ms
Phase 2: Colis deletion persists (no resurrection after refresh)
Phase 3: Server load acceptable, no SSE flood
Phase 4: All 11 tests pass + end-to-end manual test

## Acceptance Criteria

1. Colis modifications propagate via SSE within 100-300ms
2. Non-modified colis rows preserved on receiving device
3. Colis deletion propagates and persists (no resurrection)
4. All 28 existing tests pass
5. 11 new colis-sync tests pass
6. Latency under 300ms normal, under 10s fallback
7. Cross-platform web->APK sync works