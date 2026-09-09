import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Scan, Plus, Camera, X, History } from 'lucide-react';
import { BarcodeScanner as MLKitBarcodeScanner } from '@capacitor-mlkit/barcode-scanning';

interface BarcodeScannerProps {
  onScan: (barcode: string) => void;
  disabled?: boolean;
  onManualAddClick?: () => void;
  onShowHistory?: () => void;
}

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({ onScan, disabled, onManualAddClick, onShowHistory }) => {
  const [inputVal, setInputVal] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState<boolean | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listenerRef = useRef<{ remove: () => void } | null>(null);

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
        alert('Veuillez scanner ou saisir un code barre avant de valider.');
      }
    };

    useEffect(() => {
      if (!disabled && inputRef.current) {
        inputRef.current.focus();
      }
    }, [disabled, inputVal]);

    useEffect(() => {
      const checkSupport = async () => {
        try {
          const { supported } = await MLKitBarcodeScanner.isSupported();
          setIsSupported(supported);
        } catch {
          setIsSupported(false);
        }
      };
      checkSupport();
    }, []);

    const handleCardClick = () => {
      if (!disabled && inputRef.current) {
        inputRef.current.focus();
      }
    };

    const openCamera = async () => {
      if (disabled) return;
      // isSupported peut être null au début -> on ne bloque pas tant que le check n'est pas fini
      if (isSupported === false) {
        setCameraError('Scanner non supporté sur cet appareil');
        return;
      }
      setCameraError(null);
      try {
        const { camera } = await MLKitBarcodeScanner.requestPermissions();
        if (camera !== 'granted') {
          setCameraError('Permission caméra refusée');
          return;
        }
        setCameraOpen(true);
        const listener = await MLKitBarcodeScanner.addListener('barcodesScanned', (result) => {
          const codes = result?.barcodes;
          if (!codes || codes.length === 0) return;
          const code = codes[0].rawValue?.trim();
          if (code) triggerScan(code);
        });
        listenerRef.current = listener;
        await MLKitBarcodeScanner.startScan();
      } catch (e: any) {
        setCameraError(e?.message || 'Impossible d\'ouvrir le scanner');
      }
    };

    const closeCamera = async () => {
      if (listenerRef.current) {
        listenerRef.current.remove();
        listenerRef.current = null;
      }
      try {
        await MLKitBarcodeScanner.stopScan();
      } catch {
        /* ignore */
      }
      setCameraOpen(false);
    };

    useEffect(() => {
      return () => {
        closeCamera();
      };
    }, []);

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
              placeholder={disabled ? "Veuillez sélectionner une palette..." : "Douchette: scannez ici (CodeCable;Quantité;NuméroOrdre) ou saisissez manuellement..."}
              inputMode="text"
            />
          </div>
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={openCamera}
              disabled={disabled}
              className="flex-1 flex items-center justify-center py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl focus:outline-none focus:ring-4 focus:ring-emerald-200 disabled:opacity-50 disabled:cursor-not-allowed transition-all min-h-[48px]"
              title="Ouvrir la caméra pour scanner"
            >
              <Camera size={22} />
            </button>
            <button
              type="button"
              onClick={onManualAddClick}
              className="flex-1 flex items-center justify-center py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl focus:outline-none focus:ring-4 focus:ring-indigo-200 disabled:opacity-50 disabled:cursor-not-allowed transition-all min-h-[48px]"
              title="Ajout manuel d'un article"
            >
              <Plus size={22} />
            </button>
            <button
              type="button"
              onClick={onShowHistory}
              className="flex-1 flex items-center justify-center py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl focus:outline-none focus:ring-4 focus:ring-slate-200 transition-all min-h-[48px]"
              title="Afficher l'historique des scans"
            >
              <History size={22} />
            </button>
          </div>
        </form>
        <p className="mt-2 text-xs text-slate-400 text-center md:text-left">
          Format attendu: <code>CodeCable;Quantité;NuméroOrdre</code> — un scan de douchette (suivi d'Entrée) est lu et rapproché automatiquement.
        </p>
      </div>
    );
  };