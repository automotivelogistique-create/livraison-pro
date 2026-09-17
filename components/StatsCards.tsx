import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface StatsProps {
  totalExpected: number;
  totalScanned: number;
  errorCount: number;
  paletteCount: number;
  partialCount?: number;
  missingCount?: number;
}

export const StatsCards: React.FC<StatsProps> = ({ totalExpected, totalScanned, errorCount, paletteCount, partialCount = 0, missingCount = 0 }) => {
  const progress = totalExpected > 0 ? Math.round((totalScanned / totalExpected) * 100) : 0;
  const anomalies = partialCount + missingCount;

  return (
    <>
      {/* Version mobile : progression compacte + badges d'anomalies */}
      <div className="md:hidden space-y-3">
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
          <div className="flex items-end justify-between gap-3">
            <p className="text-sm text-slate-500 font-medium">Progression du scan</p>
            <p className="text-3xl font-bold text-slate-900 leading-none">{progress}%</p>
          </div>
          <div className="mt-3 h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-600 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, progress)}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-slate-600 tabular-nums">
            <span className="font-bold text-slate-900">{totalScanned.toLocaleString('fr-FR')}</span>
            <span className="text-slate-400"> / {totalExpected.toLocaleString('fr-FR')}</span>
            <span className="ml-2 text-slate-400">· {paletteCount} palette{paletteCount > 1 ? 's' : ''}</span>
          </p>
        </div>
        {anomalies > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-rose-100 text-rose-600">
                <AlertTriangle size={20} />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">Partiel</p>
                <p className="text-2xl font-bold text-rose-600 leading-none">{partialCount}</p>
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-rose-100 text-rose-600">
                <AlertTriangle size={20} />
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">Manquant</p>
                <p className="text-2xl font-bold text-rose-600 leading-none">{missingCount}</p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Version desktop : 4 cartes métriques */}
      <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Total Items</p>
          <p className="text-2xl font-bold text-slate-800 mt-1 tabular-nums">{totalExpected.toLocaleString('fr-FR')}</p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Scanned / Expected</p>
          <p className="text-2xl font-bold text-slate-800 mt-1 tabular-nums">
            {totalScanned.toLocaleString('fr-FR')} <span className="text-sm text-slate-400">/ {totalExpected.toLocaleString('fr-FR')}</span>
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Pallets</p>
          <p className="text-2xl font-bold text-slate-800 mt-1 tabular-nums">{paletteCount}</p>
        </div>

        <div className={`bg-white p-4 rounded-xl shadow-sm ${errorCount > 0 ? 'border-2 border-rose-300' : 'border border-slate-200'}`}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-rose-500">Discrepancies</p>
          <p className={`text-2xl font-bold mt-1 tabular-nums ${errorCount > 0 ? 'text-rose-600' : 'text-slate-800'}`}>{errorCount}</p>
        </div>
      </div>
    </>
  );
};