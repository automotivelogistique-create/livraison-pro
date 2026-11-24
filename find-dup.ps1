$path = "pointage-pro---livraison\components\ReconciliationTable.tsx"
$lines = Get-Content -Path $path

# Find the duplicate currentLines on line 916 (index 915)
$startIdx = -1
for ($i = 905; $i -lt 920; $i++) {
    if ($lines[$i] -match "const currentLines = \(editorKey" -or $lines[$i] -match "const currentLines = (editorKey") {
        Write-Host "Found currentLines at line $($i+1): [$($lines[$i])]"
    }
}

# Remove the duplicate on line 916 (inside the if block)
# Lines 915-918:
#   915: if (removedIds && removedIds.length > 0) {
#   916:   const currentLines = ...  <-- DUPLICATE, REMOVE THIS
#   917:   const removedLines = ...
#   918:   onRemoveColis?.(...);
#
# The currentLines is already declared on line 913

for ($i = 915; $i -lt 918; $i++) {
    Write-Host "Line $($i+1): [$($lines[$i])]"
}
