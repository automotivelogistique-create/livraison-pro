$path = "pointage-pro---livraison\components\ReconciliationTable.tsx"
$lines = Get-Content -Path $path

# Replace lines 259-270 with the new implementation
# Line 259 = index 258
# We need to replace the entire effectiveScannedFor function

# Find the start
$startIdx = -1
for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -like "*const effectiveScannedFor = (row*") {
        $startIdx = $i
        break
    }
}

if ($startIdx -ge 0) {
    Write-Host "Found effectiveScannedFor at line $($startIdx + 1)"
    
    # Find the end (};)
    $endIdx = $startIdx + 1
    while ($endIdx -lt $lines.Count -and $lines[$endIdx] -notlike "*};*") {
        $endIdx++
    }
    Write-Host "Function ends at line $($endIdx + 1)"
    
    # New function lines
    $newLines = @(
        "  const effectiveScannedFor = (row: ReconciliationStatus): number => {",
        "    const key = rowKey(row);",
        "    // Combine live scanned items + colis quantities for total effective scanned",
        "    const liveScanned = scannedItems",
        "      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)",
        "      .reduce((acc, s) => acc + s.quantity, 0);",
        "    const colisScanned = colisQtyFor(key);",
        "    return liveScanned + colisScanned;",
        "  };"
    )
    
    # Replace the function
    $lines = $lines[0..$startIdx] + $newLines + $lines[($endIdx + 1)..($lines.Count - 1)]
    Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
    Write-Host "Fixed: effectiveScannedFor now combines scanned + colis quantities"
} else {
    Write-Host "effectiveScannedFor not found!"
}
