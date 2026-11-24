// SyncStatusContext — État de synchronisation haute fréquence (isolé pour éviter re-renders globaux)
import React, { createContext, useContext, useMemo, ReactNode } from 'react';
import { useGlobalSync } from './GlobalSyncContext';

interface SyncStatus {
  lastSyncAt: number | null;
  syncConnected: boolean;
  syncEnabled: boolean;
  serverUrl: string;
}

const SyncStatusContext = createContext<SyncStatus | null>(null);

interface SyncStatusProviderProps {
  children: ReactNode;
}

export const SyncStatusProvider: React.FC<SyncStatusProviderProps> = ({ children }) => {
  const { lastSyncAt, syncConnected, syncEnabled, serverUrl } = useGlobalSync();

  // useMemo pour stabiliser la référence - ne change que si les valeurs changent réellement
  const value = useMemo(() => ({
    lastSyncAt,
    syncConnected,
    syncEnabled,
    serverUrl,
  }), [lastSyncAt, syncConnected, syncEnabled, serverUrl]);

  return (
    <SyncStatusContext.Provider value={value}>
      {children}
    </SyncStatusContext.Provider>
  );
};

export const useSyncStatus = (): SyncStatus => {
  const context = useContext(SyncStatusContext);
  if (!context) throw new Error('useSyncStatus must be used within a SyncStatusProvider');
  return context;
};