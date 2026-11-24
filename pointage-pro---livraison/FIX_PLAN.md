# pointage-pro Fix Plan - For Next Session

## Executive Summary
All 98 tests pass. The critical infinite fetch loop in `flushNow()` is **already fixed** in `services/sync.ts`. Remaining work: fix `colisPruned` logic in both frontend and backend (key/ID mismatch), verify palette toggle works post-fix, and ensure clean deployment.

---

## Issue Summary

| Issue | Location | Status |
|-------|----------|--------|
| Infinite fetch loop in `flushNow()` | `services/sync.ts:449-496` (frontend) | ✅ **Fixed** |
| `colisPruned` key/ID mismatch | `services/utils/merge.ts:9` (frontend) | ❌ **Not fixed** |
| `colisPruned` key/ID mismatch | `server.cjs:365-369` (backend) | ❌ **Not fixed** |
| Palette toggle button | `SessionDetailPage.tsx:261-267` | ✅ Logic correct (was blocked by loop) |
| ExportReportModal TS errors | `ExportReportModal.tsx` | ✅ No actual errors |
| SessionsPage test failures | `test/*.test.tsx` | ✅ Already fixed via `test/setup.ts` |

---

## Key Findings (Verified)

1. **flushNow infinite loop** - Fixed in `services/sync.ts` (frontend), NOT in `server.cjs` (backend)
2. **colisPruned bug exists in BOTH places**:
   - Frontend: `services/utils/merge.ts:9` - filters local keys by remote prune list
   - Backend: `server.cjs:365-369` - same key/ID mismatch
3. **SessionsPage test mocking** - Already properly mocked in `test/setup.ts` (lines 30-98)
4. **Deployment** - Uses `docker cp` (not `docker compose build`) due to DNS issues

---

## Fix Plan

### Phase 1: Fix `colisPruned` Logic (P1 - Critical)

#### Frontend: `services/utils/merge.ts` (lines 7-32)

**Current bug (line 9):**
```typescript
const colisPruned = new Set(local.colis ? Object.keys(local.colis).filter(k => pruneColis.has(k)) : []);
```
**Problem**: `pruneColis` contains colis line IDs (UUIDs like `cl-abc123`), but `colisResult` is keyed by `"cableCode-orderNumber"` strings. Keys never match.

**Fix:**
```typescript
const pruneColisIds = new Set(remote._pruneColisIds || []);

// Filter colis lines by removing lines with IDs in prune list
let colisResult = { ...(local.colis || {}), ...(remote.colis || {}) };
for (const [key, lines] of Object.entries(colisResult)) {
  const filtered = (lines || []).filter(l => !pruneColisIds.has(l.id));
  if (filtered.length === 0) {
    delete colisResult[key];
  } else {
    colisResult[key] = filtered;
  }
}
```

#### Backend: `server.cjs` (lines 365-369)

**Current (buggy):**
```javascript
const colisPruned = new Set(
  Object.keys(stored.colis || {}).filter(k => allPruneColisIds.includes(k))
);
let mergedColis = { ...(stored.colis || {}), ...(payload.colis || {}) };
colisPruned.forEach((k) => { delete mergedColis[k]; });
```

**Fix:**
```javascript
const allPruneColisIds = new Set(allPruneColisIds);
// Filter colis lines by removing lines with IDs in prune list
let mergedColis = { ...(stored.colis || {}), ...(payload.colis || {}) };
for (const [key, lines] of Object.entries(mergedColis)) {
  const filtered = (lines || []).filter(l => !allPruneColisIds.has(l.id));
  if (filtered.length === 0) {
    delete mergedColis[key];
  } else {
    mergedColis[key] = filtered;
  }
}
```

---

### Phase 2: Verify Palette Toggle Works (P2)

**Current status**: Logic is correct in all components:
- `SessionDetailPage.tsx:261-267` - `handleTogglePaletteState` calls `sync.updateSession`
- `SyncContext.tsx:489-503` - `updateSession` merges and calls `enqueuePush`
- `derivePaletteState` (line 111-119) never returns null
- Button renders correctly when `currentPalette !== ALL_PALETTES && currentPaletteState && !isClosed`

**Post-fix verification**: After `colisPruned` fix and backend restart, test:
1. Click palette toggle button → state toggles
2. Network tab shows `/api/sync` POST with updated `paletteStates`
3. Other devices receive SSE update

---

### Phase 3: ExportReportModal TypeScript (P3 - Low)

**Current status**: `npx tsc --noEmit --skipLibCheck` passes with zero errors in `ExportReportModal.tsx`. The `any[]` types in `getGroupedData` are intentional for flexible data structure. **No action needed** unless type safety is desired.

---

### Phase 4: SessionPage Tests (Already Fixed)

Current state: **98/98 tests pass**. The mocking in `test/setup.ts` (lines 30-98) is correct:
- `SyncProvider` fully mocked with all methods
- `AuthProvider` mocked with admin user
- `AlertDialogProvider` mocked
- All heavy components mocked (`SessionList`, `QuickSyncModal`, etc.)

Test files just use the existing mocks - no changes needed.

---

### Phase 5: Docker Deployment (docker cp method)

**Frontend:**
```bash
docker cp dist/. pointagepro-frontend:/usr/share/nginx/html/
```

**Backend (if server.cjs changed):**
```bash
docker cp server.cjs pointagepro-backend:/app/
docker restart pointagepro-backend
```

**Note**: `docker compose build` fails with DNS errors - cannot use. `docker cp` is the correct method.

---

## Verification Checklist

| Step | Command | Expected |
|------|---------|----------|
| TypeScript check | `npx tsc --noEmit --skipLibCheck` | Zero errors |
| Run all tests | `npm test` | 98/98 pass |
| Build frontend | `npm run build` | Success |
| Deploy frontend | `docker cp dist/. pointagepro-frontend:/usr/share/nginx/html/` | Success |
| Deploy backend | `docker cp server.cjs pointagepro-backend:/app/ && docker restart pointagepro-backend` | Success |
| Health check | `curl http://localhost:8080/ && curl http://localhost:3025/api/health` | Both 200 |
| Manual test | Click palette toggle in browser | State toggles |

---

## Clarifying Questions (for next session)

1. **Palette toggle debug**: Should I add temporary `console.log` in `handleTogglePaletteState` and `updateSession` to verify click → update → push flow?

2. **ExportReportModal TS errors**: None exist currently (`npx tsc --noEmit` passes). The `any[]` types are intentional for flexibility with the data structure.

3. **Backend restart process**: Is `docker restart pointagepro-backend` the correct way, or is there a specific restart script?

4. **Test exclusion**: Should I run tests excluding backup files? Currently: `npm test` runs all 11 test files including backups.

---

## Execution Order

1. **Fix colisPruned in merge.ts** (frontend) - 5 min
2. **Fix colisPruned in server.cjs** (backend) - 5 min
3. **Verify flushNow fix is applied** - 2 min
4. **Run full test suite** - `npm test`
5. **Build frontend** - `npm run build`
6. **Deploy frontend** - `docker cp`
7. **Deploy backend** - `docker cp + restart`
7. **Health checks** - curl both endpoints
8. **Manual palette toggle test** - browser verification

**Total estimated time**: ~30 minutes for all fixes + deployment

---

*Plan created for next opencode session. Ready to execute when confirmed.*