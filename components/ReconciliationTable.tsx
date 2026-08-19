import React, { useState, Fragment, useMemo, useEffect } from 'react';
import { ReconciliationStatus, Article, ColisGroupLine, ScannedItem } from '../types';
import { CheckCircle, AlertCircle, XCircle, Clock, Pencil, Trash2, Check, X, Save, ChevronDown, Boxes, Plus, ArrowUp, ArrowDown, ArrowUpDown, FileDown, Lock, Search } from 'lucide-react';
import { getArticleByCode } from '../services/articles';
import * as XLSX from 'xlsx';

interface Props {
  data: ReconciliationStatus[];
  articles: Article[];
  colisMap: Record<string, ColisGroupLine[]>;
  colisByRow: Record<string, ColisGroupLine[]>;
  scannedItems?: ScannedItem[];
  locked?: boolean;
  paletteOptions?: string[];
  activePalette?: string;
  onEditRow?: (row: ReconciliationStatus, newQuantity: number) => void;
  onDeleteRow?: (row: ReconciliationStatus) => void;
  onUpdateColis?: (key: string, lines: ColisGroupLine[]) => void;
  onAssignPalette?: (key: string, qtyPerColis: number, palette: string) => void;
}

type StatusFilter = 'ALL' | 'MATCH' | 'MISSING' | 'PARTIAL' | 'EXTRA';
type Grouping = 'NONE' | 'STATUS' | 'CATEGORY' | 'ARTICLE' | 'PALETTE';
type SortKey = 'status' | 'code' | 'order' | 'palette' | 'nbColis' | 'scanned' | 'expected' | 'diff';
type SortDir = 'asc' | 'desc';

interface SavedFilter {
  name: string;
  statuses: string[];
  grouping: Grouping;
}

const SAVED_KEY = 'pointagepro_savedfilters';

const loadSavedFilters = (): SavedFilter[] => {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as (SavedFilter & { filter?: StatusFilter })[];
      if (Array.isArray(arr)) {
        return arr.map(f => ({
          name: f.name,
          statuses: Array.isArray(f.statuses) ? f.statuses : (f.filter && f.filter !== 'ALL' ? [f.filter] : []),
          grouping: f.grouping,
        }));
      }
    }
  } catch {
    /* ignore */
  }
  return [];
};

const STATUS_OPTIONS: { key: StatusFilter; label: string }[] = [
  { key: 'MATCH', label: 'OK' },
  { key: 'MISSING', label: 'Manquant' },
  { key: 'PARTIAL', label: 'Partiel' },
  { key: 'EXTRA', label: 'Surplus' },
];

const GROUPING_OPTIONS: { key: Grouping; label: string }[] = [
  { key: 'NONE', label: 'Sans regroupement' },
  { key: 'STATUS', label: 'Par statut' },
  { key: 'CATEGORY', label: 'Par catégorie' },
  { key: 'ARTICLE', label: 'Par article' },
  { key: 'PALETTE', label: 'Par palette' },
];

const STATUS_LABEL: Record<string, string> = { MATCH: 'OK', MISSING: 'Manquant', PARTIAL: 'Partiel', EXTRA: 'Surplus' };
const STATUS_RANK: Record<string, number> = { MATCH: 0, PARTIAL: 1, MISSING: 2, EXTRA: 3 };

const rowKey = (row: ReconciliationStatus): string => `${row.item.cableCode}-${row.item.orderNumber}`;
const scanKey = (s: ScannedItem): string => `${s.cableCode}-${s.orderNumber}`;

interface ColisEditorProps {
  lines: ColisGroupLine[];
  palettes: string[];
  locked?: boolean;
  onSave: (lines: ColisGroupLine[]) => void;
  onClose: () => void;
}

