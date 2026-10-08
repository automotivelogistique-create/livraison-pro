import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

// Remove lines 1037-1187 (0-indexed: 1036-1186) - the duplicate print-area content inside main
// Keep lines 0-1036 (up to ExpediteurWindow closing), then add proper closing for main

const newLines = [
  ...lines.slice(0, 1037),  // Keep up to line 1037 (ExpediteurWindow closing)
  '        )}',  // Close the entity modals conditional
  '      </main>',  // Close main
  '',  // Empty line
  ...lines.slice(1188)  // Skip the duplicate print-area and start from line 1189 (Entity modals outside main)
];

fs.writeFileSync(filePath, newLines.join('\n'), 'utf8');
console.log('Fixed - removed duplicate print-area from inside main');