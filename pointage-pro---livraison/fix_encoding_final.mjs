import fs from 'fs';
import path from 'path';

const fixFile = (filePath) => {
  const content = fs.readFileSync(filePath, 'utf8');
  const original = content;
  
  const replacements = [
    ['Ã©', 'é'],
    ['Ã¨', 'è'],
    ['Ãª', 'ê'],
    ['Ã«', 'ë'],
    ['Ã ', 'à'],
    ['Ã§', 'ç'],
    ['Ã¹', 'ù'],
    ['Ã»', 'û'],
    ['Ã´', 'ô'],
    ['Ã¶', 'ö'],
    ['Ã¯', 'ï'],
    ['Ã±', 'ñ'],
    ['Ã¼', 'ü'],
    ['Ã¿', 'ÿ'],
    ['Ã‰', 'É'],
    ['Ãˆ', 'È'],
    ['ÃŠ', 'Ê'],
    ['Ã‹', 'Ë'],
    ['Ã€', 'À'],
    ['Ã‡', 'Ç'],
    ['Ã˜', 'Ø'],
    ['Ã…', 'Å'],
    ['Ã†', 'Æ'],
    ['Ãž', 'Þ'],
    ['ÃŸ', 'ß'],
    ['Ã°', 'ð'],
    ['Ã£', 'ã'],
    ['Ã²', 'ò'],
    ['Ã³', 'ó'],
    ['Ã¤', 'ä'],
    ['Ã¥', 'å'],
    ['Ã¦', 'æ'],
    ['Ã¢', 'â'],
    ['Ã®', 'î'],
    ['Ã¬', 'ì'],
    ['Ã­', 'í'],
    ['Ãµ', 'õ'],
    ['Ã·', '÷'],
    ['Ã¸', 'ø'],
    ['Ãº', 'ú'],
    ['Ã¾', 'þ'],
    ['Ã½', 'ý'],
  ];

  let fixed = content;
  replacements.forEach(([from, to]) => {
    fixed = fixed.replace(new RegExp(from, 'g'), to);
  });

  if (fixed !== original) {
    fs.writeFileSync(filePath, fixed, 'utf8');
    console.log(`Fixed: ${filePath}`);
    return true;
  }
  return false;
};

fixFile(path.join(process.cwd(), 'App.tsx'));
fixFile(path.join(process.cwd(), 'services', 'SyncContext.tsx'));

console.log('Done');