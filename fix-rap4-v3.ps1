$path = 'pointage-pro---livraison\components\SessionDetailPage.tsx'
$lines = Get-Content -Path $path

# Fix the leftover comment in handleUpdateColis (line 419)
$lines[418] = "      // Removed: buggy else-if that was incorrectly clearing all scans for this key"
$lines[420] = "      // When reduceScansByQty returns empty removedScanIds, scans should remain unchanged"

# Fix the second else-if block in handleRemoveColis (lines 456-463)
# Lines are 1-indexed in output, 0-indexed in array
$lines[455] = "      // Removed: buggy else-if that was incorrectly clearing all scans for this key"
$lines[456] = "      // When reduceScansByQty returns empty removedScanIds, scans should remain unchanged"
$lines[457] = "      // Manual colis removals do not require scan modifications or prune tracking"
$lines[458] = ""
$lines[459] = ""
$lines[460] = ""
$lines[461] = ""
$lines[462] = ""

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Cleaned up both else-if blocks"
