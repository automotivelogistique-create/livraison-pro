// SessionDetailPage - DÃ©tail session avec scanner + rapprochement
// Utilise le SyncContext comme Single Source of Truth (pas de state local dupliquÃ©)
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer, FileText, FileSpreadsheet, Menu, ChevronDown, LogOut, List, ScanLine, History, Trash2 } from 'lucide-react';
import { Printer as CapPrinter } from '@capgo/capacitor-printer';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { CameraScanner } from './CameraScanner';
import { ReconciliationTable } from './ReconciliationTable';
import { ManualAddModal } from './ManualAddModal';
import { HistoryModal } from './HistoryModal';
import { StatsCards } from './StatsCards';
import { QuickSyncModal } from './QuickSyncModal';
import { SessionFormWindow, SessionFormData } from './SessionFormWindow';
import { DownloadInvoiceTemplate } from './DownloadInvoiceTemplate';
import { ArticleWindow } from './ArticleWindow';
import { ClientWindow } from './ClientWindow';
import { ExpediteurWindow } from './ExpediteurWindow';
import { SettingsWindow } from './SettingsWindow';
import { useAlertDialog } from './AlertDialog';
import { InvoiceItem, ScannedItem, ReconciliationStatus, DeliverySession, Article, Client, Expediteur, ColisGroupLine, PaletteState } from '../types';
import { getSessionStatus, SESSION_STATUS_META } from '../services/deliverySessions';
import { computeColisGroups } from '../services/colis';
import { parseBarcodeString } from '../services/utils/parseBarcode';
import { useAuth } from '../services/AuthContext';
import { useSync } from '../services/SyncContext';
import { can } from '../services/permissions';
import { getCompanyName } from '../services/settings';
import { enqueuePush, addSessionPrunes, setPushContext, broadcastLocalSync, flushNow } from '../services/sync';
import { mergeSessionData, mergeById } from '../services/utils/merge';

const ALL_PALETTES = 'TOUTES';
const PALETTE_STORAGE_KEY = 'pointagepro_sdp_palette';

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

// GÃ©nÃ©rateur d'ID unique pour les scans
let scanIdCounter = 0;
const nextScanId = (): string => `${Date.now()}-${(scanIdCounter++).toString(36)}`;

function derivePaletteState(
  palette: string,
  states: Record<string, PaletteState> | undefined,
  scannedItems: ScannedItem[]
): PaletteState {
  if (states?.[palette]) return states[palette];
  const hasScans = scannedItems.some(s => s.paletteId === palette);
  return hasScans ? 'EN_COURS' : 'NON_SCANNE';
}

