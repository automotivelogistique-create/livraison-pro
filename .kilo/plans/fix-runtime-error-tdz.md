# Plan: Fix Runtime Error "Cannot access 'w' before initialization"

## Problem Analysis

**Error**: `Uncaught ReferenceError: Cannot access 'w' before initialization` at `index.C6DTw4TJ.js:2:27662`

**Stack Trace** shows React internals (`vendor-react.6_c_FKS8.js`), indicating the error occurs during React's rendering/effect execution.

**Root Cause**: Temporal Dead Zone violation - a `const`/`let` variable is accessed before its declaration. In minified code, 'w' is a minified variable name.

## Root Cause Hypotheses

Based on recent extensive changes to the sync system (GlobalSyncContext, SessionDetailContext, SyncContext, sync.ts), the most likely causes:

| Priority | Hypothesis | Evidence |
|----------|------------|----------|
| **1** | **Circular dependency** between sync modules and contexts | New architecture: SyncContext → GlobalSyncContext → SessionDetailContext → sync.ts |
| **2** | **Temporal dead zone** in useEffect/useCallback accessing variable before declaration | Recent changes to flushNow, GlobalSyncContext, SessionDetailContext |
| **3** | **flushNow recursive call** causing initialization issues | Line 619 in sync.ts: `return flushNow()` recursive call |
| **4** | **Module loading order** with new sync architecture | Dynamic imports and provider nesting |

## Investigation Plan

### Step 1: Check for Circular Dependencies
- [ ] Verify import chain: `App.tsx` → `SyncContext` → `GlobalSyncContext` → `SessionDetailContext` → `sync.ts`
- [ ] Check if `sync.ts` imports anything from contexts (should not)
- [ ] Verify no dynamic imports creating cycles

### Step 2: Check for Temporal Dead Zone Violations
- [ ] Review `flushNow` function in `sync.ts` for variables accessed before declaration
- [ ] Check `GlobalSyncContext.tsx` useEffects for variables used before declaration
- [ ] Check `SessionDetailContext.tsx` useEffects for variables used before declaration
- [ ] Verify all `const`/`let` declarations precede their usage

### Step 3: Check flushNow Recursive Call
- [ ] Review line 619 in `sync.ts`: `return flushNow()` recursive call
- [ ] Verify base case exists to prevent infinite recursion
- [ ] Check if recursive call happens before module fully initialized

### Step 4: Verify Module Loading Order
- [ ] Check if `flushNow` is called before module fully loaded
- [ ] Verify `setPushContext` is called before `flushNow`
- [ ] Check if `sync.ts` module side effects execute before dependencies ready

## Implementation Plan

### Fix 1: Break Circular Dependencies (if found)
- Move shared types to separate `types.ts` (already exists)
- Ensure `sync.ts` only exports functions, doesn't import from contexts
- Use `React.lazy` for heavy context providers if needed

### Fix 2: Fix Temporal Dead Zone Violations
- Move all `const`/`let` declarations to top of functions
- Ensure all variables declared before use in useEffect/useCallback
- Avoid using variables in default parameter values before declaration

### Fix 3: Fix flushNow Recursive Call
- Add proper base case to prevent infinite recursion
- Add guard to prevent recursive call before module fully initialized
- Consider using iterative approach instead of recursive

### Fix 4: Ensure Proper Module Initialization
- Add initialization guard to `flushNow`
- Ensure `setPushContext` called before any `flushNow` calls
- Defer `flushNow` calls until after mount using `useEffect` with empty deps

## Validation Plan

1. **Build**: `npm run build` succeeds without errors
2. **Runtime**: No console errors on page load
3. **Network**: No infinite `/api/sync` polling
4. **Functionality**: Sync works for scan, colis edit, palette assignment
5. **Tests**: `npm test` passes (90/90)

## Files to Investigate/Modify

### Primary
1. `pointage-pro---livraison/services/sync.ts` - flushNow, failure tracking
2. `pointage-pro---livraison/services/GlobalSyncContext.tsx` - useEffects, initSync
3. `pointage-pro---livraison/services/SessionDetailContext.tsx` - useEffects
4. `pointage-pro---livraison/services/SyncContext.tsx` - provider composition

### Secondary
5. `pointage-pro---livraison/App.tsx` - useEffects, sync initialization
6. `pointage-pro---livraison/services/sync.ts` - module-level declarations

## Risk Assessment

- **High Risk**: Circular dependency could require architectural changes
- **Medium Risk**: Temporal dead zone fixes are localized
- **Low Risk**: flushNow recursive call fix is localized
- **Low Risk**: Module initialization order fixes are localized

## Rollback Plan

1. Revert `sync.ts`, `GlobalSyncContext.tsx`, `SessionDetailContext.tsx`, `SyncContext.tsx`
2. Clear localStorage `pointagepro_pending_push_v1`
3. Rebuild and redeploy