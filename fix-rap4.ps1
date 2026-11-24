$path = 'pointage-pro---livraison\components\SessionDetailPage.tsx'
$content = Get-Content -Path $path -Raw

# Fix 1: Remove buggy else-if in handleUpdateColis (lines 419-425)
$oldBlock1 = @"
      // NEW: If no scans were removed (manually added colis), also clear scanned items for this key
      else if (activeSessionId) {
        const [cableCode, orderNumber] = key.split('-');
        setScannedItems(prev => prev.filter(s => 
          !(s.cableCode === cableCode && s.orderNumber === orderNumber)
        ));
      }
"@
$newBlock1 = "      // Removed: buggy else-if that was incorrectly clearing all scans for this key`r`n      // When reduceScansByQty returns empty removedScanIds, scans should remain unchanged"

$content = $content.Replace($oldBlock1, $newBlock1)
Write-Host "Fixed handleUpdateColis else-if"

# Fix 2: Remove buggy else-if in handleRemoveColis (lines 460-467)
$oldBlock2 = @"
      // NEW: If no scans were removed (manually added colis), also clear scanned items for this key
      else if (activeSessionId) {
        const [cableCode, orderNumber] = key.split('-');
        setScannedItems(prev => prev.filter(s => 
          !(s.cableCode === cableCode && s.orderNumber === orderNumber)
        ));
        addSessionPrunes(activeSessionId, [], [], colisIds);
      }
"@
$newBlock2 = "      // Removed: buggy else-if that was incorrectly clearing all scans for this key`r`n      // When reduceScansByQty returns empty removedScanIds, scans should remain unchanged`r`n      // Manual colis removals do not require scan modifications"

$content = $content.Replace($oldBlock2, $newBlock2)
Write-Host "Fixed handleRemoveColis else-if"

Set-Content -Path $path -Value $content -Encoding utf8
Write-Host "SessionDetailPage.tsx saved with RAP-4 fixes"
