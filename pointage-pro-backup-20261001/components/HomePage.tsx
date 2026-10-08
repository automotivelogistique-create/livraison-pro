// HomePage - Menu Principal (5 cartes)
import React from 'react';
import { ScanLine, ClipboardList, History, LogOut, ChevronRight, Settings } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getCompanyName } from '../services/settings';

const cards = [
  {
    key: 'sessions',
    label: 'Liste Sessions',
    hint: 'Ouvrir une session de livraison',
    icon: ClipboardList,
    bg: '#34C759',
    shadow: 'rgba(52,199,89,0.35)',
    path: '/sessions',
  },
  {
    key: 'scan',
    label: 'Scan',
    hint: 'Scanner dans la session ouverte',
    icon: ScanLine,
    bg: '#4F8CF7',
    shadow: 'rgba(79,140,247,0.35)',
    path: '/scan',
  },
  {
    key: 'history',
    label: 'Historique',
    hint: 'Historique des scans',
    icon: History,
    bg: '#FF9500',
    shadow: 'rgba(255,149,0,0.35)',
    path: '/sessions', // Historique accessible via liste sessions
  },
  {
    key: 'logout',
    label: 'Déconnexion',
    hint: 'Se déconnecter / menu de connexion',
    icon: LogOut,
    bg: '#FF3B30',
    shadow: 'rgba(255,59,48,0.35)',
    path: '/logout',
  },
  {
    key: 'settings',
    label: 'Paramètres',
    hint: 'Configuration serveur et utilisateurs',
    icon: Settings,
    bg: '#AF50E9',
    shadow: 'rgba(175,80,233,0.35)',
    path: '/settings',
  },
];

export const HomePage: React.FC = () => {
  const navigate = useNavigate();

  const handleCardClick = (path: string) => {
    if (path === '/logout') {
      // Déconnexion gérée par le contexte
      window.location.href = '/login';
      return;
    }
    navigate(path);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-20">
      <div className="pt-6 px-5 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-600/30">
            <span className="text-white font-black text-lg">🚚</span>
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">{getCompanyName()}</h1>
            <p className="text-xs text-slate-500">Pointage Pro Livraison</p>
          </div>
        </div>
      </div>

      <div className="px-5 space-y-4 max-w-md mx-auto">
        <p className="text-sm font-semibold text-slate-500 px-1">Menu principal</p>
        {cards.map(card => {
          const Icon = card.icon;
          return (
            <button
              key={card.key}
              onClick={() => handleCardClick(card.path)}
              className="w-full rounded-2xl text-white p-5 flex items-center gap-4 text-left active:scale-[0.98] transition-all"
              style={{
                backgroundColor: card.bg,
                boxShadow: `0 10px 24px ${card.shadow}`,
                borderRadius: 16,
                minHeight: 108,
              }}
            >
              <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center flex-shrink-0">
                <Icon size={30} className="text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-base leading-tight">{card.label}</p>
                <p className="text-xs text-white/80 mt-1">{card.hint}</p>
              </div>
              <ChevronRight size={22} className="text-white/70 flex-shrink-0" />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default HomePage;