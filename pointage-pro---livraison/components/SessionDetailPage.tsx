// SessionDetailPage - Dƒ©tail session avec scanner + rapprochement
// Utilise le SyncContext comme Single Source of Truth (pas de state local dupliquƒ©)
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Printer, FileText, FileSpreadsheet, Menu, ChevronDown, LogOut, List, ScanLine, History, Trash2, Box, Lock, Unlock } from 'lucide-react';
import { Printer as CapPrinter } from '@capgo/capacitor-printer';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { BarcodeScanner } from './BarcodeScanner';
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
import { PackingListPrint } from './PackingListPrint';
import { useAlertDialog } from './AlertDialog';
import { InvoiceItem, ScannedItem, ReconciliationStatus, DeliverySession, Article, Client, Expediteur, ColisGroupLine, PaletteState } from '../types';
import { getSessionStatus, SESSION_STATUS_META } from '../services/deliverySessions';
import { computeColisGroups } from '../services/colis';
import { parseBarcodeString } from '../services/utils/parseBarcode';
import { useAuth } from '../services/AuthContext';
import { useSync } from '../services/SyncContext';
import { can } from '../services/permissions';
import { getCompanyName } from '../services/settings';
import { addSessionPrunes, setPushContext, broadcastLocalSync } from '../services/sync';
import { mergeSessionData, mergeById } from '../services/utils/merge';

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

