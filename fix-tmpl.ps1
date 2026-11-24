$path = 'pointage-pro---livraison\components\ReconciliationTable.tsx'
$lines = Get-Content -Path $path

# Show current line 263
Write-Host "Current line 263:"
Write-Host "[$($lines[262])]"

# Fix line 263 - use chr(96) for backtick
# The correct line should be: "      .filter(s => `${s.cableCode}-${s.orderNumber}` === key)"
# In PowerShell, we can use [char]96 for backtick
$bt = [char]96
$line = "      .filter(s => " + $bt + `${s.cableCode}-${s.orderNumber}` + $bt + " === key)"
$lines[262] = $line

Write-Host "New line 263:"
Write-Host "[$($lines[262])]"

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Fixed template literal on line 263"
