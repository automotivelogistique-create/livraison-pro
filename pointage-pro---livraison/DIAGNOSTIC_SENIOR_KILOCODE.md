# DIAGNOSTIC SENIOR — PointagePro Livraison

**Date :** 2026-09-30  
**Commit HEAD :** `24c7c25` (2 commits ahead of origin/main)  
**Branche :** `main`  
**État working tree :** 30+ fichiers modifiés, 1 fichier supprimé (`server.cjs`), 15+ fichiers non trackés

---

## 🔴 CRITIQUE — Architecture Serveur **CASSÉE**

### **Problème : `server.cjs` SUPPRIMÉ du working tree**
```bash
$ git status
deleted:    server.cjs
```
- Le `Dockerfile` backend fait `COPY server.cjs ./` → **build Docker ÉCHOUERA**
- Le serveur Express + SSE + API `/api/sync` + `/api/events` **n'existe plus localement**
- Seul l'historique git le conserve (`git show HEAD:server.cjs`)

**Impact :** Déploiement Docker impossible, synchronisation temps réel inopérante.

---

## 🔴 CRITIQUE — Synchronisation Colis **INOPÉRANTE** (App.tsx)

### `handleUpdateColis` (ligne 1107) — **Push serveur MANQUANT**
```typescript
const handleUpdateColis = (key: string, lines: ColisGroupLine[]) => {
  if (isClosed) return;
  viewDirtyRef.current = true;           // ✅ Flag présent
  setColisMap(prev => ({ ...prev, [key]: lines }));
  broadcastLocalSync({ type: 'colis', payload: { key, lines, activeSessionId } });
  // ❌ AUCUN enqueuePush() vers le serveur !
  // ❌ AUCUN sync.updateSession() via SyncContext !
};
```

**Comparaison `SessionDetailPage.tsx` (ligne 354) — CORRECT :**
```typescript
const handleUpdateColis = useCallback((key: string, lines: ColisGroupLine[]) => {
  if (isClosed) return;
  viewDirtyRef.current = true;
  setColisMap(prev => {
    const next = { ...prev, [key]: lines };
    if (activeSessionId) sync.updateSession(activeSessionId, { colis: next });
    if (sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) enqueuePush('session', { ...session, colis: next }, sync.serverUrl, clientIdRef.current);
      broadcastLocalSync({ type: 'session', payload: updatedSession });
    }
    return next;
  });
}, [...]);
```

**Conséquence :** Modifications de colis dans la vue principale (`App.tsx`) → **jamais poussées au serveur**, jamais reçues par les autres appareils via SSE.

---

## 🟡 MAJEUR — `handleAssignPalette` Incomplet (App.tsx ligne 1114)

```typescript
const handleAssignPalette = (key: string, qtyPerColis: number, palette: string) => {
  if (isClosed) return;
  viewDirtyRef.current = true;
  // ... maj colisMap + scannedItems + broadcastLocalSync
  // ❌ AUCUN push serveur (enqueuePush / sync.updateSession)
  // ❌ Palette assignée localement seulement
};
```

**Impact :** Assignation palette → visible localement, **perdue au rechargement**, non synchronisée.

---

## 🟡 MAJEUR — `handleManualAddItem` Palette Fallback Défaillant (ligne 1100)

```typescript
paletteId: paletteId && paletteId !== '' ? paletteId : (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : ''),
```

**Problème :** `ManualAddModal` envoie `palette = ""` (option "Toutes / non assignée") → `paletteId = ""` (chaîne vide truthy) → **aucune palette assignée** au lieu de fallback sur `currentPalette`.

---

## 🟡 MAJEUR — Encodage UTF-8 Corrompu (Mojibake) dans App.tsx

```typescript
// Ligne 8-10 : caractères corrompus
// Une Ã©tiquette peut Ãªtre scannÃ©e plusieurs fois d'affilÃ©e...
// Feedback haptique + sonore sur scan autorisÃ© et stockÃ©
// DÃ©tection mobile : Capacitor (APK) ou Ã©cran < 768px
```

**Cause :** Fichier sauvé en ISO-8859-1/CP1252 au lieu d'UTF-8.  
**Risque :** Erreurs de compilation TypeScript, affichage cassé dans logs/alertes.

---

## 🟡 MAJEUR — Endpoint `/api/sessions/:id/scan` Supprimé (commit 24c7c25)

```bash
# Commit message : "fix: remove non-functional /api/sessions/:id/scan fetch calls"
```

**Analyse :** L'endpoint **n'a jamais existé** dans `server.cjs`. Le code client faisait un `fetch` silencieux (`.catch(() => {})`) qui échouait toujours.  
**Résultat :** Suppression correcte, mais `enqueuePush` via `/api/sync` reste le seul chemin valide.

