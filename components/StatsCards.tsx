import React from 'react';
import { PackageCheck, AlertTriangle, Box, Activity } from 'lucide-react';

interface StatsProps {
  totalExpected: number;
  totalScanned: number;
  errorCount: number;
  paletteCount: number;
}

export const StatsCards: React.FC<StatsProps> = ({ totalExpected, totalScanned, errorCount, paletteCount }) => {
  const progress = totalExpected > 0 ? Math.round((totalScanned / totalExpected) * 100) : 0;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex items-center space-x-4">
        <div className="p-3 bg-blue-100 text-blue-600 rounded-lg">
          <Activity size={24} />
        </div>
        <div>
          <p className="text-sm text-slate-500 font-medium">Progression</p>
          <p className="text-2xl font-bold text-slate-800">{progress}%</p>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex items-center space-x-4">
        <div className="p-3 bg-emerald-100 text-emerald-600 rounded-lg">
          <PackageCheck size={24} />
        </div>
        <div>
          <p className="text-sm text-slate-500 font-medium">Scannés / Attendus</p>
          <p className="text-2xl font-bold text-slate-800">{totalScanned} <span className="text-sm text-slate-400">/ {totalExpected}</span></p>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex items-center space-x-4">
        <div className="p-3 bg-amber-100 text-amber-600 rounded-lg">
          <Box size={24} />
        </div>
        <div>
          <p className="text-sm text-slate-500 font-medium">Palettes</p>
          <p className="text-2xl font-bold text-slate-800">{paletteCount}</p>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex items-center space-x-4">
        <div className={`p-3 rounded-lg ${errorCount > 0 ? 'bg-rose-100 text-rose-600' : 'bg-slate-100 text-slate-400'}`}>
          <AlertTriangle size={24} />
        </div>
        <div>
          <p className="text-sm text-slate-500 font-medium">Anomalies</p>
          <p className={`text-2xl font-bold ${errorCount > 0 ? 'text-rose-600' : 'text-slate-800'}`}>{errorCount}</p>
        </div>
      </div>
    </div>
  );
};