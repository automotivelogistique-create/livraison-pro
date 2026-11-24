$path = 'pointage-pro---livraison\components\SessionDetailPage.tsx'
$lines = Get-Content -Path $path

# Fix 1: Remove buggy else-if in handleUpdateColis (lines 419-425)
# Replace lines 419-425 with the replacement comment
$replacement1 = @(
        "      // Removed: buggy else-if that was incorrectly clearing all scans for this key",
        "      // When reduceScansByQty returns empty removedScanIds, scans should remain unchanged"
)

# Lines 419-425 (1-indexed) ? indices 418-424 (0-indexed)
$lines = $lines[0..418] + $replacement1 + $lines[425..($lines.Count - 1)]

# Fix 2: Remove buggy else-if in handleRemoveColis 
# Find the second occurrence (now shifted by the line replacement)
$content = $lines -join "`r`n"
Write-Host "Checking after first fix..."
$idx2 = $content.IndexOf("// NEW: If no scans were removed (manually added colis), also clear scanned items for this key")
if ($idx2 -gt 0) {
    Write-Host "Second occurrence found, removing..."
    $oldBlock = @"
      // NEW: If no scans were removed (manually added colis), also clear scanned items for this key
      else if (activeSessionId) {
        const [cableCode, orderNumber] = key.split('-');
        setScannedItems(prev => prev.filter(s => 
          !(s.cableCode === cableCode && s.orderNumber === orderNumber)
        ));
        addSessionPrunes(activeSessionId, [], [], colisIds);
      }
"@
    $newBlock = @"
      // Removed: buggy else-if that was incorrectly clearing all scans for this key
      // When reduceScansByQty returns empty removedScanIds, scans should remain unchanged
      // Manual colis removals do not require scan modifications
"@
    $content = $content.Replace($oldBlock, $newBlock)
} else {
    Write-Host "Second occurrence not found (may already be removed)"
}

Set-Content -Path $path -Value $content -Encoding utf8
Write-Host "RAP-4 fixes applied!"
