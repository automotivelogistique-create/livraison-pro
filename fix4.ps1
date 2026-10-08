$content = [IO.File]::ReadAllText('C:\Users\soufien\Downloads\pointage-pro---livraison-20260817T161129Z-1-001\pointage-pro---livraison\components\ReconciliationTable.tsx', [Text.Encoding]::UTF8)
$old = '<td className={px-6 py-3 text-right font-bold ${totals.diff < 0 ? ''text-rose-500'' : totals.diff > 0 ? ''text-emerald-500'' : ''text-slate-900''}}>'
$new = '<td className={px-6 py-3 text-right font-bold ${( () => { const eff = totals.scanned; const d = eff - totals.expected; if (d === 0) return ''text-emerald-500''; if (eff === 0) return ''text-rose-500''; if (d < 0) return ''text-amber-500''; return ''text-blue-500''; })() }}>'
$content = $content -replace [regex]::Escape($old), $new
$old2 = 'totals.diff > 0 ? `${totals.diff}` : totals.diff'
$new2 = '( () => { const eff = totals.scanned; const d = eff - totals.expected; return d > 0 ? `${d > 0 ? "+" : ""}`${d}` : d; })()'
$content = $content -replace [regex]::Escape($old2), $new2
[IO.File]::WriteAllText('C:\Users\soufien\Downloads\pointage-pro---livraison-20260817T161129Z-1-001\pointage-pro---livraison\components\ReconciliationTable.tsx', $content, [Text.Encoding]::UTF8)
Write-Host 'Fixed footer diff'