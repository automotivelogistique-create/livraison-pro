# Check all fixes
$basePath = "pointage-pro---livraison"

# 1. MOD-2: Crash fix in handleRemoveColis
$sdp = Get-Content "$basePath\components\SessionDetailPage.tsx" -Raw
Write-Host "=== MOD-2 (crash fix) ==="
Write-Host "Fix applied:" ($sdp -like "*(prev[key] || []).filter*")

# 2. RAP-5: Key format consistency
Write-Host "`n=== RAP-5 (key splitting) ==="
Write-Host "lastIndexOf found:" ($sdp -like "*lastIndexOf*")
Write-Host "Remaining split('-') count:" ($sdp -split "split('-')").Count - 1

# 3. RAP-4: else-if blocks removed
Write-Host "`n=== RAP-4 (else-if removed) ==="
Write-Host "Buggy else-if removed:" (-not ($sdp -like "*const [cableCode, orderNumber] = key.split*"))
Write-Host "Comment present:" ($sdp -like "*Removed: buggy else-if*")

# 4. RAP-2: Filtre palette deps
$rt = Get-Content "$basePath\components\ReconciliationTable.tsx" -Raw
Write-Host "`n=== RAP-2 (palette filter deps) ==="
Write-Host "Fix applied:" ($rt -like "*activePalette, colisMap, scannedItems*")

# 5. RAP-3: effectiveScannedFor priority
Write-Host "`n=== RAP-3 (scanned priority) ==="
Write-Host "Fix applied:" ($rt -like "*if (liveScanned > 0) return liveScanned*")

# 6. MOD-1: Duplicate currentLines removed
Write-Host "`n=== MOD-1 (duplicate currentLines) ==="
Write-Host "Fix applied:" ($rt -like "*Compute currentLines ONCE*")

# 7. SYNC-2: closeSession paletteStates
$sc = Get-Content "$basePath\services\SyncContext.tsx" -Raw
Write-Host "`n=== SYNC-2 (closeSession paletteStates) ==="
Write-Host "Fix applied:" ($sc -like "*closeSessionState?.paletteStates*")
