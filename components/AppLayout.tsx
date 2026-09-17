import React from 'react';
import {
  Truck,
  Settings,
  LogOut,
  Wifi,
  WifiOff,
  Bell,
  HelpCircle,
  Package,
  Users,
  Building2,
  Plus,
  FileDown,
} from 'lucide-react';
import { User } from '../services/auth';
import { can } from '../services/permissions';

export type PpNav = 'DASHBOARD' | 'SESSIONS' | 'ANALYSES' | 'PARAMETRES' | 'INVENTORY' | 'REPORTS';

interface AppLayoutProps {
  companyName: string;
  sessionCount: number;
  articleCount: number;
  clientCount: number;
  expediteurCount: number;
  syncEnabled: boolean;
  syncConnected: boolean;
  activeNav: PpNav;
  currentUser: User | null;
  onNavigate: (nav: PpNav) => void;
  onNewScan: () => void;
  onNewSession: () => void;
  onOpenArticles: () => void;
  onOpenClients: () => void;
  onOpenExpediteurs: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  onDownloadTemplate: () => void;
  children: React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  companyName,
  sessionCount,
  articleCount,
  clientCount,
  expediteurCount,
  syncEnabled,
  syncConnected,
  activeNav,
  currentUser,
  onNavigate,
  onNewScan,
  onNewSession,
  onOpenArticles,
  onOpenClients,
  onOpenExpediteurs,
  onOpenSettings,
  onLogout,
  onDownloadTemplate,
  children,
}) => {
  return (
    <div className="min-h-screen flex flex-col bg-pp-content">
      {/* Header sombre pleine largeur */}
      <header className="sticky top-0 z-20 bg-pp-header text-white">
        <div className="px-4 md:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-pp-primaryBtn flex items-center justify-center shadow-lg shadow-blue-600/30 flex-shrink-0">
              <Truck size={20} className="text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-bold truncate">{companyName || 'Pointage Pro'}</h1>
              <p className="text-[11px] text-slate-400 truncate">
                Sessions de livraison — {sessionCount} enregistrée{sessionCount > 1 ? 's' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {syncEnabled ? (
              syncConnected ? (
                <span className="hidden sm:flex items-center gap-1.5 text-xs text-emerald-400 font-semibold bg-emerald-500/10 px-2.5 py-1 rounded-full">
                  <Wifi size={14} /> Connecté
                </span>
              ) : (
                <span className="hidden sm:flex items-center gap-1.5 text-xs text-amber-400 font-semibold bg-amber-500/10 px-2.5 py-1 rounded-full">
                  <WifiOff size={14} /> Connexion…
                </span>
              )
            ) : (
              <span className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400 font-semibold bg-white/5 px-2.5 py-1 rounded-full">
                <WifiOff size={14} /> Hors ligne
              </span>
            )}
            <button className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors" title="Aide" aria-label="Aide">
              <HelpCircle size={18} />
            </button>
            <button className="relative p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors" title="Notifications" aria-label="Notifications">
              <Bell size={18} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-pp-header" />
            </button>
            <div className="w-8 h-8 rounded-full bg-pp-primaryBtn flex items-center justify-center text-xs font-bold select-none">PP</div>
            {can(currentUser, 'MANAGE_SERVER') && (
              <button
                onClick={onOpenSettings}
                className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
                aria-label="Paramètres"
              >
                <Settings size={20} />
              </button>
            )}
            <button
              onClick={onLogout}
              className="p-2 rounded-lg text-slate-300 hover:bg-rose-500/20 hover:text-rose-300 transition-colors"
              aria-label="Déconnexion"
              title="Déconnexion"
            >
              <LogOut size={20} />
            </button>
          </div>
        </div>
      </header>

      {/* Barre d'actions : nouvelle session, modèle, compteurs référentiels */}
      <div className="bg-pp-actionbar px-4 md:px-6 py-3 flex items-center gap-3 flex-wrap">
        <button onClick={onNewSession} className="pp-btn-primary">
          <Plus size={16} /> Nouvelle session
        </button>
        <button onClick={onDownloadTemplate} className="pp-btn-white">
          <FileDown size={16} /> Télécharger modèle de facture vierge
        </button>
        <div className="flex items-center gap-2 ml-auto">
          <button onClick={onOpenArticles} className="pp-count-pill flex items-center gap-1.5">
            <Package size={14} /> Articles ({articleCount})
          </button>
          <button onClick={onOpenClients} className="pp-count-pill flex items-center gap-1.5">
            <Users size={14} /> Clients ({clientCount})
          </button>
          <button onClick={onOpenExpediteurs} className="pp-count-pill flex items-center gap-1.5">
            <Building2 size={14} /> Expéditeurs ({expediteurCount})
          </button>
        </div>
      </div>

      {/* Contenu pleine largeur */}
      <main className="flex-1 p-4 md:p-6 overflow-x-hidden">
        {children}
      </main>
    </div>
  );
};
