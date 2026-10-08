import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Fix the double closing brace
content = content.replace(/      \}\}/g, '      }');

// Fix the entity modals comment syntax
content = content.replace(/\s*\*\/\}/g, '      }');

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed');