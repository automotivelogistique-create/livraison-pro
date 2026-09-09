# Pointage Pro — Spec Stitch (préparation APK)

> Document de spécification **mobile-first** décrivant les fonctionnalités et les layouts
> par écran, destiné à alimenter un générateur d'UI / build Android (APK).
> L'app web existante (React + Vite + TS) est la source de vérité ; l'APK doit reproduire
> les mêmes écrans en version tactile (pas de survol, boutons larges ≥ 44px).

## 1. Contexte & objectif
- Application de **pointage / réconciliation de livraison** (colis scannés vs bon de livraison).
- Cible : smartphone Android (entrepôt, scan en mouvement). APK installable hors store.
- Design system existant : **LogisticsSync Pro** (cartes blanches, en-têtes indigo, statuts colorés).

## 2. Stack recommandée pour l'APK
- React + Vite + TypeScript (réutiliser le code existant, mode `PWA` / Capacitor).
- **Capacitor** pour wrapper en APK (caméra native pour le scan).
- Stockage local : `localStorage` (déjà utilisé) + sync optionnelle via `serverUrl`.

## 3. Fonctionnalités (par priorité)

### P0 — Cœur métier
1. **Gestion des sessions** : créer, modifier, clôturer, rouvrir une session de livraison.
   - Champs : client, date, expéditeur, n° facture, préparé par, **nombre de palettes**, lignes article (code cable + n° ordre + quantité attendue).
2. **Scan des colis** : scanner (caméra) ou saisie manuelle (code cable, quantité, n° ordre, palette).
   - Le code scanné met à jour la quantité pointée de l'article correspondant.
3. **Réconciliation** : tableau article vs attendu vs scanné → statut OK / Partiel / Manquant / Surplus.
4. **Éditeur de colisage** : par article, lignes (quantité/colis, nb colis, palette) avec ajout de ligne vierge et validation (tous les champs > 0).

### P1 — Organisation
5. **Palettes** : sélecteur de palette active (par défaut « Toutes »), assignation par scan/colis.
6. **Regroupement** : Sans / Par statut / Par catégorie / Par article / **Par palette**.
7. **Filtres** : recherche (article, palette, n° ordre) + filtres statut + filtres enregistrés (localStorage).

### P2 — Sorties & robustesse
8. **Synchro** : envoi/réception vers serveur (`serverUrl`), indicateur connecté.
9. **Export / Impression** : impression par palette (html2canvas → PDF/PNG).
10. **Historique** : consultation des sessions clôturées.

## 4. Layouts par écran (mobile)

### A. Liste des sessions (`SessionList`)
- En-tête : logo + titre + bouton « + Nouvelle session ».
- Carte par session : client, date, n° facture, **Nb Palettes**, statut (ouverte/clôturée), actions (Ouvrir / Modifier / Clôturer / Réouvrir / Supprimer).
- FAB (bouton flottant) en bas à droite pour nouvelle session.

### B. Détail session / Réconciliation (`ReconciliationTable` + `BarcodeScanner`)
Layout vertical scroll :
1. Barre supérieure : sélecteur **Palette active**, bouton « Clôturer ».
2. Bandeau stats : Total attendu / Scanné / Écart / Erreurs.
3. Zone **Scan** : bouton « Scanner » (ouvre caméra Capacitor) + bouton « Saisie manuelle ».
4. Barre de filtres (wrap) : Statut (menu), Recherche, Regroupement, Enregistrer filtre.
5. Liste groupée selon le regroupement :
   - Groupe = en-tête (ex. « PAL-001 ») + sous-total.
   - Ligne article : code cable, n° ordre, attendu, scanné, écart, statut coloré, icône corbeille.
   - Tap sur ligne → ouvre **Éditeur de colisage**.
6. Pied : totaux généraux.

### C. Éditeur de colisage (`ColisEditor`)
- Modal plein écran. En-tête : code cable + n° ordre.
- Tableau de lignes : Qté/colis, Nb colis, Palette. Valeur « - » si scan absent.
- Bouton « + Ajouter une ligne » (ligne vierge 0/0).
- Validation à la sauvegarde : toute ligne doit avoir qté/colis > 0 et nb colis > 0.
- Boutons : Annuler / Enregistrer.

### D. Saisie manuelle (`ManualAddModal`)
- Champs : code cable, quantité, n° ordre, palette (pré-remplie avec palette active si définie).
- Bouton « Ajouter ».

### E. Impression par palette (`colisDetailForPalette`)
- Vue imprimable : liste des colis d'une palette (code, ordre, quantité).
- Bouton « Imprimer / PDF » via html2canvas.

## 5. Navigation
- Bottom tab bar (mobile) : **Sessions** | **Scan** | **Historique**.
- Sessions → tap carte → Détail (réconciliation + scan).
- Détail → tap ligne → Colisage (modal).

## 6. Composants réutilisables (à conserver)
`ReconciliationTable`, `BarcodeScanner`, `SessionList`, `SessionFormWindow`, `ManualAddModal`,
`ColisEditor`, `HistoryModal`. Constantes : `ALL_PALETTES = 'TOUTES'`.

## 7. Points d'attention APK
- Caméra : permission + plugin Capacitor Camera pour remplacer le scan web.
- Tailles tactiles : minimum 44px, pas de `:hover` seul.
- Orientation : portrait prioritaire.
- Hors-ligne : tout doit fonctionner sans réseau (localStorage), sync en arrière-plan.
- Icône & nom : « Pointage Pro », couleurs indigo (#4f46e5).
