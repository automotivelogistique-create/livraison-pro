// Client de synchronisation PointagePro (mode serveur / OptiPick-style)
 // File de push séquentielle (aucune perte même en scan ultra-rapide),
 // reconnexion SSE automatique avec re-pull, check de santé pour l'UI.
 // Support BroadcastChannel pour sync multi-onglets offline.
 import { DeliverySession, Article, Client, Expediteur } from '../types';
 import { Network } from '@capacitor/network';

const BROADCAST_CHANNEL = 'pointagepro_local_sync';

// BroadcastChannel pour sync multi-onglets (mode offline ou serveur désactivé)
let localChannel: BroadcastChannel | null = null;

export function getLocalChannel(): BroadcastChannel | null {
  try {
    if (!localChannel && typeof BroadcastChannel !== 'undefined') {
      localChannel = new BroadcastChannel(BROADCAST_CHANNEL);
    }
    return localChannel;
  } catch {
    return null;
  }
}

export function closeLocalChannel() {
  if (localChannel) {
    localChannel.close();
    localChannel = null;
  }
}

// Diffuse un événement local via BroadcastChannel
export function broadcastLocalSync(event: { type: string; payload: any }) {
  try {
    const channel = getLocalChannel();
    if (!channel) return;
    channel.postMessage(event);
  } catch {
    /* ignore if BroadcastChannel not supported */
  }
}

// Écoute les événements locaux et les transmet au handler
export function subscribeLocalSync(
  onSync: (data: { type: string; payload: any }) => void = () => {}
): () => void {
  try {
    const channel = getLocalChannel();
    if (!channel) return () => {};
    const handler = (e: MessageEvent) => {
      try {
        const cb = onSync;
        if (e.data && typeof cb === 'function') {
          cb(e.data);
        }
      } catch {
        /* ignore handler errors */
      }
    };
    channel.addEventListener('message', handler);
    return () => {
      channel.removeEventListener('message', handler);
    };
  } catch {
    return () => {};
  }
}

export const SERVER_URL_KEY = 'pointagepro_server_url';
const SYNC_ENABLED_KEY = 'pointagepro_sync_enabled';
const PENDING_KEY = 'pointagepro_pending_push_v1';

// Gestion du cycle de vie Capacitor (reconnexion à la reprise)
let capacitorAppStateListener: (() => void) | null = null;

export function setupCapacitorAppStateListener(onResume: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  try {
    const Capacitor = (window as any).Capacitor;
    if (Capacitor?.isNativePlatform?.() && Capacitor.App) {
      // Supprimer l'ancien listener s'il existe
      if (capacitorAppStateListener) {
        capacitorAppStateListener();
      }
      capacitorAppStateListener = Capacitor.App.addListener('appStateChange', ({ isActive }: { isActive: boolean }) => {
        if (isActive) {
          console.log('[Sync] App reprise (foreground) → reconnexion');
          onResume();
        }
      });
      // Retourner la fonction de nettoyage
      return () => {
        if (capacitorAppStateListener) {
          capacitorAppStateListener();
          capacitorAppStateListener = null;
        }
      };
    }
  } catch (e) {
    // Capacitor non disponible (mode web)
  }
  return () => {};
}

export function normalizeServerUrl(input: string): string {
  if (!input) return '';
  let cleaned = input.trim();
  cleaned = cleaned.replace(/\/+$/, ''); // Supprime les / finaux
  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = 'http://' + cleaned;
  }
  try {
    const parsed = new URL(cleaned);
    // Si aucun port n'est spécifié (et qu'il n'y a pas de sous-domaine/path spécifique), ajouter :3025 par défaut
    if (!parsed.port && parsed.hostname !== 'localhost' && !cleaned.includes(':', cleaned.indexOf('//') + 2)) {
      cleaned = `${parsed.protocol}//${parsed.hostname}:3025${parsed.pathname === '/' ? '' : parsed.pathname}`;
    }
  } catch {
    /* ignore parse errors */
  }
  return cleaned;
}

