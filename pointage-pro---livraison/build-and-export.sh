#!/bin/bash
# PointagePro - Build & Export Docker Images pour déploiement serveur
# Usage: ./build-and-export.sh [version]

set -e

VERSION="${1:-$(date +%Y%m%d-%H%M)}"
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
DEPLOY_DIR="$PROJECT_DIR/deploy-package"
EXPORT_DIR="$PROJECT_DIR/docker-export-$VERSION"

echo "========================================"
echo "PointagePro Docker Export v$VERSION"
echo "========================================"

# 1. Build images
echo "[1/5] Building Docker images..."
cd "$PROJECT_DIR"
docker compose -f deploy-package/docker-compose.yml build --no-cache

# 2. Tag images avec version
echo "[2/5] Tagging images..."
docker tag pointagepro-backend:latest pointagepro-backend:$VERSION
docker tag pointagepro-frontend:latest pointagepro-frontend:$VERSION
docker tag pointagepro-db:latest pointagepro-db:$VERSION
docker tag pointagepro-backup:latest pointagepro-backup:$VERSION

# 3. Export images as tar
echo "[3/5] Exporting images to tar..."
mkdir -p "$EXPORT_DIR"
docker save pointagepro-backend:$VERSION | gzip > "$EXPORT_DIR/pointagepro-backend-$VERSION.tar.gz"
docker save pointagepro-frontend:$VERSION | gzip > "$EXPORT_DIR/pointagepro-frontend-$VERSION.tar.gz"
docker save postgres:16-alpine | gzip > "$EXPORT_DIR/postgres-16-alpine.tar.gz"
docker save pointagepro-backup:$VERSION | gzip > "$EXPORT_DIR/pointagepro-backup-$VERSION.tar.gz"

# 4. Copy deployment files
echo "[4/5] Copying deployment files..."
cp deploy-package/docker-compose.yml "$EXPORT_DIR/"
cp deploy-package/.env.example "$EXPORT_DIR/.env.example"
cp deploy-package/.dockerignore "$EXPORT_DIR/"
cp -r deploy-package/backend "$EXPORT_DIR/"
cp -r deploy-package/frontend "$EXPORT_DIR/"
cp -r deploy-package/backup "$EXPORT_DIR/"
cp -r deploy-package/db "$EXPORT_DIR/"

# 5. Create deploy script for target server
echo "[5/5] Creating deploy script..."
cat > "$EXPORT_DIR/deploy.sh" << 'DEPLOY_EOF'
#!/bin/bash
# PointagePro - Deploy on Target Server
# Usage: ./deploy.sh [version]

set -e

VERSION="${1:-latest}"
EXPORT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "========================================"
echo "PointagePro Deploy v$VERSION"
echo "========================================"

# Load images
echo "[1/4] Loading Docker images..."
docker load < "$EXPORT_DIR/pointagepro-backend-$VERSION.tar.gz"
docker load < "$EXPORT_DIR/pointagepro-frontend-$VERSION.tar.gz"
docker load < "$EXPORT_DIR/postgres-16-alpine.tar.gz"
docker load < "$EXPORT_DIR/pointagepro-backup-$VERSION.tar.gz"

# Setup environment
echo "[2/4] Setting up environment..."
if [ ! -f .env ]; then
    cp .env.example .env
    echo "⚠️  .env créé depuis .env.example — MODIFIEZ LES MOTS DE PASSE !"
    echo "   nano .env"
    exit 1
fi

# Create volumes
echo "[3/4] Creating Docker volumes..."
docker volume create pointagepro-pgdata 2>/dev/null || true
docker volume create pointagepro-backups 2>/dev/null || true

# Deploy
echo "[4/4] Starting services..."
docker compose -f docker-compose.yml up -d

