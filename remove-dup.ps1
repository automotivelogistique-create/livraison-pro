$path = "pointage-pro---livraison\components\ReconciliationTable.tsx"
$lines = Get-Content -Path $path

# Show context around line 912-920
Write-Host "Context lines 911-922:"
for ($i = 910; $i -lt 922; $i++) {
    Write-Host "  $($i+1): $($lines[$i])"
}

# Remove the duplicate const currentLines on line 916 (index 915)
# Lines should be:
# 913: const currentLines = ... (KEEP - already declared)
# 914: onUpdateColis?.(...)
# 915: if (removedIds && ...) {
# 916: const currentLines = ... (REMOVE - DUPLICATE)
# 917: const removedLines = ...
# 918: onRemoveColis?.(...)

# Remove line 916 (index 915)
$lines = $lines[0..914] + $lines[916..($lines.Count - 1)]

Write-Host "`nAfter removal:"
for ($i = 908; $i -lt 920; $i++) {
    Write-Host "  $($i+1): $($lines[$i])"
}

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Removed duplicate currentLines declaration"
