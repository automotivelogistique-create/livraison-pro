# Ã‰tat du Projet â€” Pointage Pro

**Date :** 2026-09-14  
**Version :** 2.0.0 (Post-refactoring)  
**Branche :** main  
**Commit :** latest

---

## ðŸ“Š Vue d'Ensemble

Application React/TypeScript (Vite) de gestion de livraisons avec scan codes-barres, colisage, rapports PDF/Excel, synchronisation temps rÃ©el (SSE) et build APK Android via Capacitor.

---

## âœ… FonctionnalitÃ©s ImplÃ©mentÃ©es

### Authentification & Routage
- [x] **Auth unifiÃ©e** via `AuthContext` + `AuthGuard` (React Router)
- [x] Page login `/login` (publique) â†’ redirection vers `/app` aprÃ¨s auth
- [x] Sessions persistÃ©es dans localStorage
- [x] Double `BrowserRouter` supprimÃ© (fix APK crash)

### Gestion Sessions & Scan
- [x] CRUD sessions livraison (crÃ©er, ouvrir, clÃ´turer, rouvrir, supprimer)
- [x] Scan codes-barres : douchette (input) + camÃ©ra
- [x] **CamÃ©ra web** : fallback `html5-qrcode` via `CameraScanner` modal
- [x] **CamÃ©ra APK** : MLKit Barcode Scanner (Capacitor)
- [x] Rapprochement facture/scans avec statuts (OK, Partial, Manquant, ExcÃ©dent)
- [x] Historique scans avec suppression
- [x] Ajout manuel articles (code, quantitÃ©, nÂ° ordre, palette)

### EntitÃ©s (Articles, Clients, ExpÃ©diteurs)
- [x] CRUD complet (crÃ©er, modifier, supprimer)
- [x] Import Excel (articles, clients, expÃ©diteurs)
- [x] Export Excel (rapprochement, factures)
- [x] Gestion palettes (crÃ©ation, sÃ©lection, impression)

### Rapports & Impression
- [x] **PDF Liste de Colisage** â€” groupement par article (cableCode + orderNumber)
  - `nbColis` = nombre Ã©tiquettes scannÃ©es
  - `qtyPerColis` = quantitÃ© par Ã©tiquette
  - **`totalQty = nbColis Ã— qtyPerColis`** âœ… corrigÃ©
  - Poids total = weight Ã— totalQty
  - Totaux corrects (Î£ nbColis, Î£ totalQty, Î£ poids)
- [x] Export Excel rapprochement
- [x] Impression via Capacitor Printer (APK) / window.print (web)

### ParamÃ¨tres (SettingsPage)
- [x] Configuration serveur (IP/URL, test connexion, auto-dÃ©tection)
- [x] Synchronisation temps rÃ©el (SSE) on/off
- [x] **Gestion utilisateurs complÃ¨te** (admin only) :
  - CrÃ©ation comptes (username, password, displayName, rÃ´le)
  - **Suppression** (protection dernier admin / auto-suppression)
  - **Changement mot de passe** inline
  - **Changement rÃ´le** (admin â†” user) inline
  - **Tableau des droits** par rÃ´le (admin vs user) avec icÃ´nes visuelles
- [x] Nom entreprise
- [x] Zone danger (dÃ©connexion)

### Synchronisation (Offline-First)
- [x] **Push queue** (`localStorage` + `flushNow`) + flush automatique + file d'attente persistante**
- [x] **Pull complet** depuis serveur via `GET /api/sync`**
- [x] SSE temps rÃ©el (notifications push serveur) + exponential backoff reconnexion
- [x] Conflits : merge non-destructive (ajout + update par ID, jamais de purge locale), suppressions propagÃ©es via SSE `* -deleted`
- [x] **Auto-dÃ©tection IP serveur (rÃ©seau local)** â€” WebRTC trick + scan de sous-rÃ©seau local
- [x] Healthcheck connexion
- [x] Pull garanti au lancement APK (mÃªme si sync dÃ©sactivÃ©e)