const ColisEditor: React.FC<ColisEditorProps> = ({ lines, palettes, locked = false, onSave, onClose }) => {
  const [draft, setDraft] = useState<ColisGroupLine[]>(
    lines.length > 0 ? lines.map(l => ({ ...l, palette: l.palette || '' })) : [{ qtyPerColis: 1, nbColis: 1, palette: '' }]
  );

  const update = (idx: number, patch: Partial<ColisGroupLine>) => {
    setDraft(prev => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const add = () => {
    setDraft(prev => [...prev, { qtyPerColis: 1, nbColis: 1, palette: '' }]);
  };

  const remove = (idx: number) => {
    setDraft(prev => prev.filter((_, i) => i !== idx));
  };

  const save = () => {
    const cleaned = draft
      .map(l => ({
        qtyPerColis: parseInt(String(l.qtyPerColis)) || 0,
        nbColis: parseInt(String(l.nbColis)) || 0,
        palette: (l.palette || '').trim(),
      }))
      .filter(l => l.qtyPerColis > 0 && l.nbColis > 0);
    onSave(cleaned);
    onClose();
  };

  const paletteOptionsAll = Array.from(new Set([...palettes, ...draft.map(l => (l.palette || '').trim()).filter(Boolean)]));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 md:p-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85dvh] flex flex-col">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Boxes size={18} className="text-indigo-600" /> Modifier les colis
            {locked && (
              <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-slate-200 text-slate-600">
                Lecture seule
              </span>
            )}
          </h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 md:p-5 space-y-3 overflow-auto flex-1">
          <div className="grid grid-cols-[90px_1fr_1.4fr] sm:grid-cols-[110px_1fr_1.4fr] gap-3 text-xs font-medium text-slate-500 uppercase px-1">
            <span>Qté / colis</span>
            <span>Nb colis</span>
            <span>N° palette</span>
          </div>
          {draft.map((l, idx) => (
            <div key={idx} className="grid grid-cols-[90px_1fr_1.4fr] sm:grid-cols-[110px_1fr_1.4fr] gap-3 items-center">
              <input
                type="number"
                min={0}
                value={l.qtyPerColis}
                onChange={(e) => update(idx, { qtyPerColis: parseInt(e.target.value) || 0 })}
                disabled={locked}
                className="w-full min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-right focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none disabled:bg-slate-100 disabled:text-slate-500"
              />
              <input
                type="number"
                min={0}
                value={l.nbColis}
                onChange={(e) => update(idx, { nbColis: parseInt(e.target.value) || 0 })}
                disabled={locked}
                className="w-full min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-right focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none disabled:bg-slate-100 disabled:text-slate-500"
              />
              <div className="flex items-center gap-2 min-w-0">
                <select
                  value={l.palette || ''}
                  onChange={(e) => update(idx, { palette: e.target.value })}
                  disabled={locked}
                  className="flex-1 min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none disabled:bg-slate-100 disabled:text-slate-500 cursor-pointer"
                >
                  <option value="">—</option>
                  {paletteOptionsAll.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <button onClick={() => remove(idx)} disabled={locked} className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center" title="Supprimer cette ligne">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
          <p className="text-xs text-slate-400 px-1">Sélectionnez « — » (vide) pour ne pas modifier l'emplacement des étiquettes.</p>
          {!locked && (
            <button
              onClick={add}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 border-2 border-dashed border-slate-300 rounded-lg text-sm font-medium text-slate-500 hover:border-indigo-400 hover:text-indigo-600 transition-colors min-h-[44px]"
            >
              <Plus size={16} /> Ajouter une ligne
            </button>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 font-medium text-sm transition-colors min-h-[44px]">
            {locked ? 'Fermer' : 'Annuler'}
          </button>
          {!locked && (
            <button onClick={save} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium text-sm flex items-center gap-1.5 transition-colors min-h-[44px]">
              <Check size={16} /> Valider
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const ReconciliationTable: React.FC<Props> = ({ data, articles, colisMap, colisByRow, scannedItems = [], locked = false, paletteOptions, activePalette = '', onEditRow, onDeleteRow, onUpdateColis, onAssignPalette }) => {
  const [statusFilter, setStatusFilter] = useState<Set<string>>(new Set());
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [grouping, setGrouping] = useState<Grouping>('NONE');
  const [paletteFilter, setPaletteFilter] = useState<string>('ALL');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir } | null>(null);
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>(loadSavedFilters);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [editorKey, setEditorKey] = useState<string | null>(null);

  const allPalettes = useMemo(() => Array.from(new Set(scannedItems.map(s => s.paletteId).filter(Boolean))), [scannedItems]);

  const groupsFor = (key: string): ColisGroupLine[] => colisMap[key] ?? colisByRow[key] ?? [];
  const nbColisFor = (key: string): number => groupsFor(key).reduce((acc, g) => acc + g.nbColis, 0);
  const palettesFor = (key: string): string[] => {
    const set = new Set<string>();
    scannedItems.forEach(s => { if (scanKey(s) === key && s.paletteId) set.add(s.paletteId); });
    return Array.from(set);
  };
  const paletteForQty = (key: string, qty: number): string => {
    const matches = scannedItems.filter(s => scanKey(s) === key && s.quantity === qty && s.paletteId);
    const palettes = Array.from(new Set(matches.map(s => s.paletteId)));
    return palettes.length === 1 ? palettes[0] : '';
  };

  // Le filtre palette suit le champ « Numéro de Palette » de la session (« Tous » ⇒ aucun filtre)
  useEffect(() => {
    setPaletteFilter(activePalette && activePalette !== 'TOUTES' ? activePalette : 'ALL');
  }, [activePalette]);

  const toggleStatus = (status: string) => {
    setStatusFilter(prev => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  };

  const q = search.trim().toLowerCase();
  const filtered = useMemo(() => data.filter(d => {
    if (statusFilter.size > 0 && !statusFilter.has(d.status)) return false;
    if (paletteFilter !== 'ALL') {
      const key = rowKey(d);
      const hasScan = scannedItems.some(s => scanKey(s) === key && s.paletteId === paletteFilter);
      const hasColis = (colisMap[key] || []).some(l => l.palette === paletteFilter);
      if (!hasScan && !hasColis) return false;
    }
    if (q) {
      const article = getArticleByCode(articles, d.item.cableCode);
      const hay = [
        d.item.cableCode,
        d.item.orderNumber,
        article?.designation || '',
        article?.category || '',
        palettesFor(rowKey(d)).join(' '),
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }), [data, statusFilter, paletteFilter, scannedItems, colisMap, search, articles, q]);

  const getSortValue = (row: ReconciliationStatus, key: SortKey): number | string => {
    switch (key) {
      case 'status': return STATUS_RANK[row.status] ?? 9;
      case 'code': return row.item.cableCode;
      case 'order': {
        const n = parseInt(row.item.orderNumber, 10);
        return isNaN(n) ? row.item.orderNumber : n;
      }
      case 'palette': return palettesFor(rowKey(row)).join(', ');
      case 'nbColis': return nbColisFor(rowKey(row));
      case 'scanned': return row.scannedQuantity;
      case 'expected': return row.item.expectedQuantity;
      case 'diff': return row.diff;
    }
  };

  const compare = (a: number | string, b: number | string): number => {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  };

  const sortedFiltered = useMemo(() => {
    const rows = [...filtered];
    if (sort) {
      rows.sort((a, b) => {
        const cmp = compare(getSortValue(a, sort.key), getSortValue(b, sort.key));
        return sort.dir === 'asc' ? cmp : -cmp;
      });
    }
    return rows;
  }, [filtered, sort]);

  const getGroupKey = (row: ReconciliationStatus): string => {
    if (grouping === 'STATUS') return row.status;
    if (grouping === 'ARTICLE') return row.item.cableCode;
    if (grouping === 'PALETTE') {
      const p = palettesFor(rowKey(row));
      return p.length > 0 ? p.join(', ') : 'Sans palette';
    }
    if (grouping === 'CATEGORY') {
      const article = getArticleByCode(articles, row.item.cableCode);
      return article?.category || 'Sans catégorie';
    }
    return '';
  };

  const grouped = useMemoGrouping(sortedFiltered, grouping, getGroupKey);

  const rowWeight = (row: ReconciliationStatus): number | null => {
    const article = getArticleByCode(articles, row.item.cableCode);
    return article ? article.weight * row.scannedQuantity : null;
  };

  const totals = useMemo(() => sortedFiltered.reduce((acc, r) => {
    acc.colis += nbColisFor(rowKey(r));
    acc.scanned += r.scannedQuantity;
    acc.expected += r.item.expectedQuantity;
    acc.diff += r.diff;
    const w = rowWeight(r);
    acc.weight += w || 0;
    return acc;
  }, { colis: 0, scanned: 0, expected: 0, diff: 0, weight: 0 }), [sortedFiltered, colisMap, colisByRow, scannedItems, articles]);

  const toggleSort = (key: SortKey) => {
    setSort(prev => {
      if (!prev || prev.key !== key) return { key, dir: 'asc' };
      return prev.dir === 'asc' ? { key, dir: 'desc' } : null;
    });
  };

  const handleSaveFilter = () => {
    const name = window.prompt('Nom du filtre personnel à enregistrer:', `Filtre ${savedFilters.length + 1}`);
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
      setStatusFilter(new Set(found.statuses || []));
      setGrouping(found.grouping);
    }
  };

  const handleExport = () => {
    const header = ['Statut', 'Catégorie article', 'Code câble', 'N° Ordre', 'Palette numéro', 'Nb colis', 'Scanné', 'Attendu', 'Écart'];
    const rows = sortedFiltered.map(r => {
      const article = getArticleByCode(articles, r.item.cableCode);
      return [
        STATUS_LABEL[r.status] || r.status,
        article?.category || '',
        r.item.cableCode,
        r.item.orderNumber,
        palettesFor(rowKey(r)).join(', '),
        nbColisFor(rowKey(r)),
        r.scannedQuantity,
        r.item.expectedQuantity,
        r.diff,
      ];
    });
    const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
    ws['!cols'] = header.map((_, i) => ({ wch: i === 0 || i === 1 || i === 4 ? 16 : 12 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rapprochement');
    XLSX.writeFile(wb, `Rapprochement_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const startEdit = (e: React.MouseEvent, row: ReconciliationStatus) => {
    e.stopPropagation();
    if (locked) return;
    setEditingId(row.item.id);
    setEditValue(String(row.scannedQuantity));
  };

  const cancelEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(null);
    setEditValue('');
  };

  const confirmEdit = (e: React.MouseEvent, row: ReconciliationStatus) => {
    e.stopPropagation();
    const qty = parseInt(editValue, 10);
    if (!isNaN(qty) && qty >= 0 && onEditRow) {
      onEditRow(row, qty);
    }
    cancelEdit(e);
  };

  const handleDelete = (e: React.MouseEvent, row: ReconciliationStatus) => {
    e.stopPropagation();
    if (locked) return;
    if (!window.confirm(`Supprimer la ligne ${row.item.cableCode} (${row.item.orderNumber}) ?`)) return;
    onDeleteRow?.(row);
  };

  const toggleExpand = (key: string) => {
    setExpandedKey(prev => (prev === key ? null : key));
  };

  const renderStatusBadge = (status: string) => {
    if (status === 'MATCH') {
      return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800"><CheckCircle size={12} className="mr-1" /> OK</span>;
    }
    if (status === 'MISSING') {
      return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-100 text-rose-800"><XCircle size={12} className="mr-1" /> Manquant</span>;
    }
    if (status === 'PARTIAL') {
      return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800"><Clock size={12} className="mr-1" /> Partiel</span>;
    }
    return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800"><AlertCircle size={12} className="mr-1" /> Surplus</span>;
  };

  const renderSortIcon = (key: SortKey) => {
    if (sort?.key === key) {
      return sort.dir === 'asc' ? <ArrowUp size={12} className="text-indigo-600" /> : <ArrowDown size={12} className="text-indigo-600" />;
    }
    return <ArrowUpDown size={12} className="text-slate-300" />;
  };

  const Th: React.FC<{ label: string; k: SortKey; align?: 'left' | 'right' | 'center' }> = ({ label, k, align = 'left' }) => (
    <th className={`px-6 py-3 font-medium ${align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'}`}>
      <button
        onClick={() => toggleSort(k)}
        className="inline-flex items-center gap-1 hover:text-indigo-600 transition-colors uppercase tracking-wide"
        title={`Trier par ${label}`}
      >
        {label} {renderSortIcon(k)}
      </button>
    </th>
  );

  // Contenu du détail colisage — partagé entre la table desktop et les cartes mobiles
  const renderDetailContent = (row: ReconciliationStatus) => {
    const rkey = rowKey(row);
    const groups = groupsFor(rkey);
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Boxes size={16} className="text-indigo-600" />
            Détail colisage
          </h4>
          <button
            onClick={(e) => { e.stopPropagation(); setEditorKey(rkey); }}
            disabled={locked}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold transition-colors min-h-[44px]"
          >
            <Pencil size={13} /> Modifier les colis
          </button>
        </div>
        {groups.length === 0 ? (
          <p className="text-sm text-slate-400 mb-3">Aucun colis renseigné pour cette ligne. Cliquez sur « Modifier les colis ».</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full max-w-md text-sm mb-4">
              <thead>
                <tr className="text-xs text-slate-500 uppercase">
                  <th className="py-1.5 text-left font-medium">Qté par colis</th>
                  <th className="py-1.5 text-center font-medium">Nb colis</th>
                  <th className="py-1.5 text-right font-medium">Qté totale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groups.map((g, gi) => (
                  <tr key={gi}>
                    <td className="py-1.5 font-medium text-slate-800">{g.qtyPerColis}</td>
                    <td className="py-1.5 text-center font-medium text-slate-700">{g.nbColis}</td>
                    <td className="py-1.5 text-right font-semibold text-slate-800">{g.nbColis * g.qtyPerColis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  };

  const renderDetail = (row: ReconciliationStatus) => (
    <tr className="bg-slate-50/80">
      <td colSpan={9} className="px-6 py-4">
        {renderDetailContent(row)}
      </td>
    </tr>
  );

  const renderRow = (row: ReconciliationStatus, key: string) => {
    const isEditing = editingId === row.item.id;
    const rkey = rowKey(row);
    const nbColis = nbColisFor(rkey);
    const isExpanded = expandedKey === rkey;

    return (
      <Fragment key={key}>
        <tr
          onClick={() => setEditorKey(prev => (prev === rkey ? null : rkey))}
          className={`hover:bg-slate-50 transition-colors cursor-pointer ${isExpanded ? 'bg-indigo-50/40' : ''}`}
        >
          <td className="px-6 py-4">{renderStatusBadge(row.status)}</td>
          <td className="px-6 py-4 font-medium text-slate-900">{row.item.cableCode}</td>
          <td className="px-6 py-4 text-slate-600">{row.item.orderNumber}</td>
          <td className="px-6 py-4">
            {palettesFor(rkey).length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {palettesFor(rkey).map(p => (
                  <span key={p} className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-xs">{p}</span>
                ))}
              </div>
            ) : (
              <span className="text-slate-300">—</span>
            )}
          </td>
          <td className="px-6 py-4 text-center">
            {nbColis > 0 ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">
                <Boxes size={12} className="mr-1" /> {nbColis}
              </span>
            ) : (
              <span className="text-slate-300">—</span>
            )}
          </td>
          <td className="px-6 py-4 text-right">
            {isEditing ? (
              <input
                type="number"
                min={0}
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                className="w-24 px-2 py-1 border border-indigo-300 rounded-lg text-right text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-200"
                autoFocus
              />
            ) : (
              <span className="font-semibold text-slate-900">{row.scannedQuantity}</span>
            )}
          </td>
          <td className="px-6 py-4 text-right text-slate-600">{row.item.expectedQuantity}</td>
          <td className={`px-6 py-4 text-right font-bold ${row.diff < 0 ? 'text-rose-500' : row.diff > 0 ? 'text-emerald-500' : 'text-slate-300'}`}>
            {row.diff > 0 ? `+${row.diff}` : row.diff}
          </td>
          <td className="px-4 py-4">
            <div className="flex items-center justify-center gap-0.5">
              <button
                onClick={(e) => { e.stopPropagation(); toggleExpand(rkey); }}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg transition-colors ${isExpanded ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:bg-slate-100'}`}
                title={isExpanded ? 'Masquer le détail' : 'Afficher le détail colisage'}
              >
                <ChevronDown size={16} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
              </button>
              {isEditing ? (
                <>
                  <button onClick={(e) => confirmEdit(e, row)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors" title="Valider"><Check size={16} /></button>
                  <button onClick={(e) => cancelEdit(e)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 transition-colors" title="Annuler"><X size={16} /></button>
                </>
              ) : locked ? (
                <span className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-200" title="Session clôturée — modification verrouillée"><Lock size={16} /></span>
              ) : (
                <>
                  <button onClick={(e) => startEdit(e, row)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors" title="Modifier la quantité scannée"><Pencil size={16} /></button>
                  <button onClick={(e) => handleDelete(e, row)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 transition-colors" title="Supprimer la ligne"><Trash2 size={16} /></button>
                </>
              )}
            </div>
          </td>
        </tr>
        {isExpanded && renderDetail(row)}
      </Fragment>
    );
  };

  const renderGroup = (label: string, rows: ReconciliationStatus[]) => {
    const totalWeight = rows.reduce((acc, r) => acc + (rowWeight(r) ?? 0), 0);
    const gTotals = rows.reduce((acc, r) => {
      acc.colis += nbColisFor(rowKey(r));
      acc.scanned += r.scannedQuantity;
      acc.expected += r.item.expectedQuantity;
      acc.diff += r.diff;
      return acc;
    }, { colis: 0, scanned: 0, expected: 0, diff: 0 });
    return (
      <Fragment key={`group-${label}`}>
        <tr className="bg-indigo-50/60">
          <td colSpan={9} className="px-6 py-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold uppercase tracking-wide text-indigo-700">
                {label} — {rows.length} ligne{rows.length > 1 ? 's' : ''}
              </span>
              <span className="font-semibold text-indigo-600 tabular-nums">
                Colis: {gTotals.colis} · Scanné: {gTotals.scanned} · Attendu: {gTotals.expected} · Écart: {gTotals.diff > 0 ? `+${gTotals.diff}` : gTotals.diff} · Poids: {totalWeight.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg
              </span>
            </div>
          </td>
        </tr>
        {rows.map((row, idx) => renderRow(row, `${label}-${row.item.id}-${idx}`))}
      </Fragment>
    );
  };

  // ----- Vue mobile : cartes empilées -----
  const renderMobileRow = (row: ReconciliationStatus, key: string) => {
    const isEditing = editingId === row.item.id;
    const poids = rowWeight(row);
    const rkey = rowKey(row);
    const nbColis = nbColisFor(rkey);
    const isExpanded = expandedKey === rkey;
    const palettes = palettesFor(rkey);

    return (
      <div key={key} className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex flex-col gap-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              {renderStatusBadge(row.status)}
              <span className="font-mono font-semibold text-slate-900">{row.item.cableCode}</span>
            </div>
            <span className="text-xs text-slate-500">N° ordre : {row.item.orderNumber}</span>
          </div>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            {isEditing ? (
              <>
                <button onClick={(e) => confirmEdit(e, row)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors" title="Valider"><Check size={18} /></button>
                <button onClick={(e) => cancelEdit(e)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 transition-colors" title="Annuler"><X size={18} /></button>
              </>
            ) : (
              <>
                <button
                  onClick={() => toggleExpand(rkey)}
                  className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg transition-colors ${isExpanded ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:bg-slate-100'}`}
                  title={isExpanded ? 'Masquer le détail' : 'Afficher le détail colisage'}
                >
                  <ChevronDown size={18} className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                </button>
                {locked ? (
                  <span className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-200" title="Session clôturée — modification verrouillée"><Lock size={18} /></span>
                ) : (
                  <>
                    <button onClick={(e) => startEdit(e, row)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors" title="Modifier la quantité scannée"><Pencil size={18} /></button>
                    <button onClick={(e) => handleDelete(e, row)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 transition-colors" title="Supprimer la ligne"><Trash2 size={18} /></button>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {(palettes.length > 0 || nbColis > 0 || poids !== null) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {palettes.map(p => (
              <span key={p} className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-xs">{p}</span>
            ))}
            {nbColis > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">
                <Boxes size={12} className="mr-1" /> {nbColis}
              </span>
            )}
            {poids !== null && (
              <span className="text-xs text-slate-500">{poids.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg</span>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Scanné</p>
            {isEditing ? (
              <input
                type="number"
                min={0}
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                className="w-full px-1 py-1 border border-indigo-300 rounded-md text-right text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-200"
                autoFocus
              />
            ) : (
              <p className="font-semibold text-slate-900">{row.scannedQuantity}</p>
            )}
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Attendu</p>
            <p className="font-medium text-slate-600">{row.item.expectedQuantity}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Écart</p>
            <p className={`font-bold ${row.diff < 0 ? 'text-rose-500' : row.diff > 0 ? 'text-emerald-500' : 'text-slate-300'}`}>{row.diff > 0 ? `+${row.diff}` : row.diff}</p>
          </div>
        </div>

        {isExpanded && (
          <div className="pt-2 border-t border-slate-100">{renderDetailContent(row)}</div>
        )}
      </div>
    );
  };

  const renderMobileSections = () => {
    const sections = grouping === 'NONE' ? [{ label: null as string | null, rows: sortedFiltered }] : grouped;
    return sections.map(section => (
      <div key={section.label ?? 'all'} className="space-y-2">
        {section.label && (
          <div className="bg-indigo-50/80 rounded-lg px-3 py-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                {section.label} — {section.rows.length} ligne{section.rows.length > 1 ? 's' : ''}
              </span>
              <span className="text-[10px] font-semibold text-indigo-600 tabular-nums">
                Colis: {section.rows.reduce((acc, r) => acc + nbColisFor(rowKey(r)), 0)}
              </span>
            </div>
          </div>
        )}
        {section.rows.map((row, idx) => renderMobileRow(row, `m-${section.label ?? 'all'}-${row.item.id}-${idx}`))}
      </div>
    ));
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col h-full pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="p-4 border-b border-slate-100 bg-slate-50 space-y-3">
        <div className="flex justify-between items-center flex-wrap gap-2">
          <h3 className="font-semibold text-slate-800">Détail du Rapprochement</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-600">
              {filtered.length} / {data.length} Lignes
            </span>
            <button
              onClick={handleExport}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors min-h-[44px]"
              title="Exporter le rapprochement en Excel"
            >
              <FileDown size={14} /> Exporter Excel
            </button>
          </div>
        </div>

        {/* Filtres : statuts (multi-coches) + recherche */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5" title="Filtrer par statut (plusieurs choix possibles)">
            {STATUS_OPTIONS.map(opt => {
              const active = statusFilter.has(opt.key);
              return (
                <button
                  key={opt.key}
                  onClick={() => toggleStatus(opt.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors min-h-[44px] ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${active ? 'bg-white/20 border-white/40' : 'border-slate-300'}`}>
                    {active && <Check size={10} />}
                  </span>
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="relative w-full sm:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher : article, palette, n° ordre…"
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-200 min-h-[44px]"
            />
          </div>
          <select
            value={grouping}
            onChange={(e) => setGrouping(e.target.value as Grouping)}
            title="Regrouper les lignes"
            className="pl-3 pr-8 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-200 cursor-pointer min-h-[44px]"
          >
            {GROUPING_OPTIONS.map(opt => (
              <option key={opt.key} value={opt.key}>{opt.label}</option>
            ))}
          </select>
        </div>

        {/* Filtres enregistrés */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSaveFilter}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition-colors min-h-[44px]"
            title="Enregistrer le filtre et regroupement actuels"
          >
            <Save size={14} /> Enregistrer le filtre
          </button>
          {savedFilters.length > 0 && (
            <select
              value=""
              onChange={(e) => { if (e.target.value) applySavedFilter(e.target.value); }}
              className="pl-3 pr-8 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-200 cursor-pointer min-h-[44px]"
            >
              <option value="">Mes filtres enregistrés…</option>
              {savedFilters.map(f => (
                <option key={f.name} value={f.name}>{f.name}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="overflow-auto flex-1 custom-scrollbar">
        {/* Table desktop */}
        <div className="hidden md:block">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 uppercase bg-slate-50 sticky top-0 z-10">
              <tr>
                <Th label="Statut" k="status" />
                <Th label="Code Câble" k="code" />
                <Th label="N° Ordre" k="order" />
                <Th label="Palette N°" k="palette" />
                <Th label="Nb Colis" k="nbColis" align="center" />
                <Th label="Scanné" k="scanned" align="right" />
                <Th label="Attendu" k="expected" align="right" />
                <Th label="Écart" k="diff" align="right" />
                <th className="px-6 py-3 font-medium text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedFiltered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-slate-400">
                    Aucune donnée pour ce filtre.
                  </td>
                </tr>
              ) : grouping === 'NONE' ? (
                sortedFiltered.map((row, idx) => renderRow(row, `row-${row.item.id}-${idx}`))
              ) : (
                grouped.map(g => renderGroup(g.label, g.rows))
              )}
            </tbody>
            {sortedFiltered.length > 0 && (
              <tfoot className="bg-slate-100 text-xs font-bold sticky bottom-0">
                <tr>
                  <td colSpan={3} className="px-6 py-3 uppercase tracking-wide text-slate-600">
                    Totaux — {sortedFiltered.length} ligne{sortedFiltered.length > 1 ? 's' : ''} · Poids: {totals.weight.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg
                  </td>
                  <td />
                  <td className="px-6 py-3 text-center text-slate-900">{totals.colis}</td>
                  <td className="px-6 py-3 text-right text-slate-900">{totals.scanned}</td>
                  <td className="px-6 py-3 text-right text-slate-900">{totals.expected}</td>
                  <td className={`px-6 py-3 text-right font-bold ${totals.diff < 0 ? 'text-rose-500' : totals.diff > 0 ? 'text-emerald-500' : 'text-slate-900'}`}>
                    {totals.diff > 0 ? `+${totals.diff}` : totals.diff}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Cartes mobile */}
        <div className="md:hidden p-3 space-y-3">
          {sortedFiltered.length === 0 ? (
            <div className="text-center text-slate-400 text-sm py-10">Aucune donnée pour ce filtre.</div>
          ) : (
            <>
              {renderMobileSections()}
              <div className="bg-slate-100 rounded-xl border border-slate-200 p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-slate-800">
                  <span>Totaux — {sortedFiltered.length} ligne{sortedFiltered.length > 1 ? 's' : ''}</span>
                  <span>Poids: {totals.weight.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg</span>
                </div>
                <div className="flex items-center justify-between gap-2 font-semibold text-slate-700 tabular-nums">
                  <span>Colis: {totals.colis}</span>
                  <span>Scanné: {totals.scanned}</span>
                  <span>Attendu: {totals.expected}</span>
                  <span className={totals.diff < 0 ? 'text-rose-500' : totals.diff > 0 ? 'text-emerald-500' : 'text-slate-900'}>
                    Écart: {totals.diff > 0 ? `+${totals.diff}` : totals.diff}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {editorKey && (
        <ColisEditor
          key={editorKey}
          locked={locked}
          lines={(colisMap[editorKey] ?? colisByRow[editorKey] ?? []).map(l => ({
            ...l,
            palette: l.palette ?? paletteForQty(editorKey, l.qtyPerColis),
          }))}
          palettes={paletteOptions && paletteOptions.length > 0 ? paletteOptions : allPalettes}
          onSave={(lines) => {
            onUpdateColis?.(editorKey, lines);
            lines.forEach(l => {
              const pal = (l.palette || '').trim();
              if (pal) onAssignPalette?.(editorKey, l.qtyPerColis, pal);
            });
          }}
          onClose={() => setEditorKey(null)}
        />
      )}
    </div>
  );
};

function useMemoGrouping(
  filtered: ReconciliationStatus[],
  grouping: Grouping,
  getGroupKey: (row: ReconciliationStatus) => string
): { label: string; rows: ReconciliationStatus[] }[] {
  const map = new Map<string, ReconciliationStatus[]>();
  filtered.forEach(row => {
    const key = getGroupKey(row);
    const label =
      grouping === 'STATUS'
        ? (STATUS_LABEL[key] || key)
        : key;
    if (!map.has(label)) map.set(label, []);
    map.get(label)!.push(row);
  });
  return Array.from(map.entries()).map(([label, rows]) => ({ label, rows }));
}
