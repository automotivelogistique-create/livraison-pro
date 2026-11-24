# Pointage Pro - Livraison Analysis & Planning Document

## Executive Summary
This document summarizes application testing results, identifies all anomalies detected, and presents a prioritized plan for fixes.

---

## 1. Current Application State

### 1.1 Deployment Status
- Frontend: Running in Docker (pointagepro-frontend, port 8080)
- Backend: Running healthy (pointagepro-backend, port 3025)
- Database: Running healthy (pointagepro-db, PostgreSQL)
- Deployed frontend asset hash: index.5I8tkeTb.js
- Status: Frontend NOT rebuilt with current changes

### 1.2 Code Changes Applied (git diff)
- SessionDetailPage.tsx: BUG RAP-5/4/ MOD-1 fixes + ExportReportModal integration
- SyncContext.tsx: paletteStates persistence in closeSession
- package.json: Added date-fns dependency
- server-data/state.json: Fixed sessions null to empty array

---

## 2. Anomalies Identified

| ID | Title | Severity | Component | Status |
||----|-------|----------|-----------|--------|
|| A-01 | Duplicate currentLines decl in ReconciliationTable (line 915,921) | Medium | ReconciliationTable.tsx | Open |
|| A-02 | Colis merge uses remote-wins strategy | High | merge.ts | Open |
|| A-03 | colisPruned compares keys to IDs (never matches) | High | merge.ts | Open |
|| A-04 | viewDirtyRef never set to true in SyncContext | High | SyncContext.tsx | Open |
|| A-05 | ExportReportModal untracked + TS errors | Medium | ExportReportModal.tsx | Open |
|| A-06 | SessionsPage tests timeout/failed | Medium | sessions*.test.* | Open |
|| A-07 | Stale test-results.txt tracked | Low | test-results.txt | Open |
|| A-08 | Duplicate comments in SessionDetailPage | Low | SessionDetailPage.tsx | Open |

---

## 3. Prioritized Fix Plan

### Phase 1 - Critical
|| P1-01 | Fix duplicate currentLines in ReconciliationTable.tsx |
|| P1-02 | Rebuild frontend and deploy to Docker |

### Phase 2 - High Priority
|| P2-01 | Fix colisPruned logic in merge.ts (match line IDs) |
|| P2-02 | Set viewDirtyRef on mutations in SyncContext.tsx |

### Phase 3 - Medium Priority
|| P3-01 | Resolve colis merge strategy (remote vs local wins) |
|| P3-02 | Fix SessionsPage test failures |
|| P3-03 | Handle ExportReportModal TS errors |

### Phase 4 - Low Priority
|| P4-01 | Clean up duplicate comments |
|| P4-02 | Remove stale test-results.txt from git |

---

## 4. Testing Plan
- Run tests: npx vitest run --exclude **/backup*/**/*.test.ts
- Build: npx vite build
- Deploy: docker cp dist/. pointagepro-frontend:/usr/share/nginx/html/

---

## 5. Open Questions

### Q1: Colis Merge Strategy
The colis-sync.test.ts (7 tests) expects remote-wins for SSE propagation.
However local-wins is needed to preserve manual edits.
Options: A) Keep remote-wins, B) Switch to local-wins, C) Hybrid approach


---

## 6. Answers to Key Questions

### Q1: Active Session Protection (Option B)

Recommendation: Apply protection only for active session colis/invoiceItems/scannedItems, NOT the entire applyRemoteState.

Reasoning: The mirror effect at line 419-427 uses syncingFromLocalRef as a guard. Protection should only prevent overwriting ACTIVE session data (colisMap, scannedItems, invoiceItems) when viewDirtyRef is true. Other session updates should still sync normally.

### Q2: Immediate Push Alternative (Option A)

Recommendation: Implement BOTH Option A and B for maximum safety.

Reasoning: The SyncContext already has enqueuePush/debounce mechanism. Manual colis edits should trigger immediate server push via flushNow. Combined with Option B, creates defense-in-depth.

### Q3: ExportReportModal Designation Fix

Already Correct: The ExportReportModal at line 90 already does articles.find(a => a.code === cableCode) and uses article?.designation. No fix needed - articles array is passed as prop and used correctly.

### Q4: Test Mocking Scope

Recommendation: Option A (Deeper mocking) - Mock both SyncProvider AND AuthProvider.

Current Issue: sessions-render.test.tsx provides real providers that do heavy initialization. SyncProvider does file I/O/localStorage init. Without auth context, permissions checks fail.

Required Mocks: Mock SyncProvider to return pre-configured state, Mock AuthProvider to return user with role ADMIN (sufficient for can() checks), Mock ExportReportModal (imports date-fns).

---

## 7. Post-Testing Corrections

After re-running tests and code verification:

A-01: ReconciliationTable.tsx NOT corrupted - template literals intact
A-04: viewDirtyRef ALREADY FIXED in SyncContext.tsx (lines 114, 119, 124)
A-05: SessionsPage tests NOW PASS after re-running
A-06: TypeScript NO errors in project files (only in fix_*.cjs scripts)
A-07: ExportReportModal designation already implemented correctly

TEST RESULTS: 90/90 PASS (100%) - All tests pass including SessionsPage tests

Remaining real issues:
1. Duplicate currentLines in ReconciliationTable (lines 915, 921) - Medium
2. colisPruned logic mismatch in merge.ts - High
3. colis merge remote-wins vs local-wins - High (tests expect remote-wins)
4. Stale test-results.txt tracked in git - Low
5. Frontend not rebuilt/deployed with current changes - Medium

