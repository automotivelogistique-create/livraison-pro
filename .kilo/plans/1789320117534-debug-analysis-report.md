# RAPPORT DE VÉRIFICATION POST-DIAGNOSTIC — PointagePro Livraison
**Date** : 2026-09-30  
**Scope** : Vérification d'état post-déploiement — Code source + serveur + infrastructure

---

## 📁 Architecture du Projet

```
pointage-pro---livraison/
├── App.tsx                          # Ancien monolithique (2241 lignes) — ACCÉDÉ via /app
├── components/
│   ├── SessionDetailPage.tsx        # Version modulaire (1071 lignes) — ROUTE PRINCIPALE /sessions/:sessionId
├── services/
│   ├── SyncContext.tsx              # Single Source of Truth — persistence + SSE + push
│   ├── sync.ts                      # Primitifs: enqueuePush, pullState, pushDelta, SSE
│   ├── deliverySessions.ts          # localStorage persistence
│   └── utils/
│       └── merge.ts                 # mergeSessionData + mergeById
├── services/Router.tsx              # Routes: /login → /sessions → /sessions/:sessionId (SessionDetailPage)
├── server.cjs                       # Backend Express — API + SSE (CODE CORROMPU)
├── frontend/nginx.conf              # Reverse proxy /api/ → backend:3025
├── backend/Dockerfile               # COPY server.cjs
├── docker-compose.yml              # db + backend + frontend + backup
├── test/                            # 8 test files — 83 tests pass
├── backups/                          # Snapshots de secours
└── PLAN_UNIQUE_EXECUTION.md          # Plan d'implémentation (52 pages)
```

---

## ✅ CE QUI EST CORRIGÉ DANS LE CODE MODULAIRE (SessionDetailPage.tsx)

| Fix | Fichier:Ligne | Évidence |
|-----|---------------|----------|
| `paletteStates` dans EFFECT 1 | SessionDetailPage.tsx:193 | `sync.updateSession(activeSessionId, { invoiceItems, scannedItems, colis: colisMap, paletteStates })` |
| `paletteStates` dans SyncContext persistence | SyncContext.tsx:407 | `paletteStates: session.paletteStates` dans `updated` |
| `paletteStates` dérivé de `activeSession` | SessionDetailPage.tsx:168-170 | `useMemo(() => activeSession?.paletteStates \|\| {}, ...)` |
| `isPaletteLocked` défini dans le composant | SessionDetailPage.tsx:219-224 | Callback correctement déclaré |
| `handleScan` utilise update fonctionnelle | SessionDetailPage.tsx:311 | `setScannedItems(prev => [newItem, ...prev])` |
| `handleScan` pousse paletteStates | SessionDetailPage.tsx:317-319 | `sync.updateSession({ paletteStates: newStates })` |
| `handleDeleteScan` utilise update fonctionnelle | SessionDetailPage.tsx:344-350 | `setScannedItems(prev => prev.filter(...))` |
| `handleUpdateColis` clean | SessionDetailPage.tsx:354-358 | `setColisMap` + `viewDirtyRef` uniquement |
| `handleAssignPalette` clean | SessionDetailPage.tsx:373-403 | `setScannedItems` + `setColisMap` + auto-transition paletteStates |
| SSE spread order (local-first) | SyncContext.tsx:260,276 | `{ ...local, ...r.session, ... }` — local-first correct |
| merge.ts colis (remote-wins) | merge.ts:32 | `{ ...(local.colis), ...(remote.colis) }` — remote wins ✅ |
| merge.ts paletteStates (remote-wins) | merge.ts:36-39 | `{ ...(local.paletteStates), ...(remote.paletteStates) }` ✅ |
| 83/83 tests pass | — | `npx vitest run --exclude "**/backup*/**/*.test.ts"` |

---

## 🔴 BLOQUANTS CRITIQUES — À CORRIGER IMMÉDIATEMENT

