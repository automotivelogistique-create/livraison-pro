import React, { useState, useEffect } from 'react';
import { X, Save, Plus, Building2, CalendarDays, FileText, Users, User, Boxes, Trash2 } from 'lucide-react';
import { Client, Expediteur, DeliverySession, InvoiceItem } from '../types';
import { ImportInvoice } from './ImportInvoice';
import { useAlertDialog } from './AlertDialog';

export interface SessionFormData {
  client: string;
  date: string;
  expediteurId: string;
  invoiceNumber: string;
  prepareBy: string;
  paletteCount: number;
  invoiceItems: InvoiceItem[];
}

interface SessionFormWindowProps {
  clients: Client[];
  expediteurs: Expediteur[];
  initial?: DeliverySession;
  onSave: (data: SessionFormData) => void;
  onClose: () => void;
}

const today = () => new Date().toISOString().slice(0, 10);

export const SessionFormWindow: React.FC<SessionFormWindowProps> = ({ clients, expediteurs, initial, onSave, onClose }) => {
  const { showAlert } = useAlertDialog();
  const [client, setClient] = useState(initial?.client || clients[0]?.name || '');
  const [date, setDate] = useState(initial?.date || today());
  const [expediteurId, setExpediteurId] = useState(initial?.expediteurId || expediteurs[0]?.id || '');
  const [invoiceNumber, setInvoiceNumber] = useState(initial?.invoiceNumber || '');
  const [prepareBy, setPrepareBy] = useState(initial?.prepareBy || '');
  const [paletteCount, setPaletteCount] = useState(
    initial?.paletteCount || Math.max(1, new Set((initial?.scannedItems || []).map(s => s.paletteId).filter(Boolean)).size)
  );
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>(initial?.invoiceItems || []);
  const [manualCode, setManualCode] = useState('');
  const [manualQty, setManualQty] = useState('');
  const [manualOrder, setManualOrder] = useState('');

  useEffect(() => {
    if (initial) {
      setClient(initial.client || clients[0]?.name || '');
      setDate(initial.date || today());
      setExpediteurId(initial.expediteurId || expediteurs[0]?.id || '');
      setInvoiceNumber(initial.invoiceNumber || '');
      setPrepareBy(initial.prepareBy || '');
      setPaletteCount(
        initial.paletteCount || Math.max(1, new Set((initial.scannedItems || []).map(s => s.paletteId).filter(Boolean)).size)
      );
      setInvoiceItems(initial.invoiceItems || []);
    }
  }, [initial, clients, expediteurs]);

  const handleManualAdd = () => {
    const qty = parseInt(manualQty, 10);
    if (!manualCode.trim() || isNaN(qty) || qty <= 0) {
      showAlert('Code câble et quantité (entière positive) obligatoires.');
      return;
    }
    setInvoiceItems(prev => [
      ...prev,
      {
        id: `MAN-${Date.now()}`,
        cableCode: manualCode.trim(),
        orderNumber: manualOrder.trim(),
        expectedQuantity: qty,
      },
    ]);
    setManualCode('');
    setManualQty('');
    setManualOrder('');
  };

  const handleManualRemove = (id: string) => {
    setInvoiceItems(prev => prev.filter(i => i.id !== id));
  };

  const handleSave = () => {
    if (!client.trim()) {
      showAlert('Veuillez choisir un client.');
      return;
    }
    if (!date) {
      showAlert('Veuillez choisir une date de livraison.');
      return;
    }
    // Snapshot complet du client et expéditeur pour le PDF colisage
    const selectedClient = clients.find(c => c.name === client);
    const selectedExpediteur = expediteurs.find(e => e.id === expediteurId);

    onSave({
      // Legacy + snapshot client
      client: client.trim(),
      clientId: selectedClient?.id,
      clientName: client.trim(),
      clientAddress: selectedClient?.address,
      clientCity: selectedClient?.city,
      clientPhone: selectedClient?.phone,
      clientEmail: selectedClient?.email,
      date,
      // Snapshot expéditeur
      expediteurId: expediteurId || undefined,
      expediteurName: selectedExpediteur?.name,
      expediteurAddress: selectedExpediteur?.address,
      expediteurCity: selectedExpediteur?.city,
      expediteurPhone: selectedExpediteur?.phone,
      expediteurEmail: selectedExpediteur?.email,
      invoiceNumber: invoiceNumber.trim(),
      prepareBy: prepareBy.trim(),
      paletteCount: Math.max(1, parseInt(String(paletteCount), 10) || 1),
      invoiceItems,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex p-0 md:p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="bg-white w-full h-full max-w-full max-h-full rounded-none shadow-2xl flex flex-col">
        <div className="p-4 md:p-5 border-b border-slate-100 flex justify-between items-center">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            {initial ? (
              <>
                <Save size={20} className="text-indigo-600" /> Modifier la session de livraison
              </>
            ) : (
              <>
                <Plus size={20} className="text-indigo-600" /> Nouvelle session de livraison
              </>
            )}
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors min-h-[44px] min-w-[44px]">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 md:p-5 space-y-4 overflow-auto flex-1">
          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5">
              <Users size={14} className="text-slate-400" /> Client *
            </label>
            <select
              value={client}
              onChange={(e) => setClient(e.target.value)}
              className="w-full px-3 py-3 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
            >
              {clients.length === 0 && <option value="">Aucun client — ajoutez-en dans « Clients »</option>}
              {clients.map(c => (
                <option key={c.id} value={c.name}>{c.name}{c.city ? ` — ${c.city}` : ''}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5">
                <CalendarDays size={14} className="text-slate-400" /> Date de livraison *
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-3 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
              />
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5">
                <FileText size={14} className="text-slate-400" /> N° Facture
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="Ex: FAC-2026-0450"
                className="w-full px-3 py-3 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5">
                <Building2 size={14} className="text-slate-400" /> Expéditeur
              </label>
              <select
                value={expediteurId}
                onChange={(e) => setExpediteurId(e.target.value)}
                className="w-full px-3 py-3 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
              >
                {expediteurs.length === 0 && <option value="">Aucun expéditeur</option>}
                {expediteurs.map(exp => (
                  <option key={exp.id} value={exp.id}>{exp.name}{exp.city ? ` — ${exp.city}` : ''}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5">
                <User size={14} className="text-slate-400" /> Préparé par
              </label>
              <input
                type="text"
                value={prepareBy}
                onChange={(e) => setPrepareBy(e.target.value)}
                placeholder="Nom d'utilisateur"
                className="w-full px-3 py-3 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-1.5">
              <Boxes size={14} className="text-slate-400" /> Nombre de palettes *
            </label>
            <input
              type="number"
              min={1}
              value={paletteCount}
              onChange={(e) => setPaletteCount(parseInt(e.target.value) || 1)}
              className="w-full px-3 py-3 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
            />
            <p className="text-xs text-slate-400 mt-1.5">
              Palettes définies : {Array.from({ length: Math.max(1, parseInt(String(paletteCount), 10) || 1) }, (_, i) => `PAL-${String(i + 1).padStart(3, '0')}`).join(' · ')}
              {` `}— impossible d'en utiliser plus que ce nombre.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Facture (liste des articles)</label>
            <ImportInvoice onImport={setInvoiceItems} />

            {/* Ajout manuel de lignes */}
            <div className="mt-3 bg-slate-50 rounded-xl border border-slate-200 p-3">
              <h4 className="text-sm font-semibold text-slate-700 mb-2">Ajout manuel de lignes</h4>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <input
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Code câble"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm font-mono focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
                />
                <input
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value)}
                  type="number"
                  min={1}
                  placeholder="Quantité"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
                />
                <input
                  value={manualOrder}
                  onChange={(e) => setManualOrder(e.target.value)}
                  placeholder="N° Commande"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none min-h-[44px]"
                />
                <button
                  onClick={handleManualAdd}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 transition-colors min-h-[44px]"
                >
                  <Plus size={16} /> Ajouter
                </button>
              </div>
            </div>

            {invoiceItems.length > 0 ? (
              <div className="mt-3 border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
                  <span className="font-semibold text-slate-700 text-sm">Lignes importées ({invoiceItems.length})</span>
                </div>
                <div className="max-h-40 overflow-auto custom-scrollbar">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[380px] text-sm text-left">
                    <thead className="text-xs text-slate-500 uppercase bg-slate-50">
                      <tr>
                        <th className="px-4 py-2 font-medium">Code câble</th>
                        <th className="px-4 py-2 font-medium">N° Ordre</th>
                        <th className="px-4 py-2 text-right font-medium">Qté</th>
                        <th className="px-4 py-2 text-center font-medium w-12"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invoiceItems.map((item, idx) => (
                        <tr key={`${item.id}-${idx}`}>
                          <td className="px-4 py-1.5 font-mono text-xs font-medium text-slate-900">{item.cableCode}</td>
                          <td className="px-4 py-1.5 text-xs text-slate-600">{item.orderNumber}</td>
                          <td className="px-4 py-1.5 text-right text-xs font-medium text-slate-700">{item.expectedQuantity}</td>
                          <td className="px-4 py-1.5 text-center">
                            <button
                              onClick={() => handleManualRemove(item.id)}
                              className="p-1.5 rounded-md text-rose-500 hover:bg-rose-50 transition-colors"
                              title="Retirer cette ligne"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400 mt-2">Aucune ligne pour le moment. Importez la facture ou ajoutez des lignes manuellement.</p>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-3 text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 font-medium text-sm transition-colors min-h-[44px]">
            Annuler
          </button>
          <button
            onClick={handleSave}
            className="px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium text-sm flex items-center gap-1.5 transition-colors min-h-[44px]"
          >
            <Save size={16} /> {initial ? 'Enregistrer' : 'Créer la session'}
          </button>
        </div>
      </div>
    </div>
  );
};