# Plan: Correction Comptage Colis + Nettoyage Titre PDF

## Contexte

Après analyse du code, deux bugs sont identifiés :

### Bug 1 — Comptage colis manuel dans `colisDetailForPalette` (App.tsx:732-778)

La fonction `colisDetailForPalette` agrège les colis scannés ET manuels. Pour les **lignes manuelles**
(issues de `colisMap`), le code pousse une entrée par `ColisGroupLine` dans `manualRows` mais n'inclut
**pas le champ `nbColis`** — il n'envoie que `qtyPerColis`. L'agrégation finale incrémente `nbColis` de
+1 par entrée au lieu d'ajouter `l.nbColis` :

```typescript
// LIGNE 756 — BUG : nbColis ignoré
manualRows.push({ cableCode, orderNumber, qtyPerColis: l.qtyPerColis });

// LIGNE 767 — BUG : toujours +1
existing.nbColis += 1;
```

**Scénario** : 2 colis manuels de 100 pcs (1 ligne `ColisGroupLine` avec nbColis=2) →
affiche "1 colis × 100" au lieu de "2 colis × 100".

**Pistes de correction** :
- (A) Inclure `nbColis` dans `manualRows` et utiliser `r.nbColis` dans l'agrégation
- (B) Utiliser `computeColisGroups` (déjà correct) au lieu de la logique manuelle

**Décision** : Option A — modification ciblée, préserve le comportement existant pour les scans.

### Bug 2 — Titre PDF "PALETTE N° PAL-004" + date en dessous

```typescript
// App.tsx:2228-2229
<h1 className="text-3xl font-bold">PALETTE N° {printPalette}</h1>
<p className="text-sm text-slate-500 mt-1">{today}</p>
```

`printPalette` = `"PAL-004"` → affiche "PALETTE N° PAL-004".
La date est affichée sous le titre (supprimer), et déplacer dans le coin supérieur droit
de l'en-tête standard.

## Tâches

### 1. `App.tsx:748-771` — Fix comptage colis manuels

**1a.** Changer le type de `manualRows` pour inclure `nbColis` :

```typescript
const manualRows: { cableCode: string; orderNumber: string; qtyPerColis: number; nbColis: number }[] = [];
```

**1b.** Utiliser `l.nbColis` dans le push :

```typescript
lines.forEach(l => {
  manualRows.push({ cableCode, orderNumber, qtyPerColis: l.qtyPerColis, nbColis: l.nbColis });
});
```

**1c.** Changer le type de `scannedRows` pour inclure `nbColis: 1` :

```typescript
const scannedRows: { cableCode: string; orderNumber: string; qtyPerColis: number; nbColis: number }[] = [];
base.forEach(s => {
  const key = `${s.cableCode}-${s.orderNumber}`;
  if (manualByKey.has(key)) return;
  scannedRows.push({ cableCode: s.cableCode, orderNumber: s.orderNumber, qtyPerColis: s.quantity, nbColis: 1 });
});
```

**1d.** Changer l'agrégation pour utiliser `nbColis` du row :

```typescript
const groupMap = new Map<string, { cableCode: string; orderNumber: string; qtyPerColis: number; nbColis: number }>();
allRows.forEach(r => {
  const groupKey = `${r.cableCode}|${r.orderNumber}|${r.qtyPerColis}`;
  const existing = groupMap.get(groupKey);
  if (existing) {
    existing.nbColis += r.nbColis;
  } else {
    groupMap.set(groupKey, { cableCode: r.cableCode, orderNumber: r.orderNumber, qtyPerColis: r.qtyPerColis, nbColis: r.nbColis });
  }
});
```

**1e.** Le `totalQty` reste `g.nbColis * g.qtyPerColis` — déjà correct ✅

### 2. `App.tsx:2225-2230` — Nettoyage titre PDF

**2a.** Strip le préfixe `PAL-` du titre :

```typescript
<h1 className="text-3xl font-bold">PALETTE N° {printPalette.replace(/^PAL-/, '')}</h1>
```

**2b.** Supprimer la balise date sous le titre.

**2c.** Ajouter la date d'impression dans le coin supérieur droit de l'en-tête
standard (tableau REFERENCE FACTURE / EXPÉDITEUR). Ajouter un `<td>` ou un `<div>`
en haut à droite :

```typescript
const today = new Date().toLocaleDateString('fr-FR');
// Dans le coin supérieur droit, dans le tableau d'en-tête ou au-dessus :
<span className="text-xs text-slate-400">{today}</span>
```

→ Placer la date dans le `<td>` EXPÉDITEUR/METTENTE (coin supérieur droit) ou
ajouter une petite ligne au-dessus du tableau.

### 3. Vérification `colisDetailForPalette` dans `SessionDetailPage.tsx`

`SessionDetailPage.tsx` n'a pas de `colisDetailForPalette` — il utilise `window.print()`
sur le même `#print-area` de App.tsx. ✅ Aucun changement.

## Fichiers concernés

| Fichier | Lignes | Action |
|---|---|---|
| `App.tsx` | 741-746 | Add `nbColis` to `scannedRows` push (value=1) |
| `App.tsx` | 748-758 | Add `nbColis` to `manualRows` type + push (value=`l.nbColis`) |
| `App.tsx` | 762-771 | Aggregation uses `r.nbColis` instead of `+ 1` |
| `App.tsx` | 2228-2229 | Strip `PAL-` prefix, remove date `<p>` |
| `App.tsx` | ~2260 | Add print date in top-right header |

## Validation

1. `npx tsc --noEmit` — 0 nouvelle erreur
2. `npx vite build` — ✅
3. `npx cap copy` + `./gradlew assembleDebug` — APK OK
4. `docker compose up -d --build` — ✅
5. Test scénario :
   - 2 scans `224-46575-S01;100;12432` sur PAL-004 → PDF montre "2 colis × 100 = 200"
   - 1 ligne manuelle nbColis=3, qtyPerColis=50 → PDF montre "3 colis × 50 = 150"
   - Titre PDF : "PALETTE N° 004" (sans PAL-)
   - Date imprimée dans le coin supérieur droit, pas sous le titre