### B1. server.cjs encodage corrompu
**Fichier** : `server.cjs` (ligne 114, 507, 302, etc.)
**Symptôme** : `Verrou R├ëENTRANT`, `t├léphone` — mojibake UTF-8/Latin-1
**Impact** : **Node.js ne peut pas exécuter le serveur** → Backend ne démarre pas → Sync SSE/push impossible
**Vérification** : Le serveur ne répond pas sur `:3025` — `curl http://localhost:3025/api/health` échoue

```bash
# CORRECTION :
iconv -f UTF-8 -t UTF-8//IGNORE server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs
# Ou si vraiment UTF-16 :
iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs
# Vérifier :
head -1 server.cjs  # Doit afficher : // PointagePro Livraison - Serveur de synchronisation
```

### B2. Double /api/ — 404 sur pull + health check
**Fichier** : `services/SyncContext.tsx:148-161` (`getApiBaseUrl`)
**Symptôme** : `GET /api/api/sync` → 404 (double préfixe `/api/`)

```typescript
// SyncContext.tsx:148-161 — VERIFICATION
const getApiBaseUrl = useCallback((url: string): string => {
  if (!url) return '/api';  // ← PROBLÈME : '/api'
  try {
    const u = new URL(normalizeServerUrl(url));
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return '/api';  // ← PROBLÈME : retourne '/api'
    }
    return normalizeServerUrl(url);
  } catch {
    return '/api';  // ← PROBLÈME : '/api'
  }
}, []);
```

Ensuite, `pullState` et `checkServerHealth` ajoutent `/api/sync` ou `/api/health`:
```typescript
// sync.ts:264
const res = await fetch(`${url}/api/sync`, ...);  // url='/api' → '/api/api/sync' ❌

// sync.ts:322
const res = await fetch(`${url}/api/health`, ...);  // url='/api' → '/api/api/health' ❌
```

**Note** : `enqueuePush` utilise `serverUrl` directement (pas `getApiBaseUrl`), donc les push fonctionnent. Mais `pullState` (initial pull, polling) et `checkServerHealth` (diagnostic) sont cassés.

```typescript
// CORRECTION : SyncContext.tsx:149, 155, 159 — changer '/api' en ''
if (!url) return '';        // ← au lieu de '/api'
// ...
return '';                  // ← au lieu de normalizeServerUrl(url) pour localhost
// ...
return '';                  // ← au lieu de '/api'
```

### B3. server.cjs ne fusionne pas paletteStates
**Fichier** : `server.cjs:263-268` (`upsertSessionMerged`)

```javascript
// ACTUEL (ligne 263-268) :
merged = {
  ...payload,                                    // paletteStates vient du payload
  scannedItems: Array.from(scanMap.values()),
  invoiceItems: Array.from(invMap.values()),
  colis: { ...(stored.colis || {}), ...(payload.colis || {}) },
};
// ← PAS de merge paletteStates : { ...(stored.paletteStates), ...(payload.paletteStates) }
```

**Problème** : Si un `payload` ne contient pas `paletteStates` (ex: mise à jour colis seulement), le `...payload` ne le porte pas → `upsertEntity` écrase le stored → `paletteStates` perdu dans le state serveur.

**Fix** :
```javascript
const mergedPaletteStates = {
  ...(stored ? (stored.paletteStates || {}) : {}),
  ...(payload.paletteStates || {}),
};
merged = {
  ...payload,
  scannedItems: Array.from(scanMap.values()),
  invoiceItems: Array.from(invMap.values()),
  colis: { ...(stored.colis || {}), ...(payload.colis || {}) },
  paletteStates: mergedPaletteStates,  // ← AJOUT
};
```

### B4. App.tsx (monolithique) — paletteStates manquant du dirty-write
**Fichier** : `App.tsx:457`

```typescript
// App.tsx:457 — ANCIEN CODE, manque paletteStates
const updated = { ...session, invoiceItems, scannedItems, colis: colisMap };
//                                             ^^^^^^^^^^^^^^^^  ^^^^^^^^^^^^
//                                             MANQUE: paletteStates
```

**Impact** : Sur l'ancien route `/app`, les changements de palette sont perdus au rafraîchissement.

