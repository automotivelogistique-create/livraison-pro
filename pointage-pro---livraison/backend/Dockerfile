# Backend PointagePro - Express + pg (API + SSE)
FROM node:20-alpine
WORKDIR /app

# Installation postgresql-client pour wait-for-pg.sh (pg_isready)
RUN apk add --no-cache postgresql-client

# Installation propre d'express + pg (sans le package.json racine qui contient React/Vite).
# Versions épinglées pour des builds reproductibles.
RUN npm init -y >/dev/null 2>&1 && npm install express@5.2.1 pg@8.12.0 --no-audit --no-fund

# Script d'attente PostgreSQL
COPY wait-for-pg.sh /usr/local/bin/wait-for-pg.sh
RUN chmod +x /usr/local/bin/wait-for-pg.sh

# Serveur de synchro
COPY server.cjs ./

ENV SERVE_STATIC=0
ENV PORT=3025
ENV PGHOST=db
ENV PGPORT=5432
ENV PGUSER=pointagepro
ENV PGPASSWORD=pointagepro_pass
ENV PGDATABASE=pointagepro_db

EXPOSE 3025
CMD ["wait-for-pg.sh", "db", "5432", "pointagepro", "pointagepro_pass", "pointagepro_db", "node", "server.cjs"]