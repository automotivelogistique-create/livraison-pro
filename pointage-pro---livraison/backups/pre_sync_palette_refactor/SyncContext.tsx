// Sync Provider - Single Source of Truth pour tout l'Ã©tat global + sync temps rÃ©el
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
} from '../services/sync';
import { DeliverySession, Article, Client, Expediteur, InvoiceItem, ScannedItem, ColisGroupLine, PaletteState } from '../types';
import { mergeSessionData, mergeById } from './utils/merge';
import { debounce } from './utils/debounce';
import { loadSessions, saveSessions, loadSessionDetailState, loadActiveSessionId, saveActiveSessionId } from '../services/deliverySessions';
import { loadArticles, saveArticles } from '../services/articles';
import { loadClients, saveClients } from '../services/clients';
import { loadExpediteurs, saveExpediteurs } from '../services/expediteurs';

interface SyncContextType {
  // Configuration serveur
  serverUrl: string;
  syncEnabled: boolean;
  syncConnected: boolean;
  lastSyncAt: number | null;
  setServerUrl: (url: string) => void;
  toggleSync: (on: boolean) => void;
   pullNow: () => Promise<void>;
   forcePullNow: () => Promise<void>;
   testConnection: (url?: string) => Promise<{ ok: boolean; latencyMs: number; db?: string; error?: string }>;
  autoDetect: () => Promise<void>;
  _setApplyRemoteState: (fn: (remote: SyncState) => void) => void;

  // ï¿½0tat global partagÃ© (Single Source of Truth)
  sessions: DeliverySession[];
  articles: Article[];
  clients: Client[];
  expediteurs: Expediteur[];
  
  // ï¿½0tat session active (pour SessionDetailPage)
  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
  invoiceItems: InvoiceItem[];
  setInvoiceItems: React.Dispatch<React.SetStateAction<InvoiceItem[]>>;
  scannedItems: ScannedItem[];
  setScannedItems: React.Dispatch<React.SetStateAction<ScannedItem[]>>;
  colisMap: Record<string, ColisGroupLine[]>;
  setColisMap: React.Dispatch<React.SetStateAction<Record<string, ColisGroupLine[]>>>;

  // Mutations globales (dÃ©clenchent sync auto)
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

const SyncContext = createContext<SyncContextType | undefined>(undefined);

export const SyncProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Configuration serveur
  const [serverUrl, setServerUrlState] = useState<string>(() => getServerUrl());
  const [syncEnabled, setSyncEnabledState] = useState<boolean>(() => isSyncEnabled());
  const [syncConnected, setSyncConnected] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  
  // ï¿½0tat global partagÃ©
  const [sessions, setSessions] = useState<DeliverySession[]>(() => loadSessions());
  const [articles, setArticles] = useState<Article[]>(() => loadArticles());
  const [clients, setClients] = useState<Client[]>(() => loadClients());
  const [expediteurs, setExpediteurs] = useState<Expediteur[]>(() => loadExpediteurs());
  