> **Note** : Le code modulaire (`SessionDetailPage.tsx:193`) a CORRIGÉ ce problème. Mais `App.tsx` n'est pas corrigé — il reste accessible via `/app`.

---

## 🟡 MAJEURS — À CORRIGER APRÈS LES BLOQUANTS

### M1. SessionDetailPage.tsx — EFFECT 2 (persistence serveur redondante)
**Fichier** : `SessionDetailPage.tsx:197-208`

```typescript
// EFFET 2: Push serveur (uniquement si sync activée)
useEffect(() => {
  if (!sync.syncEnabled || !activeSessionId) return;
  if (!syncPendingRef.current) return;
  syncPendingRef.current = false;
  const session = sessions.find(s => s.id === activeSessionId);
  if (!session) return;
  const updated = { ...session, invoiceItems, scannedItems, colis: colisMap };  // ← MANQUE paletteStates
  enqueuePush('session', updated, sync.serverUrl, clientIdRef.current);          // ← DOUBLON (sync.updateSession déjà push)
  flushNow();
  broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, ...updated } }); // ← DOUBLON
}, [sync.syncEnabled, sync.serverUrl, activeSessionId, invoiceItems, scannedItems, colisMap, sessions]); // ← MANQUE paletteStates
```

**Problèmes** :
1. Manque `paletteStates` dans `updated` → état de palette perdu dans le push
2. Manque `paletteStates` dans le dependency array → l'effet ne se déclenche pas quand seule paletteStates change
3. `sync.updateSession` (EFFECT 1, ligne 193) **déjà pousse** via SyncContext → push en double
4. `broadcastLocalSync` appelé deux fois (EFFECT 2 + SyncContext persistence effect)

**Fix** : Supprimer EFFECT 2 complètement. SyncContext's `updateSession` gère le push.

### M2. SessionDetailPage.tsx — backToList persistance duplicate
**Fichier** : `SessionDetailPage.tsx:247-270`

```typescript
// backToList (ligne 251-265)
const updated = {
  ...cur,
  invoiceItems,
  scannedItems,
  paletteId: ...,
  colis: colisMap,
};  // ← MANQUE paletteStates
sync.updateSession(activeSessionId, updated);                           // ← Push #1
broadcastLocalSync({ type: 'session', payload: updated });              // ← Duplié
if (sync.syncEnabled && clientIdRef.current) {
  enqueuePush('session', updated, sync.serverUrl, clientIdRef.current);  // ← Duplié
}
```

**Fix** : Simplifier à un seul appel `sync.updateSession` incluant `paletteStates`.

### M3. SyncContext.tsx — updateSession manque broadcastLocalSync
**Fichier** : `SyncContext.tsx:458-468`

```typescript
const updateSession = useCallback((id: string, data: Partial<DeliverySession>) => {
  setSessions(prev => { const next = ...; saveSessions(next); return next; });
  if (syncEnabled) {
    const updated = sessionsRef.current.find(s => s.id === id);
    if (updated) enqueuePush('session', { ...updated, ...data }, serverUrl, clientIdRef.current);
  }
  // ← MANQUE broadcastLocalSync : les autres onglets ne reçoivent pas la mise à jour
}, [syncEnabled, serverUrl]);
```

**Fix** : Ajouter `broadcastLocalSync` pour la synchronisation inter-onglets, même si `syncEnabled` est false.

### M4. SyncContext.tsx — Debounce push 100ms
**Fichier** : `SyncContext.tsx:396`

```typescript
}, 100);  // ← TROP COURT pour les edits rapides (scan multiple)
```

**Fix** : `}, 500);`

### M5. SyncContext.tsx — sessionsRef init null
**Fichier** : `SyncContext.tsx:106`

```typescript
const sessionsRef = useRef<DeliverySession[]>(null);  // ← null au lieu de []
```

**Risque** : `sessionsRef.current.find()` dans `updateSession` (ligne 465) peut faire `TypeError: Cannot read property 'find' of null` si appelé avant le premier render.

