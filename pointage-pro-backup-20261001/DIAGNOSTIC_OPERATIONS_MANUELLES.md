# RAPPORT DE DIAGNOSTIC : Opérations manuelles non enregistrées / non synchronisées

**Projet :** PointagePro Livraison  
**Date :** 2026-09-17  
**Branche :** main (commit `cbedbd6`)

---

## 🔍 Résumé exécutif

Le code de synchronisation (SSE, file push séquentielle, merge serveur) est **globalement solide**. Le problème principal est l'oubli du flag `viewDirtyRef.current = true` dans un handler critique (`handleUpdateColis` dans `App.tsx`), ce qui empêche la propagation des modifications de colis vers le serveur.

---

## 1. Flux "Ajout manuel" — ✅ FONCTIONNEL

**Chemin complet :**
```
ManualAddModal.submit() 
  → onSubmit(cableCode, quantity, orderNumber, palette)
  → App.tsx:handleManualAddItem() [ligne 1166]
    → setInvoiceItems() ✓
    → setScannedItems() ✓
    → enqueuePush('session', updatedSession) ✓
    → fetch POST /api/sessions/:id/scan (direct SSE push) ✓
```

**Points validés :**
- `ManualAddModal` reçoit `paletteOptions` et `defaultPalette`
- `onSubmit` appelé avec 4 paramètres
- Création `InvoiceItem` + `ScannedItem`
- Push via `enqueuePush` (file séquentielle persistée localStorage)
- Push direct via `fetch` vers endpoint SSE

---

## 2. Flux "Modification colis" — 🔴 **CRITIQUE : FLAG MANQUANT**

### Code actuel `App.tsx` (ligne 1213) :
```typescript
const handleUpdateColis = (key: string, lines: ColisGroupLine[]) => {
  // ...
  setColisMap(prev => {
    const newColisMap = { ...prev, [key]: lines };
    broadcastLocalSync({ type: 'colis', payload: { key, lines, activeSessionId } });
    if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        enqueuePush('session', { ...session, colis: newColisMap }, serverUrl, clientIdRef.current);
      }
    }
    return newColisMap;
  });
  // ❌ viewDirtyRef.current = true MANQUANT !
};
```

### UseEffect bloquant (ligne ~460) :
```typescript
useEffect(() => {
  if (!syncEnabled || !serverUrl || !activeSessionId) return;
  if (!viewDirtyRef.current) return;  // ← BLOQUÉ SI FALSE
  // ... push temps réel
}, [syncEnabled, serverUrl, activeSessionId, invoiceItems, scannedItems, colisMap, sessions]);
```

### Comparaison `SessionDetailPage.tsx` (ligne 302) — **CORRECT** :
```typescript
const handleUpdateColis = useCallback((key: string, lines: ColisGroupLine[]) => {
  if (isClosed) return;
  viewDirtyRef.current = true;  // ✅ PRÉSENT
  // ... sync.updateSession + enqueuePush + broadcastLocalSync
}, [...]);
```

**Impact :** Toute modification de colis dans la vue principale (`App.tsx`) **ne déclenche jamais la synchronisation serveur**.

---

## 3. Flux "Assignation palette" — ⚠️ PARTIELLEMENT CORRECT

| Fichier | `viewDirtyRef.current = true` | Push synchronisé |
|---|---|---|
| `App.tsx` (ligne 1234) | ✅ Oui | Dans callback `setScannedItems` |
| `SessionDetailPage.tsx` (ligne 323) | ✅ Oui | `enqueuePush` + `broadcastLocalSync` direct |

**Risque :** Dans `App.tsx`, le push est niché dans le callback de `setScannedItems`, pas dans le `useEffect` principal — peut créer des décalages.

---

## 4. Endpoint `/api/sessions/:id/scan` — ❌ INEXISTANT

**Code client (`App.tsx` ligne 1199-1208) :**
```typescript
fetch(`${serverUrl}/api/sessions/${activeSessionId}/scan`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ... })
}).catch(() => {}); // Silent fail
```

**Routes serveur existantes (`server.cjs`) :**
- `GET /api/sync`
- `POST /api/sync`
- `DELETE /api/sync/session/:id`
- `GET /api/events`
- `GET /api/health`

**Conséquence :** Le `fetch` direct échoue silencieusement. Heureusement `enqueuePush` fonctionne via `/api/sync`.

---

