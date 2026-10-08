import { Client } from '../types';

export const DEFAULT_CLIENTS: Client[] = [
  { id: 'CLI-001', name: 'SOTUMAG SARL', phone: '+216 71 000 111', city: 'Tunis' },
  { id: 'CLI-002', name: 'CARTHAGE CABLE SA', phone: '+216 72 000 222', city: 'Sousse' },
  { id: 'CLI-003', name: 'TUNIS CÂBLES', phone: '+216 71 000 333', city: 'Tunis' },
  { id: 'CLI-004', name: 'MEDITELECOM', phone: '+216 73 000 444', city: 'Sfax' },
  { id: 'CLI-005', name: 'EUROPA CONNECT', phone: '+216 21 000 555', city: 'Ben Arous' },
];

const STORAGE_KEY = 'pointagepro_clients';

export const loadClients = (): Client[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as Client[];
      if (Array.isArray(arr) && arr.length > 0) return arr;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_CLIENTS;
};

export const saveClients = (clients: Client[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clients));
  } catch {
    /* ignore */
  }
};

export const updateClient = (id: string, data: Partial<Client>): Client | null => {
  const clients = loadClients();
  const idx = clients.findIndex(c => c.id === id);
  if (idx < 0) return null;
  const updated = { ...clients[idx], ...data, id };
  clients[idx] = updated;
  saveClients(clients);
  return updated;
};

export const deleteClient = (id: string): boolean => {
  const clients = loadClients();
  const next = clients.filter(c => c.id !== id);
  if (next.length === clients.length) return false;
  saveClients(next);
  return true;
};