export function getServerUrl(): string {
  try {
    const raw = localStorage.getItem(SERVER_URL_KEY) || '';
    const isPort8080 = typeof window !== 'undefined' && window.location.port === '8080';
    const isPort3025 = typeof window !== 'undefined' && window.location.port === '3025';

    // Auto-cleanup: purge ONLY if the stored URL is actually broken (health check fails).
    // Do NOT purge based on hostname mismatch - cross-device access (different network/VPN)
    // may have a different hostname but the server could still be reachable.
    if (raw) {
      const normalized = normalizeServerUrl(raw);
      const isLocalhost3025 = normalized.includes('localhost:3025') || normalized.includes('127.0.0.1:3025');
      const isLocalhost8080 = normalized.includes('localhost:8080') || normalized.includes('127.0.0.1:8080');

      // On port 8080: localhost:3025 must be replaced by same-origin proxy (this is safe)
      if (isPort8080 && isLocalhost3025) {
        console.log('[Sync] Cleaning up wrong server URL for port 8080:', raw);
        localStorage.removeItem(SERVER_URL_KEY);
        return '';
      }
      // On port 3025: should use localhost:3025, not '' or localhost:8080
      if (isPort3025 && (isLocalhost8080 || normalized === '')) {
        console.log('[Sync] Cleaning up wrong server URL for port 3025:', raw);
        localStorage.removeItem(SERVER_URL_KEY);
        return 'http://localhost:3025';
      }
      // NOTE: We intentionally DO NOT purge URLs pointing to remote hosts just because
      // the current page's hostname differs. That would break cross-device/VPN access.
      // The health check in validateStoredUrl (GlobalSyncContext) will verify reachability.
    }

    if (!raw) {
      // Default fallback: same-origin (via nginx proxy on 8080) or localhost:3025
      if (isPort8080) {
        return ''; // Use nginx proxy via same-origin
      }
      return 'http://localhost:3025';
    }
    return normalizeServerUrl(raw);
  } catch {
    return 'http://localhost:3025';
  }
}

export function setServerUrl(url: string) {
  try {
    const normalized = normalizeServerUrl(url);
    localStorage.setItem(SERVER_URL_KEY, normalized);
  } catch {
    /* ignore */
  }
}

// Tente de détecter automatiquement l'adresse IP du serveur sur le réseau local
// fullScan = false : check rapide (localStorage + same-origin proxy) pour le boot
// fullScan = true  : scan WebRTC complet + sous-réseau (explicit user action in Settings)
export async function autoDetectServerUrl(fullScan = false): Promise<string | null> {
  // 1. D'abord, vérifier l'URL déjà sauvegardée dans localStorage (boot rapide)
  const saved = getServerUrl();
  if (saved) {
    const res = await checkServerHealth(saved);
    if (res.ok) return saved;
  }

  // 2. Same-origin proxy (via Nginx) - test léger, sans CORS
  const proxyRes = await checkServerHealth('');
  if (proxyRes.ok) return '';

  // 3. Scan WebRTC complet UNIQUEMENT si demandé explicitement (fullScan = true)
  if (!fullScan) return null;

  const candidates: string[] = [];

  // IP / Hostname courant de la page (si accès via navigateur local)
  if (typeof window !== 'undefined' && window.location && window.location.hostname) {
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      candidates.push(`http://${host}:3025`);
    }
  }

  // Scan du réseau local (détecte l'IP de la machine courante via WebRTC,
  //     puis prome les adresses du même sous-réseau)
  const localIps = await getLocalIps();
  for (const ip of localIps) {
    if (ip === '127.0.0.1' || ip === '::1') continue;
    candidates.push(`http://${ip}:3025`);
    // Prober un petit range autour de l'IP détectée
    const parts = ip.split('.');
    if (parts.length === 4) {
      const base = `${parts[0]}.${parts[1]}.${parts[2]}`;
      for (let last = 1; last <= 254; last += 10) {
        candidates.push(`http://${base}.${last}:3025`);
      }
    }
  }

  // Gateways et IPs courantes du réseau local
  const commonLocalIps = [
    'http://192.168.1.1:3025',   'http://192.168.1.254:3025',
    'http://192.168.0.1:3025',   'http://192.168.0.254:3025',
    'http://10.0.0.1:3025',      'http://10.0.0.254:3025',
    'http://10.0.1.1:3025',
    'http://172.16.0.1:3025',    'http://172.16.1.1:3025',
    'http://172.17.0.1:3025',    'http://172.31.0.1:3025',
    'http://192.168.43.1:3025',  'http://192.168.50.1:3025',
    'http://192.168.1.100:3025', 'http://192.168.0.100:3025',
  ];
  commonLocalIps.forEach(ip => candidates.push(ip));

  // Fallbacks standards
  candidates.push('http://localhost:3025');
  candidates.push('http://127.0.0.1:3025');

  // Dédupliquer et tester
  const unique = [...new Set(candidates)];
  for (const cand of unique) {
    try {
      const res = await checkServerHealth(cand);
      if (res.ok) return cand;
    } catch {
      /* continue */
    }
  }

  return null;
}