---

## 🟢 MINEUR — État Docker & Backend

| Composant | État |
|---|---|
| `docker-compose.yml` | ✅ Valide (PostgreSQL + Backend + Frontend + Backup) |
| `backend/Dockerfile` | ⚠️ `COPY server.cjs` → **ÉCHOUERA** (fichier absent) |
| `frontend/Dockerfile` | ✅ Build Vite → Nginx |
| `server-data/state.json` | ⚠️ Vide (`sessions: []`) — OK pour démarrage propre |

---

## 🟢 MINEUR — TypeScript / Build

- `tsc --noEmit` : **Non exécuté récemment** (sortie `tsc-output.txt` datée du 25/09)
- `npm run build` : **Réussi** (59s, 2018 modules) — génère `dist/`
- `npx cap copy android` : ✅ OK
- `./gradlew assembleRelease` : ✅ BUILD SUCCESSFUL (APK 26.9 MB)

---

## 🟢 MINEUR — Fichiers Parasites (Pollution Working Tree)

```
BUILD_STATUS.md
DIAGNOSTIC_OPERATIONS_MANUELLES.md
PLAN_UNIQUE_EXECUTION.md
backups/
create_tests.js
final-complete-test.cjs
final-test.cjs
final-verification.cjs
sessiondetail_diff.txt
sessiondetail_patch.txt
test-btns.cjs
test-results.txt
test-sync-bugs.js
test/
tsc-output.txt
vitest.config.ts
write_file.js
zip_apk*.py
```

**Recommandation :** Nettoyer avant commit/push (`.gitignore` ou suppression).

---

## 📊 TABLEAU RÉCAPITULATIF — PRIORITÉS D'ACTION

| # | Problème | Fichier | Gravité | Action |
|---|---|---|---|---|
| 1 | `server.cjs` supprimé | `server.cjs` | 🔴 **BLOQUANT** | Restaurer depuis `git show HEAD:server.cjs > server.cjs` |
| 2 | `handleUpdateColis` sans push serveur | `App.tsx:1107` | 🔴 **CRITIQUE** | Ajouter `enqueuePush` + `sync.updateSession` |
| 3 | `handleAssignPalette` sans push serveur | `App.tsx:1114` | 🟡 MAJEUR | Ajouter push serveur |
| 4 | Fallback palette `""` | `App.tsx:1100` | 🟡 MAJEUR | Corriger condition ternaire |
| 5 | Encodage UTF-8 corrompu | `App.tsx` (entête) | 🟡 MAJEUR | Re-sauver en UTF-8 (VS Code : "Save with Encoding") |
| 6 | Nettoyage working tree | Racine | 🟢 PROPRE | Supprimer fichiers test/parasites |

---

## ✅ FONCTIONNALITÉS VALIDÉES (Opérationnelles)

| Fonctionnalité | Statut | Preuve |
|---|---|---|
| Build Vite + Capacitor + Gradle | ✅ | APK 26.9 MB générée |
| Authentification (admin/operator) | ✅ | `AuthContext`, `LoginScreen` |
| Persistance F5 (`localStorage`) | ✅ | `pointagepro_view`, `pointagepro_active_session_id` |
| SSE Client (`subscribeSSE`) | ✅ | `services/sync.ts` ligne 467+ |
| File push séquentielle (`enqueuePush`) | ✅ | `services/sync.ts` ligne 404+ |
| Merge serveur (`upsertSessionMerged`) | ✅ | `server.cjs` ligne 246+ (dans git) |
| BroadcastChannel local | ✅ | `services/sync.ts` ligne 10+ |
| Scan douchette (`parseBarcodeString`) | ✅ | `services/utils/parseBarcode.ts` |
| AlertDialog unifié | ✅ | `components/AlertDialog.tsx` |
| Impression palette (HTML + PDF) | ✅ | `handlePrintPalette` dans App.tsx |
| KPI progression article-based | ✅ | `StatsCards` + `App.tsx` ligne 600+ |

---

## 🎯 RECOMMANDATIONS SENIOR

### **Immédiat (Avant tout déploiement) :**
1. **Restaurer `server.cjs`** : `git show HEAD:server.cjs > server.cjs`
2. **Corriger `handleUpdateColis` + `handleAssignPalette`** dans `App.tsx` (copier logique `SessionDetailPage.tsx`)
3. **Fixer fallback palette** ligne 1100
4. **Ré-encoder `App.tsx` en UTF-8**

