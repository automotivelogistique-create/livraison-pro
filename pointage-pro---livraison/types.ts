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

export type PaletteState = 'NON_SCANNE' | 'EN_COURS' | 'CLOTUREE';

export interface DeliverySession {
  id: string;
  date: string;
  client: string; // Legacy: nom du client (compatibilité)
  clientId?: string; // ID du client (snapshot)
  clientName: string; // Nom du client (snapshot)
  clientAddress?: string; // Adresse client (snapshot)
  clientCity?: string; // Ville client (snapshot)
  clientPhone?: string; // Téléphone client (snapshot)
  clientEmail?: string; // Email client (snapshot)
  invoiceNumber?: string;
  paletteId?: string;
  paletteCount?: number; // nombre de palettes définies pour la session
  expediteurId?: string; // ID de l'expéditeur (snapshot)
  expediteurName?: string; // Nom de l'expéditeur (snapshot)
  expediteurAddress?: string; // Adresse expéditeur (snapshot)
  expediteurCity?: string; // Ville expéditeur (snapshot)
  expediteurPhone?: string; // Téléphone expéditeur (snapshot)
  expediteurEmail?: string; // Email expéditeur (snapshot)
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
