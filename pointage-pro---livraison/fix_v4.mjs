import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'components', 'SessionDetailPage.tsx');
let content = fs.readFileSync(filePath, 'utf8');
const lines = content.split('\n');

// Current structure after my fixes (0-indexed):
// 1028: [      </main>]
// 1029: []
// 1030: [      {showClients && <ClientWindow>]  // WRONG ORDER - should be Article first
// ...
// 1038: [      }]  // ClientWindow closing
// 1039: [      {showExpediteurs && <ExpediteurWindow>]  // Missing ArticleWindow!
// ...
// 1046: [      }}]  // WRONG - should be }
// 1047: [      }]  // EXTRA - REMOVE
// 1048: [      {/* Print area... */}]

// Fix:
// 1. Keep up to </main> (index 1028)
// 2. Add correct entity modals outside main: Article, Client, Expediteur
// 3. Fix closing braces

const entityModals = [
  '      {/* Entity modals - outside main for cleaner JSX structure */}',
  '      {showArticles && <ArticleWindow',
  '        articles={articles}',
  '        onAdd={sync.addArticle}',
  '        onImport={articles => articles.forEach(a => sync.addArticle(a))}',
  '        onUpdate={sync.updateArticle}',
  '        onDelete={sync.deleteArticle}',
  '        onClose={() => setShowArticles(false)}',
  '      />}',
  '      {showClients && <ClientWindow',
  '        clients={clients}',
  '        onAdd={sync.addClient}',
  '        onImport={clients => clients.forEach(c => sync.addClient(c))}',
  '        onUpdate={sync.updateClient}',
  '        onDelete={sync.deleteClient}',
  '        onClose={() => setShowClients(false)}',
  '      />}',
  '      {showExpediteurs && <ExpediteurWindow',
  '        expediteurs={expediteurs}',
  '        onAdd={sync.addExpediteur}',
  '        onImport={expediteurs => expediteurs.forEach(e => sync.addExpediteur(e))}',
  '        onUpdate={sync.updateExpediteur}',
  '        onDelete={sync.deleteExpediteur}',
  '        onClose={() => setShowExpediteurs(false)}',
  '      />}',
  '',
  '      {/* Print area - outside main for cleaner JSX structure */}'
];

const newLines = [
  ...lines.slice(0, 1029),  // Up to </main> (index 1028)
  '',  // Empty line
  ...entityModals,
  // Find print area start and add rest
  ...lines.slice(lines.findIndex(l => l.includes('Print area - outside main')))
];

fs.writeFileSync(filePath, newLines.join('\n'), 'utf8');
console.log('Fixed entity modals');