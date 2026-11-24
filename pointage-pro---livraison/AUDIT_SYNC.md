# 📋 Audit Synchronisation - État Actuel (Pre-Implémentation)

**Date :** 2025-10-22  
**Scope :** `services/sync.ts`, `services/SessionDetailContext.tsx`, `package.json`, `capacitor.config.ts`, `AndroidManifest.xml`

---

## 1. 🔄 `services/sync.ts` — Analyse Détaillée

### Structures de Données (Lignes 366-368)
```typescript
const sessionSnapshots = new Map<string, any>();                    // Sessions à pousser (dernier snapshot gagne)
const pruneStore = new Map<string, { scanIds: Set<string>; invoiceIds: Set<string>; colisIds: Set<string> }>();
let entityQueue: { key: string; type: string; payload: any }[] = []; // Entités non-session (FIFO)
```

### `flushNow()` — Ligne 533
**Ordre actuel (FIFO par insertion) :**
1. Boucle `sessionSnapshots.entries()` — ordre d'insertion Map JS (non hiérarchisé)
2. Puis `entityQueue.shift()` — pur FIFO

**Pas de tri par priorité P1→P5.**

### Dead Letter Queue (Existant)
- Clé : `pointagepro_dead_letter_v1`
- `MAX_RETRIES = 5`, `RETRY_BASE_DELAY = 2000ms`, `MAX_RETRY_DELAY = 60000ms`
- Fonctions : `addToDeadLetter()`, `getDeadLetters()`, `getDeadLetterQueue()`, `retryDeadLetter()`, `clearDeadLetter()`
- **Déclenchement :** Dans `flushNow()` ligne 569-582 quand `failures >= MAX_RETRIES`
- **API exposées :** `getDeadLetterQueue()`, `retryDeadLetter(sessionId)`

### Persistance (Lignes 440-479)
- `persistPending()` → `localStorage.setItem(PENDING_KEY)` avec sessions, prunes, entities
- `restorePending()` appelé au chargement module (ligne 481-485)
- Format : `{ sessions: [{id, payload}], prunes: [{id, scanIds[], invoiceIds[], colisIds[]}], entities: [...] }`

### Détection Réseau (Existant)
- `window.addEventListener('online', flushNow)` — ligne 628
- Capacitor `App.addListener('appStateChange')` → appelle `onResume()` → `flushNow()` (ligne 83-87)
- **Manquant :** Capacitor Network plugin listener, health-check avant flush

### SSE Reconnexion
- Backoff exponentiel : `3000 * 2^(attempts-1)` max 30s
- `onReconnect` / `onResume` callbacks fournis par `GlobalSyncContext` (appellent `flushNow()` + `pullState()`)

---

## 2. 📱 `services/SessionDetailContext.tsx` — Exports

### Interface `SessionDetailContextType` (Lignes 9-19)
```typescript
{
  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
  invoiceItems: InvoiceItem[];
  setInvoiceItems: Dispatch<SetStateAction<InvoiceItem[]>>;
  scannedItems: ScannedItem[];
  setScannedItems: Dispatch<SetStateAction<ScannedItem[]>>;
  colisMap: Record<string, ColisGroupLine[]>;
  setColisMap: Dispatch<SetStateAction<Record<string, ColisGroupLine[]>>>;
  sessions: DeliverySession[];
}
```

### Ce qui N'EST PAS exporté (vient de `GlobalSyncContext` via `useGlobalSync`)
- `enqueuePush`, `flushNow`, `pushSessionDebounced`, `syncEnabled`, `serverUrl`, `syncConnected`, `addSessionPrunes`

### Dirty-write Effect (Lignes 95-109)
```typescript
useEffect(() => {
  if (!hasMountedRef.current) { hasMountedRef.current = true; return; }
  if (!viewDirtyRef.current) return;
  if (!activeSessionId) return;
  viewDirtyRef.current = false;
  const session = sessions.find(s => s.id === activeSessionId);
  if (!session) return;
  const updated = { ...session, invoiceItems, scannedItems, colis: colisMap, paletteStates: session.paletteStates };
  const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
  // NO enqueuePush/flushNow ici — seulement broadcastLocalSync
  syncingFromLocalRef.current = true;
  syncPendingRef.current = true;
  broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, ...updated } });
}, [activeSessionId, invoiceItems, scannedItems, colisMap, sessions]);
```
**Problème :** Pas d'appel à `enqueuePush` / `flushNow` → pas de push immédiat sur action manuelle.

---

## 3. 📦 `package.json` — Dépendances Capacitor

| Plugin | Version | Statut |
|--------|---------|--------|
| `@capacitor/core` | 8.5.0 | ✅ |
| `@capacitor/android` | 8.5.0 | ✅ |
| `@capacitor/cli` | 8.5.0 | ✅ |
| `@capacitor/haptics` | 8.0.2 | ✅ |
| `@capacitor/network` | **MANQUANT** | ❌ |
| `@capacitor-mlkit/barcode-scanning` | 8.1.1 | ✅ |
| `@capgo/capacitor-printer` | 8.1.1 | ✅ |

---

## 4. ⚙️ `capacitor.config.ts` — Config

```typescript
{
  appId: 'com.pointage.livraison',
  appName: 'Pointage Pro',
  webDir: 'dist',
  android: { allowMixedContent: true, webContentsDebuggingEnabled: true },
  server: { cleartext: true, androidScheme: 'http' }
}
```
**Pas de section `plugins`** — pas de config Network plugin.

---

## 5. 📱 `AndroidManifest.xml` — Permissions

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.VIBRATE" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
<uses-permission android:name="android.permission.FLASHLIGHT" />
```
**Manquant pour Network Plugin :**
- `android.permission.ACCESS_NETWORK_STATE`
- `android.permission.ACCESS_WIFI_STATE` (optionnel mais recommandé)

---

## 6. 📋 Résumé des Gaps vs Plan Cible

| Composant | Actuel | Cible | Gap |
|-----------|--------|-------|-----|
| `flushNow()` ordre | FIFO insertion | P1→P5 (prunes→manual→scans→palettes→refs) | **Tri explicite requis** |
| Dead Letter UI | API seulement | Settings + Header badge | **UI complète manquante** |
| Health-check pré-flush | Non | Oui (checkServerHealth) | **Wrapper flushNow requis** |
| Capacitor Network | Non installé | Installé + listener | `npm i @capacitor/network` + sync |
| Network permissions | Manquantes | `ACCESS_NETWORK_STATE` + `ACCESS_WIFI_STATE` | AndroidManifest.xml |
| Push immédiat actions manuelles | Non (broadcast seulement) | `enqueuePush` + `flushNow` si online | SessionDetailPage.tsx |
| Ordre P2 vs P3 dans flush | FIFO | P2 (manual) avant P3 (scans) | Tri explicite dans flushNow |
| Health-check 4xx vs 5xx | Non distingué | 4xx = log only, 5xx = retry | Logique dans pushDelta/flushNow |

---

## 7. 🎯 Prochaines Actions (Ordre d'Exécution)

1. **Installer `@capacitor/network`** + `npx cap sync android`
2. **Ajouter permissions** `ACCESS_NETWORK_STATE` + `ACCESS_WIFI_STATE` dans AndroidManifest.xml
3. **Modifier `flushNow()`** : health-check pré-flux + tri P1→P5 + distinction 4xx/5xx
4. **Ajouter listener Capacitor Network** + `window.online` + `appStateChange`
5. **SessionDetailPage.tsx** : push immédiat sur actions manuelles
6. **Dead Letter UI** : header badge + Settings page
6. **Tests** : unitaires + intégration + APK réel