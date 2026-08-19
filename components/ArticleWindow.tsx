import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { X, Plus, Upload, Package, Weight } from 'lucide-react';
import { Article } from '../types';

interface ArticleWindowProps {
  articles: Article[];
  onAdd: (article: Article) => void;
  onImport: (articles: Article[]) => void;
  onClose: () => void;
}

export const ArticleWindow: React.FC<ArticleWindowProps> = ({ articles, onAdd, onImport, onClose }) => {
  const [code, setCode] = useState('');
  const [designation, setDesignation] = useState('');
  const [category, setCategory] = useState('');
  const [weight, setWeight] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAdd = () => {
    const w = parseFloat(weight.replace(',', '.'));
    if (!code.trim() || isNaN(w) || w <= 0) {
      alert('Le code et le poids (kg) sont obligatoires.');
      return;
    }
    onAdd({
      id: `ART-${Date.now()}`,
      code: code.trim().toUpperCase(),
      designation: designation.trim(),
      category: category.trim() || 'Général',
      weight: w,
    });
    setCode('');
    setDesignation('');
    setCategory('');
    setWeight('');
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const bstr = evt.target?.result;
      if (!bstr) return;
      const wb = XLSX.read(bstr, { type: 'binary' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1 }) as any[][];

      const imported: Article[] = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.length < 2) continue;
        const importedWeight = parseFloat(String(r[3] ?? '').replace(',', '.').trim());
        if (isNaN(importedWeight) || importedWeight <= 0) continue;
        imported.push({
          id: `ART-IMP-${Date.now()}-${i}`,
          code: String(r[0]).trim().toUpperCase(),
          designation: String(r[1] ?? '').trim(),
          category: String(r[2] ?? '').trim() || 'Général',
          weight: importedWeight,
        });
      }

      if (imported.length > 0) {
        onImport(imported);
      } else {
        alert('Aucune ligne valide importée. Format attendu: Code; Désignation; Catégorie; Poids (kg)');
      }
    };
    reader.readAsBinaryString(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 md:p-6">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90dvh] flex flex-col">
        <div className="p-4 md:p-5 border-b border-slate-100 flex justify-between items-center">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Package size={20} className="text-indigo-600" /> Base de données Articles
          </h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 md:p-5 space-y-4 overflow-auto flex-1">
          {/* Ajout manuel */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4">
            <h3 className="font-semibold text-slate-700 mb-3">Ajout manuel</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Code article (ex: CBL-4X25)"
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none"
              />
              <input
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Désignation"
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none"
              />
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                list="article-categories"
                placeholder="Catégorie"
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none"
              />
              <datalist id="article-categories">
                {Array.from(new Set(articles.map(a => a.category))).map(c => <option key={c} value={c} />)}
              </datalist>
              <div className="relative">
                <input
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Poids (kg)"
                  className="w-full pl-8 pr-3 py-2.5 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-indigo-200 focus:border-indigo-400 outline-none"
                />
                <Weight size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              </div>
            </div>
            <button
              onClick={handleAdd}
              className="mt-3 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center gap-2 text-sm font-medium transition-colors"
            >
              <Plus size={16} /> Ajouter l'article
            </button>
          </div>

          {/* Importation Excel */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 rounded-xl border border-slate-200 p-4">
            <div>
              <h3 className="font-semibold text-slate-700">Importation Excel</h3>
              <p className="text-xs text-slate-500 mt-0.5">Format attendu: Code; Désignation; Catégorie; Poids (kg)</p>
            </div>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="hidden" id="articles-upload" />
            <label
              htmlFor="articles-upload"
              className="flex items-center justify-center gap-2 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg cursor-pointer text-sm font-medium transition-colors"
            >
              <Upload size={16} /> Importer Excel
            </label>
          </div>

          {/* Liste des articles */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
              <span className="font-semibold text-slate-700">Articles ({articles.length})</span>
            </div>
            <div className="max-h-64 overflow-auto custom-scrollbar">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm text-left">
                <thead className="text-xs text-slate-500 uppercase bg-slate-50 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Code</th>
                    <th className="px-4 py-2.5 font-medium">Désignation</th>
                    <th className="px-4 py-2.5 font-medium">Catégorie</th>
                    <th className="px-4 py-2.5 font-medium text-right">Poids (kg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {articles.map(a => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900">{a.code}</td>
                      <td className="px-4 py-2.5 text-slate-600">{a.designation || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                          {a.category}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium text-slate-700">{a.weight.toLocaleString('fr-FR', { minimumFractionDigits: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400">Les articles sont enregistrés automatiquement dans ce navigateur.</p>
        </div>
      </div>
    </div>
  );
};