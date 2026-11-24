import { vi } from 'vitest';

// Mock localStorage
const storage = new Map<string, string>();

Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    setItem: vi.fn((key: string, val: string) => storage.set(key, val)),
    removeItem: vi.fn((key: string) => storage.delete(key)),
    clear: vi.fn(() => storage.clear()),
    length: 0,
    key: vi.fn(() => null),
  },
  writable: true,
  configurable: true,
});

Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true },
  writable: true,
  configurable: true,
});

(globalThis as any).window = globalThis;
(globalThis as any).window.addEventListener = vi.fn();
(globalThis as any).window.removeEventListener = vi.fn();

// Deep mock for SyncProvider - avoids heavy sync initialization in tests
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

// Deep mock for AuthProvider - provides minimal user context
vi.mock('../services/AuthContext', () => ({
  useAuth: () => ({ user: { id: '1', role: 'ADMIN' }, logout: vi.fn() }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));

// Mock AlertDialogProvider - avoids context issues
vi.mock('../components/AlertDialog', () => ({
  useAlertDialog: () => ({ showAlert: vi.fn() }),
  AlertDialogProvider: ({ children }: { children: React.ReactNode }) => children,
}));

// Mock ExportReportModal to avoid importing heavy dependencies (jspdf, xlsx, date-fns)
vi.mock('../components/ExportReportModal', () => ({ ExportReportModal: () => null }));

// Mock heavy SessionList component
vi.mock('../components/SessionList', () => ({ SessionList: () => null }));

// Mock other heavy window components
vi.mock('../components/QuickSyncModal', () => ({ QuickSyncModal: () => null }));
vi.mock('../components/SettingsWindow', () => ({ SettingsWindow: () => null }));
vi.mock('../components/ArticleWindow', () => ({ ArticleWindow: () => null }));
vi.mock('../components/ClientWindow', () => ({ ClientWindow: () => null }));
vi.mock('../components/ExpediteurWindow', () => ({ ExpediteurWindow: () => null }));
vi.mock('../components/SessionFormWindow', () => ({ SessionFormWindow: () => null }));
vi.mock('../components/DownloadInvoiceTemplate', () => ({ DownloadInvoiceTemplate: () => null }));

beforeEach(() => {
  storage.clear();
});
