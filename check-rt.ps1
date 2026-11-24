$rt = Get-Content 'pointage-pro---livraison\components\ReconciliationTable.tsx' -Raw
Write-Host "RAP-3 liveScanned>0 found:" ($rt -like "*liveScanned > 0*")
$idx = $rt.IndexOf('effectiveScannedFor')
Write-Host $rt.Substring($idx, 400)
