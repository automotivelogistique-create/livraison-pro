@echo off
REM PointagePro - Build & Export Docker Images pour déploiement serveur (Windows)
REM Usage: build-and-export.bat [version]

setlocal enabledelayedexpansion

set VERSION=%~1
if "%VERSION%"=="" (
    for /f "tokens=2 delims==" %%I in ('wmic os get localdatetime /value') do set DATETIME=%%I
    set VERSION=!DATETIME:~0,8!-!DATETIME:~8,4!
)

set PROJECT_DIR=%~dp0
set DEPLOY_DIR=%PROJECT_DIR%deploy-package\
set EXPORT_DIR=%PROJECT_DIR%docker-export-%VERSION%

echo ========================================
echo PointagePro Docker Export v%VERSION%
echo ========================================

REM 1. Build images
echo [1/5] Building Docker images...
cd /d "%PROJECT_DIR%"
docker compose -f deploy-package\docker-compose.yml build --no-cache

REM 2. Tag images avec version
echo [2/5] Tagging images...
docker tag pointagepro-backend:latest pointagepro-backend:%VERSION%
docker tag pointagepro-frontend:latest pointagepro-frontend:%VERSION%
docker tag pointagepro-db:latest pointagepro-db:%VERSION%
docker tag pointagepro-backup:latest pointagepro-backup:%VERSION%

REM 3. Export images as tar.gz
echo [3/5] Exporting images to tar.gz...
if not exist "%EXPORT_DIR%" mkdir "%EXPORT_DIR%"
docker save pointagepro-backend:%VERSION% | gzip > "%EXPORT_DIR%\pointagepro-backend-%VERSION%.tar.gz"
docker save pointagepro-frontend:%VERSION% | gzip > "%EXPORT_DIR%\pointagepro-frontend-%VERSION%.tar.gz"
docker save postgres:16-alpine | gzip > "%EXPORT_DIR%\postgres-16-alpine.tar.gz"
docker save pointagepro-backup:%VERSION% | gzip > "%EXPORT_DIR%\pointagepro-backup-%VERSION%.tar.gz"

REM 4. Copy deployment files
echo [4/5] Copying deployment files...
xcopy /Y /I "%DEPLOY_DIR%\docker-compose.yml" "%EXPORT_DIR%\" >nul
xcopy /Y /I "%DEPLOY_DIR%\.env.example" "%EXPORT_DIR%\" >nul
xcopy /Y /I "%DEPLOY_DIR%\.dockerignore" "%EXPORT_DIR%\" >nul
xcopy /E /Y /I "%DEPLOY_DIR%\backend" "%EXPORT_DIR%\backend\" >nul
xcopy /E /Y /I "%DEPLOY_DIR%\frontend" "%EXPORT_DIR%\frontend\" >nul
xcopy /E /Y /I "%DEPLOY_DIR%\backup" "%EXPORT_DIR%\backup\" >nul
xcopy /E /Y /I "%DEPLOY_DIR%\db" "%EXPORT_DIR%\db\" >nul

REM 5. Create deploy script for target server (Linux)
echo [5/5] Creating deploy script...
(
    echo #!/bin/bash
    echo # PointagePro - Deploy on Target Server
    echo # Usage: ./deploy.sh [version]
    echo.
    echo set -e
    echo.
    echo VERSION="${1:-%VERSION%}"
    echo EXPORT_DIR="$(cd "$(dirname "$0")" && pwd)"
    echo.
    echo echo "========================================"
    echo echo "PointagePro Deploy v$VERSION"
    echo echo "========================================"
    echo.
    echo echo "[1/4] Loading Docker images..."
    echo docker load ^< "%EXPORT_DIR%\pointagepro-backend-%VERSION%.tar.gz"
    echo docker load ^< "%EXPORT_DIR%\pointagepro-frontend-%VERSION%.tar.gz"
    echo docker load ^< "%EXPORT_DIR%\postgres-16-alpine.tar.gz"
    echo docker load ^< "%EXPORT_DIR%\pointagepro-backup-%VERSION%.tar.gz"
    echo.
    echo echo "[2/4] Setting up environment..."
    echo if [ ! -f .env ]; then
    echo     cp .env.example .env
    echo     echo "^^^^^^^^^^^  .env cree depuis .env.example -- MODIFIEZ LES MOTS DE PASSE !"
    echo     echo "   nano .env"
    echo     exit 1
    echo fi
    echo.
    echo echo "[3/4] Creating Docker volumes..."
    echo docker volume create pointagepro-pgdata 2^>^/dev^/null ^|^| true
    echo docker volume create pointagepro-backups 2^>^/dev^/null ^|^| true
    echo.
    echo echo "[4/4] Starting services..."
    echo docker compose -f docker-compose.yml up -d
    echo.
    echo echo ""
    echo echo "^^^^^^^^^^^  Deploiement termine !"
    echo echo "   Frontend: http://$(hostname -I | awk '{print $1}'):8080"
    echo echo "   Backend API: http://$(hostname -I | awk '{print $1}'):3025"
    echo echo "   Health: curl http://localhost:3025/api/health"
    echo echo ""
    echo echo "Logs: docker compose logs -f"
) > "%EXPORT_DIR%\deploy.sh"

