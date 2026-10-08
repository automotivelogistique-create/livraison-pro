import { test, expect, vi } from 'vitest';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../services/AuthContext';
import { SyncProvider } from '../services/SyncContext';
import { AlertDialogProvider } from '../components/AlertDialog';

// Mock expensive child components
vi.mock('../components/QuickSyncModal', () => ({ QuickSyncModal: () => null }));
vi.mock('../components/SettingsWindow', () => ({ SettingsWindow: () => null }));
vi.mock('../components/ArticleWindow', () => ({ ArticleWindow: () => null }));
vi.mock('../components/ClientWindow', () => ({ ClientWindow: () => null }));
vi.mock('../components/ExpediteurWindow', () => ({ ExpediteurWindow: () => null }));
vi.mock('../components/SessionFormWindow', () => ({ SessionFormWindow: () => null }));
vi.mock('../components/DownloadInvoiceTemplate', () => ({ DownloadInvoiceTemplate: () => null }));

test('SessionsPage renders', async () => {
  const { SessionsPage } = await import('../components/SessionsPage');
  const root = document.createElement('div');
  root.id = 'root';
  document.body.appendChild(root);
  
  const container = createRoot(root);
  
  let error: Error | null = null;
  try {
    container.render(
      <BrowserRouter>
        <AuthProvider>
          <SyncProvider>
            <AlertDialogProvider>
              <SessionsPage />
            </AlertDialogProvider>
          </SyncProvider>
        </AuthProvider>
      </BrowserRouter>
    );
  } catch (e) {
    error = e as Error;
  }
  
  // Give it a moment to render
  await new Promise(r => setTimeout(r, 1000));
  
  const html = root.innerHTML;
  if (error) {
    console.log('Render error:', error.message);
  } else {
    console.log('Rendered successfully! HTML length:', html.length);
    console.log('Has "Sessions de livraison":', html.includes('Sessions de livraison'));
  }
  
  expect(error).toBeNull();
  container.unmount();
  root.remove();
});
