// PointagePro Livraison - Serveur de synchronisation (mode réception / OptiPick-style)
// Sert l'app + API REST + SSE temps réel.
// Persistance : PostgreSQL (préférencé) avec fallback fichier si PG indisponible.

const express = require('express');
const path = require('path');
const fs = require('fs');

const PORT = process.env.PORT || 3025;
const DATA_DIR = path.join(__dirname, 'server-data');
const DATA_FILE = path.join(DATA_DIR, 'state.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// --- PostgreSQL (optionnel) ---
let pgPool = null;
let usePg = false;
try {
  const { Pool } = require('pg');
  pgPool = new Pool({
    host: process.env.PGHOST || 'localhost',
    port: process.env.PGPORT || 5432,
    user: process.env.PGUSER || 'pointagepro',
    password: process.env.PGPASSWORD || 'pointagepro_pass',
    database: process.env.PGDATABASE || 'pointagepro_db',
    max: 5,
    idleTimeoutMillis: 10000,
  });
  // Test de connexion asynchrone
  pgPool.query('SELECT 1')
    .then(() => {
      usePg = true;
      console.log('[DB] PostgreSQL connecté ✓');
      ensureSchema();
    })
    .catch((e) => {
      usePg = false;
      console.warn('[DB] PostgreSQL indisponible, fallback fichier:', e.message);
    });
} catch (e) {
  console.warn('[DB] module pg absent, fallback fichier.');
}

async function ensureSchema() {
  try {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS sync_entities (
        id          TEXT    NOT NULL,
        entity_type TEXT    NOT NULL,
        data        JSONB   NOT NULL,
        updated_at  BIGINT  NOT NULL DEFAULT 0,
        PRIMARY KEY (entity_type, id)
      );
    `);
  } catch (e) {
    console.error('[DB] erreur schema:', e.message);
  }
}

// --- Helpers de persistance ---
function emptyState() {
  return { sessions: [], articles: [], clients: [], expediteurs: [], updatedAt: Date.now() };
}

// Lecture de l'état complet
async function loadState() {
  if (usePg && pgPool) {
    try {
      const res = await pgPool.query('SELECT entity_type, data FROM sync_entities');
      const state = emptyState();
      for (const row of res.rows) {
        const key = row.entity_type === 'session' ? 'sessions'
                  : row.entity_type === 'article' ? 'articles'
                  : row.entity_type === 'client' ? 'clients'
                  : row.entity_type === 'expediteur' ? 'expediteurs' : null;
        if (key) state[key].push(row.data);
      }
      state.updatedAt = Date.now();
      return state;
    } catch (e) {
      console.error('[DB] load échec, fallback fichier:', e.message);
    }
  }
  // Fallback fichier
  try {
    if (fs.existsSync(DATA_FILE)) return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) { /* ignore */ }
  return emptyState();
}

// Écriture d'une entité
async function upsertEntity(type, payload) {
  const now = Date.now();
  if (usePg && pgPool) {
    try {
      await pgPool.query(
        `INSERT INTO sync_entities (id, entity_type, data, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (entity_type, id) DO UPDATE SET data = $3, updated_at = $4`,
        [payload.id, type, JSON.stringify(payload), now]
      );
      return;
    } catch (e) {
      console.error('[DB] upsert échec, fallback fichier:', e.message);
    }
  }
  // Fallback fichier
  const state = await loadState();
  const key = type === 'session' ? 'sessions'
            : type === 'article' ? 'articles'
            : type === 'client' ? 'clients'
            : 'expediteurs';
  const arr = state[key];
  const idx = arr.findIndex((x) => x.id === payload.id);
  if (idx >= 0) arr[idx] = payload; else arr.push(payload);
  saveState(state);
}

async function deleteEntity(type, id) {
  if (usePg && pgPool) {
    try {
      await pgPool.query('DELETE FROM sync_entities WHERE entity_type = $1 AND id = $2', [type, id]);
      return;
    } catch (e) { console.error('[DB] delete échec:', e.message); }
  }
  const state = await loadState();
  const key = type === 'session' ? 'sessions'
            : type === 'article' ? 'articles'
            : type === 'client' ? 'clients'
            : 'expediteurs';
  state[key] = state[key].filter((x) => x.id !== id);
  saveState(state);
}

function saveState(state) {
  state.updatedAt = Date.now();
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2));
  } catch (e) { console.error('write err:', e.message); }
}

// SSE
const clients = new Set();
function sseBroadcast(event, payload) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  clients.forEach((res) => { try { res.write(data); } catch { /* ignore */ } });
}

const TYPE_MAP = { session: 'session', article: 'article', client: 'client', expediteur: 'expediteur' };

const app = express();
app.use(express.json({ limit: '20mb' }));

// --- CORS (OBLIGATOIRE : l'APK Capacitor appelle l'API depuis le téléphone en cross-origin) ---
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// En mode Docker, le frontend est servi par Nginx (SERVE_STATIC=0).
// En mode standalone (PC), on sert dist/ directement.
const SERVE_STATIC = process.env.SERVE_STATIC !== '0';
if (SERVE_STATIC) {
  app.use(express.static(path.join(__dirname, 'dist')));
}

// GET /api/sync : état complet
app.get('/api/sync', async (req, res) => {
  try {
    const state = await loadState();
    res.json(state);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/sync : push delta
app.post('/api/sync', async (req, res) => {
  const { type, payload } = req.body || {};
  try {
    if (type === 'full' && payload) {
      // Remplacement complet (utilise upsert pour chaque entité)
      if (payload.sessions) for (const s of payload.sessions) await upsertEntity('session', s);
      if (payload.articles) for (const a of payload.articles) await upsertEntity('article', a);
      if (payload.clients) for (const c of payload.clients) await upsertEntity('client', c);
      if (payload.expediteurs) for (const e of payload.expediteurs) await upsertEntity('expediteur', e);
    } else if (TYPE_MAP[type] && payload && payload.id) {
      await upsertEntity(type, payload);
    } else if (type === 'session-deleted' && payload && payload.id) {
      await deleteEntity('session', payload.id);
    } else {
      return res.status(400).json({ error: 'Type inconnu ou payload manquant' });
    }
    const updatedAt = Date.now();
    sseBroadcast('sync', { type, payload, updatedAt });
    res.json({ ok: true, updatedAt, db: usePg ? 'postgres' : 'file' });
  } catch (e) {
    console.error('POST /api/sync err:', e);
    res.status(500).json({ error: e.message });
  }
});

// DELETE /api/sync/session/:id
app.delete('/api/sync/session/:id', async (req, res) => {
  const { id } = req.params;
  await deleteEntity('session', id);
  sseBroadcast('sync', { type: 'session-deleted', payload: { id }, updatedAt: Date.now() });
  res.json({ ok: true });
});

// SSE
app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  res.write('retry: 3000\n\n');
  clients.add(res);
  req.on('close', () => clients.delete(res));
});

// Fallback SPA (uniquement en mode standalone)
if (SERVE_STATIC) {
  app.get('/*splat', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
}

// Healthcheck
app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: usePg ? 'postgres' : 'file', time: Date.now() });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`PointagePro serveur de synchro sur http://0.0.0.0:${PORT}`);
  console.log(`Persistance: ${usePg ? 'PostgreSQL' : 'fichier (server-data/state.json)'}`);
});
