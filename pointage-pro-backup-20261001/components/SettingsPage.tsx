// SettingsPage - Paramètres (Serveur, Sync, Comptes & Droits)
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Save, Server, Smartphone, UserPlus, Lock, Trash2, Key, Shield, User, Users, Edit2, Eye } from 'lucide-react';
import { useAuth } from '../services/AuthContext';
import { normalizeServerUrl } from '../services/sync';
import { useSync } from '../services/SyncContext';
import { can, Permission, ROLE_PERMISSIONS } from '../services/permissions';
import { getUsers, addUser, deleteUser, changePassword, updateUserRole } from '../services/auth';
import { getCompanyName, setCompanyName } from '../services/settings';
import { useAlertDialog } from './AlertDialog';

export const SettingsPage: React.FC = () => {
  const { user } = useAuth();
  const { showAlert } = useAlertDialog();
  const { serverUrl, syncEnabled, syncConnected, lastSyncAt, setServerUrl, toggleSync, pullNow, testConnection, autoDetect } = useSync();
  const navigate = useNavigate();
  const [serverDraft, setServerDraft] = useState(serverUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ status: 'idle' | 'ok' | 'fail'; latencyMs?: number; db?: string; error?: string }>({ status: 'idle' });
  const [detecting, setDetecting] = useState(false);
  const [showUsers, setShowUsers] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', password: '', displayName: '', role: 'user' as 'admin' | 'user' });
  const [userError, setUserError] = useState('');
  const [companyName, setCompanyNameState] = useState(getCompanyName());
  const [resetPwdId, setResetPwdId] = useState<string | null>(null);
  const [resetPwdValue, setResetPwdValue] = useState('');
  const [editRoleId, setEditRoleId] = useState<string | null>(null);

  const handleTest = async (testUrl?: string) => {
      const target = normalizeServerUrl((testUrl || serverDraft).trim());
      if (!target) { setTestResult({ status: 'fail', error: 'Veuillez saisir une adresse IP' }); return; }
      setTesting(true);
      setTestResult({ status: 'idle' });
      const res = await testConnection(target);
      setTesting(false);
      setTestResult({ 
        status: res.ok ? 'ok' : 'fail', 
        latencyMs: res.latencyMs, 
        db: res.db, 
        error: res.error 
      });
    };

  const handleAutoDetect = async () => {
    setDetecting(true);
    setTestResult({ status: 'idle' });
    await autoDetect();
    setDetecting(false);
    setServerDraft(serverUrl);
    if (serverUrl) await handleTest(serverUrl);
  };

  const handleSave = () => {
    setServerUrl(serverDraft);
    toggleSync(syncEnabled);
  };

const handleAddUser = async () => {
    setUserError('');
    if (!newUser.username.trim() || !newUser.password.trim()) {
      setUserError('Nom d\'utilisateur et mot de passe requis');
      return;
    }
    const res = await addUser(newUser.username, newUser.password, newUser.displayName || newUser.username, newUser.role);
    if (res.ok) {
      setNewUser({ username: '', password: '', displayName: '', role: 'user' });
      setShowUsers(false);
      setShowUsers(true);
    } else {
      setUserError(res.error || 'Erreur');
    }
  };

  const handleDeleteUser = async (id: string) => {
    const canDelete = id !== user?.id && (user?.role !== 'admin' || allUsers.filter(u => u.role === 'admin').length > 1);
    if (!canDelete) {
      showAlert('Impossible de supprimer ce compte (dernier administrateur ou compte courant)');
      return;
    }
    showAlert(
      '�`tes-vous sûr de vouloir supprimer cet utilisateur ?',
      {
        type: 'warning',
        actions: [
          { label: 'Annuler', style: 'secondary', action: () => {} },
          { label: 'Supprimer', style: 'primary', action: async () => {
            const res = await deleteUser(id);
            if (res.ok) {
              setShowUsers(false);
              setShowUsers(true);
            } else {
              showAlert(res.error || 'Erreur lors de la suppression', { type: 'error' });
            }
          }},
        ],
      }
    );
  };

  const handleChangePassword = async (id: string, newPwd: string) => {
    if (!newPwd.trim()) {
      setUserError('Nouveau mot de passe requis');
      return;
    }
    await changePassword(id, newPwd);
    setUserError('');
    showAlert('Mot de passe modifié avec succès', { type: 'info' });
  };

  const handleRoleChange = (id: string, newRole: 'admin' | 'user') => {
    const res = updateUserRole(id, newRole);
    if (!res.ok) showAlert(res.error);
    setEditRoleId(null);
  };

  const allUsers = getUsers();

  const permissionLabels: Record<Permission, string> = {
    'VIEW_SESSIONS': 'Voir les sessions',
    'CREATE_SESSION': 'Créer une session',
    'EDIT_SESSION': 'Modifier une session',
    'DELETE_SESSION': 'Supprimer une session',
    'CLOSE_SESSION': 'Clôturer une session',
    'SCAN_ARTICLES': 'Scanner des articles',
    'ADD_ENTITY': 'Ajouter entité (article/client/expéditeur)',
    'EDIT_ENTITY': 'Modifier entité',
    'DELETE_ENTITY': 'Supprimer entité',
    'IMPORT_EXCEL': 'Importer Excel',
    'EXPORT_EXCEL': 'Exporter Excel',
    'MANAGE_SERVER': 'Gérer serveur',
    'MANAGE_USERS': 'Gérer utilisateurs',
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm px-4 py-3 flex items-center justify-between gap-3 pt-[env(safe-area-inset-top)]">
        <button onClick={() => navigate('/home')} className="p-2 rounded-xl hover:bg-slate-100"><ArrowLeft size={22} /></button>
        <h1 className="text-lg font-bold text-slate-900 flex-1 text-center">Paramètres</h1>
        <div className="w-10" />
      </header>

      <main className="flex-1 p-4 space-y-5 max-w-2xl mx-auto w-full">
        {/* Sync Status */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
          <h2 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2"><Server size={18} /> Serveur & Synchronisation</h2>
          
          <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl mb-4">
            <div className="flex items-center gap-3">
              {syncEnabled && syncConnected ? (
                <div className="relative"><span className="animate-ping absolute h-3 w-3 rounded-full bg-emerald-400 opacity-75"></span><span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500"></span></div>
              ) : syncEnabled ? (
                <span className="inline-flex h-3 w-3 rounded-full bg-amber-500"></span>
              ) : (
                <span className="inline-flex h-3 w-3 rounded-full bg-slate-400"></span>
              )}
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {syncEnabled && syncConnected ? 'Connecté en temps réel' : syncEnabled ? 'Synchro activée (En attente)' : 'Synchronisation désactivée'}
                </p>
                <p className="text-xs text-slate-500 font-mono">{serverUrl || 'Aucune IP configurée'}</p>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" checked={syncEnabled} onChange={e => toggleSync(e.target.checked)} className="sr-only peer" />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">Adresse IP / URL du serveur</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={serverDraft}
                onChange={e => setServerDraft(e.target.value)}
                placeholder="ex: 192.168.1.50 ou http://192.168.1.50:3025"
                className="flex-1 px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-mono"
              />
              <button onClick={() => handleTest()} disabled={testing} className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold disabled:opacity-50 flex items-center gap-1">
                              {testing ? 'Test...' : 'Tester'}
                            </button>
            </div>
            <button onClick={handleAutoDetect} disabled={detecting} className="px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 flex items-center justify-center gap-1 w-full sm:w-auto">
                          {detecting ? 'Détection...' : 'Auto-détecter'}
                          <Smartphone size={14} aria-label="Auto-détecter" />
                        </button>
                        <button onClick={() => pullNow()} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold w-full sm:w-auto">
                          Tirer les données maintenant
                        </button>
          </div>

          {testResult.status !== 'idle' && (
            <div className={`mt-3 p-3 rounded-lg text-sm ${testResult.status === 'ok' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
              {testResult.status === 'ok' ? (
                <>�S& Connexion OK � {testResult.latencyMs} ms � DB: {testResult.db || 'inconnue'}</>
              ) : (
                <>�R �0chec � {testResult.error}</>
              )}
            </div>
          )}
        </div>

        {/* Company Name */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
          <h2 className="text-sm font-semibold text-slate-800 mb-3">Nom de l'entreprise</h2>
          <input
            type="text"
            value={companyName}
            onChange={e => { setCompanyNameState(e.target.value); setCompanyName(e.target.value); }}
            className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500"
            placeholder="Mon Entreprise"
          />
        </div>

        {/* Users & Permissions (Admin only) */}
        {can(user, 'MANAGE_USERS') && (
          <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
            {/* Permissions Table */}
            <section className="mb-6">
              <h2 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2"><Shield size={18} className="text-indigo-600" /> Tableau des droits par rôle</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Permission</th>
                      <th className="px-3 py-2 text-center font-semibold text-slate-700 w-24">
                        <User size={14} className="mx-auto text-slate-500" aria-label="Utilisateur" />
                      </th>
                      <th className="px-3 py-2 text-center font-semibold text-slate-700 w-24">
                        <Users size={14} className="mx-auto text-indigo-600" aria-label="Administrateur" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(Object.keys(ROLE_PERMISSIONS.admin) as Permission[]).map((perm) => (
                      <tr key={perm} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="px-3 py-2 text-slate-700">{permissionLabels[perm]}</td>
                        <td className="px-3 py-2 text-center">
                          {ROLE_PERMISSIONS.user.includes(perm) ? (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-600" title="Autorisé"><Eye size={14} /></span>
                          ) : (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 text-slate-400" title="Non autorisé">�S"</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {ROLE_PERMISSIONS.admin.includes(perm) ? (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-600" title="Autorisé"><Eye size={14} /></span>
                          ) : (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-100 text-slate-400" title="Non autorisé">�S"</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Users Management */}
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2"><UserPlus size={18} /> Comptes utilisateurs</h2>
                <button onClick={() => setShowUsers(!showUsers)} className="px-3 py-1.5 bg-indigo-600 text-white text-xs rounded-lg hover:bg-indigo-700">
                  {showUsers ? 'Masquer' : 'Gérer'}
                </button>
              </div>

              {showUsers && (
                <div className="space-y-3">
                  {/* Create Account Form */}
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                    <h4 className="text-xs font-semibold text-slate-600">Créer un compte</h4>
                    <input type="text" value={newUser.username} onChange={e => setNewUser({...newUser, username: e.target.value})} placeholder="Nom d'utilisateur" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                    <input type="password" value={newUser.password} onChange={e => setNewUser({...newUser, password: e.target.value})} placeholder="Mot de passe" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                    <input type="text" value={newUser.displayName} onChange={e => setNewUser({...newUser, displayName: e.target.value})} placeholder="Nom affiché (optionnel)" className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                    <select value={newUser.role} onChange={e => setNewUser({...newUser, role: e.target.value as 'admin' | 'user'})} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                      <option value="user">Utilisateur</option>
                      <option value="admin">Administrateur</option>
                    </select>
                    {userError && <p className="text-xs text-red-600">{userError}</p>}
                    <button onClick={handleAddUser} className="w-full px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg">Créer</button>
                  </div>

                  {/* Existing Users List */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-600">Comptes existants</h4>
                    {allUsers.map(u => (
                      <div key={u.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 bg-slate-50 rounded-lg border border-slate-200">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
                            {u.role === 'admin' ? <Users size={16} className="text-indigo-600" /> : <User size={16} className="text-slate-600" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">{u.displayName}</p>
                            <p className="text-xs text-slate-500 font-mono">{u.username} · {u.role === 'admin' ? 'Administrateur' : 'Utilisateur'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Change Password */}
                          {resetPwdId === u.id ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="password"
                                value={resetPwdValue}
                                onChange={e => setResetPwdValue(e.target.value)}
                                placeholder="Nouveau mot de passe"
                                className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm w-40"
                              />
                              <button onClick={() => handleChangePassword(u.id, resetPwdValue)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg">OK</button>
                              <button onClick={() => { setResetPwdId(null); setResetPwdValue(''); }} className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg">Annuler</button>
                            </div>
                          ) : (
                            <button onClick={() => { setResetPwdId(u.id); setResetPwdValue(''); }} className="p-2 rounded-lg hover:bg-slate-200 text-slate-500" title="Changer le mot de passe">
                              <Key size={16} />
                            </button>
                          )}
                          
                          {/* Change Role */}
                          {editRoleId === u.id ? (
                            <select value={u.role} onChange={e => handleRoleChange(u.id, e.target.value as 'admin' | 'user')} className="px-2 py-1.5 border border-slate-300 rounded-lg text-sm">
                              <option value="user">Utilisateur</option>
                              <option value="admin">Administrateur</option>
                            </select>
                          ) : (
                            <button onClick={() => setEditRoleId(u.id)} className="p-2 rounded-lg hover:bg-slate-200 text-slate-500" title="Changer le rôle">
                              <Edit2 size={16} />
                            </button>
                          )}

                          {/* Delete User */}
                          <button
                            onClick={() => handleDeleteUser(u.id)}
                            disabled={u.id === user?.id || (u.role === 'admin' && allUsers.filter(usr => usr.role === 'admin').length <= 1)}
                            className="p-2 rounded-lg hover:bg-red-100 text-red-500 disabled:opacity-30 disabled:cursor-not-allowed"
                            title={u.id === user?.id ? 'Impossible de se supprimer soi-même' : (u.role === 'admin' && allUsers.filter(usr => usr.role === 'admin').length <= 1 ? 'Impossible de supprimer le dernier administrateur' : 'Supprimer le compte')}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* Danger Zone */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 border-rose-200">
          <h2 className="text-sm font-semibold text-rose-700 mb-3 flex items-center gap-2"><Lock size={18} /> Zone de danger</h2>
          <p className="text-xs text-slate-500 mb-3">La déconnexion efface la session locale. Vous devrez vous reconnecter.</p>
          <button onClick={() => navigate('/login')} className="w-full px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-lg transition-colors">Se déconnecter</button>
        </div>
      </main>
    </div>
  );
};

export default SettingsPage;
