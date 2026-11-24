# DIAGNOSTIC FINAL V2 — PointagePro Livraison (Post-APK Build)

**Date :** 2026-10-15  
**Commit HEAD :** `24c7c25` (2 commits ahead of origin/main)  
**Branche :** `main`  
**Working Tree :** 17 fichiers modifiés, 50+ fichiers parasites non trackés  
**APK Générée :** `pointagepro-v20261015.apk` (26.8 MB) — Envoyée Telegram ✅

---

## 🔴 BLOQUANTS CRITIQUES — INCHANGÉS (Non Corrigés)

| # | Fonctionnalité | Fichier | Ligne | État Actuel | Impact |
|---|---|---|---|---|---|
| **1** | **Serveur backend** | `server.cjs` | — | ❌ **UTF-16 LE + BOM** | `node server.cjs` → SyntaxError |
| **2** | **Ajout manuel article** | `App.tsx` | 1090-1112 | ❌ **LOCAL ONLY** | Aucune sync serveur (ni `sync.updateSession`, ni `enqueuePush`) |
| **3** | **Modification colis** | `App.tsx` | 1114-1120 | ⚠️ **CLOSURE STALE** | `sync.updateSession` avec `colisMap` périmé |
| **4** | **Assignation palette** | `App.tsx` | 1122-1153 | ⚠️ **PARTIEL** | Seul `paletteStates` poussé → `colisMap` + `scannedItems` omis |
| **5** | **SyncContext.updateSession** | `SyncContext.tsx` | 498 | ❌ **STALE REF** | Utilise `sessionsRef.current` au lieu de `sessions` state |

---

## 🟡 MAJEURS — NON RÉSOLUS

| # | Problème | Fichier | Ligne | Impact |
|---|---|---|---|---|
| **6** | Encodage `App.tsx` mojibake (UTF-8 corrompu) | `App.tsx` | 1157, 1188, etc. | Commentaires illisibles |
| **7** | Fallback palette `null` au lieu de `currentPalette` | `App.tsx` | 1099 | Ajout manuel sans palette assignée |
| **8** | `SessionDetailPage` handlers non utilisés dans `App.tsx` | Architecture | — | Duplication logique, divergence |

---

## 🟢 VALIDÉ / FONCTIONNEL

| Composant | État | Preuve |
|---|---|---|
| **Build Frontend (Vite)** | ✅ OK | `npm run build` → 26s, 2815 modules |
| **Build APK (Gradle)** | ✅ OK | `./gradlew assembleRelease` → 57s, BUILD SUCCESSFUL |
| **Capacitor Copy** | ✅ OK | Assets copiés vers Android |
| **nginx.conf** | ✅ OK | Proxy `/api/` → `backend:3025`, SSE configuré |
| **docker-compose.yml** | ✅ OK | 4 services, healthchecks |
| **SessionDetailPage handlers** | ✅ **RÉFÉRENCE CORRECTE** | 3 handlers complets avec validation + sync |
| **SyncContext infrastructure** | ✅ OK | SSE, enqueuePush, merge, BroadcastChannel |

---

## 📊 COMPARAISON HANDLERS : `App.tsx` (CASSÉ) vs `SessionDetailPage.tsx` (CORRECT)

### **1. `handleManualAddItem`**

| Aspect | `App.tsx` (Lignes 1090-1112) | `SessionDetailPage.tsx` (Lignes 573-616) |
|---|---|---|
| **Sync serveur** | ❌ **AUCUN** | ✅ `sync.updateSession` + palette auto-state |
| **Palette fallback** | `null` (ligne 1099) | `currentPaletteValue` ou `''` (ligne 598) |
| **Validation palette fermée** | ❌ Non | ✅ Oui (lignes 579-583) |
| **Dependencies useCallback** | Manquantes `sync`, `setInvoiceItems` | ✅ Complètes |

### **2. `handleUpdateColis`**

| Aspect | `App.tsx` (Lignes 1114-1120) | `SessionDetailPage.tsx` (Lignes 400-447) |
|---|---|---|
| **Validation données** | ❌ Non | ✅ `validateColisData` (lignes 404-418) |
| **Détection lignes supprimées** | ❌ Non | ✅ Oui + `reduceScansByQty` (lignes 426-442) |
| **Prune scans supprimés** | ❌ Non | ✅ `addSessionPrunes` (lignes 440-441) |
| **Callback setState** | ❌ Closure stale `colisMap` | ❌ N'appelle **pas** `sync.updateSession` directement ! |

> **Note critique :** `SessionDetailPage.handleUpdateColis` **ne fait PAS** d'appel `sync.updateSession` ni `enqueuePush` — il ne fait que l'état local. La sync passe par un autre mécanisme (voir `handleSaveSession` ou `closeSession`).

### **3. `handleAssignPalette`**

| Aspect | `App.tsx` (Lignes 1122-1153) | `SessionDetailPage.tsx` (Lignes 494-553) |
|---|---|---|
| **Validation palette** | ❌ Non | ✅ Oui + `validateColisData` (lignes 498-518) |
| **Payload sync** | ⚠️ `paletteStates` seulement | ⚠️ `paletteStates` seulement (pas de `colisMap` + `scannedItems`) |
| **Cible précise (lineId)** | ❌ Non | ✅ Oui (ligne 505, 530) |
| **Callback setState** | ❌ Closure stale | ✅ Callbacks fonctionnels `setColisMap` + `setScannedItems` |

---

## 🎯 CAUSE RACINE CONFIRMÉE

**Duplication d'état + Architecture hybride :**

1. `App.tsx` = **Vue principale** avec état local complet (`invoiceItems`, `scannedItems`, `colisMap`, `paletteStates`)
2. `SessionDetailPage.tsx` = **Vue détail** avec son propre état local + handlers corrects
3. `SyncContext` = **Single Source of Truth** côté client mais `updateSession` lit `sessionsRef.current` (stale)
4. **Pas de pont** : Les handlers d'`App.tsx` modifient l'état local mais ne propagent **pas** correctement vers `SyncContext` → serveur

**Résultat :** L'état local d'`App.tsx` diverge de `SyncContext` → push données périmées/partielles.

---

## 📁 RÉFÉRENCE ABSOLUE : `SessionDetailPage.tsx`

Les handlers **corrects et complets** sont dans `SessionDetailPage.tsx` :
- `handleManualAddItem` (573-616) : Validation palette, fallback correct, auto-state
- `handleUpdateColis` (400-447) : Validation, détection suppressions, prune scans
- `handleAssignPalette` (494-553) : Validation, lineId précis, callbacks fonctionnels
- `handleDeleteScan` (387-398) : Prune correcte
- `handleGenerateColis` (556-571) : Auto-génération depuis scans

---

*Diagnostic — Aucune correction appliquée. Projet non déployable en production.*