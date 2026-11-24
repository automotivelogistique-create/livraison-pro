# 📱 Architecture & Planning de Synchronisation Résiliente (Web & APK Mobile)
## Mode Déconnecté (Offline-First), Mise en Cache & Priorités de Synchronisation

---

## 1. 🎯 Objectifs & Contraintes Multi-Plateformes

L'application **Pointage Pro** doit fonctionner de manière fluide et sans interruption sur deux cibles :
1. **Navigateur Web (PC / Tablette / PWA)** — Connexion réseau via Wi-Fi ou Ethernet.
2. **APK Android (Capacitor / Terminal Durci)** — Déplacements en entrepôt, zones blanches, passages derrière des structures métalliques avec coupures fréquentes du réseau.

### 🛡️ Règle d'or de l'expérience utilisateur
> **Aucune interruption de travail :** En cas de perte de réseau (Wi-Fi déconnecté, serveur inaccessible), l'opérateur peut continuer à scanner, ajouter manuellement, modifier le colisage ou supprimer des lignes sans aucun message bloquant. Toutes les opérations sont stockées localement et synchronisées automatiquement avec priorité dès le retour du réseau.

---

## 2. 🔄 Matrice des Priorités de Synchronisation (Priority Queue)

Lors de la reconnexion au réseau, les opérations accumulées ne doivent pas être envoyées en désordre. Elles sont dépilées selon une **hiérarchie stricte à 5 niveaux de priorité** :

```mermaid
graph TD
    P1[Priorité 1 : Suppressions & Tombstones] --> P2[Priorité 2 : Actions & Éditions Manuelles]
    P2 --> P3[Priorité 3 : Scans Code-barres Entrants]
    P3 --> P4[Priorité 4 : États Palettes & Clôtures]
    P4 --> P5[Priorité 5 : Référentiels Articles/Clients]
```

| Niveau | Type d'Opération | Exemples concrets | Justification & Comportement |
|---|---|---|---|
| **P1 — CRITIQUE** | **Suppressions (Tombstones / Prunes)** | Suppression d'un colis scanné par erreur, suppression d'une ligne d'article | **Passe en premier absolu :** Garantit que les éléments supprimés en local ne soient pas réintroduits par la fusion additive du serveur (`_pruneScanIds`, `_pruneInvoiceIds`). |
| **P2 — HAUTE** | **Éditions & Ajouts Manuels** | Saisie manuelle d'un câble non scannable, correction de quantité attendue, forçage colis | L'intervention humaine est prioritaire sur les flux automatiques pour corriger rapidement les litiges de livraison. |
| **P3 — NORMALE** | **Scans Code-Barres** | Scans laser/caméra de colis horodatés | Traités dans l'ordre chronologique d'acquisition (`timestamp` + `scanId` unique) via merge-by-id sans perte de doublons. |
| **P4 — BASSE** | **Statuts & Clôtures** | `paletteStates` (NON_SCANNE, EN_COURS, CLOTUREE), clôture session | Fusion par clé dans la session. L'état `CLOTUREE` l'emporte de façon déterministe. |
| **P5 — FOND** | **Référentiels Statiques** | Ajout d'un nouveau client, expéditeur, nouvel article | Tâche d'arrière-plan coalescée par `(type, id)` : aucun impact sur le temps de réponse opérateur. |

---

## 3. 📦 Mécanisme de Mise en Cache Hors-Ligne (Offline Queue)

```
[ Action Utilisateur (Scan / Modif / Suppression) ]
                     │
                     ▼
       ┌───────────────────────────┐
       │ Mise à jour UI Immédiate  │ <── (0 latence, feedback haptique/sonore)
       └─────────────┬─────────────┘
                     │
                     ▼
       ┌───────────────────────────┐
       │ Persistance Locale Durcie │ <── (localStorage + Capacitor Preferences)
       └─────────────┬─────────────┘
                     │
            [ Réseau disponible ? ]
              /              \
           OUI                NON
           /                    \
 ┌───────────────────┐    ┌─────────────────────────────────┐
 │ Envoi HTTP Delta  │    │ Enfilement en File Prioritaire   │
 │ vers serveur Node │    │ (pruneStore + sessionSnapshots) │
 └───────────────────┘    └────────────────┬────────────────┘
                                           │
                                  [ Événement Reconnexion ]
                                  (online / Network / AppResume)
                                           │
                                           ▼
                                  ┌──────────────────────────┐
                                  │ Dépilement Automatique   │
                                  │ selon Priorités P1 ➔ P5  │
                                  └──────────────────────────┘
```

### 1. Détection de connectivité Bi-Plateforme
- **Sur Web / PWA :**
  - Écoute de l'événement natif `window.addEventListener('online', ...)`.
  - Contrôle régulier du heartbeat HTTP `/api/health`.
- **Sur APK Android (Capacitor) :**
  - Écoute du plugin réseau natif Capacitor : `Network.addListener('networkStatusChange', status => { if (status.connected) flushNow(); })`.
  - Écoute du cycle de vie Android : `Capacitor.App.addListener('appStateChange', ({ isActive }) => { if (isActive) flushNow(); })` (déclenché quand l'opérateur déverrouille le terminal ou revient sur l'application).

