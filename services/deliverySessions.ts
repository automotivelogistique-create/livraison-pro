import { DeliverySession, SessionStatus } from '../types';

export const SESSION_STATUS_META: Record<SessionStatus, { label: string; badge: string }> = {
  EN_ATTENTE: { label: 'En attente', badge: 'bg-slate-100 text-slate-600' },
  EN_COURS: { label: 'En cours', badge: 'bg-amber-100 text-amber-700' },
  TERMINEE: { label: 'Terminée', badge: 'bg-emerald-100 text-emerald-700' },
};

export const getSessionStatus = (session: DeliverySession): SessionStatus => {
  if (session.closed) return 'TERMINEE';
  const { invoiceItems, scannedItems } = session;
  if (!scannedItems || scannedItems.length === 0) return 'EN_ATTENTE';
  if (invoiceItems.length === 0) return 'EN_COURS';

  const allMatched = invoiceItems.every(inv => {
    const scanned = scannedItems
      .filter(s => s.cableCode === inv.cableCode && s.orderNumber === inv.orderNumber)
      .reduce((acc, s) => acc + s.quantity, 0);
    return scanned >= inv.expectedQuantity;
  });

  return allMatched ? 'TERMINEE' : 'EN_COURS';
};

const STORAGE_KEY = 'pointagepro_sessions_v1';

export const loadSessions = (): DeliverySession[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as DeliverySession[];
      if (Array.isArray(arr) && arr.length > 0) return arr;
    }
  } catch {
    /* ignore */
  }
  return initialSessions;
};

export const saveSessions = (sessions: DeliverySession[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    /* ignore */
  }
};

export const initialSessions: DeliverySession[] = [
  {
    id: 'SES-001',
    date: '2026-08-10',
    client: 'SOTUMAG SARL',
    invoiceNumber: 'FAC-2026-0412',
    paletteCount: 1,
    paletteId: 'PAL-001',
    invoiceItems: [
      { id: 'CBL-4X25-ORD-1001', cableCode: 'CBL-4X25', orderNumber: 'ORD-1001', expectedQuantity: 120 },
      { id: 'CBL-3X2.5-ORD-1002', cableCode: 'CBL-3X2.5', orderNumber: 'ORD-1002', expectedQuantity: 80 },
    ],
    scannedItems: [
      { id: 'scan-1', originalBarcode: 'CBL-4X25;ORD-1001;120', cableCode: 'CBL-4X25', orderNumber: 'ORD-1001', quantity: 120, paletteId: 'PAL-001', timestamp: new Date('2026-08-10T09:35:00') },
      { id: 'scan-2', originalBarcode: 'CBL-3X2.5;ORD-1002;80', cableCode: 'CBL-3X2.5', orderNumber: 'ORD-1002', quantity: 80, paletteId: 'PAL-001', timestamp: new Date('2026-08-10T09:41:00') },
    ],
  },
  {
    id: 'SES-002',
    date: '2026-08-12',
    client: 'CARTHAGE CABLE SA',
    invoiceNumber: 'FAC-2026-0418',
    paletteCount: 2,
    paletteId: 'PAL-002',
    invoiceItems: [
      { id: 'CBL-5X10-ORD-1005', cableCode: 'CBL-5X10', orderNumber: 'ORD-1005', expectedQuantity: 50 },
      { id: 'CBL-2X1.5-ORD-1006', cableCode: 'CBL-2X1.5', orderNumber: 'ORD-1006', expectedQuantity: 200 },
    ],
    scannedItems: [
      { id: 'scan-3', originalBarcode: 'CBL-5X10;ORD-1005;50', cableCode: 'CBL-5X10', orderNumber: 'ORD-1005', quantity: 50, paletteId: 'PAL-002', timestamp: new Date('2026-08-12T10:12:00') },
    ],
  },
  {
    id: 'SES-003',
    date: '2026-08-13',
    client: 'TUNIS CÂBLES',
    paletteCount: 1,
    invoiceItems: [],
    scannedItems: [],
  },
  {
    id: 'SES-004',
    date: '2026-08-15',
    client: 'MEDITELECOM',
    invoiceNumber: 'FAC-2026-0425',
    paletteCount: 3,
    paletteId: 'PAL-003',
    invoiceItems: [
      { id: 'CBL-4X16-ORD-1010', cableCode: 'CBL-4X16', orderNumber: 'ORD-1010', expectedQuantity: 60 },
      { id: 'CBL-3X4-ORD-1011', cableCode: 'CBL-3X4', orderNumber: 'ORD-1011', expectedQuantity: 90 },
    ],
    scannedItems: [
      { id: 'scan-4', originalBarcode: 'CBL-4X16;ORD-1010;60', cableCode: 'CBL-4X16', orderNumber: 'ORD-1010', quantity: 60, paletteId: 'PAL-003', timestamp: new Date('2026-08-15T14:20:00') },
    ],
  },
  {
    id: 'SES-005',
    date: '2026-08-17',
    client: 'EUROPA CONNECT',
    invoiceNumber: 'FAC-2026-0429',
    paletteCount: 2,
    invoiceItems: [
      { id: 'CBL-1X10-ORD-1015', cableCode: 'CBL-1X10', orderNumber: 'ORD-1015', expectedQuantity: 500 },
      { id: 'CBL-3X6-ORD-1016', cableCode: 'CBL-3X6', orderNumber: 'ORD-1016', expectedQuantity: 40 },
    ],
    scannedItems: [],
  },
];

