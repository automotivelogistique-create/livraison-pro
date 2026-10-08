# Plan: Fix Comptage Colis + Race Condition Sync + Titre PDF

## BUG 1 - Comptage colis manuel dans colisDetailForPalette (App.tsx:740-779)
- manualRows.push ignore l.nbColis - chaque ligne = 1 colis
- aggregation += 1 instead de += r.nbColis

## BUG 2 - Race condition mirror effect (SyncContext.tsx:347-370)
- Push effect setSessions -> mirror effect setScannedItems -> overwrite local state
- Scanning 2x rapidement = 1er scan perdu

## BUG 3 - Closures stale dans handleDeleteRow/handleAssignPalette (App.tsx)
- scanIds/updatedScannedItems utilise closure stale au lieu de prev state

## BUG 4 - Titre PDF (App.tsx:2225-2230)
- "PALETTE N° PAL-004" -> strip PAL- prefix
- Date sous titre -> déplacer coin supérieur droit
