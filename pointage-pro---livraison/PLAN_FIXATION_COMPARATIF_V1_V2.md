# PLAN DE FIXATION — PointagePro Livraison (Comparatif V1 vs V2)

**Date :** 2026-10-15  
**Base :** Comparatif `DIAGNOSTIC_FINAL_FONCTIONNALITE.md` (V1) → `DIAGNOSTIC_FINAL_V2.md` (V2)  
**Objectif :** Projet déployable en production (Docker + APK + Sync temps réel)

---

## 📊 ÉVOLUTION DES BLOQUANTS (V1 → V2)

| # | Blocker | V1 (Ancien) | V2 (Actuel) | Évolution |
|---|---|---|---|---|
| **1** | `server.cjs` encodage | UTF-16 LE + BOM | UTF-16 LE + BOM | ➡️ **INCHANGÉ** |
| **2** | `handleManualAddItem` sync | ❌ LOCAL ONLY | ❌ LOCAL ONLY | ➡️ **INCHANGÉ** |
| **3** | `handleUpdateColis` closure | Stale `colisMap` | Stale `colisMap` | ➡️ **INCHANGÉ** |
| **4** | `handleAssignPalette` payload | Partiel (`paletteStates` seul) | Partiel (`paletteStates` seul) | ➡️ **INCHANGÉ** |
| **5** | `SyncContext.updateSession` ref | `sessionsRef.current` stale | `sessionsRef.current` stale | ➡️ **INCHANGÉ** |
| **6** | `App.tsx` encodage | Mojibake | Mojibake | ➡️ **INCHANGÉ** |
| **7** | Fallback palette | `null` | `null` | ➡️ **INCHANGÉ** |

**Aucun blocker n'a été corrigé depuis le diagnostic V1.**

---

## 🎯 PLAN DE FIXATION STRUCTURÉ (5 Phases, 12 Tâches)

### **PHASE 1 — FONDAMENTAUX (Bloquants absolus — 30 min)**

| Tâche | Fichier | Action | Commande / Code | Critère OK |
|---|---|---|---|---|
| **1.1** | `server.cjs` | UTF-16 → UTF-8 | `iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs` | `node -c server.cjs` → exit 0 |
| **1.2** | `App.tsx` | Encodage UTF-8 sans BOM | VS Code : File → Save with Encoding → UTF-8 (sans BOM) | Plus de mojibake (lignes 1-15, 1157, etc.) |
| **1.3** | `SyncContext.tsx:498` | `sessionsRef.current` → `sessions` | Remplacer `sessionsRef.current.find` par `sessions.find` | Push données cohérentes |

---

### **PHASE 2 — HANDLERS `App.tsx` : COPIER `SessionDetailPage` (Bloquants sync — 2h)**

| Tâche | Handler | Référence Source | Actions Clés |
|---|---|---|---|
| **2.1** | `handleManualAddItem` | `SessionDetailPage.tsx:573-616` | • Ajouter `sync.updateSession` + palette auto-state (EN_COURS)<br>• Fallback palette : `currentPaletteValue` au lieu de `null`<br>• Validation palette fermée (CLOTUREE)<br>• Déps `useCallback` : ajouter `sync`, `setInvoiceItems`, `paletteStates` |
| **2.2** | `handleUpdateColis` | `SessionDetailPage.tsx:400-447` | • Validation `validateColisData` avant maj<br>• Détection lignes supprimées + `reduceScansByQty` + `addSessionPrunes`<br>• **NE PAS** appeler `sync.updateSession` ici (pattern SessionDetailPage)<br>• Utiliser callbacks `setColisMap` / `setScannedItems` fonctionnels |
| **2.3** | `handleAssignPalette` | `SessionDetailPage.tsx:494-553` | • Validation palette obligatoire + `validateColisData`<br>• Support `lineId` pour cible précise<br>• Callbacks fonctionnels `setColisMap` + `setScannedItems`<br>• **NE PAS** pousser `colisMap`/`scannedItems` via `sync.updateSession` ici |

> **⚠️ Note architecturale critique :** Les handlers de `SessionDetailPage` **ne font PAS** d'appel direct `sync.updateSession` pour colis/palette. La sync passe par `handleSaveSession` / `closeSession` / `enqueuePush` centralisés. `App.tsx` doit suivre le **même pattern** : état local → `viewDirtyRef` → sync centralisée à la fermeture/sauvegarde.

---

### **PHASE 3 — ARCHITECTURE SYNC CENTRALISÉE (1h)**

| Tâche | Fichier | Action | Détail |
|---|---|---|---|
| **3.1** | `App.tsx` | Ajouter `handleSaveSession` | Centraliser push serveur : `sync.updateSession` + `enqueuePush` + `broadcastLocalSync` avec état complet (`invoiceItems`, `scannedItems`, `colisMap`, `paletteStates`) |
| **3.2** | `App.tsx` | Modifier `closeSession` | Appeler `handleSaveSession` avant fermeture |
| **3.3** | `App.tsx` | Ajouter `viewDirtyRef` guard | Ne push que si `viewDirtyRef.current === true` (éviter pushes inutiles) |

---

### **PHASE 4 — VALIDATION INTÉGRÉE (1h)**