**Fix** : `const sessionsRef = useRef<DeliverySession[]>([]);`

---

## 🟢 MINEURS

| Issue | Fichier | Notes |
|-------|---------|-------|
| App.tsx mojibake | App.tsx:8-10 | Commentaires corrompus, risque de build TS |
| Fichiers parasites | *.cjs, *.js (racine) | `test-btns.cjs`, `final-test.cjs`, `final-complete-test.cjs`, `final-verification.cjs` |
| package-lock.json | modifié | +1678 lignes, à reviewer |
| server-data/state.json | modifié | State runtime, à ignorer |

---

## 📊 TABLEAU RÉCAPITULATIF — CORRECTIFS PAR PRIORITÉ

| # | Issue | Fichier | Priorité | Statut |
|---|-------|---------|----------|--------|
| B1 | server.cjs encodage corrompu | server.cjs | 🔴 CRITIQUE | ❌ Non fixé |
| B2 | Double /api/ (404) | SyncContext.tsx:148 | 🔴 CRITIQUE | ❌ Non fixé |
| B3 | server.cjs ne merge pas paletteStates | server.cjs:263 | 🔴 CRITIQUE | ❌ Non fixé |
| B4 | App.tsx manque paletteStates | App.tsx:457 | 🟠 HAUTE | ❌ Non fixé |
| M1 | EFFECT 2 redondant + manque paletteStates | SessionDetailPage.tsx:197 | 🟡 MOYENNE | ❌ Non fixé |
| M2 | backToList persistance duplicate | SessionDetailPage.tsx:247 | 🟡 MOYENNE | ❌ Non fixé |
| M3 | updateSession sans broadcastLocalSync | SyncContext.tsx:458 | 🟡 MOYENNE | ❌ Non fixé |
| M4 | Debounce 100ms → 500ms | SyncContext.tsx:396 | 🟡 MOYENNE | ❌ Non fixé |
| M5 | sessionsRef init null | SyncContext.tsx:106 | 🟡 MOYENNE | ❌ Non fixé |
| M6 | Palette fallback "" | App.tsx:1095 | 🟢 BASSE | ❌ Non fixé |
| — | Merge tests 83/83 | test/ | ✅ | ✅ Passent |
| — | SessionDetailPage EFFECT 1 | SessionDetailPage.tsx:193 | ✅ | ✅ Corrigé |
| — | SyncContext persistence | SyncContext.tsx:407 | ✅ | ✅ Corrigé |
| — | merge.ts colis/paletteStates | merge.ts:32,36 | ✅ | ✅ Corrigé |
| — | SSE spread order | SyncContext.tsx:260,276 | ✅ | ✅ Corrigé |

---

## 🎯 PLAN D'ACTION

### Phase 1 — Bloquants (Ordre strict)

1. **Corriger encodage server.cjs**
   ```bash
   # Vérifier l'encodage actuel
   head -c 4 server.cjs | xxd
   # Si BOM UTF-16 (FF FE) :
   iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs
   # Sinon (mojibake UTF-8) :
   iconv -f UTF-8 -t UTF-8//IGNORE server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs
   ```

2. **Corriger server.cjs — merge paletteStates** (lignes 263-268)
   - Ajouter `const mergedPaletteStates = { ...(stored.paletteStates || {}), ...(payload.paletteStates || {}) };`
   - Ajouter `paletteStates: mergedPaletteStates` à l'objet `merged`

