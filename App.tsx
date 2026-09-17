import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { ArrowLeft, Printer, FileText, FileSpreadsheet, Menu, ChevronDown, LogOut, List, ScanLine, History, MoreVertical, Settings, RefreshCw } from 'lucide-react';
import { Printer as CapPrinter } from '@capgo/capacitor-printer';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';

// Une étiquette peut être scannée plusieurs fois d'affilée avec des données identiques :
// chaque scan doit produire un colis distinct. Le compteur garantit des IDs uniques même
// pour des scans dans la même milliseconde (aucun doublon fusionné par identifiant).
let scanIdCounter = 0;
const nextScanId = (): string => `${Date.now()}-${(scanIdCounter++).toString(36)}`;

// Feedback haptique + sonore sur scan autorisé et stocké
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
import { ReconciliationTable } from './components/ReconciliationTable';
import { ManualAddModal } from './components/ManualAddModal';
import { HistoryModal } from './components/HistoryModal';
import { StatsCards } from './components/StatsCards';
import { SessionList } from './components/SessionList';
import { ArticleWindow } from './components/ArticleWindow';
import { ClientWindow } from './components/ClientWindow';
import { ExpediteurWindow } from './components/ExpediteurWindow';
import { InvoiceItem, ScannedItem, ReconciliationStatus, DeliverySession, Article, Client, Expediteur, ColisGroupLine } from './types';
import { getSessionStatus, SESSION_STATUS_META, loadSessions, saveSessions } from './services/deliverySessions';
import { loadArticles, saveArticles, getArticleByCode } from './services/articles';
import { loadClients, saveClients } from './services/clients';
import { loadExpediteurs, saveExpediteurs } from './services/expediteurs';
import { computeColisGroups } from './services/colis';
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
  subscribeLocalSync,
  normalizeServerUrl,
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

const ACTIVE_SESSION_KEY = 'pointagepro_active_session_id';

