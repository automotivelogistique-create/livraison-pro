import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// The actual pattern is />}\r\n        {/* Print area - need to add another }
content = content.replace(
  'onClose={() => setShowExpediteurs(false)}\r\n            />}\r\n\r\n      {/* Print area',
  'onClose={() => setShowExpediteurs(false)}\r\n            />}}\r\n\r\n      {/* Print area'
);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed with />}');