$path = 'pointage-pro---livraison\components\SessionDetailPage.tsx'
$content = Get-Content -Path $path -Raw

# First, let's see the current state of the else-if blocks
$lines = $content -split "`r`n"
for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -like "*NEW: If no scans were removed*" -or $lines[$i] -like "*else if (activeSessionId)*" -or $lines[$i] -like "*splitIdx*") {
        Write-Host "Line $($i+1): $($lines[$i])"
    }
}
