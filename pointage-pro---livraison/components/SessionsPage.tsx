// SessionsPage - Liste de toutes les sessions (wrapper SessionList)
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Menu, X, Truck, Settings, ScanLine, ClipboardList, LogOut, Users, Box } from 'lucide-react';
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
  const sync = useSync();
  const { serverUrl, syncEnabled, syncConnected, lastSyncAt, pullNow, setServerUrl, toggleSync } = sync;
  const navigate = useNavigate();
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showArticles, setShowArticles] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [showExpediteurs, setShowExpediteurs] = useState(false);
  const [showNavDrawer, setShowNavDrawer] = useState(false);
  const [newSessionSignal, setNewSessionSignal] = useState(0);
  // Use sessions from SyncContext (Single Source of Truth)
  const sessions = sync.sessions;
  const articles = sync.articles;
  const clients = sync.clients;
  const expediteurs = sync.expediteurs;

  const handleOpenSession = (session: any) => {
    sync.setActiveSessionId(session.id);
    navigate('/sessions/' + session.id);
  };

  const handleAddSession = (data: SessionFormData) => {
    sync.addSession({
      ...data,
      scannedItems: [],
      colis: {},
    } as any);
    setNewSessionSignal(n => n + 1);
  };

  const handleUpdateSession = (id: string, data: SessionFormData) => {
    sync.updateSession(id, data as any);
  };

  const handleDeleteSession = (id: string) => {
    sync.deleteSession(id);
  };

  const handleCloseSession = (id: string) => {
    sync.closeSession(id);
  };

  const handleReopenSession = (id: string) => {
    sync.reopenSession(id);
  };

  const handleMenuReturn = () => {
    setShowNavDrawer(false);
  };

  const handleNavClick = (path: string) => {
    navigate(path);
    setShowNavDrawer(false);
  };

  return (
    <>
      {/* Navigation Drawer Overlay */}
      {showNavDrawer && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setShowNavDrawer(false)}
          aria-hidden="true"
        />
      )}
      {/* Navigation Drawer */}
      <aside
        className={`fixed top-0 left-0 z-50 w-64 h-full bg-white shadow-xl transform transition-transform duration-300 ease-in-out md:hidden ${
          showNavDrawer ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Navigation"
      >
        <div className="flex flex-col h-full">
          {/* Drawer Header */}
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30">
                <span className="text-white font-black text-lg">🚚</span>
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">{getCompanyName()}</h2>
                <p className="text-xs text-slate-500">Menu</p>
              </div>
            </div>
            <button
              onClick={() => setShowNavDrawer(false)}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors"
              aria-label="Fermer le menu"
            >
              <X size={24} />
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
            <button
              onClick={() => handleNavClick('/sessions')}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 transition-colors text-left font-medium"
            >
              <ClipboardList size={22} className="text-indigo-600" />
              <span>Sessions</span>
            </button>
            <button
              onClick={() => handleNavClick('/scan')}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 transition-colors text-left font-medium"
            >
              <ScanLine size={22} className="text-indigo-600" />
              <span>Scanner</span>
            </button>
            <button
              onClick={() => handleNavClick('/settings')}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 transition-colors text-left font-medium"
            >
              <Settings size={22} className="text-indigo-600" />
              <span>Paramètres</span>
            </button>
            {can(user, 'MANAGE_USERS') && (
              <button
                onClick={() => { setShowNavDrawer(false); setShowSettings(true); }}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 transition-colors text-left font-medium"
              >
                <Users size={22} className="text-indigo-600" />
                <span>Utilisateurs</span>
              </button>
            )}
          </nav>

          {/* Drawer Footer */}
          <div className="p-4 border-t border-slate-200">
            <button
              onClick={() => { setShowNavDrawer(false); handleLogout(); }}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-rose-600 hover:bg-rose-50 transition-colors text-left font-medium"
            >
              <LogOut size={22} className="text-rose-600" />
              <span>Déconnexion</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main App */}
      <div className="min-h-screen bg-slate-50 flex flex-col pb-[calc(env(safe-area-inset-bottom)+76px)]">
        {/* Header */}
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm px-4 py-3 flex items-center justify-between gap-3 pt-[env(safe-area-inset-top)]">
          <div className="flex items-center gap-3 flex-1">
            {/* Hamburger Menu (mobile only) - on right side to avoid conflict with SessionList's Retour button */}
            <button
              onClick={() => setShowNavDrawer(true)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="Ouvrir le menu"
              aria-expanded={showNavDrawer}
            >
              <Menu size={26} />
            </button>
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30">
                <span className="text-white font-black text-lg">🚚</span>
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">{getCompanyName()}</h1>
                <p className="text-xs text-slate-500">Sessions de livraison</p>
              </div>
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
          {can(user, 'CREATE_SESSION') && (
            <button
              onClick={() => setNewSessionSignal(n => n + 1)}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5"
              title="Nouvelle session"
            >
              <Plus size={14} /> Nouvelle session
            </button>
          )}
          {can(user, 'ADD_ENTITY') && (
            <button
              onClick={() => setShowArticles(true)}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 min-h-[44px]"
              title="Gérer les articles"
            >
              <Box size={14} /> Articles
            </button>
          )}
          {can(user, 'ADD_ENTITY') && (
            <button
              onClick={() => setShowClients(true)}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 min-h-[44px]"
              title="Gérer les clients"
            >
              <Users size={14} /> Clients
            </button>
          )}
          {can(user, 'ADD_ENTITY') && (
            <button
              onClick={() => setShowExpediteurs(true)}
              className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 min-h-[44px]"
              title="Gérer les expéditeurs"
            >
              <Truck size={14} /> Expéditeurs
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
          articleCount={articles.length}
          clientCount={clients.length}
          expediteurCount={expediteurs.length}
          clients={clients}
          expediteurs={expediteurs}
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
          articles={articles}
          onAdd={(a: any) => sync.addArticle(a)}
          onImport={(arr: any[]) => arr.forEach(a => sync.addArticle(a))}
          onUpdate={(a: any) => sync.updateArticle(a)}
          onDelete={(id: string) => sync.deleteArticle(id)}
          canEdit={can(user, 'EDIT_ENTITY')}
          canDelete={can(user, 'DELETE_ENTITY')}
          onClose={() => setShowArticles(false)}
        />
      )}
      {showClients && (
        <ClientWindow
          clients={clients}
          onAdd={(c: any) => sync.addClient(c)}
          onImport={(arr: any[]) => arr.forEach(c => sync.addClient(c))}
          onUpdate={(c: any) => sync.updateClient(c)}
          onDelete={(id: string) => sync.deleteClient(id)}
          canEdit={can(user, 'EDIT_ENTITY')}
          canDelete={can(user, 'DELETE_ENTITY')}
          onClose={() => setShowClients(false)}
        />
      )}
      {showExpediteurs && (
        <ExpediteurWindow
          expediteurs={expediteurs}
          onAdd={(e: any) => sync.addExpediteur(e)}
          onImport={(arr: any[]) => arr.forEach(e => sync.addExpediteur(e))}
          onUpdate={(e: any) => sync.updateExpediteur(e)}
          onDelete={(id: string) => sync.deleteExpediteur(id)}
          canEdit={can(user, 'EDIT_ENTITY')}
          canDelete={can(user, 'DELETE_ENTITY')}
          onClose={() => setShowExpediteurs(false)}
        />
      )}
    </div>
  </>
);
};

export default SessionsPage;
