import axios from 'axios';
import { CHANNELS_URL, JIO_CHANNELS_URL, JIO_STB_M3U_URL, JIO_PLUS_JSON_URL, JIO_STR4WEB_JSON_URL, JIO_COOKIES_URL, HOTSTAR_M3U_URL, STREAMLIVE_M3U_URL, STREAMLIVE_FM_URL, TAMIL_LOCAL_M3U_URL, TAMIL_LOCAL_ML_M3U_URL, TAMIL_LOCAL_KN_M3U_URL, TAMIL_LOCAL_GITLAB_M3U_URL, JAYAMOTT_M3U_URL, AKASHGO_M3U_URL, ZEE5_M3U_URL, NELEN_M3U_URL, KIDS_CARTOONS_M3U_URL, PRIME_VIDEO_M3U_URL, SONY_M3U_URL, SONY_CHANNELS_URL, SONY_JSON_URL, SONYLIV_M3U_URL, SONYLIV_JSON_URL, SONYLIV_PROXY_PREFIX, WILLOW_MATCH_JSON_URL, TAPMAD_JSON_URL, TAPMAD_JSON_FALLBACK_URL, STAR_JSON_URL, FANCODE_JSON_URL, FANCODE_JSON_FALLBACK_URL, FANCODE_M3U_URL, OTT_MOVIES_M3U_URL, GIO_M3U_URL, IPTV_M3U_URL, SRILANKA_M3U_URL, COOKIE_PRIMARY, COOKIE_STAR_SPORTS, DEFAULT_CLOUDRUN_BACKEND, ensureBackendResolved, getApiUrl, isStaticNoBackend, markBackendAlive } from './config';
import { Channel } from '../types';
import { parseM3U, base64ToHex, parseOttM3U, isOttChannel, processFancodeUrl, unwrapFancodeProxyUrl, processHotstarUrl, unwrapHotstarProxyUrl, parseJioStbM3U, parseJioPlusData, mergeJioStbChannelLists, isJioStbChannel, processSonyLivUrl, parseSonyLivM3U, parseSonyLivJson, parseSonyM3U, parsePrimeVideoPayload, parseHotstarM3U, createFancodeMasterPlaylist, createSonyLivMasterPlaylist, unwrapWorkerProxyUrl, sanitizeDrmPart } from '../channelService';
import { isBrokenOttLogoUrl, optimizeOttPosterUrl, buildOttTitleCandidates } from '../utils/ottPosterResolver';
import { DEFAULT_ZEE5_CHANNELS } from './zee5Channels';
import { DEFAULT_SONY_CHANNELS, isSonySportsChannel, getSonyPlayerUrl, SONY_PLAYER_BASE, SONY_PROXY_PREFIX } from './sonyChannels';
import { DEFAULT_TNT_CHANNELS, TNT_M3U_URL, TNT_LOGOS, parseTntM3U, fetchTntChannels, ALL_TNT_KEYS, getTntEncryptedToken, getTntEncryptedPlayUrl, getTntChannelNumber, getTntShortLink, getTntShortIdLink } from './tntChannels';

export type { Channel };
export { DEFAULT_TNT_CHANNELS, TNT_M3U_URL, TNT_LOGOS, parseTntM3U, fetchTntChannels, ALL_TNT_KEYS, getTntEncryptedToken, getTntEncryptedPlayUrl, getTntChannelNumber, getTntShortLink, getTntShortIdLink };
export { DEFAULT_SONY_CHANNELS, isSonySportsChannel, getSonyPlayerUrl, SONY_PLAYER_BASE, SONY_PROXY_PREFIX };
export { parseM3U, base64ToHex, parseOttM3U, isOttChannel, processFancodeUrl, unwrapFancodeProxyUrl, processHotstarUrl, unwrapHotstarProxyUrl, parseJioStbM3U, parseJioPlusData, mergeJioStbChannelLists, isJioStbChannel, processSonyLivUrl, parseSonyLivM3U, parseSonyLivJson, parseSonyM3U, parseHotstarM3U, SONYLIV_PROXY_PREFIX, SONYLIV_M3U_URL, SONYLIV_JSON_URL, SONY_M3U_URL, SONY_CHANNELS_URL, JIO_PLUS_JSON_URL, JIO_STR4WEB_JSON_URL, createFancodeMasterPlaylist, createSonyLivMasterPlaylist, isBrokenOttLogoUrl };
export { getFancodeMatchId, getFancodeEncryptedToken, getFancodeEncryptedPlayUrl, getFancodeShortLink, getFancodeShortIdLink, getSonyLivMatchId, getSonyLivEncryptedToken, getSonyLivEncryptedPlayUrl, getSonyLivShortLink, getSonyLivShortIdLink } from '../utils/streamObfuscator';

export const DEFAULT_SONYLIV_MATCHES: Channel[] = [];

export let staticChannels: Channel[] = [
  ...DEFAULT_ZEE5_CHANNELS,
  ...DEFAULT_TNT_CHANNELS
];

const CACHE_KEY = 'streamlive_cached_channels_v95';
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

if (typeof localStorage !== 'undefined') {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('streamlive_cached_channels_') && k !== CACHE_KEY) {
        localStorage.removeItem(k);
      }
    }
  } catch {}
}

export function isBiggBossChannel(channel?: Partial<Channel>): boolean {
  if (!channel) return false;
  if (isHotstarChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  const name = String(channel.name || '').toLowerCase();
  return (
    src === 'biggboss' ||
    id.startsWith('biggboss') ||
    grp === 'bb live' ||
    cat === 'bb live' ||
    grp.includes('bb live') ||
    cat.includes('bb live') ||
    grp === 'bigg boss 24/7' ||
    cat === 'bigg boss 24/7' ||
    grp.includes('bigg boss') ||
    cat.includes('bigg boss') ||
    name.includes('bigg boss') ||
    name.includes('bigboss') ||
    name.includes('bb live') ||
    name.includes('bb 24/7') ||
    name.includes('bbs10') ||
    name.includes('bbs08') ||
    name.includes('bbs13') ||
    name.includes('bbs20')
  );
}

export function isZee5Channel(channel: Partial<Channel>): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return (
    src === 'zee5' ||
    id.startsWith('zee5-') ||
    grp === 'zee5' ||
    cat === 'zee5'
  );
}

export function isHotstarChannel(channel: Partial<Channel>): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  if (
    src === 'jiostb' || src === 'iptv' || src === 'jio' ||
    id.startsWith('jiostb-') || id.startsWith('iptv-') || id.startsWith('jio-')
  ) {
    return false;
  }
  return (
    src === 'hotstar' ||
    id.startsWith('hotstar-') ||
    grp === 'hotstar' ||
    cat === 'hotstar' ||
    grp.includes('jio hotstar') ||
    cat.includes('jio hotstar')
  );
}

export function isStarChannel(channel: Partial<Channel>): boolean {
  if (!channel) return false;
  if (isHotstarChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return src === 'star' || id.startsWith('star-') || grp === 'star' || cat === 'star';
}

export function isSportsLinkChannel(channel?: Partial<Channel> | null): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any)?.source || '').toLowerCase();
  return (
    src === 'sportslink' ||
    src === 'sports link' ||
    src === 'sports_link' ||
    id.startsWith('sportslink-') ||
    grp === 'sports link' ||
    cat === 'sports link' ||
    grp === 'sportslink' ||
    cat === 'sportslink'
  );
}

export function isGioMainChannel(channel?: Partial<Channel> | null): boolean {
  if (!channel) return false;
  if (isJioStbChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return src === 'jio' || id.startsWith('jio-');
}

export function isSportsEventChannel(channel?: Partial<Channel>): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return src === 'sports-events' || id.startsWith('sports-evt-');
}

function isNonProxySectionChannel(channel?: Partial<Channel>): boolean {
  if (!channel) return false;
  if (isSportsEventChannel(channel)) return true;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return (
    (channel as any).is_stb === true ||
    src === 'gio' ||
    src === 'iptv' ||
    src === 'jiostb' ||
    src === 'sportslink' ||
    src === 'sports link' ||
    src === 'sports_link' ||
    src === 'biggboss' ||
    src === 'hotstar' ||
    src === 'zee5' ||
    src === 'nelen' ||
    src === 'kidscartoons' ||
    src === 'star' ||
    src === 'primevideo' ||
    src === 'tntsports' ||
    src === 'tnt' ||
    src === 'willowmatch' ||
    src === 'tapmad' ||
    src === 'ott' ||
    src === 'tamil-local' ||
    src === 'streamlive' ||
    src === 'sports-events' ||
    id.startsWith('gio-') ||
    id.startsWith('iptv-') ||
    id.startsWith('jiostb-') ||
    id.startsWith('sportslink-') ||
    id.startsWith('sports-evt-') ||
    id.startsWith('biggboss-') ||
    id.startsWith('hotstar-') ||
    id.startsWith('zee5-') ||
    id.startsWith('nelen-') ||
    id.startsWith('kidscartoons-') ||
    id.startsWith('star-') ||
    id.startsWith('prime-') ||
    id.startsWith('tnt-') ||
    id.startsWith('willow-') ||
    id.startsWith('willowmatch-') ||
    id.startsWith('tapmad-') ||
    id.startsWith('ott-') ||
    id.startsWith('tamil-local-') ||
    id.startsWith('akashgo-') ||
    id.startsWith('jayamott-') ||
    id.startsWith('fm-') ||
    id.startsWith('streamlive-') ||
    grp === 'gio' ||
    cat === 'gio' ||
    grp === 'iptv' ||
    cat === 'iptv' ||
    grp === 'jio stb' ||
    cat === 'jio stb' ||
    grp === 'jiostb' ||
    cat === 'jiostb' ||
    grp === 'sports link' ||
    cat === 'sports link' ||
    grp === 'sportslink' ||
    cat === 'sportslink' ||
    grp === 'bb live' ||
    cat === 'bb live' ||
    grp.includes('bigg boss') ||
    cat.includes('bigg boss') ||
    grp === 'hotstar' ||
    cat === 'hotstar' ||
    grp === 'zee5' ||
    cat === 'zee5' ||
    grp === 'nelen' ||
    cat === 'nelen' ||
    grp === 'kids & cartoons' ||
    cat === 'kids & cartoons' ||
    grp === 'star' ||
    cat === 'star' ||
    grp === 'prime video' ||
    cat === 'prime video' ||
    grp === 'sonyliv x prime' ||
    cat === 'sonyliv x prime' ||
    grp === 'tnt sports' ||
    cat === 'tnt sports' ||
    grp === 'willow match' ||
    cat === 'willow match' ||
    grp === 'tapmad' ||
    cat === 'tapmad' ||
    grp === 'ott' ||
    cat === 'ott' ||
    grp === 'tamil local' ||
    cat === 'tamil local' ||
    grp === 'fm radio' ||
    cat === 'fm radio' ||
    grp === 'streamlive' ||
    cat === 'streamlive'
  );
}