## 5. Palette vide non gérée — ⚠️ MOYEN

**`ManualAddModal` (ligne 136-145) :**
```tsx
<select value={palette} onChange={(e) => setPalette(e.target.value)}>
  <option value="">Toutes / non assignée</option>
  ...
</select>
```

**`handleManualAddItem` (App.tsx ligne 1180) :**
```typescript
paletteId: paletteId || (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : ''),
```

**Problème :** `""` (chaîne vide) est truthy pour `||` → `paletteId = ""` au lieu de la palette courante.

**Correction :**
```typescript
paletteId: paletteId && paletteId !== '' ? paletteId : (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : ''),
```

---

## 6. Incohérence persistance palette — ⚠️ MOYEN

| Fichier | Logique |
|---|---|
| `App.tsx` | `sessionStorage` par session (`PALETTE_STORAGE_KEY`) via `loadPersistedPalette`/`savePersistedPalette` |
| `SessionDetailPage.tsx` | `session.paletteId || ALL_PALETTES` (pas de sessionStorage) |

**Résultat :** La palette peut ne pas se restaurer correctement selon le point d'entrée.

---

## 7. Guard `syncingFromLocalRef` — 🟢 SURVEILLANCE

**`SyncContext.tsx` ligne 348-380 :**
```typescript
syncingFromLocalRef.current = true;
// ... enqueuePush
// ...
if (syncingFromLocalRef.current) {
  syncingFromLocalRef.current = false;
  return; // Retour précoce — comportement voulu anti-boucle
}
```

**Risque :** Masque d'éventuels bugs du miroir si mal déclenché. À surveiller en debug.

---

## 🎯 TABLEAU RÉCAPITULATIF

| # | Problème | Fichier:Ligne | Impact | Gravité |
|---|---|---|---|---|
| **1** | `viewDirtyRef.current = true` manquant dans `handleUpdateColis` | `App.tsx:1215` | Modif colis jamais poussée | 🔴 **CRITIQUE** |
| **2** | Endpoint `/api/sessions/:id/scan` inexistant | `server.cjs` | Push direct silencieux échoué | 🟡 MOYEN |
| **3** | Palette vide `""` non gérée | `App.tsx:1180` | Ajout manuel sans palette | 🟡 MOYEN |
| **4** | Guard `syncingFromLocalRef` opaque | `SyncContext.tsx:376` | Debug difficile | 🟢 FAIBLE |
| **5** | Persistance palette divergente | `App.tsx` vs `SessionDetailPage.tsx` | Restauration incohérente | 🟡 MOYEN |
| **6** | Clé réconciliation `indexOf` vs `lastIndexOf` | Multiples | Codes avec tirets cassés | 🟡 MOYEN |

---

## ✅ ACTIONS RECOMMANDÉES (Ordre de priorité)

### 1. **CRITIQUE** — Corriger `handleUpdateColis` dans `App.tsx`
```typescript
const handleUpdateColis = (key: string, lines: ColisGroupLine[]) => {
  if (isClosed) return;
  viewDirtyRef.current = true;  // ← AJOUTER ICI
  // ... reste du code
};
```

### 2. **MOYEN** — Corriger fallback palette
```typescript
paletteId: paletteId && paletteId !== '' ? paletteId : (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : ''),
```

### 3. **MOYEN** — Supprimer `fetch` vers endpoint inexistant
Lignes 1199-1208 dans `App.tsx` — `enqueuePush` suffit.

### 4. **MOYEN** — Unifier persistance palette
Utiliser `loadPersistedPalette`/`savePersistedPalette` dans `SessionDetailPage.tsx` aussi.

### 5. **VÉRIFICATION** — Test manuel complet
1. Ajout manuel → vérif `localStorage` (`pointagepro_pending_push_v1`)
2. `GET /api/sync` → vérif entité `session` mise à jour
3. Second appareil → vérif réception SSE (`event: sync`)

---

## 📝 Fichiers concernés par les corrections

| Fichier | Corrections |
|---|---|
| `App.tsx` | #1, #2, #3, #4 (persistance palette) |
| `SessionDetailPage.tsx` | #4 (persistance palette) |
| `server.cjs` | Documentation : endpoint `/scan` non requis |
| `SyncContext.tsx` | Ajout logs debug autour de `syncingFromLocalRef` |

---

*Rapport généré automatiquement à partir de l'analyse du code source.*