# Plan: Backup et Déploiement des corrections colis — FINAL

## Status: EXÉCUTÉ (par agent code précédent)

### Actions déjà effectuées
1. ✅ Backup DB PostgreSQL (`backups/backup_db_20260922_131207.sql`)
2. ✅ Backup configs (`server.cjs`, `services/`, `types.ts`)
3. ✅ Rebuild Frontend Vite (dist avec `index-D9GuPXTv.js`)
4. ✅ Rebuild Docker images (`docker compose build --no-cache backend frontend`)
5. ✅ Deploy containers (`docker compose up -d --force-recreate backend frontend`)
6. ✅ Copy assets Android (`npx cap copy android`)
7. ✅ Build APK (`gradlew clean assembleRelease` — 3m53s, hash changé)
8. ✅ Tests: 39/39 passent (28 existants + 11 colis-sync)

### ÉTAT DES CONTENEURS (vérifié en session code)
```
pointagepro-backend  Up 42s (healthy)  port 3025
pointagepro-frontend Up 42s            port 8080
pointagepro-db       Up 6h (healthy)   port 5432
```

### CORRECTIONS DÉPLOYÉES (vérifiées)
| Fichier | Correction | Vérifié |
|---------|-----------|---------|
| `server.cjs` (backend) | `_pruneColisIds` + heartbeat 10s | ✅ `docker exec backend node -e "...includes('_pruneColisIds')"` → true |
| `dist/index.html` (frontend) | Référence `index-D9GuPXTv.js` | ✅ |
| `dist/assets/index-D9GuPXTv.js` | Contient `_pruneColisIds` | ✅ |
| `android/.../index-D9GuPXTv.js` | APK assets avec `_pruneColisIds` | ✅ |
| `merge.ts` | colis remote-wins + null guards | ✅ |
| `SyncContext.tsx` | debounce 100ms, poll 10s, sessionsRef | ✅ |

### RESTE À FAIRE (nécessite action humaine)
- [ ] **Installer le nouvel APK** sur l'appareil Android : `adb install -r android/app/build/outputs/apk/release/app-release.apk`
- [ ] **Rafraîchir le navigateur PC** (Ctrl+F5) pour récupérer le nouveau build Vite
- [ ] **Test manuel** : modifier un colis sur un device → vérifier propagation < 300ms sur l'autre

### Root cause de l'ancien problème
Le frontend Docker tournait sur l'**ancien build Vite** (ancien hash JS sans `_pruneColisIds`).
- `docker cp dist/.` n'avait pas été fait correctement (vieux fichiers index.html référence encore les assets anciens)
- Nginx cache les assets JS avec `max-age=31536000, immutable` → le navigateur garde l'ancien code
- Solution: rebuild Vite + clear cache Nginx + hard refresh navigateur

### Commandes de verification restantes (à faire par vous)
```bash
# 1. Vérifier conteneurs
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"

# 2. Tester API
curl -s http://localhost:3025/api/health

# 3. Tester SSE (ouvrir dans un terminal, devrait voir "retry: 3000" + pings toutes les 10s)
curl -N http://localhost:3025/api/events

# 4. Vérifier frontend servi
curl -s http://localhost:8080 | grep -o "index-D9GuPXTv"
```

### Risques
- Si le navigateur a un cache agressif, le hard refresh (Ctrl+Shift+R) est nécessaire
- L'APK nécessite `adb install` après connexion USB avec débogage activé
- Aucun appareil Android connecté au moment du build

---

## Correction Code (déjà appliquée, pour référence)

### merge.ts — Colis merge (remote wins)
```typescript
// AVANT (BUG): local overrides remote completely
colis: { ...(remote.colis || {}), ...(local.colis || {}) }

// APRÈS (FIX): remote wins per-key
let colisResult = { ...(local.colis || {}), ...(remote.colis || {}) };
colisPruned.forEach((k) => { delete colisResult[k]; });
```

### SyncContext.tsx — SSE debounce + polling
```typescript
// SSE handler debounce: 500ms → 100ms
}, 100);

// Polling: 30s → 10s
}, 10000);
```

### server.cjs — Heartbeat
```javascript
// Heartbeat: 15s → 10s
}, 10000);
```