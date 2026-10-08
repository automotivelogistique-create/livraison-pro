import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Fix the specific malformed comment
content = content.replace(/\{\/Modaux entités\s*\}/g, '{/* Modaux entités */}');

// Fix JSX comment syntax: {/* comment } -> {/* comment */}
content = content.replace(/\{\/\*\s*([^}]+?)\s*\}\}/g, '{/* $1 */}');
content = content.replace(/\{\/\*\s*([^}]+?)\s*\}\s*\}/g, '{/* $1 */}');
content = content.replace(/\{\/\*\s*([^}]+?)\s*\}/g, '{/* $1 */}');

// Fix any remaining double braces
content = content.replace(/      \}\}/g, '      }');

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed');