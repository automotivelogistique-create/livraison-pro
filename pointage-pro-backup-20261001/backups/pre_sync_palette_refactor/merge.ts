// Utilitaires de fusion (extraits de App.tsx pour éviter les imports circulaires)
import { InvoiceItem, ScannedItem, ColisGroupLine, DeliverySession, Article, Client, Expediteur, PaletteState } from '../../types';

const mergeSessionData = (
  local: { invoiceItems: InvoiceItem[]; scannedItems: ScannedItem[]; colis?: Record<string, ColisGroupLine[]>; paletteStates?: Record<string, PaletteState> },
  remote: { invoiceItems?: InvoiceItem[]; scannedItems?: ScannedItem[]; colis?: Record<string, ColisGroupLine[]>; paletteStates?: Record<string, PaletteState>; _pruneScanIds?: string[]; _pruneInvoiceIds?: string[]; _pruneColisIds?: string[] }
) => {
  const pruneScans = new Set(remote._pruneScanIds || []);
  const pruneInvs = new Set(remote._pruneInvoiceIds || []);
  const pruneColis = new Set((remote._pruneColisIds || []) as string[]);
  const colisPruned = new Set(local.colis ? Object.keys(local.colis).filter(k => pruneColis.has(k)) : []);
  const scanMap = new Map<string, ScannedItem>();
  (local.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
  });
  (remote.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id) && !scanMap.has(s.id)) scanMap.set(s.id, s);
  });
  const invMap = new Map<string, InvoiceItem>();
  (local.invoiceItems || []).forEach((i) => {
    if (!pruneInvs.has(i.id)) invMap.set(i.id, i);
  });
  (remote.invoiceItems || []).forEach((i) => {
    if (!pruneInvs.has(i.id) && !invMap.has(i.id)) invMap.set(i.id, i);
  });
  let colisResult = { ...(local.colis || {}), ...(remote.colis || {}) };
  colisPruned.forEach((k) => { delete colisResult[k]; });
  return {
    invoiceItems: Array.from(invMap.values()),
    scannedItems: Array.from(scanMap.values()),
    colis: colisResult,
    paletteStates: { ...(local.paletteStates || {}), ...(remote.paletteStates || {}) },
  };
};

const mergeById = <T extends { id: string }>(local: T[], remote?: T[]): T[] => {
  if (!remote || remote.length === 0) return local;
  const map = new Map<string, T>();
  remote.forEach((x) => map.set(x.id, x));
  local.forEach((x) => {
    if (!map.has(x.id)) map.set(x.id, x);
  });
  return Array.from(map.values());
};

export { mergeSessionData, mergeById };