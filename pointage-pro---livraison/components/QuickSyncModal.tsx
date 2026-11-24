import React, { useState, useEffect } from 'react';
import { X, Zap, Check, HelpCircle, Search, Server, Smartphone } from 'lucide-react';
import { checkServerHealth, normalizeServerUrl, autoDetectServerUrl } from '../services/sync';
import { QRCodeSVG as QRCode } from 'qrcode.react';
import { useSyncStatus } from '../services/SyncContext';

interface QuickSyncModalProps {
  onSave: (url: string, enabled: boolean) => void;
  onClose: () => void;
}

export const QuickSyncModal: React.FC<QuickSyncModalProps> = ({
  onSave,
  onClose,
}) => {
  const { serverUrl, syncEnabled, syncConnected } = useSyncStatus();
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [enabled, setEnabled] = useState(syncEnabled);
  const [showHelp, setShowHelp] = useState(false);
  const [testing, setTesting] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [testResult, setTestResult] = useState<{
    status: 'idle' | 'ok' | 'fail';
    latencyMs?: number;
    db?: string;
    error?: string;
  }>({ status: 'idle' });

  const handleTest = async (testUrl?: string) => {
    const target = normalizeServerUrl(testUrl || urlInput);
    if (!target) {
      setTestResult({ status: 'fail', error: 'Veuillez saisir une adresse IP' });
      return;
    }
    setTesting(true);
    setTestResult({ status: 'idle' });
    const res = await checkServerHealth(target);
    setTesting(false);
    if (res.ok) {
      setTestResult({ status: 'ok', latencyMs: res.latencyMs, db: res.db });
    } else {
      setTestResult({ status: 'fail', latencyMs: res.latencyMs, error: res.error });
    }
  };

  const handleAutoDetect = async () => {
    setDetecting(true);
    setTestResult({ status: 'idle' });
    const detected = await autoDetectServerUrl();
    setDetecting(false);
    if (detected) {
      setUrlInput(detected);
      await handleTest(detected);
    } else {
      setTestResult({ status: 'fail', error: 'Aucun serveur PointagePro détecté automatiquement.' });
    }
  };

  const handleSave = () => {
    const normalized = normalizeServerUrl(urlInput);
    onSave(normalized, enabled);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex p-0 md:p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="bg-white w-full h-full max-w-full max-h-full rounded-none shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-600/30 rounded-xl text-indigo-400">
              <Server size={22} />
            </div>
            <div>
              <h2 className="text-lg font-bold">Serveur IP & Synchronisation</h2>
              <p className="text-xs text-slate-400">Connexion temps réel entre PC et APK</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Status Live Badge */}
          <div className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="flex items-center gap-3">
              {enabled && syncConnected ? (
                <div className="relative flex items-center justify-center">
                  <span className="animate-ping absolute inline-flex h-3 w-3 rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                </div>
              ) : enabled ? (
                <span className="inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
              ) : (
                <span className="inline-flex rounded-full h-3 w-3 bg-slate-400"></span>
              )}
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  {enabled && syncConnected
                    ? 'Connecté en temps réel'
                    : enabled
                    ? 'Synchro activée (En attente du serveur)'
                    : 'Synchronisation désactivée'}
                </p>
                <p className="text-xs text-slate-500 font-mono">
                  {serverUrl ? serverUrl : 'Aucune IP configurée'}
                </p>
              </div>
            </div>

            {/* Toggle Switch */}
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>

          {/* Input IP Address */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Adresse IP ou URL du serveur (PC)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="ex: 192.168.1.50 ou http://192.168.1.50:3025"
                className="flex-1 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all font-mono"
              />
              <button
                type="button"
                onClick={() => handleTest()}
                disabled={testing}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 min-h-[42px]"
                title="Tester la connexion au serveur"
              >
                <Zap size={14} className={testing ? 'animate-bounce text-indigo-600' : ''} />
                {testing ? 'Test…' : 'Tester'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              Le port <code className="bg-slate-100 px-1 py-0.5 rounded text-indigo-600 font-mono">:3025</code> sera ajouté automatiquement s'il est omis.
            </p>
          </div>

          {/* Test Status Banners */}
          {testResult.status === 'ok' && (
            <div className="flex items-center gap-2 text-xs bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span className="font-semibold">Serveur joignable avec succès !</span>
              <span className="ml-auto text-emerald-600 font-mono">
                {testResult.latencyMs} ms · {testResult.db === 'postgres' ? 'PostgreSQL' : 'JSON'}
              </span>
            </div>
          )}

          {testResult.status === 'fail' && (
            <div className="flex items-center gap-2 text-xs bg-rose-50 border border-rose-200 rounded-xl p-3 text-rose-800">
              <span className="w-2 h-2 rounded-full bg-rose-500"></span>
              <span className="font-semibold">Serveur injoignable</span>
              <span className="ml-auto text-rose-600 truncate max-w-[55%] font-mono">
                {testResult.error || 'Vérifiez le Wi-Fi ou l\'adresse IP'}
              </span>
            </div>
          )}

          {/* QR Code d'appairage — affiché quand le serveur est joignable */}
          {testResult.status === 'ok' && serverUrl && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <Smartphone size={14} className="text-indigo-600" />
                <span className="font-semibold">Scanner avec l'APK Android</span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <QRCode
                    value={normalizeServerUrl(serverUrl)}
                    size={140}
                    level="M"
                    includeMargin={true}
                  />
                </div>
                <p className="text-[11px] text-slate-500 text-center font-mono">
                  {normalizeServerUrl(serverUrl)}
                </p>
                <p className="text-[10px] text-slate-400 text-center">
                  Ouvrez l'APK → Paramètres → Serveur IP → Scannez ce code
                </p>
              </div>
            </div>
          )}

          {/* Auto Detect Button */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={handleAutoDetect}
              disabled={detecting}
              className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Search size={14} className={detecting ? 'animate-spin' : ''} />
              {detecting ? 'Recherche en cours…' : 'Détecter l\'IP sur le réseau Wi-Fi local'}
            </button>
          </div>

          {/* Collapsible Help */}
          <div className="border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setShowHelp((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs text-slate-600 hover:text-slate-900 font-medium py-1"
            >
              <span className="flex items-center gap-1.5">
                <HelpCircle size={14} className="text-indigo-500" />
                Comment trouver l'IP de votre PC pour votre téléphone (APK) ?
              </span>
              <span className="text-slate-400">{showHelp ? '▲' : '▼'}</span>
            </button>

            {showHelp && (
              <div className="mt-2.5 p-3.5 bg-slate-900 text-slate-200 rounded-xl text-xs space-y-2 font-sans">
                <p className="font-semibold text-indigo-300">Sur votre PC Windows (où tourne le serveur) :</p>
                <ol className="list-decimal list-inside space-y-1 text-slate-300 pl-1">
                  <li>Ouvrez le menu Démarrer et tapez <code className="bg-slate-800 px-1 py-0.5 rounded text-amber-400">cmd</code> (Invite de commandes).</li>
                  <li>Tapez la commande <code className="bg-slate-800 px-1 py-0.5 rounded text-amber-400">ipconfig</code> et appuyez sur Entrée.</li>
                  <li>Recherchez la ligne <strong className="text-white">Adresse IPv4</strong> (ex: <code className="text-emerald-400">192.168.1.45</code>).</li>
                  <li>Saisissez cette adresse ici sur l'APK Android (ex: <code className="text-emerald-400">http://192.168.1.45:3025</code>).</li>
                </ol>
                <p className="text-[11px] text-slate-400 italic pt-1">
                  Note : Assurez-vous que votre téléphone et votre PC sont connectés au même réseau Wi-Fi.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2.5 text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl shadow-lg shadow-indigo-600/30 flex items-center gap-2 transition-all"
          >
            <Check size={16} /> Enregistrer et Appliquer
          </button>
        </div>
      </div>
    </div>
  );
};
