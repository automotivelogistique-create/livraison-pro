# Fix effectiveScannedFor in ReconciliationTable.tsx - combine scanned and colis quantities
$path = "pointage-pro---livraison\components\ReconciliationTable.tsx"
$content = Get-Content -Path $path -Raw

# The current function prioritizes scans OR colis - it should SUM both
$oldFunc = @"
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

$newFunc = @"
  const effectiveScannedFor = (row: ReconciliationStatus): number => {
    const key = rowKey(row);
    // Combine live scanned items + colis quantities for total effective scanned
    const liveScanned = scannedItems
      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)
      .reduce((acc, s) => acc + s.quantity, 0);
    const colisScanned = colisQtyFor(key);
    return liveScanned + colisScanned;
  };
"@

if ($content -like "*if (liveScanned > 0) return liveScanned*") {
    $content = $content.Replace($oldFunc, $newFunc)
    Set-Content -Path $path -Value $content -Encoding utf8
    Write-Host "Fixed: effectiveScannedFor now combines scanned + colis quantities"
} else {
    Write-Host "effectiveScannedFor pattern not found - checking current state..."
    $idx = $content.IndexOf("effectiveScannedFor = (row")
    if ($idx -ge 0) {
        Write-Host $content.Substring($idx, 300)
    }
}
