import React, { useRef, useState, useEffect } from 'react';
import { X, Plus, Upload, Building2, Pencil, Trash2 } from 'lucide-react';
import { Expediteur } from '../types';
import { useAlertDialog } from './AlertDialog';

interface ExpediteurWindowProps {
  expediteurs: Expediteur[];
  onAdd: (expediteur: Expediteur) => void;
  onImport: (expediteurs: Expediteur[]) => void;
  onUpdate?: (expediteur: Expediteur) => void;
  onDelete?: (id: string) => void;
  canEdit?: boolean;
  canDelete?: boolean;
  onClose: () => void;
}

export const ExpediteurWindow: React.FC<ExpediteurWindowProps> = ({ expediteurs, onAdd, onImport, onUpdate, onDelete, canEdit = true, canDelete = true, onClose }) => {
  const { showAlert } = useAlertDialog();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId) {
      const current = expediteurs.find(e => e.id === editingId);
      if (current) {
        setName(current.name);
        setAddress(current.address || '');
        setCity(current.city || '');
        setPhone(current.phone || '');
        setEmail(current.email || '');
      }
    }
  }, [editingId, expediteurs]);

  const startEdit = (expediteur: Expediteur) => {
    setEditingId(expediteur.id);
    setName(expediteur.name);
    setAddress(expediteur.address || '');
    setCity(expediteur.city || '');
    setPhone(expediteur.phone || '');
    setEmail(expediteur.email || '');
  };

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setAddress('');
    setCity('');
    setPhone('');
    setEmail('');
  };

  const handleAdd = () => {
    if (!name.trim()) {
      showAlert('Le nom de l\'expéditeur est obligatoire.');
      return;
    }
    if (editingId) {
      onUpdate?.({
        id: editingId,
        name: name.trim(),
        address: address.trim(),
        city: city.trim(),
        phone: phone.trim(),
        email: email.trim(),
      });
    } else {
      onAdd({
        id: `EXP-${Date.now()}`,
        name: name.trim(),
        address: address.trim(),
        city: city.trim(),
        phone: phone.trim(),
        email: email.trim(),
      });
    }
    resetForm();
  };

  const handleDelete = (expediteur: Expediteur) => {
    showAlert(
      `Supprimer l'expéditeur ${expediteur.name} ?`,
      {
        type: 'warning',
        actions: [
          { label: 'Annuler', style: 'secondary', action: () => {} },
          { label: 'Supprimer', style: 'primary', action: () => onDelete?.(expediteur.id) },
        ],
      }
    );
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const XLSX = await import('xlsx');
      const bstr = evt.target?.result;
      if (!bstr) return;
      const wb = XLSX.read(bstr, { type: 'binary' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1 }) as any[][];

      const imported: Expediteur[] = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || !r[0]) continue;
        const rawName = String(r[0]).trim();
        if (!rawName) continue;
        imported.push({
          id: `EXP-IMP-${Date.now()}-${i}`,
          name: rawName,
          address: r[1] ? String(r[1]).trim() : '',
          city: r[2] ? String(r[2]).trim() : '',
          phone: r[3] ? String(r[3]).trim() : '',
          email: r[4] ? String(r[4]).trim() : '',
        });
      }

      if (imported.length > 0) {
        onImport(imported);
      } else {
        showAlert('Aucune ligne valide importée. Format attendu: Nom; Adresse; Ville; Téléphone; Email');
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex p-0 md:p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="bg-white w-full h-full max-w-full max-h-full rounded-none shadow-2xl flex flex-col">
        <div className="p-4 md:p-5 border-b border-slate-100 flex justify-between items-center">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Building2 size={20} className="text-pp-primaryBtn" /> Base de données Expéditeurs
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 md:p-5 space-y-4 overflow-auto flex-1">
          {/* Ajout / modification manuelle */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
            <h3 className="font-semibold text-slate-700 mb-3">
              {editingId ? `Modifier l'expéditeur — ${name}` : 'Ajout manuel'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nom de l'expéditeur *"
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
              />
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Adresse"
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
              />
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ville"
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
              />
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Téléphone"
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
              />
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                placeholder="Email"
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-200 focus:border-blue-400 outline-none"
              />
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                onClick={handleAdd}
                className="px-4 py-2 bg-pp-primaryBtn text-white rounded-lg hover:bg-pp-primaryBtnHover flex items-center gap-2 text-sm font-medium transition-colors"
              >
                {editingId ? <><Pencil size={16} /> Enregistrer</> : <><Plus size={16} /> Ajouter l'expéditeur</>}
              </button>
              {editingId && (
                <button
                  onClick={resetForm}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-sm font-medium transition-colors"
                >
                  Annuler
                </button>
              )}
            </div>
          </div>

          {/* Importation Excel */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 rounded-xl border border-slate-200 p-4">
            <div>
              <h3 className="font-semibold text-slate-700">Importation Excel</h3>
              <p className="text-xs text-slate-500 mt-0.5">Format attendu: Nom; Adresse; Ville; Téléphone; Email</p>
            </div>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="hidden" id="expediteurs-upload" />
            <label
              htmlFor="expediteurs-upload"
              className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg cursor-pointer text-sm font-medium transition-colors"
            >
              <Upload size={16} /> Importer Excel
            </label>
          </div>

          {/* Liste des expéditeurs */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 pp-table-header border-b border-blue-100 flex justify-between items-center">
              <span className="font-semibold text-slate-700">Expéditeurs ({expediteurs.length})</span>
            </div>
            <div className="max-h-64 overflow-auto custom-scrollbar">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm text-left">
                <thead className="text-xs text-slate-600 uppercase pp-table-header sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Nom</th>
                    <th className="px-4 py-2.5 font-medium">Adresse</th>
                    <th className="px-4 py-2.5 font-medium">Ville</th>
                    <th className="px-4 py-2.5 font-medium">Téléphone</th>
                    <th className="px-4 py-2.5 font-medium">Email</th>
                    <th className="px-4 py-2.5 font-medium text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expediteurs.map(exp => (
                    <tr key={exp.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{exp.name}</td>
                      <td className="px-4 py-2.5 text-slate-600">{exp.address || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
                          {exp.city || '—'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{exp.phone || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600">{exp.email || '—'}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-center gap-1">
                          {canEdit && (
                            <button
                              onClick={() => startEdit(exp)}
                              className="p-2 rounded-lg text-pp-primaryBtn hover:bg-blue-50 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                              title="Modifier l'expéditeur"
                            >
                              <Pencil size={16} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => handleDelete(exp)}
                              className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                              title="Supprimer l'expéditeur"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400">Les expéditeurs sont enregistrés automatiquement dans ce navigateur.</p>
        </div>
      </div>
    </div>
  );
};