export function isSonyLivChannel(channel?: Partial<Channel>): boolean {
  if (!channel) return false;
  if (isNonProxySectionChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return (
    id.startsWith('sonyliv-event-') ||
    id.startsWith('sliv-') ||
    src === 'sonyliv' ||
    src === 'sliv' ||
    cat === 'sony liv' ||
    grp === 'sony liv' ||
    cat === 'sonyliv' ||
    grp === 'sonyliv'
  );
}

export function isSonyChannel(channel: Partial<Channel>): boolean {
  if (!channel) return false;
  if (isHotstarChannel(channel)) return false;
  if (isSonyLivChannel(channel)) return false;
  if (isNonProxySectionChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return (
    src === 'sony' ||
    src === 'sonysports' ||
    src === 'sonysportsliv' ||
    id.startsWith('sony-') ||
    grp === 'sony sports liv' ||
    cat === 'sony sports liv' ||
    grp === 'sony sports' ||
    cat === 'sony sports' ||
    grp === 'sony' ||
    cat === 'sony'
  );
}

export function isFancodeChannel(channel?: Partial<Channel>): boolean {
  if (!channel) return false;
  if (isNonProxySectionChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return (
    src === 'fc' ||
    src === 'fancode' ||
    id.startsWith('fc-') ||
    id.startsWith('fancode-') ||
    grp === 'fc' ||
    cat === 'fc' ||
    grp === 'fancode' ||
    cat === 'fancode'
  );
}

export function isPrimeVideoChannel(channel: Partial<Channel>): boolean {
  if (!channel || isSportsEventChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return src === 'primevideo' || id.startsWith('prime-') || grp === 'sonyliv x prime' || cat === 'sonyliv x prime' || grp === 'prime video' || cat === 'prime video' || grp.includes('prime') || cat.includes('prime');
}

export function isWillowMatchChannel(channel: Partial<Channel>): boolean {
  if (!channel || isSportsEventChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return src === 'willowmatch' || id.startsWith('willow-') || id.startsWith('willowmatch-') || grp === 'willow match' || cat === 'willow match' || grp.includes('willow') || cat.includes('willow');
}

export function isTapmadChannel(channel: Partial<Channel>): boolean {
  if (!channel || isSportsEventChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return src === 'tapmad' || id.startsWith('tapmad-') || grp === 'tapmad' || cat === 'tapmad' || grp.includes('tapmad') || cat.includes('tapmad');
}

export function isTntChannel(channel: Partial<Channel>): boolean {
  if (!channel || isSportsEventChannel(channel)) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const name = String(channel.name || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return (
    src === 'tntsports' ||
    src === 'tnt' ||
    id.startsWith('tnt-') ||
    grp === 'tnt sports' ||
    cat === 'tnt sports' ||
    grp.includes('tnt sport') ||
    cat.includes('tnt sport') ||
    name.includes('tnt sport')
  );
}

export function ensureUniqueChannelIds(channelList: Channel[]): Channel[] {
  const seenIds = new Set<string>();
  return channelList.map((ch, index) => {
    const rawId = ch.id || `chan-${index + 1}`;
    let finalId = rawId;
    let counter = 1;
    while (seenIds.has(finalId)) {
      counter++;
      finalId = `${rawId}-${counter}`;
    }
    seenIds.add(finalId);
    return { ...ch, id: finalId };
  });
}

function parseJsonSafely(raw: any): any[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'object' && Array.isArray(raw.channels)) return raw.channels;
  if (typeof raw === 'string') {
    let text = raw.trim();
    if (!text || text.startsWith('<')) return [];
    if (!text.startsWith('[') && text.startsWith('{')) {
      text = '[' + text;
    }
    if (!text.endsWith(']')) {
      text = text + ']';
    }
    try {
      return JSON.parse(text);
    } catch {
      try {
        const fixed = text.replace(/,\s*\]$/, ']');
        return JSON.parse(fixed);
      } catch {
        return [];
      }
    }
  }
  return [];
}

// Clear older stale cache keys
if (typeof localStorage !== 'undefined') {
  try {
    Object.keys(localStorage).forEach(key => {
      if (key.startsWith('streamlive_cached_channels_') && key !== CACHE_KEY) {
        localStorage.removeItem(key);
      }
    });
  } catch (e) {}
}

export function isCookieExpired(cookie: string | null | undefined): boolean {
  if (!cookie) return true;
  const expMatch = cookie.match(/exp=(\d+)/);
  if (expMatch && expMatch[1]) {
    const expTime = parseInt(expMatch[1], 10) * 1000;
    return Date.now() > expTime;
  }
  return false;
}

let memoizedCachedChannels: Channel[] | null = null;
let persistCacheTimer: ReturnType<typeof setTimeout> | null = null;

function normalizeFastClientLogoUrl(logo?: string): string {
  if (!logo || typeof logo !== 'string') return '';
  const cleaned = logo
    .trim()
    .replace(/^hhttps:\/\//i, 'https://')
    .replace(/^http:\/\/(jiotv\.catchup\.cdn\.jio\.com|jiotvimages\.cdn\.jio\.com|img\.media\.jio\.com|phoenixcreations\.online)\//i, 'https://$1/');
  if (/image-resizer-cloud-api\.akamaized\.net/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

const DEFAULT_JIO_COMPACT_UA = 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv';
const DEFAULT_HOTSTAR_COMPACT_UA = 'Hotstar;in.startv.hotstar/25.02.24.8.11169@Premium Plugx(Android/15)';

function hydrateChannelFields(c: any): Channel {
  const streamUrl = c.stream_url || c.url || '';
  const url = c.url || streamUrl;
  const licenseKey = c.licenseKey || '';
  let keyId = c.keyId || c.key_id || '';
  let keyVal = c.key || '';
  if ((!keyId || !keyVal) && typeof licenseKey === 'string' && licenseKey.includes(':') && !licenseKey.startsWith('http')) {
    const firstPair = licenseKey.split(',')[0];
    const colonIdx = firstPair.indexOf(':');
    if (colonIdx > 0) {
      if (!keyId) keyId = firstPair.slice(0, colonIdx);
      if (!keyVal) keyVal = firstPair.slice(colonIdx + 1);
    }
  }
  const key_id = c.key_id || keyId;
  const category = c.category || c.group || 'General';
  const group = c.group || category;
  const event_category = c.event_category || category;
  let logo = normalizeFastClientLogoUrl(c.logo);
  if (!logo && (c.source === 'ott' || String(c.id || '').startsWith('ott-') || category === 'OTT')) {
    const cachedOttLogo = getCachedOttLogo(String(c.name || ''));
    if (cachedOttLogo) logo = cachedOttLogo;
  }
  const isHttpLic = typeof licenseKey === 'string' && /^https?:\/\//i.test(licenseKey);
  const licenseUrl = c.licenseUrl || (isHttpLic ? licenseKey : '');
  const license_url = c.license_url || (isHttpLic ? licenseKey : '');
  const userAgent = c.userAgent || (
    (c.source === 'jio' || c.source === 'jiostb')
      ? DEFAULT_JIO_COMPACT_UA
      : (c.source === 'hotstar' ? DEFAULT_HOTSTAR_COMPACT_UA : '')
  );
  const referer = c.referer || (c.source === 'hotstar' ? 'https://www.hotstar.com/' : '');
  const origin = c.origin || (c.source === 'hotstar' ? 'https://www.hotstar.com' : '');
  let cookieExpires = c.cookie_expires || '';
  if (!cookieExpires && typeof c.cookie === 'string' && c.cookie) {
    const expM = c.cookie.match(/exp=(\d+)/);
    if (expM && expM[1]) cookieExpires = expM[1];
  }
  if (
    c.stream_url === streamUrl &&
    c.url === url &&
    c.keyId === keyId &&
    c.key_id === key_id &&
    c.key === keyVal &&
    c.category === category &&
    c.group === group &&
    c.event_category === event_category &&
    c.logo === logo &&
    c.userAgent === userAgent &&
    (!isHttpLic || (c.licenseUrl === licenseUrl && c.license_url === license_url))
  ) {
    return c as Channel;
  }
  return {
    ...c,
    logo,
    stream_url: streamUrl,
    url,
    ...(keyId ? { keyId, key_id } : {}),
    ...(keyVal ? { key: keyVal } : {}),
    ...(licenseUrl ? { licenseUrl, license_url } : {}),
    ...(userAgent ? { userAgent } : {}),
    ...(referer ? { referer } : {}),
    ...(origin ? { origin } : {}),
    ...(cookieExpires ? { cookie_expires: cookieExpires } : {}),
    event_category,
    category,
    group
  } as Channel;
}

function schedulePersistChannelsCache(channels: Channel[]) {
  memoizedCachedChannels = channels;
  if (typeof localStorage === 'undefined') return;
  if (persistCacheTimer) clearTimeout(persistCacheTimer);
  const runSave = () => {
    persistCacheTimer = null;
    try {
      const compact = channels.map((c: any) => {
        const out: any = {};
        const hasLicenseKey = typeof c.licenseKey === 'string' && c.licenseKey.length > 0;
        const redundantKeyPair = Boolean(
          hasLicenseKey &&
          c.key_id &&
          c.key &&
          !c.licenseKey.startsWith('http') &&
          (c.licenseKey === `${c.key_id}:${c.key}` || c.licenseKey.startsWith(`${c.key_id}:${c.key},`))
        );
        for (const [k, v] of Object.entries(c)) {
          if (v === '' || v === null || v === undefined) continue;
          if (k === 'url' && v === c.stream_url) continue;
          if (k === 'keyId' && v === c.key_id) continue;
          if (k === 'group' && v === c.category) continue;
          if ((k === 'licenseUrl' || k === 'license_url') && v === c.licenseKey) continue;
          if (k === 'sportlink' && hasLicenseKey && Array.isArray(v)) continue;
          if (k === 'headers' && c.source === 'hotstar') continue;
          if (k === 'event_category' && v === c.category) continue;
          if (k === 'is_stb' && v === false) continue;
          if (k === 'raw_id' && (c.id === `jio-${v}` || c.id === `jiostb-${v}`)) continue;
          if (k === 'cookie_expires' && c.cookie && String(c.cookie).includes(`exp=${v}`)) continue;
          if (redundantKeyPair && (k === 'key_id' || k === 'key' || k === 'keyId')) continue;
          if (k === 'userAgent') {
            if ((c.source === 'jio' || c.source === 'jiostb') && v === DEFAULT_JIO_COMPACT_UA) continue;
            if (c.source === 'hotstar' && v === DEFAULT_HOTSTAR_COMPACT_UA) continue;
          }
          if (c.source === 'hotstar') {
            if (k === 'referer' && v === 'https://www.hotstar.com/') continue;
            if (k === 'origin' && v === 'https://www.hotstar.com') continue;
          }
          out[k] = v;
        }
        return out;
      });
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        timestamp: Date.now(),
        channels: compact
      }));
    } catch {}
  };
  if (typeof window !== 'undefined' && typeof (window as any).requestIdleCallback === 'function') {
    (window as any).requestIdleCallback(runSave, { timeout: 2500 });
  } else {
    persistCacheTimer = setTimeout(runSave, 400);
  }
}

export function clearMemoryCachedChannels() {
  memoizedCachedChannels = null;
}

export function isCacheFresh(): boolean {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || !data.timestamp || (Date.now() - data.timestamp >= CACHE_TTL_MS)) {
      return false;
    }
    if (!Array.isArray(data.channels) || data.channels.length < 10) {
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

export function getCachedChannels(): Channel[] {
  if (memoizedCachedChannels && memoizedCachedChannels.length > 0) {
    return memoizedCachedChannels;
  }
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (data && Array.isArray(data.channels) && data.channels.length > 0) {
      const sanitized: Channel[] = [];
      for (const rawItem of data.channels) {
        const c = hydrateChannelFields(rawItem);
        if (isSonyChannel(c)) continue;
        if (isBiggBossChannel(c) || isSportsLinkChannel(c)) continue;
        if (isFancodeChannel(c)) {
          const proxied = processFancodeUrl(c.stream_url || c.url);
          sanitized.push({ ...c, stream_url: proxied, url: proxied });
        } else if (isHotstarChannel(c)) {
          const proxied = processHotstarUrl(c.stream_url || c.url);
          sanitized.push({ ...c, stream_url: proxied, url: proxied });
        } else {
          sanitized.push(c);
        }
      }
      staticChannels = sanitized;
      memoizedCachedChannels = sanitized;
      return sanitized;
    }
  } catch (e) {
    console.error("Error reading cached channels:", e);
  }
  return [];
}

export function getFmLanguage(channel: Partial<Channel> & { language?: string }): string {
  return channel.language || channel.group || 'General';
}

export function isTamilLocalChannel(channel: Partial<Channel>): boolean {
  if (!channel) return false;
  return (
    channel.group === 'Tamil Local' ||
    channel.group === 'Tamil Local Channel' ||
    channel.category === 'Tamil Local' ||
    Boolean(channel.id && (
      String(channel.id).startsWith('tamil-local-') || 
      String(channel.id).startsWith('tamil-local-ml-') || 
      String(channel.id).startsWith('tamil-local-kn-') || 
      String(channel.id).startsWith('jayamott-') || 
      String(channel.id).startsWith('akashgo-')
    ))
  );
}

export function getTamilLocalLanguage(channel: Partial<Channel>): 'Tamil' | 'Malayalam' | 'Kannada' {
  const lang = (channel.language || '').trim().toLowerCase();
  const id = (channel.id || '').toLowerCase();

  // If designated as Tamil or originated from Jayam OTT, explicitly classify as Tamil
  if (lang === 'tamil' || id.startsWith('jayamott-')) {
    return 'Tamil';
  }
  if (lang === 'malayalam' || lang === 'ml' || lang === 'mal') {
    return 'Malayalam';
  }
  if (lang === 'kannada' || lang === 'kn' || lang === 'kan') {
    return 'Kannada';
  }

  const region = (channel.region || '').toLowerCase();
  const name = (channel.name || '').toLowerCase();
  const group = (channel.group || '').toLowerCase();
  const text = `${lang} ${region} ${name} ${group} ${id}`;

  if (
    id.includes('ml-') || id.includes('malayalam') ||
    lang.includes('malayalam') || lang === 'ml' || lang === 'mal' ||
    region.includes('kerala') || region.includes('palakkad') || region.includes('kochi') || region.includes('trivandrum') || region.includes('calicut') || region.includes('malabar') ||
    text.includes('malayalam') || text.includes('kerala') || text.includes('asianet') || text.includes('mazhavil') || 
    text.includes('kairali') || text.includes('manorama') || text.includes('mathrubhumi') || text.includes('mediaone') ||
    text.includes('kaumudy') || text.includes('zeekeralam') || text.includes('zee keralam') || text.includes('flowers tv') ||
    text.includes('palakkad') || text.includes('koickal') || text.includes('swantham') || text.includes('pulari')
  ) {
    return 'Malayalam';
  }

  if (
    id.includes('kn-') || id.includes('kannada') ||
    lang.includes('kannada') || lang === 'kn' || lang === 'kan' ||
    region.includes('karnataka') || region.includes('bangalore') || region.includes('bengaluru') || region.includes('mysore') || region.includes('hubli') || region.includes('mangalore') ||
    text.includes('kannada') || text.includes('karnataka') || text.includes('citi channel') || text.includes('suvarna') ||
    text.includes('udaya') || text.includes('colors kannada') || text.includes('zee kannada') || text.includes('public tv') ||
    text.includes('tv9 kannada') || text.includes('dighvijay') || text.includes('kasthuri') || text.includes('siri kannada') ||
    text.includes('kadamba') || text.includes('nam city') || text.includes('akshaya') || text.includes('aura music')
  ) {
    return 'Kannada';
  }

  return 'Tamil';
}

export function getAlternateSubdomain1Url(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    const host = parsed.host.toLowerCase();
    
    let newHost = host;
    if (host.startsWith('stream.')) {
      newHost = host.replace(/^stream\./, 'stream1.');
    } else if (host.startsWith('stream1.')) {
      newHost = host.replace(/^stream1\./, 'stream.');
    } else if (host.startsWith('live.')) {
      newHost = host.replace(/^live\./, 'live1.');
    } else if (host.startsWith('live1.')) {
      newHost = host.replace(/^live1\./, 'live.');
    } else if (host.startsWith('server.')) {
      newHost = host.replace(/^server\./, 'server1.');
    } else if (host.startsWith('server1.')) {
      newHost = host.replace(/^server1\./, 'server.');
    } else if (host.startsWith('play.')) {
      newHost = host.replace(/^play\./, 'play1.');
    } else if (host.startsWith('play1.')) {
      newHost = host.replace(/^play1\./, 'play.');
    } else if (host.startsWith('proxy.')) {
      newHost = host.replace(/^proxy\./, '1.proxy.');
    } else if (host.startsWith('1.proxy.')) {
      newHost = host.replace(/^1\.proxy\./, 'proxy.');
    } else if (host.startsWith('srv4.')) {
      newHost = host.replace(/^srv4\./, 'srv1.');
    } else if (host.startsWith('srv5.')) {
      newHost = host.replace(/^srv5\./, 'srv1.');
    } else if (host.startsWith('3.proxy.')) {
      newHost = host.replace(/^3\.proxy\./, '1.proxy.');
    } else if (host.startsWith('2.proxy.')) {
      newHost = host.replace(/^2\.proxy\./, '1.proxy.');
    }

    if (newHost !== host) {
      parsed.host = newHost;
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeTamilLocalNameKey(name?: string | null): string {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

export function appendUniqueGitLabLocalChannels(m3uText: string, existingTamilLocal: Channel[]): Channel[] {
  if (!m3uText || (!m3uText.includes('#EXTM3U') && !m3uText.includes('#EXTINF:'))) return [];
  const existingKeys = new Set<string>(
    existingTamilLocal
      .map(c => normalizeTamilLocalNameKey(c?.name))
      .filter(Boolean)
  );
  const parsed = parseM3U(m3uText, '', 'tamil-local-gl-');
  const added: Channel[] = [];
  for (const ch of parsed) {
    const grpLower = String(ch.category || ch.group || '').trim().toLowerCase();
    if (grpLower !== 'local channels' && grpLower !== 'local channel') continue;
    const key = normalizeTamilLocalNameKey(ch.name);
    if (!key || existingKeys.has(key)) continue;
    existingKeys.add(key);
    added.push({
      ...ch,
      logo: String(ch.logo || '').trim(),
      language: 'Tamil',
      category: 'Tamil Local',
      group: 'Tamil Local',
      source: 'tamil-local'
    });
  }
  return added;
}

export function processTamilLocalChannels(channelList: Channel[]): Channel[] {
  const nameCounts: Record<string, number> = {};
  return channelList.map(ch => {
    const rawName = String(ch.name || 'Channel').trim();
    const cleanBaseName = rawName.replace(/\s+\d+$/, '').trim();
    
    let processedName = rawName;
    if (!nameCounts[cleanBaseName]) {
      nameCounts[cleanBaseName] = 1;
      processedName = rawName;
    } else {
      const count = nameCounts[cleanBaseName];
      nameCounts[cleanBaseName]++;
      processedName = `${cleanBaseName} ${count}`;
    }

    return {
      ...ch,
      name: processedName
    };
  });
}

let cachedTamilLocalClientChannels: Channel[] = [];
let lastTamilLocalClientFetch = 0;
let inFlightTamilLocalClientPromise: Promise<Channel[]> | null = null;

export async function fetchTamilLocalChannelsDirect(): Promise<Channel[]> {
  const defaults: Channel[] = [
    {
      id: 'tamil-local-loop-tamil',
      name: 'Loop Tamil',
      logo: '/logos/loop-tamil.jpg',
      stream_url: 'https://stream.yettelevision.com:5443/WebRTCApp/streams/LOOPTAMIL4Vx8Qp2NmK7RdPLAY.m3u8',
      url: 'https://stream.yettelevision.com:5443/WebRTCApp/streams/LOOPTAMIL4Vx8Qp2NmK7RdPLAY.m3u8',
      category: 'Tamil Local',
      group: 'Tamil Local',
      language: 'Tamil',
      source: 'tamil-local'
    },
    {
      id: 'tamil-local-movies-hd',
      name: 'MoviesHD',
      logo: '/logos/movies-hd.jpg',
      stream_url: 'https://live.yettelevision.com:5443/LiveApp/streams/MoviesHDBdXb7gtHJIkT7mQx9LpV2Nc8Hd.m3u8',
      url: 'https://live.yettelevision.com:5443/LiveApp/streams/MoviesHDBdXb7gtHJIkT7mQx9LpV2Nc8Hd.m3u8',
      category: 'Tamil Local',
      group: 'Tamil Local',
      language: 'Tamil',
      source: 'tamil-local'
    },
    {
      id: 'tamil-local-dhool-tv',
      name: 'Dhool Tv',
      logo: 'https://ui-avatars.com/api/?name=Dhool+Tv&background=dc2626&color=ffffff&bold=true',
      stream_url: 'https://d1msejlow1t3l4.cloudfront.net/fta/subhartitv/playlist.m3u8',
      url: 'https://d1msejlow1t3l4.cloudfront.net/fta/subhartitv/playlist.m3u8',
      category: 'Tamil Local',
      group: 'Tamil Local',
      language: 'Tamil',
      source: 'tamil-local'
    }
  ];

  const fetchText = async (url?: string): Promise<string> => {
    if (!url) return '';
    try {
      const res = await axios.get(url, { timeout: 6000 });
      if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
        return res.data;
      }
    } catch {}
    return '';
  };

  const [tlText, mlText, knText, jayamText, agText, gitlabProxyText] = await Promise.all([
    fetchText(TAMIL_LOCAL_M3U_URL),
    fetchText(TAMIL_LOCAL_ML_M3U_URL),
    fetchText(TAMIL_LOCAL_KN_M3U_URL),
    fetchText(JAYAMOTT_M3U_URL),
    fetchText(AKASHGO_M3U_URL),
    !isStaticNoBackend() ? fetchText(getApiUrl(`/api/tamil-local-gitlab-m3u?_=${Date.now()}`)) : Promise.resolve('')
  ]);

  const combined: Channel[] = [...defaults];
  if (tlText) combined.push(...parseM3U(tlText, 'Tamil Local', 'tamil-local-'));
  if (mlText) {
    combined.push(...parseM3U(mlText, 'Tamil Local', 'tamil-local-ml-').map(ch => ({
      ...ch,
      language: 'Malayalam',
      category: 'Tamil Local',
      group: 'Tamil Local'
    })));
  }
  if (knText) {
    combined.push(...parseM3U(knText, 'Tamil Local', 'tamil-local-kn-').map(ch => ({
      ...ch,
      language: 'Kannada',
      category: 'Tamil Local',
      group: 'Tamil Local'
    })));
  }
  if (jayamText) {
    combined.push(...parseM3U(jayamText, 'Tamil Local', 'jayamott-').map(ch => ({
      ...ch,
      language: 'Tamil',
      category: 'Tamil Local',
      group: 'Tamil Local',
      source: 'tamil-local',
      logo: (ch.logo || '').replace(/^http:\/\/phoenixcreations\.online/, 'https://phoenixcreations.online')
    })));
  }
  if (agText) combined.push(...parseM3U(agText, 'Tamil Local', 'akashgo-'));
  if (gitlabProxyText) {
    combined.push(...appendUniqueGitLabLocalChannels(gitlabProxyText, combined));
  }

  return processTamilLocalChannels(combined);
}

export async function fetchTamilLocalChannels(forceRefresh = false): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedTamilLocalClientChannels.length > 0 && now - lastTamilLocalClientFetch < 60_000) {
    return cachedTamilLocalClientChannels;
  }
  if (!forceRefresh && inFlightTamilLocalClientPromise) {
    return inFlightTamilLocalClientPromise;
  }

  const run = (async (): Promise<Channel[]> => {
    try {
      await ensureBackendResolved();
      if (!isStaticNoBackend()) {
        const apiRes = await axios.get(
          getApiUrl(`/api/tamil-local${forceRefresh ? `?refresh=true&_=${Date.now()}` : ''}`),
          { timeout: 8000 }
        );
        const list = Array.isArray(apiRes.data?.channels) ? apiRes.data.channels : (Array.isArray(apiRes.data) ? apiRes.data : []);
        if (list.length > 0) {
          const unique = ensureUniqueChannelIds(list.map(hydrateChannelFields));
          cachedTamilLocalClientChannels = unique;
          lastTamilLocalClientFetch = Date.now();
          return unique;
        }
      }
    } catch {}

    const directList = await fetchTamilLocalChannelsDirect();
    if (directList.length > 0) {
      const unique = ensureUniqueChannelIds(directList);
      cachedTamilLocalClientChannels = unique;
      lastTamilLocalClientFetch = Date.now();
      return unique;
    }
    return cachedTamilLocalClientChannels;
  })();

  if (forceRefresh) return run;
  inFlightTamilLocalClientPromise = run.finally(() => {
    inFlightTamilLocalClientPromise = null;
  });
  return inFlightTamilLocalClientPromise;
}

export function extractCookieFromData(data: any): { cookie: string; expires: string } {
  let cookie = '';
  let expires = '';
  if (Array.isArray(data)) {
    for (const item of data) {
      if (item && typeof item === 'object') {
        if (item.cookie && typeof item.cookie === 'string') {
          cookie = item.cookie;
        } else if (item.__hdnea__ && typeof item.__hdnea__ === 'string') {
          cookie = item.__hdnea__.startsWith('__hdnea__=') ? item.__hdnea__ : `__hdnea__=${item.__hdnea__}`;
        }
      }
    }
  } else if (data && typeof data === 'object') {
    if (typeof data.cookie === 'string') {
      cookie = data.cookie;
    } else if (typeof data.__hdnea__ === 'string') {
      cookie = data.__hdnea__.startsWith('__hdnea__=') ? data.__hdnea__ : `__hdnea__=${data.__hdnea__}`;
    }
  } else if (typeof data === 'string') {
    cookie = data;
  }

  if (cookie) {
    const expMatch = cookie.match(/exp=(\d+)/);
    if (expMatch && expMatch[1]) {
      expires = expMatch[1];
    }
  }

  return { cookie, expires };
}

const COOKIE_CACHE_KEY = 'streamlive_cookie_cache_v1';
const COOKIE_CACHE_TTL = 15 * 60 * 1000; // 15 min
const cookieListeners = new Set<(cookie: string) => void>();
let inFlightCookiePromise: Promise<string> | null = null;

// ── Auto Cookie Update System (sf_m3u_cache) ────────────────────────────────
const _e = (s: string) => atob(s);
const _u = _e('aHR0cHM6Ly9saXR0bGVjb2Rlci5kZXYvV2ViL3BsLnBocA==');
const _k = _e('c2Z4X3cwcmszcl9zM2NyM3RfMjAyNA==');
const SF_M3U_CACHE_KEY = 'sf_m3u_cache';
const SF_M3U_CACHE_TTL = 15 * 60 * 1000; // 15 min

interface SfClientCookieEntry {
  cookie: string;
  expires: string;
  expNum: number;
  aclPrefix: string;
  url: string;
  rawId: string;
  key_id: string;
  keyId: string;
  key: string;
  licenseKey: string;
}

interface SfClientCookieMap {
  byBaseUrl: Map<string, SfClientCookieEntry>;
  byPath: Map<string, SfClientCookieEntry>;
  byAclPrefix: Map<string, SfClientCookieEntry>;
  byRawId: Map<string, SfClientCookieEntry>;
  byNormName: Map<string, SfClientCookieEntry>;
  wildcardCookie: string;
  fallbackCookie: string;
  compactEntries?: Array<[string, string, string, string, string]>;
  count: number;
  maxExp: number;
  updatedAt: number;
}

let sfCookieMap: SfClientCookieMap | null = null;
let lastSfM3uText = '';
let inFlightSfM3uPromise: Promise<void> | null = null;

function extractTokenString(str?: string | null): string {
  if (!str || typeof str !== 'string') return '';
  const m = str.match(/((?:__hdnea__|hdnea|hdntl)=[^&#\s"';]+)/i);
  return m ? m[1] : '';
}

function replaceTokenInStreamUrl(rawUrl: string, tokenParam: string): string {
  if (!rawUrl || !tokenParam) return rawUrl;
  const eqIdx = tokenParam.indexOf('=');
  if (eqIdx === -1) return rawUrl;
  const paramName = tokenParam.substring(0, eqIdx);
  const paramValue = tokenParam.substring(eqIdx + 1);
  if (rawUrl.includes(`${paramName}=`)) {
    const regex = new RegExp(`(${paramName}=)[^&#\\s"';]+`);
    return rawUrl.replace(regex, `$1${paramValue}`);
  }
  const sep = rawUrl.includes('?') ? '&' : '?';
  return `${rawUrl}${sep}${paramName}=${paramValue}`;
}

function getClientCookieExpNum(cookie?: string | null): number {
  if (!cookie) return 0;
  const m = String(cookie).match(/exp=(\d+)/);
  return m && m[1] ? parseInt(m[1], 10) : 0;
}

function extractClientAclPrefix(cookie?: string | null): string {
  if (!cookie) return '';
  const m = String(cookie).match(/acl=([^~;\s]+)/i);
  if (!m || !m[1]) return '';
  let decoded = m[1];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {}
  return decoded.replace(/\*+$/, '').toLowerCase();
}

function getClientUrlPath(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  try {
    return new URL(String(rawUrl)).pathname.replace(/\/+/g, '/').toLowerCase();
  } catch {
    return String(rawUrl).split('?')[0].replace(/^https?:\/\/[^/]+/i, '').replace(/\/+/g, '/').toLowerCase();
  }
}

function clientAclMatchesUrl(cookie: string, streamUrl: string): boolean {
  if (!cookie) return false;
  if (cookie.includes('acl=/*') || cookie.includes('acl=%2f*') || !cookie.includes('acl=')) {
    return true;
  }
  const aclPrefix = extractClientAclPrefix(cookie);
  if (!aclPrefix) return true;
  const path = getClientUrlPath(streamUrl);
  return Boolean(path && path.startsWith(aclPrefix));
}

function isWildcardClientCookie(cookie?: string | null): boolean {
  if (!cookie) return false;
  return cookie.includes('acl=/*') || cookie.includes('acl=%2f*') || !cookie.includes('acl=');
}

function extractStarClientCookieBundle(starChannels: Channel[]) {
  let validWildcard = '';
  let validWildcardExp = 0;
  let bestValidCookie = '';
  let bestValidExp = 0;
  let newestWildcard = '';
  let newestWildcardExp = 0;
  let newestStarCookie = '';
  let newestStarExp = 0;
  const recentCutoffMs = Date.now() - 24 * 60 * 60 * 1000;

  for (const ch of Array.isArray(starChannels) ? starChannels : []) {
    if (!ch) continue;
    const rawUrl = String(ch.url || ch.stream_url || '').trim();
    const tok = extractTokenString(ch.cookie) || extractTokenString(rawUrl);
    if (!tok) continue;
    const expNum = getClientCookieExpNum(tok);
    const isFresh = !isCookieExpired(tok);
    const isWild = isWildcardClientCookie(tok);

    if (isFresh) {
      if (isWild && expNum >= validWildcardExp) {
        validWildcard = tok;
        validWildcardExp = expNum;
      }
      if (expNum >= bestValidExp) {
        bestValidCookie = tok;
        bestValidExp = expNum;
      }
    }
    if (expNum * 1000 >= recentCutoffMs) {
      if (isWild && expNum >= newestWildcardExp) {
        newestWildcard = tok;
        newestWildcardExp = expNum;
      }
      if (expNum >= newestStarExp) {
        newestStarCookie = tok;
        newestStarExp = expNum;
      }
    }
  }

  return {
    validWildcard,
    bestValidCookie,
    newestWildcard,
    newestStarCookie,
    fallbackCookie: validWildcard || bestValidCookie || newestWildcard || newestStarCookie
  };
}

function normalizeClientChannelKey(name?: string | null): string {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function commitSfCookieMap(map: SfClientCookieMap, compactEntries?: Array<[string, string, string, string, string]>): boolean {
  if (!map || map.count === 0) return false;
  if (compactEntries && compactEntries.length > 0) {
    map.compactEntries = compactEntries;
  }
  sfCookieMap = map;
  const staleGlobal = readStaleCookieFromCache();
  const effectiveCookie = staleGlobal || map.wildcardCookie || map.fallbackCookie || '';
  staticChannels = syncAllChannelsWithCookie(effectiveCookie, staticChannels);
  if (cachedGioChannels.length > 0) {
    cachedGioChannels = syncAllChannelsWithCookie(effectiveCookie, cachedGioChannels);
  }
  notifyCookieUpdated(effectiveCookie || '__sf_map_updated__');
  if (compactEntries && compactEntries.length > 0 && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SF_M3U_CACHE_KEY, JSON.stringify({
        ts: Date.now(),
        maxExp: map.maxExp,
        wildcardCookie: map.wildcardCookie,
        fallbackCookie: map.fallbackCookie,
        entries: compactEntries
      }));
    } catch {}
  }
  return true;
}

function buildCompactSfMapFromEntries(
  rawEntries: Array<[string, string, string, string, string]>,
  tsOverride?: number,
  allowRecentExpired = false
): { map: SfClientCookieMap; compactEntries: Array<[string, string, string, string, string]> } {
  const map: SfClientCookieMap = {
    byBaseUrl: new Map(),
    byPath: new Map(),
    byAclPrefix: new Map(),
    byRawId: new Map(),
    byNormName: new Map(),
    wildcardCookie: '',
    fallbackCookie: '',
    compactEntries: [],
    count: 0,
    maxExp: 0,
    updatedAt: tsOverride || Date.now()
  };
  const compactEntries: Array<[string, string, string, string, string]> = [];
  const upsert = (target: Map<string, SfClientCookieEntry>, key: string, entry: SfClientCookieEntry) => {
    if (!key) return;
    const existing = target.get(key);
    if (!existing || entry.expNum >= existing.expNum) {
      target.set(key, entry);
    }
  };

  const recentCutoffMs = Date.now() - 24 * 60 * 60 * 1000;
  let bestFreshCookie = '';
  let bestFreshExp = 0;
  let bestRecentCookie = '';
  let bestRecentExp = 0;

  for (const row of rawEntries) {
    if (!Array.isArray(row) || row.length < 4) continue;
    const rawUrl = String(row[0] || '').trim();
    const rawId = String(row[1] || '').trim().toLowerCase();
    const normName = String(row[2] || '').trim().toLowerCase();
    const tok = extractTokenString(row[3]) || extractTokenString(rawUrl);
    const licenseKey = String(row[4] || '').trim();
    if (!rawUrl || rawUrl.toLowerCase().includes('slivcdn.com')) continue;
    if (!tok) continue;
    const expNum = getClientCookieExpNum(tok);
    const isFresh = !isCookieExpired(tok);
    const isRecent = allowRecentExpired && expNum > 0 && expNum * 1000 >= recentCutoffMs;
    if (!isFresh && !isRecent) continue;

    const [keyIdPart = '', keyPart = ''] = licenseKey.includes(':') ? licenseKey.split(':') : ['', ''];
    const entry: SfCookieEntryCompat = {
      cookie: tok,
      expires: expNum ? String(expNum) : '',
      expNum,
      aclPrefix: extractClientAclPrefix(tok),
      url: rawUrl,
      rawId,
      key_id: keyIdPart,
      keyId: keyIdPart,
      key: keyPart,
      licenseKey
    };

    upsert(map.byBaseUrl, rawUrl.split('?')[0].toLowerCase().replace(/\/+$/, ''), entry);
    upsert(map.byPath, getClientUrlPath(rawUrl), entry);
    if (entry.aclPrefix && entry.aclPrefix !== '/') {
      upsert(map.byAclPrefix, entry.aclPrefix, entry);
    }
    if (rawId) {
      upsert(map.byRawId, rawId, entry);
    }
    if (normName) {
      upsert(map.byNormName, normName, entry);
    }
    if (!map.wildcardCookie && isFresh && isWildcardClientCookie(tok)) {
      map.wildcardCookie = tok;
    }
    if (isFresh && expNum >= bestFreshExp) {
      bestFreshCookie = tok;
      bestFreshExp = expNum;
    }
    if (expNum >= bestRecentExp) {
      bestRecentCookie = tok;
      bestRecentExp = expNum;
    }
    if (expNum > map.maxExp) {
      map.maxExp = expNum;
    }
    compactEntries.push([rawUrl, rawId, normName, tok, licenseKey]);
    map.count++;
  }

  map.fallbackCookie = map.wildcardCookie || bestFreshCookie || bestRecentCookie || '';
  map.compactEntries = compactEntries;
  return { map, compactEntries };
}

type SfCookieEntryCompat = SfClientCookieEntry;

function mergeStarChannelsIntoSfMap(starChannels: Channel[], persistCache = true): string {
  if (!Array.isArray(starChannels) || starChannels.length === 0) {
    return sfCookieMap?.fallbackCookie || '';
  }
  const starRows: Array<[string, string, string, string, string]> = [];
  for (const ch of starChannels) {
    const rawUrl = String(ch?.url || ch?.stream_url || '').trim();
    if (!rawUrl || rawUrl.toLowerCase().includes('slivcdn.com')) continue;
    const tok = extractTokenString(ch.cookie) || extractTokenString(rawUrl);
    if (!tok) continue;
    const rawId = String((ch as any).raw_id || '').trim().toLowerCase();
    const normName = normalizeClientChannelKey(ch.name);
    const licenseKey = String(ch.licenseKey || (ch.key_id && ch.key ? `${ch.key_id}:${ch.key}` : '') || '');
    starRows.push([rawUrl.split('?')[0], rawId, normName, tok, licenseKey]);
  }
  if (starRows.length > 0) {
    const mergedRows = [...(sfCookieMap?.compactEntries || []), ...starRows];
    const { map, compactEntries } = buildCompactSfMapFromEntries(mergedRows, Date.now(), true);
    if (map.count > 0) {
      commitSfCookieMap(map, persistCache ? compactEntries : undefined);
    }
  }
  return extractStarClientCookieBundle(starChannels).fallbackCookie || sfCookieMap?.fallbackCookie || '';
}

function processSfCookiesJsonPayload(payload: any, persistCache = true): boolean {
  if (!payload || typeof payload !== 'object') return false;
  let rows: Array<[string, string, string, string, string]> = [];
  if (Array.isArray(payload.entries) && payload.entries.length > 0) {
    rows = payload.entries;
  } else if (payload.byBaseUrl && typeof payload.byBaseUrl === 'object') {
    for (const [baseUrl, info] of Object.entries<any>(payload.byBaseUrl)) {
      if (info && info.cookie) {
        rows.push([baseUrl, String(info.rawId || ''), '', String(info.cookie), '']);
      }
    }
  }
  if (rows.length === 0) return false;
  const { map, compactEntries } = buildCompactSfMapFromEntries(rows, payload.updatedAt || payload.ts, true);
  if (map.count === 0) return false;
  return commitSfCookieMap(map, persistCache ? compactEntries : undefined);
}

function processSfM3UText(text: string, persistCache = true): boolean {
  if (!text || (!text.includes('#EXTINF:') && !text.includes('#EXTM3U'))) {
    return false;
  }
  const parsed = parseM3U(text, 'General', 'sf-');
  const rows: Array<[string, string, string, string, string]> = [];

  for (const ch of parsed) {
    const rawUrl = String(ch.url || ch.stream_url || '').trim();
    if (!rawUrl || rawUrl.toLowerCase().includes('slivcdn.com')) continue;
    const tok = extractTokenString(ch.cookie) || extractTokenString(rawUrl);
    if (!tok || isCookieExpired(tok)) continue;
    const rawId = String((ch as any).raw_id || '').trim().toLowerCase();
    const normName = normalizeClientChannelKey(ch.name);
    const licenseKey = String(ch.licenseKey || (ch.key_id && ch.key ? `${ch.key_id}:${ch.key}` : '') || '');
    rows.push([rawUrl.split('?')[0], rawId, normName, tok, licenseKey]);
  }

  const { map, compactEntries } = buildCompactSfMapFromEntries(rows);
  if (map.count === 0) return false;
  lastSfM3uText = text;
  return commitSfCookieMap(map, persistCache ? compactEntries : undefined);
}

function findSfEntryForClientChannel(ch?: Partial<Channel> | null, overrideUrl?: string): SfClientCookieEntry | null {
  if (!sfCookieMap || sfCookieMap.count === 0) return null;
  const rawUrl = String(overrideUrl || ch?.url || ch?.stream_url || '').trim();
  const lowerUrl = rawUrl.toLowerCase();
  if (!rawUrl || lowerUrl.includes('slivcdn.com')) return null;

  const chTok = extractTokenString(ch?.cookie) || extractTokenString(rawUrl);
  const chExp = getClientCookieExpNum(chTok);
  const chExpired = !chTok || isCookieExpired(chTok);
  const isEntryUsable = (entry?: SfClientCookieEntry | null): entry is SfClientCookieEntry => {
    if (!entry) return false;
    if (!isCookieExpired(entry.cookie)) return true;
    return chExpired && entry.expNum > chExp;
  };

  const baseKey = rawUrl.split('?')[0].toLowerCase().replace(/\/+$/, '');
  const byBase = sfCookieMap.byBaseUrl.get(baseKey);
  if (isEntryUsable(byBase)) return byBase;

  const urlPath = getClientUrlPath(rawUrl);
  if (urlPath) {
    const byPath = sfCookieMap.byPath.get(urlPath);
    if (isEntryUsable(byPath)) return byPath;

    for (const [prefix, entry] of sfCookieMap.byAclPrefix.entries()) {
      if (urlPath.startsWith(prefix) && isEntryUsable(entry)) {
        return entry;
      }
    }
  }

  const rawId = String((ch as any)?.raw_id || ch?.id || '').replace(/^(?:jio|jiostb)-/i, '').trim().toLowerCase();
  if (rawId) {
    const byId = sfCookieMap.byRawId.get(rawId);
    if (isEntryUsable(byId) && clientAclMatchesUrl(byId.cookie, rawUrl)) {
      return byId;
    }
  }

  const normName = normalizeClientChannelKey(ch?.name);
  if (normName) {
    const byName = sfCookieMap.byNormName.get(normName);
    if (isEntryUsable(byName) && clientAclMatchesUrl(byName.cookie, rawUrl)) {
      return byName;
    }
  }

  return null;
}

export function getSfChannelCookie(channel?: Partial<Channel> | null, rawUrl?: string): string {
  const entry = findSfEntryForClientChannel(channel, rawUrl);
  if (!entry) return '';
  const chTok = extractTokenString(channel?.cookie) || extractTokenString(rawUrl || channel?.url || channel?.stream_url);
  const chExp = getClientCookieExpNum(chTok);
  if (!isCookieExpired(entry.cookie) || ((!chTok || isCookieExpired(chTok)) && entry.expNum > chExp)) {
    return entry.cookie;
  }
  return '';
}

export function getStarFallbackCookie(): string {
  return (
    extractStarClientCookieBundle(cachedStarClientChannels).fallbackCookie ||
    sfCookieMap?.fallbackCookie ||
    ''
  );
}

export function hasFreshSfCookieMap(): boolean {
  return Boolean(sfCookieMap && sfCookieMap.count > 0 && (sfCookieMap.maxExp * 1000 > Date.now() || Boolean(sfCookieMap.fallbackCookie)));
}

function getCandidateApiBases(): string[] {
  if (isStaticNoBackend()) return [];
  const sampleResolved = getApiUrl('/api/health');
  const netlifyPrefix = sampleResolved.startsWith('/.netlify/functions/api/')
    ? '/.netlify/functions/api'
    : '';
  const baseFromApi = sampleResolved.includes('/api/health')
    ? sampleResolved.slice(0, sampleResolved.indexOf('/api/health')).replace(/\/$/, '')
    : '';
  const bases = [baseFromApi, netlifyPrefix, ''];
  if (DEFAULT_CLOUDRUN_BACKEND && !isStaticNoBackend()) {
    bases.push(DEFAULT_CLOUDRUN_BACKEND.replace(/\/+$/, ''));
  }
  return [...new Set(bases)];
}

async function fetchSfCookieUpdate(forceRefresh = false): Promise<boolean> {
  try {
    await ensureBackendResolved();
  } catch {}

  const bases = getCandidateApiBases();
  const qs = forceRefresh ? `refresh=true&_=${Date.now()}` : `_=${Date.now()}`;
  const toUrl = (base: string, ep: string) =>
    base.endsWith('/.netlify/functions/api')
      ? `${base}${ep.replace(/^\/api\//, '/')}`
      : `${base}${ep}`;

  // 1. Try compact JSON endpoint (/api/sf-cookies) first (works across Cloud Run + Netlify)
  for (const base of bases) {
    try {
      const url = toUrl(base, `/api/sf-cookies?${qs}`);
      const r = await fetch(url, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (r.ok && ct.includes('application/json')) {
        const json = await r.json();
        if (processSfCookiesJsonPayload(json, true)) {
          return true;
        }
      }
    } catch {}
  }

  // 2. Try playlist text endpoints (/api/sf-m3u and /api/playlist.php)
  for (const base of bases) {
    for (const ep of [`/api/sf-m3u?${qs}`, `/api/playlist.php?${qs}`]) {
      try {
        const r = await fetch(toUrl(base, ep), { signal: AbortSignal.timeout(12000), cache: 'no-store' });
        if (r.ok) {
          const text = await r.text();
          if (processSfM3UText(text, true)) {
            return true;
          }
        }
      } catch {}
    }
  }

  // 3. Fallback: hydrate cookie map directly from live main playlist cookie.json + Star section channels (Data.json)
  try {
    const [jioJsonList, starList] = await Promise.all([
      JIO_PLUS_JSON_URL
        ? fetch(`${JIO_PLUS_JSON_URL}${JIO_PLUS_JSON_URL.includes('?') ? '&' : '?'}_=${Date.now()}`, { signal: AbortSignal.timeout(8000) })
            .then(r => (r.ok ? r.json() : null))
            .then(d => (d ? parseJioPlusData(d) : []))
            .catch(() => [])
        : Promise.resolve([]),
      fetchStarChannels(forceRefresh).catch(() => [])
    ]);
    if (jioJsonList.length > 0) {
      mergeStarChannelsIntoSfMap(jioJsonList, true);
    }
    if (starList.length > 0) {
      mergeStarChannelsIntoSfMap(starList, true);
    }
    if (sfCookieMap && sfCookieMap.count > 0) {
      return true;
    }
  } catch {}

  return false;
}

export async function initSfCookieCache(forceRefresh = false): Promise<void> {
  if (inFlightSfM3uPromise && !forceRefresh) {
    return inFlightSfM3uPromise;
  }

  const run = (async () => {
    // Try cache first — instant load (supports both compact entries & legacy raw text cache)
    if (!forceRefresh && typeof localStorage !== 'undefined') {
      try {
        const cached = localStorage.getItem(SF_M3U_CACHE_KEY);
        if (cached) {
          const parsedCache = JSON.parse(cached);
          const isFreshTs = Boolean(parsedCache?.ts && Date.now() - parsedCache.ts < SF_M3U_CACHE_TTL);
          const hydrated = parsedCache?.entries
            ? processSfCookiesJsonPayload(parsedCache, false)
            : (parsedCache?.text ? processSfM3UText(parsedCache.text, false) : false);
          if (isFreshTs && hydrated) {
            // Silently refresh in background
            fetchSfCookieUpdate(false).catch(() => {});
            return;
          }
        }
      } catch {}
    }

    // No fresh cache — fetch fresh
    const updated = await fetchSfCookieUpdate(forceRefresh);
    if (updated) return;

    // Try stale cache as fallback if live fetch failed
    if (typeof localStorage !== 'undefined') {
      try {
        const cached = localStorage.getItem(SF_M3U_CACHE_KEY);
        if (cached) {
          const parsedCache = JSON.parse(cached);
          if (parsedCache?.entries) {
            processSfCookiesJsonPayload(parsedCache, false);
          } else if (parsedCache?.text) {
            processSfM3UText(parsedCache.text, false);
          }
        }
      } catch {}
    }
  })().finally(() => {
    inFlightSfM3uPromise = null;
  });

  inFlightSfM3uPromise = run;
  return run;
}

export function onCookieUpdated(listener: (cookie: string) => void): () => void {
  cookieListeners.add(listener);
  return () => {
    cookieListeners.delete(listener);
  };
}

function notifyCookieUpdated(cookie: string) {
  if (!cookie) return;
  cookieListeners.forEach(fn => {
    try { fn(cookie); } catch {}
  });
}

function saveCookieToCache(cookie: string) {
  if (!cookie || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(COOKIE_CACHE_KEY, JSON.stringify({ cookie, ts: Date.now() }));
    localStorage.setItem('jio_live_cookie', cookie);
  } catch {}
}

function readStaleCookieFromCache(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    const raw = localStorage.getItem(COOKIE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.cookie) return String(parsed.cookie);
    }
  } catch {}
  try {
    return localStorage.getItem('jio_live_cookie') || localStorage.getItem('jio_cookie') || '';
  } catch {
    return '';
  }
}

async function fetchLiveCookieFromSources(): Promise<string> {
  if (inFlightCookiePromise) {
    return inFlightCookiePromise;
  }

  inFlightCookiePromise = (async () => {
    // Auto-refresh per-channel pl.php sf_m3u_cache alongside global wildcard sources
    initSfCookieCache(true).catch(() => {});
    try {
      await ensureBackendResolved();
    } catch {}

    // 1. Try candidate backend real-time endpoints first (8s timeout)
    for (const base of getCandidateApiBases()) {
      try {
        const cookieUrl = base.endsWith('/.netlify/functions/api')
          ? `${base}/jio-cookie?refresh=true&_=${Date.now()}`
          : `${base}/api/jio-cookie?refresh=true&_=${Date.now()}`;
        const res = await axios.get(cookieUrl, { timeout: 8000 });
        const candidateCookie = String(res.data?.cookie || '').trim();
        const candidateExp = getClientCookieExpNum(candidateCookie);
        if (candidateCookie && (!isCookieExpired(candidateCookie) || candidateExp * 1000 >= Date.now() - 24 * 60 * 60 * 1000)) {
          saveCookieToCache(candidateCookie);
          syncAllChannelsWithCookie(candidateCookie);
          notifyCookieUpdated(candidateCookie);
          return candidateCookie;
        }
      } catch {}
    }

    // 2. Direct fetch from known cookie sources with 8s timeout
    const sources = [
      JIO_COOKIES_URL,
      COOKIE_PRIMARY
    ].filter(Boolean);

    for (const src of sources) {
      try {
        const sep = src.includes('?') ? '&' : '?';
        const res = await axios.get(`${src}${sep}_=${Date.now()}`, { timeout: 8000 });
        const { cookie } = extractCookieFromData(res.data);
        if (cookie && !isCookieExpired(cookie)) {
          saveCookieToCache(cookie);
          syncAllChannelsWithCookie(cookie);
          notifyCookieUpdated(cookie);
          return cookie;
        }
      } catch {}
    }

    // 3. Fallback: extract live wildcard __hdnea__ from JIO_STB_M3U_URL
    if (JIO_STB_M3U_URL) {
      try {
        const sep = JIO_STB_M3U_URL.includes('?') ? '&' : '?';
        const r = await axios.get(`${JIO_STB_M3U_URL}${sep}_=${Date.now()}`, { timeout: 8000 });
        if (typeof r.data === 'string' && (r.data.includes('#EXTM3U') || r.data.includes('#EXTINF:'))) {
          const stbChannels = parseJioStbM3U(r.data);
          for (const ch of stbChannels) {
            const c = ch.cookie || '';
            if (c && c.includes('acl=/*') && !isCookieExpired(c)) {
              saveCookieToCache(c);
              syncAllChannelsWithCookie(c);
              notifyCookieUpdated(c);
              return c;
            }
          }
        }
      } catch {}
    }

    // 4. Fallback: extract working cookie & per-channel tokens from Star section channels (Data.json)
    try {
      const starChannels = await fetchStarChannels(false).catch(() => []);
      if (starChannels.length > 0) {
        const starCookie = mergeStarChannelsIntoSfMap(starChannels, true);
        if (starCookie) {
          saveCookieToCache(starCookie);
          syncAllChannelsWithCookie(starCookie);
          notifyCookieUpdated(starCookie);
          return starCookie;
        }
      }
    } catch {}

    return '';
  })().finally(() => {
    inFlightCookiePromise = null;
  });

  return inFlightCookiePromise;
}

export async function fetchPrimaryCookie(forceRefresh = false): Promise<string> {
  // Always keep sf_m3u_cache (pl.php & Star per-channel cookies) synchronized cache-first
  const sfInitPromise = initSfCookieCache(forceRefresh).catch(() => {});

  // Try cache first — instant load (< 15 min & not expired), silently refresh in background
  if (!forceRefresh && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(COOKIE_CACHE_KEY);
      if (raw) {
        const { cookie, ts } = JSON.parse(raw);
        if (cookie && ts && (Date.now() - ts < COOKIE_CACHE_TTL) && !isCookieExpired(cookie)) {
          await sfInitPromise;
          // Silently refresh in background
          fetchLiveCookieFromSources().catch(() => {});
          return cookie;
        }
      }
      const legacySaved = localStorage.getItem('jio_live_cookie');
      if (legacySaved && !isCookieExpired(legacySaved)) {
        await sfInitPromise;
        fetchLiveCookieFromSources().catch(() => {});
        return legacySaved;
      }
    } catch {}
  }

  // No fresh cache — fetch fresh live cookie
  try {
    const [fresh] = await Promise.all([
      fetchLiveCookieFromSources(),
      sfInitPromise
    ]);
    if (fresh) {
      return fresh;
    }
  } catch (e) {
    console.warn('Live cookie fetch failed, using stale cache fallback:', e);
  }

  // Try stale cache as fallback
  return readStaleCookieFromCache();
}

export function syncAllChannelsWithCookie(cookieStr: string, channelList: Channel[] = staticChannels): Channel[] {
  if (!Array.isArray(channelList) || channelList.length === 0) return channelList;
  const rawPassedCookie = (cookieStr && cookieStr !== '__sf_map_updated__') ? cookieStr : '';
  const cleanWildcardCookie = (
    rawPassedCookie &&
    !isCookieExpired(rawPassedCookie) &&
    isWildcardClientCookie(rawPassedCookie)
  ) ? rawPassedCookie : (sfCookieMap?.wildcardCookie || '');

  const fallbackStarCookie =
    cleanWildcardCookie ||
    rawPassedCookie ||
    extractStarClientCookieBundle(cachedStarClientChannels).fallbackCookie ||
    sfCookieMap?.fallbackCookie ||
    '';

  const fallbackExpNum = getClientCookieExpNum(fallbackStarCookie);

  if (!cleanWildcardCookie && !fallbackStarCookie && !hasFreshSfCookieMap()) return channelList;

  let hasChanges = false;
  const updatedList = channelList.map(ch => {
    const grp = String(ch.group || ch.category || '').toLowerCase();
    const srcStr = String((ch as any).source || '').toLowerCase();
    const idStr = String(ch.id || '').toLowerCase();
    const rawUrl = String(ch.url || ch.stream_url || '');
    const streamUrlLower = rawUrl.toLowerCase();
    if (streamUrlLower.includes('slivcdn.com') || streamUrlLower.includes('sflex.fun') || streamUrlLower.includes('sflex.live') || isHotstarChannel(ch) || streamUrlLower.includes('hotstar.com')) {
      return ch;
    }
    if (isStarChannel(ch) && ch.cookie && !isCookieExpired(ch.cookie)) {
      return ch;
    }

    // 1. Prefer exact ACL-matched live token from sfCookieMap (pl.php + Star Data.json)
    const sfEntry = findSfEntryForClientChannel(ch, rawUrl);
    if (sfEntry) {
      const currentToken = extractTokenString(ch.cookie) || extractTokenString(rawUrl);
      const currentExp = getClientCookieExpNum(currentToken);
      const shouldUpgrade =
        !currentToken ||
        (isCookieExpired(currentToken) && sfEntry.expNum > currentExp) ||
        (!isCookieExpired(sfEntry.cookie) && sfEntry.expNum > currentExp);
      const needsDrm = !ch.licenseKey && Boolean(sfEntry.licenseKey);

      if (shouldUpgrade || needsDrm) {
        const inlineTok = extractTokenString(rawUrl);
        const updatedUrl = (shouldUpgrade && inlineTok) ? replaceTokenInStreamUrl(rawUrl, sfEntry.cookie) : ch.url;
        const updatedStreamUrl = (shouldUpgrade && ch.stream_url && extractTokenString(ch.stream_url))
          ? replaceTokenInStreamUrl(ch.stream_url, sfEntry.cookie)
          : (updatedUrl || ch.stream_url);
        hasChanges = true;
        return {
          ...ch,
          url: updatedUrl,
          stream_url: updatedStreamUrl,
          cookie: shouldUpgrade ? sfEntry.cookie : ch.cookie,
          cookie_expires: shouldUpgrade ? sfEntry.expires : (ch as any).cookie_expires,
          key_id: needsDrm ? sfEntry.key_id : ch.key_id,
          keyId: needsDrm ? sfEntry.keyId : ch.keyId,
          key: needsDrm ? sfEntry.key : ch.key,
          licenseKey: needsDrm ? sfEntry.licenseKey : ch.licenseKey
        };
      }
      return ch;
    }

    const isJioOrSony =
      isGioMainChannel(ch) ||
      grp.includes('jio') ||
      grp.includes('sony') ||
      srcStr === 'sony' ||
      srcStr === 'jio' ||
      srcStr === 'jiostb' ||
      idStr.startsWith('jio-') ||
      idStr.startsWith('jiostb-') ||
      idStr.startsWith('sony-');

    if (!isJioOrSony) return ch;

    const currentToken = extractTokenString(ch.cookie) || extractTokenString(rawUrl);
    const currentExp = getClientCookieExpNum(currentToken);
    const currentExpired = !currentToken || isCookieExpired(currentToken);

    let chosenFallback = '';
    if (cleanWildcardCookie) {
      if ((srcStr === 'jiostb' || streamUrlLower.includes('jiotvpllive') || streamUrlLower.includes('jiotvmblive')) && !currentExpired) {
        return ch;
      }
      chosenFallback = cleanWildcardCookie;
    } else if (fallbackStarCookie && currentExpired && (!currentToken || fallbackExpNum > currentExp)) {
      chosenFallback = fallbackStarCookie;
    }

    if (!chosenFallback || (ch.cookie === chosenFallback && (!extractTokenString(rawUrl) || extractTokenString(rawUrl) === chosenFallback))) {
      return ch;
    }

    const chosenExpMatch = chosenFallback.match(/exp=(\d+)/);
    const chosenExpires = chosenExpMatch ? chosenExpMatch[1] : '';
    const inlineTok = extractTokenString(rawUrl);
    const updatedUrl = inlineTok ? replaceTokenInStreamUrl(rawUrl, chosenFallback) : ch.url;
    const updatedStreamUrl = (ch.stream_url && extractTokenString(ch.stream_url))
      ? replaceTokenInStreamUrl(ch.stream_url, chosenFallback)
      : (updatedUrl || ch.stream_url);

    hasChanges = true;
    return {
      ...ch,
      url: updatedUrl,
      stream_url: updatedStreamUrl,
      cookie: chosenFallback,
      cookie_expires: chosenExpires || (ch as any).cookie_expires
    };
  });
  return hasChanges ? updatedList : channelList;
}

export async function fetchAllChannelsCookieRealtime(): Promise<{ cookie: string; expires: string; timestamp: number }> {
  const cookie = await fetchPrimaryCookie(true);
  const expMatch = cookie.match(/exp=(\d+)/);
  const expires = expMatch ? expMatch[1] : '';
  staticChannels = syncAllChannelsWithCookie(cookie, staticChannels);
  return {
    cookie,
    expires,
    timestamp: Date.now()
  };
}

export function parsePrimeVideoM3U(m3uText: any): Channel[] {
  return parsePrimeVideoPayload(m3uText);
}

export async function fetchPrimeVideoChannels(): Promise<Channel[]> {
  // 1. Try local backend
  if (!isStaticNoBackend()) {
    try {
      const res = await axios.get(getApiUrl('/api/prime-video'), { timeout: 8000 });
      const primeList = res.data?.channels || (Array.isArray(res.data) ? res.data : []);
      if (Array.isArray(primeList) && primeList.length > 0) {
        return primeList;
      }
    } catch (e) {
      console.warn("Backend /api/prime-video fetch failed, trying direct feed fetch:", e);
    }
  }

  // 2. Direct fetch from PRIME_VIDEO_M3U_URL
  if (PRIME_VIDEO_M3U_URL) {
    try {
      const sep = PRIME_VIDEO_M3U_URL.includes('?') ? '&' : '?';
      const res = await axios.get(`${PRIME_VIDEO_M3U_URL}${sep}_=${Date.now()}`, { timeout: 12000 });
      const parsed = parsePrimeVideoPayload(res.data);
      if (parsed.length > 0) {
        return parsed;
      }
    } catch (e) {
      console.warn("Direct fetch from PRIME_VIDEO_M3U_URL failed:", e);
    }
  }
  return [];
}

export function parseFancodeData(rawJson: any): Channel[] {
  const rawMatches = rawJson?.matches || rawJson?.Matches || (Array.isArray(rawJson) ? rawJson : []);
  if (!Array.isArray(rawMatches) || rawMatches.length === 0) return [];

  const globalHeaders = (rawJson && typeof rawJson.headers === 'object' && rawJson.headers) ? rawJson.headers : {};
  const defaultReferer = String(globalHeaders.Referer || globalHeaders.referer || "https://www.fancode.com/").trim();
  const defaultUserAgent = String(globalHeaders['User-Agent'] || globalHeaders['user-agent'] || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36").trim();

  const matchIdCounts = new Map<string, number>();
  for (const m of rawMatches) {
    const idKey = String(m?.match_id || m?.id || '').trim();
    if (idKey) {
      matchIdCounts.set(idKey, (matchIdCounts.get(idKey) || 0) + 1);
    }
  }

  const usedIds = new Set<string>();

  const parsed = rawMatches.map((m: any, idx: number) => {
    let rawTitle = String(m.match_name || m.title || m.event_name || m.synopsis || '').trim();
    if (!rawTitle && m.tournament) {
      rawTitle = String(m.tournament).trim();
    }
    if (!rawTitle) {
      rawTitle = `FanCode Match ${idx + 1}`;
    }

    const eventCat = String(m.event_category || m.sport || m.category || "Cricket").trim();
    const matchId = String(m.match_id || m.id || `fc-${idx + 1}`).trim();
    const coverImage = String(
      m.src ||
      m.image ||
      m.image_cdn?.BG_IMAGE ||
      m.image_cdn?.APP ||
      m.image_cdn?.TATAPLAY ||
      m.image_cdn?.CLOUDFARE ||
      m.logo ||
      m.banner ||
      m.ThumbnailStandard ||
      ""
    ).trim();
    const rawStatus = String(m.status || m.Status || "LIVE").trim().toUpperCase();
    const language = String(m.STREAMING_CDN?.language || m.language || "").trim();

    let streamUrl = "";
    let cookie = "";

    // 1. Legacy auto_streams object format (when populated with stream resolution keys)
    if (m.auto_streams && !Array.isArray(m.auto_streams) && typeof m.auto_streams === 'object') {
      const eng = m.auto_streams.ENGLISH;
      const hin = m.auto_streams.HINDI;
      const streamObj = eng || hin || Object.values(m.auto_streams)[0] as any;
      if (streamObj && typeof streamObj === 'object') {
        cookie = String(streamObj.cookie || "");
        if (streamObj.streams && typeof streamObj.streams === 'object') {
          streamUrl = String(
            streamObj.streams["1080p"] ||
            streamObj.streams["720p"] ||
            streamObj.streams["540p"] ||
            streamObj.streams["480p"] ||
            streamObj.streams["360p"] ||
            streamObj.streams["240p"] ||
            Object.values(streamObj.streams)[0] || ""
          ).trim();
        }
      }
    }

    // 2. streams object format (sportlink-fancode10.pages.dev/fan.json)
    if (!streamUrl && m.streams && typeof m.streams === 'object') {
      const sObj = m.streams as Record<string, any>;
      const priorityKeys = [
        'primary',
        'Primary_Playback_URL',
        'fancode_cdn',
        'fancode_bd_cdn',
        'fancode_np_cdn',
        'fancode_lk_cdn'
      ];
      for (const key of priorityKeys) {
        const val = typeof sObj[key] === 'string' ? sObj[key].trim() : '';
        if (val && /^https?:\/\//i.test(val)) {
          streamUrl = val;
          break;
        }
      }
      if (!streamUrl) {
        for (const val of Object.values(sObj)) {
          if (typeof val === 'string' && /^https?:\/\//i.test(val.trim())) {
            streamUrl = val.trim();
            break;
          }
        }
      }
      if (!streamUrl && sObj.backup && typeof sObj.backup === 'object') {
        for (const val of Object.values(sObj.backup)) {
          if (typeof val === 'string' && /^https?:\/\//i.test(val.trim())) {
            streamUrl = val.trim();
            break;
          }
        }
      }
    }

    // 3. New fancode2.json STREAMING_CDN object format
    if (!streamUrl && m.STREAMING_CDN && typeof m.STREAMING_CDN === 'object') {
      const cdn = m.STREAMING_CDN as Record<string, any>;
      const priorityKeys = [
        'Primary_Playback_URL',
        'fancode_cdn',
        'dai_google_cdn',
        'cloudfront_cdn',
        'Akamai_cdn',
        'sony_cdn',
        'fancode_bd_cdn',
        'fancode_np_cdn',
        'fancode_lk_cdn'
      ];
      for (const key of priorityKeys) {
        const val = typeof cdn[key] === 'string' ? cdn[key].trim() : '';
        if (val && /^https?:\/\//i.test(val)) {
          streamUrl = val;
          break;
        }
      }
      if (!streamUrl) {
        for (const val of Object.values(cdn)) {
          if (typeof val === 'string' && /^https?:\/\//i.test(val.trim())) {
            streamUrl = val.trim();
            break;
          }
        }
      }
    }

    // 4. Direct URL fields fallback
    if (!streamUrl) {
      streamUrl = String(m.adfree_url || m.stream_url || m.dai_url || m.url || "").trim();
    }

    if (!streamUrl && m.akamai_m3u8_hex) {
      try {
        const hex = String(m.akamai_m3u8_hex);
        let str = '';
        for (let i = 0; i < hex.length; i += 2) {
          str += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
        }
        const urls = str.match(/https?:\/\/[^\s\r\n]+/g);
        if (urls && urls.length > 0) {
          streamUrl = urls.find(u => u.includes('1080p.m3u8')) || urls[urls.length - 1] || urls[0];
        }
      } catch {}
    }

    if (!streamUrl && m.google_m3u8_hex) {
      try {
        const hex = String(m.google_m3u8_hex);
        let str = '';
        for (let i = 0; i < hex.length; i += 2) {
          str += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
        }
        const urls = str.match(/https?:\/\/[^\s\r\n]+/g);
        if (urls && urls.length > 0) {
          streamUrl = urls.find(u => u.includes('1080p.m3u8')) || urls[urls.length - 1] || urls[0];
        }
      } catch {}
    }

    if (!cookie && streamUrl.includes('hdntl=')) {
      const match = streamUrl.match(/(hdntl=[^&]+)/);
      if (match) {
        cookie = match[1];
      }
    }

    const status = (rawStatus === 'UPCOMING' || rawStatus === 'NOT_STARTED')
      ? 'UPCOMING'
      : (streamUrl ? 'LIVE' : 'UPCOMING');
    const startTime = String(m.start_time || m.time || m.startTime || "").trim();

    const processedUrl = streamUrl ? processFancodeUrl(streamUrl) : '';
    const hasMultiLang = (matchIdCounts.get(matchId) || 0) > 1;
    const displayName = (hasMultiLang && language && !rawTitle.toLowerCase().includes(language.toLowerCase()))
      ? `${rawTitle} (${language})`
      : rawTitle;

    const langSlug = language ? `-${language.toLowerCase().replace(/[^a-z0-9]+/g, '')}` : '';
    let uniqueId = hasMultiLang && langSlug ? `fc-${matchId}${langSlug}` : `fc-${matchId}`;
    let counter = 1;
    while (usedIds.has(uniqueId)) {
      counter++;
      uniqueId = `fc-${matchId}${langSlug}-${counter}`;
    }
    usedIds.add(uniqueId);

    const itemHeaders = (m.headers && typeof m.headers === 'object') ? m.headers : {};
    const matchReferer = String(itemHeaders.Referer || itemHeaders.referer || m.referer || m.Referer || defaultReferer).trim();
    const matchUserAgent = String(itemHeaders['User-Agent'] || itemHeaders['user-agent'] || m['user-agent'] || m.userAgent || m['User-Agent'] || defaultUserAgent).trim();

    return {
      id: uniqueId,
      match_id: matchId,
      name: displayName,
      stream_url: processedUrl,
      url: processedUrl,
      logo: coverImage,
      cookie,
      category: "FC",
      group: "FC",
      event_category: eventCat,
      language: language || undefined,
      status,
      startTime,
      source: "fc",
      referer: matchReferer,
      userAgent: matchUserAgent
    };
  }).filter((c: any) => c.name && (c.stream_url || c.status === 'UPCOMING'));

  parsed.sort((a: any, b: any) => {
    const aLive = a.status === 'LIVE' && Boolean(a.stream_url) ? 0 : 1;
    const bLive = b.status === 'LIVE' && Boolean(b.stream_url) ? 0 : 1;
    return aLive - bLive;
  });

  return parsed;
}

export function parseFancodeM3U(m3uText: string): Channel[] {
  if (!m3uText || typeof m3uText !== 'string') return [];
  const rawFc = parseM3U(m3uText, 'FC', 'fc-');
  return rawFc.map((c, idx) => {
    const rawStreamUrl = c.stream_url || c.url || '';
    const processedUrl = processFancodeUrl(rawStreamUrl);
    const parsedCat = c.event_category || (c.category && c.category !== 'FC' ? c.category : '') || (c.group && c.group !== 'FC' ? c.group : '');
    return {
      ...c,
      id: c.id ? (c.id.startsWith('fc-') ? c.id : `fc-${c.id}`) : `fc-${idx + 1}`,
      stream_url: processedUrl,
      url: processedUrl,
      category: 'FC',
      group: 'FC',
      source: 'fc',
      event_category: parsedCat || 'Sports',
      language: c.language || 'English',
      status: 'LIVE',
      referer: c.referer || 'https://fancode.com/',
      userAgent: c.userAgent || 'ReactNativeVideo/9.11.1 (Linux;Android 13) AndroidXMedia3/1.6.1'
    };
  });
}

export async function fetchFancodeChannels(): Promise<Channel[]> {
  const sanitizeFcList = (list: any[]): Channel[] => {
    return list.map((c: any) => {
      const proxied = processFancodeUrl(c.stream_url || c.url || '');
      return {
        ...c,
        stream_url: proxied,
        url: proxied,
        category: 'FC',
        group: 'FC',
        source: 'fc'
      };
    });
  };

  // 1. Backend /api/fancode fetch (fetches primary FANCODE_JSON_URL server-side without CORS restrictions)
  if (!isStaticNoBackend()) {
    try {
      const res = await axios.get(getApiUrl('/api/fancode'), { timeout: 10000 });
      const fcList = res.data?.channels || (Array.isArray(res.data) ? res.data : []);
      if (Array.isArray(fcList) && fcList.length > 0) {
        return sanitizeFcList(fcList);
      }
    } catch (e) {
      console.warn("Backend /api/fancode fetch failed, trying direct sources:", e);
    }
  }

  // 2. Direct fetch from FANCODE_JSON_URL (primary JSON)
  if (FANCODE_JSON_URL) {
    try {
      const sep = FANCODE_JSON_URL.includes('?') ? '&' : '?';
      const res = await axios.get(`${FANCODE_JSON_URL}${sep}_=${Date.now()}`, { timeout: 12000 });
      const parsed = parseFancodeData(res.data);
      if (parsed.length > 0) {
        return sanitizeFcList(parsed);
      }
    } catch (e) {
      console.warn("Direct fetch from FANCODE_JSON_URL failed, trying fallbacks:", e);
    }
  }

  // 3. Direct fetch from FANCODE_M3U_URL fallback
  if (FANCODE_M3U_URL) {
    try {
      const sep = FANCODE_M3U_URL.includes('?') ? '&' : '?';
      const res = await axios.get(`${FANCODE_M3U_URL}${sep}_=${Date.now()}`, { timeout: 12000 });
      if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
        const parsed = parseFancodeM3U(res.data);
        if (parsed.length > 0) {
          return sanitizeFcList(parsed);
        }
      }
    } catch (e) {
      console.warn("Direct fetch from FANCODE_M3U_URL failed, trying fallback:", e);
    }
  }

  // 4. Direct fetch from FANCODE_JSON_FALLBACK_URL
  if (FANCODE_JSON_FALLBACK_URL) {
    try {
      const sep = FANCODE_JSON_FALLBACK_URL.includes('?') ? '&' : '?';
      const res = await axios.get(`${FANCODE_JSON_FALLBACK_URL}${sep}_=${Date.now()}`, { timeout: 12000 });
      const parsed = parseFancodeData(res.data);
      if (parsed.length > 0) {
        return sanitizeFcList(parsed);
      }
    } catch (e) {
      console.warn("Direct fetch from FANCODE_JSON_FALLBACK_URL failed:", e);
    }
  }
  return [];
}

const OTT_POSTER_CACHE_KEY = 'streamlive_ott_poster_cache_v1';
const ottPosterMemory = new Map<string, string>();
const ottPosterMisses = new Set<string>();
let ottPosterPersistTimer: ReturnType<typeof setTimeout> | null = null;

if (typeof localStorage !== 'undefined') {
  try {
    const raw = localStorage.getItem(OTT_POSTER_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.startsWith('http')) {
            ottPosterMemory.set(k, v);
          }
        }
      }
    }
  } catch {}
}

function ottTitleCacheKey(title: string): string {
  return String(title || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '').trim();
}

function schedulePersistOttPosters() {
  if (typeof localStorage === 'undefined') return;
  if (ottPosterPersistTimer) clearTimeout(ottPosterPersistTimer);
  ottPosterPersistTimer = setTimeout(() => {
    ottPosterPersistTimer = null;
    try {
      const entries = Array.from(ottPosterMemory.entries()).slice(-1500);
      localStorage.setItem(OTT_POSTER_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {}
  }, 600);
}

export function getCachedOttLogo(title?: string): string {
  const key = ottTitleCacheKey(title || '');
  if (!key) return '';
  return ottPosterMemory.get(key) || '';
}

export function markOttLogoFailed(title?: string, badUrl?: string): void {
  const key = ottTitleCacheKey(title || '');
  if (!key) return;
  if (!badUrl || ottPosterMemory.get(key) === badUrl) {
    ottPosterMemory.delete(key);
    ottPosterMisses.add(key);
    schedulePersistOttPosters();
  }
}

const pendingOttLogoCallbacks = new Map<string, { rawTitle: string; cbs: Set<(url: string) => void> }>();
const inFlightOttLogoKeys = new Set<string>();
let ottLogoFlushTimer: ReturnType<typeof setTimeout> | null = null;

async function fetchItunesFallbackLogo(rawTitle: string): Promise<string> {
  const cand = buildOttTitleCandidates(rawTitle)[0];
  if (!cand) return '';
  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cand)}&media=movie&country=in&limit=3`, {
      signal: AbortSignal.timeout(3000)
    });
    if (!res.ok) return '';
    const data = await res.json();
    const first = Array.isArray(data?.results) ? data.results.find((r: any) => r?.artworkUrl100) : null;
    if (!first) return '';
    const normCand = ottTitleCacheKey(cand);
    const normTrack = ottTitleCacheKey(String(first.trackName || ''));
    if (!normTrack || (!normTrack.includes(normCand) && !normCand.includes(normTrack))) return '';
    return optimizeOttPosterUrl(String(first.artworkUrl100));
  } catch {
    return '';
  }
}

async function flushOttLogoQueue() {
  ottLogoFlushTimer = null;
  if (pendingOttLogoCallbacks.size === 0) return;

  const batchEntries = Array.from(pendingOttLogoCallbacks.entries()).slice(0, 20);
  const titlesToFetch: string[] = [];
  const keyByTitle = new Map<string, string>();
  const callbacksByKey = new Map<string, Set<(url: string) => void>>();

  for (const [key, item] of batchEntries) {
    pendingOttLogoCallbacks.delete(key);
    if (inFlightOttLogoKeys.has(key)) continue;
    inFlightOttLogoKeys.add(key);
    titlesToFetch.push(item.rawTitle);
    keyByTitle.set(item.rawTitle, key);
    callbacksByKey.set(key, item.cbs);
  }

  if (pendingOttLogoCallbacks.size > 0) {
    ottLogoFlushTimer = setTimeout(flushOttLogoQueue, 20);
  }

  if (titlesToFetch.length === 0) return;

  const resolvedByTitle: Record<string, string> = {};
  let backendOk = false;

  if (!isStaticNoBackend()) {
    try {
      await ensureBackendResolved();
      if (!isStaticNoBackend()) {
        const res = await axios.get(getApiUrl(`/api/ott-logos?titles=${encodeURIComponent(titlesToFetch.join('||'))}`), {
          timeout: 6500
        });
        const map = res.data?.logos;
        if (map && typeof map === 'object') {
          backendOk = true;
          for (const [t, u] of Object.entries(map)) {
            if (typeof u === 'string' && u.startsWith('http')) {
              resolvedByTitle[t] = u;
            }
          }
        }
      }
    } catch {}
  }

  if (!backendOk) {
    await Promise.allSettled(
      titlesToFetch.slice(0, 6).map(async t => {
        const u = await fetchItunesFallbackLogo(t);
        if (u) resolvedByTitle[t] = u;
      })
    );
  }

  let savedAny = false;
  for (const rawTitle of titlesToFetch) {
    const key = keyByTitle.get(rawTitle)!;
    inFlightOttLogoKeys.delete(key);
    const url = resolvedByTitle[rawTitle] || '';
    if (url) {
      ottPosterMemory.set(key, url);
      savedAny = true;
      const cbs = callbacksByKey.get(key);
      if (cbs) {
        cbs.forEach(cb => {
          try { cb(url); } catch {}
        });
      }
    } else {
      ottPosterMisses.add(key);
    }
  }
  if (savedAny) schedulePersistOttPosters();
}

export function requestOttMovieLogo(title: string, onResolved: (url: string) => void): () => void {
  const cleanTitle = String(title || '').trim();
  const key = ottTitleCacheKey(cleanTitle);
  if (!key) return () => {};

  const cached = ottPosterMemory.get(key);
  if (cached) {
    onResolved(cached);
    return () => {};
  }
  if (ottPosterMisses.has(key) || inFlightOttLogoKeys.has(key)) {
    return () => {};
  }

  let entry = pendingOttLogoCallbacks.get(key);
  if (!entry) {
    entry = { rawTitle: cleanTitle, cbs: new Set() };
    pendingOttLogoCallbacks.set(key, entry);
  }
  entry.cbs.add(onResolved);

  if (!ottLogoFlushTimer) {
    ottLogoFlushTimer = setTimeout(flushOttLogoQueue, 35);
  }

  return () => {
    entry?.cbs.delete(onResolved);
  };
}

export async function fetchOttChannels(): Promise<Channel[]> {
  const hydrateOttList = (list: Channel[]): Channel[] =>
    list.map(c => {
      const cleaned = normalizeFastClientLogoUrl(c.logo);
      const logo = cleaned || getCachedOttLogo(c.name) || '';
      return logo === c.logo ? c : { ...c, logo };
    });

  // 1. Try local backend /api/ott
  if (!isStaticNoBackend()) {
    try {
      const res = await axios.get(getApiUrl('/api/ott'), { timeout: 10000 });
      const ottList = res.data?.channels || (Array.isArray(res.data) ? res.data : []);
      if (Array.isArray(ottList) && ottList.length > 0) {
        return hydrateOttList(ottList);
      }
    } catch (e) {
      console.warn("Backend /api/ott fetch failed, trying direct M3U fetch:", e);
    }
  }

  // 2. Direct fetch from OTT_MOVIES_M3U_URL
  if (OTT_MOVIES_M3U_URL) {
    try {
      const res = await axios.get(OTT_MOVIES_M3U_URL, { timeout: 15000 });
      if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
        const parsed = parseOttM3U(res.data);
        if (parsed.length > 0) {
          return hydrateOttList(parsed);
        }
      }
    } catch (e) {
      console.warn("Direct fetch from OTT_MOVIES_M3U_URL failed:", e);
    }
  }
  return [];
}

export function parseWillowMatchData(rawJson: any): Channel[] {
  const rawMatches = rawJson?.Matches || rawJson?.matches || (Array.isArray(rawJson) ? rawJson : []);
  if (!Array.isArray(rawMatches) || rawMatches.length === 0) return [];

  return rawMatches.map((m: any, idx: number) => {
    const rawTitle = String(m.title || m.synopsis || `Willow Match ${idx + 1}`).trim();
    const matchId = String(m.match_id || `match-${idx + 1}`).trim();

    let streamUrl = '';
    if (typeof m.stream_url_alpha === 'string') {
      streamUrl = m.stream_url_alpha.trim();
    } else if (m.stream_url_alpha && typeof m.stream_url_alpha === 'object') {
      streamUrl = m.stream_url_alpha["Amazon Server"] || 
                  m.stream_url_alpha["Akamai Server"] || 
                  m.stream_url_alpha["Fistly Server"] || 
                  m.stream_url_alpha["Cloudfront Server 1"] ||
                  m.stream_url_alpha["Cloudfront Server 2"] ||
                  Object.values(m.stream_url_alpha).find(v => typeof v === 'string' && (v.startsWith('http://') || v.startsWith('https://'))) as string || '';
    }
    if (!streamUrl) {
      if (typeof m.stream_url_bravo === 'string') {
        streamUrl = m.stream_url_bravo.trim();
      } else if (m.stream_url_bravo && typeof m.stream_url_bravo === 'object') {
        streamUrl = m.stream_url_bravo["Amazon Server"] || 
                    m.stream_url_bravo["Akamai Server"] || 
                    m.stream_url_bravo["Fistly Server"] || 
                    m.stream_url_bravo["Cloudfront Server 1"] ||
                    m.stream_url_bravo["Cloudfront Server 2"] ||
                    Object.values(m.stream_url_bravo).find(v => typeof v === 'string' && (v.startsWith('http://') || v.startsWith('https://'))) as string || '';
      }
    }

    const drmKey = String(m.drm_key || '').trim();
    let validKeyId = '';
    let validKey = '';
    if (drmKey.includes(':')) {
      const parts = drmKey.split(':');
      validKeyId = parts[0]?.trim() || '';
      validKey = parts[1]?.trim() || '';
    }

    const licenseKey = (validKeyId && validKey) ? `${validKeyId}:${validKey}` : '';
    const coverImage = String(m.cover_image || m.image || m.logo || '').trim();
    const status = String(m.status || (streamUrl ? 'LIVE' : 'UPCOMING')).toUpperCase();
    const time = String(m.time || '').trim();

    return {
      id: `willow-${matchId}`,
      match_id: matchId,
      name: rawTitle,
      stream_url: streamUrl,
      url: streamUrl,
      key_id: validKeyId,
      keyId: validKeyId,
      key: validKey,
      licenseKey,
      logo: coverImage,
      category: 'Willow Match',
      group: 'Willow Match',
      event_category: 'Cricket',
      status,
      startTime: time,
      source: 'willowmatch'
    };
  }).filter((c: any) => c.name);
}

export async function fetchWillowMatchChannels(): Promise<Channel[]> {
  // 1. Try local backend
  if (!isStaticNoBackend()) {
    try {
      const res = await axios.get(getApiUrl('/api/willow-match'), { timeout: 8000 });
      const willowList = res.data?.channels || (Array.isArray(res.data) ? res.data : []);
      if (Array.isArray(willowList) && willowList.length > 0) {
        return willowList;
      }
      if (res.data && typeof res.data === 'object' && (res.data.Matches || res.data.matches)) {
        const parsedRaw = parseWillowMatchData(res.data);
        if (parsedRaw.length > 0) return parsedRaw;
      }
    } catch (e) {
      console.warn("Backend /api/willow-match fetch failed, trying direct JSON fetch:", e);
    }
  }

  // 2. Direct fetch from WILLOW_MATCH_JSON_URL
  if (WILLOW_MATCH_JSON_URL) {
    try {
      const res = await axios.get(WILLOW_MATCH_JSON_URL, { timeout: 12000 });
      return parseWillowMatchData(res.data);
    } catch (e) {
      console.warn("Direct fetch from WILLOW_MATCH_JSON_URL failed:", e);
    }
  }
  return [];
}

export function parseTapmadData(rawJson: any): Channel[] {
  const rawMatches = rawJson?.Matches || rawJson?.matches || (Array.isArray(rawJson) ? rawJson : []);
  if (!Array.isArray(rawMatches) || rawMatches.length === 0) return [];

  return rawMatches.map((m: any, idx: number) => {
    const rawTitle = String(m.VideoName || m.title || m.synopsis || `Tapmad Match ${idx + 1}`).trim();
    const matchId = String(m.EntityId || m.id || `tapmad-${idx + 1}`).trim();
    const streamUrl = String(m.stream_url || m.url || '').trim();
    const rawStatus = String(m.Status || m.status || (streamUrl ? 'LIVE' : 'UPCOMING')).trim();
    const statusUpper = rawStatus.toUpperCase();
    const status = statusUpper === 'LIVE' ? 'LIVE' : (statusUpper === 'UPCOMING' ? 'UPCOMING' : (streamUrl ? 'LIVE' : 'UPCOMING'));
    const coverImage = String(m.ThumbnailStandard || m.ThumbnailTV || m.image || m.logo || '').trim();
    const categoryName = String(m.CategoryName || m.event_category || 'Tapmad').trim();
    const stageName = String(m.StageName || '').trim();
    const eventStartDate = String(m.EventStartDate || m.time || '').trim();

    return {
      id: `tapmad-${matchId}`,
      match_id: matchId,
      name: stageName ? `${rawTitle} (${stageName})` : rawTitle,
      stream_url: streamUrl,
      url: streamUrl,
      logo: coverImage,
      category: 'Tapmad',
      group: 'Tapmad',
      event_category: categoryName,
      status,
      startTime: eventStartDate || stageName,
      source: 'tapmad'
    };
  }).filter((c: any) => c.name);
}

export async function fetchTapmadChannels(): Promise<Channel[]> {
  // 1. Try local backend
  if (!isStaticNoBackend()) {
    try {
      const res = await axios.get(getApiUrl('/api/tapmad'), { timeout: 8000 });
      const tapmadList = res.data?.channels || (Array.isArray(res.data) ? res.data : []);
      if (Array.isArray(tapmadList) && tapmadList.length > 0 && tapmadList[0]?.source === 'tapmad') {
        return tapmadList;
      }
      if (res.data && typeof res.data === 'object') {
        const parsedRaw = parseTapmadData(res.data);
        if (parsedRaw.length > 0) return parsedRaw;
      }
    } catch (e) {
      console.warn("Backend /api/tapmad fetch failed, trying direct JSON fetch:", e);
    }
  }

  // 2. Direct fetch from TAPMAD_JSON_URL with fallback
  if (TAPMAD_JSON_URL) {
    try {
      const res = await axios.get(TAPMAD_JSON_URL, { timeout: 12000 });
      return parseTapmadData(res.data);
    } catch (e) {
      if (TAPMAD_JSON_FALLBACK_URL) {
        try {
          const fbRes = await axios.get(TAPMAD_JSON_FALLBACK_URL, { timeout: 12000 });
          return parseTapmadData(fbRes.data);
        } catch (fbErr) {
          console.warn("Direct fetch from TAPMAD_JSON_URL and fallback failed:", fbErr);
        }
      } else {
        console.warn("Direct fetch from TAPMAD_JSON_URL failed:", e);
      }
    }
  }
  return [];
}

export function parseStarData(rawJson: any): Channel[] {
  const rawList = Array.isArray(rawJson)
    ? rawJson
    : (rawJson && Array.isArray(rawJson.channels) ? rawJson.channels : []);
  if (!Array.isArray(rawList) || rawList.length === 0) return [];

  return rawList
    .map((ch: any, idx: number) => {
      const rawId = String(ch?.id ?? idx + 1).trim();
      const name = String(ch?.name || ch?.title || `Star Channel ${idx + 1}`).trim();
      const streamUrl = String(ch?.stream_url || ch?.url || ch?.mpd_url || '').trim();
      if (!name || !streamUrl) return null;

      const cookie = String(ch?.cookie || '').trim();
      const expMatch = cookie.match(/exp=(\d+)/);
      const cookieExpires = ch?.cookie_expire
        ? String(ch.cookie_expire)
        : (expMatch && expMatch[1] ? expMatch[1] : '');

      const keyId = String(ch?.key_id || ch?.keyId || ch?.kid || '').trim();
      const key = String(ch?.key || ch?.key_data || '').trim();

      const pairSet = new Set<string>();
      if (Array.isArray(ch?.sportlink)) {
        for (const entry of ch.sportlink) {
          const p = String(entry || '').trim();
          if (p.includes(':')) pairSet.add(p);
        }
      }
      if (keyId && key) {
        pairSet.add(`${keyId}:${key}`);
      }
      const sportlink = Array.from(pairSet);
      const licenseKey = (keyId && key)
        ? [`${keyId}:${key}`, ...sportlink.filter(p => p !== `${keyId}:${key}`)].join(',')
        : sportlink.join(',');

      return {
        id: rawId.toLowerCase().startsWith('star-') ? rawId : `star-${rawId}`,
        raw_id: rawId,
        name,
        logo: normalizeFastClientLogoUrl(String(ch?.logo || ch?.logo_url || ch?.image || '')),
        stream_url: streamUrl,
        url: streamUrl,
        cookie,
        ...(cookieExpires ? { cookie_expires: cookieExpires } : {}),
        ...(keyId ? { key_id: keyId, keyId } : {}),
        ...(key ? { key } : {}),
        ...(licenseKey ? { licenseKey } : {}),
        ...(sportlink.length > 0 ? { sportlink } : {}),
        category: 'Star',
        group: 'Star',
        event_category: 'Sports',
        source: 'star'
      } as Channel;
    })
    .filter((c): c is Channel => Boolean(c));
}

let cachedStarClientChannels: Channel[] = [];
let lastStarClientFetch = 0;
let inFlightStarClientPromise: Promise<Channel[]> | null = null;
const STAR_CLIENT_CACHE_KEY = 'streamlive_star_cache_v1';

export async function fetchStarChannels(forceRefresh = false): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedStarClientChannels.length > 0 && now - lastStarClientFetch < 60_000) {
    return cachedStarClientChannels;
  }

  if (!forceRefresh && cachedStarClientChannels.length === 0 && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STAR_CLIENT_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.channels) && parsed.channels.length > 0 && parsed.ts && now - parsed.ts < 5 * 60_000) {
          cachedStarClientChannels = parsed.channels.map(hydrateChannelFields);
          lastStarClientFetch = parsed.ts;
          return cachedStarClientChannels;
        }
      }
    } catch {}
  }

  if (!forceRefresh && inFlightStarClientPromise) {
    return inFlightStarClientPromise;
  }

  const persistStarCache = (channels: Channel[]) => {
    cachedStarClientChannels = channels;
    lastStarClientFetch = Date.now();
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STAR_CLIENT_CACHE_KEY, JSON.stringify({ ts: lastStarClientFetch, channels }));
      } catch {}
    }
  };

  const run = (async (): Promise<Channel[]> => {
    // 1. Direct fetch from STAR_JSON_URL (https://sportlink-tv10.pages.dev/Data.json) and/or warm backend /api/star
    try {
      await ensureBackendResolved();
      if (!isStaticNoBackend()) {
        const res = await axios.get(getApiUrl(`/api/star?${forceRefresh ? 'refresh=true&' : ''}_=${Date.now()}`), { timeout: 6500 });
        const rawList = res.data?.channels || (Array.isArray(res.data) ? res.data : []);
        if (Array.isArray(rawList) && rawList.length > 0) {
          const mapped = ensureUniqueChannelIds(rawList.map(hydrateChannelFields).map((c: Channel) => ({
            ...c,
            id: String(c.id || '').toLowerCase().startsWith('star-') ? c.id : `star-${c.id}`,
            category: 'Star',
            group: 'Star',
            source: 'star'
          })));
          persistStarCache(mapped);
          return mapped;
        }
      }
    } catch (e) {
      console.warn('Backend /api/star fetch failed, trying direct STAR_JSON_URL:', e);
    }

    if (STAR_JSON_URL) {
      try {
        const sep = STAR_JSON_URL.includes('?') ? '&' : '?';
        const res = await axios.get(`${STAR_JSON_URL}${sep}_=${Date.now()}`, { timeout: 10000 });
        const parsed = ensureUniqueChannelIds(parseStarData(res.data));
        if (parsed.length > 0) {
          persistStarCache(parsed);
          return parsed;
        }
      } catch (e) {
        console.warn('Direct fetch from STAR_JSON_URL failed:', e);
      }
    }

    return cachedStarClientChannels;
  })();

  if (forceRefresh) return run;
  inFlightStarClientPromise = run.finally(() => {
    inFlightStarClientPromise = null;
  });
  return inFlightStarClientPromise;
}


export function parseSonyData(data: any): Channel[] {
  const list = parseJsonSafely(data);
  return list.map((ch: any, idx: number) => {
    const rawName = String(ch.name || ch.title || `Sony Channel ${idx + 1}`).trim();
    const safeNameId = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const rawId = ch.id ? String(ch.id) : `json-${idx + 1}-${safeNameId}`;
    const stream_url = ch.mpd_url || ch.stream_url || ch.streamUrl || ch.url || '';
    const keyId = String(ch.keyId || ch.KeyId || ch.key_id || ch.kid || '').trim();
    const key = String(ch.key || ch.Key || ch.key_data || '').trim();
    const validKey = (key && key !== 'undefined' && key !== 'null') ? key : '';
    const validKeyId = (keyId && keyId !== 'undefined' && keyId !== 'null') ? keyId : '';
    const licenseKey = (validKeyId && validKey) ? `${validKeyId}:${validKey}` : String(ch.licenseKey || '');

    let event_category = 'Entertainment';
    const lowerName = rawName.toLowerCase();
    if (lowerName.includes('sport') || lowerName.includes('ten') || lowerName.includes('six')) {
      event_category = 'Sports';
    } else if (lowerName.includes('max') || lowerName.includes('pix') || lowerName.includes('wah') || lowerName.includes('pal') || lowerName.includes('cinema')) {
      event_category = 'Movies';
    } else if (lowerName.includes('earth') || lowerName.includes('bbc') || lowerName.includes('discovery')) {
      event_category = 'Infotainment';
    } else if (lowerName.includes('yay') || lowerName.includes('animax') || lowerName.includes('kids')) {
      event_category = 'Kids & Anime';
    } else if (lowerName.includes('sab') || lowerName.includes('set') || lowerName.includes('marathi') || lowerName.includes('aath')) {
      event_category = 'Entertainment';
    }

    let language = 'Hindi';
    if (lowerName.includes('tamil')) language = 'Tamil';
    else if (lowerName.includes('telugu')) language = 'Telugu';
    else if (lowerName.includes('kannada')) language = 'Kannada';
    else if (lowerName.includes('malayalam')) language = 'Malayalam';
    else if (lowerName.includes('bengali') || lowerName.includes('aath')) language = 'Bengali';
    else if (lowerName.includes('marathi')) language = 'Marathi';
    else if (lowerName.includes('english') || lowerName.includes('pix') || lowerName.includes('animax')) language = 'English';

    return {
      id: `sony-${rawId}`,
      name: rawName,
      stream_url,
      url: stream_url,
      key_id: validKeyId,
      keyId: validKeyId,
      key: validKey,
      licenseKey,
      logo: String(ch.logo || ch.logo_url || ch.image || ''),
      category: 'Sony Sports Liv',
      group: 'Sony Sports Liv',
      source: 'sony',
      event_category,
      language,
      cookie: '',
      cookie_url: ch.cookies || JIO_COOKIES_URL
    };
  }).filter((c: any) => c.name && c.stream_url);
}

let cachedSonyClientChannels: Channel[] = [];
let lastSonyClientFetch = 0;
let inFlightSonyClientPromise: Promise<Channel[]> | null = null;

const sortClientSonySportsFirst = (list: Channel[]): Channel[] => {
  const getPriority = (name: string) => {
    const l = String(name || '').toLowerCase();
    if (l.includes('ten 1') || l.includes('sports 1')) return 1;
    if (l.includes('ten 2') || l.includes('sports 2')) return 2;
    if (l.includes('ten 3') || l.includes('sports 3')) return 3;
    if (l.includes('ten 4') || l.includes('sports 4')) return l.includes('tamil') ? 4 : (l.includes('telugu') ? 5 : 6);
    if (l.includes('ten 5') || l.includes('sports 5')) return 7;
    if (l.includes('sport') || l.includes('ten ')) return 8;
    return 20;
  };
  return [...list].sort((a, b) => (getPriority(a.name) - getPriority(b.name)) || a.name.localeCompare(b.name));
};

export async function fetchSonyChannels(forceRefresh = true): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedSonyClientChannels.length > 0 && now - lastSonyClientFetch < 25_000) {
    return cachedSonyClientChannels;
  }
  if (!forceRefresh && inFlightSonyClientPromise) {
    return inFlightSonyClientPromise;
  }

  const run = (async (): Promise<Channel[]> => {
    // 1. Live fetch via backend /api/sony (validates live tokens and avoids expired HTTP 403 streams)
    try {
      await ensureBackendResolved();
      if (!isStaticNoBackend()) {
        const apiUrl = getApiUrl(`/api/sony?force=${forceRefresh ? 'true' : 'false'}&_=${Date.now()}`);
        const apiRes = await axios.get(apiUrl, { timeout: 10000 });
        const list = Array.isArray(apiRes.data?.channels)
          ? apiRes.data.channels
          : (Array.isArray(apiRes.data) ? apiRes.data : []);
        if (list.length > 0) {
          const unique = ensureUniqueChannelIds(list);
          cachedSonyClientChannels = unique;
          lastSonyClientFetch = Date.now();
          return unique;
        }
      }
    } catch (e) {
      console.warn("Backend /api/sony live fetch failed, falling back to direct SONY_M3U_URL:", e);
    }

    // 2. Direct live fallback from SONY_M3U_URL (only use if tokens are not expired)
    if (SONY_M3U_URL) {
      try {
        const sep = SONY_M3U_URL.includes('?') ? '&' : '?';
        const res = await axios.get(`${SONY_M3U_URL}${sep}_=${Date.now()}`, { timeout: 6000 });
        if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
          const parsed = parseSonyM3U(res.data).filter(c => {
            const u = c.stream_url || c.url || '';
            const expMatch = u.match(/exp=(\d{9,11})/) || String(c.cookie || '').match(/exp=(\d{9,11})/);
            if (expMatch && Number(expMatch[1]) * 1000 <= Date.now() + 60_000) return false;
            return Boolean(u);
          });
          if (parsed.length > 0) {
            const unique = ensureUniqueChannelIds(sortClientSonySportsFirst(parsed));
            cachedSonyClientChannels = unique;
            lastSonyClientFetch = Date.now();
            return unique;
          }
        }
      } catch (e) {
        console.warn("Live fetch from SONY_M3U_URL failed:", e);
      }
    }

    // 3. Direct live fallback from GIO_M3U_URL if both /api/sony and SONY_M3U_URL fail/expire
    if (GIO_M3U_URL) {
      try {
        const sep = GIO_M3U_URL.includes('?') ? '&' : '?';
        const res = await axios.get(`${GIO_M3U_URL}${sep}_=${Date.now()}`, { timeout: 2500 });
        if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
          const parsed = parseM3U(res.data, 'General', 'gio-');
          const seen = new Set<string>();
          const sonyFromGio = parsed
            .filter(c => {
              const u = c.stream_url || c.url || '';
              if (!u || !/\bsony\b/i.test(String(c.name || ''))) return false;
              const expMatch = String(c.cookie || u).match(/exp=(\d{9,11})/);
              if (expMatch && Number(expMatch[1]) * 1000 <= Date.now() + 60_000) return false;
              const key = String(c.name || '').toLowerCase().replace(/\bhd\b|\bsd\b/g, '').replace(/[^a-z0-9]+/g, '');
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            })
            .map(c => ({
              ...c,
              id: `sony-${String(c.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
              category: 'Sony',
              group: 'Sony',
              source: 'sony',
              event_category: /sport|ten\s/i.test(String(c.name || '')) ? 'Sports' : 'Entertainment'
            }));
          if (sonyFromGio.length > 0) {
            const unique = ensureUniqueChannelIds(sortClientSonySportsFirst(sonyFromGio));
            cachedSonyClientChannels = unique;
            lastSonyClientFetch = Date.now();
            return unique;
          }
        }
      } catch (e) {
        console.warn("Direct GIO_M3U_URL fallback for Sony failed:", e);
      }
    }

    return cachedSonyClientChannels;
  })();

  if (forceRefresh) return run;
  inFlightSonyClientPromise = run.finally(() => {
    inFlightSonyClientPromise = null;
  });
  return inFlightSonyClientPromise;
}