// Gƒ©nƒ©rateur d'ID unique pour les scans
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

  // Identifiant client unique - initialisƒ© via useEffect pour ƒ©viter la race condition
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

  // UI state local (non partagƒ© - OK)
  const [currentPalette, setCurrentPalette] = useState<string>(() => {
    // Initialize from persistence on mount
    if (sessionId) {
      return loadPersistedPalette(sessionId);
    }
    return ALL_PALETTES;
  });
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAdminMenu, setShowAdminMenu] = useState(false);
  const [showArticles, setShowArticles] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [showExpediteurs, setShowExpediteurs] = useState(false);
  const [printPalette, setPrintPalette] = useState<string | null>(null);
    const [showPackingList, setShowPackingList] = useState(false);
    const [packingExpediteurId, setPackingExpediteurId] = useState('');
    const [packingClientId, setPackingClientId] = useState('');
    const [packingPaletteNumber, setPackingPaletteNumber] = useState('');
    const [packingInvoiceNumber, setPackingInvoiceNumber] = useState('');
    const [view, setView] = useState<'HOME' | 'SESSION_LIST' | 'SCAN_LIST' | 'SESSION'>('SESSION');

  // Refs
  const adminMenuRef = useRef<HTMLDivElement>(null);
  const viewDirtyRef = useRef(false);
  const currentPaletteRef = useRef<string>(ALL_PALETTES);

  // Persiste le choix de palette localement (sessionStorage, propre ƒ  cet appareil/poste)
  useEffect(() => {
    if (activeSessionId) {
      savePersistedPalette(activeSessionId, currentPalette);
    }
  }, [currentPalette, activeSessionId]);

  // Sync currentPaletteRef for stable access in async callbacks (scan, manual add)
  useEffect(() => {
    currentPaletteRef.current = currentPalette;
  }, [currentPalette]);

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

  // Derived state
    const activeSession = sessions.find(s => s.id === activeSessionId) || null;
    const isClosed = activeSession?.closed === true;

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

    // EFFET 1: Persistance localStorage (TOUJOURS via sync.updateSession)
    useEffect(() => {
      if (!viewDirtyRef.current) return;
      if (!activeSessionId) return;
      viewDirtyRef.current = false;
      sync.updateSession(activeSessionId, { invoiceItems, scannedItems, colis: colisMap, paletteStates });
    }, [activeSessionId, invoiceItems, scannedItems, colisMap, paletteStates]);

    const handleTogglePaletteState = useCallback(() => {
    if (!activeSessionId || !currentPalette || currentPalette === ALL_PALETTES) return;
    if (!currentPaletteState) return;
    const newState: PaletteState = currentPaletteState === 'CLOTUREE' ? 'EN_COURS' : 'CLOTUREE';
    const newStates = { ...paletteStates, [currentPalette]: newState };
    sync.updateSession(activeSessionId, { paletteStates: newStates });
  }, [activeSessionId, currentPalette, currentPaletteState, paletteStates, sync]);

  // Check if a palette is locked (closed state prevents editing)
  const isPaletteLocked = useCallback((paletteId: string): boolean => {
    if (!paletteId || paletteId === ALL_PALETTES) return false;
    if (isClosed) return true;
    const state = derivePaletteState(paletteId, paletteStates, scannedItems);
    return state === 'CLOTUREE';
  }, [isClosed, paletteStates, scannedItems]);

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

  // Back to list
  const backToList = useCallback(() => {
    if (activeSessionId) {
      sync.updateSession(activeSessionId, {
        invoiceItems,
        scannedItems,
        colis: colisMap,
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined,
        paletteStates,
      });
      const cur = sessions.find((s) => s.id === activeSessionId);
      if (cur) {
        broadcastLocalSync({ type: 'session', payload: { ...cur, invoiceItems, scannedItems, colis: colisMap, paletteStates } });
      }
    }
    setActiveSessionId(null);
    navigate('/sessions');
  }, [activeSessionId, sessions, invoiceItems, scannedItems, colisMap, currentPalette, paletteStates, sync, navigate]);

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
      showAlert("Format de code barre invalide. Attendu: CodeCable;Quantité;NuméroOrdre");
      return;
    }

    const labelKey = scannedCableCode + '|' + scannedOrderNumber;

    const palette = currentPaletteRef.current;
    if (!palette || palette === ALL_PALETTES) {
      showAlert('Veuillez sélectionner une palette pour activer le scan.');
      return;
    }
    
    // Check if palette is closed
    const currentState = paletteStates[palette];
    if (currentState === 'CLOTUREE') {
      showAlert('Cette palette est clôturée. Impossible d\'ajouter des articles.');
      return;
    }
    
    viewDirtyRef.current = true;

    const newItem: ScannedItem = {
      id: nextScanId(),
      originalBarcode: barcodeString,
      cableCode: scannedCableCode,
      quantity: scannedQuantity,
      orderNumber: scannedOrderNumber,
      paletteId: palette,
      timestamp: new Date(now),
    };

    // Update global state via context
    setScannedItems(prev => [newItem, ...prev]);

    // Auto-set palette state to EN_COURS if was NON_SCANNE or undefined
    if (palette !== ALL_PALETTES && activeSessionId) {
      const currentState = paletteStates[palette];
      if (!currentState || currentState === 'NON_SCANNE') {
        sync.updateSession(activeSessionId, {
          paletteStates: { ...paletteStates, [palette]: 'EN_COURS' as PaletteState },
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

    }, [isClosed, activeSessionId, sync, setScannedItems, paletteStates, handleTogglePaletteState]);

  // Delete scan with proper sync
  const handleDeleteScan = useCallback((scanId: string) => {
    viewDirtyRef.current = true;

    setScannedItems(prev => {
      const next = prev.filter(s => s.id !== scanId);
      // Add prune for deleted scan
      if (activeSessionId) {
        addSessionPrunes(activeSessionId, [scanId], []);
      }
      return next;
    });
  }, [activeSessionId, setScannedItems]);

  const handleUpdateColis = useCallback((key: string, newLines: ColisGroupLine[]) => {
    if (isClosed) return;
    viewDirtyRef.current = true;

    const oldLines = colisMap[key] || [];
    
    // Detect removed lines (existed before, not in newLines)
    const oldIds = new Set(oldLines.map(l => l.id).filter(Boolean));
    const newIds = new Set(newLines.map(l => l.id).filter(Boolean));
    const removedLineIds = [...oldIds].filter(id => !newIds.has(id));
    const removedLines = oldLines.filter(l => removedLineIds.includes(l.id));
    const removedQty = removedLines.reduce((acc, l) => acc + l.qtyPerColis * l.nbColis, 0);

    // Update colisMap
    setColisMap(prev => ({ ...prev, [key]: newLines }));

    // Reduce scans if lines were removed
    if (removedQty > 0) {
      const result = reduceScansByQty(scannedItems, key, removedQty);
      setScannedItems(result.newScans);
      // Prune removed scan IDs
      if (activeSessionId && result.removedScanIds.length > 0) {
        addSessionPrunes(activeSessionId, result.removedScanIds, [], []);
      }
      // NEW: If no scans were removed (manually added colis), also clear scanned items for this key
      else if (activeSessionId) {
        const [cableCode, orderNumber] = key.split('-');
        setScannedItems(prev => prev.filter(s => 
          !(s.cableCode === cableCode && s.orderNumber === orderNumber)
        ));
      }
    }
  }, [isClosed, colisMap, setColisMap, setScannedItems, activeSessionId, scannedItems]);

  const handleRemoveColis = useCallback((
    key: string, 
    colisIds: string[], 
    removedLines?: ColisGroupLine[]
  ) => {
    if (isClosed) return;
    viewDirtyRef.current = true;

    // Calculate removed qty from passed lines (preferred) or current colisMap
    const linesToCheck = removedLines && removedLines.length > 0 
      ? removedLines 
      : (colisMap[key] || []);
  
    const removedLinesFiltered = linesToCheck.filter(l => colisIds.includes(l.id));
    const removedQty = removedLinesFiltered.reduce((acc, l) => acc + l.qtyPerColis * l.nbColis, 0);

    // 1. Set colisMap entry to empty array (keep key to prevent fallback to colisByRow)
    setColisMap(prev => {
      const next = { ...prev };
      next[key] = prev[key].filter(line => !colisIds.includes(line.id));
      return next;
    });

    // 2. Reduce scannedItems by removedQty (LIFO), capture removed scan IDs
    if (removedQty > 0) {
      const result = reduceScansByQty(scannedItems, key, removedQty);
      setScannedItems(result.newScans);
      // Prune removed scan IDs along with colis IDs
      if (activeSessionId && result.removedScanIds.length > 0) {
        addSessionPrunes(activeSessionId, result.removedScanIds, [], colisIds);
      }
      // NEW: If no scans were removed (manually added colis), also clear scanned items for this key
      else if (activeSessionId) {
        const [cableCode, orderNumber] = key.split('-');
        setScannedItems(prev => prev.filter(s => 
          !(s.cableCode === cableCode && s.orderNumber === orderNumber)
        ));
        addSessionPrunes(activeSessionId, [], [], colisIds);
      }
    } else if (activeSessionId) {
      // No scan adjustment needed, just prune colis IDs
      addSessionPrunes(activeSessionId, [], [], colisIds);
    }
  }, [isClosed, activeSessionId, colisMap, setColisMap, setScannedItems, scannedItems]);

  const handleAssignPalette = useCallback((key: string, qtyPerColis: number, palette: string, lineId?: string) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const targetPal = (palette || '').trim();

    // Update colisMap - ONLY the specific line if lineId provided
    setColisMap(prev => {
      if (!prev[key]) return prev;
      return {
        ...prev,
        [key]: prev[key].map(line => {
          // Only update the specific line that changed
          if (lineId && line.id !== lineId) return line;
          return { ...line, palette: targetPal };
        }),
      };
    });

    // Update scanned items - match by key and qtyPerColis as heuristic
    setScannedItems(prev => prev.map(s => {
      if (s.cableCode + '-' + s.orderNumber === key && s.quantity === qtyPerColis) {
        return { ...s, paletteId: targetPal };
      }
      return s;
    }));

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

  // Auto-generate colis from scanned items (regroupe par câble + n°ordre + quantité)
  const handleGenerateColis = useCallback(() => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;

    const groups = computeColisGroups(scannedItems);
    const newColisMap: Record<string, ColisGroupLine[]> = {};
    
    groups.forEach(g => {
      const key = `${g.cableCode}-${g.orderNumber}`;
      if (!newColisMap[key]) newColisMap[key] = [];
      newColisMap[key].push({ qtyPerColis: g.qtyPerColis, nbColis: g.nbColis });
    });

    setColisMap(newColisMap);
    showAlert('Liste de colisage générée automatiquement à partir des scans');
  }, [isClosed, activeSessionId, scannedItems, setColisMap]);

  // Manual add item with full sync
  const handleManualAddItem = useCallback((cableCode: string, quantity: number, orderNumber: string, paletteId: string) => {
    if (isClosed) return;
    viewDirtyRef.current = true;

    // Check if palette is closed
    const paletteToCheck = paletteId || currentPaletteRef.current;
    if (paletteToCheck && paletteToCheck !== ALL_PALETTES && paletteStates[paletteToCheck] === 'CLOTUREE') {
      showAlert('Cette palette est clôturée. Impossible d\'ajouter des articles.');
      return;
    }

    const invId = `MAN-${Date.now()}-${cableCode}-${orderNumber}`;
    setInvoiceItems(prev => {
      if (prev.some(i => i.id === invId)) return prev;
      return [...prev, { id: invId, cableCode, orderNumber, expectedQuantity: quantity }];
    });

    const currentPaletteValue = currentPaletteRef.current;
    const newScannedItem: ScannedItem = {
      id: nextScanId(),
      originalBarcode: `${cableCode};${quantity};${orderNumber}`,
      cableCode,
      orderNumber,
      quantity,
      paletteId: paletteId || (currentPaletteValue && currentPaletteValue !== ALL_PALETTES ? currentPaletteValue : ''),
      timestamp: new Date(),
    };

    // Determine effective palette for auto-state transition
    const effectivePalette = paletteId || (currentPaletteValue && currentPaletteValue !== ALL_PALETTES ? currentPaletteValue : null);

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
  }, [isClosed, activeSessionId, setInvoiceItems, setScannedItems, paletteStates, sync]);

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

  // Stats - Count distinct articles (not quantities)
  const totalExpected = useMemo(() => new Set(invoiceItems.map(i => `${i.cableCode}-${i.orderNumber}`)).size, [invoiceItems]);
  const totalScanned = useMemo(() => new Set(scannedItems.map(s => `${s.cableCode}-${s.orderNumber}`)).size, [scannedItems]);
  const partialCount = useMemo(() => reconciliationData.filter(r => r.status === 'PARTIAL').length, [reconciliationData]);
  const missingCount = useMemo(() => reconciliationData.filter(r => r.status === 'MISSING').length, [reconciliationData]);
  const extraCount = useMemo(() => reconciliationData.filter(r => r.status === 'EXTRA').length, [reconciliationData]);
  const errorCount = useMemo(() => reconciliationData.filter(r => r.status !== 'MATCH').length, [reconciliationData]);
  const progress = useMemo(() => totalExpected > 0 ? Math.min(100, Math.round((totalScanned / totalExpected) * 100)) : 0, [totalExpected, totalScanned]);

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
  const handleEditRow = useCallback((row: ReconciliationStatus, newQuantity: number) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;
    const removedIds = scannedItems
      .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
      .map((s) => s.id);

    if (newQuantity <= 0) {
      const kept = scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      setScannedItems(kept);
      if (sync.syncEnabled && clientIdRef.current) {
        addSessionPrunes(activeSessionId, removedIds);
      }
      sync.updateSession(activeSessionId, { scannedItems: kept });
      return;
    }

    const scan: ScannedItem = {
      id: nextScanId(),
      originalBarcode: row.item.cableCode + ";" + newQuantity + ";" + row.item.orderNumber,
      cableCode: row.item.cableCode,
      orderNumber: row.item.orderNumber,
      quantity: newQuantity,
      paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : "",
      timestamp: new Date(),
    };
    const newItems = [scan, ...scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber))];
    setScannedItems(newItems);

if (sync.syncEnabled && clientIdRef.current) {
      addSessionPrunes(activeSessionId, removedIds);
    }
  }, [isClosed, activeSessionId, scannedItems, currentPalette, sync, setScannedItems, clientIdRef]);

  // Handle delete row - with sync
  const handleDeleteRow = useCallback((row: ReconciliationStatus) => {
    if (isClosed || !activeSessionId) return;
    viewDirtyRef.current = true;
    const isExtra = row.item.expectedQuantity === 0;
    const rowKey = row.item.cableCode + "-" + row.item.orderNumber;

    if (isExtra) {
      const removedIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);
      const next = scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      const cleanColis = { ...colisMap };
      delete cleanColis[rowKey];
      setScannedItems(next);
      setColisMap(cleanColis);

      if (sync.syncEnabled && clientIdRef.current) {
        addSessionPrunes(activeSessionId, removedIds);
      }
    } else {
      const removedScanIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);
      const filteredInvoiceItems = invoiceItems.filter(inv => inv.id !== row.item.id);
      const nextScans = scannedItems.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      const cleanColis = { ...colisMap };
      delete cleanColis[rowKey];
      setInvoiceItems(filteredInvoiceItems);
      setScannedItems(nextScans);
      setColisMap(cleanColis);

      if (sync.syncEnabled && clientIdRef.current) {
        addSessionPrunes(activeSessionId, removedScanIds, [row.item.id]);
      }
    }
  }, [isClosed, activeSessionId, scannedItems, invoiceItems, colisMap, sync, setInvoiceItems, setScannedItems, setColisMap, clientIdRef]);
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

  // Handle print palette - auto-generate colisage from scanned items before printing
  const handlePrintPalette = async () => {
    if (!currentPalette || currentPalette === ALL_PALETTES) {
      showAlert('Saisissez d\'abord un numƒ©ro de palette (autre que Â« Tous Â»).');
      return;
    }

    // Auto-generate colisage from scanned items for the selected palette
    const groups = computeColisGroups(
      scannedItems.filter(s => s.paletteId === currentPalette)
    );
    const newColisMap: Record<string, ColisGroupLine[]> = {};
    
    groups.forEach(g => {
      const key = `${g.cableCode}-${g.orderNumber}`;
      if (!newColisMap[key]) newColisMap[key] = [];
      newColisMap[key].push({ qtyPerColis: g.qtyPerColis, nbColis: g.nbColis });
    });

    setColisMap(prev => ({ ...prev, ...newColisMap }));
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
    doc.text(`Statut: ${getSessionStatus(activeSession) === 'TERMINEE' ? 'Terminƒ©e' : 'En cours'}`, 10, 30);
    doc.text(`Articles scannƒ©s: ${scannedItems.length}`, 10, 40);
    doc.text(`Palettes: ${paletteCount}`, 10, 50);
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
    { label: 'Expƒ©diteurs', onClick: () => setShowExpediteurs(true) },
    { label: 'Paramƒ¨tres', onClick: () => setShowSettings(true) },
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
        </div>
      </header>

      <main className="flex-1 p-4 space-y-4">
        {/* KPI Cards - Moved to top */}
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

        {/* Stats Cards - Moved to top */}
        <StatsCards
          progress={progress}
          totalArticleCount={totalExpected}
          closedArticleCount={totalScanned}
          partialCount={partialCount}
          missingCount={missingCount}
          extraCount={extraCount}
          paletteCount={paletteCount}
          scannedPaletteCount={paletteKpi.closed + paletteKpi.inProgress}
        />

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
                {paletteOptions.map(p => {
                  const state = paletteStates[p];
                  const hasColis = colisMap[p] && Object.keys(colisMap[p]).length > 0;
                  let indicatorColor = 'text-slate-400';
                  let indicatorBg = 'bg-slate-100';
                  
                  if (state === 'CLOTUREE') {
                    indicatorColor = 'text-red-600';
                    indicatorBg = 'bg-red-50';
                  } else if (state === 'EN_COURS' && hasColis) {
                    indicatorColor = 'text-amber-600';
                    indicatorBg = 'bg-amber-50';
                  } else if (state === 'EN_COURS') {
                    indicatorColor = 'text-green-600';
                    indicatorBg = 'bg-green-50';
                  }
                  
                  return (
                    <option key={p} value={p}>
                      <span className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${indicatorBg} ${indicatorColor}`}></span>
                        <span className={state === 'CLOTUREE' ? 'text-red-600 font-semibold' : 'text-slate-700'}>
                          {p}
                        </span>
                        {state === 'EN_COURS' && hasColis && <span className="text-xs text-amber-600 ml-1">(Avec colis)</span>}
                        {state === 'EN_COURS' && !hasColis && <span className="text-xs text-green-500 ml-1">(Vide)</span>}
                        {state === 'NON_SCANNE' && <span className="text-xs text-slate-400 ml-1">(Non scannée)</span>}
                      </span>
                    </option>
                  )
                })}
              </select>
              {currentPalette !== ALL_PALETTES && currentPaletteState && !isClosed && (
                <button
                  onClick={handleTogglePaletteState}
                  className={`p-2 rounded-lg transition-colors flex-shrink-0 ml-2 ${
                    currentPaletteState === 'CLOTUREE'
                      ? 'bg-red-100 text-red-700 hover:bg-red-200'
                      : 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                  }`}
                  title={currentPaletteState === 'CLOTUREE' ? 'Rouvrir la palette' : 'Clôturer la palette'}
                >
                  {currentPaletteState === 'CLOTUREE' ? <Unlock size={20} /> : <Lock size={20} />}
                </button>
              )}
              {currentPalette !== ALL_PALETTES && currentPaletteState && (
                <span className={`px-2 py-1 rounded-lg text-xs font-medium ${
                  currentPaletteState === 'CLOTUREE' ? 'bg-red-50 text-red-700' :
                  currentPaletteState === 'EN_COURS' ? 'bg-amber-50 text-amber-700' :
                  'bg-slate-100 text-slate-600'
                }`}>
                  {currentPaletteState === 'CLOTUREE' ? 'Clôturée' :
                    currentPaletteState === 'EN_COURS' ? 'En cours' : 'Non-scannée'}
                </span>
              )}
</div>
            </div>
<BarcodeScanner
            onScan={handleScan}
            disabled={!currentPalette || currentPalette === ALL_PALETTES || isClosed || currentPaletteState === 'CLOTUREE'}
            onManualAddClick={() => setManualFormOpen(true)}
            onShowHistory={() => setHistoryOpen(true)}
          />
        </div>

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

        {/* Export & Print buttons */}
                {!isClosed && (
                  <div className="flex gap-2 flex-wrap">
                    <button onClick={handleExportPDF} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg">
                      <FileText size={18} /> Export PDF
                    </button>
                    <button onClick={handleExportExcel} className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg">
                      <FileSpreadsheet size={18} /> Export Excel
                    </button>
                    <button
                      onClick={handlePrintPalette}
                      disabled={!currentPalette || currentPalette === ALL_PALETTES || !currentPaletteState || currentPaletteState !== 'CLOTUREE'}
                      className={`flex items-center gap-2 px-4 py-2 rounded-lg ${
                        !currentPalette || currentPalette === ALL_PALETTES || !currentPaletteState || currentPaletteState !== 'CLOTUREE'
                          ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                          : 'bg-indigo-600 text-white hover:bg-indigo-700'
                      }`}
                    >
                      <Printer size={18} /> Imprimer liste colisage
                    </button>
                    <button
                      onClick={() => {
                        setPackingExpediteurId(activeSession?.expediteurId || '');
                        setPackingClientId(activeSession?.clientId || '');
                        setPackingPaletteNumber('');
                        setPackingInvoiceNumber(activeSession?.invoiceNumber || '');
                        setShowPackingList(true);
                      }}
                      className="flex items-center gap-2 px-4 py-2 bg-pp-primaryBtn text-white rounded-lg hover:bg-pp-primaryBtnHover"
                    >
                      📦 Liste de colisage
                    </button>
                  </div>
                )}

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

      {/* Modaux entités */}
            {showArticles && <ArticleWindow
              articles={articles}
              onAdd={sync.addArticle}
              onImport={articles => articles.forEach(a => sync.addArticle(a))}
              onUpdate={sync.updateArticle}
              onDelete={sync.deleteArticle}
              onClose={() => setShowArticles(false)}
            />}
            {showClients && <ClientWindow
              clients={clients}
              onAdd={sync.addClient}
              onImport={clients => clients.forEach(c => sync.addClient(c))}
              onUpdate={sync.updateClient}
              onDelete={sync.deleteClient}
              onClose={() => setShowClients(false)}
            />}
            {showExpediteurs && <ExpediteurWindow
                          expediteurs={expediteurs}
                          onAdd={sync.addExpediteur}
                          onImport={expediteurs => expediteurs.forEach(e => sync.addExpediteur(e))}
                          onUpdate={sync.updateExpediteur}
                          onDelete={sync.deleteExpediteur}
                          onClose={() => setShowExpediteurs(false)}
                        />}

                    {/* Packing List / Bon de livraison Modal */}
                    {showPackingList && (
                      <PackingListPrint
                        session={activeSession!}
                        articles={articles}
                        clients={clients}
                        expediteurs={expediteurs}
                        selectedExpediteurId={packingExpediteurId}
                        selectedClientId={packingClientId}
                        onExpediteurChange={setPackingExpediteurId}
                        onClientChange={setPackingClientId}
                        paletteNumber={packingPaletteNumber}
                        onPaletteNumberChange={setPackingPaletteNumber}
                        invoiceNumber={packingInvoiceNumber}
                        onInvoiceNumberChange={setPackingInvoiceNumber}
                        onClose={() => setShowPackingList(false)}
                        onPrint={() => window.print()}
                        onExportPdf={() => {}}
                      />
                    )}

                <div id="print-area" className="hidden print:block">
      <div className="p-4 md:p-6 print:border print:border-black">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-center mb-6 print:border-b print:border-black pb-4">
          <div className="text-center flex-1">
            <h1 className="text-2xl font-bold text-black mb-1">LISTE DE COLISAGE</h1>
          </div>
          <div className="text-right mt-2 md:mt-0">
            <p className="text-sm">Date: {new Date().toLocaleDateString('fr-FR')}</p>
            <p className="text-sm">Page 1/1</p>
          </div>
        </div>

        {/* Info Blocks - Two columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6 print:border-b print:border-black pb-4">
                {/* Resolve expediteur & client from sync lists */}
                {(() => {
                  const exp = expediteurs.find(e => e.id === (activeSession?.expediteurId || ''));
                  const cli = clients.find(c => c.id === (activeSession?.clientId || ''));
                  return (
                    <>
                      {/* Left Column: EXPEDITEUR / DESTINATAIRE */}
                      <div className="space-y-4">
                        <div className="print:border print:border-black p-3 bg-gray-50">
                          <h3 className="text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">EXPEDITEUR / METTANTE</h3>
                          <div className="text-sm space-y-1 font-mono">
                            <p><span className="font-medium">Nom:</span> {exp?.name || activeSession?.expediteurName || '—'}</p>
                            <p><span className="font-medium">Adresse:</span> {exp?.address || activeSession?.expediteurAddress || '—'}</p>
                            <p><span className="font-medium">Ville:</span> {exp?.city || activeSession?.expediteurCity || '—'}</p>
                            <p><span className="font-medium">Téléphone:</span> {exp?.phone || activeSession?.expediteurPhone || '—'}</p>
                          </div>
                        </div>
                        <div className="print:border print:border-black p-3 bg-gray-50 mt-4">
                          <h3 className="text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">DESTINATAIRE / DESTINATARIO</h3>
                          <div className="text-sm space-y-1 font-mono">
                            <p><span className="font-medium">Nom:</span> {cli?.name || activeSession?.clientName || '—'}</p>
                            <p><span className="font-medium">Adresse:</span> {cli?.address || activeSession?.clientAddress || '—'}</p>
                            <p><span className="font-medium">Ville:</span> {cli?.city || activeSession?.clientCity || '—'}</p>
                            <p><span className="font-medium">Pays:</span> France</p>
                          </div>
                        </div>
                      </div>
                    </>
                  );
                })()}

          {/* Right Column: PALETTE N° / REFERENCE FACTURE / PREPARER PAR */}
          <div className="space-y-4">
            <div className="print:border print:border-black p-4 bg-gray-50 text-center">
              <h3 className="text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">PALETTE N°</h3>
              <p className="text-4xl font-bold text-black font-mono">
                {currentPalette && currentPalette !== ALL_PALETTES ? currentPalette.replace('PAL-', '') : '—'}
              </p>
            </div>
            <div className="print:border print:border-black p-3 bg-gray-50 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="font-medium text-gray-600">RÉFÉRENCE FACTURE:</span>
                <span className="font-mono font-bold">{activeSession?.invoiceNumber || activeSession?.id || '—'}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="font-medium text-gray-600">PRÉPARER PAR:</span>
                <span className="font-mono font-bold">{activeSession?.prepareBy || activeSession?.user?.displayName || '—'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Table */}
        <table className="w-full text-sm border-collapse print:border print:border-black">
          <thead>
            <tr className="bg-gray-100 print:border-b print:border-black">
              <th className="print:border print:border-black px-3 py-2 text-left font-bold text-xs">Référence</th>
              <th className="print:border print:border-black px-3 py-2 text-center font-bold text-xs">N° di colli</th>
              <th className="print:border print:border-black px-3 py-2 text-center font-bold text-xs">Q.tà per coli</th>
              <th className="print:border print:border-black px-3 py-2 text-center font-bold text-xs">Q.tà Total</th>
              <th className="print:border print:border-black px-3 py-2 text-center font-bold text-xs">Numéro Ordine</th>
              <th className="print:border print:border-black px-3 py-2 text-center font-bold text-xs">Poids</th>
            </tr>
          </thead>
          <tbody>
            {reconciliationData
              .filter(r => {
                if (!currentPalette || currentPalette === ALL_PALETTES) return true;
                const key = `${r.item.cableCode}-${r.item.orderNumber}`;
                return (colisMap[key] || []).some(l => l.palette === currentPalette) ||
                       scannedItems.some(s => s.cableCode === r.item.cableCode && s.orderNumber === r.item.orderNumber && s.paletteId === currentPalette);
              })
              .map(row => {
                const key = `${row.item.cableCode}-${row.item.orderNumber}`;
                const article = articles.find(a => a.code === row.item.cableCode);
                const totalColis = (colisMap[key] || []).reduce((acc, g) => acc + g.nbColis, 0);
                const qtyPerColis = (colisMap[key] || [])[0]?.qtyPerColis || 0;
                const totalScanned = row.scannedQuantity;
                const totalQty = qtyPerColis * totalColis;
                const weight = article?.weight ? (article.weight * totalScanned).toFixed(2) : '—';
                const orderNumber = row.item.orderNumber || '—';
                return (
                  <tr key={row.item.id} className="border-b border-gray-300">
                    <td className="border border-gray-300 px-3 py-2 font-mono font-medium text-xs">{row.item.cableCode}</td>
                    <td className="border border-gray-300 px-3 py-2 text-center font-bold text-xs">{totalColis > 0 ? totalColis : '—'}</td>
                    <td className="border border-gray-300 px-3 py-2 text-center text-xs">{qtyPerColis > 0 ? qtyPerColis : '—'}</td>
                    <td className="border border-gray-300 px-3 py-2 text-center font-bold text-xs">{totalQty > 0 ? totalQty : totalScanned}</td>
                    <td className="border border-gray-300 px-3 py-2 text-center font-mono text-xs">{orderNumber}</td>
                    <td className="border border-gray-300 px-3 py-2 text-center text-xs">{weight !== '—' ? weight + ' kg' : '—'}</td>
                  </tr>
                );
              })}
            <tr className="bg-gray-50 font-bold border-t-2 border-black">
              <td className="border border-black px-3 py-2 text-right text-xs" colSpan="1">TOTAL</td>
              <td className="border border-black px-3 py-2 text-center font-bold text-xs">
                {reconciliationData
                  .filter(r => {
                    if (!currentPalette || currentPalette === ALL_PALETTES) return true;
                    const key = `${r.item.cableCode}-${r.item.orderNumber}`;
                    return (colisMap[key] || []).some(l => l.palette === currentPalette) ||
                           scannedItems.some(s => s.cableCode === r.item.cableCode && s.orderNumber === r.item.orderNumber && s.paletteId === currentPalette);
                  })
                  .reduce((acc, r) => acc + ((colisMap[`${r.item.cableCode}-${r.item.orderNumber}`] || []).reduce((a, g) => a + g.nbColis, 0)), 0)}
              </td>
              <td className="border border-black px-3 py-2 text-center text-xs">—</td>
              <td className="border border-black px-3 py-2 text-center font-bold text-xs">
                {reconciliationData
                  .filter(r => {
                    if (!currentPalette || currentPalette === ALL_PALETTES) return true;
                    const key = `${r.item.cableCode}-${r.item.orderNumber}`;
                    return (colisMap[key] || []).some(l => l.palette === currentPalette) ||
                           scannedItems.some(s => s.cableCode === r.item.cableCode && s.orderNumber === r.item.orderNumber && s.paletteId === currentPalette);
                  })
                  .reduce((acc, r) => {
                    const key = `${r.item.cableCode}-${r.item.orderNumber}`;
                    const totalColis = (colisMap[key] || []).reduce((acc, g) => acc + g.nbColis, 0);
                    const qtyPerColis = (colisMap[key] || [])[0]?.qtyPerColis || 0;
                    return acc + (qtyPerColis * totalColis);
                  }, 0)}
              </td>
              <td className="border border-black px-3 py-2 text-center text-xs">—</td>
              <td className="border border-black px-3 py-2 text-center text-xs">
                {reconciliationData
                  .filter(r => {
                    if (!currentPalette || currentPalette === ALL_PALETTES) return true;
                    const key = `${r.item.cableCode}-${r.item.orderNumber}`;
                    return (colisMap[key] || []).some(l => l.palette === currentPalette) ||
                           scannedItems.some(s => s.cableCode === r.item.cableCode && s.orderNumber === r.item.orderNumber && s.paletteId === currentPalette);
                  })
                  .reduce((acc, r) => {
                    const article = articles.find(a => a.code === r.item.cableCode);
                    return acc + (article?.weight ? article.weight * r.scannedQuantity : 0);
                  }, 0).toFixed(2)} kg
              </td>
            </tr>
          </tbody>
        </table>

        {/* Footer: Commentaire */}
        <div className="print:border print:border-black p-4 mt-6 min-h-[80px]">
          <p className="font-bold text-xs mb-2">Commentaire :</p>
          <div className="h-20 print:border-t print:border-black"></div>
        </div>

        <div className="mt-4 text-xs text-gray-500 text-center print:hidden">
          <p>Pointage Pro Livraison — Généré automatiquement le {new Date().toLocaleDateString('fr-FR')} à {new Date().toLocaleTimeString('fr-FR')}</p>
        </div>
      </div>
    </div>
    </div>
  );
};

export default SessionDetailPage;