### Docker (Production)
- [x] **Frontend** : Nginx + Vite build multi-stage + healthcheck
- [x] **Backend** : Node.js/Express + multi-stage (non-root user)
- [x] **Database** : PostgreSQL 16 + init SQL + healthcheck
- [x] **Backup** : pg_dump cron (intervalle configurable, rÃ©tention)
- [x] docker-compose.yml orchestration complÃ¨te

### Capacitor / APK Android
- [x] `androidScheme: 'http'` + `allowMixedContent: true` + `webDir: 'dist'` (HTTP vers serveur local)
- [x] Plugins : MLKit Barcode, Haptics, Capacitor Printer
- [x] Build release APK signÃ© (26.8 MB)
- [x] Permissions : camÃ©ra, vibration, impression

---

## ðŸ”§ Corrections RÃ©centes (Sept 2026)

| # | ProblÃ¨me | Fichier | Statut |
|---|----------|---------|--------|
| 1 | Double BrowserRouter (crash APK) | `Router.tsx` | âœ… |
| 2 | Login pas affichÃ© au dÃ©marrage APK | `Router.tsx`, `index.tsx` | âœ… |
| 3 | `capacitor.config.ts` mauvais scheme | `capacitor.config.ts` | âœ… |
| 4 | `SyncContext` type `_setApplyRemoteState` manquant | `SyncContext.tsx` | âœ… |
| 5 | `ScanPage` sessions vides | `ScanPage.tsx` | âœ… |
| 6 | CamÃ©ra web non fonctionnelle | `BarcodeScanner.tsx`, `CameraScanner.tsx` | âœ… |
| 7 | ParamÃ¨tres utilisateurs incomplets | `SettingsPage.tsx`, `auth.ts`, `permissions.ts` | âœ… |
| 8 | Calculs PDF colisage erronÃ©s | `App.tsx`, `colis.ts` | âœ… |

---

## ðŸ— Architecture Technique

```
src/
â”œâ”€â”€ App.tsx                 # Composant principal legacy (monolithe) â€” route /app
â”œâ”€â”€ index.tsx               # Entry point â†’ HashRouter + AuthProvider + SyncProvider + AppRoutes
â”œâ”€â”€ services/
â”‚   â”œâ”€â”€ Router.tsx          # Routes + AuthGuard + lazy loading pages
â”‚   â”œâ”€â”€ AuthContext.tsx     # Auth state (login, logout, user)
â”‚   â”œâ”€â”€ SyncContext.tsx     # Sync state â€” Single Source of Truth (push/pull/SSE)
â”‚   â”œâ”€â”€ auth.ts             # User CRUD + hash pwd (djb2)
â”‚   â”œâ”€â”€ permissions.ts      # Matrice droits (admin/user)
â”‚   â”œâ”€â”€ colis.ts            # Groupement colisage (computeColisGroupsByPalette)
â”‚   â”œâ”€â”€ sync.ts             # API sync + queue localStorage + SSE + auto-dÃ©tection
â”‚   â””â”€â”€ utils/
â”‚       â”œâ”€â”€ merge.ts        # Fusion non-destructive (mergeById, mergeSessionData)
â”‚       â””â”€â”€ debounce.ts     # Debounce SSE 500ms
â”œâ”€â”€ components/
â”‚   â”œâ”€â”€ LoginPage.tsx       # Page login (routeur)
â”‚   â”œâ”€â”€ ScanPage.tsx        # Page scan (routeur) â€” stub en cours de dÃ©veloppement
â”‚   â”œâ”€â”€ SessionDetailPage.tsx # DÃ©tail session + scan + PDF (routeur)
â”‚   â”œâ”€â”€ SettingsPage.tsx    # ParamÃ¨tres complets (users + permissions) â€” routeur
â”‚   â”œâ”€â”€ SessionsPage.tsx    # Liste sessions (routeur, utilise SettingsWindow legacy)
â”‚   â”œâ”€â”€ AppLayout.tsx       # Header commun (settings bouton admin-only)
â”‚   â”œâ”€â”€ BarcodeScanner.tsx  # Input + bouton camÃ©ra (dÃ©tecte native/web)
â”‚   â”œâ”€â”€ CameraScanner.tsx   # MLKit (native) + html5-qrcode (web)
â”‚   â””â”€â”€ ... (SessionList, ReconciliationTable, Modals, etc.)
â””â”€â”€ types.ts                # Types TypeScript partagÃ©s
```

