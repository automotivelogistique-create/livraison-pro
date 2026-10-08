# Plan: Correction Parsing Codes-Barres + Pré-remplissage Palette ColisEditor

## Problèmes identifiés

### Bug 1 — `key.indexOf('-')` tranche le mauvais tiret (4 emplacements)

La clé composite `${cableCode}-${orderNumber}` utilise `-` comme séparateur, mais
`cableCode` contient lui-même des `-` (ex: `224-46575-S01`).

`key.indexOf('-')` trouve le **premier** `-`, tronquant `224-46575-S01-12432` en
`cableCode="224"` / `orderNumber="46575-S01-12432"`.

**Corrections :** remplacer `indexOf('-')` par `lastIndexOf('-')` dans :

| Fichier | Ligne | Contexte |
|---|---|---|
| `App.tsx` | 660 | Items EXTRA (reconciliationData) |
| `App.tsx` | 751 | Extraction des lignes manuelles (colis detail) |
| `components/SessionDetailPage.tsx` | 431 | Items EXTRA (reconciliationData) |
| `components/SessionList.tsx` | 108 | Détection de statut EXTRA |

**Risque résiduel** : si `orderNumber` contient aussi des `-` (ex: `ORD-123`), `lastIndexOf`
échouera. Solution alternative (plus robuste) : utiliser `|` comme séparateur de clé
comme déjà fait dans `colis.ts:17` (`${s.cableCode}|${s.orderNumber}|${s.quantity}`).
Ceci requerrait de changer les clés partout — **option B** (optionnelle, plus invasif).

### Bug 2 — `parseBarcodeString` n'extrayait pas le 4e champ (NuméroPalette)

Format annoncé : `CodeArticle;Quantité;NuméroOrdre;NuméroPalette`

`parseBarcodeString` (`\services\utils\parseBarcode.ts`) ne gère que 3 champs ; le
4e champ `;NuméroPalette` est absorbé dans `orderNumber`.

**Correction :** ajouter `paletteNumber` dans l'interface `ParsedBarcode` et extraire le
3e `;` si présent.

### Bug 3 — ColisEditor : pas d'affichage du Code Article / N° Ordre en en-tête

`ColisEditor` (`components/ReconciliationTable.tsx:85-219`) n'affiche que le titre
générique "Modifier les colis".

**Correction :**
- Ajouter `cableCode?: string` et `orderNumber?: string` aux `ColisEditorProps`
- Passer via `data.find(r => rowKey(r) === editorKey)` dans le parent
- Afficher dans l'en-tête : `Modifier les colis — Article : 224-46575-S01 | Ordre : 12432`

### Bug 4 — ColisEditor : palette par défaut "—" même quand rattachée

Le `ColisEditorProps.paletteForQty` au `line 248-252` peut retourner `''` si plusieurs
palettes sont présentes. La `—` apparaît alors. L'utilisateur souhaite que la palette
réelle soit sélectionnée par défaut.

**Correction :** améliorer `paletteForQty` pour retourner la palette si au moins UNE
correspondance existe (au lieu de nécessiter que TOUTES les correspondances aient la
même palette). Garder `''` seulement si aucune palette n'est associée.

## Tâches détaillées

### 1. `services/utils/parseBarcode.ts` — Support 4-champs + interface
- Ajouter `paletteNumber?: string` à l'interface `ParsedBarcode`
- Après extraction de `orderNumber`, vérifier s'il contient un `;` supplémentaire
- Si oui : `orderNumber` = avant le `;`, `paletteNumber` = après
- Mettre à jour le docstring

### 2. `App.tsx:660` — Extraire `lastIndexOf`
```typescript
const idx = key.lastIndexOf('-');
```

### 3. `App.tsx:751` — Extraire `lastIndexOf`
```typescript
const idx = key.lastIndexOf('-');
```

### 4. `components/SessionDetailPage.tsx:431` — Extraire `lastIndexOf`
```typescript
const idx = key.lastIndexOf('-');
```

### 5. `components/SessionList.tsx:108` — Extraire `lastIndexOf`
```typescript
const idx = key.lastIndexOf('-');
```

### 6. `components/ReconciliationTable.tsx` — En-tête ColisEditor

**6a.** Ajouter props à l'interface :
```typescript
interface ColisEditorProps {
  lines: ColisGroupLine[];
  palettes: string[];
  cableCode?: string;
  orderNumber?: string;
  locked?: boolean;
  hasScan?: boolean;
  onSave: (lines: ColisGroupLine[]) => void;
  onClose: () => void;
}
```

**6b.** Mettre à jour l'en-tête (ligne ~131) :
```typescript
<h3 className="font-bold text-slate-900 flex items-center gap-2">
  <Boxes size={18} className="text-indigo-600" />
  Modifier les colis
  {(cableCode || orderNumber) && (
    <span className="text-sm font-normal text-slate-500">
      — Article : {cableCode} | Ordre : {orderNumber}
    </span>
  )}
</h3>
```

**6c.** Passer les props dans l'invocation ColisEditor (ligne ~849) :
```typescript
const editorRow = data.find(r => rowKey(r) === editorKey);
...
<ColisEditor
  cableCode={editorRow?.item.cableCode}
  orderNumber={editorRow?.item.orderNumber}
  ...
/>
```

### 7. `components/ReconciliationTable.tsx:248-252` — Améliorer `paletteForQty`

Retourner la palette si **au moins une** correspondance a une palette (au lieu de
nécessiter qu'elles soient toutes identiques) :

```typescript
const paletteForQty = (key: string, qty: number): string => {
  const matches = scannedItems.filter(s => scanKey(s) === key && s.quantity === qty && s.paletteId);
  if (matches.length > 0) {
    return matches[0].paletteId;
  }
  // Fallback: vérifier les colis existants pour cette ligne
  return '';
};
```

## Fichiers concernés

| Fichier | Lignes | Action |
|---|---|---|
| `services/utils/parseBarcode.ts` | 1-61 | Ajouter `paletteNumber`, support 4e champ |
| `App.tsx` | 660 | `indexOf` → `lastIndexOf` |
| `App.tsx` | 751 | `indexOf` → `lastIndexOf` |
| `components/SessionDetailPage.tsx` | 431 | `indexOf` → `lastIndexOf` |
| `components/SessionList.tsx` | 108 | `indexOf` → `lastIndexOf` |
| `components/ReconciliationTable.tsx` | 76-84 | Ajouter `cableCode`, `orderNumber` props |
| `components/ReconciliationTable.tsx` | 131-138 | Header affichant article + order |
| `components/ReconciliationTable.tsx` | 248-252 | Améliorer `paletteForQty` fallback |
| `components/ReconciliationTable.tsx` | 849-866 | Passer `cableCode`/`orderNumber` au ColisEditor |

## Validation

1. `npx tsc --noEmit` — 0 nouvelle erreur (les erreurs pré-existantes restent)
2. `npx vite build` — ✅
3. `npx cap copy` → `./gradlew assembleDebug` — APK généré
4. `docker compose up -d --build` — conteneurs healthy
5. Test manuel :
   - Scanner `224-46575-S01;2;12432` → `cableCode="224-46575-S01"`, `qty=2`, `order="12432"`
   - Scanner `224-46575-S01;2;12432;PAL-001` → `paletteNumber="PAL-001"`
   - Ouvrir ColisEditor → header affiche "Article : 224-46575-S01 | Ordre : 12432"
   - Palette dropdown pré-remplie avec la palette réelle, pas "—"
