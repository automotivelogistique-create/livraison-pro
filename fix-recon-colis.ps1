# Fix reconciliationData in SessionDetailPage.tsx - include colis quantities
$path = "pointage-pro---livraison\components\SessionDetailPage.tsx"
$content = Get-Content -Path $path -Raw

# The current reconciliationData only counts scannedItems, not colis quantities
$oldBlock = @"
    const scannedQuantity = qtyByKey.get(key) || 0;
    const status: ReconciliationStatus['status'] =
      scannedQuantity === inv.expectedQuantity
        ? 'MATCH'
        : scannedQuantity > inv.expectedQuantity
        ? 'EXTRA'
        : scannedQuantity === 0
          ? 'MISSING'
          : 'PARTIAL';
    statusByKey.set(key, {
      item: inv,
      scannedQuantity,
      status,
      diff: scannedQuantity - inv.expectedQuantity,
    });
"@

$newBlock = @"
    // Combine scanned quantity with colis quantity (colis qty = nbColis * qtyPerColis)
    const scanQty = qtyByKey.get(key) || 0;
    const colisQty = (colisMap[key] || []).reduce((acc, g) => acc + g.nbColis * g.qtyPerColis, 0);
    const scannedQuantity = scanQty + colisQty;
    const status: ReconciliationStatus['status'] =
      scannedQuantity === inv.expectedQuantity
        ? 'MATCH'
        : scannedQuantity > inv.expectedQuantity
        ? 'EXTRA'
        : scannedQuantity === 0
          ? 'MISSING'
          : 'PARTIAL';
    statusByKey.set(key, {
      item: inv,
      scannedQuantity,
      status,
      diff: scannedQuantity - inv.expectedQuantity,
    });
"@

if ($content -like "*const scannedQuantity = qtyByKey.get(key)*") {
    $content = $content.Replace($oldBlock, $newBlock)
    Set-Content -Path $path -Value $content -Encoding utf8
    Write-Host "Fixed: reconciliationData now includes colis quantities"
} else {
    Write-Host "reconciliationData block not found - checking current state..."
}