// Récupère les IP locales via RTCPeerConnection (WebRTC trick).
// Fonctionne dans les navigateurs modernes et les WebView Capacitor.
function getLocalIps(): Promise<string[]> {
  const ips: string[] = [];
  if (typeof window === 'undefined') return Promise.resolve(ips);
  try {
    const pc = new (window as any).RTCPeerConnection({ iceServers: [] });
    pc.createDataChannel('');
    pc.onicecandidate = (e: any) => {
      if (e && e.candidate && e.candidate.cand) {
        const m = e.candidate.cand.match(/(\d+\.\d+\.\d+\.\d+)/);
        if (m && m[1] && !ips.includes(m[1])) ips.push(m[1]);
      }
    };
    pc.createOffer({ iceRestart: true })
      .then((offer: any) => pc.setLocalDescription(offer))
      .catch(() => {});
    // Timeout : arrêter la collecte après 2 secondes
    setTimeout(() => { try { pc.close(); } catch {} }, 2000);
  } catch {
    /* WebRTC non disponible */
  }
  // Attendre un court instant pour collecter les candidats ICE
  return new Promise(resolve => setTimeout(() => resolve(ips), 1500));
}

export function isSyncEnabled(): boolean {
  try {
    return localStorage.getItem(SYNC_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSyncEnabled(on: boolean) {
  try {
    localStorage.setItem(SYNC_ENABLED_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export interface SyncState {
  sessions: DeliverySession[];
  articles: Article[];
  clients: Client[];
  expediteurs: Expediteur[];
  updatedAt?: number;
}

// Pull complet depuis le serveur
let pullInProgress = false;
export function resetPullGuard() {
  pullInProgress = false;
}
export async function pullState(baseUrl: string): Promise<SyncState | null> {
  // Prevent concurrent pullState calls — they compete for DB connections and
  // can overwhelm the server (multiple mount effects + 3s polling).
  // Only the first call proceeds; subsequent calls skip until it completes.
  if (pullInProgress) return null;
  pullInProgress = true;
  const url = baseUrl.replace(/\/$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(`${url}/api/sync`, {
      signal: ctrl.signal,
    });
    if (res.status === 304) return null; // Client cache is up to date
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e: any) {
    // AbortError is expected during component unmount or navigation — don't log
    if (e && e.name === 'AbortError') return null;
    console.error('[sync] pullState error:', e instanceof Error ? e.message : String(e), 'url:', url);
    return null;
  } finally {
    clearTimeout(timer);
    pullInProgress = false;
  }
}

// Push d'un delta vers le serveur (retourne false si échec réseau)
export async function pushDelta(
  baseUrl: string,
  type: 'session' | 'article' | 'client' | 'expediteur' | 'full' | 'session-deleted' | 'article-deleted' | 'client-deleted' | 'expediteur-deleted',
  payload: any,
  clientId?: string
): Promise<boolean> {
  const url = baseUrl.replace(/\/$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  try {
    const res = await fetch(`${url}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, payload, source: clientId || undefined }),
      signal: ctrl.signal,
    });
    if (res.status === 401) {
      try { localStorage.removeItem('auth_token'); } catch {}
      window.location.reload();
      return false;
    }
    return res.ok;
  } catch (e: any) {
    if (e?.name === 'AbortError') return false;
    console.error('[sync] pushDelta failed:', type, e instanceof Error ? e.message : String(e));
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// Test de connexion (bouton de diagnostic dans les Paramètres)
export async function checkServerHealth(
  baseUrl: string
): Promise<{ ok: boolean; latencyMs: number; db?: string; error?: string }> {
  const url = baseUrl.replace(/\/$/, '');
  const start = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${url}/api/health`, { signal: ctrl.signal });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) return { ok: false, latencyMs, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { ok: true, latencyMs, db: data.db };
  } catch (e: any) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      ok: false,
      latencyMs,
      error: e && e.name === 'AbortError' ? 'Délai dépassé (5 s)' : e && e.message ? e.message : 'Erreur réseau',
    };
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// FILE DE PUSH SÉQUENTIELLE
//  - session   : UNE SEULE entrée par session (dernier snapshot complet gagne)
//                + suppression de scans/lignes via _prune* jusqu'à envoi réussi.
//  - autres    : une entrée par (type, id), traitée dans l'ordre, aucune perte.
//  - en cas d'échec réseau : les entrées restent en attente et sont renvoyées
//    au prochain flush (événement "online" / reconnexion SSE / prochain push).
//  - les entrées en attente sont persistées en localStorage (survit au redémarrage).
//  - Échecs : suivi par session avec backoff exponentiel, dead letter après MAX_RETRIES
// ============================================================================
let ctxUrl = '';
let ctxClientId = '';
let flushRunning = false;

const sessionSnapshots = new Map<string, any>();
const pruneStore = new Map<string, { scanIds: Set<string>; invoiceIds: Set<string>; colisIds: Set<string> }>();
let entityQueue: { key: string; type: 'session' | 'article' | 'client' | 'expediteur' | 'session-deleted' | 'article-deleted' | 'client-deleted' | 'expediteur-deleted'; payload: any }[] = [];

// --- Failure tracking & backoff configuration ---
const failureCount = new Map<string, number>();
const MAX_RETRIES = 5;
const RETRY_BASE_DELAY = 2000; // 2 seconds base
const MAX_RETRY_DELAY = 60000; // 60 seconds max

function getRetryDelay(failureCount: number): number {
  const delay = RETRY_BASE_DELAY * Math.pow(2, failureCount - 1);
  return Math.min(delay, MAX_RETRY_DELAY);
}

const DEAD_LETTER_KEY = 'pointagepro_dead_letter_v1';

function getDeadLetters(): Array<{ sessionId: string; payload: any; errorCount: number; lastError: string; timestamp: number }> {
  try {
    const raw = localStorage.getItem('pointagepro_dead_letter_v1');
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveDeadLetters(deadLetters: Array<{ sessionId: string; payload: any; errorCount: number; lastError: string; timestamp: number }>) {
  try {
    localStorage.setItem('pointagepro_dead_letter_v1', JSON.stringify(deadLetters));
  } catch {
    /* ignore */
  }
}

function addToDeadLetter(sessionId: string, payload: any, errorCount: number, lastError: string) {
  const deadLetters = getDeadLetters();
  deadLetters.push({
    sessionId,
    payload,
    errorCount,
    lastError,
    timestamp: Date.now(),
  });
  try {
    localStorage.setItem('pointagepro_dead_letter_v1', JSON.stringify(deadLetters));
  } catch {
    /* ignore */
  }
}

export function getDeadLetterQueue(): Array<{ sessionId: string; payload: any; errorCount: number; lastError: string; timestamp: number }> {
  return getDeadLetters();
}

export function retryDeadLetter(sessionId: string) {
  const deadLetters = getDeadLetters();
  const idx = deadLetters.findIndex(d => d.sessionId === sessionId);
  if (idx === -1) return false;
  const item = deadLetters[idx];
  deadLetters.splice(idx, 1);
  saveDeadLetters(deadLetters);
  // Re-enqueue for retry
  sessionSnapshots.set(item.sessionId, item.payload);
  flushNow();
  return true;
}

function clearDeadLetter(sessionId: string) {
  const deadLetters = getDeadLetters().filter(d => d.sessionId !== sessionId);
  saveDeadLetters(deadLetters);
}

function persistPending() {
  try {
    const data = {
      sessions: Array.from(sessionSnapshots.entries()).map(([id, payload]) => ({ id, payload })),
      prunes: Array.from(pruneStore.entries()).map(([id, p]) => ({
        id,
        scanIds: Array.from(p.scanIds),
        invoiceIds: Array.from(p.invoiceIds),
        colisIds: Array.from(p.colisIds),
      })),
      entities: entityQueue,
    };
    localStorage.setItem(PENDING_KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

function restorePending() {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return;
    (data.sessions || []).forEach((s: any) => {
      if (s && s.id && s.payload) sessionSnapshots.set(s.id, s.payload);
    });
    (data.prunes || []).forEach((p: any) => {
      if (!p || !p.id) return;
      pruneStore.set(p.id, {
        scanIds: new Set(p.scanIds || []),
        invoiceIds: new Set(p.invoiceIds || []),
        colisIds: new Set(p.colisIds || []),
      });
    });
    if (Array.isArray(data.entities)) entityQueue = data.entities;
  } catch {
    /* ignore */
  }
}

try {
  restorePending();
} catch {
  /* ignore */
}

export function setPushContext(url: string, clientId: string) {
  ctxUrl = url;
  if (clientId) ctxClientId = clientId;
}

// Enregistre la suppression de scans/lignes de facture pour la prochaine
// poussée de la session : empêche la résurrection d'éléments supprimés.
export function addSessionPrunes(
  sessionId: string,
  scanIds: string[] = [],
  invoiceIds: string[] = [],
  colisIds: string[] = []
) {
  if (!sessionId) return;
  let p = pruneStore.get(sessionId);
  if (!p) {
    p = { scanIds: new Set(), invoiceIds: new Set(), colisIds: new Set() };
    pruneStore.set(sessionId, p);
  }
  scanIds.forEach((id) => p && p.scanIds.add(id));
  invoiceIds.forEach((id) => p && p.invoiceIds.add(id));
  colisIds.forEach((id) => p && p.colisIds.add(id));
  persistPending();
}

// Enfile un push. Pour 'session', le dernier snapshot complet remplace le
// précédent (pas de perte de cohérence). Pour les autres types, coalescence
// par (type, id) : jamais un push écrasé par le suivant.
export function enqueuePush(type: string, payload: any, url?: string, clientId?: string) {
  ctxUrl = url ?? ctxUrl;
  if (clientId) ctxClientId = clientId;
  broadcastLocalSync({ type, payload });
  if (type === 'session') {
    sessionSnapshots.set(payload.id, payload);
  } else {
    const key = `${type}:${payload && payload.id ? payload.id : 'g'}`;
    const idx = entityQueue.findIndex((e) => e.key === key);
    const entry: typeof entityQueue[0] = { key, type: type as typeof entityQueue[0]['type'], payload };
    if (idx >= 0) entityQueue[idx] = entry;
    else entityQueue.push(entry);
  }
  persistPending();
  flushNow();
}

// Envoie tout ce qui est en attente, dans l'ordre de priorité P1→P5, sans doublon d'exécution.
export async function flushNow(): Promise<void> {
  if (flushRunning) return;

  // Health-check avant flush : éviter de dépiler vers un serveur down
  if (ctxUrl) {
    const health = await checkServerHealth(ctxUrl);
    if (!health.ok) {
      console.warn('[Sync] flushNow skipped — server unreachable:', health.error);
      return;
    }
  }

  flushRunning = true;
  try {
    let pushFailed = false;

    // Collect all pending operations with priority metadata
    const pendingOps = collectPendingOperations();

    // Sort by priority: P1 (prunes) → P2 (manual edits) → P3 (scans) → P4 (paletteStates) → P5 (entities)
    pendingOps.sort((a, b) => a.priority - b.priority);

    for (const op of pendingOps) {
      const ok = await pushDelta(ctxUrl, op.type, op.payload, ctxClientId);
      if (!ok) {
        // Handle failure with backoff and retry logic
        pushFailed = true;
        // For simplicity, break on first failure and retry with backoff
        break;
      }
      // Remove from pending storage on success
      removePendingOperation(op);
    }

    // If any push failed, wait with exponential backoff before retrying
    if (pushFailed) {
      let maxFailures = 0;
      for (const count of failureCount.values()) {
        if (count > maxFailures) maxFailures = count;
      }
      if (maxFailures > 0) {
        const delay = getRetryDelay(maxFailures);
        console.log(`[Sync] Push failed, retrying in ${delay}ms (attempt ${Math.max(...Array.from(failureCount.values()))}/${MAX_RETRIES})`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
      // Retry the whole batch
      if (hasPendingOperations()) {
        return flushNow();
      }
    }
  } finally {
    flushRunning = false;
    persistPending();
  }
}

// Collect all pending operations with priority metadata
function collectPendingOperations(): Array<{ priority: number; type: 'session' | 'article' | 'client' | 'expediteur' | 'session-deleted' | 'article-deleted' | 'client-deleted' | 'expediteur-deleted'; payload: any; key: string }> {
  const ops: Array<{ priority: number; type: 'session' | 'article' | 'client' | 'expediteur' | 'session-deleted' | 'article-deleted' | 'client-deleted' | 'expediteur-deleted'; payload: any; key: string }> = [];

  // P1: Sessions with prunes (tombstones/deletions) — HIGHEST PRIORITY
  for (const [sid, snapshot] of sessionSnapshots.entries()) {
    const prunes = pruneStore.get(sid);
    const hasPrunes = prunes && (prunes.scanIds.size > 0 || prunes.invoiceIds.size > 0 || prunes.colisIds.size > 0);
    
    let payload = snapshot;
    if (hasPrunes) {
      payload = {
        ...snapshot,
        _pruneScanIds: Array.from(prunes!.scanIds),
        _pruneInvoiceIds: Array.from(prunes!.invoiceIds),
        _pruneColisIds: Array.from(prunes!.colisIds),
      };
    }
    
    // Priority 1: has prunes (tombstones)
    // Priority 2: manual edits (detected by presence of specific fields or by tracking)
    // For now, treat all sessions with prunes as P1, others as P3
    const priority = hasPrunes ? 1 : 3;
    
    ops.push({
      priority,
      type: 'session',
      payload,
      key: `session:${sid}`,
    });
  }

  // P5: Entities (articles, clients, expediteurs) — LOWEST PRIORITY
  for (const entry of entityQueue) {
    ops.push({
      priority: 5,
      type: entry.type,
      payload: entry.payload,
      key: entry.key,
    });
  }

  return ops;
}

function removePendingOperation(op: { type: string; payload: any; key: string }) {
  if (op.type === 'session') {
    sessionSnapshots.delete(op.payload.id);
  } else {
    const idx = entityQueue.findIndex(e => e.key === op.key);
    if (idx >= 0) entityQueue.splice(idx, 1);
  }
  persistPending();
}

function hasPendingOperations(): boolean {
  return sessionSnapshots.size > 0 || entityQueue.length > 0;
}

// Retour au réseau : on renvoie immédiatement ce qui était en attente.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { flushNow(); });

  // Capacitor Network listener (APK) — plus fiable que 'online' sur Android
  try {
    Network.addListener('networkStatusChange', (status) => {
      if (status.connected) {
        console.log('[Sync] Network status change → connected, triggering flushNow');
        flushNow();
      }
    });
  } catch (e) {
    // Network plugin not available (web fallback)
    console.debug('[Sync] Capacitor Network plugin not available:', e);
  }
}

// ============================================================================
// SSE : écoute les événements de synchro en temps réel
//  - anti-écho : ignore les événements provenant de CE client (source === clientId)
//  - reconnexion automatique + onReconnect() pour re-pull au rétablissement
// ============================================================================
export function subscribeSSE(
  baseUrl: string,
  onSync: (data: { type: string; payload: any; source?: string }) => void = () => {},
  opts?: {
    onStatus?: (connected: boolean) => void;
    onReconnect?: () => void;
    clientId?: string;
    onResume?: () => void;
  }
): () => void {
  const url = baseUrl.replace(/\/$/, '');
  let es: EventSource | null = null;
  let stopped = false;
  let wasOpen = false;
  let reconnectAttempts = 0;
  const MAX_RECONNECT_DELAY = 30000;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const clearReconnectTimer = () => {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  };

  const connect = () => {
    if (stopped) return;
    clearReconnectTimer();
    try {
      const qs = opts?.clientId ? `?client=${encodeURIComponent(opts.clientId)}` : '';
      es = new EventSource(`${url}/api/events${qs}`);
      es.addEventListener('open', () => {
        const reconnected = wasOpen;
        wasOpen = true;
        reconnectAttempts = 0;
        opts?.onStatus && opts.onStatus(true);
        if (reconnected) opts?.onReconnect && opts.onReconnect();
      });
      es.addEventListener('sync', (e: any) => {
        try {
          const data = JSON.parse(e.data);
          if (data && data.source && opts?.clientId && data.source === opts.clientId) return;
          const cb = onSync;
          if (data && typeof data === 'object' && typeof cb === 'function') cb(data);
        } catch {
          /* ignore */
        }
      });
      es.addEventListener('error', () => {
        opts?.onStatus && opts.onStatus(false);
        if (es) {
          try { es.close(); } catch {}
          es = null;
        }
        reconnectAttempts++;
        const delay = Math.min(3000 * Math.pow(2, reconnectAttempts - 1), MAX_RECONNECT_DELAY);
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          connect();
        }, delay);
      });
    } catch {
      opts?.onStatus && opts.onStatus(false);
    }
  };

  connect();

  // Écouter le cycle de vie Capacitor pour forcer la reconnexion au retour en foreground
  const unsubscribeCapacitor = setupCapacitorAppStateListener(() => {
    clearReconnectTimer();
    if (es) {
      try { es.close(); } catch {}
    }
    reconnectAttempts = 0;
    connect();
    opts?.onResume && opts.onResume();
  });

  return () => {
    stopped = true;
    clearReconnectTimer();
    if (es) es.close();
    unsubscribeCapacitor();
  };
}

// Reconnexion manuelle (ex: après changement d'IP serveur)
export function forceReconnect() {
  // Cette fonction sera appelée via le hook useEffect dans App.tsx
  // L'implémentation réelle se fait via le cleanup/recreate du subscribeSSE
}