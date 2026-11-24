$path = "pointage-pro---livraison\components\SessionDetailPage.tsx"
$content = Get-Content -Path $path -Raw

Write-Host "=== SessionDetailPage.tsx ==="
Write-Host "MOD-2 fix:" ($content -like "*(prev[key] || []).filter*")
Write-Host "RAP-5 fix (lastIndexOf):" ($content -like "*lastIndexOf*")
Write-Host "RAP-4 marker present:" ($content -like "*NEW: If no scans were removed*")

Write-Host "=== ReconciliationTable.tsx ==="
$rtPath = "pointage-pro---livraison\components\ReconciliationTable.tsx"
$rt = Get-Content -Path $rtPath -Raw
Write-Host "RAP-2 fix:" ($rt -like "*activePalette, colisMap, scannedItems*")
Write-Host "RAP-3 fix:" ($rt -like "*liveScanned > 0*")
Write-Host "MOD-1 fix:" (-not ($rt -like "*const currentLines = (editorKey*") -or ($rt -like "*Compute currentLines ONCE*"))

Write-Host "=== SyncContext.tsx ==="
$scPath = "pointage-pro---livraison\services\SyncContext.tsx"
$sc = Get-Content -Path $scPath -Raw
Write-Host "SYNC-2 fix:" ($sc -like "*closeSessionState*.paletteStates*")
