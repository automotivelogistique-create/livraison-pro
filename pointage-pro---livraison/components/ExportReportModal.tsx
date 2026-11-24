import React, { useState, useMemo, useCallback } from 'react';
import { X, Download, FileText, FileSpreadsheet, Loader2, CheckCircle, AlertTriangle, Package } from 'lucide-react';
import { ReconciliationStatus, Article, ScannedItem, ColisGroupLine, DeliverySession } from '../types';
import { useAlertDialog } from './AlertDialog';
import { getArticleByCode } from '../services/articles';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';

interface ExportReportModalProps {
  open: boolean;
  onClose: () => void;
  reconciliationData: ReconciliationStatus[];
  articles: Article[];
  scannedItems: ScannedItem[];
  activeSession: DeliverySession | null;
  currentPalette: string;
  ALL_PALETTES: string;
  colisMap: Record<string, ColisGroupLine[]>;
}

const STATUSES = ['MATCH', 'MISSING', 'EXTRA', 'PARTIAL'] as const;
type Status = typeof STATUSES[number];

interface ExportRowData {
  cableCode: string;
  designation: string;
  category: string;
  orderNumber: string;
  palette: string;
  paletteNum: string;
  orderExpected: number;
  orderScanned: number;
  orderDiff: number;
  orderStatus: Status;
  totalQty: number;
  nbColis: number;
  qtyPerColis: number;
}

const StatCard = ({ label, value, color, icon }: { label: string; value: number; color: string; icon: React.ReactNode }) => (
  <div className={`bg-white p-3 rounded-xl shadow-sm border border-slate-200 flex items-center gap-3 ${color}`}>
    <div className="p-2 rounded-lg bg-white/50">{icon}</div>
    <div>
      <p className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">{label}</p>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
    </div>
  </div>
);

