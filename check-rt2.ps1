$path = 'pointage-pro---livraison\components\ReconciliationTable.tsx'
$lines = Get-Content -Path $path

# Remove the duplicate line 259 (the first declaration)
# Check current state of lines 258-272
Write-Host "Current lines 258-272:"
for ($i = 257; $i -lt 272; $i++) {
    Write-Host "  $($i+1): $($lines[$i])"
}
