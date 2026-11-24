/// <reference types="vitest/globals" />
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { BrowserRouter } from 'react-router-dom';
import fs from 'fs';

async function loadAll(path: string, name: string) {
  try {
    const mod = await import(/* @vite-ignore */ path);
    const exported = mod[name];
    return { name, path, type: exported === undefined ? 'UNDEFINED' : typeof exported, isUndefined: exported === undefined };
  } catch (e) {
    return { name, path, type: 'ERROR', error: e.message };
  }
}

test('SessionsPage component exists and is a function', async () => {
  const mod = await import('../components/SessionsPage');
  expect(typeof mod.SessionsPage).toBe('function');
  expect(typeof mod.default).toBe('function');
  fs.writeFileSync('test-results.txt', 'SessionsPage is a function ✓');
});

test('SessionList component exists and is a function', async () => {
  const mod = await import('../components/SessionList');
  expect(typeof mod.SessionList).toBe('function');
});
