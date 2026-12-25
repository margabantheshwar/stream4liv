import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback, lazy, Suspense, startTransition } from 'react';
import { fetchChannels, staticChannels, Channel, getCachedChannels, clearMemoryCachedChannels, isCacheFresh, isCookieExpired, getFmLanguage, ensureUniqueChannelIds, isTamilLocalChannel, getTamilLocalLanguage, fetchTamilLocalChannels, fetchPrimeVideoChannels, isWillowMatchChannel, fetchWillowMatchChannels, isTapmadChannel, fetchTapmadChannels, isStarChannel, fetchStarChannels, isHotstarChannel, isSonyChannel, fetchSonyChannels, fetchLiveSonyChannelLink, isGioMainChannel, fetchLiveGioChannelLink, fetchPrimaryCookie, onCookieUpdated, syncAllChannelsWithCookie, hasFreshSfCookieMap, isFancodeChannel, fetchFancodeChannels, isSonyLivChannel, fetchSonyLivChannels, isOttChannel, fetchOttChannels, fetchZee5Channels, isBiggBossChannel, fetchJioStbChannels, isJioStbChannel, processFancodeUrl, isTntChannel, fetchTntChannels, DEFAULT_TNT_CHANNELS, TNT_LOGOS, ALL_TNT_KEYS, getTntEncryptedToken, getTntEncryptedPlayUrl, getTntChannelNumber, getTntShortLink, getTntShortIdLink, isSportsLinkChannel, isIptvChannel, fetchIptvChannels, isSriLankaChannel, fetchSriLankaChannels, isNelenChannel, fetchNelenChannels, isKidsCartoonsChannel, fetchKidsCartoonsChannels, isSportsEventChannel, mergeChannelsIfChanged, fetchPlaylistVersion } from './data/channels';
import axios from 'axios';
import { getApiUrl, SPORTS_EVENTS_URLS, isStaticNoBackend } from './data/config';
import ChannelCard from './components/ChannelCard';
import { useDevToolsDetector, isTvOrAndroidTv, isMobileDevice, isExemptClient, setDeviceTvMode } from './utils/devToolsDetector';
import { encryptStreamPath, decryptStreamPath, buildSportsEventTargetUrl, getFancodeEncryptedToken, getFancodeEncryptedPlayUrl, getFancodeShortLink, getFancodeShortIdLink, getFancodeMatchId, getSonyLivEncryptedToken, getSonyLivEncryptedPlayUrl, getSonyLivShortLink } from './utils/streamObfuscator';
import { Search, Tv, Radio, Globe, List as ListIcon, Loader2, X, ArrowLeft, Share2, AlertTriangle, RefreshCw, Gift, Sliders, Calendar, Clock, Copy, Check, ExternalLink, Lock, Play, ChevronDown, ChevronLeft, ChevronRight, Menu, Settings, Film, LogOut, Trophy } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import DevToolsBlockedModal from './components/DevToolsBlockedModal';

const VideoPlayer = lazy(() => import('./components/VideoPlayer'));
const SportsPage = lazy(() => import('./components/SportsPage'));

const PlayerFallback = (
  <div className="w-full h-full flex items-center justify-center bg-black text-zinc-400">
    <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
  </div>
);

const SportsFallback = (
  <div className="flex-1 flex items-center justify-center bg-zinc-950 text-zinc-400">
    <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
  </div>
);

const getTeams = (name: string) => {
  const cleaned = name.replace(/^🔴\s*\[LIVE\]\s*/i, '')
                     .replace(/^⏸️\s*\[PAUSED\]\s*/i, '')
                     .replace(/^\[.*?\]\s*/i, '');
  const parts = cleaned.split(/\s+vs\s+/i);
  if (parts.length === 2) {
    return { team1: parts[0].trim(), team2: parts[1].trim() };
  }
  return { team1: cleaned, team2: '' };
};

export const isZee5Channel = (channel: Channel): boolean => {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();

  // ONLY match channels fetched strictly from ZEE5_M3U_URL
  return src === 'zee5' || id.startsWith('zee5-') || grp === 'zee5' || cat === 'zee5';
};

export const isPrimeVideoChannel = (channel: Channel): boolean => {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();

  return src === 'primevideo' || id.startsWith('prime-') || grp === 'sonyliv x prime' || cat === 'sonyliv x prime' || grp === 'prime video' || cat === 'prime video' || grp.includes('prime') || cat.includes('prime');
};

export const isBiggBossCategory = (cat?: string): boolean => {
  if (!cat) return false;
  const lower = cat.toLowerCase().trim();
  return lower === 'bb live' || lower === 'bigg boss 24/7' || lower === 'bigg boss' || lower === 'bb 24/7' || lower === 'biggboss';
};

const canonicalCategoryCache = new WeakMap<object, string>();

const computeCanonicalCategory = (channel: Partial<Channel>): string => {
  if (!channel) return 'General';
  if (isIptvChannel(channel as Channel)) return 'IPTV';
  if (isSriLankaChannel(channel as Channel)) return 'Sri Lanka';
  if (isNelenChannel(channel as Channel)) return 'Nelen';
  if (isKidsCartoonsChannel(channel as Channel)) return 'Kids & Cartoons';
  if (isJioStbChannel(channel as Channel)) return 'Jio STB';
  if (isBiggBossChannel(channel as Channel)) return 'BB LIVE';
  if (isFancodeChannel(channel as Channel)) return 'FC';
  if (isSonyLivChannel(channel as Channel)) return 'Sony Liv';
  if (isZee5Channel(channel as Channel)) return 'ZEE5';
  if (isStarChannel(channel as Channel)) return 'Star';
  if (isSonyChannel(channel as Channel)) return 'Sony Sports';
  if (isOttChannel(channel as Channel)) return 'OTT';
  if (isPrimeVideoChannel(channel as Channel)) return 'SonyLiv X Prime';
  if (isWillowMatchChannel(channel as Channel)) return 'Willow Match';
  if (isTapmadChannel(channel as Channel)) return 'Tapmad';
  if (isTntChannel(channel as Channel)) return 'TNT Sports';
  if (isTamilLocalChannel(channel as Channel)) return 'Tamil Local';

  const g = String(channel.group || channel.category || '').trim();
  const lower = g.toLowerCase();

  if (!lower || lower === 'undefined' || lower === 'null' || lower === 'general') return 'General';
  if (lower === 'iptv' || lower.startsWith('iptv-') || (channel.id && channel.id.startsWith('iptv-'))) return 'IPTV';
  if (lower === 'sri lanka' || lower === 'srilanka' || lower.startsWith('srilanka-') || (channel.id && channel.id.startsWith('srilanka-'))) return 'Sri Lanka';
  if (lower.includes('bigg boss') || lower.includes('bigboss') || lower.includes('bb live') || lower.includes('bb 24/7') || (channel.id && channel.id.startsWith('biggboss-'))) return 'BB LIVE';
  if (lower === 'fc' || lower === 'fancode' || lower.includes('fancode') || (channel.id && channel.id.startsWith('fc-'))) return 'FC';
  if (lower === 'sony liv' || lower === 'sonyliv' || lower === 'sony live' || lower === 'sonylive' || (channel.id && (channel.id.startsWith('sonyliv-event-') || channel.id.startsWith('sliv-')))) return 'Sony Liv';
  if (lower === 'ott' || lower.startsWith('ott-') || (channel.id && channel.id.startsWith('ott-'))) return 'OTT';
  if (lower.includes('tamil local') || lower.includes('tamil-local') || (channel.id && (channel.id.startsWith('tamil-local-') || channel.id.startsWith('akashgo-') || channel.id.startsWith('jayamott-')))) return 'Tamil Local';
  if (lower.includes('fm') || lower.includes('radio') || lower === 'vaanam') return 'FM RADIO';
  if (lower === 'zee5') return 'ZEE5';
  if (lower === 'nelen' || lower.startsWith('nelen-') || (channel.id && channel.id.startsWith('nelen-'))) return 'Nelen';
  if (lower === 'kids & cartoons' || lower === 'kids&cartoons' || lower.startsWith('kidscartoons-') || (channel.id && channel.id.startsWith('kidscartoons-'))) return 'Kids & Cartoons';
  if (lower === 'star' || lower.startsWith('star ')) return 'Star';
  if (lower === 'sony sports' || lower === 'sony sports liv' || lower === 'sony' || lower.includes('sony sports')) return 'Sony Sports';
  if (lower.includes('sonyliv x prime') || lower.includes('prime video') || lower.includes('primevideo') || (lower.includes('prime') && !lower.includes('sports'))) return 'SonyLiv X Prime';
  if (lower.includes('tnt') || lower.includes('tnt sports')) return 'TNT Sports';
  if (lower.includes('willow')) return 'Willow Match';
  if (lower.includes('tapmad')) return 'Tapmad';
  if (lower === 'ipl' || lower.includes('ipl 202')) return 'IPL';
  if (lower === 'sunnxt' || lower === 'sun nxt' || lower.includes('sunnxt')) return 'SUNNXT';
  if (lower === 'yuppa' || lower === 'yupp' || lower.includes('yupptv')) return 'yuppa';
  if (lower === 'tamil') return 'Tamil';
  if (lower === 'sports' || lower === 'sport' || lower.includes('sports tv')) return 'Sports';
  if (lower === 'news' || lower === 'business news' || lower.includes('news tv') || lower.includes('samachar')) return 'News';
  if (lower === 'movies' || lower === 'movie' || lower === 'cinema') return 'Movies';
  if (lower === 'music' || lower.includes('music tv') || lower === 'gaana') return 'Music';
  if (lower === 'kids' || lower === 'children' || lower === 'cartoon') return 'Kids';
  if (lower === 'entertainment' || lower.includes('entertainment') || lower === 'comedy' || lower === 'dangal' || lower === 'classic' || lower === 'regional') return 'Entertainment';
  if (lower === 'devotional' || lower === 'bhakti' || lower === 'spiritual' || lower === 'religious' || lower.includes('devotional')) return 'Devotional';
  if (lower === 'infotainment' || lower === 'documentary' || lower === 'knowledge' || lower === 'lifestyle' || lower === 'docu') return 'Infotainment';
  if (lower === 'dd channels' || lower === 'dd') return 'DD Channels';
  if (lower === 'education' || lower === 'educational') return 'Education';
  if (lower === 'others' || lower === 'other' || lower === 'newly launched') {
    const chName = String(channel.name || '').toLowerCase();
    if (chName.includes('kids') || chName.includes('cartoon') || chName.includes('toon')) return 'Kids';
    if (chName.includes('sports') || chName.includes('sport') || chName.includes('cricket')) return 'Sports';
    if (chName.includes('music') || chName.includes('9xm') || chName.includes('song')) return 'Music';
    if (chName.includes('news') || chName.includes('times') || chName.includes('khabhar') || chName.includes('samachar') || chName.includes('business') || chName.includes('abp nadu')) return 'News';
    if (chName.includes('bhakti') || chName.includes('iskcon') || chName.includes('mantra') || chName.includes('vedant') || chName.includes('shree')) return 'Devotional';
    if (chName.includes('docu') || chName.includes('wild') || chName.includes('globetrotter')) return 'Infotainment';
    if (chName.includes('lionsgate') || chName.includes('cinema') || chName.includes('movie')) return 'Movies';
    if (chName.includes('test')) return 'General';
    return 'Entertainment';
  }
  if (lower === 'english') return 'English';
  if (lower === 'hindi') return 'Hindi';
  if (lower === 'telugu') return 'Telugu';
  if (lower === 'malayalam') return 'Malayalam';
  if (lower === 'kannada') return 'Kannada';
  if (lower === 'bengali' || lower === 'bangla') return 'Bengali';
  if (lower === 'marathi') return 'Marathi';
  if (lower === 'gujarati') return 'Gujarati';
  if (lower === 'punjabi') return 'Punjabi';
  if (lower === 'odia' || lower === 'oriya') return 'Odia';
  if (lower === 'assamese') return 'Assamese';
  if (lower === 'urdu') return 'Urdu';
  if (lower === 'bhojpuri') return 'Bhojpuri';

  // Format and merge case variants
  return g
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
};

export const getCanonicalCategory = (channel: Partial<Channel>): string => {
  if (!channel || typeof channel !== 'object') return 'General';
  const cached = canonicalCategoryCache.get(channel);
  if (cached !== undefined) return cached;
  const result = computeCanonicalCategory(channel);
  canonicalCategoryCache.set(channel, result);
  return result;
};

export const getCanonicalLanguage = (rawLang?: string): string => {
  if (!rawLang) return '';
  const cleaned = String(rawLang).replace(/\u00a0/g, ' ').trim();
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (lower === 'undefined' || lower === 'null' || lower === 'general' || lower === 'other' || lower === 'others') return '';
  if (lower === 'hindi') return 'Hindi';
  if (lower === 'english') return 'English';
  if (lower === 'tamil') return 'Tamil';
  if (lower === 'telugu') return 'Telugu';
  if (lower === 'malayalam') return 'Malayalam';
  if (lower === 'kannada') return 'Kannada';
  if (lower === 'bengali' || lower === 'bangla') return 'Bengali';
  if (lower === 'marathi') return 'Marathi';
  if (lower === 'gujarati') return 'Gujarati';
  if (lower === 'punjabi') return 'Punjabi';
  if (lower === 'odia' || lower === 'oriya') return 'Odia';
  if (lower === 'assamese') return 'Assamese';
  if (lower === 'urdu') return 'Urdu';
  if (lower === 'bhojpuri') return 'Bhojpuri';
  if (lower === 'haryanavi' || lower === 'haryanvi') return 'Haryanvi';
  if (lower === 'chattisgarhi' || lower === 'chhattisgarhi') return 'Chhattisgarhi';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
};

const DEDICATED_NON_LANG_SECTIONS = new Set([
  'Jio STB', 'ZEE5', 'IPTV', 'Sri Lanka', 'Nelen', 'Kids & Cartoons', 'Tamil Local',
  'OTT', 'SonyLiv X Prime', 'FC', 'Sony Liv', 'Sony Sports', 'Willow Match',
  'Tapmad', 'TNT Sports', 'FM RADIO', 'BB LIVE', 'Star'
]);

export const getChannelCategorySlug = (channel: Channel): string => {
  if (!channel) return 'general';
  const canonical = getCanonicalCategory(channel);
  return canonical.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'general';
};

