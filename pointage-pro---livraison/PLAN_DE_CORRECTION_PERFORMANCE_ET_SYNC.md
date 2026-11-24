# 📋 Planning de Correction — Performance Mobile & Synchronisation

## 1. 📊 Bilan & État des Lieux Actuel

| Domaine | État Initial | État Actuel (Après découplage) | Cible Finale |
|---------|-------------|--------------------------------|--------------|
| **Tests unitaires** | Tests instables | ✅ **98 / 98 réussis (11 suites)** | 100% stables |
| **Poids initial JS (critique)** | 1 355 KB (> 450 KB gzip) | ✅ **247 KB (~79 KB gzip)** | < 200 KB gzip |
| **Modules lourds (jsPDF/XLSX)** | Chargés statiquement au boot | ✅ **100% Lazy (au clic d'export)** | À la demande |
| **Cumulative Layout Shift (CLS)** | 0.12 | ✅ **0 (Score 100)** | 0 |
| **Largest Contentful Paint (LCP)** | > 5.5 s | ✅ **3.1 s (Score 75)** | < 2.2 s |
| **Total Blocking Time (TBT Mobile)**| Bloquant | ⚠️ **9.2 s (sous CPU bridé 4x)** | < 300 ms |
| **Boucle de synchronisation** | Boucle SSE/fetch signalée | ✅ **Annulée / Aucune boucle active** | Stable |

---

## 2. 🔍 Diagnostic des Causes Racines du TBT Mobile (9.2s)

L'audit détaillé et l'inspection de l'arbre d'exécution révèlent **3 causes racines principales** de l'occupation du thread principal au démarrage mobile :

### 🚨 Cause n°1 : Exécution synchrone de `autoDetectServerUrl()` et `getLocalIps()` au montage
- **Fichiers :** `services/sync.ts` & `services/GlobalSyncContext.tsx`
- **Mécanisme :** Au chargement, `useEffect` appelle `autoDetectServerUrl()` qui lance un scan réseau local WebRTC (`RTCPeerConnection`) pendant 1 500 ms + boucle sur 25+ candidats IP avec des requêtes fetch.
- **Bug identifié :** Dans `GlobalSyncContext.tsx` :
  ```ts
  autoDetectServerUrl().then((detected) => { if (detected) { ... } });
  ```
  Le serveur proxy même-origine est représenté par la chaîne vide `""`. En JavaScript, `if ("")` vaut `false`. L'adresse valide n'est donc jamais mémorisée, et la détection se répète à chaque rafraîchissement au lieu de s'arrêter.

### 🚨 Cause n°2 : Instabilité des références du `SyncContextConsumer`
- **Fichier :** `services/SyncContext.tsx`
- **Mécanisme :** `useCallback((): SyncContextType => ({ ... }), [global, detail])` recrée un nouvel objet lourd à chaque changement de `global` ou `detail`. 
- **Conséquence :** Tous les composants abonnés à `useSync()` subissent des cascades de re-renders dès que l'état d'authentification ou de connexion change au boot.

### 🚨 Cause n°3 : Initialisation concurrente non différée
- **Fichier :** `services/GlobalSyncContext.tsx`
- **Mécanisme :** Le montage déclenche simultanément le contrôle d'authentification (`AuthGuard`), le chargement localStorage des sessions, la souscription SSE (`subscribeSSE`), et le check health du serveur avant même que le premier écran ne soit interactif.

---

## 3. 🗓️ Planning des Corrections (Ordre d'Exécution)

### 🔹 Phase 1 — Neutralisation du goulot réseau au boot (Priorité : CRITIQUE)
- [ ] **1.1** Corriger la condition de détection dans `GlobalSyncContext.tsx` :
  remplacer `if (detected)` par `if (detected !== null)`.
- [ ] **1.2** Sauvegarder immédiatement le résultat de l'auto-détection dans `localStorage` pour ne **plus jamais exécuter le scan réseau WebRTC** lors des visites suivantes.
- [ ] **1.3** Différer le scan réseau local (ne sonder qu'à la demande explicite dans les paramètres ou après le premier rendu utile).

### 🔹 Phase 2 — Optimisation des contextes & stabilisation des re-renders (Priorité : HAUTE)
- [ ] **2.1** Remplacer `useCallback` par `useMemo` dans `SyncContextConsumer` pour stabiliser l'objet de contexte :
  ```tsx
  const value = useMemo(() => ({ ...global, ...detail }), [global, detail]);
  ```
- [ ] **2.2** Isoler les états changeants à haute fréquence (`lastSyncAt`, `syncConnected`) afin qu'ils ne fassent pas re-rendre l'ensemble des pages de l'application.

### 🔹 Phase 3 — Ordonnancement des tâches non critiques (Priorité : MOYENNE)
- [ ] **3.1** Différer l'initialisation de la synchronisation SSE (`subscribeSSE`) et des vérifications de santé réseau via `requestIdleCallback()` ou `setTimeout(..., 100)`.
- [ ] **3.2** Permettre au premier écran (`/login` ou `#/sessions`) de s'afficher et d'atteindre le statut interactif avant de démarrer les flux réseau de fond.

### 🔹 Phase 4 — Allègement du bundle & rendu initial (Priorité : MOYENNE)
- [ ] **4.1** Nettoyer les imports non utilisés restants dans les composants enfants.
- [ ] **4.2** Vérifier la taille de la liste des sessions dans `SessionList.tsx` : mettre en place une pagination ou virtualisation si le nombre de sessions dépasse 30 éléments.

### 🔹 Phase 5 — Validation finale (Priorité : VALIDATION)
- [ ] **5.1** Exécuter `npm test` pour s'assurer que les 98 tests passent toujours à 100%.
- [ ] **5.2** Exécuter `npm run build` et valider les tailles de chunks.
- [ ] **5.3** Lancer le conteneur Docker mis à jour.
- [ ] **5.4** Audit Lighthouse final pour clôturer les métriques mobiles.
