import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Scan, Plus, Camera, X } from 'lucide-react';
import { Html5Qrcode } from 'html5-qrcode';

interface BarcodeScannerProps {
  onScan: (barcode: string) => void;
  disabled?: boolean;
}

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({ onScan, disabled }) => {
  const [inputVal, setInputVal] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<string>('');
  const readerDivId = 'barcode-camera-reader';

  // Feedback sonore (bip) + vibration à chaque scan réussi
  const playSuccessFeedback = useCallback(() => {
    try {
      // Bip court via Web Audio API
      const AudioCtx = (window.AudioContext || (window as any).webkitAudioContext);
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880; // Hz
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
        osc.onended = () => ctx.close();
      }
    } catch (e) {
      // ignore audio errors
    }
    try {
      // Vibration
      if (navigator.vibrate) {
        navigator.vibrate(120);
      }
    } catch (e) {
      // ignore vibrate errors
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

  const handleCardClick = () => {
    if (!disabled && inputRef.current) {
      inputRef.current.focus();
    }
  };

  // Open camera scanner
  const openCamera = async () => {
    if (disabled) return;
    setCameraError(null);
    setCameraOpen(true);
  };

  // Start scanner after the overlay div mounts
  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    lastScannedRef.current = '';

    const start = async () => {
      try {
        const scanner = new Html5Qrcode(readerDivId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 250, height: 150 },
            aspectRatio: 1.0,
          },
          (decodedText: string) => {
            const code = decodedText.trim();
            // Avoid duplicate consecutive scans
            if (lastScannedRef.current === code) return;
            lastScannedRef.current = code;
            // Do NOT close camera — keep scanning until user closes
            triggerScan(code);
          },
          (err: any) => {
            // scanning errors are frequent, ignore
          }
        );
      } catch (e: any) {
        if (!cancelled) {
          setCameraError(e?.message || 'Impossible d\'ouvrir la caméra. Vérifiez la permission.');
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      if (scannerRef.current) {
        scannerRef.current.stop().then(() => {
          scannerRef.current?.clear();
        }).catch(() => {});
        scannerRef.current = null;
      }
    };
  }, [cameraOpen, onScan]);

  const closeCamera = () => {
    setCameraOpen(false);
  };

  return (
    <div
      className="bg-white p-4 md:p-6 rounded-2xl shadow-md border-2 border-indigo-200 mb-4"
      onClick={handleCardClick}
    >
      <form onSubmit={handleSubmit} className="flex flex-col md:flex-row gap-3 md:gap-4 items-center">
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
        <div className="flex gap-3 w-full md:w-auto">
          <button
            type="button"
            onClick={openCamera}
            disabled={disabled}
            className="flex-1 md:flex-none px-5 py-3 md:py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold focus:outline-none focus:ring-4 focus:ring-emerald-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-200 min-h-[48px]"
            title="Ouvrir la caméra pour scanner"
          >
            <Camera size={20} />
            <span>Caméra</span>
          </button>
          <button
            type="submit"
            disabled={disabled}
            className="flex-1 md:flex-none px-6 md:px-8 py-3 md:py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold focus:outline-none focus:ring-4 focus:ring-indigo-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all shadow-lg shadow-indigo-200 min-h-[48px]"
          >
            <Plus size={20} />
            <span>Ajouter</span>
          </button>
        </div>
      </form>
      <p className="mt-2 text-xs text-slate-400 text-center md:text-left">
        Format attendu: <code>CodeCable;Quantité;NuméroOrdre</code> — un scan de douchette (suivi d'Entrée) est lu et rapproché automatiquement.
      </p>

      {/* Camera overlay */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-black/90 flex flex-col">
          <div className="flex items-center justify-between p-4 text-white">
            <span className="font-semibold">Scannez un code-barres</span>
            <button
              onClick={closeCamera}
              className="p-2 rounded-full bg-white/20 hover:bg-white/30"
              aria-label="Fermer"
            >
              <X size={24} />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center p-4">
            <div
              id={readerDivId}
              className="w-full max-w-md bg-black rounded-xl overflow-hidden"
              style={{ minHeight: 300 }}
            />
          </div>
          {cameraError && (
            <div className="p-4 text-center text-red-300 text-sm">
              {cameraError}
            </div>
          )}
          <div className="p-4 text-center text-white/70 text-xs">
            Pointez la caméra vers le code-barres. L'acquisition se fait automatiquement.
          </div>
        </div>
      )}
    </div>
  );
};