  // ï¿½0tat session active
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => loadActiveSessionId()); // LAZY INIT
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>(() => loadSessionDetailState().invoiceItems);
  const [scannedItems, setScannedItems] = useState<ScannedItem[]>(() => loadSessionDetailState().scannedItems);
  const [colisMap, setColisMap] = useState<Record<string, ColisGroupLine[]>>(() => loadSessionDetailState().colis);
  const [paletteStates, setPaletteStates] = useState<Record<string, PaletteState>>({});

  const clientIdRef = useRef<string | null>(null);
  const applyRemoteStateRef = useRef<(remote: SyncState) => void>(() => {});
  const viewDirtyRef = useRef(false);
  const syncPendingRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);
  const sessionsRef = useRef<DeliverySession[]>(() => loadSessions());
  // Guard: prevents the mirror effect from overwriting local state during push
  const syncingFromLocalRef = useRef(false);
  // Guard: prevents persistence effect from overwriting localStorage on first render
  const hasMountedRef = useRef(false);

  // Keep sessionsRef in sync with sessions state for synchronous read access
  sessionsRef.current = sessions;

  // Initialize clientIdRef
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
  }, []);

  // Applique l'URL saisie (et dÃ©clenche un pull immÃ©diat si l'URL est valide)
   const applyServerUrl = useCallback((url: string) => {
    const normalized = normalizeServerUrl(url.trim());
    setServerUrl(normalized);
    setServerUrlState(normalized);
    if (clientIdRef.current) setPushContext(normalized, clientIdRef.current);
    flushNow().then(async () => {
      const remote = await pullState(normalized);
      if (remote) applyRemoteStateRef.current(remote);
    });
  }, []);

  const toggleSync = useCallback((on: boolean) => {
    setSyncEnabled(on);
    setSyncEnabledState(on);
  }, []);

  // Pull complet depuis le serveur
  const pullNow = useCallback(async () => {
    if (!syncEnabled) return;
    setPushContext(serverUrl, clientIdRef.current);
    try {
      await flushNow();
      const remote = await pullState(serverUrl);
      if (remote) applyRemoteStateRef.current(remote);
    } catch (e) { console.error('[Sync] pullNow error:', e); }
  }, [syncEnabled, serverUrl]);

  const forcePullNow = useCallback(async () => {
    setPushContext(serverUrl, clientIdRef.current);
    try {
      await flushNow();
      const remote = await pullState(serverUrl);
      if (remote) applyRemoteStateRef.current(remote);
    } catch (e) { console.error('[Sync] forcePullNow error:', e); }
  }, [serverUrl]);

  // === HelpersPalette ===
  const getPaletteState = (paletteId: string): PaletteState => {
    return paletteStates[paletteId] || { paletteId, closed: false };
  };

  const setPaletteState = (paletteId: string, state: PaletteState) => {
    const newPaletteStates = { ...paletteStates };
    newPaletteStates[paletteId] = state;
    setPaletteStates(newPaletteStates);
    if (activeSessionId) {
      sync.updateSession(activeSessionId, { paletteStates });
    }
  };

  const togglePaletteClosed = (paletteId: string) => {
    const current = getPaletteState(paletteId);
    setPaletteState(paletteId, { ...current, closed: !current.closed, closedAt: current.closed ? undefined : Date.now() });
  };

  const isPaletteClosed = (paletteId: string): boolean => {
    return getPaletteState(paletteId).closed;
  };

  const isPaletteLocked = (paletteId: string): boolean => {
    return isPaletteClosed(paletteId) && unlockedPaletteId !== paletteId;
  };

  const unlockedPaletteId = useRef<string | null>(null);
  // =================

  const testConnection = useCallback(async (url?: string) => {
    const target = url || serverUrl;
    if (!target) return { ok: false, latencyMs: 0, error: 'Aucune URL' };
    return checkServerHealth(target);
  }, [serverUrl]);

  const autoDetect = useCallback(async () => {
    const detected = await autoDetectServerUrl();
    if (detected) { applyServerUrl(detected); toggleSync(true); }
  }, [applyServerUrl, toggleSync]);

  const setApplyRemoteState = useCallback((fn: (remote: SyncState) => void) => {
    applyRemoteStateRef.current = fn;
  }, []);

  // Fusion et application Ã©tat distant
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
        setActiveSessionIdWithPersist(null);
      }
    }
    if (r.session) {
      setSessions(prev => {
        const next = [...prev];
        const idx = next.findIndex(s => s.id === r.session.id);
        if (idx >= 0) {
          const local = next[idx];
          const pair = mergeSessionData(local, r.session);
           next[idx] = { ...r.session, ...local, invoiceItems: pair.invoiceItems, scannedItems: pair.scannedItems, colis: pair.colis, paletteStates: pair.paletteStates };
        } else {
          next.push(r.session);
        }
        saveSessions(next);
        return next;
      });
    }

    setSessions(prev => {
      const merged = [...prev];
      (remote.sessions || []).forEach((rs) => {
        const idx = merged.findIndex((s) => s.id === rs.id);
        if (idx >= 0) {
          const local = merged[idx];
          const pair = mergeSessionData(local, rs);
           merged[idx] = { ...rs, ...local, invoiceItems: pair.invoiceItems, scannedItems: pair.scannedItems, colis: pair.colis, paletteStates: pair.paletteStates };
        } else { merged.push(rs); }
      });
      saveSessions(merged);
      return merged;
    });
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

  // SSE temps rÃ©el + Pull initial + BroadcastChannel local
  useEffect(() => {
    if (!syncEnabled) { setSyncConnected(false); return; }
    setPushContext(serverUrl, clientIdRef.current);

    // Pull initial
    (async () => { await flushNow(); const remote = await pullState(serverUrl); if (remote) applyRemoteState(remote); })();

    // SSE
    const debouncedSseHandler = debounce((data: { type: string; payload: any }) => {
      const { type, payload } = data;
      if (type === 'session' || type === 'session-deleted' || type === 'article' ||
          type === 'client' || type === 'expediteur' || type === 'article-deleted' ||
          type === 'client-deleted' || type === 'expediteur-deleted' || type === 'full') {
        setLastSyncAt(Date.now());
      }
      applyRemoteStateRef.current({ [type]: payload } as any);
      broadcastLocalSync({ type, payload });
    }, 100);
    const unsubSSE = subscribeSSE(
      serverUrl,
      debouncedSseHandler,
      {
        clientId: clientIdRef.current,
        onStatus: (connected) => setSyncConnected(connected),
        onReconnect: () => { flushNow().then(async () => { const remote = await pullState(serverUrl); if (remote) applyRemoteState(remote); }); },
        onResume: () => { flushNow().then(async () => { const remote = await pullState(serverUrl); if (remote) applyRemoteState(remote); }); },
      }
    );

    // BroadcastChannel local
    const unsubLocal = subscribeLocalSync((data) => {
      applyRemoteStateRef.current({ [data.type]: data.payload } as any);
    });

    // Polling pÃ©riodique (3s) ï¿½ filetage SSE de repli pour rattraper les suppressions manquÃ©es
    const pollInterval = setInterval(() => {
      if (!syncEnabled) return;
      // Skip poll while a local push is pending to avoid pulling stale state
      if (syncingFromLocalRef.current) return;
      pullNow();
    }, 10000);

    return () => { unsubSSE(); unsubLocal(); clearInterval(pollInterval); };
  }, [syncEnabled, serverUrl]);

   // Auto-détection au premier lancement
   useEffect(() => {
     if (!serverUrl) {
       autoDetectServerUrl().then((detected) => { if (detected) { applyServerUrl(detected); toggleSync(true); } });
     }
   }, []);

   // Health-check fallback : if the stored serverUrl is unreachable, clear it
   // and trigger auto-detection so the app can find the server again.
   useEffect(() => {
     if (!serverUrl) return;
     let cancelled = false;
     checkServerHealth(serverUrl).then((res) => {
       if (cancelled) return;
       if (!res.ok && syncEnabled) {
         console.warn('[Sync] serverUrl unreachable, clearing and re-detecting:', serverUrl, res.error);
         setServerUrl('');
         setServerUrlState('');
         autoDetectServerUrl().then((detected) => {
           if (cancelled) return;
           if (detected) { applyServerUrl(detected); toggleSync(true); }
         });
       }
     });
     return () => { cancelled = true; };
   }, [serverUrl, syncEnabled, applyServerUrl, toggleSync]);

  // Pull garanti au dÃ©marrage de l'APK (mÃªme si sync dÃ©sactivÃ©e)
  useEffect(() => {
    forcePullNow();
  }, []);

  // Online event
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
      }, 100);
    }
  }, [syncEnabled, serverUrl]);

  useEffect(() => {
    if (!hasMountedRef.current) { hasMountedRef.current = true; return; } // Skip first render - data is from lazy init
    if (!viewDirtyRef.current) return;
    if (!activeSessionId) return;
    viewDirtyRef.current = false;
    const session = sessions.find(s => s.id === activeSessionId);
    if (!session) return;
    const updated = { ...session, invoiceItems, scannedItems, colis: colisMap };
    const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
    saveSessions(next);
    setSessions(next);
    sessionsRef.current = next;
    syncingFromLocalRef.current = true;
    syncPendingRef.current = true;
    broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, ...updated } });
    pushSessionDebounced.current?.(activeSessionId);
  }, [activeSessionId, invoiceItems, scannedItems, colisMap, sessions]);

  // Miroir : sync session active vers Ã©tat local quand sessions change
  useEffect(() => {
    if (!activeSessionId) return;
    if (syncingFromLocalRef.current) {
      syncingFromLocalRef.current = false;
      return;
    }
    const s = sessions.find(x => x.id === activeSessionId);
    if (s) {
      setInvoiceItems(s.invoiceItems || []);
      setScannedItems(s.scannedItems || []);
      setColisMap(s.colis || {});
    }
  }, [sessions, activeSessionId]);

  // Ref miroir de l'id actif (accessible dans applyRemoteState sans dÃ©pendance)
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  // --- Mutations globales ---

  const setActiveSessionIdWithPersist = useCallback((id: string | null) => {
    setActiveSessionId(id);
    saveActiveSessionId(id);
    if (id) {
      const s = sessions.find(x => x.id === id);
      if (s) {
        setInvoiceItems(s.invoiceItems || []);
        setScannedItems(s.scannedItems || []);
        setColisMap(s.colis || {});
      }
    } else {
      setInvoiceItems([]); setScannedItems([]); setColisMap({});
    }
  }, [sessions]);

  const addSession = useCallback((sessionData) => {
    const newSession = { ...sessionData, id: sessionData.id || `SES-${Date.now()}`, scannedItems: [], colis: {} } as DeliverySession;
    setSessions(prev => { const next = [...prev, newSession]; saveSessions(next); return next; });
    setActiveSessionIdWithPersist(newSession.id);
    if (syncEnabled) enqueuePush('session', newSession, serverUrl, clientIdRef.current);
  }, [syncEnabled, serverUrl, sessions, setActiveSessionIdWithPersist]);

  const updateSession = useCallback((id: string, data: Partial<DeliverySession>) => {
    setSessions(prev => {
      const next = prev.map(s => s.id === id ? { ...s, ...data } : s);
      saveSessions(next);
      return next;
    });
    if (syncEnabled) {
      const updated = sessionsRef.current.find(s => s.id === id);
      if (updated) enqueuePush('session', { ...updated, ...data }, serverUrl, clientIdRef.current);
    }
  }, [syncEnabled, serverUrl]);

  const deleteSession = useCallback((id: string) => {
    setSessions(prev => { const next = prev.filter(s => s.id !== id); saveSessions(next); return next; });
    if (syncEnabled) enqueuePush('session-deleted', { id }, serverUrl, clientIdRef.current);
    if (activeSessionId === id) setActiveSessionIdWithPersist(null);
  }, [syncEnabled, serverUrl, activeSessionId, setActiveSessionIdWithPersist]);

  const closeSession = useCallback((id: string) => {
    viewDirtyRef.current = false;
    setSessions(prev => { const next = prev.map(s => s.id === id ? { ...s, closed: true, invoiceItems, scannedItems, colis: colisMap } : s); saveSessions(next); return next; });
    if (syncEnabled) {
      const cur = sessionsRef.current.find(s => s.id === id);
      if (cur) enqueuePush('session', { ...cur, closed: true, invoiceItems, scannedItems, colis: colisMap }, serverUrl, clientIdRef.current);
    }
  }, [syncEnabled, serverUrl, invoiceItems, scannedItems, colisMap]);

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
    <SyncContext.Provider value={{
      serverUrl, syncEnabled, syncConnected, lastSyncAt,
      setServerUrl: applyServerUrl, toggleSync, pullNow, forcePullNow, testConnection, autoDetect,
      _setApplyRemoteState: setApplyRemoteState,
      // ï¿½0tat global
      sessions, articles, clients, expediteurs,
      activeSessionId, setActiveSessionId: setActiveSessionIdWithPersist,
      invoiceItems, setInvoiceItems, scannedItems, setScannedItems, colisMap, setColisMap,
      // Mutations
      addSession, updateSession, deleteSession, closeSession, reopenSession,
      addArticle, updateArticle, deleteArticle,
      addClient, updateClient, deleteClient,
      addExpediteur, updateExpediteur, deleteExpediteur,
    }}>
      {children}
    </SyncContext.Provider>
  );
};

export const useSync = (): SyncContextType => {
  const context = useContext(SyncContext);
  if (!context) throw new Error('useSync must be used within a SyncProvider');
  return context;
};


