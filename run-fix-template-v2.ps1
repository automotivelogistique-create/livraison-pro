$code = @"
const fs = require("fs");
const path = "pointage-pro---livraison\\components\\SessionDetailPage.tsx";
let content = fs.readFileSync(path, "utf8");

// Fix 1: Replace broken template literal on line 581
// The current broken line is: "      const key = ${inv.cableCode}-;"
// We need: "      const key = `${inv.cableCode}-${inv.orderNumber}`;"

// Use a more robust approach - find the broken pattern
const brokenPattern = /      const key = \$\{inv\.cableCode\}-;$/;
if (content.match(brokenPattern)) {
    content = content.replace(brokenPattern, "      const key = `${inv.cableCode}-${inv.orderNumber}`;");
    console.log("Fixed template literal");
} else {
    console.log("Template literal pattern not found with regex");
    // Try to find what's there
    const lines = content.split("\n");
    for (let i = 580; i < 600; i++) {
        if (lines[i] && lines[i].includes("cableCode")) {
            console.log("Line " + (i+1) + ": [" + lines[i] + "]");
        }
    }
}

// Fix 2: Add missing closing }); for invoiceItems.forEach block
// Line 597 should have }); before qtyByKey.forEach
const brokenSection = "      });\n      qtyByKey.forEach((qty, key) => {";
const fixedSection = "      });\n    });\n    qtyByKey.forEach((qty, key) => {";

if (content.includes(brokenSection)) {
    content = content.replace(brokenSection, fixedSection);
    console.log("Fixed missing closing });");
} else {
    console.log("Closing brace pattern not found");
}

fs.writeFileSync(path, content, "utf8");
console.log("File saved");
" @
Set-Content -Path "fix-template-v2.js" -Value $code -Encoding utf8
node fix-template-v2.js
