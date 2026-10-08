# Fix Pre-existing TypeScript Errors - Implementation Plan

## Goal
Fix all pre-existing TypeScript compilation errors. These don't block Vite builds but cause tsc --noEmit to fail.

## Current State
- Vite build: OK (TypeScript checking non-blocking)
- tsc --noEmit: FAIL (~25 errors, many from backups/)
- Tests: 83/83 pass
- All errors pre-existing, none introduced by palette state changes

## Error Inventory

### Category 1: Component Prop Mismatches (5 errors)
- CameraScanner.tsx line 12: onManualAddClick/onShowHistory not in interface
- StatsCards.tsx line 6-7: totalExpected/totalScanned not in StatsProps
- ArticleWindow.tsx/ClientWindow.tsx/ExpediteurWindow.tsx: Missing articles/clients/expediteurs, onAdd, onImport

### Category 2: AppLayout Props (1 error)
- App.tsx line 1646: Missing onNewScan prop

### Category 3: BottomNavBar Type (1 error)
- App.tsx line 2206: "SESSION" not in active union type

### Category 4: SettingsPage (4 errors)
- SettingsPage.tsx line 37: testConnection return type mismatch
- SettingsPage.tsx line 175: onClick handler type mismatch
- SettingsPage.tsx lines 223/226: title prop on Lucide icons

### Category 5: useRef Lazy Init (1 error)
- SyncContext.tsx line 106: useRef(() => loadSessions()) not supported

### Category 6: Backup Directory (ignore ~20 errors)
- backups/ directory not excluded from tsconfig

## Fix Plan

### Fix 1: Exclude backups/ from tsconfig (P0)
- Create/update tsconfig.json with exclude list
- Removes ~20 errors immediately

### Fix 2: CameraScannerProps (P1)
- Add onManualAddClick? and onShowHistory? optional props
- Files: components/CameraScanner.tsx

### Fix 3: SyncContext useRef (P1)
- Replace lazy init with guard pattern:
  const sessionsRef = useRef<DeliverySession[] | null>(null);
  if (sessionsRef.current === null) sessionsRef.current = loadSessions();
- Files: services/SyncContext.tsx

### Fix 4: BottomNavBar active type (P2)
- Add SESSION to union: active: HOME | SESSION_LIST | SCAN_LIST | SESSION
- Files: components/BottomNavBar.tsx

### Fix 5: AppLayout onNewScan (P2)
- Add onNewScan handler to AppLayout at line 1646
- Files: App.tsx

### Fix 6: ArticleWindow/ClientWindow/ExpediteurWindow (P3)
- Make articles/clients/expediteurs, onAdd, onImport optional
- Files: components/ArticleWindow.tsx, ClientWindow.tsx, ExpediteurWindow.tsx

### Fix 7: SettingsPage (P3)
- Fix testResult state mapping
- Fix onClick handler
- Remove title prop from Lucide icons
- Files: components/SettingsPage.tsx

### Fix 8: StatsCards props (P3)
- Align interface with actual callers
- Files: components/StatsCards.tsx

## Priority Order
1. tsconfig exclude (P0)
2. SyncContext useRef (P1)
3. CameraScannerProps (P1)
4. BottomNavBar (P2)
5. AppLayout onNewScan (P2)
6. ArticleWindow/ClientWindow/ExpediteurWindow (P3)
7. SettingsPage (P3)
8. StatsCards (P3)

## Testing
- npx tsc --noEmit (expect 0 errors excluding backups)
- npx vitest run (expect 83/83)
- npx vite build (expect success)
