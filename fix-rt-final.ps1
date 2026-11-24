$path = 'pointage-pro---livraison\components\ReconciliationTable.tsx'
$lines = Get-Content -Path $path

# Remove duplicate line 259 (0-indexed 258 -> remove it)
# Actually line 259 and 260 are the same, we need to remove line 259 (index 258)
# Wait, line 259 is the first one and 260 is the duplicate, so remove index 259

# First fix the broken template literal on line 264
$lines[263] = "      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)"

# Remove the duplicate function declaration line (index 259)
$lines = $lines[0..258] + $lines[260..($lines.Count - 1)]

Write-Host "After fix - lines 258-272:"
for ($i = 257; $i -lt 272; $i++) {
    if ($i -lt $lines.Count) {
        Write-Host "  $($i+1): $($lines[$i])"
    }
}

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Fixed duplicate and broken template literal"
