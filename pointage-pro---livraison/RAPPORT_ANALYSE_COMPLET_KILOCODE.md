# RAPPORT D'ANALYSE COMPLET — PointagePro Livraison (Pour Kilo Code)

**Date :** 2026-09-30  
**Commit HEAD :** `24c7c25` (2 commits ahead of origin/main)  
**Branche :** `main`  
**Working Tree :** 26 fichiers modifiés, 20+ fichiers parasites non trackés

---

## 🔴 BLOQUANTS CRITIQUES (Non Résolus — 4 points)

| # | Problème | Fichier | Ligne | Impact | Statut |
|---|---|---|---|---|---|
| **1** | **`server.cjs` encodage UTF-16 LE + BOM** | `server.cjs` | — | **Backend ne démarre pas** (Node.js lit pas UTF-16) | ❌ **NON CORRIGÉ** |
| **2** | **`handleManualAddItem` n'appelle PAS `sync.updateSession`** | `App.tsx` | 1090-1112 | Ajout manuel → **jamais poussé au serveur** (pas d'enqueuePush) | ❌ **NON CORRIGÉ** |
| **3** | **`handleUpdateColis` utilise `colisMap` stale (closure)** | `App.tsx` | 1114-1120 | `sync.updateSession` appelé avec ancien `colisMap` → **push données périmées** | ❌ **NON CORRIGÉ** |
| **4** | **`handleAssignPalette` n'envoie PAS `colisMap` + `scannedItems` complets** | `App.tsx` | 1122-1153 | `sync.updateSession` partiel → **palettes non synchronisées** | ❌ **NON CORRIGÉ** |

---

## 🟡 MAJEURS (Non Résolus)

| # | Problème | Fichier | Ligne | Impact |
|---|---|---|---|---|
| **5** | **Encodage UTF-8 corrompu (mojibake)** | `App.tsx` | 1-15, 1157, 1188, etc. | Commentaires illisibles, risque erreurs TS |
| **6** | **Fallback palette `""` dans `handleManualAddItem`** | `App.tsx:1099` | `null` au lieu de `currentPalette` | Ajout manuel sans palette → `paletteId: null` |
| **7** | **`server.cjs` BOM UTF-16** | `server.cjs` | — | `docker build` échoue / `node server.cjs` syntax error |
| **8** | **`SyncContext.updateSession` dépend de `sessionsRef` stale** | `SyncContext.tsx:458-472` | `sessionsRef.current` peut être obsolète | Push données incohérentes |

---

## 🟢 PARTIELLEMENT RÉSOLUS / VÉRIFIÉS

| Composant | État | Notes |
|---|---|---|
| **`nginx.conf` frontend** | ✅ **OK** | Proxy `/api/` → `backend:3025`, SSE `/api/events` configuré |
| **`docker-compose.yml`** | ✅ **OK** | 4 services, healthchecks, réseau bridge |
| **Build Frontend (Vite)** | ✅ **OK** | `npm run build` → 59s, 2018 modules |
| **Build APK (Gradle)** | ✅ **OK** | `./gradlew assembleRelease` → BUILD SUCCESSFUL |
| **TypeScript (code source)** | ⚠️ **OK hors parasites** | `tsc --noEmit` → erreurs seulement sur fichiers test |
| **`handleUpdateColis` (App.tsx)** | ⚠️ **Partiel** | Appelle `sync.updateSession` mais avec closure stale |
| **`handleAssignPalette` (App.tsx)** | ⚠️ **Partiel** | Appelle `sync.updateSession` mais payload incomplet |

---

## 📊 DÉTAIL TECHNIQUE DES 4 BLOQUANTS CRITIQUES

### 1. `server.cjs` — UTF-16 LE + BOM
```bash
$ file server.cjs
# "affix definition for MySpell/Hunspell... encoded, with BOM"
$ node -c server.cjs
# SyntaxError: Invalid or unexpected token
```
**Fix :**
```bash
iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs
```

---

### 2. `handleManualAddItem` — Pas de Push Serveur
```typescript
// App.tsx:1090-1112 — MANQUANT :
// sync.updateSession(activeSessionId, { invoiceItems, scannedItems })
// enqueuePush('session', updatedSession, serverUrl, clientIdRef.current)
```
**Conséquence :** Ajout manuel → local seulement, **jamais sur serveur**, jamais via SSE.

**Référence correcte :** `SessionDetailPage.tsx:396-418` (utilise `sync.updateSession` + `enqueuePush` + `broadcastLocalSync`)

---

