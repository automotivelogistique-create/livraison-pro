import React, { useState } from 'react';
import { ArrowLeft, Plus, Trash2, User as UserIcon, Wifi, WifiOff, KeyRound, HelpCircle, Zap, Building2 } from 'lucide-react';
import { useAlertDialog } from './AlertDialog';
import {
  getUsers,
  addUser,
  deleteUser,
  changePassword,
  User,
} from '../services/auth';
import { pullState, checkServerHealth, normalizeServerUrl, autoDetectServerUrl } from '../services/sync';
import { getCompanyName, setCompanyName } from '../services/settings';
import { useSyncStatus } from '../services/SyncContext';

interface Props {
  onSaveServer: (url: string) => void;
  onToggleSync: (on: boolean) => void;
  onPullNow: () => void;
  onClose: () => void;
}

export function SettingsWindow({
  onSaveServer,
  onToggleSync,
  onPullNow,
  onClose,
}: Props) {
  const { serverUrl, syncEnabled, syncConnected } = useSyncStatus();
  const { showAlert } = useAlertDialog();
  // --- Section Entreprise ---
  const [companyName, setCompanyNameState] = useState(getCompanyName());
  const [companySaved, setCompanySaved] = useState(false);
  const [draftUrl, setDraftUrl] = useState(serverUrl);
  const [saved, setSaved] = useState(false);
  const [testState, setTestState] = useState<{ status: 'idle' | 'testing' | 'ok' | 'fail'; latencyMs?: number; db?: string; error?: string }>({ status: 'idle' });
  const [showHelp, setShowHelp] = useState(false);
  const [autoDetectState, setAutoDetectState] = useState<'idle' | 'scanning' | 'ok' | 'fail'>('idle');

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

  const handleSaveCompanyName = () => {
    setCompanyName(companyName);
    setCompanySaved(true);
    setTimeout(() => setCompanySaved(false), 2000);
  };

  const handleTestConnection = async () => {
    if (!draftUrl.trim()) {
      setTestState({ status: 'fail', error: 'Saisissez d\'abord une URL de serveur' });
      return;
    }
    setTestState({ status: 'testing' });
    const r = await checkServerHealth(normalizeServerUrl(draftUrl.trim()));
    if (r.ok) {
      setTestState({ status: 'ok', latencyMs: r.latencyMs, db: r.db });
    } else {
      setTestState({ status: 'fail', latencyMs: r.latencyMs, error: r.error });
    }
  };

  const handleAutoDetect = async () => {
    setAutoDetectState('scanning');
    try {
      const url = await autoDetectServerUrl(true); // fullScan = true
      if (url) {
        setDraftUrl(url);
        onSaveServer(url);
        setAutoDetectState('ok');
        // Trigger pull to sync all data
        onPullNow();
        setTimeout(() => setAutoDetectState('idle'), 3000);
      } else {
        setAutoDetectState('fail');
        setTimeout(() => setAutoDetectState('idle'), 3000);
      }
    } catch {
      setAutoDetectState('fail');
      setTimeout(() => setAutoDetectState('idle'), 3000);
    }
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
    showAlert(
      'Supprimer ce compte ?',
      {
        type: 'warning',
        actions: [
          { label: 'Annuler', style: 'secondary', action: () => {} },
          { label: 'Supprimer', style: 'primary', action: () => {
            const res = deleteUser(id);
            if (!res.ok) showAlert(res.error);
            refreshUsers();
          }},
        ],
      }
    );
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
    <div className="fixed inset-0 z-50 bg-black/40 flex p-0 md:p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] overflow-auto">
      <div className="bg-white w-full h-full max-w-full max-h-full rounded-none shadow-xl overflow-y-auto p-5">
        <div className="flex items-center justify-between mb-4 sticky top-0 bg-white pb-2">
          <h2 className="text-lg font-bold text-slate-900">Paramètres</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100" aria-label="Fermer">
            <ArrowLeft size={20} />
          </button>
        </div>

        {/* --- NOM DE L'ENTREPRISE --- */}
        <section className="mb-6">
          <h3 className="text-sm font-bold text-slate-700 mb-3 flex items-center gap-2">
            <Building2 size={16} className="text-indigo-600" /> Entreprise
          </h3>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Nom affiché (bandeau de l'application)</label>
          <div className="flex gap-2">
            <input
              value={companyName}
              onChange={(e) => setCompanyNameState(e.target.value)}
              placeholder="GD Logistics"
              className="flex-1 min-w-0 px-3 py-2 border-2 border-slate-300 rounded-lg text-sm"
            />
            <button
              onClick={handleSaveCompanyName}
              className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold whitespace-nowrap"
            >
              {companySaved ? 'Enregistré ✓' : 'Enregistrer'}
            </button>
          </div>
        </section>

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
            Ex: http://IP_DU_PC:3025 (même réseau Wi-Fi que le serveur)
          </p>

          <div className="flex gap-2 mb-3">
            <button
              onClick={handleSaveServer}
              className="flex-1 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
            >
              {saved ? 'Enregistré ✓' : 'Enregistrer l’URL'}
            </button>
            <button
              onClick={handleTestConnection}
              disabled={testState.status === 'testing'}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1.5"
              title="Tester la connexion vers le serveur"
            >
              <Zap size={15} />
              {testState.status === 'testing' ? 'Test…' : 'Tester'}
            </button>
            <button
              onClick={handleAutoDetect}
              disabled={autoDetectState === 'scanning'}
              className="px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1.5"
              title="Scanner le réseau pour détecter le serveur automatiquement (WebRTC + sous-réseau)"
            >
              <Zap size={15} />
              {autoDetectState === 'scanning' ? 'Scan…' : 'Scanner'}
            </button>
          </div>

          {testState.status === 'ok' && (
            <div className="flex items-center gap-2 text-sm mb-3 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              <span className="text-emerald-700 font-medium">Serveur joignable</span>
              <span className="text-emerald-600 text-xs ml-auto">{testState.latencyMs} ms · {testState.db === 'postgres' ? 'PostgreSQL' : 'fichier JSON'}</span>
            </div>
          )}
          {testState.status === 'fail' && (
            <div className="flex items-center gap-2 text-sm mb-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500"></span>
              <span className="text-red-700 font-medium">Serveur injoignable</span>
              <span className="text-red-600 text-xs ml-auto truncate max-w-[55%]">{testState.error || 'Erreur inconnue'}</span>
            </div>
          )}
          {autoDetectState === 'ok' && (
            <div className="flex items-center gap-2 text-sm mb-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500"></span>
              <span className="text-amber-700 font-medium">Serveur détecté automatiquement</span>
              <span className="text-amber-600 text-xs ml-auto">URL appliquée et synchronisation lancée</span>
            </div>
          )}
          {autoDetectState === 'fail' && (
            <div className="flex items-center gap-2 text-sm mb-3 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500"></span>
              <span className="text-red-700 font-medium">Aucun serveur trouvé</span>
              <span className="text-red-600 text-xs ml-auto">Vérifiez le réseau / pare-feu / port 3025</span>
            </div>
          )}

          {/* Aide : comment trouver l'IP du serveur */}
          <button
            onClick={() => setShowHelp((s) => !s)}
            className="w-full flex items-center gap-1.5 text-xs text-indigo-600 hover:text-indigo-800 mb-3 font-semibold"
          >
            <HelpCircle size={14} />
            {showHelp ? 'Masquer l\'aide : trouver l\'IP du serveur' : 'Comment trouver l\'adresse IP du serveur ?'}
          </button>
          {showHelp && (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-3 mb-3 space-y-1.5">
              <p><b>1.</b> Le PC serveur et les téléphones (APK) doivent être sur le <b>même réseau Wi-Fi / LAN</b>.</p>
              <p><b>2.</b> Sur le PC serveur, ouvrez l'invite de commandes et tapez <code className="bg-slate-200 px-1 rounded font-mono">ipconfig</code>.</p>
              <p><b>3.</b> Repérez l'<b>adresse IPv4</b> de la carte réseau (ex: <code className="bg-slate-200 px-1 rounded font-mono">192.168.1.50</code>).</p>
              <p><b>4.</b> Saisissez ici : <code className="bg-slate-200 px-1 rounded font-mono">http://&lt;cette-IP&gt;:3025</code> puis cliquez sur <b>Tester</b>.</p>
              <p><b>5.</b> Autorisez le port 3025 dans le pare-feu Windows du PC serveur si le test échoue.</p>
            </div>
          )}

          <div className="flex items-center gap-2 text-sm mb-3">
            <span className={`inline-block w-2.5 h-2.5 rounded-full ${syncEnabled ? (syncConnected ? 'bg-emerald-500' : 'bg-amber-400') : 'bg-slate-300'}`}></span>
            <span className="text-slate-600">
              {syncEnabled ? (syncConnected ? 'Connecté (SSE temps réel)' : 'En cours de connexion…') : 'Synchro désactivée'}
            </span>
          </div>

          {syncEnabled && (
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
