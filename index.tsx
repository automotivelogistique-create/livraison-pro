import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { AuthProvider } from './services/AuthContext';
import { SyncProvider } from './services/SyncContext';
import { AlertDialogProvider } from './components/AlertDialog';
import { AppRoutes } from './services/Router';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <HashRouter>
      <AuthProvider>
        <SyncProvider>
          <AlertDialogProvider>
            <AppRoutes />
          </AlertDialogProvider>
        </SyncProvider>
      </AuthProvider>
    </HashRouter>
  </React.StrictMode>
);
