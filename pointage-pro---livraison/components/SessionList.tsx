import React, { useState, useMemo, useEffect } from 'react';
import { ChevronRight, Activity, CheckCircle2, FileText, CalendarDays, Building2, Package, Plus, Pencil, Trash2, Lock, Unlock, Search, ListPlus, AlertTriangle, Boxes, ArrowLeft } from 'lucide-react';
import { DeliverySession, SessionStatus, Client, Expediteur, ColisGroupLine } from '../types';
import { getSessionStatus, SESSION_STATUS_META } from '../services/deliverySessions';
import { computeColisGroups } from '../services/colis';
import { getCompanyName } from '../services/settings';
import { SessionFormWindow, SessionFormData } from './SessionFormWindow';
import { DownloadInvoiceTemplate } from './DownloadInvoiceTemplate';
import { useAlertDialog } from './AlertDialog';

interface SessionListProps {
  sessions: DeliverySession[];
  onOpenSession: (session: DeliverySession) => void;
  onOpenArticles?: () => void;
  onOpenClients?: () => void;
  onOpenExpediteurs?: () => void;
  onOpenSyncModal?: () => void;
  onOpenSettings?: () => void;
  onLogout?: () => void;
  currentUser?: { displayName?: string; role?: string } | null;
  serverUrl?: string;
  articleCount?: number;
  clientCount?: number;
  expediteurCount?: number;
  clients?: Client[];
  expediteurs?: Expediteur[];
  canEditSession?: boolean;
  canDeleteSession?: boolean;
  onAddSession?: (data: SessionFormData) => void;
  onUpdateSession?: (id: string, data: SessionFormData) => void;
  onDeleteSession?: (id: string) => void;
  onCloseSession?: (id: string) => void;
  onReopenSession?: (id: string) => void;
  onMenuReturn?: () => void;
  formSignal?: number;
}

type AnomalyKey = 'OK' | 'MISSING' | 'PARTIAL' | 'EXTRA';
type SessionGrouping = 'NONE' | 'STATUS' | 'PALETTE';

interface SavedSessionsFilter {
  name: string;
  statuses: string[];
  grouping: SessionGrouping;
}

const SAVED_KEY = 'pointagepro_saved_sessions_filters';

const loadSavedFilters = (): SavedSessionsFilter[] => {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as SavedSessionsFilter[];
      if (Array.isArray(arr)) return arr;
    }
  } catch {
    /* ignore */
  }
  return [];
};

