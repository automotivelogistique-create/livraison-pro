# RAPPORT DIAGNOSTIC FINAL — PointagePro Livraison (État Actuel Post-KiloCode)

**Date :** 2026-09-30  
**Commit HEAD :** `24c7c25` (2 commits ahead of origin/main)  
**Branche :** `main`  
**Working Tree :** 26 fichiers modifiés, 20+ fichiers parasites non trackés

---

## 🔴 BLOQUANTS CRITIQUES — FONCTIONNALITÉS CASSÉES

| # | Fonctionnalité | Statut | Impact |
|---|---|---|---|
| **1** | **Serveur backend (`server.cjs`)** | ❌ **INUTILISABLE** | Encodage UTF-16 LE + BOM → `node server.cjs` → SyntaxError |
| **2** | **Ajout manuel article (`handleManualAddItem`)** | ❌ **LOCAL ONLY** | Aucune sync serveur (ni `sync.updateSession`, ni `enqueuePush`, ni `fetch`) |
| **3** | **Modification colis (`handleUpdateColis`)** | ⚠️ **DONNÉES PÉRIMÉES** | Closure stale sur `colisMap` → push données obsolètes |
| **4** | **Assignation palette (`handleAssignPalette`)** | ⚠️ **PARTIEL** | Seul `paletteStates` poussé → `colisMap` + `scannedItems` omis |

---

## 🟡 MAJEURS — NON RÉSOLUS

| # | Problème | Fichier | Ligne | Impact |
|---|---|---|---|---|
| **5** | `SyncContext.updateSession` utilise `sessionsRef.current` (stale) | `SyncContext.tsx` | 465 | Push données incohérentes |
| **6** | Encodage `App.tsx` mojibake (UTF-8 corrompu) | `App.tsx` | 1-15, 1157, etc. | Commentaires illisibles, risque TS |
| **7** | Fallback palette `null` au lieu de `currentPalette` | `App.tsx` | 1099 | Ajout manuel sans palette |
| **8** | `server.cjs` UTF-16 LE + BOM | `server.cjs` | — | Backend ne démarre pas |

---

## 🟢 FONCTIONNEL / PARTIELLEMENT OK

| Composant | État | Détails |
|---|---|---|
| **Build Frontend (Vite)** | ✅ OK | `npm run build` → 59s, 2018 modules |
| **Build APK (Gradle)** | ✅ OK | `./gradlew assembleRelease` → BUILD SUCCESSFUL |
| **Capacitor Copy** | ✅ OK | `npx cap copy android` → assets copiés |
| **nginx.conf** | ✅ OK | Proxy `/api/` → `backend:3025`, SSE `/api/events` |
| **docker-compose.yml** | ✅ OK | 4 services, healthchecks, réseau bridge |
| **TypeScript (code source)** | ⚠️ OK hors parasites | `tsc --noEmit` → erreurs seulement fichiers test |
| **SessionDetailPage handlers** | ✅ **RÉFÉRENCE CORRECTE** | `handleUpdateColis`, `handleAssignPalette`, `handleManualAddItem` → sync complète |
| **SyncContext infrastructure** | ✅ OK | SSE, enqueuePush, merge serveur, BroadcastChannel |

---

## 📊 TABLEAU FONCTIONNALITÉS SYNC — ÉTAT RÉEL

| Opération | `SessionDetailPage` (Référence) | `App.tsx` (Vue Principale) | Écart |
|---|---|---|---|
| **Ajout manuel** | ✅ `sync.updateSession` + `enqueuePush` + `broadcastLocalSync` | ❌ **RIEN** (local seulement) | 🔴 **CASSÉ** |
| **Modif colis** | ✅ `setColisMap` callback + `sync.updateSession` + `enqueuePush` + `broadcast` | ⚠️ `sync.updateSession` avec **closure stale** | 🟡 **DÉGRADÉ** |
| **Assign palette** | ✅ `colisMap` + `scannedItems` + `paletteStates` + `enqueuePush` + `broadcast` | ⚠️ **Seulement `paletteStates`** | 🟡 **PARTIEL** |
| **Suppression scan** | ✅ `addSessionPrunes` + `enqueuePush` + `broadcast` | Non vérifié dans `App.tsx` | ❓ |

