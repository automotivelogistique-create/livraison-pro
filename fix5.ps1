$content = [IO.File]::ReadAllText('C:\Users\soufien\Downloads\pointage-pro---livraison-20260817T161129Z-1-001\pointage-pro---livraison\components\ReconciliationTable.tsx', [Text.Encoding]::UTF8)
$old = '<td className={{px-6 py-4 text-right font-bold ${( () => { const eff = colisQtyFor(rkey) || row.scannedQuantity; const d = eff - row.item.expectedQuantity; if (d === 0) return ''text-emerald-500''; if (eff === 0) return ''text-rose-500''; if (d < 0) return ''text-amber-500''; return ''text-blue-500''; })() }}>
            {row.diff > 0 ? `${row.diff}` : row.diff}
          </td>
          <td className="px-6 py-4 text-right font-bold text-rose-600">
            {Math.max(0, row.item.expectedQuantity - (colisQtyFor(rkey) || (colisQtyFor(rkey) || (colisQtyFor(rkey) || (colisQtyFor(rkey) || (colisQtyFor(rkey) || (colisQtyFor(rkey) || (colisQtyFor(rkey) || (colisQtyFor(rkey) || row.scannedQuantity)))))))))}
          </td>'
$new = '<td className={{px-6 py-4 text-right font-bold ${( () => { const eff = colisQtyFor(rkey) || row.scannedQuantity; const d = eff - row.item.expectedQuantity; if (d > 0) return ''text-blue-500''; if (d < 0) return ''text-rose-500''; return ''text-slate-900''; })() }}>
            {(() => { const eff = colisQtyFor(rkey) || row.scannedQuantity; const d = eff - row.item.expectedQuantity; return d > 0 ? `${d > 0 ? "+" : ""}`${d}` : d; })()}
          </td>'
$content = $content -replace [regex]::Escape($old), $new
[IO.File]::WriteAllText('C:\Users\soufien\Downloads\pointage-pro---livraison-20260817T161129Z-1-001\pointage-pro---livraison\components\ReconciliationTable.tsx', $content, [Text.Encoding]::UTF8)
Write-Host 'Fixed diff column'