---

## ðŸ³ Docker â€” Services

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
docker-compose logs -f             # Logs temps rÃ©el
docker-compose ps                  # Status
```

---

## ðŸ“± Build APK

```bash
npm run build              # Build web assets â†’ dist/
npx cap sync android       # Copie dist/ â†’ android/assets
cd android
./gradlew assembleRelease  # APK signÃ©
```

**Sortie :** `android/app/build/outputs/apk/release/app-release.apk` (~27 MB)

**PrÃ©requis :** JDK 21 (`JAVA_HOME`), Android SDK, Capacitor CLI

---

## ðŸŒ URLs & AccÃ¨s

| Environnement | URL |
|---------------|-----|
| Frontend (Docker) | http://localhost:8080 |
| Backend API (Docker) | http://localhost:3025 |
| Frontend (Dev) | `npm run dev` â†’ http://localhost:5173 |
| Backend (Dev) | `node server.cjs` â†’ http://localhost:3025 |

**Comptes par dÃ©faut :** `admin` / `admin` (crÃ©Ã© au premier lancement)

---

## ðŸ“ Fichiers de Config Principaux

| Fichier | Description |
|---------|-------------|
| `capacitor.config.ts` |capacitor.config.ts  | Config Capacitor (androidScheme: http) |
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

## âš ï¸ Points d'Attention / TODO

- [ ] Tests unitaires (Vitest/Jest) â€” actuellement aucun
- [ ] CI/CD (GitHub Actions) â€” pas configurÃ©
- [ ] Monitoring/logs centralisÃ©s (Loki, Prometheus)
- [ ] Migrations DB versionnÃ©es (actuellement `db-init.sql` unique)
- [ ] PWA manifest / Service Worker pour offline web complet
- [ ] Internationalisation (i18n) â€” actuellement FR uniquement
- [ ] Authentification serveur (auth absence sur `/api/sync` et `/api/events` â€” voir commentaires dans `server.cjs`)
- [ ] Transition complÃ¨te de `App.tsx` (monolithe) vers l'architecture Router-based

---

## ðŸ“ Notes de DÃ©veloppement

### Commandes FrÃ©quentes
```bash
# Dev
npm run dev                    # Frontend dev server
node server.cjs               # Backend dev

# Build
npm run build                 # Production build â†’ dist/
npx cap sync                  # Sync Capacitor
cd android && ./gradlew assembleRelease

# Docker
docker-compose build --no-cache
docker-compose up -d
docker-compose logs -f frontend

# DB
docker exec -it pointagepro-db psql -U pointagepro -d pointagepro_db
```

### Structure Base de DonnÃ©es (PostgreSQL)
- `users` â€” comptes (id, username, display_name, role, password_hash)
- `sessions` â€” livraisons (id, client, date, invoice_number, closed, ...)
- `invoice_items` â€” lignes facture attendues
- `scanned_items` â€” scans effectuÃ©s
- `colis` â€” groupement manuel par palette
- `articles`, `clients`, `expediteurs` â€” rÃ©fÃ©rentiels
- `sync_entities` â€” entitÃ©s unifiÃ©es (id, entity_type, data JSONB, updated_at) pour articles/clients/expÃ©diteurs/sessions

---

*Document gÃ©nÃ©rÃ© automatiquement â€” mettre Ã  jour aprÃ¨s chaque release majeure.*
