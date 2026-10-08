# Plan: Gestion Palette / Verrouillage Scan / Isolation Multi-Postes / Sync Temps Réel

## Contexte

Le projet PointagePro est une application Capacitor + React avec un serveur backend Node/Express
(SSE + push queue). La plupart de l'infrastructure de synchronisation temps réel **existe déjà** :

- `services/sync.ts` : `subscribeSSE()`, `enqueuePush()`, `flushNow()`, `broadcastLocalSync()`, anti-écho via `clientId`
- `services/SyncContext.tsx` : SSE subscription, BroadcastChannel local, polling 3s de repli, pull initial
- `server.cjs` : `POST /api/sync` (push), `GET /api/events` (SSE), `sseBroadcast()` avec anti-écho
- Palette selection est **déjà** un state React local (non synchronisé via SSE) → isolation multi-postes OK

## Problèmes identifiés

### Bug critique — Scanner non verrouillé quand "Tous" est sélectionné (App.tsx)

```
App.tsx:175  const [currentPalette, setCurrentPalette] = useState<string>('');
App.tsx:2144 disabled={!currentPalette || isClosed || !can(currentUser, 'SCAN_ARTICLES')}
```

Quand `currentPalette === ALL_PALETTES` ('TOUTES' — truthy), `!currentPalette` est `false`,
le scanner **n'est pas désactivé**. Contrairement à `SessionDetailPage.tsx:679` qui est correct :
`disabled={!currentPalette || currentPalette === ALL_PALETTES || isClosed}`

### Placeholder texte

```
BarcodeScanner.tsx:99  placeholder={disabled ? "Veuillez sélectionner une palette..." : "..."}
```
Le libellé doit être exactement : "Veuillez sélectionner une palette pour activer le scan."

### Default palette

`App.tsx:175` initialise à `''` au lieu de `ALL_PALETTES`. Le dropdown affiche vide au lancement.

## Tâches

### 1. App.tsx — Correction du state initial de palette

**Ligne 175** : changer `useState<string>('')` → `useState<string>(ALL_PALETTES)`

### 2. App.tsx — Correction du disabled BarcodeScanner (bug critique)

**Ligne 2144** : ajouter `currentPalette === ALL_PALETTES ||` au `disabled` :

```typescript
disabled={!currentPalette || currentPalette === ALL_PALETTES || isClosed || !can(currentUser, 'SCAN_ARTICLES')}
```

### 3. App.tsx — Correction du disabled dans SessionDetailPage (vérifier)

`SessionDetailPage.tsx:679` est **déjà correct** :
```typescript
disabled={!currentPalette || currentPalette === ALL_PALETTES || isClosed}
```
→ Aucun changement nécessaire.

### 4. BarcodeScanner.tsx — Placeholder texte

**Ligne 99** : mettre à jour le placeholder :
```
placeholder={disabled ? "Veuillez sélectionner une palette pour activer le scan." : "Douchette: saisissez ici (CodeCable;Quantité;NuméroOrdre) ou scannez manuellement..."}
```

### 5. App.tsx — Garantir la persistance de la palette après scan (déjà corrigé)

L'edit appliqué plus haut dans `onNewScan` (lignes 1595-1605) conserve la palette active :
- Si `activeSession.paletteId` existe → restaure la palette de la session
- Sinon si palette = "Tous" ou vide → default au premier `PAL-XXX`
- Sinon → conserve `currentPalette` inchangé

→ Aucun changement additionnel. ✅

### 6. SessionDetailPage.tsx — loadSession palette (déjà corrigé)

L'edit appliqué plus haut (ligne 157) : `setCurrentPalette(session.paletteId || ALL_PALETTES)` ✅

### 7. Isolation multi-postes — SessionStorage (optionnel, pour persistance locale)

Sauvegarder le choix de palette dans `sessionStorage` pour le persister au redémarrage
de l'appareil sans affecter d'autres appareils. C'est **déjà** un state React local
non synchronisé — la persistance est optionnelle.

**App.tsx** :
- Ajouter `sessionStorage` persistence pour `currentPalette` (clé `pointagepro_palette_<sessionId>`)
- Ne pas stocker dans le state de session (`paletteId` sur `DeliverySession` reste undefined
  quand "Tous" est sélectionné, ce qui est correct)

**SessionDetailPage.tsx** :
- Même logique de sessionStorage (clé `pointagepro_sdp_palette_<sessionId>`)
- Initialiser `useState<string>(ALL_PALETTES)` → `useState<string>(() => loadPersistedPalette() || ALL_PALETTES)`

### 8. Sync temps réel — Status

Déjà implémenté et fonctionnel :

- SSE : `subscribeSSE()` dans `sync.ts` + `sseBroadcast()` dans `server.cjs`
- Anti-écho : `source: clientId` dans le payload SSE, ignoré si `data.source === opts.clientId`
- Push : `enqueuePush('session', updated, serverUrl, clientIdRef.current)` → `flushNow()`
- `SyncContext.tsx` : SSE + BroadcastChannel + polling 3s fallback + pull initial au mount
- `App.tsx:454-465` : useEffect pousse session modifiée vers serveur en temps réel
- `SessionDetailPage.tsx` : `enqueuePush` + `broadcastLocalSync` dans chaque mutation

→ **Aucun changement nécessaire.** ✅

## Fichiers concernés

| Fichier | Lignes | Action |
|---|---|---|
| `App.tsx` | 175 | Changer `useState('')` → `useState(ALL_PALETTES)` |
| `App.tsx` | 2144 | Ajouter `currentPalette === ALL_PALETTES ||` au `disabled` |
| `components/BarcodeScanner.tsx` | 99 | Mettre à jour placeholder texte |
| `components/SessionDetailPage.tsx` | 679 | Vérifier (déjà correct) ✅ |
| `components/SessionDetailPage.tsx` | 80, 157 | Vérifier (déjà corrigé) ✅ |
| `App.tsx` | 1595-1605 | Vérifier (déjà corrigé) ✅ |

## Validation

1. `npx tsc --noEmit` — 0 erreur TypeScript
2. `npx vite build` — build réussie
3. `npx cap copy` — assets copiés
4. `./gradlew assembleDebug` — APK généré
5. Docker : `docker compose up -d --build` — conteneurs healthy
6. Scénario manuel :
   - Relance APK → dropdown palette sur "Tous", champ scan disabled
   - Sélectionne PAL-001 → champ scan enabled, placeholder changé
   - Scan → palette reste sur PAL-001
   - Redémarrage appareil → dropdown sur "Tous" (sessionStorage ou state default)
   - Poste A scanne, Poste B → SSE met à jour en temps réel
   - Poste A sur PAL-001, Poste B sur PAL-003 → indépendants
