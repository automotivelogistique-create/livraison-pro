$path = 'pointage-pro---livraison\components\ReconciliationTable.tsx'
$content = Get-Content -Path $path -Raw

# RAP-3 fix: Reorder effectiveScannedFor to prioritize live scans
$oldFunc = @"
  const effectiveScannedFor = (row: ReconciliationStatus): number => {
    const key = rowKey(row);
    const cq = colisQtyFor(key);
    if (cq > 0) return cq;
    // Use live scannedItems data instead of stale row.scannedQuantity
    const liveScanned = scannedItems
      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)
      .reduce((acc, s) => acc + s.quantity, 0);
    return liveScanned;
  };
"@

$newFunc = @"
  const effectiveScannedFor = (row: ReconciliationStatus): number => {
    const key = rowKey(row);
    // Use live scannedItems data first (source of truth for scanned quantities)
    const liveScanned = scannedItems
      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)
      .reduce((acc, s) => acc + s.quantity, 0);
    if (liveScanned > 0) return liveScanned;
    // Fallback to colis quantity if no live scans
    const cq = colisQtyFor(key);
    if (cq > 0) return cq;
    return 0;
  };
"@

if ($content -like "*const cq = colisQtyFor*") {
    $content = $content.Replace($oldFunc, $newFunc)
    Set-Content -Path $path -Value $content -Encoding utf8
    Write-Host "Fixed: BUG RAP-3 - effectiveScannedFor now prioritizes live scans"
} else {
    Write-Host "RAP-3 already fixed"
}