export async function fetchLiveSonyChannelLink(channel: Channel): Promise<{ channel: Channel; allSony: Channel[] }> {
  const liveList = await fetchSonyChannels(true);
  if (!liveList || liveList.length === 0) {
    return { channel, allSony: [] };
  }

  const normalize = (s?: string) => String(s || '')
    .toLowerCase()
    .replace(/\bsony\s+liv\s+sports\b/g, 'sony sports ten')
    .replace(/\bsony\s+sports\s+(?!ten\b)/g, 'sony sports ten ')
    .replace(/[^a-z0-9]+/g, '');
  const normalizeLoose = (s?: string) => normalize(s).replace(/hd$|sd$/g, '');
  const getPathBase = (u?: string) => {
    try {
      return new URL(String(u || '')).pathname.toLowerCase();
    } catch {
      return String(u || '').split('?')[0].toLowerCase();
    }
  };

  const targetId = String(channel.id || '').toLowerCase();
  const targetName = normalize(channel.name);
  const targetLoose = normalizeLoose(channel.name);
  const targetPath = getPathBase(channel.url || channel.stream_url);

  const fresh =
    liveList.find(c => String(c.id || '').toLowerCase() === targetId) ||
    liveList.find(c => normalize(c.name) === targetName) ||
    liveList.find(c => normalizeLoose(c.name) === targetLoose) ||
    (targetPath ? liveList.find(c => getPathBase(c.url || c.stream_url) === targetPath) : undefined);

  if (!fresh) {
    return { channel, allSony: liveList };
  }

  return {
    channel: {
      ...channel,
      stream_url: fresh.stream_url || fresh.url || channel.stream_url,
      url: fresh.url || fresh.stream_url || channel.url,
      cookie: fresh.cookie !== undefined ? fresh.cookie : channel.cookie,
      key_id: fresh.key_id || fresh.keyId || channel.key_id,
      keyId: fresh.keyId || fresh.key_id || channel.keyId,
      key: fresh.key || channel.key,
      licenseKey: fresh.licenseKey || channel.licenseKey,
      referer: fresh.referer || channel.referer,
      origin: fresh.origin || channel.origin,
      userAgent: fresh.userAgent || channel.userAgent,
      logo: fresh.logo || channel.logo
    },
    allSony: liveList
  };
}

