import React from 'react';
import * as XLSX from 'xlsx';

interface DownloadInvoiceTemplateProps {
  filename?: string;
}

export const downloadInvoiceTemplate = (filename = 'Modèle_Facture_Vierge.xlsx') => {
  // Create a new workbook
  const wb: XLSX.WorkBook = XLSX.utils.book_new();

  // Define header row
  const header = ['CableCode', 'OrderNumber', 'Quantité'];
  // Add a blank row for user to fill
  const data = [header, ['', '', '']];

  // Convert to worksheet
  const ws: XLSX.WorkSheet = XLSX.utils.aoa_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, 'Facture');

  // Generate binary string
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });

  // Trigger download
  const blob = new Blob([wbout], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.setAttribute('download', filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export const DownloadInvoiceTemplate: React.FC<DownloadInvoiceTemplateProps> = ({
  filename = 'Modèle_Facture_Vierge.xlsx',
}) => {
  return (
    <button
      type="button"
      className="px-6 py-2 bg-slate-200 border border-slate-400 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-300 transition-colors"
      onClick={() => downloadInvoiceTemplate(filename)}
    >
      Télécharger modèle de facture vierge
    </button>
  );
};
