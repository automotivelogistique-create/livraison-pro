/// <reference types="vitest/globals" />
import React from 'react';

// Mock all heavy dependencies before importing SessionsPage
vi.mock('../services/SyncContext', () => ({
  useSync: () => ({
    sessions: [],
    articles: [],
    clients: [],
    expediteurs: [],
    syncEnabled: false,
    syncConnected: false,
    lastSyncAt: null,
    serverUrl: '',
    setServerUrl: vi.fn(),
    toggleSync: vi.fn(),
    pullNow: vi.fn(),
    forcePullNow: vi.fn(),
    testConnection: vi.fn(),
    autoDetect: vi.fn(),
    _setApplyRemoteState: vi.fn(),
    activeSessionId: null,
    setActiveSessionId: vi.fn(),
    invoiceItems: [],
    setInvoiceItems: vi.fn(),
    scannedItems: [],
    setScannedItems: vi.fn(),
    colisMap: {},
    setColisMap: vi.fn(),
    addSession: vi.fn(),
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
    closeSession: vi.fn(),
    reopenSession: vi.fn(),
    addArticle: vi.fn(),
    updateArticle: vi.fn(),
    deleteArticle: vi.fn(),
    addClient: vi.fn(),
    updateClient: vi.fn(),
    deleteClient: vi.fn(),
    addExpediteur: vi.fn(),
    updateExpediteur: vi.fn(),
    deleteExpediteur: vi.fn(),
  }),
  SyncProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('../services/AuthContext', () => ({
  useAuth: () => ({ user: { id: '1', role: 'ADMIN' }, logout: vi.fn() }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('../components/AlertDialog', () => ({
  useAlertDialog: () => ({ showAlert: vi.fn() }),
  AlertDialogProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock('../components/SessionList', () => ({ SessionList: () => null }));
vi.mock('../components/QuickSyncModal', () => ({ QuickSyncModal: () => null }));
vi.mock('../components/SettingsWindow', () => ({ SettingsWindow: () => null }));
vi.mock('../components/ArticleWindow', () => ({ ArticleWindow: () => null }));
vi.mock('../components/ClientWindow', () => ({ ClientWindow: () => null }));
vi.mock('../components/ExpediteurWindow', () => ({ ExpediteurWindow: () => null }));
vi.mock('../components/SessionFormWindow', () => ({ SessionFormWindow: () => null }));
vi.mock('../components/DownloadInvoiceTemplate', () => ({ DownloadInvoiceTemplate: () => null }));
vi.mock('../components/ExportReportModal', () => ({ ExportReportModal: () => null }));

// Mock lucide-react to avoid icon issues
vi.mock('lucide-react', () => {
  const mockIcon = () => React.createElement('span', {}, 'icon');
  const icons = ['Plus', 'Menu', 'X', 'Truck', 'Settings', 'ScanLine', 'ClipboardList', 'LogOut', 'Users', 'Box', 'FileText', 'FileSpreadsheet', 'Loader2', 'CheckCircle', 'AlertTriangle', 'Package', 'CheckCircle2', 'CalendarDays', 'Building2', 'Pencil', 'Trash2', 'Lock', 'Unlock', 'Server', 'Search', 'Save', 'FileDown', 'Wifi', 'WifiOff', 'Check', 'ListPlus', 'Boxes', 'ArrowLeft', 'Download', 'ChevronRight', 'Activity', 'ChevronDown', 'Filter', 'ArrowUp', 'ArrowDown', 'ArrowUpDown', 'Save', 'ChevronDown'];
  const obj: Record<string, any> = {};
  icons.forEach(name => { obj[name] = mockIcon; });
  return obj;
});

describe('SessionsPage', () => {
  it('should import without error', async () => {
    const mod = await import('../components/SessionsPage');
    expect(typeof mod.SessionsPage).toBe('function');
    expect(mod.SessionsPage.name).toBe('SessionsPage');
  });
});