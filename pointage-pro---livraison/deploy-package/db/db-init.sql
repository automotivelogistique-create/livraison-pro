-- PointagePro Livraison - Schéma PostgreSQL
-- Table générique de synchronisation (mode réception / OptiPick-style)

CREATE TABLE IF NOT EXISTS sync_entities (
  id          TEXT    NOT NULL,
  entity_type TEXT    NOT NULL,            -- 'session' | 'article' | 'client' | 'expediteur'
  data        JSONB   NOT NULL,
  updated_at  BIGINT  NOT NULL DEFAULT 0,
  PRIMARY KEY (entity_type, id)
);

CREATE INDEX IF NOT EXISTS idx_sync_entities_type ON sync_entities(entity_type);
CREATE INDEX IF NOT EXISTS idx_sync_entities_updated ON sync_entities(updated_at);