### **Court terme :**
5. Nettoyer working tree (supprimer fichiers `test-*`, `final-*.cjs`, `zip_apk*.py`, etc.)
6. Exécuter `npx tsc --noEmit` pour valider TypeScript
7. Test Docker complet : `docker compose build --no-cache && docker compose up -d`
8. Test SSE bout-en-bout : 2 appareils, modification colis → vérif réception temps réel

### **Architecture :**
- Le pattern **SyncContext (Single Source of Truth) + App.tsx (legacy state)** crée une **duplication d'état** source de bugs. À terme, migrer **toute** la logique vers `SyncContext` et supprimer l'état local d'`App.tsx`.

---

## 🔴 CRITIQUE — Configuration API Frontend → Backend **CASSÉE** (Erreur Console)

### **Erreur observée :**
```
GET http://localhost:8080/api/api/sync 404 (Not Found)
[sync] pullState error: HTTP 404 url: /api
```

### **Cause Racine : Double préfixe `/api/`**
L'URL construite est `http://localhost:8080/api/api/sync` au lieu de `http://localhost:3025/api/sync` ou `http://backend:3025/api/sync`.

### **Analyse des 3 points de défaillance :**

#### 1. **URL de sync mal configurée (localStorage)**
```typescript
// services/sync.ts - getServerUrl() lit :
localStorage.getItem('pointagepro_server_url') 
// Valeur probable : "http://localhost:8080" (frontend) au lieu de "http://localhost:3025" (backend)
```

#### 2. **nginx frontend sans proxy `/api/`**
```nginx
# frontend/nginx.conf - MANQUANT :
location /api/ {
    proxy_pass http://backend:3025/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 86400;  # Pour SSE
}
```
Sans ce bloc, nginx sert le SPA (`dist/`) pour `/api/*` → 404 + double `/api/` si l'URL de base contient déjà `/api`.

#### 3. **`normalizeServerUrl` ne nettoie pas le double `/api`**
```typescript
// services/sync.ts - pullState() fait :
const url = baseUrl.replace(/\/$/, '');
fetch(`${url}/api/sync`)  // Si baseUrl = "http://localhost:8080/api" → double /api/
```

---

### **Fix Immédiat (3 options) :**

| Option | Action | Fichier |
|---|---|---|
| **A — Corriger URL stockée** | `localStorage.setItem('pointagepro_server_url', 'http://localhost:3025')` | Console navigateur / SettingsWindow |
| **B — Ajouter proxy nginx (recommandé Docker)** | Ajouter `location /api/` avec `proxy_pass http://backend:3025/` | `frontend/nginx.conf` |
| **C — Sanitizer `normalizeServerUrl`** | Retirer `/api` final si présent avant d'ajouter `/api/sync` | `services/sync.ts` |

---

### **Vérification Docker Compose :**
```yaml
# docker-compose.yml - OK si :
networks:
  pointagepro-net:
    driver: bridge
# Le frontend résout "backend:3025" via DNS Docker
```

---

## 📋 TABLEAU RÉCAPITULATIF — PRIORITÉS D'ACTION (MIS À JOUR)

| # | Problème | Fichier | Gravité | Action |
|---|---|---|---|---|
| 1 | `server.cjs` supprimé | `server.cjs` | 🔴 **BLOQUANT** | Restaurer depuis `git show HEAD:server.cjs > server.cjs` |
| 2 | **Double `/api/` + 404 sync** | `nginx.conf` / `sync.ts` / localStorage | 🔴 **BLOQUANT** | Ajouter proxy nginx + corriger URL stockée |
| 3 | `handleUpdateColis` sans push serveur | `App.tsx:1107` | 🔴 **CRITIQUE** | Ajouter `enqueuePush` + `sync.updateSession` |
| 4 | `handleAssignPalette` sans push serveur | `App.tsx:1114` | 🟡 MAJEUR | Ajouter push serveur |
| 5 | Fallback palette `""` | `App.tsx:1100` | 🟡 MAJEUR | Corriger condition ternaire |
| 6 | Encodage UTF-8 corrompu | `App.tsx` (entête) | 🟡 MAJEUR | Re-sauver en UTF-8 |
| 7 | Nettoyage working tree | Racine | 🟢 PROPRE | Supprimer fichiers test/parasites |

---

## 📝 CONCLUSION (MIS À JOUR)

Le projet a une **base solide** (SSE, merge serveur, file push, build APK) mais l'état actuel du working tree est **non déployable** :
1. **Serveur manquant** (`server.cjs` supprimé)
2. **API sync injoignable** (double `/api/` + nginx sans proxy)
3. **Trous critiques de synchronisation** (colis, palette)

**Prêt pour transmission à l'agent Kilo Code pour correction.**