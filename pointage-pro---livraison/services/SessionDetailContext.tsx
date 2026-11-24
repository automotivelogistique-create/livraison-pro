// SessionDetailContext — Active session detail state (isolated re-renders)
// Syncs activeSessionId with GlobalSyncContext to ensure cross-device / private mode works
import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { useGlobalSync } from './GlobalSyncContext';
import { InvoiceItem, ScannedItem, ColisGroupLine, DeliverySession, PaletteState } from '../types';
import { loadSessionDetailState, loadActiveSessionId, saveActiveSessionId } from '../services/deliverySessions';
import { broadcastLocalSync, enqueuePush } from '../services/sync';
import { debounce } from './utils/debounce';

interface SessionDetailContextType {
  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
  invoiceItems: InvoiceItem[];
  setInvoiceItems: React.Dispatch<React.SetStateAction<InvoiceItem[]>>;
  scannedItems: ScannedItem[];
  setScannedItems: React.Dispatch<React.SetStateAction<ScannedItem[]>>;
  colisMap: Record<string, ColisGroupLine[]>;
  setColisMap: React.Dispatch<React.SetStateAction<Record<string, ColisGroupLine[]>>>;
  sessions: DeliverySession[];
}

const SessionDetailContext = createContext<SessionDetailContextType | undefined>(undefined);

interface SessionDetailProviderProps {
  children: ReactNode;
}

export const SessionDetailProvider: React.FC<SessionDetailProviderProps> = ({ children }) => {
  const {
    sessions,
    syncEnabled,
    serverUrl,
    activeSessionId: globalActiveSessionId,
    setActiveSessionId: setGlobalActiveSessionId,
  } = useGlobalSync();

  // Local state for detail data (invoiceItems, scannedItems, colisMap)
  // activeSessionId is now synced from GlobalSyncContext (source of truth)
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(() => loadActiveSessionId());
  const [invoiceItems, setInvoiceItemsRaw] = useState<InvoiceItem[]>(() => loadSessionDetailState().invoiceItems);
  const [scannedItems, setScannedItemsRaw] = useState<ScannedItem[]>(() => loadSessionDetailState().scannedItems);
  const [colisMap, setColisMapRaw] = useState<Record<string, ColisGroupLine[]>>(() => loadSessionDetailState().colis);

  const clientIdRef = useRef<string | null>(null);
  const viewDirtyRef = useRef(false);
  const syncPendingRef = useRef(false);
  const syncingFromLocalRef = useRef(false);
  const hasMountedRef = useRef(false);
  const mirroringRemoteRef = useRef(false);

  const sessionsRef = useRef<DeliverySession[]>([]);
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
  }, []);

  // Sync local activeSessionId with GlobalSyncContext's activeSessionId
  // This ensures private/incognito mode gets the active session from server-pulled data
  useEffect(() => {
    if (globalActiveSessionId !== activeSessionId) {
      setActiveSessionIdState(globalActiveSessionId);
      // Also persist to localStorage for consistency
      saveActiveSessionId(globalActiveSessionId);

      // Trigger mirror effect for the new active session
      if (globalActiveSessionId) {
        const s = sessions.find(x => x.id === globalActiveSessionId);
        if (s) {
          mirroringRemoteRef.current = true;
          try {
            setInvoiceItemsRaw(s.invoiceItems || []);
            setScannedItemsRaw(s.scannedItems || []);
            setColisMapRaw(s.colis || {});
          } finally {
            mirroringRemoteRef.current = false;
          }
        }
      } else {
        setInvoiceItemsRaw([]);
        setScannedItemsRaw([]);
        setColisMapRaw({});
      }
    }
  }, [globalActiveSessionId, sessions, setInvoiceItemsRaw, setScannedItemsRaw, setColisMapRaw]);

  const setInvoiceItems = useCallback((updater: InvoiceItem[] | ((prev: InvoiceItem[]) => InvoiceItem[])) => {
    if (!mirroringRemoteRef.current) viewDirtyRef.current = true;
    setInvoiceItemsRaw(prev => typeof updater === 'function' ? updater(prev) : updater);
  }, []);

  const setScannedItems = useCallback((updater: ScannedItem[] | ((prev: ScannedItem[]) => ScannedItem[])) => {
    if (!mirroringRemoteRef.current) viewDirtyRef.current = true;
    setScannedItemsRaw(prev => typeof updater === 'function' ? updater(prev) : updater);
  }, []);

  const setColisMap = useCallback((updater: Record<string, ColisGroupLine[]> | ((prev: Record<string, ColisGroupLine[]>) => Record<string, ColisGroupLine[]>)) => {
    if (!mirroringRemoteRef.current) viewDirtyRef.current = true;
    setColisMapRaw(prev => typeof updater === 'function' ? updater(prev) : updater);
  }, []);

  const setActiveSessionIdWithPersist = useCallback((id: string | null) => {
    setActiveSessionIdState(id);
    saveActiveSessionId(id);
    // Also sync to GlobalSyncContext so it's the single source of truth
    setGlobalActiveSessionId(id);

    if (id) {
      const s = sessions.find(x => x.id === id);
      if (s) {
        setInvoiceItemsRaw(s.invoiceItems || []);
        setScannedItemsRaw(s.scannedItems || []);
        setColisMapRaw(s.colis || {});
      }
    } else {
      setInvoiceItemsRaw([]); setScannedItemsRaw([]); setColisMapRaw({});
    }
  }, [sessions, setGlobalActiveSessionId]);

  // Dirty-write effect: persist local changes to sessions + push immédiat au serveur
  useEffect(() => {
    if (!hasMountedRef.current) { hasMountedRef.current = true; return; }
    if (!viewDirtyRef.current) return;
    if (!activeSessionId) return;
    viewDirtyRef.current = false;
    const session = sessions.find(s => s.id === activeSessionId);
    if (!session) return;
    const updated = { ...session, invoiceItems, scannedItems, colis: colisMap, paletteStates: session.paletteStates };
    const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
    // Save to localStorage (global context will pick up via its own sessions state)
    // We don't call setSessions here to avoid re-render loop
    syncingFromLocalRef.current = true;
    syncPendingRef.current = true;
    broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, ...updated } });

    // Push immédiat vers le serveur si connecté
    if (syncEnabled && serverUrl && clientIdRef.current) {
      enqueuePush('session', updated, serverUrl, clientIdRef.current);
    }
  }, [activeSessionId, invoiceItems, scannedItems, colisMap, sessions, syncEnabled, serverUrl]);

  // Mirror effect: sync session active vers état local quand sessions change
  useEffect(() => {
    if (!activeSessionId) return;
    if (syncingFromLocalRef.current) return;
    const s = sessions.find(x => x.id === activeSessionId);
    if (s) {
      mirroringRemoteRef.current = true;
      try {
        setInvoiceItemsRaw(s.invoiceItems || []);
        setScannedItemsRaw(s.scannedItems || []);
        setColisMapRaw(s.colis || {});
      } finally {
        mirroringRemoteRef.current = false;
      }
    }
  }, [sessions, activeSessionId]);

  return (
    <SessionDetailContext.Provider value={{
      activeSessionId,
      setActiveSessionId: setActiveSessionIdWithPersist,
      invoiceItems,
      setInvoiceItems,
      scannedItems,
      setScannedItems,
      colisMap,
      setColisMap,
      sessions,
    }}>
      {children}
    </SessionDetailContext.Provider>
  );
};

export const useSessionDetail = (): SessionDetailContextType => {
  const context = useContext(SessionDetailContext);
  if (!context) throw new Error('useSessionDetail must be used within a SessionDetailProvider');
  return context;
};