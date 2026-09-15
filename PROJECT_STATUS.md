# État du Projet — Pointage Pro

**Date :** 2026-09-14  
**Version :** 2.0.0 (Post-refactoring)  
**Branche :** main  
**Commit :** latest

---

## 📊 Vue d'Ensemble

Application React/TypeScript (Vite) de gestion de livraisons avec scan codes-barres, colisage, rapports PDF/Excel, synchronisation temps réel (SSE) et build APK Android via Capacitor.

---

## ✅ Fonctionnalités Implémentées

### Authentification & Routage
- [x] **Auth unifiée** via `AuthContext` + `AuthGuard` (React Router)
- [x] Page login `/login` (publique) → redirection vers `/app` après auth
- [x] Sessions persistées dans localStorage
- [x] Double `BrowserRouter` supprimé (fix APK crash)

### Gestion Sessions & Scan
- [x] CRUD sessions livraison (créer, ouvrir, clôturer, rouvrir, supprimer)
- [x] Scan codes-barres : douchette (input) + caméra
- [x] **Caméra web** : fallback `html5-qrcode` via `CameraScanner` modal
- [x] **Caméra APK** : MLKit Barcode Scanner (Capacitor)
- [x] Rapprochement facture/scans avec statuts (OK, Partial, Manquant, Excédent)
- [x] Historique scans avec suppression
- [x] Ajout manuel articles (code, quantité, n° ordre, palette)

### Entités (Articles, Clients, Expéditeurs)
- [x] CRUD complet (créer, modifier, supprimer)
- [x] Import Excel (articles, clients, expéditeurs)
- [x] Export Excel (rapprochement, factures)
- [x] Gestion palettes (création, sélection, impression)

### Rapports & Impression
- [x] **PDF Liste de Colisage** — groupement par article (cableCode + orderNumber)
  - `nbColis` = nombre étiquettes scannées
  - `qtyPerColis` = quantité par étiquette
  - **`totalQty = nbColis × qtyPerColis`** ✅ corrigé
  - Poids total = weight × totalQty
  - Totaux corrects (Σ nbColis, Σ totalQty, Σ poids)
- [x] Export Excel rapprochement
- [x] Impression via Capacitor Printer (APK) / window.print (web)

### Paramètres (SettingsPage)
- [x] Configuration serveur (IP/URL, test connexion, auto-détection)
- [x] Synchronisation temps réel (SSE) on/off
- [x] **Gestion utilisateurs complète** (admin only) :
  - Création comptes (username, password, displayName, rôle)
  - **Suppression** (protection dernier admin / auto-suppression)
  - **Changement mot de passe** inline
  - **Changement rôle** (admin ↔ user) inline
  - **Tableau des droits** par rôle (admin vs user) avec icônes visuelles
- [x] Nom entreprise
- [x] Zone danger (déconnexion)

### Synchronisation (Offline-First)
- [x] Push queue (IndexedDB) + flush automatique
- [x] Pull complet depuis serveur (POST `/api/sync/pull`)
- [x] SSE temps réel (notifications push serveur)
- [x] Conflits : merge local-first, suppressions propagées
- [x] Auto-détection IP serveur (réseau local)
- [x] Healthcheck connexion

### Docker (Production)
- [x] **Frontend** : Nginx + Vite build multi-stage + healthcheck
- [x] **Backend** : Node.js/Express + multi-stage (non-root user)
- [x] **Database** : PostgreSQL 16 + init SQL + healthcheck
- [x] **Backup** : pg_dump cron (intervalle configurable, rétention)
- [x] docker-compose.yml orchestration complète

### Capacitor / APK Android
- [x] `androidScheme: 'https'` → assets locaux `dist/` embarqués
- [x] Plugins : MLKit Barcode, Haptics, Capacitor Printer
- [x] Build release APK signé (26.8 MB)
- [x] Permissions : caméra, vibration, impression

---

## 🔧 Corrections Récentes (Sept 2026)

| # | Problème | Fichier | Statut |
|---|----------|---------|--------|
| 1 | Double BrowserRouter (crash APK) | `Router.tsx` | ✅ |
| 2 | Login pas affiché au démarrage APK | `Router.tsx`, `index.tsx` | ✅ |
| 3 | `capacitor.config.ts` mauvais scheme | `capacitor.config.ts` | ✅ |
| 4 | `SyncContext` type `_setApplyRemoteState` manquant | `SyncContext.tsx` | ✅ |
| 5 | `ScanPage` sessions vides | `ScanPage.tsx` | ✅ |
| 6 | Caméra web non fonctionnelle | `BarcodeScanner.tsx`, `CameraScanner.tsx` | ✅ |
| 7 | Paramètres utilisateurs incomplets | `SettingsPage.tsx`, `auth.ts`, `permissions.ts` | ✅ |
| 8 | Calculs PDF colisage erronés | `App.tsx`, `colis.ts` | ✅ |

---

## 🏗 Architecture Technique

