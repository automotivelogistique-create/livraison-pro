$path = 'pointage-pro---livraison\components\SessionDetailPage.tsx'
$content = Get-Content -Path $path -Raw

# Fix BUG RAP-5: Replace key.split('-') with lastIndexOf approach
$oldPattern = "const [cableCode, orderNumber] = key.split('-');"
$newPattern = "const splitIdx = key.lastIndexOf('-');`r`n  const cableCode = splitIdx > -1 ? key.substring(0, splitIdx) : '';`r`n  const orderNumber = splitIdx > -1 ? key.substring(splitIdx + 1) : '';"

$count = ([regex]::Matches($content, [regex]::Escape($oldPattern))).Count
Write-Host "Found split('-') occurrences:" $count

$content = $content -replace [regex]::Escape($oldPattern), $newPattern.Replace('$', '$$$$')

Set-Content -Path $path -Value $content -Encoding utf8
Write-Host "Fixed BUG RAP-5: Key splitting now uses lastIndexOf"
