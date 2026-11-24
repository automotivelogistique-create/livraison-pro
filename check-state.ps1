$path = "pointage-pro---livraison\components\SessionDetailPage.tsx"
$content = Get-Content -Path $path -Raw

Write-Host "Checking existing state..."
Write-Host "split pattern found:" ($content -like "*key.split*-*")
Write-Host "MOD-2 fix found:" ($content -like "*(prev[key] || []).filter*")
Write-Host "RAP-5 fix found:" ($content -like "*lastIndexOf*")
Write-Host "RAP-4 marker found:" ($content -like "*NEW: If no scans were removed*")
