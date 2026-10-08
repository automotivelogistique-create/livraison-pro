/// <reference types="vitest/globals" />
import React from 'react';
import { render } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from '../services/AuthContext';
import { SyncProvider } from '../services/SyncContext';
import { AlertDialogProvider } from '../components/AlertDialog';

// Mock the windows that are expensive
vi.mock('../components/QuickSyncModal', () => ({ QuickSyncModal: () => null }));
vi.mock('../components/SettingsWindow', () => ({ SettingsWindow: () => null }));
vi.mock('../components/ArticleWindow', () => ({ ArticleWindow: () => null }));
vi.mock('../components/ClientWindow', () => ({ ClientWindow: () => null }));
vi.mock('../components/ExpediteurWindow', () => ({ ExpediteurWindow: () => null }));
vi.mock('../components/SessionFormWindow', () => ({ SessionFormWindow: () => null }));
vi.mock('../components/DownloadInvoiceTemplate', () => ({ DownloadInvoiceTemplate: () => null }));

describe('SessionsPage', () => {
  it('should render without crashing', async () => {
    const { SessionsPage } = await import('../components/SessionsPage');
    
    const { container } = render(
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
    
    console.log('Rendered successfully! HTML length:', container.innerHTML.length);
    console.log('Contains Sessions de livraison:', container.innerHTML.includes('Sessions de livraison'));
  });
});
