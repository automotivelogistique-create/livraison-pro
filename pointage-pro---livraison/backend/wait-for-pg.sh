#!/bin/sh
# wait-for-pg.sh - Attend que PostgreSQL soit prêt avant de démarrer
set -e

host="$1"
port="$2"
user="$3"
password="$4"
db="$5"
shift 5  # Supprime les 5 premiers arguments, $@ contient maintenant la commande à exécuter

export PGPASSWORD="$password"

until pg_isready -h "$host" -p "$port" -U "$user" -d "$db" >/dev/null 2>&1; do
  echo "[wait-for-pg] Attente PostgreSQL $host:$port..."
  sleep 2
done

echo "[wait-for-pg] PostgreSQL prêt ✓"
exec "$@"