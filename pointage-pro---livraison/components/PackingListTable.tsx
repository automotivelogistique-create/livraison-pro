import React, { useMemo } from 'react';
import { DeliverySession, Article } from '../types';

interface PackingListTableProps {
  session: DeliverySession;
  articles: Article[];
  invoiceNumber?: string;
}

export const PackingListTable: React.FC<PackingListTableProps> = ({
  session,
  articles,
  invoiceNumber,
}) => {
  const articleMap = useMemo(() => {
    const map = new Map<string, Article>();
    articles.forEach(a => map.set(a.code, a));
    return map;
  }, [articles]);

  const rows = useMemo(() => {
    if (!session.invoiceItems || session.invoiceItems.length === 0) return [];
    return session.invoiceItems.map((inv) => {
      const article = articleMap.get(inv.cableCode);
      const weightPerUnit = article?.weight ?? 0;
      const qtyDelivered = session.scannedItems
        ?.filter(s => s.cableCode === inv.cableCode && s.orderNumber === inv.orderNumber)
        .reduce((sum, s) => sum + s.quantity, 0) ?? 0;
      const totalWeight = qtyDelivered * weightPerUnit;
      return {
        cableCode: inv.cableCode,
        designation: article?.designation ?? '—',
        nbColis: 1, // default 1 colis per row
        qtyPerColis: qtyDelivered,
        qtyTotal: qtyDelivered,
        orderNumber: inv.orderNumber || '—',
        weightPerUnit,
        totalWeight,
      };
    });
  }, [session.invoiceItems, session.scannedItems, articleMap]);

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        nbColis: acc.nbColis + r.nbColis,
        qtyTotal: acc.qtyTotal + r.qtyTotal,
        totalWeight: acc.totalWeight + r.totalWeight,
      }),
      { nbColis: 0, qtyTotal: 0, totalWeight: 0 }
    );
  }, [rows]);

  if (rows.length === 0) {
    return (
      <div className="pl-table">
        <div className="text-center text-slate-400 py-12">
          Aucune ligne de facture dans cette session.
        </div>
      </div>
    );
  }

  return (
    <div className="pl-table">
      <table>
        <thead>
          <tr>
            <th className="pl-th-ref">RÉFÉRENCE / CODICE</th>
            <th className="pl-th-num">N° COLIS / COLLI</th>
            <th className="pl-th-num">QTÉ / COLIS</th>
            <th className="pl-th-num">QTÉ TOTALE</th>
            <th className="pl-th-num">N° ORDRE / ORDINE</th>
            <th className="pl-th-num">POIDS / PESO</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={`${row.cableCode}-${row.orderNumber}`}>
              <td className="pl-td-code">{row.cableCode}</td>
              <td className="pl-td-num">{row.nbColis}</td>
              <td className="pl-td-num">{row.qtyPerColis}</td>
              <td className="pl-td-total">{row.qtyTotal}</td>
              <td className="pl-td-num">{row.orderNumber}</td>
              <td className="pl-td-weight">{row.totalWeight.toFixed(2)} kg</td>
            </tr>
          ))}
          <tr className="pl-totals-row">
            <td className="pl-td-ref">
              TOTAL / TOTALE <span>(Facture {invoiceNumber || '—'})</span>
            </td>
            <td className="pl-td-num pl-bold">{totals.nbColis}</td>
            <td className="pl-td-num">—</td>
            <td className="pl-td-total pl-bold">{totals.qtyTotal}</td>
            <td className="pl-td-num">—</td>
            <td className="pl-td-weight pl-bold">{totals.totalWeight.toFixed(2)} kg</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};