---

## 🎯 CAUSE RACINE UNIQUE

**Duplication d'état :** `App.tsx` maintient son propre état local (`invoiceItems`, `scannedItems`, `colisMap`, etc.) **en parallèle** du `SyncContext` (Single Source of Truth). Les handlers d'`App.tsx` :
1. Modifient l'état local
2. Appellent `sync.updateSession(...)` qui lit `sessionsRef.current` (souvent stale)
3. N'appellent **pas** `enqueuePush` directement (sauf via `SyncContext` interne)
4. N'utilisent **pas** les callbacks fonctionnels de `setState` pour avoir les valeurs fraîches

**Résultat :** L'état local d'`App.tsx` diverge de `SyncContext` → push données périmées ou manquantes.

---

## 📁 FICHIERS DE RÉFÉRENCE CORRECTS (À COPIER)

| Fichier | Handlers Corrects | Lignes |
|---|---|---|
| `components/SessionDetailPage.tsx` | `handleManualAddItem` (396-418), `handleUpdateColis` (325-342), `handleAssignPalette` (354-378) | **Référence absolue** |
| `services/sync.ts` | `enqueuePush`, `subscribeSSE`, `pushDelta` | Infrastructure OK |
| `server.cjs` (dans git) | `upsertSessionMerged`, `sseBroadcast` | Serveur OK si UTF-8 |

---

## 🎯 PLAN D'ACTION MINIMAL POUR RESTAURER

### **1. Corriger fondamentaux (Bloquants)**
```bash
# server.cjs : UTF-16 → UTF-8
iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs

# App.tsx : encodage UTF-8 sans BOM
# VS Code : File → Save with Encoding → UTF-8 (sans BOM)
```

### **2. Corriger `App.tsx` — Copier logique `SessionDetailPage`**

**Remplacer les 3 handlers dans `App.tsx` par la logique de `SessionDetailPage.tsx` :**

```typescript
// handleManualAddItem — Copier SessionDetailPage.tsx:396-418
// - sync.updateSession + enqueuePush + broadcastLocalSync
// - effectivePaletteId = paletteId || currentPalette (pas null)

// handleUpdateColis — Copier SessionDetailPage.tsx:325-342
// - setColisMap(prev => { const next = {...prev, [key]: lines}; sync.updateSession(...); return next; })
// - PAS de colisMap dans deps (utiliser callback fonctionnel)

// handleAssignPalette — Copier SessionDetailPage.tsx:354-378
// - setScannedItems + setColisMap callbacks
// - sync.updateSession avec { colis: next, scannedItems: next, paletteStates }
// - enqueuePush + broadcastLocalSync
```

### **3. Corriger `SyncContext.updateSession`**
```typescript
// SyncContext.tsx:465
// Remplacer : const updated = sessionsRef.current.find(s => s.id === id);
// Par : const updated = sessions.find(s => s.id === id); // sessions du state React
```

### **4. Validation**
```bash
docker compose build --no-cache && docker compose up -d
curl http://localhost:3025/api/health && curl http://localhost:8080/api/health
# Test 2 appareils : modif colis / palette / ajout manuel → SSE < 1s
```

---

## 📝 CONCLUSION

**Le projet est NON DÉPLOYABLE en l'état :**

1. **Backend inutilisable** (`server.cjs` UTF-16)
2. **Sync cassée dans `App.tsx`** (3/3 handlers dégradés vs `SessionDetailPage` qui est correct)
3. **Cause racine :** Duplication état `App.tsx` vs `SyncContext` + callbacks stale

**Solution :** Corriger `server.cjs` + **copier la logique de `SessionDetailPage.tsx` vers `App.tsx`** pour les 3 handlers + corriger `SyncContext.updateSession`.

**Estimation :** 2-3h pour restaurer sync complète + 1h validation Docker.

---

*Rapport diagnostic — Aucune correction appliquée.*