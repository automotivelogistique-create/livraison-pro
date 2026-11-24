$path = 'pointage-pro---livraison\components\ReconciliationTable.tsx'
$lines = Get-Content -Path $path

# Fix lines 261-267 (1-indexed) = indices 260-266 (0-indexed)
# Line 261: const cq = colisQtyFor(key);
# Line 262: if (cq > 0) return cq;
# Line 263: // Use live scannedItems data instead of stale row.scannedQuantity
# Line 264: const liveScanned = scannedItems
# Line 265: .filter(s => ${s.cableCode}-${s.orderNumber}` === key)
# Line 266: .reduce((acc, s) => acc + s.quantity, 0);
# Line 267: return liveScanned;

Write-Host "Current lines 259-269:"
for ($i = 258; $i -lt 270; $i++) {
    Write-Host "  $($i+1): $($lines[$i])"
}

# Replace lines 261-267 (indices 260-266) with the new implementation
$lines[260] = "    // Use live scannedItems data first (source of truth for scanned quantities)"
$lines[261] = "    const liveScanned = scannedItems"
$lines[262] = "      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)"
$lines[263] = "      .reduce((acc, s) => acc + s.quantity, 0);"
$lines[264] = "    if (liveScanned > 0) return liveScanned;"
$lines[265] = "    // Fallback to colis quantity if no live scans"
$lines[266] = "    const cq = colisQtyFor(key);"
# Need to insert a line for "if (cq > 0) return cq; return 0;"
# Insert after line 266
$lines = $lines[0..265] + @("    if (cq > 0) return cq;", "    return 0;") + $lines[266..($lines.Count - 1)]

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Fixed: BUG RAP-3"
