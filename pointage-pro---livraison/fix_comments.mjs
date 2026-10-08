import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Fix JSX comment syntax: {/* comment } -> {/* comment */}
content = content.replace(/\{\/\*\s*([^}]+?)\s*\}\}/g, '{/* $1 */}');

// Fix any remaining double braces
content = content.replace(/      \}\}/g, '      }');

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed JSX comments');