import { Expediteur } from '../types';

export const DEFAULT_EXPEDITEURS: Expediteur[] = [
  {
    id: 'EXP-001',
    name: 'GD Tunisie',
    address: 'Km 01 Rte Latrache',
    city: 'Bir Bouregba',
    phone: '00216 72 316 968',
  },
];

const STORAGE_KEY = 'pointagepro_expediteurs';

export const loadExpediteurs = (): Expediteur[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as Expediteur[];
      if (Array.isArray(arr) && arr.length > 0) return arr;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_EXPEDITEURS;
};

export const saveExpediteurs = (expediteurs: Expediteur[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(expediteurs));
  } catch {
    /* ignore */
  }
};
