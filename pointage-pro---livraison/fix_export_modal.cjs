const fs = require('fs');
const content = fs.readFileSync('components/ExportReportModal.tsx', 'utf8');

// Fix the generatePDF function - ensure the function body has opening brace
let newContent = content.replace(
  /const generatePDF = async \(\) => \{\s*setIsGenerating\(true\);\s*try \{/g,
  'const generatePDF = async () => {\n  setIsGenerating(true);\n  try {'
);

fs.writeFileSync('components/ExportReportModal.tsx', newContent, 'utf8');
console.log('Fixed generatePDF function');