const ANOMALY_OPTIONS: { key: AnomalyKey; label: string; chip: string }[] = [
  { key: 'OK', label: 'OK', chip: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  { key: 'MISSING', label: 'Manquant', chip: 'bg-rose-100 text-rose-700 border-rose-200' },
  { key: 'PARTIAL', label: 'Partiel', chip: 'bg-amber-100 text-amber-700 border-amber-200' },
  { key: 'EXTRA', label: 'Surplus', chip: 'bg-purple-100 text-purple-700 border-purple-200' },
];

const GROUPING_OPTIONS: { key: SessionGrouping; label: string }[] = [
  { key: 'NONE', label: 'Sans regroupement' },
  { key: 'STATUS', label: 'Par statut' },
  { key: 'PALETTE', label: 'Par palette' },
];

const formatDate = (d: string): string => {
  const date = new Date(d);
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

// Analyse agrégée d'une session : anomalies présentes, palettes utilisées, nb de colis
const sessionAnalysis = (session: DeliverySession) => {
  const qtyByKey = new Map<string, number>();
  (session.scannedItems || []).forEach(s => {
    const key = `${s.cableCode}-${s.orderNumber}`;
    qtyByKey.set(key, (qtyByKey.get(key) || 0) + s.quantity);
  });
  const colisMap = session.colis || {};
  Object.entries(colisMap).forEach(([key, lines]: [string, ColisGroupLine[]]) => {
    qtyByKey.set(key, lines.reduce((a, l) => a + l.nbColis * l.qtyPerColis, 0));
  });

  const statuses = new Set<AnomalyKey>();
  (session.invoiceItems || []).forEach(inv => {
    const key = `${inv.cableCode}-${inv.orderNumber}`;
    const scanned = qtyByKey.get(key) || 0;
    const status: AnomalyKey =
      scanned === inv.expectedQuantity ? 'OK'
        : scanned > inv.expectedQuantity ? 'EXTRA'
          : scanned === 0 ? 'MISSING'
            : 'PARTIAL';
    statuses.add(status);
  });
  qtyByKey.forEach((qty, key) => {
    if (qty <= 0) return;
    const idx = key.lastIndexOf('-');
    const cableCode = key.slice(0, idx);
    const orderNumber = key.slice(idx + 1);
    const known = (session.invoiceItems || []).some(i => i.cableCode === cableCode && i.orderNumber === orderNumber);
    if (!known) statuses.add('EXTRA');
  });

  const palettes = new Set<string>();
  (session.scannedItems || []).forEach(s => { if (s.paletteId) palettes.add(s.paletteId); });
  Object.values(colisMap).forEach(lines => lines.forEach(l => { if (l.palette) palettes.add(l.palette); }));
  if (session.paletteId) palettes.add(session.paletteId);

  const colisByRow: Record<string, ColisGroupLine[]> = {};
  computeColisGroups(session.scannedItems || []).forEach(g => {
    const key = `${g.cableCode}-${g.orderNumber}`;
    if (!colisByRow[key]) colisByRow[key] = [];
    colisByRow[key].push({ qtyPerColis: g.qtyPerColis, nbColis: g.nbColis });
  });
  const keys = new Set([...Object.keys(colisMap), ...Object.keys(colisByRow)]);
  let totalColis = 0;
  keys.forEach(k => {
    (colisMap[k] ?? colisByRow[k] ?? []).forEach(l => { totalColis += l.nbColis; });
  });

  return { statuses, palettes, totalColis };
};

// Nombre de palettes aligné avec le formulaire de modification (paletteCount défini,
// sinon repli sur le nombre de palettes réellement utilisées)
const getPaletteCount = (session: DeliverySession): number =>
  session.paletteCount || Math.max(1, new Set((session.scannedItems || []).map(s => s.paletteId).filter(Boolean)).size);

const StatusBadge: React.FC<{ status: SessionStatus }> = ({ status }) => {
  const cls =
    status === 'TERMINEE' ? 'pp-status-termine' : status === 'EN_COURS' ? 'pp-status-cours' : 'pp-status-attente';
  const label = status === 'TERMINEE' ? 'TERMINÉE' : status === 'EN_COURS' ? 'EN COURS' : 'EN ATTENTE';
  return <span className={cls}>• {label}</span>;
};

export const SessionList: React.FC<SessionListProps> = ({
  sessions, onOpenSession, onOpenArticles, onOpenClients, onOpenExpediteurs, onOpenSyncModal,
  onOpenSettings, onLogout, currentUser,
  serverUrl = '',
  articleCount = 0, clientCount = 0, expediteurCount = 0,
  clients = [], expediteurs = [],
  canEditSession = true, canDeleteSession = true,
  onAddSession, onUpdateSession, onDeleteSession, onCloseSession, onReopenSession,
  onMenuReturn,
  formSignal = 0,
}) => {
  const { showAlert } = useAlertDialog();
  const [showForm, setShowForm] = useState(false);
  const [editingSession, setEditingSession] = useState<DeliverySession | null>(null);
  const [statusFilter, setStatusFilter] = useState<Set<AnomalyKey>>(new Set());
  const [search, setSearch] = useState('');
  const [grouping, setGrouping] = useState<SessionGrouping>('NONE');
  const [savedFilters, setSavedFilters] = useState<SavedSessionsFilter[]>(loadSavedFilters);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(30); // Pagination: afficher 30 premières sessions

  const effectiveSessions = selectedIds.size > 0 ? sessions.filter(s => selectedIds.has(s.id)) : sessions;

  // Pagination: limiter le nombre de sessions affichées
  const displayedSessions = effectiveSessions.slice(0, visibleCount);
  const hasMoreSessions = effectiveSessions.length > visibleCount;
  const remainingSessions = effectiveSessions.length - visibleCount;

  // Analyses must be declared before stats (stats references analyses)
  const analyses = useMemo(() => {
    const map = new Map<string, ReturnType<typeof sessionAnalysis>>();
    displayedSessions.forEach(s => map.set(s.id, sessionAnalysis(s)));
    return map;
  }, [displayedSessions]);

  const stats = {
    total: effectiveSessions.length,
    attente: effectiveSessions.filter(s => getSessionStatus(s) === 'EN_ATTENTE').length,
    cours: effectiveSessions.filter(s => getSessionStatus(s) === 'EN_COURS').length,
    terminee: effectiveSessions.filter(s => getSessionStatus(s) === 'TERMINEE').length,
    bloquees: effectiveSessions.filter(s => {
      if (!s.closed) return false;
      const a = analyses.get(s.id);
      if (!a) return false;
      return a.statuses.has('MISSING') || a.statuses.has('PARTIAL') || a.statuses.has('EXTRA');
    }).length,
  };

  // Agrégats de rapprochement pour le Donut et les cartes de supervision
  const agg = useMemo(() => {
    let totalLines = 0, ok = 0, missing = 0, partial = 0, extra = 0, totalColis = 0, palettes = 0;
    effectiveSessions.forEach(s => {
      const a = analyses.get(s.id);
      if (a) {
        totalColis += a.totalColis;
        palettes += a.palettes.size;
      }
      (s.invoiceItems || []).forEach(inv => {
        const scanned = (s.scannedItems || []).reduce(
          (sum, x) => (x.cableCode === inv.cableCode && x.orderNumber === inv.orderNumber ? sum + x.quantity : sum),
          0,
        );
        totalLines++;
        if (scanned === inv.expectedQuantity) ok++;
        else if (scanned === 0) missing++;
        else if (scanned > inv.expectedQuantity) extra++;
        else partial++;
      });
    });
    const rate = totalLines > 0 ? Math.round((ok / totalLines) * 1000) / 10 : 100;
    const anomalies = missing + partial + extra;
    return { totalLines, ok, missing, partial, extra, totalColis, palettes, rate, anomalies };
  }, [effectiveSessions, analyses]);

  const q = search.trim().toLowerCase();
  const fromDate = dateFrom ? new Date(dateFrom + 'T00:00:00') : null;
  const toDate = dateTo ? new Date(dateTo + 'T23:59:59') : null;
  const filtered = useMemo(() => displayedSessions.filter(s => {
    if (statusFilter.size > 0) {
      const statuses = analyses.get(s.id)?.statuses || new Set<AnomalyKey>();
      let matched = false;
      statusFilter.forEach(st => { if (statuses.has(st)) matched = true; });
      if (!matched) return false;
    }
    if (q) {
      const hay = [
        s.client,
        s.invoiceNumber || '',
        s.prepareBy || '',
        ...(s.invoiceItems || []).map(i => i.cableCode),
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (fromDate || toDate) {
      const d = new Date(s.date);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
    }
    return true;
  }), [displayedSessions, statusFilter, search, q, analyses, fromDate, toDate]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected = filtered.length > 0 && filtered.every(s => selectedIds.has(s.id));
  const toggleSelectAll = () => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (allFilteredSelected) filtered.forEach(s => next.delete(s.id));
      else filtered.forEach(s => next.add(s.id));
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const groupKey = (s: DeliverySession): string => {
    if (grouping === 'STATUS') return getSessionStatus(s);
    if (grouping === 'PALETTE') {
      const pal = Array.from(analyses.get(s.id)?.palettes || []);
      return pal.length > 0 ? pal.join(', ') : 'Sans palette';
    }
    return '';
  };

  const groupedRows = useMemo(() => {
    if (grouping === 'NONE') return [{ label: null as string | null, rows: filtered }];
    const map = new Map<string, DeliverySession[]>();
    filtered.forEach(s => {
      const key = groupKey(s);
      const label = grouping === 'STATUS' ? (SESSION_STATUS_META[key as SessionStatus]?.label || key) : key;
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(s);
    });
    return Array.from(map.entries()).map(([label, rows]) => ({ label, rows }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, grouping, analyses]);

  const toggleStatus = (key: AnomalyKey) => {
    setStatusFilter(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSaveFilter = () => {
    const name = window.prompt('Nom du filtre de sessions à enregistrer:', `Filtre ${savedFilters.length + 1}`);
    if (!name || !name.trim()) return;
    const next = [...savedFilters, { name: name.trim(), statuses: Array.from(statusFilter), grouping }];
    setSavedFilters(next);
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const applySavedFilter = (name: string) => {
    const found = savedFilters.find(f => f.name === name);
    if (found) {
      setStatusFilter(new Set(found.statuses as AnomalyKey[]));
      setGrouping(found.grouping);
    }
  };

  const openNewSession = () => {
    setEditingSession(null);
    setShowForm(true);
  };

  useEffect(() => {
    if (formSignal > 0) openNewSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formSignal]);

  const openEditSession = (session: DeliverySession) => {
    setEditingSession(session);
    setShowForm(true);
  };

  const handleDelete = (session: DeliverySession) => {
    showAlert(
      `Supprimer la session de livraison de ${session.client} (${session.date}) ?`,
      {
        type: 'warning',
        actions: [
          { label: 'Annuler', style: 'secondary', action: () => {} },
          { label: 'Supprimer', style: 'primary', action: () => onDeleteSession?.(session.id) },
        ],
      }
    );
  };

  const handleClose = (session: DeliverySession) => {
    showAlert(
      `Clôturer la session de livraison de ${session.client} (${session.date}) ?`,
      {
        type: 'warning',
        actions: [
          { label: 'Annuler', style: 'secondary', action: () => {} },
          { label: 'Clôturer', style: 'primary', action: () => onCloseSession?.(session.id) },
        ],
      }
    );
  };

  const handleFormSave = (data: SessionFormData) => {
    if (editingSession) {
      onUpdateSession?.(editingSession.id, data);
    } else {
      onAddSession?.(data);
    }
    setShowForm(false);
    setEditingSession(null);
  };

  const closedBadge = 'bg-emerald-100 text-emerald-700';

  const renderStatus = (session: DeliverySession) => {
    if (session.closed) {
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${closedBadge}`}>
          <Lock size={13} /> Clôturée
        </span>
      );
    }
    return <StatusBadge status={getSessionStatus(session)} />;
  };

  const renderActions = (session: DeliverySession) => {
    if (session.closed) {
      return (
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); onReopenSession?.(session.id); }}
            className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors"
            title="Rouvrir la session (permet de modifier / supprimer)"
          >
            <Unlock size={17} />
          </button>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-center gap-1">
        {canEditSession && (
          <button
            onClick={(e) => { e.stopPropagation(); openEditSession(session); }}
            className="p-2 rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors"
            title="Modifier la session"
          >
            <Pencil size={17} />
          </button>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); handleClose(session); }}
          className="p-2 rounded-lg text-amber-600 hover:bg-amber-50 transition-colors"
          title="Clôturer la session"
        >
          <Lock size={17} />
        </button>
        {canDeleteSession && (
          <button
            onClick={(e) => { e.stopPropagation(); handleDelete(session); }}
            className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors"
            title="Supprimer la session"
          >
            <Trash2 size={17} />
          </button>
        )}
      </div>
    );
  };

  const companyName = getCompanyName();
  const roleLabel = currentUser?.role === 'admin' ? 'Administrateur' : currentUser?.role === 'user' ? 'Utilisateur' : '';

  return (
    <div className="space-y-6">
      {onMenuReturn && (
        <button
          onClick={onMenuReturn}
          className="md:hidden fixed top-[calc(env(safe-area-inset-top)+0.5rem)] left-3 z-10 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/90 backdrop-blur border border-slate-200 shadow text-slate-700 font-semibold text-sm active:scale-95 transition-all"
          aria-label="Retour au menu"
        >
          <ArrowLeft size={18} /> Retour
        </button>
      )}
      <main className="w-full p-0 md:p-0 space-y-6 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        {/* Cartes de supervision — Sessions KPI */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* Sessions Clôturées */}
          <div className="flex items-center gap-4 bg-white rounded-2xl shadow-sm border border-slate-200 p-5 min-h-[120px]">
            <div className="p-3 rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 size={22} />
            </div>
            <div className="min-w-0">
              <p className="text-3xl font-extrabold text-slate-900 leading-none">{stats.terminee}</p>
              <p className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold mt-1">Sessions Clôturées</p>
            </div>
            <span className="ml-auto text-[10px] font-semibold px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 whitespace-nowrap">Terminé</span>
          </div>

          {/* Sessions En cours */}
          <div className="flex items-center gap-4 bg-white rounded-2xl shadow-sm border border-slate-200 p-5 min-h-[120px]">
            <div className="p-3 rounded-full bg-amber-50 text-amber-600">
              <Activity size={22} />
            </div>
            <div className="min-w-0">
              <p className="text-3xl font-extrabold text-slate-900 leading-none">{stats.cours}</p>
              <p className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold mt-1">Sessions En cours</p>
            </div>
            <span className="ml-auto text-[10px] font-semibold px-2 py-1 rounded-full bg-amber-100 text-amber-700 whitespace-nowrap">Actif</span>
          </div>

          {/* Sessions Bloquées */}
          <div className="flex items-center gap-4 bg-white rounded-2xl shadow-sm border border-slate-200 p-5 min-h-[120px]">
            <div className="p-3 rounded-full bg-rose-50 text-rose-600">
              <AlertTriangle size={22} />
            </div>
            <div className="min-w-0">
              <p className="text-3xl font-extrabold text-rose-600 leading-none">{stats.bloquees}</p>
              <p className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold mt-1">Sessions Bloquées</p>
            </div>
            <span className="ml-auto text-[10px] font-semibold px-2 py-1 rounded-full bg-rose-100 text-rose-700 whitespace-nowrap">Alertes</span>
          </div>
        </div>

        {/* Supervision : tableau sessions (desktop only) */}
        <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-blue-100 pp-table-header space-y-3">
            <div className="flex justify-between items-center flex-wrap gap-2">
              <h3 className="font-semibold text-slate-800">Liste des sessions de livraison</h3>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-blue-100 text-blue-700">
                  {filtered.length} / {effectiveSessions.length} Lignes
                </span>
              </div>
            </div>

            {/* Recherche + filtre date */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher client, facture, article…"
                  className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-200 min-h-[44px]"
                />
              </div>
              <div className="relative">
                <CalendarDays size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-200 min-h-[44px]"
                  title="Date de début"
                />
              </div>
              <div className="relative">
                <CalendarDays size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-200 min-h-[44px]"
                  title="Date de fin"
                />
              </div>
            </div>
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-3 text-xs flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-600 text-white font-semibold">
                  {selectedIds.size} sélectionnée{selectedIds.size > 1 ? 's' : ''}
                </span>
                <button
                  onClick={clearSelection}
                  className="px-2.5 py-1 rounded-lg text-rose-600 hover:bg-rose-50 font-medium"
                >
                  Tout effacer
                </button>
                <span className="text-slate-400">Le tableau de bord est filtré sur la sélection.</span>
              </div>
            )}
          </div>

          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-600 uppercase pp-table-header sticky top-0 z-10">
                <tr>
                  <th className="px-3 w-10">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      title="Tout sélectionner / désélectionner"
                    />
                  </th>
                  <th className="px-6 py-3 font-semibold">Date</th>
                  <th className="px-6 py-3 font-semibold">Client</th>
                  <th className="px-6 py-3 font-semibold">Facture N°</th>
                  <th className="px-6 py-3 text-center font-semibold">Nb Colis</th>
                  <th className="px-6 py-3 text-center font-semibold">Nb Palettes</th>
                  <th className="px-6 py-3 font-semibold">État</th>
                  <th className="px-6 py-3 text-center font-semibold">Actions</th>
                  <th className="px-6 py-3 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
              <td colSpan={9} className="px-6 py-12 text-center text-slate-400">
                Aucune session pour ce filtre.
              </td>
                  </tr>
                ) : (
                  groupedRows.map(group => (
                    <React.Fragment key={group.label ?? 'all'}>
                      {group.label && (
                        <tr className="bg-indigo-50/60">
                          <td colSpan={9} className="px-6 py-2 text-xs">
                            <span className="font-bold uppercase tracking-wide text-indigo-700">
                              {group.label} — {group.rows.length} session{group.rows.length > 1 ? 's' : ''}
                            </span>
                          </td>
                        </tr>
                      )}
                      {group.rows.map(session => {
                        const status = getSessionStatus(session);
                        const a = analyses.get(session.id);
                        const palettes = Array.from(a?.palettes || []);
                        return (
                          <tr
                            key={session.id}
                            onClick={() => onOpenSession(session)}
                            className="cursor-pointer hover:bg-indigo-50/60 transition-colors"
                          >
                            <td className="px-3" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={selectedIds.has(session.id)}
                                onChange={() => toggleSelect(session.id)}
                                title="Sélectionner cette session"
                              />
                            </td>
                            <td className="px-6 py-4 text-slate-600 whitespace-nowrap">
                              <span className="inline-flex items-center gap-2">
                                <CalendarDays size={14} className="text-slate-400" />
                                {formatDate(session.date)}
                              </span>
                            </td>
                            <td className="px-6 py-4 font-medium text-slate-900">
                              <span className="inline-flex items-center gap-2">
                                <Building2 size={14} className="text-slate-400" />
                                {session.client}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-slate-600">
                              {session.invoiceNumber ? (
                                <span className="inline-flex items-center gap-2 font-mono">
                                  <FileText size={14} className="text-slate-400" />
                                  {session.invoiceNumber}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                            <td className="px-6 py-4 text-center">
                              {(a?.totalColis || 0) > 0 ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">
                                  {a?.totalColis}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                            <td className="px-6 py-4 text-center">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                                {getPaletteCount(session)}
                              </span>
                            </td>
                            <td className="px-6 py-4">{renderStatus(session)}</td>
                            <td className="px-6 py-4">{renderActions(session)}</td>
                            <td className="px-6 py-4 text-right">
                              <ChevronRight size={18} className="text-slate-300 ml-auto" />
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile cards — cards view replaces table on mobile */}
        <div className="md:hidden space-y-3 px-1">
          <div className="flex items-center justify-between px-1">
            <h3 className="font-semibold text-slate-800">Liste des sessions</h3>
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
              {filtered.length} / {sessions.length} Sessions
            </span>
          </div>
          {filtered.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-slate-200">
              <p className="text-slate-400 text-sm">Aucune session pour ce filtre.</p>
            </div>
          ) : (
            filtered.map(session => {
              const a = analyses.get(session.id);
              const palettes = Array.from(a?.palettes || []);
              return (
                <div
                  key={session.id}
                  onClick={() => onOpenSession(session)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenSession(session); } }}
                  className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden cursor-pointer active:bg-indigo-50/60 transition-colors"
                >
                  {/* Header: Client name + status badge */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(session.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleSelect(session.id)}
                        title="Sélectionner cette session"
                        className="flex-shrink-0"
                      />
                      <span className="font-semibold text-slate-900 truncate">{session.client}</span>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      {renderStatus(session)}
                    </div>
                  </div>
                  {/* Key info: 2-column grid */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 px-4 py-3 text-sm">
                    <div className="flex items-center gap-2 text-slate-600">
                      <CalendarDays size={14} className="text-slate-400 flex-shrink-0" />
                      <span>{formatDate(session.date)}</span>
                    </div>
                    <div className="flex items-center justify-start sm:justify-end gap-2 text-slate-600">
                      {session.invoiceNumber ? (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <FileText size={14} className="text-slate-400" /> {session.invoiceNumber}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <Boxes size={14} className="text-slate-400 flex-shrink-0" />
                      <span>{(a?.totalColis || 0)} colis</span>
                    </div>
                    <div className="flex items-center justify-start sm:justify-end gap-2 text-slate-600">
                      <Package size={14} className="text-slate-400 flex-shrink-0" />
                      <span>{getPaletteCount(session)} palette{getPaletteCount(session) > 1 ? 's' : ''}</span>
                    </div>
                  </div>
                  {/* Action button: full width, min 44px height */}
                  <div
                    className="px-4 py-2 border-t border-slate-100 bg-slate-50/50"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => onOpenSession(session)}
                      className="w-full min-h-[44px] flex items-center justify-center gap-2 text-sm font-medium text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      title="Ouvrir la session"
                    >
                      <ChevronRight size={18} /> Ouvrir
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Load more button - Pagination native */}
        {hasMoreSessions && (
          <div className="text-center py-4">
            <button
              onClick={() => setVisibleCount(prev => prev + 30)}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 mx-auto"
              title="Charger 30 sessions supplémentaires"
            >
              <ListPlus size={16} />
              Charger {Math.min(30, remainingSessions)} sessions supplémentaires
              <span className="px-2 py-0.5 bg-white/20 rounded text-xs">{remainingSessions} restantes</span>
            </button>
          </div>
        )}

      </main>

      {showForm && (
        <SessionFormWindow
          clients={clients}
          expediteurs={expediteurs}
          initial={editingSession || undefined}
          onSave={handleFormSave}
          onClose={() => { setShowForm(false); setEditingSession(null); }}
        />
      )}
    </div>
  );
};
