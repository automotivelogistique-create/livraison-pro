$path = 'pointage-pro---livraison\components\SessionDetailPage.tsx'
$content = Get-Content -Path $path -Raw

# Show the exact bytes around line 419
$lines = $content -split "`r`n"
Write-Host "Lines 418-427:"
for ($i = 417; $i -lt 427; $i++) {
    Write-Host "  $($i+1): $($lines[$i])"
}
Write-Host "---"
Write-Host "Lines 458-472:"
for ($i = 457; $i -lt 472; $i++) {
    Write-Host "  $($i+1): $($lines[$i])"
}
