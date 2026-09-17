# Plan d'implémentation (mis a jour) — Correction Ecran Blanc & Sync Temps Reel

## ETAT ACTUEL DU PROJET

### Corrections deja appliquees ( VALIDEES ):
1. androidScheme: 'http' dans capacitor.config.ts
2. HashRouter au lieu de BrowserRouter dans index.tsx
3. SessionDetailPage utilise useSync()
4. ScanPage utilise useSync()
5. Appel fetch() casse vers /api/sessions/:id/scan supprime
6. clientIdRef initialise de maniere synchrone
7. Server updatedAt persistance corrigee
8. Docker rebuilde — tous les conteneurs healthy
9. Docker .dockerignore fixe

### Corrections NON-appliquees:
1. vite.config.ts — base: './' manquant (cause white screen)
2. ErrorBoundary amelioration
3. handleUpdateColis ? sync.updateSession() non appele
4. handleDeleteRow ? purge colisMap non faite
5. handleAssignPalette ? colisMap non mis a jour

## PLANNING DE CORRECTION

### Phase 1 — Corrections criticues (white screen)
| # | Tache | Priorite | Statut |
|---|------|----------|--------|
| 1 | Ajouter base: ./ dans vite.config.ts | CRITIQUE | A faire |
| 2 | Ameliorer ErrorBoundary (message + boutons) | HAUTE | A faire |
| 3 | Rebuild APK + test | CRITIQUE | A faire |

### Phase 2 — Corrections synchronisation
| # | Tache | Priorite | Statut |
|---|------|----------|--------|
| 4 | handleUpdateColis ? appeler sync.updateSession() | HAUTE | A faire |
| 5 | handleDeleteRow ? purge complete (scans + colisMap + prunes) | HAUTE | A faire |
| 6 | handleAssignPalette ? mettre a jour colisMap | MOYENNE | A faire |
| 7 | Renforcer try/catch dans sync.ts getLocalChannel() | BASSE | Partiel |

### Phase 3 — Verifications & tests
| # | Tache | Priorite | Statut |
|---|------|----------|--------|
| 8 | npx vite build | CRITIQUE | OK |
| 9 | npx cap sync android | CRITIQUE | OK |
| 10 | gradlew assembleDebug | CRITIQUE | OK |
| 11 | Test multi-onglets sync (SSE + BroadcastChannel) | HAUTE | A faire |
| 12 | Test scan ? sync temps reel | HAUTE | A faire |
