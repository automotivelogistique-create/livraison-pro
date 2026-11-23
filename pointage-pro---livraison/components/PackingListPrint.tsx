import React, { useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DeliverySession, Article, Client, Expediteur } from '../types';
import { PackingListHeader } from './PackingListHeader';
import { PackingListTable } from './PackingListTable';
import { useAlertDialog } from './AlertDialog';

interface PackingListPrintProps {
  session: DeliverySession;
  articles: Article[];
  clients: Client[];
  expediteurs: Expediteur[];
  selectedExpediteurId: string;
  selectedClientId: string;
  onExpediteurChange: (id: string) => void;
  onClientChange: (id: string) => void;
  paletteNumber: string;
  onPaletteNumberChange: (value: string) => void;
  invoiceNumber: string;
  onInvoiceNumberChange: (value: string) => void;
  onClose: () => void;
  onPrint: () => void;
  onExportPdf: () => void;
}

export const PackingListPrint: React.FC<PackingListPrintProps> = ({
  session,
  articles,
  clients,
  expediteurs,
  selectedExpediteurId,
  selectedClientId,
  onExpediteurChange,
  onClientChange,
  paletteNumber,
  onPaletteNumberChange,
  invoiceNumber,
  onInvoiceNumberChange,
  onClose,
  onPrint,
  onExportPdf,
}) => {
  const { showAlert } = useAlertDialog();

  const exp = expediteurs.find(e => e.id === selectedExpediteurId);
  const cli = clients.find(c => c.id === selectedClientId);

  const effectivePalette = paletteNumber || (session.paletteId ? session.paletteId.replace('PAL-', '') : '');
  const effectiveInvoice = invoiceNumber || session.invoiceNumber || '';

  const handleExportPdf = async () => {
    try {
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 45;
      const innerW = pageWidth - 2 * margin;
      let y = margin;

      // ── Navy header banner ─────────────────────────────────────────
      const headerH = 68;
      doc.setFillColor(30, 58, 95); // #1e3a5f
      doc.rect(0, 0, pageWidth, headerH, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(16);
      doc.setFont('helvetica', 'bold');
      doc.text('LISTE DE COLISAGE / DISTINTA DI IMBALLAGGIO', pageWidth / 2, y + 20, { align: 'center' });
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(180, 200, 230);
      doc.text('Document d\'accompagnement export — Documento di trasporto', pageWidth / 2, y + 34, { align: 'center' });

      // Date & Palette (right side of navy banner)
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(255, 255, 255);
      const rightDateY = y + 18;
      doc.text('Date :', margin + innerW - 130, rightDateY);
      doc.setFont('helvetica', 'normal');
      const dStr = session.date
        ? (() => { try { return new Date(session.date).toLocaleDateString('fr-FR'); } catch { return session.date; } })()
        : new Date().toLocaleDateString('fr-FR');
      doc.text(dStr, margin + innerW - 50, rightDateY);
      doc.setFont('helvetica', 'bold');
      doc.text('Palette N° :', margin + innerW - 130, rightDateY + 14);
      doc.setFont('helvetica', 'normal');
      doc.text(effectivePalette || '—', margin + innerW - 50, rightDateY + 14);
      y += headerH + 10;

      // ── Expéditeur & Destinataire (deux colonnes) ────────────────
      const colW = (innerW - 16) / 2;
      const sectionH = 72;

      // --- Gauche: EXPÉDITEUR ---
      doc.setFillColor(239, 246, 255); // blue-50
      doc.roundedRect(margin, y, colW, sectionH, 2, 2, 'F');
      doc.setDrawColor(147, 197, 253);
      doc.roundedRect(margin, y, colW, sectionH, 2, 2, 'S');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 58, 95);
      doc.text('EXPEDITEUR / MITTENDE', margin + 6, y + 12);
      doc.line(margin + 6, y + 16, margin + colW - 6, y + 16);
      y += 22;
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 25, 47);
      doc.text(exp?.name || '— NON DEFINI —', margin + 6, y);
      y += 12;
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      if (exp?.address) { doc.text(exp.address, margin + 6, y); y += 10; }
      if (exp?.city)   { doc.text(exp.city,   margin + 6, y); y += 10; }
      if (exp?.phone)  { doc.text('Tel: ' + exp.phone, margin + 6, y); y += 10; }
      y += 4;

      // --- Droite: DESTINATAIRE ---
      doc.setFillColor(239, 246, 255);
      doc.roundedRect(margin + colW + 16, y - sectionH + 22, colW, sectionH, 2, 2, 'F');
      doc.setDrawColor(147, 197, 253);
      doc.roundedRect(margin + colW + 16, y - sectionH + 22, colW, sectionH, 2, 2, 'S');
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 58, 95);
      doc.text('DESTINATAIRE / DESTINATARIO', margin + colW + 22, y - sectionH + 34);
      doc.line(margin + colW + 22, y - sectionH + 38, margin + colW + colW - 6 + 16, y - sectionH + 38);
      y -= sectionH - 44;
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 25, 47);
      doc.text(cli?.name || '— NON DEFINI —', margin + colW + 22, y);
      y += 12;
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      if (cli?.address) { doc.text('Adresse : ' + cli.address, margin + colW + 22, y); y += 10; }
      else               { doc.text('Adresse : —',            margin + colW + 22, y); y += 10; }
      doc.text('Ville : ' + (cli?.city || '—'), margin + colW + 22, y); y += 10;
      doc.setFont('helvetica', 'bold');
      doc.text('Pays / Paese : France', margin + colW + 22, y);
      y += 14;

      // ── Ligne réfs Palette & Facture ───────────────────────────────
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.5);
      doc.line(margin, y, pageWidth - margin, y);
      y += 10;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('FACTURE N°', pageWidth - margin - 60, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 41, 59);
      doc.text(effectiveInvoice || '—', pageWidth - margin - 6, y, { align: 'right' });
      y += 14;

      // ── Tableau articles ───────────────────────────────────────────
      const tableRows = (session.invoiceItems || []).map((inv) => {
        const article = articles.find(a => a.code === inv.cableCode);
        const weightPerUnit = article?.weight ?? 0;
        const qtyDelivered = session.scannedItems
          ?.filter(s => s.cableCode === inv.cableCode && s.orderNumber === inv.orderNumber)
          .reduce((sum, s) => sum + s.quantity, 0) ?? 0;
        const totalWeight = qtyDelivered * weightPerUnit;
        return [inv.cableCode, String(qtyDelivered), String(qtyDelivered), inv.orderNumber || '—', weightPerUnit.toFixed(2)];
      });

      if (tableRows.length > 0) {
        autoTable(doc, {
          startY: y,
          head: [['RÉFÉRENCE / CODICE', 'N° COLIS/COLLI', 'QTÉ/COLIS', 'QTÉ TOTALE', 'N° ORDRE/ORDINE', 'POIDS/PESO']],
          body: tableRows,
          theme: 'plain',
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [71, 85, 105],
            fontStyle: 'bold',
            fontSize: 8,
            halign: 'center',
            cellPadding: 3,
          },
          bodyStyles: {
            fontSize: 8,
            textColor: [51, 65, 85],
            halign: 'center',
            cellPadding: 2,
          },
          columnStyles: {
            0: { halign: 'left', cellWidth: 50 },
            1: { halign: 'center', cellWidth: 24 },
            2: { halign: 'center', cellWidth: 28 },
            3: { halign: 'right', cellWidth: 32, fontStyle: 'semibold' as any },
            4: { halign: 'left', cellWidth: 44 },
            5: { halign: 'right', cellWidth: 36, fontStyle: 'semibold' as any },
          },
          didParseCell: (data: any) => {
            if (data.section === 'body' && data.row.index === tableRows.length - 1) {
              data.cell.styles.fillColor = [248, 250, 252];
              data.cell.styles.fontStyle = 'bold';
            }
          },
          margin: { left: margin, right: margin },
        });
        y = (doc as any).lastAutoTable.finalY + 10;
      }

      // Total row
      const totals = tableRows.reduce(
        (acc, row) => ({
          nbColis: acc.nbColis + Number(row[1]),
          qtyTotal: acc.qtyTotal + Number(row[3]),
          totalWeight: acc.totalWeight + Number(row[4]),
        }),
        { nbColis: 0, qtyTotal: 0, totalWeight: 0 }
      );
      doc.setDrawColor(51, 65, 85);
      doc.setLineWidth(1.5);
      doc.line(margin, y - 3, pageWidth - margin, y - 3);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 25, 47);
      doc.text(`TOTAL / TOTALE`, margin, y + 8);
      doc.setFont('helvetica', 'normal');
      doc.text(String(totals.nbColis), margin + 85, y + 8, { align: 'right' });
      doc.text('', margin + 115, y + 8);
      doc.text(String(totals.qtyTotal), margin + 155, y + 8, { align: 'right' });
      doc.text(totals.totalWeight.toFixed(2) + ' kg', pageWidth - margin, y + 8, { align: 'right' });
      y += 18;

      // ── Signatures ─────────────────────────────────────────────────
      const sigY = Math.max(y + 30, doc.internal.pageSize.getHeight() - 70);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.5);
      doc.line(margin, sigY, pageWidth - margin, sigY);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('Signature expediteur', margin, sigY + 14);
      doc.text('Signature destinataire', pageWidth - margin, sigY + 14, { align: 'right' });
      doc.setDrawColor(71, 85, 105);
      doc.setLineWidth(0.3);
      doc.line(margin, sigY + 30, margin + 130, sigY + 30);
      doc.line(pageWidth - margin - 130, sigY + 30, pageWidth - margin, sigY + 30);

      const fileName = 'PL_' + (effectiveInvoice || session.id) + '_' + new Date().toISOString().slice(0, 10) + '.pdf';
      doc.save(fileName);
      showAlert('PDF exporte avec succes', { type: 'info' });
    } catch (e) {
      console.error('[PackingListPrint] Export PDF error:', e);
      showAlert('Erreur lors de l\'export PDF', { type: 'error' });
    }
  };

  return (
    <div className="pp-packing-print max-w-4xl mx-auto p-4 md:p-6">
      {/* Barre d'actions */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold text-pp-navy">Liste de colisage / Distinta di imballaggio</h2>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={onPrint} className="pp-btn-white" title="Imprimer (Ctrl+P)">
            Imprimer
          </button>
          <button onClick={handleExportPdf} className="pp-btn-primary" title="Exporter en PDF">
            Exporter PDF
          </button>
          <button onClick={onClose} className="pp-btn-white">
            Fermer
          </button>
        </div>
      </div>

      {/* Document form-style */}
      <div className="pl-page">
        {/* Header: Title bar + Addresses */}
        <PackingListHeader
          session={session}
          expediteurs={expediteurs}
          clients={clients}
          selectedExpediteurId={selectedExpediteurId}
          selectedClientId={selectedClientId}
          onExpediteurChange={onExpediteurChange}
          onClientChange={onClientChange}
          paletteNumber={effectivePalette}
          onPaletteNumberChange={onPaletteNumberChange}
          invoiceNumber={effectiveInvoice}
          onInvoiceNumberChange={onInvoiceNumberChange}
        />

        {/* Ref line */}
        <div className="pl-ref-row">
          <div className="pl-ref-item">
            <span className="pl-ref-key">Facture N° :</span>
            <span className="pl-ref-val">{effectiveInvoice || '—'}</span>
          </div>
        </div>

        {/* Tableau des articles */}
        <PackingListTable
          session={session}
          articles={articles}
          invoiceNumber={effectiveInvoice}
        />

        {/* Signatures */}
        <div className="pl-signatures">
          <div className="pl-sig-block">
            <div className="pl-sig-label">Signature expediteur</div>
            <div className="pl-sig-line"></div>
          </div>
          <div className="pl-sig-block">
            <div className="pl-sig-label">Signature destinataire</div>
            <div className="pl-sig-line"></div>
          </div>
        </div>

        {/* Footer note */}
        <div className="pl-footer-note">
          Document genere automatiquement depuis la session {session.id.slice(0, 8)} - {session.date || ''}
        </div>
      </div>
    </div>
  );
};