let cachedSonyLivClientChannels: Channel[] = [];
let lastSonyLivClientFetch = 0;
let inFlightSonyLivClientPromise: Promise<Channel[]> | null = null;

export async function fetchSonyLivChannels(forceRefresh = false): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedSonyLivClientChannels.length > 0 && now - lastSonyLivClientFetch < 30_000) {
    return cachedSonyLivClientChannels;
  }
  if (!forceRefresh && inFlightSonyLivClientPromise) {
    return inFlightSonyLivClientPromise;
  }

  // Helper to filter strictly live events with valid stream URLs
  const filterLiveOnly = (list: Channel[]): Channel[] => {
    return list.filter((c: Channel) => {
      const statusUpper = (c.status || 'LIVE').toUpperCase();
      const hasValidStream = Boolean(c.stream_url && c.stream_url !== 'upcoming-match');
      const isNotUpcoming = !c.name?.toLowerCase().startsWith('upcoming');
      const isNotLinearTv = !c.id?.startsWith('sony-') || c.id.startsWith('sonyliv-event-') || c.id.startsWith('sliv-');
      return statusUpper === 'LIVE' && hasValidStream && isNotUpcoming && isNotLinearTv;
    }).map(c => {
      const directUrl = String(c.stream_url || c.url || '').trim();
      return {
        ...c,
        stream_url: directUrl,
        url: directUrl,
        category: 'Sony Liv',
        group: 'Sony Liv',
        source: 'sonyliv',
        status: 'LIVE'
      };
    });
  };

  const run = (async (): Promise<Channel[]> => {
    // 1. Direct fetch strictly from SONYLIV_JSON_URL
    if (SONYLIV_JSON_URL) {
      try {
        const sep = SONYLIV_JSON_URL.includes('?') ? '&' : '?';
        const res = await axios.get(`${SONYLIV_JSON_URL}${sep}_=${Date.now()}`, { timeout: 8000 });
        const rawPayload = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
        if (rawPayload && (Array.isArray(rawPayload.matches) || Array.isArray(rawPayload))) {
          const out = ensureUniqueChannelIds(filterLiveOnly(parseSonyLivJson(rawPayload)));
          cachedSonyLivClientChannels = out;
          lastSonyLivClientFetch = Date.now();
          return out;
        }
      } catch (e) {
        console.warn("Direct fetch from SONYLIV_JSON_URL failed:", e);
      }
    }

    // 2. Backend /api/sonyliv fallback (also fetches strictly from SONYLIV_JSON_URL)
    try {
      await ensureBackendResolved();
      if (!isStaticNoBackend()) {
        const res = await axios.get(getApiUrl(`/api/sonyliv?${forceRefresh ? 'refresh=true&' : ''}_=${Date.now()}`), { timeout: 7000 });
        const list = res.data?.channels || res.data?.matches || (Array.isArray(res.data) ? res.data : []);
        if (Array.isArray(list)) {
          const out = ensureUniqueChannelIds(filterLiveOnly(list));
          cachedSonyLivClientChannels = out;
          lastSonyLivClientFetch = Date.now();
          return out;
        }
      }
    } catch (e) {
      console.warn("Backend /api/sonyliv fetch failed:", e);
    }

    return [];
  })();

  if (forceRefresh) return run;
  inFlightSonyLivClientPromise = run.finally(() => {
    inFlightSonyLivClientPromise = null;
  });
  return inFlightSonyLivClientPromise;
}


