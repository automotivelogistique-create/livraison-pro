# RAPPORT POST-KILOCODE — PointagePro Livraison (État Après "Fix")

**Date :** 2026-09-30  
**Commit de base (HEAD) :** `24c7c25`  
**Branche :** `main`  
**Working Tree :** 26 fichiers modifiés vs HEAD, 20+ fichiers parasites non trackés

---

## ⚠️ ALERTE : RÉGRESSIONS INTRODUITES PAR "KILO CODE"

Les modifications apportées ont **cassé la synchronisation** qui fonctionnait partiellement avant. Les 3 handlers critiques dans `App.tsx` ont été "refactorés" mais la logique de push serveur a été **supprimée ou incomplète**.

---

## 🔴 BLOQUANTS CRITIQUES (Aggravés)

| # | Problème | Fichier | Ligne | Impact | État |
|---|---|---|---|---|---|
| **1** | **`server.cjs` encodage UTF-16 LE + BOM** | `server.cjs` | — | **Backend ne démarre pas** | ❌ **NON CORRIGÉ** (pire : BOM ajouté) |
| **2** | **`handleManualAddItem` : TOUTE logique sync SUPPRIMÉE** | `App.tsx` | 1090-1112 | Ajout manuel → **ZÉRO sync** (avant : push direct + enqueuePush) | 🔴 **RÉGRESSION** |
| **3** | **`handleUpdateColis` : closure stale `colisMap`** | `App.tsx` | 1114-1120 | Push données périmées | 🔴 **RÉGRESSION** (avant : push direct correct) |
| **4** | **`handleAssignPalette` : payload incomplet (seulement paletteStates)** | `App.tsx` | 1122-1153 | Colis + scans non synchronisés | 🔴 **RÉGRESSION** (avant : push complet) |

---

## 🔴 DÉTAIL DES RÉGRESSIONS (Code AVANT vs APRÈS)

### 2. `handleManualAddItem` — **SYNC ENTIÈREMENT SUPPRIMÉE**

**AVANT (HEAD `24c7c25`) — FONCTIONNEL :**
```typescript
// App.tsx ~1166-1210
const handleManualAddItem = useCallback((cableCode, quantity, orderNumber, paletteId) => {
  // ... créer invId + newScannedItem
  setInvoiceItems(...);
  setScannedItems(...);
  
  // SYNC TEMPS RÉEL - push direct
  if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
    const session = sessions.find(s => s.id === activeSessionId);
    if (session) {
      const updatedSession = { ...session, invoiceItems: [...], scannedItems: [...] };
      enqueuePush('session', updatedSession, serverUrl, clientIdRef.current);
      fetch(`${serverUrl}/api/sessions/${activeSessionId}/scan`, { method: 'POST', ... }).catch(() => {});
    }
  }
}, [...]);
```

**APRÈS (Working Tree) — CASSÉ :**
```typescript
// App.tsx 1090-1112
const handleManualAddItem = useCallback((cableCode, quantity, orderNumber, paletteId) => {
  // ... créer invId + newScannedItem
  setInvoiceItems(...);
  setScannedItems(...);
  broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, newItemId: invId, newScan: newScannedItem } });
  // ❌ AUCUN sync.updateSession()
  // ❌ AUCUN enqueuePush()
  // ❌ AUCUN fetch direct
}, [isClosed, currentPalette, activeSessionId]); // syncEnabled, serverUrl, sessions ABSENTS des deps
```

**Impact :** Ajout manuel → **local uniquement**, jamais sur serveur, jamais via SSE.

---

### 3. `handleUpdateColis` — **Closure Stale**

**AVANT (HEAD) — Push direct avec `newColisMap` frais :**
```typescript
setColisMap(prev => {
  const newColisMap = { ...prev, [key]: lines };
  if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
    const session = sessions.find(s => s.id === activeSessionId);
    if (session) enqueuePush('session', { ...session, colis: newColisMap }, ...);
  }
  return newColisMap;
});
```

**APRÈS — Closure stale `colisMap` :**
```typescript
const handleUpdateColis = useCallback((key, lines) => {
  setColisMap(prev => ({ ...prev, [key]: lines }));
  // PROBLÈME : colisMap ici = VALEUR ANCIENNE (closure)
  sync.updateSession(activeSessionId, { colis: { ...colisMap, [key]: lines } });
}, [isClosed, activeSessionId, colisMap, sync]);
```

**Impact :** Push données périmées → perte modifications concurrentes.

---

### 4. `handleAssignPalette` — **Payload Incomplet**

**AVANT (HEAD) — Push complet :**
```typescript
// Envoyait scannedItems + colisMap + broadcastLocalSync + enqueuePush
```

**APRÈS — Seulement paletteStates :**
```typescript
sync.updateSession(activeSessionId, {
  paletteStates: { ...paletteStates, [targetPal]: 'EN_COURS' }
});
// ❌ MANQUANT : colisMap, scannedItems
```

---

## 🔴 AUTRES PROBLÈMES NON RÉSOLUS

| # | Problème | Fichier | État |
|---|---|---|---|
| **5** | **`server.cjs` UTF-16 LE + BOM** | `server.cjs` | ❌ Pire : BOM ajouté (`﻿`) |
| **6** | **`SyncContext.updateSession` utilise `sessionsRef.current` stale** | `SyncContext.tsx:465` | ❌ Non touché |
| **7** | **`App.tsx` mojibake encoding** | `App.tsx` lignes 1-15, 1157, etc. | ❌ Non touché |
| **8** | **Fallback palette `null`** | `App.tsx:1099` | ❌ `null` au lieu de `currentPalette` |

