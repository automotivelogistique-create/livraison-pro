import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { ArrowLeft, Printer, FileText, FileSpreadsheet, Menu, ChevronDown, LogOut, List, ScanLine, History, MoreVertical, Settings, RefreshCw } from 'lucide-react';
import { Printer as CapPrinter } from '@capgo/capacitor-printer';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

// Une �tiquette peut �tre scann�e plusieurs fois d'affil�e avec des donn�es identiques :
// chaque scan doit produire un colis distinct. Le compteur garantit des IDs uniques m�me
// pour des scans dans la m�me milliseconde (aucun doublon fusionn� par identifiant).
let scanIdCounter = 0;
const nextScanId = (): string => `${Date.now()}-${(scanIdCounter++).toString(36)}`;

// Helper to reduce scanned items by quantity (LIFO)
function reduceScansByQty(
  scans: ScannedItem[],
  key: string,
  qtyToRemove: number
): { newScans: ScannedItem[]; removedScanIds: string[] } {
  const [cableCode, orderNumber] = key.split('-');

  const matchingScans = scans
    .filter(s => s.cableCode === cableCode && s.orderNumber === orderNumber)
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  if (matchingScans.length === 0 || qtyToRemove <= 0) {
    return { newScans: scans, removedScanIds: [] };
  }

  let remaining = qtyToRemove;
  const scansToRemove = new Set<string>();
  const scansToReduce = new Map<string, number>();
  const removedScanIds: string[] = [];

  for (const scan of matchingScans) {
    if (remaining <= 0) break;
    if (scan.quantity <= remaining) {
      scansToRemove.add(scan.id);
      removedScanIds.push(scan.id);
      remaining -= scan.quantity;
    } else {
      scansToReduce.set(scan.id, scan.quantity - remaining);
      remaining = 0;
    }
  }

  // Cap at 0: if removed qty > scanned qty, remove all matching scans
  if (remaining > 0) {
    matchingScans.forEach(s => {
      scansToRemove.add(s.id);
      if (!removedScanIds.includes(s.id)) removedScanIds.push(s.id);
    });
    scansToReduce.clear();
  }

  return {
    newScans: scans
      .filter(s => !scansToRemove.has(s.id))
      .map(s => scansToReduce.has(s.id) ? { ...s, quantity: scansToReduce.get(s.id)! } : s),
    removedScanIds,
  };
}

// Feedback haptique + sonore sur scan autoris� et stock�
const triggerScanFeedback = async () => {
  try {
    // Vibration (haptics)
    await Haptics.impact({ style: ImpactStyle.Medium });
    // Bip sonore via Web Audio API (simple beep)
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);
    oscillator.type = 'sine';
    oscillator.frequency.value = 880; // La5
    gainNode.gain.value = 0.3;
    oscillator.start();
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
    oscillator.stop(ctx.currentTime + 0.15);
  } catch {
    // Silencieux si haptics/audio non dispo (web, navigateur sans permission)
  }
};

import { BarcodeScanner } from './components/BarcodeScanner';
import { useAlertDialog } from './components/AlertDialog';
import { ReconciliationTable } from './components/ReconciliationTable';
import { ManualAddModal } from './components/ManualAddModal';
import { HistoryModal } from './components/HistoryModal';
import { StatsCards } from './components/StatsCards';
import { SessionList } from './components/SessionList';
import { ArticleWindow } from './components/ArticleWindow';
import { ClientWindow } from './components/ClientWindow';
import { ExpediteurWindow } from './components/ExpediteurWindow';
import { InvoiceItem, ScannedItem, ReconciliationStatus, DeliverySession, Article, Client, Expediteur, ColisGroupLine } from './types';
import { getSessionStatus, SESSION_STATUS_META, loadSessions, saveSessions, loadSessionDetailState, loadActiveSessionId, saveActiveSessionId, SESSIONS_STORAGE_KEY } from './services/deliverySessions';
import { loadArticles, saveArticles, getArticleByCode } from './services/articles';
import { loadClients, saveClients } from './services/clients';
import { loadExpediteurs, saveExpediteurs } from './services/expediteurs';
import { computeColisGroups } from './services/colis';
import { parseBarcodeString } from './services/utils/parseBarcode';
import { QuickSyncModal } from './components/QuickSyncModal';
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
  SyncState,
  setupCapacitorAppStateListener,
   broadcastLocalSync,
   normalizeServerUrl,
   resetPullGuard,
} from './services/sync';
import {
  ensureDefaultAdmin,
  verifyLogin,
  getCurrentUser,
  setCurrentUser,
} from './services/auth';
import { LoginScreen } from './components/LoginScreen';
import { AppLayout, PpNav } from './components/AppLayout';
import { downloadInvoiceTemplate } from './components/DownloadInvoiceTemplate';
import { getCompanyName } from './services/settings';
import { SettingsWindow } from './components/SettingsWindow';
import { MobileHomeScreen } from './components/MobileHomeScreen';
import { BottomNavBar } from './components/BottomNavBar';
import { can } from './services/permissions';

type View = 'HOME' | 'SESSION_LIST' | 'SCAN_LIST' | 'SESSION';

const ALL_PALETTES = 'TOUTES';

const PALETTE_STORAGE_KEY = 'pointagepro_palette';

function loadPersistedPalette(sessionId: string | null): string {
  if (!sessionId) return ALL_PALETTES;
  try {
    const raw = sessionStorage.getItem(`${PALETTE_STORAGE_KEY}_${sessionId}`);
    if (raw && raw !== ALL_PALETTES) return raw;
  } catch { /* ignore */ }
  return ALL_PALETTES;
}

function savePersistedPalette(sessionId: string | null, palette: string) {
  if (!sessionId) return;
  try {
    sessionStorage.setItem(`${PALETTE_STORAGE_KEY}_${sessionId}`, palette);
  } catch { /* ignore */ }
}

const isNativeApp = (): boolean => !!(window as any).Capacitor?.isNativePlatform?.();

// D�tection mobile : Capacitor (APK) ou �cran < 768px
const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState<boolean>(() => isNativeApp() || (typeof window !== 'undefined' && window.innerWidth < 768));
  useEffect(() => {
    const onResize = () => setIsMobile(isNativeApp() || window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return isMobile;
};

// Fusion d�terministe de deux �tats de session (local d'abord, distant ensuite) :
//  - scannedItems : union par id (ordre local conserv�, �l�ments distants ajout�s à la fin)
//  - invoiceItems : union par id
//  - colis        : fusion par cl� (local prioritaire par cl�)
//  - _pruneScanIds / _pruneInvoiceIds : suppressions propag�es par le serveur ;
//    un �l�ment supprim� ailleurs ne r�appara�t pas chez les autres clients.
const mergeSessionData = (
  local: { invoiceItems: InvoiceItem[]; scannedItems: ScannedItem[]; colis?: Record<string, ColisGroupLine[]> },
  remote: { invoiceItems?: InvoiceItem[]; scannedItems?: ScannedItem[]; colis?: Record<string, ColisGroupLine[]>; _pruneScanIds?: string[]; _pruneInvoiceIds?: string[] }
) => {
  const pruneScans = new Set(remote._pruneScanIds || []);
  const pruneInvs = new Set(remote._pruneInvoiceIds || []);
  const scanMap = new Map<string, ScannedItem>();
  (local.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
  });
  (remote.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id) && !scanMap.has(s.id)) scanMap.set(s.id, s);
  });
  const invMap = new Map<string, InvoiceItem>();
  (local.invoiceItems || []).forEach((i) => {
    if (!pruneInvs.has(i.id)) invMap.set(i.id, i);
  });
  (remote.invoiceItems || []).forEach((i) => {
    if (!pruneInvs.has(i.id) && !invMap.has(i.id)) invMap.set(i.id, i);
  });
  return {
    invoiceItems: Array.from(invMap.values()),
    scannedItems: Array.from(scanMap.values()),
    colis: { ...(remote.colis || {}), ...(local.colis || {}) },
  };
};

// Fusion d'une liste d'entit�s par id (locale d'abord, distante ensuite)
const mergeById = <T extends { id: string }>(local: T[], remote?: T[]): T[] => {
  if (!remote || remote.length === 0) return local;
  const map = new Map<string, T>();
  remote.forEach((x) => map.set(x.id, x));
  local.forEach((x) => {
    if (!map.has(x.id)) map.set(x.id, x);
  });
  return Array.from(map.values());
};