export async function fetchHotstarChannels(_forceRefresh = false): Promise<Channel[]> {
  return [];
}

let cachedZee5ClientChannels: Channel[] = [];
let lastZee5ClientFetch = 0;
let inFlightZee5ClientPromise: Promise<Channel[]> | null = null;

export async function fetchZee5Channels(forceRefresh = false): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedZee5ClientChannels.length > 0 && now - lastZee5ClientFetch < 60_000) {
    return cachedZee5ClientChannels;
  }
  if (!forceRefresh && inFlightZee5ClientPromise) {
    return inFlightZee5ClientPromise;
  }

  const run = (async (): Promise<Channel[]> => {
    // 1. Try local/configured backend /api/zee5 endpoint (warmed in RAM on server)
    try {
      await ensureBackendResolved();
      if (!isStaticNoBackend()) {
        const res = await axios.get(getApiUrl(`/api/zee5?${forceRefresh ? 'refresh=true&' : ''}_=${Date.now()}`), { timeout: 6000 });
        const list = res.data?.channels || res.data || [];
        if (Array.isArray(list) && list.length > 0) {
          const mapped = list.map((c: any) => ({
            ...c,
            id: c.id?.startsWith('zee5-') ? c.id : `zee5-${c.id}`,
            category: 'ZEE5',
            group: 'ZEE5',
            source: 'zee5'
          }));
          cachedZee5ClientChannels = mapped;
          lastZee5ClientFetch = Date.now();
          return mapped;
        }
      }
    } catch {}

    // 2. Direct fetch from ZEE5_M3U_URL
    if (ZEE5_M3U_URL) {
      try {
        const sep = ZEE5_M3U_URL.includes('?') ? '&' : '?';
        const zeeRes = await axios.get(`${ZEE5_M3U_URL}${sep}_=${Date.now()}`, { timeout: 10000 });
        if (typeof zeeRes.data === 'string' && (zeeRes.data.includes('#EXTM3U') || zeeRes.data.includes('#EXTINF:'))) {
          const parsed = parseM3U(zeeRes.data, 'ZEE5', 'zee5-').map(c => ({
            ...c,
            id: c.id.startsWith('zee5-') ? c.id : `zee5-${c.id}`,
            category: 'ZEE5',
            group: 'ZEE5',
            source: 'zee5'
          }));
          if (parsed.length > 0) {
            cachedZee5ClientChannels = parsed;
            lastZee5ClientFetch = Date.now();
            return parsed;
          }
        }
      } catch (err) {
        console.warn("Direct fetch from ZEE5_M3U_URL timed out or failed, using built-in Zee5 catalog:", err);
      }
    }

    // 3. Fallback offline & static catalog
    return DEFAULT_ZEE5_CHANNELS;
  })();

  if (forceRefresh) return run;
  inFlightZee5ClientPromise = run.finally(() => {
    inFlightZee5ClientPromise = null;
  });
  return inFlightZee5ClientPromise;
}

