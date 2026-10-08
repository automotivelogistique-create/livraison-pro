import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Fix line 1214: change "      }" to "      }}"
content = content.replace(
  '      }\n\n      {/* Print area',
  '      }}\n\n      {/* Print area'
);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed');