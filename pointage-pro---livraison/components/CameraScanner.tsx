// Camera Scanner Component - MLKit (Capacitor) + html5-qrcode (web fallback)
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Camera, X, ScanLine } from 'lucide-react';
import { BarcodeScanner as MLKitBarcodeScanner } from '@capacitor-mlkit/barcode-scanning';
import { Html5Qrcode } from 'html5-qrcode';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

interface CameraScannerProps {
  onScan: (barcode: string) => void;
  disabled?: boolean;
  onClose?: () => void;
}

export const CameraScanner: React.FC<CameraScannerProps> = ({ onScan, disabled, onClose }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState<boolean | null>(null);
  const [scanning, setScanning] = useState(false);
  const html5QrcodeRef = useRef<Html5Qrcode | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const listenerRef = useRef<{ remove: () => void } | null>(null);

  const isNative = typeof window !== 'undefined' && !!(window as any).Capacitor?.isNativePlatform?.();

  const playSuccessFeedback = useCallback(async () => {
    try {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } catch {}
    try {
      const AudioCtx = (window.AudioContext || (window as any).webkitAudioContext);
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.15);
        osc.onended = () => ctx.close();
      }
    } catch {}
    try {
      if (navigator.vibrate) navigator.vibrate(120);
    } catch {}
  }, []);

  const triggerScan = (code: string) => {
    playSuccessFeedback();
    onScan(code);
    closeCamera();
  };

  useEffect(() => {
    const checkSupport = async () => {
      if (isNative) {
        try {
          const { supported } = await MLKitBarcodeScanner.isSupported();
          setIsSupported(supported);
        } catch {
          setIsSupported(false);
        }
      } else {
        // Sur web, html5-qrcode nécessite juste getUserMedia
        setIsSupported(!!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia));
      }
    };
    checkSupport();
  }, [isNative]);

  const openCamera = async () => {
    if (disabled) return;
    setError(null);
    setScanning(true);
    
    try {
      if (isNative) {
        // MLKit Barcode Scanner (Capacitor)
        const { camera } = await MLKitBarcodeScanner.requestPermissions();
        if (camera !== 'granted') {
          setError('Permission caméra refusée');
          setScanning(false);
          return;
        }
        setIsOpen(true);
        const listener = await MLKitBarcodeScanner.addListener('barcodesScanned', (result) => {
          const codes = result?.barcodes;
          if (!codes || codes.length === 0) return;
          const code = codes[0].rawValue?.trim();
          if (code) triggerScan(code);
        });
        listenerRef.current = listener;
        await MLKitBarcodeScanner.startScan();
      } else {
        // html5-qrcode (Web)
        setIsOpen(true);
        // Attendre le rendu du DOM
        setTimeout(async () => {
          try {
            const html5Qrcode = new Html5Qrcode('qr-reader');
            html5QrcodeRef.current = html5Qrcode;
            await html5Qrcode.start(
              { facingMode: 'environment' },
              { fps: 10, qrbox: { width: 250, height: 250 } },
              (decodedText: string) => {
                if (decodedText) triggerScan(decodedText);
              },
              (errorMessage: string) => {
                // Ignorer les erreurs de scan continu
              }
            );
          } catch (e: any) {
            setError(e?.message || 'Impossible d\'ouvrir la caméra');
            setScanning(false);
          }
        }, 100);
      }
    } catch (e: any) {
      setError(e?.message || 'Impossible d\'ouvrir le scanner');
      setScanning(false);
    }
  };

  const closeCamera = async () => {
    if (isNative) {
      if (listenerRef.current) {
        listenerRef.current.remove();
        listenerRef.current = null;
      }
      try {
        await MLKitBarcodeScanner.stopScan();
      } catch {}
    } else {
      if (html5QrcodeRef.current) {
        try {
          await html5QrcodeRef.current.stop();
        } catch {}
        html5QrcodeRef.current = null;
      }
    }
    setIsOpen(false);
    setScanning(false);
    onClose?.();
  };

  useEffect(() => {
    return () => {
      closeCamera();
    };
  }, []);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={openCamera}
        disabled={disabled || scanning}
        className="flex-1 flex items-center justify-center py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl focus:outline-none focus:ring-4 focus:ring-emerald-200 disabled:opacity-50 disabled:cursor-not-allowed transition-all min-h-[48px]"
        title="Ouvrir la caméra pour scanner"
      >
        <Camera size={22} />
        {scanning && <span className="ml-2 text-xs">Chargement...</span>}
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col" style={{ overscrollBehavior: 'none' }}>
      {/* Header */}
      <div className="flex items-center justify-between p-4 bg-black/90 backdrop-blur">
        <h2 className="text-white font-semibold">Scanner Code-Barre / QR Code</h2>
        <button
          onClick={closeCamera}
          className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          aria-label="Fermer"
        >
          <X size={24} />
        </button>
      </div>

      {/* Camera View */}
      <div className="flex-1 flex items-center justify-center relative overflow-hidden">
        {isNative ? (
          // Native: MLKit gère son propre overlay
          <div className="w-full h-full" style={{ backgroundColor: '#000' }} />
        ) : (
          // Web: html5-qrcode video element
          <div id="qr-reader" className="w-full h-full max-w-[400px]" style={{ backgroundColor: '#000' }}>
            <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
          </div>
        )}

        {/* Scan overlay */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="relative w-64 h-64">
            <div className="absolute inset-0 border-4 border-emerald-500/50 rounded-lg" />
            <div className="absolute -top-4 left-1/2 transform -translate-x-1/2 w-12 h-1 bg-emerald-500" />
            <div className="absolute -bottom-4 left-1/2 transform -translate-x-1/2 w-12 h-1 bg-emerald-500" />
            <div className="absolute left-4 top-1/2 transform -translate-y-1/2 w-1 h-12 bg-emerald-500" />
            <div className="absolute right-4 top-1/2 transform -translate-y-1/2 w-1 h-12 bg-emerald-500" />
          </div>
        </div>

        {error && (
          <div className="absolute bottom-24 left-4 right-4 bg-red-600/90 text-white p-3 rounded-lg text-center text-sm">
            {error}
          </div>
        )}
      </div>

      {/* Footer hint */}
      <div className="p-4 bg-black/90 backdrop-blur text-center">
        <p className="text-slate-400 text-sm">Placez le code-barre dans le cadre vert</p>
        <p className="text-slate-500 text-xs mt-1">Format: CodeCable;Quantité;NuméroOrdre</p>
      </div>
    </div>
  );
};