REM Create README
(
    echo # PointagePro - Deploiement Serveur
    echo.
    echo ## Contenu du package
    echo - `docker-compose.yml` - Stack complete (DB + Backend + Frontend + Backup)
    echo - `docker-export-*.tar.gz` - Images Docker pre-built
    echo - `deploy.sh` - Script de deploiement automatise
    echo - `.env.example` - Template configuration
    echo - `backend/`, `frontend/`, `backup/`, `db/` - Dockerfiles & configs
    echo.
    echo ## Prerequis Serveur Cible
    echo - Docker 24+ & Docker Compose 2+
    echo - 2 GB RAM minimum (4 GB recommande)
    echo - 10 GB espace disque
    echo - Ports 8080 (frontend) et 3025 (backend) ouverts
    echo.
    echo ## Deploiement Rapide
    echo.
    echo ```bash
    echo # 1. Extraire le package
    echo tar -xzf pointagepro-deploy-*.tar.gz
    echo cd pointagepro-deploy-*
    echo.
    echo # 2. Configurer l'environnement
    echo cp .env.example .env
    echo nano .env  # ^^^^^^^^^^^ CHANGER PGPASSWORD minimum !
    echo.
    echo # 3. Deployer
    echo ./deploy.sh
    echo ```
    echo.
    echo ## Variables .env Obligatoires
    echo.
    echo | Variable | Description | Exemple |
    echo |---|---|---|
    echo | `PGUSER` | User PostgreSQL | `pointagepro` |
    echo | `PGPASSWORD` | **Mot de passe fort** | `XyZ987!@#secret` |
    echo | `PGDATABASE` | Nom base | `pointagepro_db` |
    echo | `FRONTEND_PORT` | Port expose | `8080` |
    echo | `BACKUP_INTERVAL` | Minutes entre backups | `1440` (quotidien) |
    echo | `BACKUP_KEEP` | Nb backups conserves | `7` |
    echo.
    echo ## Verification Post-Deploiement
    echo.
    echo ```bash
    echo # Health checks
    echo curl http://localhost:3025/api/health
    echo curl http://localhost:8080/api/health
    echo.
    echo # SSE temps reel
    echo curl -N http://localhost:3025/api/events
    echo.
    echo # Logs
    echo docker compose logs -f backend
    echo docker compose logs -f frontend
    echo ```
) > "%EXPORT_DIR%\README-DEPLOY.md"

REM Package final
echo.
echo ========================================
echo Creating final package...
cd /d "%PROJECT_DIR%"
tar -czf "pointagepro-deploy-%VERSION%.tar.gz" -C "%PROJECT_DIR%" "docker-export-%VERSION%"

echo.
echo ^^^^^^^^^^^ EXPORT TERMINE
echo ========================================
echo Package: %PROJECT_DIR%pointagepro-deploy-%VERSION%.tar.gz
echo Contenu: %EXPORT_DIR%\
echo.
echo Pour deployer sur serveur cible:
echo   1. scp pointagepro-deploy-%VERSION%.tar.gz user@server:/tmp/
echo   2. ssh user@server 'cd /tmp && tar -xzf pointagepro-deploy-%VERSION%.tar.gz && cd docker-export-%VERSION% && ./deploy.sh'
echo ========================================