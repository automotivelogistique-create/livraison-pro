import React, { useEffect, useState } from 'react';
import { X, History, Trash2, ArrowLeft } from 'lucide-react';
import { ScannedItem } from '../types';

interface HistoryModalProps {
  open: boolean;
  onClose: () => void;
  onMenuReturn?: () => void;
  items: ScannedItem[];
  onDelete?: (id: string) => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({ open, onClose, onMenuReturn, items, onDelete }) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (i) =>
          i.cableCode.toLowerCase().includes(q) ||
          (i.orderNumber || '').toLowerCase().includes(q) ||
          (i.paletteId || '').toLowerCase().includes(q)
      )
    : items;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex p-0 md:p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="w-full h-full max-w-full max-h-full rounded-none bg-white shadow-xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          {onMenuReturn && (
            <button
              onClick={onMenuReturn}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold text-sm active:scale-95 transition-all"
              aria-label="Retour au menu"
            >
              <ArrowLeft size={18} /> Retour
            </button>
          )}
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <History size={18} /> Historique des scans
          </h3>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-slate-100 transition-colors" aria-label="Fermer">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 border-b border-slate-100">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher : code, commande, palette…"
            className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none"
          />
        </div>

        <div className="overflow-auto flex-1 p-0 custom-scrollbar">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">
              {items.length === 0 ? 'Aucun article scanné.' : 'Aucun résultat.'}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <li key={item.id} className="p-3 hover:bg-slate-50 flex justify-between items-center text-sm gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-slate-800">{item.cableCode}</span>
                      {item.paletteId && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-xs">
                          Pal: {item.paletteId}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Cmd: {item.orderNumber || '—'} · {new Date(item.timestamp).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-xs px-2 py-1 bg-indigo-50 text-indigo-700 rounded-md font-medium">x{item.quantity}</span>
                    {onDelete && (
                      <button
                        onClick={() => onDelete(item.id)}
                        className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors"
                        title="Supprimer ce scan"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 flex items-center justify-between">
          <span className="text-xs text-slate-500">{filtered.length} scan(s)</span>
          <button
            onClick={onClose}
            className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 font-medium text-sm transition-colors min-h-[44px]"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