---

## 8. ExportReportModal Implementation Plan Answers

### Q1: Display format for colis
Answer: One row per ColisGroupLine entry.
Each is a separate manual edit preserved individually.

### Q2: Include order numbers
Answer: YES - for audit traceability.
Format: Orders shown as [Orders: 001, 002]

### Q3: Colis without palette
Answer: SHOW with Sans palette label.
Empty palette means not yet assigned.

### Q4: Colis in preview modal
Answer: YES - Add Colis column in preview table.

### Technical Notes:
1. getColisForArticle: filter colisMap keys by prefix
2. ColisGroupLine.palette is optional
3. colisMap prop already passed to ExportReportModal
4. colisByRow is NOT passed (only ReconciliationTable uses it)
5. articles array passed from SessionDetailPage
6. ColisGroupLine has: id?, qtyPerColis, nbColis, palette?

---

## 9. Validation Plan Evaluation

### Plan Assessment: APPROVED with corrections

Verification Results:
1. validateColis.ts - DOES NOT exist yet. Needs to be CREATED.
2. ColisEditor save validation EXISTS at lines 120-124 in ReconciliationTable.tsx.
3. handleUpdateColis at lines 400-428 - NO validation currently.
4. handleAssignPalette at lines 474-509 - NO palette validation currently.
5. handleScan at lines 313-383 - Already validates barcode format + palette.
6. ManualAddModal submit at lines 83-89 - Validates code+qty, NOT palette.

Plan corrections needed:
- Line numbers are slightly off (plan references lines 111-126 vs actual 112-127)
- Must add import for validateColisData in SessionDetailPage.tsx
- validateColisData utility needs to be created (does not exist)

Questions answered:
1. Palette empty = invalid: YES, must require non-empty palette
2. Error message format: Keep current format
3. Field order: Code article, Nombre de colis, Quantite par colis, Palette
4. Unit tests: YES, add tests for validateColisData


---

## 10. Infinite Fetch Loop Bug Evaluation

### Bug Confirmed: DO-WHILE Loop in flushNow (services/sync.ts:449-496)

Verification:
- flushNow function at line 450
- do...while loop spans lines 454-491
- Line 466: pushDelta called for each session snapshot
- Line 479: If pushDelta fails, break only exits the for loop
- Line 491: do...while continues because snapshot was NOT deleted on failure

CONFIRMED: This creates an INFINITE TIGHT LOOP when pushDelta fails.

Fix: Use a failure flag to break outer loop:
  let pushFailed = false;
  for (...) {
    if (ok) sessionSnapshots.delete(sid);
    else { pushFailed = true; break; }
  }
  if (pushFailed) break;

Line numbers in plan (449-494) match actual code (449-496).

This explains palette toggle issues - infinite loop blocks subsequent pushes.

No existing tests for this behavior - should add.


---

## 11. Backend vs Frontend Sync Architecture Evaluation

### Critical Finding: Frontend and Backend are SEPARATE Systems

Backend (server.cjs):
- 592 lines, Express server on port 3025
- Has its OWN merge logic in upsertSessionMerged (line 335)
- Does NOT contain flushNow, pushDelta, enqueuePush
- Receives HTTP POSTs at /api/sync, merges with stored data

Frontend (services/sync.ts):
- Browser-side sync client
- Has flushNow, pushDelta, enqueuePush, addSessionPrunes
- Sends data to backend via HTTP POST
- The flushNow infinite loop bug is in FRONTEND code

### Bug Location Correction:

The infinite fetch loop is in services/sync.ts (frontend), NOT backend.
Backend does not have flushNow - it receives the already-broken payloads.

### colisPruned Bug Exists in BOTH Places:

Backend (server.cjs lines 366-370):
  const colisPruned = new Set(
    Object.keys(stored.colis || {}).filter(k => allPruneColisIds.includes(k))
  );
  let mergedColis = { ...(stored.colis || {}), ...(payload.colis || {}) };
  colisPruned.forEach((k) => { delete mergedColis[k]; });

Same bug: pruneColisIds (UUIDs) compared against colisMap keys (cableCode-orderNumber).

Frontend (services/sync.ts line 9):
  const colisPruned = new Set(local.colis ? Object.keys(local.colis).filter(k => pruneColis.has(k)) : []);
Same bug pattern in frontend merge too.



## 12. Palette Toggle Assessment

Button rendering condition (SessionDetailPage.tsx line 962):
  currentPalette !== ALL_PALETTES && currentPaletteState && !isClosed

Logic verification:
- derivePaletteState (line 111-119) never returns null/undefined - returns EN_COURS or NON_SCANNE
- currentPaletteState (line 238-241) returns null ONLY when palette is ALL_PALETTES
- Button correctly hidden for ALL_PALETTES (line 962 check)
- handleTogglePaletteState (line 261-267) calls sync.updateSession with new paletteStates
- sync.updateSession (SyncContext.tsx line 489-503) properly updates and enqueues push

Conclusion: Palette toggle logic is CORRECT.
- If button not visible: check currentPalette selection and isClosed state
- If click not working: infinite flushNow loop blocks the push queue
- After flushNow fix should work correctly

States: NON_SCANNE (no scans), EN_COURS (has scans), CLOTUREE (closed)
Button shows: Lock icon for EN_COURS, Unlock icon for CLOTUREE