### 2. Durcissement de la file d'attente (`persistPending`)
- Chaque mutation en attente est sérialisée et enregistrée dans le stockage persistant local (`pointagepro_pending_pushes` + `pointagepro_prunes`).
- **Résistance au redémarrage :** Même si la batterie du smartphone se vide ou si le navigateur est fermé en cours de tournée, aucune opération n'est perdue. Dès la réouverture avec connexion, la file est rechargée et dépilée.

### 3. Gestion des échecs et Retry Intelligent (Backoff exponentiel)
- En cas de Wi-Fi intermittent (requête coupée au milieu), le système ne bloque pas :
  - Incrémentation du compteur d'échecs de la session.
  - Temporisation adaptative (`500ms ➔ 1s ➔ 2s ➔ 4s ➔ max 10s`).
  - Après `MAX_RETRIES = 5`, archivage dans la Dead Letter Queue locale avec notification discrète et conservation des données pour nouvel essai.

---

## 4. 🔀 Résolution des Conflits Multi-Appareils (PC + Mobile Simultanés)

Quand deux opérateurs travaillent en même temps (ex: le cariste avec l'APK Android et le chef de quai sur PC) :

1. **Option (b) Merge-by-ID (Adoption définitive) :**
   - Chaque scan possède un identifiant unique universel (`Date.now() + counter`).
   - Le serveur n'écrase jamais l'intégralité du tableau `scannedItems` : il fusionne les listes par ID.
   - Les scans locaux "en vol" non encore confirmés par le serveur ne sont **jamais écrasés**.
2. **Primauté absolue des suppressions (Tombstones) :**
   - Si l'opérateur PC supprime le scan `SC-102` pendant que l'APK était hors-ligne, le tombstone `_pruneScanIds: ['SC-102']` est enregistré côté serveur.
   - Lorsque l'APK se reconnecte, `SC-102` est supprimé sur l'APK sans pouvoir être réinjecté.
3. **Fusion fine des états de palettes (`paletteStates`) :**
   - Les états de palettes sont fusionnés clé par clé (`{ "PAL-001": "CLOTUREE", "PAL-002": "EN_COURS" }`).
   - Si une palette est marquée `CLOTUREE` sur l'un des appareils, cette clôture est irréversible et synchronisée instantanément sur tous les écrans.

---

## 5. 🗓️ Planning d'Implémentation Étape par Étape

### 🟢 Étape 1 : Branchement de la Détection Réseau Native (Web + APK)
- [ ] Connecter l'écouteur `Network.addListener` de Capacitor en complément de `window.addEventListener('online')` dans [services/sync.ts](file:///c:/Users/soufien/Downloads/pointage-pro---livraison-20260817T161129Z-1-001/pointage-pro---livraison/services/sync.ts).
- [ ] Déclencher un `flushNow()` immédiat dès que la connectivité réseau est confirmée.

### 🟢 Étape 2 : Implémentation du Dépilement Prioritaire P1 ➔ P5
- [ ] Dans `flushNow()`, réordonner la boucle d'envoi :
  1. D'abord les prunes/suppressions accumulées (`_pruneScanIds`, `_pruneInvoiceIds`).
  2. Puis les deltas de sessions modifiées manuellement.
  3. Puis les sessions avec flux de scans standard.
  4. Enfin les entités secondaires (articles, clients, expéditeurs).

### 🟢 Étape 3 : Push Immédiat sur Actions Manuelles (Zéro latence)
- [ ] Dans [SessionDetailPage.tsx](file:///c:/Users/soufien/Downloads/pointage-pro---livraison-20260817T161129Z-1-001/pointage-pro---livraison/components/SessionDetailPage.tsx) et [SessionDetailContext.tsx](file:///c:/Users/soufien/Downloads/pointage-pro---livraison-20260817T161129Z-1-001/pointage-pro---livraison/services/SessionDetailContext.tsx) :
  - Déclencher `enqueuePush('session', updated)` dès la validation de :
    * Ajout manuel de colis (`handleManualAddItem`).
    * Suppression de scan (`handleDeleteScan`).
    * Suppression de ligne d'article (`handleDeleteRow`).
    * Clôture/réouverture de palette (`handleTogglePaletteState`).

### 🟢 Étape 4 : Indicateur Visuel de Mode Hors-Ligne (UI Feedback)
- [ ] Afficher un indicateur discret dans l'en-tête lorsque l'application fonctionne en mode hors-ligne :
  - Pastille orange : *"Mode hors-ligne — X opérations en attente de synchronisation"*.
  - Pastille verte : *"Synchronisé en direct"*.
- [ ] L'opérateur sait à tout moment que ses données sont en sécurité dans l'appareil.

### 🟢 Étape 5 : Tests de Validation Hors-Ligne & Multi-Device
- [ ] **Test Hors-Ligne PC :** Couper le Wi-Fi dans Chrome DevTools (Mode Offline), effectuer 5 scans et 1 suppression manuelle, réactiver le réseau, vérifier que les 5 scans et la suppression arrivent sur le serveur PostgreSQL.
- [ ] **Test Concurrence PC + APK :** Modifier une palette sur PC et scanner sur mobile simultanément, valider la fusion Option (b) sans perte de données.
- [ ] **Test Persistance Redémarrage :** Couper le réseau, faire des ajouts manuels, fermer l'application, rouvrir avec réseau : vérifier le dépilement automatique sans perte.
