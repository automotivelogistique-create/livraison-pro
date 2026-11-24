$basePath = "pointage-pro---livraison"

Write-Host "=== Verification of all fixes ==="
Write-Host ""

# 1. MOD-2: Crash fix
$sdp = Get-Content "$basePath\components\SessionDetailPage.tsx" -Raw
Write-Host "MOD-2 (crash in handleRemoveColis):" (-not ($sdp -like "*prev[key].filter(line*"))
Write-Host "  Pattern found (prev[key] || []).filter:" ($sdp -like "*(prev[key] || []).filter*")

# 2. RAP-5: Key splitting
Write-Host ""
Write-Host "RAP-5 (key splitting uses lastIndexOf):" ($sdp -like "*lastIndexOf*")
Write-Host "  split('-') remaining:" (-not ($sdp -like "*key.split('-')*"))

# 3. RAP-4: else-if removed
Write-Host ""
Write-Host "RAP-4 (else-if removed):" (-not ($sdp -like "*const [cableCode, orderNumber] = key.split*"))

# 4. RAP-2: Filtre palette deps
$rt = Get-Content "$basePath\components\ReconciliationTable.tsx" -Raw
Write-Host ""
Write-Host "RAP-2 (palette filter deps):" ($rt -like "*activePalette, colisMap, scannedItems*")

# 5. RAP-3: Priority scans
Write-Host ""
Write-Host "RAP-3 (priority scanned items):" ($rt -like "*if (liveScanned > 0) return liveScanned*")

# 6. MOD-1: Duplicate currentLines removed
Write-Host ""
Write-Host "MOD-1 (duplicate currentLines removed):" ($rt -like "*// Compute currentLines ONCE*")

# 7. SYNC-2: closeSession paletteStates
$sc = Get-Content "$basePath\services\SyncContext.tsx" -Raw
Write-Host ""
Write-Host "SYNC-2 (closeSession paletteStates):" ($sc -like "*closeSessionState?.paletteStates*")
Write-Host "  closeSession function has paletteStates:" ($sc -like "*paletteStates: closeSessionState?.paletteStates || s.paletteStates || {}*")
