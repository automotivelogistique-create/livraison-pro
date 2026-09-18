import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Scan, Plus, Camera, X, History } from 'lucide-react';
import { useAlertDialog } from './AlertDialog';

interface BarcodeScannerProps {
  onScan: (barcode: string) => void;
  disabled?: boolean;
  onManualAddClick?: () => void;
  onShowHistory?: () => void;
}

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({ onScan, disabled, onManualAddClick, onShowHistory }) => {
  const { showAlert } = useAlertDialog();
  const [inputVal, setInputVal] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const playSuccessFeedback = useCallback(() => {
    try {
      const AudioCtx = (window.AudioContext || (window as any).webkitAudioContext);
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
        osc.onended = () => ctx.close();
      }
    } catch (e) {
      /* ignore */
    }
    try {
      if (navigator.vibrate) {
        navigator.vibrate(120);
      }
    } catch (e) {
      /* ignore */
    }
  }, []);

  const triggerScan = (code: string) => {
    playSuccessFeedback();
    onScan(code);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputVal.trim()) {
      triggerScan(inputVal.trim());
      setInputVal('');
    } else {
      showAlert('Veuillez saisir un code barre avant de valider.');
    }
  };

  useEffect(() => {
    if (!disabled && inputRef.current) {
      inputRef.current.focus();
    }
  }, [disabled, inputVal]);

  const handleCardClick = () => {
    if (!disabled && inputRef.current) {
      inputRef.current.focus();
    }
  };

  // Bouton caméra DÉSACTIVÉ - Mode douchette seul
  // const openCamera = async () => { ... }
  // const closeCamera = async () => { ... }

    return (
      <div
        className="bg-white p-4 md:p-6 rounded-2xl shadow-md border-2 border-indigo-200 mb-4"
        onClick={handleCardClick}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="relative w-full">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-indigo-400">
              <Scan size={24} />
            </div>
            <input
              ref={inputRef}
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              disabled={disabled}
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              className="block w-full pl-12 pr-4 py-3 md:py-4 bg-slate-50 border-2 border-indigo-300 rounded-xl text-lg font-medium tracking-wide focus:ring-4 focus:ring-indigo-200 focus:border-indigo-600 focus:bg-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              placeholder={disabled ? "Veuillez sélectionner une palette pour activer le scan." : "Douchette: saisissez ici (CodeCable;Quantité;NuméroOrdre) ou scannez manuellement..."}
              inputMode="text"
            />
          </div>
           <div className="flex items-stretch gap-2">
            {/* Bouton caméra DÉSACTIVÉ */}
            <button
              type="button"
              disabled
              className="flex-1 flex items-center justify-center min-w-[48px] py-2.5 bg-gray-300 text-gray-500 rounded-xl cursor-not-allowed opacity-50"
              title="Caméra désactivée - Mode douchette seul"
            >
              <Camera size={20} />
            </button>
            <button
              type="button"
              onClick={onManualAddClick}
              className="flex-1 flex items-center justify-center min-w-[48px] py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl focus:outline-none focus:ring-4 focus:ring-indigo-200 disabled:opacity-50 disabled:cursor-not-allowed transition-all min-h-[48px]"
              title="Ajout manuel d'un article"
            >
              <Plus size={20} />
            </button>
            <button
              type="button"
              onClick={onShowHistory}
              className="flex-1 flex items-center justify-center min-w-[48px] py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl focus:outline-none focus:ring-4 focus:ring-slate-200 transition-all min-h-[48px]"
              title="Afficher l'historique des scans"
            >
              <History size={20} />
            </button>
          </div>
        </form>
        <p className="mt-2 text-xs text-slate-400 text-center md:text-left">
          Format attendu: <code>CodeCable;Quantité;NuméroOrdre</code> — un scan de douchette (suivi d'Entrée) est lu et rapproché automatiquement.
        </p>
      </div>
    );
  };