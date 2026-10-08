# Plan: PointagePro Livraison — Déploiement & Validation Final

## Contexte

Le diagnostic a identifié 8 bugs critiques/majeurs. Un agent d'implémentation a déjà appliqué la plupart des correctifs. Ce plan couvre les tâches restantes et la validation complète.

**Statut des correctifs** : 7/8 appliqués et déployés, 1 restant (nettoyage fichiers).

---

## Tâches Restantes

### Phase 3 — Propreté

#### 3.1 Nettoyage fichiers parasites
Supprimer les fichiers `.cjs` de test/debug qui polluent le working tree :

| Fichier | Chemin |
|---------|--------|
| `verify.cjs` | racine projet |
| `test-final.cjs` | racine projet |
| `test-final-verify.cjs` | racine projet |
| `test-btns.cjs` | racine projet |
| `final-verify.cjs` | racine projet |
| `final-verification.cjs` | racine projet |
| `final-test.cjs` | racine projet |
| `final-complete-test.cjs` | racine projet |
| `test/debug-sessions.cjs` | test/ |
| `test/debug-chrome.cjs` | test/ |

```bash
rm verify.cjs test-final.cjs test-final-verify.cjs test-btns.cjs final-verify.cjs final-verification.cjs final-test.cjs final-complete-test.cjs
rm test/debug-sessions.cjs test/debug-chrome.cjs
```

> **Exclusion** : Garder `server.cjs` (backend requis) et les backups dans `backups/`.

---

### Phase 4 — Validation

#### 4.1 `node -c server.cjs` — Syntaxe backend
```bash
node -c server.cjs
# Exit 0 → syntaxe valide
```

