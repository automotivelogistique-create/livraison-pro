import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { Settings, Server, Wifi, WifiOff } from 'lucide-react'
import { enqueuePush, broadcastLocalSync, flushNow, setPushContext } from '../services/sync'
import { useSync } from '../services/SyncContext'
import { useAuth } from '../services/AuthContext'
import { can } from '../services/permissions'
import { SettingsWindow } from './SettingsWindow'

const ScanPage = () => {
  const navigate = useNavigate()
  const sync = useSync()
  const { user } = useAuth()

  const clientIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (clientIdRef.current === null) {
      try {
        let id = localStorage.getItem('pointagepro_client_id');
        if (!id) {
          id = `client-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
          localStorage.setItem('pointagepro_client_id', id);
        }
        clientIdRef.current = id;
      } catch {
        clientIdRef.current = `client-${Date.now()}`;
      }
    }
  }, []);

  const syncEnabled = sync.syncEnabled
  const serverUrl = sync.serverUrl
  const [showSettings, setShowSettings] = useState(false)

  const handleOpenSession = useCallback(() => {
    const session = sync.sessions.find(s => s.id === sync.activeSessionId)
    if (session && syncEnabled && serverUrl && clientIdRef.current) {
      setPushContext(serverUrl, clientIdRef.current)
      enqueuePush('session', session, serverUrl, clientIdRef.current)
      broadcastLocalSync({ type: 'session', payload: session })
      flushNow()
    }
    navigate('/sessions')
  }, [sync.sessions, sync.activeSessionId, syncEnabled, serverUrl, navigate])

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col overflow-x-hidden">
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 shadow-sm px-4 py-3 flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-slate-900">Scan</h1>
        <div className="flex items-center gap-2 flex-shrink-0">
          {syncEnabled ? (
            sync.syncConnected ? (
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
          {can(user, 'MANAGE_SERVER') && (
            <button
              onClick={() => setShowSettings(true)}
              className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Paramètres"
              title="Paramètres serveur"
            >
              <Settings size={20} />
            </button>
          )}
          <button
            onClick={() => navigate('/app')}
            className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Accueil"
            title="Retour accueil"
          >
            <Server size={20} />
          </button>
        </div>
      </header>

      <main className="flex-1 p-4">
        <div className="max-w-md mx-auto">
          <p className="text-sm text-slate-600 mb-4">
            Serveur : <span className="font-mono text-xs">{serverUrl || 'Non configuré'}</span>
          </p>
          <button
            onClick={handleOpenSession}
            className="w-full px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            Ouvrir la session de scan
          </button>
        </div>
      </main>

      {showSettings && (
        <SettingsWindow
          serverUrl={serverUrl}
          syncEnabled={syncEnabled}
          syncConnected={sync.syncConnected}
          onSaveServer={(url) => { sync.setServerUrl(url); setShowSettings(false); }}
          onToggleSync={(on) => { sync.toggleSync(on); }}
          onPullNow={() => { sync.pullNow(); }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  )
}

export default ScanPage
