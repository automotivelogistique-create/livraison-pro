# Plan: Remédiation Rapport DIAGNOSTIC_OPERATIONS_MANUELLES

## Contexte
Analyse du rapport `DIAGNOSTIC_OPERATIONS_MANUELLES.md` (daté du 2026-09-17) et de `PROJECT_PLAN_UPDATED.md`
par rapport à l'état actuel du code (commit HEAD + worktree clean).

## Analyse de l'état actuel

### Décisions déjà validées et implémentées

| # | Item | Fichier:Ligne | Vérification |
|---|------|---------------|-------------|
| 1 | `viewDirtyRef.current = true` dans `handleUpdateColis` | `App.tsx:1215` | ✅ Présent |
| 2 | Guard `syncingFromLocalRef` dans SyncContext | `SyncContext.tsx:116,353,367` | ✅ Push effect sets flag; mirror effect checks |
| 3 | Barcode parser partagé | `services/utils/parseBarcode.ts` | ✅ `parseBarcodeString()` utilisé dans App + SessionDetailPage |
| 4 | Agrégation nbColis | `App.tsx:colisDetailForPalette` | ✅ `+= r.nbColis` (pas `+= 1`); retourne `[{nbColis, qtyPerColis, totalQty}]` |
| 5 | Clé réconciliation `lastIndexOf('-')` | `App.tsx` reconciliationData | ✅ Gère les codes avec tirets |
| 6 | `base: './'` dans vite.config.ts | `vite.config.ts:12` | ✅ Présent |
| 7 | Stale closure handleDeleteRow (EXTRA + Invoice) | `App.tsx:975` | ✅ `prev` callback + `return filtered` |
| 8 | Stale closure handleEditRow | `App.tsx:916` | ✅ Sync à l'intérieur du callback `prev` |
| 9 | Stale colisMap SessionDetailPage handleDeleteRow | `SessionDetailPage.tsx:508` | ✅ `cleanColis` computed at callback scope |
| 10 | Persistance palette | `App.tsx:39-50`, `SessionDetailPage.tsx:37-51` | ✅ `loadPersistedPalette`/`savePersistedPalette` dans les deux |
| 11 | ErrorBoundary UI | `Router.tsx:41-79` | ✅ Messages + boutons Réessayer/Réinitialiser |
| 12 | Encoding (BOM + mojibake) | 4 fichiers | ✅ BOM supprimé, caractères français restaurés |

### Points restants à corriger

| # | Problème | Fichier:Ligne | Gravité |
|---|----------|---------------|---------|
| **1** | 3 appels `fetch` vers `/api/sessions/:id/scan` (endpoint inexistant) | `App.tsx:880,949,1199` | 🟡 MOYEN |
| **2** | `handleUpdateColis` (App.tsx) n'appelle pas `sync.updateSession()` | `App.tsx:1213` | 🟡 MOYEN |
| **3** | `handleAssignPalette` (App.tsx) n.met pas à jour `colisMap` | `App.tsx:1234` | 🟡 MOYEN |
| **4** | Tests manuels : multi-onglets sync, scan → sync RT | Manuel | 🟡 MOYEN |

## Tâches restantes

### 1. Supprimer les appels `fetch` vers endpoint inexistant

**Contexte :** `server.cjs` n'a pas de route `/api/sessions/:id/scan`. Les 3 appels
`fetch` dans App.tsx échouent silencieusement (`.catch(() => {})`). `enqueuePush` via
`/api/sync` fonctionne correctement.

**Fichiers concernés :**
- `App.tsx:877-888` — dans `handleScan` (mode rafale)
- `App.tsx:945-958` — dans `handleEditRow`
- `App.tsx:1195-1208` — dans `handleManualAddItem`

**Action :** Supprimer les blocs `fetch` (`/api/sessions/:id/scan`) des 3 endroits.
Le `enqueuePush` existant suffit pour la synchronisation.

### 2. Ajouter `sync.updateSession()` dans `handleUpdateColis` (App.tsx)

