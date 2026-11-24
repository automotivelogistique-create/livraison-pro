import React from 'react';
import { Upload } from 'lucide-react';
import { InvoiceItem } from '../types';

interface ImportInvoiceProps {
  onImport: (items: InvoiceItem[]) => void;
}

export const ImportInvoice: React.FC<ImportInvoiceProps> = ({ onImport }) => {
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const XLSX = await import('xlsx');
      const bstr = evt.target?.result;
      const wb = XLSX.read(bstr, { type: 'binary' });
      const wsname = wb.SheetNames[0];
      const ws = wb.Sheets[wsname];
      // Convert to JSON
      const data = XLSX.utils.sheet_to_json(ws, { header: 1 });
      
      // Basic parsing logic: Assume header row, then Col A: Cable, Col B: Order, Col C: Qty
      // Adjust indices based on real excel structure. Here assuming 0, 1, 2.
      const parsedItems: InvoiceItem[] = [];
      
      // Skip header row (index 0)
      for (let i = 1; i < data.length; i++) {
        const row: any = data[i];
        if (row && row.length >= 3) {
           // Basic cleanup
           const cableCode = String(row[0]).trim();
           const orderNumber = String(row[1]).trim();
           const qty = parseInt(row[2]);

           if (cableCode && !isNaN(qty)) {
             parsedItems.push({
               id: `${cableCode}-${orderNumber}`,
               cableCode,
               orderNumber,
               expectedQuantity: qty
             });
           }
        }
      }
      onImport(parsedItems);
    };
    reader.readAsBinaryString(file);
  };

  return (
    <div className="relative">
      <input
        type="file"
        accept=".xlsx, .xls, .csv"
        onChange={handleFileUpload}
        className="hidden"
        id="invoice-upload"
      />
      <label
        htmlFor="invoice-upload"
        className="flex items-center gap-2 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg cursor-pointer transition-colors text-sm font-medium"
      >
        <Upload size={16} />
        Importer Facture (Excel)
      </label>
    </div>
  );
};