import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Direct string manipulation at the known position
const searchStr = 'onClose={() => setShowExpediteurs(false)}\r\n            />}\r\n\r\n      {/* Print area';
const replaceStr = 'onClose={() => setShowExpediteurs(false)}\r\n            />}}\r\n\r\n      {/* Print area';

const idx = content.indexOf(searchStr);
if (idx >= 0) {
  content = content.substring(0, idx) + replaceStr + content.substring(idx + searchStr.length);
  console.log('Found and replaced at index:', idx);
} else {
  console.log('Search string not found');
  // Try to find similar patterns
  const idx2 = content.indexOf('/>}\r\n\r\n      {/* Print area');
  if (idx2 >= 0) {
    console.log('Found shorter pattern at:', idx2);
  }
}

fs.writeFileSync(filePath, content, 'utf8');
console.log('Done');