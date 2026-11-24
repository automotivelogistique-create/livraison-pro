$code = @"
const fs = require("fs");
const path = "pointage-pro---livraison\\components\\SessionDetailPage.tsx";
let content = fs.readFileSync(path, "utf8");

// Fix the broken template literal
const oldLine = "      const key = `${inv.cableCode}-;";
const newLine = "      const key = `${inv.cableCode}-${inv.orderNumber}`;";

if (content.includes(oldLine)) {
    content = content.replace(oldLine, newLine);
    console.log("Fixed template literal in reconciliationData");
} else {
    console.log("Template literal pattern not found");
}

fs.writeFileSync(path, content, "utf8");
console.log("File saved");
"@
Set-Content -Path "fix-template.js" -Value $code -Encoding utf8
node fix-template.js