### 3. `handleUpdateColis` — Closure Stale sur `colisMap`
```typescript
// App.tsx:1114-1120
const handleUpdateColis = useCallback((key: string, lines: ColisGroupLine[]) => {
  // ...
  setColisMap(prev => ({ ...prev, [key]: lines }));
  // PROBLÈME : colisMap ici = VALEUR ANCIENNE (closure)
  sync.updateSession(activeSessionId, { colis: { ...colisMap, [key]: lines } });
}, [isClosed, activeSessionId, colisMap, sync]); // colisMap dans deps → recrée callback mais push avant maj état
```
**Fix :** Utiliser `setColisMap` avec callback fonctionnel + `sync.updateSession` dans le callback.

**Référence correcte :** `SessionDetailPage.tsx:325-342` (utilise `setColisMap` callback + `sync.updateSession` + `enqueuePush` + `broadcastLocalSync`)

---

### 4. `handleAssignPalette` — Payload Incomplet
```typescript
// App.tsx:1122-1153
const handleAssignPalette = useCallback((key, qtyPerColis, palette) => {
  // ... maj scannedItems + colisMap
  // PROBLÈME : sync.updateSession n'envoie QUE paletteStates
  sync.updateSession(activeSessionId, { paletteStates: { ... } });
  // MANQUANT : colisMap + scannedItems mis à jour
}, [...]);
```
**Fix :** Envoyer `colisMap` + `scannedItems` + `paletteStates` complets dans `sync.updateSession`.

**Référence correcte :** `SessionDetailPage.tsx:354-378` (envoie `colis` + `scannedItems` + `paletteStates` via `sync.updateSession` + `enqueuePush` + `broadcastLocalSync`)

---

## 📁 FICHIERS À MODIFIER (Priorité)

| Fichier | Actions | Priorité |
|---|---|---|
| `server.cjs` | UTF-16 → UTF-8 (iconv) | 🔴 **BLOQUANT** |
| `App.tsx` | 4 handlers + encodage UTF-8 | 🔴 **BLOQUANT** |
| `SyncContext.tsx` | Vérifier `updateSession` (sessionsRef) | 🟡 MAJEUR |
| `localStorage` (runtime) | `pointagepro_server_url` = `http://backend:3025` | 🟡 MAJEUR |

---

## 🎯 PLAN D'ACTION PRIORITAIRE

### **Immédiat (Bloquants) :**
```bash
# 1. Corriger server.cjs
iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs

# 2. Corriger App.tsx (4 handlers) — Copier logique SessionDetailPage.tsx
# - handleManualAddItem : ajouter sync.updateSession + enqueuePush + broadcastLocalSync
# - handleUpdateColis : utiliser setColisMap callback + sync.updateSession dans callback
# - handleAssignPalette : envoyer colisMap + scannedItems + paletteStates complets
# - handleManualAddItem fallback palette : currentPalette au lieu de null

# 3. Corriger encodage App.tsx
# VS Code : Save with Encoding → UTF-8 (sans BOM)
```

### **Validation :**
```bash
# 1. Backend démarre
node server.cjs  # ou docker compose up backend

# 2. Health checks
curl http://localhost:3025/api/health
curl http://localhost:8080/api/health  # via nginx

# 3. Test sync bout-en-bout
# 2 appareils → modif colis / palette / ajout manuel → vérifier SSE < 1s
```

---

## 📝 CONCLUSION

**Le projet a une architecture solide** (SSE, merge serveur, file push, SyncContext) mais **4 blocants critiques dans `App.tsx` + `server.cjs` corrompu** empêchent tout déploiement.

**Les handlers dans `SessionDetailPage.tsx` sont corrects** — il suffit de **copier leur logique vers `App.tsx`** pour les 3 handlers concernés.

**Estimation correction :** 2-3h pour blocants, 1h validation Docker + APK.

---

## 📋 CHECKLIST DE VALIDATION FINALE

| # | Test | Critère | Statut |
|---|---|---|---|
| 1 | `node -c server.cjs` | Exit 0 | ☐ |
| 2 | `npx tsc --noEmit` | 0 erreur | ☐ |
| 3 | `docker compose build --no-cache` | Tous services OK | ☐ |
| 4 | `curl /api/health` (direct + proxy) | 200 OK | ☐ |
| 5 | `curl /api/events` | SSE stream | ☐ |
| 6 | Modif colis App.tsx → SSE reçu | < 1s | ☐ |
| 7 | Assign palette App.tsx → persisté | Après reload | ☐ |
| 8 | Ajout manuel sans palette | currentPalette utilisée | ☐ |
| 9 | `./gradlew assembleRelease` | APK générée | ☐ |

---

*Rapport complet pour transmission à Kilo Code.*