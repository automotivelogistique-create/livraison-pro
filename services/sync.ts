// Client de synchronisation PointagePro (mode serveur / OptiPick-style)
// Lit l'URL du serveur depuis localStorage (configurable dans l'UI).
import { DeliverySession, Article, Client, Expediteur } from '../types';

const SERVER_URL_KEY = 'pointagepro_server_url';
const SYNC_ENABLED_KEY = 'pointagepro_sync_enabled';

export function getServerUrl(): string {
  try {
    return localStorage.getItem(SERVER_URL_KEY) || '';
  } catch {
    return '';
  }
}

export function setServerUrl(url: string) {
  try {
    localStorage.setItem(SERVER_URL_KEY, url.trim());
  } catch {
    /* ignore */
  }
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
export async function pullState(baseUrl: string): Promise<SyncState | null> {
  const url = baseUrl.replace(/\/$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${url}/api/sync`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Push d'un delta vers le serveur
export async function pushDelta(
  baseUrl: string,
  type: 'session' | 'article' | 'client' | 'expediteur' | 'full',
  payload: any
): Promise<boolean> {
  const url = baseUrl.replace(/\/$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${url}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, payload }),
      signal: ctrl.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// SSE : écoute les événements de synchro en temps réel
export function subscribeSSE(
  baseUrl: string,
  onSync: (data: { type: string; payload: any }) => void,
  onStatus?: (connected: boolean) => void
): () => void {
  const url = baseUrl.replace(/\/$/, '');
  let es: EventSource | null = null;
  let stopped = false;

  const connect = () => {
    if (stopped) return;
    try {
      es = new EventSource(`${url}/api/events`);
      es.addEventListener('open', () => onStatus && onStatus(true));
      es.addEventListener('sync', (e: any) => {
        try {
          const data = JSON.parse(e.data);
          onSync(data);
        } catch {
          /* ignore */
        }
      });
      es.addEventListener('error', () => {
        onStatus && onStatus(false);
        // EventSource se reconnecte automatiquement
      });
    } catch {
      onStatus && onStatus(false);
    }
  };

  connect();

  return () => {
    stopped = true;
    if (es) es.close();
  };
}
