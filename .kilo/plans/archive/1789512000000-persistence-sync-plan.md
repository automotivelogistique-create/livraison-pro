# Plan: Fix Persistence & Sync for All Manual Modifications

## Root Cause

**Le useEffect de push de synchronisation bloque saveSessions derrière syncEnabled.**

Quand syncEnabled === false (ou serverUrl est vide), saveSessions n'est JAMAIS appelé
pour les opérations temps-réel (scan, edit, delete, colis, palette). Les mutations
mettent à jour le state React (visible dans la fenêtre courante) MAIS n'existent pas
dans localStorage → perdues au rechargement.

## Inventory des handlers

### App.tsx (legacy monolith - own useState)

| Handler | saveSessions direct | enqueuePush direct | Persistence OK? |
|---------|---------------------|-------------------|-----------------|
| handleScan | ❌ | ❌ | ❌ Via useEffect seulement |
| handleDeleteScan | ❌ | ❌ | ❌ Via useEffect + fetch /delete-scan inexistant |
| handleEditRow | ❌ | ✅ | ❌ Persistence via useEffect seulement |
| handleDeleteRow | ❌ | ✅ | ❌ Persistence via useEffect seulement |
| handleManualAddItem | ❌ | ✅ | ❌ Persistence via useEffect seulement |
| handleUpdateColis | ❌ | ❌ | ❌ Via useEffect seulement |
| handleAssignPalette | ❌ | ✅ | ❌ Persistence via useEffect seulement |
| handleAddSession | ✅ | ✅ | ✅ |
| handleUpdateSession | ✅ | ✅ | ✅ |
| handleDeleteSession | ✅ | ✅ | ✅ |
| handleCloseSession | ✅ | ✅ | ✅ |
| handleAddArticle/Client/Expediteur | ✅ | ✅ | ✅ |
| handleUpdate/Delete Article/Client/Expediteur | ✅ | ✅ | ✅ |

### SessionDetailPage.tsx (uses useSync() context)

| Handler | sync.updateSession | enqueuePush | Persistence OK? |
|---------|-------------------|-------------|-----------------|
| handleScan | { lastScanAt } seulement | Dans if sync | ❌ scannedItems non inclus |
| handleDeleteScan | ❌ | Dans if sync | ❌ Aucune persistance hors useEffect |
| handleEditRow | ❌ | Dans if sync | ❌ Aucune persistance hors useEffect |
| handleDeleteRow (EXTRA) | { colis } ✅ | Dans if sync | ❌ scannedItems non inclus |
| handleDeleteRow (Invoice) | { colis } ✅ | Dans if sync | ❌ invoiceItems/scannedItems non inclus |
| handleUpdateColis | { colis } ✅ | Dans if sync | ✅ |
| handleAssignPalette | { colis } ✅ | Dans if sync | ❌ scannedItems non inclus |
| handleManualAddItem | ❌ | Dans if sync | ❌ Aucune persistance hors useEffect |

## Corrections recommandées

### T1: Séparer persistance de synchronisation serveur

#### App.tsx (ligne ~472) - Split useEffect push effect:

```javascript
// EFFET 1: Persistance localStorage (TOUJOURS)
useEffect(() => {
    if (!viewDirtyRef.current) return;
    if (!activeSessionId) return;
    viewDirtyRef.current = false;
    const session = sessions.find(s => s.id === activeSessionId);
    if (!session) return;
    const updated = { ...session, invoiceItems, scannedItems, colis: colisMap };
    const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
    saveSessions(next);        // ← PERSISTE TOUJOURS
    setSessions(next);
}, [activeSessionId, invoiceItems, scannedItems, colisMap, sessions]);

// EFFET 2: Push serveur (uniquement si sync activée)
useEffect(() => {
    if (!syncEnabled || !serverUrl || !activeSessionId) return;
    if (!syncPendingRef.current) return;
    syncPendingRef.current = false;
    const session = sessions.find(s => s.id === activeSessionId);
    if (!session) return;
    enqueuePush('session', session, serverUrl, clientIdRef.current);
    flushNow();
    broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, ...session } });
}, [syncEnabled, serverUrl, activeSessionId, sessions]);
```

#### SessionDetailPage.tsx (ligne ~145) - Même split:

```javascript
// EFFET 1: Persistance TOUJOURS (via sync.updateSession qui appelle saveSessions)
useEffect(() => {
    if (!viewDirtyRef.current) return;
    if (!activeSessionId) return;
    viewDirtyRef.current = false;
    sync.updateSession(activeSessionId, { invoiceItems, scannedItems, colis: colisMap });
}, [activeSessionId, invoiceItems, scannedItems, colisMap]);

// EFFET 2: Push serveur (conservé actuel, gated par syncEnabled)
```

### T2: Fix sync.updateSession payloads dans SessionDetailPage

Chaque handler doit inclure le state complet, pas partiel:

| Handler | Actuel | Corrigé |
|---------|--------|---------|
| handleScan | { lastScanAt: now } | { scannedItems: prev + newItem, lastScanAt: now } |
| handleDeleteRow EXTRA | { colis: cleanColis } | { scannedItems: next, colis: cleanColis } |
| handleDeleteRow Invoice | { colis: cleanColis } | { invoiceItems: filtered, scannedItems: nextScans, colis: cleanColis } |
| handleAssignPalette | { colis: updatedColis } | { scannedItems: updatedItems, colis: updatedColis } |

### T3: Fix handleDeleteScan dans App.tsx

- Supprimer fetch vers /api/sessions/:id/delete-scan (endpoint inexistant)
- Ajouter enqueuePush direct (pas uniquement via useEffect)
- viewDirtyRef + nouvel effet T1.1 gèrent persistance

### T4: Fix broadcastLocalSync type dans handleUpdateColis (App.tsx)

Changer `type: 'colis'` → `type: 'session'` car applyRemoteState ne gère que 'session'.

### T5: Protection polling 3s (SyncContext.tsx ligne 317)

Ajouter `if (syncPendingRef.current) return;` pour éviter pull stale avant push traité.

### T6: Tests manuels

| Test | Validation |
|------|-----------|
| Sync OFF | Scanner → reload → vérifier scan persisté dans localStorage |
| Sync ON | Scanner → vérifier localStorage + /api/sync → 2e onglet → réception |
| Offline | Scanner + colis + palette → fermer → rouvrir → tout persisté |
| Delete | Delete row → reload → vérifier disparition |
| Colis | Modifier nb colis → reload → vérifier persistance |

## Fichiers concernés

| Fichier | Modifications |
|---------|--------------|
| App.tsx | T1.1, T3, T4 |
| components/SessionDetailPage.tsx | T1.2, T2 |
| services/SyncContext.tsx | T5 |
| services/sync.ts | T5 (syncPendingRef) |