const loadActiveSessionId = (): string | null => {
  try {
    return localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
};

const saveActiveSessionId = (id: string | null) => {
  try {
    if (id) {
      localStorage.setItem(ACTIVE_SESSION_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {
    /* ignore */
  }
};

const isNativeApp = (): boolean => !!(window as any).Capacitor?.isNativePlatform?.();

// Détection mobile : Capacitor (APK) ou écran < 768px
const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState<boolean>(() => isNativeApp() || (typeof window !== 'undefined' && window.innerWidth < 768));
  useEffect(() => {
    const onResize = () => setIsMobile(isNativeApp() || window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return isMobile;
};

// Fusion déterministe de deux états de session (local d'abord, distant ensuite) :
//  - scannedItems : union par id (ordre local conservé, éléments distants ajoutés à la fin)
//  - invoiceItems : union par id
//  - colis        : fusion par clé (local prioritaire par clé)
//  - _pruneScanIds / _pruneInvoiceIds : suppressions propagées par le serveur ;
//    un élément supprimé ailleurs ne réapparaît pas chez les autres clients.
const mergeSessionData = (
  local: { invoiceItems: InvoiceItem[]; scannedItems: ScannedItem[]; colis?: Record<string, ColisGroupLine[]> },
  remote: { invoiceItems?: InvoiceItem[]; scannedItems?: ScannedItem[]; colis?: Record<string, ColisGroupLine[]>; _pruneScanIds?: string[]; _pruneInvoiceIds?: string[] }
) => {
  const pruneScans = new Set(remote._pruneScanIds || []);
  const pruneInvs = new Set(remote._pruneInvoiceIds || []);
  const scanMap = new Map<string, ScannedItem>();
  local.scannedItems.forEach((s) => {
    if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
  });
  (remote.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id) && !scanMap.has(s.id)) scanMap.set(s.id, s);
  });
  const invMap = new Map<string, InvoiceItem>();
  local.invoiceItems.forEach((i) => {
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

// Fusion d'une liste d'entités par id (locale d'abord, distante ensuite)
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
  const [currentPalette, setCurrentPalette] = useState<string>('');
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);
  const [scannedItems, setScannedItems] = useState<ScannedItem[]>([]);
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
  const [colisMap, setColisMap] = useState<Record<string, ColisGroupLine[]>>({});
  const [prepareBy, setPrepareBy] = useState<string>(() => {
    try {
      return localStorage.getItem('pointagepro_prepare_by') || '';
    } catch {
      return '';
    }
  });

  // -- AUTH: écran login au démarrage --
  const [currentUser, setCurrentUserState] = useState<any>(() => {
    ensureDefaultAdmin();
    return getCurrentUser();
  });
const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showAdminMenu, setShowAdminMenu] = useState<boolean>(false);
  const [showActionMenu, setShowActionMenu] = useState<boolean>(false);
  const adminMenuRef = useRef<HTMLDivElement>(null);
  const [showSyncModal, setShowSyncModal] = useState<boolean>(false);
  const [newSessionSignal, setNewSessionSignal] = useState<number>(0);

  // Fermer le menu admin au clic à l'extérieur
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

  // Autodétection de l'IP du serveur au premier lancement si aucune IP n'est configurée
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
  // Identifiant unique de ce client (anti-écho SSE + suivi côté serveur)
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

  // Marqueur « l'utilisateur vient de modifier la session active » — push temps réel
  const viewDirtyRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);
  const mirrorPendingRef = useRef(false);

  // Applique l'URL saisie (bouton "Enregistrer") -> ne redéclenche SSE qu'ici
  const applyServerUrl = (url: string) => {
    const normalized = normalizeServerUrl(url.trim());
    setServerUrl(normalized);
    setServerUrlState(normalized);
    setServerDraft(normalized);
  };

  // Active/désactive la synchro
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

  // Fusionne un état distant dans l'état local (jamais de perte locale)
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
            ...local,
            ...rs,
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
    setArticles(prev => mergeById(prev, remote.articles));
    setClients(prev => mergeById(prev, remote.clients));
    setExpediteurs(prev => mergeById(prev, remote.expediteurs));
  }, []);

  // Pull initial au montage si synchro activée (puis renvoi des push en attente)
  useEffect(() => {
    if (!syncEnabled || !serverUrl) return;
    setPushContext(serverUrl, clientIdRef.current);
    (async () => {
      flushNow();
      const remote = await pullState(serverUrl);
      if (remote) applyRemoteState(remote);
    })();
  }, [syncEnabled, serverUrl, applyRemoteState]);

  // Pull garanti au montage, même si syncDisabled
  useEffect(() => {
    if (!serverUrl) return;
    setPushContext(serverUrl, clientIdRef.current);
    (async () => {
      await flushNow();
      const remote = await pullState(serverUrl);
      if (remote) applyRemoteState(remote);
    })();
  }, []);


  // SSE temps réel
  useEffect(() => {
    if (!syncEnabled || !serverUrl) {
      setSyncConnected(false);
      return;
    }
    const unsub = subscribeSSE(
      serverUrl,
      (data) => {
        const { type, payload } = data;
        // Mettre à jour le timestamp de dernière synchro à chaque événement reçu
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
              ...local,
              ...payload,
              invoiceItems: pair.invoiceItems,
              scannedItems: pair.scannedItems,
              colis: pair.colis,
            };
            const next = prev.map((s) => (s.id === payload.id ? merged : s));
            saveSessions(next);
            // L'écran de la session ouverte se rafraîchit en temps réel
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
          setArticles((prev) => mergeById(prev, [payload]));
        } else if (type === 'client' && payload) {
          setClients((prev) => mergeById(prev, [payload]));
        } else if (type === 'expediteur' && payload) {
          setExpediteurs((prev) => mergeById(prev, [payload]));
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
          // Au rétablissement de la connexion : renvoyer les données en attente
          // puis re-pull pour réconcilier l'état.
          flushNow().then(async () => {
            const remote = await pullState(serverUrl);
            if (remote) applyRemoteState(remote);
          });
        },
        onResume: () => {
          // Reprise depuis foreground (Capacitor) : flush + re-pull immédiat
          flushNow().then(async () => {
            const remote = await pullState(serverUrl);
            if (remote) applyRemoteState(remote);
          });
        },
      }
    );
    return unsub;
  }, [syncEnabled, serverUrl, applyRemoteState]);

  // Miroir : copie les données distantes fusionnées dans l'écran de session actif
  useEffect(() => {
    if (!mirrorPendingRef.current) return;
    mirrorPendingRef.current = false;
    const s = sessions.find((x) => x.id === activeSessionId);
    if (!s) return;
    setInvoiceItems(s.invoiceItems);
    setScannedItems(s.scannedItems);
    setColisMap(s.colis || {});
  }, [sessions, activeSessionId]);

  // Push temps réel : toute modification de la session active (scan, édition,
  // colisage⬦) est persistée localement ET poussée immédiatement au serveur.
  useEffect(() => {
    if (!syncEnabled || !serverUrl || !activeSessionId) return;
    if (!viewDirtyRef.current) return;
    viewDirtyRef.current = false;
    const session = sessions.find((s) => s.id === activeSessionId);
    if (!session) return;
    const updated = { ...session, invoiceItems, scannedItems, colis: colisMap };
    const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
    saveSessions(next);
    setSessions(next);
    enqueuePush('session', updated, serverUrl, clientIdRef.current);
  }, [syncEnabled, serverUrl, activeSessionId, invoiceItems, scannedItems, colisMap, sessions]);

  // Push vers le serveur via la file séquentielle (aucune perte même en rafale)
  const schedulePush = useCallback(
    (type: 'session' | 'article' | 'client' | 'expediteur' | 'session-deleted' | 'article-deleted' | 'client-deleted' | 'expediteur-deleted', payload: any) => {
      if (!syncEnabled || !serverUrl) return;
      enqueuePush(type, payload, serverUrl, clientIdRef.current);
    },
    [syncEnabled, serverUrl]
  );

  const activeSession = sessions.find(s => s.id === activeSessionId) || null;

  // Restore session from localStorage on mount
  useEffect(() => {
    if (activeSessionId && sessions.length > 0) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        setInvoiceItems(session.invoiceItems || []);
        setScannedItems(session.scannedItems || []);
        setColisMap(session.colis || {});
        setCurrentPalette(ALL_PALETTES);
        setView('SESSION');
      } else {
        // Session ID exists but not found in local sessions - clear it
        saveActiveSessionId(null);
        setActiveSessionId(null);
      }
    }
  }, [activeSessionId, sessions]);

  // Ref miroir de l'id actif (accessible dans les callbacks SSE sans dépendance)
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
    setCurrentPalette(ALL_PALETTES);
    const cur = sessions.find(s => s.id === id);
    if (cur) {
      const updated = {
        ...cur,
        closed: true,
        invoiceItems,
        scannedItems,
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined,
        colis: colisMap,
      };
      if (syncEnabled && serverUrl) enqueuePush('session', updated, serverUrl, clientIdRef.current);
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
    setCurrentPalette(ALL_PALETTES);
  };

  const isClosed = !!activeSession?.closed;

  // -- LOGIC: Reconciliation --
  // La quantité effective d'une ligne est la quantité scannée, sauf si les colis
  // ont été modifiés manuellement (nb colis — qté/colis) : c'est alors la quantité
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
      const idx = key.indexOf('-');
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

  // -- LOGIC: New KPI — article-count-based progression --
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

  // -- LOGIC: Palettes définies pour la session (PAL-001 ⬦ PAL-0NN) --
  // Le nombre de palettes est fixé à la création/modification de la session :
  // impossible d'en utiliser plus que ce nombre.
  const paletteList = useMemo(() => {
    const count = activeSession?.paletteCount || Math.max(1, distinctPalettes);
    return Array.from({ length: count }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`);
  }, [activeSession?.paletteCount, distinctPalettes]);

  // Colis (étiquettes) regroupés par ligne (code câble + n° ordre)
  const colisByRow = useMemo(() => {
    const result: Record<string, ColisGroupLine[]> = {};
    computeColisGroups(scannedItems).forEach(g => {
      const key = `${g.cableCode}-${g.orderNumber}`;
      if (!result[key]) result[key] = [];
      result[key].push({ qtyPerColis: g.qtyPerColis, nbColis: g.nbColis });
    });
    return result;
  }, [scannedItems]);

  // -- LOGIC: Colis de la palette à imprimer (scannés + modifications manuelles synchronisées) --
  // Une LIGNE PAR COLIS : chaque étiquette scannée (même code/quantité/ordre identiques sur
  // la même palette) et chaque colis saisi manuellement apparaît individuellement.
  // Tous les types de codes sont conservés tels quels (aucune conversion) :
  //  - codes présents dans le catalogue articles : désignation + poids
  //  - codes non référencés (article non étiqueté / code d'un autre type) : affichés quand même, poids 'à'
  // Les lignes de colisage manuelles sont prises en compte dans tous les états :
  //  - sans palette : appliquées à toutes les palettes (anciennes saisies)
  //  - avec palette : appliquées uniquement à la palette imprimée
  //  - ajoutées pour un code/ordre sans étiquette scannée dans la palette : ajoutées quand même
  const colisDetailForPalette = useCallback((paletteId: string): { cableCode: string; orderNumber: string; qty: number }[] => {
    const base = scannedItems.filter(s => s.paletteId === paletteId);
    const manualByKey = new Map<string, ColisGroupLine[]>();
    Object.entries(colisMap).forEach(([key, lines]: [string, ColisGroupLine[]]) => {
      const applicable = lines.filter(l => !l.palette || l.palette === paletteId);
      if (applicable.length > 0) manualByKey.set(key, applicable);
    });
    const rows: { cableCode: string; orderNumber: string; qty: number }[] = [];
    // 1) étiquettes scannées non remplacées par une ligne manuelle : une ligne par colis
    base.forEach(s => {
      const key = `${s.cableCode}-${s.orderNumber}`;
      if (manualByKey.has(key)) return;
      rows.push({ cableCode: s.cableCode, orderNumber: s.orderNumber, qty: s.quantity });
    });
    // 2) Lignes manuelles (remplacées ou ajoutées) : une ligne par colis déclaré
    manualByKey.forEach((lines, key) => {
      const idx = key.indexOf('-');
      if (idx <= 0) return;
      const cableCode = key.slice(0, idx);
      const orderNumber = key.slice(idx + 1);
      lines.forEach(l => {
        for (let i = 0; i < l.nbColis; i++) {
          rows.push({ cableCode, orderNumber, qty: l.qtyPerColis });
        }
      });
    });
    return rows;
  }, [scannedItems, colisMap]);

  // -- HANDLERS --
  // état pour la logique d'étiquettes similaires
  const [similarScanState, setSimilarScanState] = useState<{
    active: boolean;
    cableCode: string;
    orderNumber: string;
    quantity: number;
    confirmed: boolean; // true = utilisateur a confirmé "oui, ajouter similaire"
    lastScanTime: number;
  }>({
    active: false,
    cableCode: '',
    orderNumber: '',
    quantity: 0,
    confirmed: false,
    lastScanTime: 0,
  });

  // Debounce 3 secondes PAR ÉTIQUETTE (même cableCode + orderNumber)
  // étiquette différente = scan immédiat ; même étiquette = attendre 3s
  const lastScanPerLabelRef = useRef<Map<string, number>>(new Map());

  const handleScan = useCallback((barcodeString: string) => {
    if (isClosed) return;
    
    // Parse early to get label key for debounce
    // (format attendu: CodeCable;Quantité;NuméroOrdre)
    const cleanForKey = barcodeString.replace(/[\r\n\t]+/g, '').trim();
    const partsForKey = cleanForKey.split(/;\s*/);
    let labelKey = '';
    if (partsForKey.length >= 2 && partsForKey[0].trim()) {
      labelKey = partsForKey[0].trim() + '|' + (partsForKey[2]?.trim() || '');
    } else if (partsForKey.length === 1 && partsForKey[0].trim()) {
      labelKey = partsForKey[0].trim() + '|';
    }
    
    // Debounce 3 secondes PAR ÉTIQUETTE
    const now = Date.now();
    if (labelKey) {
      const lastTime = lastScanPerLabelRef.current.get(labelKey) || 0;
      if (now - lastTime < 3000) {
        return; // Ignore scan même étiquette < 3s
      }
      lastScanPerLabelRef.current.set(labelKey, now);
    }

    // Bloquer si palette = "TOUTES" ou vide
    if (!currentPalette || currentPalette === ALL_PALETTES) {
      alert('Veuillez sélectionner une palette avant de scanner.');
      return;
    }
    viewDirtyRef.current = true;
    
    // Special case handling: if barcode contains "msamtphone" or "douchiette android"
    const lowerBarcode = barcodeString.toLowerCase();
    if (lowerBarcode.includes('msamtphone') || lowerBarcode.includes('douchiette android')) {
      // Extract parts for the special invoice model
      // NEW FORMAT: cable;qty;order  (le « ; » est le SEUL séparateur) 
      const parts = barcodeString.split(';');
      const cable = parts[0] ? parts[0].trim() : '';
      const qtyRaw = parts.length >= 2 ? parts[1].trim().replace(/[^0-9]/g, '') : '';
      const order = parts.length >= 3 ? parts[2].trim() : '';
      const specialItem: InvoiceItem = {
        id: `special-${cable}-${order}`,
        cableCode: cable,
        orderNumber: order,
        expectedQuantity: parseInt(qtyRaw) || 1, // default quantity for model
      };
      setInvoiceItems(prev => [...prev, specialItem]);
      // Also add a ScannedItem entry if needed for tracking
      if (parts.length >= 2) {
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
      // Feedback haptique + sonore (scan autorisé et stocké)
      triggerScanFeedback();
      // Reset similar scan state on special format
      setSimilarScanState({ active: false, cableCode: '', orderNumber: '', quantity: 0, confirmed: false, lastScanTime: now });
      return;
    }

    // Normal processing
    // NOUVEAU FORMAT: CodeCable;Quantité;NuméroOrdre
    // (quantité en 2e position, numéro d'ordre en 3e)
    // Tolérance: on nettoie le code (retours ligne, espaces, caractères non imprimables)
    const clean = barcodeString.replace(/[\r\n\t]+/g, '').trim();
    // Séparateurs possibles: « ; » UNIQUEMENT.
    // À ne PAS le tiret "-" ni la virgule, ni le pipe "|" : les codes câbles réels
    // contiennent des caractères spéciaux (ex. "*7283_5922-1") qui doivent être conservés
    // intact dans le champ code. Seul « ; » sépare code, quantité et numéro d'ordre.
    const parts = clean.split(/;\s*/);

    // Extraire les infos du scan actuel
    let scannedCableCode = '';
    let scannedOrderNumber = '';
    let scannedQuantity = 0;
    let isValidFormat = false;

    if (parts.length >= 3 && parts[0].trim() && parts[1].trim()) {
      scannedCableCode = parts[0].trim();
      scannedQuantity = parseInt(parts[1].trim().replace(/[^0-9]/g, '')) || 0;
      scannedOrderNumber = parts[2].trim();
      isValidFormat = true;
    } else if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
      scannedCableCode = parts[0].trim();
      scannedQuantity = parseInt(parts[1].trim().replace(/[^0-9]/g, '')) || 0;
      scannedOrderNumber = '';
      isValidFormat = true;
    } else if (parts.length === 1 && parts[0].trim()) {
      scannedCableCode = parts[0].trim();
      scannedQuantity = 1;
      scannedOrderNumber = '';
      isValidFormat = true;
    }

    if (!isValidFormat) {
      alert("Format de code barre invalide. Attendu: CodeCable;Quantité;NuméroOrdre");
      return;
    }

    // LOGIQUE ÉTIQUETTES SIMILAIRES
    // Même étiquette = même cableCode + même orderNumber
    const isSameLabel = similarScanState.active && 
      similarScanState.cableCode === scannedCableCode && 
      similarScanState.orderNumber === scannedOrderNumber;

    const isDifferentLabel = similarScanState.active && 
      (similarScanState.cableCode !== scannedCableCode || similarScanState.orderNumber !== scannedOrderNumber);

    // Si étiquette DIFFÉRENTE scannée -> RÉINITIALISER l'état similaire
    if (isDifferentLabel) {
      setSimilarScanState({ 
        active: true, 
        cableCode: scannedCableCode, 
        orderNumber: scannedOrderNumber, 
        quantity: scannedQuantity, 
        confirmed: false, 
        lastScanTime: now 
      });
      // Continue to add this different label normally
    }

    // Si MÊME étiquette et pas encore confirmé -> demander confirmation
    if (isSameLabel && !similarScanState.confirmed) {
      const confirmAdd = window.confirm(
        `étiquette identique détectée (${scannedCableCode}${scannedOrderNumber ? ';'+scannedOrderNumber : ''}).\n` +
        `Voulez-vous ajouter automatiquement les étiquettes similaires suivantes ?`
      );
      if (confirmAdd) {
        setSimilarScanState(prev => ({ ...prev, confirmed: true }));
        // Continue to add this scan
      } else {
        // User said no -> reset similar state, don't add this scan
        setSimilarScanState({ active: false, cableCode: '', orderNumber: '', quantity: 0, confirmed: false, lastScanTime: now });
        return;
      }
    }

    // Si MÊME étiquette et confirmé -> ajouter SANS demander (mode similaire actif)
    if (isSameLabel && similarScanState.confirmed) {
      // Add automatically without prompt
    }

    // Si NOUVELLE étiquette (pas d'état actif ou reset) -> démarrer nouvel état
    if (!similarScanState.active || isDifferentLabel) {
      setSimilarScanState({ 
        active: true, 
        cableCode: scannedCableCode, 
        orderNumber: scannedOrderNumber, 
        quantity: scannedQuantity, 
        confirmed: false, 
        lastScanTime: now 
      });
    }

    // Ajouter le scan
    const newItem: ScannedItem = {
      id: nextScanId(),
      originalBarcode: clean,
      cableCode: scannedCableCode,
      quantity: scannedQuantity,
      orderNumber: scannedOrderNumber,
      paletteId: currentPalette,
      timestamp: new Date(now)
    };
    setScannedItems(prev => [newItem, ...prev]);
    
    // Feedback haptique + sonore (scan autorisé et stocké)
    triggerScanFeedback();
    
    // Mettre à jour lastScanAt sur la session active
    if (activeSessionId) {
      setSessions(prev => prev.map(s => 
        s.id === activeSessionId ? { ...s, lastScanAt: now } : s
      ));
    }

    // SYNCHRONISATION TEMPS RÉEL - broadcast SSE
    if (activeSessionId && syncEnabled) {
      // Déclencher une sync immédiate via l'API serveur
      fetch(`${serverUrl}/api/sessions/${activeSessionId}/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          scannedItem: newItem,
          sessionId: activeSessionId 
        })
      }).catch(() => {}); // Silent fail, SSE recevra la mise à jour
    }

  }, [currentPalette, activeSessionId, isClosed, serverUrl, syncEnabled, similarScanState]);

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
    
    // Sync serveur immédiate
    if (activeSessionId && syncEnabled) {
      fetch(`${serverUrl}/api/sessions/${activeSessionId}/delete-scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scanId, sessionId: activeSessionId })
      }).catch(() => {});
    }
  }, [scannedItems, activeSessionId, serverUrl, syncEnabled]);

  const handleEditRow = (row: ReconciliationStatus, newQuantity: number) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    // Suppression des anciens scans de la ligne (remplacés par la nouvelle quantité)
    const removedIds = scannedItems
      .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
      .map((s) => s.id);
    if (activeSessionId) addSessionPrunes(activeSessionId, removedIds);
    
    // Mettre à jour les scans localement
    setScannedItems(prev => {
      const kept = prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      if (newQuantity <= 0) return kept;
      const scan: ScannedItem = {
        id: nextScanId(),
        originalBarcode: `${row.item.cableCode};${newQuantity};${row.item.orderNumber}`,
        cableCode: row.item.cableCode,
        orderNumber: row.item.orderNumber,
        quantity: newQuantity,
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : '',
        timestamp: new Date(),
      };
      return [scan, ...kept];
    });
    
    // SYNCHRONISATION TEMPS RÉEL pour édition d'une ligne
    if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        const updatedScannedItems = scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
        if (newQuantity > 0) {
          updatedScannedItems.unshift({
            id: nextScanId(),
            originalBarcode: `${row.item.cableCode};${newQuantity};${row.item.orderNumber}`,
            cableCode: row.item.cableCode,
            orderNumber: row.item.orderNumber,
            quantity: newQuantity,
            paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : '',
            timestamp: new Date(),
          });
        }
        const updatedSession = { ...session, scannedItems: updatedScannedItems };
        enqueuePush('session', updatedSession, serverUrl, clientIdRef.current);
        
        // SSE push direct
        fetch(`${serverUrl}/api/sessions/${activeSessionId}/scan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            scannedItem: updatedScannedItems[0],
            sessionId: activeSessionId,
            edit: true,
            removedIds: removedIds
          })
        }).catch(() => {});
      }
    }
  };

  const handleDeleteRow = (row: ReconciliationStatus) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const isExtra = row.item.expectedQuantity === 0;
    if (isExtra) {
      // Ligne hors-facture : suppression des scans correspondants
      const removedIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);
      if (activeSessionId) addSessionPrunes(activeSessionId, removedIds);
      
      setScannedItems(prev => prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)));
      
      // SYNCHRONISATION TEMPS RÉEL pour suppression d'une ligne hors-facture
      if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const updatedScannedItems = scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
          const updatedSession = { ...session, scannedItems: updatedScannedItems };
          enqueuePush('session', updatedSession, serverUrl, clientIdRef.current);
          
          fetch(`${serverUrl}/api/sessions/${activeSessionId}/delete-scan`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scanId: removedIds[0], sessionId: activeSessionId })
          }).catch(() => {});
        }
      }
    } else {
      // Ligne de facture : suppression de la ligne (prune pour éviter la résurrection)
      if (activeSessionId) addSessionPrunes(activeSessionId, [], [row.item.id]);
      setInvoiceItems(prev => prev.filter(inv => inv.id !== row.item.id));
      
      // SYNCHRONISATION TEMPS RÉEL pour suppression d'une ligne de facture
      if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const updatedSession = {
            ...session,
            invoiceItems: session.invoiceItems.filter(i => i.id !== row.item.id),
            _pruneInvoiceIds: [...(session._pruneInvoiceIds || []), row.item.id]
          };
          enqueuePush('session', updatedSession, serverUrl, clientIdRef.current);
          
          fetch(`${serverUrl}/api/sessions/${activeSessionId}/delete-invoice-item`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ invoiceItemId: row.item.id, sessionId: activeSessionId })
          }).catch(() => {});
        }
      }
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

  // -- CRUD ENTITÉS : modification / suppression (persistance locale + synchro) --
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

  // -- AJOUT MANUEL D'ARTICLE (créé une ligne facture + un scan) --
  // Synchronisation temps réel ajoutée pour toutes les modifications
  const handleManualAddItem = useCallback((cableCode: string, quantity: number, orderNumber: string, paletteId: string) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const invId = `MAN-${Date.now()}-${cableCode}-${orderNumber}`;
    setInvoiceItems(prev => {
      if (prev.some(i => i.id === invId)) return prev;
      return [...prev, { id: invId, cableCode, orderNumber, expectedQuantity: quantity }];
    });
    const newScannedItem: ScannedItem = {
      id: nextScanId(),
      originalBarcode: `${cableCode};${quantity};${orderNumber}`,
      cableCode,
      orderNumber,
      quantity,
      paletteId: paletteId || (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : ''),
      timestamp: new Date(),
    };
    setScannedItems(prev => [newScannedItem, ...prev]);
    
    // SYNCHRONISATION TEMPS RÉEL pour ajout manuel
    if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        const updatedSession = {
          ...session,
          invoiceItems: [...session.invoiceItems, { id: invId, cableCode, orderNumber, expectedQuantity: quantity }],
          scannedItems: [newScannedItem, ...session.scannedItems],
          lastScanAt: Date.now()
        };
        // Push local vers le serveur
        enqueuePush('session', updatedSession, serverUrl, clientIdRef.current);
        
        // SSE push direct pour sync immédiate
        fetch(`${serverUrl}/api/sessions/${activeSessionId}/scan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            scannedItem: newScannedItem,
            sessionId: activeSessionId,
            manualAdd: true,
            invoiceItem: { id: invId, cableCode, orderNumber, expectedQuantity: quantity }
          })
        }).catch(() => {}); // Silent fail, SSE recevra la mise à jour
      }
    }
  }, [isClosed, currentPalette, activeSessionId, syncEnabled, serverUrl, clientIdRef, sessions, enqueuePush]);

  const handleUpdateColis = (key: string, lines: ColisGroupLine[]) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    setColisMap(prev => {
      const newColisMap = { ...prev, [key]: lines };
      // Broadcast local sync
      broadcastLocalSync({
        type: 'colis',
        payload: { key, lines, activeSessionId }
      });
      // Push to server
      if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          enqueuePush('session', { ...session, colis: newColisMap }, serverUrl, clientIdRef.current);
        }
      }
      return newColisMap;
    });
  };

  const handleAssignPalette = (key: string, qtyPerColis: number, palette: string) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const updated = palette || palette === '' ? palette : null;
    setScannedItems(prev => {
      const updatedItems = prev.map(s => {
        if (s.cableCode + '-' + s.orderNumber === key) {
          return { ...s, paletteId: updated || '' };
        }
        return s;
      });
      // Broadcast local sync for multi-tab
      broadcastLocalSync({
        type: 'session',
        payload: { id: activeSessionId, scannedItems: updatedItems }
      });
      // Push to server if sync enabled
      if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          enqueuePush('session', { ...session, scannedItems: updatedItems }, serverUrl, clientIdRef.current);
        }
      }
      return updatedItems;
    });
  };

const handlePrintPalette = async () => {
    if (!currentPalette || currentPalette === ALL_PALETTES) {
      alert('Saisissez d\'abord un numéro de palette (autre que « Tous »).');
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
        alert('Impression impossible : ' + (err instanceof Error ? err.message : String(err)));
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
    setCurrentPalette(ALL_PALETTES);
    setView('SESSION');
  };

  const backToList = () => {
    if (activeSessionId) {
      // Persiste et pousse la session avant de quitter l'écran (aucun scan perdu)
      const cur = sessions.find((s) => s.id === activeSessionId);
      if (cur) {
        const updated = {
          ...cur,
          invoiceItems,
          scannedItems,
          paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined,
          colis: colisMap,
        };
        const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
        saveSessions(next);
        setSessions(next);
        viewDirtyRef.current = false;
        if (syncEnabled && serverUrl) enqueuePush('session', updated, serverUrl, clientIdRef.current);
      }
    }
    setView('SESSION_LIST');
    setActiveSessionId(null);
    saveActiveSessionId(null);
  };

  // -- NAVIGATION MOBILE (écran d'accueil + barre du bas) --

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

  // Ouvre la dernière session avec activité de scan (depuis menu Home ou barre Scan)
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
        alert('Ouvrez une session de livraison pour scanner (aucune session avec activité de scan).');
      }
    }
  };

  const handleLockSession = () => {
    if (view !== 'SESSION' || !activeSession) {
      alert('Ouvrez d\'abord une session pour la clôturer.');
      return;
    }
    if (confirm(`Clôturer la session de livraison de ${activeSession.client} ?`)) {
      handleCloseSession(activeSession.id);
    }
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
                alert('Données tirées du serveur');
              } else {
                alert('Impossible de joindre le serveur');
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
                alert('Données tirées du serveur');
              } else {
                alert('Impossible de joindre le serveur');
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
            else if (nav === 'REPORTS') alert('Module Rapports à bientôt disponible.');
          }}
          onNewScan={() => {
            if (activeSessionId) {
              setView('SESSION');
              const count = activeSession?.paletteCount || Math.max(1, distinctPalettes);
              const list = Array.from({ length: count }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`);
              setCurrentPalette(list[0] || 'TOUTES');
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

  // SCAN_LIST : liste des sessions non clôturées / en cours (pour scanner)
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
                alert('Données tirées du serveur');
              } else {
                alert('Impossible de joindre le serveur');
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

  const handleExportPdf = () => {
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
    doc.text('Résumé', 40, y); y += 18;
    doc.setFontSize(10);
    doc.setTextColor(40, 50, 70);
    doc.text(`Articles clôturés : ${closedArticleCount} / ${totalArticleCount} (${progress}%)    Écarts : ${errorCount}`, 40, y); y += 16;
    doc.text(`Anomalies (partiel + manquant + surplus + ajoutés) : ${partialCount + missingCount + extraCount + addedCount}`, 40, y); y += 26;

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

  const handleExportExcel = () => {
    if (!activeSession) return;
    const header = ['Statut', 'Catégorie article', "Code câble", 'N° Ordre', 'Palette numéro', 'Nb colis', 'Scanné', 'Attendu', 'écart'];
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
        {/* Status badge — always visible on all screen sizes */}
        {isClosed ? (
          <span className="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap bg-emerald-100 text-emerald-700">
            Clôturée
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
              title="Rouvrir la session (déverrouille tous les champs)"
            >
              Rouvrir
            </button>
          ) : (
            <button
              onClick={() => activeSession && handleCloseSession(activeSession.id)}
              className="px-3 min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors flex items-center"
              title="Clôturer la session (verrouille tous les champs)"
            >
              Clôturer
            </button>
          )}
          {syncEnabled && lastSyncAt && (
            <span className="text-xs text-slate-500 font-mono bg-slate-100 px-2 py-1 rounded" title="Dernière synchronisation">
              Dernière synchro : {new Date(lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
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
                        <Settings size={16} /> Paramètres
                      </button>
                      <button
                        onClick={() => { setShowAdminMenu(false); handleLogout(); }}
                        className="w-full px-4 py-3 text-left text-sm font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                      >
                        <LogOut size={16} /> Déconnexion
                      </button>
                    </div>
                  )}
                </>
              )}
              <button
                onClick={handleLogout}
                className="px-3 min-h-[44px] rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold transition-colors"
                title="Se déconnecter"
              >
                Quitter
              </button>
            </div>
          )}
        </div>

        {/* Mobile: ⋮ actions dropdown (hidden on desktop) */}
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
                {/* Clôturer / Rouvrir */}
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
                    Clôturer session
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
                      <Settings size={16} /> Paramètres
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

      {/* Fenêtre Paramètres (synchro serveur + comptes utilisateurs) */}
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
              alert('Données tirées du serveur');
            } else {
              alert('Impossible de joindre le serveur');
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

        {/* Palette + Scanner — sticky on scroll */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-100 pb-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            <div className="bg-white p-5 rounded-2xl shadow-md border border-slate-200">
              <label className="block text-sm font-medium text-slate-700 mb-2">Numéro de Palette</label>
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
                  title="Imprimer les articles de la palette sélectionnée"
                >
                  <Printer size={16} /> Imprimer
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">{isClosed ? 'Session clôturée - palette verrouillée.' : 'Choisissez une palette parmi celles définies pour cette session.'}</p>
            </div>
            <BarcodeScanner onScan={handleScan} disabled={!currentPalette || isClosed || !can(currentUser, 'SCAN_ARTICLES')} onManualAddClick={() => setManualFormOpen(true)} onShowHistory={() => setHistoryOpen(true)} />
          </div>
        </div>

        {/* Détail du Rapprochement */}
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
        const totColis = rows.length;
        const totQty = rows.reduce((a, r) => a + r.qty, 0);
        const totPoids = rows.reduce((a, r) => {
          const article = getArticleByCode(articles, r.cableCode);
          return a + (article ? article.weight * r.qty : 0);
        }, 0);
        const perCodeCounter = new Map<string, number>();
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
              <div className="flex justify-between items-start mb-4">
                <h1 className="text-2xl font-bold tracking-wide">LISTE DE COLISAGE 1/1</h1>
                <p className="text-sm">{today}</p>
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
                      <div className="flex justify-between">
                        <span className="font-bold uppercase">PALETTE N°</span>
                        <span className="font-bold">{printPalette}</span>
                      </div>
                      <div className="mt-2">
                        <span className="font-bold uppercase">PRÉPARER PAR</span>
                        <p className="mt-0.5 font-medium">{printPrepareBy || '⬦'}</p>
                      </div>
                      <div className="mt-2">
                        <span className="font-bold uppercase">EXPÉDITEUR/METTENTE</span>
                        <p className="mt-0.5">{sender}</p>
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
                      <span className="block text-xs">Référence</span>
                    </th>
                    <th className={`${th} text-center`}>
                      <span className="block font-bold text-xs uppercase">N° Collo</span>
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
                    const poids = article ? article.weight * r.qty : null;
                    const seq = (perCodeCounter.get(r.cableCode) || 0) + 1;
                    perCodeCounter.set(r.cableCode, seq);
                    return (
                      <tr key={`${idx}-${r.cableCode}-${seq}`}>
                        <td className={`${th} font-mono font-semibold`}>
                          {r.cableCode}
                          <span className="block text-[10px] font-normal text-slate-500">
                            {article ? article.designation : 'Code non référencé'}
                          </span>
                        </td>
                        <td className={`${th} text-center`}>{seq}</td>
                        <td className={`${th} text-center`}>{r.qty}</td>
                        <td className={`${th} text-center font-semibold`}>{r.qty}</td>
                        <td className={`${th} text-center`}>{r.orderNumber}</td>
                        <td className={`${th} text-right`}>{poids === null ? 'à' : poids.toLocaleString('fr-FR', { minimumFractionDigits: 3 })}</td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td className={`${th} text-right font-bold uppercase`} colSpan={2}>Totaux</td>
                    <td className={`${th} text-center font-bold`}>{totColis}</td>
                    <td className={`${th} text-center font-bold`}>{totQty}</td>
                    <td className={`${th}`}></td>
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
          active="SESSION"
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