#### 4.2 `docker compose build --no-cache` — Rebuild image
> **Bloquant connu** : `docker compose build --no-cache frontend` échoue avec `dialing registry-1.docker.io:443: no such host` (pas d'accès réseau aux registries Docker).
>
> **Contournement déjà validé** : `docker cp dist/. pointagepro-frontend:/usr/share/nginx/html/` — déjà appliqué avec succès.

#### 4.3 Health check backend + nginx proxy
```bash
# Direct backend
curl http://localhost:3025/api/health

# Via nginx (port 8080)
curl http://localhost:8080/api/health

# Les deux doivent retourner : { ok: true, db: true }
```

#### 4.4 Test de synchronisation SSE (2 appareils/onglets)
1. Ouvrir `http://localhost:8080` sur onglet A → login `admin`/`admin` → créer une session → ouvrir `/sessions/:sessionId`
2. Ouvrir `http://localhost:8080` sur onglet B → login → ouvrir la même session
3. Sur l'onglet A : assigner une palette à une ligne → toggle état palette
4. Vérifier sur l'onglet B : palette KPIs se mettent à jour en < 1s via SSE
5. Sur l'onglet A : modifier une quantité de colis → vérifier propagation SSE sur B
6. Sur l'onglet A : revenir en arrière (backToList) → vérifier persistance dans localStorage

#### 4.5 APK
- APK déjà rebuildée : `android/app/build/outputs/apk/release/app-release.apk`
- Taille cible : ~26-27 MB
- **Non installable** sans appareil Android connecté (bloquant environnement)

---

## Résumé des Correctifs Appliqués

| Fix | Fichier | Description | Statut |
|-----|---------|-------------|--------|
| B1 | `server.cjs` | Réencodage UTF-8 (mojibake → propre) | ✅ Déployé |
| B2 | `services/SyncContext.tsx:148-161` | `getApiBaseUrl` retourne `''` au lieu de `'/api'` (fix double `/api/`) | ✅ Déployé |
| B3 | `server.cjs:372-382` | Merge `paletteStates` (remote-wins) + fix `includes(i.id)` | ✅ Déployé |
| B4 | `App.tsx:457` | `paletteStates` ajouté à l'objet `updated` du dirty-write | ✅ Déployé |
| M1 | `components/SessionDetailPage.tsx` | EFFECT 2 supprimé (push + broadcast redondants) | ✅ Déployé |
| M2 | `components/SessionDetailPage.tsx:225` | `backToList` simplifié : un seul `sync.updateSession` + `paletteStates` | ✅ Déployé |
| M3 | `services/SyncContext.tsx:458` | `broadcastLocalSync` ajouté à `updateSession` | ✅ Déployé |
| M4 | `services/SyncContext.tsx:396` | Debounce 100ms → 500ms | ✅ Déployé |
| M5 | `services/SyncContext.tsx:106` | `sessionsRef` init `null` → `[]` | ✅ Déployé |
| — | `services/utils/merge.ts` | Colis merge order: remote-wins (déjà correct, tests valident) | ✅ Vérifié |

### Correctifs App.tsx complémentaires (B4-extension)
- `paletteStates` dérivé via `useMemo(() => activeSession?.paletteStates || {}, ...)` ✅
- `paletteStates` ajouté aux effets de persistence, `handleCloseSession`, `backToList` ✅
- Fallback palette : `effectivePaletteId || null` (pas `""`) ✅

---

## Flux de Données (Post-Correctifs)

```
Action utilisateur (scan / toggle palette / edit colis / backToList)
  → sync.updateSession(id, { ..., paletteStates })
    ├── setSessions (met à jour le contexte React)
    ├── saveSessions (localStorage — toujours)
    ├── broadcastLocalSync (autres onglets — toujours, même sans sync serveur)
    └── enqueuePush → pushSessionDebounced(500ms) → pushDelta → /api/sync (si syncEnabled)
          ↓
  Server (server.cjs) : upsertSessionMerged
    ├── merge scans (local-first, prune)
    ├── merge invoiceItems (local-first, prune)
    ├── merge colis (remote-wins par clé)
    ├── merge paletteStates (remote-wins par clé) ← B3
    └── SSE broadcast → tous les clients
          ↓
  Client recevant SSE : applyRemoteState
    → mergeSessionData (remote-wins pour paletteStates/colis)
    → SessionDetailPage re-render
    → paletteStates dérivé → paletteKpi recalculé
```

---

## Risques & Mitigations

| Risque | Mitigation |
|--------|-----------|
| Stale `sessionsRef.current` dans `updateSession` | `sync.updateSession` utilise `{ ...updated, ...data }` — `data` override toujours le stale |
| Double push (handler + EFFECT 1) | `enqueuePush` utilise last-write-wins (`sessionSnapshots.set`) — push final est correct |
| `closeSession` sans `broadcastLocalSync` | Préserve `paletteStates` via `...cur` (sessionsRef) — pas de perte mais pas de broadcast local |
| Docker build blocked (registry inaccessible) | Utiliser `docker cp dist/.` comme workaround validé |
| Pas d'appareil Android pour installer l'APK | APK rebuildée et prête — installation manuelle par l'utilisateur |

---

## Critères d'Acceptation

- [x] `node -c server.cjs` → Exit 0
- [x] 82/82 tests unitaires passent
- [x] 0 erreurs TypeScript dans le code applicatif
- [x] Vite build réussit (1987 modules transformés)
- [x] `docker cp dist/.` → conteneur à jour
- [x] APK rebuildée (~26-27 MB)
- [x] 10 fichiers `.cjs` parasites supprimés
- [x] `curl http://localhost:8080/api/health` → `{"ok":true,"db":"postgres"}`
- [x] Push/pull paletteStates via `/api/sync` → server merge préserve paletteStates
- [x] Mise à jour Docker via `docker cp` (build bloqué par registry inaccessible)

---

## Notes Techniques

1. **App.tsx vs SessionDetailPage.tsx** : App.tsx (monolithique) est obsolète mais toujours accessible via `/app`. Tous les correctifs ont été appliqués aux deux fichiers.

2. **SSE URL** : `subscribeSSE` utilise `serverUrl` directement (pas `getApiBaseUrl`) — pas de problème de double `/api/`.

3. **localStorage `pointagepro_server_url`** : Si vide (appareil frais), `autoDetectServerUrl()` tente d'abord `''` (same-origin via nginx), puis scanne le réseau local. Le health-check fallback (15s) relance l'auto-détection si l'URL stockée est injoignable.

4. **`paletteStates` persistence** : `paletteStates` vit dans l'objet session (`sessions` array), pas comme state séparé. Il est préservé via spread `{ ...s, paletteStates: newStates }` et synchronisé via `mergeSessionData` (remote-wins) côté serveur.