function App() {
  const isMobile = useIsMobile();
  const [view, setView] = useState<View>('HOME');
  const [sessions, setSessions] = useState<DeliverySession[]>(loadSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => loadActiveSessionId());
  const [currentPalette, setCurrentPalette] = useState<string>(ALL_PALETTES);
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>(() => loadSessionDetailState().invoiceItems);
  const [scannedItems, setScannedItems] = useState<ScannedItem[]>(() => loadSessionDetailState().scannedItems);
  const [articles, setArticles] = useState<Article[]>(loadArticles);
  const [clients, setClients] = useState<Client[]>(loadClients);
  const [expediteurs, setExpediteurs] = useState<Expediteur[]>(loadExpediteurs);
  const [showArticles, setShowArticles] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [showExpediteurs, setShowExpediteurs] = useState(false);
  const [selectedExpediteurId, setSelectedExpediteurId] = useState<string>(() => {
    try {
      return localStorage.getItem('pointagepro_selected_expediteur') || '';
    } catch {
      return '';
    }
  });
  const [printPalette, setPrintPalette] = useState<string | null>(null);
  const [colisMap, setColisMap] = useState<Record<string, ColisGroupLine[]>>(() => loadSessionDetailState().colis);
  const [prepareBy, setPrepareBy] = useState<string>(() => {
    try {
      return localStorage.getItem('pointagepro_prepare_by') || '';
    } catch {
      return '';
    }
  });

  // -- AUTH: �cran login au d�marrage --
  const [currentUser, setCurrentUserState] = useState<any>(() => {
    ensureDefaultAdmin();
    return getCurrentUser();
  });
  const { showAlert } = useAlertDialog();
const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showAdminMenu, setShowAdminMenu] = useState<boolean>(false);
  const [showActionMenu, setShowActionMenu] = useState<boolean>(false);
  const adminMenuRef = useRef<HTMLDivElement>(null);
  const [showSyncModal, setShowSyncModal] = useState<boolean>(false);
  const [newSessionSignal, setNewSessionSignal] = useState<number>(0);

  // Fermer le menu admin au clic à l'ext�rieur
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (adminMenuRef.current && !adminMenuRef.current.contains(e.target as Node)) {
        setShowAdminMenu(false);
      }
    };
    if (showAdminMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showAdminMenu]);

  // -- SYNCHRONISATION SERVEUR --
  const [serverUrl, setServerUrlState] = useState<string>(() => getServerUrl());
  const [serverDraft, setServerDraft] = useState<string>(() => getServerUrl());
  const [syncEnabled, setSyncEnabledState] = useState<boolean>(() => isSyncEnabled());
  const [syncConnected, setSyncConnected] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  // Autod�tection de l'IP du serveur au premier lancement si aucune IP n'est configur�e
  useEffect(() => {
    if (!serverUrl) {
      autoDetectServerUrl().then((detected) => {
        if (detected) {
          applyServerUrl(detected);
          toggleSync(true);
        }
      });
    }
  }, []);
  // Identifiant unique de ce client (anti-�cho SSE + suivi c�t� serveur)
  const clientIdRef = useRef<string | null>(null);

  // Initialize clientIdRef on mount
  useEffect(() => {
    if (clientIdRef.current === null) {
      try {
        let id = localStorage.getItem('pointagepro_client_id');
        if (!id) {
          id = `client-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
          localStorage.setItem('pointagepro_client_id', id);
        }
        clientIdRef.current = id;
      } catch {
        clientIdRef.current = `client-${Date.now()}`;
      }
    }
  }, []);

  // Marqueur « l'utilisateur vient de modifier la session active » � push temps r�el
  const viewDirtyRef = useRef(false);
  const syncPendingRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);
  const mirrorPendingRef = useRef(false);
  // Guard: prevents persistence effect from overwriting localStorage on first render
  const hasMountedRef = useRef(false);

  // Applique l'URL saisie (bouton "Enregistrer") -> ne red�clenche SSE qu'ici
  const applyServerUrl = (url: string) => {
    const normalized = normalizeServerUrl(url.trim());
    setServerUrl(normalized);
    setServerUrlState(normalized);
    setServerDraft(normalized);
  };

  // Active/d�sactive la synchro
  const toggleSync = (on: boolean) => {
    setSyncEnabled(on);
    setSyncEnabledState(on);
  };

  const handleLogin = (username: string, password: string): boolean => {
    const u = verifyLogin(username, password);
    if (u) {
      setCurrentUser(u);
      setCurrentUserState(u);
      return true;
    }
    return false;
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setCurrentUserState(null);
  };

  // Fusionne un �tat distant dans l'�tat local (jamais de perte locale)
  const applyRemoteState = useCallback((remote: SyncState) => {
    if (!remote) return;
    setSessions(prev => {
      const merged = [...prev];
      (remote.sessions || []).forEach((rs) => {
        const idx = merged.findIndex((s) => s.id === rs.id);
        if (idx >= 0) {
          const local = merged[idx];
          const pair = mergeSessionData(local, rs);
          merged[idx] = {
            ...rs,
            ...local,
            invoiceItems: pair.invoiceItems,
            scannedItems: pair.scannedItems,
            colis: pair.colis,
          };
        } else {
          merged.push(rs);
        }
      });
      saveSessions(merged);
      return merged;
    });
    setArticles(prev => { const next = mergeById(prev, remote.articles); saveArticles(next); return next; });
    setClients(prev => { const next = mergeById(prev, remote.clients); saveClients(next); return next; });
    setExpediteurs(prev => { const next = mergeById(prev, remote.expediteurs); saveExpediteurs(next); return next; });
  }, []);

  // Pull garanti au montage (une seule fois, source de vérité = serveur PostgreSQL)
      // Puis démarre SSE avec handlers reconnect/resume qui font aussi pullState
      useEffect(() => {
        let cancelled = false;
        let unsub: (() => void) | null = null;
        setPushContext(serverUrl, clientIdRef.current);
        (async () => {
          try {
            await flushNow();
            resetPullGuard();
            console.log('[App] Pull initial - serverUrl:', serverUrl);
            const remote = await pullState(serverUrl);
            console.log('[App] Pull initial result:', remote ? { sessions: remote.sessions?.length, articles: remote.articles?.length } : 'null');
            if (!cancelled && remote) {
              // Le serveur est la source de vérité : on applique l'état distant
              applyRemoteState(remote);
            }
          } catch (e) {
            console.error('[App] Pull initial error:', e);
          }
          // Démarrer SSE APRÈS le pull initial pour éviter les doublons
          if (syncEnabled && !cancelled) {
            unsub = subscribeSSE(
            serverUrl,
            (data) => {
              const { type, payload } = data;
              if (type === 'session' || type === 'session-deleted' || type === 'article' || type === 'client' || type === 'expediteur' || type === 'article-deleted' || type === 'client-deleted' || type === 'expediteur-deleted' || type === 'full') {
                setLastSyncAt(Date.now());
              }
              if (type === 'session' && payload) {
                setSessions(prev => {
                  const idx = prev.findIndex((s) => s.id === payload.id);
                  if (idx < 0) {
                    const next = [payload, ...prev];
                    saveSessions(next);
                    return next;
                  }
                  const local = prev[idx];
                  const pair = mergeSessionData(local, payload);
                  const merged = {
                    ...payload,
                    ...local,
                    invoiceItems: pair.invoiceItems,
                    scannedItems: pair.scannedItems,
                    colis: pair.colis,
                  };
                  const next = prev.map((s) => (s.id === payload.id ? merged : s));
                  saveSessions(next);
                  if (activeSessionIdRef.current === payload.id) {
                    mirrorPendingRef.current = true;
                  }
                  return next;
                });
              } else if (type === 'session-deleted' && payload) {
                setSessions(prev => {
                  const next = prev.filter((s) => s.id !== payload.id);
                  saveSessions(next);
                  return next;
                });
                if (activeSessionIdRef.current === payload.id) {
                  setView('SESSION_LIST');
                  setActiveSessionId(null);
                  saveActiveSessionId(null);
                }
              } else if (type === 'article' && payload) {
                setArticles((prev) => { const next = mergeById(prev, [payload]); saveArticles(next); return next; });
              } else if (type === 'client' && payload) {
                setClients((prev) => { const next = mergeById(prev, [payload]); saveClients(next); return next; });
              } else if (type === 'expediteur' && payload) {
                setExpediteurs((prev) => { const next = mergeById(prev, [payload]); saveExpediteurs(next); return next; });
              } else if (type === 'article-deleted' && payload) {
                setArticles(prev => { const next = prev.filter(a => a.id !== payload.id); saveArticles(next); return next; });
              } else if (type === 'client-deleted' && payload) {
                setClients(prev => { const next = prev.filter(c => c.id !== payload.id); saveClients(next); return next; });
              } else if (type === 'expediteur-deleted' && payload) {
                setExpediteurs(prev => { const next = prev.filter(e => e.id !== payload.id); saveExpediteurs(next); return next; });
              } else if (type === 'full' && payload) {
                applyRemoteState(payload);
              }
            },
            {
              clientId: clientIdRef.current,
              onStatus: (connected) => setSyncConnected(connected),
              onReconnect: () => {
                flushNow().then(async () => {
                  const remote = await pullState(serverUrl);
                  if (remote) applyRemoteState(remote);
                });
              },
              onResume: () => {
                flushNow().then(async () => {
                  const remote = await pullState(serverUrl);
                  if (remote) applyRemoteState(remote);
                });
              },
            }
          );
        }
      })();
      return () => {
        cancelled = true;
        if (unsub) unsub();
      };
    }, []); // Une seule fois au montage

  // Miroir : copie les donn�es distantes fusionn�es dans l'�cran de session actif
  useEffect(() => {
    if (!mirrorPendingRef.current) return;
    mirrorPendingRef.current = false;
    const s = sessions.find((x) => x.id === activeSessionId);
    if (!s) return;
    setInvoiceItems(s.invoiceItems);
    setScannedItems(s.scannedItems);
    setColisMap(s.colis || {});
  }, [sessions, activeSessionId]);

  // Persistence locale (TOUJOURS, m�me si sync d�sactiv�e)
  useEffect(() => {
    if (!hasMountedRef.current) { hasMountedRef.current = true; return; }
    if (!viewDirtyRef.current) return;
    if (!activeSessionId) return;
    viewDirtyRef.current = false;
    const session = sessions.find((s) => s.id === activeSessionId);
    if (!session) return;
    const updated = { ...session, invoiceItems, scannedItems, colis: colisMap, paletteStates };
    const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
    saveSessions(next);
    setSessions(next);
    syncPendingRef.current = true;
    broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, ...updated } });
  }, [activeSessionId, invoiceItems, scannedItems, colisMap, paletteStates, sessions]);

  // Push serveur (uniquement si sync activ�e)
  useEffect(() => {
    if (!syncEnabled || !activeSessionId) return;
    if (!syncPendingRef.current) return;
    syncPendingRef.current = false;
    const session = sessions.find((s) => s.id === activeSessionId);
    if (!session) return;
    enqueuePush('session', session, serverUrl, clientIdRef.current);
    flushNow();
  }, [syncEnabled, serverUrl, activeSessionId, sessions]);

  // Push vers le serveur via la file s�quentielle (aucune perte m�me en rafale)
  const schedulePush = useCallback(
    (type: 'session' | 'article' | 'client' | 'expediteur' | 'session-deleted' | 'article-deleted' | 'client-deleted' | 'expediteur-deleted', payload: any) => {
      if (!syncEnabled) return;
      enqueuePush(type, payload, serverUrl, clientIdRef.current);
    },
    [syncEnabled, serverUrl]
  );

  const activeSession = sessions.find(s => s.id === activeSessionId) || null;
  const paletteStates = useMemo(() => {
    return activeSession?.paletteStates || {};
  }, [activeSession?.paletteStates]);

  // Restore session from localStorage on mount
  useEffect(() => {
    if (activeSessionId && sessions.length > 0) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        setInvoiceItems(session.invoiceItems || []);
        setScannedItems(session.scannedItems || []);
        setColisMap(session.colis || {});
        setCurrentPalette(loadPersistedPalette(activeSessionId));
        setView('SESSION');
      } else {
        // Session ID exists but not found in local sessions - clear it
        saveActiveSessionId(null);
        setActiveSessionId(null);
      }
    }
  }, [activeSessionId, sessions]);

  // Persiste le choix de palette localement (sessionStorage, propre à cet appareil/poste)
  useEffect(() => {
    if (activeSessionId) {
      savePersistedPalette(activeSessionId, currentPalette);
    }
  }, [currentPalette, activeSessionId]);

  // Ref miroir de l'id actif (accessible dans les callbacks SSE sans d�pendance)
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
    if (!activeSessionId) viewDirtyRef.current = false;
  }, [activeSessionId]);

  // -- SESSIONS: CRUD avec persistance locale --
  const handleAddSession = (data: { client: string; date: string; expediteurId: string; invoiceNumber: string; prepareBy: string; paletteCount?: number; invoiceItems: InvoiceItem[] }) => {
    setSessions(prev => {
      const next = [...prev, {
        id: `SES-${Date.now()}`,
        date: data.date,
        client: data.client,
        invoiceNumber: data.invoiceNumber || undefined,
        expediteurId: data.expediteurId || undefined,
        prepareBy: data.prepareBy || undefined,
        paletteCount: data.paletteCount || 1,
        invoiceItems: data.invoiceItems,
        scannedItems: [],
      } as DeliverySession];
      saveSessions(next);
      schedulePush('session', next[next.length - 1]);
      return next;
    });
  };

  const handleUpdateSession = (id: string, data: { client: string; date: string; expediteurId: string; invoiceNumber: string; prepareBy: string; paletteCount?: number; invoiceItems: InvoiceItem[] }) => {
    setSessions(prev => {
      const next = prev.map(s =>
        s.id === id
          ? {
              ...s,
              client: data.client,
              date: data.date,
              expediteurId: data.expediteurId || undefined,
              invoiceNumber: data.invoiceNumber || undefined,
              prepareBy: data.prepareBy || undefined,
              paletteCount: data.paletteCount || 1,
              invoiceItems: data.invoiceItems,
            }
          : s
      );
      saveSessions(next);
      const updated = next.find(s => s.id === id);
      if (updated) schedulePush('session', updated);
      return next;
    });
  };

  const handleDeleteSession = (id: string) => {
    setSessions(prev => {
      const next = prev.filter(s => s.id !== id);
      saveSessions(next);
      schedulePush('session-deleted', { id });
      return next;
    });
    if (activeSessionId === id) {
      setActiveSessionId(null);
      saveActiveSessionId(null);
      setView('SESSION_LIST');
    }
  };

  const handleCloseSession = (id: string) => {
    viewDirtyRef.current = false;
    setSessions(prev => {
      const next = prev.map(s =>
        s.id === id
          ? { ...s, closed: true, invoiceItems, scannedItems, paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined, colis: colisMap }
          : s
      );
      saveSessions(next);
      return next;
    });
    
    const cur = sessions.find(s => s.id === id);
    if (cur) {
      const updated = {
        ...cur,
        closed: true,
        invoiceItems,
        scannedItems,
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined,
        colis: colisMap,
        paletteStates,
      };
      if (syncEnabled) enqueuePush('session', updated, serverUrl, clientIdRef.current);
    }
  };

  const handleReopenSession = (id: string) => {
    setSessions(prev => {
      const next = prev.map(s => (s.id === id ? { ...s, closed: false } : s));
      saveSessions(next);
      const updated = next.find(s => s.id === id);
      if (updated) schedulePush('session', updated);
      return next;
    });
  };

  const isClosed = !!activeSession?.closed;

  // -- LOGIC: Reconciliation --
  // La quantit� effective d'une ligne est la quantit� scann�e, sauf si les colis
  // ont �t� modifi�s manuellement (nb colis � qt�/colis) : c'est alors la quantit�
  // des colis qui fait foi, ce qui peut faire changer le statut (MATCH/PARTIAL/...).
  const reconciliationData = useMemo(() => {
    const qtyByKey = new Map<string, number>();
    scannedItems.forEach(scan => {
      const key = `${scan.cableCode}-${scan.orderNumber}`;
      qtyByKey.set(key, (qtyByKey.get(key) || 0) + scan.quantity);
    });

    Object.entries(colisMap).forEach(([key, lines]: [string, ColisGroupLine[]]) => {
      qtyByKey.set(key, lines.reduce((a, l) => a + l.nbColis * l.qtyPerColis, 0));
    });

    const statusByKey = new Map<string, ReconciliationStatus>();

    invoiceItems.forEach(inv => {
      const key = `${inv.cableCode}-${inv.orderNumber}`;
      const scannedQuantity = qtyByKey.get(key) || 0;
      const status: ReconciliationStatus['status'] =
        scannedQuantity === inv.expectedQuantity
          ? 'MATCH'
          : scannedQuantity > inv.expectedQuantity
            ? 'EXTRA'
            : scannedQuantity === 0
              ? 'MISSING'
              : 'PARTIAL';
      statusByKey.set(key, {
        item: inv,
        scannedQuantity,
        status,
        diff: scannedQuantity - inv.expectedQuantity
      });
    });

    qtyByKey.forEach((qty, key) => {
      if (statusByKey.has(key) || qty <= 0) return;
      const idx = key.lastIndexOf('-');
      const cableCode = key.slice(0, idx);
      const orderNumber = key.slice(idx + 1);
      statusByKey.set(key, {
        item: { id: `EXTRA-${key}`, cableCode, orderNumber, expectedQuantity: 0 },
        scannedQuantity: qty,
        status: 'EXTRA',
        diff: qty
      });
    });

    return Array.from(statusByKey.values());
  }, [invoiceItems, scannedItems, colisMap]);

  // -- LOGIC: Stats --
  const totalExpected = useMemo(() => invoiceItems.reduce((acc, curr) => acc + curr.expectedQuantity, 0), [invoiceItems]);
  const totalScanned = useMemo(() => scannedItems.reduce((acc, curr) => acc + curr.quantity, 0), [scannedItems]);
  const errorCount = useMemo(() => reconciliationData.filter(r => r.status !== 'MATCH' && r.status !== 'EXTRA').length, [reconciliationData]);
  const partialCount = useMemo(() => reconciliationData.filter(r => r.status === 'PARTIAL').length, [reconciliationData]);
  const missingCount = useMemo(() => reconciliationData.filter(r => r.status === 'MISSING').length, [reconciliationData]);
  const distinctPalettes = useMemo(() => new Set(scannedItems.map(i => i.paletteId).filter(Boolean)).size, [scannedItems]);

  // -- LOGIC: New KPI � article-count-based progression --
  const totalArticleCount = useMemo(() => invoiceItems.length, [invoiceItems]);
  const closedArticleCount = useMemo(
    () => reconciliationData.filter(r => r.status === 'MATCH' || r.status === 'EXTRA').length,
    [reconciliationData]
  );
  const extraCount = useMemo(
    () => reconciliationData.filter(r => r.status === 'EXTRA' && r.diff > 0).length,
    [reconciliationData]
  );
  const addedCount = useMemo(
    () => reconciliationData.filter(r => r.item.id.startsWith('EXTRA-')).length,
    [reconciliationData]
  );
  const totalPalettes = useMemo(() => activeSession?.paletteCount || Math.max(1, distinctPalettes), [activeSession?.paletteCount, distinctPalettes]);
  const scannedPaletteCount = distinctPalettes;
  const progress = totalArticleCount > 0 ? Math.round((closedArticleCount / totalArticleCount) * 100) : 0;

  // -- LOGIC: Palettes d�finies pour la session (PAL-001 ⬦ PAL-0NN) --
  // Le nombre de palettes est fix� à la cr�ation/modification de la session :
  // impossible d'en utiliser plus que ce nombre.
  const paletteList = useMemo(() => {
    const count = activeSession?.paletteCount || Math.max(1, distinctPalettes);
    return Array.from({ length: count }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`);
  }, [activeSession?.paletteCount, distinctPalettes]);

  // Colis (�tiquettes) regroup�s par ligne (code c�ble + n° ordre)
  const colisByRow = useMemo(() => {
    const result: Record<string, ColisGroupLine[]> = {};
    computeColisGroups(scannedItems).forEach(g => {
      const key = `${g.cableCode}-${g.orderNumber}`;
      if (!result[key]) result[key] = [];
      result[key].push({ qtyPerColis: g.qtyPerColis, nbColis: g.nbColis });
    });
    return result;
  }, [scannedItems]);

  // -- LOGIC: Colis de la palette à imprimer (scann�s + modifications manuelles synchronis�es) --
  // Regroupe les lignes de m�me article, m�me N° d'ordre et m�me quantit� par colis.
  // Chaque groupe produit une seule ligne agr�g�e:
  //  - nbColis = nombre de colis accumul�s
  //  - qtyPerColis = quantit� unitaire par colis
  //  - totalQty = nbColis � qtyPerColis
  // Tous les types de codes sont conserv�s tels quels (aucune conversion) :
  //  - codes pr�sents dans le catalogue articles : d�signation + poids
  //  - codes non r�f�renc�s (article non �tiquet� / code d'un autre type) : affich�s quand m�me, poids '-'
  // Les lignes de colisage manuelles sont prises en compte dans tous les �tats :
  //  - sans palette : appliqu�es à toutes les palettes (anciennes saisies)
  //  - avec palette : appliqu�es uniquement à la palette imprim�e
  //  - ajout�es pour un code/ordre sans �tiquette scann�e dans la palette : ajout�es quand m�me
  const colisDetailForPalette = useCallback((paletteId: string): { cableCode: string; orderNumber: string; qtyPerColis: number; nbColis: number; totalQty: number }[] => {
    const base = scannedItems.filter(s => s.paletteId === paletteId);
    const manualByKey = new Map<string, ColisGroupLine[]>();
    Object.entries(colisMap).forEach(([key, lines]: [string, ColisGroupLine[]]) => {
      const applicable = lines.filter(l => !l.palette || l.palette === paletteId);
      if (applicable.length > 0) manualByKey.set(key, applicable);
    });

    // Collecte pr�alable des lignes scann�es non remplac�es par une saisie manuelle
    const scannedRows: { cableCode: string; orderNumber: string; qtyPerColis: number; nbColis: number }[] = [];
    base.forEach(s => {
      const key = `${s.cableCode}-${s.orderNumber}`;
      if (manualByKey.has(key)) return;
      scannedRows.push({ cableCode: s.cableCode, orderNumber: s.orderNumber, qtyPerColis: s.quantity, nbColis: 1 });
    });

    // Collecte des lignes manuelles (remplac�es ou ajout�es) : une entr�e par colis d�clar�
    const manualRows: { cableCode: string; orderNumber: string; qtyPerColis: number; nbColis: number }[] = [];
    manualByKey.forEach((lines, key) => {
      const idx = key.lastIndexOf('-');
      if (idx <= 0) return;
      const cableCode = key.slice(0, idx);
      const orderNumber = key.slice(idx + 1);
      lines.forEach(l => {
        manualRows.push({ cableCode, orderNumber, qtyPerColis: l.qtyPerColis, nbColis: l.nbColis });
      });
    });

    // Agr�gation: regrouper par cableCode + orderNumber + qtyPerColis
    const allRows = [...scannedRows, ...manualRows];
    const groupMap = new Map<string, { cableCode: string; orderNumber: string; qtyPerColis: number; nbColis: number }>();
    allRows.forEach(r => {
      const groupKey = `${r.cableCode}|${r.orderNumber}|${r.qtyPerColis}`;
      const existing = groupMap.get(groupKey);
      if (existing) {
        existing.nbColis += r.nbColis;
      } else {
        groupMap.set(groupKey, { cableCode: r.cableCode, orderNumber: r.orderNumber, qtyPerColis: r.qtyPerColis, nbColis: r.nbColis });
      }
    });

    return Array.from(groupMap.values()).map(g => ({
      cableCode: g.cableCode,
      orderNumber: g.orderNumber,
      qtyPerColis: g.qtyPerColis,
      nbColis: g.nbColis,
      totalQty: g.nbColis * g.qtyPerColis,
    }));
  }, [scannedItems, colisMap]);

  // -- HANDLERS --  // Debounce 3 secondes PAR �0TIQUETTE (m�me cableCode + orderNumber)
  const handleScan = useCallback((barcodeString: string) => {
    if (isClosed) return;

    const now = Date.now();

    // Bloquer si palette = "TOUTES" ou vide
    if (!currentPalette || currentPalette === ALL_PALETTES) {
      showAlert('Veuillez s�lectionner une palette pour activer le scan.');
      return;
    }
    viewDirtyRef.current = true;
    
    // Special case handling: if barcode contains "msamtphone" or "douchiette android"
    const lowerBarcode = barcodeString.toLowerCase();
    if (lowerBarcode.includes('msamtphone') || lowerBarcode.includes('douchiette android')) {
     // Extract parts for the special invoice model
     // NEW FORMAT: cable;qty;order  (le « ; » est le SEUL s�parateur)
     const specialParse = parseBarcodeString(barcodeString);
     const cable = specialParse.cableCode;
     const order = specialParse.orderNumber;
     const qtyRaw = specialParse.quantity.toString();
      const specialItem: InvoiceItem = {
        id: `special-${cable}-${order}`,
        cableCode: cable,
        orderNumber: order,
        expectedQuantity: parseInt(qtyRaw) || 1, // default quantity for model
      };
      setInvoiceItems(prev => [...prev, specialItem]);
      // Also add a ScannedItem entry if needed for tracking
      if (specialParse.isValidFormat) {
        const quantity = parseInt(qtyRaw) || 0;
        const newItem: ScannedItem = {
          id: nextScanId(),
          originalBarcode: barcodeString,
          cableCode: cable,
          quantity,
          orderNumber: order,
          paletteId: currentPalette,
          timestamp: new Date(now)
        };
        setScannedItems(prev => [newItem, ...prev]);
        // Mettre à jour lastScanAt sur la session active
        if (activeSessionId) {
          setSessions(prev => prev.map(s => 
            s.id === activeSessionId ? { ...s, lastScanAt: now } : s
          ));
        }
      }
      // Feedback haptique + sonore (scan autoris� et stock�)
      triggerScanFeedback();
      return;
    }

    // Normal processing
    // NOUVEAU FORMAT: CodeCable;Quantit�;Num�roOrdre
    // (quantit� en 2e position, num�ro d'ordre en 3e)
    // Utilise le parseur partag�: seul « ; » s�pare code, quantit� et num�ro d'ordre.
    // Les caract�res sp�ciaux (-, /, ., _, *, etc.) dans le code c�ble sont conserv�s.
    const parsed = parseBarcodeString(barcodeString);

    // Extraire les infos du scan actuel
    const scannedCableCode = parsed.cableCode;
    const scannedOrderNumber = parsed.orderNumber;
    const scannedQuantity = parsed.quantity;
    const isValidFormat = parsed.isValidFormat;

    if (!isValidFormat) {
      showAlert("Format de code barre invalide. Attendu: CodeCable;Quantit�;Num�roOrdre");
      return;
    }

    // Mode rafale: aucun debounce, aucune confirmation � ajout imm�diat
    // Ajouter le scan
    const newItem: ScannedItem = {
      id: nextScanId(),
      originalBarcode: barcodeString,
      cableCode: scannedCableCode,
      quantity: scannedQuantity,
      orderNumber: scannedOrderNumber,
      paletteId: currentPalette,
      timestamp: new Date(now)
    };
    setScannedItems(prev => [newItem, ...prev]);
    
    // Feedback haptique + sonore (scan autoris� et stock�)
    triggerScanFeedback();
    
    // Mettre à jour lastScanAt sur la session active
    if (activeSessionId) {
      setSessions(prev => prev.map(s => 
        s.id === activeSessionId ? { ...s, lastScanAt: now } : s
      ));
    }

    // enqueuePush handled by useEffect push effect via viewDirtyRef

  }, [currentPalette, activeSessionId, isClosed, serverUrl, syncEnabled]);

  // Supprimer un scan de l'historique (et synchroniser)
  const handleDeleteScan = useCallback((scanId: string) => {
    const scanToDelete = scannedItems.find(s => s.id === scanId);
    if (!scanToDelete) return;
    
    viewDirtyRef.current = true;
    // Supprimer localement
    setScannedItems(prev => prev.filter(s => s.id !== scanId));
    
    // Ajouter aux prunes pour propagation serveur
    if (activeSessionId) {
      addSessionPrunes(activeSessionId, [scanId]);
    }
    
    // Add to prunes for server propagation (enqueuePush handles server sync via useEffect)
    broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, deletedScanId: scanId } });
  }, [scannedItems, activeSessionId]);

  const handleEditRow = (row: ReconciliationStatus, newQuantity: number) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    // Suppression des anciens scans de la ligne (remplaces par la nouvelle quantite)
    const removedIds = scannedItems
      .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
      .map((s) => s.id);
    if (activeSessionId) addSessionPrunes(activeSessionId, removedIds);
    
    // Mettre a jour les scans localement
    setScannedItems(prev => {
      const kept = prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      let updatedScannedItems: ScannedItem[] = kept;
      if (newQuantity > 0) {
        const scan: ScannedItem = {
          id: nextScanId(),
          originalBarcode: `${row.item.cableCode};${newQuantity};${row.item.orderNumber}`,
          cableCode: row.item.cableCode,
          orderNumber: row.item.orderNumber,
          quantity: newQuantity,
          paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : '',
          timestamp: new Date(),
        };
        updatedScannedItems = [scan, ...kept];
      }
      
      broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: updatedScannedItems } });
      return updatedScannedItems;
    });
  };

  const handleDeleteRow = (row: ReconciliationStatus) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const isExtra = row.item.expectedQuantity === 0;
    const rowKey = row.item.cableCode + '-' + row.item.orderNumber;
    if (isExtra) {
      // Ligne hors-facture : suppression des scans correspondants
      const removedIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);
      if (activeSessionId) addSessionPrunes(activeSessionId, removedIds);
      setScannedItems(prev => prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)));
      setColisMap(prev => { const next = { ...prev }; delete next[rowKey]; return next; });
      broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, removedScans: removedIds, removedColisKey: rowKey } });
    } else {
      // Ligne de facture : suppression de la ligne (prune pour �viter la r�surrection)
      if (activeSessionId) addSessionPrunes(activeSessionId, [], [row.item.id]);
      setInvoiceItems(prev => prev.filter(inv => inv.id !== row.item.id));
      setColisMap(prev => { const next = { ...prev }; delete next[rowKey]; return next; });
      broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, deletedInvoiceId: row.item.id, removedColisKey: rowKey } });
    }
  };

  const handleAddArticle = (article: Article) => {
    setArticles(prev => {
      const next = [...prev, article];
      saveArticles(next);
      return next;
    });
    schedulePush('article', article);
  };

  const handleImportArticles = (imported: Article[]) => {
    setArticles(prev => {
      const next = [...prev];
      imported.forEach(a => {
        if (!next.some(existing => existing.code.toUpperCase() === a.code.toUpperCase())) {
          next.push(a);
        }
      });
      saveArticles(next);
      return next;
    });
    imported.forEach(a => schedulePush('article', a));
  };

  const handleAddClient = (client: Client) => {
    setClients(prev => {
      const next = [...prev, client];
      saveClients(next);
      return next;
    });
    schedulePush('client', client);
  };

  const handleImportClients = (imported: Client[]) => {
    setClients(prev => {
      const next = [...prev];
      imported.forEach(c => {
        if (!next.some(existing => existing.name.toUpperCase() === c.name.toUpperCase())) {
          next.push(c);
        }
      });
      saveClients(next);
      return next;
    });
    imported.forEach(c => schedulePush('client', c));
  };

  const handleAddExpediteur = (expediteur: Expediteur) => {
    setExpediteurs(prev => {
      const next = [...prev, expediteur];
      saveExpediteurs(next);
      return next;
    });
    schedulePush('expediteur', expediteur);
    if (!selectedExpediteurId) {
      setSelectedExpediteurId(expediteur.id);
      try {
        localStorage.setItem('pointagepro_selected_expediteur', expediteur.id);
      } catch {
        /* ignore */
      }
    }
  };

  const handleImportExpediteurs = (imported: Expediteur[]) => {
    setExpediteurs(prev => {
      const next = [...prev];
      imported.forEach(exp => {
        if (!next.some(existing => existing.name.toUpperCase() === exp.name.toUpperCase())) {
          next.push(exp);
        }
      });
      saveExpediteurs(next);
      return next;
    });
    imported.forEach(exp => schedulePush('expediteur', exp));
    if (!selectedExpediteurId && imported.length > 0) {
      setSelectedExpediteurId(imported[0].id);
      try {
        localStorage.setItem('pointagepro_selected_expediteur', imported[0].id);
      } catch {
        /* ignore */
      }
    }
  };

  // -- CRUD ENTIT�0S : modification / suppression (persistance locale + synchro) --
  const handleUpdateArticle = (article: Article) => {
    setArticles(prev => {
      const next = prev.map(a => (a.id === article.id ? article : a));
      saveArticles(next);
      return next;
    });
    schedulePush('article', article);
  };

  const handleDeleteArticle = (id: string) => {
    setArticles(prev => {
      const next = prev.filter(a => a.id !== id);
      saveArticles(next);
      return next;
    });
    schedulePush('article-deleted', { id });
  };

  const handleUpdateClient = (client: Client) => {
    setClients(prev => {
      const next = prev.map(c => (c.id === client.id ? client : c));
      saveClients(next);
      return next;
    });
    schedulePush('client', client);
  };

  const handleDeleteClient = (id: string) => {
    setClients(prev => {
      const next = prev.filter(c => c.id !== id);
      saveClients(next);
      return next;
    });
    schedulePush('client-deleted', { id });
  };

  const handleUpdateExpediteur = (expediteur: Expediteur) => {
    setExpediteurs(prev => {
      const next = prev.map(e => (e.id === expediteur.id ? expediteur : e));
      saveExpediteurs(next);
      return next;
    });
    schedulePush('expediteur', expediteur);
  };

  const handleDeleteExpediteur = (id: string) => {
    setExpediteurs(prev => {
      const next = prev.filter(e => e.id !== id);
      saveExpediteurs(next);
      return next;
    });
    schedulePush('expediteur-deleted', { id });
  };

  // -- AJOUT MANUEL D'ARTICLE (cr�� une ligne facture + un scan) --
  // Synchronisation temps r�el ajout�e pour toutes les modifications
  const handleManualAddItem = useCallback((cableCode: string, quantity: number, orderNumber: string, paletteId: string) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const invId = `MAN-${Date.now()}-${cableCode}-${orderNumber}`;

    // Add invoice line
    setInvoiceItems(prev => {
      if (prev.some(i => i.id === invId)) return prev;
      return [...prev, { id: invId, cableCode, orderNumber, expectedQuantity: quantity }];
    });

    // Determine effective palette (use passed paletteId or current active palette)
    const effectivePaletteId = paletteId && paletteId !== '' ? paletteId : (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : null);

    // Create scanned item
    const newScannedItem: ScannedItem = {
      id: nextScanId(),
      originalBarcode: `${cableCode};${quantity};${orderNumber}`,
      cableCode,
      orderNumber,
      quantity,
      paletteId: effectivePaletteId,
      timestamp: new Date(),
    };

    // Add scanned item
    setScannedItems(prev => [newScannedItem, ...prev]);

    // Auto-transition palette state if needed
    if (effectivePaletteId && activeSessionId) {
      const currentState = paletteStates[effectivePaletteId];
      if (!currentState || currentState === 'NON_SCANNE') {
        sync.updateSession(activeSessionId, {
          paletteStates: { ...paletteStates, [effectivePaletteId]: 'EN_COURS' as PaletteState },
        });
      }
    }

    // Broadcast local sync event with full session context
    broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, newItemId: invId, newScan: newScannedItem } });
  }, [isClosed, currentPalette, activeSessionId]);

  const handleUpdateColis = useCallback((key: string, lines: ColisGroupLine[]) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;

    // Update colisMap with functional approach
    setColisMap(prev => {
      if (!prev[key]) return prev;
      const newColisMap = { ...prev };
      // Detect removed lines (quantity 0 or missing) and handle LIFO reduction
      const currentLines = prev[key];
      const newLines = lines || [];
      const removedKeys = new Set(currentLines.map(l => l.id));
      newLines.forEach(l => removedKeys.delete(l.id));

      // Apply LIFO reduction for removed items
      removedKeys.forEach(removedId => {
        const removedLine = currentLines.find(l => l.id === removedId);
        if (removedLine) {
          const qtyToReduce = removedLine.qtyPerColis || 1;
          reduceScansByQty(activeSessionId, key, qtyToReduce);
          addSessionPrunes(activeSessionId, [], [], [removedId]);
        }
      });

      newColisMap[key] = newLines;
      return newColisMap;
    });

    // Get current session state for sync
    const currentSession = sessionsRef.current.find(s => s.id === activeSessionId);
    if (!currentSession) return;

    // Build full session payload including colisMap, scannedItems, paletteStates
    const fullSession = {
      ...currentSession,
      colis: { ...colisMap, [key]: lines },
      scannedItems: currentSession.scannedItems || [],
      paletteStates: currentSession.paletteStates || {},
    };

    // Sync the full session state
    sync.updateSession(activeSessionId, fullSession);
  }, [isClosed, activeSessionId, colisMap, sync]);

  const handleAssignPalette = useCallback((key: string, qtyPerColis: number, palette: string) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const targetPal = (palette || '').trim();

    // Update scanned items' paletteId
    setScannedItems(prev => prev.map(s => {
      if (s.cableCode + '-' + s.orderNumber === key) {
        return { ...s, paletteId: targetPal };
      }
      return s;
    }));

    // Update colisMap entries for this row with the new palette
    setColisMap(prev => {
      if (!prev[key]) return prev;
      return {
        ...prev,
        [key]: prev[key].map(line => ({ ...line, palette: targetPal })),
      };
    });

    // Auto-set palette state to EN_COURS if target palette was NON_SCANNE or undefined
    if (activeSessionId && targetPal) {
      const currentState = paletteStates[targetPal];
      if (!currentState || currentState === 'NON_SCANNE') {
        sync.updateSession(activeSessionId, {
          paletteStates: { ...paletteStates, [targetPal]: 'EN_COURS' as PaletteState },
        });
      }
    }
  }, [isClosed, activeSessionId, setScannedItems, setColisMap, paletteStates, sync]);

  const handlePrintPalette = async () => {
    if (!currentPalette || currentPalette === ALL_PALETTES) {
      showAlert('Saisissez d\'abord un num�ro de palette (autre que « Tous »).');
      return;
    }
    setPrintPalette(currentPalette);
    await new Promise(r => setTimeout(r, 250));
    const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
    if (isNative) {
      try {
        const area = document.getElementById('print-area');
        if (!area) throw new Error('Zone d\'impression introuvable');
        let css = '';
        for (const link of Array.from(document.querySelectorAll('link[rel="stylesheet"]'))) {
          try {
            const res = await fetch((link as HTMLLinkElement).href);
            css += await res.text() + '\n';
          } catch { /* ignore */ }
        }
        for (const s of Array.from(document.querySelectorAll('style'))) {
          css += s.textContent + '\n';
        }
        const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Liste de colisage ${currentPalette}</title><style>${css}</style></head><body>${area.outerHTML}</body></html>`;
        await CapPrinter.printHtml({ name: `Liste de colisage ${currentPalette}`, html });
      } catch (err) {
        showAlert('Impression impossible : ' + (err instanceof Error ? err.message : String(err)));
      }
    } else {
      window.print();
    }
  };

  const openSession = (session: DeliverySession) => {
    setActiveSessionId(session.id);
    saveActiveSessionId(session.id);
    setInvoiceItems(session.invoiceItems);
    setScannedItems(session.scannedItems);
    setColisMap(session.colis || {});
     setCurrentPalette(loadPersistedPalette(session.id));
    setView('SESSION');
  };

  const backToList = () => {
    if (activeSessionId) {
      // Persiste et pousse la session avant de quitter l'�cran (aucun scan perdu)
      const cur = sessions.find((s) => s.id === activeSessionId);
      if (cur) {
        const updated = {
          ...cur,
          invoiceItems,
          scannedItems,
          paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined,
          colis: colisMap,
          paletteStates,
        };
        const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
        saveSessions(next);
        setSessions(next);
        viewDirtyRef.current = false;
        if (syncEnabled) enqueuePush('session', updated, serverUrl, clientIdRef.current);
      }
    }
    setView('SESSION_LIST');
    setActiveSessionId(null);
    saveActiveSessionId(null);
  };

  // -- NAVIGATION MOBILE (�cran d'accueil + barre du bas) --

  // Bouton « Retour » : ferme sessions/modales et revient au menu principal (HOME)
  const handleMenuReturn = useCallback(() => {
    if (view === 'SESSION') backToList();
    else {
      setActiveSessionId(null);
      saveActiveSessionId(null);
    }
    setShowSettings(false);
    setShowSyncModal(false);
    setShowArticles(false);
    setShowClients(false);
    setShowExpediteurs(false);
    setHistoryOpen(false);
    setView('HOME');
  }, [view, backToList]);

  const goHome = () => {
    if (view === 'SESSION') backToList();
    setShowSettings(false);
    setView('HOME');
  };

  const goSessions = () => {
    if (view === 'SESSION') backToList();
    setShowSettings(false);
    setView('SESSION_LIST');
  };

  const goScanList = () => {
    if (view === 'SESSION') backToList();
    setShowSettings(false);
    setView('SCAN_LIST');
  };

  // Ouvre la derni�re session avec activit� de scan (depuis menu Home ou barre Scan)
  const openScanFromMenu = () => {
    if (activeSessionId) {
      setView('SESSION');
    } else {
      const sessionWithLastScan = sessions
        .filter(s => s.lastScanAt && s.lastScanAt > 0)
        .sort((a, b) => (b.lastScanAt || 0) - (a.lastScanAt || 0))[0];
      if (sessionWithLastScan) {
        setActiveSessionId(sessionWithLastScan.id);
        setView('SESSION');
      } else {
        goSessions();
        showAlert('Ouvrez une session de livraison pour scanner (aucune session avec activit� de scan).');
      }
    }
  };

  const handleLockSession = () => {
    if (view !== 'SESSION' || !activeSession) {
      showAlert('Ouvrez d\'abord une session pour la cl�turer.');
      return;
    }
    showAlert(
      `Cl�turer la session de livraison de ${activeSession.client} ?`,
      {
        type: 'warning',
        actions: [
          { label: 'Annuler', style: 'secondary', action: () => {} },
          { label: 'Cl�turer', style: 'primary', action: () => handleCloseSession(activeSession.id) },
        ],
      }
    );
  };

  if (!currentUser) {
    return <LoginScreen onLogin={handleLogin} />;
  }

  if (isMobile && view === 'HOME') {
    return (
      <>
        <MobileHomeScreen
          onOpenScanner={openScanFromMenu}
          onOpenSessions={goSessions}
          onOpenHistory={() => setHistoryOpen(true)}
          onLogout={handleLogout}
          onOpenSettings={() => setShowSettings(true)}
        />
        <BottomNavBar
          active="HOME"
          onHome={goHome}
          onSessions={goSessions}
          onScan={openScanFromMenu}
          onSettings={() => setShowSettings(true)}
        />
        {showSettings && (
          <SettingsWindow
            serverUrl={serverUrl}
            syncEnabled={syncEnabled}
            syncConnected={syncConnected}
            onSaveServer={applyServerUrl}
            onToggleSync={toggleSync}
            onPullNow={async () => {
              const remote = await pullState(serverUrl);
              if (remote) {
                applyRemoteState(remote);
                showAlert('Donn�es tir�es du serveur', { type: 'info' });
              } else {
                showAlert('Impossible de joindre le serveur', { type: 'warning' });
              }
            }}
            onClose={() => setShowSettings(false)}
          />
        )}
      </>
    );
  }

  // SESSION_LIST : liste de toutes les sessions (mobile + desktop)
  if (view === 'SESSION_LIST') {
const sessionListView = (
            <SessionList
              sessions={sessions}
              onOpenSession={openSession}
              onOpenArticles={() => setShowArticles(true)}
              onOpenClients={() => setShowClients(true)}
              onOpenExpediteurs={() => setShowExpediteurs(true)}
              onOpenSyncModal={() => setShowSyncModal(true)}
              onOpenSettings={() => setShowSettings(true)}
              onLogout={handleLogout}
              currentUser={currentUser}
              serverUrl={serverUrl}
              syncEnabled={syncEnabled}
              syncConnected={syncConnected}
              lastSyncAt={lastSyncAt}
              articleCount={articles.length}
              clientCount={clients.length}
              expediteurCount={expediteurs.length}
              clients={clients}
              expediteurs={expediteurs}
              canEditSession={can(currentUser, 'EDIT_SESSION')}
              canDeleteSession={can(currentUser, 'DELETE_SESSION')}
              onAddSession={handleAddSession}
              onUpdateSession={handleUpdateSession}
              onDeleteSession={handleDeleteSession}
              onCloseSession={handleCloseSession}
              onReopenSession={handleReopenSession}
              onMenuReturn={handleMenuReturn}
              formSignal={newSessionSignal}
            />
          );

          const homeSessionListView = (
            <SessionList
              sessions={sessions}
              onOpenSession={openSession}
              onOpenArticles={() => setShowArticles(true)}
              onOpenClients={() => setShowClients(true)}
              onOpenExpediteurs={() => setShowExpediteurs(true)}
              onOpenSyncModal={() => setShowSyncModal(true)}
              onOpenSettings={() => setShowSettings(true)}
              onLogout={handleLogout}
              currentUser={currentUser}
              serverUrl={serverUrl}
              syncEnabled={syncEnabled}
              syncConnected={syncConnected}
              lastSyncAt={lastSyncAt}
              articleCount={articles.length}
              clientCount={clients.length}
              expediteurCount={expediteurs.length}
              clients={clients}
              expediteurs={expediteurs}
              canEditSession={can(currentUser, 'EDIT_SESSION')}
              canDeleteSession={can(currentUser, 'DELETE_SESSION')}
              onAddSession={handleAddSession}
              onUpdateSession={handleUpdateSession}
              onDeleteSession={handleDeleteSession}
              onCloseSession={handleCloseSession}
              onReopenSession={handleReopenSession}
              onMenuReturn={handleMenuReturn}
              formSignal={newSessionSignal}
            />
          );

    const modals = (
      <>
        {showSyncModal && (
          <QuickSyncModal
            serverUrl={serverUrl}
            syncEnabled={syncEnabled}
            syncConnected={syncConnected}
            onSave={(url, enabled) => {
              applyServerUrl(url);
              toggleSync(enabled);
            }}
            onClose={() => setShowSyncModal(false)}
          />
        )}
        {showSettings && (
          <SettingsWindow
            serverUrl={serverUrl}
            syncEnabled={syncEnabled}
            syncConnected={syncConnected}
            onSaveServer={applyServerUrl}
            onToggleSync={toggleSync}
            onPullNow={async () => {
              const remote = await pullState(serverUrl);
              if (remote) {
                applyRemoteState(remote);
                showAlert('Donn�es tir�es du serveur', { type: 'info' });
              } else {
                showAlert('Impossible de joindre le serveur', { type: 'warning' });
              }
            }}
            onClose={() => setShowSettings(false)}
          />
        )}
        {showArticles && (
          <ArticleWindow
            articles={articles}
            onAdd={handleAddArticle}
            onImport={handleImportArticles}
            onUpdate={handleUpdateArticle}
            onDelete={handleDeleteArticle}
            canEdit={can(currentUser, 'EDIT_ENTITY')}
            canDelete={can(currentUser, 'DELETE_ENTITY')}
            onClose={() => setShowArticles(false)}
          />
        )}
        {showClients && (
          <ClientWindow
            clients={clients}
            onAdd={handleAddClient}
            onImport={handleImportClients}
            onUpdate={handleUpdateClient}
            onDelete={handleDeleteClient}
            canEdit={can(currentUser, 'EDIT_ENTITY')}
            canDelete={can(currentUser, 'DELETE_ENTITY')}
            onClose={() => setShowClients(false)}
          />
        )}
        {showExpediteurs && (
          <ExpediteurWindow
            expediteurs={expediteurs}
            onAdd={handleAddExpediteur}
            onImport={handleImportExpediteurs}
            onUpdate={handleUpdateExpediteur}
            onDelete={handleDeleteExpediteur}
            canEdit={can(currentUser, 'EDIT_ENTITY')}
            canDelete={can(currentUser, 'DELETE_ENTITY')}
            onClose={() => setShowExpediteurs(false)}
          />
        )}
      </>
    );

    if (isMobile) {
      return (
        <>
          {sessionListView}
          {modals}
          <BottomNavBar
            active="SESSION_LIST"
            onHome={goHome}
            onSessions={goSessions}
            onScan={openScanFromMenu}
            onSettings={() => setShowSettings(true)}
          />
        </>
      );
    }

    return (
      <>
        <AppLayout
          companyName={getCompanyName()}
          sessionCount={sessions.length}
          articleCount={articles.length}
          clientCount={clients.length}
          expediteurCount={expediteurs.length}
          syncEnabled={syncEnabled}
          syncConnected={syncConnected}
          activeNav="SESSIONS"
          currentUser={currentUser}
          onNavigate={(nav: PpNav) => {
            if (nav === 'SESSIONS') goSessions();
            else if (nav === 'DASHBOARD') goHome();
            else if (nav === 'PARAMETRES') setShowSettings(true);
            else if (nav === 'INVENTORY') setShowArticles(true);
            else if (nav === 'REPORTS') showAlert('Module Rapports à bient�t disponible.');
          }}
onNewScan={() => {
            if (activeSessionId) {
              setView('SESSION');
              const persisted = loadPersistedPalette(activeSessionId);
              if (persisted && persisted !== ALL_PALETTES) {
                setCurrentPalette(persisted);
              } else if (!currentPalette || currentPalette === ALL_PALETTES) {
                const count = activeSession?.paletteCount || Math.max(1, distinctPalettes);
                const list = Array.from({ length: count }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`);
                setCurrentPalette(list[0] || ALL_PALETTES);
              }
            } else {
              setView('SESSION_LIST');
              setNewSessionSignal(n => n + 1);
            }
          }}
          onNewSession={() => { setView('SESSION_LIST'); setNewSessionSignal(n => n + 1); }}
          onOpenArticles={() => setShowArticles(true)}
          onOpenClients={() => setShowClients(true)}
          onOpenExpediteurs={() => setShowExpediteurs(true)}
          onOpenSettings={() => setShowSettings(true)}
          onLogout={handleLogout}
          onDownloadTemplate={() => downloadInvoiceTemplate()}
        >
          {homeSessionListView}
        </AppLayout>
        {modals}
      </>
    );
  }

  // SCAN_LIST : liste des sessions non cl�tur�es / en cours (pour scanner)
  if (view === 'SCAN_LIST') {
    const openSessions = sessions.filter(s => !s.closed);
    const scanListView = (
      <SessionList
          sessions={openSessions}
          onOpenSession={openSession}
          onOpenArticles={() => setShowArticles(true)}
          onOpenClients={() => setShowClients(true)}
          onOpenExpediteurs={() => setShowExpediteurs(true)}
          onOpenSyncModal={() => setShowSyncModal(true)}
          onOpenSettings={() => setShowSettings(true)}
          onLogout={handleLogout}
          currentUser={currentUser}
          serverUrl={serverUrl}
          syncEnabled={syncEnabled}
          syncConnected={syncConnected}
          lastSyncAt={lastSyncAt}
          articleCount={articles.length}
          clientCount={clients.length}
          expediteurCount={expediteurs.length}
          clients={clients}
          expediteurs={expediteurs}
          canEditSession={can(currentUser, 'EDIT_SESSION')}
          canDeleteSession={can(currentUser, 'DELETE_SESSION')}
          onAddSession={handleAddSession}
          onUpdateSession={handleUpdateSession}
          onDeleteSession={handleDeleteSession}
          onCloseSession={handleCloseSession}
          onReopenSession={handleReopenSession}
          onMenuReturn={handleMenuReturn}
          formSignal={newSessionSignal}
        />
    );

    const modals = (
      <>
        {showSyncModal && (
          <QuickSyncModal
            serverUrl={serverUrl}
            syncEnabled={syncEnabled}
            syncConnected={syncConnected}
            onSave={(url, enabled) => {
              applyServerUrl(url);
              toggleSync(enabled);
            }}
            onClose={() => setShowSyncModal(false)}
          />
        )}
        {showSettings && (
          <SettingsWindow
            serverUrl={serverUrl}
            syncEnabled={syncEnabled}
            syncConnected={syncConnected}
            onSaveServer={applyServerUrl}
            onToggleSync={toggleSync}
            onPullNow={async () => {
              const remote = await pullState(serverUrl);
              if (remote) {
                applyRemoteState(remote);
                showAlert('Donn�es tir�es du serveur', { type: 'info' });
              } else {
                showAlert('Impossible de joindre le serveur', { type: 'warning' });
              }
            }}
            onClose={() => setShowSettings(false)}
          />
        )}
        {showArticles && (
          <ArticleWindow
            articles={articles}
            onAdd={handleAddArticle}
            onImport={handleImportArticles}
            onUpdate={handleUpdateArticle}
            onDelete={handleDeleteArticle}
            canEdit={can(currentUser, 'EDIT_ENTITY')}
            canDelete={can(currentUser, 'DELETE_ENTITY')}
            onClose={() => setShowArticles(false)}
          />
        )}
        {showClients && (
          <ClientWindow
            clients={clients}
            onAdd={handleAddClient}
            onImport={handleImportClients}
            onUpdate={handleUpdateClient}
            onDelete={handleDeleteClient}
            canEdit={can(currentUser, 'EDIT_ENTITY')}
            canDelete={can(currentUser, 'DELETE_ENTITY')}
            onClose={() => setShowClients(false)}
          />
        )}
        {showExpediteurs && (
          <ExpediteurWindow
            expediteurs={expediteurs}
            onAdd={handleAddExpediteur}
            onImport={handleImportExpediteurs}
            onUpdate={handleUpdateExpediteur}
            onDelete={handleDeleteExpediteur}
            canEdit={can(currentUser, 'EDIT_ENTITY')}
            canDelete={can(currentUser, 'DELETE_ENTITY')}
            onClose={() => setShowExpediteurs(false)}
          />
        )}
      </>
    );

    if (isMobile) {
      return (
        <>
          {scanListView}
          {modals}
          <BottomNavBar
            active="SCAN_LIST"
            onHome={goHome}
            onSessions={goSessions}
            onScan={openScanFromMenu}
            onSettings={() => setShowSettings(true)}
          />
        </>
      );
    }

    return (
      <>
         <AppLayout
          companyName={getCompanyName()}
          sessionCount={openSessions.length}
          articleCount={articles.length}
          clientCount={clients.length}
          expediteurCount={expediteurs.length}
          syncEnabled={syncEnabled}
          syncConnected={syncConnected}
          activeNav="SESSIONS"
          currentUser={currentUser}
          onNavigate={(nav: PpNav) => {
            if (nav === 'SESSIONS') goSessions();
            else if (nav === 'DASHBOARD') goHome();
            else if (nav === 'PARAMETRES') setShowSettings(true);
            else if (nav === 'INVENTORY') setShowArticles(true);
          }}
          onNewSession={() => { setView('SESSION_LIST'); setNewSessionSignal(n => n + 1); }}
          onNewScan={openScanFromMenu}
          onOpenArticles={() => setShowArticles(true)}
          onOpenClients={() => setShowClients(true)}
          onOpenExpediteurs={() => setShowExpediteurs(true)}
          onOpenSettings={() => setShowSettings(true)}
          onLogout={handleLogout}
          onDownloadTemplate={() => downloadInvoiceTemplate()}
        >
          {scanListView}
        </AppLayout>
        {modals}
      </>
    );
  }

  const sessionStatus = activeSession ? getSessionStatus(activeSession) : null;
  const statusMeta = sessionStatus ? SESSION_STATUS_META[sessionStatus] : null;

  const handleExportPdf = async () => {
    if (!activeSession) return;
    const { jsPDF } = await import('jspdf');
    if (!activeSession) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    let y = 50;
    doc.setFontSize(20);
    doc.setTextColor(11, 25, 44);
    doc.text('Pointage Pro', 40, y);
    y += 22;
    doc.setFontSize(11);
    doc.setTextColor(90, 110, 140);
    doc.text('Rapport de rapprochement à Session de livraison', 40, y);
    y += 28;
    doc.setFontSize(10);
    doc.setTextColor(40, 50, 70);
    doc.text(`Client : ${activeSession.client || '-'}`, 40, y); y += 16;
    doc.text(`Date : ${activeSession.date || '-'}`, 40, y); y += 16;
    doc.text(`Facture : ${activeSession.invoiceNumber || 'Sans facture'}`, 40, y); y += 16;
    doc.text(`Statut : ${statusMeta?.label || '-'}`, 40, y); y += 26;

    doc.setFontSize(12);
    doc.setTextColor(11, 25, 44);
    doc.text('R�sum�', 40, y); y += 18;
    doc.setFontSize(10);
    doc.setTextColor(40, 50, 70);
    doc.text(`Articles cl�tur�s : ${closedArticleCount} / ${totalArticleCount} (${progress}%)    �0carts : ${errorCount}`, 40, y); y += 16;
    doc.text(`Anomalies (partiel + manquant + surplus + ajout�s) : ${partialCount + missingCount + extraCount + addedCount}`, 40, y); y += 26;

    doc.setFontSize(12);
    doc.setTextColor(11, 25, 44);
    doc.text('Lignes en anomalie', 40, y); y += 18;
    doc.setFontSize(9);
    doc.setTextColor(60, 70, 90);
    const anomalies = reconciliationData.filter(r => r.status !== 'MATCH');
    if (anomalies.length === 0) {
      doc.text('Aucune anomalie à rapprochement conforme.', 40, y);
    } else {
      anomalies.forEach(r => {
        if (y > 770) { doc.addPage(); y = 50; }
        doc.text(
          `${r.item.cableCode}  |  Cmd ${r.item.orderNumber}  |  Att ${r.item.expectedQuantity} / Scan ${r.scannedQuantity} / Ecart ${r.diff}  |  ${r.status}`,
          40, y, { maxWidth: W - 80 }
        );
        y += 15;
      });
    }
    doc.save(`Rapport_${activeSession.invoiceNumber || activeSession.id}_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const STATUS_LABEL_LOCAL: Record<string, string> = { MATCH: 'OK', MISSING: 'Manquant', PARTIAL: 'Partiel', EXTRA: 'Surplus' };

  const handleExportExcel = async () => {
    if (!activeSession) return;
    const XLSX = await import('xlsx');
    if (!activeSession) return;
    const header = ['Statut', 'Cat�gorie article', "Code c�ble", 'N° Ordre', 'Palette num�ro', 'Nb colis', 'Scann�', 'Attendu', '�cart'];
    const rows = reconciliationData.map(r => {
      const article = getArticleByCode(articles, r.item.cableCode);
      const key = `${r.item.cableCode}-${r.item.orderNumber}`;
      const groups = colisMap[key] ?? colisByRow[key] ?? [];
      const nbColis = groups.reduce((acc, g) => acc + g.nbColis, 0);
      const palettes = Array.from(new Set(scannedItems.filter(s => `${s.cableCode}-${s.orderNumber}` === key && s.paletteId).map(s => s.paletteId)));
      return [STATUS_LABEL_LOCAL[r.status] || r.status, article?.category || '', r.item.cableCode, r.item.orderNumber, palettes.join(', '), nbColis, r.scannedQuantity, r.item.expectedQuantity, r.diff];
    });
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws['!cols'] = header.map((_, i) => ({ wch: i === 0 || i === 1 || i === 4 ? 16 : 12 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rapprochement');
    XLSX.writeFile(wb, `Rapport_${activeSession.invoiceNumber || activeSession.id}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col overflow-x-hidden">
      {/* Session header */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm px-4 md:px-8 py-3 flex items-center justify-between gap-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={backToList}
            className="p-2 -ml-2 rounded-xl hover:bg-slate-100 text-slate-600 active:scale-95 transition-all"
            aria-label="Retour à la liste"
          >
            <ArrowLeft size={22} />
          </button>
          <div className="min-w-0">
            <h1 className="text-base md:text-lg font-bold text-slate-900 truncate">
              {activeSession?.client || 'Session de livraison'}
            </h1>
            <p className="text-xs text-slate-500 truncate">
              {activeSession?.date}
              {activeSession?.invoiceNumber ? ` · Facture ${activeSession.invoiceNumber}` : ' · Sans facture'}
            </p>
          </div>
        </div>
        {/* Status badge � always visible on all screen sizes */}
        {isClosed ? (
          <span className="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap bg-emerald-100 text-emerald-700">
            Cl�tur�e
          </span>
        ) : (
          statusMeta && (
            <span className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${statusMeta.badge}`}>
              {statusMeta.label}
            </span>
          )
        )}

        {/* Desktop: all secondary buttons inline (hidden on mobile) */}
        <div className="hidden md:flex items-center gap-2">
          {isClosed ? (
            <button
              onClick={() => handleReopenSession(activeSession!.id)}
              className="px-3 min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center"
              title="Rouvrir la session (d�verrouille tous les champs)"
            >
              Rouvrir
            </button>
          ) : (
            <button
              onClick={() => activeSession && handleCloseSession(activeSession.id)}
              className="px-3 min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors flex items-center"
              title="Cl�turer la session (verrouille tous les champs)"
            >
              Cl�turer
            </button>
          )}
          {syncEnabled && lastSyncAt && (
            <span className="text-xs text-slate-500 font-mono bg-slate-100 px-2 py-1 rounded" title="Derni�re synchronisation">
              Derni�re synchro : {new Date(lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <button
            onClick={handleExportExcel}
            className="px-3 min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
            title="Exporter le rapprochement en Excel"
          >
            <FileSpreadsheet size={16} /> Excel
          </button>
          <button
            onClick={handleExportPdf}
            className="px-3 min-h-[44px] rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
            title="Exporter le rapport de rapprochement en PDF"
          >
            <FileText size={16} /> PDF
          </button>
          {currentUser && (
            <div className="flex items-center gap-2 pl-1 relative">
              <span className="hidden md:inline text-xs font-semibold text-slate-600 truncate max-w-[120px]" title={currentUser.displayName}>
                {currentUser.displayName}
              </span>
              {can(currentUser, 'MANAGE_SERVER') && (
                <>
                  <button
                    onClick={() => setShowAdminMenu(!showAdminMenu)}
                    className="px-3 min-h-[44px] rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors flex items-center gap-1"
                    title="Menu administrateur"
                  >
                    <Menu size={16} /> Menu <ChevronDown size={14} />
                  </button>
                  {showAdminMenu && (
                    <div ref={adminMenuRef} className="absolute right-0 top-full mt-2 w-48 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-50 animate-fade-in">
                      <button
                        onClick={() => { setShowAdminMenu(false); setView('SESSION_LIST'); }}
                        className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                      >
                        <List size={16} /> Liste sessions
                      </button>
                      <button
                        onClick={() => { setShowAdminMenu(false); setView('SCAN_LIST'); }}
                        className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                      >
                        <ScanLine size={16} /> Scan
                      </button>
                      <button
                        onClick={() => { setShowAdminMenu(false); setHistoryOpen(true); }}
                        className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                      >
                        <History size={16} /> Historique
                      </button>
                      <hr className="my-1 border-slate-200" />
                      <button
                        onClick={() => { setShowAdminMenu(false); setShowSettings(true); }}
                        className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                      >
                        <Settings size={16} /> Param�tres
                      </button>
                      <button
                        onClick={() => { setShowAdminMenu(false); handleLogout(); }}
                        className="w-full px-4 py-3 text-left text-sm font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                      >
                        <LogOut size={16} /> D�connexion
                      </button>
                    </div>
                  )}
                </>
              )}
              <button
                onClick={handleLogout}
                className="px-3 min-h-[44px] rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold transition-colors"
                title="Se d�connecter"
              >
                Quitter
              </button>
            </div>
          )}
        </div>

        {/* Mobile: �9� actions dropdown (hidden on desktop) */}
        <div className="md:hidden relative">
          <button
            onClick={() => setShowActionMenu(!showActionMenu)}
            className="p-2 -mr-2 rounded-xl hover:bg-slate-100 text-slate-600 active:scale-95 transition-all min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Plus d'actions"
            title="Plus d'actions"
          >
            <MoreVertical size={22} />
          </button>
          {showActionMenu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setShowActionMenu(false)} aria-hidden="true" />
              <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-xl shadow-lg border border-slate-200 py-1 z-50 animate-fade-in">
                {/* Cl�turer / Rouvrir */}
                {isClosed ? (
                  <button
                    onClick={() => { setShowActionMenu(false); handleReopenSession(activeSession!.id); }}
                    className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                  >
                    <RefreshCw size={16} /> Rouvrir session
                  </button>
                ) : (
                  <button
                    onClick={() => { setShowActionMenu(false); activeSession && handleCloseSession(activeSession.id); }}
                    className="w-full px-4 py-3 text-left text-sm font-medium text-amber-600 hover:bg-amber-50 flex items-center gap-2"
                  >
                    Cl�turer session
                  </button>
                )}
                {/* Sync timestamp */}
                {syncEnabled && lastSyncAt && (
                  <div className="px-4 py-2 text-xs text-slate-500 font-mono border-b border-slate-100">
                    Synchro : {new Date(lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </div>
                )}
                <button
                  onClick={() => { setShowActionMenu(false); handleExportExcel(); }}
                  className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <FileSpreadsheet size={16} /> Export Excel
                </button>
                <button
                  onClick={() => { setShowActionMenu(false); handleExportPdf(); }}
                  className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                >
                  <FileText size={16} /> Export PDF
                </button>
                {currentUser && can(currentUser, 'MANAGE_SERVER') && (
                  <>
                    <hr className="my-1 border-slate-200" />
                    <button
                      onClick={() => { setShowActionMenu(false); setView('SESSION_LIST'); }}
                      className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <List size={16} /> Liste sessions
                    </button>
                    <button
                      onClick={() => { setShowActionMenu(false); setView('SCAN_LIST'); }}
                      className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <ScanLine size={16} /> Scan
                    </button>
                    <button
                      onClick={() => { setShowActionMenu(false); setHistoryOpen(true); }}
                      className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <History size={16} /> Historique
                    </button>
                    <button
                      onClick={() => { setShowActionMenu(false); setShowSettings(true); }}
                      className="w-full px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <Settings size={16} /> Param�tres
                    </button>
                  </>
                )}
                <hr className="my-1 border-slate-200" />
                {currentUser && (
                  <button
                    onClick={() => { setShowActionMenu(false); handleLogout(); }}
                    className="w-full px-4 py-3 text-left text-sm font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                  >
                    <LogOut size={16} /> Quitter
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </header>

      {/* Fen�tre Param�tres (synchro serveur + comptes utilisateurs) */}
      {showSettings && (
        <SettingsWindow
          serverUrl={serverUrl}
          syncEnabled={syncEnabled}
          syncConnected={syncConnected}
          onSaveServer={applyServerUrl}
          onToggleSync={toggleSync}
          onPullNow={async () => {
            const remote = await pullState(serverUrl);
            if (remote) {
              applyRemoteState(remote);
              showAlert('Donn�es tir�es du serveur', { type: 'info' });
            } else {
              showAlert('Impossible de joindre le serveur', { type: 'warning' });
            }
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Content */}
      <main className={`flex-1 p-4 md:p-6 space-y-5 max-w-6xl mx-auto w-full ${isMobile ? 'pb-[calc(env(safe-area-inset-bottom)+76px)]' : 'pb-[calc(env(safe-area-inset-bottom)+1rem)]'}`}>
        {/* Badges */}
         <StatsCards
           progress={progress}
           totalArticleCount={totalArticleCount}
           closedArticleCount={closedArticleCount}
           partialCount={partialCount}
           missingCount={missingCount}
           extraCount={extraCount}
           addedCount={addedCount}
           paletteCount={totalPalettes}
           scannedPaletteCount={scannedPaletteCount}
         />

        {/* Palette + Scanner � sticky on scroll */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-100 pb-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            <div className="bg-white p-5 rounded-2xl shadow-md border border-slate-200">
              <label className="block text-sm font-medium text-slate-700 mb-2">Num�ro de Palette</label>
              <div className="flex gap-2">
                <select
                  value={currentPalette}
                  onChange={(e) => setCurrentPalette(e.target.value)}
                  disabled={isClosed}
                  className="flex-1 min-w-0 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all font-bold tracking-wide disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                >
                  <option value={ALL_PALETTES}>Tous</option>
                  {paletteList.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <button
                  onClick={handlePrintPalette}
                  className="flex items-center gap-2 px-4 min-h-[44px] bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-medium transition-colors whitespace-nowrap"
                  title="Imprimer les articles de la palette s�lectionn�e"
                >
                  <Printer size={16} /> Imprimer
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">{isClosed ? 'Session cl�tur�e - palette verrouill�e.' : 'Choisissez une palette parmi celles d�finies pour cette session.'}</p>
            </div>
            <BarcodeScanner onScan={handleScan} disabled={!currentPalette || currentPalette === ALL_PALETTES || isClosed || !can(currentUser, 'SCAN_ARTICLES')} onManualAddClick={() => setManualFormOpen(true)} onShowHistory={() => setHistoryOpen(true)} />
          </div>
        </div>

        {/* D�tail du Rapprochement */}
        <ReconciliationTable
          data={reconciliationData}
          articles={articles}
          colisMap={colisMap}
          colisByRow={colisByRow}
          scannedItems={scannedItems}
          locked={isClosed}
          canEdit={can(currentUser, 'EDIT_SESSION')}
          paletteOptions={paletteList}
          activePalette={currentPalette}
          onEditRow={handleEditRow}
          onDeleteRow={handleDeleteRow}
          onUpdateColis={handleUpdateColis}
          onAssignPalette={handleAssignPalette}
        />

        <ManualAddModal
          open={manualFormOpen}
          onClose={() => setManualFormOpen(false)}
          onSubmit={handleManualAddItem}
          paletteOptions={paletteList}
          defaultPalette={currentPalette}
        />

        <HistoryModal 
          open={historyOpen} 
          onClose={() => setHistoryOpen(false)} 
          onMenuReturn={handleMenuReturn} 
          items={scannedItems} 
          onDelete={handleDeleteScan}
        />
      </main>

      {/* Zone d'impression palette - format « Liste de colisage » joint */}
      {printPalette && (() => {
         const rows = colisDetailForPalette(printPalette);
         const totColis = rows.reduce((a, r) => a + r.nbColis, 0);
         const totQty = rows.reduce((a, r) => a + r.totalQty, 0);
         const totPoids = rows.reduce((a, r) => {
           const article = getArticleByCode(articles, r.cableCode);
           return a + (article ? article.weight * r.totalQty : 0);
         }, 0);
         const destinataire = clients.find(c => c.name === activeSession?.client);
         const expediteur = expediteurs.find(exp => exp.id === (activeSession?.expediteurId || selectedExpediteurId)) || expediteurs[0];
         const sender = expediteur
           ? [expediteur.name, expediteur.address, expediteur.city, expediteur.phone ? `TEL: ${expediteur.phone}` : ''].filter(Boolean).join(' - ')
           : 'N/A';
         const printPrepareBy = activeSession?.prepareBy || prepareBy;
         const today = new Date().toLocaleDateString('fr-FR');
         const th = 'border border-slate-400 px-2 py-1.5';
         return (
           <div id="print-area" className="hidden print:block">
             <div className="p-8 text-slate-900">
                <div className="text-center mb-6">
                 <h1 className="text-3xl font-bold">PALETTE N° {printPalette.replace(/^PAL-/, '')}</h1>
                </div>

                <table className="w-full border-collapse mb-4 text-sm">
                  <tbody>
                    <tr>
                      <td className={`${th} w-1/2 align-top`}>
                        <span className="font-bold uppercase">REFERENCE FACTURE:</span>&nbsp;
                        <span className="font-medium">{activeSession?.invoiceNumber || 'à'}</span>
                        <div className="mt-2">
                          <span className="font-bold uppercase">DESTINATAIRE/DESTINATARIO</span>
                          <div className="mt-1">
                            <p className="font-semibold">{activeSession?.client || 'à'}</p>
                            <p>{destinataire?.address || ''}</p>
                            <p>{destinataire?.city || ''}</p>
                            {destinataire?.phone && <p>{destinataire.phone}</p>}
                         </div>
                       </div>
                     </td>
                     <td className={`${th} w-1/2 align-top`}>
                       <div>
                         <span className="font-bold uppercase">PR�PARER PAR</span>
                         <p className="mt-0.5 font-medium">{printPrepareBy || '⬦'}</p>
                       </div>
                       <div className="mt-2">
                         <span className="font-bold uppercase">EXP�DITEUR/METTENTE</span>
                         <p className="mt-0.5">{sender}</p>
                       </div>
                       <div className="mt-2 text-right">
                         <span className="text-xs text-slate-400">{today}</span>
                       </div>
                     </td>
                   </tr>
                 </tbody>
               </table>

               <table className="w-full border-collapse text-sm">
                 <thead>
                   <tr className="bg-slate-100">
                     <th className={`${th} text-left`}>
                       <span className="block font-bold text-xs uppercase">Riferimento</span>
                       <span className="block text-xs">R�f�rence</span>
                     </th>
                     <th className={`${th} text-center`}>
                       <span className="block font-bold text-xs uppercase">N° Colli</span>
                       <span className="block text-xs">N° Colis</span>
                     </th>
                     <th className={`${th} text-center`}>
                       <span className="block font-bold text-xs uppercase">Q.ta per collo</span>
                       <span className="block text-xs">Qte.par colis</span>
                     </th>
                     <th className={`${th} text-center`}>
                       <span className="block font-bold text-xs uppercase">Q.tà Total</span>
                       <span className="block text-xs">Qte Total</span>
                     </th>
                     <th className={`${th} text-center`}>
                       <span className="block font-bold text-xs uppercase">Numero Ordine</span>
                       <span className="block text-xs">N° commande</span>
                     </th>
                     <th className={`${th} text-right`}>
                       <span className="block font-bold text-xs uppercase">Peso</span>
                       <span className="block text-xs">Poids</span>
                     </th>
                   </tr>
                 </thead>
                 <tbody>
                   {rows.map((r, idx) => {
                     const article = getArticleByCode(articles, r.cableCode);
                     const poids = article ? article.weight * r.qtyPerColis : null;
                     const poidsDisplay = (poids === null || poids === 0) ? '-' : poids.toLocaleString('fr-FR', { minimumFractionDigits: 3 });
                     return (
                       <tr key={`${idx}-${r.cableCode}-${r.orderNumber}`}>
                         <td className={`${th} font-mono font-semibold`}>
                           {r.cableCode}
                           <span className="block text-[10px] font-normal text-slate-500">
                             {article ? article.designation : 'Code non r�f�renc�'}
                           </span>
                         </td>
                         <td className={`${th} text-center`}>{r.nbColis}</td>
                         <td className={`${th} text-center`}>{r.qtyPerColis}</td>
                         <td className={`${th} text-center font-semibold`}>{r.totalQty}</td>
                         <td className={`${th} text-center`}>{r.orderNumber || '-'}</td>
                         <td className={`${th} text-right`}>{poidsDisplay}</td>
                       </tr>
                     );
                   })}
                   <tr>
                     <td className={`${th} text-right font-bold uppercase`} colSpan={2}>Totaux</td>
                     <td className={`${th} text-center font-bold`}>{totColis}</td>
                     <td className={`${th} text-center font-bold`}>{totQty}</td>
                     <td className={`${th} text-center`}>�</td>
                     <td className={`${th} text-right font-bold`}>{totPoids.toLocaleString('fr-FR', { minimumFractionDigits: 3 })}</td>
                   </tr>
                 </tbody>
               </table>

               <div className="mt-6 text-sm">
                 <span className="font-bold">Commentaire :</span>
                 <span className="ml-2 tracking-widest">____________________________________________________</span>
               </div>
             </div>
           </div>
         );
       })()}

      {/* Barre de navigation mobile en bas (Menu Principal / Session / Scan) à Historique DANS la session */}
      {isMobile && (
        <BottomNavBar
          active="SESSION_LIST"
          onHome={goHome}
          onSessions={goSessions}
          onScan={openScanFromMenu}
          onSettings={() => setShowSettings(true)}
        />
      )}
    </div>
  );
}

export default App;




















