$path = 'pointage-pro---livraison\components\ReconciliationTable.tsx'
$lines = Get-Content -Path $path

# Fix the broken template literal on line 263 (index 262)
# The issue is ${s.cableCode} is being interpreted by PowerShell
# We need to use backtick to escape the dollar sign in the PowerShell string
$lines[262] = "      .filter(s => ``$`{s.cableCode}`-`${s.orderNumber}`" === key)"

Write-Host "Line 263 after fix:"
Write-Host "  $($lines[262])"

Set-Content -Path $path -Value ($lines -join "`r`n") -Encoding utf8
Write-Host "Fixed template literal"
