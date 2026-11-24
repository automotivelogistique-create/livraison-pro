// GlobalSyncContext — Global state + server config (shared across all pages)
import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import {
  getServerUrl,
  setServerUrl,
  isSyncEnabled,
  setSyncEnabled,
  pullState,
  subscribeSSE,
  enqueuePush,
  addSessionPrunes,
  flushNow,
  setPushContext,
  autoDetectServerUrl,
  checkServerHealth,
  SyncState,
  setupCapacitorAppStateListener,
  broadcastLocalSync,
  subscribeLocalSync,
  normalizeServerUrl,
  resetPullGuard,
  SERVER_URL_KEY,
} from '../services/sync';
import { DeliverySession, Article, Client, Expediteur } from '../types';
import { mergeSessionData, mergeById } from './utils/merge';
import { debounce } from './utils/debounce';
import { loadSessions, saveSessions, loadActiveSessionId, saveActiveSessionId } from '../services/deliverySessions';
import { loadArticles, saveArticles } from '../services/articles';
import { loadClients, saveClients } from '../services/clients';
import { loadExpediteurs, saveExpediteurs } from '../services/expediteurs';

interface GlobalSyncContextType {
  serverUrl: string;
  syncEnabled: boolean;
  syncConnected: boolean;
  lastSyncAt: number | null;
  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
  setServerUrl: (url: string) => void;
  toggleSync: (on: boolean) => void;
  pullNow: () => Promise<void>;
  forcePullNow: () => Promise<void>;
  testConnection: (url?: string) => Promise<{ ok: boolean; latencyMs: number; db?: string; error?: string }>;
  autoDetect: () => Promise<void>;
  _setApplyRemoteState: (fn: (remote: SyncState) => void) => void;

  sessions: DeliverySession[];
  articles: Article[];
  clients: Client[];
  expediteurs: Expediteur[];

  addSession: (session: Omit<DeliverySession, 'id'> & { id?: string }) => void;
  updateSession: (id: string, data: Partial<DeliverySession>) => void;
  deleteSession: (id: string) => void;
  closeSession: (id: string) => void;
  reopenSession: (id: string) => void;

  addArticle: (article: Article) => void;
  updateArticle: (article: Article) => void;
  deleteArticle: (id: string) => void;

  addClient: (client: Client) => void;
  updateClient: (client: Client) => void;
  deleteClient: (id: string) => void;

  addExpediteur: (expediteur: Expediteur) => void;
  updateExpediteur: (expediteur: Expediteur) => void;
  deleteExpediteur: (id: string) => void;
}

const GlobalSyncContext = createContext<GlobalSyncContextType | undefined>(undefined);

