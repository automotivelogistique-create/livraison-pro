import React, { useMemo } from 'react';
import { DeliverySession, Article } from '../types';

interface PackingListTableProps {
  session: DeliverySession;
  articles: Article[];
}

export const PackingListTable: React.FC<PackingListTableProps> = ({
  session,
  articles,
}) => {
  const articleMap = useMemo(() => {
    const map = new Map<string, Article>();
    articles.forEach(a => map.set(a.code, a));
    return map;
  }, [articles]);

  const rows = useMemo(() => {
    if (!session.invoiceItems || session.invoiceItems.length === 0) return [];
    return session.invoiceItems.map((inv, idx) => {
      const article = articleMap.get(inv.cableCode);
      const weightPerUnit = article?.weight ?? 0;
      const qtyDelivered = session.scannedItems
        ?.filter(s => s.cableCode === inv.cableCode && s.orderNumber === inv.orderNumber)
        .reduce((sum, s) => sum + s.quantity, 0) ?? 0;
      const totalWeight = qtyDelivered * weightPerUnit;
      return {
        idx: idx + 1,
        cableCode: inv.cableCode,
        designation: article?.designation ?? inv.designation ?? '—',
        qtyOrdered: inv.expectedQuantity,
        qtyDelivered,
        weightPerUnit,
        totalWeight: Math.round(totalWeight * 1000) / 1000,
        orderNumber: inv.orderNumber,
      };
    });
  }, [session.invoiceItems, session.scannedItems, articleMap]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        qtyOrdered: acc.qtyOrdered + r.qtyOrdered,
        qtyDelivered: acc.qtyDelivered + r.qtyDelivered,
        totalWeight: acc.totalWeight + r.totalWeight,
      }),
      { qtyOrdered: 0, qtyDelivered: 0, totalWeight: 0 }
    );
  }, [rows]);

  if (rows.length === 0) {
    return (
      <div className="pp-packing-table">
        <div className="text-center text-slate-400 py-12">
          Aucune ligne de facture dans cette session.
        </div>
      </div>
    );
  }

  return (
    <div className="pp-packing-table bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="pp-table-header">
            <tr>
              <th className="px-4 py-3 text-left font-semibold text-slate-600 w-12">#</th>
              <th className="px-4 py-3 text-left font-semibold text-slate-600">Code câble</th>
              <th className="px-4 py-3 text-left font-semibold text-slate-600">Désignation</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600 w-28">Qté cmd</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600 w-28">Qté livrée</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600 w-28">Poids u. (kg)</th>
              <th className="px-4 py-3 text-right font-semibold text-slate-600 w-32">Poids total (kg)</th>
              <th className="px-4 py-3 text-left font-semibold text-slate-600 w-28">N° Ordre</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, i) => (
              <tr key={`${row.cableCode}-${row.orderNumber}`} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                <td className="px-4 py-3 text-slate-500">{row.idx}</td>
                <td className="px-4 py-3 font-mono text-slate-800">{row.cableCode}</td>
                <td className="px-4 py-3 text-slate-700">{row.designation}</td>
                <td className="px-4 py-3 text-right text-slate-600">{row.qtyOrdered}</td>
                <td className="px-4 py-3 text-right font-medium text-pp-primaryBtn">{row.qtyDelivered}</td>
                <td className="px-4 py-3 text-right text-slate-600">{row.weightPerUnit.toFixed(3)}</td>
                <td className="px-4 py-3 text-right font-semibold text-slate-800">{row.totalWeight.toFixed(3)}</td>
                <td className="px-4 py-3 text-slate-500 font-mono text-xs">{row.orderNumber}</td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-semibold">
              <td className="px-4 py-3" colSpan={3}>TOTAUX</td>
              <td className="px-4 py-3 text-right text-slate-700">{totals.qtyOrdered}</td>
              <td className="px-4 py-3 text-right text-pp-primaryBtn">{totals.qtyDelivered}</td>
              <td className="px-4 py-3 text-right text-slate-500">—</td>
              <td className="px-4 py-3 text-right text-slate-800">{totals.totalWeight.toFixed(3)}</td>
              <td className="px-4 py-3"></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