const getGroupedData = (
  reconciliationData: ReconciliationStatus[],
  articles: Article[],
  scannedItems: ScannedItem[],
  currentPalette: string,
  colisMap: Record<string, ColisGroupLine[]>
) => {
  const articleGroups = new Map<string, ReconciliationStatus[]>();

  const filteredData = reconciliationData.filter(row => {
    if (!reconciliationData || reconciliationData.length === 0) return false;
    if (currentPalette && currentPalette !== 'TOUTES') {
      const key = `${row.item.cableCode}-${row.item.orderNumber}`;
      const hasScan = scannedItems?.some(s =>
        `${s.cableCode}-${s.orderNumber}` === key && s.paletteId === currentPalette
      );
      const hasColis = (colisMap[key] || []).some(l => l.palette === currentPalette);
      if (!hasScan && !hasColis) return false;
    }
    return true;
  });

  filteredData.forEach(row => {
    const cableCode = row.item.cableCode;
    if (!articleGroups.has(cableCode)) {
      articleGroups.set(cableCode, []);
    }
    articleGroups.get(cableCode)!.push(row);
  });

  const rowKey = (row: ReconciliationStatus): string => `${row.item.cableCode}-${row.item.orderNumber}`;
  const getScannedQty = (row: ReconciliationStatus): number => {
    const key = rowKey(row);
    return scannedItems
      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)
      .reduce((acc, s) => acc + s.quantity, 0);
  };

  // Helper to get colis for an article from colisMap
  const getColisForArticle = (cableCode: string): { line: ColisGroupLine; orderNumber: string }[] => {
    const result: { line: ColisGroupLine; orderNumber: string }[] = [];
    Object.entries(colisMap).forEach(([key, lines]) => {
      const parts = key.split('-');
      if (parts.length >= 2) {
        const orderNumber = parts[parts.length - 1];
        const lineCableCode = parts.slice(0, -1).join('-');
        if (lineCableCode === cableCode) {
          lines.forEach(line => {
            result.push({ line, orderNumber });
          });
        }
      }
    });
    return result;
  };

  return Array.from(articleGroups.entries())
    .flatMap(([cableCode, rows]) => {
      const article = articles.find(a => a.code === cableCode);
      const designation = article?.designation || '';
      const category = article?.category || '';
      
      // Group rows by orderNumber
      const orderGroups = new Map<string, ReconciliationStatus[]>();
      rows.forEach(row => {
        const orderNumber = row.item.orderNumber;
        if (!orderGroups.has(orderNumber)) {
          orderGroups.set(orderNumber, []);
        }
        orderGroups.get(orderNumber)!.push(row);
      });
      
      // Get colis for this article
      const articleColis = getColisForArticle(cableCode);
      
      // Group colis by orderNumber then palette
      const colisByOrderAndPalette = new Map<string, Map<string, { line: ColisGroupLine; orderNumber: string }[]>>();
      
      articleColis.forEach(({ line, orderNumber }) => {
        const paletteKey = (line.palette || '').trim() || 'Sans palette';
        if (!colisByOrderAndPalette.has(orderNumber)) {
          colisByOrderAndPalette.set(orderNumber, new Map());
        }
        const paletteMap = colisByOrderAndPalette.get(orderNumber)!;
        if (!paletteMap.has(line.palette || 'Sans palette')) {
          paletteMap.set(line.palette || 'Sans palette', []);
        }
        paletteMap.get(line.palette || 'Sans palette')!.push({ line, orderNumber });
      });
      
      const exportRows: ExportRowData[] = [];
      
      // For each order, create rows per palette
      Array.from(orderGroups.entries())
        .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
        .forEach(([orderNumber, orderRows]) => {
          const orderExpected = orderRows.reduce((sum, r) => sum + r.item.expectedQuantity, 0);
          const orderScanned = orderRows.reduce((sum, r) => sum + getScannedQty(r), 0);
          const orderDiff = orderScanned - orderExpected;
          
          const orderStatus: Status = 
            orderScanned === orderExpected ? 'MATCH' :
            orderScanned > orderExpected ? 'EXTRA' :
            orderScanned === 0 ? 'MISSING' : 'PARTIAL';
          
          // Get palettes for this order
          const paletteMap = colisByOrderAndPalette.get(orderNumber) || new Map();
          
          if (paletteMap.size === 0) {
            // No colis data for this order, create one row without palette info
            exportRows.push({
              cableCode,
              designation: articles.find(a => a.code === cableCode)?.designation || '',
              category: articles.find(a => a.code === cableCode)?.category || '',
              orderNumber,
              palette: '—',
              paletteNum: '—',
              orderExpected,
              orderScanned,
              orderDiff: orderScanned - orderExpected,
              orderStatus,
              totalQty: 0,
              nbColis: 0,
              qtyPerColis: 0,
            });
          } else {
            // One row per palette for this order
            Array.from(paletteMap.entries())
              .sort(([a], [b]) => a.localeCompare(b))
              .forEach(([palette, entries]) => {
                const totalQty = entries.reduce((sum, e) => sum + e.line.nbColis * e.line.qtyPerColis, 0);
                const nbColis = entries.reduce((sum, e) => sum + e.line.nbColis, 0);
                const qtyPerColis = entries.length > 0 ? entries[0].line.qtyPerColis : 0;
                const paletteNum = palette.replace(/^PAL-?/i, '');
                
                exportRows.push({
                  cableCode,
                  designation: articles.find(a => a.code === cableCode)?.designation || '',
                  category: articles.find(a => a.code === cableCode)?.category || '',
                  orderNumber,
                  palette,
                  paletteNum,
                  orderExpected,
                  orderScanned,
                  orderDiff: orderScanned - orderExpected,
                  orderStatus: orderScanned === orderExpected ? 'MATCH' :
                              orderScanned > orderExpected ? 'EXTRA' :
                              orderScanned === 0 ? 'MISSING' : 'PARTIAL',
                  totalQty,
                  nbColis,
                  qtyPerColis,
                });
              });
          }
        });
      
      return exportRows;
    })
    .sort((a, b) => {
      // Sort by cableCode, then orderNumber, then palette
      if (a.cableCode !== b.cableCode) return a.cableCode.localeCompare(b.cableCode, undefined, { numeric: true });
      if (a.orderNumber !== b.orderNumber) return a.orderNumber.localeCompare(b.orderNumber, undefined, { numeric: true });
      return a.palette.localeCompare(b.palette);
    });
};

