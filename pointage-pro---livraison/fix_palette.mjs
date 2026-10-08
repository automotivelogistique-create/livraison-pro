import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
const oldInit = 'const [currentPalette, setCurrentPalette] = useState<string>(ALL_PALETTES);';
const newInit = `const [currentPalette, setCurrentPalette] = useState<string>(() => {
    // Initialize from persistence on mount
    if (sessionId) {
      return loadPersistedPalette(sessionId);
    }
    return ALL_PALETTES;
  });`;

let fileContent = fs.readFileSync(filePath, 'utf8');
if (fileContent.includes(oldInit)) {
    fileContent = fileContent.replace(oldInit, newInit);
    console.log('Fixed currentPalette initialization');
} else {
    console.log('Could not find oldInit pattern');
}

fs.writeFileSync(filePath, fileContent, 'utf8');
console.log('Done');