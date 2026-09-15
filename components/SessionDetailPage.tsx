// SessionDetailPage - Détail session avec scanner + rapprochement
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
import { InvoiceItem, ScannedItem, ReconciliationStatus, DeliverySession, Article, Client, Expediteur, ColisGroupLine } from '../types';
import { getSessionStatus, SESSION_STATUS_META, loadSessions, saveSessions } from '../services/deliverySessions';
import { loadArticles, saveArticles, getArticleByCode } from '../services/articles';
import { loadClients, saveClients } from '../services/clients';
import { loadExpediteurs, saveExpediteurs } from '../services/expediteurs';
import { computeColisGroups } from '../services/colis';
import { useAuth } from '../services/AuthContext';
import { useSync } from '../services/SyncContext';
import { can } from '../services/permissions';
import { getCompanyName } from '../services/settings';
import { enqueuePush, addSessionPrunes, setPushContext, broadcastLocalSync } from '../services/sync';
import { mergeSessionData, mergeById } from '../services/utils/merge';

const ALL_PALETTES = 'TOUTES';

// Générateur d'ID unique pour les scans
let scanIdCounter = 0;
const nextScanId = (): string => `${Date.now()}-${(scanIdCounter++).toString(36)}`;

export const SessionDetailPage: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const { user, logout: handleLogout } = useAuth();
  const sync = useSync();
  
  // Identifiant client unique (anti-écho SSE + suivi)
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
      } catch { clientIdRef.current = `client-${Date.now()}`; }
    }
  }, []);
  
  const [sessions, setSessions] = useState<DeliverySession[]>(() => loadSessions());
  const [articles] = useState<Article[]>(() => loadArticles());
  const [clients] = useState<Client[]>(() => loadClients());
  const [expediteurs] = useState<Expediteur[]>(() => loadExpediteurs());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(sessionId || null);
  const [currentPalette, setCurrentPalette] = useState<string>('');
  const [manualFormOpen, setManualFormOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);
  const [scannedItems, setScannedItems] = useState<ScannedItem[]>([]);
  const [colisMap, setColisMap] = useState<Record<string, ColisGroupLine[]>>({});
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAdminMenu, setShowAdminMenu] = useState(false);
  const [showArticles, setShowArticles] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [showExpediteurs, setShowExpediteurs] = useState(false);
  const [printPalette, setPrintPalette] = useState<string | null>(null);
  const [prepareBy, setPrepareBy] = useState<string>(() => {
    try { return localStorage.getItem('pointagepro_prepare_by') || ''; } catch { return ''; }
  });
  
  const adminMenuRef = useRef<HTMLDivElement>(null);
  const viewDirtyRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);
  // clientIdRef déjà déclaré plus haut (ligne 47)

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

  const activeSession = sessions.find(s => s.id === activeSessionId) || null;
  const isClosed = activeSession?.closed === true;
  const isMobile = useIsMobile();

  // Set push context
  useEffect(() => {
    if (sync.syncEnabled && sync.serverUrl) {
      setPushContext(sync.serverUrl, clientIdRef.current || 'unknown');
    }
  }, [sync.syncEnabled, sync.serverUrl]);

  // Load session on mount
  useEffect(() => {
    if (sessionId) {
      const session = sessions.find(s => s.id === sessionId);
      if (session) {
        setActiveSessionId(session.id);
        setInvoiceItems(session.invoiceItems || []);
        setScannedItems(session.scannedItems || []);
        setColisMap(session.colis || {});
        setCurrentPalette(ALL_PALETTES);
      } else {
        navigate('/sessions');
      }
    }
  }, [sessionId, sessions, navigate]);

  // Sync push when local changes occur
  useEffect(() => {
    if (!sync.syncEnabled || !sync.serverUrl || !activeSessionId) return;
    if (!viewDirtyRef.current) return;
    
    viewDirtyRef.current = false;
    const session = sessions.find(s => s.id === activeSessionId);
    if (!session) return;
    
    const updated = { ...session, invoiceItems, scannedItems, colis: colisMap };
    const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
    saveSessions(next);
    setSessions(next);
    
    enqueuePush('session', updated, sync.serverUrl, clientIdRef.current);
    
    // Broadcast local sync for multi-tab
    broadcastLocalSync({
      type: 'session',
      payload: { id: activeSessionId, invoiceItems, scannedItems, colis: colisMap }
    });
  }, [sync.syncEnabled, sync.serverUrl, activeSessionId, invoiceItems, scannedItems, colisMap, sessions]);

  // Mirror from remote session changes
  useEffect(() => {
    if (!mirrorPendingRef.current) return;
    mirrorPendingRef.current = false;
    const s = sessions.find((x) => x.id === activeSessionId);
    if (!s) return;
    setInvoiceItems(s.invoiceItems || []);
    setScannedItems(s.scannedItems || []);
    setColisMap(s.colis || {});
  }, [sessions, activeSessionId]);

  // Back to list
  const backToList = () => {
    if (activeSessionId) {
      const cur = sessions.find((s) => s.id === activeSessionId);
      if (cur) {
        const updated = { 
          ...cur, 
          invoiceItems, 
          scannedItems, 
          paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined, 
          colis: colisMap 
        };
        const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
        saveSessions(next);
        setSessions(next);
        viewDirtyRef.current = false;
        if (sync.syncEnabled && sync.serverUrl) {
          enqueuePush('session', updated, sync.serverUrl, clientIdRef.current);
          broadcastLocalSync({ type: 'session', payload: updated });
        }
      }
    }
    navigate('/sessions');
    setActiveSessionId(null);
  };

  const handleMenuReturn = useCallback(() => {
    backToList();
  }, [backToList]);

  // Debounce for labels
  const lastScanPerLabelRef = useRef<Map<string, number>>(new Map());

  const handleScan = useCallback((barcodeString: string) => {
    if (isClosed) return;
    
    const now = Date.now();
    const clean = barcodeString.replace(/[\r\n\t]+/g, '').trim();
    const parts = clean.split(/;\s*/);
    let scannedCableCode = '', scannedQuantity = 0, scannedOrderNumber = '', isValidFormat = false;
    
    if (parts.length >= 3 && parts[0].trim() && parts[1].trim()) {
      scannedCableCode = parts[0].trim();
      scannedQuantity = parseInt(parts[1].trim().replace(/[^0-9]/g, '')) || 0;
      scannedOrderNumber = parts[2]?.trim() || '';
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

    const labelKey = scannedCableCode + '|' + scannedOrderNumber;
    const lastTime = lastScanPerLabelRef.current.get(labelKey) || 0;
    if (now - lastTime < 3000) return; // Debounce 3s par étiquette
    lastScanPerLabelRef.current.set(labelKey, now);

    if (!currentPalette || currentPalette === ALL_PALETTES) {
      alert('Veuillez sélectionner une palette avant de scanner.');
      return;
    }
    viewDirtyRef.current = true;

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
    
    // Feedback haptique + sonore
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

    if (activeSessionId) {
      setSessions(prev => prev.map(s => s.id === activeSessionId ? { ...s, lastScanAt: now } : s));
      
      // SYNCHRONISATION TEMPS RÉEL - push vers serveur via file séquentielle
      if (sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const updatedSession = {
            ...session,
            scannedItems: [newItem, ...session.scannedItems],
            lastScanAt: now
          };
          enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);
          broadcastLocalSync({ type: 'session', payload: updatedSession });
        }
      }
    }
  }, [isClosed, currentPalette, activeSessionId, sync.syncEnabled, sync.serverUrl, sessions, clientIdRef]);

  // Delete scan with proper sync
  const handleDeleteScan = useCallback((scanId: string) => {
    const scanToDelete = scannedItems.find(s => s.id === scanId);
    if (!scanToDelete) return;
    
    viewDirtyRef.current = true;
    setScannedItems(prev => {
      const next = prev.filter(s => s.id !== scanId);
      
      // SYNCHRONISATION TEMPS RÉEL - push vers serveur
      if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
        addSessionPrunes(activeSessionId, [scanId], []);
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const updatedSession = { ...session, scannedItems: next };
          enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);
          broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: next } });
        }
      }
      return next;
    });
  }, [scannedItems, activeSessionId, sync.syncEnabled, sync.serverUrl, sessions, clientIdRef]);

  const handleUpdateColis = useCallback((key: string, lines: ColisGroupLine[]) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    setColisMap(prev => {
      const next = { ...prev, [key]: lines };
      if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const updatedSession = { ...session, colis: next };
          enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);
          broadcastLocalSync({ type: 'session', payload: updatedSession });
        }
      }
      return next;
    });
  }, [isClosed, activeSessionId, sync.syncEnabled, sync.serverUrl, sessions, clientIdRef, setColisMap]);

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
      if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          enqueuePush('session', { ...session, scannedItems: updatedItems, colis: colisMap }, sync.serverUrl, clientIdRef.current);
          broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: updatedItems } });
        }
      }
      return updatedItems;
    });
  }, [isClosed, activeSessionId, sync.syncEnabled, sync.serverUrl, sessions, clientIdRef, colisMap]);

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
    setScannedItems(prev => [newScannedItem, ...prev]);
    
    // SYNCHRONISATION TEMPS RÉEL - push vers serveur via file séquentielle + broadcast
    if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        const updatedSession = {
          ...session,
          invoiceItems: [...session.invoiceItems, { id: invId, cableCode, orderNumber, expectedQuantity: quantity }],
          scannedItems: [newScannedItem, ...session.scannedItems],
          lastScanAt: Date.now()
        };
        enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);
        broadcastLocalSync({ type: 'session', payload: updatedSession });
        
        // Also send direct SSE push for immediate update
        fetch(`${sync.serverUrl}/api/sessions/${activeSessionId}/scan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            scannedItem: newScannedItem,
            sessionId: activeSessionId,
            manualAdd: true,
            invoiceItem: { id: invId, cableCode, orderNumber, expectedQuantity: quantity }
          })
        }).catch(() => {});
      }
    }
  }, [isClosed, currentPalette, activeSessionId, sync.syncEnabled, sync.serverUrl, sessions, clientIdRef]);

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
    if (activeSessionId) addSessionPrunes(activeSessionId, removedIds);
    
    setScannedItems(prev => {
      const kept = prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      if (newQuantity <= 0) {
        if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
          const session = sessions.find(s => s.id === activeSessionId);
          if (session) {
            enqueuePush('session', { ...session, scannedItems: kept }, sync.serverUrl, clientIdRef.current);
            broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: kept } });
          }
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
      
      if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const newItems = [scan, ...kept];
          enqueuePush('session', { ...session, scannedItems: newItems }, sync.serverUrl, clientIdRef.current);
          broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: newItems } });
        }
      }
      return [scan, ...kept];
    });
  };

  // Handle delete row - with sync
  const handleDeleteRow = (row: ReconciliationStatus) => {
    if (isClosed) return;
    viewDirtyRef.current = true;
    const isExtra = row.item.expectedQuantity === 0;
    
    if (isExtra) {
      const removedIds = scannedItems
        .filter((s) => s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)
        .map((s) => s.id);
      if (activeSessionId) addSessionPrunes(activeSessionId, removedIds);
      
      setScannedItems(prev => {
        const next = prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
        if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
          const session = sessions.find(s => s.id === activeSessionId);
          if (session) {
            enqueuePush('session', { ...session, scannedItems: next }, sync.serverUrl, clientIdRef.current);
            broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, scannedItems: next } });
          }
        }
        return next;
      });
    } else {
      if (activeSessionId) addSessionPrunes(activeSessionId, [], [row.item.id]);
      setInvoiceItems(prev => prev.filter(inv => inv.id !== row.item.id));
      
      // Sync invoice deletion
      if (activeSessionId && sync.syncEnabled && sync.serverUrl && clientIdRef.current) {
        const session = sessions.find(s => s.id === activeSessionId);
        if (session) {
          const updatedSession = {
            ...session,
            invoiceItems: session.invoiceItems.filter(i => i.id !== row.item.id),
            _pruneInvoiceIds: [...(session._pruneInvoiceIds || []), row.item.id]
          };
          enqueuePush('session', updatedSession, sync.serverUrl, clientIdRef.current);
          broadcastLocalSync({ type: 'session', payload: updatedSession });
        }
      }
    }
  };

  // Watcher : polling lastSyncAt pour auto-pull des changements distants
  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;
    const checkAndPull = async () => {
      if (sync.lastSyncAt && sync.syncEnabled && sync.serverUrl) {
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

  // Restore session from localStorage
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
        saveActiveSessionId(null);
        setActiveSessionId(null);
      }
    }
  }, [activeSessionId, sessions]);

  // Ref for active session id
  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
    if (!activeSessionId) viewDirtyRef.current = false;
  }, [activeSessionId]);

  // Ref miroir
  const saveActiveSessionId = (id: string | null) => {
    try {
      if (id) localStorage.setItem('pointagepro_active_session_id', id);
      else localStorage.removeItem('pointagepro_active_session_id');
    } catch {}
  };

  const [view, setView] = useState<'HOME' | 'SESSION_LIST' | 'SCAN_LIST' | 'SESSION'>('HOME');
  const [newSessionSignal, setNewSessionSignal] = useState(0);

  // ... reste du composant (header, navigation, modales) ...
  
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
          } catch {}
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

  // Navigation handlers
  const openSession = (session: DeliverySession) => {
    setActiveSessionId(session.id);
    saveActiveSessionId(session.id);
    setInvoiceItems(session.invoiceItems || []);
    setScannedItems(session.scannedItems || []);
    setColisMap(session.colis || {});
    setCurrentPalette(ALL_PALETTES);
    setView('SESSION');
  };

  const backToListSession = () => {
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
        const next = sessions.map((s) => (s.id === activeSessionId ? updated : s));
        saveSessions(next);
        setSessions(next);
        viewDirtyRef.current = false;
        if (sync.syncEnabled && sync.serverUrl) {
          enqueuePush('session', updated, sync.serverUrl, clientIdRef.current);
          broadcastLocalSync({ type: 'session', payload: updated });
        }
      }
    }
    setView('SESSION_LIST');
    setActiveSessionId(null);
    saveActiveSessionId(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col overflow-x-hidden">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm px-4 py-3 flex items-center justify-between gap-3">
        <button onClick={backToListSession} className="p-2 rounded-xl hover:bg-slate-100"><ArrowLeft size={22} /></button>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold text-slate-900 truncate">{activeSession?.client || 'Session'}</h1>
          <p className="text-xs text-slate-500">{activeSession?.date}</p>
        </div>
        <div className="flex items-center gap-2">
          {can(user, 'MANAGE_SERVER') && (
            <button onClick={() => setShowAdminMenu(!showAdminMenu)} className="px-3 py-2 bg-indigo-600 text-white text-xs rounded-lg">⚙️</button>
          )}
          <button onClick={handleLogout} className="px-3 py-2 bg-slate-200 text-slate-700 text-xs rounded-lg">Déconnexion</button>
        </div>
      </header>

      <main className="flex-1 p-4 space-y-4">
        {/* Palette + Scanner */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <label className="block text-sm font-medium text-slate-700 mb-2">Palette</label>
            <select 
              value={currentPalette} 
              onChange={e => setCurrentPalette(e.target.value)} 
              disabled={isClosed}
              className="w-full px-4 py-2 border border-slate-300 rounded-lg"
            >
              <option value={ALL_PALETTES}>Tous</option>
              {Array.from({length: activeSession?.paletteCount || 1}, (_, i) => `PAL-${String(i+1).padStart(3,'0')}`).map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
          <CameraScanner 
            onScan={handleScan} 
            disabled={!currentPalette || currentPalette === ALL_PALETTES || isClosed}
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
          locked={isClosed}
          canEdit={can(user, 'EDIT_SESSION')}
          paletteOptions={Array.from({length: activeSession?.paletteCount || 1}, (_, i) => `PAL-${String(i+1).padStart(3,'0')}`)}
          activePalette={currentPalette}
          onEditRow={handleEditRow}
          onDeleteRow={handleDeleteRow}
          onUpdateColis={handleUpdateColis}
          onAssignPalette={handleAssignPalette}
        />

        {/* Modals - CORRIGÉ avec onSubmit connecté */}
        <ManualAddModal 
          open={manualFormOpen} 
          onClose={() => setManualFormOpen(false)} 
          onSubmit={handleManualAddItem}
          paletteOptions={Array.from({length: activeSession?.paletteCount || 1}, (_, i) => `PAL-${String(i+1).padStart(3,'0')}`).concat(ALL_PALETTES)}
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

      {/* Modals */}
      {showSyncModal && (
        <QuickSyncModal 
          serverUrl={sync.serverUrl} 
          syncEnabled={sync.syncEnabled} 
          syncConnected={sync.syncConnected} 
          onSave={(u,e)=>{sync.setServerUrl(u);sync.toggleSync(e);setShowSyncModal(false);}} 
          onClose={() => setShowSyncModal(false)} 
        />
      )}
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