export const ExportReportModal: React.FC<ExportReportModalProps> = ({
  open,
  onClose,
  reconciliationData,
  articles,
  scannedItems,
  activeSession,
  currentPalette,
  ALL_PALETTES,
  colisMap,
}) => {
  const { showAlert } = useAlertDialog();
  const [isGenerating, setIsGenerating] = useState(false);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'excel'>('pdf');

  const rowKey = (row: ReconciliationStatus): string => `${row.item.cableCode}-${row.item.orderNumber}`;
  const getScannedQty = (row: ReconciliationStatus): number => {
    const key = rowKey(row);
    return scannedItems
      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)
      .reduce((acc, s) => acc + s.quantity, 0);
  };
  const getDesignation = (row: ReconciliationStatus): string => {
    const article = articles.find(a => a.code === row.item.cableCode);
    return article?.designation || '';
  };
  const getRowDiff = (row: ReconciliationStatus): number => getScannedQty(row) - row.item.expectedQuantity;
  const getRowStatus = (row: ReconciliationStatus): ReconciliationStatus['status'] => {
    const sq = getScannedQty(row);
    if (sq === row.item.expectedQuantity) return 'MATCH';
    if (sq > row.item.expectedQuantity) return 'EXTRA';
    if (sq === 0) return 'MISSING';
    return 'PARTIAL';
  };

  const groupedData = useMemo(() => 
    getGroupedData(reconciliationData, articles, scannedItems, currentPalette, colisMap),
    [reconciliationData, articles, scannedItems, currentPalette, colisMap]
  );

  const generatePDF = async () => {
    setIsGenerating(true);
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF('p', 'mm', 'a4');

      doc.setFontSize(18);
      doc.setFont('helvetica', 'bold');
      doc.text('Rapport de Rapprochement - Livraison', 14, 20);

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      const session = activeSession;
      doc.text(`Client: ${session?.client || 'N/A'}`, 14, 30);
      doc.text(`Date: ${session?.date || new Date().toLocaleDateString('fr-FR')}`, 14, 36);
      doc.text(`Palette: ${currentPalette === 'TOUTES' ? 'Toutes' : currentPalette}`, 14, 42);
      doc.text(`Date d'impression: ${format(new Date(), 'dd/MM/yyyy HH:mm', { locale: fr })}`, 14, 48);

      let y = 55;
      const pageHeight = 297;
      const margin = 14;

      const colWidths = [18, 18, 16, 14, 14, 12, 12, 16];
      const headers = ['Code genre', 'Code article', 'N° ordre', 'Attendu', 'Total', 'Palette', 'Écart', 'Status'];

      doc.setFillColor(243, 244, 246);
      doc.rect(margin, y, 182, 8, 'F');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      let x = margin + 1;
      headers.forEach((h, i) => {
        doc.text(h, x + 1, y + 5.5);
        x += colWidths[i];
      });
      y += 10;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);

      let currentCableCode = '';
      let firstRowOfArticle = true;

      groupedData.forEach((rowData, index) => {
        if (y > pageHeight - 30) {
          doc.addPage();
          y = margin;
          firstRowOfArticle = true;
        }

        // Add article header when cableCode changes
        if (rowData.cableCode !== currentCableCode) {
          if (index > 0) {
            y += 3; // spacing between articles
          }
          if (y > pageHeight - 30) {
            doc.addPage();
            y = margin;
          }
          
          doc.setFillColor(243, 244, 246);
          doc.rect(margin, y, 182, 8, 'F');
          doc.setFontSize(7);
          doc.setFont('helvetica', 'bold');
          doc.text(`${rowData.cableCode} - ${rowData.designation}`, margin + 2, y + 5.5);
          y += 10;
          
          currentCableCode = rowData.cableCode;
          firstRowOfArticle = true;
        }

        if (y > pageHeight - 10) {
          doc.addPage();
          y = margin;
          // Re-draw header on new page
          doc.setFillColor(243, 244, 246);
          doc.rect(margin, y, 182, 8, 'F');
          doc.setFontSize(7);
          doc.setFont('helvetica', 'bold');
          x = margin + 1;
          headers.forEach((h, i) => {
            doc.text(h, x + 1, y + 5.5);
            x += colWidths[i];
          });
          y += 10;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6);
        }

        const paletteNum = rowData.paletteNum;
        const orderExpected = rowData.orderExpected;
        const totalQty = rowData.totalQty;
        const orderDiff = rowData.orderDiff;
        
        const statusLabel = rowData.orderStatus === 'MATCH' ? 'OK' : 
                          rowData.orderStatus === 'MISSING' ? 'Manquant' : 
                          rowData.orderStatus === 'EXTRA' ? 'Surplus' : 'Partiel';

        const rowDataArr = [
          rowData.category || '',        // Code genre
          firstRowOfArticle ? rowData.cableCode : '', // Code article (only first row)
          rowData.orderNumber,           // N° ordre
          rowData.orderExpected.toString(), // Attendu
          rowData.totalQty.toString(),   // Total
          rowData.paletteNum,            // Palette (no PAL-)
          rowData.orderDiff > 0 ? `+${rowData.orderDiff}` : rowData.orderDiff.toString(), // Écart
          rowData.orderStatus === 'MATCH' ? 'OK' : 
            rowData.orderStatus === 'MISSING' ? 'Manquant' : 
            rowData.orderStatus === 'EXTRA' ? 'Surplus' : 'Partiel'  // Status
        ];

        let x = margin + 1;
        rowDataArr.forEach((cell, i) => {
          doc.text(cell.toString(), x + 1, y + 4);
          x += colWidths[i];
        });
        y += 7;
        firstRowOfArticle = false;
      });

      if (y > pageHeight - 30) {
        doc.addPage();
        y = margin;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('TOTAUX', margin + 1, y + 5);

      doc.save(`Rapport_Rapprochement_${activeSession?.id || 'session'}_${format(new Date(), 'yyyyMMdd_HHmm')}.pdf`);
      showAlert('Rapport PDF généré avec succès !');
    } catch (error) {
      console.error('Error generating PDF:', error);
      showAlert('Erreur lors de la génération du PDF');
    } finally {
      setIsGenerating(false);
    }
  };

  const generateExcel = async () => {
    setIsGenerating(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const rows = [];
      // Column order: Code genre, Code article, N° ordre, Attendu, Total, Palette, Écart, Status
      rows.push([
        'Code genre', 'Code article', 'N° ordre', 'Attendu', 'Total', 'Palette', 'Écart', 'Status'
      ]);

      const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [];
      let currentRow = 1;

      groupedData.forEach((rowData, index) => {
        const paletteNum = rowData.paletteNum;
        const orderExpected = rowData.orderExpected;
        const totalQty = rowData.totalQty;
        const orderDiff = rowData.orderDiff;
        
        const statusLabel = rowData.orderStatus === 'MATCH' ? 'OK' : 
                          rowData.orderStatus === 'MISSING' ? 'Manquant' : 
                          rowData.orderStatus === 'EXTRA' ? 'Surplus' : 'Partiel';

        rows.push([
          rowData.category || '',        // Code genre
          rowData.cableCode,             // Code article
          rowData.orderNumber,           // N° ordre
          rowData.orderExpected,         // Attendu
          rowData.totalQty,              // Total
          rowData.paletteNum,            // Palette (no PAL-)
          rowData.orderDiff > 0 ? `+${rowData.orderDiff}` : rowData.orderDiff.toString(), // Écart
          rowData.orderStatus === 'MATCH' ? 'OK' : 
            rowData.orderStatus === 'MISSING' ? 'Manquant' : 
            rowData.orderStatus === 'EXTRA' ? 'Surplus' : 'Partiel'  // Status
        ]);

        // Track merges for Code genre (col 0) and Code article (col 1) across same cableCode
        // We'll add merges after processing all rows for this cableCode
      });

      // Add merges for Code genre (col 0) and Code article (col 1) across same cableCode
      // Also merge N° ordre (col 2), Écart (col 6), Status (col 7) when same orderNumber within same cableCode
      let startRow = 1;
      for (let i = 0; i < groupedData.length; ) {
        const cableCode = groupedData[i].cableCode;
        let j = i;
        while (j < groupedData.length && groupedData[j].cableCode === cableCode) {
          j++;
        }
        const cableEndRow = startRow + (j - i) - 1;
        
        // Merge Code genre (col 0) and Code article (col 1) for entire cableCode group
        if (j - i > 1) {
          merges.push({ s: { r: startRow, c: 0 }, e: { r: cableEndRow, c: 0 } });
          merges.push({ s: { r: startRow, c: 1 }, e: { r: cableEndRow, c: 1 } });
        }
        
        // Within this cableCode group, find orderNumber groups and merge N° ordre, Écart, Status
        let orderStartRow = startRow;
        for (let k = i; k < j; ) {
          const orderNumber = groupedData[k].orderNumber;
          let l = k;
          while (l < j && groupedData[l].orderNumber === orderNumber) {
            l++;
          }
          const orderEndRow = orderStartRow + (l - k) - 1;
          
          if (l - k > 1) {
            // Merge N° ordre (col 2) for same orderNumber
            merges.push({ s: { r: orderStartRow, c: 2 }, e: { r: orderEndRow, c: 2 } });
            // Merge Écart (col 6) for same orderNumber
            merges.push({ s: { r: orderStartRow, c: 6 }, e: { r: orderEndRow, c: 6 } });
            // Merge Status (col 7) for same orderNumber
            merges.push({ s: { r: orderStartRow, c: 7 }, e: { r: orderEndRow, c: 7 } });
          }
          orderStartRow = orderEndRow + 1;
          k = l;
        }
        
        startRow = cableEndRow + 1;
        i = j;
      }

      const ws = XLSX.utils.aoa_to_sheet(rows);
      
      // Apply merges
      if (merges.length > 0) {
        ws['!merges'] = merges;
      }

      // Set column widths
      ws['!cols'] = [
        { wch: 15 },  // Code genre
        { wch: 15 },  // Code article
        { wch: 15 },  // N° ordre
        { wch: 12 },  // Attendu
        { wch: 12 },  // Total
        { wch: 12 },  // Palette
        { wch: 12 },  // Écart
        { wch: 12 },  // Status
      ];

      XLSX.utils.book_append_sheet(wb, ws, 'Rapprochement');
      XLSX.writeFile(wb, `Rapport_Rapprochement_${activeSession?.id || 'session'}_${format(new Date(), 'yyyyMMdd_HHmm')}.xlsx`);
      showAlert('Rapport Excel généré avec succès !');
    } catch (error) {
      console.error('Error generating Excel:', error);
      showAlert('Erreur lors de la génération du fichier Excel');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExport = useCallback(async () => {
    if (exportFormat === 'pdf') {
      await generatePDF();
    } else {
      await generateExcel();
    }
  }, [exportFormat, generatePDF, generateExcel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <FileText size={20} className="text-indigo-600" /> Rapport de Rapprochement Détaillé
          </h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 md:p-5 space-y-4 overflow-auto flex-1">
          {/* Session Info */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="text-slate-500 text-xs uppercase tracking-wide">Client</p>
                <p className="font-semibold text-slate-900">{activeSession?.client || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs uppercase tracking-wide">Date</p>
                <p className="font-medium text-slate-900">{activeSession?.date || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs uppercase tracking-wide">Palette</p>
                <p className="font-medium text-slate-900">{currentPalette === 'TOUTES' ? 'Toutes' : currentPalette}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs uppercase tracking-wide">Statut Session</p>
                <p className="font-medium text-slate-900">{activeSession?.closed ? 'Clôturée' : 'En cours'}</p>
              </div>
            </div>
          </div>

          {/* Summary Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Total Articles" value={groupedData.length} color="bg-indigo-100 text-indigo-700" icon={<Package size={16} className="text-indigo-600" />} />
            <StatCard label="Conformes (OK)" value={groupedData.filter(g => g.status === 'MATCH').length} color="bg-emerald-100 text-emerald-700" icon={<CheckCircle size={16} className="text-emerald-600" />} />
            <StatCard label="Manquants" value={groupedData.filter(g => g.status === 'MISSING').length} color="bg-rose-100 text-rose-700" icon={<AlertTriangle size={16} className="text-rose-600" />} />
            <StatCard label="Surplus" value={groupedData.filter(g => g.status === 'EXTRA').length} color="bg-purple-100 text-purple-700" icon={<Package size={16} className="text-purple-600" />} />
          </div>

          {/* Preview Table */}
          <div className="max-h-[400px] overflow-auto border border-slate-200 rounded-xl">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase bg-slate-50 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left">Code genre</th>
                  <th className="px-3 py-2 text-left">Code article</th>
                  <th className="px-3 py-2 text-center">N° ordre</th>
                  <th className="px-3 py-2 text-center">Attendu</th>
                  <th className="px-3 py-2 text-center">Total</th>
                  <th className="px-3 py-2 text-center">Palette</th>
                  <th className="px-3 py-2 text-center">Écart</th>
                  <th className="px-3 py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedData.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Aucune donnée</td>
                  </tr>
                ) : (
                  groupedData.map((rowData, index) => {
                    const statusLabel = rowData.orderStatus === 'MATCH' ? 'OK' : 
                                      rowData.orderStatus === 'MISSING' ? 'Manquant' : 
                                      rowData.orderStatus === 'EXTRA' ? 'Surplus' : 'Partiel';

                    return (
                      <tr key={`${rowData.cableCode}-${rowData.orderNumber}-${rowData.palette}-${index}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono text-slate-900">{rowData.category || '—'}</td>
                        <td className="px-3 py-2 text-slate-900 max-w-xs truncate">{rowData.cableCode}</td>
                        <td className="px-3 py-2 text-center font-mono">{rowData.orderNumber}</td>
                        <td className="px-3 py-2 text-center tabular-nums">{rowData.orderExpected}</td>
                        <td className="px-3 py-2 text-center tabular-nums font-bold">{rowData.totalQty > 0 ? rowData.totalQty : '—'}</td>
                        <td className="px-3 py-2 text-center font-mono text-xs">{rowData.paletteNum}</td>
                        <td className="px-3 py-2 text-center tabular-nums">
                          <span className={rowData.orderDiff > 0 ? 'text-emerald-600' : rowData.orderDiff < 0 ? 'text-rose-600' : 'text-slate-600'}>
                            {rowData.orderDiff > 0 ? '+' : ''}{rowData.orderDiff}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            rowData.orderStatus === 'MATCH' ? 'bg-emerald-100 text-emerald-700' :
                            rowData.orderStatus === 'MISSING' ? 'bg-rose-100 text-rose-700' :
                            rowData.orderStatus === 'EXTRA' ? 'bg-purple-100 text-purple-700' :
                            'bg-amber-100 text-amber-700'
                          }`}>
                            {statusLabel}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Export Buttons */}
          <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
            <button
              onClick={() => { setExportFormat('excel'); handleExport(); }}
              disabled={isGenerating}
              className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium text-sm flex items-center gap-2 transition-colors min-h-[44px]"
            >
              <FileSpreadsheet size={16} /> Exporter Excel
            </button>
            <button
              onClick={() => { setExportFormat('pdf'); handleExport(); }}
              disabled={isGenerating}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium text-sm flex items-center gap-2 transition-colors min-h-[44px]"
            >
              <FileText size={16} /> Exporter PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ExportReportModal;