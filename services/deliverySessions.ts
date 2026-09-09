import { DeliverySession, SessionStatus } from '../types';

export const SESSION_STATUS_META: Record<SessionStatus, { label: string; badge: string }> = {
  EN_ATTENTE: { label: 'En attente', badge: 'bg-slate-100 text-slate-600' },
  EN_COURS: { label: 'En cours', badge: 'bg-amber-100 text-amber-700' },
  TERMINEE: { label: 'TerminÃ©e', badge: 'bg-emerald-100 text-emerald-700' },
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
  // Plus de donnÃ©es de dÃ©mo : un appareil vierge n'affiche AUCUNE session.
  // Afficher ici des sessions fictives (SES-001â€¦) est dangereux : l'opÃ©rateur
  // les confond avec les vraies, les scanne, et la dÃ©mo est poussÃ©e au serveur
  // (sessions fantÃ´mes visibles sur toutes les machines = Â« retour Ã  l'Ã©tat initial Â»).
  return [];
};

export const saveSessions = (sessions: DeliverySession[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    /* ignore */
  }
};
