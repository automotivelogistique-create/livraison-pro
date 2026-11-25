import React, { useState, Fragment, useMemo, useEffect } from 'react';
import { ReconciliationStatus, Article, ColisGroupLine, ScannedItem } from '../types';
import { CheckCircle, AlertCircle, XCircle, Clock, Trash2, Check, X, Save, ChevronDown, Boxes, Plus, ArrowUp, ArrowDown, ArrowUpDown, Lock, Search, Filter } from 'lucide-react';
import { getArticleByCode } from '../services/articles';
import { useAlertDialog } from './AlertDialog';
import { validateColisData } from '../services/utils/validateColis';

/**
 * Normalizes a palette ID to the standard "PAL-NNN" format.
 * Handles raw scanner output like "P002", "002", "PAL-2" etc.
 */
const normalizePaletteId = (id: string): string => {
  if (!id) return '';
  const trimmed = id.trim();
  // Already normalized? Verify it's valid PAL-NNN
  if (/^PAL-\d{3}$/.test(trimmed)) return trimmed;
  // Strip non-digit characters, take last 3 digits if available
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (digits.length >= 3) return `PAL-${digits.slice(-3)}`;
  return `PAL-${digits.padStart(3, '0')}`;
};

interface Props {
  data: ReconciliationStatus[];
  articles: Article[];
  colisMap: Record<string, ColisGroupLine[]>;
  colisByRow: Record<string, ColisGroupLine[]>;
  scannedItems?: ScannedItem[];
  locked?: boolean;
  canEdit?: boolean;
  paletteOptions?: string[];
  activePalette?: string;
  paletteStates?: Record<string, 'NON_SCANNE' | 'EN_COURS' | 'CLOTUREE'>;
  onEditRow?: (row: ReconciliationStatus, newQuantity: number) => void;
  onDeleteRow?: (row: ReconciliationStatus) => void;
  onUpdateColis?: (key: string, lines: ColisGroupLine[]) => void;
  onAssignPalette?: (key: string, qtyPerColis: number, palette: string) => void;
  onRemoveColis?: (key: string, colisIds: string[], removedLines?: ColisGroupLine[]) => void;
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
  { key: 'CATEGORY', label: 'Par catƒ©gorie' },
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
  cableCode?: string;
  orderNumber?: string;
  locked?: boolean;
  hasScan?: boolean;
  scannedItems?: ScannedItem[];
  onSave: (lines: ColisGroupLine[], removedIds?: string[]) => void;
  onClose: () => void;
}