echo ""
echo "✅ Déploiement terminé !"
echo "   Frontend: http://$(hostname -I | awk '{print $1}'):8080"
echo "   Backend API: http://$(hostname -I | awk '{print $1}'):3025"
echo "   Health: curl http://localhost:3025/api/health"
echo ""
echo "Logs: docker compose logs -f"
DEPLOY_EOF

chmod +x "$EXPORT_DIR/deploy.sh"

# Create README
cat > "$EXPORT_DIR/README-DEPLOY.md" << 'README_EOF'
# PointagePro - Déploiement Serveur

## Contenu du package
- `docker-compose.yml` — Stack complète (DB + Backend + Frontend + Backup)
- `docker-export-*.tar.gz` — Images Docker pré-buildées
- `deploy.sh` — Script de déploiement automatisé
- `.env.example` — Template configuration
- `backend/`, `frontend/`, `backup/`, `db/` — Dockerfiles & configs

## Prérequis Serveur Cible
- Docker 24+ & Docker Compose 2+
- 2 GB RAM minimum (4 GB recommandé)
- 10 GB espace disque
- Ports 8080 (frontend) et 3025 (backend) ouverts

## Déploiement Rapide

```bash
# 1. Extraire le package
tar -xzf pointagepro-deploy-*.tar.gz
cd pointagepro-deploy-*

# 2. Configurer l'environnement
cp .env.example .env
nano .env  # ⚠️ CHANGER PGPASSWORD minimum !

# 3. Déployer
./deploy.sh
```

## Variables .env Obligatoires

| Variable | Description | Exemple |
|---|---|---|
| `PGUSER` | User PostgreSQL | `pointagepro` |
| `PGPASSWORD` | **Mot de passe fort** | `XyZ987!@#secret` |
| `PGDATABASE` | Nom base | `pointagepro_db` |
| `FRONTEND_PORT` | Port exposé | `8080` |
| `BACKUP_INTERVAL` | Minutes entre backups | `1440` (quotidien) |
| `BACKUP_KEEP` | Nb backups conservés | `7` |

## Vérification Post-Déploiement

```bash
# Health checks
curl http://localhost:3025/api/health
curl http://localhost:8080/api/health

# SSE temps réel
curl -N http://localhost:3025/api/events

# Logs
docker compose logs -f backend
docker compose logs -f frontend
```

## Architecture Réseau

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Navigateur │────▶│  Frontend   │────▶│  Backend    │
│  (port 8080)│     │  (nginx)    │     │  (3025)     │
└─────────────┘     └─────────────┘     └──────┬──────┘
                                               │
                                        ┌──────▼──────┐
                                        │  PostgreSQL │
                                        │  (5432)     │
                                        └─────────────┘
```

## Maintenance

```bash
# Arrêt propre
docker compose down

# Redémarrage
docker compose up -d

# Backup manuel
docker exec pointagepro-backup /usr/local/bin/backup.sh

# Mise à jour (nouvelle version)
./deploy.sh v20261015-1430
```

## Support
- Logs backend : `docker compose logs backend`
- Base de données : `docker exec -it pointagepro-db psql -U pointagepro -d pointagepro_db`
- Backup volumes : `docker volume ls | grep pointagepro`
README_EOF

# Package final
echo ""
echo "========================================"
echo "Creating final package..."
cd "$PROJECT_DIR"
tar -czf "pointagepro-deploy-$VERSION.tar.gz" -C "$PROJECT_DIR" "docker-export-$VERSION"

echo ""
echo "✅ EXPORT TERMINÉ"
echo "========================================"
echo "Package: $PROJECT_DIR/pointagepro-deploy-$VERSION.tar.gz"
echo "Contenu: $EXPORT_DIR/"
echo ""
echo "Pour déployer sur serveur cible:"
echo "  1. scp pointagepro-deploy-$VERSION.tar.gz user@server:/tmp/"
echo "  2. ssh user@server 'cd /tmp && tar -xzf pointagepro-deploy-$VERSION.tar.gz && cd docker-export-$VERSION && ./deploy.sh'"
echo "========================================"