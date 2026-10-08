import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Use regex to find and replace the pattern
content = content.replace(
  /onClose\(\) => setShowExpediteurs\(false\)\r\n            \/>}\r\n\r\n      \{\/\* Print area/,
  'onClose={() => setShowExpediteurs(false)}\r\n            />}}\r\n\r\n      {/* Print area'
);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed with regex');