import React, { useState } from 'react';
import { Channel } from '../data/channels';
import { processFancodeUrl } from '../channelService';
import { encryptStreamPath } from '../utils/streamObfuscator';
import { 
  Tv, 
  Copy, 
  Check, 
  Download, 
  ExternalLink, 
  X, 
  Smartphone, 
  Monitor, 
  Share2, 
  Info,
  Radio,
  Play
} from 'lucide-react';

interface LocalPlayerModalProps {
  channel: Channel;
  isOpen: boolean;
  onClose: () => void;
}

export const LocalPlayerModal: React.FC<LocalPlayerModalProps> = ({
  channel,
  isOpen,
  onClose
}) => {
  const [copied, setCopied] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState('');

  if (!isOpen) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isFc = channel.group === 'FC' || channel.category === 'FC' || channel.source === 'fc' || (channel.id && channel.id.startsWith('fc-')) || (channel.name && channel.name.toLowerCase().includes('fancode'));
  const isSonyLiv = (channel.category || '').toLowerCase().includes('sony liv') || (channel.group || '').toLowerCase().includes('sony liv') || (channel.group || '').toLowerCase().includes('sonyliv') || (channel.id && channel.id.startsWith('sonyliv-'));
  const isTapmad = channel.group === 'Tapmad' || channel.category === 'Tapmad' || channel.source === 'tapmad' || (channel.id && channel.id.startsWith('tapmad-')) || (channel.name && channel.name.toLowerCase().includes('tapmad'));
  
  let streamUrl = channel.stream_url || channel.url || '';
  if (isTapmad) {
    const encryptedId = encryptStreamPath(channel.stream_url || channel.url || '', channel.id, {
      name: channel.name,
      matchId: channel.match_id || (channel as any).matchId,
      group: channel.group,
      category: channel.category,
      key: channel.key,
      keyId: channel.keyId || (channel as any).key_id,
      licenseKey: channel.licenseKey,
      userAgent: channel.userAgent || '',
      source: 'tapmad',
      logo: channel.logo
    });
    streamUrl = `${origin}/play?id=${encodeURIComponent(encryptedId)}`;
  } else if (isFc) {
    streamUrl = processFancodeUrl(channel.stream_url || channel.url || '');
  } else if (isSonyLiv) {
    streamUrl = String(channel.stream_url || channel.url || '').trim();
  }

  // Intents and deep links for local media players
  const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const isIOS = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

  const vlcIntentUrl = isAndroid
    ? `intent:${streamUrl}#Intent;package=org.videolan.vlc;type=video/*;end`
    : isIOS
    ? `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(streamUrl)}`
    : `vlc://${streamUrl}`;

  const mxPlayerIntentUrl = `intent:${streamUrl}#Intent;package=com.mxtech.videoplayer.ad;type=video/*;end`;
  const defaultPlayerIntentUrl = `intent:${streamUrl}#Intent;action=android.intent.action.VIEW;type=video/*;end`;

  const handleCopy = (text: string, label = 'Stream URL') => {
    if (navigator.clipboard?.writeText && document.hasFocus()) {
      navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        setCopyFeedback(label);
        setTimeout(() => setCopied(false), 2500);
      }).catch(() => {
        fallbackCopy(text, label);
      });
    } else {
      fallbackCopy(text, label);
    }
  };

  const fallbackCopy = (text: string, label: string) => {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.top = '-9999px';
      el.style.left = '-9999px';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.focus({ preventScroll: true });
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    } catch {}
    setCopied(true);
    setCopyFeedback(label);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: channel.name,
          text: `Watch ${channel.name} 24/7 Live Stream in your local player`,
          url: streamUrl
        });
      } catch {}
    } else {
      handleCopy(streamUrl, 'Stream URL');
    }
  };

  const handleLaunchApp = (url: string) => {
    window.location.href = url;
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div 
        className="relative w-full max-w-lg bg-zinc-950 border border-zinc-800/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-zinc-800/80 bg-zinc-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600/10 border border-red-500/30 flex items-center justify-center text-red-500">
              <Tv className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                Play in Local Video Player
              </h2>
              <p className="text-xs text-zinc-400">
                {channel.name}
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          <div>
            <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-2.5 block flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-red-400" />
              One-Tap Player Launch
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                onClick={() => handleLaunchApp(vlcIntentUrl)}
                className="flex items-center justify-between p-3 rounded-xl bg-gradient-to-r from-orange-950/40 to-zinc-900 border border-orange-500/30 hover:border-orange-500/70 text-white transition-all duration-150 group cursor-pointer active:scale-95 shadow-md shadow-orange-950/20"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-orange-600 flex items-center justify-center text-white font-bold text-xs shadow">
                    VLC
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-white group-hover:text-orange-300 transition-colors">VLC Player</div>
                    <div className="text-[10px] text-zinc-400">PC, Android & iOS</div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-orange-400 group-hover:translate-x-0.5 transition-transform" />
              </button>

              <button
                onClick={() => handleLaunchApp(mxPlayerIntentUrl)}
                className="flex items-center justify-between p-3 rounded-xl bg-gradient-to-r from-blue-950/40 to-zinc-900 border border-blue-500/30 hover:border-blue-500/70 text-white transition-all duration-150 group cursor-pointer active:scale-95 shadow-md shadow-blue-950/20"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold text-xs shadow">
                    MX
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-white group-hover:text-blue-300 transition-colors">MX Player</div>
                    <div className="text-[10px] text-zinc-400">Android Mobile/TV</div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-blue-400 group-hover:translate-x-0.5 transition-transform" />
              </button>

              <button
                onClick={() => handleLaunchApp(defaultPlayerIntentUrl)}
                className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 text-white transition-all duration-150 group cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center text-zinc-200">
                    <Play className="w-4 h-4 fill-current" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-white">Default Player</div>
                    <div className="text-[10px] text-zinc-400">System media app</div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-zinc-400 group-hover:translate-x-0.5 transition-transform" />
              </button>

              <button
                onClick={handleShare}
                className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 text-white transition-all duration-150 group cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-red-600/20 text-red-400 flex items-center justify-center">
                    <Share2 className="w-4 h-4" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-white">Share / Send</div>
                    <div className="text-[10px] text-zinc-400">To other video apps</div>
                  </div>
                </div>
                <Share2 className="w-4 h-4 text-zinc-400 group-hover:scale-110 transition-transform" />
              </button>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-2 block flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-red-500 animate-pulse" />
                Network Stream URL
              </span>
              <span className="text-[10px] text-emerald-400 font-mono font-medium">
                CORS & Headers Pre-configured
              </span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={streamUrl}
                onClick={e => (e.target as HTMLInputElement).select()}
                className="w-full bg-black/60 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-zinc-200 focus:outline-none focus:border-red-500 select-all"
              />
              <button
                onClick={() => handleCopy(streamUrl, 'Stream URL')}
                className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${
                  copied 
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950' 
                    : 'bg-red-600 hover:bg-red-500 text-white shadow-md shadow-red-950'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
            {copied && (
              <p className="text-[11px] text-emerald-400 mt-1.5 flex items-center gap-1 font-medium">
                <Check className="w-3.5 h-3.5" /> {copyFeedback} copied to clipboard!
              </p>
            )}
          </div>

          {(channel.licenseKey || channel.userAgent || channel.cookie || streamUrl.toLowerCase().includes('.mpd') || streamUrl.toLowerCase().includes('wdvlive')) && (
            <button
              onClick={() => {
                const isMpdCh = (channel as any).manifestType === 'mpd' || streamUrl.toLowerCase().includes('.mpd') || streamUrl.toLowerCase().includes('wdvlive');
                let m3u = '#EXTM3U\n';
                m3u += `#EXTINF:-1 tvg-id="${channel.raw_id || channel.id}" tvg-name="${channel.name}" tvg-logo="${channel.logo || ''}" group-title="${channel.group || channel.category || 'Live'}", ${channel.name}\n`;
                if (isMpdCh) {
                  m3u += '#KODIPROP:inputstream.adaptive.manifest_type=mpd\n';
                }
                if (channel.licenseKey) {
                  m3u += '#KODIPROP:inputstream.adaptive.license_type=clearkey\n';
                  m3u += `#KODIPROP:inputstream.adaptive.license_key=${channel.licenseKey}\n`;
                } else if (channel.keyId && channel.key) {
                  m3u += '#KODIPROP:inputstream.adaptive.license_type=clearkey\n';
                  m3u += `#KODIPROP:inputstream.adaptive.license_key=${channel.keyId}:${channel.key}\n`;
                }
                if (channel.userAgent) {
                  m3u += `#EXTVLCOPT:http-user-agent=${channel.userAgent}\n`;
                }
                if (channel.cookie) {
                  m3u += `#EXTHTTP:${JSON.stringify({ cookie: channel.cookie })}\n`;
                }
                m3u += `${streamUrl}\n`;
                const blob = new Blob([m3u], { type: 'audio/x-mpegurl;charset=utf-8' });
                const dlUrl = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = dlUrl;
                a.download = `${(channel.name || 'channel').replace(/[^a-z0-9_-]+/gi, '_')}.m3u`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
              }}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-emerald-950/30 hover:bg-emerald-950/50 border border-emerald-500/30 hover:border-emerald-500/60 text-white transition-all duration-150 cursor-pointer"
            >
              <div className="flex items-center gap-2.5 text-left">
                <div className="w-8 h-8 rounded-lg bg-emerald-600/20 text-emerald-400 flex items-center justify-center">
                  <Download className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">Download .m3u for OTT Navigator / Kodi</div>
                  <div className="text-[10px] text-zinc-400">Includes ClearKey DRM, User-Agent & Cookie headers</div>
                </div>
              </div>
              <Download className="w-4 h-4 text-emerald-400" />
            </button>
          )}

          <div className="bg-zinc-900/40 rounded-xl p-3.5 border border-zinc-850 text-xs text-zinc-400 space-y-1.5">
            <div className="font-semibold text-zinc-300 flex items-center gap-1.5 text-[11px] uppercase tracking-wider">
              <Info className="w-3.5 h-3.5 text-red-400" />
              How to play in VLC Media Player
            </div>
            <ol className="list-decimal list-inside space-y-1 text-[11.5px] text-zinc-400 leading-relaxed">
              <li>Open <strong>VLC Media Player</strong> on your PC or device</li>
              <li>Go to <strong>Media</strong> &rarr; <strong>Open Network Stream</strong> (or press <kbd className="bg-zinc-800 px-1 rounded text-zinc-200">Ctrl+N</kbd>)</li>
              <li>Paste the stream URL copied above and click <strong>Play</strong></li>
            </ol>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 bg-zinc-900/70 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-500">
          <span>High Performance HLS 1080p Stream</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-medium transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
export default LocalPlayerModal;
