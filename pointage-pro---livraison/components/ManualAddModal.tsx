import React, { useState, useEffect, useCallback } from 'react';
import { X, Check } from 'lucide-react';
import { subscribeSSE, getServerUrl, isSyncEnabled } from '../services/sync';
import { useAlertDialog } from './AlertDialog';
import { validateColisData } from '../services/utils/validateColis';

interface ManualAddModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (cableCode: string, quantity: number, orderNumber: string, paletteId: string) => void;
  paletteOptions: string[];
  defaultPalette?: string;
}

export const ManualAddModal: React.FC<ManualAddModalProps> = ({ open, onClose, onSubmit, paletteOptions, defaultPalette }) => {
  const { showAlert } = useAlertDialog();
  const [code, setCode] = useState('');
  const [qty, setQty] = useState('');
  const [order, setOrder] = useState('');
  const [palette, setPalette] = useState('');
  const [localPaletteOptions, setLocalPaletteOptions] = useState<string[]>(paletteOptions);

  // Sync local paletteOptions with props
  useEffect(() => {
    setLocalPaletteOptions(paletteOptions);
  }, [paletteOptions]);

  // Subscribe to SSE for real-time palette updates
  useEffect(() => {
    if (!open) return;
    if (!isSyncEnabled()) return;

    const serverUrl = getServerUrl();

    const unsub = subscribeSSE(
      serverUrl,
      (data) => {
        const { type, payload } = data;
        // On met à jour les palettes quand on reçoit un événement de session mise à jour
        if (type === 'session' && payload && payload.paletteCount) {
          const newOptions = Array.from(
            { length: payload.paletteCount },
            (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`
          ).concat(['TOUTES']);
          setLocalPaletteOptions(newOptions);
        }
      },
      {
        clientId: (() => {
          try {
            let id = localStorage.getItem('pointagepro_client_id');
            if (!id) {
              id = `client-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
              localStorage.setItem('pointagepro_client_id', id);
            }
            return id;
          } catch {
            return `client-${Date.now()}`;
          }
        })(),
      }
    );

    return () => unsub();
  }, [open]);

  useEffect(() => {
    if (open) {
      setCode('');
      setQty('');
      setOrder('');
      setPalette(defaultPalette && defaultPalette !== 'TOUTES' ? defaultPalette : '');
    }
  }, [open, defaultPalette]);

  if (!open) return null;

  const submit = () => {
    const quantity = parseInt(qty, 10);
    const codeValue = code.trim();
    const orderValue = order.trim();
    const paletteValue = palette.trim();
    
    if (!codeValue || isNaN(quantity) || quantity <= 0) {
      showAlert('Code câble et quantité (entière positive) obligatoires.');
      return;
    }
    
    // Validate palette if selected (not "Toutes" or empty)
    if (palette && palette !== 'TOUTES' && !paletteValue) {
      showAlert('Assignation de palette obligatoire.');
      return;
    }
    
    onSubmit(codeValue, quantity, orderValue, paletteValue);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex p-0 md:p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="w-full h-full max-w-full max-h-full rounded-none bg-white shadow-xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="font-semibold text-slate-800">Ajout manuel d'un article</h3>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 transition-colors"
            aria-label="Fermer"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-auto">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Code câble *</label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Ex: CBL-4X25"
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Quantité *</label>
              <input
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                type="number"
                min={1}
                placeholder="Ex: 30"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">N° commande</label>
              <input
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                placeholder="Ex: 9027"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Palette</label>
            <select
              value={palette}
              onChange={(e) => setPalette(e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none cursor-pointer"
            >
              <option value="">Toutes / non assignée</option>
              {localPaletteOptions.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 font-medium text-sm transition-colors min-h-[44px]"
          >
            Fermer
          </button>
          <button
            onClick={submit}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium text-sm flex items-center gap-1.5 transition-colors min-h-[44px]"
          >
            <Check size={16} /> Ajouter
          </button>
        </div>
      </div>
    </div>
  );
};