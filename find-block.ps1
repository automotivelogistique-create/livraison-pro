$path = "pointage-pro---livraison\components\SessionDetailPage.tsx"
$lines = Get-Content -Path $path

# Find and fix the reconciliationData block
# Look for the line with "const key = `${inv.cableCode}-${inv.orderNumber}`;"
$startIdx = -1
for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match 'inv\.cableCode.*inv\.orderNumber' -and $lines[$i] -like "*const key*") {
        $startIdx = $i
        break
    }
}

if ($startIdx -ge 0) {
    Write-Host "Found at line $($startIdx + 1): $($lines[$startIdx])"
    
    # Show surrounding context
    for ($j = $startIdx; $j -lt [Math]::Min($startIdx + 20, $lines.Count); $j++) {
        Write-Host "  $($j+1): $($lines[$j])"
    }
}
