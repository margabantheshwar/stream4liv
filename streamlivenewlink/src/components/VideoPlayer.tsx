import React, { useEffect, useRef, useState } from 'react';
import 'shaka-player/dist/controls.css';
import muxjs from 'mux.js';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';

// Polyfill window.muxjs globally for Shaka Player HLS MPEG-TS transmuxing
const globalMux = (muxjs as any)?.default || muxjs;
if (typeof window !== 'undefined') {
  (window as any).muxjs = (window as any).muxjs || globalMux;
  (window as any).mux = (window as any).mux || globalMux;
}
import { Channel, fetchPrimaryCookie, getSfChannelCookie, getStarFallbackCookie, isCookieExpired, processFancodeUrl, unwrapFancodeProxyUrl, processHotstarUrl, unwrapHotstarProxyUrl, getAlternateSubdomain1Url, isFancodeChannel, isSonyLivChannel, isHotstarChannel, isTntChannel, isTapmadChannel, ALL_TNT_KEYS, createFancodeMasterPlaylist, isSonyChannel, isSonySportsChannel, getSonyPlayerUrl, isIptvChannel, isTamilLocalChannel, isSriLankaChannel } from '../data/channels';
import { unwrapWorkerProxyUrl, sanitizeDrmPart } from '../channelService';
import { getApiUrl, DEFAULT_CLOUDRUN_BACKEND, isStaticNoBackend, waitForBackendCheck } from '../data/config';
import { maskStreamUrl } from '../utils/streamObfuscator';
import { isIOSDevice } from '../utils/devToolsDetector';

type StreamProbeFormat = 'hls' | 'mpegts' | 'mpd' | 'mp4' | 'unknown';
const streamProbeClientCache = new Map<string, StreamProbeFormat>();
const cacheProbedStreamFormat = (url: string, fmt: StreamProbeFormat) => {
  if (streamProbeClientCache.size >= 300) {
    const oldest = streamProbeClientCache.keys().next().value;
    if (oldest) streamProbeClientCache.delete(oldest);
  }
  streamProbeClientCache.set(url, fmt);
};

const isAnyFullscreen = (video?: HTMLVideoElement | null): boolean => {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
    (document as any).webkitFullscreenElement ||
    (video as any)?.webkitDisplayingFullscreen
  );
};

const requestVideoFullscreen = async (container: HTMLElement | null, video: HTMLVideoElement | null): Promise<boolean> => {
  try {
    if (isIOSDevice() && video && typeof (video as any).webkitEnterFullscreen === 'function') {
      (video as any).webkitEnterFullscreen();
      return true;
    }
    if (container) {
      if (container.requestFullscreen) {
        await container.requestFullscreen();
        return true;
      }
      if ((container as any).webkitRequestFullscreen) {
        await (container as any).webkitRequestFullscreen();
        return true;
      }
    }
    if (video && typeof (video as any).webkitEnterFullscreen === 'function') {
      (video as any).webkitEnterFullscreen();
      return true;
    }
  } catch (err) {
    if (video && typeof (video as any).webkitEnterFullscreen === 'function') {
      try {
        (video as any).webkitEnterFullscreen();
        return true;
      } catch {}
    }
    console.warn("Fullscreen request failed:", err);
  }
  return false;
};

const exitVideoFullscreen = async (video?: HTMLVideoElement | null): Promise<void> => {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    } else if ((document as any).webkitFullscreenElement && (document as any).webkitExitFullscreen) {
      await (document as any).webkitExitFullscreen();
    } else if ((video as any)?.webkitDisplayingFullscreen && typeof (video as any).webkitExitFullscreen === 'function') {
      (video as any).webkitExitFullscreen();
    }
  } catch (err) {
    console.warn("Exit fullscreen failed:", err);
  }
};
import { 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  Maximize, 
  Minimize, 
  RotateCcw, 
  RotateCw, 
  RefreshCw, 
  Loader2,
  Settings,
  Radio,
  Heart,
  Moon,
  Sparkles,
  Clock,
  Sliders,
  Music,
  Activity,
  Plus,
  Trash2,
  Search,
  ExternalLink,
  Info,
  Rewind,
  FastForward,
  X,
  ChevronLeft,
  Languages,
  Tv
} from 'lucide-react';
import { StatusType } from '../types';
import { LocalPlayerModal } from './LocalPlayerModal';

interface VideoPlayerProps {
  channel: Channel;
  allChannels?: Channel[];
  onBack?: () => void;
  onSelectChannel?: (channel: Channel) => void;
  onToast?: (msg: string, type?: StatusType, dur?: number) => void;
  isFavorite?: boolean;
  onToggleFavorite?: (channelId: string, e: React.MouseEvent) => void;
  onNextChannel?: () => void;
  onPrevChannel?: () => void;
}

interface HlsNativePlayerProps {
  channel: Channel;
  url: string;
  aspectMode: 'fit' | 'stretch' | 'cover';
  setAspectMode: (mode: 'fit' | 'stretch' | 'cover') => void;
  onOpenLocalPlayer?: () => void;
  onFallbackToMpegTs?: () => void;
}

const formatAudioTrackLabel = (codeOrName: string): string => {
  if (!codeOrName) return 'Audio';
  const clean = codeOrName.trim().toLowerCase();
  const map: Record<string, string> = {
    hi: 'Hindi', hin: 'Hindi', hindi: 'Hindi',
    ta: 'Tamil', tam: 'Tamil', tamil: 'Tamil',
    te: 'Telugu', tel: 'Telugu', telugu: 'Telugu',
    en: 'English', eng: 'English', english: 'English',
    mr: 'Marathi', mar: 'Marathi', marathi: 'Marathi',
    bn: 'Bengali', ben: 'Bengali', bengali: 'Bengali',
    ml: 'Malayalam', mal: 'Malayalam', malayalam: 'Malayalam',
    kn: 'Kannada', kan: 'Kannada', kannada: 'Kannada',
    gu: 'Gujarati', guj: 'Gujarati', gujarati: 'Gujarati',
    pa: 'Punjabi', pan: 'Punjabi', punjabi: 'Punjabi',
    or: 'Odia', ori: 'Odia', odia: 'Odia',
    bho: 'Bhojpuri', bhojpuri: 'Bhojpuri',
    ur: 'Urdu', urd: 'Urdu', urdu: 'Urdu',
    und: 'Main Audio',
    default: 'Default'
  };
  return map[clean] || (codeOrName.charAt(0).toUpperCase() + codeOrName.slice(1));
};

const FANCODE_QUALITY_PRESETS = [
  { id: 6, height: 1080, name: '1080p Full HD', bitrate: 3322120 },
  { id: 5, height: 720, name: '720p HD', bitrate: 1789512 },
  { id: 4, height: 540, name: '540p', bitrate: 1278664 },
  { id: 3, height: 480, name: '480p SD', bitrate: 1023224 },
  { id: 2, height: 360, name: '360p', bitrate: 702376 },
  { id: 1, height: 240, name: '240p', bitrate: 446936 }
];

