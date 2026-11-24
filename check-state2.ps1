# Read SessionDetailPage.tsx
$path = "pointage-pro---livraison\components\SessionDetailPage.tsx"
$content = Get-Content -Path $path -Raw

# Check current state
Write-Host "MOD-2 fix (prev[key] || []).filter:" (-not ($content -like "*prev[key].filter*" -and -not ($content -like "*(prev[key] || []).filter*")))
Write-Host "RAP-5 fix (lastIndexOf):" ($content -like "*lastIndexOf*-*'*)
Write-Host "RAP-4 marker present:" ($content -like "*NEW: If no scans were removed*")

# Count occurrences
$splitCount = ($content -split "key.split('-')").Count - 1
Write-Host "key.split count:" $splitCount

# Check ReconciliationTable
$rtPath = "pointage-pro---livraison\components\ReconciliationTable.tsx"
$rt = Get-Content -Path $rtPath -Raw
Write-Host "RAP-2 fix:" ($rt -like "*activePalette, colisMap, scannedItems*")
Write-Host "RAP-3 fix:" ($rt -like "*if (liveScanned > 0) return liveScanned*")

# Check SyncContext
$scPath = "pointage-pro---livraison\services\SyncContext.tsx"
$sc = Get-Content -Path $scPath -Raw
Write-Host "SYNC-2 fix:" ($sc -like "*paletteStates: closeSessionState*" + "?" + ($sc -like "*closeSessionState?.paletteStates*"))