3. **Corriger double /api/** (SyncContext.tsx:149, 155, 159)
   - Changer `return '/api'` → `return ''` (3 occurrences)
   - Cela fait : `pullState('')` → `fetch('/api/sync')` ✅ et `checkServerHealth('')` → `fetch('/api/health')` ✅

4. **Corriger App.tsx dirty-write** (App.tsx:457)
   - Ajouter `paletteStates` à l'objet `updated`

### Phase 2 — MaJEURS

5. **Supprimer EFFECT 2** (SessionDetailPage.tsx:197-208)
   - Supprimer le bloc useEffect complet
   - Supprimer les imports `enqueuePush`, `broadcastLocalSync`, `flushNow` si plus utilisés

6. **Simplifier backToList** (SessionDetailPage.tsx:247-270)
   - Remplacer par un seul appel `sync.updateSession` incluant `paletteStates`

7. **Ajouter broadcastLocalSync à sync.updateSession** (SyncContext.tsx:458-468)
   - Toujours diffuser localement, que sync soit activé ou non

8. **Augmenter debounce** (SyncContext.tsx:396)
   - `100` → `500`

9. **Corriger sessionsRef init** (SyncContext.tsx:106)
   - `useRef<DeliverySession[]>(null)` → `useRef<DeliverySession[]>([])`

### Phase 3 — Mineurs

10. **Corriger mojibake App.tsx** — re-encoder en UTF-8
11. **Supprimer fichiers parasites** — `*.cjs`, `final-*.cjs`, `test-btns.cjs`
12. **Corriger palette fallback** (App.tsx:1095) — déjà corrigé: `effectivePaletteId || null` ✅

### Phase 4 — Validation

```bash
# 1. Re-encoder server.cjs + vérifier
iconv -f UTF-8 -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs
head -5 server.cjs  # Lisible

# 2. TypeScript
npx tsc --noEmit  # 0 erreur

# 3. Tests
npx vitest run --exclude "**/backup*/**/*.test.ts"  # 83/83 passent

# 4. Build frontend
npm run build  # 2018 modules OK

# 5. Build APK
cd android && ./gradlew assembleRelease  # BUILD SUCCESSFUL

# 6. Docker
docker compose build --no-cache
docker compose up -d

# 7. Health check
curl http://localhost:3025/api/health  # { ok: true }

# 8. Sync test (2 onglets navigateurs)
# - Modifier colis/palette sur onglet A → vérifier réception sur B < 1s
```

---

## 🔄 FLUX DE DONNÉES (APRÈS CORRECTIFS)

```
Action utilisateur (scan / toggle palette / edit colis / backToList)
  → sync.updateSession(id, { ..., paletteStates })
    ├── setSessions (met à jour le contexte)
    ├── saveSessions (localStorage — toujours)
    ├── broadcastLocalSync (autres onglets — toujours, même sans sync serveur)
    └── enqueuePush → pushSessionDebounced(500ms) → pushDelta → /api/sync (si syncEnabled)
          ↓
      Server: upsertSessionMerged (merge par clé: scans + colis + paletteStates)
          ↓
      SSE: sseBroadcast → tous les clients
          ↓
      Client recevant SSE: applyRemoteState → mergeSessionData (remote-wins)
          ↓
      SessionDetailPage re-render → paletteStates dérivé → paletteKpi recalculé
```

---

## 📝 NOTES IMPORTANTES

1. **App.tsx vs SessionDetailPage.tsx** : Le projet a migré de App.tsx (monolithique, 2241 lignes) vers SessionDetailPage.tsx (modulaire, 1071 lignes). Le route `/app` → App.tsx est obsolète mais toujours présent. Priorité : corriger SessionDetailPage.tsx.

2. **server.cjs n'existe pas dans git** : Le fichier est seulement dans `backups/server.cjs.backup.20260922_131222` et a été restauré à la racine. Le Dockerfile le copie depuis la racine (`.`).

3. **localStorage `pointagepro_server_url`** : Contient probablement `http://localhost:8080` (URL frontend) ou `http://localhost:3025` (URL backend directe). Doit pointer vers le backend pour le push, ou rester vide pour utiliser le proxy nginx.

4. **sync.updateSession** (SyncContext.tsx:458) **n'appelle pas `flushNow()`** — le flush est déclenché asynchrônement via `enqueuePush` qui appelle `flushNow()` en interne. Attendre 30s de timeout si le serveur est injoignable.

5. **SSE URL** : `subscribeSSE` utilise `serverUrl` directement (pas `getApiBaseUrl`), donc SSE n'a pas le problème du double `/api/`. Mais pullState et checkServerHealth l'ont.
