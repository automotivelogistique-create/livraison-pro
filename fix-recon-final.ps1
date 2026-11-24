$path = "pointage-pro---livraison\components\SessionDetailPage.tsx"
$lines = Get-Content -Path $path

# Replace lines 581-596 (indices 580-595) with the new implementation that includes colis
$lines[580] = "      const key = `${inv.cableCode}-${inv.orderNumber}`;"
$lines[581] = "      const scanQty = qtyByKey.get(key) || 0;"
$lines[582] = "      const colisQty = (colisMap[key] || []).reduce((acc, g) => acc + g.nbColis * g.qtyPerColis, 0);"
$lines[583] = "      const scannedQuantity = scanQty + colisQty;"
$lines[584] = "      const status: ReconciliationStatus['status'] ="
$lines[585] = "        scannedQuantity === inv.expectedQuantity"
$lines[586] = "          ? 'MATCH'"
$lines[587] = "          : scannedQuantity > inv.expectedQuantity"
$lines[588] = "          ? 'EXTRA'"
$lines[589] = "          : scannedQuantity === 0"
$lines[590] = "            ? 'MISSING'"
$lines[591] = "            : 'PARTIAL';"
$lines[592] = "      statusByKey.set(key, {"
$lines[593] = "        item: inv,"
$lines[594] = "        scannedQuantity,"
$lines[595] = "        status,"
$lines[596] = "        diff: scannedQuantity - inv.expectedQuantity,"

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Fixed: reconciliationData now includes colis quantities in scanned calculation"