| Tâche | Commande | Critère Succès |
|---|---|---|
| **4.1** | `node -c server.cjs` | Exit 0 |
| **4.2** | `npx tsc --noEmit` | 0 erreurs (hors fichiers test parasites) |
| **4.3** | `docker compose build --no-cache` | 4 services OK |
| **4.4** | `docker compose up -d` | Tous healthy |
| **4.5** | `curl http://localhost:3025/api/health` | 200 OK |
| **4.6** | `curl http://localhost:8080/api/health` | 200 OK (via nginx proxy) |
| **4.7** | `curl -N http://localhost:3025/api/events` | Flux SSE (heartbeat + messages) |
| **4.8** | Test 2 appareils | Modif colis / palette / ajout manuel → SSE reçu < 1s |

---

### **PHASE 5 — LIVRAISON APK PRODUCTION (30 min)**

| Tâche | Commande | Livrable |
|---|---|---|
| **5.1** | `npm run build && npx cap copy android` | Assets à jour |
| **5.2** | `cd android && ./gradlew assembleRelease` | `app-release.apk` (26-27 MB) |
| **5.3** | ZIP + `hermes send --to telegram:6192153385` | ZIP envoyé Telegram |

---

## 📋 CHECKLIST CONSOLIDÉE (Ordre d'exécution)

```bash
# === PHASE 1 : FONDAMENTAUX ===
iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs
# VS Code : App.tsx → Save with Encoding → UTF-8 (sans BOM)
# SyncContext.tsx:498 : sessionsRef.current.find → sessions.find

# === PHASE 2 : HANDLERS App.tsx ===
# Copier SessionDetailPage.tsx handlers vers App.tsx :
# - handleManualAddItem (lignes 573-616)
# - handleUpdateColis (lignes 400-447) 
# - handleAssignPalette (lignes 494-553)
# Adapter imports : validateColisData, reduceScansByQty, addSessionPrunes, nextScanId

# === PHASE 3 : SYNC CENTRALISÉE ===
# Ajouter dans App.tsx :
# handleSaveSession = () => { if (viewDirtyRef.current) { sync.updateSession(...); viewDirtyRef.current = false; } }
# closeSession = () => { handleSaveSession(); ... }

# === PHASE 4 : VALIDATION ===
docker compose build --no-cache && docker compose up -d
curl http://localhost:3025/api/health && curl http://localhost:8080/api/health
# Test manuel 2 appareils

# === PHASE 5 : APK ===
npm run build && npx cap copy android
cd android && ./gradlew assembleRelease
# ZIP + Telegram
```

---

## 📁 FICHIERS À MODIFIER (Priorité)

| Priorité | Fichier | Lignes | Type |
|---|---|---|---|
| 🔴 **1** | `server.cjs` | Tout | Encodage |
| 🔴 **2** | `SyncContext.tsx` | 498 | Ref stale |
| 🔴 **3** | `App.tsx` | 1090-1153 | 3 handlers |
| 🔴 **4** | `App.tsx` | Nouveau | `handleSaveSession` |
| 🟡 **5** | `App.tsx` | 1-15, 1157+ | Encodage |
| 🟡 **6** | `App.tsx` | 1099 | Fallback palette |

---

## 🔍 DIFFÉRENCES CLÉS V1 vs V2 (Pour le développeur)

| Point | V1 (Rapport Initial) | V2 (Réalité Après Analyse Approfondie) |
|---|---|---|
| `SessionDetailPage.handleUpdateColis` | Appelait `sync.updateSession` | **N'appelle PAS `sync.updateSession`** — état local seulement |
| `SessionDetailPage.handleAssignPalette` | Push complet | **Push `paletteStates` seulement** |
| Pattern sync réel | Distribué dans handlers | **Centralisé** : `handleSaveSession` / `closeSession` |
| `reduceScansByQty` / `addSessionPrunes` | Non mentionnés | **Critiques** pour cohérence scans/colis |
| `validateColisData` | Non mentionné | **Requis** avant toute modif colis |

---

## ⏱️ ESTIMATION TEMPS TOTAL : **5h**

| Phase | Durée | Parallélisable |
|---|---|---|
| 1. Fondamentaux | 30 min | Non |
| 2. Handlers (copie + adaptation) | 2h | Non (séquentiel) |
| 3. Sync centralisée | 1h | Non |
| 4. Validation Docker | 1h | Oui (après 1-3) |
| 5. APK + Livraison | 30 min | Non |

---

## 🚨 RISQUES IDENTIFIÉS

| Risque | Probabilité | Impact | Mitigation |
|---|---|---|---|
| `validateColisData` / `reduceScansByQty` non exportés | Haute | Bloquant Phase 2 | Vérifier exports `services/utils/validateColis.ts` |
| `App.tsx` imports manquants (Haptics, CapPrinter) | Moyenne | Erreurs build | Copier imports depuis `SessionDetailPage` |
| `viewDirtyRef` pattern incohérent | Moyenne | Push doubles/manqués | Unifier pattern avec `SessionDetailPage` |
| Tests parasites cassent `tsc` | Haute | Faux positifs | Exclure `test/` dans `tsconfig.json` ou nettoyer |

---

## ✅ CRITÈRES DE FIN DE PROJET (Definition of Done)

- [ ] `node -c server.cjs` → OK
- [ ] `npx tsc --noEmit` → 0 erreurs
- [ ] `docker compose up -d` → 4/4 healthy
- [ ] Sync temps réel 2 appareils → < 1s latence
- [ ] Ajout manuel → visible sur 2ème appareil
- [ ] Modif colis → persisté après reload
- [ ] Assign palette → persistée après reload
- [ ] `./gradlew assembleRelease` → APK signée
- [ ] ZIP envoyé Telegram → Confirmé reçu

---

*Plan de fixation — Aucune codification effectuée. Prêt pour exécution.*