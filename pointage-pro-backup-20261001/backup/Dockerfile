# Backup PointagePro - dump PostgreSQL automatique
FROM postgres:16-alpine
# postgres:alpine inclut deja pg_dump

COPY backup-script.sh /usr/local/bin/backup.sh
RUN chmod +x /usr/local/bin/backup.sh

# Entrypoint : boucle de backup toutes les $BACKUP_INTERVAL minutes
ENV BACKUP_INTERVAL=60
ENV PGHOST=db
ENV PGPORT=5432
ENV PGUSER=pointagepro
ENV PGPASSWORD=pointagepro_pass
ENV PGDATABASE=pointagepro_db
ENV BACKUP_KEEP=24

CMD ["/usr/local/bin/backup.sh"]