export function mergeChannelsIfChanged(prev: Channel[], incoming: Channel[]): Channel[] {
  if (!Array.isArray(incoming) || incoming.length === 0) return prev;
  if (!Array.isArray(prev) || prev.length === 0) return incoming;
  if (prev.length !== incoming.length) return incoming;

  const prevById = new Map<string, Channel>();
  for (let i = 0; i < prev.length; i++) {
    prevById.set(prev[i].id, prev[i]);
  }

  for (let i = 0; i < incoming.length; i++) {
    const nextCh = incoming[i];
    const oldCh = prevById.get(nextCh.id);
    if (!oldCh) return incoming;
    if (
      oldCh.url !== nextCh.url ||
      oldCh.stream_url !== nextCh.stream_url ||
      oldCh.cookie !== nextCh.cookie ||
      oldCh.key !== nextCh.key ||
      oldCh.keyId !== nextCh.keyId ||
      oldCh.key_id !== nextCh.key_id ||
      oldCh.licenseKey !== nextCh.licenseKey ||
      oldCh.name !== nextCh.name ||
      oldCh.status !== nextCh.status ||
      oldCh.startTime !== nextCh.startTime ||
      oldCh.logo !== nextCh.logo ||
      oldCh.group !== nextCh.group ||
      oldCh.category !== nextCh.category
    ) {
      return incoming;
    }
  }
  return prev;
}

export async function fetchPlaylistVersion(): Promise<{ version: number; updatedAt: number; count: number } | null> {
  if (isStaticNoBackend()) return null;
  try {
    const res = await axios.get(getApiUrl(`/api/playlist-version?_=${Date.now()}`), { timeout: 5000 });
    if (res.data && typeof res.data.version === 'number') {
      return {
        version: res.data.version,
        updatedAt: Number(res.data.updatedAt) || 0,
        count: Number(res.data.count) || 0
      };
    }
  } catch {}
  return null;
}

let inFlightFetchChannelsPromise: Promise<Channel[]> | null = null;

