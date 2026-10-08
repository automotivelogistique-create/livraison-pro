export interface ScannedItem {
  id: string;
  originalBarcode: string;
  cableCode: string;
  orderNumber: string;
  quantity: number;
  paletteId: string;
  timestamp: Date;
}

export interface InvoiceItem {
  id: string; // usually composite key cableCode + orderNumber
  cableCode: string;
  orderNumber: string;
  expectedQuantity: number;
}

export interface ReconciliationStatus {
  item: InvoiceItem;
  scannedQuantity: number;
  status: 'MATCH' | 'MISSING' | 'PARTIAL' | 'EXTRA';
  diff: number;
}

export type SessionStatus = 'EN_ATTENTE' | 'EN_COURS' | 'TERMINEE';

export interface PaletteState {
  paletteId: string;          // ex: "PAL-001"
  closed: boolean;            // true = fermée/verrouillée
  closedAt?: number;          // timestamp fermeture
  closedBy?: string;          // clientId ayant fermé
}

export interface DeliverySession {
  id: string;
  date: string;
  client: string;
  invoiceNumber?: string;
  paletteId?: string;
  paletteCount?: number; // nombre de palettes définies pour la session
  expediteurId?: string;
  prepareBy?: string;
  closed?: boolean;
  lastScanAt?: number; // timestamp dernier scan dans cette session
  invoiceItems: InvoiceItem[];
  scannedItems: ScannedItem[];
  colis?: Record<string, ColisGroupLine[]>;
  paletteStates?: Record<string, PaletteState>;
}

export interface Article {
  id: string;
  code: string;
  designation: string;
  category: string;
  weight: number; // kg / unité
}

export interface Client {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  email?: string;
  city?: string;
}

export interface Expediteur {
  id: string;
  name: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
}

export interface ColisGroupLine {
  id?: string;
  qtyPerColis: number;
  nbColis: number;
  palette?: string;
}
