$path = 'pointage-pro---livraison\components\ReconciliationTable.tsx'
$lines = Get-Content -Path $path

# The current state is broken - let me find and fix the entire effectiveScannedFor function
# Find the function start
for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -like "*const effectiveScannedFor = (row*") {
        Write-Host "Found effectiveScannedFor at line $($i+1)"
        
        # Replace lines $i+1 through the closing }; with correct implementation
        # The function should be:
        $newLines = @(
            "  const effectiveScannedFor = (row: ReconciliationStatus): number => {",
            "    const key = rowKey(row);",
            "    // Use live scannedItems data first (source of truth for scanned quantities)",
            "    const liveScanned = scannedItems",
            "      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)",
            "      .reduce((acc, s) => acc + s.quantity, 0);",
            "    if (liveScanned > 0) return liveScanned;",
            "    // Fallback to colis quantity if no live scans",
            "    const cq = colisQtyFor(key);",
            "    if (cq > 0) return cq;",
            "    return 0;",
            "  };"
        )
        
        # Find the end of the function (next };)
        $endIdx = $i + 1
        while ($endIdx -lt $lines.Count -and $lines[$endIdx] -notlike "*};*") {
            $endIdx++
        }
        
        Write-Host "Function spans lines $($i+1) to $($endIdx+1)"
        
        # Replace the function
        $lines = $lines[0..$i] + $newLines + $lines[($endIdx + 1)..($lines.Count - 1)]
        break
    }
}

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Fixed: BUG RAP-3 - function properly replaced"