export async function fetchChannels(forceSync?: boolean): Promise<Channel[]> {
  if (!forceSync && inFlightFetchChannelsPromise) {
    return inFlightFetchChannelsPromise;
  }

  const runFetch = async (): Promise<Channel[]> => {
    // 1. Fetch single compact compressed /api/channels bundle immediately (never block playlist paint on health probe or remote cookie checks!)
    try {
      const buildChannelsPath = () => forceSync
        ? `/api/channels?compact=1&refresh=true&_=${Date.now()}`
        : `/api/channels?compact=1`;

      // Start cookie sync in background; onCookieUpdated in App.tsx applies updates when ready
      const cookiePromise = fetchPrimaryCookie(Boolean(forceSync)).catch(() => '');

      let apiResponseData: any = null;
      if (!isStaticNoBackend()) {
        const apiChannelsUrl = getApiUrl(buildChannelsPath());
        try {
          const res = await axios.get(apiChannelsUrl, { timeout: 12000 });
          if (Array.isArray(res.data)) {
            apiResponseData = res.data;
            markBackendAlive(apiChannelsUrl.includes('/.netlify/functions/api/'));
          }
        } catch {}

        if (!Array.isArray(apiResponseData)) {
          await ensureBackendResolved();
          if (!isStaticNoBackend()) {
            const resolvedUrl = getApiUrl(buildChannelsPath());
            if (resolvedUrl === apiChannelsUrl) {
              await new Promise(r => setTimeout(r, 400));
            }
            const retryRes = await axios.get(resolvedUrl, { timeout: 12000 });
            if (Array.isArray(retryRes.data)) {
              apiResponseData = retryRes.data;
              markBackendAlive(resolvedUrl.includes('/.netlify/functions/api/'));
            }
          }
        }
      }

      const rawBackendList = Array.isArray(apiResponseData) ? apiResponseData : [];
      if (rawBackendList.length > 0) {
        let channelData: Channel[] = rawBackendList.map(hydrateChannelFields);
        const liveCookie = readStaleCookieFromCache();
        void cookiePromise;

        // Populate individual feed caches from the /api/channels response so bgPromise/other callers skip duplicate requests!
        const backendSony = channelData.filter((c: any) => isSonyChannel(c));
        const backendZee = channelData.filter((c: any) => isZee5Channel(c));
        const backendSonyLiv = channelData.filter((c: any) => isSonyLivChannel(c));
        const backendGio = channelData.filter((c: any) => isGioMainChannel(c));
        const backendJioStb = channelData.filter((c: any) => isJioStbChannel(c));
        const backendTamilLocal = channelData.filter((c: any) => isTamilLocalChannel(c));
        const backendStar = channelData.filter((c: any) => isStarChannel(c));

        if (backendGio.length > 0) {
          cachedGioChannels = backendGio;
          lastGioFetch = Date.now();
        }
        if (backendSony.length > 0) {
          cachedSonyClientChannels = backendSony;
          lastSonyClientFetch = Date.now();
        }
        if (backendZee.length > 0) {
          cachedZee5ClientChannels = backendZee;
          lastZee5ClientFetch = Date.now();
        }
        if (backendSonyLiv.length > 0) {
          cachedSonyLivClientChannels = backendSonyLiv;
          lastSonyLivClientFetch = Date.now();
        }
        if (backendTamilLocal.length > 0) {
          cachedTamilLocalClientChannels = backendTamilLocal;
          lastTamilLocalClientFetch = Date.now();
        }
        if (backendStar.length > 0) {
          cachedStarClientChannels = backendStar;
          lastStarClientFetch = Date.now();
        }

        // Only backfill individually if /api/channels didn't include a core feed
        const missingPromises: Promise<void>[] = [];
        if (backendGio.length < 20) {
          missingPromises.push(fetchGioChannels(Boolean(forceSync)).then(list => { if (list.length > 0) channelData = [...list, ...channelData]; }).catch(() => {}));
        }
        if (backendJioStb.length < 20) {
          missingPromises.push(fetchJioStbChannels().then(list => { if (list.length > 0) channelData = [...channelData, ...list]; }).catch(() => {}));
        }
        if (backendSony.length === 0) {
          missingPromises.push(fetchSonyChannels(Boolean(forceSync)).then(list => { if (list.length > 0) channelData = [...channelData, ...list]; }).catch(() => {}));
        }
        if (backendZee.length === 0) {
          missingPromises.push(fetchZee5Channels(Boolean(forceSync)).then(list => { if (list.length > 0) channelData = [...channelData, ...list]; }).catch(() => {}));
        }
        if (backendSonyLiv.length === 0) {
          missingPromises.push(fetchSonyLivChannels(Boolean(forceSync)).then(list => { if (list.length > 0) channelData = [...channelData, ...list]; }).catch(() => {}));
        }
        if (backendTamilLocal.length === 0) {
          missingPromises.push(fetchTamilLocalChannels(Boolean(forceSync)).then(list => { if (list.length > 0) channelData = [...channelData, ...list]; }).catch(() => {}));
        }
        if (backendStar.length === 0) {
          missingPromises.push(fetchStarChannels(Boolean(forceSync)).then(list => { if (list.length > 0) channelData = [...channelData, ...list]; }).catch(() => {}));
        }
        if (missingPromises.length > 0) {
          await Promise.allSettled(missingPromises);
        }

        if ((liveCookie && !isCookieExpired(liveCookie)) || hasFreshSfCookieMap()) {
          channelData = syncAllChannelsWithCookie(liveCookie && !isCookieExpired(liveCookie) ? liveCookie : '', channelData);
        }

        if (channelData.length < 50) {
          const hasPrime = channelData.some((c: any) => isPrimeVideoChannel(c));
          const hasWillow = channelData.some((c: any) => isWillowMatchChannel(c));
          const hasTapmad = channelData.some((c: any) => isTapmadChannel(c));
          const hasFc = channelData.some((c: any) => isFancodeChannel(c));
          const hasJioStb = channelData.some((c: any) => isJioStbChannel(c));
          const hasTnt = channelData.some((c: any) => isTntChannel(c));

          const backfillPromises: Promise<Channel[]>[] = [];
          if (!hasPrime) backfillPromises.push(fetchPrimeVideoChannels());
          if (!hasWillow) backfillPromises.push(fetchWillowMatchChannels());
          if (!hasTapmad) backfillPromises.push(fetchTapmadChannels());
          if (!hasFc) backfillPromises.push(fetchFancodeChannels());
          if (!hasJioStb) backfillPromises.push(fetchJioStbChannels());
          if (!hasTnt) backfillPromises.push(fetchTntChannels());

          if (backfillPromises.length > 0) {
            try {
              const extraResults = await Promise.allSettled(backfillPromises);
              extraResults.forEach(res => {
                if (res.status === 'fulfilled' && Array.isArray(res.value) && res.value.length > 0) {
                  channelData = [...channelData, ...res.value];
                }
              });
            } catch {}
          }
        }

        // Guarantee TNT channels are always present
        if (!channelData.some((c: any) => isTntChannel(c))) {
          channelData = [...channelData, ...DEFAULT_TNT_CHANNELS];
        }

        // Exclude removed BB LIVE, Sports Link, and Hotstar section channels
        channelData = channelData.filter((c: any) => !isBiggBossChannel(c) && !isSportsLinkChannel(c) && !isHotstarChannel(c));

        channelData = channelData.map((c: any) => {
          if (isSonyLivChannel(c)) {
            const directUrl = String(c.stream_url || c.url || '').trim();
            return {
              ...c,
              stream_url: directUrl,
              url: directUrl,
              category: 'Sony Liv',
              group: 'Sony Liv',
              source: 'sonyliv',
              status: 'LIVE'
            };
          }
          if (isFancodeChannel(c)) {
            const proxied = processFancodeUrl(c.stream_url || c.url || '');
            return {
              ...c,
              stream_url: proxied,
              url: proxied,
              category: 'FC',
              group: 'FC',
              source: 'fc'
            };
          }
          return c;
        });

        const uniqueData = ensureUniqueChannelIds(channelData);
        staticChannels = uniqueData;
        schedulePersistChannelsCache(uniqueData);
        return uniqueData;
      }
    } catch (err) {
      console.warn("Backend /api/channels fetch failed, falling back to parallel direct URL fetch", err);
    }

    // 2. Parallel direct client fallback (e.g., static hosting without backend)
    const channelsUrl = JIO_CHANNELS_URL || CHANNELS_URL;
    let combinedChannels: Channel[] = [];

    const jioTask = async (): Promise<Channel[]> => {
      if (!channelsUrl) {
        return fetchGioChannels(Boolean(forceSync));
      }
      try {
        const [chRes, cookieStr] = await Promise.all([
          axios.get(channelsUrl, { timeout: 6000 }),
          fetchPrimaryCookie()
        ]);
        const rawList = Array.isArray(chRes.data) ? chRes.data : (chRes.data?.channels || []);
        if (!Array.isArray(rawList) || rawList.length === 0) return [];
        const expMatch = (cookieStr || '').match(/exp=(\d+)/);
        const cookieExpires = expMatch ? expMatch[1] : '';
        return rawList.map((ch: any, idx: number) => {
          const rawId = ch.id || ch.channel_id || `jio-${idx + 1}`;
          const name = String(ch.name || ch.title || 'Jio Channel');
          const stream_url = ch.url || ch.mpd_url || ch.stream_url || '';
          const keyId = String(ch.keyId || ch.key_id || ch.kid || '');
          const key = String(ch.key || ch.key_data || '');
          const licenseKey = (keyId && key) ? `${keyId}:${key}` : String(ch.licenseKey || '');
          const category = String(ch.category || ch.genre || ch.group || 'General');
          return {
            id: String(rawId),
            name,
            stream_url,
            url: stream_url,
            cookie: cookieStr || '',
            cookie_expires: cookieExpires,
            key_id: keyId,
            keyId,
            key,
            licenseKey,
            logo: String(ch.logo || ch.logo_url || ch.image || ''),
            category,
            group: category,
            source: 'jio'
          };
        }).filter(c => c.id && c.stream_url);
      } catch {
        return [];
      }
    };

    const jioStbTask = async (): Promise<Channel[]> => {
      return fetchJioStbChannels();
    };

    const zeeTask = async (): Promise<Channel[]> => {
      if (ZEE5_M3U_URL) {
        try {
          const zeeRes = await axios.get(ZEE5_M3U_URL, { timeout: 12000 });
          if (typeof zeeRes.data === 'string' && (zeeRes.data.includes('#EXTM3U') || zeeRes.data.includes('#EXTINF:'))) {
            const zeeParsed = parseM3U(zeeRes.data, 'ZEE5', 'zee5-').map(c => ({
              ...c,
              id: c.id.startsWith('zee5-') ? c.id : `zee5-${c.id}`,
              category: 'ZEE5',
              group: 'ZEE5',
              source: 'zee5'
            }));
            if (zeeParsed.length > 0) return zeeParsed;
          }
        } catch {}
      }
      return DEFAULT_ZEE5_CHANNELS;
    };

    const streamliveTask = async (): Promise<Channel[]> => {
      if (!STREAMLIVE_M3U_URL) return [];
      try {
        const m3uRes = await axios.get(STREAMLIVE_M3U_URL, { timeout: 6000 });
        if (typeof m3uRes.data === 'string' && (m3uRes.data.includes('#EXTM3U') || m3uRes.data.includes('#EXTINF:'))) {
          return parseM3U(m3uRes.data, 'STREAMLIVE', 'streamlive-');
        }
      } catch {}
      return [];
    };

    const fmTask = async (): Promise<Channel[]> => {
      if (!STREAMLIVE_FM_URL) return [];
      try {
        const fmRes = await axios.get(STREAMLIVE_FM_URL, { timeout: 6000 });
        const rawFm = parseJsonSafely(fmRes.data);
        if (Array.isArray(rawFm) && rawFm.length > 0) {
          return rawFm.map((ch: any, idx: number) => {
            const rawId = ch.id || `fm-${idx + 1}`;
            const stream_url = ch.url || ch.stream_url || '';
            return {
              id: `fm-${rawId}`,
              name: String(ch.name || ch.title || 'FM Radio'),
              stream_url,
              url: stream_url,
              logo: String(ch.logo || ch.image || ''),
              category: 'FM RADIO',
              group: 'FM RADIO',
              language: String(ch.language || 'Tamil'),
              event_category: String(ch.language || 'Tamil')
            };
          }).filter(c => c.id && c.stream_url);
        }
      } catch {}
      return [];
    };

    const tamilLocalTask = () => fetchTamilLocalChannelsDirect();

    const tntTask = async (): Promise<Channel[]> => {
      try {
        const tntChannels = await fetchTntChannels();
        return tntChannels.length > 0 ? tntChannels : DEFAULT_TNT_CHANNELS;
      } catch {
        return DEFAULT_TNT_CHANNELS;
      }
    };

    const allFallbackResults = await Promise.allSettled([
      jioTask(),
      jioStbTask(),
      zeeTask(),
      fetchSonyChannels(),
      streamliveTask(),
      fmTask(),
      tamilLocalTask(),
      fetchPrimeVideoChannels(),
      fetchWillowMatchChannels(),
      fetchTapmadChannels(),
      fetchFancodeChannels(),
      fetchSonyLivChannels(),
      fetchStarChannels(Boolean(forceSync)),
      tntTask()
    ]);

    allFallbackResults.forEach(res => {
      if (res.status === 'fulfilled' && Array.isArray(res.value) && res.value.length > 0) {
        combinedChannels.push(...res.value);
      }
    });

    combinedChannels = combinedChannels.filter(c => !isBiggBossChannel(c) && !isSportsLinkChannel(c) && !isHotstarChannel(c));

    if (combinedChannels.length > 0) {
      const starResult = allFallbackResults[12];
      const starList = starResult && starResult.status === 'fulfilled' && Array.isArray(starResult.value) ? starResult.value : [];
      const starFallbackCookie = starList.length > 0 ? mergeStarChannelsIntoSfMap(starList, true) : '';
      const fallbackCookie = (await fetchPrimaryCookie(false).catch(() => '')) || starFallbackCookie;
      if (fallbackCookie || starFallbackCookie || hasFreshSfCookieMap()) {
        combinedChannels = syncAllChannelsWithCookie(fallbackCookie || starFallbackCookie, combinedChannels);
      }
      const uniqueCombined = ensureUniqueChannelIds(combinedChannels);
      staticChannels = uniqueCombined;
      schedulePersistChannelsCache(uniqueCombined);
      return uniqueCombined;
    }

    // Fallback to stale localStorage cache if live fetch fails
    const staleCached = getCachedChannels();
    if (staleCached.length > 0) {
      return ensureUniqueChannelIds(
        staleCached.filter(c => !isBiggBossChannel(c) && !isSportsLinkChannel(c) && !isHotstarChannel(c))
      );
    }

    return [];
  };

  if (forceSync) {
    return runFetch();
  }

  inFlightFetchChannelsPromise = runFetch().finally(() => {
    inFlightFetchChannelsPromise = null;
  });
  return inFlightFetchChannelsPromise;
}

export async function fetchBiggBossChannels(): Promise<Channel[]> {
  return [];
}

async function fetchMergedJioJsonChannels(): Promise<Channel[]> {
  const [m3uChannels, jtvChannels, jstrChannels] = await Promise.all([
    (async (): Promise<Channel[]> => {
      if (!JIO_STB_M3U_URL) return [];
      try {
        const sep = JIO_STB_M3U_URL.includes('?') ? '&' : '?';
        const res = await fetch(`${JIO_STB_M3U_URL}${sep}_=${Date.now()}`, { signal: AbortSignal.timeout(12000) });
        if (res.ok) {
          const text = await res.text();
          return parseJioStbM3U(text);
        }
      } catch {}
      return [];
    })(),
    (async (): Promise<Channel[]> => {
      if (!JIO_PLUS_JSON_URL) return [];
      try {
        const sep = JIO_PLUS_JSON_URL.includes('?') ? '&' : '?';
        const res = await fetch(`${JIO_PLUS_JSON_URL}${sep}_=${Date.now()}`, { signal: AbortSignal.timeout(12000) });
        if (res.ok) {
          const data = await res.json();
          return parseJioPlusData(data);
        }
      } catch {}
      return [];
    })(),
    (async (): Promise<Channel[]> => {
      if (!JIO_STR4WEB_JSON_URL) return [];
      try {
        const res = await fetch(JIO_STR4WEB_JSON_URL, { signal: AbortSignal.timeout(12000) });
        if (res.ok) {
          const data = await res.json();
          return parseJioPlusData(data);
        }
      } catch {}
      return [];
    })()
  ]);

  const merged = mergeJioStbChannelLists(
    mergeJioStbChannelLists(m3uChannels, jtvChannels),
    jstrChannels
  );
  return merged.length > 0 ? ensureUniqueChannelIds(merged) : [];
}

export async function fetchJioStbChannels(): Promise<Channel[]> {
  if (!isStaticNoBackend()) {
    try {
      const res = await fetch(getApiUrl(`/api/jiostb?_=${Date.now()}`), { signal: AbortSignal.timeout(12000) });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          return data.map((c: any) => {
            const directUrl = unwrapWorkerProxyUrl(c.stream_url || c.url || '');
            const cleanKid = sanitizeDrmPart(c.key_id || c.keyId);
            const cleanKey = sanitizeDrmPart(c.key);
            const rawLic = String(c.licenseKey || '').trim();
            const validPairs = rawLic
              ? rawLic
                  .split(',')
                  .map((p: string) => {
                    const parts = p.trim().split(':');
                    if (parts.length < 2) return '';
                    const s1 = sanitizeDrmPart(parts[0]);
                    const s2 = sanitizeDrmPart(parts[1]);
                    return (s1 && s2) ? `${s1}:${s2}` : '';
                  })
                  .filter(Boolean)
              : [];
            const effectiveLicenseKey = validPairs.length > 0
              ? validPairs.join(',')
              : ((cleanKid && cleanKey) ? `${cleanKid}:${cleanKey}` : '');
            return {
              ...c,
              stream_url: directUrl,
              url: directUrl,
              key_id: cleanKid,
              keyId: cleanKid,
              key: cleanKey,
              licenseKey: effectiveLicenseKey
            };
          });
        }
      }
    } catch (err) {
      console.warn("Error fetching /api/jiostb:", err);
    }
  }

  // Fallback: load main playlist M3U (pl.php / GIO_M3U_URL) into Jio STB section
  try {
    await initSfCookieCache(false).catch(() => {});
    const fetchGioUrl = GIO_M3U_URL
      ? GIO_M3U_URL.replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/')
      : '';
    const sep = fetchGioUrl.includes('?') ? '&' : '?';
    const [directRes, jsonPool] = await Promise.all([
      (lastSfM3uText && (lastSfM3uText.includes('#EXTM3U') || lastSfM3uText.includes('#EXTINF:')))
        ? Promise.resolve({ data: lastSfM3uText })
        : (fetchGioUrl ? axios.get(`${fetchGioUrl}${sep}_=${Date.now()}`, { timeout: 6000 }).catch(() => null) : Promise.resolve(null)),
      fetchMergedJioJsonChannels().catch(() => [])
    ]);

    const normNameFn = (s?: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const directByRawId = new Map<string, Channel>();
    const directByNormName = new Map<string, Channel>();
    for (const s of jsonPool) {
      if (!s) continue;
      const sUrl = String(s.stream_url || s.url || '').trim();
      const rid = String((s as any).raw_id || s.id || '').replace(/^(?:jiostb|jio)-/i, '').trim().toLowerCase();
      const nk = normNameFn(s.name);
      const sDirect = Boolean(sUrl && !/sflex\.(?:fun|live)/i.test(sUrl));
      const curId = rid ? directByRawId.get(rid) : null;
      if (rid && (!curId || (sDirect && /sflex\.(?:fun|live)/i.test(String(curId.stream_url || curId.url || ''))))) {
        directByRawId.set(rid, s);
      }
      const curName = nk ? directByNormName.get(nk) : null;
      if (nk && (!curName || (sDirect && /sflex\.(?:fun|live)/i.test(String(curName.stream_url || curName.url || ''))))) {
        directByNormName.set(nk, s);
      }
    }

    if (directRes && typeof directRes.data === 'string' && (directRes.data.includes('#EXTM3U') || directRes.data.includes('#EXTINF:'))) {
      const parsed = parseM3U(directRes.data, 'General', 'jiostb-').map((c, idx) => {
        const baseUrl = String(c.stream_url || c.url || '').replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
        const urlIdMatch = baseUrl.match(/\/Sflex-Jio\/([^/]+)\//i);
        const ridKey = String((c as any).raw_id || urlIdMatch?.[1] || c.id || idx + 1).replace(/^(?:jiostb|jio)-/i, '').trim().toLowerCase();
        const nk = normNameFn(c.name);
        const originalCat = String(c.category || c.group || 'General').trim() || 'General';
        const matched = (ridKey ? directByRawId.get(ridKey) : undefined) || directByNormName.get(nk);

        let chosenUrl = baseUrl;
        let chosenCookie = String(c.cookie || extractTokenString(baseUrl) || '').trim();
        let chosenLogo = String(c.logo || '').trim();
        let chosenKid = c.key_id || c.keyId || '';
        let chosenKey = c.key || '';
        let chosenLic = c.licenseKey ? String(c.licenseKey).replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/') : '';
        let chosenSportlink = (c as any).sportlink;

        if (matched) {
          const mUrl = String(matched.stream_url || matched.url || '').trim();
          const mCookie = String(matched.cookie || extractTokenString(mUrl) || '').trim();
          const baseIsSflex = /sflex\.(?:fun|live)/i.test(baseUrl);
          const matchIsDirect = Boolean(mUrl && !/sflex\.(?:fun|live)/i.test(mUrl));
          if (matchIsDirect && !/sflex\.live/i.test(baseUrl) && (baseIsSflex || !baseUrl || !mCookie || !isCookieExpired(mCookie))) {
            chosenUrl = mUrl;
            chosenCookie = mCookie || chosenCookie;
          }
          if (!chosenLogo && matched.logo) chosenLogo = matched.logo;
          if (matched.licenseKey) {
            chosenLic = matched.licenseKey;
            chosenKid = matched.key_id || matched.keyId || chosenKid;
            chosenKey = matched.key || chosenKey;
            chosenSportlink = (matched as any).sportlink || chosenSportlink;
          }
        }

        return {
          ...c,
          id: `jiostb-${ridKey || idx + 1}`,
          raw_id: ridKey || String(idx + 1),
          stream_url: chosenUrl,
          url: chosenUrl,
          logo: chosenLogo,
          cookie: chosenCookie,
          key_id: chosenKid,
          keyId: chosenKid,
          key: chosenKey,
          licenseKey: chosenLic,
          sportlink: chosenSportlink,
          category: 'Jio STB',
          group: 'Jio STB',
          event_category: originalCat,
          source: 'jiostb',
          userAgent: 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv',
          is_stb: true
        } as Channel;
      });
      if (parsed.length > 0) {
        return ensureUniqueChannelIds(parsed);
      }
    }

    if (jsonPool.length > 0) {
      const starList = await fetchStarChannels(false).catch(() => []);
      const starCookie = starList.length > 0 ? mergeStarChannelsIntoSfMap(starList, false) : '';
      const syncedPool = syncAllChannelsWithCookie(starCookie || getStarFallbackCookie(), jsonPool);
      return ensureUniqueChannelIds(syncedPool);
    }
  } catch {}

  return [];
}

const IPTV_CACHE_SESSION_KEY = 'streamlive_iptv_cache_v1';
let cachedIptvChannels: Channel[] = [];
let lastIptvFetch = 0;
let inFlightIptvPromise: Promise<Channel[]> | null = null;

if (typeof sessionStorage !== 'undefined') {
  try {
    const stored = sessionStorage.getItem(IPTV_CACHE_SESSION_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cachedIptvChannels = parsed;
        lastIptvFetch = Date.now();
      }
    }
  } catch {}
}

export function isIptvChannel(channel?: Partial<Channel> | null): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any)?.source || '').toLowerCase();
  return (
    src === 'iptv' ||
    id.startsWith('iptv-') ||
    cat === 'iptv' ||
    grp === 'iptv'
  );
}

export async function fetchIptvChannels(forceRefresh = false): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedIptvChannels.length > 0 && now - lastIptvFetch < 10 * 60 * 1000) {
    return cachedIptvChannels;
  }

  if (!forceRefresh && inFlightIptvPromise) {
    return inFlightIptvPromise;
  }

  inFlightIptvPromise = (async () => {
    try {
      // 1. Try backend /api/iptv endpoint first
      if (!isStaticNoBackend()) {
        try {
          const res = await axios.get(getApiUrl(`/api/iptv?${forceRefresh ? 'refresh=true&' : ''}_=${Date.now()}`), { timeout: 10000 });
          const list = res.data?.channels || res.data || [];
          if (Array.isArray(list) && list.length > 0) {
            const enriched: Channel[] = list.map((c: any) => ({
              ...c,
              id: c.id?.startsWith('iptv-') ? c.id : `iptv-${c.id}`,
              logo: '',
              category: 'IPTV',
              group: 'IPTV',
              source: 'iptv'
            }));
            cachedIptvChannels = enriched;
            lastIptvFetch = Date.now();
            try {
              if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem(IPTV_CACHE_SESSION_KEY, JSON.stringify(enriched.slice(0, 600)));
              }
            } catch {}
            return cachedIptvChannels;
          }
        } catch {}
      }

      // 2. Direct fallback from IPTV_M3U_URL
      if (IPTV_M3U_URL) {
        try {
          const sep = IPTV_M3U_URL.includes('?') ? '&' : '?';
          const directRes = await axios.get(`${IPTV_M3U_URL}${sep}_=${Date.now()}`, { timeout: 12000 });
          if (typeof directRes.data === 'string' && (directRes.data.includes('#EXTM3U') || directRes.data.includes('#EXTINF:'))) {
            const parsed = parseM3U(directRes.data, 'IPTV', 'iptv-').map(c => ({
              ...c,
              id: c.id.startsWith('iptv-') ? c.id : `iptv-${c.id}`,
              logo: '',
              category: 'IPTV',
              group: 'IPTV',
              source: 'iptv'
            }));
            if (parsed.length > 0) {
              cachedIptvChannels = parsed;
              lastIptvFetch = Date.now();
              try {
                if (typeof sessionStorage !== 'undefined') {
                  sessionStorage.setItem(IPTV_CACHE_SESSION_KEY, JSON.stringify(parsed.slice(0, 600)));
                }
              } catch {}
              return cachedIptvChannels;
            }
          }
        } catch (err) {
          console.warn("Direct fetch from IPTV_M3U_URL failed:", err);
        }
      }
    } finally {
      inFlightIptvPromise = null;
    }

    return cachedIptvChannels;
  })();

  return inFlightIptvPromise;
}

const GIO_M3U_CACHE_KEY = 'streamlive_gio_m3u_cache_v3';
let cachedGioChannels: Channel[] = [];
let lastGioFetch = 0;
let inFlightGioPromise: Promise<Channel[]> | null = null;

if (typeof localStorage !== 'undefined') {
  try {
    localStorage.removeItem('streamlive_gio_m3u_cache_v1');
    localStorage.removeItem('streamlive_gio_m3u_cache_v2');
  } catch {}
}

if (typeof sessionStorage !== 'undefined') {
  try {
    sessionStorage.removeItem('streamlive_gio_cache_v1');
    sessionStorage.removeItem('streamlive_gio_cache_v2');
    sessionStorage.removeItem('streamlive_gio_cache_v3');
    sessionStorage.removeItem('streamlive_gio_cache_v4');
  } catch {}
}

function saveGioFallbackCache(channels: Channel[]) {
  if (typeof localStorage === 'undefined' || channels.length === 0) return;
  try {
    localStorage.setItem(GIO_M3U_CACHE_KEY, JSON.stringify({ channels, ts: Date.now() }));
  } catch {}
}

function readGioStaleFallbackCache(): Channel[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(GIO_M3U_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.channels) ? parsed.channels : [];
  } catch {
    return [];
  }
}

export function isGioChannel(_channel?: Partial<Channel> | null): boolean {
  return false;
}

