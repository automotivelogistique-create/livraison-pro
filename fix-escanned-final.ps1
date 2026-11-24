$path = "pointage-pro---livraison\components\ReconciliationTable.tsx"
$lines = Get-Content -Path $path

# Remove duplicate line 259 (index 258)
# Line 259 is a duplicate of line 260
$lines = $lines[0..257] + $lines[259..($lines.Count - 1)]

# Fix the template literal on line 263 (now index 262 after removal)
# Current: "      .filter(s => `${s.cableCode}- === key)"
# Should be: "      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)"
$bt = [char]96  # backtick
$lines[262] = "      .filter(s => " + $bt + "`$" + "{s.cableCode}" + "-" + "`$" + "{s.orderNumber}" + $bt + " === key)"

Write-Host "Fixed line 263:" $lines[262]

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Fixed: duplicate removal and template literal"
