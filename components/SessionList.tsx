import React, { useState } from 'react';
import { Truck, ChevronRight, Clock, Activity, CheckCircle2, FileText, CalendarDays, Building2, Package, Users, Plus, Pencil, Trash2, Lock, Unlock } from 'lucide-react';
import { DeliverySession, SessionStatus, Client, Expediteur } from '../types';
import { getSessionStatus, SESSION_STATUS_META } from '../services/deliverySessions';
import { SessionFormWindow, SessionFormData } from './SessionFormWindow';
import { DownloadInvoiceTemplate } from './DownloadInvoiceTemplate';

interface SessionListProps {
  sessions: DeliverySession[];
  onOpenSession: (session: DeliverySession) => void;
  onOpenArticles?: () => void;
  onOpenClients?: () => void;
  onOpenExpediteurs?: () => void;
  articleCount?: number;
  clientCount?: number;
  expediteurCount?: number;
  clients?: Client[];
  expediteurs?: Expediteur[];
  onAddSession?: (data: SessionFormData) => void;
  onUpdateSession?: (id: string, data: SessionFormData) => void;
  onDeleteSession?: (id: string) => void;
  onCloseSession?: (id: string) => void;
  onReopenSession?: (id: string) => void;
}

const formatDate = (d: string): string => {
  const date = new Date(d);
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const StatusBadge: React.FC<{ status: SessionStatus }> = ({ status }) => {
  const meta = SESSION_STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${meta.badge}`}>
      {status === 'TERMINEE' && <CheckCircle2 size={13} />}
      {status === 'EN_COURS' && <Activity size={13} />}
      {status === 'EN_ATTENTE' && <Clock size={13} />}
      {meta.label}
    </span>
  );
};

export const SessionList: React.FC<SessionListProps> = ({
  sessions, onOpenSession, onOpenArticles, onOpenClients, onOpenExpediteurs,
  articleCount = 0, clientCount = 0, expediteurCount = 0,
  clients = [], expediteurs = [],
  onAddSession, onUpdateSession, onDeleteSession, onCloseSession, onReopenSession,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [editingSession, setEditingSession] = useState<DeliverySession | null>(null);

  const stats = {
    total: sessions.length,
    attente: sessions.filter(s => getSessionStatus(s) === 'EN_ATTENTE').length,
    cours: sessions.filter(s => getSessionStatus(s) === 'EN_COURS').length,
    terminee: sessions.filter(s => getSessionStatus(s) === 'TERMINEE').length,
  };

  const statCards = [
    { label: 'En attente', value: stats.attente, icon: Clock, cls: 'bg-slate-100 text-slate-600', key: 'attente' },
    { label: 'En cours', value: stats.cours, icon: Activity, cls: 'bg-amber-100 text-amber-600', key: 'cours' },
    { label: 'Terminées', value: stats.terminee, icon: CheckCircle2, cls: 'bg-emerald-100 text-emerald-600', key: 'terminee' },
  ];

  const openNewSession = () => {
    setEditingSession(null);
    setShowForm(true);
  };

  const openEditSession = (session: DeliverySession) => {
    setEditingSession(session);
    setShowForm(true);
  };

  const handleDelete = (session: DeliverySession) => {
    if (confirm(`Supprimer la session de livraison de ${session.client} (${session.date}) ?`)) {
      onDeleteSession?.(session.id);
    }
  };

  const handleClose = (session: DeliverySession) => {
    if (confirm(`Clôturer la session de livraison de ${session.client} (${session.date}) ?`)) {
      onCloseSession?.(session.id);
    }
  };

  const handleFormSave = (data: SessionFormData) => {
    if (editingSession) {
      onUpdateSession?.(editingSession.id, data);
    } else {
      onAddSession?.(data);
    }
    setShowForm(false);
    setEditingSession(null);
  };

  const closedBadge = 'bg-emerald-100 text-emerald-700';

  const renderStatus = (session: DeliverySession) => {
    if (session.closed) {
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${closedBadge}`}>
          <Lock size={13} /> Clôturée
        </span>
      );
    }
    return <StatusBadge status={getSessionStatus(session)} />;
  };

  const renderActions = (session: DeliverySession) => {
    if (session.closed) {
      return (
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); onReopenSession?.(session.id); }}
            className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors"
            title="Rouvrir la session (permet de modifier / supprimer)"
          >
            <Unlock size={17} />
          </button>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-center gap-1">
        <button
          onClick={(e) => { e.stopPropagation(); openEditSession(session); }}
          className="p-2 rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors"
          title="Modifier la session"
        >
          <Pencil size={17} />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); handleClose(session); }}
          className="p-2 rounded-lg text-amber-600 hover:bg-amber-50 transition-colors"
          title="Clôturer la session"
        >
          <Lock size={17} />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); handleDelete(session); }}
          className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors"
          title="Supprimer la session"
        >
          <Trash2 size={17} />
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col overflow-x-hidden pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      {/* Badge / Header */}
      <header className="bg-slate-900 text-white px-4 md:px-8 py-6 shadow-lg pt-[calc(env(safe-area-inset-top)+1.5rem)]">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4">
            <div className="bg-indigo-500 p-3 rounded-2xl shadow-lg shadow-indigo-900/50">
              <Truck size={28} className="text-white" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold">Pointage Pro</h1>
              <p className="text-sm text-slate-400">Sessions de livraison — {stats.total} enregistrée{stats.total > 1 ? 's' : ''}</p>
            </div>
          </div>
          {/* Quick Actions Bar — horizontal scroll on mobile */}
        <div className="mt-4 w-full overflow-x-auto no-scrollbar pb-2 -mb-2">
          <div className="flex items-center gap-2 min-w-max">
            <button
              onClick={openNewSession}
              className="flex items-center gap-2 px-3 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-medium transition-colors whitespace-nowrap min-h-[44px] min-w-[140px]"
            >
              <Plus size={16} /> Nouvelle session
            </button>
            <DownloadInvoiceTemplate />
            {onOpenArticles && (
              <button
                onClick={onOpenArticles}
                className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-sm font-medium transition-colors whitespace-nowrap min-h-[44px]"
              >
                <Package size={16} className="text-indigo-400" /> Articles ({articleCount})
              </button>
            )}
            {onOpenClients && (
              <button
                onClick={onOpenClients}
                className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-sm font-medium transition-colors whitespace-nowrap min-h-[44px]"
              >
                <Users size={16} className="text-indigo-400" /> Clients ({clientCount})
              </button>
            )}
            {onOpenExpediteurs && (
              <button
                onClick={onOpenExpediteurs}
                className="flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-sm font-medium transition-colors whitespace-nowrap min-h-[44px]"
              >
                <Building2 size={16} className="text-indigo-400" /> Expéditeurs ({expediteurCount})
              </button>
            )}
          </div>
        </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 md:p-8 space-y-6 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        {/* Stats — responsive grid */}
        <div className="grid grid-cols-3 gap-2 md:gap-3 md:p-0 p-2">
          {statCards.map(card => (
            <div key={card.key} className="bg-white rounded-xl shadow-sm border border-slate-200 p-3 flex flex-col items-center gap-1.5 min-h-[80px]">
              <div className={`p-2 rounded-lg ${card.cls}`}>
                <card.icon size={18} />
              </div>
              <div className="text-center">
                <p className="text-xl font-bold text-slate-900 leading-none">{card.value}</p>
                <p className="text-[10px] text-slate-500 truncate w-full">{card.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
            <h3 className="font-semibold text-slate-800">Liste des sessions de livraison</h3>
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
              {stats.total} Sessions
            </span>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 uppercase bg-slate-50 sticky top-0 z-10">
              <tr>
                <th className="px-6 py-3 font-medium">Date</th>
                <th className="px-6 py-3 font-medium">Client</th>
                <th className="px-6 py-3 font-medium">Facture N°</th>
                <th className="px-6 py-3 font-medium">État</th>
                <th className="px-6 py-3 text-center font-medium">Actions</th>
                <th className="px-6 py-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sessions.map(session => {
                const status = getSessionStatus(session);
                return (
                  <tr
                    key={session.id}
                    onClick={() => onOpenSession(session)}
                    className="cursor-pointer hover:bg-indigo-50/60 transition-colors"
                  >
                    <td className="px-6 py-4 text-slate-600 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <CalendarDays size={14} className="text-slate-400" />
                        {formatDate(session.date)}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-900">
                      <span className="inline-flex items-center gap-2">
                        <Building2 size={14} className="text-slate-400" />
                        {session.client}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-slate-600">
                      {session.invoiceNumber ? (
                        <span className="inline-flex items-center gap-2 font-mono">
                          <FileText size={14} className="text-slate-400" />
                          {session.invoiceNumber}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-6 py-4">{renderStatus(session)}</td>
                    <td className="px-6 py-4">{renderActions(session)}</td>
                    <td className="px-6 py-4 text-right">
                      <ChevronRight size={18} className="text-slate-300 ml-auto" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile cards — improved touch targets */}
        <div className="md:hidden space-y-2 px-1">
          <div className="flex items-center justify-between px-1">
            <h3 className="font-semibold text-slate-800">Liste des sessions</h3>
            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
              {stats.total} Sessions
            </span>
          </div>
          {sessions.map(session => {
            const status = getSessionStatus(session);
            return (
              <div
                key={session.id}
                onClick={() => onOpenSession(session)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenSession(session); } }}
                className="w-full text-left bg-white rounded-xl shadow-sm border border-slate-200 p-3 active:bg-indigo-50/60 transition-colors cursor-pointer min-h-[88px]"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-semibold text-slate-900 truncate pr-2">{session.client}</span>
                  <ChevronRight size={18} className="text-slate-300 flex-shrink-0" />
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500 mb-2">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <CalendarDays size={13} /> {formatDate(session.date)}
                  </span>
                  {session.invoiceNumber && (
                    <span className="inline-flex items-center gap-1 font-mono whitespace-nowrap">
                      <FileText size={13} /> {session.invoiceNumber}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between">
                  {renderStatus(session)}
                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {session.closed ? (
                      <button
                        onClick={() => onReopenSession?.(session.id)}
                        className="p-2.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                        title="Rouvrir la session"
                      >
                        <Unlock size={17} />
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => openEditSession(session)}
                          className="p-2.5 rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                          title="Modifier la session"
                        >
                          <Pencil size={17} />
                        </button>
                        <button
                          onClick={() => handleClose(session)}
                          className="p-2.5 rounded-lg text-amber-600 hover:bg-amber-50 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                          title="Clôturer la session"
                        >
                          <Lock size={17} />
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => handleDelete(session)}
                      className="p-2.5 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
                      title="Supprimer la session"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {showForm && (
        <SessionFormWindow
          clients={clients}
          expediteurs={expediteurs}
          initial={editingSession || undefined}
          onSave={handleFormSave}
          onClose={() => { setShowForm(false); setEditingSession(null); }}
        />
      )}
    </div>
  );
};
