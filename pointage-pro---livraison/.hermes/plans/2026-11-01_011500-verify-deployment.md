# Plan: Vérification du déploiement des corrections

## Goal
Vérifier que les corrections de synchronisation multi-PC sont bien déployées et fonctionnelles sur l'environnement Docker.

## Current Context / Assumptions
- Corrections récentes appliquées dans `App.tsx` : unification pull initial + SSE dans un seul `useEffect`
- Docker stack reconstruit : `pointage-pro---livraison-frontend:latest` (a7079a3550ed), backend healthy
- PostgreSQL confirme 9 sessions dont F26-051
- Tests locaux passent (curl API, health check, frontend accessible)

## Architecture / Proposed Approach
Validation en 3 niveaux :
1. **Infrastructure** : containers up, health checks OK
2. **API Backend** : `/api/sync` retourne 9 sessions, `/api/health` = postgres
3. **Frontend** : charge via nginx proxy (port 8080), localStorage nettoyé, SSE connecté

## Step-by-Step Tasks

### Task 1: Vérifier état containers Docker
**Commande** :
```bash
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | grep pointage
```
**Attendu** : 4 containers `Up` (frontend:8080, backend:3025 healthy, db:5432 healthy, backup)

### Task 2: Vérifier API backend (source de vérité)
**Commandes** :
```bash
# Health check
curl -s http://localhost:3025/api/health
# Attendu: {"ok":true,"db":"postgres","time":...}

# Sessions via backend direct
curl -s http://localhost:3025/api/sync | jq '.sessions.length'
# Attendu: 9

# F26-051 présent
curl -s http://localhost:3025/api/sync | jq '.sessions[] | select(.invoiceNumber=="F26-051")'
# Attendu: objet session complet
```

### Task 3: Vérifier API via nginx proxy (frontend)
**Commandes** :
```bash
# Même chose via port 8080
curl -s http://localhost:8080/api/health
curl -s http://localhost:8080/api/sync | jq '.sessions.length'
# Attendu: 9 sessions identiques
```

### Task 4: Vérifier frontend accessible
**Commande** :
```bash
curl -s http://localhost:8080 | head -5
```
**Attendu** : HTML avec `<title>Pointage Pro - Livraison</title>`

### Task 5: Test navigateur - localStorage nettoyé
**Actions manuelles** (sur CHAQUE navigateur/PC) :
1. Ouvrir `http://<IP>:8080`
2. F12 → Console → Exécuter :
```js
// Vérifier URL serveur
console.log('Server URL:', localStorage.getItem('pointagepro_server_url'));
// Attendu: "" (vide = nginx proxy same-origin)

// Vérifier sessions en cache
const sessions = JSON.parse(localStorage.getItem('pointagepro_sessions_v1') || '[]');
console.log('Sessions cache:', sessions.length);
```
3. Recharger (F5) → Vérifier que la liste affiche 9 sessions

### Task 6: Test SSE temps réel
**Actions manuelles** :
1. Onglet Network → Filtrer "events" ou "api/events"
2. Vérifier connexion SSE : status 200, `retry: 3000`, heartbeats toutes les 15s
2. Créer session sur PC1 → Vérifier apparition sur PC2 sous 3s

### Task 7: Test multi-PC réel
**Scénario** :
1. PC1 : `http://<IP_SERVEUR>:8080` → note sessions
2. PC2 : `http://<IP_SERVEUR>:8080` → note sessions  
3. Les deux doivent afficher 9 sessions identiques
4. Créer session sur PC1 → apparaît sur PC2 (SSE)
4. Refresh beide → 10 sessions

## Tests / Validation

| Test | Commande | Résultat attendu |
|------|----------|------------------|
| Containers | `docker ps \| grep pointage` | 4 Up |
| Backend health | `curl localhost:3025/api/health` | `{"ok":true,"db":"postgres"}` |
| Sessions backend | `curl localhost:3025/api/sync \| jq '.sessions.length'` | `9` |
| Sessions nginx | `curl localhost:8080/api/sync \| jq '.sessions.length'` | `9` |
| F26-051 | `curl ... \| jq 'select(.invoiceNumber=="F26-051")'` | Objet présent |
| Frontend HTML | `curl localhost:8080 \| head -1` | `<!DOCTYPE html>` |
| localStorage URL | Console: `localStorage.getItem('pointagepro_server_url')` | `""` |
| SSE connecté | Network tab → `/api/events` | 200, retry:3000 |

## Risks, Tradeoffs, Open Questions

| Risque | Vérification |
|--------|--------------|
| Frontend cache navigateur ancien | Ctrl+Shift+R (hard refresh) ou mode incognito |
| localStorage pollué par anciens tests | `localStorage.clear()` puis reload |
| Nginx proxy mal configuré | Vérifier `/api/*` → backend:3025 dans logs nginx |
| SSE non connecté | Vérifier `syncEnabled=true` dans localStorage |

## Open Questions
1. L'APK mobile utilise-t-elle la même logique `getServerUrl()` ? (Oui - même code)
2. Faut-il forcer `localStorage.clear()` côté serveur via header ? (Non, auto-nettoyage dans `getServerUrl()`)
3. Le backup container affecte-t-il les écritures ? (Non, read-only pg_dump)

---
**Plan saved to**: `.hermes/plans/2026-11-01_011500-verify-deployment.md`