**Contexte :** `SyncContext.tsx` expose `sync.updateSession()` (méthode du singleton sync).
`handleUpdateColis` dans App.tsx appelle `enqueuePush` mais pas `sync.updateSession()`
(contrairement à `SessionDetailPage.tsx:309` où c'est fait).

**Action :** Ajouter `if (activeSessionId) sync.updateSession(activeSessionId, { colis: newColisMap });`
à l'intérieur du callback `setColisMap` dans `App.tsx:handleUpdateColis`.

### 3. Mettre à jour `colisMap` dans `handleAssignPalette` (App.tsx)

**Contexte :** `handleAssignPalette` dans App.tsx (ligne 1234) ne modifie que `scannedItems`
via `setScannedItems`. Il n'actualise pas `colisMap` pour refléter le changement de palette.
`SessionDetailPage.tsx:335-343` le fait correctement.

**Action :** Dans `handleAssignPalette` App.tsx, après le map de `updatedItems`:
- Calculer `updatedColis` à partir de `colisMap[key]` en mettant à jour `palette`
- `setColisMap(updatedColis)`
- Inclure `colis: updatedColis` dans le payload `enqueuePush`

### 4. Tests manuels (validation)

| Test | Vérification |
|------|-------------|
| Multi-onglets | Ouvrir session dans 2 onglets, scanner dans l'un → voir la synchronisation SSE + BroadcastChannel dans l'autre |
| Scan → sync RT | Scanner une étiquette, vérifier que `/api/sync` reçoit la session mise à jour via le push queue |
| Modification colis | Changer nb colis dans ColisEditor → vérifier propagation SSE + localStorage `enqueuePush` |

## Architecture contextuelle (découverte pendant l'analyse)

### Deux architectures de sync coexistent

| Aspect | `App.tsx` (legacy monolith) | `SessionDetailPage.tsx` (nouveau) |
|--------|---------------------------|----------------------------------|
| State management | Local `useState` + `useEffect` push | `useSync()` context (SyncProvider) |
| Sync push | `enqueuePush` + `viewDirtyRef` | `enqueuePush` + `sync.updateSession()` |
| Colis update | `enqueuePush` seulement | `sync.updateSession` + `enqueuePush` + `broadcastLocalSync` |
| ColisMap update in handleAssignPalette | ❌ scan only | ✅ scan + colisMap |

**Conclusion :** App.tsx est le monolith legacy. `sync.updateSession()` n'existe pas dans
le scope d'App.tsx (pas d'import du contexte). Utiliser `enqueuePush` directement est correct.

### Comment `enqueuePush` fonctionne (sync.ts:404-420)

1. `broadcastLocalSync({ type, payload })` — BroadcastChannel multi-onglets
2. `sessionSnapshots.set(payload.id, payload)` — dédup par session ID (remplace snapshot précédent)
3. `persistPending()` — serialize dans `localStorage` (`pointagepro_pending_push_v1`)
4. `flushNow()` — POST vers `/api/sync` (endpoint qui **existe**), avec `clientId` anti-écho

**=> Le `fetch` vers `/api/sessions/:id/scan` est 100% redondant :**
- `/api/sync` reçoit déjà le snapshot complet de la session
- `/api/sessions/:id/scan` n'existe pas dans `server.cjs`
- Le `.catch(() => {})` masque silencieusement l'erreur 404

## Validation existante (déjà passée)

- `npx vite build` — ✅
- `npx cap copy` — ✅
- `docker compose up -d --build` — ✅ (4 services healthy)
- `cd android && ./gradlew assembleDebug` — ✅ (app-debug.apk 28.4MB)
- `tsc --noEmit` — ✅ 0 nouvelles erreurs
- Dev server `npx vite` — ✅ HTTP 200, no compile errors

## Risques — Analyse détaillée & mitigations

### Risque 1: Suppression des `fetch` vers `/api/sessions/:id/scan`

**Pourquoi c'est safe :**
- `enqueuePush(type, payload, url, clientId)` appels dans `handleScan` (App.tsx:878-879),
  `handleEditRow` (App.tsx:946), `handleManualAddItem` (App.tsx:1196) déclenchent déjà
  la file d'attente et le flush vers `/api/sync` (endpoint existant)
- `sessionSnapshots.set(payload.id, payload)` (sync.ts:410) conserve le **snapshot complet**
  de la session — le serveur reçoit `scannedItems`, `invoiceItems`, `colis` dans leur état final
- Le `fetch` ajoutait une information incrémentale (un `scannedItem` individuel) mais
  l'endpoint n'existe pas → le `.catch(() => {})` le cache
- Aucun autre client n'appelle `/api/sessions/:id/scan` (vérifié via grep — seul App.tsx)

**Mitigation supplémentaire :** Vérifier que `sessionSnapshots.get(activeSessionId)`
contient bien `scannedItems` mis à jour après l'appel `enqueuePush` dans chaque handler.

### Risque 2: Cycle update dans `handleAssignPalette` + `colisMap`

**Pourquoi c'est safe :**
- `useEffect` push (App.tsx ~49) est **déclenché par `viewDirtyRef.current`** :
  - Guard `if (!viewDirtyRef.current) return;` (line 351)
  - `handleAssignPalette` pose `viewDirtyRef.current = true` (line 1236)
  - Le `useEffect` remet `viewDirtyRef.current = false` (line 352) après sync
  → Pas de cycle : `setColisMap` modifie l'état, déclenche le useEffect, qui push,
     remet `viewDirtyRef` à false, et le useEffect ne refeurait pas sans nouveau scan
- `setColisMap(prev => ...)` utilise le pattern fonctionnel → pas de closure stale
- `if (isClosed) return;` (line 1235) empêche toute action sur sessions clôturées
- Le payload `enqueuePush` inclut `{ ...session, scannedItems: updatedItems, colis: updatedColis }`
  → un seul push, snapshot dédup par `sessionSnapshots.set(id, payload)`

**Mitigation :** Ne pas appeler `setColisMap` à l'intérieur du callback `setScannedItems`
(séparer en deux appels setState) pour éviter une re-render cascade inutile.
