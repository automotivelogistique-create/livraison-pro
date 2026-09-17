// SessionsPage - Liste de toutes les sessions (wrapper SessionList)
import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SessionList } from './SessionList';
import { useAuth } from '../services/AuthContext';
import { useSync } from '../services/SyncContext';
import { can } from '../services/permissions';
import { getCompanyName } from '../services/settings';
import { QuickSyncModal } from './QuickSyncModal';
import { SettingsWindow } from './SettingsWindow';
import { ArticleWindow } from './ArticleWindow';
import { ClientWindow } from './ClientWindow';
import { ExpediteurWindow } from './ExpediteurWindow';
import { SessionFormWindow, SessionFormData } from './SessionFormWindow';
import { DownloadInvoiceTemplate } from './DownloadInvoiceTemplate';

export const SessionsPage: React.FC = () => {
  const { user, logout: handleLogout } = useAuth();
  const { serverUrl, syncEnabled, syncConnected, lastSyncAt, pullNow, setServerUrl, toggleSync } = useSync();
  const navigate = useNavigate();
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showArticles, setShowArticles] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [showExpediteurs, setShowExpediteurs] = useState(false);
  const [newSessionSignal, setNewSessionSignal] = useState(0);
  const [sessions, setSessions] = useState<any[]>([]); // Injected via props in real app

  // Pour l'instant, on utilise le contexte global ou on passe les sessions via props
  // Ici on simule avec un state local - à connecter avec le vrai état

  const handleOpenSession = (session: any) => {
    navigate(`/sessions/${session.id}`);
  };

  const handleAddSession = (data: SessionFormData) => {
    // À connecter avec le vrai handler
    setNewSessionSignal(n => n + 1);
  };

  const handleUpdateSession = (id: string, data: SessionFormData) => {
    // À connecter
  };

  const handleDeleteSession = (id: string) => {
    // À connecter
  };

  const handleCloseSession = (id: string) => {
    // À connecter
  };

  const handleReopenSession = (id: string) => {
    // À connecter
  };

  const handleMenuReturn = () => {
    navigate('/home');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-[calc(env(safe-area-inset-bottom)+76px)]">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm px-4 py-3 flex items-center justify-between gap-3 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30">
            <span className="text-white font-black text-lg">🚚</span>
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">{getCompanyName()}</h1>
            <p className="text-xs text-slate-500">Sessions de livraison</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {can(user, 'MANAGE_SERVER') && (
            <button
              onClick={() => setShowSyncModal(true)}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1"
              title="Synchronisation serveur"
            >
              ⚙️ Sync
            </button>
          )}
          <button
            onClick={() => handleLogout()}
            className="px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
            title="Se déconnecter"
          >
            Déconnexion
          </button>
        </div>
      </header>

      {/* Session List */}
      <main className="flex-1 p-4 space-y-4">
        <SessionList
          sessions={sessions}
          onOpenSession={handleOpenSession}
          onOpenArticles={() => setShowArticles(true)}
          onOpenClients={() => setShowClients(true)}
          onOpenExpediteurs={() => setShowExpediteurs(true)}
          onOpenSyncModal={() => setShowSyncModal(true)}
          onOpenSettings={() => setShowSettings(true)}
          onLogout={() => handleLogout()}
          currentUser={user}
          serverUrl={serverUrl}
          syncEnabled={syncEnabled}
          syncConnected={syncConnected}
          lastSyncAt={lastSyncAt}
          articleCount={0}
          clientCount={0}
          expediteurCount={0}
          clients={[]}
          expediteurs={[]}
          canEditSession={can(user, 'EDIT_SESSION')}
          canDeleteSession={can(user, 'DELETE_SESSION')}
          onAddSession={handleAddSession}
          onUpdateSession={handleUpdateSession}
          onDeleteSession={handleDeleteSession}
          onCloseSession={handleCloseSession}
          onReopenSession={handleReopenSession}
          onMenuReturn={handleMenuReturn}
          formSignal={newSessionSignal}
        />
      </main>

      {/* Modals */}
      {showSyncModal && (
        <QuickSyncModal
          serverUrl={serverUrl}
          syncEnabled={syncEnabled}
          syncConnected={syncConnected}
          onSave={(url, enabled) => { setServerUrl(url); toggleSync(enabled); setShowSyncModal(false); }}
          onClose={() => setShowSyncModal(false)}
        />
      )}
      {showSettings && (
        <SettingsWindow
          serverUrl={serverUrl}
          syncEnabled={syncEnabled}
          syncConnected={syncConnected}
          onSaveServer={setServerUrl}
          onToggleSync={toggleSync}
          onPullNow={pullNow}
          onClose={() => setShowSettings(false)}
        />
      )}
      {showArticles && (
        <ArticleWindow
          articles={[]}
          onAdd={handleAddSession} // placeholder
          onImport={handleAddSession}
          onUpdate={handleUpdateSession}
          onDelete={handleDeleteSession}
          canEdit={can(user, 'EDIT_ENTITY')}
          canDelete={can(user, 'DELETE_ENTITY')}
          onClose={() => setShowArticles(false)}
        />
      )}
      {showClients && (
        <ClientWindow
          clients={[]}
          onAdd={handleAddSession}
          onImport={handleAddSession}
          onUpdate={handleUpdateSession}
          onDelete={handleDeleteSession}
          canEdit={can(user, 'EDIT_ENTITY')}
          canDelete={can(user, 'DELETE_ENTITY')}
          onClose={() => setShowClients(false)}
        />
      )}
      {showExpediteurs && (
        <ExpediteurWindow
          expediteurs={[]}
          onAdd={handleAddSession}
          onImport={handleAddSession}
          onUpdate={handleUpdateSession}
          onDelete={handleDeleteSession}
          canEdit={can(user, 'EDIT_ENTITY')}
          canDelete={can(user, 'DELETE_ENTITY')}
          onClose={() => setShowExpediteurs(false)}
        />
      )}
    </div>
  );
};

export default SessionsPage;