```
src/
├── App.tsx                 # Composant principal (session + scan + PDF)
├── index.tsx               # Entry point → BrowserRouter + AuthProvider + SyncProvider
├── services/
│   ├── Router.tsx          # Routes + AuthGuard + lazy loading pages
│   ├── AuthContext.tsx     # Auth state (login, logout, user)
│   ├── SyncContext.tsx     # Sync state (push/pull/SSE)
│   ├── auth.ts             # User CRUD + hash pwd (djb2)
│   ├── permissions.ts      # Matrice droits (admin/user)
│   ├── colis.ts            # Groupement colisage (computeColisGroupsByPalette)
│   ├── sync.ts             # API sync + queue IndexedDB
│   └── ... (articles, clients, expediteurs, deliverySessions)
├── components/
│   ├── LoginPage.tsx       # Page login (routeur)
│   ├── ScanPage.tsx        # Liste sessions scan (charge loadSessions)
│   ├── SessionDetailPage.tsx # Détail session + scan + PDF
│   ├── SettingsPage.tsx    # Paramètres complets (users + permissions)
│   ├── BarcodeScanner.tsx  # Input + bouton caméra (détecte native/web)
│   ├── CameraScanner.tsx   # MLKit (native) + html5-qrcode (web)
│   └── ... (SessionList, ReconciliationTable, Modals, etc.)
└── types.ts                # Types TypeScript partagés
```

---

## 🐳 Docker — Services

| Service | Image | Port | Healthcheck |
|---------|-------|------|-------------|
| `pointagepro-db` | postgres:16-alpine | 5432 | `pg_isready` |
| `pointagepro-backend` | node:20-alpine (multi-stage) | 3025 | Process |
| `pointagepro-frontend` | nginx:alpine | 8080 | `wget localhost:8080` |
| `pointagepro-backup` | postgres:16-alpine | - | `pg_isready` |

**Commandes utiles :**
```bash
docker-compose build --no-cache    # Rebuild all
docker-compose up -d               # Start detached
docker-compose logs -f             # Logs temps réel
docker-compose ps                  # Status
```

---

## 📱 Build APK

```bash
npm run build              # Build web assets → dist/
npx cap sync android       # Copie dist/ → android/assets
cd android
./gradlew assembleRelease  # APK signé
```

**Sortie :** `android/app/build/outputs/apk/release/app-release.apk` (~27 MB)

**Prérequis :** JDK 21 (`JAVA_HOME`), Android SDK, Capacitor CLI

---

## 🌐 URLs & Accès

| Environnement | URL |
|---------------|-----|
| Frontend (Docker) | http://localhost:8080 |
| Backend API (Docker) | http://localhost:3025 |
| Frontend (Dev) | `npm run dev` → http://localhost:5173 |
| Backend (Dev) | `node server.cjs` → http://localhost:3025 |

**Comptes par défaut :** `admin` / `admin` (créé au premier lancement)

---

## 📁 Fichiers de Config Principaux

| Fichier | Description |
|---------|-------------|
| `capacitor.config.ts` | Config Capacitor (androidScheme: https) |
| `vite.config.ts` | Config Vite (plugins, alias, server) |
| `tailwind.config.js` | Config Tailwind CSS |
| `tsconfig.json` | Config TypeScript |
| `docker-compose.yml` | Orchestration 4 services |
| `backend/Dockerfile` | Backend multi-stage |
| `frontend/Dockerfile` | Frontend build + Nginx |
| `frontend/nginx.conf` | Nginx SPA + gzip + cache + security headers |
| `backup/Dockerfile` | Backup pg_dump cron |
| `db-init.sql` | Schema DB initial |

---

## ⚠️ Points d'Attention / TODO

- [ ] Tests unitaires (Vitest/Jest) — actuellement aucun
- [ ] CI/CD (GitHub Actions) — pas configuré
- [ ] Monitoring/logs centralisés (Loki, Prometheus)
- [ ] Migrations DB versionnées (actuellement `db-init.sql` unique)
- [ ] PWA manifest / Service Worker pour offline web complet
- [ ] Internationalisation (i18n) — actuellement FR uniquement

---

## 📝 Notes de Développement

### Commandes Fréquentes
```bash
# Dev
npm run dev                    # Frontend dev server
node server.cjs               # Backend dev

# Build
npm run build                 # Production build → dist/
npx cap sync                  # Sync Capacitor
cd android && ./gradlew assembleRelease

# Docker
docker-compose build --no-cache
docker-compose up -d
docker-compose logs -f frontend

# DB
docker exec -it pointagepro-db psql -U pointagepro -d pointagepro_db
```

### Structure Base de Données (PostgreSQL)
- `users` — comptes (id, username, display_name, role, password_hash)
- `sessions` — livraisons (id, client, date, invoice_number, closed, ...)
- `invoice_items` — lignes facture attendues
- `scanned_items` — scans effectués
- `colis` — groupement manuel par palette
- `articles`, `clients`, `expediteurs` — référentiels
- `sync_queue` — push queue (IndexedDB côté client, table côté serveur)

---

*Document généré automatiquement — mettre à jour après chaque release majeure.*