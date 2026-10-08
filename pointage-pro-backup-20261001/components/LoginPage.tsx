// LoginPage - Page de connexion
import React, { useState, FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { useAuth } from '../services/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const from = (location.state as any)?.from || '/home';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const ok = login(username.trim(), password);
    if (!ok) {
      setError('Nom d\'utilisateur ou mot de passe incorrect');
      setPassword('');
    } else {
      navigate(from, { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-600 to-violet-700 flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm bg-white rounded-2xl shadow-xl p-6 space-y-5">
        <div className="text-center">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-indigo-100 flex items-center justify-center mb-3">
            <Lock size={28} className="text-indigo-600" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Pointage Pro</h1>
          <p className="text-sm text-slate-500">Connectez-vous pour continuer</p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Nom d'utilisateur</label>
          <input
            type="text"
            value={username}
            onChange={(e) => { setUsername(e.target.value); setError(''); }}
            autoCapitalize="none"
            autoCorrect="off"
            className="w-full px-3 py-3 border-2 border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
            placeholder="admin"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Mot de passe</label>
          <input
            type="password"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setError(''); }}
            className="w-full px-3 py-3 border-2 border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
            placeholder="••••••"
          />
        </div>

        {error && (
          <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <button
          type="submit"
          className="w-full px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-colors min-h-[44px]"
        >
          Se connecter
        </button>

        <p className="text-center text-xs text-slate-400">
          Compte par défaut : <span className="font-mono">admin / admin</span>
        </p>
      </form>
    </div>
  );
};

export default LoginPage;