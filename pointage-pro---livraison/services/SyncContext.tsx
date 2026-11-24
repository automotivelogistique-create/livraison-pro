// SyncContext — Compatibility layer composing GlobalSyncContext + SessionDetailContext + SyncStatusContext
import React, { createContext, useContext, useMemo, ReactNode } from 'react';
import { GlobalSyncProvider, useGlobalSync } from './GlobalSyncContext';
import { SessionDetailProvider, useSessionDetail } from './SessionDetailContext';
import { SyncStatusProvider } from './SyncStatusContext';
import { DeliverySession, Article, Client, Expediteur, InvoiceItem, ScannedItem, ColisGroupLine } from '../types';
import { SyncState } from '../services/sync';

interface SyncContextType {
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

  sessions: DeliverySession[];
  articles: Article[];
  clients: Client[];
  expediteurs: Expediteur[];

  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
  invoiceItems: InvoiceItem[];
  setInvoiceItems: React.Dispatch<React.SetStateAction<InvoiceItem[]>>;
  scannedItems: ScannedItem[];
  setScannedItems: React.Dispatch<React.SetStateAction<ScannedItem[]>>;
  colisMap: Record<string, ColisGroupLine[]>;
  setColisMap: React.Dispatch<React.SetStateAction<Record<string, ColisGroupLine[]>>>;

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
  return (
    <GlobalSyncProvider>
      <SessionDetailProvider>
        <SyncStatusProvider>
          <SyncContextConsumer>{children}</SyncContextConsumer>
        </SyncStatusProvider>
      </SessionDetailProvider>
    </GlobalSyncProvider>
  );
};

const SyncContextConsumer: React.FC<{ children: ReactNode }> = ({ children }) => {
  const global = useGlobalSync();
  const detail = useSessionDetail();

  const value = useMemo((): SyncContextType => ({
    serverUrl: global.serverUrl,
    syncEnabled: global.syncEnabled,
    syncConnected: global.syncConnected,
    lastSyncAt: global.lastSyncAt,
    setServerUrl: global.setServerUrl,
    toggleSync: global.toggleSync,
    pullNow: global.pullNow,
    forcePullNow: global.forcePullNow,
    testConnection: global.testConnection,
    autoDetect: global.autoDetect,
    _setApplyRemoteState: global._setApplyRemoteState,

    sessions: global.sessions,
    articles: global.articles,
    clients: global.clients,
    expediteurs: global.expediteurs,

    activeSessionId: detail.activeSessionId,
    setActiveSessionId: detail.setActiveSessionId,
    invoiceItems: detail.invoiceItems,
    setInvoiceItems: detail.setInvoiceItems,
    scannedItems: detail.scannedItems,
    setScannedItems: detail.setScannedItems,
    colisMap: detail.colisMap,
    setColisMap: detail.setColisMap,

    addSession: global.addSession,
    updateSession: global.updateSession,
    deleteSession: global.deleteSession,
    closeSession: global.closeSession,
    reopenSession: global.reopenSession,

    addArticle: global.addArticle,
    updateArticle: global.updateArticle,
    deleteArticle: global.deleteArticle,

    addClient: global.addClient,
    updateClient: global.updateClient,
    deleteClient: global.deleteClient,

    addExpediteur: global.addExpediteur,
    updateExpediteur: global.updateExpediteur,
    deleteExpediteur: global.deleteExpediteur,
  }), [global, detail]);

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
};

export const useSync = (): SyncContextType => {
  const context = useContext(SyncContext);
  if (!context) throw new Error('useSync must be used within a SyncProvider');
  return context;
};

// Re-export for direct access to split contexts
export { GlobalSyncProvider, useGlobalSync } from './GlobalSyncContext';
export { SessionDetailProvider, useSessionDetail } from './SessionDetailContext';
export { SyncStatusProvider, useSyncStatus } from './SyncStatusContext';