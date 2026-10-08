import fs from 'fs';

const file = 'C:/Users/soufien/Downloads/pointage-pro---livraison-20260817T161129Z-1-001/pointage-pro---livraison/components/SessionDetailPage.tsx';
let content = fs.readFileSync(file, 'utf8');

if (content.includes('currentPalette !== ALL_PALETTES && currentPaletteState && !isClosed && (')) {
  content = content.replace(
    /<div className=" mt-2\>[\s\S]*?<\/div>\s*\)\}/,
 '<button\n onClick={handleTogglePaletteState}\n className={\lex items-center justify-center px-3 py-2 border border-slate-300 rounded-lg transition-colors min-h-[44px] min-w-[44px] }\}\n title={currentPaletteState === \CLOTUREE\ ? \Rouvrir la palette\ : \Clôturer la palette\}\n >\n {currentPaletteState === \CLOTUREE\ ? <Unlock size={18} /> : <Lock size={18} />}\n </button>'
 );
 console.log('Fixed button format');
} else {
 console.log('Pattern not found');
}
fs.writeFileSync(file, content, 'utf8');
console.log('Done');
