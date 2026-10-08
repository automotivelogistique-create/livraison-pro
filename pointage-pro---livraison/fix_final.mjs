import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

// Fix:
// 1. Remove lines 1037-1039 (0-indexed: 1036-1038) - the wrong additions
// 2. After line 1036 (0-indexed: 1035), add </main>
// 3. Fix line 1066 (0-indexed: 1065) from }} to }

const newLines = [
  ...lines.slice(0, 1036),  // Up to line 1036 (ExpediteurWindow closing inside main)
  '      </main>',  // Close main properly
  '',  // Empty line
  ...lines.slice(1039, 1066),  // Skip lines 1037-1039, keep entity modals outside main (lines 1042-1066)
  '      }',  // Fix line 1066: change }} to }
  ...lines.slice(1067)  // Rest of file (print area outside main)
];

fs.writeFileSync(filePath, newLines.join('\n'), 'utf8');
console.log('Fixed JSX structure');