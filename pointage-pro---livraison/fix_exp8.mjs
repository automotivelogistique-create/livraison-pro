import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Split into lines and fix line 1214 (0-indexed: 1213)
const lines = content.split('\n');

// Line 1214 (1-indexed) = index 1213
// Current: "      }" -> Should be "      }}"
if (lines[1213] && lines[1213].trim() === '}') {
  lines[1213] = '      }}';
  console.log('Fixed line 1214');
} else {
  console.log('Line 1214:', JSON.stringify(lines[1213]));
}

content = lines.join('\n');
fs.writeFileSync(filePath, content, 'utf8');
console.log('Done');