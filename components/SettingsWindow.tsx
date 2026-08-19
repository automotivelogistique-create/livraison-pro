import React, { useState } from 'react';
import { ArrowLeft, Plus, Trash2, User as UserIcon, Wifi, WifiOff, KeyRound } from 'lucide-react';
import {
  getUsers,
  addUser,
  deleteUser,
  changePassword,
  User,
} from '../services/auth';
import { pullState } from '../services/sync';

interface Props {
  serverUrl: string;
  syncEnabled: boolean;
  syncConnected: boolean;
  onSaveServer: (url: string) => void;
  onToggleSync: (on: boolean) => void;
  onPullNow: () => void;
  onClose: () => void;
}

export function SettingsWindow({
  serverUrl,
  syncEnabled,
  syncConnected,
  onSaveServer,
  onToggleSync,
  onPullNow,
  onClose,
}: Props) {
  // --- Section Serveur ---
  const [draftUrl, setDraftUrl] = useState(serverUrl);
  const [saved, setSaved] = useState(false);

  // --- Section Comptes ---
  const [users, setUsers] = useState<User[]>(() => getUsers());
  const [showAccounts, setShowAccounts] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', password: '', displayName: '', role: 'user' as 'admin' | 'user' });
  const [userMsg, setUserMsg] = useState('');
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPwd, setResetPwd] = useState('');

  const refreshUsers = () => setUsers(getUsers());

  const handleSaveServer = () => {
    onSaveServer(draftUrl.trim());
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleAddUser = () => {
    const res = addUser(newUser.username, newUser.password, newUser.displayName, newUser.role);
    if (res.ok) {
      setNewUser({ username: '', password: '', displayName: '', role: 'user' });
      setUserMsg('Compte ajouté ✓');
      refreshUsers();
    } else {
      setUserMsg(res.error || 'Erreur');
    }
    setTimeout(() => setUserMsg(''), 2500);
  };

  const handleDelete = (id: string) => {
    if (!confirm('Supprimer ce compte ?')) return;
    const res = deleteUser(id);
    if (!res.ok) alert(res.error);
    refreshUsers();
  };

  const handleResetPwd = (id: string) => {
    if (!resetPwd.trim()) return;
    changePassword(id, resetPwd);
    setResetId(null);
    setResetPwd('');
    setUserMsg('Mot de passe modifié ✓');
    setTimeout(() => setUserMsg(''), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 overflow-auto">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5">
        <div className="flex items-center justify-between mb-4 sticky top-0 bg-white pb-2">
          <h2 className="text-lg font-bold text-slate-900">Paramètres</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Fermer">
            <ArrowLeft size={20} />
          </button>
        </div>

        {/* --- SYNCHRONISATION SERVEUR --- */}
        <section className="mb-6">
          <h3 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
            <Wifi size={16} className="text-indigo-600" /> Synchronisation serveur
          </h3>

          <label className="flex items-center gap-2 mb-3 cursor-pointer">
            <input
              type="checkbox"
              checked={syncEnabled}
              onChange={(e) => onToggleSync(e.target.checked)}
              className="w-5 h-5"
            />
            <span className="text-sm font-medium text-slate-700">Activer la synchro avec le serveur</span>
          </label>

          <label className="block text-xs font-semibold text-slate-500 mb-1">URL du serveur</label>
          <input
            value={draftUrl}
            onChange={(e) => setDraftUrl(e.target.value)}
            placeholder="http://192.168.1.50:3025"
            className="w-full px-3 py-2 border-2 border-slate-300 rounded-lg text-sm mb-2"
          />
          <p className="text-xs text-slate-400 mb-3">
            Ex: http://IP_DU_PC:3025 (même réseau Wi-Fi que le serveur Docker)
          </p>

          <button
            onClick={handleSaveServer}
            className="w-full px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold mb-3"
          >
            {saved ? 'Enregistré ✓' : 'Enregistrer l’URL'}
          </button>

          <div className="flex items-center gap-2 text-sm mb-3">
            <span className={`inline-block w-2.5 h-2.5 rounded-full ${syncEnabled ? (syncConnected ? 'bg-emerald-500' : 'bg-amber-400') : 'bg-slate-300'}`}></span>
            <span className="text-slate-600">
              {syncEnabled ? (syncConnected ? 'Connecté (SSE temps réel)' : 'En cours de connexion…') : 'Synchro désactivée'}
            </span>
          </div>

          {syncEnabled && serverUrl && (
            <button
              onClick={onPullNow}
              className="w-full px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold"
            >
              Tirer les données maintenant
            </button>
          )}
        </section>

        {/* --- COMPTES UTILISATEURS --- */}
        <section>
          <button
            onClick={() => setShowAccounts((s) => !s)}
            className="w-full flex items-center justify-between text-sm font-bold text-slate-700 mb-3 p-2 rounded-lg hover:bg-slate-50"
          >
            <span className="flex items-center gap-2">
              <UserIcon size={16} className="text-indigo-600" /> Comptes utilisateurs
            </span>
            <span className="text-xs text-indigo-600">{showAccounts ? 'Masquer' : 'Gérer'}</span>
          </button>

          {showAccounts && (
            <div className="space-y-4">
              {userMsg && (
                <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {userMsg}
                </div>
              )}

              {/* Liste */}
              <div className="space-y-2">
                {users.map((u) => (
                  <div key={u.id} className="flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">{u.displayName}</p>
                      <p className="text-xs text-slate-500 font-mono">{u.username} · {u.role === 'admin' ? 'Admin' : 'Utilisateur'}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => { setResetId(u.id); setResetPwd(''); }}
                        className="p-2 rounded-lg hover:bg-slate-200 text-slate-500"
                        title="Réinitialiser le mot de passe"
                      >
                        <KeyRound size={16} />
                      </button>
                      <button
                        onClick={() => handleDelete(u.id)}
                        className="p-2 rounded-lg hover:bg-red-100 text-red-500"
                        title="Supprimer le compte"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Reset mdp inline */}
              {resetId && (
                <div className="flex gap-2 items-center bg-indigo-50 rounded-xl p-2">
                  <input
                    type="password"
                    value={resetPwd}
                    onChange={(e) => setResetPwd(e.target.value)}
                    placeholder="Nouveau mot de passe"
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                  <button
                    onClick={() => handleResetPwd(resetId)}
                    className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
                  >
                    OK
                  </button>
                </div>
              )}

              {/* Ajout */}
              <div className="border-t border-slate-200 pt-3 space-y-2">
                <p className="text-xs font-semibold text-slate-600">Nouveau compte</p>
                <input
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                  placeholder="Nom d’utilisateur"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="Mot de passe"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  value={newUser.displayName}
                  onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })}
                  placeholder="Nom affiché (optionnel)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value as 'admin' | 'user' })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  <option value="user">Utilisateur</option>
                  <option value="admin">Administrateur</option>
                </select>
                <button
                  onClick={handleAddUser}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                >
                  <Plus size={16} /> Ajouter le compte
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
