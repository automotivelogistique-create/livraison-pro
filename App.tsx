import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { ArrowLeft, Printer, Scan, Wifi, WifiOff } from 'lucide-react';
import { Printer as CapPrinter } from '@capgo/capacitor-printer';
import { BarcodeScanner } from './components/BarcodeScanner';
import { ReconciliationTable } from './components/ReconciliationTable';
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
import { computeColisGroups, ColisGroup } from './services/colis';
import {
  getServerUrl,
  setServerUrl,
  isSyncEnabled,
  setSyncEnabled,
  pullState,
  pushDelta,
  subscribeSSE,
} from './services/sync';
import {
  ensureDefaultAdmin,
  verifyLogin,
  getCurrentUser,
  setCurrentUser,
} from './services/auth';
import { LoginScreen } from './components/LoginScreen';
import { SettingsWindow } from './components/SettingsWindow';

type View = 'LIST' | 'SESSION';

const ALL_PALETTES = 'TOUTES';

function App() {
  const [view, setView] = useState<View>('LIST');
  const [sessions, setSessions] = useState<DeliverySession[]>(loadSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [currentPalette, setCurrentPalette] = useState<string>('');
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

  // -- SYNCHRONISATION SERVEUR --
  // IMPORTANT: on sépare l'URL "saisie" (draft) de l'URL "active" (appliquée).
  // Avant ce fix, l'URL était mise à jour à CHAQUE frappe, ce qui redéclenchait
  // SSE + pull à chaque caractère tapé dans l'IP -> freeze perçu.
  const [serverUrl, setServerUrlState] = useState<string>(() => getServerUrl());
  const [serverDraft, setServerDraft] = useState<string>(() => getServerUrl());
  const [syncEnabled, setSyncEnabledState] = useState<boolean>(() => isSyncEnabled());
  const [syncConnected, setSyncConnected] = useState<boolean>(false);
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Applique l'URL saisie (bouton "Enregistrer") -> ne redéclenche SSE qu'ici
  const applyServerUrl = (url: string) => {
    setServerUrl(url.trim());
    setServerUrlState(url.trim());
    setServerDraft(url.trim());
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

  // Pull initial au montage si synchro activée
  useEffect(() => {
    if (!syncEnabled || !serverUrl) return;
    (async () => {
      const remote = await pullState(serverUrl);
      if (remote) {
        if (remote.sessions?.length) setSessions(remote.sessions);
        if (remote.articles?.length) setArticles(remote.articles);
        if (remote.clients?.length) setClients(remote.clients);
        if (remote.expediteurs?.length) setExpediteurs(remote.expediteurs);
      }
    })();
  }, [syncEnabled, serverUrl]);

  // SSE temps réel
  useEffect(() => {
    if (!syncEnabled || !serverUrl) {
      setSyncConnected(false);
      return;
    }
    const unsub = subscribeSSE(
      serverUrl,
      (data) => {
        // Reçoit un delta du serveur → met à jour l'état local
        const { type, payload } = data;
        if (type === 'session' && payload) {
          setSessions((prev) => {
            const idx = prev.findIndex((s) => s.id === payload.id);
            const next = idx >= 0 ? prev.map((s) => (s.id === payload.id ? { ...s, ...payload } : s)) : [...prev, payload];
            saveSessions(next);
            return next;
          });
        } else if (type === 'session-deleted' && payload) {
          setSessions((prev) => prev.filter((s) => s.id !== payload.id));
        } else if (type === 'article' && payload) {
          setArticles((prev) => {
            const idx = prev.findIndex((a) => a.id === payload.id);
            return idx >= 0 ? prev.map((a) => (a.id === payload.id ? { ...a, ...payload } : a)) : [...prev, payload];
          });
        } else if (type === 'client' && payload) {
          setClients((prev) => {
            const idx = prev.findIndex((c) => c.id === payload.id);
            return idx >= 0 ? prev.map((c) => (c.id === payload.id ? { ...c, ...payload } : c)) : [...prev, payload];
          });
        } else if (type === 'expediteur' && payload) {
          setExpediteurs((prev) => {
            const idx = prev.findIndex((e) => e.id === payload.id);
            return idx >= 0 ? prev.map((e) => (e.id === payload.id ? { ...e, ...payload } : e)) : [...prev, payload];
          });
        } else if (type === 'full' && payload) {
          if (payload.sessions) setSessions(payload.sessions);
          if (payload.articles) setArticles(payload.articles);
          if (payload.clients) setClients(payload.clients);
          if (payload.expediteurs) setExpediteurs(payload.expediteurs);
        }
      },
      (connected) => setSyncConnected(connected)
    );
    return unsub;
  }, [syncEnabled, serverUrl]);

  // Push différé (debounce) vers le serveur
  const schedulePush = useCallback(
    (type: 'session' | 'article' | 'client' | 'expediteur', payload: any) => {
      if (!syncEnabled || !serverUrl) return;
      if (pushTimer.current) clearTimeout(pushTimer.current);
      pushTimer.current = setTimeout(() => {
        pushDelta(serverUrl, type, payload);
      }, 500);
    },
    [syncEnabled, serverUrl]
  );

  const activeSession = sessions.find(s => s.id === activeSessionId) || null;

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
      schedulePush('session-deleted' as any, { id });
      return next;
    });
    if (activeSessionId === id) {
      setActiveSessionId(null);
      setView('LIST');
    }
  };

  const handleCloseSession = (id: string) => {
    setSessions(prev => {
      const next = prev.map(s =>
        s.id === id
          ? { ...s, closed: true, invoiceItems, scannedItems, paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined, colis: colisMap }
          : s
      );
      saveSessions(next);
      const updated = next.find(s => s.id === id);
      if (updated) schedulePush('session', updated);
      return next;
    });
  };

  const handleReopenSession = (id: string) => {
    setSessions(prev => {
      const next = prev.map(s => (s.id === id ? { ...s, closed: false } : s));
      saveSessions(next);
      return next;
    });
  };

  const isClosed = !!activeSession?.closed;

  // -- LOGIC: Reconciliation --
  // La quantité effective d'une ligne est la quantité scannée, sauf si les colis
  // ont été modifiés manuellement (nb colis × qté/colis) : c'est alors la quantité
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
  const errorCount = useMemo(() => reconciliationData.filter(r => r.status !== 'MATCH').length, [reconciliationData]);
  const distinctPalettes = useMemo(() => new Set(scannedItems.map(i => i.paletteId)).size, [scannedItems]);

  // -- LOGIC: Palettes définies pour la session (PAL-001 … PAL-0NN) --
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
  // Les lignes de colisage manuelles sont prises en compte dans tous les états :
  //  - sans palette : appliquées à toutes les palettes (anciennes saisies)
  //  - avec palette : appliquées uniquement à la palette imprimée
  //  - ajoutées pour un code/ordre sans étiquette scannée dans la palette : ajoutées quand même
  const colisGroupsForPalette = useCallback((paletteId: string) => {
    const base = computeColisGroups(scannedItems.filter(s => s.paletteId === paletteId));
    const manualByKey = new Map<string, ColisGroupLine[]>();
    Object.entries(colisMap).forEach(([key, lines]: [string, ColisGroupLine[]]) => {
      const applicable = lines.filter(l => !l.palette || l.palette === paletteId);
      if (applicable.length > 0) manualByKey.set(key, applicable);
    });
    const replaced = new Set<string>();
    const result: ColisGroup[] = base.flatMap(g => {
      const key = `${g.cableCode}-${g.orderNumber}`;
      const manual = manualByKey.get(key);
      if (!manual || manual.length === 0) return [g];
      replaced.add(key);
      return manual.map(l => ({
        cableCode: g.cableCode,
        orderNumber: g.orderNumber,
        qtyPerColis: l.qtyPerColis,
        nbColis: l.nbColis,
        totalQty: l.nbColis * l.qtyPerColis
      }));
    });
    manualByKey.forEach((lines, key) => {
      if (replaced.has(key)) return;
      const idx = key.indexOf('-');
      if (idx <= 0) return;
      const cableCode = key.slice(0, idx);
      const orderNumber = key.slice(idx + 1);
      lines.forEach(l => {
        result.push({
          cableCode,
          orderNumber,
          qtyPerColis: l.qtyPerColis,
          nbColis: l.nbColis,
          totalQty: l.nbColis * l.qtyPerColis
        });
      });
    });
    return result;
  }, [scannedItems, colisMap]);

  // -- HANDLERS --
  const handleScan = useCallback((barcodeString: string) => {
    if (isClosed) return;
    // Special case handling: if barcode contains "msamtphone" or "douchiette android"
    const lowerBarcode = barcodeString.toLowerCase();
    if (lowerBarcode.includes('msamtphone') || lowerBarcode.includes('douchiette android')) {
      // Extract parts for the special invoice model
      // NEW FORMAT: cable;qty;order
      let parts = barcodeString.split(';');
      if (parts.length < 3) parts = barcodeString.split(',');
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
          id: Date.now().toString(),
          originalBarcode: barcodeString,
          cableCode: cable,
          quantity,
          orderNumber: order,
          paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : 'UNK',
          timestamp: new Date()
        };
        setScannedItems(prev => [newItem, ...prev]);
      }
      return;
    }

    // Normal processing
    // NOUVEAU FORMAT: CodeCable;Quantité;NuméroOrdre
    // (quantité en 2e position, numéro d'ordre en 3e)
    // Tolérance: on nettoie le code (retours ligne, espaces, caractères non imprimables)
    const clean = barcodeString.replace(/[\r\n\t]+/g, '').trim();
    // Séparateurs possibles: ; , - |  (avec ou sans espaces)
    const parts = clean.split(/[;,\-|]\s*/);

    if (parts.length >= 3 && parts[0].trim() && parts[1].trim()) {
      // Format complet: CodeCable;Quantité;NuméroOrdre
      const qtyRaw = parts[1].trim().replace(/[^0-9]/g, '');
      const newItem: ScannedItem = {
        id: Date.now().toString(),
        originalBarcode: clean,
        cableCode: parts[0].trim(),
        quantity: parseInt(qtyRaw) || 0,
        orderNumber: parts[2].trim(),
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : 'UNK',
        timestamp: new Date()
      };
      setScannedItems(prev => [newItem, ...prev]);
    } else if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
      // Cas CodeCable;Quantité sans ordre -> ordre vide
      const qtyRaw = parts[1].trim().replace(/[^0-9]/g, '');
      const newItem: ScannedItem = {
        id: Date.now().toString(),
        originalBarcode: clean,
        cableCode: parts[0].trim(),
        quantity: parseInt(qtyRaw) || 0,
        orderNumber: '',
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : 'UNK',
        timestamp: new Date()
      };
      setScannedItems(prev => [newItem, ...prev]);
    } else if (parts.length === 1 && parts[0].trim()) {
      // Cas code seul -> quantité 1, ordre vide
      const newItem: ScannedItem = {
        id: Date.now().toString(),
        originalBarcode: clean,
        cableCode: parts[0].trim(),
        quantity: 1,
        orderNumber: '',
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : 'UNK',
        timestamp: new Date()
      };
      setScannedItems(prev => [newItem, ...prev]);
    } else {
      alert("Format de code barre invalide. Attendu: CodeCable;Quantité;NuméroOrdre");
    }
  }, [currentPalette]);

  const handleEditRow = (row: ReconciliationStatus, newQuantity: number) => {
    if (isClosed) return;
    setScannedItems(prev => {
      const kept = prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber));
      if (newQuantity <= 0) return kept;
      const scan: ScannedItem = {
        id: Date.now().toString(),
        originalBarcode: `${row.item.cableCode};${newQuantity};${row.item.orderNumber}`,
        cableCode: row.item.cableCode,
        orderNumber: row.item.orderNumber,
        quantity: newQuantity,
        paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : 'UNK',
        timestamp: new Date(),
      };
      return [scan, ...kept];
    });
  };

  const handleDeleteRow = (row: ReconciliationStatus) => {
    if (isClosed) return;
    const isExtra = row.item.expectedQuantity === 0;
    if (isExtra) {
      setScannedItems(prev => prev.filter(s => !(s.cableCode === row.item.cableCode && s.orderNumber === row.item.orderNumber)));
    } else {
      setInvoiceItems(prev => prev.filter(inv => inv.id !== row.item.id));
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

  const handleUpdateColis = (key: string, lines: ColisGroupLine[]) => {
    if (isClosed) return;
    setColisMap(prev => ({ ...prev, [key]: lines }));
  };

  const handleAssignPalette = (key: string, qtyPerColis: number, palette: string) => {
    if (isClosed) return;
    setScannedItems(prev =>
      prev.map(s =>
        `${s.cableCode}-${s.orderNumber}` === key && s.quantity === qtyPerColis
          ? { ...s, paletteId: palette }
          : s
      )
    );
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
    setInvoiceItems(session.invoiceItems);
    setScannedItems(session.scannedItems);
    const count = session.paletteCount || Math.max(1, new Set(session.scannedItems.map(s => s.paletteId)).size);
    const list = Array.from({ length: count }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`);
    setCurrentPalette(session.paletteId && list.includes(session.paletteId) ? session.paletteId : list[0] || '');
    setColisMap(session.colis || {});
    setView('SESSION');
  };

  const backToList = () => {
    if (activeSessionId) {
      setSessions(prev => prev.map(s =>
        s.id === activeSessionId
          ? { ...s, invoiceItems, scannedItems, paletteId: currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : undefined, colis: colisMap }
          : s
      ));
    }
    setView('LIST');
    setActiveSessionId(null);
  };

  if (!currentUser) {
    return <LoginScreen onLogin={handleLogin} />;
  }

  if (view === 'LIST') {
    return (
      <>
        <SessionList
          sessions={sessions}
          onOpenSession={openSession}
          onOpenArticles={() => setShowArticles(true)}
          onOpenClients={() => setShowClients(true)}
          onOpenExpediteurs={() => setShowExpediteurs(true)}
          articleCount={articles.length}
          clientCount={clients.length}
          expediteurCount={expediteurs.length}
          clients={clients}
          expediteurs={expediteurs}
          onAddSession={handleAddSession}
          onUpdateSession={handleUpdateSession}
          onDeleteSession={handleDeleteSession}
          onCloseSession={handleCloseSession}
          onReopenSession={handleReopenSession}
        />
        {showArticles && (
          <ArticleWindow
            articles={articles}
            onAdd={handleAddArticle}
            onImport={handleImportArticles}
            onClose={() => setShowArticles(false)}
          />
        )}
        {showClients && (
          <ClientWindow
            clients={clients}
            onAdd={handleAddClient}
            onImport={handleImportClients}
            onClose={() => setShowClients(false)}
          />
        )}
        {showExpediteurs && (
          <ExpediteurWindow
            expediteurs={expediteurs}
            onAdd={handleAddExpediteur}
            onImport={handleImportExpediteurs}
            onClose={() => setShowExpediteurs(false)}
          />
        )}
      </>
    );
  }

  const sessionStatus = activeSession ? getSessionStatus(activeSession) : null;
  const statusMeta = sessionStatus ? SESSION_STATUS_META[sessionStatus] : null;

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
        {isClosed ? (
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap bg-emerald-100 text-emerald-700">
              Clôturée
            </span>
            <button
              onClick={() => handleReopenSession(activeSession!.id)}
              className="px-3 min-h-[44px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors flex items-center"
              title="Rouvrir la session (déverrouille tous les champs)"
            >
              Rouvrir
            </button>
          </div>
        ) : (
          <>
            {statusMeta && (
              <span className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${statusMeta.badge}`}>
                {statusMeta.label}
              </span>
            )}
            <button
              onClick={() => activeSession && handleCloseSession(activeSession.id)}
              className="px-3 min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition-colors flex items-center"
              title="Clôturer la session (verrouille tous les champs)"
            >
              Clôturer
            </button>
          </>
        )}
        {/* Bouton Paramètres (synchro + comptes) */}
        <button
          onClick={() => setShowSettings(true)}
          className={`px-3 min-h-[44px] rounded-lg text-white text-xs font-semibold transition-colors flex items-center gap-1.5 ${
            syncEnabled
              ? syncConnected
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-amber-500 hover:bg-amber-600'
              : 'bg-slate-400 hover:bg-slate-500'
          }`}
          title={syncEnabled ? (syncConnected ? 'Paramètres (connecté)' : 'Paramètres (connexion…)') : 'Paramètres (hors ligne)'}
        >
          {syncEnabled ? (syncConnected ? <Wifi size={16} /> : <WifiOff size={16} />) : <WifiOff size={16} />}
          <span className="hidden sm:inline">Paramètres</span>
        </button>
        {currentUser && (
          <div className="flex items-center gap-2 pl-1">
            <span className="hidden md:inline text-xs font-semibold text-slate-600 truncate max-w-[120px]" title={currentUser.displayName}>
              {currentUser.displayName}
            </span>
            <button
              onClick={handleLogout}
              className="px-3 min-h-[44px] rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold transition-colors"
              title="Se déconnecter"
            >
              Quitter
            </button>
          </div>
        )}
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
              if (remote.sessions?.length) setSessions(remote.sessions);
              if (remote.articles?.length) setArticles(remote.articles);
              if (remote.clients?.length) setClients(remote.clients);
              if (remote.expediteurs?.length) setExpediteurs(remote.expediteurs);
              alert('Données tirées du serveur ✓');
            } else {
              alert('Impossible de joindre le serveur');
            }
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Quick Scan Toggle Button - only visible when in session view and not closed */}
      {!isClosed && currentPalette === '' && (
        <div className="px-4 md:px-8 py-2 bg-amber-50 border-b border-amber-200">
          <button
            onClick={() => {
              const count = activeSession?.paletteCount || Math.max(1, distinctPalettes);
              const list = Array.from({ length: count }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`);
              setCurrentPalette(list[0] || 'TOUTES');
            }}
            className="w-full md:w-auto mx-auto md:mx-0 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 min-h-[44px]"
          >
            <Scan size={18} /> Démarrer le scan (sélectionne palette par défaut)
          </button>
        </div>
      )}

      {/* Content */}
      <main className="flex-1 p-4 md:p-6 space-y-5 max-w-6xl mx-auto w-full pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        {/* Badges */}
        <StatsCards
          totalExpected={totalExpected}
          totalScanned={totalScanned}
          errorCount={errorCount}
          paletteCount={distinctPalettes}
        />

        {/* Palette + Scanner sur la même ligne */}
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
            <p className="mt-2 text-xs text-slate-500">{isClosed ? 'Session clôturée — palette verrouillée.' : 'Choisissez une palette parmi celles définies pour cette session.'}</p>
          </div>
          <BarcodeScanner onScan={handleScan} disabled={!currentPalette || isClosed} />
        </div>

        {/* Détail du Rapprochement */}
        <ReconciliationTable
          data={reconciliationData}
          articles={articles}
          colisMap={colisMap}
          colisByRow={colisByRow}
          scannedItems={scannedItems}
          locked={isClosed}
          paletteOptions={paletteList}
          activePalette={currentPalette}
          onEditRow={handleEditRow}
          onDeleteRow={handleDeleteRow}
          onUpdateColis={handleUpdateColis}
          onAssignPalette={handleAssignPalette}
        />

        {/* Derniers Scans */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-100 bg-slate-50">
            <h3 className="font-semibold text-slate-700">Derniers Scans</h3>
          </div>
          <div className="overflow-auto flex-1 p-0 custom-scrollbar">
            {scannedItems.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm">Aucun article scanné.</div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {scannedItems.slice(0, 10).map((item) => (
                  <li key={item.id} className="p-3 hover:bg-slate-50 flex justify-between items-center text-sm">
                    <div className="min-w-0">
                      <span className="font-medium text-slate-800">{item.cableCode}</span>
                      <span className="mx-2 text-slate-300">|</span>
                      <span className="text-slate-500">Cmd: {item.orderNumber}</span>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className="text-xs px-2 py-1 bg-indigo-50 text-indigo-700 rounded-md font-medium">x{item.quantity}</span>
                      <span className="text-xs text-slate-400">{new Date(item.timestamp).toLocaleTimeString()}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </main>

      {/* Zone d'impression palette — format « Liste de colisage » joint */}
      {printPalette && (() => {
        const groups = colisGroupsForPalette(printPalette);
        const totColis = groups.reduce((a, g) => a + g.nbColis, 0);
        const totQty = groups.reduce((a, g) => a + g.totalQty, 0);
        const totPoids = groups.reduce((a, g) => {
          const article = getArticleByCode(articles, g.cableCode);
          return a + (article ? article.weight * g.totalQty : 0);
        }, 0);
        const destinataire = clients.find(c => c.name === activeSession?.client);
        const expediteur = expediteurs.find(exp => exp.id === (activeSession?.expediteurId || selectedExpediteurId)) || expediteurs[0];
        const sender = expediteur
          ? [expediteur.name, expediteur.address, expediteur.city, expediteur.phone ? `TEL: ${expediteur.phone}` : ''].filter(Boolean).join(' — ')
          : '—';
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
                      <span className="font-medium">{activeSession?.invoiceNumber || '—'}</span>
                      <div className="mt-2">
                        <span className="font-bold uppercase">DESTINATAIRE/DESTINATARIO</span>
                        <div className="mt-1">
                          <p className="font-semibold">{activeSession?.client || '—'}</p>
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
                        <p className="mt-0.5 font-medium">{printPrepareBy || '…'}</p>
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
                      <span className="block font-bold text-xs uppercase">N° di colli</span>
                      <span className="block text-xs">Nombre de Colis</span>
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
                  {groups.map(g => {
                    const article = getArticleByCode(articles, g.cableCode);
                    const poids = article ? article.weight * g.totalQty : null;
                    return (
                      <tr key={`${g.cableCode}-${g.orderNumber}-${g.qtyPerColis}`}>
                        <td className={`${th} font-mono font-semibold`}>{g.cableCode}</td>
                        <td className={`${th} text-center`}>{g.nbColis}</td>
                        <td className={`${th} text-center`}>{g.qtyPerColis}</td>
                        <td className={`${th} text-center font-semibold`}>{g.totalQty}</td>
                        <td className={`${th} text-center`}>{g.orderNumber}</td>
                        <td className={`${th} text-right`}>{poids === null ? '—' : poids.toLocaleString('fr-FR', { minimumFractionDigits: 3 })}</td>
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
    </div>
  );
}

export default App;

