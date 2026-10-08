import { test, expect, vi } from 'vitest';
import fs from 'fs';

// Let's check if the problem is with how the components are imported
test('verify SessionsPage imports', async () => {
  const mod = await import('../components/SessionsPage');
  
  // Check that SessionsPage is a valid React component
  expect(typeof mod.SessionsPage).toBe('function');
  expect(typeof mod.default).toBe('function');
  
  // Check that it's not a string or undefined
  expect(mod.SessionsPage).not.toBeUndefined();
  expect(mod.SessionsPage).not.toBeNull();
  
  fs.writeFileSync('test-results.txt', 'SessionsPage import verified\n');
  fs.appendFileSync('test-results.txt', `SessionsPage typeof: ${typeof mod.SessionsPage}\n`);
  fs.appendFileSync('test-results.txt', `SessionsPage name: ${mod.SessionsPage.name || 'anonymous'}\n`);
});

test('verify SessionList imports', async () => {
  const mod = await import('../components/SessionList');
  
  expect(typeof mod.SessionList).toBe('function');
  expect(mod.SessionList).not.toBeUndefined();
  
  fs.appendFileSync('test-results.txt', `\nSessionList import verified\n`);
  fs.appendFileSync('test-results.txt', `SessionList typeof: ${typeof mod.SessionList}\n`);
  fs.appendFileSync('test-results.txt', `SessionList name: ${mod.SessionList.name || 'anonymous'}\n`);
});

test('verify all window components', async () => {
  const windows = [
    ['../components/QuickSyncModal', 'QuickSyncModal'],
    ['../components/SettingsWindow', 'SettingsWindow'],
    ['../components/ArticleWindow', 'ArticleWindow'],
    ['../components/ClientWindow', 'ClientWindow'],
    ['../components/ExpediteurWindow', 'ExpediteurWindow'],
    ['../components/SessionFormWindow', 'SessionFormWindow'],
  ];
  
  for (const [path, name] of windows) {
    const mod = await import(/* @vite-ignore */ path);
    const component = mod[name];
    fs.appendFileSync('test-results.txt', `\n${name}: typeof=${typeof component}, isUndefined=${component === undefined}\n`);
  }
});
