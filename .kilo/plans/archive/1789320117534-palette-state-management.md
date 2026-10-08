# Plan Exécutable Unique et Fusionné : Gestion des Palettes, Synchronisation Temps Réel & Événements Manuels

> **FICHIER MAÎTRE UNIQUE :** Ce document regroupe l'intégralité du plan de gestion des palettes (`palette-state-management`) et du plan de synchronisation temps réel & opérations manuelles (`sync-realtime-and-palette-fix`). Il constitue la seule et unique référence nécessaire pour l'implémentation complète par l'agent OpenCode.
> *(Ce document est identique à `.kilo/plans/1789320117536-sync-realtime-and-palette-fix.md`)*.

---

## Sommaire
1. [Objectif Global & Périmètre Fonctionnel](#1-objectif-global--périmètre-fonctionnel)
2. [Spécification Détaillée de la Gestion des Palettes](#2-spécification-détaillée-de-la-gestion-des-palettes)
   - [Modèle de Données & États](#modèle-de-données--états)
   - [Transitions du Cycle de Vie Palette](#transitions-du-cycle-de-vie-palette)
   - [Spécifications UI / JSX](#spécifications-ui--jsx)
   - [Gestion des Cas Limites (Edge Cases)](#gestion-des-cas-limites-edge-cases)
3. [Cartographie des 10 Causes Racines du Système de Sync](#3-cartographie-des-10-causes-racines-du-système-de-sync)
4. [Décision Architecturale Cruciale : Option (b) Merge-by-ID](#4-décision-architecturale-cruciale--option-b-merge-by-id)
5. [Plan de Correction Fichier par Fichier (Code Exact)](#5-plan-de-correction-fichier-par-fichier-code-exact)
   - [Étape 1 : `types.ts`](#étape-1--typests)
   - [Étape 2 : `services/utils/merge.ts`](#étape-2--servicesutilsmergets)
   - [Étape 3 : `services/SyncContext.tsx`](#étape-3--servicessynccontexttsx)
   - [Étape 4 : `server.cjs`](#étape-4--servercjs)
   - [Étape 5 : `components/SessionDetailPage.tsx`](#étape-5--componentssessiondetailpagetsx)
   - [Étape 6 : Matrice des Événements Manuels Globaux](#étape-6--matrice-des-événements-manuels-globaux)
6. [Tests Unitaires, Compilation & Procédures de Validation](#6-tests-unitaires-compilation--procédures-de-validation)

---

## 1. Objectif Global & Périmètre Fonctionnel

Le projet nécessite de résoudre deux chantiers majeurs intimement liés :
1. **L'activation et la visibilité complète de la gestion des palettes à 3 états** (`NON_SCANNE` / `EN_COURS` / `CLOTUREE`) avec ses cartes KPI, ses badges colorés, son bouton de bascule Clôturer/Réouvrir, le verrouillage conditionnel du scanner et l'autorisation conditionnelle de l'impression palette.
2. **Une synchronisation temps réel bidirectionnelle sans faille (Web multi-postes + APK Android)** sans aucun rechargement manuel de page (`F5`), avec élimination définitive du **"phénomène de Revert"** (où un appareil B ouvert sans rafraîchir réécrasait les données modifiées sur un appareil A pour les faire revenir à la valeur initiale).
3. **La prise en charge intégrale de toutes les opérations manuelles** (Ajout, Modification de quantité, Suppression de ligne ou de scan, Gestion des colis) avec propagation instantanée par SSE.

---

## 2. Spécification Détaillée de la Gestion des Palettes

### Modèle de Données & États
- **Champ sur la session** : Les états de palette sont enregistrés directement sur l'objet `DeliverySession` sous forme de dictionnaire indexé par l'ID de la palette :
  ```typescript
  DeliverySession.paletteStates?: Record<string, PaletteState>
  ```
  où :
  ```typescript
  export type PaletteState = 'NON_SCANNE' | 'EN_COURS' | 'CLOTUREE';
  ```
- **Persistance** :
  - Centralisée dans `SyncContext` via `sync.updateSession(activeSessionId, { paletteStates })`.
  - Sauvegardée localement dans `localStorage` (`pointagepro_sessions_v1`).
  - Poussée vers le serveur via `/api/sync` et réémise aux autres clients via SSE (`sync`).
  - La palette actuellement sélectionnée par l'opérateur (`currentPalette`) est conservée dans `sessionStorage` (`savePersistedPalette` / `loadPersistedPalette`) propre à chaque appareil/poste.

### Transitions du Cycle de Vie Palette

```
                  [Premier scan d'un article]
   [NON_SCANNE] ------------------------------> [EN_COURS]
        ^                                         |      ^
        |                                Clôturer |      | Réouvrir
        |                                         v      |
    (Initial)                                [CLOTUREE] -+
```

1. **`NON_SCANNE` → `EN_COURS`** : Déclenché automatiquement lors du premier scan (caméra, douchette ou ajout manuel) assigné à cette palette.
2. **`EN_COURS` → `CLOTUREE`** : Déclenché manuellement par l'utilisateur via le bouton "Clôturer palette".
3. **`CLOTUREE` → `EN_COURS`** : Déclenché manuellement par l'utilisateur via le bouton "Réouvrir palette".
4. *Règle stricte* : Pas de passage direct de `CLOTUREE` à `NON_SCANNE`.
5. **Migration paresseuse (Lazy Migration)** : Pour les sessions existantes n'ayant pas encore de dictionnaire `paletteStates`, la fonction `derivePaletteState` calcule dynamiquement :
   - `CLOTUREE` si explicitement enregistrée.
   - `EN_COURS` si la palette possède au moins un scan dans `scannedItems`.
   - `NON_SCANNE` dans tous les autres cas.

### Spécifications UI / JSX

#### A. Cartes KPI Palette (au-dessus des StatsCards existantes)
Afficher une grille à 3 colonnes résumant le décompte des palettes :
```jsx
{/* Palette KPI Cards */}
<div className="grid grid-cols-3 gap-3">
  <div className="bg-white p-3 rounded-xl border border-slate-200 text-center">
    <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Palettes non-scannées</p>
    <p className="text-xl font-bold text-slate-600 tabular-nums">{paletteKpi.notScanned} / {paletteCount}</p>
  </div>
  <div className="bg-white p-3 rounded-xl border border-slate-200 text-center">
    <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Palettes en cours</p>
    <p className="text-xl font-bold text-amber-600 tabular-nums">{paletteKpi.inProgress} / {paletteCount}</p>
  </div>
  <div className="bg-white p-3 rounded-xl border border-slate-200 text-center">
    <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Palettes clôturées</p>
    <p className="text-xl font-bold text-emerald-600 tabular-nums">{paletteKpi.closed} / {paletteCount}</p>
  </div>
</div>
```

#### B. Sélecteur de Palette & Badge d'État
À côté du `<select>`, un badge coloré dynamique affiche le statut de la palette active :
```jsx
<div className="bg-white p-4 rounded-xl border border-slate-200">
  <label className="block text-sm font-medium text-slate-700 mb-2">Palette</label>
  <div className="flex items-center gap-2">
    <select
      value={currentPalette}
      onChange={e => setCurrentPalette(e.target.value)}
      disabled={isClosed}
      className="flex-1 px-4 py-2 border border-slate-300 rounded-lg"
    >
      <option value={ALL_PALETTES}>Tous</option>
      {paletteOptions.map(p => (
        <option key={p} value={p}>{p}</option>
      ))}
    </select>
    {currentPalette !== ALL_PALETTES && currentPaletteState && (
      <span className={`px-2 py-1 rounded-lg text-xs font-medium ${
        currentPaletteState === 'CLOTUREE' ? 'bg-emerald-100 text-emerald-700' :
        currentPaletteState === 'EN_COURS' ? 'bg-amber-100 text-amber-700' :
        'bg-slate-100 text-slate-600'
      }`}>
        {currentPaletteState === 'CLOTUREE' ? 'Clôturée' : currentPaletteState === 'EN_COURS' ? 'En cours' : 'Non-scannée'}
      </span>
    )}
  </div>
</div>
```

#### C. Bouton Toggle d'État (Clôturer / Réouvrir)
Sous le sélecteur, un bouton contextuel permet d'alterner l'état :
```jsx
{currentPalette !== ALL_PALETTES && currentPaletteState && !isClosed && (
  <div className="mt-2">
    <button
      onClick={handleTogglePaletteState}
      className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
        currentPaletteState === 'CLOTUREE'
          ? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
          : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
      }`}
    >
      {currentPaletteState === 'CLOTUREE' ? 'Réouvrir palette' : 'Clôturer palette'}
    </button>
  </div>
)}
```

#### D. Verrouillage du Scanner de Code-Barres
Désactiver le composant de scan si la session globale est fermée OU si la palette sélectionnée est clôturée :
```jsx
disabled={
  !currentPalette || 
  currentPalette === ALL_PALETTES || 
  isClosed || 
  currentPaletteState === 'CLOTUREE'
}
```

#### E. Bouton d'Impression Palette
Toujours visible pour l'opérateur (placé en dehors du bloc `{!isClosed}`), mais activé **exclusivement** lorsqu'une palette spécifique est sélectionnée ET qu'elle est à l'état `CLOTUREE` :
```jsx
<div className="flex gap-2">
  <button 
    onClick={handlePrintPalette} 
    disabled={!currentPalette || currentPalette === ALL_PALETTES || !currentPaletteState || currentPaletteState !== 'CLOTUREE'}
    className={`flex items-center gap-2 px-4 py-2 rounded-lg ${
      !currentPalette || currentPalette === ALL_PALETTES || !currentPaletteState || currentPaletteState !== 'CLOTUREE'
        ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
        : 'bg-indigo-600 text-white hover:bg-indigo-700'
    }`}
  >
    <Printer size={18} /> Imprimer palette
  </button>
</div>
```

### Gestion des Cas Limites (Edge Cases)
1. **Aucun `paletteCount` défini** : Valeur par défaut à 1 (`PAL-001`).
2. **Sessions anciennes sans `paletteStates`** : Dérivation dynamique transparente via `derivePaletteState` sans rupture de compatibilité.
3. **Session globale fermée (`isClosed === true`)** : Tous les contrôles d'édition et de bascule palette sont verrouillés/masqués, mais l'impression palette reste accessible pour réimpression.
4. **Sélection "TOUTES" (`ALL_PALETTES`)** : `currentPaletteState` vaut `null`. Les boutons de bascule, de scan et d'impression spécifique sont désactivés.

---

## 3. Cartographie des 10 Causes Racines du Système de Sync

```
[Poste A : Modifie quantité ou clôture palette]
       |
       v (POST /api/sync)
[Serveur : Diffuse SSE 'sync']
       |
       +--------------------------------------------+
       |                                            |
       v                                            v
[Poste A : Reçoit son écho]                  [Poste B : Ouvert sans rafraîchir]
                                                    |
                                       🔴 BUG 2 : Effet miroir bloqué !
                                       🔴 BUG 3 : Spread scalaire inversé !
                                       🔴 BUG 4 : merge local-wins rejette la modif !
                                                    |
                                             Poste B garde sa valeur locale obsolète
                                                    |
                                       Poste B scanne ou déclenche dirty-write
                                                    |
                                       🔴 REVERT : L'ancienne valeur de B réécrase le serveur !
                                                    |
                                       Poste A reçoit le retour en arrière !
```

1. **🔴 BUG 1 : Incompatibilité du type `PaletteState` (`types.ts:27-32`)**
   Déclaré en interface `{ paletteId, closed }` mais testé en string `'CLOTUREE'` → Badges, boutons et KPIs invisibles.
2. **🔴 BUG 2 : Effet miroir bloqué par `syncingFromLocalRef` (`SyncContext.tsx:425-438`)**
   L'effet miroir quitte prématurément quand `syncingFromLocalRef.current === true`, ignorant les SSE distants. L'état local reste périmé et réécrase le serveur au prochain cycle.
3. **🔴 BUG 3 : Ordre de spread scalaires inversé (`SyncContext.tsx:265, 281`)**
   `{ ...r.session, ...local }` fait gagner les anciennes valeurs scalaires locales de B sur celles de A (`closed`, `paletteCount`, `lastScanAt`, etc.).
4. **🔴 BUG 4 : `mergeSessionData` donne priorité au local (`merge.ts:12-25`)**
   `if (!scanMap.has(s.id))` rejette toute modification distante d'un item existant. La modification manuelle de quantité faite sur A est ignorée par B.
5. **🔴 BUG 5 : Crash runtime `isPaletteLocked` (`SessionDetailPage.tsx:876`)**
   Fonction appelée dans le JSX sans être déclarée dans le composant → `ReferenceError` au runtime.
6. **🟠 BUG 6 : `paletteStates` absent du dirty-write (`SyncContext.tsx:414`)**
   L'objet `updated` omet `paletteStates`, qui disparaît lors des synchronisations automatiques.
7. **🟠 BUG 7 : Serveur ne fusionne pas `paletteStates` (`server.cjs:370-386`)**
   `upsertSessionMerged` écrase l'objet `paletteStates` au lieu de fusionner par clé pour chaque palette.
8. **🟠 BUG 8 : Stale closure & push directs dans opérations manuelles (`SessionDetailPage.tsx:342-660`)**
   `handleManualAddItem`, `handleEditRow`, `handleDeleteRow`, `handleDeleteScan` utilisent des closures obsolètes ou appellent `enqueuePush` sans mettre à jour l'état central `sync.updateSession`.
9. **🟡 BUG 9 : Double push dans `handleScan` & `handleDeleteRow` (`SessionDetailPage.tsx:310, 626`)**
   2 appels `sync.updateSession` ou double push en < 2ms générant des conflits de courses SSE.
10. **🟡 BUG 10 : Helpers fantômes & état orphelin (`SyncContext.tsx:100, 167-194`)**
    Dead code trompeur appelant un `sync` non présent dans le scope du provider.

---

## 4. Décision Architecturale Cruciale : Option (b) Merge-by-ID

Pour résoudre le Bug #4, l'**Option (b) `merge-by-id` avec Remote-Wins par item** est formellement retenue :

```typescript
// scanMap : local d'abord (préserve les scans in-flight non encore acquittés par le serveur)
const scanMap = new Map<string, ScannedItem>();
(local.scannedItems || []).forEach((s) => {
  if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
});

// remote ensuite : Option (b) remote-wins par ID (modifications distantes appliquées)
(remote.scannedItems || []).forEach((s) => {
  if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
});
```

### Justification :
- **Protection contre la perte de données** : Contrairement à un *strict remote-wins* (remplacement brut de tableau), un utilisateur qui scanne en rafale sur un réseau instable ne voit pas ses scans locaux non acquittés disparaître lors de l'arrivée d'un SSE.
- **Autorité du serveur sur les modifications** : Si un article ou un scan existant a été modifié (quantité, palette), sa nouvelle version distante écrase l'ancienne version locale pour cet `id`.
- **Aucune complexité de timestamp requise** : Chaque élément possède un identifiant unique universel (`nextScanId()`). La présence dans le snapshot serveur valide l'autorité de la donnée.
- **Gestion absolue des suppressions** : Les sets `pruneScans` et `pruneInvs` empêchent toute réapparition d'éléments supprimés.

---

## 5. Plan de Correction Fichier par Fichier (Code Exact)

### Étape 1 : `types.ts`
**Lignes 27-32** : Convertir `PaletteState` en type string union.
```typescript
// Remplacer :
export interface PaletteState {
  paletteId: string;
  closed: boolean;
  closedAt?: number;
  closedBy?: string;
}

// Par :
export type PaletteState = 'NON_SCANNE' | 'EN_COURS' | 'CLOTUREE';
```

---

### Étape 2 : `services/utils/merge.ts`
Remplacer l'intégralité du fichier par :
```typescript
import { InvoiceItem, ScannedItem, ColisGroupLine, DeliverySession, Article, Client, Expediteur, PaletteState } from '../../types';

const mergeSessionData = (
  local: { invoiceItems: InvoiceItem[]; scannedItems: ScannedItem[]; colis?: Record<string, ColisGroupLine[]>; paletteStates?: Record<string, PaletteState> },
  remote: { invoiceItems?: InvoiceItem[]; scannedItems?: ScannedItem[]; colis?: Record<string, ColisGroupLine[]>; paletteStates?: Record<string, PaletteState>; _pruneScanIds?: string[]; _pruneInvoiceIds?: string[]; _pruneColisIds?: string[] }
) => {
  const pruneScans = new Set(remote._pruneScanIds || []);
  const pruneInvs = new Set(remote._pruneInvoiceIds || []);
  const pruneColis = new Set((remote._pruneColisIds || []) as string[]);
  const colisPruned = new Set(local.colis ? Object.keys(local.colis).filter(k => pruneColis.has(k)) : []);

  // 1. scanMap : local d'abord (conserve les scans in-flight non encore acquittés)
  const scanMap = new Map<string, ScannedItem>();
  (local.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
  });
  // 2. remote ensuite : Option (b) merge-by-id (remote écrase local pour le même id)
  (remote.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
  });

  // 3. invMap : local d'abord, puis remote écrase pour modifications manuelles
  const invMap = new Map<string, InvoiceItem>();
  (local.invoiceItems || []).forEach((i) => {
    if (!pruneInvs.has(i.id)) invMap.set(i.id, i);
  });
  (remote.invoiceItems || []).forEach((i) => {
    if (!pruneInvs.has(i.id)) invMap.set(i.id, i);
  });

  // 4. Fusion colis : remote écrase local par clé, puis application des prunes
  let colisResult = { ...(local.colis || {}), ...(remote.colis || {}) };
  colisPruned.forEach((k) => { delete colisResult[k]; });

  // 5. Fusion paletteStates : remote-wins par clé (remote en dernier = autorité serveur)
  const mergedPaletteStates = {
    ...(local.paletteStates || {}),
    ...(remote.paletteStates || {}),
  };

  return {
    invoiceItems: Array.from(invMap.values()),
    scannedItems: Array.from(scanMap.values()),
    colis: colisResult,
    paletteStates: mergedPaletteStates,
  };
};

const mergeById = <T extends { id: string }>(local: T[], remote?: T[]): T[] => {
  if (!remote || remote.length === 0) return local;
  const map = new Map<string, T>();
  remote.forEach((x) => map.set(x.id, x));
  local.forEach((x) => {
    if (!map.has(x.id)) map.set(x.id, x);
  });
  return Array.from(map.values());
};

export { mergeSessionData, mergeById };
```

---

### Étape 3 : `services/SyncContext.tsx`

1. **Supprimer l'état orphelin et helpers fantômes** :
   - Supprimer ligne 100 : `const [paletteStates, setPaletteStates] = useState<Record<string, PaletteState>>({});`
   - Supprimer lignes 167-194 : le bloc `// === HelpersPalette ===` jusqu'à `// =================`.
2. **Corriger l'ordre de spread scalaires dans `applyRemoteState`** :
   - **Ligne 265** (SSE session) :
     ```typescript
     // Remplacer :
     next[idx] = { ...r.session, ...local, invoiceItems: pair.invoiceItems, scannedItems: pair.scannedItems, colis: pair.colis, paletteStates: pair.paletteStates };
     // Par :
     next[idx] = { ...local, ...r.session, invoiceItems: pair.invoiceItems, scannedItems: pair.scannedItems, colis: pair.colis, paletteStates: pair.paletteStates };
     ```
   - **Ligne 281** (Pull complet `remote.sessions`) :
     ```typescript
     // Remplacer :
     merged[idx] = { ...rs, ...local, invoiceItems: pair.invoiceItems, scannedItems: pair.scannedItems, colis: pair.colis, paletteStates: pair.paletteStates };
     // Par :
     merged[idx] = { ...local, ...rs, invoiceItems: pair.invoiceItems, scannedItems: pair.scannedItems, colis: pair.colis, paletteStates: pair.paletteStates };
     ```
3. **Inclure `paletteStates` dans l'effet dirty-write** :
   - **Ligne 414** :
     ```typescript
     // Remplacer :
     const updated = { ...session, invoiceItems, scannedItems, colis: colisMap };
     // Par :
     const updated = { ...session, invoiceItems, scannedItems, colis: colisMap, paletteStates: session.paletteStates };
     ```
4. **Débloquer l'effet miroir (Élimination du Revert)** :
   - **Lignes 425-438** :
     ```typescript
     // Remplacer par :
     useEffect(() => {
       if (!activeSessionId) return;
       syncingFromLocalRef.current = false;
       const s = sessions.find(x => x.id === activeSessionId);
       if (s) {
         setInvoiceItems(s.invoiceItems || []);
         setScannedItems(s.scannedItems || []);
         setColisMap(s.colis || {});
       }
     }, [sessions, activeSessionId]);
     ```

---

### Étape 4 : `server.cjs`
Dans `upsertSessionMerged` (lignes 370-386) :
```javascript
      // Fusion paletteStates : remote-wins par clé
      const mergedPaletteStates = {
        ...(stored ? (stored.paletteStates || {}) : {}),
        ...(payload.paletteStates || {}),
      };
      merged = {
        ...payload,
        scannedItems: Array.from(scanMap.values()),
        invoiceItems: Array.from(invMap.values()),
        colis: mergedColis,
        paletteStates: mergedPaletteStates,
      };
```
Et dans le bloc `else` (création) :
```javascript
      merged = {
        ...payload,
        scannedItems: (Array.isArray(payload.scannedItems) ? payload.scannedItems : []).filter((s) => !allPruneScanIds.includes(s.id)),
        invoiceItems: (Array.isArray(payload.invoiceItems) ? payload.invoiceItems : []).filter((i) => !allPruneInvoiceIds.includes(i.id)),
        colis: mergedColis,
        paletteStates: payload.paletteStates || {},
      };
```

---

### Étape 5 : `components/SessionDetailPage.tsx`

#### 5a. Définition locale de `isPaletteLocked`
Ajouter immédiatement après `handleTogglePaletteState` (vers ligne 221) :
```typescript
  const isPaletteLocked = useCallback((paletteId: string): boolean => {
    if (!paletteId || paletteId === ALL_PALETTES) return false;
    const state = derivePaletteState(paletteId, paletteStates, scannedItems);
    return state === 'CLOTUREE';
  }, [paletteStates, scannedItems]);
```

#### 5b. Push Atomique unique dans `handleScan`
Lignes 309-337 :
```typescript
    if (activeSessionId) {
      const currentState = paletteStates[currentPalette];
      const newPaletteStates =
        currentPalette !== ALL_PALETTES &&
        (!currentState || currentState === 'NON_SCANNE')
          ? { ...paletteStates, [currentPalette]: 'EN_COURS' as PaletteState }
          : paletteStates;

      sync.updateSession(activeSessionId, {
        scannedItems: [newItem, ...scannedItems],
        lastScanAt: now,
        paletteStates: newPaletteStates,
      });
    }
```
Dépendances : `[isClosed, currentPalette, activeSessionId, sync, setScannedItems, paletteStates, scannedItems]`.

#### 5c. Ajout Manuel Atomique (`handleManualAddItem`)
Lignes 440-490 :
```typescript
  const handleManualAddItem = useCallback((cableCode: string, orderNumber: string, quantity: number, paletteId?: string) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;

    const invId = `MAN-${Date.now()}-${cableCode}-${orderNumber}`;
    const targetPal = paletteId || (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : '');

    const nextInvoiceItems = invoiceItems.some(i => i.id === invId)
      ? invoiceItems
      : [...invoiceItems, { id: invId, cableCode, orderNumber, expectedQuantity: quantity }];
    setInvoiceItems(nextInvoiceItems);

    const newScannedItem: ScannedItem = {
      id: nextScanId(),
      originalBarcode: `${cableCode};${quantity};${orderNumber}`,
      cableCode,
      orderNumber,
      quantity,
      paletteId: targetPal,
      timestamp: new Date(),
    };
    const nextScannedItems = [newScannedItem, ...scannedItems];
    setScannedItems(nextScannedItems);

    const effectivePalette = targetPal || null;
    let nextPaletteStates = paletteStates;
    if (effectivePalette) {
      const currentState = paletteStates[effectivePalette];
      if (!currentState || currentState === 'NON_SCANNE') {
        nextPaletteStates = { ...paletteStates, [effectivePalette]: 'EN_COURS' as PaletteState };
      }
    }

    sync.updateSession(activeSessionId, {
      invoiceItems: nextInvoiceItems,
      scannedItems: nextScannedItems,
      lastScanAt: Date.now(),
      paletteStates: nextPaletteStates,
    });
  }, [isClosed, activeSessionId, currentPalette, invoiceItems, scannedItems, paletteStates, sync, setInvoiceItems, setScannedItems]);
```

#### 5d. Modification Manuelle de Quantité (`handleEditRow`)
Lignes 552-591 :
```typescript
  const handleEditRow = useCallback((row: ReconciliationStatus, newQuantity: number) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;

    const removedIds = scannedItems
      .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
      .map((s) => s.id);

    const kept = scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));

    if (newQuantity <= 0) {
      setScannedItems(kept);
      if (sync.syncEnabled && clientIdRef.current) {
        addSessionPrunes(activeSessionId, removedIds);
      }
      sync.updateSession(activeSessionId, { scannedItems: kept, lastScanAt: Date.now() });
      return;
    }

    const scan: ScannedItem = {
      id: nextScanId(),
      originalBarcode: `${row.item.cableCode};${newQuantity};${row.item.orderNumber}`,
      cableCode: row.item.cableCode,
      orderNumber: row.item.orderNumber,
      quantity: newQuantity,
      paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : '',
      timestamp: new Date(),
    };
    const nextScannedItems = [scan, ...kept];
    setScannedItems(nextScannedItems);

    if (sync.syncEnabled && clientIdRef.current) {
      addSessionPrunes(activeSessionId, removedIds);
    }
    sync.updateSession(activeSessionId, { scannedItems: nextScannedItems, lastScanAt: Date.now() });
  }, [isClosed, activeSessionId, scannedItems, currentPalette, sync, setScannedItems, clientIdRef]);
```

#### 5e. Suppression Manuelle de Ligne (`handleDeleteRow`)
Lignes 594-665 : Supprimer les deux `enqueuePush` directs résiduels (lignes 626 et 662) qui créent un double push en doublon de `sync.updateSession` :
```typescript
  const handleDeleteRow = useCallback((row: ReconciliationStatus) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;
    const isExtra = row.item.expectedQuantity === 0;
    const rowKey = `${row.item.cableCode}-${row.item.orderNumber}`;

    if (isExtra) {
      const removedIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);
      const nextScans = scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      const cleanColis = { ...colisMap };
      delete cleanColis[rowKey];

      setScannedItems(nextScans);
      setColisMap(cleanColis);

      if (sync.syncEnabled && clientIdRef.current) {
        addSessionPrunes(activeSessionId, removedIds);
      }
      sync.updateSession(activeSessionId, { scannedItems: nextScans, colis: cleanColis });
    } else {
      const removedScanIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);
      const filteredInvoiceItems = invoiceItems.filter(inv => inv.id !== row.item.id);
      const nextScans = scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      const cleanColis = { ...colisMap };
      delete cleanColis[rowKey];

      setInvoiceItems(filteredInvoiceItems);
      setScannedItems(nextScans);
      setColisMap(cleanColis);

      if (sync.syncEnabled && clientIdRef.current) {
        addSessionPrunes(activeSessionId, removedScanIds, [row.item.id]);
      }
      sync.updateSession(activeSessionId, {
        invoiceItems: filteredInvoiceItems,
        scannedItems: nextScans,
        colis: cleanColis,
      });
    }
  }, [isClosed, activeSessionId, scannedItems, invoiceItems, colisMap, sync, setInvoiceItems, setScannedItems, setColisMap, clientIdRef]);
```

#### 5f. Suppression Manuelle de Scan (`handleDeleteScan`)
Lignes 342-361 :
```typescript
  const handleDeleteScan = useCallback((scanId: string) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;
    const next = scannedItems.filter(s => s.id !== scanId);
    setScannedItems(next);

    if (sync.syncEnabled && clientIdRef.current) {
      addSessionPrunes(activeSessionId, [scanId], []);
    }
    sync.updateSession(activeSessionId, { scannedItems: next });
  }, [isClosed, activeSessionId, scannedItems, sync, setScannedItems, clientIdRef]);
```

#### 5g. Gestion Manuelle des Colis (`handleUpdateColis` & `handleRemoveColis`)
Lignes 363-380 :
```typescript
  const handleUpdateColis = useCallback((key: string, lines: ColisGroupLine[]) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;
    const nextColis = { ...colisMap, [key]: lines };
    setColisMap(nextColis);
    sync.updateSession(activeSessionId, { colis: nextColis });
  }, [isClosed, activeSessionId, colisMap, sync, setColisMap]);

  const handleRemoveColis = useCallback((key: string, colisIds: string[]) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;
    const nextColis = { ...colisMap };
    delete nextColis[key];
    setColisMap(nextColis);

    if (sync.syncEnabled && clientIdRef.current) {
      addSessionPrunes(activeSessionId, [], [], colisIds);
    }
    sync.updateSession(activeSessionId, { colis: nextColis });
  }, [isClosed, activeSessionId, colisMap, sync, setColisMap, clientIdRef]);
```

---

### Étape 6 : Matrice des Événements Manuels Globaux

| Entité | Action Manuelle | Routeur / Composant | Méthode Sync | Comportement SSE Distant |
|--------|-----------------|---------------------|--------------|--------------------------|
| **Session** | Créer session | `SessionsPage.tsx` | `sync.addSession` | Reçu via `{ session }` → `next.push(r.session)` |
| **Session** | Modifier session | `SessionsPage.tsx` | `sync.updateSession` | Reçu via `{ session }` → `{ ...local, ...r.session }` (Scalaires mis à jour) |
| **Session** | Supprimer session | `SessionsPage.tsx` | `sync.deleteSession` | Reçu via `{ 'session-deleted' }` → `filter(s => s.id !== id)` |
| **Session** | Clôturer / Réouvrir | `SessionsPage.tsx` | `sync.closeSession` / `reopen` | Reçu via `{ session }` → `closed` remote-wins |
| **Article** | Ajouter article | `ArticleWindow.tsx` | `sync.addArticle` | Reçu via `{ article }` → `mergeById` |
| **Article** | Modifier article | `ArticleWindow.tsx` | `sync.updateArticle` | Reçu via `{ article }` → `mergeById` (remote écrase local) |
| **Article** | Supprimer article | `ArticleWindow.tsx` | `sync.deleteArticle` | Reçu via `{ 'article-deleted' }` → filtre par ID |
| **Client** | Ajouter / Modif / Suppr | `ClientWindow.tsx` | `sync.addClient`... | Idem (évents unitaires + mergeById) |
| **Expéditeur** | Ajouter / Modif / Suppr | `ExpediteurWindow.tsx` | `sync.addExpediteur`... | Idem (évents unitaires + mergeById) |
| **Ligne Facture**| Ajout manuel | `SessionDetailPage.tsx` | `sync.updateSession` | Reçu via `{ session }` → `mergeSessionData` (Option b) |
| **Ligne Facture**| Modif quantité | `SessionDetailPage.tsx` | `sync.updateSession` | Reçu via `{ session }` → `mergeSessionData` (remote-wins par ID) |
| **Ligne Facture**| Suppr ligne | `SessionDetailPage.tsx` | `sync.updateSession` + prune | Reçu via `{ session }` + `_pruneInvoiceIds` |
| **Scan** | Scan code-barres | `SessionDetailPage.tsx` | `sync.updateSession` (atomique) | Reçu via `{ session }` → `mergeSessionData` |
| **Scan** | Supprimer scan | `SessionDetailPage.tsx` | `sync.updateSession` + prune | Reçu via `{ session }` + `_pruneScanIds` |
| **Palette** | Clôturer / Réouvrir | `SessionDetailPage.tsx` | `sync.updateSession` | Reçu via `{ session }` → `paletteStates` remote-wins |
| **Colis** | Éditer / Supprimer | `SessionDetailPage.tsx` | `sync.updateSession` | Reçu via `{ session }` → `colis` fusionné |

---

## 6. Tests Unitaires, Compilation & Procédures de Validation

### 1. Tests Unitaires Existants & Nouveaux Tests
```bash
cd pointage-pro---livraison
npm test
```
- Exécuter les 39 tests existants (doivent tous réussir).
- Vérifier `test/palette-state.test.ts` (dérivation, cycle de vie, verrous).
- Vérifier `test/merge.test.ts` (test du merge `paletteStates` et de l'Option b `merge-by-id`).

### 2. Compilation TypeScript & Bundle Vite
```bash
npm run build
```
- Doit produire 0 erreur TypeScript.

### 3. Protocole de Validation Multi-Appareils (Anti-Revert sans Refresh)
1. **Test 1 : Synchronisation Palette Temps Réel** :
   - Ouvrir la session sur PC (Poste A) et Mobile/APK (Poste B).
   - Sur Poste A : clôturer la palette PAL-001.
   - Sur Poste B : **sans recharger la page**, vérifier que le badge passe immédiatement au vert "Clôturée", que le scanner se désactive et que le KPI "Clôturées" s'incrémente.
   - Sur Poste B : réouvrir la palette. Vérifier que Poste A repasse instantanément à "En cours".
2. **Test 2 : Non-Revert des Événements Manuels** :
   - Sur Poste A : modifier manuellement la quantité d'une ligne de 2 à 8.
   - Sur Poste B : sans refresh, la quantité passe à 8 en < 1 seconde.
   - Sur Poste B : scanner immédiatement un autre article.
   - Sur Poste A : sans refresh, le nouveau scan s'ajoute ET **la quantité reste à 8**. Aucun retour en arrière.
3. **Test 3 : Suppression sans Résurrection** :
   - Sur Poste A : supprimer une ligne de facture avec ses scans.
   - Sur Poste B : la ligne disparaît instantanément.
   - Poste B scanne un autre article : la ligne supprimée ne réapparaît pas sur le serveur.
