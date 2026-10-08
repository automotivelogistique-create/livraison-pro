import { ScannedItem } from '../types';

export interface ColisGroup {
  cableCode: string;
  orderNumber: string;
  qtyPerColis: number;
  nbColis: number;
  totalQty: number;
}

// Regroupe les étiquettes scannées (ou saisies) de même article,
// même numéro d'ordre et même quantité en une seule ligne de colisage.
export const computeColisGroups = (items: ScannedItem[]): ColisGroup[] => {
  const map = new Map<string, ColisGroup>();

  items.forEach(s => {
    const groupKey = `${s.cableCode}|${s.orderNumber}|${s.quantity}`;
    const existing = map.get(groupKey);
    if (existing) {
      existing.nbColis += 1;
    } else {
      map.set(groupKey, {
        cableCode: s.cableCode,
        orderNumber: s.orderNumber,
        qtyPerColis: s.quantity,
        nbColis: 1,
        totalQty: s.quantity,
      });
    }
  });

  return Array.from(map.values()).map(g => ({
    ...g,
    totalQty: g.nbColis * g.qtyPerColis,
  }));
};