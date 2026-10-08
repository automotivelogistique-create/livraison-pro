import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Revert all comment changes - restore original JSX comment syntax
// The original file used {/* comment } syntax which was working
// Only fix the specific syntax errors:

// 1. Fix {/Modaux entités } -> {/* Modaux entités */}
content = content.replace(/\{\/Modaux entités\s*\}/g, '{/* Modaux entités */}');

// 2. Fix */} -> } (remove extra */ from over-fixed comments)
// This pattern matches */} at the end of JSX comments
content = content.replace(/\{\/\*([^}]+?)\*\/\s*\*\/\}/g, '{/*$1*/}');
content = content.replace(/\{\/\*([^}]+?)\*\/\s*\}/g, '{/*$1*/}');

// 3. Fix double closing braces
content = content.replace(/      \}\}/g, '      }');

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed syntax errors only');