export const getChannelSlug = (channel: Channel): string => {
  if (!channel) return '';
  if (channel.match_id) {
    return String(channel.match_id);
  }
  let name = channel.name || '';
  name = name
    .replace(/🔴\s*\[live\]\s*/gi, '')
    .replace(/🕒\s*\[upcoming\]\s*/gi, '')
    .replace(/⏸️\s*\[paused\]\s*/gi, '')
    .trim();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (slug) return slug;
  if (channel.id) {
    return String(channel.id).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  return '';
};

export const getChannelFullHash = (channel: Channel): string => {
  if (!channel) return '';
  if (channel.id === 'custom-url-stream') return '';
  const catSlug = getChannelCategorySlug(channel);
  const chSlug = getChannelSlug(channel);
  if (!chSlug) return catSlug;
  if (chSlug.startsWith(`${catSlug}-`)) {
    return chSlug;
  }
  return `${catSlug}-${chSlug}`;
};

export const getChannelTargetUrl = (channel: Channel): string => {
  if (!channel) return '/';
  if (channel.id === 'custom-url-stream') {
    return `/?url=${encodeURIComponent(channel.url)}`;
  }
  if (isSportsEventChannel(channel)) {
    return buildSportsEventTargetUrl(channel);
  }
  if (isTntChannel(channel)) {
    const shortToken = getTntEncryptedToken(channel);
    return `/play?id=${encodeURIComponent(shortToken)}`;
  }
  if (isFancodeChannel(channel)) {
    const shortToken = getFancodeEncryptedToken(channel);
    return `/play?id=${encodeURIComponent(shortToken)}`;
  }
  if (isSonyLivChannel(channel)) {
    const shortToken = getSonyLivEncryptedToken(channel);
    return `/play?id=${encodeURIComponent(shortToken)}`;
  }
  if (isBiggBossChannel(channel) || isTapmadChannel(channel)) {
    const streamUrlToEncrypt = channel.stream_url || channel.url || '';
    const encryptedId = encryptStreamPath(streamUrlToEncrypt, channel.id, {
      name: channel.name,
      cookie: channel.cookie,
      matchId: channel.match_id || (channel as any).matchId,
      group: channel.group,
      category: channel.category,
      key: channel.key,
      keyId: channel.keyId || (channel as any).key_id,
      licenseKey: channel.licenseKey,
      userAgent: channel.userAgent || '',
      referer: channel.referer || '',
      origin: channel.origin || '',
      source: (channel as any).source,
      logo: channel.logo
    });
    return `/play?id=${encodeURIComponent(encryptedId)}`;
  }
  const fullHash = getChannelFullHash(channel);
  const chQuery = channel.id ? `?ch=${encodeURIComponent(channel.id)}` : '';
  return `/${chQuery}${fullHash ? `#${fullHash}` : ''}`;
};

const hasChannelDeepLinkInLocation = (): boolean => {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const hasQuery = Boolean(
    params.get('ch') ||
    params.get('channel') ||
    params.get('url') ||
    params.get('stream') ||
    params.get('stream_url') ||
    params.get('event') ||
    params.get('e') ||
    params.get('eventId') ||
    params.get('event_id') ||
    params.get('tnt') ||
    params.get('tntsports') ||
    params.get('tnt_sports') ||
    params.get('fc') ||
    params.get('fancode') ||
    params.get('sliv') ||
    params.get('sonyliv') ||
    params.get('matchId') ||
    params.get('id') ||
    params.get('match_id')
  );
  const rawHash = window.location.hash.substring(1).replace(/^\/+/, '').trim();
  const hasChannelHash = Boolean(rawHash && rawHash.toLowerCase() !== 'sports');
  return hasQuery || hasChannelHash;
};

const resolveDirectSportsEventFromLocation = (): Channel | null => {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const eventParam = (params.get('event') || params.get('e') || params.get('eventId') || params.get('event_id') || '').trim();
  const streamParam = (params.get('stream') || params.get('stream_url') || '').trim();
  const urlParam = (params.get('url') || '').trim();
  const idParam = (params.get('id') || params.get('matchId') || params.get('match_id') || '').trim();

  const decrypted = idParam ? decryptStreamPath(idParam) : null;
  const decIdLower = String(decrypted?.channelId || '').toLowerCase();
  const decSrcLower = String(decrypted?.source || '').toLowerCase();
  const isSportsLink = Boolean(
    eventParam ||
    streamParam ||
    decSrcLower === 'sports-events' ||
    decIdLower.startsWith('sports-evt-')
  );

  if (!isSportsLink) return null;

  const resolvedStreamUrl = (streamParam || decrypted?.streamUrl || urlParam || '').trim();
  if (!resolvedStreamUrl) return null;

  const resolvedId = (eventParam || decrypted?.channelId || `sports-evt-shared`).trim();
  const licenseKey =
    decrypted?.licenseKey ||
    (decrypted?.keyId && decrypted?.key ? `${decrypted.keyId}:${decrypted.key}` : undefined);

  return {
    id: resolvedId,
    match_id: decrypted?.matchId || resolvedId,
    matchId: decrypted?.matchId || resolvedId,
    name: decrypted?.name || 'LIVE Sports Event',
    stream_url: resolvedStreamUrl,
    url: resolvedStreamUrl,
    logo: decrypted?.logo || '',
    category: decrypted?.category || 'Sports',
    group: decrypted?.group || 'Sports Events',
    event_category: decrypted?.eventCategory || decrypted?.group || 'Sports',
    status: decrypted?.status || 'LIVE',
    startTime: decrypted?.startTime || undefined,
    source: 'sports-events',
    cookie: decrypted?.cookie || undefined,
    key_id: decrypted?.keyId || undefined,
    keyId: decrypted?.keyId || undefined,
    key: decrypted?.key || undefined,
    licenseKey,
    referer: decrypted?.referer || undefined,
    userAgent: decrypted?.userAgent || undefined,
    origin: decrypted?.origin || undefined
  } as Channel;
};

const BROWSE_STATE_STORAGE_KEY = 'streamlive_browse_state_v1';

interface BrowseStateSnapshot {
  activeCategory: string;
  searchQuery: string;
  selectedSonyCategory: string;
  selectedSonyStatus: string;
  selectedWillowMatchStatus: string;
  selectedTapmadStatus: string;
  selectedPrimeStatus: string;
  selectedFancodeStatus: string;
  selectedFmLanguage: string;
  selectedTamilLocalLanguage: string;
  selectedOttPlatform: string;
  selectedJioStbLanguage: string;
  visibleCount: number;
  gridScrollTop: number;
  categoryScrollLeft: number;
  isSportsPage: boolean;
}

const DEFAULT_BROWSE_STATE: BrowseStateSnapshot = {
  activeCategory: 'All',
  searchQuery: '',
  selectedSonyCategory: 'All',
  selectedSonyStatus: 'All',
  selectedWillowMatchStatus: 'All',
  selectedTapmadStatus: 'All',
  selectedPrimeStatus: 'All',
  selectedFancodeStatus: 'All',
  selectedFmLanguage: 'All',
  selectedTamilLocalLanguage: 'All',
  selectedOttPlatform: 'All',
  selectedJioStbLanguage: 'All',
  visibleCount: 60,
  gridScrollTop: 0,
  categoryScrollLeft: 0,
  isSportsPage: false,
};

const readInitialBrowseState = (): { state: BrowseStateSnapshot; hasSavedState: boolean } => {
  if (typeof window === 'undefined') {
    return { state: DEFAULT_BROWSE_STATE, hasSavedState: false };
  }
  const histBrowse = (window.history.state as any)?.browseState as Partial<BrowseStateSnapshot> | undefined;
  if (histBrowse && typeof histBrowse === 'object') {
    return {
      state: { ...DEFAULT_BROWSE_STATE, ...histBrowse },
      hasSavedState: true,
    };
  }
  const pageState = (window.history.state as any)?.page;
  if (hasChannelDeepLinkInLocation() || pageState === 'home' || pageState === 'sports' || pageState === 'player') {
    try {
      const raw = sessionStorage.getItem(BROWSE_STATE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BrowseStateSnapshot>;
        if (parsed && typeof parsed === 'object') {
          return {
            state: { ...DEFAULT_BROWSE_STATE, ...parsed },
            hasSavedState: true,
          };
        }
      }
    } catch {}
  }
  return { state: DEFAULT_BROWSE_STATE, hasSavedState: false };
};

export default function App() {
  const initialBrowseRef = useRef<{ state: BrowseStateSnapshot; hasSavedState: boolean } | null>(null);
  if (initialBrowseRef.current === null) {
    initialBrowseRef.current = readInitialBrowseState();
  }
  const initialBrowse = initialBrowseRef.current.state;

  const initialCachedChannelsRef = useRef<Channel[] | null>(null);
  if (initialCachedChannelsRef.current === null && typeof window !== 'undefined') {
    initialCachedChannelsRef.current = getCachedChannels();
  }
  const hasInitialCache = Boolean(initialCachedChannelsRef.current && initialCachedChannelsRef.current.length > 0);
  const [allChannels, setAllChannels] = useState<Channel[]>(() =>
    hasInitialCache ? initialCachedChannelsRef.current! : staticChannels
  );
  const [loading, setLoading] = useState(() => !hasInitialCache);
  const [backgroundLoaded, setBackgroundLoaded] = useState(false);
  const [resolvingDeepLink, setResolvingDeepLink] = useState<boolean>(() => hasChannelDeepLinkInLocation());
  const resolvingDeepLinkRef = useRef<boolean>(resolvingDeepLink);
  resolvingDeepLinkRef.current = resolvingDeepLink;
  const [showSplash, setShowSplash] = useState(() => !hasInitialCache);
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [isSportsPage, setIsSportsPage] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      if (hasChannelDeepLinkInLocation()) return false;
      const params = new URLSearchParams(window.location.search);
      if (params.get('page') === 'sports' || window.location.hash === '#sports') return true;
    }
    return Boolean(initialBrowseRef.current?.hasSavedState && initialBrowse.isSportsPage);
  });
  const isSportsPageRef = useRef<boolean>(isSportsPage);
  isSportsPageRef.current = isSportsPage;
  const [searchQuery, setSearchQuery] = useState(initialBrowse.searchQuery);
  const [sportsSearchQuery, setSportsSearchQuery] = useState('');
  const [isDesktopSearchOpen, setIsDesktopSearchOpen] = useState(false);
  const desktopSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(initialBrowse.searchQuery);
  const [activeCategory, setActiveCategory] = useState<string>(() => {
    const savedCat = initialBrowse.activeCategory || 'All';
    return savedCat.toLowerCase() === 'jio stb2' || savedCat.toLowerCase() === 'jiostb2' ? 'All' : savedCat;
  });
  const activeCategoryRef = useRef<string>(activeCategory);
  activeCategoryRef.current = activeCategory;
  const [selectedSonyCategory, setSelectedSonyCategory] = useState<string>(initialBrowse.selectedSonyCategory || 'All');
  const [selectedSonyStatus, setSelectedSonyStatus] = useState<string>(initialBrowse.selectedSonyStatus || 'All');
  const [sonySportDropdownOpen, setSonySportDropdownOpen] = useState(false);
  const [sonyStatusDropdownOpen, setSonyStatusDropdownOpen] = useState(false);
  const [selectedWillowMatchStatus, setSelectedWillowMatchStatus] = useState<string>(initialBrowse.selectedWillowMatchStatus || 'All');
  const [willowMatchStatusDropdownOpen, setWillowMatchStatusDropdownOpen] = useState(false);
  const [selectedTapmadStatus, setSelectedTapmadStatus] = useState<string>(initialBrowse.selectedTapmadStatus || 'All');
  const [tapmadStatusDropdownOpen, setTapmadStatusDropdownOpen] = useState(false);
  const [selectedPrimeStatus, setSelectedPrimeStatus] = useState<string>(initialBrowse.selectedPrimeStatus || 'All');
  const [primeStatusDropdownOpen, setPrimeStatusDropdownOpen] = useState(false);
  const [selectedFancodeStatus, setSelectedFancodeStatus] = useState<string>(initialBrowse.selectedFancodeStatus || 'All');
  const [fancodeStatusDropdownOpen, setFancodeStatusDropdownOpen] = useState(false);
  const [selectedFmLanguage, setSelectedFmLanguage] = useState<string>(initialBrowse.selectedFmLanguage || 'All');
  const [fmLanguageDropdownOpen, setFmLanguageDropdownOpen] = useState(false);
  const [selectedTamilLocalLanguage, setSelectedTamilLocalLanguage] = useState<string>(initialBrowse.selectedTamilLocalLanguage || 'All');
  const [tamilLocalLanguageDropdownOpen, setTamilLocalLanguageDropdownOpen] = useState(false);
  const [selectedOttPlatform, setSelectedOttPlatform] = useState<string>(initialBrowse.selectedOttPlatform || 'All');
  const [ottPlatformDropdownOpen, setOttPlatformDropdownOpen] = useState(false);
  const [selectedJioStbLanguage, setSelectedJioStbLanguage] = useState<string>(initialBrowse.selectedJioStbLanguage || 'All');
  const [jioStbLanguageDropdownOpen, setJioStbLanguageDropdownOpen] = useState(false);
  const [selectedMatchDetails, setSelectedMatchDetails] = useState<Channel | null>(null);
  const [copiedMatchLink, setCopiedMatchLink] = useState(false);
  const [copiedDirectLink, setCopiedDirectLink] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [hasExited, setHasExited] = useState(false);
  const selectedChannelRef = useRef<Channel | null>(null);
  selectedChannelRef.current = selectedChannel;
  const allChannelsRef = useRef<Channel[]>(allChannels);
  allChannelsRef.current = allChannels;
  const isDirectLandingRef = useRef<boolean>(true);
  const allowExitRef = useRef<boolean>(false);
  const userClosedPlayerRef = useRef<boolean>(false);
  const resolvedRouteKeyRef = useRef<string>('');
  const fetchedTargetedFeedsRef = useRef<Set<string>>(new Set());
  const suppressNextPopStateRef = useRef<boolean>(false);
  const prevActiveCategoryForFiltersRef = useRef<string>(activeCategory);
  const prevSearchAndCatRef = useRef<{ search: string; category: string }>({
    search: debouncedSearchQuery,
    category: activeCategory,
  });
  const savedBrowseStateRef = useRef<BrowseStateSnapshot>(initialBrowse);
  const pendingScrollRestoreRef = useRef<{ gridScrollTop: number; categoryScrollLeft: number } | null>(
    initialBrowseRef.current.hasSavedState && (initialBrowse.gridScrollTop > 0 || initialBrowse.categoryScrollLeft > 0)
      ? { gridScrollTop: initialBrowse.gridScrollTop, categoryScrollLeft: initialBrowse.categoryScrollLeft }
      : null
  );
  const wasPlayerOpenRef = useRef<boolean>(false);

  // Reset Sony, Willow Match, Tapmad, FM Radio, Tamil Local, OTT, and Jio STB filters ONLY when primary category changes
  useEffect(() => {
    if (prevActiveCategoryForFiltersRef.current === activeCategory) {
      return;
    }
    prevActiveCategoryForFiltersRef.current = activeCategory;
    setSelectedSonyCategory('All');
    setSelectedSonyStatus('All');
    setSonySportDropdownOpen(false);
    setSonyStatusDropdownOpen(false);
    setSelectedWillowMatchStatus('All');
    setWillowMatchStatusDropdownOpen(false);
    setSelectedTapmadStatus('All');
    setTapmadStatusDropdownOpen(false);
    setSelectedPrimeStatus('All');
    setPrimeStatusDropdownOpen(false);
    setSelectedFancodeStatus('All');
    setFancodeStatusDropdownOpen(false);
    setSelectedFmLanguage('All');
    setFmLanguageDropdownOpen(false);
    setSelectedTamilLocalLanguage('All');
    setTamilLocalLanguageDropdownOpen(false);
    setSelectedOttPlatform('All');
    setOttPlatformDropdownOpen(false);
    setSelectedJioStbLanguage('All');
    setJioStbLanguageDropdownOpen(false);
  }, [activeCategory]);
  const [showDevtoolsWarning, setShowDevtoolsWarning] = useState(false);
  const isDevToolsOpen = useDevToolsDetector();
  const [isTvUser, setIsTvUser] = useState<boolean>(() => isTvOrAndroidTv());
  const [isMobileUser] = useState<boolean>(() => {
    if (isMobileDevice()) return true;
    if (typeof window !== 'undefined') {
      const hasTouch = (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
      if (hasTouch) return true;
    }
    return false;
  });
  const effectiveDevToolsOpen = (isTvUser || isMobileUser) ? false : isDevToolsOpen;

  const handleDismissDevToolsModal = useCallback(() => {
    setIsTvUser(true);
    setDeviceTvMode(true);
  }, []);
  const [isIptvLoading, setIsIptvLoading] = useState<boolean>(false);
  const [isSriLankaLoading, setIsSriLankaLoading] = useState<boolean>(false);
  const [isNelenLoading, setIsNelenLoading] = useState<boolean>(false);
  const [isKidsCartoonsLoading, setIsKidsCartoonsLoading] = useState<boolean>(false);
  const [isSonySportsLoading, setIsSonySportsLoading] = useState<boolean>(false);
  const [isStarLoading, setIsStarLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showRefreshSuccess, setShowRefreshSuccess] = useState(false);
  const [lastAjaxSyncTime, setLastAjaxSyncTime] = useState<string>(new Date().toLocaleTimeString());
  const [ajaxSyncing, setAjaxSyncing] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const isMobileMenuOpenRef = useRef(isMobileMenuOpen);
  isMobileMenuOpenRef.current = isMobileMenuOpen;
  const showSettingsRef = useRef(showSettings);
  showSettingsRef.current = showSettings;
  const selectedMatchDetailsRef = useRef<Channel | null>(selectedMatchDetails);
  selectedMatchDetailsRef.current = selectedMatchDetails;
  const showExitModalRef = useRef(showExitModal);
  showExitModalRef.current = showExitModal;
  const [jioCookieInput, setJioCookieInput] = useState('');
  const [customBackendInput, setCustomBackendInput] = useState('');
  const [savedSettingsSuccess, setSavedSettingsSuccess] = useState(false);
  const [bypassProxy, setBypassProxy] = useState<boolean>(() => {
    const saved = localStorage.getItem('streamlive_bypass_proxy');
    if (saved === null) {
      localStorage.setItem('streamlive_bypass_proxy', 'false');
      return false;
    }
    return saved === 'true';
  });
  
  // Load custom settings when panel triggers
  useEffect(() => {
    const savedCookie = localStorage.getItem('jio_live_cookie') || '';
    setJioCookieInput(savedCookie);
    const savedBackend = localStorage.getItem('CUSTOM_BACKEND_URL') || '';
    setCustomBackendInput(savedBackend);
    const savedBypass = localStorage.getItem('streamlive_bypass_proxy') === 'true';
    setBypassProxy(savedBypass);
  }, [showSettings]);
  
  // Fast auto-dismiss splash screen so users never wait on a blank loading screen
  useEffect(() => {
    if (showSplash) {
      const timer = setTimeout(() => {
        setShowSplash(false);
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [showSplash]);

  // Custom scrolling chunk rendering to avoid heavy DOM loads (1000+ items)
  const [visibleCount, setVisibleCount] = useState(() => Math.max(60, initialBrowse.visibleCount || 60));
  const scrollThrottleRef = useRef(false);
  const scrollFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (scrollFallbackTimerRef.current) {
        clearTimeout(scrollFallbackTimerRef.current);
      }
    };
  }, []);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const categoryScrollRef = useRef<HTMLDivElement | null>(null);
  const sidebarCategoryScrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollCatLeft, setCanScrollCatLeft] = useState(false);
  const [canScrollCatRight, setCanScrollCatRight] = useState(false);
  const [canScrollSidebarCatLeft, setCanScrollSidebarCatLeft] = useState(false);
  const [canScrollSidebarCatRight, setCanScrollSidebarCatRight] = useState(false);
  const catScrollBtnStateRef = useRef({
    left: false,
    right: false,
    sideLeft: false,
    sideRight: false,
  });
  const catScrollRafRef = useRef<number | null>(null);

  const liveBrowseValuesRef = useRef({
    activeCategory,
    searchQuery,
    selectedSonyCategory,
    selectedSonyStatus,
    selectedWillowMatchStatus,
    selectedTapmadStatus,
    selectedPrimeStatus,
    selectedFancodeStatus,
    selectedFmLanguage,
    selectedTamilLocalLanguage,
    selectedOttPlatform,
    selectedJioStbLanguage,
    visibleCount,
    isSportsPage,
  });
  liveBrowseValuesRef.current = {
    activeCategory,
    searchQuery,
    selectedSonyCategory,
    selectedSonyStatus,
    selectedWillowMatchStatus,
    selectedTapmadStatus,
    selectedPrimeStatus,
    selectedFancodeStatus,
    selectedFmLanguage,
    selectedTamilLocalLanguage,
    selectedOttPlatform,
    selectedJioStbLanguage,
    visibleCount,
    isSportsPage,
  };

  const captureBrowseSnapshot = useCallback((): BrowseStateSnapshot => {
    const v = liveBrowseValuesRef.current;
    const gridEl = gridScrollRef.current;
    const catEl = categoryScrollRef.current;
    return {
      activeCategory: v.activeCategory,
      searchQuery: v.searchQuery,
      selectedSonyCategory: v.selectedSonyCategory,
      selectedSonyStatus: v.selectedSonyStatus,
      selectedWillowMatchStatus: v.selectedWillowMatchStatus,
      selectedTapmadStatus: v.selectedTapmadStatus,
      selectedPrimeStatus: v.selectedPrimeStatus,
      selectedFancodeStatus: v.selectedFancodeStatus,
      selectedFmLanguage: v.selectedFmLanguage,
      selectedTamilLocalLanguage: v.selectedTamilLocalLanguage,
      selectedOttPlatform: v.selectedOttPlatform,
      selectedJioStbLanguage: v.selectedJioStbLanguage,
      visibleCount: v.visibleCount,
      gridScrollTop: gridEl ? gridEl.scrollTop : savedBrowseStateRef.current.gridScrollTop,
      categoryScrollLeft: catEl ? catEl.scrollLeft : savedBrowseStateRef.current.categoryScrollLeft,
      isSportsPage: v.isSportsPage,
    };
  }, []);

  const persistBrowseState = useCallback((snapshot: BrowseStateSnapshot) => {
    savedBrowseStateRef.current = snapshot;
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem(BROWSE_STATE_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {}
  }, []);

  const restoreBrowseState = useCallback((incoming?: Partial<BrowseStateSnapshot> | null) => {
    if (!incoming) return;
    const next: BrowseStateSnapshot = { ...DEFAULT_BROWSE_STATE, ...incoming };
    savedBrowseStateRef.current = next;
    // Prevent category/search reset effects from wiping restored sub-filters & scrollTop
    prevActiveCategoryForFiltersRef.current = next.activeCategory;
    prevSearchAndCatRef.current = { search: next.searchQuery, category: next.activeCategory };
    setActiveCategory(next.activeCategory);
    setSearchQuery(next.searchQuery);
    setDebouncedSearchQuery(next.searchQuery);
    setSelectedSonyCategory(next.selectedSonyCategory);
    setSelectedSonyStatus(next.selectedSonyStatus);
    setSelectedWillowMatchStatus(next.selectedWillowMatchStatus);
    setSelectedTapmadStatus(next.selectedTapmadStatus);
    setSelectedPrimeStatus(next.selectedPrimeStatus);
    setSelectedFancodeStatus(next.selectedFancodeStatus);
    setSelectedFmLanguage(next.selectedFmLanguage);
    setSelectedTamilLocalLanguage(next.selectedTamilLocalLanguage);
    setSelectedOttPlatform(next.selectedOttPlatform);
    setSelectedJioStbLanguage(next.selectedJioStbLanguage);
    setVisibleCount(Math.max(60, next.visibleCount || 60));
    pendingScrollRestoreRef.current = {
      gridScrollTop: next.gridScrollTop || 0,
      categoryScrollLeft: next.categoryScrollLeft || 0,
    };
  }, []);

  const updateCategoryScrollButtons = useCallback(() => {
    const mainEl = categoryScrollRef.current;
    if (mainEl) {
      const nextLeft = mainEl.scrollLeft > 2;
      const nextRight = mainEl.scrollLeft + mainEl.clientWidth < mainEl.scrollWidth - 2;
      if (catScrollBtnStateRef.current.left !== nextLeft) {
        catScrollBtnStateRef.current.left = nextLeft;
        setCanScrollCatLeft(nextLeft);
      }
      if (catScrollBtnStateRef.current.right !== nextRight) {
        catScrollBtnStateRef.current.right = nextRight;
        setCanScrollCatRight(nextRight);
      }
    }
    const sideEl = sidebarCategoryScrollRef.current;
    if (sideEl) {
      const nextSideLeft = sideEl.scrollLeft > 2;
      const nextSideRight = sideEl.scrollLeft + sideEl.clientWidth < sideEl.scrollWidth - 2;
      if (catScrollBtnStateRef.current.sideLeft !== nextSideLeft) {
        catScrollBtnStateRef.current.sideLeft = nextSideLeft;
        setCanScrollSidebarCatLeft(nextSideLeft);
      }
      if (catScrollBtnStateRef.current.sideRight !== nextSideRight) {
        catScrollBtnStateRef.current.sideRight = nextSideRight;
        setCanScrollSidebarCatRight(nextSideRight);
      }
    }
  }, []);

  const scheduleUpdateCategoryScrollButtons = useCallback(() => {
    if (catScrollRafRef.current !== null) return;
    catScrollRafRef.current = requestAnimationFrame(() => {
      catScrollRafRef.current = null;
      updateCategoryScrollButtons();
    });
  }, [updateCategoryScrollButtons]);

  const scrollCategoryBar = useCallback((ref: React.RefObject<HTMLDivElement | null>, direction: 'left' | 'right', step = 240) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth',
    });
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(updateCategoryScrollButtons);
    window.addEventListener('resize', scheduleUpdateCategoryScrollButtons);
    return () => {
      cancelAnimationFrame(raf);
      if (catScrollRafRef.current !== null) {
        cancelAnimationFrame(catScrollRafRef.current);
        catScrollRafRef.current = null;
      }
      window.removeEventListener('resize', scheduleUpdateCategoryScrollButtons);
    };
  }, [updateCategoryScrollButtons, scheduleUpdateCategoryScrollButtons, selectedChannel, allChannels.length]);

  // Lock body scroll on mobile drawer or modals
  useEffect(() => {
    if (isMobileMenuOpen || showSettings || selectedMatchDetails) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
  }, [isMobileMenuOpen, showSettings, selectedMatchDetails]);

  // Disable developer tools (Right-click context menu, F12, Ctrl+Shift+I/J/C, Cmd+Option+I/J/C, Ctrl+U)
  // Fully bypassed and disabled on Mobile, Tablets, Smart TVs and Android TV
  useEffect(() => {
    if (isExemptClient()) {
      return; // Never block keys or contextmenu on Mobile or TV
    }

    let timeoutId: any = null;

    const triggerWarning = () => {
      if (isExemptClient()) return;
      setShowDevtoolsWarning(true);
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        setShowDevtoolsWarning(false);
      }, 5000); // Alarm displayed for 5 seconds
    };

    // Expose warning trigger globally so main.tsx or other blocks can trigger it directly
    (window as any).__triggerDevtoolsWarning = triggerWarning;

    const handleContextMenu = (e: MouseEvent) => {
      if (isExemptClient()) return;
      e.preventDefault();
      triggerWarning();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isExemptClient()) return;
      const keyCode = e.keyCode || e.which;
      let blocked = false;

      // Prevent F12
      if (e.key === 'F12' || keyCode === 123) {
        blocked = true;
      }
      // Prevent Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C, Ctrl+Shift+K, Ctrl+Shift+L
      else if (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C' || e.key === 'K' || e.key === 'L' || e.key === 'i' || e.key === 'j' || e.key === 'c' || e.key === 'k' || e.key === 'l')) {
        blocked = true;
      }
      // Prevent Cmd+Option+I, Cmd+Option+J, Cmd+Option+C (Mac)
      else if (e.metaKey && e.altKey && (e.key === 'i' || e.key === 'j' || e.key === 'c' || e.key === 'I' || e.key === 'J' || e.key === 'C')) {
        blocked = true;
      }
      // Prevent Ctrl+U / Cmd+U (View Source)
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'u' || e.key === 'U')) {
        blocked = true;
      }

      if (blocked) {
        e.preventDefault();
        e.stopPropagation();
        triggerWarning();
      }
    };

    // Also listen to secondary/deep warnings generated from main.tsx's intervals or overrides
    const handleCustomWarning = () => {
      triggerWarning();
    };

    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('devtools-warning', handleCustomWarning);

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('devtools-warning', handleCustomWarning);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  // Global 3-click ad trigger is handled in index.html for the loaded ad script

  const copyTextSafely = async (text: string): Promise<boolean> => {
    if (!text || typeof document === 'undefined') return false;
    try {
      if (typeof window !== 'undefined' && typeof window.focus === 'function' && !document.hasFocus()) {
        window.focus();
      }
      if (navigator.clipboard?.writeText && document.hasFocus()) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall back to execCommand copy below when Clipboard API is blocked or document is unfocused
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      const copiedOk = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copiedOk;
    } catch {
      return false;
    }
  };

  const handleShare = async () => {
    const shareUrl = selectedChannel
      ? `${window.location.origin}${getChannelTargetUrl(selectedChannel)}`
      : window.location.href;

    const shareData = {
      title: 'STREAMLIVE',
      text: selectedChannel 
        ? `Watch ${selectedChannel.name} live on STREAMLIVE!` 
        : 'Watch Live Channels on STREAMLIVE!',
      url: shareUrl
    };
    
    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
        await navigator.share(shareData);
        return;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return;
      }
    }

    const ok = await copyTextSafely(shareUrl);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleOpenSportsPage = useCallback(() => {
    userClosedPlayerRef.current = true;
    resolvedRouteKeyRef.current = '';
    setResolvingDeepLink(false);
    setSelectedChannel(null);
    setIsSportsPage(true);
    setIsMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      const snapshot = { ...captureBrowseSnapshot(), isSportsPage: true };
      persistBrowseState(snapshot);
      const params = new URLSearchParams(window.location.search);
      ['url', 'stream', 'stream_url', 'event', 'eventId', 'event_id', 'matchId', 'id', 'match_id', 'tnt', 'tntsports', 'tnt_sports', 'channel', 'ch', 'fc', 'fancode', 'sliv', 'sonyliv'].forEach(p => params.delete(p));
      params.set('page', 'sports');
      window.history.pushState({ page: 'sports', browseState: snapshot }, '', '/?' + params.toString());
    }
  }, [captureBrowseSnapshot, persistBrowseState]);

  const handleExitSportsPage = useCallback(() => {
    setIsSportsPage(false);
    if (typeof window !== 'undefined') {
      const snapshot = { ...captureBrowseSnapshot(), isSportsPage: false };
      persistBrowseState(snapshot);
      const params = new URLSearchParams(window.location.search);
      params.delete('page');
      const newSearch = params.toString();
      window.history.replaceState({ page: 'home', browseState: snapshot }, '', '/' + (newSearch ? '?' + newSearch : ''));
    }
  }, [captureBrowseSnapshot, persistBrowseState]);

  const handleBackToHome = useCallback(() => {
    userClosedPlayerRef.current = true;
    resolvedRouteKeyRef.current = '';
    setResolvingDeepLink(false);
    const snapshot = savedBrowseStateRef.current;
    pendingScrollRestoreRef.current = {
      gridScrollTop: snapshot.gridScrollTop || 0,
      categoryScrollLeft: snapshot.categoryScrollLeft || 0,
    };
    setSelectedChannel(null);
    if (typeof window !== 'undefined' && window.history.state?.page === 'player') {
      suppressNextPopStateRef.current = true;
      window.history.back();
    } else if (typeof window !== 'undefined') {
      const currentSnapshot = captureBrowseSnapshot();
      persistBrowseState(currentSnapshot);
      const params = new URLSearchParams(window.location.search);
      ['url', 'stream', 'stream_url', 'event', 'eventId', 'event_id', 'matchId', 'id', 'match_id', 'tnt', 'tntsports', 'tnt_sports', 'channel', 'ch', 'fc', 'fancode', 'sliv', 'sonyliv'].forEach(p => params.delete(p));
      if (isSportsPageRef.current) {
        params.set('page', 'sports');
      }
      const newSearch = params.toString();
      window.history.replaceState(
        { page: isSportsPageRef.current ? 'sports' : 'home', browseState: currentSnapshot },
        '',
        '/' + (newSearch ? '?' + newSearch : '')
      );
    }
  }, [captureBrowseSnapshot, persistBrowseState]);

  const handleConfirmExit = useCallback(() => {
    allowExitRef.current = true;
    setShowExitModal(false);
    
    // Attempt standard browser history exit
    if (window.history.length > 1) {
      window.history.back();
    }
    
    // Attempt window.close if opened as popup/tab
    setTimeout(() => {
      try {
        window.close();
      } catch {}
      setTimeout(() => {
        setHasExited(true);
      }, 300);
    }, 100);
  }, []);

  const handleChannelClick = useCallback((c: Channel) => {
    let target = c;
    if (isFancodeChannel(c)) {
      const proxied = processFancodeUrl(c.stream_url || c.url || '');
      target = {
        ...c,
        stream_url: proxied,
        url: proxied
      };
    }
    // Capture current category, filters, search, visibleCount, and exact scroll position before opening player
    const snapshot = captureBrowseSnapshot();
    persistBrowseState(snapshot);
    if (typeof window !== 'undefined' && window.history.state?.page !== 'player') {
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      window.history.replaceState(
        {
          ...(window.history.state && typeof window.history.state === 'object' ? window.history.state : { page: isSportsPageRef.current ? 'sports' : 'home' }),
          browseState: snapshot,
        },
        '',
        currentUrl
      );
    }

    userClosedPlayerRef.current = false;
    setResolvingDeepLink(false);
    const targetUrl = getChannelTargetUrl(target);
    resolvedRouteKeyRef.current = targetUrl;
    window.history.pushState({ page: 'player', channelId: target.id, browseState: snapshot }, '', targetUrl);
    setSelectedChannel(target);

    // For Sony Sports section channels, always fetch the freshest live link & token right on click
    if (isSonyChannel(c)) {
      fetchLiveSonyChannelLink(target)
        .then(({ channel: liveChannel, allSony }) => {
          if (allSony.length > 0) {
            setAllChannels(prev => {
              const nonSony = prev.filter(ch => !isSonyChannel(ch));
              return ensureUniqueChannelIds([...nonSony, ...allSony]);
            });
          }
          if (
            selectedChannelRef.current?.id === target.id &&
            (liveChannel.stream_url !== target.stream_url || liveChannel.cookie !== target.cookie)
          ) {
            setSelectedChannel(liveChannel);
          }
        })
        .catch(() => {});
    }

    // For main Gio (streamlivegio.m3u) channels, always fetch the freshest live link, cookie & keys right on click
    if (isGioMainChannel(c)) {
      fetchLiveGioChannelLink(target)
        .then(({ channel: liveChannel, allGio }) => {
          if (allGio.length > 0) {
            setAllChannels(prev => {
              const nonGio = prev.filter(ch => !isGioMainChannel(ch));
              return ensureUniqueChannelIds([...allGio, ...nonGio]);
            });
          }
          if (
            selectedChannelRef.current?.id === target.id &&
            (
              liveChannel.stream_url !== target.stream_url ||
              liveChannel.cookie !== target.cookie ||
              liveChannel.licenseKey !== target.licenseKey ||
              liveChannel.key !== target.key
            )
          ) {
            setSelectedChannel(liveChannel);
          }
        })
        .catch(() => {});
    }
  }, [captureBrowseSnapshot, persistBrowseState]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setLoading(true);
    try {
      // Clear localStorage & memory caches
      clearMemoryCachedChannels();
      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('streamlive_cached_channels') || key === 'streamlive_star_cache_v1') {
          localStorage.removeItem(key);
        }
      });
      // Fetch fresh channels in parallel (excluding removed BB LIVE, Sports Link, and Hotstar sections)
      const [mainRes, ottRes, iptvRes, sriLankaRes, nelenRes, kidsCartoonsRes, sonyRes, sonyLivRes, starRes] = await Promise.allSettled([
        fetchChannels(true),
        fetchOttChannels(),
        fetchIptvChannels(true),
        fetchSriLankaChannels(true),
        fetchNelenChannels(true),
        fetchKidsCartoonsChannels(true),
        fetchSonyChannels(true),
        fetchSonyLivChannels(true),
        fetchStarChannels(true)
      ]);
      const mainList = mainRes.status === 'fulfilled' && Array.isArray(mainRes.value)
        ? mainRes.value.filter(c =>
            !isHotstarChannel(c) &&
            !isBiggBossChannel(c) &&
            !isSportsLinkChannel(c) &&
            !isStarChannel(c) &&
            !isOttChannel(c) &&
            !isIptvChannel(c) &&
            !isSriLankaChannel(c) &&
            !isNelenChannel(c) &&
            !isKidsCartoonsChannel(c) &&
            !isSonyChannel(c) &&
            !isSonyLivChannel(c)
          )
        : allChannels.filter(c =>
            !isHotstarChannel(c) &&
            !isStarChannel(c) &&
            !isOttChannel(c) &&
            !isIptvChannel(c) &&
            !isSriLankaChannel(c) &&
            !isNelenChannel(c) &&
            !isKidsCartoonsChannel(c) &&
            !isSonyChannel(c) &&
            !isSonyLivChannel(c)
          );
      const ottList = ottRes.status === 'fulfilled' ? ottRes.value : [];
      const iptvList = iptvRes.status === 'fulfilled' ? iptvRes.value : [];
      const sriLankaList = sriLankaRes.status === 'fulfilled' ? sriLankaRes.value : [];
      const nelenList = nelenRes.status === 'fulfilled' ? nelenRes.value : [];
      const kidsCartoonsList = kidsCartoonsRes.status === 'fulfilled' ? kidsCartoonsRes.value : [];
      const sonyList = sonyRes.status === 'fulfilled' ? sonyRes.value : [];
      const sonyLivList = sonyLivRes.status === 'fulfilled' ? sonyLivRes.value : [];
      const starList = starRes.status === 'fulfilled' ? starRes.value : [];
      setAllChannels(ensureUniqueChannelIds([
        ...mainList,
        ...ottList,
        ...iptvList,
        ...sriLankaList,
        ...nelenList,
        ...kidsCartoonsList,
        ...sonyList,
        ...sonyLivList,
        ...starList
      ]));
      setShowRefreshSuccess(true);
      setTimeout(() => setShowRefreshSuccess(false), 3000);
    } catch (err) {
      console.error('Error manual refreshing channels:', err);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  // Debounce searchQuery to prevent UI stutter/lag during human fast typing
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      const hasCached = getCachedChannels().length > 0;
      if (!hasCached) setLoading(true);
      // Fast splash dismiss so user immediately sees instant content
      const splashTimer = setTimeout(() => {
        if (isMounted) setShowSplash(false);
      }, 150);

      try {
        const needsImmediateBg =
          hasChannelDeepLinkInLocation() ||
          ['OTT', 'IPTV', 'Sri Lanka', 'Nelen', 'Kids & Cartoons'].includes(initialBrowse.activeCategory);

        const runBackgroundFeeds = () =>
          Promise.allSettled([
            fetchOttChannels(),
            fetchIptvChannels(),
            fetchSriLankaChannels(),
            fetchNelenChannels(),
            fetchKidsCartoonsChannels()
          ])
            .then(([ottRes, iptvRes, sriLankaRes, nelenRes, kidsRes]) => {
              if (!isMounted) return;
              const ottMovies = ottRes.status === 'fulfilled' && Array.isArray(ottRes.value) ? ottRes.value : [];
              const iptvChs = iptvRes.status === 'fulfilled' && Array.isArray(iptvRes.value) ? iptvRes.value : [];
              const sriLankaChs = sriLankaRes.status === 'fulfilled' && Array.isArray(sriLankaRes.value) ? sriLankaRes.value : [];
              const nelenChs = nelenRes.status === 'fulfilled' && Array.isArray(nelenRes.value) ? nelenRes.value : [];
              const kidsChs = kidsRes.status === 'fulfilled' && Array.isArray(kidsRes.value) ? kidsRes.value : [];

              const hasAny =
                ottMovies.length > 0 ||
                iptvChs.length > 0 ||
                sriLankaChs.length > 0 ||
                nelenChs.length > 0 ||
                kidsChs.length > 0;

              if (hasAny) {
                startTransition(() => {
                  setAllChannels(prev => {
                    const base = prev.filter(
                      c =>
                        !(ottMovies.length > 0 && isOttChannel(c)) &&
                        !(iptvChs.length > 0 && isIptvChannel(c)) &&
                        !(sriLankaChs.length > 0 && isSriLankaChannel(c)) &&
                        !(nelenChs.length > 0 && isNelenChannel(c)) &&
                        !(kidsChs.length > 0 && isKidsCartoonsChannel(c))
                    );
                    return ensureUniqueChannelIds([
                      ...base,
                      ...ottMovies,
                      ...iptvChs,
                      ...sriLankaChs,
                      ...nelenChs,
                      ...kidsChs
                    ]);
                  });
                });
              }
            })
            .finally(() => {
              if (isMounted) setBackgroundLoaded(true);
            });

        // Prioritize primary /api/channels fetch & initial viewport logos before firing secondary feeds
        const mainPromise = fetchChannels()
          .then(fetched => {
            if (!isMounted) return;
            const filtered = (fetched || []).filter(
              c => !isBiggBossChannel(c) && !isSportsLinkChannel(c) && !isHotstarChannel(c)
            );
            if (filtered.length > 0) {
              const hasFilteredSonyLiv = filtered.some(isSonyLivChannel);
              const hasFilteredStar = filtered.some(isStarChannel);
              const applyMain = () => {
                setAllChannels(prev => {
                  const bgExtras = prev.filter(
                    c => !isHotstarChannel(c) && (isOttChannel(c) || isIptvChannel(c) || isSriLankaChannel(c) || isNelenChannel(c) || isKidsCartoonsChannel(c) || (!hasFilteredSonyLiv && isSonyLivChannel(c)) || (!hasFilteredStar && isStarChannel(c)))
                  );
                  const mainOnly = filtered.filter(
                    c => !isOttChannel(c) && !isIptvChannel(c) && !isSriLankaChannel(c) && !isNelenChannel(c) && !isKidsCartoonsChannel(c)
                  );
                  return ensureUniqueChannelIds([...mainOnly, ...bgExtras]);
                });
              };
              if (hasCached) {
                startTransition(applyMain);
              } else {
                applyMain();
              }
            }
          })
          .finally(() => {
            clearTimeout(splashTimer);
            if (isMounted) {
              setLoading(false);
              setShowSplash(false);
            }
            if (typeof window !== 'undefined') {
              const warmPlayer = () => {
                import('./components/VideoPlayer').catch(() => {});
                import('shaka-player/dist/shaka-player.ui.js').catch(() => {});
                const w = window as any;
                if (!w.__streamAssetsWarmed) {
                  w.__streamAssetsWarmed = true;
                  const lowPri = { priority: 'low' } as RequestInit;
                  fetch('/iptv-player.html', lowPri).catch(() => {});
                  fetch('/vendor/hls.min.js', lowPri).catch(() => {});
                  fetch('/vendor/shaka-player.compiled.js', lowPri).catch(() => {});
                }
              };
              if (typeof (window as any).requestIdleCallback === 'function') {
                (window as any).requestIdleCallback(warmPlayer, { timeout: 1000 });
              } else {
                setTimeout(warmPlayer, 150);
              }
            }
          });

        if (needsImmediateBg) {
          await Promise.allSettled([mainPromise, runBackgroundFeeds()]);
        } else {
          await mainPromise;
          if (!isMounted) return;
          const launchBg = () => {
            if (isMounted) runBackgroundFeeds();
          };
          if (typeof window !== 'undefined' && typeof (window as any).requestIdleCallback === 'function') {
            (window as any).requestIdleCallback(launchBg, { timeout: 1200 });
          } else {
            setTimeout(launchBg, 120);
          }
        }
      } catch (err) {
        console.error('Error fetching channels:', err);
        if (isMounted) {
          setBackgroundLoaded(true);
          setLoading(false);
          setShowSplash(false);
        }
      }
    };

    load();

    // Real-time live playlist sync (SSE push + smart polling fallback + resume/online sync)
    let liveSyncInFlight = false;
    let lastLiveSyncTime = 0;
    let lastKnownPlaylistVersion = 0;
    let playlistEventSource: EventSource | null = null;
    let sseConnected = false;

    const applyUpdatedSelectedChannel = (latestList: Channel[]) => {
      const cur = selectedChannelRef.current;
      if (!cur || cur.id === 'custom-url-stream') return;
      const match = latestList.find(c => c.id === cur.id);
      if (!match) return;
      if (
        match.url !== cur.url ||
        match.stream_url !== cur.stream_url ||
        match.cookie !== cur.cookie ||
        match.key !== cur.key ||
        match.keyId !== cur.keyId ||
        match.key_id !== cur.key_id ||
        match.licenseKey !== cur.licenseKey
      ) {
        setSelectedChannel(match);
      }
    };

    const syncActiveCategoryFeed = async (): Promise<{ filterOut: (c: Channel) => boolean; items: Channel[] } | null> => {
      const cat = (activeCategoryRef.current || '').toLowerCase();
      try {
        if (cat === 'fc' || cat === 'fancode') {
          const items = await fetchFancodeChannels();
          return items.length > 0 ? { filterOut: isFancodeChannel, items } : null;
        }
        if (cat === 'sony liv' || cat === 'sony live') {
          const items = await fetchSonyLivChannels(true);
          return items.length > 0 ? { filterOut: isSonyLivChannel, items } : null;
        }
        if (cat === 'sony sports' || cat === 'sony') {
          const items = await fetchSonyChannels(true);
          return items.length > 0 ? { filterOut: isSonyChannel, items } : null;
        }
        if (cat === 'willow match') {
          const items = await fetchWillowMatchChannels();
          return items.length > 0 ? { filterOut: isWillowMatchChannel, items } : null;
        }
        if (cat === 'tapmad') {
          const items = await fetchTapmadChannels();
          return items.length > 0 ? { filterOut: isTapmadChannel, items } : null;
        }
        if (cat === 'sonyliv x prime' || cat === 'prime video') {
          const items = await fetchPrimeVideoChannels();
          return items.length > 0 ? { filterOut: isPrimeVideoChannel, items } : null;
        }
        if (cat === 'tnt sports') {
          const items = await fetchTntChannels();
          return items.length > 0 ? { filterOut: isTntChannel, items } : null;
        }
        if (cat === 'star') {
          const items = await fetchStarChannels(true);
          return items.length > 0 ? { filterOut: isStarChannel, items } : null;
        }
        if (cat === 'zee5') {
          const items = await fetchZee5Channels(true);
          return items.length > 0 ? { filterOut: isZee5Channel, items } : null;
        }
        if (cat === 'tamil local') {
          const items = await fetchTamilLocalChannels(true);
          return items.length > 0 ? { filterOut: isTamilLocalChannel, items } : null;
        }
      } catch {}
      return null;
    };

    const syncLivePlaylist = async (forceRemote = false) => {
      if (!isMounted || liveSyncInFlight) return;
      const now = Date.now();
      if (!forceRemote && now - lastLiveSyncTime < 15_000) return;
      liveSyncInFlight = true;
      lastLiveSyncTime = now;
      setAjaxSyncing(true);
      try {
        const [mainRes, catRes] = await Promise.allSettled([
          fetchChannels(forceRemote),
          syncActiveCategoryFeed()
        ]);
        if (!isMounted) return;

        const fetchedMain = mainRes.status === 'fulfilled' && Array.isArray(mainRes.value)
          ? mainRes.value.filter(c => !isBiggBossChannel(c) && !isSportsLinkChannel(c) && !isHotstarChannel(c))
          : [];
        const catUpdate = catRes.status === 'fulfilled' ? catRes.value : null;

        if (fetchedMain.length > 0 || catUpdate) {
          startTransition(() => {
            setAllChannels(prev => {
              let next = prev;
              if (fetchedMain.length > 0) {
                const hasFilteredSonyLiv = fetchedMain.some(isSonyLivChannel);
                const hasFilteredStar = fetchedMain.some(isStarChannel);
                const bgExtras = prev.filter(
                  c =>
                    !isHotstarChannel(c) && (
                      isOttChannel(c) ||
                      isIptvChannel(c) ||
                      isSriLankaChannel(c) ||
                      isNelenChannel(c) ||
                      isKidsCartoonsChannel(c) ||
                      (!hasFilteredSonyLiv && isSonyLivChannel(c)) ||
                      (!hasFilteredStar && isStarChannel(c))
                    )
                );
                const mainOnly = fetchedMain.filter(
                  c =>
                    !isOttChannel(c) &&
                    !isIptvChannel(c) &&
                    !isSriLankaChannel(c) &&
                    !isNelenChannel(c) &&
                    !isKidsCartoonsChannel(c)
                );
                next = ensureUniqueChannelIds([...mainOnly, ...bgExtras]);
              }
              if (catUpdate && catUpdate.items.length > 0) {
                next = ensureUniqueChannelIds([...next.filter(c => !catUpdate.filterOut(c)), ...catUpdate.items]);
              }
              const merged = mergeChannelsIfChanged(prev, next);
              if (merged !== prev) {
                queueMicrotask(() => {
                  if (isMounted) applyUpdatedSelectedChannel(merged);
                });
              }
              return merged;
            });
          });
          setLastAjaxSyncTime(new Date().toLocaleTimeString());
        }
      } catch {}
      finally {
        liveSyncInFlight = false;
        if (isMounted) setAjaxSyncing(false);
      }
    };

    const checkVersionAndSync = async () => {
      if (!isMounted || document.visibilityState === 'hidden') return;
      if (isStaticNoBackend()) {
        await syncLivePlaylist(true);
        return;
      }
      const ver = await fetchPlaylistVersion();
      if (!isMounted) return;
      if (ver && ver.version > lastKnownPlaylistVersion) {
        lastKnownPlaylistVersion = ver.version;
        await syncLivePlaylist(false);
      } else if (!ver) {
        await syncLivePlaylist(false);
      }
    };

    // Connect real-time SSE stream when backed by the Node server
    if (typeof window !== 'undefined' && typeof EventSource !== 'undefined' && !isStaticNoBackend()) {
      try {
        playlistEventSource = new EventSource(getApiUrl('/api/playlist-events'));
        playlistEventSource.addEventListener('connected', (ev: MessageEvent) => {
          sseConnected = true;
          try {
            const data = JSON.parse(ev.data || '{}');
            const v = Number(data.version) || 0;
            if (lastKnownPlaylistVersion > 0 && v > lastKnownPlaylistVersion) {
              lastKnownPlaylistVersion = v;
              syncLivePlaylist(false);
            } else if (v > 0) {
              lastKnownPlaylistVersion = v;
            }
          } catch {}
        });
        playlistEventSource.addEventListener('playlist-updated', (ev: MessageEvent) => {
          try {
            const data = JSON.parse(ev.data || '{}');
            const v = Number(data.version) || 0;
            if (v > lastKnownPlaylistVersion) {
              lastKnownPlaylistVersion = v;
            }
          } catch {}
          syncLivePlaylist(false);
        });
        playlistEventSource.onerror = () => {
          sseConnected = false;
          if (playlistEventSource && playlistEventSource.readyState === EventSource.CLOSED) {
            playlistEventSource.close();
            playlistEventSource = null;
          }
        };
      } catch {}
    }

    // Cache-first cookie initialization + silent background live refresh + 5-min auto-update
    const applyLiveCookie = (liveCookie: string) => {
      if (!isMounted) return;
      const hasValidGlobal = Boolean(liveCookie && liveCookie !== '__sf_map_updated__' && !isCookieExpired(liveCookie));
      if (!hasValidGlobal && !hasFreshSfCookieMap()) return;
      const cookieArg = hasValidGlobal ? liveCookie : '';
      setAllChannels(prev => syncAllChannelsWithCookie(cookieArg, prev));
      if (selectedChannelRef.current) {
        const cur = selectedChannelRef.current;
        const [updated] = syncAllChannelsWithCookie(cookieArg, [cur]);
        if (updated && (updated.cookie !== cur.cookie || updated.stream_url !== cur.stream_url)) {
          setSelectedChannel(updated);
        }
      }
    };

    const unsubscribeCookie = onCookieUpdated(applyLiveCookie);
    fetchPrimaryCookie(false).then(applyLiveCookie).catch(() => {});

    const cookieInterval = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      fetchPrimaryCookie(true).then(applyLiveCookie).catch(() => {});
    }, 5 * 60 * 1000);

    // Lightweight live playlist poll (backs up SSE and powers static hosts like Netlify)
    const playlistPollInterval = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (!sseConnected) {
        checkVersionAndSync().catch(() => {});
      } else {
        // When SSE is active, only refresh dynamic active-category live events silently
        syncActiveCategoryFeed().then(catUpdate => {
          if (!isMounted || !catUpdate || catUpdate.items.length === 0) return;
          startTransition(() => {
            setAllChannels(prev => {
              const next = ensureUniqueChannelIds([...prev.filter(c => !catUpdate.filterOut(c)), ...catUpdate.items]);
              const merged = mergeChannelsIfChanged(prev, next);
              if (merged !== prev) {
                queueMicrotask(() => {
                  if (isMounted) applyUpdatedSelectedChannel(merged);
                });
              }
              return merged;
            });
          });
        }).catch(() => {});
      }
    }, 60 * 1000);

    let lastVisibilityCheck = Date.now();
    const handleResumeSync = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!hasFreshSfCookieMap() || now - lastVisibilityCheck >= 5 * 60 * 1000) {
        fetchPrimaryCookie(true).then(applyLiveCookie).catch(() => {});
      }
      if (now - lastVisibilityCheck >= 30_000) {
        lastVisibilityCheck = now;
        checkVersionAndSync().catch(() => {});
      }
    };
    const handleOnlineSync = () => {
      fetchPrimaryCookie(true).then(applyLiveCookie).catch(() => {});
      syncLivePlaylist(false).catch(() => {});
    };

    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('focus', handleResumeSync);
    window.addEventListener('online', handleOnlineSync);

    return () => {
      isMounted = false;
      if (playlistEventSource) {
        playlistEventSource.close();
        playlistEventSource = null;
      }
      unsubscribeCookie();
      clearInterval(cookieInterval);
      clearInterval(playlistPollInterval);
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('focus', handleResumeSync);
      window.removeEventListener('online', handleOnlineSync);
    };
  }, []);

  // Soft-reset chunk limit ONLY when search query or category actually changes
  useEffect(() => {
    if (
      prevSearchAndCatRef.current.search === debouncedSearchQuery &&
      prevSearchAndCatRef.current.category === activeCategory
    ) {
      return;
    }
    prevSearchAndCatRef.current = { search: debouncedSearchQuery, category: activeCategory };
    pendingScrollRestoreRef.current = null;
    setVisibleCount(60);
    if (gridScrollRef.current) {
      gridScrollRef.current.scrollTop = 0;
    }
  }, [debouncedSearchQuery, activeCategory]);

  // Persist browse state whenever category, search, or sub-filters change while browsing
  useEffect(() => {
    if (selectedChannelRef.current) return;
    const snapshot = captureBrowseSnapshot();
    persistBrowseState(snapshot);
    if (typeof window !== 'undefined' && (window.history.state as any)?.page !== 'player') {
      const currentPage = (window.history.state as any)?.page || (isSportsPageRef.current ? 'sports' : 'home');
      if (currentPage === 'home' || currentPage === 'sports' || currentPage === 'home_guard') {
        const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        window.history.replaceState(
          { ...(window.history.state || {}), page: currentPage, browseState: snapshot },
          '',
          currentUrl
        );
      }
    }
  }, [
    activeCategory,
    debouncedSearchQuery,
    selectedSonyCategory,
    selectedSonyStatus,
    selectedWillowMatchStatus,
    selectedTapmadStatus,
    selectedPrimeStatus,
    selectedFancodeStatus,
    selectedFmLanguage,
    selectedTamilLocalLanguage,
    selectedOttPlatform,
    selectedJioStbLanguage,
    isSportsPage,
    captureBrowseSnapshot,
    persistBrowseState,
  ]);

  // Fast path: resolve self-contained Sports live event links immediately on mount without waiting for channel playlists
  useEffect(() => {
    if (userClosedPlayerRef.current || selectedChannelRef.current) return;
    const directSportsEvent = resolveDirectSportsEventFromLocation();
    if (!directSportsEvent) return;

    const targetPath = getChannelTargetUrl(directSportsEvent);
    resolvedRouteKeyRef.current = targetPath;
    const currentSnapshot = captureBrowseSnapshot();
    if (isDirectLandingRef.current) {
      isDirectLandingRef.current = false;
      window.history.replaceState({ page: 'root_exit' }, '', '/');
      window.history.pushState(
        { page: 'home', browseState: { ...currentSnapshot, isSportsPage: false } },
        '',
        '/'
      );
      window.history.pushState(
        { page: 'player', channelId: directSportsEvent.id, browseState: { ...currentSnapshot, isSportsPage: false } },
        '',
        targetPath
      );
    }
    setIsSportsPage(false);
    setResolvingDeepLink(false);
    setShowSplash(false);
    setSelectedChannel(directSportsEvent);
  }, [captureBrowseSnapshot]);

  // Synchronize hash and query params with selectedChannel (deep-link routing)
  useEffect(() => {
    if (loading || allChannels.length === 0) return;

    const triggerTargetedFeedFetch = (hint: string): boolean => {
      const h = hint.toLowerCase();
      const triggerOnce = (key: string, fetcher: () => Promise<Channel[]>, filterOut: (c: Channel) => boolean) => {
        if (fetchedTargetedFeedsRef.current.has(key)) return false;
        fetchedTargetedFeedsRef.current.add(key);
        fetcher()
          .then(items => {
            if (items && items.length > 0) {
              setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !filterOut(c)), ...items]));
            }
          })
          .catch(err => console.warn(`Targeted deep-link fetch failed for ${key}:`, err));
        return true;
      };

      if (h.startsWith('jiostb-') || h.startsWith('jio-stb')) {
        return triggerOnce('jiostb', fetchJioStbChannels, c => isJioStbChannel(c));
      }
      if (h.startsWith('iptv-')) {
        return triggerOnce('iptv', fetchIptvChannels, c => isIptvChannel(c));
      }
      if (h.startsWith('srilanka-') || h.startsWith('sri-lanka')) {
        return triggerOnce('srilanka', fetchSriLankaChannels, c => isSriLankaChannel(c));
      }
      if (h.startsWith('nelen-')) {
        return triggerOnce('nelen', fetchNelenChannels, c => isNelenChannel(c));
      }
      if (h.startsWith('kidscartoons-')) {
        return triggerOnce('kidscartoons', fetchKidsCartoonsChannels, c => isKidsCartoonsChannel(c));
      }
      if (h.startsWith('ott-')) {
        return triggerOnce('ott', fetchOttChannels, c => isOttChannel(c));
      }
      if (h.startsWith('sony-sports-') || h.startsWith('sony-')) {
        return triggerOnce('sony', fetchSonyChannels, c => isSonyChannel(c));
      }
      if (h.startsWith('fc-') || h.startsWith('fancode-')) {
        return triggerOnce('fc', fetchFancodeChannels, c => isFancodeChannel(c));
      }
      if (h.startsWith('prime-')) {
        return triggerOnce('prime', fetchPrimeVideoChannels, c => isPrimeVideoChannel(c));
      }
      if (h.startsWith('willow-')) {
        return triggerOnce('willow', fetchWillowMatchChannels, c => isWillowMatchChannel(c));
      }
      if (h.startsWith('tapmad-')) {
        return triggerOnce('tapmad', fetchTapmadChannels, c => isTapmadChannel(c));
      }
      if (h.startsWith('zee5-')) {
        return triggerOnce('zee5', fetchZee5Channels, c => isZee5Channel(c));
      }
      if (h.startsWith('sonyliv-') || h.startsWith('sliv-') || h.startsWith('sony-liv-')) {
        return triggerOnce('sonyliv', fetchSonyLivChannels, c => isSonyLivChannel(c));
      }
      if (h.startsWith('tnt-')) {
        return triggerOnce('tnt', fetchTntChannels, c => isTntChannel(c));
      }
      if (h.startsWith('star-')) {
        return triggerOnce('star', fetchStarChannels, c => isStarChannel(c));
      }
      return false;
    };

    const handleUrlRouting = () => {
      if (userClosedPlayerRef.current) return;

      const currentLocKey = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (selectedChannelRef.current && resolvedRouteKeyRef.current === currentLocKey) {
        if (resolvingDeepLinkRef.current) {
          resolvingDeepLinkRef.current = false;
          setResolvingDeepLink(false);
        }
        return;
      }

      const activateChannelFromRouting = (channel: Channel) => {
        if (userClosedPlayerRef.current) return;
        const targetPath = getChannelTargetUrl(channel);
        if (selectedChannelRef.current?.id === channel.id && resolvedRouteKeyRef.current === targetPath) {
          if (resolvingDeepLinkRef.current) {
            resolvingDeepLinkRef.current = false;
            setResolvingDeepLink(false);
          }
          return;
        }
        resolvedRouteKeyRef.current = targetPath;
        const currentSnapshot = captureBrowseSnapshot();
        if (isDirectLandingRef.current) {
          isDirectLandingRef.current = false;
          window.history.replaceState({ page: 'root_exit' }, '', '/');
          window.history.pushState(
            {
              page: isSportsPageRef.current ? 'sports' : 'home',
              browseState: currentSnapshot,
            },
            '',
            isSportsPageRef.current ? '/?page=sports' : '/'
          );
          window.history.pushState(
            { page: 'player', channelId: channel.id, browseState: currentSnapshot },
            '',
            targetPath
          );
        } else {
          const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
          if (currentFull !== targetPath) {
            window.history.replaceState(
              { page: 'player', channelId: channel.id, browseState: (window.history.state as any)?.browseState || currentSnapshot },
              '',
              targetPath
            );
          }
        }
        setResolvingDeepLink(false);
        setSelectedChannel(channel);
        if (isGioMainChannel(channel)) {
          fetchLiveGioChannelLink(channel)
            .then(({ channel: liveChannel, allGio }) => {
              if (allGio.length > 0) {
                setAllChannels(prev => {
                  const nonGio = prev.filter(ch => !isGioMainChannel(ch));
                  return ensureUniqueChannelIds([...allGio, ...nonGio]);
                });
              }
              if (
                selectedChannelRef.current?.id === channel.id &&
                (
                  liveChannel.stream_url !== channel.stream_url ||
                  liveChannel.cookie !== channel.cookie ||
                  liveChannel.licenseKey !== channel.licenseKey ||
                  liveChannel.key !== channel.key
                )
              ) {
                setSelectedChannel(liveChannel);
              }
            })
            .catch(() => {});
        }
      };

      const params = new URLSearchParams(window.location.search);
      const eventParam = params.get('event') || params.get('e') || params.get('eventId') || params.get('event_id');
      const streamParam = params.get('stream') || params.get('stream_url');
      const customUrl = params.get('url');
      const tntParam = params.get('tnt') || params.get('tntsports') || params.get('tnt_sports');
      const fcParam = params.get('fc') || params.get('fancode');
      const slivParam = params.get('sliv') || params.get('sonyliv');
      const chParam = params.get('ch') || params.get('channel');
      const matchId = params.get('matchId') || params.get('id') || params.get('match_id');
      const isShortSportsIdInMatchId = Boolean(
        matchId && /^(se-[0-9a-f]{8}|sports-evt-|evt-)/i.test(matchId.trim())
      );
      const effectiveEventParam = eventParam || (isShortSportsIdInMatchId ? matchId : null);
      const rawHash = window.location.hash.substring(1).toLowerCase().replace(/^\/+/, '');
      const hasChannelHash = Boolean(rawHash && rawHash !== 'sports');
      const hasAnyDeepLink = Boolean(effectiveEventParam || streamParam || customUrl || tntParam || fcParam || slivParam || chParam || matchId || hasChannelHash);

      if (!hasAnyDeepLink) {
        if (resolvingDeepLinkRef.current) {
          resolvingDeepLinkRef.current = false;
          setResolvingDeepLink(false);
        }
        if (isDirectLandingRef.current) {
          isDirectLandingRef.current = false;
          const existingPage = (window.history.state as any)?.page;
          const currentSnapshot = captureBrowseSnapshot();
          if (!existingPage || existingPage === 'root_exit') {
            window.history.replaceState({ page: 'root_exit' }, '', '/');
            window.history.pushState(
              { page: isSportsPageRef.current ? 'sports' : 'home', browseState: currentSnapshot },
              '',
              isSportsPageRef.current ? '/?page=sports' : '/'
            );
          }
        }
        if (selectedChannelRef.current !== null) {
          selectedChannelRef.current = null;
          setSelectedChannel(null);
        }
        return;
      }

      // 0. Check direct Sports Page live event link (?event=...&stream=...&id=...)
      const directSportsChannel = resolveDirectSportsEventFromLocation();
      if (directSportsChannel) {
        setIsSportsPage(false);
        activateChannelFromRouting(directSportsChannel);
        return;
      }

      if (effectiveEventParam && !streamParam) {
        const cleanEventId = effectiveEventParam.trim();
        const cleanEventLower = cleanEventId.toLowerCase();
        if (!fetchedTargetedFeedsRef.current.has(`sports-evt-${cleanEventLower}`)) {
          fetchedTargetedFeedsRef.current.add(`sports-evt-${cleanEventLower}`);
          import('./components/SportsPage')
            .then(async (sportsMod) => {
              if (userClosedPlayerRef.current) return;
              const matchFromPayload = (payloadData: any): Channel | null => {
                const matches = Array.isArray(payloadData?.matches) ? payloadData.matches : [];
                for (const m of matches) {
                  const mId = sportsMod.buildSportsMatchId(m).toLowerCase();
                  const rawMatchId = String(m.id || '').toLowerCase();
                  const streams = Array.isArray(m.streams) ? m.streams : [];
                  for (let sIdx = 0; sIdx < streams.length; sIdx++) {
                    const st = streams[sIdx];
                    if (!st?.stream_url || !String(st.stream_url).trim()) continue;
                    const evtId = sportsMod.buildSportsEventId(m, st, sIdx).toLowerCase();
                    const shortEvtId = sportsMod.buildSportsEventShortId(m, st, sIdx).toLowerCase();
                    if (
                      shortEvtId === cleanEventLower ||
                      evtId === cleanEventLower ||
                      mId === cleanEventLower ||
                      (rawMatchId && rawMatchId === cleanEventLower)
                    ) {
                      return sportsMod.buildSportsChannelObj(m, st, sIdx);
                    }
                  }
                }
                return null;
              };

              // 1. Synchronous instant check against cached sports payload (0ms!)
              let resolved: Channel | null = null;
              try {
                const cachedRaw =
                  localStorage.getItem('streamlive_sports_events_cache_v4') ||
                  sessionStorage.getItem('streamlive_sports_events_cache_v4');
                if (cachedRaw) {
                  const cachedNorm = sportsMod.normalizeSingleSportsFeed(JSON.parse(cachedRaw));
                  if (cachedNorm) resolved = matchFromPayload(cachedNorm);
                }
              } catch {}

              if (resolved && !userClosedPlayerRef.current) {
                setIsSportsPage(false);
                activateChannelFromRouting(resolved);
                return;
              }

              // 2. Fast O(1) server resolve endpoint
              try {
                const quickRes = await fetch(
                  getApiUrl(`/api/sports-events/resolve?id=${encodeURIComponent(cleanEventId)}`),
                  { cache: 'no-store' }
                );
                if (quickRes.ok) {
                  const quickData = await quickRes.json();
                  if (quickData?.match && quickData?.stream) {
                    resolved = sportsMod.buildSportsChannelObj(
                      quickData.match,
                      quickData.stream,
                      typeof quickData.streamIndex === 'number' ? quickData.streamIndex : 0
                    );
                  }
                }
              } catch {}

              // 3. Fallback to full /api/sports-events if needed
              if (!resolved) {
                try {
                  const apiRes = await fetch(getApiUrl('/api/sports-events'), { cache: 'no-store' });
                  if (apiRes.ok) {
                    const normalized = sportsMod.normalizeSingleSportsFeed(await apiRes.json());
                    if (normalized) resolved = matchFromPayload(normalized);
                  }
                } catch {}
              }

              // 4. Parallel fallback across direct feeds
              if (!resolved) {
                try {
                  resolved = await Promise.any(
                    SPORTS_EVENTS_URLS.map(async (feedUrl) => {
                      const sep = feedUrl.includes('?') ? '&' : '?';
                      const res = await fetch(`${feedUrl}${sep}_=${Date.now()}`, { cache: 'no-store' });
                      if (!res.ok) throw new Error('HTTP ' + res.status);
                      const normalized = sportsMod.normalizeSingleSportsFeed(await res.json());
                      const found = normalized ? matchFromPayload(normalized) : null;
                      if (!found) throw new Error('Not found');
                      return found;
                    })
                  );
                } catch {}
              }

              if (resolved && !userClosedPlayerRef.current) {
                setIsSportsPage(false);
                activateChannelFromRouting(resolved);
                return;
              }
              setResolvingDeepLink(false);
            })
            .catch(() => {
              setResolvingDeepLink(false);
            });
        }
        return;
      }

      // 1. Check for custom direct 'url' query parameter
      if (customUrl) {
        const foundByUrl = allChannels.find(c => c.url === customUrl || c.url.endsWith(customUrl));
        if (foundByUrl) {
          activateChannelFromRouting(foundByUrl);
          return;
        }
        
        const isSony = customUrl.toLowerCase().includes('sony') || 
                       customUrl.toLowerCase().includes('slivcdn') || 
                       customUrl.toLowerCase().includes('sliv') || 
                       customUrl.toLowerCase().includes('sonyliv');
        
        const virtualChannel = {
          id: 'custom-url-stream',
          name: isSony ? '🔴 [LIVE] Sony Sports Live Stream' : '🔴 [LIVE] Custom Proxy Stream',
          url: customUrl,
          group: isSony ? 'Sony' : 'Custom',
          category: isSony ? 'Sony' : 'Custom',
          source: isSony ? 'sony' : 'custom',
          status: 'LIVE',
          event_category: isSony ? 'Sports' : 'Other'
        };
        activateChannelFromRouting(virtualChannel as Channel);
        return;
      }

      // 2. Check TNT parameter (?tnt=1)
      if (tntParam) {
        const num = tntParam.replace(/\D/g, '') || '1';
        const foundTnt = allChannels.find(c => c.id === `tnt-${num}`) || DEFAULT_TNT_CHANNELS.find(c => c.id === `tnt-${num}`) || DEFAULT_TNT_CHANNELS[0];
        if (foundTnt) {
          activateChannelFromRouting(foundTnt);
          return;
        }
      }

      // 3. Check FanCode parameter (?fc=101890)
      if (fcParam) {
        const cleanFcId = fcParam.trim();
        const foundFc = allChannels.find(c => 
          c.match_id === cleanFcId || 
          (c as any).matchId === cleanFcId || 
          c.id === cleanFcId || 
          c.id === `fc-${cleanFcId}`
        );
        if (foundFc) {
          activateChannelFromRouting(foundFc);
          return;
        }
        if (!fetchedTargetedFeedsRef.current.has(`fc-${cleanFcId}`)) {
          fetchedTargetedFeedsRef.current.add(`fc-${cleanFcId}`);
          fetchFancodeChannels().then(freshFc => {
            if (userClosedPlayerRef.current) return;
            if (freshFc && freshFc.length > 0) {
              setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isFancodeChannel(c)), ...freshFc]));
              const matched = freshFc.find(c => 
                c.match_id === cleanFcId || 
                (c as any).matchId === cleanFcId || 
                c.id === cleanFcId || 
                c.id === `fc-${cleanFcId}`
              );
              if (matched) {
                activateChannelFromRouting(matched);
                return;
              }
            }
            setResolvingDeepLink(false);
          }).catch(err => {
            console.warn('Direct FanCode match fetch failed:', err);
            setResolvingDeepLink(false);
          });
        }
        return;
      }

      // 3b. Check Sony Liv parameter (?sliv=1090557402_ENG)
      if (slivParam) {
        const cleanSlivId = slivParam.trim();
        const foundSliv = allChannels.find(c =>
          c.contentId === cleanSlivId ||
          c.match_id === cleanSlivId ||
          (c as any).matchId === cleanSlivId ||
          c.id === cleanSlivId ||
          c.id === `sonyliv-event-${cleanSlivId}` ||
          c.id.startsWith(`sonyliv-event-${cleanSlivId}`)
        );
        if (foundSliv) {
          activateChannelFromRouting(foundSliv);
          return;
        }
        if (!fetchedTargetedFeedsRef.current.has(`sliv-${cleanSlivId}`)) {
          fetchedTargetedFeedsRef.current.add(`sliv-${cleanSlivId}`);
          fetchSonyLivChannels(true).then(freshSliv => {
            if (userClosedPlayerRef.current) return;
            if (freshSliv && freshSliv.length > 0) {
              setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isSonyLivChannel(c)), ...freshSliv]));
              const matched = freshSliv.find(c =>
                c.contentId === cleanSlivId ||
                c.match_id === cleanSlivId ||
                (c as any).matchId === cleanSlivId ||
                c.id === cleanSlivId ||
                c.id === `sonyliv-event-${cleanSlivId}` ||
                c.id.startsWith(`sonyliv-event-${cleanSlivId}`)
              );
              if (matched) {
                activateChannelFromRouting(matched);
                return;
              }
            }
            setResolvingDeepLink(false);
          }).catch(err => {
            console.warn('Direct Sony Liv match fetch failed:', err);
            setResolvingDeepLink(false);
          });
        }
        return;
      }

      // 4. Exact channel ID parameter (?ch=...) — guarantees opening the EXACT shared channel
      if (chParam) {
        const cleanCh = chParam.trim();
        const lowerCh = cleanCh.toLowerCase();
        const exactById =
          allChannels.find(c => String(c.id) === cleanCh) ||
          allChannels.find(c => String(c.id).toLowerCase() === lowerCh);
        if (exactById) {
          activateChannelFromRouting(exactById);
          return;
        }

        // Trigger targeted feed fetch if this channel ID belongs to a lazy/background feed
        if (triggerTargetedFeedFetch(cleanCh)) {
          return;
        }

        // Wait until background feeds (OTT/VIP) have finished loading before trying hash fallback
        if (!backgroundLoaded) {
          return;
        }
      }

      // 5. Encrypted /play?id=... or ?matchId=... parameter
      if (matchId) {
        const lowerMatchId = matchId.trim().toLowerCase();
        if (lowerMatchId.startsWith('tnt-') || lowerMatchId.startsWith('tnt:') || /^tnt[1-4]$/.test(lowerMatchId)) {
          const num = lowerMatchId.replace(/^tnt[:\-_ ]?/i, '') || '1';
          const foundTnt = allChannels.find(c => c.id === `tnt-${num}`) || DEFAULT_TNT_CHANNELS.find(c => c.id === `tnt-${num}`) || DEFAULT_TNT_CHANNELS[0];
          if (foundTnt) {
            activateChannelFromRouting(foundTnt);
            return;
          }
        }

        const decrypted = decryptStreamPath(matchId);
        if (decrypted) {
          const found = allChannels.find(c => 
            (decrypted.channelId && c.id === decrypted.channelId) || 
            (decrypted.matchId && (c.contentId === decrypted.matchId || c.match_id === decrypted.matchId || (c as any).matchId === decrypted.matchId)) ||
            (decrypted.streamUrl && (c.stream_url === decrypted.streamUrl || c.url === decrypted.streamUrl))
          ) || (decrypted.channelId && decrypted.channelId.startsWith('tnt-') ? DEFAULT_TNT_CHANNELS.find(c => c.id === decrypted.channelId) : undefined);

          if (found) {
            activateChannelFromRouting(found);
            return;
          }

          const decGroup = (decrypted.group || '').toLowerCase();
          const decCat = (decrypted.category || '').toLowerCase();
          const decId = (decrypted.channelId || '').toLowerCase();

          // Handle FanCode even when streamUrl in short token is empty
          if (decrypted.source === 'fc' || decId.startsWith('fc-') || decGroup === 'fc' || decCat === 'fc') {
            const fcTargetId = decrypted.matchId || decrypted.channelId?.replace(/^fc-/, '') || '';
            const existingFc = fcTargetId ? allChannels.find(c => 
              c.match_id === fcTargetId || 
              (c as any).matchId === fcTargetId || 
              c.id === `fc-${fcTargetId}` || 
              c.id === fcTargetId
            ) : undefined;
            if (existingFc) {
              activateChannelFromRouting(existingFc);
              return;
            }

            if (!fetchedTargetedFeedsRef.current.has(`fc-dec-${fcTargetId}`)) {
              fetchedTargetedFeedsRef.current.add(`fc-dec-${fcTargetId}`);
              fetchFancodeChannels().then(freshFc => {
                if (userClosedPlayerRef.current) return;
                if (freshFc && freshFc.length > 0) {
                  setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isFancodeChannel(c)), ...freshFc]));
                  const matched = fcTargetId ? freshFc.find(c => 
                    c.match_id === fcTargetId || 
                    (c as any).matchId === fcTargetId || 
                    c.id === `fc-${fcTargetId}` || 
                    c.id === fcTargetId ||
                    (c.match_id && c.match_id.startsWith(fcTargetId)) ||
                    (c.match_id && fcTargetId.startsWith(c.match_id))
                  ) : undefined;
                  if (matched) {
                    activateChannelFromRouting(matched);
                    return;
                  }
                }
                if (decrypted.streamUrl) {
                  const cleanFcUrl = processFancodeUrl(decrypted.streamUrl);
                  const virtualFcChannel: Channel = {
                    id: decrypted.channelId || `fc-stream-${Date.now()}`,
                    match_id: decrypted.matchId || '',
                    name: decrypted.name || '🔴 [LIVE] FanCode Match',
                    url: cleanFcUrl,
                    stream_url: cleanFcUrl,
                    cookie: decrypted.cookie || '',
                    category: 'FC',
                    group: 'FC',
                    source: 'fc',
                    status: 'LIVE',
                    event_category: 'Sports',
                    referer: 'https://www.fancode.com/',
                    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                  };
                  activateChannelFromRouting(virtualFcChannel);
                  return;
                }
                setResolvingDeepLink(false);
              }).catch(err => {
                console.warn('Direct FanCode match fetch failed:', err);
                setResolvingDeepLink(false);
              });
            }
            return;
          }

          // Handle Sony Liv even when streamUrl in short token is empty
          if (
            decrypted.source === 'sonyliv' ||
            decrypted.source === 'sliv' ||
            decId.startsWith('sonyliv-') ||
            decId.startsWith('sliv-') ||
            decGroup === 'sony liv' ||
            decCat === 'sony liv'
          ) {
            const slivTargetId = decrypted.matchId || decrypted.channelId?.replace(/^sonyliv-event-|^sonyliv-|^sliv-/i, '') || '';
            const existingSliv = slivTargetId ? allChannels.find(c =>
              c.contentId === slivTargetId ||
              c.match_id === slivTargetId ||
              (c as any).matchId === slivTargetId ||
              c.id === slivTargetId ||
              c.id === `sonyliv-event-${slivTargetId}` ||
              c.id.startsWith(`sonyliv-event-${slivTargetId}`)
            ) : undefined;
            if (existingSliv) {
              activateChannelFromRouting(existingSliv);
              return;
            }

            if (!fetchedTargetedFeedsRef.current.has(`sliv-dec-${slivTargetId}`)) {
              fetchedTargetedFeedsRef.current.add(`sliv-dec-${slivTargetId}`);
              fetchSonyLivChannels(true).then(freshSliv => {
                if (userClosedPlayerRef.current) return;
                if (freshSliv && freshSliv.length > 0) {
                  setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isSonyLivChannel(c)), ...freshSliv]));
                  const matched = slivTargetId ? freshSliv.find(c =>
                    c.contentId === slivTargetId ||
                    c.match_id === slivTargetId ||
                    (c as any).matchId === slivTargetId ||
                    c.id === slivTargetId ||
                    c.id === `sonyliv-event-${slivTargetId}` ||
                    c.id.startsWith(`sonyliv-event-${slivTargetId}`) ||
                    (c.contentId && c.contentId.startsWith(slivTargetId)) ||
                    (c.id && c.id.includes(slivTargetId))
                  ) : undefined;
                  if (matched) {
                    activateChannelFromRouting(matched);
                    return;
                  }
                }
                if (decrypted.streamUrl) {
                  const directSlivUrl = String(decrypted.streamUrl).trim();
                  const virtualSlivChannel: Channel = {
                    id: decrypted.channelId || `sonyliv-${Date.now()}`,
                    match_id: decrypted.matchId || '',
                    contentId: decrypted.matchId || '',
                    name: decrypted.name || '🔴 [LIVE] Sony Liv Match',
                    url: directSlivUrl,
                    stream_url: directSlivUrl,
                    category: 'Sony Liv',
                    group: 'Sony Liv',
                    source: 'sonyliv',
                    status: 'LIVE',
                    event_category: 'Sports'
                  };
                  activateChannelFromRouting(virtualSlivChannel);
                  return;
                }
                setResolvingDeepLink(false);
              }).catch(err => {
                console.warn('Direct Sony Liv match fetch failed:', err);
                setResolvingDeepLink(false);
              });
            }
            return;
          }

          if (
            decGroup.includes('tnt') ||
            decCat.includes('tnt') ||
            decId.startsWith('tnt-') ||
            (decrypted.source && decrypted.source.toLowerCase() === 'tntsports') ||
            (decrypted.streamUrl && decrypted.streamUrl.includes('tnt'))
          ) {
            const num = (decId.match(/\d+/) || ['1'])[0];
            const defaultCh = DEFAULT_TNT_CHANNELS.find(c => c.id === `tnt-${num}`) || DEFAULT_TNT_CHANNELS[0];
            const kid = decrypted.keyId || defaultCh.keyId || '';
            const k = decrypted.key || defaultCh.key || (kid && ALL_TNT_KEYS[kid.toLowerCase()] ? ALL_TNT_KEYS[kid.toLowerCase()] : '');
            const virtualTntChannel: Channel = {
              id: decrypted.channelId || `tnt-${num}`,
              name: decrypted.name || defaultCh.name || `TNT SPORTS ${num}`,
              url: decrypted.streamUrl || defaultCh.stream_url,
              stream_url: decrypted.streamUrl || defaultCh.stream_url,
              logo: decrypted.logo || defaultCh.logo || TNT_LOGOS[num] || TNT_LOGOS['1'],
              category: 'TNT Sports',
              group: 'TNT Sports',
              source: 'tntsports',
              status: 'LIVE',
              event_category: 'Sports',
              key: k,
              keyId: kid,
              key_id: kid,
              licenseKey: decrypted.licenseKey || defaultCh.licenseKey || (kid && k ? `${kid}:${k}` : '')
            };
            activateChannelFromRouting(virtualTntChannel);
            return;
          }

          if (decrypted.streamUrl) {
            const decSrc = String(decrypted.source || '').toLowerCase();
            if (decSrc === 'sports-events' || decId.startsWith('sports-evt-')) {
              const sportsChannel: Channel = {
                id: decrypted.channelId || `sports-evt-${Date.now()}`,
                match_id: decrypted.matchId || decrypted.channelId || '',
                matchId: decrypted.matchId || decrypted.channelId || '',
                name: decrypted.name || 'LIVE Sports Event',
                url: decrypted.streamUrl,
                stream_url: decrypted.streamUrl,
                logo: decrypted.logo || '',
                category: decrypted.category || 'Sports',
                group: decrypted.group || 'Sports Events',
                event_category: decrypted.eventCategory || decrypted.group || 'Sports',
                source: 'sports-events',
                status: decrypted.status || 'LIVE',
                startTime: decrypted.startTime || undefined,
                cookie: decrypted.cookie || undefined,
                key_id: decrypted.keyId || undefined,
                keyId: decrypted.keyId || undefined,
                key: decrypted.key || undefined,
                licenseKey: decrypted.licenseKey || (decrypted.keyId && decrypted.key ? `${decrypted.keyId}:${decrypted.key}` : undefined),
                referer: decrypted.referer || undefined,
                userAgent: decrypted.userAgent || undefined,
                origin: decrypted.origin || undefined
              };
              setIsSportsPage(false);
              activateChannelFromRouting(sportsChannel);
              return;
            }

            const isSlivDecrypted = decGroup.includes('sony liv') || decCat.includes('sony liv') || decGroup === 'sonyliv' || decCat === 'sonyliv' || decId.startsWith('sonyliv') || decId.startsWith('sliv') || (decrypted.streamUrl && (decrypted.streamUrl.includes('sonydaime') || decrypted.streamUrl.includes('sonyliv')));

            if (isSlivDecrypted) {
              const directSlivUrl = String(decrypted.streamUrl).trim();
              const virtualSlivChannel: Channel = {
                id: decrypted.channelId || `sonyliv-${Date.now()}`,
                match_id: decrypted.matchId || '',
                name: decrypted.name || '🔴 [LIVE] Sony Liv Match',
                url: directSlivUrl,
                stream_url: directSlivUrl,
                category: 'Sony Liv',
                group: 'Sony Liv',
                source: 'sonyliv',
                status: 'LIVE',
                event_category: 'Sports'
              };
              activateChannelFromRouting(virtualSlivChannel);
              return;
            } else if (decGroup.includes('tapmad') || decCat.includes('tapmad') || decId.startsWith('tapmad') || (decrypted.streamUrl && decrypted.streamUrl.includes('tapmad'))) {
              const virtualTapmadChannel: Channel = {
                id: decrypted.channelId || `tapmad-${Date.now()}`,
                match_id: decrypted.matchId || '',
                name: decrypted.name || '🔴 [LIVE] Tapmad Match',
                url: decrypted.streamUrl,
                stream_url: decrypted.streamUrl,
                logo: decrypted.logo || '',
                key_id: decrypted.keyId || undefined,
                keyId: decrypted.keyId || undefined,
                key: decrypted.key || undefined,
                licenseKey: decrypted.licenseKey || (decrypted.keyId && decrypted.key ? `${decrypted.keyId}:${decrypted.key}` : undefined),
                userAgent: decrypted.userAgent || undefined,
                category: 'Tapmad',
                group: 'Tapmad',
                source: 'tapmad',
                status: 'LIVE',
                event_category: 'Sports'
              };
              activateChannelFromRouting(virtualTapmadChannel);
              return;
            } else if (decSrc === 'fc' || decId.startsWith('fc-') || decGroup === 'fc' || decCat === 'fc' || decrypted.streamUrl.toLowerCase().includes('fancode')) {
              const cleanFcUrl = processFancodeUrl(decrypted.streamUrl);
              const virtualFcChannel: Channel = {
                id: decrypted.channelId || `fc-stream-${Date.now()}`,
                match_id: decrypted.matchId || '',
                name: decrypted.name || '🔴 [LIVE] FanCode Match',
                url: cleanFcUrl,
                stream_url: cleanFcUrl,
                cookie: decrypted.cookie || '',
                category: 'FC',
                group: 'FC',
                source: 'fc',
                status: 'LIVE',
                event_category: 'Sports',
                referer: 'https://www.fancode.com/',
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
              };
              activateChannelFromRouting(virtualFcChannel);
              return;
            } else {
              const virtualGenericChannel: Channel = {
                id: decrypted.channelId || `stream-${Date.now()}`,
                match_id: decrypted.matchId || '',
                name: decrypted.name || '🔴 [LIVE] Stream',
                url: decrypted.streamUrl,
                stream_url: decrypted.streamUrl,
                logo: decrypted.logo || '',
                cookie: decrypted.cookie || undefined,
                category: decrypted.category || decrypted.group || 'General',
                group: decrypted.group || decrypted.category || 'General',
                source: decrypted.source || undefined,
                status: decrypted.status || 'LIVE',
                key_id: decrypted.keyId || undefined,
                keyId: decrypted.keyId || undefined,
                key: decrypted.key || undefined,
                licenseKey: decrypted.licenseKey || (decrypted.keyId && decrypted.key ? `${decrypted.keyId}:${decrypted.key}` : undefined),
                referer: decrypted.referer || undefined,
                userAgent: decrypted.userAgent || undefined,
                origin: decrypted.origin || undefined
              };
              activateChannelFromRouting(virtualGenericChannel);
              return;
            }
          }
        }

        const foundByQuery = allChannels.find(c => 
          (c.contentId && c.contentId === matchId) ||
          (c.match_id && c.match_id === matchId) || 
          (c.matchId && c.matchId === matchId) ||
          c.id === matchId
        );
        if (foundByQuery) {
          activateChannelFromRouting(foundByQuery);
          return;
        }

        if (!backgroundLoaded) return;
        setResolvingDeepLink(false);
        return;
      }

      // 6. Try finding by hash (supports #category-channel-slug, #channel-slug, etc.)
      if (!rawHash) {
        if (backgroundLoaded) {
          setResolvingDeepLink(false);
        }
        return;
      }

      const hash = rawHash.replace(/\//g, '-');

      // 6a. Exact match against full category-slug + channel-slug (e.g. #tamil-sun-tv-hd)
      let foundBySlug = allChannels.find(c => {
        const fullHash = getChannelFullHash(c).toLowerCase();
        return fullHash === hash;
      });

      // 6b. Exact match by channel ID
      if (!foundBySlug) {
        foundBySlug = allChannels.find(c => String(c.id).toLowerCase() === hash);
      }

      // 6c. Exact match by channel slug alone (without category prefix, e.g. #sun-tv-hd)
      if (!foundBySlug) {
        foundBySlug = allChannels.find(c => {
          const chSlug = getChannelSlug(c);
          return chSlug === hash;
        });
      }

      // 6d. Exact match by stripping category prefix from the hash
      if (!foundBySlug) {
        foundBySlug = allChannels.find(c => {
          const catSlug = getChannelCategorySlug(c);
          const chSlug = getChannelSlug(c);
          if (hash.startsWith(`${catSlug}-`)) {
            const stripped = hash.substring(catSlug.length + 1);
            return chSlug === stripped;
          }
          return false;
        });
      }

      if (foundBySlug) {
        activateChannelFromRouting(foundBySlug);
        return;
      }

      // Trigger targeted feed fetch if hash indicates a lazy feed
      if (triggerTargetedFeedFetch(hash)) {
        return;
      }

      // Do NOT run fuzzy/partial matching until all background feeds (OTT/VIP) finish loading,
      // otherwise we could accidentally open a different channel!
      if (!backgroundLoaded) {
        return;
      }

      // 6e. Stripped partial match
      foundBySlug = allChannels.find(c => {
        const catSlug = getChannelCategorySlug(c);
        const chSlug = getChannelSlug(c);
        if (hash.startsWith(`${catSlug}-`)) {
          const stripped = hash.substring(catSlug.length + 1);
          return chSlug.includes(stripped) || stripped.includes(chSlug);
        }
        return false;
      });

      // 6f. Fallback: partial match respecting HD/SD suffix constraint
      if (!foundBySlug) {
        foundBySlug = allChannels.find(c => {
          const fullHash = getChannelFullHash(c).toLowerCase();
          const chSlug = getChannelSlug(c);

          if (!chSlug || chSlug.length < 3 || !fullHash || fullHash.length < 3) return false;

          if (!hash.includes('hd') && (chSlug.endsWith('-hd') || fullHash.endsWith('-hd'))) {
            return false;
          }

          return fullHash.includes(hash) || hash.includes(fullHash) || chSlug.includes(hash) || hash.includes(chSlug);
        });
      }

      // 6g. Semantic token matching
      if (!foundBySlug) {
        const cleanTokens = (str: string) => {
          return str
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .replace(/\b(sports\s+ten|ten\s+sports|ten|sports)\b/g, 'ten_sports')
            .split(/\s+/)
            .filter(w => w.length > 0 && w !== 'live' && w !== 'channel');
        };

        const hashTokens = cleanTokens(hash);
        if (hashTokens.length > 0) {
          let bestChannel: Channel | undefined = undefined;
          let bestScore = 0;

          for (const c of allChannels) {
            const cTokens = cleanTokens(`${c.name} ${c.group || ''} ${c.category || ''}`);
            const uniqueNameTokens = new Set(cleanTokens(c.name));
            
            const hashNumbers = hashTokens.filter(t => /^\d+$/.test(t));
            if (hashNumbers.length > 0) {
              const hasAllNumbers = hashNumbers.every(n => uniqueNameTokens.has(n));
              if (!hasAllNumbers) continue;
            }

            const languages = ['tamil', 'telugu', 'hindi', 'kannada', 'malayalam', 'bengali', 'marathi', 'english'];
            const hashLang = hashTokens.find(t => languages.includes(t));
            if (hashLang) {
              const cLang = (c.language || '').toLowerCase();
              const hasLang = uniqueNameTokens.has(hashLang) || cLang.includes(hashLang);
              if (!hasLang) continue;
            }

            if (hashTokens.includes('hd') && !cTokens.includes('hd')) continue;

            let score = 0;
            for (const t of hashTokens) {
              if (uniqueNameTokens.has(t)) score += 2;
              else if (cTokens.includes(t)) score += 1;
            }

            if (hash.startsWith('sony-sports') && (c.category === 'Sony' || c.group === 'Sony' || (c.id && c.id.startsWith('sony-')))) {
              score += 3;
            }

            if (score > bestScore) {
              bestScore = score;
              bestChannel = c;
            }
          }

          if (bestScore >= 4) {
            foundBySlug = bestChannel;
          }
        }
      }

      if (foundBySlug) {
        activateChannelFromRouting(foundBySlug);
      } else {
        setResolvingDeepLink(false);
      }
    };

    // Run on initial load/channels fetched
    handleUrlRouting();

    const handleHashChange = () => {
      if (!hasChannelDeepLinkInLocation() && userClosedPlayerRef.current) {
        return;
      }
      userClosedPlayerRef.current = false;
      resolvedRouteKeyRef.current = '';
      handleUrlRouting();
    };

    const handlePopState = (event: PopStateEvent) => {
      if (suppressNextPopStateRef.current) {
        suppressNextPopStateRef.current = false;
        const params = new URLSearchParams(window.location.search);
        ['url', 'stream', 'stream_url', 'event', 'eventId', 'event_id', 'matchId', 'id', 'match_id', 'tnt', 'tntsports', 'tnt_sports', 'channel', 'ch', 'fc', 'fancode', 'sliv', 'sonyliv'].forEach(p => params.delete(p));
        if (isSportsPageRef.current) params.set('page', 'sports');
        const newSearch = params.toString();
        window.history.replaceState(
          { page: isSportsPageRef.current ? 'sports' : 'home', browseState: savedBrowseStateRef.current },
          '',
          '/' + (newSearch ? '?' + newSearch : '')
        );
        return;
      }
      if (allowExitRef.current) {
        return;
      }

      // Close mobile category menu or settings if open
      if (isMobileMenuOpenRef.current) {
        setIsMobileMenuOpen(false);
        window.history.pushState(
          { page: 'home_guard', browseState: captureBrowseSnapshot() },
          '',
          `${window.location.pathname}${window.location.search}`
        );
        return;
      }
      if (showSettingsRef.current) {
        setShowSettings(false);
        window.history.pushState(
          { page: 'home_guard', browseState: captureBrowseSnapshot() },
          '',
          `${window.location.pathname}${window.location.search}`
        );
        return;
      }
      if (selectedMatchDetailsRef.current) {
        setSelectedMatchDetails(null);
        window.history.pushState(
          { page: 'home_guard', browseState: captureBrowseSnapshot() },
          '',
          `${window.location.pathname}${window.location.search}`
        );
        return;
      }

      // 1. If currently in player / watching a channel: return to previous view (Sports or Home) while preserving category, filters & scroll
      if (selectedChannelRef.current) {
        userClosedPlayerRef.current = true;
        resolvedRouteKeyRef.current = '';
        setResolvingDeepLink(false);
        const stateBrowse = (event.state as any)?.browseState as Partial<BrowseStateSnapshot> | undefined;
        if (stateBrowse && (stateBrowse.activeCategory !== liveBrowseValuesRef.current.activeCategory || stateBrowse.searchQuery !== liveBrowseValuesRef.current.searchQuery)) {
          restoreBrowseState(stateBrowse);
        } else {
          pendingScrollRestoreRef.current = {
            gridScrollTop: savedBrowseStateRef.current.gridScrollTop || 0,
            categoryScrollLeft: savedBrowseStateRef.current.categoryScrollLeft || 0,
          };
        }
        setSelectedChannel(null);
        const params = new URLSearchParams(window.location.search);
        ['url', 'stream', 'stream_url', 'event', 'eventId', 'event_id', 'matchId', 'id', 'match_id', 'tnt', 'tntsports', 'tnt_sports', 'channel', 'ch', 'fc', 'fancode', 'sliv', 'sonyliv'].forEach(p => params.delete(p));
        if (isSportsPageRef.current) params.set('page', 'sports');
        const newSearch = params.toString();
        window.history.replaceState(
          { page: isSportsPageRef.current ? 'sports' : 'home', browseState: savedBrowseStateRef.current },
          '',
          '/' + (newSearch ? '?' + newSearch : '')
        );
        return;
      }

      // Handle browser Forward back into a channel deep link
      if (!selectedChannelRef.current && hasChannelDeepLinkInLocation()) {
        userClosedPlayerRef.current = false;
        resolvedRouteKeyRef.current = '';
        handleUrlRouting();
        return;
      }

      // If currently on Sports Page, back returns to Home Channels
      if (isSportsPageRef.current) {
        setIsSportsPage(false);
        const params = new URLSearchParams(window.location.search);
        params.delete('page');
        const newSearch = params.toString();
        const nextSnap = { ...captureBrowseSnapshot(), isSportsPage: false };
        persistBrowseState(nextSnap);
        window.history.replaceState({ page: 'home', browseState: nextSnap }, '', '/' + (newSearch ? '?' + newSearch : ''));
        return;
      }

      // Handle browser Forward back to Sports Page
      if ((event.state as any)?.page === 'sports') {
        setIsSportsPage(true);
        return;
      }

      // If exit modal is already open, pressing back button dismisses modal
      if (showExitModalRef.current) {
        setShowExitModal(false);
        window.history.pushState({ page: 'home', browseState: captureBrowseSnapshot() }, '', window.location.pathname);
        return;
      }

      // 2. If user is already on the HOME PAGE: show exit confirmation message with Yes/No buttons
      setShowExitModal(true);
      window.history.pushState({ page: 'home', browseState: captureBrowseSnapshot() }, '', window.location.pathname);
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [allChannels, loading, backgroundLoaded, captureBrowseSnapshot, persistBrowseState, restoreBrowseState]);

  // Synchronize active selectedChannel back into the browser's URL (never wipe incoming deep links while loading)
  useEffect(() => {
    if (loading || !selectedChannel) return;
    if (selectedChannel.id === 'custom-url-stream') {
      return;
    }
    const targetUrl = getChannelTargetUrl(selectedChannel);
    resolvedRouteKeyRef.current = targetUrl;
    const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (currentFull !== targetUrl) {
      window.history.replaceState(
        {
          page: 'player',
          channelId: selectedChannel.id,
          browseState: (window.history.state as any)?.browseState || savedBrowseStateRef.current,
        },
        '',
        targetUrl
      );
    }
  }, [selectedChannel, loading]);

  const categories = useMemo(() => {
    const uniqueCatsSetList = new Set<string>();
    const langCounts = new Map<string, number>();

    for (const c of allChannels) {
      const cat = getCanonicalCategory(c);
      if (cat && cat !== 'General' && cat !== 'STREAMLIVE' && cat !== 'BB LIVE' && !isBiggBossCategory(cat)) {
        uniqueCatsSetList.add(cat);
      }
      if (!DEDICATED_NON_LANG_SECTIONS.has(cat)) {
        const lang = getCanonicalLanguage(c.language);
        if (lang) {
          langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
        }
      }
    }

    const majorLanguages = new Set([
      'Tamil', 'English', 'Hindi', 'Telugu', 'Malayalam', 'Kannada',
      'Bengali', 'Marathi', 'Gujarati', 'Punjabi', 'Odia', 'Assamese', 'Urdu', 'Bhojpuri'
    ]);
    for (const [lang, count] of langCounts.entries()) {
      if (majorLanguages.has(lang) || count >= 5) {
        uniqueCatsSetList.add(lang);
      }
    }

    const uniqueCatsSet = Array.from(uniqueCatsSetList);
    
    const hasJioStb = allChannels.some(c => c.source === 'jiostb' || (c.id && c.id.startsWith('jiostb-')));
    if (hasJioStb && !uniqueCatsSet.includes('Jio STB')) {
      uniqueCatsSet.push('Jio STB');
    }

    const hasSonyLiv = allChannels.some(c => isSonyLivChannel(c) || getCanonicalCategory(c) === 'Sony Liv');
    if (hasSonyLiv && !uniqueCatsSet.includes('Sony Liv')) {
      uniqueCatsSet.push('Sony Liv');
    }

    const hasSonySports = allChannels.some(c => isSonyChannel(c) || getCanonicalCategory(c) === 'Sony Sports');
    if (hasSonySports && !uniqueCatsSet.includes('Sony Sports')) {
      uniqueCatsSet.push('Sony Sports');
    }

    if (!uniqueCatsSet.includes('IPTV')) {
      uniqueCatsSet.push('IPTV');
    }

    if (!uniqueCatsSet.includes('Sri Lanka')) {
      uniqueCatsSet.push('Sri Lanka');
    }

    if (!uniqueCatsSet.includes('Nelen')) {
      uniqueCatsSet.push('Nelen');
    }

    if (!uniqueCatsSet.includes('Kids & Cartoons')) {
      uniqueCatsSet.push('Kids & Cartoons');
    }

    if (!uniqueCatsSet.includes('Star')) {
      uniqueCatsSet.push('Star');
    }

    const preferredOrder = [
      'Tamil', 
      'Tamil Local', 
      'IPTV',
      'Jio STB',
      'ZEE5',
      'Nelen',
      'Sri Lanka',
      'FC',
      'Sony Liv',
      'Sony Sports',
      'Sports',
      'Star',
      'OTT', 
      'SonyLiv X Prime', 
      'TNT Sports',
      'Willow Match',
      'Tapmad',
      'FM RADIO', 
      'IPL', 
      'News', 
      'Movies', 
      'Music', 
      'Kids',
      'Kids & Cartoons',
      'Entertainment',
      'Devotional',
      'Infotainment',
      'DD Channels',
      'Education',
      'English', 
      'Hindi',
      'Telugu',
      'Malayalam',
      'Kannada',
      'Bengali',
      'Marathi',
      'Gujarati',
      'Punjabi',
      'Odia',
      'Assamese',
      'Urdu',
      'Bhojpuri',
      'International',
      'yuppa', 
      'SUNNXT'
    ];
    
    const sorted = [
      'All',
      ...preferredOrder.filter(cat => uniqueCatsSet.includes(cat) || cat === 'Tamil Local' || cat === 'Sri Lanka' || cat === 'IPTV' || cat === 'Jio STB' || cat === 'ZEE5' || cat === 'Nelen' || cat === 'Kids & Cartoons' || cat === 'FC' || cat === 'Sony Liv' || cat === 'Sony Sports' || cat === 'Sports' || cat === 'Star' || cat === 'OTT' || cat === 'SonyLiv X Prime' || cat === 'TNT Sports' || cat === 'Willow Match' || cat === 'Tapmad' || cat === 'FM RADIO'),
      ...uniqueCatsSet.filter(cat => !preferredOrder.includes(cat)).sort()
    ];
    return Array.from(new Set(sorted));
  }, [allChannels]);

  useEffect(() => {
    const raf = requestAnimationFrame(updateCategoryScrollButtons);
    const timer = setTimeout(updateCategoryScrollButtons, 300);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [categories, activeCategory, selectedChannel, isSportsPage, updateCategoryScrollButtons]);

  const ottPlatforms = useMemo(() => {
    const ottChannels = allChannels.filter(c => isOttChannel(c) || getCanonicalCategory(c) === 'OTT');
    const platformsSet = new Set<string>();
    ottChannels.forEach(c => {
      const p = c.event_category || c.group || '';
      if (p && p !== 'OTT') platformsSet.add(p);
    });

    const presentPlatforms = Array.from(platformsSet).filter(Boolean);
    const preferredOrder = ['Aha', 'Zee5', 'Tentkotta', 'MX Player', 'Eros Now', 'FirstShows'];
    const result: string[] = ['All'];

    preferredOrder.forEach(p => {
      const match = presentPlatforms.find(pl => pl.toLowerCase() === p.toLowerCase());
      if (match && !result.includes(match)) {
        result.push(match);
      }
    });

    const remaining = presentPlatforms
      .filter(pl => !result.some(r => r.toLowerCase() === pl.toLowerCase()))
      .sort((a, b) => a.localeCompare(b));

    return [...result, ...remaining];
  }, [allChannels]);

  useEffect(() => {
    if (selectedOttPlatform !== 'All' && !ottPlatforms.includes(selectedOttPlatform)) {
      setSelectedOttPlatform('All');
    }
  }, [ottPlatforms, selectedOttPlatform]);

  const sonyCategories = useMemo(() => {
    const slivChannels = allChannels.filter(c => {
      const isSliv = isSonyLivChannel(c) || getCanonicalCategory(c) === 'Sony Liv';
      if (!isSliv) return false;
      const statusUpper = (c.status || 'LIVE').toUpperCase();
      const isNotUpcoming = !c.name?.toLowerCase().startsWith('upcoming') && c.stream_url !== 'upcoming-match';
      const isNotLinearTv = !c.id?.startsWith('sony-') || c.id.startsWith('sonyliv-event-') || c.id.startsWith('sliv-');
      return statusUpper === 'LIVE' && isNotUpcoming && isNotLinearTv;
    });
    const uniqueCats = Array.from(new Set(slivChannels.map(c => c.event_category || 'Other'))) as string[];
    return ['All', ...uniqueCats.filter(Boolean).sort()];
  }, [allChannels]);

  const fmLanguages = useMemo(() => {
    const fmChannels = allChannels.filter(c => {
      const g = (c.group || '').toLowerCase();
      return g.includes('fm') || g.includes('radio') || g === 'vaanam';
    });

    const langsSet = new Set<string>();
    fmChannels.forEach(c => {
      const l = getFmLanguage(c);
      if (l) langsSet.add(l);
    });

    const presentLangs = Array.from(langsSet).filter(Boolean);
    const preferredOrder = ['Tamil', 'Odia', 'Malayalam'];
    const result: string[] = ['All'];

    preferredOrder.forEach(p => {
      const match = presentLangs.find(l => l.toLowerCase() === p.toLowerCase());
      if (match && !result.includes(match)) {
        result.push(match);
      }
    });

    const remaining = presentLangs
      .filter(l => !result.some(r => r.toLowerCase() === l.toLowerCase()))
      .sort((a, b) => a.localeCompare(b));

    return [...result, ...remaining];
  }, [allChannels]);

  useEffect(() => {
    if (selectedFmLanguage !== 'All' && !fmLanguages.includes(selectedFmLanguage)) {
      setSelectedFmLanguage('All');
    }
  }, [fmLanguages, selectedFmLanguage]);

  // One-shot lazy fetch for categories that are not fetched by dedicated [activeCategory] effects below
  useEffect(() => {
    if (loading) return;
    let isMounted = true;
    const currentChannels = allChannelsRef.current;

    if (activeCategory === 'TNT Sports' || activeCategory === 'TNT SPORTS') {
      const hasTnt = currentChannels.some(c => isTntChannel(c));
      if (!hasTnt && !fetchedTargetedFeedsRef.current.has('cat-tnt')) {
        fetchedTargetedFeedsRef.current.add('cat-tnt');
        fetchTntChannels().then(tntChannels => {
          if (!isMounted || !tntChannels || tntChannels.length === 0) return;
          setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isTntChannel(c)), ...tntChannels]));
        }).catch(err => console.warn('Auto TNT Sports fetch error:', err));
      }
    } else if (activeCategory === 'Willow Match') {
      const hasWillow = currentChannels.some(c => isWillowMatchChannel(c));
      if (!hasWillow && !fetchedTargetedFeedsRef.current.has('cat-willow')) {
        fetchedTargetedFeedsRef.current.add('cat-willow');
        fetchWillowMatchChannels().then(willowMatches => {
          if (!isMounted || !willowMatches || willowMatches.length === 0) return;
          setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isWillowMatchChannel(c)), ...willowMatches]));
        }).catch(err => console.warn('Auto Willow Match fetch error:', err));
      }
    } else if (activeCategory === 'Tapmad') {
      const hasTapmad = currentChannels.some(c => isTapmadChannel(c));
      if (!hasTapmad && !fetchedTargetedFeedsRef.current.has('cat-tapmad')) {
        fetchedTargetedFeedsRef.current.add('cat-tapmad');
        fetchTapmadChannels().then(tapmadMatches => {
          if (!isMounted || !tapmadMatches || tapmadMatches.length === 0) return;
          setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isTapmadChannel(c)), ...tapmadMatches]));
        }).catch(err => console.warn('Auto Tapmad fetch error:', err));
      }
    } else if (activeCategory === 'OTT' || activeCategory === 'ott') {
      const hasOtt = currentChannels.some(c => isOttChannel(c));
      if (!hasOtt && !fetchedTargetedFeedsRef.current.has('cat-ott')) {
        fetchedTargetedFeedsRef.current.add('cat-ott');
        fetchOttChannels().then(ottMovies => {
          if (!isMounted || !ottMovies || ottMovies.length === 0) return;
          setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isOttChannel(c)), ...ottMovies]));
        }).catch(err => console.warn('Auto OTT fetch error:', err));
      }
    } else if (activeCategory === 'Jio STB' || activeCategory.toLowerCase() === 'jiostb') {
      const existingStb = currentChannels.filter(c => c.source === 'jiostb' || (c.id && c.id.startsWith('jiostb-')));
      const hasStaleWrappedStb = existingStb.some(c => String(c.url || c.stream_url || '').includes('.workers.dev/proxy'));
      if ((existingStb.length === 0 || hasStaleWrappedStb) && !fetchedTargetedFeedsRef.current.has('cat-jiostb')) {
        fetchedTargetedFeedsRef.current.add('cat-jiostb');
        fetchJioStbChannels().then(stbChannels => {
          if (!isMounted || !stbChannels || stbChannels.length === 0) return;
          setAllChannels(prev => ensureUniqueChannelIds([
            ...prev.filter(c => !(c.source === 'jiostb' || (c.id && c.id.startsWith('jiostb-')))),
            ...stbChannels
          ]));
        }).catch(err => console.warn('Auto Jio STB fetch error:', err));
      }
    }

    return () => {
      isMounted = false;
    };
  }, [activeCategory, loading]);

  // Fetch Star channels from https://sportlink-tv10.pages.dev/Data.json whenever Star is selected
  useEffect(() => {
    if (activeCategory.toLowerCase() !== 'star') return;
    let isMounted = true;
    const hasStar = allChannelsRef.current.some(c => isStarChannel(c));
    if (!hasStar) setIsStarLoading(true);
    fetchStarChannels(false)
      .then(starChannels => {
        if (!isMounted || !starChannels || starChannels.length === 0) return;
        setAllChannels(prev => {
          const nonStar = prev.filter(c => !isStarChannel(c));
          return ensureUniqueChannelIds([...nonStar, ...starChannels]);
        });
      })
      .catch(err => console.warn('Live Star fetch error:', err))
      .finally(() => {
        if (isMounted) setIsStarLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch IPTV channels from warm cache/server whenever IPTV is selected
  useEffect(() => {
    if (activeCategory.toUpperCase() !== 'IPTV') return;
    let isMounted = true;
    const hasIptv = allChannelsRef.current.some(c => isIptvChannel(c));
    if (!hasIptv) setIsIptvLoading(true);
    fetchIptvChannels(false)
      .then(iptvChannels => {
        if (!isMounted || !iptvChannels || iptvChannels.length === 0) return;
        setAllChannels(prev => {
          const nonIptv = prev.filter(c => !isIptvChannel(c));
          return ensureUniqueChannelIds([...nonIptv, ...iptvChannels]);
        });
      })
      .catch(err => console.warn('Live IPTV fetch error:', err))
      .finally(() => {
        if (isMounted) setIsIptvLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch Sri Lanka channels from warm cache/server whenever Sri Lanka is selected
  useEffect(() => {
    if (activeCategory.toLowerCase() !== 'sri lanka' && activeCategory.toLowerCase() !== 'srilanka') return;
    let isMounted = true;
    const hasSriLanka = allChannelsRef.current.some(c => isSriLankaChannel(c));
    if (!hasSriLanka) setIsSriLankaLoading(true);
    fetchSriLankaChannels(false)
      .then(sriLankaChannels => {
        if (!isMounted || !sriLankaChannels || sriLankaChannels.length === 0) return;
        setAllChannels(prev => {
          const nonSriLanka = prev.filter(c => !isSriLankaChannel(c));
          return ensureUniqueChannelIds([...nonSriLanka, ...sriLankaChannels]);
        });
      })
      .catch(err => console.warn('Live Sri Lanka fetch error:', err))
      .finally(() => {
        if (isMounted) setIsSriLankaLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch Nelen channels from warm cache/server whenever Nelen is selected
  useEffect(() => {
    if (activeCategory.toUpperCase() !== 'NELEN') return;
    let isMounted = true;
    const hasNelen = allChannelsRef.current.some(c => isNelenChannel(c));
    if (!hasNelen) setIsNelenLoading(true);
    fetchNelenChannels(false)
      .then(nelenChannels => {
        if (!isMounted || !nelenChannels || nelenChannels.length === 0) return;
        setAllChannels(prev => {
          const nonNelen = prev.filter(c => !isNelenChannel(c));
          return ensureUniqueChannelIds([...nonNelen, ...nelenChannels]);
        });
      })
      .catch(err => console.warn('Live Nelen fetch error:', err))
      .finally(() => {
        if (isMounted) setIsNelenLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch Kids & Cartoons channels from warm cache/server whenever Kids & Cartoons is selected
  useEffect(() => {
    if (activeCategory !== 'Kids & Cartoons') return;
    let isMounted = true;
    const hasKidsCartoons = allChannelsRef.current.some(c => isKidsCartoonsChannel(c));
    if (!hasKidsCartoons) setIsKidsCartoonsLoading(true);
    fetchKidsCartoonsChannels(false)
      .then(kidsCartoonsChannels => {
        if (!isMounted || !kidsCartoonsChannels || kidsCartoonsChannels.length === 0) return;
        setAllChannels(prev => {
          const nonKidsCartoons = prev.filter(c => !isKidsCartoonsChannel(c));
          return ensureUniqueChannelIds([...nonKidsCartoons, ...kidsCartoonsChannels]);
        });
      })
      .catch(err => console.warn('Live Kids & Cartoons fetch error:', err))
      .finally(() => {
        if (isMounted) setIsKidsCartoonsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch ZEE5 channels live whenever ZEE5 is selected so the section always reflects the latest playlist
  useEffect(() => {
    if (activeCategory.toUpperCase() !== 'ZEE5') return;
    let isMounted = true;
    fetchZee5Channels()
      .then(zeeChannels => {
        if (!isMounted || !zeeChannels || zeeChannels.length === 0) return;
        setAllChannels(prev => {
          const nonZee = prev.filter(c => !isZee5Channel(c));
          return ensureUniqueChannelIds([...nonZee, ...zeeChannels]);
        });
      })
      .catch(err => console.warn('Live ZEE5 fetch error:', err));
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch Sony Liv live events from SONYLIV_JSON_URL whenever Sony Liv is selected
  useEffect(() => {
    if (activeCategory !== 'Sony Liv' && activeCategory !== 'Sony Live') return;
    let isMounted = true;
    fetchSonyLivChannels(true)
      .then(sonyLivChannels => {
        if (!isMounted || !Array.isArray(sonyLivChannels)) return;
        setAllChannels(prev => ensureUniqueChannelIds([...prev.filter(c => !isSonyLivChannel(c)), ...sonyLivChannels]));
      })
      .catch(err => console.warn('Live Sony Liv fetch error:', err));
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch SonyLiv X Prime events live whenever SonyLiv X Prime is selected
  useEffect(() => {
    const upperCat = activeCategory.toUpperCase();
    if (upperCat !== 'SONYLIV X PRIME' && upperCat !== 'PRIME VIDEO') return;
    let isMounted = true;
    fetchPrimeVideoChannels()
      .then(primeChannels => {
        if (!isMounted || !primeChannels || primeChannels.length === 0) return;
        setAllChannels(prev => {
          const nonPrime = prev.filter(c => !isPrimeVideoChannel(c));
          return ensureUniqueChannelIds([...nonPrime, ...primeChannels]);
        });
      })
      .catch(err => console.warn('Live SonyLiv X Prime fetch error:', err));
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch FanCode events live whenever FC is selected
  useEffect(() => {
    if (activeCategory.toUpperCase() !== 'FC') return;
    let isMounted = true;
    fetchFancodeChannels()
      .then(fcChannels => {
        if (!isMounted || !fcChannels || fcChannels.length === 0) return;
        setAllChannels(prev => {
          const nonFc = prev.filter(c => !isFancodeChannel(c));
          return ensureUniqueChannelIds([...nonFc, ...fcChannels]);
        });
      })
      .catch(err => console.warn('Live FanCode fetch error:', err));
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch Tamil Local channels (including deduplicated GitLab local channels) whenever Tamil Local is selected
  useEffect(() => {
    if (activeCategory !== 'Tamil Local') return;
    let isMounted = true;
    fetchTamilLocalChannels(false)
      .then(tlChannels => {
        if (!isMounted || !tlChannels || tlChannels.length === 0) return;
        setAllChannels(prev => {
          const nonTl = prev.filter(c => !isTamilLocalChannel(c));
          return ensureUniqueChannelIds([...nonTl, ...tlChannels]);
        });
      })
      .catch(err => console.warn('Live Tamil Local fetch error:', err));
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  // Fetch Sony Sports channels live whenever Sony Sports is selected (always live links, no stale fallback)
  useEffect(() => {
    if (activeCategory !== 'Sony Sports' && activeCategory !== 'Sony') return;
    let isMounted = true;
    const hasSony = allChannelsRef.current.some(c => isSonyChannel(c));
    if (!hasSony) setIsSonySportsLoading(true);
    fetchSonyChannels(true)
      .then(sonyChannels => {
        if (!isMounted || !sonyChannels || sonyChannels.length === 0) return;
        setAllChannels(prev => {
          const nonSony = prev.filter(c => !isSonyChannel(c));
          return ensureUniqueChannelIds([...nonSony, ...sonyChannels]);
        });
      })
      .catch(err => console.warn('Live Sony Sports fetch error:', err))
      .finally(() => {
        if (isMounted) setIsSonySportsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [activeCategory]);

  const filteredChannels = useMemo(() => {
    const query = debouncedSearchQuery.trim().toLowerCase();
    const list = allChannels.filter(channel => {
      if (channel.url === 'SPECIAL_SONYLIV') {
        return activeCategory === 'Sports' || activeCategory === 'All';
      }

      const isStbQuery = query === 'stb' || query === 'jiostb' || query === 'jio stb';
      const matchesSearch = !query || 
        channel.name.toLowerCase().includes(query) ||
        (isStbQuery && (channel.source === 'jiostb' || (channel.id && channel.id.startsWith('jiostb-'))));
      const channelCat = getCanonicalCategory(channel);

      // Never show removed BB LIVE, Sports Link, or Hotstar channels anywhere
      if (isBiggBossChannel(channel) || isSportsLinkChannel(channel) || isBiggBossCategory(channelCat) || isHotstarChannel(channel) || channelCat.toLowerCase() === 'hotstar') {
        return false;
      }

      if (activeCategory === 'All') {
        return matchesSearch;
      }

      // If user selected Jio STB category, show all Jio STB channels
      if (activeCategory.toLowerCase() === 'jio stb' || activeCategory.toLowerCase() === 'jiostb') {
        const isStb = channel.source === 'jiostb' || (channel.id && channel.id.startsWith('jiostb-')) || channel.is_stb || channel.category === 'Jio STB' || channel.group === 'Jio STB';
        if (!isStb) return false;
        return matchesSearch;
      }

      // If user selected ZEE5 category, ONLY show Zee5 channels
      if (activeCategory.toUpperCase() === 'ZEE5') {
        return channelCat === 'ZEE5' && matchesSearch;
      }

      // Zee5 channels must ONLY appear in the ZEE5 and All categories
      if (channelCat === 'ZEE5') {
        return false;
      }

      // If user selected IPTV category, ONLY show IPTV channels
      if (activeCategory.toUpperCase() === 'IPTV') {
        return (channelCat === 'IPTV' || isIptvChannel(channel)) && matchesSearch;
      }

      // IPTV channels must ONLY appear in the IPTV and All categories
      if (channelCat === 'IPTV' || isIptvChannel(channel)) {
        return false;
      }

      // If user selected Sri Lanka category, ONLY show Sri Lanka channels
      if (activeCategory === 'Sri Lanka' || activeCategory.toLowerCase() === 'srilanka') {
        return (channelCat === 'Sri Lanka' || isSriLankaChannel(channel)) && matchesSearch;
      }

      // Sri Lanka channels must ONLY appear in the Sri Lanka and All categories
      if (channelCat === 'Sri Lanka' || isSriLankaChannel(channel)) {
        return false;
      }

      // If user selected Nelen category, ONLY show Nelen channels
      if (activeCategory === 'Nelen' || activeCategory.toUpperCase() === 'NELEN') {
        return (channelCat === 'Nelen' || isNelenChannel(channel)) && matchesSearch;
      }

      // Nelen channels must ONLY appear in the Nelen and All categories
      if (channelCat === 'Nelen' || isNelenChannel(channel)) {
        return false;
      }

      // If user selected Kids & Cartoons category, ONLY show Kids & Cartoons channels
      if (activeCategory === 'Kids & Cartoons' || activeCategory.toLowerCase() === 'kids&cartoons') {
        return (channelCat === 'Kids & Cartoons' || isKidsCartoonsChannel(channel)) && matchesSearch;
      }

      // Kids & Cartoons channels must ONLY appear in Kids & Cartoons and All categories
      if (channelCat === 'Kids & Cartoons' || isKidsCartoonsChannel(channel)) {
        return false;
      }

      // If user selected FC category, ONLY show FC channels
      if (activeCategory === 'FC' || activeCategory === 'fc') {
        if (!(channelCat === 'FC' || isFancodeChannel(channel))) return false;

        let matchesStatus = true;
        const statusUpper = (channel.status || '').toUpperCase();
        if (selectedFancodeStatus === 'Live') {
          matchesStatus = statusUpper === 'LIVE' || statusUpper === 'STARTED';
        } else if (selectedFancodeStatus === 'Upcoming') {
          matchesStatus = statusUpper === 'UPCOMING' || statusUpper === 'NOT_STARTED';
        }

        return matchesSearch && matchesStatus;
      }

      // FC channels must NOT appear in non-sports TV categories
      if (channelCat === 'FC' && activeCategory !== 'Sports') {
        return false;
      }

      // If user selected Sony Liv category, ONLY show Sony LIV live events
      if (activeCategory === 'Sony Liv' || activeCategory === 'Sony Live') {
        const isSliv = channelCat === 'Sony Liv' || isSonyLivChannel(channel);
        if (!isSliv) return false;

        // Exclude 24/7 linear TV channels (e.g. SET HD, Sony SAB which belong to Sony Sports)
        if (channel.id?.startsWith('sony-') && !channel.id.startsWith('sonyliv-event-') && !channel.id.startsWith('sliv-')) {
          return false;
        }

        // Strictly ONLY live events
        const statusUpper = (channel.status || 'LIVE').toUpperCase();
        if (statusUpper !== 'LIVE') return false;
        if (channel.stream_url === 'upcoming-match' || channel.url === 'upcoming-match') return false;
        if (channel.name?.toLowerCase().startsWith('upcoming')) return false;

        let matchesSonyCategory = true;
        if (selectedSonyCategory !== 'All') {
          matchesSonyCategory = (channel.event_category || 'Other').toLowerCase() === selectedSonyCategory.toLowerCase();
        }

        return matchesSearch && matchesSonyCategory;
      }

      // If user selected Star category, ONLY show Star channels
      if (activeCategory.toLowerCase() === 'star') {
        return (channelCat === 'Star' || isStarChannel(channel)) && matchesSearch;
      }

      // Star channels must ONLY appear in Star, Sports, and All categories
      if ((channelCat === 'Star' || isStarChannel(channel)) && activeCategory !== 'Sports') {
        return false;
      }

      // If user selected Sony Sports category, ONLY show Sony TV channels
      if (activeCategory === 'Sony Sports' || activeCategory === 'Sony') {
        const isSony = channelCat === 'Sony Sports' || isSonyChannel(channel);
        if (!isSony) return false;

        return matchesSearch;
      }

      // Sony channels must NOT appear in non-sports TV categories (unless All or Sports)
      if ((channelCat === 'Sony Liv' || channelCat === 'Sony Sports') && activeCategory !== 'Sports') {
        return false;
      }

      // If user selected SonyLiv X Prime category, ONLY show SonyLiv X Prime channels
      if (activeCategory.toUpperCase() === 'SONYLIV X PRIME' || activeCategory === 'SonyLiv X Prime' || activeCategory.toUpperCase() === 'PRIME VIDEO') {
        if (channelCat !== 'SonyLiv X Prime') return false;

        let matchesStatus = true;
        const statusUpper = (channel.status || '').toUpperCase();
        if (selectedPrimeStatus === 'Live') {
          matchesStatus = statusUpper === 'LIVE' || statusUpper === 'STARTED';
        } else if (selectedPrimeStatus === 'Upcoming') {
          matchesStatus = statusUpper === 'UPCOMING' || statusUpper === 'NOT_STARTED';
        }

        return matchesSearch && matchesStatus;
      }

      // SonyLiv X Prime channels must ONLY appear in the SonyLiv X Prime and All categories
      if (channelCat === 'SonyLiv X Prime') {
        return false;
      }

      // If user selected TNT Sports category, ONLY show TNT Sports channels
      if (activeCategory.toUpperCase() === 'TNT SPORTS' || activeCategory === 'TNT Sports') {
        return (channelCat === 'TNT Sports' || isTntChannel(channel)) && matchesSearch;
      }

      // TNT Sports channels must ONLY appear in TNT Sports, Sports, and All categories
      if (channelCat === 'TNT Sports' && activeCategory !== 'Sports') {
        return false;
      }

      // If user selected Willow Match category, ONLY show Willow Match events
      if (activeCategory === 'Willow Match') {
        if (channelCat !== 'Willow Match') return false;

        let matchesStatus = true;
        const statusUpper = (channel.status || '').toUpperCase();
        if (selectedWillowMatchStatus === 'Live') {
          matchesStatus = statusUpper === 'LIVE' || statusUpper === 'STARTED';
        } else if (selectedWillowMatchStatus === 'Upcoming') {
          matchesStatus = statusUpper === 'UPCOMING' || statusUpper === 'NOT_STARTED';
        }

        return matchesSearch && matchesStatus;
      }

      // Willow Match events must NOT appear in non-sports TV categories
      if (channelCat === 'Willow Match' && activeCategory !== 'Sports') {
        return false;
      }

      // If user selected Tapmad category, ONLY show Tapmad events
      if (activeCategory === 'Tapmad') {
        if (channelCat !== 'Tapmad') return false;

        let matchesStatus = true;
        const statusUpper = (channel.status || '').toUpperCase();
        if (selectedTapmadStatus === 'Live') {
          matchesStatus = statusUpper === 'LIVE' || statusUpper === 'STARTED';
        } else if (selectedTapmadStatus === 'Upcoming') {
          matchesStatus = statusUpper === 'UPCOMING' || statusUpper === 'NOT_STARTED';
        }

        return matchesSearch && matchesStatus;
      }

      // Tapmad events must NOT appear in non-sports TV categories
      if (channelCat === 'Tapmad' && activeCategory !== 'Sports') {
        return false;
      }

      // FM RADIO
      if (activeCategory === 'FM RADIO') {
        if (channelCat !== 'FM RADIO') return false;
        let matchesFmLang = true;
        if (selectedFmLanguage !== 'All') {
          const lang = getFmLanguage(channel);
          matchesFmLang = lang.toLowerCase() === selectedFmLanguage.toLowerCase();
        }
        return matchesSearch && matchesFmLang;
      }

      // Tamil Local
      if (activeCategory === 'Tamil Local') {
        if (channelCat !== 'Tamil Local') return false;
        let matchesTamilLang = true;
        if (selectedTamilLocalLanguage !== 'All') {
          const lang = getTamilLocalLanguage(channel);
          matchesTamilLang = lang.toLowerCase() === selectedTamilLocalLanguage.toLowerCase();
        }
        return matchesSearch && matchesTamilLang;
      }

      // OTT Movies
      if (activeCategory === 'OTT' || activeCategory.toUpperCase() === 'OTT') {
        if (!isOttChannel(channel) && channelCat !== 'OTT') return false;
        let matchesPlatform = true;
        if (selectedOttPlatform !== 'All') {
          const platform = (channel.event_category || channel.group || '').toLowerCase();
          matchesPlatform = platform === selectedOttPlatform.toLowerCase();
        }
        return matchesSearch && matchesPlatform;
      }

      // OTT channels must NOT appear in non-OTT categories (unless Movies or All)
      if ((isOttChannel(channel) || channelCat === 'OTT') && activeCategory !== 'Movies') {
        return false;
      }

      // Sports
      if (activeCategory === 'Sports') {
        const isSporty = channelCat === 'Sports' || 
          channelCat === 'Sony Liv' ||
          channelCat === 'Sony Sports' || 
          channelCat === 'Willow Match' || 
          channelCat === 'Tapmad' ||
          channel.name.toLowerCase().includes('sports') ||
          channel.name.toLowerCase().includes('cricket') ||
          channel.name.toLowerCase().includes('football') ||
          (channel.id && channel.id.startsWith('star-'));
        return isSporty && matchesSearch;
      }

      // Standard canonical category & language match (exclude dedicated-only sections like Jio STB, Tamil Local, FM RADIO)
      if (DEDICATED_NON_LANG_SECTIONS.has(channelCat)) {
        return false;
      }

      const activeLower = activeCategory.toLowerCase();
      const chanLang = getCanonicalLanguage(channel.language);
      const matchesCategory =
        channelCat.toLowerCase() === activeLower ||
        (chanLang && chanLang.toLowerCase() === activeLower) ||
        (channel.group && channel.group.toLowerCase() === activeLower) ||
        (channel.category && channel.category.toLowerCase() === activeLower);

      return matchesSearch && matchesCategory;
    });

    if (activeCategory === 'All') {
      const mainJioChannels: Channel[] = [];
      const otherChannels: Channel[] = [];
      for (const c of list) {
        const src = String((c as any)?.source || '').toLowerCase();
        const id = String(c.id || '').toLowerCase();
        if (src === 'jio' || id.startsWith('jio-')) {
          mainJioChannels.push(c);
        } else {
          otherChannels.push(c);
        }
      }
      return [...mainJioChannels, ...otherChannels];
    }

    return list;
  }, [debouncedSearchQuery, activeCategory, selectedSonyCategory, selectedSonyStatus, selectedWillowMatchStatus, selectedTapmadStatus, selectedPrimeStatus, selectedFancodeStatus, selectedFmLanguage, selectedTamilLocalLanguage, selectedOttPlatform, selectedJioStbLanguage, allChannels]);

  // Paginated visible channels
  const displayedChannels = useMemo(() => {
    return filteredChannels.slice(0, visibleCount);
  }, [filteredChannels, visibleCount]);

  // Intersection Observer for silky smooth infinite scrolling without main thread jank
  useEffect(() => {
    if (!sentinelRef.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (selectedChannelRef.current) return;
      if (entries[0].isIntersecting) {
        setVisibleCount(prev => {
          const next = Math.min(prev + 120, filteredChannels.length);
          return next > prev ? next : prev;
        });
      }
    }, { rootMargin: '800px' });

    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [filteredChannels.length]);

  // Restore exact grid & category-bar scroll position synchronously when returning from player or after reload
  const applyInstantScrollRestore = useCallback((target: { gridScrollTop: number; categoryScrollLeft: number }) => {
    const gridEl = gridScrollRef.current;
    if (gridEl && target.gridScrollTop > 0 && Math.abs(gridEl.scrollTop - target.gridScrollTop) > 1) {
      gridEl.scrollTo({ top: target.gridScrollTop, behavior: 'instant' as ScrollBehavior });
    }
    const catEl = categoryScrollRef.current;
    if (catEl && target.categoryScrollLeft > 0 && Math.abs(catEl.scrollLeft - target.categoryScrollLeft) > 1) {
      catEl.scrollTo({ left: target.categoryScrollLeft, behavior: 'instant' as ScrollBehavior });
    }
    updateCategoryScrollButtons();
  }, [updateCategoryScrollButtons]);

  useLayoutEffect(() => {
    const isPlayerOpen = Boolean(selectedChannel);
    const returningFromPlayer = wasPlayerOpenRef.current && !isPlayerOpen;
    wasPlayerOpenRef.current = isPlayerOpen;

    if (isPlayerOpen) return;

    const target = returningFromPlayer
      ? {
          gridScrollTop: savedBrowseStateRef.current.gridScrollTop || 0,
          categoryScrollLeft: savedBrowseStateRef.current.categoryScrollLeft || 0,
        }
      : pendingScrollRestoreRef.current;

    if (!target) return;

    applyInstantScrollRestore(target);
    const raf = requestAnimationFrame(() => {
      applyInstantScrollRestore(target);
      const gridEl = gridScrollRef.current;
      const reachedGridTarget =
        !target.gridScrollTop ||
        !gridEl ||
        Math.abs(gridEl.scrollTop - target.gridScrollTop) <= 2 ||
        gridEl.scrollHeight - gridEl.clientHeight >= target.gridScrollTop - 2;
      if (reachedGridTarget || !loading) {
        pendingScrollRestoreRef.current = null;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedChannel, filteredChannels.length, loading, isSportsPage, applyInstantScrollRestore]);

  // Common scrolling event listener for progressive card loading without forced layout reflow
  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;

    if (!scrollThrottleRef.current) {
      scrollThrottleRef.current = true;
      requestAnimationFrame(() => {
        if (!selectedChannelRef.current) {
          savedBrowseStateRef.current.gridScrollTop = target.scrollTop;
        }
        scrollThrottleRef.current = false;
      });
    }

    if (scrollFallbackTimerRef.current) {
      clearTimeout(scrollFallbackTimerRef.current);
    }
    scrollFallbackTimerRef.current = setTimeout(() => {
      if (selectedChannelRef.current) return;
      const sh = target.scrollHeight;
      const st = target.scrollTop;
      const ch = target.clientHeight;
      savedBrowseStateRef.current.gridScrollTop = st;
      if (sh - st - ch < 800) {
        setVisibleCount(prev => Math.min(prev + 120, filteredChannels.length));
      }
    }, 180);
  };

  const handleNextChannel = useCallback(() => {
    if (!selectedChannel) return;
    const isChannelRawAudio = (c: Channel) => {
      if (!c) return false;
      const g = (c.group || 'General').toLowerCase();
      return g.includes('fm') || g.includes('radio') || g === 'vaanam';
    };
    
    const fmChannels = allChannels.filter(isChannelRawAudio);
    if (fmChannels.length === 0) return;
    
    const currentIndex = fmChannels.findIndex(c => c.id === selectedChannel.id);
    if (currentIndex === -1) {
      setSelectedChannel(fmChannels[0]);
      return;
    }
    
    const nextIdx = (currentIndex + 1) % fmChannels.length;
    setSelectedChannel(fmChannels[nextIdx]);
  }, [selectedChannel, allChannels]);

  const handlePrevChannel = useCallback(() => {
    if (!selectedChannel) return;
    const isChannelRawAudio = (c: Channel) => {
      if (!c) return false;
      const g = (c.group || 'General').toLowerCase();
      return g.includes('fm') || g.includes('radio') || g === 'vaanam';
    };
    
    const fmChannels = allChannels.filter(isChannelRawAudio);
    if (fmChannels.length === 0) return;
    
    const currentIndex = fmChannels.findIndex(c => c.id === selectedChannel.id);
    if (currentIndex === -1) {
      setSelectedChannel(fmChannels[fmChannels.length - 1]);
      return;
    }
    
    const prevIdx = (currentIndex - 1 + fmChannels.length) % fmChannels.length;
    setSelectedChannel(fmChannels[prevIdx]);
  }, [selectedChannel, allChannels]);

  const isRawAudio = useMemo(() => {
    if (!selectedChannel || !selectedChannel.url) return false;
    const url = selectedChannel.url.toLowerCase();
    const group = (selectedChannel.group || '').toLowerCase();
    const name = (selectedChannel.name || '').toLowerCase();
    return url.includes('.aac') || 
           url.includes('.mp3') || 
           url.includes('.wav') || 
           group.includes('fm') || 
           group.includes('radio') || 
           group.includes('vaanam') ||
           name.includes('fm') || 
           name.includes('radio') || 
           name.includes('melodies');
  }, [selectedChannel]);

  return (
    <>
      <div
        aria-hidden={Boolean(selectedChannel)}
        className={`h-[100dvh] w-full flex flex-col bg-zinc-950 text-white select-none overflow-hidden touch-manipulation${selectedChannel ? ' invisible pointer-events-none' : ''}`}
      >
      {/* Header */}
      <header className="shrink-0 bg-zinc-950 border-b border-zinc-800">
        <div className="relative max-w-[1600px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-4">
          <div
            className={`flex items-center gap-3 shrink-0 transition-all duration-200 ${
              isMobileSearchOpen
                ? 'opacity-0 scale-95 pointer-events-none md:opacity-100 md:scale-100 md:pointer-events-auto'
                : 'opacity-100 scale-100'
            }`}
          >
            {/* Mobile Three-Bar (Hamburger) Menu Button */}
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="md:hidden p-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-xl border-0 outline-none focus:outline-none focus-visible:outline-none ring-0 transition-all cursor-pointer active:scale-95 flex items-center justify-center shrink-0 w-10 h-10"
              title="Toggle Menu"
            >
              <div className="relative w-5 h-5 flex flex-col justify-between py-[3px] items-center">
                <motion.span
                  animate={isMobileMenuOpen ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 20 }}
                  className="w-5 h-0.5 bg-current rounded-full origin-center"
                />
                <motion.span
                  animate={isMobileMenuOpen ? { opacity: 0, scale: 0.6 } : { opacity: 1, scale: 1 }}
                  transition={{ duration: 0.15 }}
                  className="w-5 h-0.5 bg-current rounded-full"
                />
                <motion.span
                  animate={isMobileMenuOpen ? { rotate: -45, y: -6 } : { rotate: 0, y: 0 }}
                  transition={{ type: "spring", stiffness: 260, damping: 20 }}
                  className="w-5 h-0.5 bg-current rounded-full origin-center"
                />
              </div>
            </button>

            <div className="flex items-center gap-2 cursor-pointer" onClick={() => { setIsSportsPage(false); handleBackToHome(); }}>
              <h1 className="text-xl font-black font-display tracking-tight">
                <span className="text-white">STREAM</span>
                <span className="text-red-500">LIVE</span>
              </h1>
            </div>
          </div>

          <div
            className={`flex items-center gap-2 sm:gap-3 ml-auto transition-all duration-200 ${
              isMobileSearchOpen
                ? 'opacity-0 scale-95 pointer-events-none md:opacity-100 md:scale-100 md:pointer-events-auto'
                : 'opacity-100 scale-100'
            }`}
          >
            {/* Mobile YouTube-Style Search Trigger */}
            <button
              type="button"
              onClick={() => {
                setIsMobileSearchOpen(true);
                requestAnimationFrame(() => {
                  mobileSearchInputRef.current?.focus();
                });
              }}
              className="md:hidden relative flex items-center justify-center p-2 rounded-full transition-all border cursor-pointer duration-200 active:scale-95 shrink-0 bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-800 hover:border-zinc-700 shadow-lg shadow-black/25"
              title="Search"
              aria-label="Expand Search"
              aria-expanded={isMobileSearchOpen}
            >
              <Search className="w-[18px] h-[18px]" />
              {Boolean((isSportsPage ? sportsSearchQuery : searchQuery).trim()) && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-red-500" />
              )}
            </button>

            {/* Desktop / Laptop Expandable Search */}
            <div className="hidden md:flex items-center">
              <AnimatePresence initial={false}>
                {isDesktopSearchOpen && (
                  <motion.div
                    key="desktop-header-search"
                    initial={{ width: 0, opacity: 0, marginRight: 0 }}
                    animate={{ width: 256, opacity: 1, marginRight: 8 }}
                    exit={{ width: 0, opacity: 0, marginRight: 0 }}
                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden shrink-0"
                  >
                    <div className="relative w-64">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-500 pointer-events-none" />
                      <input
                        ref={desktopSearchInputRef}
                        type="text"
                        placeholder={isSportsPage ? 'Search matches, teams...' : 'Search channels...'}
                        value={isSportsPage ? sportsSearchQuery : searchQuery}
                        onChange={(e) =>
                          isSportsPage ? setSportsSearchQuery(e.target.value) : setSearchQuery(e.target.value)
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setIsDesktopSearchOpen(false);
                          }
                        }}
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        className="w-full bg-zinc-900/90 border border-zinc-800 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 rounded-full py-1.5 pl-9 pr-8 text-xs text-white placeholder-zinc-500 outline-none transition-colors"
                      />
                      {(isSportsPage ? sportsSearchQuery : searchQuery) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isSportsPage) setSportsSearchQuery('');
                            else setSearchQuery('');
                            desktopSearchInputRef.current?.focus();
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-zinc-800 rounded-full text-zinc-400 hover:text-white transition-colors cursor-pointer"
                          title="Clear Search"
                          aria-label="Clear Search"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="button"
                onClick={() => {
                  setIsDesktopSearchOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      requestAnimationFrame(() => {
                        desktopSearchInputRef.current?.focus();
                      });
                    }
                    return next;
                  });
                }}
                className={`relative flex items-center justify-center p-2 rounded-full transition-all border cursor-pointer duration-200 hover:scale-105 active:scale-95 shrink-0 shadow-lg shadow-black/25 ${
                  isDesktopSearchOpen
                    ? 'bg-zinc-800 text-white border-red-500/60'
                    : 'bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-800 hover:border-zinc-700'
                }`}
                title={isDesktopSearchOpen ? 'Collapse Search' : 'Search'}
                aria-label={isDesktopSearchOpen ? 'Collapse Search' : 'Expand Search'}
                aria-expanded={isDesktopSearchOpen}
              >
                <Search className="w-[18px] h-[18px]" />
                {!isDesktopSearchOpen && Boolean((isSportsPage ? sportsSearchQuery : searchQuery).trim()) && (
                  <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-red-500" />
                )}
              </button>
            </div>

            {/* Desktop / Laptop Sports / Live TV Icon Switch Button */}
            <button
              type="button"
              onClick={() => {
                if (isSportsPage && !selectedChannel) {
                  handleExitSportsPage();
                } else {
                  handleOpenSportsPage();
                }
              }}
              className="hidden md:flex items-center justify-center p-2 rounded-full transition-all border cursor-pointer duration-200 hover:scale-105 active:scale-95 shrink-0 bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-800 hover:border-zinc-700 shadow-lg shadow-black/25"
              title={isSportsPage ? 'Switch to Live TV' : 'Switch to Sports'}
              aria-label={isSportsPage ? 'Switch to Live TV' : 'Switch to Sports'}
            >
              <AnimatePresence mode="wait" initial={false}>
                {isSportsPage ? (
                  <motion.span
                    key="icon-tv"
                    initial={{ opacity: 0, rotate: -25, scale: 0.7 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: 25, scale: 0.7 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className="flex items-center justify-center"
                  >
                    <Tv className="w-[18px] h-[18px]" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="icon-cricket-bat"
                    initial={{ opacity: 0, rotate: 25, scale: 0.7 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: -25, scale: 0.7 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className="flex items-center justify-center"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-[18px] h-[18px]"
                      aria-hidden="true"
                    >
                      {/* Cricket bat handle & grip */}
                      <path d="M16.2 7.8L20.7 3.3" strokeWidth="2.3" />
                      <path d="M19.2 2.4l2.4 2.4" strokeWidth="1.6" />
                      {/* Cricket bat blade */}
                      <path d="M14.3 6.2l3.5 3.5a1.2 1.2 0 0 1 0 1.7l-8.4 8.4a1.6 1.6 0 0 1-2.2 0l-3-3a1.6 1.6 0 0 1 0-2.2l8.4-8.4a1.2 1.2 0 0 1 1.7 0z" />
                      {/* Center willow ridge */}
                      <path d="M13.6 10.4L7.4 16.6" strokeWidth="1.3" opacity="0.85" />
                    </svg>
                  </motion.span>
                )}
              </AnimatePresence>
            </button>

            {/* Desktop Only Controls */}
            <div className="hidden md:flex items-center gap-3">
              <button
                onClick={handleShare}
                className="relative flex items-center justify-center p-2 bg-zinc-900 hover:bg-zinc-850 text-white rounded-full shadow-lg shadow-black/20 hover:shadow-[#0088cc]/20 transition-all border border-zinc-800 hover:border-zinc-700 cursor-pointer duration-300 hover:scale-105 active:scale-95"
                title="Share App"
              >
                <Share2 className="w-[18px] h-[18px]" />
                <AnimatePresence>
                  {copied && (
                    <motion.span
                      key="copied-url-toast"
                      initial={{ opacity: 0, y: 10, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.9 }}
                      className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 px-2.5 py-1 bg-zinc-900 text-white border border-zinc-700 rounded text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shadow-xl z-50"
                    >
                      Copied URL
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </div>

            {/* Stream4Movie Button */}
            <a
              href="https://stream4movie.netlify.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center p-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white rounded-full shadow-lg shadow-red-600/20 hover:shadow-red-500/30 transition-all border border-red-500/30 hover:border-red-400/40 cursor-pointer duration-300 hover:scale-105 active:scale-95"
              title="Stream4Movie"
              aria-label="Stream4Movie"
            >
              <Film className="w-[18px] h-[18px]" />
            </a>

            <a
              href="https://t.me/STREAM4LIV"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center p-2 bg-[#0088cc] hover:bg-[#0077b3] text-white rounded-full shadow-lg shadow-[#0088cc]/20 hover:shadow-[#0077b3]/30 transition-all border border-[#0088cc]/30 hover:border-[#0077b3]/30 cursor-pointer duration-300 hover:scale-105 active:scale-95"
              title="Join our Telegram Channel"
            >
              <svg className="w-[18px] h-[18px] fill-current" viewBox="0 0 24 24">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 0 0-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.37.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/>
              </svg>
            </a>
            {selectedChannel && (
              <button 
                onClick={handleBackToHome}
                className="lg:hidden p-1.5 bg-zinc-900 hover:bg-zinc-850 rounded-lg border border-zinc-800 transition-all pointer-events-auto cursor-pointer"
              >
                <ListIcon className="w-[18px] h-[18px] text-zinc-400" />
              </button>
            )}
          </div>

          {/* Mobile YouTube-Style Full-Width Expanding Search Overlay */}
          <AnimatePresence>
            {isMobileSearchOpen && (
              <motion.div
                key="mobile-youtube-search"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className="md:hidden absolute inset-0 px-3 flex items-center justify-end bg-zinc-950 z-20"
              >
                <motion.div
                  initial={{ width: 40, opacity: 0.5 }}
                  animate={{ width: '100%', opacity: 1 }}
                  exit={{ width: 40, opacity: 0 }}
                  transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center gap-2 overflow-hidden"
                >
                  <div className="relative flex-1 min-w-0">
                    <input
                      ref={mobileSearchInputRef}
                      type="text"
                      autoFocus
                      placeholder={isSportsPage ? 'Search matches, teams...' : 'Search channels...'}
                      value={isSportsPage ? sportsSearchQuery : searchQuery}
                      onChange={(e) =>
                        isSportsPage ? setSportsSearchQuery(e.target.value) : setSearchQuery(e.target.value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setIsMobileSearchOpen(false);
                        }
                      }}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 rounded-full py-2 pl-4 pr-9 text-sm text-white placeholder-zinc-500 outline-none transition-colors shadow-inner"
                    />
                    {(isSportsPage ? sportsSearchQuery : searchQuery) && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isSportsPage) setSportsSearchQuery('');
                          else setSearchQuery('');
                          mobileSearchInputRef.current?.focus();
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 hover:bg-zinc-800 rounded-full text-zinc-400 hover:text-white transition-colors cursor-pointer"
                        title="Clear Search"
                        aria-label="Clear Search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsMobileSearchOpen(false)}
                    className="flex items-center justify-center p-2 rounded-full transition-all border cursor-pointer active:scale-95 shrink-0 bg-zinc-800 text-white border-red-500/60 shadow-lg shadow-black/25"
                    title="Collapse Search"
                    aria-label="Collapse Search"
                    aria-expanded={true}
                  >
                    <Search className="w-[18px] h-[18px]" />
                  </button>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      <div className="flex-1 min-h-0 relative overflow-hidden bg-zinc-950">
        <AnimatePresence initial={false}>
          {isSportsPage && !(resolvingDeepLink && !selectedChannel) ? (
            <motion.div
              key="sports-page"
              initial={{ opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 28 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex flex-col min-h-0 overflow-hidden bg-zinc-950 will-change-transform"
            >
              <Suspense fallback={SportsFallback}>
                <SportsPage
                  onBackToChannels={handleExitSportsPage}
                  onPlayChannel={handleChannelClick}
                  searchQuery={sportsSearchQuery}
                  onSearchQueryChange={setSportsSearchQuery}
                />
              </Suspense>
            </motion.div>
          ) : (
            <motion.div
              key="live-tv-page"
              initial={{ opacity: 0, x: -28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -28 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0 flex flex-col min-h-0 overflow-hidden bg-zinc-950 will-change-transform"
            >
              {/* Categories Row Below Header */}
        <div className="bg-zinc-950 border-b border-zinc-900/80 py-2.5 sm:py-3.5 px-3 sm:px-6 shrink-0 transition-all flex flex-col gap-2.5 sm:gap-3">

          {/* Sticky Scrollable Categories */}
          <div className="w-[calc(100%+1.5rem)] -mx-3 px-3 sm:mx-auto sm:px-0 sm:w-full max-w-[1600px] flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => scrollCategoryBar(categoryScrollRef, 'left', 260)}
              disabled={!canScrollCatLeft}
              aria-label="Scroll categories left"
              title="Scroll left"
              className={`shrink-0 hidden md:flex items-center justify-center w-8 h-7 rounded-xl border border-zinc-800/80 bg-zinc-900/90 text-zinc-200 transition-all select-none ${
                canScrollCatLeft
                  ? 'hover:bg-zinc-800 hover:text-white active:scale-95 cursor-pointer shadow-sm'
                  : 'opacity-40 cursor-default'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div
              ref={categoryScrollRef}
              onScroll={scheduleUpdateCategoryScrollButtons}
              className="flex-1 min-w-0 flex items-stretch sm:items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5 scroll-smooth"
            >
            {categories.map(category => (
              <button
                key={category}
                id={`cat-btn-${category}`}
                onClick={(e) => {
                  setActiveCategory(category);
                  e.currentTarget.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                    inline: 'center'
                  });
                }}
                className={`
                  px-4 py-2 sm:py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all shrink-0 whitespace-nowrap cursor-pointer flex items-center justify-center border-0 outline-none ring-0 select-none
                  ${activeCategory === category 
                    ? 'bg-white text-zinc-950 shadow-md shadow-white/10 font-black' 
                    : 'bg-zinc-900/80 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'}
                `}
              >
                {category === 'IPTV' ? (
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <span>IPTV</span>
                  </div>
                ) : category === 'Sri Lanka' ? (
                  <div className="flex items-center gap-1.5 font-extrabold">
                    <span>Sri Lanka</span>
                  </div>
                ) : category === 'ZEE5' || category === 'Zee5' ? (
                  <span>ZEE5</span>
                ) : category === 'Nelen' || category === 'NELEN' ? (
                  <span>Nelen</span>
                ) : category === 'FC' || category === 'fc' || category === 'FanCode' ? (
                  <div className="flex items-center gap-1.5">
                    <span>FanCode</span>
                  </div>
                ) : category === 'OTT' || category === 'ott' ? (
                  <div className="flex items-center gap-1.5">
                    <span>OTT</span>
                  </div>
                ) : category === 'SonyLiv X Prime' || category === 'Prime Video' || category === 'PRIME VIDEO' ? (
                  <div className="flex items-center gap-1.5">
                    <span>SonyLiv X Prime</span>
                  </div>
                ) : category === 'TNT Sports' || category === 'TNT SPORTS' ? (
                  <div className="flex items-center gap-1.5 font-bold">
                    <span>TNT Sports</span>
                  </div>
                ) : category === 'Sony Liv' || category === 'Sony Live' ? (
                  <div className="flex items-center gap-1.5 font-bold">
                    <span>Sony LIV</span>
                  </div>
                ) : category === 'Star' || category === 'STAR' ? (
                  <div className="flex items-center gap-1.5 font-bold">
                    <span>Star</span>
                  </div>
                ) : category === 'Sony Sports' || category === 'Sony Sports Liv' || category === 'Sony' ? (
                  <div className="flex items-center gap-1.5 font-bold">
                    <span>Sony Sports</span>
                  </div>
                ) : category === 'Willow Match' ? (
                  <div className="flex items-center gap-1.5">
                    <span>Willow Match</span>
                  </div>
                ) : category === 'Tapmad' ? (
                  <div className="flex items-center gap-1.5">
                    <span>Tapmad</span>
                  </div>
                ) : category === 'FM RADIO' ? (
                  <div className="flex items-center gap-1.5">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="w-3.5 h-3.5"
                    >
                      <line x1="5" y1="9" x2="14" y2="2" />
                      <circle cx="14" cy="2" r="1" fill="currentColor" />
                      <rect x="2" y="9" width="20" height="12" rx="2" />
                      <circle cx="8" cy="15" r="3" />
                      <circle cx="8" cy="15" r="1" fill="currentColor" />
                      <circle cx="16" cy="16" r="2" />
                      <rect x="13" y="11" width="6" height="2" rx="0.5" />
                    </svg>
                    <span>FM RADIO</span>
                  </div>
                ) : (
                  category
                )}
              </button>
            ))}
            </div>
            <button
              type="button"
              onClick={() => scrollCategoryBar(categoryScrollRef, 'right', 260)}
              disabled={!canScrollCatRight}
              aria-label="Scroll categories right"
              title="Scroll right"
              className={`shrink-0 hidden md:flex items-center justify-center w-8 h-7 rounded-xl border border-zinc-800/80 bg-zinc-900/90 text-zinc-200 transition-all select-none ${
                canScrollCatRight
                  ? 'hover:bg-zinc-800 hover:text-white active:scale-95 cursor-pointer shadow-sm'
                  : 'opacity-40 cursor-default'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {activeCategory === 'FM RADIO' && (
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-3 pt-2.5 w-full border-t border-zinc-900/60">
              <div className="relative">
                <button
                  onClick={() => {
                    setFmLanguageDropdownOpen(!fmLanguageDropdownOpen);
                    setSonySportDropdownOpen(false);
                    setSonyStatusDropdownOpen(false);
                    setTamilLocalLanguageDropdownOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 text-zinc-200 flex items-center gap-2 cursor-pointer transition-all duration-200 select-none shadow-md shadow-black/20"
                >
                  <span className="text-zinc-400 text-[10px] font-extrabold uppercase tracking-widest">Language:</span>
                  <span className="text-white text-xs font-extrabold">{selectedFmLanguage}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${fmLanguageDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {fmLanguageDropdownOpen && (
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setFmLanguageDropdownOpen(false)}
                  />
                )}
                <AnimatePresence>
                  {fmLanguageDropdownOpen && (
                    <motion.div
                      key="fm-language-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 mt-2 w-52 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto custom-scrollbar"
                    >
                      {fmLanguages.map(lang => {
                        const count = lang === 'All' 
                          ? allChannels.filter(c => (c.group || '').toLowerCase().includes('fm') || (c.group || '').toLowerCase().includes('radio') || c.group === 'Vaanam').length
                          : allChannels.filter(c => ((c.group || '').toLowerCase().includes('fm') || (c.group || '').toLowerCase().includes('radio') || c.group === 'Vaanam') && getFmLanguage(c).toLowerCase() === lang.toLowerCase()).length;

                        return (
                          <button
                            key={lang}
                            onClick={() => {
                              setSelectedFmLanguage(lang);
                              setFmLanguageDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-between
                              ${selectedFmLanguage === lang 
                                ? 'text-red-500 bg-red-500/10 border-l-2 border-red-500 pl-3' 
                                : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'}`}
                          >
                            <span>{lang}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selectedFmLanguage === lang ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* Tamil Local Language Filter Dropdown */}
          {activeCategory === 'Tamil Local' && (
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-3 pt-2.5 w-full border-t border-zinc-900/60">
              <div className="relative">
                <button
                  onClick={() => {
                    setTamilLocalLanguageDropdownOpen(!tamilLocalLanguageDropdownOpen);
                    setSonySportDropdownOpen(false);
                    setSonyStatusDropdownOpen(false);
                    setFmLanguageDropdownOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 text-zinc-200 flex items-center gap-2 cursor-pointer transition-all duration-200 select-none shadow-md shadow-black/20"
                >
                  <span className="text-zinc-400 text-[10px] font-extrabold uppercase tracking-widest">Language:</span>
                  <span className="text-white text-xs font-extrabold">{selectedTamilLocalLanguage}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${tamilLocalLanguageDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {tamilLocalLanguageDropdownOpen && (
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setTamilLocalLanguageDropdownOpen(false)}
                  />
                )}
                <AnimatePresence>
                  {tamilLocalLanguageDropdownOpen && (
                    <motion.div
                      key="tamil-local-language-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 mt-2 w-52 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto custom-scrollbar"
                    >
                      {['All', 'Tamil', 'Malayalam', 'Kannada'].map(lang => {
                        const count = lang === 'All'
                          ? allChannels.filter(isTamilLocalChannel).length
                          : allChannels.filter(c => isTamilLocalChannel(c) && getTamilLocalLanguage(c).toLowerCase() === lang.toLowerCase()).length;

                        return (
                          <button
                            key={lang}
                            onClick={() => {
                              setSelectedTamilLocalLanguage(lang);
                              setTamilLocalLanguageDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-between
                              ${selectedTamilLocalLanguage === lang 
                                ? 'text-red-500 bg-red-500/10 border-l-2 border-red-500 pl-3' 
                                : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'}`}
                          >
                            <span>{lang}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selectedTamilLocalLanguage === lang ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}



          {/* Willow Match Status Filter Dropdown */}
          {activeCategory === 'Willow Match' && (
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-3 pt-2.5 w-full border-t border-zinc-900/60">
              <div className="relative">
                <button
                  onClick={() => {
                    setWillowMatchStatusDropdownOpen(!willowMatchStatusDropdownOpen);
                    setTapmadStatusDropdownOpen(false);
                    setSonySportDropdownOpen(false);
                    setSonyStatusDropdownOpen(false);
                    setFmLanguageDropdownOpen(false);
                    setTamilLocalLanguageDropdownOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 text-zinc-200 flex items-center gap-2 cursor-pointer transition-all duration-200 select-none shadow-md shadow-black/20"
                >
                  <span className="text-zinc-400 text-[10px] font-extrabold uppercase tracking-widest">Status:</span>
                  <span className="text-white text-xs font-extrabold">{selectedWillowMatchStatus}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${willowMatchStatusDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {willowMatchStatusDropdownOpen && (
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setWillowMatchStatusDropdownOpen(false)}
                  />
                )}
                <AnimatePresence>
                  {willowMatchStatusDropdownOpen && (
                    <motion.div
                      key="willow-match-status-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 mt-2 w-48 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto custom-scrollbar"
                    >
                      {['All', 'Live', 'Upcoming'].map(st => {
                        const count = st === 'All'
                          ? allChannels.filter(isWillowMatchChannel).length
                          : st === 'Live'
                          ? allChannels.filter(c => isWillowMatchChannel(c) && ((c.status || '').toUpperCase() === 'LIVE' || (c.status || '').toUpperCase() === 'STARTED')).length
                          : allChannels.filter(c => isWillowMatchChannel(c) && ((c.status || '').toUpperCase() === 'UPCOMING' || (c.status || '').toUpperCase() === 'NOT_STARTED')).length;

                        return (
                          <button
                            key={st}
                            onClick={() => {
                              setSelectedWillowMatchStatus(st);
                              setWillowMatchStatusDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-between
                              ${selectedWillowMatchStatus === st 
                                ? 'text-red-500 bg-red-500/10 border-l-2 border-red-500 pl-3' 
                                : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'}`}
                          >
                            <span>{st}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selectedWillowMatchStatus === st ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* Tapmad Sub-filter (Status) */}
          {activeCategory === 'Tapmad' && (
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-3 pt-2.5 w-full border-t border-zinc-900/60">
              <div className="relative">
                <button
                  onClick={() => {
                    setTapmadStatusDropdownOpen(!tapmadStatusDropdownOpen);
                    setWillowMatchStatusDropdownOpen(false);
                    setSonySportDropdownOpen(false);
                    setSonyStatusDropdownOpen(false);
                    setFmLanguageDropdownOpen(false);
                    setTamilLocalLanguageDropdownOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 text-zinc-200 flex items-center gap-2 cursor-pointer transition-all duration-200 select-none shadow-md shadow-black/20"
                >
                  <span className="text-zinc-400 text-[10px] font-extrabold uppercase tracking-widest">Status:</span>
                  <span className="text-white text-xs font-extrabold">{selectedTapmadStatus}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${tapmadStatusDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {tapmadStatusDropdownOpen && (
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setTapmadStatusDropdownOpen(false)}
                  />
                )}
                <AnimatePresence>
                  {tapmadStatusDropdownOpen && (
                    <motion.div
                      key="tapmad-status-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 mt-2 w-48 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto custom-scrollbar"
                    >
                      {['All', 'Live', 'Upcoming'].map(st => {
                        const count = st === 'All'
                          ? allChannels.filter(isTapmadChannel).length
                          : st === 'Live'
                          ? allChannels.filter(c => isTapmadChannel(c) && ((c.status || '').toUpperCase() === 'LIVE' || (c.status || '').toUpperCase() === 'STARTED')).length
                          : allChannels.filter(c => isTapmadChannel(c) && ((c.status || '').toUpperCase() === 'UPCOMING' || (c.status || '').toUpperCase() === 'NOT_STARTED')).length;

                        return (
                          <button
                            key={st}
                            onClick={() => {
                              setSelectedTapmadStatus(st);
                              setTapmadStatusDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-between
                              ${selectedTapmadStatus === st 
                                ? 'text-red-500 bg-red-500/10 border-l-2 border-red-500 pl-3' 
                                : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'}`}
                          >
                            <span>{st}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selectedTapmadStatus === st ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* SonyLiv X Prime Sub-filter (Status) */}
          {(activeCategory === 'SonyLiv X Prime' || activeCategory.toUpperCase() === 'SONYLIV X PRIME' || activeCategory.toUpperCase() === 'PRIME VIDEO') && (
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-3 pt-2.5 w-full border-t border-zinc-900/60">
              <div className="relative">
                <button
                  onClick={() => {
                    setPrimeStatusDropdownOpen(!primeStatusDropdownOpen);
                    setTapmadStatusDropdownOpen(false);
                    setWillowMatchStatusDropdownOpen(false);
                    setSonySportDropdownOpen(false);
                    setSonyStatusDropdownOpen(false);
                    setFmLanguageDropdownOpen(false);
                    setTamilLocalLanguageDropdownOpen(false);
                    setOttPlatformDropdownOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 text-zinc-200 flex items-center gap-2 cursor-pointer transition-all duration-200 select-none shadow-md shadow-black/20"
                >
                  <span className="text-zinc-400 text-[10px] font-extrabold uppercase tracking-widest">Status:</span>
                  <span className="text-white text-xs font-extrabold">{selectedPrimeStatus}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${primeStatusDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {primeStatusDropdownOpen && (
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setPrimeStatusDropdownOpen(false)}
                  />
                )}
                <AnimatePresence>
                  {primeStatusDropdownOpen && (
                    <motion.div
                      key="prime-status-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 mt-2 w-48 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto custom-scrollbar"
                    >
                      {['All', 'Live', 'Upcoming'].map(st => {
                        const count = st === 'All'
                          ? allChannels.filter(isPrimeVideoChannel).length
                          : st === 'Live'
                          ? allChannels.filter(c => isPrimeVideoChannel(c) && ((c.status || '').toUpperCase() === 'LIVE' || (c.status || '').toUpperCase() === 'STARTED')).length
                          : allChannels.filter(c => isPrimeVideoChannel(c) && ((c.status || '').toUpperCase() === 'UPCOMING' || (c.status || '').toUpperCase() === 'NOT_STARTED')).length;

                        return (
                          <button
                            key={st}
                            onClick={() => {
                              setSelectedPrimeStatus(st);
                              setPrimeStatusDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-between
                              ${selectedPrimeStatus === st 
                                ? 'text-red-500 bg-red-500/10 border-l-2 border-red-500 pl-3' 
                                : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'}`}
                          >
                            <span>{st}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selectedPrimeStatus === st ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* FanCode (FC) Sub-filter (Status) */}
          {(activeCategory === 'FC' || activeCategory === 'fc' || activeCategory.toUpperCase() === 'FC' || activeCategory.toUpperCase() === 'FANCODE') && (
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-3 pt-2.5 w-full border-t border-zinc-900/60">
              <div className="relative">
                <button
                  onClick={() => {
                    setFancodeStatusDropdownOpen(!fancodeStatusDropdownOpen);
                    setPrimeStatusDropdownOpen(false);
                    setTapmadStatusDropdownOpen(false);
                    setWillowMatchStatusDropdownOpen(false);
                    setSonySportDropdownOpen(false);
                    setSonyStatusDropdownOpen(false);
                    setFmLanguageDropdownOpen(false);
                    setTamilLocalLanguageDropdownOpen(false);
                    setOttPlatformDropdownOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 text-zinc-200 flex items-center gap-2 cursor-pointer transition-all duration-200 select-none shadow-md shadow-black/20"
                >
                  <span className="text-zinc-400 text-[10px] font-extrabold uppercase tracking-widest">Status:</span>
                  <span className="text-white text-xs font-extrabold">{selectedFancodeStatus}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${fancodeStatusDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {fancodeStatusDropdownOpen && (
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setFancodeStatusDropdownOpen(false)}
                  />
                )}
                <AnimatePresence>
                  {fancodeStatusDropdownOpen && (
                    <motion.div
                      key="fancode-status-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 mt-2 w-48 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto custom-scrollbar"
                    >
                      {['All', 'Live', 'Upcoming'].map(st => {
                        const count = st === 'All'
                          ? allChannels.filter(isFancodeChannel).length
                          : st === 'Live'
                          ? allChannels.filter(c => isFancodeChannel(c) && ((c.status || '').toUpperCase() === 'LIVE' || (c.status || '').toUpperCase() === 'STARTED')).length
                          : allChannels.filter(c => isFancodeChannel(c) && ((c.status || '').toUpperCase() === 'UPCOMING' || (c.status || '').toUpperCase() === 'NOT_STARTED')).length;

                        return (
                          <button
                            key={st}
                            onClick={() => {
                              setSelectedFancodeStatus(st);
                              setFancodeStatusDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-between
                              ${selectedFancodeStatus === st 
                                ? 'text-red-500 bg-red-500/10 border-l-2 border-red-500 pl-3' 
                                : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'}`}
                          >
                            <span>{st}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selectedFancodeStatus === st ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* OTT Platform Sub-Filter Dropdown */}
          {activeCategory === 'OTT' && (
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-3 pt-2.5 w-full border-t border-zinc-900/60">
              <div className="relative">
                <button
                  onClick={() => {
                    setOttPlatformDropdownOpen(!ottPlatformDropdownOpen);
                    setFmLanguageDropdownOpen(false);
                    setTamilLocalLanguageDropdownOpen(false);
                    setSonySportDropdownOpen(false);
                    setSonyStatusDropdownOpen(false);
                    setWillowMatchStatusDropdownOpen(false);
                    setTapmadStatusDropdownOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 text-zinc-200 flex items-center gap-2 cursor-pointer transition-all duration-200 select-none shadow-md shadow-black/20"
                >
                  <span className="text-zinc-400 text-[10px] font-extrabold uppercase tracking-widest">Platform:</span>
                  <span className="text-white text-xs font-extrabold">{selectedOttPlatform}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${ottPlatformDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {ottPlatformDropdownOpen && (
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setOttPlatformDropdownOpen(false)}
                  />
                )}
                <AnimatePresence>
                  {ottPlatformDropdownOpen && (
                    <motion.div
                      key="ott-platform-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 mt-2 w-56 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto custom-scrollbar"
                    >
                      {ottPlatforms.map(platform => {
                        const count = platform === 'All'
                          ? allChannels.filter(c => isOttChannel(c) || getCanonicalCategory(c) === 'OTT').length
                          : allChannels.filter(c => (isOttChannel(c) || getCanonicalCategory(c) === 'OTT') && ((c.event_category || '').toLowerCase() === platform.toLowerCase() || (c.group || '').toLowerCase() === platform.toLowerCase())).length;

                        return (
                          <button
                            key={platform}
                            onClick={() => {
                              setSelectedOttPlatform(platform);
                              setOttPlatformDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-between
                              ${selectedOttPlatform === platform 
                                ? 'text-red-500 bg-red-500/10 border-l-2 border-red-500 pl-3' 
                                : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'}`}
                          >
                            <span>{platform}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selectedOttPlatform === platform ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* Sony Liv Sport Sub-Filter Dropdown */}
          {(activeCategory === 'Sony Liv' || activeCategory === 'Sony Live') && sonyCategories.length > 2 && (
            <div className="max-w-[1600px] mx-auto flex flex-wrap items-center gap-3 pt-2.5 w-full border-t border-zinc-900/60">
              <div className="relative">
                <button
                  onClick={() => {
                    setSonySportDropdownOpen(!sonySportDropdownOpen);
                    setFmLanguageDropdownOpen(false);
                    setTamilLocalLanguageDropdownOpen(false);
                    setWillowMatchStatusDropdownOpen(false);
                    setTapmadStatusDropdownOpen(false);
                    setOttPlatformDropdownOpen(false);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-zinc-900/90 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 text-zinc-200 flex items-center gap-2 cursor-pointer transition-all duration-200 select-none shadow-md shadow-black/20"
                >
                  <span className="text-zinc-400 text-[10px] font-extrabold uppercase tracking-widest">Category:</span>
                  <span className="text-white text-xs font-extrabold">{selectedSonyCategory}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${sonySportDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                {sonySportDropdownOpen && (
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setSonySportDropdownOpen(false)}
                  />
                )}
                <AnimatePresence>
                  {sonySportDropdownOpen && (
                    <motion.div
                      key="sony-sport-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.96 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 mt-2 w-52 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1.5 z-50 max-h-64 overflow-y-auto custom-scrollbar"
                    >
                      {sonyCategories.map(cat => {
                        const isSlivLive = (c: Channel) => {
                          const isSliv = isSonyLivChannel(c) || getCanonicalCategory(c) === 'Sony Liv';
                          if (!isSliv) return false;
                          const statusUpper = (c.status || 'LIVE').toUpperCase();
                          const isNotUpcoming = !c.name?.toLowerCase().startsWith('upcoming') && c.stream_url !== 'upcoming-match';
                          const isNotLinearTv = !c.id?.startsWith('sony-') || c.id.startsWith('sonyliv-event-') || c.id.startsWith('sliv-');
                          return statusUpper === 'LIVE' && isNotUpcoming && isNotLinearTv;
                        };
                        const count = cat === 'All'
                          ? allChannels.filter(isSlivLive).length
                          : allChannels.filter(c => isSlivLive(c) && (c.event_category || 'Other').toLowerCase() === cat.toLowerCase()).length;

                        return (
                          <button
                            key={cat}
                            onClick={() => {
                              setSelectedSonyCategory(cat);
                              setSonySportDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-between
                              ${selectedSonyCategory === cat 
                                ? 'text-red-500 bg-red-500/10 border-l-2 border-red-500 pl-3' 
                                : 'text-zinc-300 hover:text-white hover:bg-zinc-800/60'}`}
                          >
                            <span>{cat}</span>
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-bold ${selectedSonyCategory === cat ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-400'}`}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
        </div>

      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden w-full relative">
          {(loading && !allChannels.length) || (resolvingDeepLink && !selectedChannel) ? (
             <div 
               key="loading"
               className="flex-1 flex flex-col items-center justify-center p-8 text-zinc-500"
             >
               <Loader2 className="w-12 h-12 animate-spin text-red-500 mb-4" />
               <p className="font-bold uppercase tracking-widest text-xs">
                 {resolvingDeepLink ? 'Opening Channel...' : 'Syncing Channels...'}
               </p>
             </div>
          ) : (
            /* HOME PAGE: Grid View */
            <div 
              key="home"
              ref={gridScrollRef}
              onScroll={handleScroll}
              className="flex-1 min-h-0 overflow-y-auto p-2.5 pb-24 sm:p-4 sm:pb-24 md:p-6 custom-scrollbar grid-scroll-optimized"
            >
              <div className="max-w-[1600px] mx-auto space-y-4 sm:space-y-6">
                {/* Main Grid */}
                {filteredChannels.length > 0 ? (
                  <>
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8 gap-2 sm:gap-3 md:gap-3.5 items-stretch">
                      {displayedChannels.map((channel, index) => (
                        <ChannelCard
                          key={channel.id}
                          channel={channel}
                          isActive={false}
                          priority={index < 24}
                          onClick={handleChannelClick}
                        />
                      ))}
                    </div>
                    {/* Infinite Scroll Sentinel */}
                    <div ref={sentinelRef} className="h-10 w-full opacity-0 pointer-events-none" />
                  </>
                ) : activeCategory === 'IPTV' && isIptvLoading ? (
                  <div className="flex flex-col items-center justify-center py-28 text-red-400">
                    <Loader2 className="w-10 h-10 mb-4 animate-spin text-red-500" />
                    <p className="text-white font-extrabold uppercase tracking-widest text-sm">Loading IPTV Channels...</p>
                    <p className="text-zinc-500 text-xs mt-1">Fetching live IPTV playlist</p>
                  </div>
                ) : activeCategory === 'Sri Lanka' && isSriLankaLoading ? (
                  <div className="flex flex-col items-center justify-center py-28 text-amber-400">
                    <Loader2 className="w-10 h-10 mb-4 animate-spin text-amber-500" />
                    <p className="text-white font-extrabold uppercase tracking-widest text-sm">Loading Sri Lanka Channels...</p>
                    <p className="text-zinc-500 text-xs mt-1">Fetching live Sri Lanka playlist</p>
                  </div>
                ) : activeCategory === 'Nelen' && isNelenLoading ? (
                  <div className="flex flex-col items-center justify-center py-28 text-emerald-400">
                    <Loader2 className="w-10 h-10 mb-4 animate-spin text-emerald-500" />
                    <p className="text-white font-extrabold uppercase tracking-widest text-sm">Loading Nelen Channels...</p>
                    <p className="text-zinc-500 text-xs mt-1">Fetching live Nelen playlist</p>
                  </div>
                ) : activeCategory === 'Kids & Cartoons' && isKidsCartoonsLoading ? (
                  <div className="flex flex-col items-center justify-center py-28 text-pink-400">
                    <Loader2 className="w-10 h-10 mb-4 animate-spin text-pink-500" />
                    <p className="text-white font-extrabold uppercase tracking-widest text-sm">Loading Kids & Cartoons...</p>
                    <p className="text-zinc-500 text-xs mt-1">Fetching live Kids & Cartoons playlist</p>
                  </div>
                ) : (activeCategory === 'Sony Sports' || activeCategory === 'Sony') && isSonySportsLoading ? (
                  <div className="flex flex-col items-center justify-center py-28 text-red-400">
                    <Loader2 className="w-10 h-10 mb-4 animate-spin text-red-500" />
                    <p className="text-white font-extrabold uppercase tracking-widest text-sm">Loading Sony Sports Channels...</p>
                    <p className="text-zinc-500 text-xs mt-1">Fetching live Sony Sports links</p>
                  </div>
                ) : activeCategory.toLowerCase() === 'star' && isStarLoading ? (
                  <div className="flex flex-col items-center justify-center py-28 text-amber-400">
                    <Loader2 className="w-10 h-10 mb-4 animate-spin text-amber-500" />
                    <p className="text-white font-extrabold uppercase tracking-widest text-sm">Loading Star Channels...</p>
                    <p className="text-zinc-500 text-xs mt-1">Fetching live Star channels</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-32 text-zinc-600">
                    <Search className="w-16 h-16 mb-4 opacity-10" />
                    <p className="text-zinc-500 font-bold uppercase tracking-widest">No channels found</p>
                  </div>
                )}
              </div>
            </div>
          )}
      </main>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Developer Tools Detection Warning Toast */}
      <AnimatePresence>
        {!selectedChannel && showDevtoolsWarning && !isTvUser && (
          <motion.div
            key="devtools-warning-toast"
            initial={{ opacity: 0, y: 50, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.92 }}
            transition={{ type: "spring", stiffness: 350, damping: 25 }}
            className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[99999] w-full max-w-sm sm:max-w-md px-4"
          >
            <div className="bg-zinc-950/95 border border-red-500/55 rounded-2xl p-4 shadow-[0_10px_30px_rgba(239,68,68,0.2)] flex items-start gap-3.5 select-none backdrop-blur-lg">
              <div className="p-2 sm:p-2.5 bg-red-500/10 text-red-500 rounded-xl shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5 animate-pulse" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-xs sm:text-sm font-black text-red-500 uppercase tracking-widest">
                  Action Restricted
                </h3>
                <p className="text-[11px] sm:text-xs text-zinc-400 mt-1 leading-relaxed">
                  Right-click page analysis, View Source shortcuts, and developer utility keys are locked out to shield media streams.
                </p>
              </div>
              <button 
                onClick={() => setShowDevtoolsWarning(false)}
                className="text-zinc-500 hover:text-zinc-300 p-1 rounded-full hover:bg-zinc-900 cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>



      {/* Match Details Modal */}
      <AnimatePresence>
        {selectedMatchDetails && (
          <div key="match-details-modal" className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="bg-zinc-950 border border-zinc-800/80 rounded-2xl w-full max-w-md p-6 relative overflow-hidden shadow-2xl shadow-red-500/5 text-left select-text"
            >
              {/* Top ambient glow */}
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-24 bg-gradient-to-b from-red-600/10 to-transparent blur-2xl pointer-events-none" />

              {/* Close Button */}
              <button
                onClick={() => setSelectedMatchDetails(null)}
                className="absolute top-4 right-4 text-zinc-400 hover:text-white p-1 rounded-full bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800/50 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Event category badge */}
              <div className="flex items-center gap-2 mb-4">
                <span className="px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-widest bg-red-950/80 text-red-400 border border-red-900/30">
                  {selectedMatchDetails.event_category || 'Live Event'}
                </span>
                
                {selectedMatchDetails.status && (
                  <span className={`
                    px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-widest border
                    ${selectedMatchDetails.status.toUpperCase() === 'LIVE' ? 'bg-red-600/10 text-red-500 border-red-500/20' :
                      selectedMatchDetails.status.toUpperCase() === 'UPCOMING' ? 'bg-amber-500/10 text-amber-500 border-amber-500/20' :
                      'bg-zinc-850 text-zinc-400 border-zinc-800'}
                  `}>
                    {selectedMatchDetails.status}
                  </span>
                )}
              </div>

              {/* Title / Match name */}
              <div className="space-y-4 mb-6">
                <div>
                  <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Event Title</p>
                  <h2 className="text-lg font-black text-white uppercase tracking-tight mt-1 leading-snug">
                    {selectedMatchDetails.name.replace(/^🔴\s*\[LIVE\]\s*/i, '').replace(/^⏸️\s*\[PAUSED\]\s*/i, '').replace(/^\[.*?\]\s*/i, '')}
                  </h2>
                </div>
              </div>

              {/* Information Grid */}
              <div className="space-y-3 bg-zinc-900/40 border border-zinc-800/40 rounded-xl p-4 mb-6">
                {selectedMatchDetails.startTime && (
                  <div className="flex items-center gap-3 text-zinc-300">
                    <Calendar className="w-4 h-4 text-zinc-500 shrink-0" />
                    <div>
                      <p className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Schedule Date</p>
                      <p className="text-xs font-semibold text-zinc-200 mt-0.5">{selectedMatchDetails.startTime.split(' ')[1] || selectedMatchDetails.startTime}</p>
                    </div>
                  </div>
                )}

                {selectedMatchDetails.startTime && (
                  <div className="flex items-center gap-3 text-zinc-300">
                    <Clock className="w-4 h-4 text-zinc-500 shrink-0" />
                    <div>
                      <p className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Start Time (UTC/IST)</p>
                      <p className="text-xs font-semibold text-zinc-200 mt-0.5">{selectedMatchDetails.startTime.split(' ')[0] || 'TBD'}</p>
                    </div>
                  </div>
                )}

                {/* Secure Stream Status */}
                <div className="flex items-center gap-3 text-zinc-300">
                  <Lock className="w-4 h-4 text-zinc-500 shrink-0" />
                  <div>
                    <p className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Stream Security</p>
                    <p className="text-xs font-semibold text-zinc-200 mt-0.5">
                      {isTntChannel(selectedMatchDetails)
                        ? 'Encrypted Stream Link (DRM ClearKey Protected)'
                        : isFancodeChannel(selectedMatchDetails) || isSonyLivChannel(selectedMatchDetails)
                        ? 'Ultra-Short Encrypted Link (Token Protected)'
                        : isTapmadChannel(selectedMatchDetails)
                        ? 'Encrypted Stream Link (Token Protected)'
                        : selectedMatchDetails.key || selectedMatchDetails.keyId ? 'Widevine / ClearKey DRM Protected' : 'HLS Standard Stream'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Stream URL copy utility */}
              {isTntChannel(selectedMatchDetails) ? (
                <div className="space-y-3 mb-6">
                  {/* Short Encrypted Link */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-emerald-400" />
                        Short Encrypted Link (play?id=...)
                      </label>
                      <span className="text-[8.5px] font-mono text-emerald-400 font-semibold bg-emerald-950/60 border border-emerald-800/40 px-1.5 py-0.5 rounded">
                        Encrypted
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800/80 rounded-xl p-2">
                      <span className="text-[10px] font-mono text-emerald-300 truncate flex-1 pl-1 select-all font-medium">
                        {getTntEncryptedPlayUrl(selectedMatchDetails, window.location.origin)}
                      </span>
                      <button
                        onClick={() => {
                          const link = getTntEncryptedPlayUrl(selectedMatchDetails, window.location.origin);
                          void copyTextSafely(link);
                          setCopiedMatchLink(true);
                          setTimeout(() => setCopiedMatchLink(false), 2000);
                        }}
                        className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white border border-zinc-800 transition-all cursor-pointer shrink-0"
                        title="Copy Short Encrypted Link"
                      >
                        {copiedMatchLink ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Short Channel Link */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                        <Play className="w-3 h-3 text-red-400" />
                        Short Channel Link (play?tnt=...)
                      </label>
                      <span className="text-[8.5px] font-mono text-zinc-400 bg-zinc-800/60 border border-zinc-700/40 px-1.5 py-0.5 rounded">
                        Clean URL
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800/80 rounded-xl p-2">
                      <span className="text-[10px] font-mono text-zinc-300 truncate flex-1 pl-1 select-all font-medium">
                        {getTntShortLink(selectedMatchDetails, window.location.origin)}
                      </span>
                      <button
                        onClick={() => {
                          const link = getTntShortLink(selectedMatchDetails, window.location.origin);
                          void copyTextSafely(link);
                          setCopiedDirectLink(true);
                          setTimeout(() => setCopiedDirectLink(false), 2000);
                        }}
                        className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white border border-zinc-800 transition-all cursor-pointer shrink-0"
                        title="Copy Short Channel Link"
                      >
                        {copiedDirectLink ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              ) : isFancodeChannel(selectedMatchDetails) ? (
                <div className="space-y-3 mb-6">
                  {/* Short Encrypted Link */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-emerald-400" />
                        Short Encrypted Link (play?id=...)
                      </label>
                      <span className="text-[8.5px] font-mono text-emerald-400 font-semibold bg-emerald-950/60 border border-emerald-800/40 px-1.5 py-0.5 rounded">
                        Encrypted Short URL
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800/80 rounded-xl p-2">
                      <span className="text-[10px] font-mono text-emerald-300 truncate flex-1 pl-1 select-all font-medium">
                        {getFancodeEncryptedPlayUrl(selectedMatchDetails, window.location.origin)}
                      </span>
                      <button
                        onClick={() => {
                          const link = getFancodeEncryptedPlayUrl(selectedMatchDetails, window.location.origin);
                          void copyTextSafely(link);
                          setCopiedMatchLink(true);
                          setTimeout(() => setCopiedMatchLink(false), 2000);
                        }}
                        className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white border border-zinc-800 transition-all cursor-pointer shrink-0"
                        title="Copy Short Encrypted Link"
                      >
                        {copiedMatchLink ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Short Match Link */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                        <Play className="w-3 h-3 text-red-400" />
                        Short Match Link (play?fc=...)
                      </label>
                      <span className="text-[8.5px] font-mono text-zinc-400 bg-zinc-800/60 border border-zinc-700/40 px-1.5 py-0.5 rounded">
                        Clean URL
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800/80 rounded-xl p-2">
                      <span className="text-[10px] font-mono text-zinc-300 truncate flex-1 pl-1 select-all font-medium">
                        {getFancodeShortLink(selectedMatchDetails, window.location.origin)}
                      </span>
                      <button
                        onClick={() => {
                          const link = getFancodeShortLink(selectedMatchDetails, window.location.origin);
                          void copyTextSafely(link);
                          setCopiedDirectLink(true);
                          setTimeout(() => setCopiedDirectLink(false), 2000);
                        }}
                        className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white border border-zinc-800 transition-all cursor-pointer shrink-0"
                        title="Copy Short Match Link"
                      >
                        {copiedDirectLink ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              ) : isSonyLivChannel(selectedMatchDetails) ? (
                <div className="space-y-3 mb-6">
                  {/* Short Encrypted Link */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-emerald-400" />
                        Short Encrypted Link (play?id=...)
                      </label>
                      <span className="text-[8.5px] font-mono text-emerald-400 font-semibold bg-emerald-950/60 border border-emerald-800/40 px-1.5 py-0.5 rounded">
                        Encrypted Short URL
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800/80 rounded-xl p-2">
                      <span className="text-[10px] font-mono text-emerald-300 truncate flex-1 pl-1 select-all font-medium">
                        {getSonyLivEncryptedPlayUrl(selectedMatchDetails, window.location.origin)}
                      </span>
                      <button
                        onClick={() => {
                          const link = getSonyLivEncryptedPlayUrl(selectedMatchDetails, window.location.origin);
                          void copyTextSafely(link);
                          setCopiedMatchLink(true);
                          setTimeout(() => setCopiedMatchLink(false), 2000);
                        }}
                        className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white border border-zinc-800 transition-all cursor-pointer shrink-0"
                        title="Copy Short Encrypted Link"
                      >
                        {copiedMatchLink ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Short Match Link */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                        <Play className="w-3 h-3 text-red-400" />
                        Short Match Link (play?sliv=...)
                      </label>
                      <span className="text-[8.5px] font-mono text-zinc-400 bg-zinc-800/60 border border-zinc-700/40 px-1.5 py-0.5 rounded">
                        Clean URL
                      </span>
                    </div>
                    <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800/80 rounded-xl p-2">
                      <span className="text-[10px] font-mono text-zinc-300 truncate flex-1 pl-1 select-all font-medium">
                        {getSonyLivShortLink(selectedMatchDetails, window.location.origin)}
                      </span>
                      <button
                        onClick={() => {
                          const link = getSonyLivShortLink(selectedMatchDetails, window.location.origin);
                          void copyTextSafely(link);
                          setCopiedDirectLink(true);
                          setTimeout(() => setCopiedDirectLink(false), 2000);
                        }}
                        className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white border border-zinc-800 transition-all cursor-pointer shrink-0"
                        title="Copy Short Match Link"
                      >
                        {copiedDirectLink ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 mb-6">
                  <label className="block text-[9px] font-bold text-zinc-500 uppercase tracking-widest">
                    {isTapmadChannel(selectedMatchDetails)
                      ? 'Encrypted Stream Link (play?id=...)'
                      : isFancodeChannel(selectedMatchDetails) || isSonyLivChannel(selectedMatchDetails)
                      ? 'Proxied Stream Link (.m3u8)'
                      : isSonyChannel(selectedMatchDetails)
                        ? 'Direct Stream Link (.m3u8)'
                        : 'Direct Stream Link (m3u8/mpd)'}
                  </label>
                  <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800/80 rounded-xl p-2">
                    <span className="text-[10px] font-mono text-zinc-400 truncate flex-1 pl-1 select-all">
                      {isTapmadChannel(selectedMatchDetails)
                        ? `${window.location.origin}/play?id=${encodeURIComponent(encryptStreamPath(selectedMatchDetails.stream_url || selectedMatchDetails.url || '', selectedMatchDetails.id, {
                            name: selectedMatchDetails.name,
                            matchId: selectedMatchDetails.match_id || (selectedMatchDetails as any).matchId,
                            group: selectedMatchDetails.group,
                            category: selectedMatchDetails.category,
                            key: selectedMatchDetails.key,
                            keyId: selectedMatchDetails.keyId || (selectedMatchDetails as any).key_id,
                            licenseKey: selectedMatchDetails.licenseKey,
                            userAgent: selectedMatchDetails.userAgent || '',
                            source: 'tapmad',
                            logo: selectedMatchDetails.logo
                          }))}`
                        : isFancodeChannel(selectedMatchDetails)
                        ? processFancodeUrl(selectedMatchDetails.url || selectedMatchDetails.stream_url)
                        : (selectedMatchDetails.url || selectedMatchDetails.stream_url)}
                    </span>
                    <button
                      onClick={() => {
                        const linkToCopy = isTapmadChannel(selectedMatchDetails)
                          ? `${window.location.origin}/play?id=${encodeURIComponent(encryptStreamPath(selectedMatchDetails.stream_url || selectedMatchDetails.url || '', selectedMatchDetails.id, {
                              name: selectedMatchDetails.name,
                              matchId: selectedMatchDetails.match_id || (selectedMatchDetails as any).matchId,
                              group: selectedMatchDetails.group,
                              category: selectedMatchDetails.category,
                              key: selectedMatchDetails.key,
                              keyId: selectedMatchDetails.keyId || (selectedMatchDetails as any).key_id,
                              licenseKey: selectedMatchDetails.licenseKey,
                              userAgent: selectedMatchDetails.userAgent || '',
                              source: 'tapmad',
                              logo: selectedMatchDetails.logo
                            }))}`
                          : isFancodeChannel(selectedMatchDetails)
                          ? processFancodeUrl(selectedMatchDetails.url || selectedMatchDetails.stream_url)
                          : (selectedMatchDetails.url || selectedMatchDetails.stream_url);
                        if (linkToCopy) {
                          void copyTextSafely(linkToCopy);
                          setCopiedMatchLink(true);
                          setTimeout(() => setCopiedMatchLink(false), 2000);
                        }
                      }}
                      className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white border border-zinc-800 transition-all cursor-pointer"
                      title="Copy Link"
                    >
                      {copiedMatchLink ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              )}

              {/* Actions Footer */}
              <div className="flex items-center gap-3 pt-4 border-t border-zinc-900">
                <button
                  onClick={() => setSelectedMatchDetails(null)}
                  className="flex-1 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider text-zinc-400 hover:text-white bg-transparent hover:bg-zinc-900 border border-zinc-800 transition-all text-center cursor-pointer"
                >
                  Close
                </button>
                
                <button
                  onClick={() => {
                    handleChannelClick(selectedMatchDetails);
                    setSelectedMatchDetails(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest text-zinc-950 bg-red-500 hover:bg-red-600 transition-all text-center flex items-center justify-center gap-1.5 shadow-lg shadow-red-500/10 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Watch Stream</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Side Drawer (Hamburger Menu) */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            key="mobile-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.5 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 md:hidden cursor-pointer"
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            key="mobile-drawer-container"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 24, stiffness: 220 }}
              className="fixed top-0 left-0 bottom-0 w-[290px] bg-zinc-950 border-r border-zinc-800/80 z-[60] flex flex-col md:hidden shadow-2xl overflow-hidden"
            >
              {/* Drawer Header with Hamburger Button and Title */}
              <div className="p-4 border-b border-zinc-900 flex items-center gap-3 bg-zinc-950">
                {/* Active Three Bar button in identical header position for quick toggling closed */}
                <button
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="p-2 bg-zinc-900 hover:bg-zinc-850 text-white rounded-xl border border-zinc-800 transition-all cursor-pointer active:scale-95 flex items-center justify-center shrink-0 w-10 h-10"
                  title="Close Menu"
                >
                  <div className="relative w-5 h-5 flex flex-col justify-between py-[3px] items-center text-white">
                    <motion.span
                      animate={{ rotate: 45, y: 6 }}
                      transition={{ type: "spring", stiffness: 260, damping: 20 }}
                      className="w-5 h-0.5 bg-current rounded-full origin-center"
                    />
                    <motion.span
                      animate={{ opacity: 0, scale: 0.6 }}
                      transition={{ duration: 0.15 }}
                      className="w-5 h-0.5 bg-current rounded-full"
                    />
                    <motion.span
                      animate={{ rotate: -45, y: -6 }}
                      transition={{ type: "spring", stiffness: 260, damping: 20 }}
                      className="w-5 h-0.5 bg-current rounded-full origin-center"
                    />
                  </div>
                </button>

                <div className="flex items-center gap-2 cursor-pointer" onClick={() => { handleBackToHome(); setIsMobileMenuOpen(false); }}>
                  <h1 className="text-xl font-black font-display tracking-tight">
                    <span className="text-white">STREAM</span>
                    <span className="text-red-500">LIVE</span>
                  </h1>
                </div>
              </div>

              {/* Drawer Body Scrollable Content */}
              <div className="flex-1 overflow-y-auto p-4 space-y-6 custom-scrollbar">
                {/* Quick Settings & Tools */}
                <div className="space-y-2.5">
                  <div className="px-3 text-[10px] font-extrabold uppercase tracking-widest text-zinc-500">
                    Controls
                  </div>
                  <div className="space-y-1.5">
                    <button
                      onClick={() => {
                        handleRefresh();
                        setIsMobileMenuOpen(false);
                      }}
                      disabled={refreshing || loading}
                      className="w-full flex items-center gap-3 px-4 py-3 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition-all duration-200"
                    >
                      <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-red-500' : ''}`} />
                      <span>Refresh Playlist</span>
                    </button>

                    <button
                      onClick={() => {
                        handleShare();
                        setIsMobileMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition-all duration-200"
                    >
                      <Share2 className="w-4 h-4 text-[#0088cc]" />
                      <span>Share App URL</span>
                    </button>


                  </div>
                </div>

                {/* External Links & Support */}
                <div className="space-y-2.5">
                  <div className="px-3 text-[10px] font-extrabold uppercase tracking-widest text-zinc-500">
                    Links & Support
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href="https://stream4movie.netlify.app/"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-center gap-1.5 py-3 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition-all shadow-lg shadow-red-600/15"
                    >
                      <Film className="w-4 h-4" />
                      <span>Movies</span>
                    </a>
                    <a
                      href="https://t.me/STREAM4LIV"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-center gap-1.5 py-3 bg-[#0088cc] hover:bg-[#0077b3] text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition-all shadow-lg shadow-[#0088cc]/10"
                    >
                      <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 0 0-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.37.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .38z"/>
                      </svg>
                      <span>Telegram</span>
                    </a>
                  </div>
                </div>

                {/* Navigation Categories */}
                <div className="space-y-2">
                  <div className="px-3 text-[10px] font-extrabold uppercase tracking-widest text-zinc-500">
                    Categories
                  </div>
                  <div className="grid grid-cols-1 gap-1">
                    {categories.map((category) => (
                      <button
                        key={category}
                        onClick={() => {
                          if (isSportsPage) {
                            handleExitSportsPage();
                          }
                          setActiveCategory(category);
                          setIsMobileMenuOpen(false);
                          
                          // Scroll to category in main view
                          setTimeout(() => {
                            const btn = document.getElementById(`cat-btn-${category}`);
                            if (btn) {
                              btn.scrollIntoView({
                                behavior: 'smooth',
                                block: 'nearest',
                                inline: 'center'
                              });
                            }
                          }, 100);
                        }}
                        className={`w-full px-4 py-3 rounded-xl text-xs font-bold uppercase tracking-wider text-left transition-all border-0 outline-none ring-0 flex items-center justify-between cursor-pointer
                          ${activeCategory === category
                            ? 'bg-red-600/20 text-red-400 font-extrabold shadow-sm'
                            : 'bg-zinc-900/40 text-zinc-400 hover:bg-zinc-850 hover:text-white'
                          }
                        `}
                      >
                        <span className="truncate flex items-center gap-2">
                          {category === 'FM RADIO' ? (
                            <div className="flex items-center gap-1.5 font-black">
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="w-4 h-4 text-red-500 shrink-0"
                              >
                                <line x1="5" y1="9" x2="14" y2="2" />
                                <circle cx="14" cy="2" r="1" fill="currentColor" />
                                <rect x="2" y="9" width="20" height="12" rx="2" />
                                <circle cx="8" cy="15" r="3" />
                                <circle cx="8" cy="15" r="1" fill="currentColor" />
                                <circle cx="16" cy="16" r="2" />
                                <rect x="13" y="11" width="6" height="2" rx="0.5" />
                              </svg>
                              <span>FM RADIO</span>
                            </div>
                          ) : category === 'Sony Liv' || category === 'Sony Live' ? (
                            <span>Sony LIV</span>
                          ) : category === 'Star' || category === 'STAR' ? (
                            <span>Star</span>
                          ) : category === 'Sony Sports' || category === 'Sony Sports Liv' || category === 'Sony' ? (
                            <span>Sony Sports</span>
                          ) : category === 'FC' || category === 'fc' || category === 'FanCode' ? (
                            <span>FanCode</span>
                          ) : category === 'IPTV' ? (
                            <span>IPTV</span>
                          ) : category === 'Sri Lanka' ? (
                            <span>Sri Lanka</span>
                          ) : category === 'Nelen' || category === 'NELEN' ? (
                            <span>Nelen</span>
                          ) : (
                            <span>{category}</span>
                          )}
                        </span>
                        {activeCategory === category && (
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!selectedChannel && showSplash && (
          <motion.div
            key="splash"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.6, ease: "easeInOut" } }}
            className="fixed inset-0 z-[999999] bg-zinc-950 flex flex-col items-center justify-center select-none"
          >
            <div className="flex flex-col items-center relative">
              {/* Glowing Ambient effect behind logo */}
              <div className="absolute w-72 h-72 rounded-full bg-red-600/10 blur-[100px] pointer-events-none" />
              
              <motion.h1 
                initial={{ scale: 0.92, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.6, ease: "easeOut" }}
                className="text-4xl sm:text-6xl font-black tracking-tight font-display text-center relative z-10"
              >
                <span className="text-white">STREAM</span>
                <span className="text-red-500">LIVE</span>
              </motion.h1>
              
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.3, duration: 0.4 }}
                className="flex flex-col items-center mt-8 z-10 gap-3"
              >
                <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">
                  Connecting to streams
                </span>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Real-time DevTools Protection Modal */}
      <AnimatePresence>
        {!selectedChannel && effectiveDevToolsOpen && (
          <DevToolsBlockedModal key="devtools-blocked-modal" onDismiss={handleDismissDevToolsModal} />
        )}
      </AnimatePresence>

      {/* Exit Confirmation Modal */}
      <AnimatePresence>
        {showExitModal && (
          <motion.div
            key="exit-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 select-none"
            onClick={() => setShowExitModal(false)}
          >
            <motion.div
              key="exit-modal-card"
              initial={{ scale: 0.9, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 15 }}
              transition={{ type: "spring", duration: 0.35, bounce: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm bg-gradient-to-b from-zinc-900 to-zinc-950 border border-zinc-800 rounded-3xl p-6 sm:p-7 shadow-2xl text-center overflow-hidden"
            >
              {/* Glowing accent backdrop */}
              <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-48 h-48 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />

              <div className="relative z-10 flex flex-col items-center">
                {/* Icon */}
                <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-500 flex items-center justify-center mb-4 shadow-lg shadow-red-500/10">
                  <LogOut className="w-7 h-7" />
                </div>

                {/* Title */}
                <h3 className="text-xl font-black text-white tracking-tight mb-2 font-display">
                  Exit StreamLive?
                </h3>

                {/* User Requested Message */}
                <p className="text-zinc-300 text-sm font-medium mb-6">
                  Do you want to exit the site?
                </p>

                {/* Yes / No Buttons */}
                <div className="grid grid-cols-2 gap-3 w-full">
                  <button
                    onClick={() => setShowExitModal(false)}
                    className="w-full py-3 px-4 rounded-xl text-sm font-bold bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 hover:text-white transition-all border border-zinc-700/60 active:scale-95 cursor-pointer shadow-sm"
                  >
                    No
                  </button>
                  <button
                    onClick={handleConfirmExit}
                    className="w-full py-3 px-4 rounded-xl text-sm font-bold bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white transition-all shadow-lg shadow-red-600/25 active:scale-95 cursor-pointer"
                  >
                    Yes
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Standalone Exit Confirmation Screen (shown if browser prevents tab closing) */}
      {hasExited && (
        <div className="fixed inset-0 z-[99999999] bg-zinc-950 flex flex-col items-center justify-center p-6 text-center select-none">
          <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-400 flex items-center justify-center mb-4">
            <LogOut className="w-8 h-8 text-zinc-400" />
          </div>
          <h2 className="text-2xl font-black text-white mb-2">You Have Exited</h2>
          <p className="text-zinc-400 text-sm max-w-xs mb-6">
            You may now safely close this browser tab or window.
          </p>
          <button
            onClick={() => {
              setHasExited(false);
              allowExitRef.current = false;
              window.history.pushState({ page: 'home_guard', browseState: captureBrowseSnapshot() }, '', '/');
            }}
            className="px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-sm transition-all shadow-lg shadow-red-600/20 active:scale-95 cursor-pointer"
          >
            Re-enter StreamLive
          </button>
        </div>
      )}
      {/* Mobile Fixed Bottom Navigation Bar */}
      {!selectedChannel && !hasExited && !(resolvingDeepLink && !selectedChannel) && (
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-zinc-950/95 backdrop-blur-xl border-t border-zinc-800/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_rgba(0,0,0,0.55)]"
        >
          <div className="grid grid-cols-2 gap-1.5 px-3 py-1 h-12 max-w-sm mx-auto">
            <button
              type="button"
              onClick={() => {
                if (isSportsPage) {
                  handleExitSportsPage();
                } else {
                  gridScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              aria-current={!isSportsPage ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg transition-all duration-200 cursor-pointer active:scale-95 select-none ${
                !isSportsPage ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {!isSportsPage && (
                <span className="absolute inset-0 rounded-lg bg-red-600/15 border border-red-500/35 transition-opacity duration-200" />
              )}
              {!isSportsPage && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-red-500" />
              )}
              <Tv
                className={`relative z-10 w-4 h-4 transition-colors duration-200 ${
                  !isSportsPage ? 'text-red-500' : 'text-current'
                }`}
              />
              <span className="relative z-10 text-[10px] font-extrabold uppercase tracking-wider leading-none">
                Live TV
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!isSportsPage) {
                  handleOpenSportsPage();
                }
              }}
              aria-current={isSportsPage ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg transition-all duration-200 cursor-pointer active:scale-95 select-none ${
                isSportsPage ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {isSportsPage && (
                <span className="absolute inset-0 rounded-lg bg-red-600/15 border border-red-500/35 transition-opacity duration-200" />
              )}
              {isSportsPage && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-red-500" />
              )}
              <Trophy
                className={`relative z-10 w-4 h-4 transition-colors duration-200 ${
                  isSportsPage ? 'text-red-500' : 'text-current'
                }`}
              />
              <span className="relative z-10 text-[10px] font-extrabold uppercase tracking-wider leading-none">
                Sports
              </span>
            </button>
          </div>
        </nav>
      )}
    </div>

    {selectedChannel && (
      <div className={`fixed inset-0 z-50 w-full h-[100dvh] ${isRawAudio ? 'bg-gradient-to-b from-red-950/45 via-zinc-950 to-zinc-950' : 'bg-black'} flex flex-col items-center justify-center overflow-hidden select-none`}>
        <div className={`relative w-full h-full flex items-center justify-center ${isRawAudio ? 'bg-transparent' : 'bg-black'}`}>
          <Suspense fallback={PlayerFallback}>
            {!effectiveDevToolsOpen ? (
              <VideoPlayer 
                channel={selectedChannel} 
                onNextChannel={handleNextChannel}
                onPrevChannel={handlePrevChannel}
              />
            ) : (
              <DevToolsBlockedModal onDismiss={handleDismissDevToolsModal} />
            )}
          </Suspense>
          
          <div className="absolute top-[calc(env(safe-area-inset-top)+16px)] left-[calc(env(safe-area-inset-left)+16px)] z-[99999] flex items-center gap-2.5 bg-transparent border-transparent rounded-full pl-1 pr-3 py-1.5 pointer-events-auto max-w-[calc(100vw-32px)] sm:max-w-md">
            <button
              onClick={handleBackToHome}
              className={`bg-zinc-900 hover:bg-zinc-800 ${isRawAudio ? 'text-red-500 hover:text-red-400 border-red-500/25 shadow-[0_0_15px_rgba(239,68,68,0.25)]' : 'text-white hover:text-red-500 border-zinc-700/30'} active:scale-95 rounded-full p-2 border transition-all flex items-center justify-center cursor-pointer duration-200 shrink-0`}
              title="Back to Channels List"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              {selectedChannel.logo ? (
                <img 
                  src={selectedChannel.logo} 
                  alt="" 
                  className={`w-8 h-8 rounded-md object-contain ${isRawAudio ? 'bg-red-950/40 border border-red-500/20' : 'bg-black/40'} p-0.5 shrink-0`}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    // Fallback to text initials if logo fails to load
                    (e.target as HTMLElement).style.display = 'none';
                    const fb = (e.currentTarget.parentNode as HTMLElement)?.querySelector('.logo-fallback') as HTMLElement;
                    if (fb) fb.style.display = 'flex';
                  }}
                />
              ) : null}
              {/* Fallback box if logo not provided or fails */}
              <div 
                className={`logo-fallback w-8 h-8 rounded-md ${isRawAudio ? 'bg-red-950/40 border-red-500/30 text-red-400' : 'bg-zinc-800 border-zinc-700/50 text-zinc-300'} border font-extrabold text-[11px] items-center justify-center shrink-0 select-none uppercase tracking-wider`}
                style={{ display: selectedChannel.logo ? 'none' : 'flex' }}
              >
                {selectedChannel.name.slice(0, 2)}
              </div>
              
              <div className="flex flex-col flex-1 min-w-0">
                <span className="text-white text-xs sm:text-sm font-black tracking-wide truncate uppercase leading-none mb-0.5">
                  {selectedChannel.name}
                </span>
                {selectedChannel.group && (
                  <span className={`text-[9px] ${isRawAudio ? 'text-red-400' : 'text-zinc-400'} font-extrabold tracking-wider uppercase leading-none truncate`}>
                    {selectedChannel.group === 'Tamil Local Channel' 
                      ? 'Tamil Local' 
                      : selectedChannel.group.replace(/[\(\[]?\s*tamil\s+fm\s+radio\s*[\)\]]?/gi, '').trim() || 'FM Radio'}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleShare}
                className={`relative border active:scale-95 rounded-full transition-all flex items-center justify-center gap-1 cursor-pointer duration-200 shrink-0 ml-1 ${
                  copied
                    ? 'bg-emerald-600/90 border-emerald-400/50 text-white px-2.5 py-1.5'
                    : 'bg-zinc-900/90 hover:bg-zinc-800 text-white hover:text-red-400 border-zinc-700/40 p-2'
                }`}
                title={`Share ${selectedChannel.name}`}
                aria-label={`Share ${selectedChannel.name}`}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-white" />
                    <span className="text-[10px] font-bold uppercase tracking-wider">Copied</span>
                  </>
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Developer Tools Detection Warning Toast in Active Player View */}
        <AnimatePresence>
          {showDevtoolsWarning && !isTvUser && (
            <motion.div
              key="player-devtools-warning-toast"
              initial={{ opacity: 0, y: 50, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.92 }}
              transition={{ type: "spring", stiffness: 350, damping: 25 }}
              className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[99999] w-full max-w-sm sm:max-w-md px-4"
            >
              <div className="bg-zinc-950/95 border border-red-500/55 rounded-2xl p-4 shadow-[0_10px_30px_rgba(239,68,68,0.2)] flex items-start gap-3.5 select-none backdrop-blur-lg">
                <div className="p-2 sm:p-2.5 bg-red-500/10 text-red-500 rounded-xl shrink-0 mt-0.5">
                  <AlertTriangle className="w-5 h-5 animate-pulse" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-xs sm:text-sm font-black text-red-500 uppercase tracking-widest">
                    Action Restricted
                  </h3>
                  <p className="text-[11px] sm:text-xs text-zinc-400 mt-1 leading-relaxed">
                    Right-click page analysis, View Source shortcuts, and developer utility keys are locked out to shield media streams.
                  </p>
                </div>
                <button 
                  onClick={() => setShowDevtoolsWarning(false)}
                  className="text-zinc-500 hover:text-zinc-300 p-1 rounded-full hover:bg-zinc-900 cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showSplash && (
            <motion.div
              key="splash"
              initial={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.6, ease: "easeInOut" } }}
              className="fixed inset-0 z-[999999] bg-zinc-950 flex flex-col items-center justify-center select-none"
            >
              <div className="flex flex-col items-center relative">
                {/* Glowing Ambient effect behind logo */}
                <div className="absolute w-72 h-72 rounded-full bg-red-600/10 blur-[100px] pointer-events-none" />
                
                <motion.h1 
                  initial={{ scale: 0.92, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                  className="text-4xl sm:text-6xl font-black tracking-tight font-display text-center relative z-10"
                >
                  <span className="text-white">STREAM</span>
                  <span className="text-red-500">LIVE</span>
                </motion.h1>
                
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.3, duration: 0.4 }}
                  className="flex flex-col items-center mt-8 z-10 gap-3"
                >
                  <Loader2 className="w-8 h-8 text-red-500 animate-spin" />
                  <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">
                    Connecting to streams
                  </span>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )}
    </>
  );
}
