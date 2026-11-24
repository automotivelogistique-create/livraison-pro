import { InvoiceItem, ScannedItem, ColisGroupLine, DeliverySession, Article, Client, Expediteur, PaletteState } from '../../types';

const mergeSessionData = (
  local: { invoiceItems: InvoiceItem[]; scannedItems: ScannedItem[]; colis?: Record<string, ColisGroupLine[]>; paletteStates?: Record<string, PaletteState> },
  remote: { invoiceItems?: InvoiceItem[]; scannedItems?: ScannedItem[]; colis?: Record<string, ColisGroupLine[]>; paletteStates?: Record<string, PaletteState>; _pruneScanIds?: string[]; _pruneInvoiceIds?: string[]; _pruneColisIds?: string[] }
) => {
  const pruneScans = new Set(remote._pruneScanIds || []);
  const pruneInvs = new Set(remote._pruneInvoiceIds || []);
  const pruneColisIds = new Set(remote._pruneColisIds || []);

  // 1. scanMap: local d'abord (préserve les scans in-flight non encore acquittés)
  const scanMap = new Map<string, ScannedItem>();
  (local.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
  });
  // 2. remote ensuite: Option (b) merge-by-id (remote écrase local pour le même id)
  (remote.scannedItems || []).forEach((s) => {
    if (!pruneScans.has(s.id)) scanMap.set(s.id, s);
  });

  // 3. invMap: local d'abord, puis remote écrase pour modifications manuelles
  const invMap = new Map<string, InvoiceItem>();
  (local.invoiceItems || []).forEach((i) => {
    if (!pruneInvs.has(i.id)) invMap.set(i.id, i);
  });
  (remote.invoiceItems || []).forEach((i) => {
    if (!pruneInvs.has(i.id)) invMap.set(i.id, i);
  });

  // 4. Fusion colis: remote-wins par clé, puis filtrage des lignes prunées par leur ID
  let colisResult = { ...(local.colis || {}), ...(remote.colis || {}) };
  for (const [key, lines] of Object.entries(colisResult)) {
    const filtered = (lines || []).filter(l => !pruneColisIds.has(l.id));
    if (filtered.length === 0) {
      delete colisResult[key];
    } else {
      colisResult[key] = filtered;
    }
  }

  // 5. Fusion paletteStates: remote-wins par clé (remote en dernier = autorité serveur)
  const mergedPaletteStates = {
    ...(local.paletteStates || {}),
    ...(remote.paletteStates || {}),
  };

  return {
    invoiceItems: Array.from(invMap.values()),
    scannedItems: Array.from(scanMap.values()),
    colis: colisResult,
    paletteStates: mergedPaletteStates,
  };
};

const mergeById = <T extends { id: string }>(local: T[], remote?: T[]): T[] => {
  if (!remote || remote.length === 0) return local;
  const map = new Map<string, T>();
  local.forEach((x) => map.set(x.id, x));
  remote.forEach((x) => map.set(x.id, x));
  return Array.from(map.values());
};

export { mergeSessionData, mergeById };