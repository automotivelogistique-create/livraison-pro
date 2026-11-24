$path = 'pointage-pro---livraison\components\ReconciliationTable.tsx'
$lines = Get-Content -Path $path

# Show current line 263
Write-Host "Current line 263:"
Write-Host "[$($lines[262])]"

# Fix line 263 - use char code 96 for backtick and escape dollar signs
$bt = [char]96
$line = "      .filter(s => " + $bt + "`$" + "{s.cableCode}" + "-" + "`$" + "{s.orderNumber}" + $bt + " === key)"
$lines[262] = $line

Write-Host "New line 263:"
Write-Host "[$($lines[262])]"

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Fixed template literal on line 263"
