import fs from 'fs';
import path from 'path';

function walk(dir, ext) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      if (!['node_modules', '.git', 'android', 'backups', 'dist', 'backup'].includes(file)) {
        results = results.concat(walk(fullPath, ext));
      }
    } else if (ext.includes(path.extname(file))) {
      results.push(fullPath);
    }
  });
  return results;
}

const files = walk('.', ['.tsx', '.ts', '.css', '.html']);
const badChars = ['Ã©', 'Ã¨', 'Ãª', 'Ã«', 'Ã ', 'Ã§', 'Ã¹', 'Ã»', 'Ã´', 'Ã¶', 'Ã¯', 'Ã±', 'Ã¼', 'Ã¿', 'Ã‰', 'Ãˆ', 'ÃŠ', 'Ã‹', 'Ã€', 'Ã‡', 'Ã˜', 'Ã…', 'Ã†', 'Ãž', 'ÃŸ', 'Ã°', 'Ã£', 'Ã²', 'Ã³', 'Ã¤', 'Ã¥', 'Ã¦', 'Ã¢', 'Ã½', 'Ã»', 'Ã¬', 'Ã­', 'Ã®', 'Ã°', 'Ã±', 'Ã²', 'Ã³', 'Ã´', 'Ãµ', 'Ã¶', 'Ã·', 'Ã¸', 'Ã¹', 'Ãº', 'Ã»', 'Ã¼', 'Ã½', 'Ã¾', 'Ã¿'];

let totalIssues = 0;
files.forEach(file => {
  try {
    const content = fs.readFileSync(file, 'utf8');
    badChars.forEach(bad => {
      const count = (content.match(new RegExp(bad, 'g')) || []).length;
      if (count > 0) {
        console.log(`ISSUE: ${file} - found '${bad}' ${count} time(s)`);
        totalIssues += count;
      }
    });
  } catch(e) {}
});

console.log(`\nTotal issues found: ${totalIssues}`);