export async function fetchGioChannels(forceRefresh = true): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedGioChannels.length > 0 && now - lastGioFetch < 30 * 1000) {
    return cachedGioChannels;
  }

  if (inFlightGioPromise) {
    return inFlightGioPromise;
  }

  inFlightGioPromise = (async () => {
    try {
      // 1. Try backend /api/gio live endpoint first (8s timeout)
      if (!isStaticNoBackend()) {
        try {
          const res = await axios.get(getApiUrl(`/api/gio?force=${forceRefresh ? 'true' : 'false'}&_=${Date.now()}`), { timeout: 8000 });
          const list = res.data?.channels || res.data || [];
          if (Array.isArray(list) && list.length > 0) {
            const enriched: Channel[] = list.map((c: any) => ({
              ...c,
              id: c.id?.startsWith('jio-') ? c.id : `jio-${c.id}`,
              category: c.category || c.group || 'General',
              group: c.group || c.category || 'General',
              source: 'jio'
            }));
            cachedGioChannels = enriched;
            lastGioFetch = Date.now();
            saveGioFallbackCache(enriched);
            return cachedGioChannels;
          }
        } catch {}
      }

      // 2. Direct live fetch from GIO_M3U_URL (http://sflex.live/Sflex-Jio/ZioTvPlus.php -> https://sflex.live/...)
      if (GIO_M3U_URL) {
        try {
          const safeGioUrl = GIO_M3U_URL.replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
          const sep = safeGioUrl.includes('?') ? '&' : '?';
          const res = await axios.get(`${safeGioUrl}${sep}_=${Date.now()}`, { timeout: 10000 });
          if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
            const usedIds = new Set<string>();
            const parsed: Channel[] = parseM3U(res.data, 'General', 'jio-').map((c, idx) => {
              const rawStreamUrl = String(c.stream_url || c.url || '').trim().replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
              const urlIdMatch = rawStreamUrl.match(/\/Sflex-Jio\/([^/]+)\//i);
              const rawId = String((c as any).raw_id || urlIdMatch?.[1] || c.id || idx + 1).replace(/^(?:jio|jiostb)-/i, '').trim();
              const cat = String(c.category || c.group || 'General').trim() || 'General';
              const baseId = rawId ? `jio-${rawId}` : `jio-${idx + 1}`;
              let finalId = baseId;
              let counter = 1;
              while (usedIds.has(finalId)) {
                counter++;
                finalId = `${baseId}-${counter}`;
              }
              usedIds.add(finalId);
              const rawLic = c.licenseKey ? String(c.licenseKey).trim().replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/') : '';
              return {
                ...c,
                id: finalId,
                raw_id: rawId,
                stream_url: rawStreamUrl,
                url: rawStreamUrl,
                licenseKey: rawLic || c.licenseKey || '',
                licenseUrl: /^https?:\/\//i.test(rawLic) ? rawLic : ((c as any).licenseUrl || ''),
                manifestType: rawStreamUrl.toLowerCase().includes('.mpd') ? 'mpd' : (c.manifestType || 'hls'),
                category: cat,
                group: cat,
                source: 'jio',
                is_stb: false
              } as Channel;
            });
            if (parsed.length > 0) {
              cachedGioChannels = parsed;
              lastGioFetch = Date.now();
              saveGioFallbackCache(parsed);
              return cachedGioChannels;
            }
          }
        } catch (err) {
          console.warn("Direct GIO_M3U_URL fetch for main playlist failed:", err);
        }
      }

      // 3. Direct live fallback from merged JIO_PLUS_JSON_URL + JIO_STR4WEB_JSON_URL into main playlist (enriched with Star cookies)
      try {
        const [mergedJson, starList] = await Promise.all([
          fetchMergedJioJsonChannels(),
          fetchStarChannels(false).catch(() => [])
        ]);
        const starCookie = starList.length > 0 ? mergeStarChannelsIntoSfMap(starList, true) : '';
        if (mergedJson.length > 0) {
          const mainChannels = ensureUniqueChannelIds(
            mergedJson.map((s: any, idx: number) => {
              const rawId = String(s.raw_id || idx + 1).trim();
              const cat = String(s.event_category || 'General').trim() || 'General';
              return {
                ...s,
                id: `jio-${rawId}`,
                raw_id: rawId,
                category: cat,
                group: cat,
                source: 'jio',
                is_stb: false
              } as Channel;
            })
          );
          const primaryCookie = (await fetchPrimaryCookie(false).catch(() => '')) || starCookie;
          const synced = syncAllChannelsWithCookie(primaryCookie, mainChannels);
          cachedGioChannels = synced;
          lastGioFetch = Date.now();
          saveGioFallbackCache(synced);
          return cachedGioChannels;
        }
      } catch (err) {
        console.warn("Direct fetch for Jio main playlist failed:", err);
      }

      // 3. Fallback directly from sf_m3u_cache / pl.php playlist
      await initSfCookieCache(false).catch(() => {});
      if (lastSfM3uText && (lastSfM3uText.includes('#EXTM3U') || lastSfM3uText.includes('#EXTINF:'))) {
        const parsed = parseM3U(lastSfM3uText, 'General', 'jio-').map(c => ({
          ...c,
          id: c.id.startsWith('jio-') ? c.id : `jio-${c.id}`,
          category: c.category || c.group || 'General',
          group: c.group || c.category || 'General',
          source: 'jio'
        }));
        if (parsed.length > 0) {
          cachedGioChannels = parsed;
          lastGioFetch = Date.now();
          saveGioFallbackCache(parsed);
          return cachedGioChannels;
        }
      }
    } finally {
      inFlightGioPromise = null;
    }

    if (cachedGioChannels.length > 0) {
      return cachedGioChannels;
    }

    // 3. Stale cache fallback if network requests fail
    const stale = readGioStaleFallbackCache();
    if (stale.length > 0) {
      cachedGioChannels = stale;
      return stale;
    }

    return [];
  })();

  return inFlightGioPromise;
}

export async function fetchLiveGioChannelLink(channel: Channel): Promise<{ channel: Channel; allGio: Channel[] }> {
  const liveList = await fetchGioChannels(true);
  if (!liveList || liveList.length === 0) {
    return { channel, allGio: [] };
  }

  const normalize = (s?: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const getPathBase = (u?: string) => {
    try {
      return new URL(String(u || '')).pathname.toLowerCase();
    } catch {
      return String(u || '').split('?')[0].toLowerCase();
    }
  };

  const targetId = String(channel.id || '').toLowerCase();
  const targetRawId = String((channel as any).raw_id || targetId.replace(/^jio-/, '')).toLowerCase();
  const targetName = normalize(channel.name);
  const targetPath = getPathBase(channel.url || channel.stream_url);

  const fresh =
    liveList.find(c => String(c.id || '').toLowerCase() === targetId) ||
    (targetRawId ? liveList.find(c => String((c as any).raw_id || c.id || '').replace(/^jio-/, '').toLowerCase() === targetRawId) : undefined) ||
    liveList.find(c => normalize(c.name) === targetName) ||
    (targetPath ? liveList.find(c => getPathBase(c.url || c.stream_url) === targetPath) : undefined);

  if (!fresh) {
    return { channel, allGio: liveList };
  }

  let resolvedCookie = fresh.cookie !== undefined ? fresh.cookie : channel.cookie;
  if (!resolvedCookie || isCookieExpired(resolvedCookie)) {
    const liveCookie = await fetchPrimaryCookie(true).catch(() => '');
    if (liveCookie && !isCookieExpired(liveCookie)) {
      resolvedCookie = liveCookie;
    }
  }

  return {
    channel: {
      ...channel,
      stream_url: fresh.stream_url || fresh.url || channel.stream_url,
      url: fresh.url || fresh.stream_url || channel.url,
      cookie: resolvedCookie,
      cookie_expires: (resolvedCookie && resolvedCookie.match(/exp=(\d+)/)?.[1]) || (fresh as any).cookie_expires || (channel as any).cookie_expires,
      key_id: fresh.key_id || fresh.keyId || channel.key_id,
      keyId: fresh.keyId || fresh.key_id || channel.keyId,
      key: fresh.key || channel.key,
      licenseKey: fresh.licenseKey || channel.licenseKey,
      sportlink: (fresh as any).sportlink || (channel as any).sportlink,
      referer: fresh.referer || channel.referer,
      origin: fresh.origin || channel.origin,
      userAgent: fresh.userAgent || channel.userAgent,
      logo: fresh.logo || channel.logo
    },
    allGio: liveList
  };
}

const NELEN_CACHE_SESSION_KEY = 'streamlive_nelen_cache_v1';
let cachedNelenChannels: Channel[] = [];
let lastNelenFetch = 0;
let inFlightNelenPromise: Promise<Channel[]> | null = null;

if (typeof sessionStorage !== 'undefined') {
  try {
    const stored = sessionStorage.getItem(NELEN_CACHE_SESSION_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cachedNelenChannels = parsed;
        lastNelenFetch = Date.now();
      }
    }
  } catch {}
}

export function isNelenChannel(channel?: Partial<Channel> | null): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any)?.source || '').toLowerCase();
  return (
    src === 'nelen' ||
    id.startsWith('nelen-') ||
    cat === 'nelen' ||
    grp === 'nelen'
  );
}

export async function fetchNelenChannels(forceRefresh = false): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedNelenChannels.length > 0 && now - lastNelenFetch < 5 * 60 * 1000) {
    return cachedNelenChannels;
  }

  if (!forceRefresh && inFlightNelenPromise) {
    return inFlightNelenPromise;
  }

  inFlightNelenPromise = (async () => {
    try {
      // 1. Try backend /api/nelen endpoint first
      if (!isStaticNoBackend()) {
        try {
          const res = await axios.get(getApiUrl(`/api/nelen?${forceRefresh ? 'refresh=true&' : ''}_=${Date.now()}`), { timeout: 10000 });
          const list = res.data?.channels || res.data || [];
          if (Array.isArray(list) && list.length > 0) {
            const enriched: Channel[] = list.map((c: any) => {
              const rawUrl = String(c.url || c.stream_url || '').trim();
              const cleanUrl = rawUrl.endsWith('?') ? rawUrl.slice(0, -1) : rawUrl;
              return {
                ...c,
                url: cleanUrl,
                stream_url: cleanUrl,
                id: c.id?.startsWith('nelen-') ? c.id : `nelen-${c.id}`,
                category: 'Nelen',
                group: 'Nelen',
                source: 'nelen'
              };
            });
            cachedNelenChannels = enriched;
            lastNelenFetch = Date.now();
            try {
              if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem(NELEN_CACHE_SESSION_KEY, JSON.stringify(enriched.slice(0, 600)));
              }
            } catch {}
            return cachedNelenChannels;
          }
        } catch {}
      }

      // 2. Direct fallback from NELEN_M3U_URL
      if (NELEN_M3U_URL) {
        try {
          const sep = NELEN_M3U_URL.includes('?') ? '&' : '?';
          const directRes = await axios.get(`${NELEN_M3U_URL}${sep}_=${Date.now()}`, { timeout: 12000 });
          if (typeof directRes.data === 'string' && (directRes.data.includes('#EXTM3U') || directRes.data.includes('#EXTINF:'))) {
            const parsed = parseM3U(directRes.data, 'Nelen', 'nelen-').map(c => {
              const rawUrl = String(c.url || c.stream_url || '').trim();
              const cleanUrl = rawUrl.endsWith('?') ? rawUrl.slice(0, -1) : rawUrl;
              return {
                ...c,
                url: cleanUrl,
                stream_url: cleanUrl,
                id: c.id.startsWith('nelen-') ? c.id : `nelen-${c.id}`,
                category: 'Nelen',
                group: 'Nelen',
                source: 'nelen'
              };
            });
            if (parsed.length > 0) {
              cachedNelenChannels = parsed;
              lastNelenFetch = Date.now();
              try {
                if (typeof sessionStorage !== 'undefined') {
                  sessionStorage.setItem(NELEN_CACHE_SESSION_KEY, JSON.stringify(parsed.slice(0, 600)));
                }
              } catch {}
              return cachedNelenChannels;
            }
          }
        } catch (err) {
          console.warn("Direct fetch from NELEN_M3U_URL failed:", err);
        }
      }
    } finally {
      inFlightNelenPromise = null;
    }

    return cachedNelenChannels;
  })();

  return inFlightNelenPromise;
}

const KIDS_CARTOONS_CACHE_SESSION_KEY = 'streamlive_kidscartoons_cache_v2';
let cachedKidsCartoonsChannels: Channel[] = [];
let lastKidsCartoonsFetch = 0;
let inFlightKidsCartoonsPromise: Promise<Channel[]> | null = null;

function cleanKidsCartoonsChannel(c: any, seenIds?: Set<string>): Channel {
  const rawUrl = String(c.url || c.stream_url || '').replace(/&amp;/g, '&').trim();
  const cleanUrl = rawUrl.endsWith('?') ? rawUrl.slice(0, -1) : rawUrl;
  const cleanName = String(c.name || '')
    .replace(/\s*(?:[·•|\-–—]+\s*)?BrowserPlay\b\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || String(c.name || '').trim();
  const cleanSlug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  let cleanId = cleanSlug
    ? `kidscartoons-${cleanSlug}`
    : (String(c.id || '').startsWith('kidscartoons-') ? String(c.id) : `kidscartoons-${c.id || ''}`).replace(/-+browserplay\b/gi, '');
  if (seenIds) {
    if (seenIds.has(cleanId)) {
      let idx = 2;
      while (seenIds.has(`${cleanId}-${idx}`)) idx++;
      cleanId = `${cleanId}-${idx}`;
    }
    seenIds.add(cleanId);
  }
  return {
    ...c,
    name: cleanName,
    url: cleanUrl,
    stream_url: cleanUrl,
    id: cleanId,
    category: 'Kids & Cartoons',
    group: 'Kids & Cartoons',
    event_category: c.event_category || c.group || c.category || 'Kids & Cartoons',
    source: 'kidscartoons'
  };
}

if (typeof sessionStorage !== 'undefined') {
  try {
    sessionStorage.removeItem('streamlive_kidscartoons_cache_v1');
    const stored = sessionStorage.getItem(KIDS_CARTOONS_CACHE_SESSION_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const seen = new Set<string>();
        cachedKidsCartoonsChannels = parsed.map((c: any) => cleanKidsCartoonsChannel(c, seen));
        lastKidsCartoonsFetch = Date.now();
      }
    }
  } catch {}
}

export function isKidsCartoonsChannel(channel?: Partial<Channel> | null): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any)?.source || '').toLowerCase();
  return (
    src === 'kidscartoons' ||
    id.startsWith('kidscartoons-') ||
    cat === 'kids & cartoons' ||
    grp === 'kids & cartoons'
  );
}

let lastKidsCartoonsAttempt = 0;

export async function fetchKidsCartoonsChannels(forceRefresh = false): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedKidsCartoonsChannels.length > 0 && now - lastKidsCartoonsFetch < 5 * 60 * 1000) {
    return cachedKidsCartoonsChannels;
  }

  if (!forceRefresh && lastKidsCartoonsAttempt > 0 && now - lastKidsCartoonsAttempt < 60 * 1000) {
    return cachedKidsCartoonsChannels;
  }

  if (!forceRefresh && inFlightKidsCartoonsPromise) {
    return inFlightKidsCartoonsPromise;
  }

  lastKidsCartoonsAttempt = now;
  inFlightKidsCartoonsPromise = (async () => {
    try {
      // 1. Try backend /api/kids-cartoons endpoint first
      if (!isStaticNoBackend()) {
        try {
          const res = await axios.get(getApiUrl(`/api/kids-cartoons?${forceRefresh ? 'refresh=true&' : ''}_=${Date.now()}`), {
            timeout: 12000,
            validateStatus: () => true
          });
          const list = res.status >= 200 && res.status < 400 ? (res.data?.channels || res.data || []) : [];
          if (Array.isArray(list) && list.length > 0) {
            const seen = new Set<string>();
            const enriched: Channel[] = list.map((c: any) => cleanKidsCartoonsChannel(c, seen));
            cachedKidsCartoonsChannels = enriched;
            lastKidsCartoonsFetch = Date.now();
            try {
              if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem(KIDS_CARTOONS_CACHE_SESSION_KEY, JSON.stringify(enriched.slice(0, 600)));
              }
            } catch {}
            return cachedKidsCartoonsChannels;
          }
        } catch {}
      }

      // 2. Direct fallback from KIDS_CARTOONS_M3U_URL
      if (KIDS_CARTOONS_M3U_URL) {
        const sep = KIDS_CARTOONS_M3U_URL.includes('?') ? '&' : '?';
        const urlsToTry = [`${KIDS_CARTOONS_M3U_URL}${sep}_=${Date.now()}`, KIDS_CARTOONS_M3U_URL];
        for (const targetUrl of urlsToTry) {
          try {
            const directRes = await axios.get(targetUrl, {
              timeout: 12000,
              validateStatus: () => true
            });
            if (directRes.status >= 200 && directRes.status < 400 && typeof directRes.data === 'string' && (directRes.data.includes('#EXTM3U') || directRes.data.includes('#EXTINF:'))) {
              const seen = new Set<string>();
              const parsed = parseM3U(directRes.data, 'Kids & Cartoons', 'kidscartoons-').map(c => cleanKidsCartoonsChannel(c, seen));
              if (parsed.length > 0) {
                cachedKidsCartoonsChannels = parsed;
                lastKidsCartoonsFetch = Date.now();
                try {
                  if (typeof sessionStorage !== 'undefined') {
                    sessionStorage.setItem(KIDS_CARTOONS_CACHE_SESSION_KEY, JSON.stringify(parsed.slice(0, 600)));
                  }
                } catch {}
                return cachedKidsCartoonsChannels;
              }
            }
          } catch {
            // Upstream pastefy.app temporarily unavailable
          }
        }
      }
    } finally {
      inFlightKidsCartoonsPromise = null;
    }

    return cachedKidsCartoonsChannels;
  })();

  return inFlightKidsCartoonsPromise;
}

const SRILANKA_CACHE_SESSION_KEY = 'streamlive_srilanka_cache_v1';
let cachedSriLankaChannels: Channel[] = [];
let lastSriLankaFetch = 0;
let inFlightSriLankaPromise: Promise<Channel[]> | null = null;

if (typeof sessionStorage !== 'undefined') {
  try {
    const stored = sessionStorage.getItem(SRILANKA_CACHE_SESSION_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cachedSriLankaChannels = parsed;
        lastSriLankaFetch = Date.now();
      }
    }
  } catch {}
}

export function isSriLankaChannel(channel?: Partial<Channel> | null): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any)?.source || '').toLowerCase();
  return (
    src === 'srilanka' ||
    id.startsWith('srilanka-') ||
    cat === 'sri lanka' ||
    grp === 'sri lanka' ||
    cat === 'srilanka' ||
    grp === 'srilanka'
  );
}

export async function fetchSriLankaChannels(forceRefresh = false): Promise<Channel[]> {
  const now = Date.now();
  if (!forceRefresh && cachedSriLankaChannels.length > 0 && now - lastSriLankaFetch < 10 * 60 * 1000) {
    return cachedSriLankaChannels;
  }

  if (!forceRefresh && inFlightSriLankaPromise) {
    return inFlightSriLankaPromise;
  }

  inFlightSriLankaPromise = (async () => {
    try {
      // 1. Try backend /api/srilanka endpoint first
      if (!isStaticNoBackend()) {
        try {
          const res = await axios.get(getApiUrl(`/api/srilanka?${forceRefresh ? 'refresh=true&' : ''}_=${Date.now()}`), { timeout: 10000 });
          const list = res.data?.channels || res.data || [];
          if (Array.isArray(list) && list.length > 0) {
            const enriched: Channel[] = list
              .filter((c: any) => c && (c.url || c.stream_url))
              .map((c: any) => ({
                ...c,
                id: c.id?.startsWith('srilanka-') ? c.id : `srilanka-${c.id}`,
                category: 'Sri Lanka',
                group: 'Sri Lanka',
                source: 'srilanka'
              }));
            if (enriched.length > 0) {
              cachedSriLankaChannels = enriched;
              lastSriLankaFetch = Date.now();
              try {
                if (typeof sessionStorage !== 'undefined') {
                  sessionStorage.setItem(SRILANKA_CACHE_SESSION_KEY, JSON.stringify(enriched.slice(0, 600)));
                }
              } catch {}
              return cachedSriLankaChannels;
            }
          }
        } catch {}
      }

      // 2. Direct fallback from SRILANKA_M3U_URL
      if (SRILANKA_M3U_URL) {
        try {
          const sep = SRILANKA_M3U_URL.includes('?') ? '&' : '?';
          const directRes = await axios.get(`${SRILANKA_M3U_URL}${sep}_=${Date.now()}`, { timeout: 10000 });
          if (typeof directRes.data === 'string' && (directRes.data.includes('#EXTM3U') || directRes.data.includes('#EXTINF:'))) {
            const parsed = parseM3U(directRes.data, 'Sri Lanka', 'srilanka-').map(c => ({
              ...c,
              id: c.id.startsWith('srilanka-') ? c.id : `srilanka-${c.id}`,
              category: 'Sri Lanka',
              group: 'Sri Lanka',
              source: 'srilanka'
            }));
            if (parsed.length > 0) {
              cachedSriLankaChannels = parsed;
              lastSriLankaFetch = Date.now();
              try {
                if (typeof sessionStorage !== 'undefined') {
                  sessionStorage.setItem(SRILANKA_CACHE_SESSION_KEY, JSON.stringify(parsed.slice(0, 600)));
                }
              } catch {}
              return cachedSriLankaChannels;
            }
          }
        } catch (err) {
          console.warn("Direct fetch from SRILANKA_M3U_URL failed:", err);
        }
      }
    } finally {
      inFlightSriLankaPromise = null;
    }

    return cachedSriLankaChannels;
  })();

  return inFlightSriLankaPromise;
}
