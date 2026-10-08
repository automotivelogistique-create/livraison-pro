// PointagePro Livraison - Serveur de synchronisation (mode réception / OptiPick-style)
// Sert l'app + API REST + SSE temps réel.
// Persistance : PostgreSQL (préféré) avec fallback fichier si PG indisponible.

const express = require('express');
const path = require('path');
const fs = require('fs');

const PORT = process.env.PORT || 3025;
const DATA_DIR = path.join(__dirname, 'server-data');
const DATA_FILE = path.join(DATA_DIR, 'state.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// --- PostgreSQL (optionnel) avec reconnexion automatique ---
let pgPool = null;
let usePg = false;
let pgConnecting = false;

const PG_CONFIG = {
  host: process.env.PGHOST || 'localhost',
  port: process.env.PGPORT || 5432,
  user: process.env.PGUSER || 'pointagepro',
  password: process.env.PGPASSWORD || 'pointagepro_pass',
  database: process.env.PGDATABASE || 'pointagepro_db',
  max: 5,
  idleTimeoutMillis: 10000,
};

function createPgPool() {
  try {
    const { Pool } = require('pg');
    const pool = new Pool(PG_CONFIG);
    pool.on('error', (err) => {
      console.error('[DB] Erreur pool PostgreSQL inattendue:', err.message);
      if (!pgConnecting) schedulePgReconnect();
    });
    return pool;
  } catch (e) {
    console.warn('[DB] module pg absent, fallback fichier.');
    return null;
  }
}

function schedulePgReconnect() {
  if (pgConnecting) return;
  pgConnecting = true;
  usePg = false;
  console.log('[DB] Tentative de reconnexion PostgreSQL...');
  const attempt = () => {
    if (pgPool) {
      try { pgPool.end(); } catch {}
    }
    pgPool = createPgPool();
    if (!pgPool) {
      pgConnecting = false;
      return;
    }
    pgPool.query('SELECT 1')
      .then(() => {
        usePg = true;
        pgConnecting = false;
        console.log('[DB] PostgreSQL reconnecté ✓');
        ensureSchema();
      })
      .catch((e) => {
        console.warn('[DB] Reconnexion échouée, nouvel essai dans 5s:', e.message);
        setTimeout(attempt, 5000);
      });
  };
  attempt();
}

// Initialisation PostgreSQL
pgPool = createPgPool();
if (pgPool) {
  pgPool.query('SELECT 1')
    .then(() => {
      usePg = true;
      console.log('[DB] PostgreSQL connecté ✓');
      ensureSchema();
    })
    .catch((e) => {
      usePg = false;
      console.warn('[DB] PostgreSQL indisponible au démarrage, fallback fichier:', e.message);
      schedulePgReconnect();
    });
}

async function ensureSchema() {
  if (!usePg || !pgPool) return;
  try {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS sync_entities (
        id          TEXT    NOT NULL,
        entity_type TEXT    NOT NULL,
        data        JSONB   NOT NULL,
        updated_at  BIGINT  NOT NULL DEFAULT 0,
        PRIMARY KEY (entity_type, id)
      );
      CREATE TABLE IF NOT EXISTS sync_session_prunes (
        session_id   TEXT    NOT NULL,
        item_type    TEXT    NOT NULL, -- 'invoice' | 'scan' | 'colis'
        item_id      TEXT    NOT NULL,
        created_at   BIGINT  NOT NULL DEFAULT 0,
        PRIMARY KEY (session_id, item_type, item_id)
      );
    `);
  } catch (e) {
    console.error('[DB] erreur schema:', e.message);
  }
}

// --- Helpers de persistance ---
function emptyState() {
  return { sessions: [], articles: [], clients: [], expediteurs: [], updatedAt: 0 };
}

// Mutex de persistance fichier : sérialise les lectures/modifications/écritures
// pour éviter les écrasements (deux requêtes concurrentes qui se marchent dessus).
// Verrou RéENTRANT : un appel imbriqué (ex: getEntity dans upsertSessionMerged)
// s'exécute directement sans attendre son propre verrou (pas de deadlock).
let fileLock = Promise.resolve();
let lockHeld = false;
function withFileLock(fn) {
  if (lockHeld) return Promise.resolve().then(fn, fn);
  const run = fileLock
    .then(() => { lockHeld = true; return fn(); })
    .then(
      (v) => { lockHeld = false; return v; },
      (e) => { lockHeld = false; throw e; }
    );
  fileLock = run.then(() => {}, () => {});
  return run;
}

// Lecture de l'état complet
async function loadState() {
  if (usePg && pgPool) {
    try {
      const res = await pgPool.query('SELECT entity_type, data, updated_at FROM sync_entities');
      const state = emptyState();
      for (const row of res.rows) {
        const key = row.entity_type === 'session' ? 'sessions'
                  : row.entity_type === 'article' ? 'articles'
                : row.entity_type === 'client' ? 'clients'
                : row.entity_type === 'expediteur' ? 'expediteurs' : null;
        if (key) state[key].push(row.data);
      }
      // updatedAt = max des updated_at de toutes les entités
      state.updatedAt = res.rows.reduce((max, row) => Math.max(max, row.updated_at || 0), 0);
      return state;
    } catch (e) {
      console.error('[DB] load échec, fallback fichier:', e.message);
      usePg = false;
      schedulePgReconnect();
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
      usePg = false;
      schedulePgReconnect();
    }
  }
  // Fallback fichier (sous mutex : lecture → modification → écriture atomique)
  return withFileLock(async () => {
    const state = await loadState();
    const key = type === 'session' ? 'sessions'
              : type === 'article' ? 'articles'
            : type === 'client' ? 'clients'
            : 'expediteurs';
    const arr = state[key] || [];
    const idx = arr.findIndex((x) => x.id === payload.id);
    if (idx >= 0) arr[idx] = payload; else arr.push(payload);
    state[key] = arr;
    saveState(state);
  });
}

async function deleteEntity(type, id) {
  if (usePg && pgPool) {
    try {
      await pgPool.query('DELETE FROM sync_entities WHERE entity_type = $1 AND id = $2', [type, id]);
      return;
    } catch (e) { console.error('[DB] delete échec:', e.message); usePg = false; schedulePgReconnect(); }
  }
  return withFileLock(async () => {
    const state = await loadState();
    const key = type === 'session' ? 'sessions'
              : type === 'article' ? 'articles'
            : type === 'client' ? 'clients'
            : 'expediteurs';
    state[key] = (state[key] || []).filter((x) => x.id !== id);
    saveState(state);
  });
}

// Lecture d'une seule entité (pour la fusion des sessions)
async function getEntity(type, id) {
  if (usePg && pgPool) {
    try {
      const res = await pgPool.query('SELECT data FROM sync_entities WHERE entity_type = $1 AND id = $2', [type, id]);
      return res.rows.length ? res.rows[0].data : null;
    } catch (e) {
      console.error('[DB] getEntity échec:', e.message);
      usePg = false;
      schedulePgReconnect();
    }
  }
  return withFileLock(async () => {
    try {
      const state = await loadState();
      const key = type === 'session' ? 'sessions'
                : type === 'article' ? 'articles'
                : type === 'client' ? 'clients'
                : 'expediteurs';
      return (state[key] || []).find((x) => x.id === id) || null;
    } catch (e) {
      return null;
    }
  });
}

// --- Persistent prune tracking (prevents stale pushes from restoring deleted items) ---

async function recordPrunes(sessionId, scanIds, invoiceIds, colisIds) {
  if (!sessionId) return;
  if (usePg && pgPool) {
    try {
      const now = Date.now();
      for (const id of scanIds) {
        await pgPool.query(
          `INSERT INTO sync_session_prunes (session_id, item_type, item_id, created_at)
           VALUES ($1, 'scan', $2, $3)
           ON CONFLICT (session_id, item_type, item_id) DO UPDATE SET created_at = $3`,
          [sessionId, id, now]
        );
      }
      for (const id of invoiceIds) {
        await pgPool.query(
          `INSERT INTO sync_session_prunes (session_id, item_type, item_id, created_at)
           VALUES ($1, 'invoice', $2, $3)
           ON CONFLICT (session_id, item_type, item_id) DO UPDATE SET created_at = $3`,
          [sessionId, id, now]
        );
      }
      for (const id of colisIds) {
        await pgPool.query(
          `INSERT INTO sync_session_prunes (session_id, item_type, item_id, created_at)
           VALUES ($1, 'colis', $2, $3)
           ON CONFLICT (session_id, item_type, item_id) DO UPDATE SET created_at = $3`,
          [sessionId, id, now]
        );
      }
    } catch (e) {
      console.error('[DB] recordPrunes échec:', e.message);
    }
  }
  // File fallback: persist prunes in state.json
  return withFileLock(async () => {
    try {
      const state = await loadState();
      if (!state._prunes) state._prunes = {};
      if (!state._prunes[sessionId]) state._prunes[sessionId] = { scanIds: [], invoiceIds: [], colisIds: [] };
      state._prunes[sessionId].scanIds = [...new Set([...(state._prunes[sessionId].scanIds || []), ...scanIds])];
      state._prunes[sessionId].invoiceIds = [...new Set([...(state._prunes[sessionId].invoiceIds || []), ...invoiceIds])];
      state._prunes[sessionId].colisIds = [...new Set([...(state._prunes[sessionId].colisIds || []), ...colisIds])];
      saveState(state);
    } catch (e) { /* ignore */ }
  });
}

async function getPersistentPrunes(sessionId) {
  if (usePg && pgPool) {
    try {
      const res = await pgPool.query(
        `SELECT item_type, item_id FROM sync_session_prunes WHERE session_id = $1`,
        [sessionId]
      );
      const scanIds = res.rows.filter(r => r.item_type === 'scan').map(r => r.item_id);
      const invoiceIds = res.rows.filter(r => r.item_type === 'invoice').map(r => r.item_id);
      const colisIds = res.rows.filter(r => r.item_type === 'colis').map(r => r.item_id);
      return { scanIds, invoiceIds, colisIds };
    } catch (e) {
      console.error('[DB] getPersistentPrunes échec:', e.message);
    }
  }
  // File fallback
  return withFileLock(async () => {
    try {
      const state = await loadState();
      if (!state._prunes || !state._prunes[sessionId]) return { scanIds: [], invoiceIds: [], colisIds: [] };
      return {
        scanIds: state._prunes[sessionId].scanIds || [],
        invoiceIds: state._prunes[sessionId].invoiceIds || [],
        colisIds: state._prunes[sessionId].colisIds || [],
      };
    } catch (e) {
      return { scanIds: [], invoiceIds: [], colisIds: [] };
    }
  });
}

// Upsert d'une session avec FUSION côté serveur :
//  - scannedItems  → union unique par id (deux téléphones qui scannent en même
//                    temps ne perdent jamais un scan), moins les ids supprimés
//                    (_pruneScanIds fournis par le client lors d'une édition).
//  - invoiceItems  → union par id moins les ids supprimés (_pruneInvoiceIds).
//  - colis         → fusion par clé (local et distant).
//  - paletteStates → fusion par clé (remote-wins = autorité serveur).
//  - en-tête/état  → dernier écrit gagne (payload entrant).
// Les _prune* ne sont pas stockés dans l'entité mais sont REPROPAGÉS dans le
// payload diffusé en SSE : les autres clients appliquent la même suppression et
// ne voient jamais la ligne/scan supprimé « ressusciter » (édition = modification
// et non ajout pour tous).
async function upsertSessionMerged(payload) {
  const pruneScanIds = Array.isArray(payload._pruneScanIds) ? payload._pruneScanIds : [];
  const pruneInvoiceIds = Array.isArray(payload._pruneInvoiceIds) ? payload._pruneInvoiceIds : [];
  const pruneColisIds = Array.isArray(payload._pruneColisIds) ? payload._pruneColisIds : [];
  const op = async () => {
    const stored = await getEntity('session', payload.id);
    // Récupérer les prunes persistées pour cette session (défense en profondeur)
    const persistentPrunes = await getPersistentPrunes(payload.id);
    // Combine client-prunes avec persistent prunes
    const allPruneScanIds = [...new Set([...pruneScanIds, ...persistentPrunes.scanIds])];
    const allPruneInvoiceIds = [...new Set([...pruneInvoiceIds, ...persistentPrunes.invoiceIds])];
    const allPruneColisIds = [...new Set([...pruneColisIds, ...persistentPrunes.colisIds])];

    // Record new prunes for persistence
    if (pruneScanIds.length > 0 || pruneInvoiceIds.length > 0 || pruneColisIds.length > 0) {
      await recordPrunes(payload.id, pruneScanIds, pruneInvoiceIds, pruneColisIds);
    }

    let merged = payload;
    if (stored) {
      const scanMap = new Map();
      (Array.isArray(stored.scannedItems) ? stored.scannedItems : []).forEach((s) => scanMap.set(s.id, s));
      allPruneScanIds.forEach((id) => scanMap.delete(id));
      (Array.isArray(payload.scannedItems) ? payload.scannedItems : []).forEach((s) => { if (!allPruneScanIds.includes(s.id)) scanMap.set(s.id, s); });

      const invMap = new Map();
      (Array.isArray(stored.invoiceItems) ? stored.invoiceItems : []).forEach((i) => invMap.set(i.id, i));
      allPruneInvoiceIds.forEach((id) => invMap.delete(id));
      (Array.isArray(payload.invoiceItems) ? payload.invoiceItems : []).forEach((i) => { if (!allPruneInvoiceIds.includes(i.id)) invMap.set(i.id, i); });

      const colisPruned = new Set(
        Object.keys(stored.colis || {}).filter(k => allPruneColisIds.includes(k))
      );
      let mergedColis = { ...(stored.colis || {}), ...(payload.colis || {}) };
      colisPruned.forEach((k) => { delete mergedColis[k]; });

      // Fusion paletteStates : remote-wins par clé (autorité serveur)
      const mergedPaletteStates = {
        ...((stored && stored.paletteStates) || {}),
        ...(payload.paletteStates || {}),
      };

      merged = {
        ...payload,
        scannedItems: Array.from(scanMap.values()),
        invoiceItems: Array.from(invMap.values()),
        colis: mergedColis,
        paletteStates: mergedPaletteStates,
      };
    } else {
      // First push of a new session: still apply prune filtering to payload items
      let mergedColis = { ...(payload.colis || {}) };
      allPruneColisIds.forEach((k) => { delete mergedColis[k]; });
      merged = {
        ...payload,
        scannedItems: (Array.isArray(payload.scannedItems) ? payload.scannedItems : []).filter((s) => !allPruneScanIds.includes(s.id)),
        invoiceItems: (Array.isArray(payload.invoiceItems) ? payload.invoiceItems : []).filter((i) => !allPruneInvoiceIds.includes(i.id)),
        colis: mergedColis,
        paletteStates: payload.paletteStates || {},
      };
    }
    const broadcast = { ...merged };
    delete broadcast._pruneScanIds;
    delete broadcast._pruneInvoiceIds;
    delete broadcast._pruneColisIds;
    if (allPruneScanIds.length > 0) broadcast._pruneScanIds = allPruneScanIds;
    if (allPruneInvoiceIds.length > 0) broadcast._pruneInvoiceIds = allPruneInvoiceIds;
    if (allPruneColisIds.length > 0) broadcast._pruneColisIds = allPruneColisIds;
    delete merged._pruneScanIds;
    delete merged._pruneInvoiceIds;
    delete merged._pruneColisIds;
    await upsertEntity('session', merged);
    return broadcast;
  };
  return (usePg && pgPool) ? op() : withFileLock(op);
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
  let data;
  try {
    data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  } catch (e) {
    console.error('[SSE] JSON.stringify failed:', e.message);
    return;
  }
  clients.forEach((res) => { try { res.write(data); } catch { /* ignore */ } });
}

const TYPE_MAP = { session: 'session', article: 'article', client: 'client', expediteur: 'expediteur' };

const app = express();
app.disable('etag'); // Disable ETag to prevent 304 Not Modified responses on mobile browsers
app.use(express.json({ limit: '20mb' }));

// --- CORS (OBLIGATOIRE : l'APK Capacitor appelle l'API depuis le téléphone en cross-origin) ---
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, Cache-Control, Pragma');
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
// NOTE : Aucune authentification sur cet endpoint. En production, ajouter un
// middleware d'authentification JWT/Bearer avant de déployer en entreprise.
// Toute personne sur le réseau local peut lire et pousser des données.
app.get('/api/sync', async (req, res) => {
  try {
    const state = await loadState();
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.json(state);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/sync : push delta
// NOTE : Aucune authentification. En production, ajouter un middleware Bearer/JWT.
// Le paramètre `source` (clientId) est utilisé pour l'anti-écho SSE mais n'est
// pas vérifié — toute personne peut usurper une identité de client.
app.post('/api/sync', async (req, res) => {
  const { type, payload, source } = req.body || {};
  try {
    let broadcastPayload = payload;
    if (process.env.DEBUG_SYNC) {
      const invIds = payload && typeof payload === 'object' && payload._pruneInvoiceIds;
      const scanIds = payload && typeof payload === 'object' && payload._pruneScanIds;
      const invCount = payload && payload.invoiceItems ? payload.invoiceItems.length : 'N/A';
      console.log('[SYNC POST]', type, 'id:', payload && payload.id,
        'invoiceItems:', invCount,
        '_pruneInvoiceIds:', JSON.stringify(invIds || null),
        '_pruneScanIds:', JSON.stringify(scanIds || null),
        'source:', source);
    }
    if (type === 'full' && payload) {
      // Remplacement complet : batch pour éviter O(n²) I/O fichier
      if (usePg && pgPool) {
        const upsertAll = async (arr, t) => { if (arr) for (const x of arr) await upsertEntity(t, x); };
        await upsertAll(payload.sessions, 'session');
        await upsertAll(payload.articles, 'article');
        await upsertAll(payload.clients, 'client');
        await upsertAll(payload.expediteurs, 'expediteur');
      } else {
        await withFileLock(async () => {
          const state = await loadState();
          const mergeArr = (key, arr) => {
            const existing = state[key] || [];
            const map = new Map(existing.map((x) => [x.id, x]));
            if (arr) for (const x of arr) map.set(x.id, x);
            state[key] = Array.from(map.values());
          };
          mergeArr('sessions', payload.sessions);
          mergeArr('articles', payload.articles);
          mergeArr('clients', payload.clients);
          mergeArr('expediteurs', payload.expediteurs);
          saveState(state);
        });
      }
    } else if (type === 'session' && payload && payload.id) {
      // Fusion serveur : union par id des scans/colis (jamais de perte en concurrence)
      broadcastPayload = await upsertSessionMerged(payload);
    } else if (TYPE_MAP[type] && payload && payload.id) {
      // Garde anti-corruption : un article sans 'code' fait planter la fusion
      // client (getArticleByCode) et provoque un écran blanc.
      if (type === 'article' && typeof payload.code !== 'string') {
        return res.status(400).json({ error: "Article sans champ 'code' : import invalide" });
      }
      await upsertEntity(type, payload);
    } else if (type === 'session-deleted' && payload && payload.id) {
      await deleteEntity('session', payload.id);
    } else if (type === 'article-deleted' && payload && payload.id) {
      await deleteEntity('article', payload.id);
    } else if (type === 'client-deleted' && payload && payload.id) {
      await deleteEntity('client', payload.id);
    } else if (type === 'expediteur-deleted' && payload && payload.id) {
      await deleteEntity('expediteur', payload.id);
    } else {
      return res.status(400).json({ error: 'Type inconnu ou payload manquant' });
    }
    const updatedAt = Date.now();
    sseBroadcast('sync', { type, payload: broadcastPayload, updatedAt, source: source || null });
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
  // Heartbeat : évite les coupures silencieuses des réseaux mobiles (APK Android)
  const ping = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch { /* ignore */ }
  }, 10000);
  clients.add(res);
  req.on('close', () => {
    clients.delete(res);
    clearInterval(ping);
  });
  req.on('error', () => {
    clients.delete(res);
    clearInterval(ping);
  });
});

// Healthcheck
app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: usePg ? 'postgres' : 'file', time: Date.now() });
});

// Fallback SPA (uniquement en mode standalone) — n'intercepte jamais /api/*
if (SERVE_STATIC) {
  app.get('/*splat', (req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`PointagePro serveur de synchro sur http://0.0.0.0:${PORT}`);
  console.log(`Persistance: ${usePg ? 'PostgreSQL' : 'fichier (server-data/state.json)'}`);
});