export const SessionDetailPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const { user, logout: handleLogout } = useAuth();
  const sync = useSync();
  const { showAlert } = useAlertDialog();

  // Identifiant client unique - initialisÃ© via useEffect pour Ã©viter la race condition
  const clientIdRef = useRef<string | null>(null);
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

  // --- Utilise le state global du SyncContext (Single Source of Truth) ---
  // Plus de duplication locale : on utilise sync.sessions, sync.invoiceItems, etc.
  const sessions = sync.sessions;
  const articles = sync.articles;
  const clients = sync.clients;
  const expediteurs = sync.expediteurs;
  const activeSessionId = sync.activeSessionId;
  const invoiceItems = sync.invoiceItems;
  const scannedItems = sync.scannedItems;
  const colisMap = sync.colisMap;
  const setInvoiceItems = sync.setInvoiceItems;
  const setScannedItems = sync.setScannedItems;
  const setColisMap = sync.setColisMap;
  const setActiveSessionId = sync.setActiveSessionId;

  // UI state local (non partagÃ© - OK)
  const [currentPalette, setCurrentPalette] = useState<string>(ALL_PALETTES);
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAdminMenu, setShowAdminMenu] = useState(false);
  const [showArticles, setShowArticles] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [showExpediteurs, setShowExpediteurs] = useState(false);
  const [printPalette, setPrintPalette] = useState<string | null>(null);
  const [view, setView] = useState<'HOME' | 'SESSION_LIST' | 'SCAN_LIST' | 'SESSION'>('SESSION');

  // Refs
  const adminMenuRef = useRef<HTMLDivElement>(null);
  const viewDirtyRef = useRef(false);
  const syncPendingRef = useRef(false);

  // Persiste le choix de palette localement (sessionStorage, propre Ã  cet appareil/poste)
  useEffect(() => {
    if (activeSessionId) {
      savePersistedPalette(activeSessionId, currentPalette);
    }
  }, [currentPalette, activeSessionId]);

  // Set push context on mount / when sync settings change
  useEffect(() => {
    if (sync.syncEnabled) {
      setPushContext(sync.serverUrl, clientIdRef.current);
    }
  }, [sync.syncEnabled, sync.serverUrl, clientIdRef.current]);

  // Load session on mount - set active session from URL param
  useEffect(() => {
    if (sessionId) {
      const session = sessions.find(s => s.id === sessionId);
      if (session) {
        if (sync.activeSessionId !== session.id) {
          setActiveSessionId(session.id);
          setInvoiceItems(session.invoiceItems || []);
          setScannedItems(session.scannedItems || []);
          setColisMap(session.colis || {});
          setCurrentPalette(loadPersistedPalette(session.id));
          setView('SESSION');
        }
      } else {
        navigate('/sessions');
      }
    }
  }, [sessionId, sessions, sync.activeSessionId, navigate, setActiveSessionId, setInvoiceItems, setScannedItems, setColisMap]);

  // EFFET 1: Persistance localStorage (TOUJOURS via sync.updateSession)
  useEffect(() => {
    if (!viewDirtyRef.current) return;
    if (!activeSessionId) return;
    viewDirtyRef.current = false;
    sync.updateSession(activeSessionId, { invoiceItems, scannedItems, colis: colisMap });
    syncPendingRef.current = true;
  }, [activeSessionId, invoiceItems, scannedItems, colisMap]);

  // EFFET 2: Push serveur (uniquement si sync activÃ©e)
  useEffect(() => {
    if (!sync.syncEnabled || !activeSessionId) return;
    if (!syncPendingRef.current) return;
    syncPendingRef.current = false;
    const session = sessions.find(s => s.id === activeSessionId);
    if (!session) return;
    const updated = { ...session, invoiceItems, scannedItems, colis: colisMap };
    enqueuePush('session', updated, sync.serverUrl, clientIdRef.current);
    flushNow();
    broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, ...updated } });
  }, [sync.syncEnabled, sync.serverUrl, activeSessionId, invoiceItems, scannedItems, colisMap, sessions]);

  // Sync push effect - uses sync.updateSession to persist in global state
  // (handled by the useEffect above via viewDirtyRef)

  // Derived state
  const activeSession = sessions.find(s => s.id === activeSessionId) || null;
  const isClosed = activeSession?.closed === true;
  const isMobile = useIsMobile();

  // Palette state management (3 states: NON_SCANNE / EN_COURS / CLOTUREE)
  const paletteCount = activeSession?.paletteCount || 1;
  const paletteOptions = useMemo(
    () => Array.from({ length: paletteCount }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`),
    [paletteCount]
  );

  const paletteStates = useMemo(() => {
    return activeSession?.paletteStates || {};
  }, [activeSession?.paletteStates]);

  const currentPaletteState = useMemo<PaletteState | null>(() => {
    if (!currentPalette || currentPalette === ALL_PALETTES) return null;
    return derivePaletteState(currentPalette, paletteStates, scannedItems);
  }, [currentPalette, paletteStates, scannedItems]);

  const paletteKpi = useMemo(() => {
    const result = { notScanned: 0, inProgress: 0, closed: 0 };
    paletteOptions.forEach(p => {
      const st = derivePaletteState(p, paletteStates, scannedItems);
      if (st === 'CLOTUREE') result.closed++;
      else if (st === 'EN_COURS') result.inProgress++;
      else result.notScanned++;
    });
    return result;
  }, [paletteStates, paletteOptions, scannedItems]);

  const handleTogglePaletteState = useCallback(() => {
    if (!activeSessionId || !currentPalette || currentPalette === ALL_PALETTES) return;
    if (!currentPaletteState) return;
    const newState: PaletteState = currentPaletteState === 'CLOTUREE' ? 'EN_COURS' : 'CLOTUREE';
    const newStates = { ...paletteStates, [currentPalette]: newState };
    sync.updateSession(activeSessionId, { paletteStates: newStates });
  }, [activeSessionId, currentPalette, currentPaletteState, paletteStates, sync]);

  // Load session handler (called from openSession in parent or navigation)
  const loadSession = useCallback((id: string) => {
    const session = sessions.find(s => s.id === id);
    if (session) {
      setActiveSessionId(session.id);
      setInvoiceItems(session.invoiceItems || []);
      setScannedItems(session.scannedItems || []);
      setColisMap(session.colis || {});
      setCurrentPalette(loadPersistedPalette(session.id));
      setView('SESSION');
    }
  }, [sessions, setActiveSessionId, setInvoiceItems, setScannedItems, setColisMap]);

  // Helper: trigger flush after push
  const flushPushes = useCallback(async () => {
    if (sync.syncEnabled && clientIdRef.current) {
      await flushNow();
    }
  }, [sync.syncEnabled, sync.serverUrl, clientIdRef.current]);

  // Back to list
  const backToList = useCallback(() => {
    if (activeSessionId) {
      const cur = sessions.find((s) => s.id === activeSessionId);
      if (cur) {
        const updated = {
          ...cur,
          invoiceItems,
          scannedItems,
          paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined,
          colis: colisMap,
        };
        sync.updateSession(activeSessionId, updated);

        // Diffusion locale toujours active (mÃªme hors sync serveur)
        broadcastLocalSync({ type: 'session', payload: updated });
        // Push serveur uniquement si sync activÃ©e
        if (sync.syncEnabled && clientIdRef.current) {
          enqueuePush('session', updated, sync.serverUrl, clientIdRef.current);
        }
      }
    }
    setView('SESSION_LIST');
    setActiveSessionId(null);
  }, [activeSessionId, sessions, invoiceItems, scannedItems, colisMap, currentPalette, sync]);

  const handleMenuReturn = useCallback(() => {
    backToList();
  }, [backToList]);

  // Handle scan
  const handleScan = useCallback((barcodeString: string) => {
    if (isClosed) return;

    const now = Date.now();
    const parsed = parseBarcodeString(barcodeString);
    const scannedCableCode = parsed.cableCode;
    const scannedQuantity = parsed.quantity;
    const scannedOrderNumber = parsed.orderNumber;
    const isValidFormat = parsed.isValidFormat;

    if (!isValidFormat) {
      showAlert("Format de code barre invalide. Attendu: CodeCable;QuantitÃ©;NumÃ©roOrdre");
      return;
    }

    const labelKey = scannedCableCode + '|' + scannedOrderNumber;

    if (!currentPalette || currentPalette === ALL_PALETTES) {
      showAlert('Veuillez sÃ©lectionner une palette pour activer le scan.');
      return;
    }
    viewDirtyRef.current = true;

    const newItem: ScannedItem = {
      id: nextScanId(),
      originalBarcode: barcodeString,
      cableCode: scannedCableCode,
      quantity: scannedQuantity,
      orderNumber: scannedOrderNumber,
      paletteId: currentPalette,
      timestamp: new Date(now),
    };

    // Update global state via context
    setScannedItems(prev => [newItem, ...prev]);

    // Auto-set palette state to EN_COURS if was NON_SCANNE or undefined
    if (currentPalette !== ALL_PALETTES && activeSessionId) {
      const currentState = paletteStates[currentPalette];
      if (!currentState || currentState === 'NON_SCANNE') {
        sync.updateSession(activeSessionId, {
          paletteStates: { ...paletteStates, [currentPalette]: 'EN_COURS' as PaletteState },
        });
      }
    }

    try {
      Haptics.impact({ style: ImpactStyle.Medium });
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.3;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      osc.stop(ctx.currentTime + 0.15);
    } catch {}

    // Update lastScanAt + scannedItems in global state
    if (activeSessionId) {
      sync.updateSession(activeSessionId, { scannedItems: [newItem, ...scannedItems], lastScanAt: now });
    }

  }, [isClosed, currentPalette, activeSessionId, sync, setScannedItems, paletteStates, handleTogglePaletteState]);

  // Delete scan with proper sync
  const handleDeleteScan = useCallback((scanId: string) => {
    viewDirtyRef.current = true;

    setScannedItems(prev => {
      const next = prev.filter(s => s.id !== scanId);

      // Diffusion locale toujours active (mÃªme hors sync serveur)
      broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: next } });
      // Push serveur uniquement si sync activÃ©e
      if (activeSessionId && sync.syncEnabled && clientIdRef.current) {
        addSessionPrunes(activeSessionId, [scanId], []);
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const updatedSession = { ...session, scannedItems: next };
          enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);
        }
      }
      return next;
    });
  }, [scannedItems, activeSessionId, sync.syncEnabled, sync.serverUrl, sessions, clientIdRef, setScannedItems]);

  const handleUpdateColis = useCallback((key: string, lines: ColisGroupLine[]) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    setColisMap(prev => ({ ...prev, [key]: lines }));
  }, [isClosed, setColisMap]);

  const handleRemoveColis = useCallback((key: string, colisIds: string[]) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    setColisMap(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (sync.syncEnabled && activeSessionId) {
      addSessionPrunes(activeSessionId, [], [], colisIds);
    }
  }, [isClosed, activeSessionId, sync.syncEnabled, setColisMap]);

  const handleAssignPalette = useCallback((key: string, qtyPerColis: number, palette: string) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const targetPal = (palette || '').trim();

    setScannedItems(prev => {
      const updatedItems = prev.map(s => {
        if (s.cableCode + '-' + s.orderNumber === key) {
          return { ...s, paletteId: targetPal };
        }
        return s;
      });
      // Also update colisMap entries for this row with the new palette
      if (colisMap[key]) {
        const updatedColis = {
          ...colisMap,
          [key]: colisMap[key].map(line => ({ ...line, palette: targetPal })),
        };
        setColisMap(updatedColis);
        if (activeSessionId) {
          sync.updateSession(activeSessionId, { scannedItems: updatedItems, colis: updatedColis });
        }
        // Diffusion locale toujours active
        broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: updatedItems, colis: updatedColis } });
        // Push serveur uniquement si sync activÃ©e
        if (activeSessionId && sync.syncEnabled && clientIdRef.current) {
          const session = sessions.find(s => s.id === activeSessionId);
          if (session) {
            enqueuePush('session', { ...session, scannedItems: updatedItems, colis: updatedColis }, sync.serverUrl, clientIdRef.current);
          }
        }
      } else {
        // Pas de colis existant pour cette ligne â€” diffusion locale toujours active
        broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: updatedItems } });
        // Push serveur uniquement si sync activÃ©e
        if (activeSessionId && sync.syncEnabled && clientIdRef.current) {
          const session = sessions.find(s => s.id === activeSessionId);
          if (session) {
            enqueuePush('session', { ...session, scannedItems: updatedItems, colis: colisMap }, sync.serverUrl, clientIdRef.current);
          }
        }
      }
      return updatedItems;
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
  }, [isClosed, activeSessionId, sync.syncEnabled, sync.serverUrl, sessions, clientIdRef, colisMap, setScannedItems, sync, paletteStates]);

  // Manual add item with full sync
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

    // Determine effective palette for auto-state transition
    const effectivePalette = paletteId || (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : null);

    setScannedItems(prev => [newScannedItem, ...prev]);

    // Auto-set palette state to EN_COURS if was NON_SCANNE or undefined
    if (effectivePalette && activeSessionId) {
      const currentState = paletteStates[effectivePalette];
      if (!currentState || currentState === 'NON_SCANNE') {
        sync.updateSession(activeSessionId, {
          paletteStates: { ...paletteStates, [effectivePalette]: 'EN_COURS' as PaletteState },
        });
      }
    }

    // Diffusion locale toujours active (mÃªme hors sync serveur)
    const session = sessions.find(s => s.id === activeSessionId);
    if (session) {
      const updatedSession = {
        ...session,
        invoiceItems: [...session.invoiceItems, { id: invId, cableCode, orderNumber, expectedQuantity: quantity }],
        scannedItems: [newScannedItem, ...session.scannedItems],
        lastScanAt: Date.now(),
      };
      broadcastLocalSync({ type: 'session', payload: updatedSession });
      // Push serveur uniquement si sync activÃ©e
      if (sync.syncEnabled && clientIdRef.current) {
        enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);
      }
    }
  }, [isClosed, currentPalette, activeSessionId, sync.syncEnabled, sync.serverUrl, sessions, clientIdRef, setInvoiceItems, setScannedItems, paletteStates]);

  // Reconciliation data
  const reconciliationData = useMemo(() => {
    const qtyByKey = new Map<string, number>();
    scannedItems.forEach(scan => {
      const key = `${scan.cableCode}-${scan.orderNumber}`;
      qtyByKey.set(key, (qtyByKey.get(key) || 0) + scan.quantity);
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
        diff: scannedQuantity - inv.expectedQuantity,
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
        diff: qty,
      });
    });
    return Array.from(statusByKey.values());
  }, [invoiceItems, scannedItems, colisMap]);

  // Stats
  const totalExpected = useMemo(() => invoiceItems.reduce((acc, curr) => acc + curr.expectedQuantity, 0), [invoiceItems]);
  const totalScanned = useMemo(() => scannedItems.reduce((acc, curr) => acc + curr.quantity, 0), [scannedItems]);
  const errorCount = useMemo(() => reconciliationData.filter(r => r.status !== 'MATCH').length, [reconciliationData]);
  const partialCount = useMemo(() => reconciliationData.filter(r => r.status === 'PARTIAL').length, [reconciliationData]);
  const missingCount = useMemo(() => reconciliationData.filter(r => r.status === 'MISSING').length, [reconciliationData]);
  const distinctPalettes = useMemo(() => new Set(scannedItems.map(i => i.paletteId)).size, [scannedItems]);

  // Colis grouped by row
  const colisByRow = useMemo(() => {
    const result: Record<string, ColisGroupLine[]> = {};
    computeColisGroups(scannedItems).forEach(g => {
      const key = `${g.cableCode}-${g.orderNumber}`;
      if (!result[key]) result[key] = [];
      result[key].push({ qtyPerColis: g.qtyPerColis, nbColis: g.nbColis });
    });
    return result;
  }, [scannedItems]);

  // Handle edit row - with sync
  const handleEditRow = (row: ReconciliationStatus, newQuantity: number) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const removedIds = scannedItems
      .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
      .map((s) => s.id);

    setScannedItems(prev => {
      const kept = prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      if (newQuantity <= 0) {
        // Diffusion locale toujours active
        broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: kept } });
        // Push serveur uniquement si sync activÃ©e
        if (activeSessionId && sync.syncEnabled && clientIdRef.current) {
          addSessionPrunes(activeSessionId, removedIds);
          const session = sessions.find(s => s.id === activeSessionId);
          enqueuePush('session', { ...session, scannedItems: kept }, sync.serverUrl, clientIdRef.current);
        }
        return kept;
      }
      const scan: ScannedItem = {
        id: nextScanId(),
        originalBarcode: `${row.item.cableCode};${newQuantity};${row.item.orderNumber}`,
        cableCode: row.item.cableCode,
        orderNumber: row.item.orderNumber,
        quantity: newQuantity,
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : '',
        timestamp: new Date(),
      };
      const session = sessions.find(s => s.id === activeSessionId);
      const newItems = [scan, ...kept];
      broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: newItems } });
      // Push serveur uniquement si sync activÃ©e
      if (activeSessionId && sync.syncEnabled && clientIdRef.current) {
          addSessionPrunes(activeSessionId, removedIds);
          enqueuePush('session', { ...session, scannedItems: newItems }, sync.serverUrl, clientIdRef.current);
      }
      return [scan, ...kept];
    });
  };

  // Handle delete row - with sync
  const handleDeleteRow = (row: ReconciliationStatus) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const isExtra = row.item.expectedQuantity === 0;
    const rowKey = `${row.item.cableCode}-${row.item.orderNumber}`;

    if (isExtra) {
      const removedIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);

      setScannedItems(prev => {
        const next = prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
        // Also clean up colisMap entries for this row
        const cleanColis = { ...colisMap };
        delete cleanColis[rowKey];
        setColisMap(cleanColis);
        // FIX: Store prune info BEFORE sync.updateSession to prevent race condition
        // where flushNow sends the payload without _pruneScanIds
        const needsServerPush = sync.syncEnabled && clientIdRef.current;
        if (needsServerPush && activeSessionId) {
          addSessionPrunes(activeSessionId, removedIds);
        }
        if (activeSessionId) {
          sync.updateSession(activeSessionId, { scannedItems: next, colis: cleanColis });
        }
        // Diffusion locale toujours active
        broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: next, colis: cleanColis } });
        // Push serveur uniquement si sync activÃ©e
        if (needsServerPush) {
          const session = sessions.find(s => s.id === activeSessionId);
          if (session) {
            enqueuePush('session', { ...session, scannedItems: next, colis: cleanColis }, sync.serverUrl, clientIdRef.current);
          }
        }
        return next;
      });
    } else {
      const removedScanIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);

      setInvoiceItems(prev => prev.filter(inv => inv.id !== row.item.id));
      // Also purge associated scans
      setScannedItems(prev => {
        const nextScans = prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
        // Clean colisMap
        const cleanColis = { ...colisMap };
        delete cleanColis[rowKey];
        setColisMap(cleanColis);
        // Calculer invoiceItems filtrÃ© une seule fois (Ã©vite closure stale)
        const filteredInvoiceItems = invoiceItems.filter(inv => inv.id !== row.item.id);
        // FIX: Store prune info BEFORE sync.updateSession to prevent race condition
        // where flushNow sends the payload without _pruneInvoiceIds
        const needsServerPush = sync.syncEnabled && clientIdRef.current;
        if (needsServerPush && activeSessionId) {
          addSessionPrunes(activeSessionId, removedScanIds, [row.item.id]);
        }
        if (activeSessionId) {
          sync.updateSession(activeSessionId, { invoiceItems: filteredInvoiceItems, scannedItems: nextScans, colis: cleanColis });
        }
        // Diffusion locale toujours active
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const updatedSession = {
            ...session,
            invoiceItems: filteredInvoiceItems,
            scannedItems: nextScans,
            colis: cleanColis,
          };
          broadcastLocalSync({ type: 'session', payload: updatedSession });
          // Push serveur uniquement si sync activÃ©e
          if (needsServerPush) {
            enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);
          }
        }
        return nextScans;
      });
    }
  };

  // Watcher : polling lastSyncAt pour auto-pull des changements distaux
  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;
    const checkAndPull = async () => {
      if (sync.lastSyncAt && sync.syncEnabled) {
        timeoutId = setTimeout(async () => {
          try {
            await sync.pullNow();
          } catch (e) { console.error('[Sync] pullNow error in watcher:', e); }
        }, 2000);
      }
    };
    checkAndPull();
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [sync.lastSyncAt, sync.syncEnabled, sync.serverUrl, sync.pullNow]);

  // Handle print palette
  const handlePrintPalette = async () => {
    if (!currentPalette || currentPalette === ALL_PALETTES) {
      showAlert('Saisissez d\'abord un numÃ©ro de palette (autre que Â« Tous Â»).');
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
          } catch {}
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

  // Export PDF
  const handleExportPDF = () => {
    if (!activeSession) return;
    const doc = new jsPDF();
    doc.text(`Session: ${activeSession.client}`, 10, 10);
    doc.text(`Date: ${activeSession.date}`, 10, 20);
    doc.text(`Statut: ${getSessionStatus(activeSession) === 'TERMINEE' ? 'TerminÃ©e' : 'En cours'}`, 10, 30);
    doc.text(`Articles scannÃ©s: ${scannedItems.length}`, 10, 40);
    doc.text(`Palettes: ${distinctPalettes}`, 10, 50);
    doc.save(`session-${activeSession.id}.pdf`);
  };

  // Export Excel
  const handleExportExcel = () => {
    if (!activeSession) return;
    const ws = XLSX.utils.json_to_sheet([
      { client: activeSession.client, date: activeSession.date, sessions: scannedItems.length },
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Session');
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `session-${activeSession.id}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const adminMenuItems = [
    { label: 'Articles', onClick: () => setShowArticles(true) },
    { label: 'Clients', onClick: () => setShowClients(true) },
    { label: 'ExpÃ©diteurs', onClick: () => setShowExpediteurs(true) },
    { label: 'ParamÃ¨tres', onClick: () => setShowSettings(true) },
  ];

  if (!activeSessionId) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-indigo-200 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate-600">Chargement de la session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col overflow-x-hidden">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm px-4 py-3 flex items-center justify-between gap-3">
        <button onClick={backToList} className="p-2 rounded-xl hover:bg-slate-100"><ArrowLeft size={22} /></button>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold text-slate-900 truncate">{activeSession?.client || 'Session'}</h1>
          <p className="text-xs text-slate-500">{activeSession?.date}</p>
        </div>
        <div className="flex items-center gap-2">
          {can(user, 'MANAGE_SERVER') && (
            <button onClick={() => setShowAdminMenu(!showAdminMenu)} className="px-3 py-2 bg-indigo-600 text-white text-xs rounded-lg">âš™ï¸</button>
          )}
          <button onClick={handleLogout} className="px-3 py-2 bg-slate-200 text-slate-700 text-xs rounded-lg">DÃ©connexion</button>
        </div>
      </header>

      <main className="flex-1 p-4 space-y-4">
        {/* Palette KPI Cards */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white p-3 rounded-xl border border-slate-200 text-center">
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Palettes non-scannées</p>
            <p className="text-xl font-bold text-slate-600 tabular-nums">{paletteKpi.notScanned} / {paletteCount}</p>
          </div>
          <div className="bg-white p-3 rounded-xl border border-slate-200 text-center">
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Palettes en cours</p>
            <p className="text-xl font-bold text-amber-600 tabular-nums">{paletteKpi.inProgress} / {paletteCount}</p>
          </div>
          <div className="bg-white p-3 rounded-xl border border-slate-200 text-center">
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Palettes clôturées</p>
            <p className="text-xl font-bold text-emerald-600 tabular-nums">{paletteKpi.closed} / {paletteCount}</p>
          </div>
        </div>

        {/* Palette + Scanner */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <label className="block text-sm font-medium text-slate-700 mb-2">Palette</label>
            <div className="flex items-center gap-2">
              <select
                value={currentPalette}
                onChange={e => setCurrentPalette(e.target.value)}
                disabled={isClosed}
                className="flex-1 px-4 py-2 border border-slate-300 rounded-lg"
              >
                <option value={ALL_PALETTES}>Tous</option>
                {paletteOptions.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              {currentPalette !== ALL_PALETTES && currentPaletteState && (
                <span className={`px-2 py-1 rounded-lg text-xs font-medium ${
                  currentPaletteState === 'CLOTUREE' ? 'bg-emerald-100 text-emerald-700' :
                  currentPaletteState === 'EN_COURS' ? 'bg-amber-100 text-amber-700' :
                  'bg-slate-100 text-slate-600'
                }`}>
                  {currentPaletteState === 'CLOTUREE' ? 'Clôturée' :
                   currentPaletteState === 'EN_COURS' ? 'En cours' : 'Non-scannée'}
                </span>
              )}
            </div>
            {currentPalette !== ALL_PALETTES && currentPaletteState && !isClosed && (
              <div className="mt-2">
                <button
                  onClick={handleTogglePaletteState}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                    currentPaletteState === 'CLOTUREE'
                      ? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                      : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                  }`}
                >
                  {currentPaletteState === 'CLOTUREE' ? 'Réouvrir palette' : 'Clôturer palette'}
                </button>
              </div>
            )}
          </div>
          <CameraScanner
            onScan={handleScan}
            disabled={!currentPalette || currentPalette === ALL_PALETTES || isClosed || currentPaletteState === 'CLOTUREE'}
            onManualAddClick={() => setManualFormOpen(true)}
            onShowHistory={() => setHistoryOpen(true)}
          />
        </div>

        {/* Stats */}
        <StatsCards
          totalExpected={totalExpected}
          totalScanned={totalScanned}
          errorCount={errorCount}
          partialCount={partialCount}
          missingCount={missingCount}
          distinctPalettes={distinctPalettes}
          paletteCount={paletteCount}
          scannedPaletteCount={paletteKpi.closed + paletteKpi.inProgress}
        />

        {/* Reconciliation */}
        <ReconciliationTable
          data={reconciliationData}
          articles={articles}
          colisMap={colisMap}
          colisByRow={colisByRow}
          scannedItems={scannedItems}
          locked={isClosed || isPaletteLocked(currentPalette)}
          canEdit={can(user, 'EDIT_SESSION')}
          paletteOptions={paletteOptions}
          activePalette={currentPalette}
          onEditRow={handleEditRow}
          onDeleteRow={handleDeleteRow}
          onUpdateColis={handleUpdateColis}
          onAssignPalette={handleAssignPalette}
          onRemoveColis={handleRemoveColis}
        />

        {/* Export buttons */}
        {!isClosed && (
          <div className="flex gap-2">
            <button onClick={handleExportPDF} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg">
              <FileText size={18} /> Export PDF
            </button>
            <button onClick={handleExportExcel} className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg">
              <FileSpreadsheet size={18} /> Export Excel
            </button>
          </div>
        )}

        {/* Print button - always visible, disabled unless specific palette is CLOTUREE */}
        <div className="flex gap-2">
          <button
            onClick={handlePrintPalette}
            disabled={!currentPalette || currentPalette === ALL_PALETTES || !currentPaletteState || currentPaletteState !== 'CLOTUREE'}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg ${
              !currentPalette || currentPalette === ALL_PALETTES || !currentPaletteState || currentPaletteState !== 'CLOTUREE'
                ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                : 'bg-indigo-600 text-white hover:bg-indigo-700'
            }`}
          >
            <Printer size={18} /> Imprimer palette
          </button>
        </div>

        {/* Modals */}
        <ManualAddModal
          open={manualFormOpen}
          onClose={() => setManualFormOpen(false)}
          onSubmit={handleManualAddItem}
          paletteOptions={Array.from({ length: activeSession?.paletteCount || 1 }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`).concat(ALL_PALETTES)}
          defaultPalette={currentPalette}
        />
        <HistoryModal
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          onMenuReturn={handleMenuReturn}
          items={scannedItems}
          onDelete={handleDeleteScan}
        />

        {/* Sync Modal */}
        {showSyncModal && (
          <QuickSyncModal
            serverUrl={sync.serverUrl}
            syncEnabled={sync.syncEnabled}
            syncConnected={sync.syncConnected}
            onSave={(u, e) => { sync.setServerUrl(u); sync.toggleSync(e); setShowSyncModal(false); }}
            onClose={() => setShowSyncModal(false)}
          />
        )}
        {/* Settings Window */}
        {showSettings && (
          <SettingsWindow
            serverUrl={sync.serverUrl}
            syncEnabled={sync.syncEnabled}
            syncConnected={sync.syncConnected}
            onSaveServer={sync.setServerUrl}
            onToggleSync={sync.toggleSync}
            onPullNow={sync.pullNow}
            onClose={() => setShowSettings(false)}
          />
        )}
      </main>

      {/* Modaux entitÃ©s */}
      {showArticles && <ArticleWindow onClose={() => setShowArticles(false)} />}
      {showClients && <ClientWindow onClose={() => setShowClients(false)} />}
      {showExpediteurs && <ExpediteurWindow onClose={() => setShowExpediteurs(false)} />}
    </div>
  );
};

// Helper hook for mobile detection
const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    const native = !!(window as any).Capacitor?.isNativePlatform?.();
    return native || (typeof window !== 'undefined' && window.innerWidth < 768);
  });
  useEffect(() => {
    const onResize = () => {
      const native = !!(window as any).Capacitor?.isNativePlatform?.();
      setIsMobile(native || window.innerWidth < 768);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
   return isMobile;
};

export default SessionDetailPage;




