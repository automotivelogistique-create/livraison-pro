import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// Fix the ExpediteurWindow closing - should be }} not }
content = content.replace(
  /onClose\(\) => setShowExpediteurs\(false\)\n      }\n\n      \{\/\* Print area/,
  `onClose={() => setShowExpediteurs(false)}\n      }}\n\n      {/* Print area`
);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Fixed ExpediteurWindow closing');