const extractInlineAuthToken = (urlStr?: string | null): string => {
  if (!urlStr || typeof urlStr !== 'string') return '';
  const match = urlStr.match(/[?&]((?:__hdnea__|hdnea|hdntl)=[^&#\s"';]+)/i);
  return match ? match[1] : '';
};

const getTokenParamName = (tokenStr?: string | null): string | null => {
  if (!tokenStr) return null;
  if (tokenStr.includes('__hdnea__')) return '__hdnea__';
  if (tokenStr.includes('hdnea')) return 'hdnea';
  if (tokenStr.includes('hdntl')) return 'hdntl';
  return null;
};

const resolveEffectiveStreamCookie = (
  channel: Channel | undefined | null,
  rawUrl: string,
  liveJioCookie: string,
  isFc: boolean
): string => {
  const channelCookie = (channel?.cookie || '').trim();
  const inlineToken = extractInlineAuthToken(rawUrl);

  if (isFc) {
    return channelCookie || inlineToken || '';
  }

  const lowerUrl = (rawUrl || '').toLowerCase();
  if (
    lowerUrl.includes('slivcdn.com') ||
    lowerUrl.includes('sflex.fun') ||
    lowerUrl.includes('sflex.live') ||
    isHotstarChannel(channel as Channel) ||
    lowerUrl.includes('hotstar.com') ||
    lowerUrl.includes('hotstarext.com')
  ) {
    return channelCookie || inlineToken || '';
  }

  const getCookieExp = (c?: string | null): number => Number((String(c || '').match(/exp=(\d+)/) || [])[1] || 0);
  const chExp = getCookieExp(channelCookie || inlineToken);
  const chMissingOrExpired = !channelCookie || isCookieExpired(channelCookie);

  // Prefer fresher matching per-channel cookie from sf_m3u_cache (pl.php + Star Data.json)
  const sfChannelCookie = getSfChannelCookie(channel, rawUrl);
  if (sfChannelCookie) {
    const sfExp = getCookieExp(sfChannelCookie);
    if (!isCookieExpired(sfChannelCookie)) {
      if (chMissingOrExpired || sfExp >= chExp) {
        return sfChannelCookie;
      }
    } else if (chMissingOrExpired && sfExp > chExp) {
      return sfChannelCookie;
    }
  }

  if (channelCookie && !isCookieExpired(channelCookie)) {
    return channelCookie;
  }

  if (inlineToken && !isCookieExpired(inlineToken)) {
    return inlineToken;
  }

  const isGlobalJioCompatible = Boolean(
    liveJioCookie &&
    !isCookieExpired(liveJioCookie) &&
    (liveJioCookie.includes('acl=/*') || liveJioCookie.includes('acl=%2f*') || !liveJioCookie.includes('acl='))
  );
  if (isGlobalJioCompatible) {
    return liveJioCookie;
  }

  const starFallback = getStarFallbackCookie();
  const fallbackCandidate = starFallback || liveJioCookie || '';
  if (fallbackCandidate && (!isCookieExpired(fallbackCandidate) || getCookieExp(fallbackCandidate) > chExp)) {
    return fallbackCandidate;
  }

  return channelCookie || inlineToken || '';
};

const HlsNativePlayer: React.FC<HlsNativePlayerProps> = ({ channel, url, aspectMode, setAspectMode, onFallbackToMpegTs }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  const isFcStream = Boolean(
    isFancodeChannel(channel) ||
    (channel?.id && channel.id.startsWith('fc-')) ||
    Boolean(channel?.match_id) ||
    (channel?.category || '').toLowerCase().includes('fancode') ||
    (channel?.group || '').toLowerCase().includes('fancode') ||
    (channel?.category || '').toUpperCase() === 'FC' ||
    (channel?.group || '').toUpperCase() === 'FC' ||
    String((channel as any)?.source || '').toLowerCase() === 'fc' ||
    (channel?.name || '').toLowerCase().includes('fancode') ||
    (url || '').toLowerCase().includes('fancode') ||
    (url || '').toLowerCase().includes('fc-master') ||
    (url || '').toLowerCase().includes('flive')
  );

  const isSonyLivStream = Boolean(
    isSonyLivChannel(channel) ||
    (channel?.id && (channel.id.startsWith('sonyliv-') || channel.id.startsWith('sliv-'))) ||
    (channel?.category || '').toLowerCase().includes('sony liv') ||
    (channel?.group || '').toLowerCase().includes('sony liv') ||
    (channel?.category || '').toLowerCase().includes('sonyliv') ||
    (channel?.group || '').toLowerCase().includes('sonyliv') ||
    String((channel as any)?.source || '').toLowerCase() === 'sonyliv' ||
    String((channel as any)?.source || '').toLowerCase() === 'sliv' ||
    (url || '').toLowerCase().includes('sonyliv') ||
    (url || '').toLowerCase().includes('sliv-live-events') ||
    (url || '').toLowerCase().includes('sonydaimenew.akamaized.net') || (url || '').toLowerCase().includes('sonyeventsglobal.akamaized.net') ||
    (url || '').toLowerCase().includes('sonyliv.m3u')
  );

  // Custom controller states
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isBuffering, setIsBuffering] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  
  // Video Quality States
  const hlsRef = useRef<any>(null);
  const currentStreamUrlRef = useRef<string>('');
  const initialLoadUrlRef = useRef<string>('');
  const qualityMenuRef = useRef<HTMLDivElement>(null);
  const aspectMenuRef = useRef<HTMLDivElement>(null);
  const audioMenuRef = useRef<HTMLDivElement>(null);
  const [qualityLevels, setQualityLevels] = useState<{ id: number; height: number; name: string; bitrate: number }[]>(
    isFcStream ? FANCODE_QUALITY_PRESETS : []
  );
  const [currentQuality, setCurrentQuality] = useState<number>(-1); // -1 for Auto, or level index
  const [activeLevelIndex, setActiveLevelIndex] = useState<number>(-1);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [showAspectMenu, setShowAspectMenu] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [audioTracks, setAudioTracks] = useState<{ id: number; name: string; lang?: string }[]>([]);
  const [currentAudioTrack, setCurrentAudioTrack] = useState<number>(-1);

  // Flash feedback overlay
  const [feedback, setFeedback] = useState<{ type: 'play' | 'pause' | 'rewind' | 'forward' | 'volume' | 'mute' | 'fullscreen' | 'quality'; text?: string; id: number } | null>(null);

  // Manage control visibility timeouts
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const triggerControls = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    // Only auto-hide if playing and menus are NOT open
    if (isPlaying && !showQualityMenu && !showAudioMenu && !showAspectMenu) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    }
  };

  useEffect(() => {
    triggerControls();
    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
  }, [isPlaying, showQualityMenu, showAudioMenu, showAspectMenu]);

  // Click outside listener for quality, audio and aspect menus
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (showQualityMenu && qualityMenuRef.current && !qualityMenuRef.current.contains(event.target as Node)) {
        setShowQualityMenu(false);
      }
      if (showAspectMenu && aspectMenuRef.current && !aspectMenuRef.current.contains(event.target as Node)) {
        setShowAspectMenu(false);
      }
      if (showAudioMenu && audioMenuRef.current && !audioMenuRef.current.contains(event.target as Node)) {
        setShowAudioMenu(false);
      }
    };
    (handleClickOutside as any).__streamliveInternal = true;
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showQualityMenu, showAspectMenu, showAudioMenu]);

  // Reset quality and audio states when url changes
  useEffect(() => {
    if (isFcStream) {
      setQualityLevels(FANCODE_QUALITY_PRESETS);
    } else {
      setQualityLevels([]);
    }
    setCurrentQuality(-1);
    setActiveLevelIndex(-1);
    setShowQualityMenu(false);
    setShowAspectMenu(false);
    setShowAudioMenu(false);
    setAudioTracks([]);
    setCurrentAudioTrack(-1);
  }, [url, isFcStream, isSonyLivStream]);

  const handleMouseMove = () => {
    triggerControls();
  };

  const handleMouseLeave = () => {
    if (isPlaying && !showQualityMenu) {
      setShowControls(false);
    }
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setIsPlaying(true);
      setFeedback({ type: 'play', text: 'Play', id: Date.now() });
    } else {
      video.pause();
      setIsPlaying(false);
      setFeedback({ type: 'pause', text: 'Pause', id: Date.now() });
    }
    triggerControls();
  };

  const skip = (secs: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + secs));
    setCurrentTime(video.currentTime);
    setFeedback({ 
      type: secs > 0 ? 'forward' : 'rewind', 
      text: secs > 0 ? `+${secs}s` : `${secs}s`, 
      id: Date.now() 
    });
    triggerControls();
  };

  const adjustVolume = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const newVol = Math.max(0, Math.min(1, Math.round((video.volume + delta) * 10) / 10));
    video.volume = newVol;
    setVolume(newVol);
    if (newVol > 0) {
      video.muted = false;
      setIsMuted(false);
      setFeedback({ type: 'volume', text: `${Math.round(newVol * 100)}%`, id: Date.now() });
    } else {
      video.muted = true;
      setIsMuted(true);
      setFeedback({ type: 'mute', text: 'Muted', id: Date.now() });
    }
    triggerControls();
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    setFeedback({ 
      type: nextMuted ? 'mute' : 'volume', 
      text: nextMuted ? 'Muted' : `${Math.round(video.volume * 100)}%`, 
      id: Date.now() 
    });
    triggerControls();
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const value = parseFloat(e.target.value);
    video.volume = value;
    setVolume(value);
    if (value > 0) {
      video.muted = false;
      setIsMuted(false);
    } else {
      video.muted = true;
      setIsMuted(true);
    }
    triggerControls();
  };

  const toggleFullscreen = async () => {
    const video = videoRef.current;
    if (!containerRef.current && !video) return;
    if (!isAnyFullscreen(video)) {
      const ok = await requestVideoFullscreen(containerRef.current, video);
      if (ok) {
        setIsFullscreen(true);
        setFeedback({ type: 'fullscreen', text: 'Fullscreen', id: Date.now() });
      }
    } else {
      await exitVideoFullscreen(video);
      setIsFullscreen(false);
      setFeedback({ type: 'fullscreen', text: 'Exit Fullscreen', id: Date.now() });
    }
  };

  // Keyboard controls listener (Space: play/pause, Arrows: volume/seek, F: fullscreen)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        skip(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        skip(10);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        adjustVolume(0.1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        adjustVolume(-0.1);
      } else if (e.key === 'f' || e.key === 'F' || e.code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
    };
  }, [isPlaying, volume, isFullscreen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Retain container onKeyDown as safety fallback
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'f', 'F'].includes(e.key)) {
      e.preventDefault();
    }
  };

  const togglePiP = async () => {
    const video = videoRef.current as any;
    if (!video) return;
    try {
      if (typeof video.webkitSetPresentationMode === 'function' && typeof video.webkitSupportsPresentationMode === 'function' && video.webkitSupportsPresentationMode('picture-in-picture')) {
        video.webkitSetPresentationMode(video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
        return;
      }
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture();
      }
    } catch (err) {
      console.error("Picture-in-picture failed:", err);
    }
  };

  const lastTapRef = useRef<{ time: number; x: number }>({ time: 0, x: 0 });
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const rect = e.currentTarget.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const isLeft = x < rect.width / 2;

      if (now - lastTapRef.current.time < 280) {
        if (isLeft) {
          skip(-10);
        } else {
          skip(10);
        }
      }
      lastTapRef.current = { time: now, x };
    }
  };

  useEffect(() => {
    const video = videoRef.current;
    const handleFsChange = () => {
      setIsFullscreen(isAnyFullscreen(video));
    };
    const handleIosBeginFs = () => setIsFullscreen(true);
    const handleIosEndFs = () => setIsFullscreen(false);
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    video?.addEventListener('webkitbeginfullscreen', handleIosBeginFs);
    video?.addEventListener('webkitendfullscreen', handleIosEndFs);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      video?.removeEventListener('webkitbeginfullscreen', handleIosBeginFs);
      video?.removeEventListener('webkitendfullscreen', handleIosEndFs);
    };
  }, []);

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || !duration || duration === Infinity) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = clickX / rect.width;
    video.currentTime = percentage * duration;
    setCurrentTime(video.currentTime);
    triggerControls();
  };

  const handleRefresh = () => {
    const video = videoRef.current;
    if (!video) return;
    setIsBuffering(true);
    const originalSrc = video.src;
    video.src = '';
    video.load();
    setTimeout(() => {
      if (videoRef.current) {
        videoRef.current.src = originalSrc || url;
        videoRef.current.load();
        videoRef.current.play().catch(() => {});
      }
    }, 150);
    triggerControls();
  };

  const handleQualitySelect = (levelId: number) => {
    if (levelId === -1) {
      if (hlsRef.current) {
        hlsRef.current.currentLevel = -1;
        hlsRef.current.loadLevel = -1;
      }
      setCurrentQuality(-1);
      setActiveLevelIndex(-1);
      setFeedback({
        type: 'quality',
        text: 'Quality: Auto (ABR)',
        id: Date.now()
      });
      setShowQualityMenu(false);
      triggerControls();
      return;
    }

    const selected = qualityLevels.find(q => q.id === levelId);
    const targetHeight = selected?.height;

    // If Hls.js has multiple levels loaded from the master playlist, switch directly via currentLevel
    if (hlsRef.current && hlsRef.current.levels && hlsRef.current.levels.length > 1) {
      let matchedHlsLevel = -1;
      if (targetHeight) {
        if (selected?.bitrate) {
          matchedHlsLevel = hlsRef.current.levels.findIndex((l: any) => l.height === targetHeight && Math.abs(l.bitrate - selected.bitrate) < 600000);
        }
        if (matchedHlsLevel === -1) {
          matchedHlsLevel = hlsRef.current.levels.findIndex((l: any) => l.height === targetHeight);
        }
      }
      if (matchedHlsLevel === -1 && levelId >= 0 && levelId < hlsRef.current.levels.length) {
        matchedHlsLevel = levelId;
      }
      if (matchedHlsLevel === -1) {
        matchedHlsLevel = 0;
      }

      hlsRef.current.currentLevel = matchedHlsLevel;
      hlsRef.current.loadLevel = matchedHlsLevel;
      setCurrentQuality(levelId);
      setActiveLevelIndex(matchedHlsLevel);
      const qName = selected?.name || (targetHeight ? `${targetHeight}p` : `Level ${matchedHlsLevel + 1}`);
      setFeedback({
        type: 'quality',
        text: `Quality: ${qName}`,
        id: Date.now()
      });
      setShowQualityMenu(false);
      triggerControls();
      return;
    }

    // Direct stream fallbacks for single-level stream URLs
    if (isFcStream) {
      let targetRes = '1080p';
      if (targetHeight) {
        if (targetHeight >= 1080) targetRes = '1080p';
        else if (targetHeight >= 720) targetRes = '720p';
        else if (targetHeight >= 540) targetRes = '540p';
        else if (targetHeight >= 480) targetRes = '480p';
        else if (targetHeight >= 360) targetRes = '360p';
        else targetRes = '240p';
      }

      const currentSrc = (hlsRef.current && hlsRef.current.url) || currentStreamUrlRef.current || url;
      const newStreamUrl = currentSrc
        .replace(/(1080p|720p|540p|480p|360p|240p)\.m3u8/g, `${targetRes}.m3u8`)
        .replace(/(1080p|720p|540p|480p|360p|240p)%2Em3u8/gi, `${targetRes}%2Em3u8`);

      currentStreamUrlRef.current = newStreamUrl;
      setCurrentQuality(levelId);
      setActiveLevelIndex(levelId);

      if (hlsRef.current) {
        try {
          hlsRef.current.loadSource(newStreamUrl);
          hlsRef.current.startLoad();
          videoRef.current?.play().catch(() => {});
        } catch {}
      } else if (videoRef.current) {
        videoRef.current.src = newStreamUrl;
        videoRef.current.load();
        videoRef.current.play().catch(() => {});
      }

      const qName = selected?.name || `${targetRes} HD`;
      setFeedback({
        type: 'quality',
        text: `Quality: ${qName}`,
        id: Date.now()
      });
      setShowQualityMenu(false);
      triggerControls();
      return;
    }

    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelId;
      hlsRef.current.loadLevel = levelId;
      setCurrentQuality(levelId);
      setShowQualityMenu(false);
      triggerControls();
    }
  };

  const handleAudioTrackSelect = (trackId: number) => {
    const trackObj = audioTracks.find(t => t.id === trackId);
    const label = trackObj ? formatAudioTrackLabel(trackObj.name || trackObj.lang || `Track ${trackId + 1}`) : `Track ${trackId + 1}`;

    if (hlsRef.current) {
      try {
        hlsRef.current.audioTrack = trackId;
      } catch {}
      try {
        (hlsRef.current as any).nextAudioTrack = trackId;
      } catch {}

      setCurrentAudioTrack(trackId);
      setShowAudioMenu(false);
      triggerControls();

      const video = videoRef.current;
      if (video && !video.paused) {
        try {
          const ct = video.currentTime;
          if (ct > 0.1) {
            video.currentTime = ct + 0.05;
          }
        } catch {}
      }

      setFeedback({
        type: 'volume',
        text: `Audio: ${label}`,
        id: Date.now()
      });
    } else if (videoRef.current) {
      const v = videoRef.current as any;
      if (v.audioTracks && v.audioTracks.length > 0) {
        for (let i = 0; i < v.audioTracks.length; i++) {
          v.audioTracks[i].enabled = (i === trackId);
        }
        setCurrentAudioTrack(trackId);
        setShowAudioMenu(false);
        triggerControls();

        setFeedback({
          type: 'volume',
          text: `Audio: ${label}`,
          id: Date.now()
        });
      }
    }
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let hlsInstance: any = null;
    let isCancelled = false;
    let blobUrlToRevoke = '';

    const initPlayer = async () => {
      setIsBuffering(true);
      setError(null);

      if (hlsRef.current) {
        try {
          hlsRef.current.stopLoad();
          hlsRef.current.detachMedia();
          hlsRef.current.destroy();
        } catch {}
        hlsRef.current = null;
      }

      if (!url) {
        setError("Stream URL is currently unavailable.");
        setIsBuffering(false);
        return;
      }

      if (isCancelled) return;
      await waitForBackendCheck(1800);
      if (isCancelled) return;

      const isIOS = isIOSDevice();
      const canNativeHls = Boolean(video.canPlayType('application/vnd.apple.mpegurl'));

      const isFc = isFancodeChannel(channel) ||
                   (channel?.group || '').toLowerCase() === 'fc' ||
                   (channel?.category || '').toLowerCase() === 'fc' ||
                   (channel?.source || '').toLowerCase() === 'fc' ||
                   Boolean(channel?.id && channel?.id.startsWith('fc-')) ||
                   Boolean(channel?.match_id) ||
                   (channel?.name || '').toLowerCase().includes('fancode') ||
                   url.includes('fancode.com') ||
                   url.includes('flive');
      const isSonyLivStream = (channel?.id && channel.id.startsWith('sonyliv-')) ||
                              (channel?.category || '').toLowerCase().includes('sony liv') ||
                              (channel?.group || '').toLowerCase().includes('sony liv') ||
                              (channel?.group || '').toLowerCase().includes('sonyliv') ||
                              url.includes('sliv-live-events') ||
                              url.toLowerCase().includes('slivcdn.com') ||
                              url.includes('sonydaimenew.akamaized.net') || (url || '').toLowerCase().includes('sonyeventsglobal.akamaized.net') ||
                              url.includes('sonyliv.m3u') ||
                              url.includes('sonyliv');
      const isHotstarStream = isHotstarChannel(channel) ||
                              (channel?.category || '').toLowerCase().includes('hotstar') ||
                              (channel?.group || '').toLowerCase().includes('hotstar') ||
                              url.toLowerCase().includes('hotstar.com') ||
                              url.toLowerCase().includes('hotstarext.com');
      const defaultRef = isFc ? 'https://www.fancode.com/' : (isHotstarStream ? (channel?.referer || 'https://www.hotstar.com/') : (isSonyLivStream ? (channel?.referer || 'https://www.sonyliv.com/') : (channel?.referer || '')));
      const defaultOrigin = isFc ? 'https://www.fancode.com' : (isHotstarStream ? (channel?.origin || 'https://www.hotstar.com') : (isSonyLivStream ? (channel?.origin || 'https://www.sonyliv.com') : (channel?.origin || '')));
      const liveJioCookie = typeof localStorage !== 'undefined' ? (localStorage.getItem('jio_live_cookie') || localStorage.getItem('jio_cookie') || '') : '';
      const effectiveCookie = resolveEffectiveStreamCookie(channel, url, liveJioCookie, isFc);
      const effectiveUa = isSonyLivStream ? (channel?.userAgent || '') : (channel?.userAgent || (isHotstarStream ? 'Virat' : ''));
      const effectiveRef = defaultRef;
      const effectiveOrigin = defaultOrigin;

      const attemptAutoPlay = () => {
        if (isCancelled) return;
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            video.muted = true;
            setIsMuted(true);
            video.play().catch(() => {});
          });
        }
      };

      const startNativeIosHls = () => {
        let initialNativeUrl = url;
        if (isFc) {
          const cleanFc = processFancodeUrl(channel?.url || channel?.stream_url || url);
          initialNativeUrl = cleanFc.match(/(1080p|720p|540p|480p|360p|240p)\.m3u8/)
            ? getApiUrl(`/api/fc-master?url=${encodeURIComponent(cleanFc)}`)
            : cleanFc;
        } else if (isSonyLivStream) {
          initialNativeUrl = (channel?.url || channel?.stream_url || url || '').trim();
        } else if (isHotstarStream && !url.startsWith('/')) {
          initialNativeUrl = processHotstarUrl(channel?.url || channel?.stream_url || url);
        }

        const isAlreadyExternalProxy =
          initialNativeUrl.includes('cineplyrios.pages.dev') ||
          initialNativeUrl.includes('stream-through-spark.lovable.app') ||
          initialNativeUrl.includes('cinearena.fun/proxy/universal.php') ||
          initialNativeUrl.includes('vk10.lovable.app') ||
          initialNativeUrl.includes('/api/public/proxy') ||
          initialNativeUrl.includes('yashlivetv.fun') ||
          initialNativeUrl.includes('m3u8-player-ashen.vercel.app') ||
          initialNativeUrl.includes('premiumplugxproxy.lovable.app');

        const needsProxyImmediately =
          !isStaticNoBackend() &&
          !isFc &&
          !initialNativeUrl.startsWith('/api/') &&
          !isAlreadyExternalProxy &&
          (
            isSonyLivStream ||
            (typeof window !== 'undefined' && window.location.protocol === 'https:' && initialNativeUrl.toLowerCase().startsWith('http://')) ||
            Boolean(effectiveCookie || effectiveRef || effectiveUa || effectiveOrigin)
          );

        const nativeFallbackTarget = isHotstarStream ? unwrapHotstarProxyUrl(initialNativeUrl) : initialNativeUrl;
        const proxyFallbackUrl = isStaticNoBackend()
          ? initialNativeUrl
          : getApiUrl(maskStreamUrl(nativeFallbackTarget, {
              cookie: effectiveCookie,
              referer: effectiveRef,
              userAgent: effectiveUa,
              origin: effectiveOrigin
            }));

        let triedProxy = needsProxyImmediately;
        const startSrc = needsProxyImmediately ? proxyFallbackUrl : initialNativeUrl;
        video.removeAttribute('crossorigin');
        video.src = startSrc;
        video.load();

        const handleNativeSuccess = () => {
          if (isCancelled) return;
          setIsBuffering(false);
        };

        video.addEventListener('loadedmetadata', handleNativeSuccess);
        video.addEventListener('canplay', handleNativeSuccess);
        video.addEventListener('playing', handleNativeSuccess);
        attemptAutoPlay();

        const handleNativeError = () => {
          if (isCancelled) return;
          if (!triedProxy && proxyFallbackUrl && video.src !== proxyFallbackUrl) {
            triedProxy = true;
            video.src = proxyFallbackUrl;
            video.load();
            attemptAutoPlay();
            return;
          }
          if (isFc) {
            const cleanFcUrl = processFancodeUrl(url);
            if (video.src !== cleanFcUrl) {
              video.src = cleanFcUrl;
              video.load();
              attemptAutoPlay();
              return;
            }
          }
          setError("Playback failed. This stream may be geo-restricted or temporarily offline.");
          setIsBuffering(false);
        };
        video.addEventListener('error', handleNativeError);
      };

      // 1. On iOS devices, prefer native AVPlayer hardware HLS first (avoids ManagedMediaSource overhead and blob: manifest failures)
      if (isIOS && canNativeHls) {
        startNativeIosHls();
        return;
      }

      // 2. Prefer HLS.js if MSE is supported
      if (Hls && Hls.isSupported()) {
        try {
          video.pause();
          video.removeAttribute('src');
          video.srcObject = null;
        } catch {}

        const hls = new Hls({
          maxBufferLength: 10,
          maxMaxBufferLength: 24,
          maxBufferHole: 0.5,
          liveSyncDurationCount: 2,
          abrEwmaDefaultEstimate: 2500000,
          enableWorker: !isIOS,
          lowLatencyMode: true,
          startFragPrefetch: true,
          backBufferLength: 10,
          manifestLoadingTimeOut: 4500,
          manifestLoadingMaxRetry: 3,
          levelLoadingTimeOut: 4500,
          levelLoadingMaxRetry: 3,
          fragLoadingTimeOut: 7000,
          fragLoadingMaxRetry: 4,
          xhrSetup: (xhr) => {
            xhr.withCredentials = false;
          }
        });
        hlsInstance = hls;
        hlsRef.current = hls;

        let initialLoadUrl = url;
        let cleanTarget = '';
        if (isFc) {
          const rawClean = channel?.url || channel?.stream_url || url;
          cleanTarget = processFancodeUrl(rawClean);
          currentStreamUrlRef.current = cleanTarget;
          if (cleanTarget.match(/(1080p|720p|540p|480p|360p|240p)\.m3u8/)) {
            if (isIOS) {
              initialLoadUrl = getApiUrl(`/api/fc-master?url=${encodeURIComponent(cleanTarget)}`);
            } else {
              try {
                const masterM3u8 = createFancodeMasterPlaylist(cleanTarget);
                const blob = new Blob([masterM3u8], { type: 'application/vnd.apple.mpegurl' });
                initialLoadUrl = URL.createObjectURL(blob);
                blobUrlToRevoke = initialLoadUrl;
              } catch {
                initialLoadUrl = getApiUrl(`/api/fc-master?url=${encodeURIComponent(cleanTarget)}`);
              }
            }
          } else {
            initialLoadUrl = cleanTarget;
          }
          initialLoadUrlRef.current = initialLoadUrl;
        } else if (isSonyLivStream) {
          const directSonyUrl = (channel?.url || channel?.stream_url || url || '').trim();
          currentStreamUrlRef.current = directSonyUrl;
          initialLoadUrl = (!isStaticNoBackend() && !directSonyUrl.startsWith('/api/'))
            ? getApiUrl(maskStreamUrl(directSonyUrl, {
                cookie: effectiveCookie,
                referer: effectiveRef || 'https://www.sonyliv.com/',
                userAgent: effectiveUa,
                origin: effectiveOrigin || 'https://www.sonyliv.com'
              }))
            : directSonyUrl;
          initialLoadUrlRef.current = initialLoadUrl;
        } else if (isHotstarStream && !url.startsWith('/')) {
          initialLoadUrl = processHotstarUrl(channel?.url || channel?.stream_url || url);
        } else if (!url.startsWith('/api/live/') && !url.startsWith('/api/fancode-master') && !url.startsWith('/api/play/') && !url.includes('yashlivetv.fun') && !url.includes('m3u8-player-ashen.vercel.app') && !url.includes('premiumplugxproxy.lovable.app') && !url.includes('vk10.lovable.app') && !url.includes('/api/public/proxy') && !url.includes('cinearena.fun/proxy/universal.php') && !url.includes('cineplyrios.pages.dev') && !url.includes('stream-through-spark.lovable.app')) {
          const uaLowerCheck = String(effectiveUa || '').trim().toLowerCase();
          const hasNonBrowserUa = Boolean(uaLowerCheck && !uaLowerCheck.startsWith('mozilla/'));
          const hasCustomProxyHeaders = Boolean(effectiveCookie || effectiveRef || effectiveOrigin || hasNonBrowserUa);
          const tryDirectHttpsFirst = isStaticNoBackend() || (url.toLowerCase().startsWith('https://') && !hasCustomProxyHeaders);
          if (tryDirectHttpsFirst) {
            initialLoadUrl = url;
          } else {
            initialLoadUrl = getApiUrl(maskStreamUrl(url, {
              cookie: effectiveCookie,
              referer: effectiveRef,
              userAgent: effectiveUa,
              origin: effectiveOrigin
            }));
          }
        }

        let networkRetryCount = 0;

        hls.loadSource(initialLoadUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, (_event: any, _data: any) => {
          if (isCancelled) return;
          const levels = hls.levels.map((level: any, index: number) => {
            const h = level.height;
            const presetMatch = isFc
              ? FANCODE_QUALITY_PRESETS.find(p => p.height === h)
              : undefined;
            return {
              id: index,
              height: h,
              name: presetMatch ? presetMatch.name : (level.name || (h ? `${h}p` : `Level ${index + 1}`)),
              bitrate: level.bitrate
            };
          });
          const sortedLevels = [...levels].sort((a: any, b: any) => (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0));
          if (sortedLevels.length > 1) {
            setQualityLevels(sortedLevels);
          } else if (isFc) {
            setQualityLevels(FANCODE_QUALITY_PRESETS);
          } else {
            setQualityLevels(sortedLevels);
          }
          setCurrentQuality(hls.currentLevel);

          if (hls.audioTracks && hls.audioTracks.length > 0) {
            const tracks = hls.audioTracks.map((t: any, idx: number) => ({
              id: idx,
              name: t.name || t.lang || `Track ${idx + 1}`,
              lang: t.lang || ''
            }));
            setAudioTracks(tracks);
            setCurrentAudioTrack(hls.audioTrack);
          }

          setIsBuffering(false);
          attemptAutoPlay();
        });

        hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_event: any, data: any) => {
          if (isCancelled) return;
          setCurrentAudioTrack(data.id);
        });

        hls.on(Hls.Events.LEVEL_SWITCHED, (_event: any, data: any) => {
          if (isCancelled) return;
          setActiveLevelIndex(prev => (prev === data.level ? prev : data.level));
        });

        hls.on(Hls.Events.ERROR, (_event: any, data: any) => {
          if (isCancelled) return;
          if (data.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                if (
                  data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR &&
                  (!data.response || (data.response.code >= 200 && data.response.code < 300)) &&
                  !String(data.response?.data || '').trimStart().startsWith('<') &&
                  onFallbackToMpegTs
                ) {
                  console.warn("Non-HLS manifest detected in HlsNativePlayer, switching to MpegTsPlayer...");
                  try { hls.destroy(); } catch {}
                  onFallbackToMpegTs();
                  return;
                }
                networkRetryCount++;
                console.log(`Fatal network error in HLS (attempt ${networkRetryCount}), recovering...`, data);
                
                let rawStream = url;
                if (url.includes('url=')) {
                  const m = url.match(/url=([^&]+)/);
                  if (m) {
                    try { rawStream = decodeURIComponent(m[1]); } catch {}
                  }
                }
                while (rawStream.startsWith('https://yashlivetv.fun/sony.php?url=') || rawStream.startsWith('https://yashlivetv.fun/fancode.php?url=')) {
                  rawStream = rawStream.replace('https://yashlivetv.fun/sony.php?url=', '').replace('https://yashlivetv.fun/fancode.php?url=', '');
                }
                const altSubdomainUrl = isSonyLivStream ? null : getAlternateSubdomain1Url(rawStream);
                const targetStreamToUse = isSonyLivStream
                  ? (channel?.url || channel?.stream_url || url).trim()
                  : (altSubdomainUrl || rawStream);

                if (isFc || isSonyLivStream) {
                  if (networkRetryCount === 1) {
                    if (isFc) {
                      if (!isStaticNoBackend() && initialLoadUrl.startsWith('blob:') && cleanTarget) {
                        const fcMasterFallback = getApiUrl(`/api/fc-master?url=${encodeURIComponent(cleanTarget)}`);
                        initialLoadUrl = fcMasterFallback;
                        hls.loadSource(fcMasterFallback);
                        hls.startLoad();
                        return;
                      }
                      if (!isStaticNoBackend() && initialLoadUrl.includes('/api/fc-master') && cleanTarget) {
                        const fcProxyFallback = getApiUrl(`/api/fancode-proxy?url=${encodeURIComponent(cleanTarget)}`);
                        initialLoadUrl = fcProxyFallback;
                        hls.loadSource(fcProxyFallback);
                        hls.startLoad();
                        return;
                      }
                      const fallback = currentStreamUrlRef.current || cleanTarget;
                      if (fallback && initialLoadUrl !== fallback) {
                        initialLoadUrl = fallback;
                        hls.loadSource(fallback);
                        hls.startLoad();
                        return;
                      }
                    } else if (!isStaticNoBackend() && !initialLoadUrl.includes('/api/live/')) {
                      const slivProxyFallback = getApiUrl(maskStreamUrl(targetStreamToUse, {
                        cookie: effectiveCookie,
                        referer: effectiveRef || 'https://www.sonyliv.com/',
                        userAgent: effectiveUa,
                        origin: effectiveOrigin || 'https://www.sonyliv.com'
                      }));
                      initialLoadUrl = slivProxyFallback;
                      hls.loadSource(slivProxyFallback);
                      hls.startLoad();
                      return;
                    }
                    try {
                      hls.destroy();
                    } catch {}
                    video.removeAttribute('crossorigin');
                    video.src = targetStreamToUse;
                    video.load();
                    attemptAutoPlay();
                    return;
                  } else {
                    setError("Playback buffering. If stream remains stalled, click 'Open in External Player' or switch quality.");
                    setIsBuffering(false);
                  }
                } else if (networkRetryCount === 1) {
                  const fallbackTarget = isStaticNoBackend()
                    ? targetStreamToUse
                    : isHotstarStream
                    ? ((url.includes('cineplyrios.pages.dev') || url.includes('stream-through-spark.lovable.app') || url.includes('cinearena.fun/proxy/universal.php') || url.includes('vk10.lovable.app') || url.includes('/api/public/proxy'))
                        ? getApiUrl(maskStreamUrl(unwrapHotstarProxyUrl(url), {
                            cookie: effectiveCookie,
                            referer: effectiveRef,
                            userAgent: effectiveUa,
                            origin: effectiveOrigin
                          }))
                        : initialLoadUrl)
                    : (!initialLoadUrl.includes('/api/stream-proxy') && !initialLoadUrl.includes('/api/live/')
                        ? getApiUrl(maskStreamUrl(targetStreamToUse, {
                            cookie: effectiveCookie,
                            referer: effectiveRef,
                            userAgent: effectiveUa,
                            origin: effectiveOrigin
                          }))
                        : targetStreamToUse);
                  hls.loadSource(fallbackTarget);
                  hls.startLoad();
                } else {
                  setError("Playback failed. The live stream is temporarily buffering or unavailable.");
                  setIsBuffering(false);
                }
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                console.log("Fatal media error in HLS, recovering media error...");
                hls.recoverMediaError();
                break;
              default:
                if (canNativeHls) {
                  try { hls.destroy(); } catch {}
                  startNativeIosHls();
                  return;
                }
                setError("Playback failed. This stream may require a VPN or CORS bypass extension.");
                setIsBuffering(false);
                break;
            }
          }
        });
      } else if (canNativeHls) {
        startNativeIosHls();
      } else {
        setError("HLS playback is not supported on this browser.");
        setIsBuffering(false);
      }
    };

    initPlayer();

    return () => {
      isCancelled = true;
      if (blobUrlToRevoke) {
        try {
          URL.revokeObjectURL(blobUrlToRevoke);
        } catch {}
      }
      if (hlsInstance) {
        try {
          hlsInstance.stopLoad();
          hlsInstance.detachMedia();
          hlsInstance.destroy();
        } catch {}
      }
      hlsRef.current = null;
      if (video) {
        try {
          video.pause();
          video.removeAttribute('src');
          video.srcObject = null;
          video.load();
        } catch {}
      }
    };
  }, [url]);

  // Clear flash feedback icon after a delay
  useEffect(() => {
    if (feedback) {
      const t = setTimeout(() => setFeedback(null), 700);
      return () => clearTimeout(t);
    }
  }, [feedback]);

  // Read buffers for seek-bar visualization
  const getBufferedPercent = () => {
    if (!videoRef.current || !duration || duration === Infinity) return 0;
    const b = videoRef.current.buffered;
    if (b.length === 0) return 0;
    for (let i = 0; i < b.length; i++) {
      if (currentTime >= b.start(i) && currentTime <= b.end(i)) {
        return (b.end(i) / duration) * 100;
      }
    }
    return (b.end(0) / duration) * 100;
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs) || !isFinite(secs)) return '00:00';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    }
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const isLive = !duration || duration === Infinity;

  return (
    <div 
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onKeyDown={handleKeyDown}
      onTouchStart={handleTouchStart}
      tabIndex={0}
      className="relative w-full h-full bg-black flex items-center justify-center group overflow-hidden select-none focus:outline-none focus:ring-1 focus:ring-red-500/20"
    >
      {error ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950 p-6 text-center z-20">
          <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl max-w-md">
            <p className="text-sm font-semibold text-red-400">{error}</p>
            <p className="text-xs text-zinc-500 mt-2">
              Please check your network connection or stream availability.
            </p>
          </div>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            className={`w-full h-full cursor-pointer transition-all duration-300 ${
              aspectMode === 'stretch' ? 'object-fill' : aspectMode === 'cover' ? 'object-cover' : 'object-contain'
            }`}
            autoPlay
            playsInline
            {...({ 'webkit-playsinline': 'true', 'x-webkit-airplay': 'allow' } as any)}
            onClick={() => {
              if (isIOSDevice() && !showControls) {
                triggerControls();
              } else {
                togglePlay();
              }
            }}
            onDoubleClick={toggleFullscreen}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onVolumeChange={() => {
              if (videoRef.current) setIsMuted(videoRef.current.muted || videoRef.current.volume === 0);
            }}
            onTimeUpdate={() => {
              if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
            }}
            onDurationChange={() => {
              if (videoRef.current) setDuration(videoRef.current.duration);
            }}
            onWaiting={() => setIsBuffering(true)}
            onPlaying={() => setIsBuffering(false)}
            onCanPlay={() => setIsBuffering(false)}
            onSeeked={() => setIsBuffering(false)}
          />

          {/* Tap to Unmute pill when mobile/iOS browser enforced muted autoplay */}
          {isMuted && isPlaying && !isBuffering && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const v = videoRef.current;
                if (v) {
                  v.muted = false;
                  if (v.volume === 0) v.volume = 1;
                  setIsMuted(false);
                  setVolume(v.volume);
                }
              }}
              className="absolute top-4 right-4 z-30 flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-red-600/95 hover:bg-red-500 text-white text-xs font-bold shadow-xl border border-white/20 cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Tap to Unmute</span>
            </button>
          )}

          {/* Buffering Spinner */}
          {isBuffering && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[1px] z-10 pointer-events-none">
              <div className="flex flex-col items-center gap-2">
                <Loader2 className="w-10 h-10 text-red-500 animate-spin" />
                <span className="text-[10px] text-red-400 font-bold uppercase tracking-widest">Buffering...</span>
              </div>
            </div>
          )}

          {/* Double Click / Shortcut Action feedback indicator HUD */}
          {feedback && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
              <div className="px-5 py-3.5 rounded-2xl bg-black/85 backdrop-blur-md border border-white/20 flex items-center gap-3 text-white shadow-2xl animate-fade-in">
                {feedback.type === 'play' && <Play className="w-7 h-7 fill-white ml-0.5" />}
                {feedback.type === 'pause' && <Pause className="w-7 h-7 fill-white" />}
                {feedback.type === 'forward' && <RotateCw className="w-7 h-7 text-red-400" />}
                {feedback.type === 'rewind' && <RotateCcw className="w-7 h-7 text-red-400" />}
                {feedback.type === 'volume' && <Volume2 className="w-7 h-7 text-emerald-400" />}
                {feedback.type === 'mute' && <VolumeX className="w-7 h-7 text-red-400" />}
                {feedback.type === 'fullscreen' && <Maximize className="w-7 h-7 text-sky-400" />}
                {feedback.type === 'quality' && <Settings className="w-7 h-7 text-red-400 animate-spin" />}
                {feedback.text && (
                  <span className="text-sm font-bold tracking-wide font-mono">
                    {feedback.text}
                  </span>
                )}
              </div>
            </div>
          )}



          {/* BOTTOM CONTROLLER BAR OVERLAY */}
          <div 
            className={`absolute bottom-0 left-0 right-0 p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pl-[calc(env(safe-area-inset-left)+16px)] pr-[calc(env(safe-area-inset-right)+16px)] bg-gradient-to-t from-black/95 via-black/60 to-transparent flex flex-col gap-3 transition-opacity duration-300 z-10
              ${showControls ? 'opacity-100' : 'opacity-0'}
            `}
          >
            {/* Timeline Seek Bar */}
            <div className="w-full">
              {isLive ? (
                <div className="h-1.5 w-full bg-zinc-800 rounded-full relative overflow-hidden">
                  <div className="absolute inset-0 bg-red-600 w-full h-full" />
                </div>
              ) : (
                <div 
                  onClick={handleSeek}
                  className="h-1.5 w-full bg-zinc-700/40 hover:bg-zinc-700/60 rounded-full cursor-pointer relative group/timeline hover:h-2.5 transition-all duration-150"
                >
                  {/* Buffered progress */}
                  <div 
                    className="absolute top-0 left-0 h-full bg-zinc-600/40 rounded-full"
                    style={{ width: `${getBufferedPercent()}%` }}
                  />
                  {/* Playback progress */}
                  <div 
                    className="absolute top-0 left-0 h-full bg-red-600 rounded-full"
                    style={{ width: `${(currentTime / duration) * 100}%` }}
                  />
                  {/* Sliding Thumb dot */}
                  <div 
                    className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 bg-white border-2 border-red-600 rounded-full scale-0 group-hover/timeline:scale-100 transition-transform duration-150 shadow shadow-black"
                    style={{ left: `calc(${(currentTime / duration) * 100}% - 7px)` }}
                  />
                </div>
              )}
            </div>

            {/* Buttons & Indicators Row */}
            <div className="flex items-center justify-between">
              {/* Left Controls */}
              <div className="flex items-center gap-3">
                {/* Play/Pause */}
                <button 
                  onClick={togglePlay}
                  className="text-white hover:text-red-500 transition-colors duration-150 cursor-pointer active:scale-90"
                  title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 fill-current" />
                  ) : (
                    <Play className="w-5 h-5 fill-current" />
                  )}
                </button>

                {/* Volume Section - Always Expanded */}
                <div className="flex items-center gap-1.5 ml-1.5">
                  <button 
                    onClick={toggleMute}
                    className="text-white hover:text-red-500 transition-colors duration-150 cursor-pointer"
                    title={isMuted ? 'Unmute' : 'Mute'}
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>

                  <input 
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={isMuted ? 0 : volume}
                    onChange={handleVolumeChange}
                    className="w-16 sm:w-24 transition-all duration-200 h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-red-600 hover:h-1.5"
                  />
                </div>
              </div>

              {/* Right Controls */}
              <div className="flex items-center gap-3">
                {/* Aspect Ratio Button */}
                <div ref={aspectMenuRef} className="relative">
                  <button
                    onClick={() => {
                      setShowAspectMenu(!showAspectMenu);
                      setShowQualityMenu(false);
                    }}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded transition-all duration-150 border cursor-pointer active:scale-95
                      ${showAspectMenu 
                        ? 'bg-red-600 border-red-500 text-white font-bold shadow-md shadow-red-900/30' 
                        : 'bg-zinc-900/80 border-zinc-700/50 text-zinc-300 hover:text-white hover:border-zinc-500'
                      }
                    `}
                    title="Aspect Ratio"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span className="font-mono text-[10px] uppercase">
                      {aspectMode === 'fit' ? 'Fit' : aspectMode === 'stretch' ? 'Stretch' : 'Full'}
                    </span>
                  </button>

                  {/* Aspect Menu Dropdown */}
                  {showAspectMenu && (
                    <div className="absolute bottom-full right-0 mb-2 w-36 bg-zinc-950/95 border border-zinc-800/80 rounded-xl py-1.5 shadow-2xl shadow-black backdrop-blur-md flex flex-col z-30">
                      <div className="px-3 py-1 text-[9px] font-bold text-zinc-500 uppercase tracking-widest border-b border-zinc-900/80 mb-1">
                        Screen Fit
                      </div>
                      
                      <button
                        onClick={() => {
                          setAspectMode('fit');
                          setShowAspectMenu(false);
                        }}
                        className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100
                          ${aspectMode === 'fit' 
                            ? 'bg-red-600/10 text-red-400 font-semibold' 
                            : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                          }
                        `}
                      >
                        <span>Fit (Default)</span>
                        {aspectMode === 'fit' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                        )}
                      </button>

                      <button
                        onClick={() => {
                          setAspectMode('stretch');
                          setShowAspectMenu(false);
                        }}
                        className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100
                          ${aspectMode === 'stretch' 
                            ? 'bg-red-600/10 text-red-400 font-semibold' 
                            : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                          }
                        `}
                      >
                        <span>Stretch</span>
                        {aspectMode === 'stretch' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                        )}
                      </button>

                      <button
                        onClick={() => {
                          setAspectMode('cover');
                          setShowAspectMenu(false);
                        }}
                        className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100
                          ${aspectMode === 'cover' 
                            ? 'bg-red-600/10 text-red-400 font-semibold' 
                            : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                          }
                        `}
                      >
                        <span>Full Screen</span>
                        {aspectMode === 'cover' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Audio Track Selector (Multi-Audio Support) */}
                {audioTracks.length > 1 && (
                  <div ref={audioMenuRef} className="relative">
                    <button
                      onClick={() => {
                        setShowAudioMenu(!showAudioMenu);
                        setShowQualityMenu(false);
                        setShowAspectMenu(false);
                      }}
                      className={`flex items-center gap-1 px-2 py-1 rounded transition-all duration-150 border cursor-pointer active:scale-95
                        ${showAudioMenu 
                          ? 'bg-red-600 border-red-500 text-white font-bold shadow-md shadow-red-900/30' 
                          : 'bg-zinc-900/80 border-zinc-700/50 text-zinc-300 hover:text-white hover:border-zinc-500'
                        }
                      `}
                      title="Audio Track"
                    >
                      <Languages className="w-3.5 h-3.5" />
                      <span className="font-mono text-[10px] uppercase">
                        {(() => {
                          const activeTrack = audioTracks.find(t => t.id === currentAudioTrack) || audioTracks[0];
                          if (!activeTrack) return 'AUD';
                          const code = activeTrack.lang || activeTrack.name || '';
                          const label = formatAudioTrackLabel(code);
                          return label.length <= 4 ? label.toUpperCase() : label.substring(0, 3).toUpperCase();
                        })()}
                      </span>
                    </button>

                    {/* Audio Dropdown Menu */}
                    {showAudioMenu && (
                      <div className="absolute bottom-full right-0 mb-2 w-44 bg-zinc-950/95 border border-zinc-800/80 rounded-xl py-1.5 shadow-2xl shadow-black backdrop-blur-md flex flex-col z-30">
                        <div className="px-3 py-1 text-[9px] font-bold text-zinc-500 uppercase tracking-widest border-b border-zinc-900/80 mb-1">
                          Audio Language
                        </div>
                        {audioTracks.map((track) => (
                          <button
                            key={track.id}
                            onClick={() => handleAudioTrackSelect(track.id)}
                            className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100
                              ${currentAudioTrack === track.id 
                                ? 'bg-red-600/10 text-red-400 font-semibold' 
                                : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                              }
                            `}
                          >
                            <span className="capitalize">{formatAudioTrackLabel(track.name || track.lang || `Track ${track.id + 1}`)}</span>
                            {currentAudioTrack === track.id && (
                              <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Quality Option Button */}
                <div ref={qualityMenuRef} className="relative">
                  <button
                    onClick={() => {
                      setShowQualityMenu(!showQualityMenu);
                      setShowAspectMenu(false);
                      setShowAudioMenu(false);
                    }}
                    className={`flex items-center gap-1 px-2 py-1 rounded transition-all duration-150 border cursor-pointer active:scale-95
                      ${showQualityMenu 
                        ? 'bg-red-600 border-red-500 text-white font-bold shadow-md shadow-red-900/30' 
                        : 'bg-zinc-900/80 border-zinc-700/50 text-zinc-300 hover:text-white hover:border-zinc-500'
                      }
                    `}
                    title="Video Quality"
                  >
                    <Settings className={`w-3.5 h-3.5 ${showQualityMenu ? 'animate-spin' : ''}`} />
                    <span className="font-mono text-[10px]">
                      {(() => {
                        if (currentQuality === -1) {
                          if (activeLevelIndex !== -1) {
                            const activeLvl = qualityLevels.find(q => q.id === activeLevelIndex || q.height === hlsRef.current?.levels?.[activeLevelIndex]?.height);
                            if (activeLvl) {
                              return `${activeLvl.height}p (Auto)`;
                            }
                          }
                          return 'Auto';
                        }
                        const cur = qualityLevels.find(q => q.id === currentQuality);
                        return cur ? (cur.height ? `${cur.height}p` : cur.name) : 'Auto';
                      })()}
                    </span>
                  </button>

                  {/* Quality Dropdown Menu */}
                  {showQualityMenu && (
                    <div className="absolute bottom-full right-0 mb-2 w-48 bg-zinc-950/95 border border-zinc-800/80 rounded-xl py-1.5 shadow-2xl shadow-black backdrop-blur-md flex flex-col z-30">
                      <div className="px-3 py-1.5 text-[9px] font-bold text-zinc-500 uppercase tracking-widest border-b border-zinc-900/80 mb-1">
                        Video Quality
                      </div>
                      
                      {/* Auto Option */}
                      <button
                        onClick={() => handleQualitySelect(-1)}
                        className={`flex items-center justify-between px-3 py-2 text-xs text-left cursor-pointer transition-colors duration-100
                          ${currentQuality === -1 
                            ? 'bg-red-600/10 text-red-400 font-semibold' 
                            : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                          }
                        `}
                      >
                        <div className="flex items-center gap-1.5">
                          <span>Auto (Recommended)</span>
                          {currentQuality === -1 && activeLevelIndex !== -1 && (
                            <span className="text-[10px] text-zinc-400">
                              {(() => {
                                const activeLvl = qualityLevels.find(q => q.id === activeLevelIndex || q.height === hlsRef.current?.levels?.[activeLevelIndex]?.height);
                                return activeLvl ? `(${activeLvl.height}p)` : '';
                              })()}
                            </span>
                          )}
                        </div>
                        {currentQuality === -1 && (
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-sm shadow-red-500" />
                        )}
                      </button>

                      {/* Map through available levels */}
                      {qualityLevels.length > 0 ? (
                        qualityLevels.map((level) => {
                          const isSelected = currentQuality === level.id || (currentQuality !== -1 && qualityLevels.find(q => q.id === currentQuality)?.height === level.height);
                          return (
                            <button
                              key={level.id}
                              onClick={() => handleQualitySelect(level.id)}
                              className={`flex items-center justify-between px-3 py-2 text-xs text-left cursor-pointer transition-colors duration-100
                                ${isSelected 
                                  ? 'bg-red-600/10 text-red-400 font-semibold' 
                                  : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                                }
                              `}
                            >
                              <div className="flex items-center gap-2">
                                <span>{level.name || `${level.height}p`}</span>
                                {level.bitrate > 0 && (
                                  <span className="text-[9px] text-zinc-500">
                                    {Math.round(level.bitrate / 1000)}k
                                  </span>
                                )}
                              </div>
                              {isSelected && (
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-sm shadow-red-500" />
                              )}
                            </button>
                          );
                        })
                      ) : (
                        <div className="px-3 py-2 text-xs text-zinc-500 italic">
                          Adaptive Native Only
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Picture in Picture */}
                <button 
                  onClick={togglePiP}
                  className="text-white hover:text-red-500 transition-colors duration-150 cursor-pointer active:scale-90"
                  title="Picture in Picture"
                >
                  <Tv className="w-4 h-4" />
                </button>

                {/* Stream in Browser Tab */}
                <button 
                  onClick={() => {
                    const target = url || channel.stream_url || channel.url;
                    if (target) {
                      window.open(target, '_blank', 'noopener,noreferrer');
                    }
                  }}
                  className="text-white hover:text-red-500 transition-colors duration-150 cursor-pointer active:scale-90"
                  title="Stream in Browser Tab"
                >
                  <ExternalLink className="w-4 h-4" />
                </button>

                {/* Fullscreen */}
                <button 
                  onClick={toggleFullscreen}
                  className="text-white hover:text-red-500 transition-colors duration-150 cursor-pointer active:scale-90"
                  title="Fullscreen (F)"
                >
                  {isFullscreen ? (
                    <Minimize className="w-4 h-4" />
                  ) : (
                    <Maximize className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

interface RawAudioPlayerProps {
  channel: Channel;
  url: string;
  onNextChannel?: () => void;
  onPrevChannel?: () => void;
}

const RawAudioPlayer: React.FC<RawAudioPlayerProps> = ({ channel, url, onNextChannel, onPrevChannel }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Web Audio API refs for real audio spectrum analysis & 3-band EQ
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const lowFilterRef = useRef<BiquadFilterNode | null>(null);
  const midFilterRef = useRef<BiquadFilterNode | null>(null);
  const highFilterRef = useRef<BiquadFilterNode | null>(null);

  const barCount = 42;
  const smoothedBars = useRef<number[]>(new Array(42).fill(0.02));
  const peakHeightsRef = useRef<number[]>(new Array(42).fill(100));
  const peakVelocityRef = useRef<number[]>(new Array(42).fill(0));

  const animIntervalRef = useRef<any>(null);
  const animTimeoutRef = useRef<any>(null);

  // Audio state
  const [isPlaying, setIsPlaying] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(true);
  const [useProxyFallback, setUseProxyFallback] = useState(false);

  // Retro Cassette Deck state
  const [tapeCounter, setTapeCounter] = useState(0);
  const [tapeSpeed, setTapeSpeed] = useState<'normal' | 'fast' | 'rewind' | 'stop'>('stop');
  const tapeSpeedRef = useRef(tapeSpeed);
  tapeSpeedRef.current = tapeSpeed;

  // Sound Design & Audio FX State
  const [showSoundDesign, setShowSoundDesign] = useState<boolean>(false);
  const [eqPreset, setEqPreset] = useState<'bass' | 'rock' | 'vocal' | 'vintage' | 'spatial' | 'flat'>('bass');
  const [bassGain, setBassGain] = useState<number>(8); // -12dB to +15dB
  const [midGain, setMidGain] = useState<number>(2);  // -12dB to +12dB
  const [trebleGain, setTrebleGain] = useState<number>(5); // -12dB to +15dB

  const [isBassBoost, setIsBassBoost] = useState<boolean>(true);
  const [isVocalClarity, setIsVocalClarity] = useState<boolean>(false);
  const [isSpatial3D, setIsSpatial3D] = useState<boolean>(false);
  const [isTubeWarmth, setIsTubeWarmth] = useState<boolean>(false);

  const [vizStyle, setVizStyle] = useState<'skyline' | 'bars' | 'dual' | 'led'>('skyline');
  
  const [themeColor, setThemeColor] = useState<{ id: string; name: string; color: string; secondary: string; glow: string }>({
    id: 'red',
    name: 'Crimson Beat',
    color: '#ef4444',
    secondary: '#fca5a5',
    glow: 'rgba(239,68,68,0.5)'
  });

  const colorThemes = [
    { id: 'red', name: 'Crimson Beat', color: '#ef4444', secondary: '#fca5a5', glow: 'rgba(239,68,68,0.5)' },
    { id: 'amber', name: 'Vintage Tube', color: '#f59e0b', secondary: '#fde68a', glow: 'rgba(245,158,11,0.5)' },
    { id: 'emerald', name: 'Studio Matrix', color: '#10b981', secondary: '#a7f3d0', glow: 'rgba(16,185,129,0.5)' },
    { id: 'cyan', name: 'Cyber Hi-Fi', color: '#06b6d4', secondary: '#a5f3fc', glow: 'rgba(6,182,212,0.5)' },
    { id: 'violet', name: 'Neon Synth', color: '#a855f7', secondary: '#e9d5ff', glow: 'rgba(168,85,247,0.5)' },
  ];

  // Initialize Web Audio API Analyser & 3-Band Equalizer Filters
  // Skip MediaElementAudioSourceNode on iOS Safari/WebKit so cross-origin & background radio audio never gets muted by suspended AudioContext
  const setupAudioContext = () => {
    if (isIOSDevice()) return;
    const audio = audioRef.current;
    if (!audio) return;
    try {
      if (!audioCtxRef.current) {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) {
          const ctx = new AudioContextClass();
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128; // 64 frequency bins
          analyser.smoothingTimeConstant = 0.35; // Snappy, dynamic beat reactivity

          // Create 3-Band Equalizer Nodes
          const lowFilter = ctx.createBiquadFilter();
          lowFilter.type = 'lowshelf';
          lowFilter.frequency.value = 120; // Bass

          const midFilter = ctx.createBiquadFilter();
          midFilter.type = 'peaking';
          midFilter.frequency.value = 1000; // Midrange
          midFilter.Q.value = 1.0;

          const highFilter = ctx.createBiquadFilter();
          highFilter.type = 'highshelf';
          highFilter.frequency.value = 8000; // Treble

          if (!sourceNodeRef.current) {
            const source = ctx.createMediaElementSource(audio);
            source.connect(lowFilter);
            lowFilter.connect(midFilter);
            midFilter.connect(highFilter);
            highFilter.connect(analyser);
            analyser.connect(ctx.destination);
            sourceNodeRef.current = source;
          }

          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
          lowFilterRef.current = lowFilter;
          midFilterRef.current = midFilter;
          highFilterRef.current = highFilter;
        }
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume();
      }
    } catch (e) {
      console.warn("Web Audio API setup note:", e);
    }
  };

  // Sync EQ Biquad Filter gains with state
  useEffect(() => {
    if (lowFilterRef.current) {
      const totalBass = bassGain + (isBassBoost ? 6 : 0) + (isTubeWarmth ? 3 : 0);
      lowFilterRef.current.gain.value = Math.min(18, Math.max(-15, totalBass));
    }
    if (midFilterRef.current) {
      const totalMid = midGain + (isVocalClarity ? 5 : 0);
      midFilterRef.current.gain.value = Math.min(15, Math.max(-15, totalMid));
    }
    if (highFilterRef.current) {
      const totalTreble = trebleGain + (isSpatial3D ? 4 : 0);
      highFilterRef.current.gain.value = Math.min(18, Math.max(-15, totalTreble));
    }
  }, [bassGain, midGain, trebleGain, isBassBoost, isVocalClarity, isSpatial3D, isTubeWarmth]);

  // Apply Equalizer Presets
  const applyPreset = (presetKey: 'bass' | 'rock' | 'vocal' | 'vintage' | 'spatial' | 'flat') => {
    setEqPreset(presetKey);
    switch (presetKey) {
      case 'bass':
        setBassGain(10);
        setMidGain(1);
        setTrebleGain(4);
        setIsBassBoost(true);
        setIsVocalClarity(false);
        setIsTubeWarmth(false);
        break;
      case 'rock':
        setBassGain(6);
        setMidGain(2);
        setTrebleGain(8);
        setIsBassBoost(false);
        setIsVocalClarity(false);
        setIsTubeWarmth(false);
        break;
      case 'vocal':
        setBassGain(-3);
        setMidGain(8);
        setTrebleGain(5);
        setIsBassBoost(false);
        setIsVocalClarity(true);
        setIsTubeWarmth(false);
        break;
      case 'vintage':
        setBassGain(7);
        setMidGain(4);
        setTrebleGain(-2);
        setIsBassBoost(false);
        setIsVocalClarity(false);
        setIsTubeWarmth(true);
        break;
      case 'spatial':
        setBassGain(5);
        setMidGain(-1);
        setTrebleGain(7);
        setIsBassBoost(false);
        setIsVocalClarity(false);
        setIsSpatial3D(true);
        break;
      case 'flat':
      default:
        setBassGain(0);
        setMidGain(0);
        setTrebleGain(0);
        setIsBassBoost(false);
        setIsVocalClarity(false);
        setIsSpatial3D(false);
        setIsTubeWarmth(false);
        break;
    }
  };

  // Reset all Sound Design & DSP effects back to default normal sound
  const resetSoundDesign = () => {
    applyPreset('flat');
    setVizStyle('skyline');
    setThemeColor(colorThemes[0]);
  };

  // Reset tape counter and speed when channel changes
  useEffect(() => {
    setTapeCounter(0);
    setTapeSpeed('stop');
  }, [channel.id]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (animIntervalRef.current) clearInterval(animIntervalRef.current);
      if (animTimeoutRef.current) clearTimeout(animTimeoutRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Track mechanical tape counter and spindle speed based on play state
  useEffect(() => {
    let intervalId: any;
    const currentSpeed = tapeSpeedRef.current;
    if (isPlaying && !isBuffering && currentSpeed !== 'fast' && currentSpeed !== 'rewind') {
      setTapeSpeed(prev => (prev === 'normal' ? prev : 'normal'));
      intervalId = setInterval(() => {
        setTapeCounter(prev => (prev + 1) % 1000);
      }, 1000);
    } else if (!isPlaying || isBuffering) {
      if (currentSpeed === 'normal') {
        setTapeSpeed('stop');
      }
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [isPlaying, isBuffering]);

  const handleFastForward = () => {
    if (tapeSpeed === 'fast') {
      setTapeSpeed(isPlaying && !isBuffering ? 'normal' : 'stop');
    } else {
      setTapeSpeed('fast');
      const interval = setInterval(() => {
        setTapeCounter(prev => (prev + 3) % 1000);
      }, 50);
      setTimeout(() => {
        clearInterval(interval);
        setTapeSpeed(isPlaying && !isBuffering ? 'normal' : 'stop');
      }, 1500);
    }
  };

  const handleRewind = () => {
    if (tapeSpeed === 'rewind') {
      setTapeSpeed(isPlaying && !isBuffering ? 'normal' : 'stop');
    } else {
      setTapeSpeed('rewind');
      const interval = setInterval(() => {
        setTapeCounter(prev => (prev - 5 + 1000) % 1000);
      }, 50);
      setTimeout(() => {
        clearInterval(interval);
        setTapeCounter(0);
        setTapeSpeed(isPlaying && !isBuffering ? 'normal' : 'stop');
      }, 1500);
    }
  };

  const triggerRewindSwitch = () => {
    if (animIntervalRef.current) clearInterval(animIntervalRef.current);
    if (animTimeoutRef.current) clearTimeout(animTimeoutRef.current);

    if (onPrevChannel) {
      setTapeSpeed('rewind');
      animIntervalRef.current = setInterval(() => {
        setTapeCounter(prev => (prev - 15 + 1000) % 1000);
      }, 30);
      animTimeoutRef.current = setTimeout(() => {
        clearInterval(animIntervalRef.current);
        onPrevChannel();
      }, 350);
    } else {
      handleRewind();
    }
  };

  const triggerFastForwardSwitch = () => {
    if (animIntervalRef.current) clearInterval(animIntervalRef.current);
    if (animTimeoutRef.current) clearTimeout(animTimeoutRef.current);

    if (onNextChannel) {
      setTapeSpeed('fast');
      animIntervalRef.current = setInterval(() => {
        setTapeCounter(prev => (prev + 12) % 1000);
      }, 30);
      animTimeoutRef.current = setTimeout(() => {
        clearInterval(animIntervalRef.current);
        onNextChannel();
      }, 350);
    } else {
      handleFastForward();
    }
  };

  // Equalizer profile config based on active theme
  const profileConfig = { 
    color: themeColor.color, 
    secondary: themeColor.secondary, 
    speed: 1.1, 
    amplitude: 1.0, 
    glow: themeColor.glow 
  };

  // Proxy fallback stage state
  const [proxyStage, setProxyStage] = useState<number>(0);

  // Reset proxy fallback stage on channel changes
  useEffect(() => {
    setProxyStage(0);
  }, [channel.id, channel.url]);

  // Compute playable Url under the hood
  const finalPlayableUrl = React.useMemo(() => {
    if (!channel.url) return '';
    const urlLower = channel.url.toLowerCase();
    const groupLower = (channel.group || '').toLowerCase();
    const nameLower = (channel.name || '').toLowerCase();
    const idLower = (channel.id || '').toLowerCase();
    
    const isSouthRadios = urlLower.includes('southradios') || urlLower.includes('listenon.in') || idLower.includes('southradios');
    const isHttpsAudio = urlLower.startsWith('https://');

    if (proxyStage === 2 || (isStaticNoBackend() && isHttpsAudio)) {
      return channel.url;
    }

    if (channel.url.includes('/api/stream-proxy') || channel.url.includes('/.netlify/functions/')) {
      return channel.url;
    }

    const encoded = encodeURIComponent(channel.url);
    const cookieParam = channel.cookie ? `&cookie=${encodeURIComponent(channel.cookie)}` : '';

    if (proxyStage === 1) {
      return `/.netlify/functions/api/stream-proxy?url=${encoded}${cookieParam}`;
    }

    return getApiUrl(`/api/stream-proxy?url=${encoded}${cookieParam}`);
  }, [channel.url, channel.cookie, channel.group, channel.name, channel.id, useProxyFallback, proxyStage]);

  // Audio loading and autoplay when channel changes
  useEffect(() => {
    setIsBuffering(true);
    setError(null);
    setIsPlaying(true);
    
    const audio = audioRef.current;
    if (audio && finalPlayableUrl) {
      audio.pause();
      audio.src = finalPlayableUrl;
      audio.load();
      const playPromise = audio.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsBuffering(false);
            setupAudioContext();
          })
          .catch((err) => {
            if (err.name === 'AbortError') {
              return;
            }
            console.warn("Audio play blocked/failed:", err.message);
            setIsPlaying(false);
            setIsBuffering(false);
          });
      }
    }

    return () => {
      if (audio) {
        audio.pause();
      }
    };
  }, [finalPlayableUrl]);

  // Handle Play/Pause
  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      setIsBuffering(true);
      setupAudioContext();
      audio.play()
        .then(() => {
          setIsPlaying(true);
          setError(null);
          setupAudioContext();
        })
        .catch((err) => {
          console.error("Playback failed:", err);
          setError("Stream offline or failed. Try playing again.");
          setIsBuffering(false);
          setIsPlaying(false);
        });
    }
  };

  // Mute toggle
  const handleToggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const nextMuted = !isMuted;
    audio.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  // Volume slider
  const handleVolumeSlide = (e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const val = parseFloat(e.target.value);
    audio.volume = val;
    setVolume(val);
    if (val > 0 && isMuted) {
      audio.muted = false;
      setIsMuted(false);
    }
  };

  const adjustVolume = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const newVol = Math.max(0, Math.min(1, Math.round((audio.volume + delta) * 10) / 10));
    audio.volume = newVol;
    setVolume(newVol);
    if (newVol > 0) {
      audio.muted = false;
      setIsMuted(false);
    } else {
      audio.muted = true;
      setIsMuted(true);
    }
  };

  // Keyboard controls listener for RawAudioPlayer (Space: play/pause, Arrows: volume/seek, F: fullscreen)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        handleTogglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        triggerRewindSwitch();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        triggerFastForwardSwitch();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        adjustVolume(0.1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        adjustVolume(-0.1);
      } else if (e.key === 'f' || e.key === 'F' || e.code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.();
        } else {
          document.exitFullscreen?.();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
    };
  }, [isPlaying, isMuted, volume, onPrevChannel, onNextChannel]);

  // Dynamic High-Movement Frequency Audio Spectrum Visualizer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId: number;
    let phase = 0;

    const freqData = new Uint8Array(64);

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const width = canvas.width;
      const height = canvas.height;
      const midY = height / 2;

      const activeVolume = isMuted ? 0 : volume;
      const isFullyActive = isPlaying && !isBuffering && activeVolume > 0;

      // Try reading live Web Audio API analyser frequencies
      let hasRealAudio = false;
      let bassEnergy = 0;

      if (analyserRef.current && isFullyActive) {
        analyserRef.current.getByteFrequencyData(freqData);
        let sum = 0;
        let bassSum = 0;
        for (let k = 0; k < freqData.length; k++) {
          sum += freqData[k];
          if (k < 12) bassSum += freqData[k];
        }
        if (sum > 0) {
          hasRealAudio = true;
          bassEnergy = bassSum / (12 * 255); // 0 to 1
        }
      }

      // Draw subtle background glow
      ctx.save();
      const gradientBack = ctx.createLinearGradient(0, 0, width, 0);
      gradientBack.addColorStop(0, 'rgba(24, 24, 27, 0)');
      gradientBack.addColorStop(0.5, `${profileConfig.color}${hasRealAudio ? Math.min(255, Math.floor(20 + bassEnergy * 50)).toString(16).padStart(2, '0') : '18'}`);
      gradientBack.addColorStop(1, 'rgba(24, 24, 27, 0)');
      ctx.fillStyle = gradientBack;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();

      // Configure layout
      const barWidth = 5.2;
      const gap = 2.2;
      const totalWidth = barCount * barWidth + (barCount - 1) * gap;
      const startX = (width - totalWidth) / 2;

      // Setup gradient for bars
      const barGradient = ctx.createLinearGradient(startX, 0, startX + totalWidth, 0);
      barGradient.addColorStop(0, profileConfig.color);
      barGradient.addColorStop(0.5, profileConfig.secondary);
      barGradient.addColorStop(1, profileConfig.color);

      ctx.fillStyle = barGradient;

      // Set glow effect pulsed by music bass/beat
      if (isFullyActive) {
        ctx.shadowBlur = hasRealAudio ? 10 + bassEnergy * 24 : 14;
        ctx.shadowColor = profileConfig.color;
      } else {
        ctx.shadowBlur = 0;
      }

      // Ground baseline (street level for skyline or bars)
      const groundY = height - 6;
      const maxBuildingHeight = groundY - 6; // Max height for full dynamic swing

      // Draw glowing street/ground baseline for skyline and bars modes
      if (vizStyle !== 'dual') {
        ctx.save();
        ctx.fillStyle = profileConfig.color;
        ctx.shadowBlur = isFullyActive ? 14 : 4;
        ctx.shadowColor = profileConfig.color;
        ctx.fillRect(startX - 6, groundY, totalWidth + 12, 2);
        ctx.restore();
      } else {
        // Center axis line for dual reflection wave
        ctx.save();
        ctx.fillStyle = profileConfig.color;
        ctx.shadowBlur = isFullyActive ? 12 : 3;
        ctx.shadowColor = profileConfig.color;
        ctx.fillRect(startX - 6, midY - 1, totalWidth + 12, 2);
        ctx.restore();
      }

      for (let i = 0; i < barCount; i++) {
        let targetFactor = 0.02;

        if (isFullyActive) {
          if (hasRealAudio) {
            // Map 42 visualizer bars across frequency spectrum bins (sub-bass -> bass -> mids -> highs)
            const normI = i / (barCount - 1);
            const freqBinIndex = Math.min(63, Math.floor(Math.pow(normI, 1.15) * 63));
            
            const val1 = freqData[freqBinIndex] || 0;
            const val2 = freqData[Math.min(63, freqBinIndex + 1)] || 0;
            const val3 = freqData[Math.min(63, freqBinIndex + 2)] || 0;
            const avgVal = (val1 + val2 + val3) / 3;

            const rawVal = avgVal / 255; // 0 to 1

            const edgeDampening = Math.sin(normI * Math.PI);
            
            // Strong boost for low frequencies (sub-bass/bass) for dramatic up/down bouncing
            const bassMultiplier = i < 14 ? 2.25 : i < 26 ? 1.65 : 1.2;

            // Combine frequency amplitude with volume, edge curve, and bass boost
            targetFactor = Math.pow(rawVal, 0.58) * edgeDampening * bassMultiplier * (0.25 + activeVolume * 0.75) * 2.45;
            
            // Add global bass beat impulse boost across spectrum on heavy bass drops
            targetFactor += bassEnergy * 0.35 * edgeDampening;

            targetFactor = Math.max(0.02, Math.min(0.98, targetFactor));
          } else {
            // High-energy fallback beat-synced rhythm simulation with punchy up/down swings
            const t = phase * 3.2;
            const kickPulse = Math.pow(Math.abs(Math.sin(t * 3.4)), 4) * 0.62; // 132 BPM kick drum
            const bassBounce = i < 16 ? Math.pow(Math.abs(Math.sin(t * 2.6 + i * 0.12)), 2) * 0.45 : 0;
            
            const wave1 = Math.sin(i * 0.32 + t * 2.2) * 0.32;
            const wave2 = Math.cos(i * 0.22 - t * 4.1) * 0.28;
            const wave3 = Math.sin(i * 0.65 + t * 5.5) * (0.20 + kickPulse);
            
            targetFactor = 0.22 + wave1 + wave2 + wave3 + bassBounce + kickPulse;
            const edgeDampening = Math.sin((i / (barCount - 1)) * Math.PI);
            targetFactor = targetFactor * edgeDampening * (0.35 + activeVolume * 0.65) * 1.85;
            targetFactor = Math.max(0.02, Math.min(0.98, targetFactor));
          }
        } else if (isBuffering && isPlaying) {
          targetFactor = 0.12 + Math.sin(i * 0.35 + phase * 6.0) * 0.10;
        } else {
          targetFactor = 0.02;
        }

        // Fast attack (0.85) for instant upward jump, snappy decay (0.20) for dynamic downward bounce
        const prevFactor = smoothedBars.current[i] || 0.02;
        const lerpRate = targetFactor > prevFactor ? 0.85 : 0.20;
        const currentFactor = prevFactor + (targetFactor - prevFactor) * lerpRate;
        smoothedBars.current[i] = currentFactor;

        // Building / Bar height growing UPWARDS
        const barHeight = Math.max(2, maxBuildingHeight * currentFactor);
        const x = startX + i * (barWidth + gap);
        const topY = groundY - barHeight;

        // Floating peak hold calculation with gravity velocity decay
        let currentPeakY = peakHeightsRef.current[i];
        if (currentPeakY === undefined || currentPeakY > groundY) currentPeakY = groundY;

        if (topY < currentPeakY) {
          currentPeakY = topY; // Pushed up instantly by peak
          peakVelocityRef.current[i] = -1.5;
        } else {
          peakVelocityRef.current[i] = (peakVelocityRef.current[i] || 0) + 0.35; // Gravity acceleration
          currentPeakY = Math.min(groundY, currentPeakY + peakVelocityRef.current[i]);
        }
        peakHeightsRef.current[i] = currentPeakY;

        // Render based on selected Visualizer Style
        if (vizStyle === 'skyline') {
          // Skyscraper Skyline with Window Floor Blocks & Warning Lights
          const floorHeight = 2.8;
          const floorGap = 1.0;
          const floorBlock = floorHeight + floorGap;
          const numFloors = Math.floor(barHeight / floorBlock);

          for (let f = 0; f < numFloors; f++) {
            const floorY = groundY - (f + 1) * floorBlock;
            const floorRatio = f / Math.max(1, numFloors - 1);

            if (isFullyActive) {
              if (floorRatio > 0.88) {
                ctx.fillStyle = '#fef08a'; // Glowing penthouse suite
              } else if (floorRatio > 0.5) {
                ctx.fillStyle = profileConfig.secondary;
              } else {
                ctx.fillStyle = profileConfig.color;
              }
            } else {
              ctx.fillStyle = 'rgba(127, 29, 29, 0.3)';
            }

            ctx.fillRect(x, floorY, barWidth, floorHeight);
          }

          // Rooftop Antenna & Warning Light
          if (isFullyActive && barHeight > 18) {
            ctx.fillStyle = '#e2e8f0';
            ctx.fillRect(x + barWidth / 2 - 0.5, topY - 6, 1, 6);

            const isBeaconLit = Math.sin(phase * 9 + i * 2) > -0.1;
            ctx.fillStyle = isBeaconLit ? '#ffffff' : profileConfig.color;
            ctx.fillRect(x + barWidth / 2 - 1, topY - 7, 2, 2);
          }

          // Floating Rooftop Peak Cap
          if (isFullyActive && currentPeakY < groundY - 4) {
            ctx.save();
            ctx.fillStyle = '#ffffff';
            ctx.shadowBlur = 8;
            ctx.shadowColor = profileConfig.color;
            ctx.fillRect(x, currentPeakY - 2, barWidth, 2);
            ctx.restore();
          }

        } else if (vizStyle === 'bars') {
          // Neon Frequency Bars with rounded tops & peak caps
          ctx.save();
          ctx.fillStyle = barGradient;
          ctx.fillRect(x, topY, barWidth, barHeight);

          // Glowing top edge
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x, topY, barWidth, 1.5);

          // Bouncing Floating Peak Cap Dot
          if (isFullyActive && currentPeakY < groundY - 4) {
            ctx.fillStyle = '#ffffff';
            ctx.shadowBlur = 10;
            ctx.shadowColor = profileConfig.color;
            ctx.fillRect(x, currentPeakY - 3, barWidth, 2.5);
          }
          ctx.restore();

        } else if (vizStyle === 'dual') {
          // Dual Reflection Wave (Mirrored Spectrum Expanding Up & Down)
          const halfH = Math.max(1, (barHeight / 2) * 1.1);
          const topDualY = midY - halfH;

          ctx.save();
          ctx.fillStyle = barGradient;
          ctx.fillRect(x, topDualY, barWidth, halfH * 2);

          // Bright center axis highlight
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x, midY - 0.5, barWidth, 1);

          // Floating peak caps on top and bottom
          if (isFullyActive) {
            ctx.fillStyle = '#ffffff';
            ctx.shadowBlur = 8;
            ctx.shadowColor = profileConfig.color;
            ctx.fillRect(x, topDualY - 2, barWidth, 1.5);
            ctx.fillRect(x, midY + halfH + 0.5, barWidth, 1.5);
          }
          ctx.restore();

        } else if (vizStyle === 'led') {
          // Digital VU LED Matrix Stack
          const segmentH = 3.5;
          const segmentGap = 1.0;
          const totalSegments = 14;
          const activeSegments = Math.floor(currentFactor * totalSegments);

          for (let s = 0; s < totalSegments; s++) {
            const segY = groundY - (s + 1) * (segmentH + segmentGap);
            const isLit = isFullyActive && s <= activeSegments;

            if (isLit) {
              if (s >= 11) {
                ctx.fillStyle = '#ef4444'; // Red peak
              } else if (s >= 8) {
                ctx.fillStyle = '#f59e0b'; // Amber warn
              } else {
                ctx.fillStyle = profileConfig.color; // Normal
              }
            } else {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.06)'; // Inactive dark slot
            }

            ctx.fillRect(x, segY, barWidth, segmentH);
          }
        }
      }

      phase += isPlaying && !isBuffering ? 0.05 * profileConfig.speed : 0.01;
      animationId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationId);
    };
  }, [isPlaying, isBuffering, volume, isMuted, vizStyle, themeColor]);

  const handleAudioError = () => {
    const audio = audioRef.current;
    if (audio?.error?.code === 1) return; // MEDIA_ERR_ABORTED when switching channels

    if (proxyStage === 0) {
      console.warn("Primary proxy stream failed. Attempting Netlify serverless function stream proxy...");
      setProxyStage(1);
      setIsBuffering(true);
      return;
    } else if (proxyStage === 1) {
      console.warn("Netlify function proxy failed. Attempting direct stream URL load...");
      setProxyStage(2);
      setIsBuffering(true);
      return;
    }

    setError("This station currently offline or failed to connect.");
    setIsBuffering(false);
    setIsPlaying(false);
  };

  return (
    <div className="w-full h-full bg-gradient-to-b from-red-950/20 via-zinc-950 to-zinc-950 flex items-center justify-center p-2 sm:p-4">
      <div className="relative w-full max-w-md flex flex-col text-white select-none gap-4 sm:gap-5 items-center p-3 sm:p-6 rounded-none sm:rounded-3xl border-0 sm:border sm:border-red-500/20 shadow-none sm:shadow-[0_0_50px_rgba(239,68,68,0.15)] bg-transparent sm:bg-gradient-to-br sm:from-zinc-900 sm:via-zinc-950 sm:to-red-950/40 overflow-hidden">
        
        <style dangerouslySetInnerHTML={{ __html: `
          @keyframes subtlePulseRing {
            0%, 100% { transform: scale(1.02); opacity: 0.9; box-shadow: 0 0 25px ${profileConfig.color}44; }
            50% { transform: scale(0.98); opacity: 0.6; box-shadow: 0 0 15px ${profileConfig.color}22; }
          }
          .animate-pulse-ring {
            animation: subtlePulseRing 3.5s ease-in-out infinite;
          }
          @keyframes cassetteSpin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
          @keyframes cassetteSpinSlow {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
          }
          @keyframes cassetteSpinReverse {
            from { transform: rotate(360deg); }
            to { transform: rotate(0deg); }
          }
          .animate-spin-cassette {
            animation: cassetteSpin 3s linear infinite;
          }
          .animate-spin-cassette-slow {
            animation: cassetteSpinSlow 8s linear infinite;
          }
          .animate-spin-cassette-fast {
            animation: cassetteSpin 0.4s linear infinite;
          }
          .animate-spin-cassette-reverse {
            animation: cassetteSpinReverse 0.4s linear infinite;
          }
        ` }} />

        <audio 
          ref={audioRef}
          autoPlay={isPlaying}
          playsInline
          crossOrigin={proxyStage < 2 ? 'anonymous' : undefined}
          {...({ 'x-webkit-airplay': 'allow' } as any)}
          onError={handleAudioError}
          onWaiting={() => setIsBuffering(true)}
          onPlaying={() => { setIsBuffering(false); setIsPlaying(true); setupAudioContext(); }}
          onCanPlay={() => setIsBuffering(false)}
          className="hidden"
          referrerPolicy="no-referrer"
        />

        {/* Dynamic color-themed atmospheric background glow */}
        <div 
          className="absolute -top-12 -left-12 w-64 h-64 rounded-full blur-[100px] pointer-events-none transition-all duration-1000"
          style={{ backgroundColor: `${profileConfig.color}18` }}
        />

        {/* Top Status Indicators & Sound Design Toggle */}
        <div className="w-full flex justify-between items-center z-10 gap-2">
          <div className="flex items-center gap-2 bg-zinc-950/60 border border-zinc-800/80 rounded-full px-3 py-1.5 text-[10px] font-bold text-zinc-300">
            <Radio className="w-3.5 h-3.5 text-zinc-400 animate-pulse" />
            <span className="truncate max-w-[120px] sm:max-w-[150px] uppercase tracking-wider">{(channel.group || 'FM PRESET').replace(/[\(\[]?\s*tamil\s+fm\s+radio\s*[\)\]]?/gi, '').trim() || 'FM PRESET'}</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Sound Design Studio Button */}
            <button
              onClick={() => setShowSoundDesign(!showSoundDesign)}
              className={`flex items-center justify-center p-2 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all duration-200 cursor-pointer border ${
                showSoundDesign 
                  ? 'bg-red-500 text-white border-red-400 shadow-[0_0_15px_rgba(239,68,68,0.5)]' 
                  : 'bg-zinc-900/80 hover:bg-zinc-800 border-zinc-700/80 text-zinc-300 hover:text-white'
              }`}
              title="Toggle Sound Design & Audio DSP Studio"
            >
              <Sliders className="w-3.5 h-3.5" />
            </button>

            <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
              isPlaying && !isBuffering 
                ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-400' 
                : isBuffering 
                ? 'bg-amber-950/40 border-amber-800/60 text-amber-400 animate-pulse' 
                : 'bg-zinc-950/40 border-zinc-800/60 text-zinc-400'
            }`}>
              <span className={`w-1.5 h-1.5 rounded-full ${isPlaying && !isBuffering ? 'bg-emerald-500 animate-pulse' : isBuffering ? 'bg-amber-500 animate-ping' : 'bg-zinc-500'}`} />
              <span>{isPlaying && !isBuffering ? 'ON AIR' : isBuffering ? 'TUNING' : 'OFFLINE'}</span>
            </div>
          </div>
        </div>

        {/* Central Display: Vintage Wood & Chrome Radio Box Design */}
        <div className="w-full relative py-1 sm:py-2 z-10 flex flex-col items-center justify-center">
          {/* Vintage Wooden Casing Outer Cabinet */}
          <div className="relative w-full aspect-[1.8/1] bg-gradient-to-br from-amber-950 via-amber-900 to-amber-950 rounded-2xl border-4 border-t-amber-800 border-l-amber-800 border-r-stone-950 border-b-stone-950 shadow-[0_22px_45px_rgba(0,0,0,0.9),_inset_0_2px_4px_rgba(255,255,255,0.15)] flex flex-col justify-between p-3 sm:p-4 overflow-hidden">
            {/* Wooden grain veneer highlights */}
            <div className="absolute inset-0 bg-gradient-to-tr from-black/25 via-transparent to-white/5 pointer-events-none z-10" />
            <div className="absolute top-1 left-1 right-1 h-[2px] bg-white/20 rounded-full z-10" />

            {/* Inner Metallic Bezel Faceplate */}
            <div className="w-full h-full bg-gradient-to-b from-zinc-900 via-zinc-950 to-zinc-900 rounded-xl border-2 border-zinc-800 p-2.5 sm:p-3 flex flex-col gap-2.5 shadow-inner relative z-10">
              
              {/* Top Row: Speaker Grill and Tuning Window */}
              <div className="flex-1 flex gap-3 min-h-0">
                
                {/* Vintage Woven Fabric Speaker Grille (Left Side) */}
                <div className="w-[42%] h-full rounded-lg bg-zinc-950 border border-zinc-800 shadow-inner relative overflow-hidden flex items-center justify-center">
                  <div className="absolute inset-0 opacity-25" style={{
                    backgroundImage: 'radial-gradient(circle, #eab308 1px, transparent 1px)',
                    backgroundSize: '4px 4px'
                  }} />
                  <div className="absolute inset-0 opacity-15" style={{
                    backgroundImage: 'linear-gradient(45deg, #000 25%, transparent 25%, transparent 75%, #000 75%, #000), linear-gradient(45deg, #000 25%, transparent 25%, transparent 75%, #000 75%, #000)',
                    backgroundSize: '8px 8px',
                    backgroundPosition: '0 0, 4px 4px'
                  }} />
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-4 border-amber-500/10 flex items-center justify-center relative">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full border-2 border-amber-500/20 bg-zinc-950 flex items-center justify-center">
                      <div className={`w-4 h-4 rounded-full bg-amber-500/30 ${isPlaying && !isBuffering ? 'animate-ping' : ''}`} />
                    </div>
                  </div>
                  <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 bg-zinc-900/90 border border-zinc-700/50 rounded px-1.5 py-0.5 shadow">
                    <span className="text-[7px] font-black tracking-widest text-zinc-400 font-serif italic">Vaanam Stereo</span>
                  </div>
                </div>

                {/* Glass Tuning Dial Scale & Station Name (Right Side) */}
                <div className="flex-1 h-full rounded-lg bg-black border border-zinc-850 shadow-[inset_0_2px_8px_rgba(0,0,0,0.9)] p-2 relative overflow-hidden flex flex-col justify-between">
                  <div className="absolute inset-0 bg-gradient-to-b from-amber-500/5 via-amber-500/15 to-transparent pointer-events-none z-10" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-white/0 via-white/5 to-white/10 pointer-events-none z-20" />

                  {/* Frequency Tick Marks scale (88 - 108 MHz) */}
                  <div className="w-full relative h-4 border-b border-amber-500/30 flex justify-between px-1 items-end z-10 select-none">
                    <div className="text-[7px] font-mono text-amber-500/70">88</div>
                    <div className="w-[1px] h-1.5 bg-amber-500/30" />
                    <div className="text-[7px] font-mono text-amber-500/70">92</div>
                    <div className="w-[1px] h-1.5 bg-amber-500/30" />
                    <div className="text-[7px] font-mono text-amber-500/70">96</div>
                    <div className="w-[1px] h-1.5 bg-amber-500/30" />
                    <div className="text-[7px] font-mono text-amber-500">100</div>
                    <div className="w-[1px] h-1.5 bg-amber-500/30" />
                    <div className="text-[7px] font-mono text-amber-500/70">104</div>
                    <div className="w-[1px] h-1.5 bg-amber-500/30" />
                    <div className="text-[7px] font-mono text-amber-500/70">108</div>
                    <span className="absolute bottom-4 right-1 text-[6px] font-mono text-amber-500/50">MHz</span>
                  </div>

                  {/* Physical Red/Orange glowing pointer line moving dynamically based on tapeCounter */}
                  <div 
                    className="absolute top-1 bottom-3 w-[2px] bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.9)] z-15 transition-all duration-300 ease-out"
                    style={{ left: `${10 + (tapeCounter / 1000) * 80}%` }}
                  />

                  {/* Digital Nixie style active station indicator screen */}
                  <div className="w-full bg-zinc-950 border border-zinc-900 rounded p-1 sm:p-1.5 flex flex-col justify-center min-w-0 z-10 mt-1 shadow-inner relative">
                    <div className="absolute inset-0 bg-red-500/5 rounded pointer-events-none" />
                    <div className="text-[7px] font-mono font-bold text-red-500/60 uppercase tracking-widest leading-none">TUNED STATION</div>
                    <div className="text-[10px] sm:text-[11px] font-sans font-black text-red-400 truncate leading-tight select-text mt-0.5 tracking-wide uppercase drop-shadow-[0_0_2px_rgba(248,113,113,0.5)]">
                      {channel.name}
                    </div>
                  </div>

                  {/* Subtitle Station Type indicator */}
                  <div className="w-full flex justify-between items-center z-10 text-[7px] font-mono text-zinc-500">
                    <span className="truncate max-w-[70px]">{(channel.group || 'FM RADIO').replace(/[\(\[]?\s*tamil\s+fm\s+radio\s*[\)\]]?/gi, '').trim() || 'FM RADIO'}</span>
                    <span className="text-amber-500 animate-pulse font-bold">● HI-FI</span>
                  </div>
                </div>

              </div>

              {/* Bottom Row: Control Knobs and Mechanical Accents */}
              <div className="h-11 bg-zinc-950 border border-zinc-850/60 rounded-lg flex items-center justify-between px-3 py-1 shadow-inner">
                
                {/* VOLUME ROTARY KNOB */}
                <div className="flex items-center gap-1.5">
                  <div className="flex flex-col items-center">
                    <div 
                      className="w-6 h-6 rounded-full bg-gradient-to-tr from-zinc-800 via-zinc-700 to-zinc-900 border border-zinc-650 shadow-[0_2px_4px_rgba(0,0,0,0.5)] flex items-center justify-center relative cursor-pointer active:scale-95 transition-transform"
                      style={{ transform: `rotate(${volume * 270 - 135}deg)` }}
                    >
                      <div className="absolute top-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-red-500" />
                      <div className="w-3.5 h-3.5 rounded-full border border-zinc-600/30 bg-zinc-800/80" />
                    </div>
                    <span className="text-[6px] font-mono text-zinc-400 mt-0.5 tracking-wider uppercase">VOL</span>
                  </div>
                  <div className="hidden sm:flex flex-col text-[6px] font-mono text-zinc-500">
                    <span>MIN</span>
                    <span>MAX</span>
                  </div>
                </div>

                {/* Center Radio Brand Tag */}
                <div className="flex flex-col items-center justify-center">
                  <div className="text-[7.5px] font-sans font-black text-zinc-300 tracking-widest uppercase">RADIO RECEIVER</div>
                  <div className="text-[5.5px] font-mono text-zinc-500 tracking-wider">SOLID STATE FM-AM</div>
                </div>

                {/* TUNING ROTARY KNOB */}
                <div className="flex items-center gap-1.5">
                  <div className="hidden sm:flex flex-col text-[6px] font-mono text-zinc-500 text-right">
                    <span>88</span>
                    <span>108</span>
                  </div>
                  <div className="flex flex-col items-center">
                    <div 
                      className={`w-6 h-6 rounded-full bg-gradient-to-tr from-zinc-800 via-zinc-700 to-zinc-900 border border-zinc-650 shadow-[0_2px_4px_rgba(0,0,0,0.5)] flex items-center justify-center relative cursor-pointer active:scale-95 ${
                        isPlaying && !isBuffering ? 'animate-spin-cassette-slow' : tapeSpeed === 'fast' ? 'animate-spin-cassette' : tapeSpeed === 'rewind' ? 'animate-spin-cassette-reverse' : ''
                      }`}
                    >
                      <div className="absolute top-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-amber-500" />
                      <div className="w-3.5 h-3.5 rounded-full border border-zinc-600/30 bg-zinc-800/80" />
                    </div>
                    <span className="text-[6px] font-mono text-zinc-400 mt-0.5 tracking-wider uppercase">TUNE</span>
                  </div>
                </div>

              </div>

            </div>

            {/* Cabinet Corner metal brackets */}
            <div className="absolute top-1 left-1 w-2.5 h-2.5 rounded-br-md border-t border-l border-amber-600/50 z-20" />
            <div className="absolute top-1 right-1 w-2.5 h-2.5 rounded-bl-md border-t border-r border-amber-600/50 z-20" />
            <div className="absolute bottom-1 left-1 w-2.5 h-2.5 rounded-tr-md border-b border-l border-amber-600/50 z-20" />
            <div className="absolute bottom-1 right-1 w-2.5 h-2.5 rounded-tl-md border-b border-r border-amber-600/50 z-20" />
          </div>
        </div>

        {/* Floating High-Movement Visualizer Canvas Display */}
        <div className="w-full z-10 bg-zinc-950/90 border border-red-500/30 shadow-[0_0_30px_rgba(239,68,68,0.22)] rounded-2xl p-2 relative overflow-hidden transition-all duration-300">
          <canvas 
            ref={canvasRef} 
            width={360} 
            height={84} 
            className="w-full h-[84px] block rounded-xl"
          />
        </div>

        {/* Full Single Page Sound Design & Audio DSP Studio Modal Overlay */}
        {showSoundDesign && (
          <div 
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2.5 sm:p-6 overflow-y-auto animate-in fade-in duration-200"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowSoundDesign(false);
            }}
          >
            <div className="relative w-full max-w-2xl bg-gradient-to-b from-zinc-900 via-zinc-950 to-zinc-900 border border-red-500/30 rounded-2xl sm:rounded-3xl p-4 sm:p-7 text-white shadow-[0_0_60px_rgba(239,68,68,0.25)] flex flex-col gap-4 sm:gap-6 my-auto max-h-[92vh] overflow-y-auto">
              
              {/* Studio Header */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-zinc-800/80 pb-3.5 sm:pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-500 shadow-inner shrink-0">
                    <Sliders className="w-4 h-4 sm:w-5 sm:h-5 text-red-500" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-lg font-black uppercase tracking-wider text-white leading-tight">Sound Design & DSP Studio</h2>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-2">
                  <button
                    onClick={resetSoundDesign}
                    className="flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-amber-400 hover:text-amber-300 bg-amber-950/40 hover:bg-amber-900/60 border border-amber-800/80 px-2.5 sm:px-3 py-1.5 rounded-xl transition-all cursor-pointer shadow-sm active:scale-95"
                    title="Reset all sound effects and EQ settings back to normal sound"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                    <span>Reset Sound</span>
                  </button>

                  <button 
                    onClick={() => setShowSoundDesign(false)}
                    className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    title="Close Studio"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* EQ Presets */}
              <div className="flex flex-col gap-2">
                <span className="text-[10px] sm:text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  Acoustic EQ Presets
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'bass', label: '🎵 Bass Punch', desc: 'Heavy sub-bass & kick drum' },
                    { id: 'rock', label: '🎸 Rock & Pop', desc: 'Punchy lows & bright highs' },
                    { id: 'vocal', label: '🎙️ Vocal Clarity', desc: 'Speech & vocal midrange' },
                    { id: 'spatial', label: '🌌 3D Spatial', desc: 'Wide 3D acoustic stage' },
                    { id: 'flat', label: '🎧 Flat Studio', desc: 'Pure uncolored audio' },
                  ].map(p => (
                    <button
                      key={p.id}
                      onClick={() => applyPreset(p.id as any)}
                      className={`flex flex-col text-left p-2 sm:p-3 rounded-xl sm:rounded-2xl transition-all cursor-pointer border ${
                        eqPreset === p.id 
                          ? 'bg-red-500/15 border-red-500/80 text-red-200 shadow-[0_0_15px_rgba(239,68,68,0.25)]' 
                          : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      <span className="text-[11px] sm:text-xs font-bold text-white truncate">{p.label}</span>
                      <span className="text-[9px] sm:text-[10px] text-zinc-400 mt-0.5 truncate">{p.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 3-Band Equalizer Sliders */}
              <div className="flex flex-col gap-3 bg-zinc-950/80 border border-zinc-800/80 rounded-2xl p-3.5 sm:p-5">
                <span className="text-[10px] sm:text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-amber-400" />
                  3-Band Hardware Faders
                </span>
                
                {/* Bass Slider */}
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between items-center text-[11px] sm:text-xs font-mono">
                    <span className="text-zinc-200 font-bold">BASS (120 Hz)</span>
                    <span className="text-red-400 font-bold">{bassGain > 0 ? `+${bassGain}` : bassGain} dB</span>
                  </div>
                  <input 
                    type="range"
                    min="-12"
                    max="15"
                    step="1"
                    value={bassGain}
                    onChange={(e) => { setBassGain(parseInt(e.target.value)); setEqPreset('flat'); }}
                    className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-red-500"
                  />
                </div>

                {/* Midrange Slider */}
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between items-center text-[11px] sm:text-xs font-mono">
                    <span className="text-zinc-200 font-bold">MIDRANGE (1 kHz)</span>
                    <span className="text-amber-400 font-bold">{midGain > 0 ? `+${midGain}` : midGain} dB</span>
                  </div>
                  <input 
                    type="range"
                    min="-12"
                    max="12"
                    step="1"
                    value={midGain}
                    onChange={(e) => { setMidGain(parseInt(e.target.value)); setEqPreset('flat'); }}
                    className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
                  />
                </div>

                {/* Treble Slider */}
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between items-center text-[11px] sm:text-xs font-mono">
                    <span className="text-zinc-200 font-bold">TREBLE (8 kHz)</span>
                    <span className="text-cyan-400 font-bold">{trebleGain > 0 ? `+${trebleGain}` : trebleGain} dB</span>
                  </div>
                  <input 
                    type="range"
                    min="-12"
                    max="15"
                    step="1"
                    value={trebleGain}
                    onChange={(e) => { setTrebleGain(parseInt(e.target.value)); setEqPreset('flat'); }}
                    className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                </div>
              </div>

              {/* Audio FX Enhancements */}
              <div className="flex flex-col gap-2">
                <span className="text-[10px] sm:text-xs font-bold text-zinc-400 uppercase tracking-wider">Audio DSP Enhancements</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    onClick={() => setIsBassBoost(!isBassBoost)}
                    className={`flex items-center justify-between p-2.5 sm:p-3 rounded-xl sm:rounded-2xl border text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                      isBassBoost ? 'bg-red-950/40 border-red-500 text-red-300 shadow-[0_0_12px_rgba(239,68,68,0.2)]' : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>🔥 Sub-Bass Pump (+6dB)</span>
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isBassBoost ? 'bg-red-500 shadow-[0_0_8px_#ef4444]' : 'bg-zinc-700'}`} />
                  </button>

                  <button
                    onClick={() => setIsVocalClarity(!isVocalClarity)}
                    className={`flex items-center justify-between p-2.5 sm:p-3 rounded-xl sm:rounded-2xl border text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                      isVocalClarity ? 'bg-emerald-950/40 border-emerald-500 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]' : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>🎙️ Vocal Sharpener (+5dB)</span>
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isVocalClarity ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-zinc-700'}`} />
                  </button>

                  <button
                    onClick={() => setIsSpatial3D(!isSpatial3D)}
                    className={`flex items-center justify-between p-2.5 sm:p-3 rounded-xl sm:rounded-2xl border text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                      isSpatial3D ? 'bg-cyan-950/40 border-cyan-500 text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.2)]' : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>🌌 3D Spatializer (+4dB)</span>
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${isSpatial3D ? 'bg-cyan-500 shadow-[0_0_8px_#06b6d4]' : 'bg-zinc-700'}`} />
                  </button>
                </div>
              </div>

              {/* Visualizer Mode & Theme Palette Selection */}
              <div className="flex flex-col gap-3 pt-3 border-t border-zinc-800/80">
                <div className="flex flex-col sm:flex-row gap-3 justify-between sm:items-center">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] sm:text-xs font-bold text-zinc-400 uppercase tracking-wider">Visualizer Mode</span>
                    <div className="grid grid-cols-4 gap-1.5 sm:flex sm:gap-1.5">
                      {[
                        { id: 'skyline', label: '🏙️ Skyline' },
                        { id: 'bars', label: '⚡ Bars' },
                        { id: 'dual', label: '🌊 Dual' },
                        { id: 'led', label: '📊 LED' },
                      ].map(m => (
                        <button
                          key={m.id}
                          onClick={() => setVizStyle(m.id as any)}
                          className={`px-2 sm:px-3 py-1.5 rounded-xl text-[10px] sm:text-xs font-bold transition-all border cursor-pointer text-center ${
                            vizStyle === m.id ? 'bg-zinc-200 text-zinc-950 border-white shadow-md' : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10px] sm:text-xs font-bold text-zinc-400 uppercase tracking-wider">Color Theme</span>
                    <div className="flex gap-2 items-center">
                      {colorThemes.map(t => (
                        <button
                          key={t.id}
                          onClick={() => setThemeColor(t)}
                          className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                            themeColor.id === t.id ? 'scale-125 border-white shadow-lg' : 'border-transparent opacity-60 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: t.color }}
                          title={t.name}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Reset Action */}
              <div className="pt-3 border-t border-zinc-800/80 flex justify-end">
                <button
                  onClick={resetSoundDesign}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 py-2.5 px-5 rounded-2xl bg-zinc-900 hover:bg-amber-950/40 border border-zinc-700 hover:border-amber-500/60 text-xs font-bold text-zinc-200 hover:text-amber-300 transition-all cursor-pointer active:scale-98 shadow-sm"
                  title="Reset all sound effects, equalizer settings and visualizer back to normal sound"
                >
                  <RotateCcw className="w-4 h-4 text-amber-400" />
                  <span>Reset Sound Design to Normal</span>
                </button>
              </div>

            </div>
          </div>
        )}

        {/* Playback Controls & Volume Slider */}
        <div className="w-full z-10 bg-zinc-900/50 border border-red-500/15 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3.5 items-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]">
          {error && (
            <div className="w-full text-[10px] bg-red-950/40 border border-red-900/50 text-red-300 rounded-lg p-2.5 text-center font-bold">
              {error}
            </div>
          )}

          <div className="w-full flex items-center justify-between gap-3">
            {/* Retro Rewind Key */}
            <button
              onClick={triggerRewindSwitch}
              className={`flex items-center justify-center w-10 h-10 rounded-full border border-zinc-800 bg-zinc-950 hover:bg-zinc-900 active:scale-95 transition-all cursor-pointer text-zinc-400 hover:text-amber-500 shrink-0 ${
                tapeSpeed === 'rewind' ? 'text-amber-500 border-amber-500/50 shadow-[0_0_12px_rgba(245,158,11,0.25)]' : ''
              }`}
              title="Previous Radio Station (Rewind)"
            >
              <Rewind className="w-4 h-4" />
            </button>

            {/* Play/Pause Button */}
            <button 
              onClick={handleTogglePlay}
              className="flex items-center justify-center w-12 h-12 rounded-full hover:scale-105 active:scale-95 transition-all cursor-pointer text-white shadow-xl hover:shadow-[0_0_25px_rgba(239,68,68,0.6)] duration-300"
              style={{ 
                background: `linear-gradient(135deg, ${profileConfig.color}, #991b1b)`,
                boxShadow: `0 4px 20px ${profileConfig.glow}`
              }}
              title={isPlaying ? "Pause Stream" : "Play Stream"}
            >
              {isBuffering ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 fill-white ml-0.5" />
              )}
            </button>

            {/* Retro Fast Forward Key */}
            <button
              onClick={triggerFastForwardSwitch}
              className={`flex items-center justify-center w-10 h-10 rounded-full border border-zinc-800 bg-zinc-950 hover:bg-zinc-900 active:scale-95 transition-all cursor-pointer text-zinc-400 hover:text-amber-500 shrink-0 ${
                tapeSpeed === 'fast' ? 'text-amber-500 border-amber-500/50 shadow-[0_0_12px_rgba(245,158,11,0.25)]' : ''
              }`}
              title="Next Radio Station (Fast Forward)"
            >
              <FastForward className="w-4 h-4" />
            </button>

            {/* Volume control */}
            <div className="flex-1 flex items-center gap-2 bg-zinc-950/60 border border-zinc-800/60 px-2.5 py-2.5 rounded-xl min-w-0">
              <button 
                onClick={handleToggleMute}
                className="text-zinc-400 hover:text-white transition-colors active:scale-90 cursor-pointer shrink-0"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-red-500" />
                ) : (
                  <Volume2 className="w-4 h-4 text-zinc-400" />
                )}
              </button>
              <input 
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={isMuted ? 0 : volume}
                onChange={handleVolumeSlide}
                className="w-full h-1 bg-zinc-850 rounded-lg appearance-none cursor-pointer focus:outline-none min-w-0"
                style={{ accentColor: profileConfig.color }}
              />
              <span className="text-[10px] font-bold font-mono text-zinc-300 w-8 text-right shrink-0">
                {Math.round((isMuted ? 0 : volume) * 100)}%
              </span>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

interface BrowserDefaultPlayerProps {
  url: string;
  channel?: Channel;
  aspectMode: 'fit' | 'stretch' | 'cover';
  setAspectMode: (mode: 'fit' | 'stretch' | 'cover') => void;
}

const BrowserDefaultPlayer: React.FC<BrowserDefaultPlayerProps> = ({ url, channel, aspectMode, setAspectMode }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  // States for custom controls
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isBuffering, setIsBuffering] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'play' | 'pause' | 'rewind' | 'forward' | 'volume' | 'mute' | 'fullscreen'; text?: string; id: number } | null>(null);
  const [showAspectMenu, setShowAspectMenu] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [audioTracks, setAudioTracks] = useState<{ id: number; name: string; lang?: string }[]>([]);
  const [currentAudioTrack, setCurrentAudioTrack] = useState<number>(-1);
  const aspectMenuRef = useRef<HTMLDivElement>(null);
  const audioMenuRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<any>(null);

  const controlsTimeoutRef = useRef<any>(null);

  const triggerControls = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    if (isPlaying && !showAudioMenu && !showAspectMenu) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    }
  };

  const handleMouseMove = () => {
    triggerControls();
  };

  const handleMouseLeave = () => {
    if (isPlaying && !showAudioMenu && !showAspectMenu) {
      setShowControls(false);
    }
  };

  useEffect(() => {
    triggerControls();
    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
  }, [isPlaying, showAudioMenu, showAspectMenu]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setIsPlaying(true);
      setFeedback({ type: 'play', text: 'Play', id: Date.now() });
    } else {
      video.pause();
      setIsPlaying(false);
      setFeedback({ type: 'pause', text: 'Pause', id: Date.now() });
    }
    triggerControls();
  };

  const skip = (secs: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + secs));
    setCurrentTime(video.currentTime);
    setFeedback({
      type: secs > 0 ? 'forward' : 'rewind',
      text: secs > 0 ? `+${secs}s` : `${secs}s`,
      id: Date.now()
    });
    triggerControls();
  };

  const adjustVolume = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const newVol = Math.max(0, Math.min(1, Math.round((video.volume + delta) * 10) / 10));
    video.volume = newVol;
    setVolume(newVol);
    if (newVol > 0) {
      video.muted = false;
      setIsMuted(false);
      setFeedback({ type: 'volume', text: `${Math.round(newVol * 100)}%`, id: Date.now() });
    } else {
      video.muted = true;
      setIsMuted(true);
      setFeedback({ type: 'mute', text: 'Muted', id: Date.now() });
    }
    triggerControls();
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    setFeedback({
      type: nextMuted ? 'mute' : 'volume',
      text: nextMuted ? 'Muted' : `${Math.round(video.volume * 100)}%`,
      id: Date.now()
    });
    triggerControls();
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const value = parseFloat(e.target.value);
    video.volume = value;
    setVolume(value);
    if (value > 0) {
      video.muted = false;
      setIsMuted(false);
    } else {
      video.muted = true;
      setIsMuted(true);
    }
    triggerControls();
  };

  const toggleFullscreen = async () => {
    const video = videoRef.current;
    if (!containerRef.current && !video) return;
    if (!isAnyFullscreen(video)) {
      const ok = await requestVideoFullscreen(containerRef.current, video);
      if (ok) {
        setIsFullscreen(true);
        setFeedback({ type: 'fullscreen', text: 'Fullscreen', id: Date.now() });
      }
    } else {
      await exitVideoFullscreen(video);
      setIsFullscreen(false);
      setFeedback({ type: 'fullscreen', text: 'Exit Fullscreen', id: Date.now() });
    }
  };

  // Keyboard controls listener (Space: play/pause, Arrows: volume/seek, F: fullscreen)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        skip(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        skip(10);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        adjustVolume(0.1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        adjustVolume(-0.1);
      } else if (e.key === 'f' || e.key === 'F' || e.code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
    };
  }, [isPlaying, volume, isFullscreen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'f', 'F'].includes(e.key)) {
      e.preventDefault();
    }
  };

  useEffect(() => {
    const video = videoRef.current;
    const handleFsChange = () => {
      setIsFullscreen(isAnyFullscreen(video));
    };
    const handleIosBeginFs = () => setIsFullscreen(true);
    const handleIosEndFs = () => setIsFullscreen(false);
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    video?.addEventListener('webkitbeginfullscreen', handleIosBeginFs);
    video?.addEventListener('webkitendfullscreen', handleIosEndFs);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      video?.removeEventListener('webkitbeginfullscreen', handleIosBeginFs);
      video?.removeEventListener('webkitendfullscreen', handleIosEndFs);
    };
  }, []);

  // Click outside listener for aspect and audio menu
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (showAspectMenu && aspectMenuRef.current && !aspectMenuRef.current.contains(event.target as Node)) {
        setShowAspectMenu(false);
      }
      if (showAudioMenu && audioMenuRef.current && !audioMenuRef.current.contains(event.target as Node)) {
        setShowAudioMenu(false);
      }
    };
    (handleClickOutside as any).__streamliveInternal = true;
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showAspectMenu, showAudioMenu]);

  // Reset audio states when url changes
  useEffect(() => {
    setAudioTracks([]);
    setCurrentAudioTrack(-1);
    setShowAudioMenu(false);
    setShowAspectMenu(false);
  }, [url]);

  // Clear flash feedback icon after a delay
  useEffect(() => {
    if (feedback) {
      const t = setTimeout(() => setFeedback(null), 700);
      return () => clearTimeout(t);
    }
  }, [feedback]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let hlsInstance: any = null;
    let isCancelled = false;

    const initPlayer = async () => {
      setIsBuffering(true);
      setError(null);

      if (isCancelled) return;
      await waitForBackendCheck(1800);
      if (isCancelled) return;

      const isIOS = isIOSDevice();
      const canNativeHls = Boolean(video.canPlayType('application/vnd.apple.mpegurl'));

      const attemptBrowserAutoPlay = () => {
        if (isCancelled) return;
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            video.muted = true;
            setIsMuted(true);
            video.play().catch(() => {});
          });
        }
      };

      const startNativeBrowserHls = () => {
        const isFcStream = (channel?.group || '').toLowerCase() === 'fc' ||
                          (channel?.category || '').toLowerCase() === 'fc' ||
                          (channel?.source || '').toLowerCase() === 'fc' ||
                          Boolean(channel?.id && channel?.id.startsWith('fc-')) ||
                          url.includes('fancode.com') ||
                          url.includes('flive');
        const isHotstarStream = isHotstarChannel(channel) ||
                                (channel?.category || '').toLowerCase().includes('hotstar') ||
                                (channel?.group || '').toLowerCase().includes('hotstar') ||
                                url.toLowerCase().includes('hotstar.com') ||
                                url.toLowerCase().includes('hotstarext.com');
        const isSonyLivStream = isSonyLivChannel(channel) ||
                                (channel?.id && channel.id.startsWith('sonyliv-')) ||
                                (channel?.category || '').toLowerCase().includes('sony liv') ||
                                (channel?.group || '').toLowerCase().includes('sony liv') ||
                                url.includes('sliv-live-events') ||
                                url.toLowerCase().includes('slivcdn.com') ||
                                url.includes('sonydaimenew.akamaized.net') ||
                                url.toLowerCase().includes('sonyeventsglobal.akamaized.net');
        const initialUrl = isFcStream
          ? processFancodeUrl(url)
          : isSonyLivStream
          ? (channel?.url || channel?.stream_url || url).trim()
          : (isHotstarStream && !url.startsWith('/') ? processHotstarUrl(channel?.url || channel?.stream_url || url) : url);
        const fallbackTargetUrl = isHotstarStream ? unwrapHotstarProxyUrl(initialUrl) : initialUrl;
        const proxyFallbackUrl = isStaticNoBackend()
          ? initialUrl
          : getApiUrl(maskStreamUrl(fallbackTargetUrl, {
              cookie: channel?.cookie || '',
              referer: channel?.referer || (isHotstarStream ? 'https://www.hotstar.com/' : (isSonyLivStream ? 'https://www.sonyliv.com/' : '')),
              userAgent: channel?.userAgent || (isHotstarStream ? 'Virat' : ''),
              origin: channel?.origin || (isHotstarStream ? 'https://www.hotstar.com' : (isSonyLivStream ? 'https://www.sonyliv.com' : ''))
            }));
        const isExternalProxyUrl =
          initialUrl.includes('cineplyrios.pages.dev') ||
          initialUrl.includes('stream-through-spark.lovable.app') ||
          initialUrl.includes('cinearena.fun/proxy/universal.php') ||
          initialUrl.includes('vk10.lovable.app') ||
          initialUrl.includes('/api/public/proxy') ||
          initialUrl.includes('yashlivetv.fun') ||
          initialUrl.includes('m3u8-player-ashen.vercel.app') ||
          initialUrl.includes('premiumplugxproxy.lovable.app');
        const preferProxy = !isStaticNoBackend() && !isFcStream && !initialUrl.startsWith('/api/') && !isExternalProxyUrl && (
          isSonyLivStream ||
          (typeof window !== 'undefined' && window.location.protocol === 'https:' && initialUrl.toLowerCase().startsWith('http://')) ||
          Boolean(channel?.cookie || channel?.referer || channel?.userAgent || channel?.origin)
        );
        let triedProxy = preferProxy || isStaticNoBackend();
        video.removeAttribute('crossorigin');
        video.src = preferProxy ? proxyFallbackUrl : initialUrl;
        video.load();
        const markReady = () => { if (!isCancelled) setIsBuffering(false); };
        video.addEventListener('loadedmetadata', markReady);
        video.addEventListener('canplay', markReady);
        video.addEventListener('playing', markReady);
        attemptBrowserAutoPlay();

        const handleNativeError = () => {
          if (isCancelled) return;
          if (!triedProxy && proxyFallbackUrl && video.src !== proxyFallbackUrl) {
            triedProxy = true;
            video.src = proxyFallbackUrl;
            video.load();
            attemptBrowserAutoPlay();
            return;
          }
          if (isFcStream) {
            const cleanFcUrl = processFancodeUrl(url);
            if (video.src !== cleanFcUrl) {
              video.src = cleanFcUrl;
              video.load();
              attemptBrowserAutoPlay();
              return;
            }
          }
          setError("Playback failed. This stream may be geo-restricted or temporarily offline.");
          setIsBuffering(false);
        };
        video.addEventListener('error', handleNativeError);
      };

      // 1. On iOS, prefer native AVPlayer hardware HLS directly (zero external script waterfall)
      if (isIOS && canNativeHls) {
        startNativeBrowserHls();
        return;
      }

      // 2. Use bundled Hls.js when MSE is supported
      if (Hls && Hls.isSupported()) {
        const isFc = (channel?.group || '').toLowerCase() === 'fc' ||
                     (channel?.category || '').toLowerCase() === 'fc' ||
                     (channel?.source || '').toLowerCase() === 'fc' ||
                     Boolean(channel?.id && channel?.id.startsWith('fc-')) ||
                     url.includes('fancode.com') ||
                     url.includes('flive');
        const isSl = (channel?.id && channel.id.startsWith('sonyliv-')) ||
                     (channel?.category || '').toLowerCase().includes('sony liv') ||
                     (channel?.group || '').toLowerCase().includes('sony liv') ||
                     (channel?.group || '').toLowerCase().includes('sonyliv') ||
                     url.includes('sliv-live-events') ||
                     url.toLowerCase().includes('slivcdn.com') ||
                     url.includes('sonydaimenew.akamaized.net') || (url || '').toLowerCase().includes('sonyeventsglobal.akamaized.net') ||
                     url.includes('sonyliv.m3u') ||
                     url.includes('sonyliv');

        let directUrl = unwrapWorkerProxyUrl(url);
        if (/^http:\/\/sflex\.(?:fun|live)\//i.test(directUrl)) {
          directUrl = directUrl.replace(/^http:\/\//i, 'https://');
        }
        let sflexCookie = '';
        if ((directUrl.toLowerCase().includes('sflex.fun') || directUrl.toLowerCase().includes('sflex.live')) && !isStaticNoBackend()) {
          try {
            const resolvedSflex: any = await fetch(getApiUrl(`/api/resolve-sflex?url=${encodeURIComponent(directUrl)}`))
              .then(r => (r.ok ? r.json() : null))
              .catch(() => null);
            if (isCancelled) return;
            if (resolvedSflex?.url) {
              directUrl = resolvedSflex.url;
            }
            if (resolvedSflex?.cookie) {
              sflexCookie = resolvedSflex.cookie;
            }
          } catch {}
        }

        const rawBaseUrl = unwrapWorkerProxyUrl(channel?.url || channel?.stream_url || directUrl);
        const liveJioCookie = typeof localStorage !== 'undefined' ? (localStorage.getItem('jio_live_cookie') || localStorage.getItem('jio_cookie') || '') : '';
        const authCookie = sflexCookie || resolveEffectiveStreamCookie(channel, (directUrl.toLowerCase().includes('sflex.fun') || directUrl.toLowerCase().includes('sflex.live')) ? directUrl : rawBaseUrl, liveJioCookie, isFc);
        const authParamName = getTokenParamName(authCookie);
        const authParamValue = authParamName
          ? (authCookie.includes('=') ? authCookie.substring(authCookie.indexOf('=') + 1) : authCookie)
          : '';

        const appendAuthTokenToUrl = (targetUrl: string): string => {
          if (!targetUrl || !authParamName || !authParamValue) return targetUrl;
          if (
            targetUrl.startsWith('blob:') ||
            targetUrl.startsWith('data:') ||
            targetUrl.includes('/api/live/') ||
            targetUrl.includes('/api/stream-proxy') ||
            targetUrl.includes('/api/sony-proxy') ||
            targetUrl.includes('/api/fancode-') ||
            targetUrl.includes('/api/fc-') ||
            targetUrl.includes('vk10.lovable.app') ||
            targetUrl.includes('/api/public/proxy') ||
            targetUrl.includes('cineplyrios.pages.dev') ||
            targetUrl.includes('stream-through-spark.lovable.app') ||
            targetUrl.includes('cinearena.fun/proxy/universal.php')
          ) {
            return targetUrl;
          }
          const existingInline = extractInlineAuthToken(targetUrl);
          if (existingInline) {
            if (!isCookieExpired(existingInline)) return targetUrl;
            const existingName = getTokenParamName(existingInline);
            if (existingName === authParamName && !isCookieExpired(authCookie)) {
              const regex = new RegExp(`(${authParamName}=)[^&"'\\s;]+`);
              return targetUrl.replace(regex, `$1${authParamValue}`);
            }
            return targetUrl;
          }
          const separator = targetUrl.includes('?') ? '&' : '?';
          return `${targetUrl}${separator}${authParamName}=${authParamValue}`;
        };

        const BaseLoader = Hls.DefaultConfig.loader as any;
        class TokenForwardingLoader extends BaseLoader {
          load(context: any, config: any, callbacks: any) {
            if (context && typeof context.url === 'string') {
              context.url = appendAuthTokenToUrl(unwrapWorkerProxyUrl(context.url));
            }
            super.load(context, config, callbacks);
          }
        }

        const hls = new Hls({
          maxBufferLength: 10,
          maxMaxBufferLength: 24,
          maxBufferHole: 0.5,
          liveSyncDurationCount: 2,
          abrEwmaDefaultEstimate: 2500000,
          enableWorker: !isIOS,
          lowLatencyMode: true,
          startFragPrefetch: true,
          manifestLoadingTimeOut: 4500,
          levelLoadingTimeOut: 4500,
          fragLoadingTimeOut: 7000,
          loader: (authParamName && authParamValue) ? (TokenForwardingLoader as any) : BaseLoader
        });
        hlsInstance = hls;
        hlsRef.current = hls;
        
        let maskedUrl = directUrl;
        const lowerRawUrl = directUrl.toLowerCase();
        const chSource = String((channel as any)?.source || '').toLowerCase();
        const chGroup = (channel?.group || '').toLowerCase();
        const chCat = (channel?.category || '').toLowerCase();
        const isHttps = lowerRawUrl.startsWith('https://');
        const uaLower = String(channel?.userAgent || '').trim().toLowerCase();
        const hasCustomUa = Boolean(uaLower && !uaLower.startsWith('mozilla/'));
        const hasCustomProxyHeaders = Boolean(channel?.cookie || channel?.referer || channel?.origin || hasCustomUa);
        const isDirectCdnStream = isHttps && (
          !hasCustomProxyHeaders ||
          chSource === 'gio' || chSource === 'iptv' ||
          chGroup === 'gio' || chCat === 'gio' ||
          lowerRawUrl.includes('cdn.jio.com') ||
          lowerRawUrl.includes('jiotv') ||
          lowerRawUrl.includes('nw18live') ||
          lowerRawUrl.includes('sflex.fun') ||
          lowerRawUrl.includes('sflex.live') ||
          lowerRawUrl.includes('vgcdn.net') ||
          lowerRawUrl.includes('akamaized.net') ||
          lowerRawUrl.includes('yettelevision.com') ||
          lowerRawUrl.includes('cloudfront.net') ||
          lowerRawUrl.includes('__hdnea__') ||
          lowerRawUrl.includes('hdnea=') ||
          lowerRawUrl.includes('hdntl=')
        );

        const isHotstarStream = isHotstarChannel(channel) ||
                                (channel?.category || '').toLowerCase().includes('hotstar') ||
                                (channel?.group || '').toLowerCase().includes('hotstar') ||
                                lowerRawUrl.includes('hotstar.com') ||
                                lowerRawUrl.includes('hotstarext.com');

        let usedProxyFallback = false;
        let triedDirectFallback = false;
        if (isFc) {
          maskedUrl = processFancodeUrl(directUrl);
        } else if (isSl) {
          if (!isStaticNoBackend() && !directUrl.startsWith('/api/')) {
            usedProxyFallback = true;
            maskedUrl = getApiUrl(maskStreamUrl(directUrl, {
              cookie: authCookie || channel?.cookie || '',
              referer: channel?.referer || 'https://www.sonyliv.com/',
              userAgent: channel?.userAgent || '',
              origin: channel?.origin || 'https://www.sonyliv.com'
            }));
          } else {
            maskedUrl = directUrl;
          }
        } else if (isHotstarStream && !directUrl.startsWith('/')) {
          maskedUrl = processHotstarUrl(channel?.url || channel?.stream_url || directUrl);
        } else if (isDirectCdnStream && !lowerRawUrl.includes('otte-qw.live.pv-cdn.net')) {
          maskedUrl = appendAuthTokenToUrl(directUrl);
        } else if (!isStaticNoBackend() && !directUrl.startsWith('/api/live/chunk.bin') && !directUrl.startsWith('/api/fancode-master') && !directUrl.includes('m3u8-player-ashen.vercel.app') && !directUrl.includes('premiumplugxproxy.lovable.app') && !directUrl.includes('vk10.lovable.app') && !directUrl.includes('/api/public/proxy') && !directUrl.includes('cinearena.fun/proxy/universal.php') && !directUrl.includes('cineplyrios.pages.dev') && !directUrl.includes('stream-through-spark.lovable.app')) {
          usedProxyFallback = true;
          maskedUrl = getApiUrl(maskStreamUrl(directUrl, {
            cookie: authCookie || channel?.cookie,
            referer: channel?.referer || '',
            userAgent: channel?.userAgent,
            origin: channel?.origin || ''
          }));
        } else {
          maskedUrl = appendAuthTokenToUrl(directUrl);
        }

        hls.loadSource(maskedUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (isCancelled) return;
          if (hls.audioTracks && hls.audioTracks.length > 0) {
            const tracks = hls.audioTracks.map((t: any, idx: number) => ({
              id: idx,
              name: t.name || t.lang || `Track ${idx + 1}`,
              lang: t.lang || ''
            }));
            setAudioTracks(tracks);
            setCurrentAudioTrack(hls.audioTrack);
          }
          setIsBuffering(false);
          attemptBrowserAutoPlay();
        });

        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_event: any, data: any) => {
          if (isCancelled) return;
          if (data.audioTracks && data.audioTracks.length > 0) {
            const tracks = data.audioTracks.map((t: any, idx: number) => ({
              id: idx,
              name: t.name || t.lang || `Track ${idx + 1}`,
              lang: t.lang || ''
            }));
            setAudioTracks(tracks);
            setCurrentAudioTrack(hls.audioTrack);
          }
        });

        hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_event: any, data: any) => {
          if (isCancelled) return;
          setCurrentAudioTrack(data.id);
        });

        hls.on(Hls.Events.ERROR, (_event: any, data: any) => {
          if (isCancelled) return;
          if (data.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                console.log("Fatal network error in stream player, attempting secure recovery...");
                let rawRecoveryUrl = directUrl || url;
                if (rawRecoveryUrl.includes('url=')) {
                  const m = rawRecoveryUrl.match(/url=([^&]+)/);
                  if (m) {
                    try { rawRecoveryUrl = decodeURIComponent(m[1]); } catch {}
                  }
                }
                while (rawRecoveryUrl.startsWith('https://yashlivetv.fun/sony.php?url=') || rawRecoveryUrl.startsWith('https://yashlivetv.fun/fancode.php?url=')) {
                  rawRecoveryUrl = rawRecoveryUrl.replace('https://yashlivetv.fun/sony.php?url=', '').replace('https://yashlivetv.fun/fancode.php?url=', '');
                }
                const altSubdomainUrl = getAlternateSubdomain1Url(rawRecoveryUrl);
                const targetStreamToUse = altSubdomainUrl || rawRecoveryUrl;
                const isSonyLivRecovery = (channel?.id && channel.id.startsWith('sonyliv-')) ||
                                          (channel?.category || '').toLowerCase().includes('sony liv') ||
                                          (channel?.group || '').toLowerCase().includes('sony liv') ||
                                          (channel?.group || '').toLowerCase().includes('sonyliv') ||
                                          targetStreamToUse.includes('sliv-live-events') ||
                                          targetStreamToUse.toLowerCase().includes('slivcdn.com') ||
                                          targetStreamToUse.includes('sonydaimenew.akamaized.net') || targetStreamToUse.includes('sonyeventsglobal.akamaized.net') ||
                                          targetStreamToUse.includes('sonyliv.m3u') ||
                                          targetStreamToUse.includes('sonyliv');
                if (isFc) {
                  if (!usedProxyFallback && !isStaticNoBackend()) {
                    usedProxyFallback = true;
                    hls.loadSource(getApiUrl(`/api/fancode-proxy?url=${encodeURIComponent(targetStreamToUse)}`));
                    hls.startLoad();
                  } else if (!triedDirectFallback) {
                    triedDirectFallback = true;
                    hls.loadSource(targetStreamToUse);
                    hls.startLoad();
                  } else {
                    setError("Playback failed. This FanCode stream is temporarily unavailable.");
                    setIsBuffering(false);
                  }
                  break;
                }
                if (isSonyLivRecovery) {
                  if (!usedProxyFallback && !isStaticNoBackend()) {
                    usedProxyFallback = true;
                    hls.loadSource(getApiUrl(maskStreamUrl(rawRecoveryUrl, {
                      cookie: authCookie || channel?.cookie || '',
                      referer: channel?.referer || 'https://www.sonyliv.com/',
                      userAgent: channel?.userAgent || '',
                      origin: channel?.origin || 'https://www.sonyliv.com'
                    })));
                    hls.startLoad();
                  } else if (!triedDirectFallback) {
                    triedDirectFallback = true;
                    hls.loadSource(rawRecoveryUrl);
                    hls.startLoad();
                  } else {
                    setError("Playback failed. This stream may be geo-restricted or expired.");
                    setIsBuffering(false);
                  }
                  break;
                }
                if (!usedProxyFallback && !isStaticNoBackend()) {
                  usedProxyFallback = true;
                  const recoveryDirect = isHotstarStream ? unwrapHotstarProxyUrl(targetStreamToUse) : targetStreamToUse;
                  const secureProxyUrl = getApiUrl(maskStreamUrl(recoveryDirect, {
                    cookie: authCookie || channel?.cookie || '',
                    referer: channel?.referer || (isHotstarStream ? 'https://www.hotstar.com/' : ''),
                    userAgent: channel?.userAgent || (isHotstarStream ? 'Virat' : ''),
                    origin: channel?.origin || (isHotstarStream ? 'https://www.hotstar.com' : '')
                  }));
                  hls.loadSource(secureProxyUrl);
                  hls.startLoad();
                } else if (canNativeHls) {
                  try { hls.destroy(); } catch {}
                  startNativeBrowserHls();
                } else {
                  setError("Playback failed. This stream may be geo-restricted or expired.");
                  setIsBuffering(false);
                }
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                console.log("Fatal media error, recovering media buffer...");
                hls.recoverMediaError();
                break;
              default:
                if (canNativeHls) {
                  try { hls.destroy(); } catch {}
                  startNativeBrowserHls();
                  return;
                }
                setError("Playback failed. This stream may be geo-restricted or expired.");
                setIsBuffering(false);
                break;
            }
          }
        });
      } else if (canNativeHls) {
        startNativeBrowserHls();
      } else {
        setError("HLS playback is not supported on this browser.");
        setIsBuffering(false);
      }
    };

    initPlayer();

    return () => {
      isCancelled = true;
      if (hlsInstance) {
        hlsInstance.destroy();
      }
    };
  }, [url, channel?.id]);

  const formatTime = (secs: number) => {
    if (isNaN(secs) || !isFinite(secs)) return '00:00';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    }
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const isLive = !duration || duration === Infinity || duration <= 0;

  if (error) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950 p-6 text-center z-20">
        <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl max-w-md">
          <p className="text-sm font-semibold text-red-400">{error}</p>
          <p className="text-xs text-zinc-500 mt-2">
            This live channel may be temporarily offline or geo-restricted on the upstream provider.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div 
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      className="relative w-full h-full bg-black flex items-center justify-center group overflow-hidden select-none focus:outline-none focus:ring-1 focus:ring-red-500/20"
    >
      <video
        ref={videoRef}
        className={`w-full h-full cursor-pointer transition-all duration-300 ${
          aspectMode === 'stretch' ? 'object-fill' : aspectMode === 'cover' ? 'object-cover' : 'object-contain'
        }`}
        autoPlay
        playsInline
        {...({ 'webkit-playsinline': 'true', 'x-webkit-airplay': 'allow' } as any)}
        onClick={() => {
          if (isIOSDevice() && !showControls) {
            triggerControls();
          } else {
            togglePlay();
          }
        }}
        onDoubleClick={toggleFullscreen}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={() => {
          if (videoRef.current) setCurrentTime(videoRef.current.currentTime);
        }}
        onDurationChange={() => {
          if (videoRef.current) setDuration(videoRef.current.duration);
        }}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
        onSeeked={() => setIsBuffering(false)}
      />

      {/* Buffering Spinner */}
      {isBuffering && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[1px] z-10 pointer-events-none">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="w-10 h-10 text-red-500 animate-spin" />
            <span className="text-[10px] text-red-400 font-bold uppercase tracking-widest">Buffering...</span>
          </div>
        </div>
      )}

      {/* Shortcut Action feedback indicator HUD */}
      {feedback && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
          <div className="px-5 py-3.5 rounded-2xl bg-black/85 backdrop-blur-md border border-white/20 flex items-center gap-3 text-white shadow-2xl animate-fade-in">
            {feedback.type === 'play' && <Play className="w-7 h-7 fill-white ml-0.5" />}
            {feedback.type === 'pause' && <Pause className="w-7 h-7 fill-white" />}
            {feedback.type === 'forward' && <RotateCw className="w-7 h-7 text-red-400" />}
            {feedback.type === 'rewind' && <RotateCcw className="w-7 h-7 text-red-400" />}
            {feedback.type === 'volume' && <Volume2 className="w-7 h-7 text-emerald-400" />}
            {feedback.type === 'mute' && <VolumeX className="w-7 h-7 text-red-400" />}
            {feedback.type === 'fullscreen' && <Maximize className="w-7 h-7 text-sky-400" />}
            {feedback.text && (
              <span className="text-sm font-bold tracking-wide font-mono">
                {feedback.text}
              </span>
            )}
          </div>
        </div>
      )}

      {/* BOTTOM CONTROLLER BAR OVERLAY */}
      <div 
        className={`absolute bottom-0 left-0 right-0 p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pl-[calc(env(safe-area-inset-left)+16px)] pr-[calc(env(safe-area-inset-right)+16px)] bg-gradient-to-t from-black/95 via-black/60 to-transparent flex flex-col gap-3 transition-opacity duration-300 z-10
          ${showControls ? 'opacity-100' : 'opacity-0'}
        `}
      >
        {/* Timeline Seek Bar */}
        <div className="w-full">
          {isLive ? (
            <div className="h-1.5 w-full bg-zinc-800 rounded-full relative overflow-hidden">
              <div className="absolute inset-0 bg-red-600 w-full h-full" />
            </div>
          ) : (
            <div 
              onClick={(e) => {
                const video = videoRef.current;
                if (!video || !duration || duration === Infinity) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const percentage = clickX / rect.width;
                video.currentTime = percentage * duration;
                setCurrentTime(video.currentTime);
                triggerControls();
              }}
              className="h-1.5 w-full bg-zinc-700/40 hover:bg-zinc-700/60 rounded-full cursor-pointer relative group/timeline hover:h-2.5 transition-all duration-150"
            >
              {/* Playback progress */}
              <div 
                className="absolute top-0 left-0 h-full bg-red-600 rounded-full"
                style={{ width: `${(currentTime / duration) * 100}%` }}
              />
              {/* Sliding Thumb dot */}
              <div 
                className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 bg-white border-2 border-red-600 rounded-full scale-0 group-hover/timeline:scale-100 transition-transform duration-150 shadow shadow-black"
                style={{ left: `calc(${(currentTime / duration) * 100}% - 7px)` }}
              />
            </div>
          )}
        </div>

        {/* Buttons & Indicators Row */}
        <div className="flex items-center justify-between">
          {/* Left Controls */}
          <div className="flex items-center gap-3">
            {/* Play/Pause */}
            <button 
              onClick={togglePlay}
              className="p-2 text-white hover:text-red-500 transition-colors focus:outline-none"
              title={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
            </button>

            {/* Volume controls */}
            <div className="flex items-center gap-2 group/volume">
              <button 
                onClick={toggleMute}
                className="p-2 text-white hover:text-red-500 transition-colors focus:outline-none"
                title={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-5 h-5" />
                ) : (
                  <Volume2 className="w-5 h-5" />
                )}
              </button>

              {/* Volume Slider - expands on hover */}
              <input 
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="w-0 group-hover/volume:w-20 focus:w-20 h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-red-600 transition-all duration-200 opacity-0 group-hover/volume:opacity-100 focus:opacity-100"
              />
            </div>

            {/* Time Indicator / Live Badge */}
            <div className="flex items-center gap-2 text-xs text-zinc-300 font-medium font-mono pl-1">
              {isLive ? (
                <div className="flex items-center gap-2 bg-red-600/15 border border-red-500/20 px-2 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-[10px] text-red-400 font-bold tracking-wider uppercase">LIVE</span>
                </div>
              ) : (
                <>
                  <span>{formatTime(currentTime)}</span>
                  <span className="text-zinc-500">/</span>
                  <span>{formatTime(duration)}</span>
                </>
              )}
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            {/* Audio Track Selector (Multi-Audio Support) */}
            {audioTracks.length > 1 && (
              <div ref={audioMenuRef} className="relative">
                <button
                  onClick={() => {
                    setShowAudioMenu(!showAudioMenu);
                    setShowAspectMenu(false);
                  }}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded transition-all duration-150 border cursor-pointer active:scale-95
                    ${showAudioMenu 
                      ? 'bg-red-600 border-red-500 text-white font-bold shadow-md shadow-red-900/30' 
                      : 'bg-zinc-900/80 border-zinc-700/50 text-zinc-300 hover:text-white hover:border-zinc-500'
                    }
                  `}
                  title="Audio Track"
                >
                  <Languages className="w-3.5 h-3.5" />
                  <span className="font-mono text-[10px] uppercase">
                    {currentAudioTrack >= 0 && audioTracks[currentAudioTrack]
                      ? (audioTracks[currentAudioTrack].lang || audioTracks[currentAudioTrack].name).substring(0, 3)
                      : 'Audio'}
                  </span>
                </button>

                {/* Audio Dropdown Menu */}
                {showAudioMenu && (
                  <div className="absolute bottom-full right-0 mb-2 w-44 bg-zinc-950/95 border border-zinc-800/80 rounded-xl py-1.5 shadow-2xl shadow-black backdrop-blur-md flex flex-col z-30">
                    <div className="px-3 py-1 text-[9px] font-bold text-zinc-500 uppercase tracking-widest border-b border-zinc-900/80 mb-1">
                      Audio Language
                    </div>
                    {audioTracks.map((track) => (
                      <button
                        key={track.id}
                        onClick={() => {
                          if (hlsRef.current) {
                            hlsRef.current.audioTrack = track.id;
                            setCurrentAudioTrack(track.id);
                            setShowAudioMenu(false);
                            triggerControls();

                            const video = videoRef.current;
                            if (video) {
                              try {
                                const ct = video.currentTime;
                                if (ct > 0.05) {
                                  video.currentTime = ct + 0.001;
                                }
                              } catch {}
                            }

                            setFeedback({
                              type: 'volume',
                              text: `Audio: ${formatAudioTrackLabel(track.name || track.lang || `Track ${track.id + 1}`)}`,
                              id: Date.now()
                            });
                          }
                        }}
                        className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100
                          ${currentAudioTrack === track.id 
                            ? 'bg-red-600/10 text-red-400 font-semibold' 
                            : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                          }
                        `}
                      >
                        <span className="capitalize">{formatAudioTrackLabel(track.name || track.lang || `Track ${track.id + 1}`)}</span>
                        {currentAudioTrack === track.id && (
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Aspect Ratio Button */}
            <div ref={aspectMenuRef} className="relative">
              <button
                onClick={() => {
                  setShowAspectMenu(!showAspectMenu);
                  setShowAudioMenu(false);
                }}
                className={`flex items-center gap-1.5 px-2 py-1 rounded transition-all duration-150 border cursor-pointer active:scale-95
                  ${showAspectMenu 
                    ? 'bg-red-600 border-red-500 text-white font-bold shadow-md shadow-red-900/30' 
                    : 'bg-zinc-900/80 border-zinc-700/50 text-zinc-300 hover:text-white hover:border-zinc-500'
                  }
                `}
                title="Aspect Ratio"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span className="font-mono text-[10px] uppercase">
                  {aspectMode === 'fit' ? 'Fit' : aspectMode === 'stretch' ? 'Stretch' : 'Full'}
                </span>
              </button>

              {/* Aspect Menu Dropdown */}
              {showAspectMenu && (
                <div className="absolute bottom-full right-0 mb-2 w-36 bg-zinc-950/95 border border-zinc-800/80 rounded-xl py-1.5 shadow-2xl shadow-black backdrop-blur-md flex flex-col z-30">
                  <div className="px-3 py-1 text-[9px] font-bold text-zinc-500 uppercase tracking-widest border-b border-zinc-900/80 mb-1">
                    Screen Fit
                  </div>
                  
                  <button
                    onClick={() => {
                      setAspectMode('fit');
                      setShowAspectMenu(false);
                    }}
                    className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100
                      ${aspectMode === 'fit' 
                        ? 'bg-red-600/10 text-red-400 font-semibold' 
                        : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                      }
                    `}
                  >
                    <span>Fit (Default)</span>
                    {aspectMode === 'fit' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    )}
                  </button>

                  <button
                    onClick={() => {
                      setAspectMode('stretch');
                      setShowAspectMenu(false);
                    }}
                    className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100
                      ${aspectMode === 'stretch' 
                        ? 'bg-red-600/10 text-red-400 font-semibold' 
                        : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                      }
                    `}
                  >
                    <span>Stretch</span>
                    {aspectMode === 'stretch' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    )}
                  </button>

                  <button
                    onClick={() => {
                      setAspectMode('cover');
                      setShowAspectMenu(false);
                    }}
                    className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100
                      ${aspectMode === 'cover' 
                        ? 'bg-red-600/10 text-red-400 font-semibold' 
                        : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                      }
                    `}
                  >
                    <span>Full Screen</span>
                    {aspectMode === 'cover' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Fullscreen Button */}
            <button 
              onClick={toggleFullscreen}
              className="p-2 text-white hover:text-red-500 transition-colors focus:outline-none"
              title="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface MpegTsPlayerProps {
  channel: Channel;
  url: string;
  aspectMode: 'fit' | 'stretch' | 'cover';
  setAspectMode: (mode: 'fit' | 'stretch' | 'cover') => void;
  onFallbackToHls?: () => void;
}

const MpegTsPlayer: React.FC<MpegTsPlayerProps> = ({ channel, url, aspectMode, setAspectMode, onFallbackToHls }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isBuffering, setIsBuffering] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showAspectMenu, setShowAspectMenu] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'play' | 'pause' | 'volume' | 'mute' | 'fullscreen'; text?: string; id: number } | null>(null);
  const aspectMenuRef = useRef<HTMLDivElement>(null);
  const controlsTimeoutRef = useRef<any>(null);

  const triggerControls = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    if (isPlaying && !showAspectMenu) {
      controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3000);
    }
  };

  useEffect(() => {
    triggerControls();
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, [isPlaying, showAspectMenu]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 700);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const video = videoRef.current;
    const handleFsChange = () => setIsFullscreen(isAnyFullscreen(video));
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (showAspectMenu && aspectMenuRef.current && !aspectMenuRef.current.contains(event.target as Node)) {
        setShowAspectMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showAspectMenu]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setIsPlaying(true);
      setFeedback({ type: 'play', text: 'Play', id: Date.now() });
    } else {
      video.pause();
      setIsPlaying(false);
      setFeedback({ type: 'pause', text: 'Pause', id: Date.now() });
    }
    triggerControls();
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    setFeedback({
      type: nextMuted ? 'mute' : 'volume',
      text: nextMuted ? 'Muted' : `${Math.round(video.volume * 100)}%`,
      id: Date.now()
    });
    triggerControls();
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const value = parseFloat(e.target.value);
    video.volume = value;
    setVolume(value);
    if (value > 0) {
      video.muted = false;
      setIsMuted(false);
    } else {
      video.muted = true;
      setIsMuted(true);
    }
    triggerControls();
  };

  const toggleFullscreen = async () => {
    const video = videoRef.current;
    if (!containerRef.current && !video) return;
    if (!isAnyFullscreen(video)) {
      const ok = await requestVideoFullscreen(containerRef.current, video);
      if (ok) {
        setIsFullscreen(true);
        setFeedback({ type: 'fullscreen', text: 'Fullscreen', id: Date.now() });
      }
    } else {
      await exitVideoFullscreen(video);
      setIsFullscreen(false);
      setFeedback({ type: 'fullscreen', text: 'Exit Fullscreen', id: Date.now() });
    }
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !url) return;

    let isCancelled = false;
    let currentPlayer: any = null;
    let receivedMedia = false;

    const cleanUrl = unwrapWorkerProxyUrl(url);
    const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const isHttpStream = cleanUrl.toLowerCase().startsWith('http://');
    const uaLower = String(channel?.userAgent || '').trim().toLowerCase();
    const hasCustomUa = Boolean(uaLower && !uaLower.startsWith('mozilla/'));
    const hasCustomHeaders = Boolean(channel?.cookie || channel?.referer || channel?.origin || hasCustomUa);
    let proxyUrl = '';
    let triedProxy = false;

    const destroyCurrent = () => {
      if (currentPlayer) {
        try {
          currentPlayer.pause();
          currentPlayer.unload();
          currentPlayer.detachMediaElement();
          currentPlayer.destroy();
        } catch {}
        currentPlayer = null;
        playerRef.current = null;
      }
    };

    const attemptAutoPlay = () => {
      if (isCancelled) return;
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {});
        });
      }
    };

    const onPlaying = () => {
      if (isCancelled) return;
      receivedMedia = true;
      setIsBuffering(false);
    };
    video.addEventListener('playing', onPlaying);
    video.addEventListener('canplay', onPlaying);

    const onNativeErr = () => {
      if (isCancelled) return;
      setIsBuffering(false);
      setError('This browser does not support live MPEG-TS (.ts) streams directly. Try VLC or OTT Navigator.');
    };

    const startMpegTs = (targetStreamUrl: string) => {
      if (isCancelled) return;
      destroyCurrent();
      setIsBuffering(true);
      setError(null);

      try {
        const tsPlayer = mpegts.createPlayer(
          {
            type: 'mpegts',
            isLive: true,
            url: targetStreamUrl,
            cors: true
          },
          {
            enableWorker: true,
            enableStashBuffer: true,
            stashInitialSize: 384,
            liveBufferLatencyChasing: true,
            liveBufferLatencyMaxLatency: 4.5,
            liveBufferLatencyMinRemain: 0.8,
            autoCleanupSourceBuffer: true,
            autoCleanupMaxBackwardDuration: 20,
            autoCleanupMinBackwardDuration: 10
          }
        );

        currentPlayer = tsPlayer;
        playerRef.current = tsPlayer;

        tsPlayer.on(mpegts.Events.ERROR, (errorType: any, errorDetail: any) => {
          if (isCancelled) return;
          console.warn('MpegTsPlayer error:', errorType, errorDetail);
          if (!triedProxy && proxyUrl && targetStreamUrl !== proxyUrl) {
            triedProxy = true;
            startMpegTs(proxyUrl);
            return;
          }
          if (!receivedMedia && errorType === mpegts.ErrorTypes.MEDIA_ERROR && onFallbackToHls) {
            destroyCurrent();
            onFallbackToHls();
            return;
          }
          setIsBuffering(false);
          setError('Stream unavailable or offline on upstream provider.');
        });

        tsPlayer.on(mpegts.Events.MEDIA_INFO, () => {
          if (isCancelled) return;
          receivedMedia = true;
          setIsBuffering(false);
        });

        tsPlayer.attachMediaElement(video);
        tsPlayer.load();
        attemptAutoPlay();
      } catch (err) {
        console.warn('MpegTsPlayer init error:', err);
        if (!triedProxy && proxyUrl && targetStreamUrl !== proxyUrl) {
          triedProxy = true;
          startMpegTs(proxyUrl);
        } else {
          setIsBuffering(false);
          setError('Failed to initialize MPEG-TS stream player.');
        }
      }
    };

    const initMpegTs = async () => {
      await waitForBackendCheck(1800);
      if (isCancelled) return;
      proxyUrl = getApiUrl(maskStreamUrl(cleanUrl, {
        cookie: channel?.cookie || '',
        referer: channel?.referer || '',
        userAgent: channel?.userAgent || 'VLC/3.0.20 LibVLC/3.0.20',
        origin: channel?.origin || ''
      }));
      const mustProxyFirst = cleanUrl.startsWith('/api/') || (!isStaticNoBackend() && ((isHttpsPage && isHttpStream) || hasCustomHeaders));
      triedProxy = mustProxyFirst || isStaticNoBackend();

      if (!mpegts.isSupported()) {
        setIsBuffering(true);
        video.src = proxyUrl;
        video.load();
        attemptAutoPlay();
        video.addEventListener('error', onNativeErr);
        return;
      }

      startMpegTs(mustProxyFirst ? proxyUrl : cleanUrl);
    };

    initMpegTs();

    return () => {
      isCancelled = true;
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('canplay', onPlaying);
      video.removeEventListener('error', onNativeErr);
      destroyCurrent();
    };
  }, [url, channel?.id, reloadNonce]);

  if (error) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950 p-6 text-center z-20">
        <div className="p-5 bg-red-500/10 border border-red-500/30 rounded-2xl max-w-md space-y-3">
          <p className="text-sm font-semibold text-red-400">{error}</p>
          <p className="text-xs text-zinc-500">
            Some live IPTV streams require an active upstream source or Indian residential network.
          </p>
          <button
            type="button"
            onClick={() => setReloadNonce(n => n + 1)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Stream
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={triggerControls}
      onMouseLeave={() => { if (isPlaying && !showAspectMenu) setShowControls(false); }}
      className="relative w-full h-full bg-black flex items-center justify-center group overflow-hidden select-none"
    >
      <video
        ref={videoRef}
        className={`w-full h-full cursor-pointer transition-all duration-300 ${
          aspectMode === 'stretch' ? 'object-fill' : aspectMode === 'cover' ? 'object-cover' : 'object-contain'
        }`}
        autoPlay
        playsInline
        {...({ 'webkit-playsinline': 'true', 'x-webkit-airplay': 'allow' } as any)}
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
      />

      {isMuted && (
        <button
          type="button"
          onClick={toggleMute}
          className="absolute top-4 right-4 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-600/90 hover:bg-red-500 text-white text-xs font-bold shadow-lg cursor-pointer"
        >
          <VolumeX className="w-3.5 h-3.5" />
          Tap to Unmute
        </button>
      )}

      {isBuffering && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[1px] z-10 pointer-events-none">
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="w-10 h-10 text-red-500 animate-spin" />
            <span className="text-[10px] text-red-400 font-bold uppercase tracking-widest">Buffering...</span>
          </div>
        </div>
      )}

      {feedback && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
          <div className="px-5 py-3.5 rounded-2xl bg-black/85 backdrop-blur-md border border-white/20 flex items-center gap-3 text-white shadow-2xl">
            {feedback.type === 'play' && <Play className="w-7 h-7 fill-white ml-0.5" />}
            {feedback.type === 'pause' && <Pause className="w-7 h-7 fill-white" />}
            {feedback.type === 'volume' && <Volume2 className="w-7 h-7 text-emerald-400" />}
            {feedback.type === 'mute' && <VolumeX className="w-7 h-7 text-red-400" />}
            {feedback.type === 'fullscreen' && <Maximize className="w-7 h-7 text-sky-400" />}
            {feedback.text && <span className="text-sm font-bold tracking-wide font-mono">{feedback.text}</span>}
          </div>
        </div>
      )}

      <div
        className={`absolute bottom-0 left-0 right-0 p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pl-[calc(env(safe-area-inset-left)+16px)] pr-[calc(env(safe-area-inset-right)+16px)] bg-gradient-to-t from-black/95 via-black/60 to-transparent flex flex-col gap-3 transition-opacity duration-300 z-10 ${
          showControls ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="h-1.5 w-full bg-zinc-800 rounded-full relative overflow-hidden">
          <div className="absolute inset-0 bg-red-600 w-full h-full" />
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={togglePlay} className="p-2 text-white hover:text-red-500 transition-colors focus:outline-none" title={isPlaying ? 'Pause' : 'Play'}>
              {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
            </button>
            <div className="flex items-center gap-2 group/volume">
              <button onClick={toggleMute} className="p-2 text-white hover:text-red-500 transition-colors focus:outline-none" title={isMuted ? 'Unmute' : 'Mute'}>
                {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="w-0 group-hover/volume:w-20 focus:w-20 h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-red-600 transition-all duration-200 opacity-0 group-hover/volume:opacity-100 focus:opacity-100"
              />
            </div>
            <div className="flex items-center gap-2 bg-red-600/15 border border-red-500/20 px-2 py-0.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              <span className="text-[10px] text-red-400 font-bold tracking-wider uppercase">LIVE</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div ref={aspectMenuRef} className="relative">
              <button
                onClick={() => setShowAspectMenu(!showAspectMenu)}
                className={`flex items-center gap-1.5 px-2 py-1 rounded transition-all duration-150 border cursor-pointer active:scale-95 ${
                  showAspectMenu
                    ? 'bg-red-600 border-red-500 text-white font-bold shadow-md shadow-red-900/30'
                    : 'bg-zinc-900/80 border-zinc-700/50 text-zinc-300 hover:text-white hover:border-zinc-500'
                }`}
                title="Aspect Ratio"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span className="font-mono text-[10px] uppercase">
                  {aspectMode === 'fit' ? 'Fit' : aspectMode === 'stretch' ? 'Stretch' : 'Full'}
                </span>
              </button>
              {showAspectMenu && (
                <div className="absolute bottom-full right-0 mb-2 w-36 bg-zinc-950/95 border border-zinc-800/80 rounded-xl py-1.5 shadow-2xl shadow-black backdrop-blur-md flex flex-col z-30">
                  <div className="px-3 py-1 text-[9px] font-bold text-zinc-500 uppercase tracking-widest border-b border-zinc-900/80 mb-1">
                    Screen Fit
                  </div>
                  {(['fit', 'stretch', 'cover'] as const).map(mode => (
                    <button
                      key={mode}
                      onClick={() => { setAspectMode(mode); setShowAspectMenu(false); }}
                      className={`flex items-center justify-between px-3 py-1.5 text-xs text-left cursor-pointer transition-colors duration-100 ${
                        aspectMode === mode ? 'bg-red-600/10 text-red-400 font-semibold' : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
                      }`}
                    >
                      <span>{mode === 'fit' ? 'Fit (Default)' : mode === 'stretch' ? 'Stretch' : 'Full Screen'}</span>
                      {aspectMode === mode && <span className="w-1.5 h-1.5 rounded-full bg-red-500" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button onClick={toggleFullscreen} className="p-2 text-white hover:text-red-500 transition-colors focus:outline-none" title="Toggle Fullscreen">
              {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const VideoPlayer: React.FC<VideoPlayerProps> = ({ 
  channel, 
  allChannels,
  onBack, 
  onSelectChannel,
  onToast,
  isFavorite,
  onToggleFavorite,
  onNextChannel, 
  onPrevChannel 
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const uiRef = useRef<any>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState({ text: '', isError: false, opacity: 1 });

  const [isBuffering, setIsBuffering] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'play' | 'pause' | 'rewind' | 'forward' | 'volume' | 'mute' | 'fullscreen'; text?: string; id: number } | null>(null);
  const [fallbackPlayer, setFallbackPlayer] = useState<{ key: string; mode: 'hls' | 'mpegts' } | null>(null);
  const [probedFormat, setProbedFormat] = useState<{ key: string; type: 'hls' | 'mpegts' | 'mpd' | 'mp4' | 'unknown' } | null>(null);
  const [backendReadyTick, setBackendReadyTick] = useState(0);
  const triedFallbackModesRef = useRef<{ key: string; modes: Set<'hls' | 'mpegts'> }>({ key: '', modes: new Set() });
  const currentChannelFallbackKey = channel.id || channel.url || channel.name;
  const isHlsFallbackActive = fallbackPlayer !== null && fallbackPlayer.key === currentChannelFallbackKey && fallbackPlayer.mode === 'hls';
  const isMpegTsFallbackActive = fallbackPlayer !== null && fallbackPlayer.key === currentChannelFallbackKey && fallbackPlayer.mode === 'mpegts';
  const hasTriedHlsFallback = isMpegTsFallbackActive || (triedFallbackModesRef.current.key === currentChannelFallbackKey && triedFallbackModesRef.current.modes.has('hls'));
  const hasTriedMpegTsFallback = isHlsFallbackActive || (triedFallbackModesRef.current.key === currentChannelFallbackKey && triedFallbackModesRef.current.modes.has('mpegts'));

  const handleFallbackToHls = React.useCallback(() => {
    if (triedFallbackModesRef.current.key !== currentChannelFallbackKey) {
      triedFallbackModesRef.current = { key: currentChannelFallbackKey, modes: new Set(['mpegts']) };
    } else {
      triedFallbackModesRef.current.modes.add('mpegts');
    }
    if (triedFallbackModesRef.current.modes.has('hls')) return;
    triedFallbackModesRef.current.modes.add('hls');
    setFallbackPlayer({ key: currentChannelFallbackKey, mode: 'hls' });
  }, [currentChannelFallbackKey]);

  const handleFallbackToMpegTs = React.useCallback(() => {
    if (triedFallbackModesRef.current.key !== currentChannelFallbackKey) {
      triedFallbackModesRef.current = { key: currentChannelFallbackKey, modes: new Set(['hls']) };
    } else {
      triedFallbackModesRef.current.modes.add('hls');
    }
    if (triedFallbackModesRef.current.modes.has('mpegts')) return;
    triedFallbackModesRef.current.modes.add('mpegts');
    setFallbackPlayer({ key: currentChannelFallbackKey, mode: 'mpegts' });
  }, [currentChannelFallbackKey]);

  useEffect(() => {
    let mounted = true;
    waitForBackendCheck(2500).then(() => {
      if (mounted) setBackendReadyTick(t => t + 1);
    });
    return () => { mounted = false; };
  }, []);

  // Clear flash feedback icon after a delay
  useEffect(() => {
    if (feedback) {
      const t = setTimeout(() => setFeedback(null), 700);
      return () => clearTimeout(t);
    }
  }, [feedback]);

  // Shared aspect ratio preference state (persists across channel/reloads/buffering)
  const [aspectMode, setAspectMode] = useState<'fit' | 'stretch' | 'cover'>('fit');

  const aspectModeSetterRef = useRef(setAspectMode);
  useEffect(() => {
    aspectModeSetterRef.current = setAspectMode;
  }, [setAspectMode]);

  useEffect(() => {
    (window as any).__setShakaAspectMode = (mode: 'fit' | 'stretch' | 'cover') => {
      aspectModeSetterRef.current(mode);
    };
    return () => {
      delete (window as any).__setShakaAspectMode;
    };
  }, []);

  const setFeedbackRef = useRef(setFeedback);
  useEffect(() => {
    setFeedbackRef.current = setFeedback;
  }, [setFeedback]);

  useEffect(() => {
    (window as any).__setShakaPlayerFeedback = (text: string) => {
      setFeedbackRef.current({
        type: 'volume',
        text,
        id: Date.now()
      });
    };
    return () => {
      delete (window as any).__setShakaPlayerFeedback;
    };
  }, []);

  useEffect(() => {
    (window as any).__currentShakaAspectMode = aspectMode;
    return () => {
      delete (window as any).__currentShakaAspectMode;
    };
  }, [aspectMode]);

  // Check if standard or vendor-specific fullscreen mode is active
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFull = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setIsFullscreen(isFull);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  // Detect if the stream is a raw audio / FM Radio stream
  const isRawAudio = React.useMemo(() => {
    if (!channel.url) return false;
    const url = channel.url.toLowerCase();
    const group = (channel.group || '').toLowerCase();
    const name = (channel.name || '').toLowerCase();
    const id = (channel.id || '').toLowerCase();
    return url.includes('.aac') || 
           url.includes('.mp3') || 
           url.includes('.wav') || 
           url.includes('southradios') ||
           url.includes('listenon.in') ||
           url.includes('openstream') ||
           url.includes('aarenworld') ||
           url.includes('radioca.st') ||
           id.includes('southradios') ||
           group.includes('fm') || 
           group.includes('radio') || 
           group.includes('vaanam') ||
           name.includes('fm') || 
           name.includes('radio') || 
           name.includes('melodies');
  }, [channel]);

  // Check if the URL is a web player page rather than a direct stream manifest
  const channelUrl = channel.url || channel.stream_url || '';
  const isWebPage = channelUrl.includes('okwap.pages.dev') || 
                   channelUrl.includes('stream-link.org') ||
                   (channelUrl.includes('pages.dev') && !channelUrl.includes('.m3u8') && !channelUrl.includes('.mpd') && !channelUrl.includes('.dash'));

  // Proxy player (CineArena / Cineplyrios) strictly for FanCode, Sony Liv, and Sony Sports sections ONLY
  const isSonySports = React.useMemo(() => {
    return isSonySportsChannel(channel);
  }, [channel]);

  const sonyPlayerUrl = React.useMemo(() => {
    if (!isSonySports) return '';
    return getSonyPlayerUrl(channel);
  }, [isSonySports, channel]);

  const isIptvStream = React.useMemo(() => {
    return isIptvChannel(channel) || isSonyLivChannel(channel) || isTamilLocalChannel(channel) || isSriLankaChannel(channel) || isFancodeChannel(channel) || isHotstarChannel(channel);
  }, [channel]);

  // Clean direct stream URL and attach cookies if present
  const playableUrl = React.useMemo(() => {
    let rawUrl = unwrapWorkerProxyUrl(channel.url || channel.stream_url || '');
    if (!rawUrl) return '';

    // FanCode channels route through fc-master / fancode-proxy for Shaka Player
    const isFc = isFancodeChannel(channel);

    if (isFc) {
      const cleanFc = processFancodeUrl(rawUrl);
      if (!isStaticNoBackend() && !cleanFc.includes('vk10.lovable.app/api/public/proxy?u=') && cleanFc.match(/(1080p|720p|540p|480p|360p|240p)\.m3u8/)) {
        return getApiUrl(`/api/fc-master?url=${encodeURIComponent(cleanFc)}`);
      }
      return cleanFc;
    }

    // SonyLiv live events stream directly from the fetched URL without proxy wrapping
    const isSonyLiv = isSonyLivChannel(channel);

    if (isSonyLiv) {
      return rawUrl;
    }

    if (isHotstarChannel(channel) && !rawUrl.startsWith('/')) {
      return processHotstarUrl(rawUrl);
    }

    if (rawUrl.startsWith('/') && !rawUrl.startsWith('//') && !rawUrl.includes('api/stream-proxy') && !rawUrl.includes('api/sony-proxy')) {
      return getApiUrl(rawUrl);
    }

    // Clean duplicate slashes from malformed URLs
    let cleanUrl = rawUrl.replace(/:\/\//g, '___').replace(/\/+/g, '/').replace(/___/g, '://');
    if (/^http:\/\/sflex\.fun\//i.test(cleanUrl)) {
      cleanUrl = cleanUrl.replace(/^http:\/\//i, 'https://');
    }

    const liveJioCookie = typeof localStorage !== 'undefined' ? (localStorage.getItem('jio_live_cookie') || localStorage.getItem('jio_cookie') || '') : '';
    const effectiveCookie = resolveEffectiveStreamCookie(channel, cleanUrl, liveJioCookie, isFc);
    const isHotstar = isHotstarChannel(channel) || cleanUrl.toLowerCase().includes('hotstar.com') || cleanUrl.toLowerCase().includes('hotstarext.com');
    const isSflexUrl = cleanUrl.toLowerCase().includes('sflex.fun') || cleanUrl.toLowerCase().includes('sflex.live');

    // Attach cookie parameter to cleanUrl if provided and not already present (skip for Hotstar & sflex)
    if (effectiveCookie && !isHotstar && !isSflexUrl) {
      const cookieName = getTokenParamName(effectiveCookie);
      if (cookieName) {
        const freshValue = effectiveCookie.includes('=') ? effectiveCookie.substring(effectiveCookie.indexOf('=') + 1) : effectiveCookie;
        const inlineToken = extractInlineAuthToken(cleanUrl);
        if (cleanUrl.includes(`${cookieName}=`)) {
          if (inlineToken && isCookieExpired(inlineToken) && !isCookieExpired(effectiveCookie)) {
            const regex = new RegExp(`(${cookieName}=)[^&"'\\s;]+`);
            cleanUrl = cleanUrl.replace(regex, `$1${freshValue}`);
          }
        } else if (!inlineToken) {
          const separator = cleanUrl.includes('?') ? '&' : '?';
          cleanUrl = `${cleanUrl}${separator}${cookieName}=${freshValue}`;
        }
      } else if (!cleanUrl.includes(effectiveCookie)) {
        const separator = cleanUrl.includes('?') ? '&' : '?';
        cleanUrl = `${cleanUrl}${separator}${effectiveCookie}`;
      }
    }

    return cleanUrl;
  }, [channel.url, channel.stream_url, channel.cookie, channel.group, channel.name, channel.category, channel.source, channel.id, channel.referer, channel.userAgent, backendReadyTick]);

  const iptvPlayerUrl = React.useMemo(() => {
    if (!isIptvStream) return '';
    const targetUrl = playableUrl || channel.url || channel.stream_url || '';
    if (!targetUrl) return '';
    if (isSonyLivChannel(channel)) {
      if (isStaticNoBackend()) {
        return `/iptv-player.html?video=${encodeURIComponent(targetUrl)}&direct=${encodeURIComponent(targetUrl)}`;
      }
      const slivProxy = getApiUrl(maskStreamUrl(targetUrl, {
        cookie: channel.cookie || '',
        referer: channel.referer || 'https://www.sonyliv.com/',
        userAgent: channel.userAgent || '',
        origin: channel.origin || 'https://www.sonyliv.com'
      }));
      return `/iptv-player.html?video=${encodeURIComponent(targetUrl)}&proxy=${encodeURIComponent(slivProxy)}&direct=${encodeURIComponent(targetUrl)}`;
    }
    const isFc = isFancodeChannel(channel);
    if (isFc) {
      const rawFcUrl = unwrapWorkerProxyUrl(channel.url || channel.stream_url || targetUrl);
      const cleanFc = processFancodeUrl(rawFcUrl);
      const directFc = unwrapFancodeProxyUrl(rawFcUrl);
      if (isStaticNoBackend()) {
        return `/iptv-player.html?video=${encodeURIComponent(cleanFc)}&direct=${encodeURIComponent(directFc)}`;
      }
      const fcProxyUrl = cleanFc.match(/(1080p|720p|540p|480p|360p|240p)(?:\.|%2e)m3u8/i)
        ? getApiUrl(`/api/fc-master?url=${encodeURIComponent(cleanFc)}`)
        : getApiUrl(
            `/api/fancode-proxy?url=${encodeURIComponent(directFc)}` +
            (channel.cookie ? `&cookie=${encodeURIComponent(channel.cookie)}` : '') +
            (channel.referer ? `&ref=${encodeURIComponent(channel.referer)}` : '') +
            (channel.userAgent ? `&ua=${encodeURIComponent(channel.userAgent)}` : '')
          );
      return `/iptv-player.html?video=${encodeURIComponent(fcProxyUrl)}&proxy=${encodeURIComponent(fcProxyUrl)}&direct=${encodeURIComponent(directFc)}`;
    }
    const isHotstar = isHotstarChannel(channel);
    const proxyTarget = isHotstar ? unwrapHotstarProxyUrl(targetUrl) : targetUrl;
    if (isStaticNoBackend()) {
      return `/iptv-player.html?video=${encodeURIComponent(targetUrl)}&direct=${encodeURIComponent(proxyTarget)}`;
    }
    const proxyUrl = getApiUrl(maskStreamUrl(proxyTarget, {
      cookie: channel.cookie || '',
      referer: channel.referer || (isHotstar ? 'https://www.hotstar.com/' : ''),
      userAgent: channel.userAgent || (isHotstar ? 'Virat' : ''),
      origin: channel.origin || (isHotstar ? 'https://www.hotstar.com' : '')
    }));
    const playerVideoUrl = isHotstar ? proxyUrl : targetUrl;
    return `/iptv-player.html?video=${encodeURIComponent(playerVideoUrl)}&proxy=${encodeURIComponent(proxyUrl)}&direct=${encodeURIComponent(proxyTarget)}`;
  }, [isIptvStream, playableUrl, channel, backendReadyTick]);

  const isSonyRaw = channel.group?.toLowerCase() === 'sony' || 
                    channel.name?.toLowerCase().includes('sony') || 
                    channel.url?.toLowerCase().includes('sony') ||
                    channel.url?.toLowerCase().includes('sonyliv');

  const isSonyLiveEvent = React.useMemo(() => {
    const groupLower = (channel.group || '').toLowerCase();
    const nameLower = (channel.name || '').toLowerCase();
    const urlLower = (channel.url || '').toLowerCase();
    return groupLower === 'sony' && (
      channel.status === 'LIVE' || 
      channel.status === 'UPCOMING' ||
      nameLower.includes('[live]') || 
      nameLower.includes('[upcoming]') ||
      urlLower.includes('custom-upcoming') ||
      urlLower.includes('upcoming-match') ||
      urlLower.includes('sliv-live-events')
    );
  }, [channel]);

  const directChannelUrl = unwrapWorkerProxyUrl(channel.url || channel.stream_url || '');
  const isMpdChannel = Boolean(
    (channel as any).manifestType === 'mpd' ||
    directChannelUrl.toLowerCase().includes('.mpd') ||
    directChannelUrl.toLowerCase().includes('wdvlive')
  );
  const isHls = !isMpdChannel && (
    directChannelUrl.toLowerCase().includes('.m3u8') || 
    directChannelUrl.toLowerCase().includes('/hls/') || 
    directChannelUrl.toLowerCase().includes('.m3u')
  );

  const isTapmad = React.useMemo(() => isTapmadChannel(channel), [channel]);

  const isExplicitMpegTs = !isMpdChannel && !isHls && (
    /\.(ts)(\?|$)/i.test(directChannelUrl) ||
    /extension=ts\b/i.test(directChannelUrl) ||
    /\/live\.ts\b/i.test(directChannelUrl)
  );

  const isUpcoming = channel.status?.toUpperCase() === 'UPCOMING' || 
                      channel.url?.includes('upcoming-match') ||
                      channel.url?.includes('custom-upcoming');

  const needsFormatProbe = Boolean(
    directChannelUrl &&
    /^https?:\/\//i.test(directChannelUrl) &&
    !isUpcoming &&
    !isWebPage &&
    !isRawAudio &&
    !isSonySports &&
    !isIptvStream &&
    !isTapmad &&
    !isMpdChannel &&
    !isHls &&
    !isExplicitMpegTs &&
    !isFancodeChannel(channel) &&
    !isSonyLivChannel(channel) &&
    !isHotstarChannel(channel)
  );

  useEffect(() => {
    if (!needsFormatProbe) return;
    const setProbedIfChanged = (type: 'hls' | 'mpegts' | 'mpd' | 'mp4' | 'unknown') => {
      setProbedFormat(prev =>
        prev && prev.key === currentChannelFallbackKey && prev.type === type
          ? prev
          : { key: currentChannelFallbackKey, type }
      );
    };
    const cachedFmt = streamProbeClientCache.get(directChannelUrl);
    if (cachedFmt) {
      setProbedIfChanged(cachedFmt);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    waitForBackendCheck(1800).then(() => {
      if (cancelled) return;
      if (isStaticNoBackend()) {
        setProbedIfChanged('unknown');
        return;
      }
      timer = setTimeout(() => controller.abort(), 2500);
      fetch(getApiUrl(`/api/stream-probe?url=${encodeURIComponent(directChannelUrl)}`), { signal: controller.signal })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (cancelled) return;
          const detected = data?.type;
          const resolvedFmt: StreamProbeFormat =
            (detected === 'hls' || detected === 'mpegts' || detected === 'mpd' || detected === 'mp4') ? detected : 'unknown';
          if (resolvedFmt !== 'unknown' || data?.ok) {
            cacheProbedStreamFormat(directChannelUrl, resolvedFmt);
          }
          setProbedIfChanged(resolvedFmt);
        })
        .catch(() => {
          if (!cancelled) {
            setProbedIfChanged('unknown');
          }
        })
        .finally(() => {
          if (timer) clearTimeout(timer);
        });
    });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      controller.abort();
    };
  }, [needsFormatProbe, directChannelUrl, currentChannelFallbackKey]);

  const activeProbeType = (probedFormat && probedFormat.key === currentChannelFallbackKey) ? probedFormat.type : null;
  const isProbingStream = needsFormatProbe && activeProbeType === null;

  const useMpegTsPlayer = !isProbingStream && !isTapmad && !isSonySports && !isIptvStream && !isWebPage && !isRawAudio && !isUpcoming && !isMpdChannel && !isHlsFallbackActive && (
    isMpegTsFallbackActive ||
    isExplicitMpegTs ||
    activeProbeType === 'mpegts'
  );

  // Determine if we should use the HLS Native Player (hls.js)
  const useHlsNativePlayer = React.useMemo(() => {
    if (isProbingStream || useMpegTsPlayer || isTapmad || isSonySports || isIptvStream || isMpdChannel) {
      return false;
    }
    const lowerName = (channel.name || '').toLowerCase();
    const lowerUrl = directChannelUrl.toLowerCase();
    
    // Explicitly exclude Sony Sports Ten 4 Tamil so it streams in Shaka Player
    const isTen4Tamil = channel.id === 'sony-sports-ten-4-tamil' || 
                        lowerName.includes('sports ten 4 tamil') ||
                        lowerName.includes('sports 4 tamil') ||
                        lowerName.includes('ten 4 tamil') ||
                        (lowerName.includes('sony') && lowerName.includes('4') && lowerName.includes('tamil')) ||
                        lowerUrl.includes('ten4sd');

    if (isTen4Tamil) {
      return false;
    }

    // Sony Liv: MPD streams stream on Shaka Player, while HLS (.m3u8) matches stream in HlsNativePlayer
    const isSonyLiv = isSonyLivChannel(channel);

    if (isSonyLiv) {
      const isMpd = lowerUrl.includes('.mpd') || lowerUrl.includes('wdvlive') || Boolean(sanitizeDrmPart(channel.keyId) || sanitizeDrmPart(channel.key_id));
      if (isMpd) {
        return false;
      }
      return true;
    }

    const isCustomHls = channel.id === 'custom-url-stream' && isHls;
    
    const isIndVsZim = channel.id === 'ind-vs-zim' ||
                       (lowerName.includes('ind') && lowerName.includes('zim')) ||
                       (lowerName.includes('india') && lowerName.includes('zimbabwe')) ||
                       lowerUrl.includes('143351_english_hls');

    // FanCode section live event streams stream on HLS Native Player (Hls.js)
    const isFc = isFancodeChannel(channel);

    if (isFc) {
      return true;
    }

    if (isHlsFallbackActive) {
      return true;
    }

    // Generic HLS streams without ClearKey DRM play smoothly in HlsNativePlayer (Hls.js)
    const cleanLic = channel.licenseKey && channel.licenseKey.includes(':')
      ? channel.licenseKey.split(':').every(p => Boolean(sanitizeDrmPart(p)))
      : Boolean(sanitizeDrmPart(channel.licenseKey));
    const hasDrm = Boolean(
      cleanLic ||
      sanitizeDrmPart(channel.key_id) ||
      sanitizeDrmPart(channel.keyId) ||
      sanitizeDrmPart(channel.key) ||
      lowerUrl.includes('.mpd') ||
      lowerUrl.includes('wdvlive')
    );

    if ((isHls || activeProbeType === 'hls' || (activeProbeType === 'unknown' && !hasDrm)) && !hasDrm) {
      return true;
    }

    return isIndVsZim ||
           isCustomHls;
  }, [channel, directChannelUrl, isProbingStream, useMpegTsPlayer, activeProbeType, isTapmad, isHls, isMpdChannel, isSonySports, isIptvStream, isHlsFallbackActive]);

  // Detect if the channel belongs to Tamil Local
  const isTamilLocal = 
    channel.group?.toLowerCase().includes('tamil local') ||
    channel.name?.toLowerCase().includes('tamil local') ||
    channel.url?.toLowerCase().includes('tamil-local') ||
    channel.group?.toLowerCase() === 'tamil local';

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) {
        clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const updateStatus = (msg: string, isError = false) => {
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    setStatus({ text: msg, isError, opacity: 1 });
    if (!isError) {
      statusTimerRef.current = setTimeout(() => {
        setStatus(prev => prev.text === msg ? { ...prev, opacity: 0 } : prev);
      }, 4000);
    }
  };

  // Keyboard listener for main player (Shaka mode)
  useEffect(() => {
    if (isProbingStream || useMpegTsPlayer || isWebPage || useHlsNativePlayer || isUpcoming || isRawAudio || isSonySports || isIptvStream) {
      return;
    }

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const video = videoRef.current;
      if (!video) return;

      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (video.paused) {
          video.play().catch(() => {});
          setFeedback({ type: 'play', text: 'Play', id: Date.now() });
        } else {
          video.pause();
          setFeedback({ type: 'pause', text: 'Pause', id: Date.now() });
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        video.currentTime = Math.max(0, video.currentTime - 10);
        setFeedback({ type: 'rewind', text: '-10s', id: Date.now() });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10);
        setFeedback({ type: 'forward', text: '+10s', id: Date.now() });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        const newVol = Math.max(0, Math.min(1, Math.round((video.volume + 0.1) * 10) / 10));
        video.volume = newVol;
        video.muted = false;
        setFeedback({ type: 'volume', text: `${Math.round(newVol * 100)}%`, id: Date.now() });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        const newVol = Math.max(0, Math.min(1, Math.round((video.volume - 0.1) * 10) / 10));
        video.volume = newVol;
        if (newVol === 0) {
          video.muted = true;
          setFeedback({ type: 'mute', text: 'Muted', id: Date.now() });
        } else {
          video.muted = false;
          setFeedback({ type: 'volume', text: `${Math.round(newVol * 100)}%`, id: Date.now() });
        }
      } else if (e.key === 'f' || e.key === 'F' || e.code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        if (!isAnyFullscreen(video)) {
          requestVideoFullscreen(containerRef.current || document.documentElement, video);
          setFeedback({ type: 'fullscreen', text: 'Fullscreen', id: Date.now() });
        } else {
          exitVideoFullscreen(video);
          setFeedback({ type: 'fullscreen', text: 'Exit Fullscreen', id: Date.now() });
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
    };
  }, [isProbingStream, useMpegTsPlayer, isWebPage, useHlsNativePlayer, isUpcoming, isRawAudio, isSonySports, isIptvStream]);

  useEffect(() => {
    if (isProbingStream || useMpegTsPlayer || isWebPage || useHlsNativePlayer || isUpcoming || isRawAudio || isSonySports || isIptvStream) {
      setIsBuffering(prev => (prev ? false : prev));
      return;
    }
    setIsBuffering(prev => (prev ? prev : true));

    let isCancelled = false;
    let localPlayer: any = null;
    let localUi: any = null;

    const initPlayer = async () => {
      try {
        await waitForBackendCheck(1800);
        if (isCancelled) return;
        // Attach muxjs to window for Shaka's HLS TS transmuxing support
        const realMux = (muxjs as any)?.default || muxjs;
        if (typeof window !== 'undefined') {
          (window as any).muxjs = (window as any).muxjs || realMux;
          (window as any).mux = (window as any).mux || realMux;
        }

        let shakaModule: any;
        try {
          shakaModule = await import('shaka-player/dist/shaka-player.ui.js');
        } catch {
          await new Promise(resolve => setTimeout(resolve, 250));
          shakaModule = await import('shaka-player/dist/shaka-player.ui.js');
        }
        if (isCancelled) return;
        const shaka = shakaModule?.default || shakaModule;

        if (!videoRef.current || !containerRef.current) return;

        // Configure Shaka log level to suppress non-critical MediaSource internal debug/recovery logs
        if (shaka.log) {
          try {
            shaka.log.setLevel(shaka.log.Level.ERROR);
          } catch {}
        }

        // Install polyfills properly for wide browser support (MSE/EME)
        if (shaka.polyfill) {
          try {
            shaka.polyfill.installAll();
          } catch (e) {
            console.warn("Shaka polyfill install warning:", e);
          }
        }

        const isJioOrSony = (channel.group || '').toLowerCase() === 'sony' ||
                            (channel.group || '').toLowerCase() === 'jio' ||
                            (channel.category || '').toLowerCase() === 'sony' ||
                            (channel.category || '').toLowerCase() === 'jio' ||
                            String((channel as any).source || '').toLowerCase() === 'jio' ||
                            String(channel.id || '').toLowerCase().startsWith('jio-') ||
                            playableUrl.includes('jio.com') ||
                            playableUrl.includes('jiotv');
        if (isJioOrSony && !playableUrl.toLowerCase().includes('slivcdn.com')) {
          const inlineToken = extractInlineAuthToken(channel.url || channel.stream_url || playableUrl);
          const sfChannelCookie = getSfChannelCookie(channel, channel.url || channel.stream_url || playableUrl);
          const currentCookie = (sfChannelCookie && !isCookieExpired(sfChannelCookie))
            ? sfChannelCookie
            : ((channel.cookie && !isCookieExpired(channel.cookie))
                ? channel.cookie
                : ((inlineToken && !isCookieExpired(inlineToken))
                    ? inlineToken
                    : (typeof localStorage !== 'undefined' ? localStorage.getItem('jio_live_cookie') || localStorage.getItem('jio_cookie') : '')));
          if (!currentCookie || isCookieExpired(currentCookie)) {
            try {
              await Promise.race([
                fetchPrimaryCookie(true),
                new Promise(resolve => setTimeout(resolve, 3000))
              ]);
            } catch {}
          }
        }

        if (isCancelled) return;

        /* Shaka Player setup */
        if (!shaka.Player.isBrowserSupported()) {
          const videoEl = videoRef.current;
          const isMpdOnly = (isMpdChannel || playableUrl.toLowerCase().includes('.mpd') || playableUrl.toLowerCase().includes('wdvlive')) && !playableUrl.toLowerCase().includes('.m3u8');
          if (videoEl && !isMpdOnly && videoEl.canPlayType('application/vnd.apple.mpegurl')) {
            console.log("Shaka MSE not supported on this device/iOS Safari, switching to native video playback");
            const isHotstarNative = isHotstarChannel(channel) || playableUrl.toLowerCase().includes('hotstar.com') || playableUrl.toLowerCase().includes('hotstarext.com');
            const isSlivNative = isSonyLivChannel(channel) || playableUrl.toLowerCase().includes('slivcdn.com');
            const fallbackBaseUrl = isHotstarNative ? unwrapHotstarProxyUrl(playableUrl) : playableUrl;
            const proxyUrl = isStaticNoBackend()
              ? fallbackBaseUrl
              : getApiUrl(maskStreamUrl(fallbackBaseUrl, {
                  cookie: channel.cookie || '',
                  referer: channel.referer || (isHotstarNative ? 'https://www.hotstar.com/' : (isSlivNative ? 'https://www.sonyliv.com/' : '')),
                  userAgent: channel.userAgent || (isHotstarNative ? 'Virat' : ''),
                  origin: channel.origin || (isHotstarNative ? 'https://www.hotstar.com' : (isSlivNative ? 'https://www.sonyliv.com' : ''))
                }));
            const isAlreadyProxied =
              playableUrl.startsWith('/api/') ||
              playableUrl.includes('cineplyrios.pages.dev') ||
              playableUrl.includes('stream-through-spark.lovable.app') ||
              playableUrl.includes('cinearena.fun/proxy/universal.php') ||
              playableUrl.includes('vk10.lovable.app') ||
              playableUrl.includes('/api/public/proxy') ||
              playableUrl.includes('yashlivetv.fun') ||
              playableUrl.includes('m3u8-player-ashen.vercel.app') ||
              playableUrl.includes('premiumplugxproxy.lovable.app');
            const preferProxy = !isStaticNoBackend() && !isAlreadyProxied && (
              isSlivNative ||
              (typeof window !== 'undefined' && window.location.protocol === 'https:' && playableUrl.toLowerCase().startsWith('http://')) ||
              Boolean(channel.cookie || channel.referer || channel.userAgent || channel.origin)
            );
            let triedProxy = preferProxy || isStaticNoBackend();
            videoEl.controls = true;
            videoEl.src = preferProxy ? proxyUrl : (isSlivNative ? fallbackBaseUrl : playableUrl);
            videoEl.load();
            const tryPlay = () => {
              videoEl.play().catch(() => {
                videoEl.muted = true;
                videoEl.play().catch(() => {});
              });
            };
            videoEl.addEventListener('error', () => {
              if (!triedProxy && proxyUrl && videoEl.src !== proxyUrl) {
                triedProxy = true;
                videoEl.src = proxyUrl;
                videoEl.load();
                tryPlay();
              }
            }, { once: true });
            tryPlay();
            setIsBuffering(false);
            return;
          }
          updateStatus(isIOSDevice() && isMpdOnly
            ? "Encrypted DASH (.mpd) is unsupported on this iOS Safari version. Try GIO, IPTV, or HLS channels."
            : "Browser not supported!", true);
          setIsBuffering(false);
          return;
        }

        // Cleanly teardown any prior player or UI attached before creating a new one
        if (uiRef.current) {
          try {
            await uiRef.current.destroy();
          } catch {}
          uiRef.current = null;
        }
        if (playerRef.current) {
          try {
            await playerRef.current.unload();
            await playerRef.current.detach();
            await playerRef.current.destroy();
          } catch {}
          playerRef.current = null;
        }

        const videoEl = videoRef.current;
        const container = containerRef.current;
        
        // Ensure native controls are disabled and reset previous media source on element
        videoEl.controls = false;
        try {
          videoEl.pause();
          videoEl.removeAttribute('src');
          videoEl.srcObject = null;
          videoEl.load();
        } catch {}

        const player = new shaka.Player();
        localPlayer = player;
        playerRef.current = player;

        if (isCancelled) {
          await player.destroy();
          return;
        }

        await player.attach(videoEl);
        if (isCancelled) {
          await player.destroy();
          return;
        }

        // Hook player.selectAudioTrack to guarantee safeMargin=0, lock preferredAudio, and flush hardware audio decoder buffer
        if (typeof player.selectAudioTrack === 'function') {
          const origSelectAudioTrack = player.selectAudioTrack.bind(player);
          player.selectAudioTrack = (track: any, _safeMargin?: number) => {
            try {
              origSelectAudioTrack(track, 0);
            } catch (err) {
              console.warn('origSelectAudioTrack error:', err);
            }

            try {
              player.configure({
                preferredAudio: [{
                  language: track.language || '',
                  role: (track.roles && track.roles[0]) || '',
                  label: track.label || '',
                  channelCount: track.channelsCount || 0,
                  codec: '',
                  spatialAudio: track.spatialAudio || false
                }],
                preferredAudioLanguage: track.language || ''
              });
            } catch {}

            const video = player.getMediaElement() || videoEl;
            if (video && !video.paused) {
              try {
                const ct = video.currentTime;
                if (ct > 0.1) {
                  video.currentTime = ct + 0.04;
                }
              } catch {}
            }
          };
        }

        // Define and register the custom aspect ratio button for Shaka Player
        const ShakaElement = shaka.ui.Element;
        class AspectRatioButton extends ShakaElement {
          private button_: HTMLButtonElement;
          constructor(parent: HTMLElement, controls: any) {
            super(parent, controls);
            
            const button = document.createElement('button');
            button.classList.add('shaka-aspect-ratio-button');
            button.style.cursor = 'pointer';
            button.style.fontSize = '10px';
            button.style.fontFamily = 'monospace';
            button.style.fontWeight = '700';
            button.style.padding = '0 6px';
            button.style.height = '24px';
            button.style.lineHeight = '24px';
            button.style.color = '#d4d4d8'; // zinc-300
            button.style.backgroundColor = 'rgba(24, 24, 27, 0.8)'; // zinc-900/80
            button.style.border = '1px solid rgba(63, 63, 70, 0.5)'; // zinc-700/50
            button.style.borderRadius = '4px';
            button.style.transition = 'all 0.15s ease';
            button.style.margin = '0 4px';
            button.style.alignSelf = 'center';
            button.textContent = 'FIT';
            button.title = 'Aspect Ratio: Fit';
            
            button.addEventListener('mouseenter', () => {
              button.style.color = '#ffffff';
              button.style.borderColor = 'rgba(113, 113, 122, 0.8)'; // zinc-500
            });
            button.addEventListener('mouseleave', () => {
              button.style.color = '#d4d4d8';
              button.style.borderColor = 'rgba(63, 63, 70, 0.5)';
            });

            this.button_ = button;
            this.parent.appendChild(this.button_);

            let currentModeIdx = 0;
            const modes = ['fit', 'stretch', 'cover'] as const;
            const labels = ['FIT', 'STRETCH', 'FULL'] as const;

            // Initialize to parent's current aspectMode
            const currentMode = (window as any).__currentShakaAspectMode || 'fit';
            const index = modes.indexOf(currentMode);
            if (index !== -1) {
              currentModeIdx = index;
            }

            const updateAspect = (syncState: boolean) => {
              const mode = modes[currentModeIdx];
              button.textContent = labels[currentModeIdx];
              button.title = `Aspect Ratio: ${labels[currentModeIdx]}`;

              const video = controls.getVideo();
              if (video) {
                if (mode === 'stretch') {
                  video.style.setProperty('object-fit', 'fill', 'important');
                } else if (mode === 'cover') {
                  video.style.setProperty('object-fit', 'cover', 'important');
                } else {
                  video.style.setProperty('object-fit', 'contain', 'important');
                }
              }

              if (syncState && (window as any).__setShakaAspectMode) {
                (window as any).__setShakaAspectMode(mode);
              }
            };

            this.eventManager.listen(button, 'click', () => {
              currentModeIdx = (currentModeIdx + 1) % modes.length;
              updateAspect(true);
            });

            updateAspect(false);
          }
        }

        // Define and register the custom audio language selector for Shaka Player
        class AudioLanguageButton extends ShakaElement {
          private button_: HTMLButtonElement;
          private menu_: HTMLDivElement | null = null;
          private isOpen_: boolean = false;
          private outsideClickHandler_: ((e: MouseEvent) => void) | null = null;
          private startupTimers_: ReturnType<typeof setTimeout>[] = [];

          constructor(parent: HTMLElement, controls: any) {
            super(parent, controls);

            const formatLangLabel = (codeOrName: string): string => {
              if (!codeOrName) return 'Audio';
              const clean = codeOrName.trim().toLowerCase();
              const map: Record<string, string> = {
                hi: 'Hindi', hin: 'Hindi', hindi: 'Hindi',
                ta: 'Tamil', tam: 'Tamil', tamil: 'Tamil',
                te: 'Telugu', tel: 'Telugu', telugu: 'Telugu',
                en: 'English', eng: 'English', english: 'English',
                mr: 'Marathi', mar: 'Marathi', marathi: 'Marathi',
                bn: 'Bengali', ben: 'Bengali', bengali: 'Bengali',
                ml: 'Malayalam', mal: 'Malayalam', malayalam: 'Malayalam',
                kn: 'Kannada', kan: 'Kannada', kannada: 'Kannada',
                gu: 'Gujarati', guj: 'Gujarati', gujarati: 'Gujarati',
                pa: 'Punjabi', pan: 'Punjabi', punjabi: 'Punjabi',
                or: 'Odia', ori: 'Odia', odia: 'Odia',
                bho: 'Bhojpuri', bhojpuri: 'Bhojpuri',
                ur: 'Urdu', urd: 'Urdu', urdu: 'Urdu',
                as: 'Assamese', asm: 'Assamese', assamese: 'Assamese',
                sa: 'Sanskrit', san: 'Sanskrit', sanskrit: 'Sanskrit',
                ne: 'Nepali', nep: 'Nepali', nepali: 'Nepali',
                sin: 'Sinhala', sinhala: 'Sinhala',
                es: 'Spanish', spa: 'Spanish', spanish: 'Spanish',
                fr: 'French', fra: 'French', fre: 'French', french: 'French',
                de: 'German', deu: 'German', ger: 'German', german: 'German',
                ar: 'Arabic', ara: 'Arabic', arabic: 'Arabic',
                pt: 'Portuguese', por: 'Portuguese', portuguese: 'Portuguese',
                ru: 'Russian', rus: 'Russian', russian: 'Russian',
                ja: 'Japanese', jpn: 'Japanese', japanese: 'Japanese',
                ko: 'Korean', kor: 'Korean', korean: 'Korean',
                zh: 'Chinese', zho: 'Chinese', chi: 'Chinese', chinese: 'Chinese',
                und: 'Main Audio',
                qaa: 'Original Audio',
                default: 'Default Audio'
              };

              if (map[clean]) return map[clean];
              for (const [key, val] of Object.entries(map)) {
                if (key.length >= 3 && clean.includes(key)) return val;
              }
              return codeOrName.charAt(0).toUpperCase() + codeOrName.slice(1);
            };

            const formatShortLang = (codeOrName: string): string => {
              if (!codeOrName) return 'AUD';
              const full = formatLangLabel(codeOrName);
              if (full === 'Main Audio' || full === 'Default Audio' || full === 'Audio') return 'AUD';
              return full.slice(0, 3).toUpperCase();
            };

            // Main Control Bar Button
            const button = document.createElement('button');
            button.classList.add('shaka-audio-language-button');
            button.style.cursor = 'pointer';
            button.style.fontSize = '10px';
            button.style.fontFamily = 'monospace';
            button.style.fontWeight = '700';
            button.style.padding = '0 6px';
            button.style.height = '24px';
            button.style.lineHeight = '24px';
            button.style.color = '#d4d4d8'; // zinc-300
            button.style.backgroundColor = 'rgba(24, 24, 27, 0.8)'; // zinc-900/80
            button.style.border = '1px solid rgba(63, 63, 70, 0.5)'; // zinc-700/50
            button.style.borderRadius = '4px';
            button.style.transition = 'all 0.15s ease';
            button.style.margin = '0 4px';
            button.style.alignSelf = 'center';
            button.style.display = 'none'; // Shown when multi-audio available
            button.textContent = 'AUD';
            button.title = 'Audio Language (Click to select track)';

            button.addEventListener('mouseenter', () => {
              button.style.color = '#ffffff';
              button.style.borderColor = 'rgba(113, 113, 122, 0.8)';
            });
            button.addEventListener('mouseleave', () => {
              if (!this.isOpen_) {
                button.style.color = '#d4d4d8';
                button.style.borderColor = 'rgba(63, 63, 70, 0.5)';
              }
            });

            this.button_ = button;
            this.parent.appendChild(this.button_);

            // Query all available audio tracks across player APIs
            const getNormalizedAudioTracks = () => {
              try {
                const p = controls.getPlayer();
                if (!p) return [];
                const rawAudioTracks = typeof p.getAudioTracks === 'function' ? (p.getAudioTracks() || []) : [];
                if (rawAudioTracks.length > 0) {
                  return rawAudioTracks.map((at: any, index: number) => {
                    const langCode = at.language || '';
                    const labelStr = at.label || '';
                    const disp = labelStr ? formatLangLabel(labelStr) : (langCode ? formatLangLabel(langCode) : `Track ${index + 1}`);
                    return {
                      id: at.id !== undefined ? at.id : index,
                      language: langCode,
                      label: labelStr,
                      displayName: disp,
                      channelsCount: at.channelsCount,
                      spatialAudio: !!at.spatialAudio,
                      active: !!at.active,
                      rawTrack: at
                    };
                  });
                }

                // Fallback: examine variant tracks if getAudioTracks is empty
                const variantTracks = typeof p.getVariantTracks === 'function' ? (p.getVariantTracks() || []) : [];
                const seenKeys = new Set<string>();
                const list: any[] = [];
                variantTracks.forEach((v: any, index: number) => {
                  const key = v.audioId != null ? `id_${v.audioId}` : (v.language || v.label || `idx_${index}`);
                  if (!seenKeys.has(key)) {
                    seenKeys.add(key);
                    const langCode = v.language || v.audioLanguage || '';
                    const labelStr = v.label || v.audioLabel || '';
                    const disp = labelStr ? formatLangLabel(labelStr) : (langCode ? formatLangLabel(langCode) : `Track ${list.length + 1}`);
                    list.push({
                      id: v.audioId != null ? v.audioId : index,
                      language: langCode,
                      label: labelStr,
                      displayName: disp,
                      channelsCount: v.channelsCount,
                      spatialAudio: !!v.spatialAudio,
                      active: !!v.active,
                      rawVariant: v
                    });
                  }
                });
                return list;
              } catch {
                return [];
              }
            };

            // Switch audio track function
            const switchAudioTrack = (track: any) => {
              try {
                const player = controls.getPlayer();
                if (!player) return;

                // 1. Direct audio track selection
                if (track.rawTrack && typeof player.selectAudioTrack === 'function') {
                  player.selectAudioTrack(track.rawTrack, 0);
                } else if (track.rawVariant && typeof player.selectVariantTrack === 'function') {
                  player.selectVariantTrack(track.rawVariant, /* clearBuffer= */ true, /* safeMargin= */ 0);
                }

                // 2. Configure preferredAudio so adaptation criteria locks the selected language
                try {
                  player.configure({
                    preferredAudio: [{
                      language: track.language || '',
                      role: (track.rawTrack?.roles && track.rawTrack.roles[0]) || '',
                      label: track.label || '',
                      channelCount: track.channelsCount || 0,
                      codec: '',
                      spatialAudio: track.spatialAudio || false
                    }],
                    preferredAudioLanguage: track.language || ''
                  });
                } catch {}

                // 3. Force browser MSE audio decoder buffer flush with small seek
                const video = controls.getVideo() || videoRef.current;
                if (video && !video.paused) {
                  try {
                    const ct = video.currentTime;
                    if (ct > 0.1) {
                      video.currentTime = ct + 0.04;
                    }
                  } catch {}
                }

                // 4. Update HUD feedback
                if (typeof (window as any).__setShakaPlayerFeedback === 'function') {
                  (window as any).__setShakaPlayerFeedback(`Audio: ${track.displayName}`);
                }

                // 5. Refresh UI
                updateAudioBtn();
              } catch (err) {
                console.error('Audio switch error:', err);
              }
            };

            // Update button label and visibility
            const updateAudioBtn = () => {
              try {
                const tracks = getNormalizedAudioTracks();
                if (tracks.length > 1) {
                  button.style.display = 'inline-flex';
                  button.style.alignItems = 'center';
                  button.style.justifyContent = 'center';
                  
                  const active = tracks.find((t: any) => t.active) || tracks[0];
                  const code = active.language || active.label || '';
                  button.textContent = formatShortLang(code);
                  button.title = `Audio: ${active.displayName} (${tracks.length} tracks available)`;

                  if (this.isOpen_) {
                    renderMenu();
                  }
                } else {
                  button.style.display = 'none';
                  this.closeMenu();
                }
              } catch {}
            };

            // Create and render Audio Menu Dropdown
            const renderMenu = () => {
              try {
                const tracks = getNormalizedAudioTracks();
                if (tracks.length <= 1) {
                  this.closeMenu();
                  return;
                }

                if (!this.menu_) {
                  const menuEl = document.createElement('div');
                  menuEl.classList.add('shaka-audio-language-menu');
                  menuEl.style.position = 'absolute';
                  menuEl.style.bottom = '46px';
                  menuEl.style.backgroundColor = 'rgba(15, 15, 20, 0.96)';
                  menuEl.style.backdropFilter = 'blur(16px)';
                  menuEl.style.border = '1px solid rgba(255, 255, 255, 0.15)';
                  menuEl.style.borderRadius = '8px';
                  menuEl.style.padding = '4px 0';
                  menuEl.style.minWidth = '150px';
                  menuEl.style.boxShadow = '0 12px 30px rgba(0, 0, 0, 0.8)';
                  menuEl.style.zIndex = '1000';
                  menuEl.style.display = 'flex';
                  menuEl.style.flexDirection = 'column';

                  const controlsContainer = controls.getControlsContainer();
                  if (controlsContainer) {
                    controlsContainer.appendChild(menuEl);
                  } else {
                    this.parent.appendChild(menuEl);
                  }
                  this.menu_ = menuEl;
                }

                // Position the menu horizontally above the button
                const btnRect = this.button_.getBoundingClientRect();
                const containerRect = controls.getControlsContainer().getBoundingClientRect();
                const offsetLeft = btnRect.left - containerRect.left;
                const maxLeft = containerRect.width - 165;
                const leftPos = Math.max(8, Math.min(offsetLeft - 50, maxLeft));
                this.menu_.style.left = `${leftPos}px`;
                this.menu_.style.display = 'flex';

                // Build menu items
                this.menu_.innerHTML = '';

                // Header
                const header = document.createElement('div');
                header.style.padding = '6px 12px';
                header.style.fontSize = '10px';
                header.style.fontWeight = '700';
                header.style.color = '#a1a1aa';
                header.style.textTransform = 'uppercase';
                header.style.letterSpacing = '0.05em';
                header.style.borderBottom = '1px solid rgba(255, 255, 255, 0.08)';
                header.style.marginBottom = '2px';
                header.style.display = 'flex';
                header.style.alignItems = 'center';
                header.style.justifyContent = 'space-between';
                header.innerHTML = `<span>Audio Tracks</span><span style="color: #ef4444; font-size: 9px; font-weight: bold;">${tracks.length}</span>`;
                this.menu_.appendChild(header);

                // Track items
                tracks.forEach((track: any) => {
                  const item = document.createElement('button');
                  item.style.display = 'flex';
                  item.style.alignItems = 'center';
                  item.style.justifyContent = 'space-between';
                  item.style.width = '100%';
                  item.style.padding = '7px 12px';
                  item.style.fontSize = '12px';
                  item.style.textAlign = 'left';
                  item.style.cursor = 'pointer';
                  item.style.border = 'none';
                  item.style.transition = 'background 0.15s ease, color 0.15s ease';
                  item.style.fontFamily = 'inherit';

                  const isActive = !!track.active;
                  if (isActive) {
                    item.style.backgroundColor = 'rgba(239, 68, 68, 0.15)';
                    item.style.color = '#ef4444';
                    item.style.fontWeight = '600';
                  } else {
                    item.style.backgroundColor = 'transparent';
                    item.style.color = '#e4e4e7';
                    item.style.fontWeight = '400';
                  }

                  item.addEventListener('mouseenter', () => {
                    if (!isActive) {
                      item.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
                      item.style.color = '#ffffff';
                    }
                  });
                  item.addEventListener('mouseleave', () => {
                    if (!isActive) {
                      item.style.backgroundColor = 'transparent';
                      item.style.color = '#e4e4e7';
                    }
                  });

                  const channelSuffix = track.channelsCount === 6 ? '5.1' : (track.channelsCount === 2 ? 'Stereo' : '');
                  item.innerHTML = `
                    <div style="display: flex; align-items: center; gap: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                      <span style="color: #ef4444; font-weight: bold; width: 12px; font-size: 11px;">${isActive ? '✓' : ''}</span>
                      <span>${track.displayName}</span>
                    </div>
                    ${channelSuffix ? `<span style="font-size: 9px; color: #71717a; margin-left: 6px; text-transform: uppercase;">${channelSuffix}</span>` : ''}
                  `;

                  item.addEventListener('click', (e) => {
                    e.stopPropagation();
                    switchAudioTrack(track);
                    this.closeMenu();
                  });

                  this.menu_!.appendChild(item);
                });

                this.isOpen_ = true;
                button.style.borderColor = '#ef4444';
                button.style.color = '#ef4444';
              } catch (err) {
                console.warn('renderMenu error:', err);
              }
            };

            this.closeMenu = () => {
              if (this.menu_) {
                this.menu_.style.display = 'none';
              }
              this.isOpen_ = false;
              button.style.borderColor = 'rgba(63, 63, 70, 0.5)';
              button.style.color = '#d4d4d8';
            };

            // Toggle menu on button click
            this.eventManager.listen(button, 'click', (e: MouseEvent) => {
              e.stopPropagation();
              if (this.isOpen_) {
                this.closeMenu();
              } else {
                renderMenu();
              }
            });

            // Close on click outside
            this.outsideClickHandler_ = (e: MouseEvent) => {
              if (this.isOpen_ && this.menu_ && !button.contains(e.target as Node) && !this.menu_.contains(e.target as Node)) {
                this.closeMenu();
              }
            };
            (this.outsideClickHandler_ as any).__streamliveInternal = true;
            document.addEventListener('click', this.outsideClickHandler_);

            // Event listeners on player
            const p = controls.getPlayer();
            if (p) {
              this.eventManager.listen(p, 'trackschanged', updateAudioBtn);
              this.eventManager.listen(p, 'adaptation', updateAudioBtn);
              this.eventManager.listen(p, 'variantchanged', updateAudioBtn);
            }

            // Checks on startup
            this.startupTimers_.push(
              setTimeout(updateAudioBtn, 1000),
              setTimeout(updateAudioBtn, 3000),
              setTimeout(updateAudioBtn, 5000)
            );
          }

          public closeMenu() {
            if (this.menu_) {
              this.menu_.style.display = 'none';
            }
            this.isOpen_ = false;
            if (this.button_) {
              this.button_.style.borderColor = 'rgba(63, 63, 70, 0.5)';
              this.button_.style.color = '#d4d4d8';
            }
          }

          async destroy() {
            this.startupTimers_.forEach(t => clearTimeout(t));
            this.startupTimers_ = [];
            if (this.outsideClickHandler_) {
              document.removeEventListener('click', this.outsideClickHandler_);
            }
            if (this.menu_ && this.menu_.parentNode) {
              this.menu_.parentNode.removeChild(this.menu_);
            }
            try {
              await super.destroy();
            } catch {}
          }
        }

        try {
          shaka.ui.Controls.registerElement('aspect_ratio', {
            create(parent: HTMLElement, controls: any) {
              return new AspectRatioButton(parent, controls);
            }
          });
        } catch (e) {
          // If already registered, ignore error
        }

        try {
          shaka.ui.Controls.registerElement('audio_language', {
            create(parent: HTMLElement, controls: any) {
              return new AudioLanguageButton(parent, controls);
            }
          });
        } catch (e) {
          // If already registered, ignore error
        }

        const ui = new shaka.ui.Overlay(player, container, videoEl);
        localUi = ui;
        uiRef.current = ui;

        if (isCancelled) {
          await ui.destroy();
          await player.destroy();
          return;
        }

        ui.configure({
          controlPanelElements: [
            "play_pause", 
            "volume",
            "time_and_duration", 
            "spacer", 
            "audio_language",
            "aspect_ratio",
            "quality", 
            "language",
            "picture_in_picture", 
            "fullscreen"
          ],
          overflowMenuButtons: [
            "language",
            "quality",
            "aspect_ratio",
            "playback_rate",
            "picture_in_picture"
          ],
          seekBarColors: { base: "rgba(255,255,255,0.3)", buffered: "rgba(255,255,255,0.6)", played: "#ff2222" },
          volumeBarColors: { base: "rgba(255,255,255,0.3)", level: "#ff2222" }
        });

        // Setup Player config
        const ALL_ZEE_KEYS: Record<string, string> = {
          "ed068cf84f0640ccbc7c0e395c0a272e": "bb722190f2bb446391020411a7d0828b",
          "65c3633157574361b191059e46e72968": "78450b11381340c297d96c13183d3744",
          "4023613457774cbeb71a62c339970e63": "1c3e9fce5f014542be9cd1f749181204",
          "67d18634ccb04875875c60fb8d9caaba": "99a66471c09e4b8a8dc39a0de6803f75",
          "26df86eeebb04d7fbc45c948f76e81fd": "5f3a23f1a73c4c96ababce5fffe7b06b",
          "f56beaac9f124616872c741c9ce4fa4e": "5d40a903238f4ad98abbed1877d4e3d1",
          "e61523260c614746b25b9a5523fe9a39": "72ddbf37f76f49acbb8e140e7279e7a1",
          "812411cba8bc42c79eb2b19cd78ad3f3": "468a0b8d3d5d42d8a5c41bb875390a74",
          "9d7a1917ee3244d198193cdd1ff1feae": "3c3e8d0259f748f1830f713a769760e7",
          "f081f32756374c3d8265e1a1e029614e": "356a3a6d8ce34d49a84ad464b20b1a3e",
          "de8045e9f0fb4d03845dcc4a8bd7712a": "6807bd09bda34ada83152908192af6d6",
          "8dea532cabfe4f71ba20f62310e7949f": "7a214a974e4f4d1d9bb66364d5f0cb92",
          "50e714b65ead453cbfab9b20bed5c79d": "bc08e108b9ee4f65b99cb9dad9532f3f",
          "1ce5cd75a6ad44a38a7d1b8dbaf9c330": "657fc8e7d533456cb0644fe03458a4b2",
          "1df83e058b864da896c9288eef63b113": "fc32f26239054b56aab48225305598fe",
          "2a8d6c938ea647248f7a10eedc39f097": "7d81feb84ed84bd88fdc5ca9de3c16da",
          "e1ec6098b5014ac7aae0b37f72d5e85e": "c04950f25d8e4107a96e828e7911e53b",
          "7b40effc75794cb9a3498c376f71cd9a": "0d4e3e7dac2d58b93bf819a72fe8d510",
          "10616d7c4bee41f1825bd805c6295172": "dc85f2112f63477fb39fc149493c49be",
          "bef87892e58c446d893b16a848703b70": "51959fcbc8fe4091b570ba254bf749ae",
          "f0fb14eebe474a6ab74c8301d55a7224": "f9f8b2e30704458b8db844a285ce32be",
          "86edec9e3b7d4042a4d4a1ca14f847ee": "9def4315f0004019a3705bcb3cf30ca3",
          "ec8cb7b1b9505fea9ff1015b45991f93": "03fe78d2402fe22a47eb55f2cce8a85b",
          "2aea84bae39054cbbc86ace8a08bac37": "146d2414142edb746f82d71459274d39",
          "937e3af54bd55ef4b862296e0319bb80": "8868db6c5e57e4330e9304d18745ea5f"
        };

        const cleanHex = (str: string | undefined | null): string => {
          if (!str) return '';
          let cleaned = str.trim().replace(/[^0-9a-fA-F]/g, '');
          if (cleaned.length % 2 !== 0) {
            cleaned = '0' + cleaned;
          }
          return cleaned.toLowerCase();
        };

        const base64ToHex = (b64: string): string => {
          try {
            let normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
            while (normalized.length % 4 !== 0) {
              normalized += '=';
            }
            const bin = atob(normalized);
            let hex = '';
            for (let i = 0; i < bin.length; i++) {
              const code = bin.charCodeAt(i).toString(16);
              hex += code.length === 1 ? '0' + code : code;
            }
            return hex.toLowerCase();
          } catch {
            return '';
          }
        };

        const decodeKeyOrHex = (str: string | undefined | null): string => {
          if (!str) return '';
          str = sanitizeDrmPart(str);
          if (!str) return '';
          if (str.startsWith('{') && str.includes('"k"')) {
            try {
              const parsed = JSON.parse(str);
              if (parsed.keys && parsed.keys[0]) {
                const k = parsed.keys[0].k;
                return base64ToHex(k);
              }
            } catch {}
          }
          if (/^[A-Za-z0-9+/=_-]{22,24}$/.test(str) && !/^[0-9a-fA-F]{32}$/.test(str)) {
            const h = base64ToHex(str);
            if (h && h.length === 32) return h;
          }
          return cleanHex(str);
        };

        const ALL_SONY_KEYS: Record<string, string> = {
          "3525c924e54154b39533d86b1c7a428a": "8548b566fc6608a7d3bd601ee5f3d889",
          "91fce77f2f8056f084ed961c7ebe86ed": "8214bd5eb6c21444e8ea644824affd79",
          "111e6908b965566e97139efddf7ef459": "c87903abbc052e1f21e51ebd928d9cb1",
          "8cb7b40cefe053ea91895e3194bb9912": "467cf6d740b7212fcfc648644fb79943",
          "3394be91407c5fe99d784d2f2d6d4a12": "58665e1df41f9f22ed73c56384bb3f51",
          "671ce7c8ccc95e0a95cba0d12831d12e": "175d284c9647b6feb379e7c1650a4f82",
          "68318f7c97c55ba6ab8d0398a88fed3e": "d312fb3325b4eb9462b4a0d2b6794adf",
          "0df5f800775c5979ab8aeaff28ee674b": "47dd1b9c8d4049760059aab27bddf1cb",
          "494a8a050ecc5a22adab6dc304ead1b4": "9b3bbf2ccb71a876a2bbeb9cde00d7bf",
          "d2d8709de11d5955b60c57d3c955733e": "7655200b24bf82808fb8addf2f02847b",
          "17baf7d2f243c3aa85f5203137aad6da": "15d0fb6df895c4d18368f5058f207511",
          "041a2752e99f5c6c8d4835fe221e16de": "73bc7d13c8beb7aa7f798e717544e005",
          "f223cf2122d7510da9fcec6e523ffba1": "c55848470f58d3bd934fbfe844522b0e",
          "ba4d9b38517552de9654d3652d27933b": "31e7cbf3d289d3116386457ed8bac3a2",
          "9d2bfb4c9aa45ac488bd92ec0e351217": "c980b395f0be528c4233417ef6305274",
          "7d1893ecbbef5872a37dfadbbc304bb9": "dcbcecbf01a838c3336d732a40296efb",
          "18e4c354db7c506d996698caeced99d0": "bba5064a2c162761bb92a15170c88b75",
          "1ff1fe6b2519562ca3a28602592cd547": "d43132eca3cefc4e29ca8fe548a0638b",
          "5b5b4b88f3005b0489034d25478292eb": "a401861fb99d6e41c9d9e309ca9837b3",
          "336eb0b114415971a745af85368c8a7c": "4dc9974ddfec2c6da275acd6d617661b",
          "70ce79e941ac5b308f3fd8fc171fa3f7": "f20bf73b9339106ce55484c1d9822cfd",
          "ea3ad98932fd5df5ab26e5e845e4b941": "86b6dd76818b8fa7a0bbd0f6113d65b0",
          "0d533dd92ca057ce85910fbb98be77d5": "442690c7c5852ca7c63b63d483ab6bc3",
          "1552919e6aab593486923334022a0adc": "5365d8f2afcfbfeccfbff08db7f671fe",
          "08855f130a055b2bbc9e6be66fd0f612": "975ee9573958379452d7952377f687ff",
          "a27b652e1c7d5dd2b752da161317168a": "6c93d6b6fca86a51db17c05ddc800710",
          "86e244777be6557495fe10012d75fa5e": "b5366f113c0947a885edff34e98db643",
          "271a8e6c5d9d5696a11c474a5c18371c": "d6e2ece0c28b900dc6a868991cdf2517",
          "e28fc2f196045ad5a74c7eee8e4973f3": "41e9517d0be1f231017a04ad93a866a1"
        };

        const isZee = (channel.group || '').toLowerCase() === 'zee' || 
                      (channel.category || '').toLowerCase() === 'zee' ||
                      (channel.name || '').toLowerCase().includes('zee');
        const isSony = (channel.group || '').toLowerCase() === 'sony' || 
                       (channel.category || '').toLowerCase() === 'sony' ||
                       (channel.name || '').toLowerCase().includes('sony');

        const isTnt = isTntChannel(channel) ||
                      (channel.category || '').toLowerCase().includes('tnt') ||
                      (channel.group || '').toLowerCase().includes('tnt') ||
                      (channel.name || '').toLowerCase().includes('tnt') ||
                      (channel.id && channel.id.startsWith('tnt-'));

        const isStar = (channel.category || '').toLowerCase() === 'star' ||
                       (channel.group || '').toLowerCase() === 'star' ||
                       String((channel as any).source || '').toLowerCase() === 'star' ||
                       (channel.id && channel.id.startsWith('star-'));

        const activeClearKeys: Record<string, string> = {};

        let rawKeyId = channel.keyId || channel.key_id || (channel as any).kid || (channel as any).keyid;
        let rawKey = channel.key || channel.key_val || (channel as any).keyval || (channel as any).keyValue;

        // Support sportlink array of "kid:k" pairs
        if (Array.isArray((channel as any).sportlink)) {
          (channel as any).sportlink.forEach((pair: string) => {
            if (typeof pair === 'string' && pair.includes(':')) {
              const [kId, kVal] = pair.split(':');
              const dId = decodeKeyOrHex(kId);
              const dVal = decodeKeyOrHex(kVal);
              if (dId && dVal) activeClearKeys[dId] = dVal;
            }
          });
        }

        // Support multiple comma-separated key pairs in key attribute (e.g. kid:k,kid2:k2)
        if (typeof rawKey === 'string' && rawKey.includes(',')) {
          rawKey.split(',').forEach((chunk: string) => {
            if (chunk.includes(':')) {
              const [kId, kVal] = chunk.split(':');
              const dId = decodeKeyOrHex(kId);
              const dVal = decodeKeyOrHex(kVal);
              if (dId && dVal) activeClearKeys[dId] = dVal;
            }
          });
        }

        if (!rawKeyId && !rawKey && !channel.licenseKey) {
          const fullUrl = channel.url || channel.stream_url || '';
          if (fullUrl.includes('drmLicense=')) {
            const drmMatch = fullUrl.match(/drmLicense=([0-9a-fA-F]+):([0-9a-fA-F]+)/);
            if (drmMatch) {
              rawKeyId = drmMatch[1];
              rawKey = drmMatch[2];
            }
          }
        }

        if (channel.licenseKey) {
          if (!channel.licenseKey.startsWith('http')) {
            if (channel.licenseKey.includes(',')) {
              channel.licenseKey.split(',').forEach((chunk: string) => {
                if (chunk.includes(':')) {
                  const [kId, kVal] = chunk.split(':');
                  const dId = decodeKeyOrHex(kId);
                  const dVal = decodeKeyOrHex(kVal);
                  if (dId && dVal) activeClearKeys[dId] = dVal;
                }
              });
            } else {
              const parts = channel.licenseKey.split(':');
              if (parts.length >= 2) {
                const keyId = decodeKeyOrHex(parts[0]);
                const key = decodeKeyOrHex(parts[1]);
                if (keyId && key) {
                  activeClearKeys[keyId] = key;
                }
              }
            }
          }
        }

        if (rawKeyId && rawKey) {
          const keyId = decodeKeyOrHex(rawKeyId);
          const key = decodeKeyOrHex(rawKey);
          if (keyId && key && !activeClearKeys[keyId]) {
            activeClearKeys[keyId] = key;
          }
        }

        const rawHttpLicUrl = (channel.licenseKey && /^https?:\/\//i.test(channel.licenseKey))
          ? channel.licenseKey
          : ((channel as any).licenseUrl && /^https?:\/\//i.test((channel as any).licenseUrl))
            ? (channel as any).licenseUrl
            : null;
        const httpLicUrl = rawHttpLicUrl
          ? (/^http:\/\/sflex\.(?:fun|live)\//i.test(rawHttpLicUrl) ? rawHttpLicUrl.replace(/^http:\/\//i, 'https://') : rawHttpLicUrl)
          : null;

        let resolvedPlayableUrl = playableUrl;
        let resolvedSflexCookie = '';
        const needsSflexResolve = resolvedPlayableUrl.toLowerCase().includes('sflex.fun') || resolvedPlayableUrl.toLowerCase().includes('sflex.live');

        if (!isStaticNoBackend() && ((httpLicUrl && Object.keys(activeClearKeys).length === 0) || needsSflexResolve)) {
          try {
            const [licRes, sflexRes]: [any, any] = await Promise.all([
              (httpLicUrl && Object.keys(activeClearKeys).length === 0)
                ? fetch(getApiUrl(`/api/hotstar-license?url=${encodeURIComponent(httpLicUrl)}`))
                    .then(r => (r.ok ? r.json() : null))
                    .catch(() => null)
                : Promise.resolve(null),
              needsSflexResolve
                ? fetch(getApiUrl(`/api/resolve-sflex?url=${encodeURIComponent(resolvedPlayableUrl)}`))
                    .then(r => (r.ok ? r.json() : null))
                    .catch(() => null)
                : Promise.resolve(null)
            ]);
            if (isCancelled) return;
            if (sflexRes?.url) {
              resolvedPlayableUrl = sflexRes.url;
            }
            if (sflexRes?.cookie) {
              resolvedSflexCookie = sflexRes.cookie;
            }
            if (licRes && typeof licRes === 'object') {
              if (licRes.clearKeys && typeof licRes.clearKeys === 'object') {
                for (const [kId, kVal] of Object.entries(licRes.clearKeys)) {
                  const dId = decodeKeyOrHex(String(kId));
                  const dVal = decodeKeyOrHex(String(kVal));
                  if (dId && dVal) activeClearKeys[dId] = dVal;
                }
              }
              if (Array.isArray(licRes.keys)) {
                for (const kItem of licRes.keys) {
                  const dId = decodeKeyOrHex(kItem?.kid);
                  const dVal = decodeKeyOrHex(kItem?.k);
                  if (dId && dVal) activeClearKeys[dId] = dVal;
                }
              }
              if (licRes.keyId && licRes.key) {
                const dId = decodeKeyOrHex(licRes.keyId);
                const dVal = decodeKeyOrHex(licRes.key);
                if (dId && dVal && !activeClearKeys[dId]) activeClearKeys[dId] = dVal;
              }
            }
          } catch {}
        }

        const isTapmadStream = isTapmadChannel(channel);
        const hasExplicitClearKeys = Object.keys(activeClearKeys).length > 0;
        // Only merge fallback key dictionaries when the channel itself didn't supply explicit ClearKeys
        if (!hasExplicitClearKeys && !httpLicUrl && !isTapmadStream) {
          if (isZee) {
            Object.assign(activeClearKeys, ALL_ZEE_KEYS);
          }
          if (isSony) {
            Object.assign(activeClearKeys, ALL_SONY_KEYS);
          }
          if (isTnt) {
            Object.assign(activeClearKeys, ALL_TNT_KEYS);
          }
          if (!isZee && !isSony && !isTnt) {
            Object.assign(activeClearKeys, ALL_ZEE_KEYS, ALL_SONY_KEYS, ALL_TNT_KEYS);
          }
        }

        let drmConfig: any = {};
        if (Object.keys(activeClearKeys).length > 0) {
          drmConfig.clearKeys = activeClearKeys;
          drmConfig.preferredKeySystems = ['org.w3.clearkey'];
          drmConfig.retryParameters = {
            maxAttempts: 2,
            baseDelay: 400,
            backoffFactor: 2,
            fuzzFactor: 0.3,
            timeout: 8000
          };
        } else if (httpLicUrl) {
          drmConfig.servers = { 'org.w3.clearkey': httpLicUrl };
        }

        const rawTarget = channel.url || channel.stream_url || playableUrl;
        const isFcStream = (channel.group || '').toLowerCase() === 'fc' ||
                           (channel.category || '').toLowerCase() === 'fc' ||
                           (channel.source || '').toLowerCase() === 'fc' ||
                           Boolean(channel.id && channel.id.startsWith('fc-')) ||
                           playableUrl.includes('fancode') ||
                           playableUrl.includes('flive') ||
                           playableUrl.includes('fc-master');
        const isMpd = !isFcStream && (
          isMpdChannel ||
          playableUrl.toLowerCase().includes('.mpd') ||
          playableUrl.toLowerCase().includes('wdvlive') ||
          rawTarget.toLowerCase().includes('.mpd') ||
          rawTarget.toLowerCase().includes('wdvlive') ||
          (channelUrl && (channelUrl.toLowerCase().includes('mpd') || channelUrl.toLowerCase().includes('wdvlive')))
        );
        const isM3U8 = isFcStream || (!isMpd && (playableUrl.toLowerCase().includes('.m3u8') || rawTarget.toLowerCase().includes('.m3u8') || (channelUrl && channelUrl.toLowerCase().includes('m3u8'))));
        const mimeType = isMpd ? 'application/dash+xml' : (isM3U8 ? 'application/x-mpegurl' : undefined);

        player.configure({
          drm: drmConfig,
          manifest: {
            defaultPresentationDelay: isMpd ? 5 : 3,
            retryParameters: {
              maxAttempts: 3,
              baseDelay: 250,
              backoffFactor: 1.5,
              fuzzFactor: 0.25,
              timeout: 7000
            },
            dash: {
              ignoreMinBufferTime: true,
              autoCorrectDrift: true
            },
            hls: {
              sequenceMode: false,
              ignoreManifestProgramDateTime: true
            }
          },
          streaming: {
            safeSeekOffset: 3,
            bufferingGoal: isMpd ? 5 : 4,
            rebufferingGoal: 0.4,
            lowLatencyMode: true,
            ignoreTextStreamFailures: true,
            stallEnabled: true,
            stallThreshold: 0.8,
            stallSkip: 0.5,
            retryParameters: {
              maxAttempts: 3,
              baseDelay: 250,
              backoffFactor: 1.5,
              fuzzFactor: 0.25,
              timeout: 8000
            }
          },
          abr: {
            enabled: true,
            defaultBandwidthEstimate: 2500000,
            restrictToElementSize: false,
            switchInterval: 1
          }
        });

        const lowerPlayable = resolvedPlayableUrl.toLowerCase();
        const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
        const isHotstarStream = isHotstarChannel(channel) ||
          (channel.category || '').toLowerCase().includes('hotstar') ||
          (channel.group || '').toLowerCase().includes('hotstar') ||
          lowerPlayable.includes('hotstar.com') ||
          lowerPlayable.includes('hotstarext.com');
        const isSonyLivOrSliv = isSonyLivChannel(channel) ||
          lowerPlayable.includes('slivcdn.com') ||
          lowerPlayable.includes('sonydaimenew.akamaized.net') ||
          lowerPlayable.includes('sonyeventsglobal.akamaized.net') ||
          lowerPlayable.includes('sliv-live-events');
        let forceProxyPlayback =
          (isHttpsPage && lowerPlayable.startsWith('http://')) ||
          isHotstarStream ||
          isSonyLivOrSliv ||
          lowerPlayable.includes('otte-qw.live.pv-cdn.net') ||
          lowerPlayable.includes('/api/stream-proxy') ||
          lowerPlayable.includes('/api/live-proxy');

        let capturedManifestToken = resolvedSflexCookie || extractInlineAuthToken(resolvedPlayableUrl) || '';

        player.getNetworkingEngine().registerRequestFilter((type, request) => {
          const uri = request.uris[0] || '';
          
          if (
            uri.includes('/api/stream-proxy') || 
            uri.includes('/api/live-proxy') || 
            uri.includes('/api/sony-proxy') || 
            uri.includes('/api/fancode-proxy') ||
            uri.includes('/api/fancode-master') ||
            uri.includes('/api/fc-proxy') ||
            uri.includes('/api/fc-master') ||
            uri.includes('/api/play/') ||
            uri.includes('/api/live/') ||
            uri.includes('yashlivetv.fun') ||
            uri.includes('m3u8-player-ashen.vercel.app') ||
            uri.includes('premiumplugxproxy.lovable.app') ||
            uri.includes('vk10.lovable.app') ||
            uri.includes('/api/public/proxy') ||
            uri.includes('cineplyrios.pages.dev') ||
            uri.includes('stream-through-spark.lovable.app') ||
            uri.includes('cinearena.fun/proxy/universal.php')
          ) {
            return;
          }

          let cleanUri = uri;
          if (cleanUri) {
            // Clean double slashes after host domain in request URIs
            cleanUri = cleanUri.replace(/:\/\//g, '___').replace(/\/+/g, '/').replace('___', '://');
            request.uris[0] = cleanUri;
          }
          
          const isFc = (channel.group || '').toLowerCase() === 'fc' ||
                       (channel.category || '').toLowerCase() === 'fc' ||
                       (channel.source || '').toLowerCase() === 'fc' ||
                       Boolean(channel.id && channel.id.startsWith('fc-')) ||
                       cleanUri.includes('fancode.com') ||
                       cleanUri.includes('flive');

          if (!isStaticNoBackend() && isFc && (cleanUri.includes('fancode.com') || cleanUri.includes('flive'))) {
            request.uris[0] = getApiUrl(`/api/fancode-proxy?url=${encodeURIComponent(cleanUri)}`);
            return;
          }

          const rawSourceUrl = resolvedPlayableUrl || channel.url || channel.stream_url || cleanUri;
          const liveJioCookie = typeof localStorage !== 'undefined' ? (localStorage.getItem('jio_live_cookie') || localStorage.getItem('jio_cookie') || '') : '';
          const baseCookie = capturedManifestToken || resolvedSflexCookie || resolveEffectiveStreamCookie(channel, rawSourceUrl, liveJioCookie, isFc);
          const cookie = baseCookie;

          if (!isStaticNoBackend() && forceProxyPlayback && (cleanUri.startsWith('http://') || cleanUri.startsWith('https://'))) {
            if (type === shaka.net.NetworkingEngine.RequestType.MANIFEST ||
                type === shaka.net.NetworkingEngine.RequestType.SEGMENT) {
              request.uris[0] = getApiUrl(maskStreamUrl(cleanUri, {
                cookie,
                referer: channel.referer || (isHotstarStream ? 'https://www.hotstar.com/' : (isTapmadStream ? 'https://www.tapmad.com/' : (isSonyLivOrSliv ? 'https://www.sonyliv.com/' : ''))),
                userAgent: channel.userAgent || (isHotstarStream ? 'Virat' : ''),
                origin: channel.origin || (isHotstarStream ? 'https://www.hotstar.com' : (isTapmadStream ? 'https://www.tapmad.com' : (isSonyLivOrSliv ? 'https://www.sonyliv.com' : '')))
              }));
              return;
            }
          }

          if (cookie) {
            if (type === shaka.net.NetworkingEngine.RequestType.MANIFEST ||
                type === shaka.net.NetworkingEngine.RequestType.SEGMENT) {
              const cookieName = getTokenParamName(cookie);
              if (cookieName) {
                const freshValue = cookie.includes('=') ? cookie.substring(cookie.indexOf('=') + 1) : cookie;
                const uriToken = extractInlineAuthToken(cleanUri);
                if (cleanUri.includes(`${cookieName}=`)) {
                  const uriExp = Number((String(uriToken || '').match(/exp=(\d+)/) || [])[1] || 0);
                  const cookieExp = Number((String(cookie || '').match(/exp=(\d+)/) || [])[1] || 0);
                  if (uriToken && isCookieExpired(uriToken) && (!isCookieExpired(cookie) || cookieExp > uriExp)) {
                    const regex = new RegExp(`(${cookieName}=)[^&"'\\s;]+`);
                    request.uris[0] = cleanUri.replace(regex, `$1${freshValue}`);
                  }
                } else if (!uriToken) {
                  const separator = cleanUri.includes('?') ? '&' : '?';
                  request.uris[0] = cleanUri + separator + cookieName + '=' + freshValue;
                }
              } else {
                const cookieSignature = cookie.split('=')[0] || '__hdnea__';
                if (!cleanUri.includes(cookieSignature)) {
                  const separator = cleanUri.includes('?') ? '&' : '?';
                  request.uris[0] = cleanUri + separator + cookie;
                }
              }
            }
          }
        });

        player.getNetworkingEngine().registerResponseFilter((type, response) => {
          const uri = response.uri || '';
          if (type === shaka.net.NetworkingEngine.RequestType.SEGMENT) {
            if (uri.includes('/api/live/') || uri.includes('/api/play/') || uri.includes('/api/stream/')) {
              if (!response.headers['content-type'] || response.headers['content-type'].includes('octet-stream')) {
                response.headers['content-type'] = isMpd ? 'video/mp4' : 'video/mp2t';
              }
            }
          } else if (type === shaka.net.NetworkingEngine.RequestType.MANIFEST) {
            const manifestTok = extractInlineAuthToken(uri);
            if (manifestTok && !isCookieExpired(manifestTok)) {
              capturedManifestToken = manifestTok;
            }
            if (uri.includes('/api/live/') || uri.includes('/api/play/') || uri.includes('/api/stream/')) {
              if (!response.headers['content-type'] || response.headers['content-type'].includes('octet-stream')) {
                response.headers['content-type'] = isMpd ? 'application/dash+xml' : 'application/vnd.apple.mpegurl';
              }
            }
          }
        });
        player.addEventListener('error', (e: any) => {
          if (isCancelled) return;
          console.warn('Shaka player event/error:', e.detail);

          // Handle severity 1 (recoverable) or handled events silently
          if (e.detail?.severity === 1 || e.detail?.handled) {
            return;
          }

          if (e.detail?.code === 6001 || e.detail?.category === 6) {
            console.warn('DRM Key System error 6001, attempting recovery...');
            return;
          }

          if (
            e.detail?.category === 3 || 
            e.detail?.code === 3015 || 
            e.detail?.code === 3016 || 
            e.detail?.code === 3018
          ) {
            console.warn(`Shaka media/transmux warning (code ${e.detail?.code}), attempting streaming retry...`);
            try {
              if (player.retryStreaming && typeof player.retryStreaming === 'function') {
                player.retryStreaming();
                return;
              }
            } catch {}
            return;
          }

          updateStatus(`Error: ${e.detail?.code || 'Player Error'}`, true);
          setIsBuffering(false);
        });

        player.addEventListener('buffering', (e: any) => {
          if (isCancelled) return;
          setIsBuffering(e.buffering);
        });

        /* Load stream */
        updateStatus("Loading stream...");
        const liveJioCookieForProxy = typeof localStorage !== 'undefined' ? (localStorage.getItem('jio_live_cookie') || localStorage.getItem('jio_cookie') || '') : '';
        const effectiveProxyCookie = resolvedSflexCookie || resolveEffectiveStreamCookie(channel, resolvedPlayableUrl || rawTarget, liveJioCookieForProxy, isFcStream);
        const initialLoadTarget = (!isStaticNoBackend() && forceProxyPlayback && !resolvedPlayableUrl.startsWith('/api/') && !resolvedPlayableUrl.includes('/api/live/') && !resolvedPlayableUrl.includes('vk10.lovable.app') && !resolvedPlayableUrl.includes('/api/public/proxy') && !resolvedPlayableUrl.includes('cinearena.fun/proxy/universal.php') && !resolvedPlayableUrl.includes('cineplyrios.pages.dev') && !resolvedPlayableUrl.includes('stream-through-spark.lovable.app'))
          ? getApiUrl(maskStreamUrl(unwrapWorkerProxyUrl(resolvedPlayableUrl || channel.url || channel.stream_url), {
              cookie: effectiveProxyCookie,
              referer: channel.referer || (isHotstarStream ? 'https://www.hotstar.com/' : (isTapmadStream ? 'https://www.tapmad.com/' : (isSonyLivOrSliv ? 'https://www.sonyliv.com/' : ''))),
              userAgent: channel.userAgent || (isHotstarStream ? 'Virat' : ''),
              origin: channel.origin || (isHotstarStream ? 'https://www.hotstar.com' : (isTapmadStream ? 'https://www.tapmad.com' : (isSonyLivOrSliv ? 'https://www.sonyliv.com' : '')))
            }))
          : resolvedPlayableUrl;

        try {
          if (isCancelled) return;
          try {
            await player.load(initialLoadTarget, undefined, mimeType);
          } catch (primaryErr: any) {
            console.warn("Primary stream load failed, attempting recovery...", primaryErr);
            if (isCancelled) return;

            // If primary error was a DRM error (e.g. Code 6001: REQUESTED_KEY_SYSTEM_CONFIG_UNAVAILABLE)
            const isDrmError = primaryErr?.code === 6001 || primaryErr?.category === 6;
            if (isDrmError && !hasExplicitClearKeys) {
              try {
                console.warn("Retrying stream load without DRM config...");
                player.configure({ drm: { clearKeys: {} } });
                await player.load(initialLoadTarget, undefined, mimeType);
              } catch (noDrmErr: any) {
                console.warn("Load without DRM failed:", noDrmErr);
                throw primaryErr;
              }
            } else if (!isStaticNoBackend() && !initialLoadTarget.includes('/api/live/') && !initialLoadTarget.includes('/api/stream-proxy') && !initialLoadTarget.includes('/api/sony-proxy') && !initialLoadTarget.includes('/api/fancode-proxy') && !initialLoadTarget.includes('/api/fc-proxy')) {
              try {
                const isFc = (channel.group || '').toLowerCase() === 'fc' ||
                             (channel.category || '').toLowerCase() === 'fc' ||
                             (channel.source || '').toLowerCase() === 'fc' ||
                             Boolean(channel.id && channel.id.startsWith('fc-')) ||
                             resolvedPlayableUrl.includes('fancode.com') ||
                             resolvedPlayableUrl.includes('flive');
                const isSonyLiv = (channel.category || '').toLowerCase().includes('sony liv') ||
                                  (channel.group || '').toLowerCase().includes('sony liv') ||
                                  (channel.group || '').toLowerCase().includes('sonyliv') ||
                                  Boolean(channel.id && channel.id.startsWith('sonyliv-')) ||
                                  resolvedPlayableUrl.includes('sliv-live-events') ||
                                  resolvedPlayableUrl.toLowerCase().includes('slivcdn.com') ||
                                  resolvedPlayableUrl.includes('sonydaimenew.akamaized.net') || resolvedPlayableUrl.includes('sonyeventsglobal.akamaized.net');
                let proxyUrl = '';
                if (isFc) {
                  console.warn("Retrying stream load via FanCode resolver...");
                  const cleanFc = processFancodeUrl(resolvedPlayableUrl);
                  proxyUrl = getApiUrl(`/api/fc-master?url=${encodeURIComponent(cleanFc)}`);
                } else {
                  console.warn("Retrying stream load via /api/live proxy with OTT headers...");
                  forceProxyPlayback = true;
                  const rawFallbackUrl = unwrapWorkerProxyUrl(resolvedPlayableUrl || channel.url || channel.stream_url);
                  const cleanDirect = isHotstarStream ? unwrapHotstarProxyUrl(rawFallbackUrl) : rawFallbackUrl;
                  proxyUrl = getApiUrl(maskStreamUrl(cleanDirect, {
                    cookie: effectiveProxyCookie,
                    referer: channel.referer || (isHotstarStream ? 'https://www.hotstar.com/' : (isTapmadStream ? 'https://www.tapmad.com/' : (isSonyLiv ? 'https://www.sonyliv.com/' : ''))),
                    userAgent: channel.userAgent || (isHotstarStream ? 'Virat' : ''),
                    origin: channel.origin || (isHotstarStream ? 'https://www.hotstar.com' : (isTapmadStream ? 'https://www.tapmad.com' : (isSonyLiv ? 'https://www.sonyliv.com' : '')))
                  }));
                }
                await player.load(proxyUrl, undefined, mimeType);
              } catch (proxyErr: any) {
                console.warn("Proxy stream retry failed:", proxyErr);
                throw primaryErr;
              }
            } else if (isSonyLivOrSliv && initialLoadTarget.includes('/api/live/') && resolvedPlayableUrl && !resolvedPlayableUrl.startsWith('/api/')) {
              try {
                forceProxyPlayback = false;
                await player.load(resolvedPlayableUrl, undefined, mimeType);
              } catch {
                throw primaryErr;
              }
            } else {
              throw primaryErr;
            }
          }

          if (isCancelled) return;
          setIsBuffering(false);
          videoEl.play().catch(() => {
            videoEl.muted = true;
            videoEl.play().catch(() => {});
          });
          updateStatus("Playing " + channel.name);
        } catch (e: any) {
          if (isCancelled) return;
          if (isM3U8 && !isMpd && !isTapmadStream && !isHlsFallbackActive) {
            console.warn("Shaka HLS failed, switching to HlsNativePlayer:", e?.message || e);
            setFallbackPlayer({ key: currentChannelFallbackKey, mode: 'hls' });
            return;
          }
          setIsBuffering(false);
          const errCode = e?.code ? ` (Code ${e.code})` : '';
          console.warn("Stream playback failed:", e?.message || e);
          if (isIOSDevice() && isMpd && (e?.code === 6001 || e?.category === 6 || e?.code === 3016 || e?.code === 4032)) {
            updateStatus("DRM/DASH stream incompatible with iOS Safari. Please try GIO, IPTV, or HLS channels.", true);
          } else {
            updateStatus(`Stream unavailable or geo-restricted${errCode}`, true);
          }
        }
        
      } catch (e) {
        if (isCancelled) return;
        console.error("Shaka initialisation error:", e);
        updateStatus("Player failed to initialize.", true);
      }
    };

    initPlayer();

    return () => {
      isCancelled = true;
      const destroyPlayer = async () => {
        try {
          if (localUi) {
            await localUi.destroy();
          } else if (uiRef.current) {
            await uiRef.current.destroy();
          }
        } catch (e) {
          console.warn("Error destroying Shaka UI:", e);
        }
        uiRef.current = null;
        try {
          if (localPlayer) {
            await localPlayer.unload();
            await localPlayer.detach();
            await localPlayer.destroy();
          } else if (playerRef.current) {
            await playerRef.current.unload();
            await playerRef.current.detach();
            await playerRef.current.destroy();
          }
        } catch (e) {
          console.warn("Error destroying Shaka player:", e);
        }
        playerRef.current = null;

        if (videoRef.current) {
          try {
            videoRef.current.pause();
            videoRef.current.removeAttribute('src');
            videoRef.current.srcObject = null;
            videoRef.current.load();
          } catch {}
        }
      };
      destroyPlayer();
    };
  }, [
    channel.id,
    channel.url,
    channel.stream_url,
    channel.cookie,
    channel.licenseKey,
    channel.keyId,
    channel.key_id,
    channel.key,
    channel.licenseUrl,
    channel.license_url,
    channel.referer,
    channel.userAgent,
    channel.origin,
    isHlsFallbackActive,
    isProbingStream,
    useMpegTsPlayer,
    useHlsNativePlayer,
    isWebPage,
    isUpcoming,
    isRawAudio,
    isSonySports,
    isIptvStream
  ]);

  return (
    <div className="fixed inset-0 z-[9990] w-full h-full bg-black overflow-hidden group/player flex flex-col items-center justify-center">
      {/* Back to Home Button in Left Top-most Corner */}
      {onBack && (
        <button
          onClick={onBack}
          className="absolute top-4 left-4 z-[9999] w-10 h-10 rounded-full flex items-center justify-center bg-black/75 hover:bg-red-600/90 text-white border border-white/15 hover:border-red-500/60 shadow-2xl backdrop-blur-md transition-all duration-200 group/back cursor-pointer"
          title="Back to Home"
          aria-label="Back to Home"
        >
          <ChevronLeft className="w-5 h-5 text-white transition-transform group-hover/back:-translate-x-0.5" />
        </button>
      )}

      <div 
        ref={containerRef} 
        className="w-full h-full relative flex items-center justify-center"
        data-shaka-player-container
      >
        {isUpcoming ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950 p-6 text-white text-center">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(239,68,68,0.12)_0%,transparent_70%)] pointer-events-none" />
            <div className="relative z-10 max-w-md w-full space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-500/10 border border-amber-500/30 rounded-full text-amber-500 text-xs font-semibold uppercase tracking-wider animate-pulse">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Upcoming Match
              </div>
              
              {channel.logo && (
                <div className="mx-auto w-24 h-24 p-2 bg-zinc-900 border border-zinc-800 rounded-2xl flex items-center justify-center shadow-2xl">
                  <img 
                    src={channel.logo} 
                    alt={channel.name} 
                    className="max-w-full max-h-full object-contain rounded-lg"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              <div className="space-y-2">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-100 px-4 leading-snug">
                  {channel.name.replace(/^(🔴 \[LIVE\] |⏸️ \[PAUSED\] |\[UPCOMING\] )/, '')}
                </h2>
                {channel.group && (
                  <p className="text-xs text-zinc-400 font-medium tracking-wide uppercase">
                    {channel.group} Event
                  </p>
                )}
              </div>

              <div className="p-4 bg-zinc-900/60 border border-zinc-800/80 rounded-xl space-y-3">
                <div className="flex items-center justify-center gap-2 text-zinc-300 text-sm font-medium">
                  <span className="text-zinc-500 text-xs uppercase tracking-wider">Scheduled Start Time:</span>
                </div>
                <div className="text-lg sm:text-xl font-bold text-red-500 tracking-wide font-mono">
                  {channel.startTime || "To Be Announced"}
                </div>
              </div>

              <p className="text-xs text-zinc-500 px-6 leading-relaxed">
                This event is currently scheduled but has not started yet. Stream player will initialize once the broadcast begins.
              </p>
            </div>
          </div>
        ) : isIptvStream ? (
          <div className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
            <iframe
              src={iptvPlayerUrl}
              className="w-full h-full border-0 bg-black"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              title={channel.name || 'IPTV Video Player'}
            />
          </div>
        ) : isSonySports ? (
          <div className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
            <iframe 
              src={sonyPlayerUrl}
              className="w-full h-full border-0 bg-black"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="no-referrer"
              title={channel.name || 'Sony Live Hub Player'}
            />
          </div>
        ) : isProbingStream ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black z-10">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-10 h-10 text-red-500 animate-spin" />
              <span className="text-[10px] text-red-400 font-bold uppercase tracking-widest">Connecting Stream...</span>
            </div>
          </div>
        ) : useMpegTsPlayer ? (
          <MpegTsPlayer
            channel={channel}
            url={playableUrl}
            aspectMode={aspectMode}
            setAspectMode={setAspectMode}
            onFallbackToHls={hasTriedHlsFallback ? undefined : handleFallbackToHls}
          />
        ) : useHlsNativePlayer ? (
          <HlsNativePlayer 
            channel={channel} 
            url={playableUrl} 
            aspectMode={aspectMode} 
            setAspectMode={setAspectMode}
            onFallbackToMpegTs={hasTriedMpegTsFallback ? undefined : handleFallbackToMpegTs}
          />
        ) : isWebPage ? (
          <iframe 
            src={channelUrl}
            className="w-full h-full border-0"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            sandbox="allow-forms allow-scripts allow-same-origin allow-presentation"
            referrerPolicy="no-referrer"
          />
        ) : isRawAudio ? (
          <RawAudioPlayer 
            channel={channel} 
            url={playableUrl} 
            onNextChannel={onNextChannel} 
            onPrevChannel={onPrevChannel} 
          />
        ) : (
          <>
            {isTamilLocal && (
              <style dangerouslySetInnerHTML={{ __html: `
                /* Securely override Shaka Player video styles for Tamil Local channels in fullscreen to prevent aspect ratio black bars */
                ${isFullscreen ? `
                  video,
                  .shaka-video,
                  video[data-shaka-player],
                  [data-shaka-player-container] video {
                    object-fit: fill !important;
                  }
                ` : ''}
              ` }} />
            )}
            <video
              ref={videoRef}
              className={`w-full h-full relative ${
                (isTamilLocal && isFullscreen) ? '!object-fill' : (aspectMode === 'stretch' ? '!object-fill' : aspectMode === 'cover' ? '!object-cover' : '!object-contain')
              }`}
              autoPlay
              playsInline
              {...({ 'webkit-playsinline': 'true', 'x-webkit-airplay': 'allow' } as any)}
              id="video"
              data-shaka-player
              style={{
                objectFit: (isTamilLocal && isFullscreen) ? 'fill' : (aspectMode === 'stretch' ? 'fill' : aspectMode === 'cover' ? 'cover' : 'contain')
              }}
              referrerPolicy="no-referrer"
            />
            {isBuffering && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[2px] z-[999]">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-10 h-10 border-4 border-red-500/30 border-t-red-500 rounded-full animate-spin" />
                  <span className="text-[10px] text-red-400 font-bold uppercase tracking-widest">Buffering...</span>
                </div>
              </div>
            )}

            {/* Shortcut Action feedback indicator HUD */}
            {feedback && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[1000]">
                <div className="px-5 py-3.5 rounded-2xl bg-black/85 backdrop-blur-md border border-white/20 flex items-center gap-3 text-white shadow-2xl animate-fade-in">
                  {feedback.type === 'play' && <Play className="w-7 h-7 fill-white ml-0.5" />}
                  {feedback.type === 'pause' && <Pause className="w-7 h-7 fill-white" />}
                  {feedback.type === 'forward' && <RotateCw className="w-7 h-7 text-red-400" />}
                  {feedback.type === 'rewind' && <RotateCcw className="w-7 h-7 text-red-400" />}
                  {feedback.type === 'volume' && <Volume2 className="w-7 h-7 text-emerald-400" />}
                  {feedback.type === 'mute' && <VolumeX className="w-7 h-7 text-red-400" />}
                  {feedback.type === 'fullscreen' && <Maximize className="w-7 h-7 text-sky-400" />}
                  {feedback.text && (
                    <span className="text-sm font-bold tracking-wide font-mono">
                      {feedback.text}
                    </span>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Status Bar / Debug Info */}
      {!isProbingStream && !useMpegTsPlayer && !isWebPage && !useHlsNativePlayer && !isUpcoming && !isSonySports && !isIptvStream && status.text && (
        <div 
          className={`absolute top-4 right-4 z-50 px-3 py-1.5 rounded-md text-[11px] font-mono transition-opacity duration-500 pointer-events-none backdrop-blur-md
            ${status.isError ? 'bg-red-500/20 text-red-500 border border-red-500/30' : 'bg-black/60 text-emerald-400 border border-emerald-500/30'}
          `}
          style={{ opacity: status.opacity }}
        >
          {status.text}
        </div>
      )}

      {/* Watermark removed in favor of top-left logo box */}
    </div>
  );
};

export { VideoPlayer };
export default VideoPlayer;