export const GlobalSyncProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [serverUrl, setServerUrlState] = useState<string>(() => getServerUrl());
  const [syncEnabled, setSyncEnabledState] = useState<boolean>(() => isSyncEnabled());
  const [syncConnected, setSyncConnected] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(loadActiveSessionId);
  const [sessions, setSessions] = useState<DeliverySession[]>(() => loadSessions());

  // Persist activeSessionId to localStorage whenever it changes
  useEffect(() => {
    saveActiveSessionId(activeSessionId);
  }, [activeSessionId]);

  const [articles, setArticles] = useState<Article[]>(() => loadArticles());
  const [clients, setClients] = useState<Client[]>(() => loadClients());
  const [expediteurs, setExpediteurs] = useState<Expediteur[]>(() => loadExpediteurs());

  const clientIdRef = useRef<string | null>(null);
  const applyRemoteStateRef = useRef<(remote: SyncState) => void>(() => {});
  const viewDirtyRef = useRef(false);
  const syncPendingRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);
  const sessionsRef = useRef<DeliverySession[]>([]);
  const syncingFromLocalRef = useRef(false);
  const hasMountedRef = useRef(false);
  const mirroringRemoteRef = useRef(false);

  useEffect(() => {
    sessionsRef.current = loadSessions();
  }, []);

  sessionsRef.current = sessions;

  useEffect(() => {
    if (clientIdRef.current === null) {
      try {
        let id = localStorage.getItem('pointagepro_client_id');
        if (!id) {
          id = `client-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
          localStorage.setItem('pointagepro_client_id', id);
        }
        clientIdRef.current = id;
      } catch { clientIdRef.current = `client-${Date.now()}`; }
    }
    // On premier chargement, valider l'URL actuelle en faisant un VRAI health check.
    // On ne purge PAS l'URL juste parce que le hostname diffère (ex: accès cross-réseau).
    // On ne la supprime que si le health check ÉCHOUE réellement.
    const validateStoredUrl = async () => {
      if (typeof window === 'undefined') return;
      const url = getServerUrl();
      if (!url) return;
      let parsed: URL | null = null;
      try { parsed = new URL(url); } catch { /* ignore */ }
      if (!parsed) return;
      // Faire un vrai test de connectivité avant de purger
      const res = await checkServerHealth(url);
      if (!res.ok) {
        console.warn('[Sync] Stale server URL detected (health check failed):', url, '→ resetting');
        localStorage.removeItem(SERVER_URL_KEY);
        setServerUrlState('');
        setServerUrl('');
      } else {
        console.log('[Sync] Stored server URL validated OK:', url);
      }
    };
    // Différer pour ne pas bloquer le premier rendu
    setTimeout(validateStoredUrl, 100);
  }, []);

  const getApiBaseUrl = useCallback((url: string): string => {
    if (!url) return '';
    try {
      const u = new URL(normalizeServerUrl(url));
      const hostname = u.hostname;
      if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === window.location.hostname) {
        return '';
      }
      return normalizeServerUrl(url);
    } catch {
      return '';
    }
  }, []);

  const toggleSync = useCallback((on: boolean) => {
    setSyncEnabled(on);
    setSyncEnabledState(on);
  }, []);

  const applyServerUrl = useCallback((url: string) => {
    const normalized = normalizeServerUrl(url.trim());
    setServerUrl(normalized);
    setServerUrlState(normalized);
    if (clientIdRef.current) setPushContext(normalized, clientIdRef.current);

    // Auto-enable sync if a valid server URL is provided (critical for private mode)
    checkServerHealth(normalized).then((res) => {
      if (res.ok && !syncEnabled) {
        toggleSync(true);
      }
    });

    const apiBase = getApiBaseUrl(normalized);
    pullState(apiBase).then((remote) => {
      if (remote) applyRemoteStateRef.current(remote);
    });
  }, [toggleSync, getApiBaseUrl, syncEnabled]);

  const pullNow = useCallback(async () => {
    if (!syncEnabled) return;
    const apiBase = getApiBaseUrl(serverUrl);
    setPushContext(serverUrl, clientIdRef.current);
    try {
      await flushNow();
      const remote = await pullState(apiBase);
      if (remote) {
        applyRemoteStateRef.current(remote);
        // If no active session is set but we have sessions from server, pick the first one
        if (!activeSessionIdRef.current && remote.sessions && remote.sessions.length > 0) {
          const firstSessionId = remote.sessions[0].id;
          setActiveSessionIdState(firstSessionId);
          activeSessionIdRef.current = firstSessionId;
          saveActiveSessionId(firstSessionId);
        }
      }
    } catch (e) { console.error('[Sync] pullNow error:', e); }
  }, [syncEnabled, serverUrl]);

  const forcePullNow = useCallback(async () => {
    const apiBase = getApiBaseUrl(serverUrl);
    setPushContext(serverUrl, clientIdRef.current);
    try {
      await flushNow();
      const remote = await pullState(apiBase);
      if (remote) {
        applyRemoteStateRef.current(remote);
        // If no active session is set but we have sessions from server, pick the first one
        if (!activeSessionIdRef.current && remote.sessions && remote.sessions.length > 0) {
          const firstSessionId = remote.sessions[0].id;
          setActiveSessionIdState(firstSessionId);
          activeSessionIdRef.current = firstSessionId;
          saveActiveSessionId(firstSessionId);
        }
      }
    } catch (e) { console.error('[Sync] forcePullNow error:', e); }
  }, [serverUrl]);

  const testConnection = useCallback(async (url?: string) => {
    const target = url || serverUrl;
    if (!target) return { ok: false, latencyMs: 0, error: 'Aucune URL' };
    const apiBase = getApiBaseUrl(target);
    return checkServerHealth(apiBase);
  }, [serverUrl]);

  const autoDetect = useCallback(async () => {
    const detected = await autoDetectServerUrl(true);
    if (detected !== null) { applyServerUrl(detected); toggleSync(true); }
  }, [applyServerUrl, toggleSync]);

  const setApplyRemoteState = useCallback((fn: (remote: SyncState) => void) => {
    applyRemoteStateRef.current = fn;
  }, []);

  const applyRemoteState = useCallback((remote: SyncState) => {
    if (!remote) return;

    const r = remote as any;

    if (r.article) {
      setArticles(prev => {
        const next = mergeById(prev, [r.article]);
        saveArticles(next);
        return next;
      });
    }
    if (r.client) {
      setClients(prev => {
        const next = mergeById(prev, [r.client]);
        saveClients(next);
        return next;
      });
    }
    if (r.expediteur) {
      setExpediteurs(prev => {
        const next = mergeById(prev, [r.expediteur]);
        saveExpediteurs(next);
        return next;
      });
    }
    if (r['article-deleted']) {
      const id = r['article-deleted'].id;
      setArticles(prev => { const next = prev.filter(a => a.id !== id); saveArticles(next); return next; });
    }
    if (r['client-deleted']) {
      const id = r['client-deleted'].id;
      setClients(prev => { const next = prev.filter(c => c.id !== id); saveClients(next); return next; });
    }
    if (r['expediteur-deleted']) {
      const id = r['expediteur-deleted'].id;
      setExpediteurs(prev => { const next = prev.filter(e => e.id !== id); saveExpediteurs(next); return next; });
    }
    if (r['session-deleted']) {
      const id = r['session-deleted'].id;
      setSessions(prev => { const next = prev.filter(s => s.id !== id); saveSessions(next); return next; });
      if (activeSessionIdRef.current === id) {
        // Session deleted - will be handled by SessionDetailContext
      }
    }
    if (r.session) {
      setSessions(prev => {
        const next = [...prev];
        const idx = next.findIndex(s => s.id === r.session.id);
        if (idx >= 0) {
          const local = next[idx];
          const isActive = activeSessionIdRef.current === r.session.id;
          if (isActive && viewDirtyRef.current) {
            next[idx] = local;
          } else {
            const pair = mergeSessionData(local, r.session);
            next[idx] = { ...local, ...r.session, invoiceItems: pair.invoiceItems, scannedItems: pair.scannedItems, colis: pair.colis, paletteStates: pair.paletteStates };
          }
        } else {
          next.push(r.session);
        }
        (remote.sessions || []).forEach((rs) => {
          if (next.some(s => s.id === rs.id)) return; // skip duplicates already added above
          next.push(rs);
        });
        saveSessions(next);
        return next;
      });
    }
    setArticles(prev => {
      const next = mergeById(prev, remote.articles);
      saveArticles(next);
      return next;
    });
    setClients(prev => {
      const next = mergeById(prev, remote.clients);
      saveClients(next);
      return next;
    });
    setExpediteurs(prev => {
      const next = mergeById(prev, remote.expediteurs);
      saveExpediteurs(next);
      return next;
    });
  }, []);

  applyRemoteStateRef.current = applyRemoteState;

  useEffect(() => {
    if (!syncEnabled) { setSyncConnected(false); return; }

    const initSync = () => {
      setPushContext(serverUrl, clientIdRef.current);

      (async () => {
        await flushNow();
        resetPullGuard();
        const remote = await pullState(serverUrl);
        if (remote) {
          applyRemoteState(remote);
          // If no active session is set but we have sessions from server, pick the first one
          // This ensures private/incognito mode gets an active session to trigger mirror effect
          if (!activeSessionIdRef.current && remote.sessions && remote.sessions.length > 0) {
            const firstSessionId = remote.sessions[0].id;
            setActiveSessionIdState(firstSessionId);
            activeSessionIdRef.current = firstSessionId;
            saveActiveSessionId(firstSessionId);
          }
        }
      })();

      const debouncedSseHandler = debounce((data: { type: string; payload: any }) => {
        const { type, payload } = data;
        if (type === 'session' || type === 'session-deleted' || type === 'article' ||
            type === 'client' || type === 'expediteur' || type === 'article-deleted' ||
            type === 'client-deleted' || type === 'expediteur-deleted' || type === 'full') {
          setLastSyncAt(Date.now());
        }
        if (type === 'full') {
          applyRemoteStateRef.current(payload);
          // If no active session is set but we have sessions from server (full sync), pick the first one
          if (!activeSessionIdRef.current && payload.sessions && payload.sessions.length > 0) {
            const firstSessionId = payload.sessions[0].id;
            setActiveSessionIdState(firstSessionId);
            activeSessionIdRef.current = firstSessionId;
            saveActiveSessionId(firstSessionId);
          }
        } else {
          applyRemoteStateRef.current({ [type]: payload } as any);
        }
        broadcastLocalSync({ type, payload });
      }, 100);
      const unsubSSE = subscribeSSE(
        serverUrl,
        debouncedSseHandler,
        {
          clientId: clientIdRef.current,
          onStatus: (connected) => setSyncConnected(connected),
          onReconnect: () => { /* no auto pull on reconnect */ },
          onResume: () => { /* no auto pull on resume */ },
        }
      );

      const unsubLocal = subscribeLocalSync((data) => {
        applyRemoteStateRef.current({ [data.type]: data.payload } as any);
      });

      return () => { unsubSSE(); unsubLocal(); };
    };

    // Différer l'initialisation SSE pour ne pas bloquer le premier rendu
    if (typeof requestIdleCallback !== 'undefined') {
      requestIdleCallback(initSync, { timeout: 150 });
    } else {
      setTimeout(initSync, 150);
    }
  }, [syncEnabled, serverUrl]);

  useEffect(() => {
    if (!serverUrl) {
      // Boot rapide : check same-origin proxy seulement (pas de scan WebRTC)
      checkServerHealth('').then((res) => {
        if (res.ok) { applyServerUrl(''); toggleSync(true); }
      });
    }
  }, []);

  useEffect(() => {
    if (!serverUrl) return;
    let cancelled = false;

    const runHealthCheck = () => {
      checkServerHealth(serverUrl).then((res) => {
        if (cancelled) return;
        if (!res.ok && syncEnabled) {
          console.warn('[Sync] serverUrl unreachable, clearing and re-detecting:', serverUrl, res.error);
          setServerUrl('');
          setServerUrlState('');
          autoDetectServerUrl().then((detected) => {
            if (cancelled) return;
            if (detected !== null) { applyServerUrl(detected); toggleSync(true); }
          });
        }
      });
    };

    // Différer le health-check pour ne pas bloquer le premier rendu
    if (typeof requestIdleCallback !== 'undefined') {
      requestIdleCallback(runHealthCheck, { timeout: 200 });
    } else {
      setTimeout(runHealthCheck, 200);
    }

    return () => { cancelled = true; };
  }, [serverUrl, syncEnabled]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const onOnline = () => { flushNow(); };
      window.addEventListener('online', onOnline);
      return () => window.removeEventListener('online', onOnline);
    }
  }, []);

  const pushSessionDebounced = useRef<ReturnType<typeof debounce> | null>(null);
  useEffect(() => {
    if (!pushSessionDebounced.current) {
      pushSessionDebounced.current = debounce((sessionId: string) => {
        if (!syncEnabled) return;
        const session = sessionsRef.current.find(s => s.id === sessionId);
        if (!session) return;
        enqueuePush('session', session, serverUrl, clientIdRef.current);
        flushNow();
        broadcastLocalSync({ type: 'session', payload: { id: sessionId, ...session } });
      }, 500);
    }
  }, [syncEnabled, serverUrl]);

  const addSession = useCallback((sessionData) => {
    const newSession = { ...sessionData, id: sessionData.id || `SES-${Date.now()}`, scannedItems: [], colis: {} } as DeliverySession;
    setSessions(prev => { const next = [...prev, newSession]; saveSessions(next); return next; });
    if (syncEnabled) enqueuePush('session', newSession, serverUrl, clientIdRef.current);
  }, [syncEnabled, serverUrl]);

  const updateSession = useCallback((id: string, data: Partial<DeliverySession>) => {
    setSessions(prev => {
      const next = prev.map(s => s.id === id ? { ...s, ...data } : s);
      saveSessions(next);
      return next;
    });
    if (syncEnabled) {
      const updated = sessionsRef.current.find(s => s.id === id);
      if (updated) {
        const merged = { ...updated, ...data };
        enqueuePush('session', merged, serverUrl, clientIdRef.current);
        broadcastLocalSync({ type: 'session', payload: { id, ...merged } });
      }
    }
  }, [syncEnabled, serverUrl]);

  const deleteSession = useCallback((id: string) => {
    setSessions(prev => { const next = prev.filter(s => s.id !== id); saveSessions(next); return next; });
    if (syncEnabled) enqueuePush('session-deleted', { id }, serverUrl, clientIdRef.current);
  }, [syncEnabled, serverUrl]);

  const closeSession = useCallback((id: string) => {
    const closeSessionState = sessionsRef.current.find(s => s.id === id);
    viewDirtyRef.current = false;
    setSessions(prev => { const next = prev.map(s => s.id === id ? { ...s, closed: true, paletteStates: closeSessionState?.paletteStates || s.paletteStates || {} } : s); saveSessions(next); return next; });
    if (syncEnabled) {
      const cur = sessionsRef.current.find(s => s.id === id);
      if (cur) enqueuePush('session', { ...cur, closed: true, paletteStates: closeSessionState?.paletteStates || cur.paletteStates || {} }, serverUrl, clientIdRef.current);
    }
  }, [syncEnabled, serverUrl]);

  const reopenSession = useCallback((id: string) => {
    setSessions(prev => { const next = prev.map(s => s.id === id ? { ...s, closed: false } : s); saveSessions(next); return next; });
    if (syncEnabled) { const updated = sessionsRef.current.find(s => s.id === id); if (updated) enqueuePush('session', { ...updated, closed: false }, serverUrl, clientIdRef.current); }
  }, [syncEnabled, serverUrl]);

  const addArticle = useCallback((article: Article) => { setArticles(prev => { const next = [...prev, article]; saveArticles(next); return next; }); if (syncEnabled) enqueuePush('article', article, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);
  const updateArticle = useCallback((article: Article) => { setArticles(prev => { const next = prev.map(a => a.id === article.id ? article : a); saveArticles(next); return next; }); if (syncEnabled) enqueuePush('article', article, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);
  const deleteArticle = useCallback((id: string) => { setArticles(prev => { const next = prev.filter(a => a.id !== id); saveArticles(next); return next; }); if (syncEnabled) enqueuePush('article-deleted', { id }, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);

  const addClient = useCallback((client: Client) => { setClients(prev => { const next = [...prev, client]; saveClients(next); return next; }); if (syncEnabled) enqueuePush('client', client, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);
  const updateClient = useCallback((client: Client) => { setClients(prev => { const next = prev.map(c => c.id === client.id ? client : c); saveClients(next); return next; }); if (syncEnabled) enqueuePush('client', client, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);
  const deleteClient = useCallback((id: string) => { setClients(prev => { const next = prev.filter(c => c.id !== id); saveClients(next); return next; }); if (syncEnabled) enqueuePush('client-deleted', { id }, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);

  const addExpediteur = useCallback((expediteur: Expediteur) => { setExpediteurs(prev => { const next = [...prev, expediteur]; saveExpediteurs(next); return next; }); if (syncEnabled) enqueuePush('expediteur', expediteur, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);
  const updateExpediteur = useCallback((expediteur: Expediteur) => { setExpediteurs(prev => { const next = prev.map(e => e.id === expediteur.id ? expediteur : e); saveExpediteurs(next); return next; }); if (syncEnabled) enqueuePush('expediteur', expediteur, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);
  const deleteExpediteur = useCallback((id: string) => { setExpediteurs(prev => { const next = prev.filter(e => e.id !== id); saveExpediteurs(next); return next; }); if (syncEnabled) enqueuePush('expediteur-deleted', { id }, serverUrl, clientIdRef.current); }, [syncEnabled, serverUrl]);

  return (
    <GlobalSyncContext.Provider value={{
      serverUrl, syncEnabled, syncConnected, lastSyncAt, activeSessionId,
      setActiveSessionId: (id) => { setActiveSessionIdState(id); activeSessionIdRef.current = id; },
      setServerUrl: applyServerUrl, toggleSync, pullNow, forcePullNow, testConnection, autoDetect,
      _setApplyRemoteState: setApplyRemoteState,
      sessions, articles, clients, expediteurs,
      addSession, updateSession, deleteSession, closeSession, reopenSession,
      addArticle, updateArticle, deleteArticle,
      addClient, updateClient, deleteClient,
      addExpediteur, updateExpediteur, deleteExpediteur,
    }}>
      {children}
    </GlobalSyncContext.Provider>
  );
};

export const useGlobalSync = (): GlobalSyncContextType => {
  const context = useContext(GlobalSyncContext);
  if (!context) throw new Error('useGlobalSync must be used within a GlobalSyncProvider');
  return context;
};