---

## ✅ CE QUI A ÉTÉ AMÉLIORÉ (Points Positifs)

| Composant | Amélioration |
|---|---|
| `nginx.conf` | ✅ Proxy `/api/` + SSE déjà correct (inchangé) |
| `SessionDetailPage.tsx` | ✅ Refactor complet (804 lignes) - **Référence correcte** |
| `SyncContext` | ✅ Ajout table `sync_session_prunes` pour suppressions |
| `handleUpdateColis` / `handleAssignPalette` | ✅ Utilisent `useCallback` + `setState` fonctionnels |
| `docker-compose.yml` | ✅ Mineur (inchangé) |

---

## 📊 COMPARAISON SYNCHRONISATION : AVANT vs APRÈS

| Handler | AVANT (HEAD) | APRÈS (Working Tree) |
|---|---|---|
| `handleManualAddItem` | ✅ Push direct + enqueuePush + fetch | ❌ **RIEN** (local seulement) |
| `handleUpdateColis` | ✅ Push direct avec `newColisMap` frais | ⚠️ `sync.updateSession` avec closure stale |
| `handleAssignPalette` | ✅ Push complet (scans + colis + paletteStates) | ⚠️ **Seulement `paletteStates`** |
| `SessionDetailPage` handlers | ✅ Corrects (sync.updateSession + enqueuePush + broadcast) | ✅ Corrects (référence à copier) |

---

## 🎯 PLAN D'URGENCE POUR RESTAURER + CORRIGER

### **Phase 1 — Restaurer la logique sync supprimée (App.tsx)**

```typescript
// 1. handleManualAddItem — RESTAURER push serveur
const handleManualAddItem = useCallback((cableCode, quantity, orderNumber, paletteId) => {
  // ... existant ...
  setScannedItems(prev => [newScannedItem, ...prev]);
  broadcastLocalSync(...);
  
  // ✅ AJOUTER :
  if (activeSessionId && sync.syncEnabled && sync.serverUrl) {
    const session = sessions.find(s => s.id === activeSessionId);
    if (session) {
      const updated = {
        ...session,
        invoiceItems: [...session.invoiceItems, { id: invId, cableCode, orderNumber, expectedQuantity: quantity }],
        scannedItems: [newScannedItem, ...session.scannedItems],
        lastScanAt: Date.now()
      };
      sync.updateSession(activeSessionId, updated);
    }
  }
}, [isClosed, currentPalette, activeSessionId, sync, sessions]); // sync, sessions dans deps
```

```typescript
// 2. handleUpdateColis — UTILISER callback fonctionnel
const handleUpdateColis = useCallback((key, lines) => {
  if (isClosed || !activeSessionId) return;
  viewDirtyRef.current = true;
  setColisMap(prev => {
    const next = { ...prev, [key]: lines };
    sync.updateSession(activeSessionId, { colis: next });
    return next;
  });
}, [isClosed, activeSessionId, sync]); // PAS colisMap dans deps
```

```typescript
// 3. handleAssignPalette — PAYLOAD COMPLET
const handleAssignPalette = useCallback((key, qtyPerColis, palette) => {
  if (isClosed) return;
  viewDirtyRef.current = true;
  const targetPal = (palette || '').trim();
  
  setScannedItems(prev => prev.map(s => 
    s.cableCode + '-' + s.orderNumber === key ? { ...s, paletteId: targetPal } : s
  ));
  
  setColisMap(prev => {
    if (!prev[key]) return prev;
    return { ...prev, [key]: prev[key].map(line => ({ ...line, palette: targetPal })) };
  });
  
  // ✅ PAYLOAD COMPLET
  if (activeSessionId) {
    sync.updateSession(activeSessionId, { 
      colis: { ...colisMap, [key]: colisMap[key]?.map(l => ({ ...l, palette: targetPal })) || [] },
      scannedItems: scannedItems.map(s => s.cableCode + '-' + s.orderNumber === key ? { ...s, paletteId: targetPal } : s),
      paletteStates: { ...paletteStates, [targetPal]: 'EN_COURS' }
    });
  }
}, [isClosed, activeSessionId, colisMap, scannedItems, paletteStates, sync]);
```

### **Phase 2 — Corriger les fondamentaux**

```bash
# 1. server.cjs UTF-16 → UTF-8
iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs

# 2. App.tsx encodage UTF-8
# VS Code : Save with Encoding → UTF-8 (sans BOM)

# 3. SyncContext.updateSession — utiliser sessions state pas ref
# Ligne 465 : remplacer sessionsRef.current.find par sessions.find
```

### **Phase 3 — Validation**

```bash
docker compose build --no-cache && docker compose up -d
curl http://localhost:3025/api/health && curl http://localhost:8080/api/health
# Test 2 appareils : modif colis / palette / ajout manuel → SSE < 1s
```

---

## 📝 CONCLUSION

**"Kilo Code" a introduit des RÉGRESSIONS CRITIQUES** :
- Supprimé toute la logique de sync de `handleManualAddItem`
- Introduit des closures stale dans `handleUpdateColis` et `handleAssignPalette`
- Laissé `server.cjs` en UTF-16 inutilisable

**Les handlers de `SessionDetailPage.tsx` restent la référence correcte** — il faut **copier leur logique vers `App.tsx`** pour les 3 handlers.

**Estimation réparation :** 2-3h pour restaurer + corriger fondamentaux.

---

*Rapport post-Kilo Code — Aucune correction appliquée, diagnostic uniquement.*