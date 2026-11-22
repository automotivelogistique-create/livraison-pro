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

      // ── Titre ──────────────────────────────────────────────────────
      doc.setFontSize(20);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 25, 47);
      doc.text('LISTE DE COLISAGE', pageWidth / 2, y, { align: 'center' });
      y += 22;
      doc.setFontSize(11);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text('Bon de livraison / Packing list', pageWidth / 2, y, { align: 'center' });
      y += 22;

      // Ligne bleue
      doc.setDrawColor(29, 97, 231);
      doc.setLineWidth(1.5);
      doc.line(margin, y, pageWidth - margin, y);
      y += 18;

      // ── Expéditeur & Destinataire (deux colonnes) ─────────────────
      const colW = (innerW - 16) / 2;

      // --- Gauche: EXPÉDITEUR ---
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('EXPEDITEUR / Sender', margin, y);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(margin, y + 3, margin + colW, y + 3);
      y += 12;

      if (exp) {
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 25, 47);
        doc.text(exp.name, margin, y);
        y += 13;
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        const expLines: string[] = [];
        if (exp.address) expLines.push(exp.address);
        if (exp.city) expLines.push(exp.city || '');
        if (exp.phone) expLines.push('Tel: ' + exp.phone);
        if (exp.email) expLines.push(exp.email);
        const addrText = expLines.filter(Boolean).join('  |  ') || '—';
        const wrapped = doc.splitTextToSize(addrText, colW);
        wrapped.forEach((line: string) => {
          doc.text(line, margin, y);
          y += 11;
        });
      } else {
        doc.setFontSize(9);
        doc.setTextColor(148, 163, 184);
        doc.text('— non defini —', margin, y);
        y += 13;
      }
      y += 6;

      // --- Droite: DESTINATAIRE ---
      const rightX = margin + colW + 16;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('DESTINATAIRE / Consignee', rightX, y - 30);
      doc.setDrawColor(226, 232, 240);
      doc.line(rightX, y - 27, rightX + colW, y - 27);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 25, 47);
      if (cli) {
        doc.text(cli.name, rightX, y - 18);
        y += 13;
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        const cliLines: string[] = [];
        if (cli.address) cliLines.push(cli.address);
        if (cli.city) cliLines.push(cli.city || '');
        if (cli.phone) cliLines.push('Tel: ' + cli.phone);
        if (cli.email) cliLines.push(cli.email);
        const addrText2 = cliLines.filter(Boolean).join('  |  ') || '—';
        const wrapped2 = doc.splitTextToSize(addrText2, colW);
        wrapped2.forEach((line: string) => {
          doc.text(line, rightX, y);
          y += 11;
        });
      } else {
        doc.setFontSize(9);
        doc.setTextColor(148, 163, 184);
        doc.text('— non defini —', rightX, y - 18);
        y += 13;
      }

      y += 12;

      // ── Palette & Facture ──────────────────────────────────────────
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('N PALETTE', margin, y);
      doc.text('FACTURE N', rightX, y);
      y += 13;
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 25, 47);
      doc.text(effectivePalette || '—', margin, y);
      doc.text(effectiveInvoice || '—', rightX, y);
      y += 18;

      // ── Infos session ──────────────────────────────────────────────
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('Date:', margin, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(session.date || new Date().toLocaleDateString('fr-FR'), margin + 36, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('Session:', margin + 110, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(session.id.slice(0, 8), margin + 152, y);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('Prepare par:', margin + 220, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(session.prepareBy || '—', margin + 278, y);
      y += 20;

      // ── Tableau articles ───────────────────────────────────────────
      const tableData = (session.invoiceItems || []).map((inv, idx) => {
        const article = articles.find(a => a.code === inv.cableCode);
        const weightPerUnit = article?.weight ?? 0;
        const qtyDelivered = session.scannedItems
          ?.filter(s => s.cableCode === inv.cableCode && s.orderNumber === inv.orderNumber)
          .reduce((sum, s) => sum + s.quantity, 0) ?? 0;
        const totalWeight = qtyDelivered * weightPerUnit;
        return [
          String(idx + 1),
          inv.cableCode,
          article?.designation ?? inv.designation ?? '—',
          String(inv.expectedQuantity),
          String(qtyDelivered),
          weightPerUnit.toFixed(3),
          totalWeight.toFixed(3),
          inv.orderNumber || '—',
        ];
      });

      if (tableData.length > 0) {
        autoTable(doc, {
          startY: y,
          head: [['#', 'Code cable', 'Designation', 'Qte cmd', 'Qte livree', 'Poids u. (kg)', 'Poids tot. (kg)', 'N Ordre']],
          body: tableData,
          theme: 'striped',
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [71, 85, 105],
            fontStyle: 'bold',
            fontSize: 8,
            halign: 'center',
          },
          bodyStyles: {
            fontSize: 8,
            textColor: [51, 65, 85],
          },
          alternateRowStyles: { fillColor: [248, 250, 252] },
          columnStyles: {
            0: { cellWidth: 18, halign: 'center' },
            1: { cellWidth: 52, halign: 'left' },
            2: { cellWidth: 80, halign: 'left' },
            3: { cellWidth: 36, halign: 'right' },
            4: { cellWidth: 36, halign: 'right', textColor: [29, 97, 231] as any },
            5: { cellWidth: 42, halign: 'right' },
            6: { cellWidth: 48, halign: 'right', fontStyle: 'bold' },
            7: { cellWidth: 44, halign: 'left' },
          },
          margin: { left: margin, right: margin },
          didDrawPage: (data: any) => {
            doc.setFontSize(7);
            doc.setTextColor(148, 163, 184);
            doc.text(
              'Pointage Pro Livraison  -  Page ' + doc.getNumberOfPages(),
              pageWidth / 2,
              doc.internal.pageSize.getHeight() - 18,
              { align: 'center' }
            );
          },
        });

        const finalY = (doc as any).lastAutoTable.finalY + 12;
        const totals = tableData.reduce(
          (acc, row) => ({
            qtyOrdered: acc.qtyOrdered + Number(row[3]),
            qtyDelivered: acc.qtyDelivered + Number(row[4]),
            totalWeight: acc.totalWeight + Number(row[6]),
          }),
          { qtyOrdered: 0, qtyDelivered: 0, totalWeight: 0 }
        );
        doc.setFontSize(9);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 25, 47);
        doc.text('TOTAUX', margin, finalY);
        doc.text(String(totals.qtyOrdered), margin + 115, finalY, { align: 'right' });
        doc.text(String(totals.qtyDelivered), margin + 155, finalY, { align: 'right' });
        doc.text('', margin + 197, finalY, { align: 'right' });
        doc.text(totals.totalWeight.toFixed(3), margin + 248, finalY, { align: 'right' });
        y = finalY + 22;
      }

      // ── Signatures ─────────────────────────────────────────────────
      const sigY = Math.max(y + 30, doc.internal.pageSize.getHeight() - 70);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.5);
      doc.line(margin, sigY - 8, pageWidth - margin, sigY - 8);

      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text('Signature expediteur', margin, sigY + 4);
      doc.text('Signature destinataire', pageWidth - margin, sigY + 4, { align: 'right' });
      doc.setDrawColor(71, 85, 105);
      doc.setLineWidth(0.3);
      doc.line(margin, sigY + 24, margin + 140, sigY + 24);
      doc.line(pageWidth - margin - 140, sigY + 24, pageWidth - margin, sigY + 24);

      const fileName = 'BL_' + (effectiveInvoice || session.id) + '_' + new Date().toISOString().slice(0, 10) + '.pdf';
      doc.save(fileName);
      showAlert('PDF exporte avec succes', { type: 'success' });
    } catch (e) {
      console.error('[PackingListPrint] Export PDF error:', e);
      showAlert('Erreur lors de l\'export PDF', { type: 'error' });
    }
  };

  return (
    <div className="pp-packing-print max-w-4xl mx-auto p-4 md:p-6">
      {/* Barre d'actions */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold text-pp-navy">Liste de colisage / Bon de livraison</h2>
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

      {/* En-tête avec expéditeur/destinataire synchronisés */}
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

      {/* Tableau des articles */}
      <PackingListTable session={session} articles={articles} />

      {/* Note bas de page */}
      <div className="mt-4 text-xs text-slate-400 text-center italic">
        Document genere automatiquement depuis la session {session.id.slice(0, 8)} - {session.date}
      </div>
    </div>
  );
};
