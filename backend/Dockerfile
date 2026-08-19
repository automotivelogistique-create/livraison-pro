# Backend PointagePro - Express + pg (API + SSE)
FROM node:20-alpine
WORKDIR /app

# Installation propre d'express + pg (sans le package.json racine qui contient React/Vite)
RUN npm init -y >/dev/null 2>&1 && npm install express pg --no-audit --no-fund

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
CMD ["node", "server.cjs"]
