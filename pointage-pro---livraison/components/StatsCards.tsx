import React from 'react';
import { AlertTriangle, Package, CheckCircle, XCircle, Boxes, Plus } from 'lucide-react';

interface StatsProps {
  progress: number;
  totalArticleCount: number;
  closedArticleCount: number;
  partialCount?: number;
  missingCount?: number;
  extraCount?: number;
  addedCount?: number;
  paletteCount?: number;
  scannedPaletteCount?: number;
}

export const StatsCards: React.FC<StatsProps> = ({
  progress,
  totalArticleCount,
  closedArticleCount,
  partialCount = 0,
  missingCount = 0,
  extraCount = 0,
  addedCount = 0,
  paletteCount = 0,
  scannedPaletteCount = 0,
}) => {
  // Calculs des ratios et pourcentages
  const closureRate = totalArticleCount > 0 ? Math.round((closedArticleCount / totalArticleCount) * 100) : 0;
  const remainingArticles = Math.max(0, totalArticleCount - closedArticleCount);
  const completionRate = totalArticleCount > 0 ? Math.round((progress / 100) * 100) : 0;
  
  const kpiItems = [
    { label: 'Clôturés', value: closedArticleCount, color: 'text-emerald-600', bg: 'bg-emerald-50', icon: <CheckCircle size={18} className="text-emerald-500" /> },
    { label: 'Partiel', value: partialCount, color: 'text-amber-600', bg: 'bg-amber-50', icon: <AlertTriangle size={18} className="text-amber-500" /> },
    { label: 'Manquant', value: missingCount, color: 'text-rose-600', bg: 'bg-rose-50', icon: <XCircle size={18} className="text-rose-500" /> },
    { label: 'Surplus', value: extraCount, color: 'text-indigo-600', bg: 'bg-indigo-50', icon: <Package size={18} className="text-indigo-500" /> },
    { label: 'Ajoutés', value: addedCount, color: 'text-slate-600', bg: 'bg-slate-100', icon: <Plus size={18} className="text-slate-400" /> },
    { label: 'Palettes', value: `${scannedPaletteCount}/${paletteCount}`, color: 'text-blue-600', bg: 'bg-blue-50', icon: <Boxes size={18} className="text-blue-500" /> },
  ];

  return (
    <>
      {/* Version mobile : grille de badges KPI */}
      <div className="md:hidden">
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 mb-3">
          <div className="flex items-end justify-between gap-3 mb-3">
            <p className="text-sm text-slate-500 font-medium">Progression du scan</p>
            <p className="text-3xl font-bold text-slate-900 leading-none">{progress}%</p>
          </div>
          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-600 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, progress)}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-slate-600 tabular-nums">
            <span className="font-bold text-slate-900">{closedArticleCount.toLocaleString('fr-FR')}</span>
            <span className="text-slate-400"> / {totalArticleCount.toLocaleString('fr-FR')} Articles</span>
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <div className="bg-white p-3 rounded-xl shadow-sm border border-slate-200 flex items-center gap-2.5 min-h-[48px] bg-emerald-50">
            <div className="p-2 rounded-lg flex-shrink-0 bg-emerald-100">
              <CheckCircle size={18} className="text-emerald-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Taux clôture</p>
              <p className="text-lg font-bold text-emerald-600 tabular-nums">{closureRate}%</p>
            </div>
          </div>
          <div className="bg-white p-3 rounded-xl shadow-sm border border-slate-200 flex items-center gap-2.5 min-h-[48px] bg-amber-50">
            <div className="p-2 rounded-lg flex-shrink-0 bg-amber-100">
              <AlertTriangle size={18} className="text-amber-500" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Restants</p>
              <p className="text-lg font-bold text-amber-600 tabular-nums">{remainingArticles.toLocaleString('fr-FR')}</p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {kpiItems.map((item, i) => (
            <div
              key={i}
              className={`bg-white p-3 rounded-xl shadow-sm border border-slate-200 flex items-center gap-2.5 min-h-[48px]`}
            >
              <div className={`p-2 rounded-lg flex-shrink-0 ${item.bg}`}>
                {item.icon}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">{item.label}</p>
                <p className={`text-lg font-bold ${item.color} tabular-nums`}>{item.value}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Version desktop : grille de 8 cartes KPI */}
      <div className="hidden md:grid grid-cols-2 xl:grid-cols-8 gap-3 lg:gap-4">
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">Progression</p>
          <p className="text-2xl font-bold text-slate-800 tabular-nums">{progress}%</p>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {closedArticleCount.toLocaleString('fr-FR')} / {totalArticleCount.toLocaleString('fr-FR')} Articles
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-600 mb-1">Taux clôture</p>
          <p className="text-2xl font-bold text-emerald-600 tabular-nums">{closureRate}%</p>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {closedArticleCount.toLocaleString('fr-FR')} / {totalArticleCount.toLocaleString('fr-FR')}
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-600 mb-1">Clôturés</p>
          <p className="text-2xl font-bold text-emerald-600 tabular-nums">{closedArticleCount.toLocaleString('fr-FR')}</p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-600 mb-1">Restants</p>
          <p className="text-2xl font-bold text-amber-600 tabular-nums">{remainingArticles.toLocaleString('fr-FR')}</p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">Partiel</p>
          <p className="text-2xl font-bold text-amber-600 tabular-nums">{partialCount.toLocaleString('fr-FR')}</p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">Manquant</p>
          <p className="text-2xl font-bold text-rose-600 tabular-nums">{missingCount.toLocaleString('fr-FR')}</p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-600 mb-1">Surplus</p>
          <p className="text-2xl font-bold text-indigo-600 tabular-nums">{extraCount.toLocaleString('fr-FR')}</p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 text-center">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">Ajoutés</p>
          <p className="text-2xl font-bold text-slate-600 tabular-nums">{addedCount.toLocaleString('fr-FR')}</p>
        </div>
      </div>
    </>
  );
};
