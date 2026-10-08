import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

// Fix:
// 1. Remove entity modals from inside main (lines 1029-1036, 0-indexed: 1028-1035)
// 2. Fix outside ExpediteurWindow: line 1065 (0-indexed: 1064) }} -> }, remove line 1066 (0-indexed: 1065)
// Current structure around line 1028-1067:
// 1028: [            {showExpediteurs && <ExpediteurWindow
// ...
// 1036: [            />}
// 1037: [      </main>]
// ...
// 1041: [      {/* Entity modals - outside main for cleaner JSX structure */}]
// 1042: [      {showArticles && <ArticleWindow
// ...
// 1058: [      {showExpediteurs && <ExpediteurWindow
// ...
// 1065: [      }}]
// 1066: [      }]

// New structure:
// - Keep up to line 1028 (ClientWindow closing)
// 1029: Add </main>
// Then entity modals outside main (current lines 1041-1067)
// Fix outside ExpediteurWindow: line 1065 }} -> }, remove line 1066

const newLines = [
  ...lines.slice(0, 1029),  // Up to line 1028 (ClientWindow closing)
  '      </main>',  // Close main
  '',  // Empty line
  ...lines.slice(1040, 1065),  // Entity modals outside main (lines 1041-1065)
  '      }',  // Fix: change }} to }
  ...lines.slice(1067)  // Rest (print area)
];

fs.writeFileSync(filePath, newLines.join('\n'), 'utf8');
console.log('Fixed');