const ColisEditor: React.FC<ColisEditorProps> = ({ lines, palettes, cableCode, orderNumber, locked = false, hasScan = false, scannedItems = [], onSave, onClose }) => {
  const { showAlert } = useAlertDialog();
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [draft, setDraft] = useState<ColisGroupLine[]>(() => {
    // Si plusieurs lignes existent, les utiliser telles quelles
    if (lines.length > 1) {
      return lines.map(l => ({ ...l, palette: l.palette || '' }));
    }
    // Si une seule ligne ou aucune, vérifier s'il y a plusieurs palettes distinctes dans scannedItems
    const palettesSet = new Set<string>();
    if (lines.length === 1 && lines[0].palette) {
      palettesSet.add((lines[0].palette || '').trim());
    }
    (scannedItems || []).forEach(s => {
      if (s.paletteId) palettesSet.add(normalizePaletteId(s.paletteId));
    });
    if (palettesSet.size > 1) {
      return Array.from(palettesSet).map((palette, idx) => ({
        id: `cl-${Date.now()}-${idx}`,
        qtyPerColis: lines.length === 1 ? lines[0].qtyPerColis : 1,
        nbColis: lines.length === 1 ? lines[0].nbColis : 1,
        palette,
      }));
    }
    // Sinon, utiliser les lignes existantes ou la valeur par défaut
    if (lines.length > 0) {
      return lines.map(l => ({ ...l, palette: l.palette || '' }));
    }
    return hasScan ? [{ id: `cl-${Date.now()}`, qtyPerColis: 1, nbColis: 1, palette: '' }] : [{ id: `cl-${Date.now()}`, qtyPerColis: 0, nbColis: 0, palette: '' }];
  });

  const update = (idx: number, patch: Partial<ColisGroupLine>) => {
    setDraft(prev => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const add = () => {
    setDraft(prev => [...prev, { id: `cl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, qtyPerColis: 0, nbColis: 0, palette: '' }]);
  };

  const remove = (idx: number) => {
    setDraft(prev => {
      const removed = prev[idx];
      if (removed?.id) setRemovedIds(r => [...r, removed.id]);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const save = () => {
    const cleaned = draft
      .map(l => ({
        id: l.id,
        qtyPerColis: parseInt(String(l.qtyPerColis)) || 0,
        nbColis: parseInt(String(l.nbColis)) || 0,
        palette: (l.palette || '').trim(),
      }));
    // Validate each line using centralized validation utility
    const firstInvalid = cleaned.find(l => !validateColisData({ ...l, cableCode: cableCode }).isValid);
    if (firstInvalid) {
      showAlert(validateColisData({ ...firstInvalid, cableCode: cableCode }).errorMessage);
      return;
    }
    onSave(cleaned, removedIds.length > 0 ? removedIds : undefined);
    onClose();
  };

  const paletteOptionsAll = Array.from(new Set([
    ...palettes,
    ...draft.map(l => (l.palette || '').trim()).filter(Boolean),
    ...(scannedItems || []).map(s => normalizePaletteId(s.paletteId ?? '')).filter(Boolean)
  ]));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 md:p-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85dvh] flex flex-col">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center">
           <h3 className="font-bold text-slate-900 flex items-center gap-2">
             <Boxes size={18} className="text-indigo-600" /> Modifier les colis
             {(cableCode || orderNumber) && (
<span className="text-sm font-normal text-slate-500">
                  — Article : {cableCode || '—'} | Ordre : {orderNumber || '—'}
                </span>
             )}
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
          <div className="text-xs font-medium text-slate-500 uppercase px-1 mb-2 hidden sm:block">
            Distribution par colis et palette
          </div>
          {draft.map((l, idx) => (
            <div key={idx} className="flex flex-col gap-3 p-3 border border-slate-200 rounded-lg">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Qt\u00e9 / colis</label>
                  <input
                    type="number"
                    min={0}
                    value={hasScan ? l.qtyPerColis : (l.qtyPerColis || '')}
                    onChange={(e) => update(idx, { qtyPerColis: parseInt(e.target.value) || 0 })}
                    disabled={locked}
                    placeholder={hasScan ? undefined : '-'}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-right focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Nb colis</label>
                  <input
                    type="number"
                    min={0}
                    value={hasScan ? l.nbColis : (l.nbColis || '')}
                    onChange={(e) => update(idx, { nbColis: parseInt(e.target.value) || 0 })}
                    disabled={locked}
                    placeholder={hasScan ? undefined : '-'}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-right focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">NÂ° palette</label>
                <select
                  value={l.palette || ''}
                  onChange={(e) => update(idx, { palette: e.target.value })}
                  disabled={locked}
                  className="w-full min-w-[120px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none disabled:bg-slate-100 disabled:text-slate-500 cursor-pointer"
                >
                  <option value="">â€”</option>
                  {paletteOptionsAll.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <button onClick={() => remove(idx)} disabled={locked} className="self-start p-2 rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center" title="Supprimer cette ligne">
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <p className="text-xs text-slate-400 px-1">Sƒ©lectionnez Â« â€” Â» (vide) pour ne pas modifier l'emplacement des ƒ©tiquettes.</p>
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

type DispRow = ReconciliationStatus & { dp?: string };

export const ReconciliationTable: React.FC<Props> = ({ data, articles, colisMap, colisByRow, scannedItems = [], locked = false, canEdit = true, paletteOptions, activePalette = '', paletteStates, onEditRow, onDeleteRow, onUpdateColis, onAssignPalette, onRemoveColis }) => {
  const { showAlert } = useAlertDialog();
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

  const readOnly = locked || !canEdit;

  const allPalettes = useMemo(() => Array.from(new Set(scannedItems.map(s => normalizePaletteId(s.paletteId ?? '')).filter(Boolean))), [scannedItems]);

const groupsFor = (key: string): ColisGroupLine[] => {
    // Grouper les scans par (palette, quantité) pour cet article/ordre
    const scansByPalQty = new Map<string, { qtyPerColis: number; nbColis: number; palette: string }>();
    scannedItems?.forEach(s => {
        if (`${s.cableCode}-${s.orderNumber}` !== key) return;
        if (activePalette && s.paletteId && s.paletteId !== activePalette) return;
        const mapKey = `${s.paletteId || 'no-palette'}|${s.quantity}`;
        const existing = scansByPalQty.get(mapKey);
        if (existing) {
            existing.nbColis += 1;
        } else {
            scansByPalQty.set(mapKey, {
                qtyPerColis: s.quantity,
                nbColis: 1,
                palette: s.paletteId || '',
            });
        }
    });
    const fromScans = Array.from(scansByPalQty.entries()).map(([_, v]) => ({
        id: `scan-${v.palette}-${v.qtyPerColis}`,
        qtyPerColis: v.qtyPerColis,
        nbColis: v.nbColis,
        palette: v.palette,
    }));
    // Colis manuels ajoutés via ColisEditor pour cet article sur cette palette
    const fromManual = (colisMap[key] || []).filter(l => !activePalette || l.palette === activePalette || !l.palette);
    // Fusionner scans et colis manuels sans double-compter
    return [...fromScans, ...fromManual];
  };
  const nbColisFor = (key: string): number => {
    return groupsFor(key).reduce((acc, g) => acc + g.nbColis, 0);
  };
  const colisQtyFor = (key: string): number => groupsFor(key).reduce((acc, g) => acc + g.nbColis * g.qtyPerColis, 0);

  const effectiveScannedFor = (row: ReconciliationStatus): number => {
    return colisQtyFor(rowKey(row));
  };
  const effectiveDiffFor = (row: ReconciliationStatus): number => effectiveScannedFor(row) - row.item.expectedQuantity;
  const effectiveStatusFor = (row: ReconciliationStatus): ReconciliationStatus['status'] => {
    const eff = effectiveScannedFor(row);
    const exp = row.item.expectedQuantity;
    if (eff === exp) return 'MATCH';
    if (eff > exp) return 'EXTRA';
    if (eff === 0) return 'MISSING';
    return 'PARTIAL';
  };

  const palettesFor = (key: string): string[] => {
    const set = new Set<string>();
    scannedItems.forEach(s => { if (scanKey(s) === key && s.paletteId) set.add(normalizePaletteId(s.paletteId)); });
    (colisMap[key] || []).forEach(l => { if (l.palette) set.add(normalizePaletteId(l.palette)); });
    return Array.from(set);
  };
  const paletteForQty = (key: string, qty: number): string => {
    const matches = scannedItems.filter(s => scanKey(s) === key && s.quantity === qty && s.paletteId);
    if (matches.length === 0) return '';
    const palettes = Array.from(new Set(matches.map(s => s.paletteId)));
    return palettes[0];
  };

  // Le filtre palette suit le champ Â« Numƒ©ro de Palette Â» de la session (Â« Tous Â» â‡’ aucun filtre)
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
      const hasScan = scannedItems.some(s => scanKey(s) === key && normalizePaletteId(s.paletteId ?? '') === normalizePaletteId(paletteFilter));
      const hasColis = (colisMap[key] || []).some(l => normalizePaletteId(l.palette ?? '') === normalizePaletteId(paletteFilter));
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
      case 'status': return STATUS_RANK[effectiveStatusFor(row)] ?? 9;
      case 'code': return row.item.cableCode;
      case 'order': {
        const n = parseInt(row.item.orderNumber, 10);
        return isNaN(n) ? row.item.orderNumber : n;
      }
      case 'palette': return palettesFor(rowKey(row)).join(', ');
      case 'nbColis': return nbColisFor(rowKey(row));
      case 'scanned': return effectiveScannedFor(row);
      case 'expected': return row.item.expectedQuantity;
      case 'diff': return effectiveDiffFor(row);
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
      const dp = (row as DispRow).dp;
      if (dp !== undefined) return dp === '' ? 'Sans palette' : dp;
      const p = palettesFor(rowKey(row));
      return p.length > 0 ? p.join(', ') : 'Sans palette';
    }
    if (grouping === 'CATEGORY') {
      const article = getArticleByCode(articles, row.item.cableCode);
      return article?.category || 'Sans catƒ©gorie';
    }
    return '';
  };

  const displayRows = useMemo<ReconciliationStatus[]>(() => {
    if (grouping !== 'PALETTE') return sortedFiltered;
    const out: DispRow[] = [];
    sortedFiltered.forEach(row => {
      const key = rowKey(row);
      const pals = palettesFor(key);
      const unassigned = scannedItems.filter(s => scanKey(s) === key && !s.paletteId).reduce((a, s) => a + s.quantity, 0);
      if (pals.length === 0) {
        out.push(row as DispRow);
        return;
      }
      pals.forEach(p => {
        const sQty = scannedItems.filter(s => scanKey(s) === key && s.paletteId === p).reduce((a, s) => a + s.quantity, 0);
        const cQty = (colisMap[key] || []).filter(l => l.palette === p).reduce((a, l) => a + l.nbColis * l.qtyPerColis, 0);
        const qty = sQty + cQty;
        const expected = row.item.expectedQuantity;
        const status: ReconciliationStatus['status'] =
          qty === expected ? 'MATCH' : qty > expected ? 'EXTRA' : qty === 0 ? 'MISSING' : 'PARTIAL';
        out.push({ ...row, scannedQuantity: qty, diff: qty - expected, status, dp: p });
      });
      if (unassigned > 0) {
        const expected = row.item.expectedQuantity;
        const uStatus: ReconciliationStatus['status'] =
          unassigned === expected ? 'MATCH' : unassigned > expected ? 'EXTRA' : unassigned === 0 ? 'MISSING' : 'PARTIAL';
        out.push({ ...row, scannedQuantity: unassigned, diff: unassigned - expected, status: uStatus, dp: '' });
      }
    });
    return out;
  }, [grouping, sortedFiltered, scannedItems, colisMap]);

  const grouped = useMemoGrouping(displayRows, grouping, getGroupKey);

  const rowWeight = (row: ReconciliationStatus): number | null => {
    const article = getArticleByCode(articles, row.item.cableCode);
    const rkey = rowKey(row);
    return article ? article.weight * effectiveScannedFor(row) : null;
  };

  const totals = useMemo(() => sortedFiltered.reduce((acc, r) => {
    acc.colis += nbColisFor(rowKey(r));
    acc.scanned += effectiveScannedFor(r);
    acc.expected += r.item.expectedQuantity;
    acc.diff += effectiveDiffFor(r);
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
    const name = window.prompt('Nom du filtre personnel ƒ  enregistrer:', `Filtre ${savedFilters.length + 1}`);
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

  const startEdit = (e: React.MouseEvent, row: ReconciliationStatus) => {
    e.stopPropagation();
    if (readOnly) return;
    setEditingId(row.item.id);
    setEditValue(String(effectiveScannedFor(row)));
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
    if (readOnly) return;
    showAlert(
      `Supprimer la ligne ${row.item.cableCode} (${row.item.orderNumber}) ?`,
      {
        type: 'warning',
        actions: [
          { label: 'Annuler', style: 'secondary', action: () => {} },
          { label: 'Supprimer', style: 'primary', action: () => onDeleteRow?.(row) },
        ],
      }
    );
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

  const renderRow = (row: ReconciliationStatus, key: string) => {
    const isEditing = editingId === row.item.id;
    const rkey = rowKey(row);
    const nbColis = nbColisFor(rkey);
    const isExpanded = expandedKey === rkey;
    const effScanned = effectiveScannedFor(row);
    const effDiff = effectiveDiffFor(row);
    const effStatus = effectiveStatusFor(row);

    return (
      <Fragment key={key}>
        <tr
          onClick={() => setEditorKey(prev => (prev === rkey ? null : rkey))}
          className={`hover:bg-slate-50 transition-colors cursor-pointer ${isExpanded ? 'bg-indigo-50/40' : ''}`}
        >
          <td className="px-6 py-4">{renderStatusBadge(effStatus)}</td>
          <td className="px-6 py-4 font-medium text-slate-900">{row.item.cableCode}</td>
          <td className="px-6 py-4 text-slate-600">{row.item.orderNumber}</td>
          <td className="px-6 py-4 text-center">
            {nbColis > 0 ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">
                <Boxes size={12} className="mr-1" /> {nbColis}
              </span>
            ) : (
              <span className="text-slate-300">â€”</span>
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
              <span className="font-semibold text-slate-900">{effScanned}</span>
            )}
          </td>
          <td className="px-6 py-4 text-right text-slate-600">{row.item.expectedQuantity}</td>
          <td className={`px-6 py-4 text-right font-bold ${effDiff === 0 ? 'text-emerald-500' : effScanned === 0 ? 'text-rose-500' : effDiff < 0 ? 'text-amber-500' : 'text-blue-500'}`}>
            {effDiff > 0 ? `+${effDiff}` : effDiff}
          </td>
          <td className="px-4 py-4">
            <div className="flex items-center justify-center gap-0.5">
              {readOnly ? (
                <span className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-200" title="Session clôturée — modification verrouillée"><Lock size={16} /></span>
              ) : (
                <button onClick={(e) => handleDelete(e, row)} className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 transition-colors" title="Supprimer la ligne"><Trash2 size={16} /></button>
              )}
            </div>
          </td>
        </tr>
      </Fragment>
    );
  };

  const renderGroup = (label: string, rows: ReconciliationStatus[]) => {
    const totalWeight = rows.reduce((acc, r) => acc + (rowWeight(r) ?? 0), 0);
    const gTotals = rows.reduce((acc, r) => {
      acc.colis += nbColisFor(rowKey(r));
      acc.scanned += effectiveScannedFor(r);
      acc.expected += r.item.expectedQuantity;
      acc.diff += effectiveDiffFor(r);
      return acc;
    }, { colis: 0, scanned: 0, expected: 0, diff: 0 });
    return (
      <Fragment key={`group-${label}`}>
          <tr className="bg-indigo-50/60">
            <td colSpan={8} className="px-6 py-2 text-xs">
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
    const effScanned = effectiveScannedFor(row);
    const effDiff = effectiveDiffFor(row);
    const effStatus = effectiveStatusFor(row);

    return (
      <div key={key} onClick={() => setEditorKey(prev => (prev === rkey ? null : rkey))} className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 space-y-2 cursor-pointer">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex flex-col gap-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              {renderStatusBadge(effStatus)}
              <span className="font-mono font-bold text-slate-900 text-base">{row.item.cableCode}</span>
            </div>
            <span className="text-xs text-slate-600">NÂ° ordre : {row.item.orderNumber}</span>
          </div>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            {readOnly ? (
              <span className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-200" title="Session clôturée — modification verrouillée"><Lock size={18} /></span>
            ) : (
              <span className="min-h-[44px] min-w-[44px]" />
            )}
          </div>
        </div>

        {(nbColis > 0 || poids !== null) && (
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2 flex-wrap">
              {nbColis > 0 && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">
                  <Boxes size={12} className="mr-1" /> {nbColis} colis
                </span>
              )}
              {poids !== null && poids > 0 && (
                <span className="text-xs text-slate-500">{poids.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg</span>
              )}
            </div>
            {palettes.length > 0 && (
              <span className="text-xs text-slate-400" title={palettes.join(', ')}>
                {palettes.map(p => p.replace(/^PAL-/, 'P')).join(', ')}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Scannƒ©</p>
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
              <p className="font-semibold text-slate-900">{effScanned}</p>
            )}
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Attendu</p>
            <p className="font-medium text-slate-600">{row.item.expectedQuantity}</p>
          </div>
          <div>
            
            <p className="font-bold text-rose-600">{Math.max(0, row.item.expectedQuantity - effScanned)}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">ƒ‰cart</p>
            <p className={`font-bold ${effDiff === 0 ? 'text-emerald-500' : effScanned === 0 ? 'text-rose-500' : effDiff < 0 ? 'text-amber-500' : 'text-blue-500'}`}>{effDiff > 0 ? `+${effDiff}` : effDiff}</p>
          </div>
        </div>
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
                {section.label} â€” {section.rows.length} ligne{section.rows.length > 1 ? 's' : ''}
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
          </div>
        </div>

        {/* Filtres : statut, recherche, regroupement, enregistrer */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Filtre statut multi-sélection (liste déroulante) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setStatusMenuOpen(v => !v)}
              className={`flex items-center gap-2 px-3 py-2 bg-white border rounded-lg text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-200 min-h-[44px] ${
                statusFilter.size > 0 ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200'
              }`}
              title="Filtrer par statut (multi-sƒ©lection)"
            >
              <Filter size={14} className="text-slate-400" />
              Statut{statusFilter.size > 0 ? ` (${statusFilter.size})` : ''}
              <ChevronDown size={14} className={`text-slate-400 transition-transform ${statusMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            {statusMenuOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setStatusMenuOpen(false)} aria-hidden="true" />
                <div className="absolute z-30 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5 space-y-1">
                  {STATUS_OPTIONS.map(opt => {
                    const active = statusFilter.has(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => toggleStatus(opt.key)}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <span className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${active ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-300'}`}>
                          {active && <Check size={12} />}
                        </span>
                        {opt.label}
                      </button>
                    );
                  })}
                  {statusFilter.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter(new Set())}
                      className="w-full text-center px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      Rƒ©initialiser
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="relative w-full sm:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher : article, palette, nÂ° ordreâ€¦"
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
              <option value="">Mes filtres enregistrƒ©sâ€¦</option>
              {savedFilters.map(f => (
                <option key={f.name} value={f.name}>{f.name}</option>
              ))}
            </select>
          )}
        </div>

        {/* Formulaire d'ajout manuel (modale sƒ©parƒ©e) */}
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
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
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
                    Totaux â€” {sortedFiltered.length} ligne{sortedFiltered.length > 1 ? 's' : ''} Â· Poids: {totals.weight.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg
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
            <div className="text-center text-slate-400 text-sm py-10">Aucune donnƒ©e pour ce filtre.</div>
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

      {editorKey && (() => {
        const rowPalettes = palettesFor(editorKey);
        const rowLocked = readOnly || (paletteStates ? rowPalettes.some(p => paletteStates[p] === 'CLOTUREE') : false);
        // Merge standard palette names with all palettes actually used for this article's scans
        const editorPalettes = (() => {
          if (!paletteOptions || paletteOptions.length === 0) return allPalettes;
          const merged = new Set<string>([...rowPalettes, ...paletteOptions.map(normalizePaletteId)]);
          return Array.from(merged).sort();
        })();
        // Filter scannedItems for this article only
        const rowScannedItems = scannedItems.filter(s => scanKey(s) === editorKey && (!activePalette || s.paletteId === activePalette || !s.paletteId));
        return (
        <ColisEditor
          key={editorKey}
          hasScan={(data.find(r => rowKey(r) === editorKey)?.scannedQuantity ?? 0) > 0}
          locked={rowLocked}
          cableCode={data.find(r => rowKey(r) === editorKey)?.item.cableCode}
          orderNumber={data.find(r => rowKey(r) === editorKey)?.item.orderNumber}
          lines={groupsFor(editorKey)}
          palettes={editorPalettes}
          scannedItems={rowScannedItems}
          onSave={(lines, removedIds) => {
            onUpdateColis?.(editorKey, lines);
            if (removedIds && removedIds.length > 0) {
              const currentLines = (editorKey in colisMap ? colisMap[editorKey] : colisByRow[editorKey] ?? []);
              const removedLines = currentLines.filter(l => removedIds.includes(l.id));
              onRemoveColis?.(editorKey, removedIds, removedLines);
            }
            // Pass line ID so parent can update only that specific line
            // Deduplicate by palette: only call onAssignPalette once per unique palette that changed
            const currentLines = (editorKey in colisMap ? colisMap[editorKey] : colisByRow[editorKey] ?? []);
            const assignedPalettes = new Set<string>();
            lines.forEach(l => {
              const pal = (l.palette || '').trim();
              if (pal) {
                const oldLine = currentLines.find(cl => cl.id === l.id);
                const oldPal = (oldLine?.palette || '').trim();
                if (oldPal !== pal && !assignedPalettes.has(pal)) {
                  assignedPalettes.add(pal);
                  onAssignPalette?.(editorKey, l.qtyPerColis, pal, l.id);
                }
              }
            });
          }}
          onClose={() => setEditorKey(null)}
        />
        );
      })()}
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













