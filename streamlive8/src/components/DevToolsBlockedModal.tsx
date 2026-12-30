import React, { useState, useEffect } from 'react';
import { ShieldAlert, Lock, AlertTriangle, RefreshCw, CheckCircle2, Tv, Smartphone } from 'lucide-react';
import { motion } from 'motion/react';
import { forceCheckDevTools, setDeviceTvMode, isExemptClient } from '../utils/devToolsDetector';

interface DevToolsBlockedModalProps {
  onDismiss?: () => void;
}

export const DevToolsBlockedModal: React.FC<DevToolsBlockedModalProps> = ({ onDismiss }) => {
  const [checking, setChecking] = useState(false);
  const [tvWhitelisted, setTvWhitelisted] = useState(false);

  useEffect(() => {
    if (isExemptClient()) {
      onDismiss?.();
    }
  }, [onDismiss]);

  const handleManualRecheck = () => {
    setChecking(true);
    forceCheckDevTools();
    setTimeout(() => {
      forceCheckDevTools();
      setChecking(false);
      onDismiss?.();
    }, 400);
  };

  const handleTvWhitelist = () => {
    setDeviceTvMode(true);
    setTvWhitelisted(true);
    setTimeout(() => {
      onDismiss?.();
    }, 300);
  };

  const handleMobileBypass = () => {
    onDismiss?.();
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[999999] bg-black/95 backdrop-blur-xl flex flex-col items-center justify-center p-4 sm:p-6 text-center select-none"
    >
      {/* Red ambient glow */}
      <div className="absolute w-72 h-72 rounded-full bg-red-600/20 blur-[100px] pointer-events-none" />

      <div className="relative z-10 max-w-lg w-full bg-zinc-950 border border-red-500/40 rounded-2xl p-6 sm:p-8 shadow-2xl shadow-red-950/60 flex flex-col items-center">
        {/* Animated Warning Icon */}
        <div className="relative mb-5">
          <div className="w-20 h-20 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center shadow-lg shadow-red-500/20">
            <ShieldAlert className="w-10 h-10 text-red-500 animate-pulse" />
          </div>
          <div className="absolute -bottom-1 -right-1 bg-red-600 text-white rounded-full p-1.5 shadow-md">
            <Lock className="w-4 h-4" />
          </div>
        </div>

        {/* Title */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-[11px] font-black uppercase tracking-widest mb-3">
          <AlertTriangle className="w-3.5 h-3.5" />
          Security Protection Active
        </div>

        <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase mb-3">
          Developer Tools Detected
        </h2>

        {/* Message */}
        <p className="text-zinc-300 text-sm sm:text-base leading-relaxed mb-5 font-medium">
          Streaming is disabled while browser <span className="text-red-400 font-bold">Developer Tools</span> or <span className="text-red-400 font-bold">Inspect Element</span> is open.
        </p>

        {/* Mobile / Tablet Whitelist Bypass Button */}
        <div className="w-full bg-zinc-900/90 border border-emerald-500/30 rounded-xl p-3.5 mb-3 text-left flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
            <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Using a Mobile Phone or Tablet?</span>
          </div>
          <button
            onClick={handleMobileBypass}
            className="py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Continue</span>
          </button>
        </div>

        {/* TV / Android TV Whitelist Bypass Button */}
        <div className="w-full bg-zinc-900/90 border border-blue-500/30 rounded-xl p-4 mb-5 text-left flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-400 uppercase tracking-wider">
            <Tv className="w-4 h-4 text-blue-400 shrink-0" />
            <span>Using a Smart TV or Android TV?</span>
          </div>
          <p className="text-xs text-zinc-400 leading-normal">
            TV browsers (Android TV, Fire TV, Tizen, webOS) often trigger false detections due to display scaling. Click below to bypass and permanently disable detection for this TV.
          </p>
          <button
            onClick={handleTvWhitelist}
            className="mt-1 w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            {tvWhitelisted ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-white" />
                <span>TV Mode Activated — Resuming Stream...</span>
              </>
            ) : (
              <>
                <Tv className="w-4 h-4 text-white" />
                <span>Disable Detection for TV / Android TV</span>
              </>
            )}
          </button>
        </div>

        {/* Instructions Box for Desktop */}
        <div className="w-full bg-zinc-900/60 border border-zinc-800 rounded-xl p-3.5 mb-5 text-left">
          <div className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
            PC / Mac Desktop Users:
          </div>
          <ol className="text-xs text-zinc-400 space-y-1 list-decimal list-inside">
            <li>Close the browser <strong>Developer Tools (F12 / Inspect)</strong> window.</li>
            <li>The live stream will <strong>automatically resume</strong> immediately.</li>
          </ol>
        </div>

        {/* Action Button & Live Detector Pulse */}
        <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-zinc-500 font-bold tracking-wide">
            <RefreshCw className="w-3.5 h-3.5 text-red-500 animate-spin" />
            <span>Monitoring status...</span>
          </div>

          <button
            onClick={handleManualRecheck}
            disabled={checking}
            className="w-full sm:w-auto px-4 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-zinc-500 text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95 cursor-pointer shadow-lg"
          >
            {checking ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-red-500" />
                <span>Checking...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>I Closed DevTools</span>
              </>
            )}
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default DevToolsBlockedModal;
