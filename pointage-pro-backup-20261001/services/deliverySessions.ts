import { DeliverySession, SessionStatus, InvoiceItem, ScannedItem, ColisGroupLine } from '../types';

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

// Clé localStorage — unifiée entre App.tsx et SyncContext.tsx pour garantir la cohérence
export const SESSIONS_STORAGE_KEY = 'pointagepro_sessions_v1';
export const ACTIVE_SESSION_KEY = 'pointagepro_active_session_id';

export const loadActiveSessionId = (): string | null => {
  try {
    return localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
};

export const saveActiveSessionId = (id: string | null) => {
  try {
    if (id) localStorage.setItem(ACTIVE_SESSION_KEY, id);
    else localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    /* ignore */
  }
};

export const loadSessions = (): DeliverySession[] => {
  try {
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as DeliverySession[];
      if (Array.isArray(arr) && arr.length > 0) return arr;
    }
  } catch {
    /* ignore */
  }
  // Plus de données de démo : un appareil vierge n'affiche AUCUNE session.
  // Afficher ici des sessions fictives (SES-001⬦) est dangereux : l'opérateur
  // les confond avec les vraies, les scanne, et la démo est poussée au serveur
  // (sessions fantômes visibles sur toutes les machines = « retour à l'état initial »).
  return [];
};

export const saveSessions = (sessions: DeliverySession[]): void => {
  try {
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    /* ignore */
  }
};

// --- Chargement synchrone de l'état détaillé de la session active ---
// Objectif : garantir que invoiceItems / scannedItems / colisMap sont peuplantrés
// de le localStorage AVANT le premier rendu, évitant ainsi la perte de données
// au rafraîchissement de page (F5).
// Utilise la MÊME clé que loadSessions/saveSessions (cohérence garantie).
export interface SessionDetailState {
  invoiceItems: InvoiceItem[];
  scannedItems: ScannedItem[];
  colis: Record<string, ColisGroupLine[]>;
}

export const loadSessionDetailState = (): SessionDetailState => {
  try {
    const sid = loadActiveSessionId();
    if (!sid) return { invoiceItems: [], scannedItems: [], colis: {} };
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) return { invoiceItems: [], scannedItems: [], colis: {} };
    const arr = JSON.parse(raw) as DeliverySession[];
    if (!Array.isArray(arr)) return { invoiceItems: [], scannedItems: [], colis: {} };
    const session = arr.find((s) => s.id === sid);
    if (!session) return { invoiceItems: [], scannedItems: [], colis: {} };
    return {
      invoiceItems: Array.isArray(session.invoiceItems) ? session.invoiceItems : [],
      scannedItems: Array.isArray(session.scannedItems) ? session.scannedItems : [],
      colis: session.colis && typeof session.colis === 'object' ? session.colis : {},
    };
  } catch (e) {
    console.error('[storage] loadSessionDetailState parse error:', e instanceof Error ? e.message : String(e));
    return { invoiceItems: [], scannedItems: [], colis: {} };
  }
};
