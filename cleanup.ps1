$path = 'pointage-pro---livraison\components\SessionDetailPage.tsx'
$lines = Get-Content -Path $path

# Clean up duplicate comment in handleUpdateColis (line 420)
$lines[419] = "      // Removed: buggy else-if that was incorrectly clearing all scans for this key"
$lines[420] = "      // When reduceScansByQty returns empty removedScanIds, scans should remain unchanged"

# Remove extra blank lines 459-463 (0-indexed: 458-462)
$lines[459] = ""
$lines[460] = ""
$lines[461] = ""
$lines[462] = ""

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Cleaned up comments and blank lines"
