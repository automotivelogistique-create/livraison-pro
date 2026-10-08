import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

// Current structure (0-indexed):
// 1027: [            }]  // ClientWindow closing
// 1028: [            {showExpediteurs && <ExpediteurWindow  // INSIDE main - REMOVE
// 1029: [              expediteurs={expediteurs}
// ...
// 1035: [            />}
// 1036: [      </main>]  // My previous fix
// 1037: []
// 1038: []
// 1039: []
// 1040: []
// 1041: [      {/* Entity modals - outside main... */}]
// 1042: [      {showArticles && <ArticleWindow>]  // OUTSIDE main - KEEP
// ...
// 1057: [      {showExpediteurs && <ExpediteurWindow>]  // OUTSIDE ExpediteurWindow
// 1058: [        expediteurs={expediteurs}
// ...
// 1064: [      }}]  // WRONG - should be }
// 1065: [      }]     // EXTRA - REMOVE
// 1066: []
// 1067: [      {/* Print area... */}]

// Fix:
// 1. Keep up to line 1028 (index 1027) - ClientWindow closing
// 2. Add </main>
// 3. Skip lines 1028-1036 (ExpediteurWindow inside main + my </main> + empty lines)
// 4. Keep entity modals outside main (lines 1041+)
// 5. Fix outside ExpediteurWindow: }} -> }, remove extra }

const newLines = [
  ...lines.slice(0, 1028),  // Up to ClientWindow closing (index 1027)
  '      </main>',  // Close main
  '',  // Empty line
  ...lines.slice(1040, 1064),  // Entity modals outside main (from comment to before outside ExpediteurWindow closing)
  '      }',  // Fix: change }} to }
  ...lines.slice(1066)  // Rest (print area)
];

fs.writeFileSync(filePath, newLines.join('\n'), 'utf8');
console.log('Fixed');