import zlib from 'zlib';
import {
  parseM3U,
  parseJioStbM3U,
  parseJioPlusData,
  mergeJioStbChannelLists,
  parseSonyM3U,
  parseSonyLivJson,
  parseOttM3U,
  parsePrimeVideoPayload,
  parseHotstarM3U,
  processHotstarUrl,
  unwrapHotstarProxyUrl,
  processFancodeUrl
} from '../../src/channelService';
import {
  GIO_M3U_URL,
  JIO_STB_M3U_URL,
  JIO_PLUS_JSON_URL,
  JIO_STR4WEB_JSON_URL,
  STAR_JSON_URL,
  STREAMLIVE_M3U_URL,
  STREAMLIVE_FM_URL,
  TAMIL_LOCAL_M3U_URL,
  TAMIL_LOCAL_ML_M3U_URL,
  TAMIL_LOCAL_KN_M3U_URL,
  TAMIL_LOCAL_GITLAB_M3U_URL,
  JAYAMOTT_M3U_URL,
  AKASHGO_M3U_URL,
  ZEE5_M3U_URL,
  NELEN_M3U_URL,
  KIDS_CARTOONS_M3U_URL,
  PRIME_VIDEO_M3U_URL,
  SONY_M3U_URL,
  SONYLIV_JSON_URL,
  SONYLIV_M3U_URL,
  WILLOW_MATCH_JSON_URL,
  TAPMAD_JSON_URL,
  TAPMAD_JSON_FALLBACK_URL,
  FANCODE_JSON_URL,
  FANCODE_JSON_FALLBACK_URL,
  FANCODE_M3U_URL,
  SPORTS_EVENTS_URLS,
  OTT_MOVIES_M3U_URL,
  IPTV_M3U_URL,
  SRILANKA_M3U_URL,
  HOTSTAR_M3U_URL,
  HOTSTAR_M3U_FALLBACK_URL
} from '../../src/data/config';
import { DEFAULT_ZEE5_CHANNELS } from '../../src/data/zee5Channels';
import { DEFAULT_TNT_CHANNELS, TNT_M3U_URL, parseTntM3U } from '../../src/data/tntChannels';
import { STREAM_OBFUSCATION_KEY, xorEncrypt, xorDecrypt } from '../../src/utils/streamObfuscator';
import { resolveOttMoviePostersBatchServer } from '../../src/utils/ottPosterResolver';

interface NetlifyEvent {
  path: string;
  rawUrl?: string;
  rawQuery?: string;
  httpMethod: string;
  headers: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
}

interface NetlifyResult {
  statusCode: number;
  headers?: Record<string, string>;
  body: string;
  isBase64Encoded?: boolean;
}

const STREAMFLEX_PLAYLIST_URL = 'https://littlecoder.dev/Web/pl.php';
const STREAMFLEX_PROXY_HEADERS: Record<string, string> = {
  'X-SF-Worker-Auth': 'sfx_w0rk3r_s3cr3t_2024',
  'Referer': 'https://littlecoder.dev/Web/',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': '*/*',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
  'Pragma': 'no-cache'
};

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'X-Content-Type-Options': 'nosniff'
};

function jsonResponse(
  data: unknown,
  statusCode = 200,
  extraHeaders: Record<string, string> = {},
  acceptEncoding = ''
): NetlifyResult {
  const jsonStr = typeof data === 'string' ? data : JSON.stringify(data);
  const canGzip = acceptEncoding.toLowerCase().includes('gzip') && jsonStr.length > 1024;
  if (canGzip) {
    const gz = zlib.gzipSync(Buffer.from(jsonStr, 'utf8'), { level: 6 });
    return {
      statusCode,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Encoding': 'gzip',
        'Vary': 'Accept-Encoding',
        'Cache-Control': 'public, max-age=15, stale-while-revalidate=60',
        ...CORS_HEADERS,
        ...extraHeaders
      },
      body: gz.toString('base64'),
      isBase64Encoded: true
    };
  }
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
      ...CORS_HEADERS,
      ...extraHeaders
    },
    body: jsonStr
  };
}

interface WarmJsonCacheEntry {
  jsonStr: string;
  gzipBase64: string;
  ts: number;
  ttlMs: number;
}
const warmRouteCache = new Map<string, WarmJsonCacheEntry>();
const inFlightRouteWork = new Map<string, Promise<WarmJsonCacheEntry>>();

function compactNetlifyChannel(c: any): any {
  const out: any = {};
  for (const [k, v] of Object.entries(c)) {
    if (v === '' || v === null || v === undefined) continue;
    if (k === 'url' && v === c.stream_url) continue;
    if (k === 'keyId' && v === c.key_id) continue;
    if (k === 'group' && v === c.category) continue;
    out[k] = v;
  }
  return out;
}

async function cachedJsonEndpoint(
  cacheKey: string,
  ttlMs: number,
  forceRefresh: boolean,
  acceptEncoding: string,
  fetcher: () => Promise<unknown>,
  ttlSelector?: (payload: unknown) => number
): Promise<NetlifyResult> {
  const now = Date.now();
  const cached = warmRouteCache.get(cacheKey);
  if (!forceRefresh && cached && now - cached.ts < (cached.ttlMs ?? ttlMs)) {
    const useGzip = acceptEncoding.toLowerCase().includes('gzip') && cached.jsonStr.length > 1024;
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Vary': 'Accept-Encoding',
        'Cache-Control': 'public, max-age=20, s-maxage=30, stale-while-revalidate=90',
        ...(useGzip ? { 'Content-Encoding': 'gzip' } : {}),
        ...CORS_HEADERS
      },
      body: useGzip ? cached.gzipBase64 : cached.jsonStr,
      isBase64Encoded: useGzip
    };
  }

  let promise = inFlightRouteWork.get(cacheKey);
  if (!promise) {
    promise = (async () => {
      const payload = await fetcher();
      const jsonStr = JSON.stringify(payload);
      const effectiveTtl = ttlSelector ? ttlSelector(payload) : ttlMs;
      const gzipBase64 = jsonStr.length > 1024 ? zlib.gzipSync(Buffer.from(jsonStr, 'utf8'), { level: 6 }).toString('base64') : '';
      const entry: WarmJsonCacheEntry = { jsonStr, gzipBase64, ts: Date.now(), ttlMs: effectiveTtl };
      warmRouteCache.set(cacheKey, entry);
      return entry;
    })().finally(() => {
      inFlightRouteWork.delete(cacheKey);
    });
    inFlightRouteWork.set(cacheKey, promise);
  }

  const entry = await promise;
  const useGzip = acceptEncoding.toLowerCase().includes('gzip') && entry.jsonStr.length > 1024;
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Vary': 'Accept-Encoding',
      'Cache-Control': forceRefresh ? 'no-cache, must-revalidate' : 'public, max-age=20, s-maxage=30, stale-while-revalidate=90',
      ...(useGzip ? { 'Content-Encoding': 'gzip' } : {}),
      ...CORS_HEADERS
    },
    body: useGzip ? entry.gzipBase64 : entry.jsonStr,
    isBase64Encoded: useGzip
  };
}

function textResponse(
  body: string,
  statusCode = 200,
  contentType = 'text/plain; charset=utf-8',
  extraHeaders: Record<string, string> = {}
): NetlifyResult {
  return {
    statusCode,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
      ...CORS_HEADERS,
      ...extraHeaders
    },
    body
  };
}

function isSafeProxyUrl(urlStr: string): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1' ||
      hostname === '169.254.169.254' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      /^10\.\d+\.\d+\.\d+$/.test(hostname) ||
      /^192\.168\.\d+\.\d+$/.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(hostname) ||
      /^127\.\d+\.\d+\.\d+$/.test(hostname)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchTextWithTimeout(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 7000
): Promise<{ status: number; text: string; finalUrl: string } | null> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': '*/*',
        ...headers
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await res.text();
    return { status: res.status, text, finalUrl: res.url || url };
  } catch {
    return null;
  }
}

function parseJsonSafely(input: unknown): any {
  if (!input) return null;
  if (typeof input === 'object') return input;
  if (typeof input !== 'string') return null;
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

function isCookieExpired(cookie?: string | null, marginSeconds = 30): boolean {
  if (!cookie) return true;
  const expMatch = cookie.match(/exp=(\d+)/);
  if (expMatch && expMatch[1]) {
    return Date.now() >= parseInt(expMatch[1], 10) * 1000 - marginSeconds * 1000;
  }
  return false;
}

function extractTokenParam(str?: string | null): string {
  if (!str || typeof str !== 'string') return '';
  const match = str.match(/((?:__hdnea__|hdnea|hdntl)=[^&#\s"';]+)/i);
  return match ? match[1] : '';
}

function getCookieExpNum(cookie?: string | null): number {
  if (!cookie) return 0;
  const m = String(cookie).match(/exp=(\d+)/);
  return m && m[1] ? parseInt(m[1], 10) : 0;
}

function isWildcardCookieToken(cookie?: string | null): boolean {
  if (!cookie) return false;
  return cookie.includes('acl=/*') || cookie.includes('acl=%2f*') || !cookie.includes('acl=');
}

function extractAclPrefix(cookie?: string | null): string {
  if (!cookie) return '';
  const m = String(cookie).match(/acl=([^~;\s]+)/i);
  if (!m || !m[1]) return '';
  let decoded = m[1];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {}
  return decoded.replace(/\*+$/, '').toLowerCase();
}

function getNormalizedUrlPath(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  try {
    return new URL(String(rawUrl)).pathname.replace(/\/+/g, '/').toLowerCase();
  } catch {
    return String(rawUrl).split('?')[0].replace(/^https?:\/\/[^/]+/i, '').replace(/\/+/g, '/').toLowerCase();
  }
}

function aclMatchesStreamUrl(cookie: string, streamUrl: string): boolean {
  if (!cookie) return false;
  if (isWildcardCookieToken(cookie)) return true;
  const aclPrefix = extractAclPrefix(cookie);
  if (!aclPrefix) return true;
  const path = getNormalizedUrlPath(streamUrl);
  return Boolean(path && path.startsWith(aclPrefix));
}

function replaceOrAttachTokenInUrl(rawUrl: string, tokenParam: string): string {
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

function extractStarCookieBundle(starChannels: any[]) {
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
    const tok = extractTokenParam(ch.cookie) || extractTokenParam(rawUrl);
    if (!tok) continue;
    const expNum = getCookieExpNum(tok);
    const isFresh = !isCookieExpired(tok, 30);
    const isWild = isWildcardCookieToken(tok);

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

function escapeXmlAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rewriteMpdManifest(content: string, baseUrlStr: string): string {
  if (!content || typeof content !== 'string' || !content.includes('<MPD')) return content;
  let baseDir = baseUrlStr;
  try {
    baseDir = new URL('.', baseUrlStr).toString();
  } catch {}
  let out = content.replace(/<BaseURL([^>]*)>([^<]+)<\/BaseURL>/gi, (_m, attrs, rawBase) => {
    const trimmed = String(rawBase || '').trim();
    if (!trimmed) return _m;
    try {
      const resolved = new URL(trimmed.replace(/&amp;/g, '&'), baseUrlStr).toString();
      return `<BaseURL${attrs}>${escapeXmlAttr(resolved)}</BaseURL>`;
    } catch {
      return _m;
    }
  });
  out = out.replace(/\b(sourceURL|xlink:href)="([^"]+)"/gi, (_m, attr, rawRef) => {
    const trimmed = String(rawRef || '').trim();
    if (!trimmed || /^https?:\/\//i.test(trimmed)) return _m;
    try {
      const resolved = new URL(trimmed.replace(/&amp;/g, '&'), baseUrlStr).toString();
      return `${attr}="${escapeXmlAttr(resolved)}"`;
    } catch {
      return _m;
    }
  });
  const firstPeriodIdx = out.search(/<Period\b/i);
  const headSection = firstPeriodIdx !== -1 ? out.slice(0, firstPeriodIdx) : out;
  if (!/<BaseURL[\s>]/i.test(headSection)) {
    out = out.replace(/(<MPD\b[^>]*>)/i, `$1\n  <BaseURL>${escapeXmlAttr(baseDir)}</BaseURL>`);
  }
  return out;
}

function getAlternateSubdomain1Url(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.host.toLowerCase();
    let newHost = host;
    if (host.startsWith('stream.')) newHost = host.replace(/^stream\./, 'stream1.');
    else if (host.startsWith('stream1.')) newHost = host.replace(/^stream1\./, 'stream.');
    else if (host.startsWith('live.')) newHost = host.replace(/^live\./, 'live1.');
    else if (host.startsWith('live1.')) newHost = host.replace(/^live1\./, 'live.');
    else if (host.startsWith('server.')) newHost = host.replace(/^server\./, 'server1.');
    else if (host.startsWith('server1.')) newHost = host.replace(/^server1\./, 'server.');
    else if (host.startsWith('play.')) newHost = host.replace(/^play\./, 'play1.');
    else if (host.startsWith('play1.')) newHost = host.replace(/^play1\./, 'play.');
    if (newHost !== host) {
      parsed.host = newHost;
      return parsed.toString();
    }
  } catch {}
  return null;
}

function maskUrlForProxy(rawUrl: string, cookie = '', referer = '', userAgent = '', origin = '', proxyBase = '/api'): string {
  const payload = JSON.stringify({
    u: rawUrl,
    c: cookie,
    r: referer,
    a: userAgent,
    o: origin,
    exp: Date.now() + 30 * 60 * 1000
  });
  const lower = rawUrl.toLowerCase();
  let lowerPath = lower.split('?')[0];
  try {
    lowerPath = new URL(rawUrl).pathname.toLowerCase();
  } catch {}
  const isTs = /\.(ts|m4s|m4a|m4v|cmfv|cmfa|mp4|aac|mp3|key)(\b|$)/i.test(lowerPath);
  const isM3u8 = !isTs && (lowerPath.includes('.m3u8') || lowerPath.endsWith('.m3u') || lower.includes('.m3u8'));
  const ext = isM3u8 ? 'm3u8' : (isTs ? 'ts' : 'bin');
  return `${proxyBase}/live/chunk.${ext}?d=${xorEncrypt(payload, STREAM_OBFUSCATION_KEY)}`;
}

function rewritePlainSlivManifest(content: string, baseUrl: string, proxyBase = '/api'): string {
  const baseObj = new URL(baseUrl);
  const resolveToSliv = (ref: string) => {
    try {
      const resolved = new URL(ref, baseObj).toString();
      return `${proxyBase}/sliv-stream?url=${encodeURIComponent(resolved)}`;
    } catch {
      return ref;
    }
  };
  return content
    .split(/\r?\n/)
    .map(line => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        if (trimmed.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${resolveToSliv(uri)}"`);
        }
        return line;
      }
      return resolveToSliv(trimmed);
    })
    .join('\n');
}

function rewriteM3u8Manifest(content: string, baseUrl: string, cookie = '', referer = '', userAgent = '', origin = '', proxyBase = '/api'): string {
  const baseObj = new URL(baseUrl);
  const resolveAndMask = (ref: string) => {
    try {
      const resolved = new URL(ref, baseObj).toString();
      return maskUrlForProxy(resolved, cookie, referer, userAgent, origin, proxyBase);
    } catch {
      return ref;
    }
  };
  return content
    .split(/\r?\n/)
    .map(line => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        if (trimmed.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${resolveAndMask(uri)}"`);
        }
        return line;
      }
      return resolveAndMask(trimmed);
    })
    .join('\n');
}

let cachedSfPlaylistText: string | null = null;
let lastSfPlaylistFetch = 0;
let inFlightSfPlaylistPromise: Promise<string | null> | null = null;
let cachedGioM3uText: string | null = null;
let lastGioM3uFetch = 0;
let inFlightGioM3uPromise: Promise<string | null> | null = null;
let netlifyPlaylistVersion = 1;
let netlifyLastPlaylistUpdatedAt = Date.now();
let netlifyLastChannelCount = 0;

function bumpNetlifyPlaylistVersion(count?: number) {
  netlifyPlaylistVersion += 1;
  netlifyLastPlaylistUpdatedAt = Date.now();
  if (typeof count === 'number' && count > 0) {
    netlifyLastChannelCount = count;
  }
}

async function fetchLiveStreamFlexPlaylistText(timeoutMs = 4500): Promise<string | null> {
  const now = Date.now();
  // Short negative cache (10s) on failure so transient cold-start timeouts never poison Netlify for 2 minutes
  if (lastSfPlaylistFetch > 0 && now - lastSfPlaylistFetch < (cachedSfPlaylistText ? 45_000 : 10_000)) {
    return cachedSfPlaylistText;
  }
  if (inFlightSfPlaylistPromise) {
    return await inFlightSfPlaylistPromise;
  }
  inFlightSfPlaylistPromise = (async () => {
    try {
      const capMs = Math.min(Math.max(timeoutMs, 2000), 5000);
      const sep = STREAMFLEX_PLAYLIST_URL.includes('?') ? '&' : '?';
      const url = `${STREAMFLEX_PLAYLIST_URL}${sep}_=${Date.now()}`;
      const headerCandidates: Record<string, string>[] = [
        STREAMFLEX_PROXY_HEADERS,
        {
          ...STREAMFLEX_PROXY_HEADERS,
          'Referer': 'https://sflexzio.pages.dev/'
        }
      ];
      for (const hdrs of headerCandidates) {
        const res = await fetchTextWithTimeout(url, hdrs, capMs);
        if (res && res.status === 200 && (res.text.includes('#EXTM3U') || res.text.includes('#EXTINF'))) {
          cachedSfPlaylistText = res.text;
          lastSfPlaylistFetch = Date.now();
          return res.text;
        }
        if (res && res.status === 404) {
          break;
        }
      }
      lastSfPlaylistFetch = Date.now();
      return cachedSfPlaylistText;
    } finally {
      inFlightSfPlaylistPromise = null;
    }
  })();
  return await inFlightSfPlaylistPromise;
}

async function fetchLiveGioM3uText(timeoutMs = 4500): Promise<string | null> {
  const safeGioUrl = GIO_M3U_URL ? GIO_M3U_URL.replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/') : '';
  if (!safeGioUrl) return null;
  const now = Date.now();
  if (lastGioM3uFetch > 0 && now - lastGioM3uFetch < (cachedGioM3uText ? 60_000 : 12_000)) {
    return cachedGioM3uText;
  }
  if (inFlightGioM3uPromise) {
    return await inFlightGioM3uPromise;
  }
  inFlightGioM3uPromise = (async () => {
    try {
      const sep = safeGioUrl.includes('?') ? '&' : '?';
      const isSflexLive = /sflex\.live/i.test(safeGioUrl);
      const isSflexGio = /sflex\.(?:fun|live)/i.test(safeGioUrl);
      const res = await fetchTextWithTimeout(
        `${safeGioUrl}${sep}_=${Date.now()}`,
        {
          'User-Agent': isSflexLive
            ? 'VLC/3.0.18 LibVLC/3.0.18'
            : (isSflexGio
              ? 'okhttp/4.12.0'
              : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'),
          'Accept': '*/*',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache'
        },
        Math.min(Math.max(timeoutMs, 2000), 5000)
      );
      if (res && res.status === 200 && (res.text.includes('#EXTM3U') || res.text.includes('#EXTINF'))) {
        cachedGioM3uText = res.text;
        lastGioM3uFetch = Date.now();
        return res.text;
      }
      lastGioM3uFetch = Date.now();
      return cachedGioM3uText;
    } finally {
      inFlightGioM3uPromise = null;
    }
  })();
  return await inFlightGioM3uPromise;
}

function buildNetlifySfCookieSummaryFromChannels(channels: any[], starChannels: any[] = []) {
  const byBaseUrl: Record<string, { cookie: string; expires: string; rawId: string }> = {};
  const entries: Array<[string, string, string, string, string]> = [];
  let maxExp = 0;
  let wildcardCookie = '';
  const recentCutoffMs = Date.now() - 24 * 60 * 60 * 1000;

  const pushChannels = (list: any[], allowRecent: boolean) => {
    for (const ch of Array.isArray(list) ? list : []) {
      const rawUrl = String(ch?.url || ch?.stream_url || '').trim();
      if (!rawUrl || rawUrl.toLowerCase().includes('slivcdn.com')) continue;
      const tok = extractTokenParam(ch?.cookie) || extractTokenParam(rawUrl);
      if (!tok) continue;
      const expNum = getCookieExpNum(tok);
      const isFresh = !isCookieExpired(tok, 30);
      const isRecent = allowRecent && expNum > 0 && expNum * 1000 >= recentCutoffMs;
      if (!isFresh && !isRecent) continue;
      const baseKey = rawUrl.split('?')[0].toLowerCase().replace(/\/+$/, '');
      const rawId = String((ch as any).raw_id || '').trim().toLowerCase();
      const normName = String(ch.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      const licenseKey = String(ch.licenseKey || (ch.key_id && ch.key ? `${ch.key_id}:${ch.key}` : '') || '');
      const existing = byBaseUrl[baseKey];
      const existingExp = existing ? parseInt(existing.expires || '0', 10) : 0;
      if (!existing || expNum >= existingExp) {
        byBaseUrl[baseKey] = { cookie: tok, expires: expNum ? String(expNum) : '', rawId };
      }
      entries.push([rawUrl.split('?')[0], rawId, normName, tok, licenseKey]);
      if (expNum > maxExp) maxExp = expNum;
      if (!wildcardCookie && isFresh && isWildcardCookieToken(tok)) {
        wildcardCookie = tok;
      }
    }
  };

  pushChannels(channels, false);
  pushChannels(starChannels, true);

  const starBundle = extractStarCookieBundle(starChannels);
  const fallbackCookie = wildcardCookie || starBundle.fallbackCookie || '';

  return {
    updatedAt: entries.length > 0 ? Date.now() : 0,
    maxExp,
    count: entries.length,
    wildcardCookie,
    fallbackCookie,
    entries,
    byBaseUrl
  };
}

function buildNetlifySfCookieSummary(playlistText: string | null, starChannels: any[] = []) {
  const parsed = playlistText && (playlistText.includes('#EXTINF:') || playlistText.includes('#EXTM3U'))
    ? parseM3U(playlistText, 'General', 'sf-')
    : [];
  return buildNetlifySfCookieSummaryFromChannels(parsed, starChannels);
}

function enrichChannelsWithSfText(channels: any[], playlistText: string | null, starChannels: any[] = []): any[] {
  if (!Array.isArray(channels) || channels.length === 0) return channels;
  const parsedSf = playlistText && (playlistText.includes('#EXTINF:') || playlistText.includes('#EXTM3U'))
    ? parseM3U(playlistText, 'General', 'sf-')
    : [];
  const starBundle = extractStarCookieBundle(starChannels);
  if (parsedSf.length === 0 && starChannels.length === 0) return channels;

  const byBase = new Map<string, any>();
  const byPath = new Map<string, any>();
  const byAclPrefix = new Map<string, any>();
  const byRawId = new Map<string, any>();
  const byNormName = new Map<string, any>();
  let wildcardRec: any = null;
  const recentCutoffMs = Date.now() - 24 * 60 * 60 * 1000;

  const upsert = (target: Map<string, any>, key: string, rec: any) => {
    if (!key) return;
    const prev = target.get(key);
    if (!prev || rec.expNum >= prev.expNum) {
      target.set(key, rec);
    }
  };

  const ingest = (list: any[], allowRecent: boolean) => {
    for (const s of list) {
      const u = String(s?.url || s?.stream_url || '').trim();
      const tok = extractTokenParam(s?.cookie) || extractTokenParam(u);
      if (!u || !tok || u.toLowerCase().includes('slivcdn.com')) continue;
      const expNum = getCookieExpNum(tok);
      const isFresh = !isCookieExpired(tok, 30);
      const isRecent = allowRecent && expNum > 0 && expNum * 1000 >= recentCutoffMs;
      if (!isFresh && !isRecent) continue;

      const aclPrefix = extractAclPrefix(tok);
      const rec = { ...s, tok, expNum, expires: expNum ? String(expNum) : '', isFresh };
      upsert(byBase, u.split('?')[0].toLowerCase().replace(/\/+$/, ''), rec);
      upsert(byPath, getNormalizedUrlPath(u), rec);
      if (aclPrefix && aclPrefix !== '/') upsert(byAclPrefix, aclPrefix, rec);
      const rid = String((s as any).raw_id || '').trim().toLowerCase();
      if (rid) upsert(byRawId, rid, rec);
      const normName = String(s.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (normName) upsert(byNormName, normName, rec);
      if (isFresh && isWildcardCookieToken(tok) && (!wildcardRec || expNum > wildcardRec.expNum)) {
        wildcardRec = rec;
      }
    }
  };

  ingest(parsedSf, false);
  ingest(starChannels, true);

  const fallbackWildcard = wildcardRec?.tok || starBundle.validWildcard || '';
  const fallbackStarCookie = fallbackWildcard || starBundle.fallbackCookie || '';

  return channels.map(ch => {
    const u = String(ch.url || ch.stream_url || '').trim();
    const lowerU = u.toLowerCase();
    if (!u || lowerU.includes('slivcdn.com') || lowerU.includes('sflex.fun') || lowerU.includes('sflex.live')) return ch;

    const curTok = extractTokenParam(ch.cookie) || extractTokenParam(u);
    const curExp = getCookieExpNum(curTok);
    const curExpired = !curTok || isCookieExpired(curTok, 30);
    const isUsable = (rec?: any): boolean => Boolean(rec && (rec.isFresh || (curExpired && rec.expNum > curExp)));

    const baseKey = u.split('?')[0].toLowerCase().replace(/\/+$/, '');
    const urlPath = getNormalizedUrlPath(u);
    const rid = String(ch.raw_id || ch.id || '').replace(/^(?:jio|jiostb)-/i, '').trim().toLowerCase();
    const normName = String(ch.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

    let hit = byBase.get(baseKey);
    if (!isUsable(hit)) hit = undefined;
    if (!hit && urlPath) {
      const pathHit = byPath.get(urlPath);
      if (isUsable(pathHit)) hit = pathHit;
      if (!hit) {
        for (const [prefix, rec] of byAclPrefix.entries()) {
          if (urlPath.startsWith(prefix) && isUsable(rec)) {
            hit = rec;
            break;
          }
        }
      }
    }
    if (!hit && rid) {
      const idHit = byRawId.get(rid);
      if (isUsable(idHit) && aclMatchesStreamUrl(idHit.tok, u)) hit = idHit;
    }
    if (!hit && normName) {
      const nameHit = byNormName.get(normName);
      if (isUsable(nameHit) && aclMatchesStreamUrl(nameHit.tok, u)) hit = nameHit;
    }

    if (hit) {
      const shouldUpgrade = !curTok || (curExpired && hit.expNum > curExp) || (hit.isFresh && hit.expNum > curExp);
      const inlineTok = extractTokenParam(u);
      const nextUrl = (shouldUpgrade && inlineTok) ? replaceOrAttachTokenInUrl(u, hit.tok) : ch.url;
      const nextStreamUrl = (shouldUpgrade && ch.stream_url && extractTokenParam(ch.stream_url))
        ? replaceOrAttachTokenInUrl(ch.stream_url, hit.tok)
        : (nextUrl || ch.stream_url);
      return {
        ...ch,
        url: nextUrl,
        stream_url: nextStreamUrl,
        cookie: shouldUpgrade ? hit.tok : ch.cookie,
        cookie_expires: shouldUpgrade ? (hit.expires || ch.cookie_expires) : ch.cookie_expires,
        key_id: ch.key_id || hit.key_id || '',
        keyId: ch.keyId || hit.keyId || hit.key_id || '',
        key: ch.key || hit.key || '',
        licenseKey: ch.licenseKey || hit.licenseKey || '',
        sportlink: ch.sportlink || hit.sportlink
      };
    }

    if (curExpired && fallbackStarCookie) {
      const chosenTok =
        (fallbackWildcard && aclMatchesStreamUrl(fallbackWildcard, u) ? fallbackWildcard : '') ||
        ((!curTok || getCookieExpNum(fallbackStarCookie) > curExp) ? fallbackStarCookie : '');
      if (chosenTok) {
        const expStr = String(getCookieExpNum(chosenTok) || '');
        const inlineTok = extractTokenParam(u);
        const nextUrl = inlineTok ? replaceOrAttachTokenInUrl(u, chosenTok) : ch.url;
        const nextStreamUrl = ch.stream_url && extractTokenParam(ch.stream_url)
          ? replaceOrAttachTokenInUrl(ch.stream_url, chosenTok)
          : (nextUrl || ch.stream_url);
        return {
          ...ch,
          url: nextUrl,
          stream_url: nextStreamUrl,
          cookie: chosenTok,
          cookie_expires: expStr || ch.cookie_expires
        };
      }
    }

    return ch;
  });
}

let cachedGioChannelsWarm: any[] = [];
let lastGioWarmFetch = 0;
let cachedStbChannelsWarm: any[] = [];
let lastStbWarmFetch = 0;
let inFlightStbPromise: Promise<any[]> | null = null;
let cachedHotstarWarm: any[] = [];
let lastHotstarWarmFetch = 0;
let inFlightHotstarWarmPromise: Promise<any[]> | null = null;

async function fetchLiveHotstarChannels(timeoutMs = 7000, allowSlowFallback = true): Promise<any[]> {
  const now = Date.now();
  const hasValidCached = cachedHotstarWarm.some(c => Boolean(c.cookie) && !isCookieExpired(c.cookie, 30));
  if (cachedHotstarWarm.length > 0 && hasValidCached && now - lastHotstarWarmFetch < 120_000) {
    return cachedHotstarWarm;
  }

  if (inFlightHotstarWarmPromise) {
    const budgetWaitMs = Math.min(timeoutMs, 8500);
    return await Promise.race([
      inFlightHotstarWarmPromise,
      new Promise<any[]>(resolve => setTimeout(() => resolve(cachedHotstarWarm), budgetWaitMs))
    ]);
  }

  const work = (async (): Promise<any[]> => {
    const safeBudgetMs = Math.min(Math.max(timeoutMs, 2500), 8500);
    const deadline = Date.now() + safeBudgetMs;
    const remaining = () => Math.max(0, deadline - Date.now());

    let staleParsed: any[] = [];
    if (HOTSTAR_M3U_URL) {
      const m3uTimeout = Math.min(3500, Math.max(1500, remaining()));
      const sep = HOTSTAR_M3U_URL.includes('?') ? '&' : '?';
      const res = await fetchTextWithTimeout(`${HOTSTAR_M3U_URL}${sep}_=${Date.now()}`, {}, m3uTimeout);
      if (res?.status === 200) {
        const parsed = parseHotstarM3U(res.text);
        if (parsed.length > 0) {
          const hasFresh = parsed.some(c => Boolean(c.cookie) && !isCookieExpired(c.cookie, 30));
          if (hasFresh) {
            cachedHotstarWarm = parsed;
            lastHotstarWarmFetch = Date.now();
            return parsed;
          }
          staleParsed = parsed;
        }
      }
    }

    const fbRemaining = remaining();
    if (HOTSTAR_M3U_FALLBACK_URL && (allowSlowFallback ? fbRemaining >= 1500 : fbRemaining >= 2200)) {
      const fbTimeout = allowSlowFallback ? fbRemaining : Math.min(fbRemaining, 3200);
      const fbRes = await fetchTextWithTimeout(HOTSTAR_M3U_FALLBACK_URL, { 'User-Agent': 'okhttp/4.12.0' }, fbTimeout);
      if (fbRes?.status === 200) {
        const parsedFb = parseHotstarM3U(fbRes.text);
        const freshCookie = parsedFb.find(c => Boolean(c.cookie) && !isCookieExpired(c.cookie, 30))?.cookie || '';
        if (staleParsed.length > 0 && freshCookie) {
          const refreshed = staleParsed.map(ch => {
            const match = parsedFb.find(fb =>
              (fb.name && ch.name && fb.name.toLowerCase() === ch.name.toLowerCase()) ||
              (fb.language && ch.language && fb.language.toLowerCase() === ch.language.toLowerCase())
            );
            const rawExisting = unwrapHotstarProxyUrl(String(match?.stream_url || match?.url || ch.stream_url || ch.url || ''));
            const targetBase = rawExisting.split('?')[0];
            const useCookie = match?.cookie || freshCookie;
            const proxied = processHotstarUrl(`${targetBase}?cookie=${encodeURIComponent(useCookie)}`);
            return {
              ...ch,
              stream_url: proxied,
              url: proxied,
              cookie: useCookie
            };
          });
          cachedHotstarWarm = refreshed;
          lastHotstarWarmFetch = Date.now();
          return refreshed;
        }
        if (parsedFb.length > 0) {
          cachedHotstarWarm = parsedFb;
          lastHotstarWarmFetch = Date.now();
          return parsedFb;
        }
      }
    }

    if (staleParsed.length > 0) {
      return staleParsed;
    }
    return cachedHotstarWarm;
  })().finally(() => {
    inFlightHotstarWarmPromise = null;
  });

  inFlightHotstarWarmPromise = work;
  return await work;
}

let cachedMergedJioJsonWarm: any[] = [];
let lastMergedJioJsonWarmFetch = 0;
let inFlightMergedJioJsonPromise: Promise<any[]> | null = null;

async function fetchMergedJioJsonList(timeoutMs = 5000, forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedMergedJioJsonWarm.length > 0 && now - lastMergedJioJsonWarmFetch < 120_000) {
    return cachedMergedJioJsonWarm;
  }
  if (inFlightMergedJioJsonPromise) {
    return await inFlightMergedJioJsonPromise;
  }
  inFlightMergedJioJsonPromise = (async () => {
    try {
      const [plusRes, jstrRes] = await Promise.all([
        JIO_PLUS_JSON_URL
          ? fetchTextWithTimeout(
              `${JIO_PLUS_JSON_URL}${JIO_PLUS_JSON_URL.includes('?') ? '&' : '?'}_=${Date.now()}`,
              { Accept: 'application/json, */*' },
              Math.min(Math.max(timeoutMs, 2500), 5500)
            )
          : Promise.resolve(null),
        JIO_STR4WEB_JSON_URL
          ? fetchTextWithTimeout(JIO_STR4WEB_JSON_URL, { Accept: 'application/json, */*' }, Math.min(Math.max(timeoutMs, 2500), 5500))
          : Promise.resolve(null)
      ]);
      const plusRaw = plusRes?.status === 200 ? parseJsonSafely(plusRes.text) : null;
      const plusList = Array.isArray(plusRaw) || (plusRaw && typeof plusRaw === 'object') ? parseJioPlusData(plusRaw) : [];

      const jstrRaw = jstrRes?.status === 200 ? parseJsonSafely(jstrRes.text) : null;
      const jstrList = Array.isArray(jstrRaw) || (jstrRaw && typeof jstrRaw === 'object') ? parseJioPlusData(jstrRaw) : [];

      const merged = mergeJioStbChannelLists(plusList, jstrList);
      if (merged.length > 0) {
        cachedMergedJioJsonWarm = merged;
        lastMergedJioJsonWarmFetch = Date.now();
        return merged;
      }
      return cachedMergedJioJsonWarm;
    } finally {
      inFlightMergedJioJsonPromise = null;
    }
  })();
  return await inFlightMergedJioJsonPromise;
}

function listHasFreshCookie(list: any[]): boolean {
  for (let i = 0; i < Math.min(list.length, 40); i++) {
    const ch = list[i];
    const u = String(ch?.stream_url || ch?.url || '');
    if (/sflex\.live/i.test(u)) return true;
    const tok = extractTokenParam(ch?.cookie) || extractTokenParam(u);
    if (tok && !isCookieExpired(tok, 30)) return true;
  }
  return false;
}

function buildJioStbFromSources(
  sfText: string | null,
  gioM3uText: string | null,
  jsonPool: any[],
  starList: any[]
): any[] {
  const normKey = (s?: string | null) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const directByRawId = new Map<string, any>();
  const directByNormName = new Map<string, any>();
  for (const s of (Array.isArray(jsonPool) ? jsonPool : [])) {
    if (!s) continue;
    const sUrl = String(s.stream_url || s.url || '').trim();
    const rid = String(s.raw_id || s.id || '').replace(/^(?:jiostb|jio)-/i, '').trim().toLowerCase();
    const norm = normKey(s.name);
    const sIsDirect = Boolean(sUrl && !/sflex\.(?:fun|live)/i.test(sUrl));
    const curId = rid ? directByRawId.get(rid) : null;
    if (rid && (!curId || (sIsDirect && /sflex\.(?:fun|live)/i.test(String(curId.stream_url || curId.url || ''))))) {
      directByRawId.set(rid, s);
    }
    const curName = norm ? directByNormName.get(norm) : null;
    if (norm && (!curName || (sIsDirect && /sflex\.(?:fun|live)/i.test(String(curName.stream_url || curName.url || ''))))) {
      directByNormName.set(norm, s);
    }
  }

  const rawPlaylistText =
    (gioM3uText && (gioM3uText.includes('#EXTINF') || gioM3uText.includes('#EXTM3U')))
      ? gioM3uText
      : (sfText && (sfText.includes('#EXTINF') || sfText.includes('#EXTM3U')))
        ? sfText
        : '';

  let mapped: any[] = [];
  if (rawPlaylistText) {
    const parsed = parseM3U(rawPlaylistText, 'General', 'jiostb-');
    mapped = parsed.map((c, idx) => {
      const baseUrl = String(c.stream_url || c.url || '').replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
      const urlIdMatch = baseUrl.match(/\/Sflex-Jio\/([^/]+)\//i);
      const rawIdKey = String((c as any).raw_id || urlIdMatch?.[1] || c.id || idx + 1).replace(/^(?:jiostb|jio)-/i, '').trim();
      const rawIdLower = rawIdKey.toLowerCase();
      const normName = normKey(c.name);
      const originalCat = String(c.category || c.group || 'General').trim() || 'General';
      const directMatch = (rawIdLower ? directByRawId.get(rawIdLower) : undefined) || (normName ? directByNormName.get(normName) : undefined);

      let chosenUrl = baseUrl;
      let chosenToken = extractTokenParam(c.cookie) || extractTokenParam(baseUrl);
      let chosenLogo = String(c.logo || '').trim();
      let chosenKid = c.key_id || c.keyId || '';
      let chosenKey = c.key || '';
      let chosenLicenseKey = c.licenseKey ? String(c.licenseKey).replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/') : '';
      let chosenSportlink = Array.isArray((c as any).sportlink)
        ? (c as any).sportlink
        : (chosenLicenseKey && !/^https?:/i.test(chosenLicenseKey) ? chosenLicenseKey.split(',') : []);

      if (directMatch) {
        const matchUrl = String(directMatch.stream_url || directMatch.url || '').trim();
        const matchToken = extractTokenParam(directMatch.cookie) || extractTokenParam(matchUrl);
        const baseIsSflex = /sflex\.(?:fun|live)/i.test(baseUrl);
        const matchIsDirect = Boolean(matchUrl && !/sflex\.(?:fun|live)/i.test(matchUrl));
        const matchExp = getCookieExpNum(matchToken);
        const baseExp = getCookieExpNum(chosenToken);
        const shouldReplaceUrl = matchIsDirect && !/sflex\.live/i.test(baseUrl) && (baseIsSflex || !baseUrl || (matchToken && !isCookieExpired(matchToken, 30) && matchExp >= baseExp));

        if (shouldReplaceUrl) {
          chosenUrl = matchUrl;
          chosenToken = matchToken || chosenToken;
        } else if (matchToken && (!chosenToken || matchExp > baseExp) && !isCookieExpired(matchToken, 30)) {
          chosenToken = matchToken;
        }

        if (!chosenLogo && directMatch.logo) chosenLogo = directMatch.logo;
        if (directMatch.licenseKey && (!chosenLicenseKey || /sflex\.fun/i.test(String(chosenLicenseKey)) || String(directMatch.licenseKey).length > String(chosenLicenseKey).length)) {
          chosenLicenseKey = directMatch.licenseKey;
          chosenKid = directMatch.key_id || directMatch.keyId || chosenKid;
          chosenKey = directMatch.key || chosenKey;
          chosenSportlink = Array.isArray(directMatch.sportlink) && directMatch.sportlink.length > 0 ? directMatch.sportlink : chosenSportlink;
        }
      }

      const expMatch = chosenToken ? chosenToken.match(/exp=(\d+)/) : null;
      return {
        ...c,
        id: `jiostb-${rawIdKey || idx + 1}`,
        raw_id: rawIdKey || String(idx + 1),
        stream_url: chosenUrl,
        url: chosenUrl,
        logo: chosenLogo,
        cookie: chosenToken || c.cookie || '',
        cookie_expires: expMatch?.[1] || (c as any).cookie_expires || '',
        key_id: chosenKid,
        keyId: chosenKid,
        key: chosenKey,
        licenseKey: chosenLicenseKey,
        sportlink: chosenSportlink,
        category: 'Jio STB',
        group: 'Jio STB',
        event_category: originalCat,
        source: 'jiostb',
        userAgent: 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv',
        is_stb: true
      };
    });
  }

  if (mapped.length === 0 && Array.isArray(jsonPool) && jsonPool.length > 0) {
    mapped = jsonPool.map((ch: any, idx: number) => ({
      ...ch,
      id: `jiostb-${String(ch.raw_id || idx + 1).trim()}`,
      category: 'Jio STB',
      group: 'Jio STB',
      source: 'jiostb',
      is_stb: true
    }));
  }

  if (mapped.length === 0) return [];

  const usedIds = new Set<string>();
  const uniqueChannels = mapped.map((ch: any, idx: number) => {
    const baseId = ch.id || `jiostb-${idx + 1}`;
    let finalId = baseId;
    let counter = 1;
    while (usedIds.has(finalId)) {
      counter++;
      finalId = `${baseId}-${counter}`;
    }
    usedIds.add(finalId);
    return finalId === ch.id ? ch : { ...ch, id: finalId };
  });

  return enrichChannelsWithSfText(uniqueChannels, sfText, starList);
}

async function fetchGioChannelsList(
  timeoutMs = 5000,
  sfTextOverride?: string | null,
  forceRefresh = false,
  starOverride?: any[]
): Promise<any[]> {
  const now = Date.now();
  const cachedIsFresh = listHasFreshCookie(cachedGioChannelsWarm);
  if (!forceRefresh && cachedGioChannelsWarm.length > 0 && cachedIsFresh && now - lastGioWarmFetch < 35_000) {
    return (sfTextOverride || (starOverride && starOverride.length > 0))
      ? enrichChannelsWithSfText(cachedGioChannelsWarm, sfTextOverride ?? null, starOverride || [])
      : cachedGioChannelsWarm;
  }

  const [gioM3uText, sfText, jsonPool, starList] = await Promise.all([
    fetchLiveGioM3uText(Math.min(timeoutMs, 4500)).catch(() => null),
    sfTextOverride !== undefined ? Promise.resolve(sfTextOverride) : fetchLiveStreamFlexPlaylistText(Math.min(timeoutMs, 4500)),
    fetchMergedJioJsonList(timeoutMs, forceRefresh).catch(() => []),
    starOverride !== undefined ? Promise.resolve(starOverride) : fetchStarChannelsList(Math.min(timeoutMs, 3000), forceRefresh).catch(() => [])
  ]);

  if (gioM3uText && (gioM3uText.includes('#EXTM3U') || gioM3uText.includes('#EXTINF'))) {
    const usedIds = new Set<string>();
    const parsed = parseM3U(gioM3uText, 'General', 'jio-').map((c, idx) => {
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
      };
    });
    if (parsed.length > 0) {
      cachedGioChannelsWarm = parsed;
      lastGioWarmFetch = Date.now();
      bumpNetlifyPlaylistVersion();
      return parsed;
    }
  }

  if (Array.isArray(jsonPool) && jsonPool.length > 0) {
    const usedIds = new Set<string>();
    const mapped = jsonPool.map((ch: any, idx: number) => {
      const rawId = String(ch.raw_id || idx + 1).trim();
      const cat = String(ch.event_category || 'General').trim() || 'General';
      const baseId = rawId ? `jio-${rawId}` : `jio-${idx + 1}`;
      let finalId = baseId;
      let counter = 1;
      while (usedIds.has(finalId)) {
        counter++;
        finalId = `${baseId}-${counter}`;
      }
      usedIds.add(finalId);
      return {
        ...ch,
        id: finalId,
        raw_id: rawId,
        category: cat,
        group: cat,
        source: 'jio',
        is_stb: false
      };
    });
    const enriched = enrichChannelsWithSfText(mapped, sfText, starList);
    if (enriched.length > 0) {
      cachedGioChannelsWarm = enriched;
      lastGioWarmFetch = Date.now();
      if (listHasFreshCookie(enriched)) {
        bumpNetlifyPlaylistVersion();
      }
    }
    return enriched;
  }

  if (sfText && (sfText.includes('#EXTM3U') || sfText.includes('#EXTINF'))) {
    const parsed = parseM3U(sfText, 'General', 'jio-').map(c => ({
      ...c,
      id: c.id.startsWith('jio-') ? c.id : `jio-${c.id}`,
      category: c.category || c.group || 'General',
      group: c.group || c.category || 'General',
      source: 'jio',
      is_stb: false
    }));
    const enrichedParsed = enrichChannelsWithSfText(parsed, null, starList);
    if (enrichedParsed.length > 0) {
      cachedGioChannelsWarm = enrichedParsed;
      lastGioWarmFetch = Date.now();
      if (listHasFreshCookie(enrichedParsed)) {
        bumpNetlifyPlaylistVersion();
      }
    }
    return enrichedParsed;
  }

  return cachedGioChannelsWarm;
}

async function fetchJioStbChannelsList(timeoutMs = 5000, forceRefresh = false, starOverride?: any[]): Promise<any[]> {
  const now = Date.now();
  const cachedIsFresh = listHasFreshCookie(cachedStbChannelsWarm);
  if (!forceRefresh && cachedStbChannelsWarm.length > 0 && cachedIsFresh && now - lastStbWarmFetch < 35_000) {
    return starOverride && starOverride.length > 0
      ? enrichChannelsWithSfText(cachedStbChannelsWarm, null, starOverride)
      : cachedStbChannelsWarm;
  }
  if (inFlightStbPromise) {
    return await inFlightStbPromise;
  }
  inFlightStbPromise = (async () => {
    try {
      const [m3uText, sfText, jsonPool, starList] = await Promise.all([
        JIO_STB_M3U_URL
          ? fetchTextWithTimeout(
              `${JIO_STB_M3U_URL}${JIO_STB_M3U_URL.includes('?') ? '&' : '?'}_=${Date.now()}`,
              { 'User-Agent': 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv' },
              Math.min(timeoutMs, 3000)
            ).then(r => (r && r.status === 200 && (r.text.includes('#EXTM3U') || r.text.includes('#EXTINF')) ? r.text : null))
          : Promise.resolve(null),
        fetchLiveStreamFlexPlaylistText(Math.min(timeoutMs, 4500)),
        fetchMergedJioJsonList(timeoutMs, forceRefresh).catch(() => []),
        starOverride !== undefined ? Promise.resolve(starOverride) : fetchStarChannelsList(Math.min(timeoutMs, 3000), forceRefresh).catch(() => [])
      ]);

      if (m3uText) {
        const parsed = parseJioStbM3U(m3uText);
        if (parsed.length > 0) {
          const enriched = enrichChannelsWithSfText(parsed, sfText, starList);
          cachedStbChannelsWarm = enriched;
          lastStbWarmFetch = Date.now();
          if (listHasFreshCookie(enriched)) bumpNetlifyPlaylistVersion();
          return enriched;
        }
      }

      // Match preview server.ts: prefer pl.php (sfText), fall back to ZioTvPlus.php (okhttp), then jsonPool
      const gioM3uText = sfText ? null : await fetchLiveGioM3uText(Math.min(timeoutMs, 4500)).catch(() => null);
      const built = buildJioStbFromSources(sfText, gioM3uText, jsonPool, starList);
      if (built.length > 0) {
        cachedStbChannelsWarm = built;
        lastStbWarmFetch = Date.now();
        if (listHasFreshCookie(built)) bumpNetlifyPlaylistVersion();
        return built;
      }

      return cachedStbChannelsWarm;
    } finally {
      inFlightStbPromise = null;
    }
  })();
  return await inFlightStbPromise;
}

async function fetchLiveJioCookie(
  timeoutMs = 5000,
  sfSummary?: { wildcardCookie?: string; fallbackCookie?: string },
  starChannels?: any[]
): Promise<string> {
  if (sfSummary?.wildcardCookie && !isCookieExpired(sfSummary.wildcardCookie, 10)) {
    return sfSummary.wildcardCookie;
  }
  const starList = Array.isArray(starChannels) && starChannels.length > 0
    ? starChannels
    : await fetchStarChannelsList(Math.min(timeoutMs, 3000), false).catch(() => []);
  const starBundle = extractStarCookieBundle(starList);
  if (starBundle.validWildcard) {
    return starBundle.validWildcard;
  }
  const stb = await fetchJioStbChannelsList(timeoutMs, false, starList).catch(() => []);
  for (const s of stb) {
    const tok = extractTokenParam(s.cookie) || extractTokenParam(s.url || s.stream_url);
    if (tok && tok.includes('acl=/*') && !isCookieExpired(tok, 30)) return tok;
  }
  return sfSummary?.fallbackCookie || starBundle.fallbackCookie || '';
}

function isSonyTokenExpired(urlOrCookie?: string | null, marginSeconds = 60): boolean {
  if (!urlOrCookie) return false;
  const expMatch = String(urlOrCookie).match(/exp=(\d{9,11})/);
  if (!expMatch || !expMatch[1]) return false;
  return Date.now() >= parseInt(expMatch[1], 10) * 1000 - marginSeconds * 1000;
}

function classifySonyChannel(name: string): { event_category: string; language: string; sortPriority: number } {
  const lower = String(name || '').toLowerCase();
  let event_category = 'Entertainment';
  let language = 'Hindi';
  let sortPriority = 50;

  if (lower.includes('sport') || lower.includes('ten ') || lower.includes('six')) {
    event_category = 'Sports';
    if (lower.includes('ten 1') || lower.includes('sports 1')) sortPriority = 1;
    else if (lower.includes('ten 2') || lower.includes('sports 2')) sortPriority = 2;
    else if (lower.includes('ten 3') || lower.includes('sports 3')) sortPriority = 3;
    else if (lower.includes('ten 4') || lower.includes('sports 4')) {
      sortPriority = lower.includes('tamil') ? 4 : (lower.includes('telugu') ? 5 : 6);
    } else if (lower.includes('ten 5') || lower.includes('sports 5')) sortPriority = 7;
    else sortPriority = 8;

    if (lower.includes('tamil')) language = 'Tamil';
    else if (lower.includes('telugu')) language = 'Telugu';
    else if (lower.includes('kannada')) language = 'Kannada';
    else if (lower.includes('hindi')) language = 'Hindi';
    else language = 'English';
  } else if (lower.includes('max') || lower.includes('pix') || lower.includes('wah')) {
    event_category = 'Movies';
    language = lower.includes('pix') ? 'English' : 'Hindi';
    sortPriority = 30;
  } else if (lower.includes('bbc') || lower.includes('earth')) {
    event_category = 'Infotainment';
    if (lower.includes('tamil')) language = 'Tamil';
    else if (lower.includes('telugu')) language = 'Telugu';
    else language = 'English';
    sortPriority = 40;
  } else if (lower.includes('yay')) {
    event_category = 'Kids';
    if (lower.includes('tamil')) language = 'Tamil';
    else if (lower.includes('telugu')) language = 'Telugu';
    else if (lower.includes('kannada')) language = 'Kannada';
    else if (lower.includes('malayalam')) language = 'Malayalam';
    else if (lower.includes('bengali')) language = 'Bengali';
    else language = 'Hindi';
    sortPriority = 45;
  } else if (lower.includes('marathi')) {
    language = 'Marathi';
    sortPriority = 25;
  } else if (lower.includes('aath')) {
    language = 'Bengali';
    sortPriority = 26;
  } else if (lower.includes('vizha')) {
    language = 'Tamil';
    sortPriority = 27;
  } else {
    sortPriority = 20;
  }

  return { event_category, language, sortPriority };
}

function normalizeSonyCanonicalKey(name: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/\bsony\s+liv\s+sports\b/g, 'sony sports ten')
    .replace(/\bsony\s+sports\s+(?!ten\b)/g, 'sony sports ten ')
    .replace(/\bhd\b|\bsd\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sortSonyChannelsList(list: any[]): any[] {
  return [...list].sort((a, b) => {
    const pa = classifySonyChannel(a.name).sortPriority;
    const pb = classifySonyChannel(b.name).sortPriority;
    return (pa - pb) || String(a.name).localeCompare(String(b.name));
  });
}

function buildSonyFromLists(gioList: any[], stbList: any[]): any[] {
  const results: any[] = [];
  const seenKeys = new Set<string>();
  const usedIds = new Set<string>();
  const addSony = (ch: any) => {
    const name = String(ch?.name || '').trim();
    const url = String(ch?.stream_url || ch?.url || '').trim();
    if (!name || !url || !/\bsony\b/i.test(name)) return;
    const effectiveCookie = String(ch?.cookie || '').trim();
    if (isSonyTokenExpired(url, 60)) return;
    if (!url.includes('__hdnea__=') && !url.includes('hdnea=') && effectiveCookie && isSonyTokenExpired(effectiveCookie, 60)) return;

    const canonicalKey = normalizeSonyCanonicalKey(name);
    if (seenKeys.has(canonicalKey)) return;
    seenKeys.add(canonicalKey);

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `channel-${results.length + 1}`;
    let id = `sony-${slug}`;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `sony-${slug}-${suffix++}`;
    }
    usedIds.add(id);

    const { event_category, language } = classifySonyChannel(name);
    const keyId = String(ch.key_id || ch.keyId || '').trim();
    const key = String(ch.key || '').trim();
    const licenseKey = String(ch.licenseKey || (keyId && key ? `${keyId}:${key}` : '')).trim();

    results.push({
      ...ch,
      id,
      name,
      category: 'Sony',
      group: 'Sony',
      source: 'sony',
      event_category: event_category || ch.event_category || 'Entertainment',
      language: ch.language || language,
      stream_url: url,
      url,
      key_id: keyId,
      keyId,
      key,
      licenseKey,
      cookie: url.toLowerCase().includes('jiotvpllive') ? '' : effectiveCookie
    });
  };
  gioList.forEach(addSony);
  if (results.length < 10) stbList.forEach(addSony);
  return sortSonyChannelsList(results);
}

let lastSonyProbeUrl = '';
let lastSonyProbeOk = false;
let lastSonyProbeAt = 0;

async function probeSonyStreamFast(url: string): Promise<boolean> {
  if (!url) return false;
  const now = Date.now();
  if (lastSonyProbeUrl === url && now - lastSonyProbeAt < 60_000) {
    return lastSonyProbeOk;
  }
  try {
    const res = await fetchTextWithTimeout(url, {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    }, 1500);
    const ok = Boolean(res && res.status >= 200 && res.status < 300 && res.text.includes('#EXTM3U'));
    lastSonyProbeUrl = url;
    lastSonyProbeOk = ok;
    lastSonyProbeAt = Date.now();
    return ok;
  } catch {
    lastSonyProbeUrl = url;
    lastSonyProbeOk = false;
    lastSonyProbeAt = Date.now();
    return false;
  }
}

async function fetchSonyChannelsList(
  forceRefresh = false,
  preloadedGio?: any[],
  preloadedStb?: any[],
  preloadedSonyM3uText?: string | null,
  skipNetworkProbe = false
): Promise<any[]> {
  let unexpiredM3u: any[] = [];
  if (SONY_M3U_URL) {
    const m3uText = preloadedSonyM3uText !== undefined
      ? preloadedSonyM3uText
      : (await fetchTextWithTimeout(`${SONY_M3U_URL}${SONY_M3U_URL.includes('?') ? '&' : '?'}_=${Date.now()}`, {}, 3000))?.text || null;
    if (m3uText && (m3uText.includes('#EXTM3U') || m3uText.includes('#EXTINF:'))) {
      const parsed = parseSonyM3U(m3uText).filter((ch: any) => {
        const u = ch.stream_url || ch.url || '';
        return Boolean(u) && !isSonyTokenExpired(u, 60) && !isSonyTokenExpired(ch.cookie, 60);
      }).map((c: any) => ({
        ...c,
        category: 'Sony',
        group: 'Sony',
        source: 'sony',
        event_category: classifySonyChannel(c.name).event_category
      }));
      if (parsed.length > 0) {
        unexpiredM3u = sortSonyChannelsList(parsed);
        if (skipNetworkProbe) {
          return unexpiredM3u;
        }
        const sampleUrl = unexpiredM3u[0].stream_url || unexpiredM3u[0].url || '';
        const probeOk = await probeSonyStreamFast(sampleUrl);
        if (probeOk) {
          return unexpiredM3u;
        }
      }
    }
  }

  const [gio, stb] = await Promise.all([
    preloadedGio !== undefined ? Promise.resolve(preloadedGio) : fetchGioChannelsList(3500, undefined, forceRefresh),
    preloadedStb !== undefined ? Promise.resolve(preloadedStb) : fetchJioStbChannelsList(3500, forceRefresh)
  ]);
  const combined = buildSonyFromLists(gio, stb.length > 0 ? stb : gio);
  if (combined.length > 0) return combined;
  return unexpiredM3u;
}

function normalizeTamilLocalNameKey(name?: string | null): string {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function processTamilLocalListNetlify(channelList: any[]): any[] {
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
    return { ...ch, name: processedName };
  });
}

async function fetchTamilLocalChannelsList(timeoutMs = 4500): Promise<any[]> {
  const tamilLocalList: any[] = [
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

  const [tlR, mlR, knR, jayamR, agR, gitlabR] = await Promise.allSettled([
    TAMIL_LOCAL_M3U_URL ? fetchTextWithTimeout(`${TAMIL_LOCAL_M3U_URL}?_=${Date.now()}`, {}, timeoutMs) : Promise.resolve(null),
    TAMIL_LOCAL_ML_M3U_URL ? fetchTextWithTimeout(`${TAMIL_LOCAL_ML_M3U_URL}?_=${Date.now()}`, {}, timeoutMs) : Promise.resolve(null),
    TAMIL_LOCAL_KN_M3U_URL ? fetchTextWithTimeout(`${TAMIL_LOCAL_KN_M3U_URL}?_=${Date.now()}`, {}, timeoutMs) : Promise.resolve(null),
    JAYAMOTT_M3U_URL ? fetchTextWithTimeout(`${JAYAMOTT_M3U_URL}?_=${Date.now()}`, {}, timeoutMs) : Promise.resolve(null),
    AKASHGO_M3U_URL ? fetchTextWithTimeout(`${AKASHGO_M3U_URL}?_=${Date.now()}`, {}, timeoutMs) : Promise.resolve(null),
    TAMIL_LOCAL_GITLAB_M3U_URL ? fetchTextWithTimeout(`${TAMIL_LOCAL_GITLAB_M3U_URL}?_=${Date.now()}`, {}, timeoutMs) : Promise.resolve(null)
  ]);

  if (tlR.status === 'fulfilled' && tlR.value?.status === 200 && (tlR.value.text.includes('#EXTM3U') || tlR.value.text.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(tlR.value.text, 'Tamil Local', 'tamil-local-'));
  }
  if (mlR.status === 'fulfilled' && mlR.value?.status === 200 && (mlR.value.text.includes('#EXTM3U') || mlR.value.text.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(mlR.value.text, 'Tamil Local', 'tamil-local-ml-').map(ch => ({
      ...ch,
      language: 'Malayalam',
      category: 'Tamil Local',
      group: 'Tamil Local'
    })));
  }
  if (knR.status === 'fulfilled' && knR.value?.status === 200 && (knR.value.text.includes('#EXTM3U') || knR.value.text.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(knR.value.text, 'Tamil Local', 'tamil-local-kn-').map(ch => ({
      ...ch,
      language: 'Kannada',
      category: 'Tamil Local',
      group: 'Tamil Local'
    })));
  }
  if (jayamR.status === 'fulfilled' && jayamR.value?.status === 200 && (jayamR.value.text.includes('#EXTM3U') || jayamR.value.text.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(jayamR.value.text, 'Tamil Local', 'jayamott-').map(ch => ({
      ...ch,
      language: 'Tamil',
      category: 'Tamil Local',
      group: 'Tamil Local',
      source: 'tamil-local',
      logo: (ch.logo || '').replace(/^http:\/\/phoenixcreations\.online/, 'https://phoenixcreations.online')
    })));
  }
  if (agR.status === 'fulfilled' && agR.value?.status === 200 && (agR.value.text.includes('#EXTM3U') || agR.value.text.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(agR.value.text, 'Tamil Local', 'akashgo-'));
  }
  if (gitlabR.status === 'fulfilled' && gitlabR.value?.status === 200 && (gitlabR.value.text.includes('#EXTM3U') || gitlabR.value.text.includes('#EXTINF:'))) {
    const existingKeys = new Set<string>(
      tamilLocalList.map(c => normalizeTamilLocalNameKey(c?.name)).filter(Boolean)
    );
    const parsedGitLab = parseM3U(gitlabR.value.text, '', 'tamil-local-gl-');
    for (const ch of parsedGitLab) {
      const grpLower = String(ch.category || ch.group || '').trim().toLowerCase();
      if (grpLower !== 'local channels' && grpLower !== 'local channel') continue;
      const key = normalizeTamilLocalNameKey(ch.name);
      if (!key || existingKeys.has(key)) continue;
      existingKeys.add(key);
      tamilLocalList.push({
        ...ch,
        logo: String(ch.logo || '').trim(),
        language: 'Tamil',
        category: 'Tamil Local',
        group: 'Tamil Local',
        source: 'tamil-local'
      });
    }
  }

  return processTamilLocalListNetlify(tamilLocalList);
}

async function fetchZee5ChannelsList(timeoutMs = 4500): Promise<any[]> {
  if (ZEE5_M3U_URL) {
    const res = await fetchTextWithTimeout(`${ZEE5_M3U_URL}?_=${Date.now()}`, {}, timeoutMs);
    if (res && res.status === 200 && (res.text.includes('#EXTM3U') || res.text.includes('#EXTINF:'))) {
      const parsed = parseM3U(res.text, 'ZEE5', 'zee5-').map(c => ({
        ...c,
        id: c.id.startsWith('zee5-') ? c.id : `zee5-${c.id}`,
        category: 'ZEE5',
        group: 'ZEE5',
        source: 'zee5'
      }));
      if (parsed.length > 0) return parsed;
    }
  }
  return DEFAULT_ZEE5_CHANNELS;
}

async function fetchSonyLivChannelsList(timeoutMs = 5500): Promise<any[]> {
  const jsonRes = await fetchTextWithTimeout(`${SONYLIV_JSON_URL}?_=${Date.now()}`, {}, timeoutMs);
  return jsonRes?.status === 200 ? parseSonyLivJson(parseJsonSafely(jsonRes.text)) : [];
}

async function fetchFancodeChannelsList(timeoutMs = 4500): Promise<any[]> {
  let res = FANCODE_JSON_URL
    ? await fetchTextWithTimeout(`${FANCODE_JSON_URL}${FANCODE_JSON_URL.includes('?') ? '&' : '?'}_=${Date.now()}`, {}, timeoutMs)
    : null;
  let raw = parseJsonSafely(res?.text);
  if (raw) {
    const matches = Array.isArray(raw.matches) ? raw.matches : (Array.isArray(raw) ? raw : []);
    const parsed = matches
      .map((m: any, idx: number) => {
        if (!m) return null;
        let streamUrl = '';
        if (m.streams && typeof m.streams === 'object') {
          streamUrl = String(
            m.streams.primary ||
            m.streams.Primary_Playback_URL ||
            m.streams.fancode_cdn ||
            m.streams.fancode_bd_cdn ||
            m.streams.fancode_np_cdn ||
            m.streams.fancode_lk_cdn ||
            Object.values(m.streams).find((v: any) => typeof v === 'string' && /^https?:\/\//i.test(v.trim())) ||
            ''
          ).trim();
        }
        if (!streamUrl && m.STREAMING_CDN && typeof m.STREAMING_CDN === 'object') {
          streamUrl = String(
            m.STREAMING_CDN.Primary_Playback_URL ||
            m.STREAMING_CDN.fancode_cdn ||
            m.STREAMING_CDN.dai_google_cdn ||
            m.STREAMING_CDN.cloudfront_cdn ||
            ''
          ).trim();
        }
        if (!streamUrl) {
          streamUrl = String(m.adfree_url || m.stream_url || m.dai_url || m.url || '').trim();
        }
        const rawStatus = String(m.status || m.Status || (streamUrl ? 'LIVE' : 'UPCOMING')).trim().toUpperCase();
        const status = (rawStatus === 'UPCOMING' || rawStatus === 'NOT_STARTED')
          ? 'UPCOMING'
          : (streamUrl ? 'LIVE' : 'UPCOMING');
        const name = String(m.match_name || m.title || m.event_name || `FanCode ${idx + 1}`).trim();
        if (!name || (!streamUrl && status !== 'UPCOMING')) return null;
        const stream = streamUrl ? processFancodeUrl(streamUrl) : '';
        const itemHeaders = (m.headers && typeof m.headers === 'object') ? m.headers : {};
        return {
          id: `fc-${m.match_id || idx + 1}`,
          match_id: String(m.match_id || idx + 1),
          name,
          stream_url: stream,
          url: stream,
          logo: String(m.src || m.image || m.logo || '').trim(),
          category: 'FC',
          group: 'FC',
          event_category: String(m.event_category || m.category || 'Sports').trim(),
          language: m.language || undefined,
          status,
          startTime: m.startTime || m.start_time || '',
          referer: String(itemHeaders.Referer || itemHeaders.referer || m.referer || m.Referer || 'https://fancode.com/').trim(),
          userAgent: String(itemHeaders['User-Agent'] || itemHeaders['user-agent'] || m['user-agent'] || m.userAgent || m['User-Agent'] || 'ReactNativeVideo/9.11.1 (Linux;Android 13) AndroidXMedia3/1.6.1').trim(),
          source: 'fc'
        };
      })
      .filter(Boolean);
    parsed.sort((a: any, b: any) => {
      const aLive = a.status === 'LIVE' && Boolean(a.stream_url) ? 0 : 1;
      const bLive = b.status === 'LIVE' && Boolean(b.stream_url) ? 0 : 1;
      return aLive - bLive;
    });
    if (parsed.length > 0) return parsed;
  }
  if (FANCODE_M3U_URL) {
    const m3u = await fetchTextWithTimeout(`${FANCODE_M3U_URL}${FANCODE_M3U_URL.includes('?') ? '&' : '?'}_=${Date.now()}`, {}, timeoutMs);
    if (m3u?.status === 200 && (m3u.text.includes('#EXTM3U') || m3u.text.includes('#EXTINF:'))) {
      return parseM3U(m3u.text, 'FC', 'fc-').map((c, idx) => {
        const processed = processFancodeUrl(c.stream_url || c.url || '');
        const parsedCat = c.event_category || (c.category && c.category !== 'FC' ? c.category : '') || (c.group && c.group !== 'FC' ? c.group : '');
        return {
          ...c,
          id: c.id ? (c.id.startsWith('fc-') ? c.id : `fc-${c.id}`) : `fc-${idx + 1}`,
          stream_url: processed,
          url: processed,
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
  }
  res = FANCODE_JSON_FALLBACK_URL
    ? await fetchTextWithTimeout(`${FANCODE_JSON_FALLBACK_URL}?_=${Date.now()}`, {}, timeoutMs)
    : null;
  raw = parseJsonSafely(res?.text);
  if (raw) {
    const matches = Array.isArray(raw.matches) ? raw.matches : (Array.isArray(raw) ? raw : []);
    return matches
      .filter((m: any) => m && (m.adfree_url || m.dai_url || m.stream_url || m.url))
      .map((m: any, idx: number) => {
        const stream = processFancodeUrl(m.adfree_url || m.dai_url || m.stream_url || m.url || '');
        return {
          id: `fc-${m.match_id || idx + 1}`,
          match_id: m.match_id,
          name: m.match_name || m.title || `FanCode ${idx + 1}`,
          stream_url: stream,
          url: stream,
          logo: m.src || m.image || m.logo || '',
          category: 'FC',
          group: 'FC',
          source: 'fc'
        };
      });
  }
  return [];
}

function parseStarDataPayload(raw: any): any[] {
  const rawList = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.channels) ? raw.channels : []);
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  return rawList
    .map((ch: any, idx: number) => {
      const rawId = String(ch?.id ?? idx + 1).trim();
      const name = String(ch?.name || ch?.title || `Star Channel ${idx + 1}`).trim();
      const streamUrl = String(ch?.stream_url || ch?.url || ch?.mpd_url || '').trim();
      if (!name || !streamUrl) return null;
      const cookie = String(ch?.cookie || '').trim();
      const expMatch = cookie.match(/exp=(\d+)/);
      const cookieExpires = ch?.cookie_expire ? String(ch.cookie_expire) : (expMatch?.[1] || '');
      const keyId = String(ch?.key_id || ch?.keyId || ch?.kid || '').trim();
      const key = String(ch?.key || ch?.key_data || '').trim();
      const pairSet = new Set<string>();
      if (Array.isArray(ch?.sportlink)) {
        for (const entry of ch.sportlink) {
          const p = String(entry || '').trim();
          if (p.includes(':')) pairSet.add(p);
        }
      }
      if (keyId && key) pairSet.add(`${keyId}:${key}`);
      const sportlink = Array.from(pairSet);
      const licenseKey = (keyId && key)
        ? [`${keyId}:${key}`, ...sportlink.filter(p => p !== `${keyId}:${key}`)].join(',')
        : sportlink.join(',');
      return {
        id: rawId.toLowerCase().startsWith('star-') ? rawId : `star-${rawId}`,
        raw_id: rawId,
        name,
        logo: String(ch?.logo || ch?.logo_url || ch?.image || '').trim(),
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
      };
    })
    .filter(Boolean);
}

let cachedStarWarm: any[] = [];
let lastStarWarmFetch = 0;

async function fetchStarChannelsList(timeoutMs = 3500, forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedStarWarm.length > 0 && now - lastStarWarmFetch < 120_000) {
    return cachedStarWarm;
  }
  if (!STAR_JSON_URL) return cachedStarWarm;
  const sep = STAR_JSON_URL.includes('?') ? '&' : '?';
  const url = forceRefresh ? `${STAR_JSON_URL}${sep}_=${now}` : STAR_JSON_URL;
  const res = await fetchTextWithTimeout(url, { Accept: 'application/json' }, timeoutMs);
  if (res?.status === 200) {
    const parsed = parseStarDataPayload(parseJsonSafely(res.text));
    if (parsed.length > 0) {
      cachedStarWarm = parsed;
      lastStarWarmFetch = Date.now();
      return parsed;
    }
  }
  return cachedStarWarm;
}

function parseWillowMatchPayload(rawJson: any): any[] {
  const rawMatches = rawJson?.Matches || rawJson?.matches || (Array.isArray(rawJson) ? rawJson : []);
  if (!Array.isArray(rawMatches) || rawMatches.length === 0) return [];
  return rawMatches
    .map((m: any, idx: number) => {
      const rawTitle = String(m.title || m.synopsis || `Willow Match ${idx + 1}`).trim();
      const matchId = String(m.match_id || `match-${idx + 1}`).trim();
      let streamUrl = '';
      if (typeof m.stream_url_alpha === 'string') {
        streamUrl = m.stream_url_alpha.trim();
      } else if (m.stream_url_alpha && typeof m.stream_url_alpha === 'object') {
        streamUrl = String(
          m.stream_url_alpha['Amazon Server'] ||
          m.stream_url_alpha['Akamai Server'] ||
          m.stream_url_alpha['Fistly Server'] ||
          m.stream_url_alpha['Cloudfront Server 1'] ||
          m.stream_url_alpha['Cloudfront Server 2'] ||
          Object.values(m.stream_url_alpha).find((v: any) => typeof v === 'string' && /^https?:\/\//i.test(v)) ||
          ''
        ).trim();
      }
      if (!streamUrl) {
        if (typeof m.stream_url_bravo === 'string') {
          streamUrl = m.stream_url_bravo.trim();
        } else if (m.stream_url_bravo && typeof m.stream_url_bravo === 'object') {
          streamUrl = String(
            m.stream_url_bravo['Amazon Server'] ||
            m.stream_url_bravo['Akamai Server'] ||
            m.stream_url_bravo['Fistly Server'] ||
            m.stream_url_bravo['Cloudfront Server 1'] ||
            m.stream_url_bravo['Cloudfront Server 2'] ||
            Object.values(m.stream_url_bravo).find((v: any) => typeof v === 'string' && /^https?:\/\//i.test(v)) ||
            ''
          ).trim();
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
      const licenseKey = validKeyId && validKey ? `${validKeyId}:${validKey}` : '';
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
        logo: String(m.cover_image || m.image || m.logo || '').trim(),
        category: 'Willow Match',
        group: 'Willow Match',
        event_category: 'Cricket',
        status: String(m.status || (streamUrl ? 'LIVE' : 'UPCOMING')).toUpperCase(),
        startTime: String(m.time || '').trim(),
        source: 'willowmatch'
      };
    })
    .filter((c: any) => c.name);
}

async function fetchWillowChannelsList(timeoutMs = 3500): Promise<any[]> {
  if (!WILLOW_MATCH_JSON_URL) return [];
  const res = await fetchTextWithTimeout(`${WILLOW_MATCH_JSON_URL}?_=${Date.now()}`, {}, timeoutMs);
  return res?.status === 200 ? parseWillowMatchPayload(parseJsonSafely(res.text)) : [];
}

function parseTapmadPayload(rawJson: any): any[] {
  const rawMatches = rawJson?.Matches || rawJson?.matches || (Array.isArray(rawJson) ? rawJson : []);
  if (!Array.isArray(rawMatches) || rawMatches.length === 0) return [];
  return rawMatches
    .map((m: any, idx: number) => {
      const rawTitle = String(m.VideoName || m.title || m.synopsis || `Tapmad Match ${idx + 1}`).trim();
      const matchId = String(m.EntityId || m.id || `tapmad-${idx + 1}`).trim();
      const streamUrl = String(m.stream_url || m.url || '').trim();
      const statusUpper = String(m.Status || m.status || (streamUrl ? 'LIVE' : 'UPCOMING')).trim().toUpperCase();
      const status = statusUpper === 'LIVE' ? 'LIVE' : (statusUpper === 'UPCOMING' ? 'UPCOMING' : (streamUrl ? 'LIVE' : 'UPCOMING'));
      const stageName = String(m.StageName || '').trim();
      return {
        id: `tapmad-${matchId}`,
        match_id: matchId,
        name: stageName ? `${rawTitle} (${stageName})` : rawTitle,
        stream_url: streamUrl,
        url: streamUrl,
        logo: String(m.ThumbnailStandard || m.ThumbnailTV || m.image || m.logo || '').trim(),
        category: 'Tapmad',
        group: 'Tapmad',
        event_category: String(m.CategoryName || m.event_category || 'Tapmad').trim(),
        status,
        startTime: String(m.EventStartDate || m.time || '').trim() || stageName,
        source: 'tapmad'
      };
    })
    .filter((c: any) => c.name);
}

async function fetchTapmadChannelsList(timeoutMs = 3500): Promise<any[]> {
  if (!TAPMAD_JSON_URL) return [];
  let res = await fetchTextWithTimeout(`${TAPMAD_JSON_URL}?_=${Date.now()}`, {}, timeoutMs);
  if ((!res || res.status !== 200) && TAPMAD_JSON_FALLBACK_URL) {
    res = await fetchTextWithTimeout(`${TAPMAD_JSON_FALLBACK_URL}?_=${Date.now()}`, {}, timeoutMs);
  }
  return res?.status === 200 ? parseTapmadPayload(parseJsonSafely(res.text)) : [];
}

function fnv1aSportsHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function slugifySportsTitle(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'event';
}

let sportsShortEventMap = new Map<string, { match: any; stream: any; streamIndex: number }>();

function rebuildSportsShortIndex(matches: any[]) {
  const nextMap = new Map<string, { match: any; stream: any; streamIndex: number }>();
  for (const m of matches) {
    const teamA = String(m.eventInfo?.teamA || '').trim();
    const teamB = String(m.eventInfo?.teamB || '').trim();
    const title = (teamA && teamB && teamA.toLowerCase() !== teamB.toLowerCase())
      ? `${teamA} vs ${teamB}`
      : String(m.eventInfo?.eventName || m.event_name || 'Sports Event').trim();
    const slug = slugifySportsTitle(title);
    const baseKey = [
      m.id || '',
      m.event_name || '',
      m.Category || '',
      m.eventInfo?.eventName || '',
      m.eventInfo?.startTime || ''
    ].join('|');
    const matchHex = fnv1aSportsHex(baseKey);
    const matchIdKey = `evt-${slug}-${matchHex}`.toLowerCase();
    const rawIdKey = String(m.id || '').trim().toLowerCase();

    const streams = Array.isArray(m.streams) ? m.streams : [];
    streams.forEach((st: any, sIdx: number) => {
      const cleanUrl = String(st?.stream_url || st?.link || '').replace(/&amp;/g, '&').trim().replace(/\?$/, '');
      if (!cleanUrl) return;
      const streamKey = [
        m.id || '',
        m.event_name || '',
        m.Category || '',
        m.eventInfo?.startTime || '',
        st.channel_name || `stream-${sIdx + 1}`,
        cleanUrl
      ].join('|');
      const hex = fnv1aSportsHex(streamKey);
      const entry = { match: m, stream: st, streamIndex: sIdx };
      nextMap.set(`se-${hex}`, entry);
      nextMap.set(`sports-evt-${slug}-${hex}`.toLowerCase(), entry);
      if (!nextMap.has(matchIdKey)) nextMap.set(matchIdKey, entry);
      if (rawIdKey && !nextMap.has(rawIdKey)) nextMap.set(rawIdKey, entry);
    });
  }
  sportsShortEventMap = nextMap;
}

async function fetchSportsEventsPayload(timeoutMs = 5000): Promise<any> {
  const responses = await Promise.allSettled(
    SPORTS_EVENTS_URLS.map(url => fetchTextWithTimeout(`${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}`, {}, timeoutMs))
  );
  const allMatches: any[] = [];
  let lastUpdateTime = '';
  let feedName = 'Live and Upcoming Sports Data';

  for (const r of responses) {
    if (r.status !== 'fulfilled' || !r.value || r.value.status !== 200) continue;
    const raw = parseJsonSafely(r.value.text);
    if (!raw || typeof raw !== 'object') continue;
    if (raw.name && typeof raw.name === 'string') feedName = raw.name;
    const updatedAt = String(raw.last_update_time || raw.last_updated || raw['last update time'] || '').trim();
    if (!lastUpdateTime && updatedAt) lastUpdateTime = updatedAt;

    const rawMatches = Array.isArray(raw.matches)
      ? raw.matches
      : Array.isArray(raw.events)
      ? raw.events
      : Array.isArray(raw)
      ? raw
      : [];

    for (const m of rawMatches) {
      if (!m || typeof m !== 'object') continue;
      const streams = Array.isArray(m.streams)
        ? m.streams.map((st: any) => {
            const cleanUrl = String(st?.stream_url || st?.link || '').replace(/&amp;/g, '&').trim().replace(/\?$/, '');
            const kid = st?.kid ? String(st.kid).trim() : '';
            const key = st?.key ? String(st.key).trim() : '';
            const license_key = st?.license_key
              ? String(st.license_key).trim()
              : (kid && key ? `${kid}:${key}` : undefined);
            return {
              channel_name: String(st?.channel_name || st?.title || 'Stream').trim(),
              stream_url: cleanUrl,
              kid: kid || undefined,
              key: key || undefined,
              license_key,
              referer: st?.referer || undefined,
              user_agent: st?.user_agent || undefined,
            };
          })
        : [];
      allMatches.push({
        id: m.id,
        status: String(m.status || 'UPCOMING').toUpperCase(),
        Category: String(m.Category || m.cat || 'Sports').trim(),
        event_name: String(m.event_name || m.title || m.match_name || 'Sports Event').trim(),
        eventInfo: m.eventInfo || {},
        streams,
      });
    }
  }

  const liveMatchCount = allMatches.filter((m) => {
    const s = String(m.status || '').toUpperCase();
    return s === 'LIVE' || s === 'STARTED';
  }).length;

  rebuildSportsShortIndex(allMatches);

  return {
    name: feedName,
    last_update_time: lastUpdateTime || new Date().toLocaleString(),
    total_matches: allMatches.length,
    live_match: liveMatchCount,
    matches: allMatches,
  };
}

async function handleStreamProxy(event: NetlifyEvent, urlObj: URL, proxyBase = '/api'): Promise<NetlifyResult> {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: CORS_HEADERS, body: '' };
  }

  const token = urlObj.searchParams.get('d') || urlObj.searchParams.get('token') || urlObj.searchParams.get('data') || '';
  let targetUrl = '';
  let cookie = '';
  let referer = '';
  let userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  let origin = '';

  if (token) {
    try {
      const decrypted = xorDecrypt(token, STREAM_OBFUSCATION_KEY);
      const payload = JSON.parse(decrypted);
      if (payload?.u) {
        targetUrl = payload.u;
        cookie = payload.c || '';
        referer = payload.r || '';
        userAgent = payload.a || userAgent;
        origin = payload.o || '';
      }
    } catch {}
  }

  if (!targetUrl) {
    targetUrl = urlObj.searchParams.get('url') || urlObj.searchParams.get('src') || urlObj.searchParams.get('u') || '';
    cookie = urlObj.searchParams.get('cookie') || cookie;
    referer = urlObj.searchParams.get('ref') || urlObj.searchParams.get('referer') || referer;
    userAgent = urlObj.searchParams.get('ua') || urlObj.searchParams.get('userAgent') || userAgent;
    origin = urlObj.searchParams.get('origin') || origin;
  }

  if (!targetUrl) {
    return textResponse('Missing target media parameter', 400);
  }

  while (
    targetUrl.includes('cineplyrios.pages.dev/?url=') ||
    targetUrl.includes('stream-through-spark.lovable.app/api/proxy?u=') ||
    targetUrl.includes('cinearena.fun/proxy/universal.php?url=') ||
    targetUrl.includes('vk10.lovable.app/api/public/proxy?u=')
  ) {
    if (targetUrl.includes('cineplyrios.pages.dev/?url=')) {
      const idx = targetUrl.indexOf('cineplyrios.pages.dev/?url=');
      targetUrl = targetUrl.substring(idx + 'cineplyrios.pages.dev/?url='.length);
    } else if (targetUrl.includes('stream-through-spark.lovable.app/api/proxy?u=')) {
      const idx = targetUrl.indexOf('stream-through-spark.lovable.app/api/proxy?u=');
      targetUrl = targetUrl.substring(idx + 'stream-through-spark.lovable.app/api/proxy?u='.length);
    } else if (targetUrl.includes('cinearena.fun/proxy/universal.php?url=')) {
      const idx = targetUrl.indexOf('cinearena.fun/proxy/universal.php?url=');
      targetUrl = targetUrl.substring(idx + 'cinearena.fun/proxy/universal.php?url='.length);
    } else {
      const idx = targetUrl.indexOf('vk10.lovable.app/api/public/proxy?u=');
      targetUrl = targetUrl.substring(idx + 'vk10.lovable.app/api/public/proxy?u='.length);
    }
    try {
      if (targetUrl.startsWith('http%3A') || targetUrl.startsWith('https%3A')) {
        targetUrl = decodeURIComponent(targetUrl);
      }
    } catch {}
  }
  try {
    while (targetUrl.includes('%3A%2F%2F') || targetUrl.includes('%2F')) {
      targetUrl = decodeURIComponent(targetUrl);
    }
  } catch {}

  if (
    urlObj.pathname.includes('/fancode-proxy') ||
    urlObj.pathname.includes('/fc-proxy') ||
    targetUrl.includes('fancode.com') ||
    targetUrl.includes('flive')
  ) {
    targetUrl = processFancodeUrl(targetUrl);
  }

  if (!isSafeProxyUrl(targetUrl)) {
    return textResponse('Forbidden: Invalid target URL', 403);
  }

  if (targetUrl.includes('?|cookie=') || targetUrl.includes('&|cookie=')) {
    targetUrl = targetUrl.replace(/[?&]\|cookie=.*$/, '');
  }

  const isSonyLivTarget =
    targetUrl.includes('sonydaimenew.akamaized.net') ||
    targetUrl.includes('sonyeventsglobal.akamaized.net') ||
    targetUrl.includes('slivcdn.com') ||
    targetUrl.includes('sonyliv.com') ||
    targetUrl.includes('sliv-live-events');

  const isHotstarTarget =
    targetUrl.includes('hotstar.com') ||
    targetUrl.includes('hotstarext.com') ||
    targetUrl.toLowerCase().includes('biggboss');

  if (isSonyLivTarget) {
    if (!referer) referer = 'https://www.sonyliv.com/';
    if (!origin) origin = 'https://www.sonyliv.com';
  } else if (targetUrl.includes('fancode.com') || targetUrl.includes('flive')) {
    if (!referer) referer = 'https://www.fancode.com/';
    if (!origin) origin = 'https://www.fancode.com';
  } else if (isHotstarTarget) {
    if (!referer) referer = 'https://www.hotstar.com/';
    if (!origin) origin = 'https://www.hotstar.com';
    if (!userAgent || userAgent.includes('Mozilla')) userAgent = 'Virat';
    if (targetUrl.includes('cookie=')) {
      const m = targetUrl.match(/[?&|]cookie=([^&]+)/);
      if (m && !cookie) {
        try { cookie = decodeURIComponent(m[1]); } catch { cookie = m[1]; }
      }
    }
    try {
      const parsedHs = new URL(targetUrl);
      if (parsedHs.searchParams.has('cookie')) {
        parsedHs.searchParams.delete('cookie');
        targetUrl = parsedHs.toString();
      }
    } catch {}
    const expMatch = (cookie || '').match(/exp=(\d+)/);
    const isExp = !cookie || (expMatch ? (parseInt(expMatch[1], 10) - 30) < Math.floor(Date.now() / 1000) : false);
    if (isExp) {
      const hsChannels = await fetchLiveHotstarChannels(5500, true);
      const match = hsChannels.find(c => {
        const raw = unwrapHotstarProxyUrl(String(c.url || c.stream_url || ''));
        const base = targetUrl.split('?')[0];
        return raw.includes(base);
      }) || hsChannels.find(c => Boolean(c.cookie));
      if (match?.cookie) cookie = match.cookie;
    }
  }

  const headers: Record<string, string> = {
    'User-Agent': userAgent,
    'Accept': '*/*'
  };
  if (cookie) headers['Cookie'] = cookie;
  if (referer) headers['Referer'] = referer;
  if (origin) headers['Origin'] = origin;

  const lower = targetUrl.toLowerCase();
  let lowerPath = lower.split('?')[0];
  try {
    lowerPath = new URL(targetUrl).pathname.toLowerCase();
  } catch {}
  const isMediaSegment = /\.(ts|m4s|m4a|m4v|cmfv|cmfa|mp4|aac|mp3|webm|ogg|vtt|key|png|jpg|jpeg|gif)(\b|$)/i.test(lowerPath);
  const isMpd = !isMediaSegment && (lowerPath.endsWith('.mpd') || lower.includes('.mpd') || lower.includes('wdvlive'));
  const isM3u8 = !isMediaSegment && !isMpd && (
    lowerPath.includes('.m3u8') ||
    lowerPath.endsWith('.m3u') ||
    lower.includes('.m3u8') ||
    lowerPath.includes('/hls/')
  );

  const rangeHdr = event.headers['range'] || event.headers['Range'];
  if (!isM3u8 && !isMpd && rangeHdr) {
    headers['Range'] = rangeHdr;
  }

  try {
    const reqMethod = event.httpMethod === 'HEAD' ? 'HEAD' : 'GET';
    let upstream = await fetch(targetUrl, {
      method: reqMethod,
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(10000)
    });

    // For Hotstar 403/475: try refreshing cookie and enforcing Virat UA once
    if (isHotstarTarget && (upstream.status === 403 || upstream.status === 475)) {
      const hsChannels = await fetchLiveHotstarChannels(5500, true).catch(() => []);
      const match = hsChannels.find(c => {
        const raw = unwrapHotstarProxyUrl(String(c.url || c.stream_url || ''));
        return raw.includes(targetUrl.split('?')[0]);
      }) || hsChannels.find(c => Boolean(c.cookie));
      if (match?.cookie) {
        cookie = match.cookie;
        headers['Cookie'] = match.cookie;
      }
      headers['User-Agent'] = 'Virat';
      userAgent = 'Virat';
      const retryHs = await fetch(targetUrl, {
        method: reqMethod,
        headers: { ...headers },
        redirect: 'follow',
        signal: AbortSignal.timeout(10000)
      });
      if (retryHs.ok || retryHs.status < 400) {
        upstream = retryHs;
      }
    }

    // Retry without Origin header if CDN rejects Origin with 403 or 475
    if ((upstream.status === 403 || upstream.status === 475) && headers['Origin']) {
      const noOriginHeaders = { ...headers };
      delete noOriginHeaders['Origin'];
      const retry = await fetch(targetUrl, {
        method: reqMethod,
        headers: noOriginHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(10000)
      });
      if (retry.ok || retry.status < 400) {
        upstream = retry;
      }
    }

    // For non-Hotstar streams returning 403/406 to Mozilla UA, retry with LibVLC UA
    if (!isHotstarTarget && (upstream.status === 403 || upstream.status === 406) && userAgent.startsWith('Mozilla/')) {
      const vlcHeaders = { ...headers, 'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20' };
      const vlcRetry = await fetch(targetUrl, {
        method: reqMethod,
        headers: vlcHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(10000)
      });
      if (vlcRetry.ok || vlcRetry.status < 400) {
        upstream = vlcRetry;
        userAgent = 'VLC/3.0.20 LibVLC/3.0.20';
      }
    }

    // Retry alternate subdomain if 404/475/5xx
    if (upstream.status === 404 || upstream.status === 475 || upstream.status >= 500) {
      const altUrl = getAlternateSubdomain1Url(targetUrl);
      if (altUrl && isSafeProxyUrl(altUrl)) {
        try {
          const altRes = await fetch(altUrl, {
            method: reqMethod,
            headers,
            redirect: 'follow',
            signal: AbortSignal.timeout(10000)
          });
          if (altRes.ok || altRes.status < 400) {
            upstream = altRes;
            targetUrl = altUrl;
          }
        } catch {}
      }
    }

    const finalUpstreamUrl = (upstream.url || targetUrl).toLowerCase();
    const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();
    const finalIsMpd = isMpd || (!isMediaSegment && (upstreamCt.includes('dash+xml') || finalUpstreamUrl.includes('.mpd')));
    const finalIsM3u8 = !isMediaSegment && !finalIsMpd && (
      isM3u8 ||
      upstreamCt.includes('mpegurl') ||
      finalUpstreamUrl.includes('.m3u8')
    );

    if (finalIsMpd) {
      const xml = await upstream.text();
      const body = xml.includes('<MPD') ? rewriteMpdManifest(xml, upstream.url || targetUrl) : xml;
      return textResponse(body, upstream.status, 'application/dash+xml; charset=utf-8');
    }

    if (finalIsM3u8) {
      const buf = Buffer.from(await upstream.arrayBuffer());
      const headText = buf.subarray(0, 128).toString('utf8').trimStart();
      const isActuallyPlaylist = headText.includes('#EXTM3U') || headText.includes('#EXTINF:');
      const isBinaryPayload = !isActuallyPlaylist && (
        buf[0] === 0x47 ||
        upstreamCt.includes('video/') ||
        upstreamCt.includes('audio/') ||
        upstreamCt.includes('octet-stream')
      );
      if (isBinaryPayload) {
        return {
          statusCode: upstream.status,
          headers: {
            'Content-Type': upstreamCt && !upstreamCt.includes('text/html') ? upstreamCt : 'video/mp2t',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            ...CORS_HEADERS
          },
          body: buf.toString('base64'),
          isBase64Encoded: true
        };
      }
      const m3u8 = buf.toString('utf8');
      const isPlainSlivProxy = urlObj.pathname.includes('/sliv-stream');
      const body = isActuallyPlaylist
        ? (isPlainSlivProxy
            ? rewritePlainSlivManifest(m3u8, upstream.url || targetUrl, proxyBase)
            : rewriteM3u8Manifest(m3u8, upstream.url || targetUrl, cookie, referer, userAgent, origin, proxyBase))
        : m3u8;
      return textResponse(body, upstream.status, 'application/vnd.apple.mpegurl; charset=utf-8');
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    const ct = upstream.headers.get('content-type') ||
      (lower.includes('.m4s') || lower.includes('.cmfv') || lower.includes('.cmfa') ? 'video/iso.segment' :
       lower.includes('.mp4') ? 'video/mp4' :
       lower.includes('.ts') ? 'video/mp2t' : 'application/octet-stream');

    const outHeaders: Record<string, string> = {
      'Content-Type': ct,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      ...CORS_HEADERS
    };
    const contentRange = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (contentRange) outHeaders['Content-Range'] = contentRange;
    if (acceptRanges) outHeaders['Accept-Ranges'] = acceptRanges;

    return {
      statusCode: upstream.status,
      headers: outHeaders,
      body: buf.toString('base64'),
      isBase64Encoded: true
    };
  } catch (err: any) {
    return textResponse('Stream proxy error: ' + (err?.message || 'Upstream failed'), 502);
  }
}

export const handler = async (event: NetlifyEvent): Promise<NetlifyResult> => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: CORS_HEADERS, body: '' };
  }

  const host = event.headers['x-forwarded-host'] || event.headers['host'] || 'localhost';
  const proto = event.headers['x-forwarded-proto'] || 'https';
  const queryEntries = Object.entries(event.queryStringParameters || {}).filter(([, v]) => v !== undefined) as [string, string][];
  const rawQueryStr = event.rawQuery ? `?${event.rawQuery}` : (queryEntries.length > 0 ? `?${new URLSearchParams(queryEntries).toString()}` : '');
  const fullUrl = event.rawUrl || `${proto}://${host}${event.path || '/'}${rawQueryStr}`;
  const urlObj = new URL(fullUrl);

  const isDirectFnPrefix = urlObj.pathname.startsWith('/.netlify/functions/api');
  const proxyBasePrefix = isDirectFnPrefix ? '/.netlify/functions/api' : '/api';

  let route = urlObj.pathname;
  if (isDirectFnPrefix) {
    route = route.slice('/.netlify/functions/api'.length) || '/';
    if (route !== '/' && !route.startsWith('/api/') && !route.endsWith('.php')) {
      route = `/api${route.startsWith('/') ? '' : '/'}${route}`;
    }
  }

  const acceptEnc = event.headers['accept-encoding'] || event.headers['Accept-Encoding'] || '';
  const forceRefresh = urlObj.searchParams.get('refresh') === 'true' || urlObj.searchParams.get('force') === 'true';

  if (route === '/api/health' || route === '/api' || route === '/') {
    return jsonResponse({ status: 'ok', platform: 'netlify', timestamp: new Date().toISOString() }, 200, {
      'Cache-Control': 'no-store'
    });
  }

  if (route === '/api/playlist-version') {
    return jsonResponse(
      {
        version: netlifyPlaylistVersion,
        updatedAt: netlifyLastPlaylistUpdatedAt,
        count: netlifyLastChannelCount || (cachedGioChannelsWarm.length + cachedStbChannelsWarm.length),
        platform: 'netlify'
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  }

  if (route === '/api/playlist-events') {
    // Returning 204 tells EventSource not to reconnect in a loop on stateless serverless functions
    return {
      statusCode: 204,
      headers: {
        'Cache-Control': 'no-store',
        ...CORS_HEADERS
      },
      body: ''
    };
  }

  if (
    route === '/api/playlist.php' ||
    route === '/api/playlist.m3u' ||
    route === '/api/streamflex.m3u' ||
    route === '/playlist.php'
  ) {
    const playlistText = (await fetchLiveStreamFlexPlaylistText(5000)) || (await fetchLiveGioM3uText(4500));
    if (playlistText) {
      return textResponse(playlistText, 200, 'application/vnd.apple.mpegurl; charset=utf-8');
    }
    return textResponse('#EXTM3U\n# Error fetching playlist', 502, 'application/vnd.apple.mpegurl; charset=utf-8');
  }

  if (route === '/api/gio') {
    const channels = await fetchGioChannelsList(5500, undefined, forceRefresh);
    return jsonResponse({ channels });
  }

  if (route === '/api/jiostb') {
    const channels = await fetchJioStbChannelsList(5500, forceRefresh);
    return jsonResponse(channels);
  }

  if (route === '/api/kids-cartoons') {
    const res = await fetchTextWithTimeout(`${KIDS_CARTOONS_M3U_URL}?_=${Date.now()}`, {}, 6500);
    const channels = res?.status === 200
      ? parseM3U(res.text, 'Kids & Cartoons', 'kidscartoons-').map(c => ({
          ...c,
          category: 'Kids & Cartoons',
          group: 'Kids & Cartoons',
          source: 'kidscartoons'
        }))
      : [];
    return jsonResponse({ channels });
  }

  if (route === '/api/zee5') {
    const channels = await fetchZee5ChannelsList(6000);
    return jsonResponse(channels);
  }

  if (route === '/api/nelen') {
    const res = await fetchTextWithTimeout(`${NELEN_M3U_URL}?_=${Date.now()}`, {}, 6500);
    const channels = res?.status === 200
      ? parseM3U(res.text, 'NELEN', 'nelen-').map(c => ({ ...c, category: 'NELEN', group: 'NELEN', source: 'nelen' }))
      : [];
    return jsonResponse({ channels });
  }

  if (route === '/api/iptv') {
    const res = await fetchTextWithTimeout(`${IPTV_M3U_URL}?_=${Date.now()}`, {}, 6500);
    const channels = res?.status === 200
      ? parseM3U(res.text, 'Live TV', 'iptv-').map(c => ({ ...c, source: 'iptv' }))
      : [];
    return jsonResponse({ channels });
  }

  if (route === '/api/srilanka') {
    const res = await fetchTextWithTimeout(`${SRILANKA_M3U_URL}?_=${Date.now()}`, {}, 6500);
    const channels = res?.status === 200
      ? parseM3U(res.text, 'Sri Lanka', 'sl-').map(c => ({ ...c, category: 'Sri Lanka', group: 'Sri Lanka', source: 'srilanka' }))
      : [];
    return jsonResponse({ channels });
  }

  if (route === '/api/ott') {
    const res = await fetchTextWithTimeout(`${OTT_MOVIES_M3U_URL}?_=${Date.now()}`, {}, 6500);
    const channels = res?.status === 200 ? parseOttM3U(res.text) : [];
    return jsonResponse(channels);
  }

  if (route === '/api/ott-logos') {
    let titles: string[] = [];
    if (event.httpMethod === 'POST' && event.body) {
      const parsedBody = parseJsonSafely(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body);
      if (Array.isArray(parsedBody?.titles)) {
        titles = parsedBody.titles.map((t: unknown) => String(t || '').trim()).filter(Boolean);
      }
    }
    if (titles.length === 0) {
      const raw = String(urlObj.searchParams.get('titles') || '');
      if (raw.startsWith('[')) {
        const parsed = parseJsonSafely(raw);
        if (Array.isArray(parsed)) titles = parsed.map((t: unknown) => String(t || '').trim()).filter(Boolean);
      }
      if (titles.length === 0 && raw) {
        titles = raw.split('||').map(t => t.trim()).filter(Boolean);
      }
    }
    const logos = await resolveOttMoviePostersBatchServer(titles, 24, 4800);
    return jsonResponse({ logos }, 200, { 'Cache-Control': 'public, max-age=3600' }, acceptEnc);
  }

  if (route === '/api/sony' || route === '/api/sonyliv-channels') {
    return await cachedJsonEndpoint('sony:list', 30_000, forceRefresh, acceptEnc, async () => {
      const channels = await fetchSonyChannelsList(forceRefresh);
      return { channels };
    });
  }

  if (route === '/api/sonyliv' || route === '/api/sonyliv-events' || route === '/api/sonyliv-m3u' || route === '/api/sliv') {
    const channels = await fetchSonyLivChannelsList(5500);
    return jsonResponse({ channels, matches: channels });
  }

  if (route === '/api/sports-events') {
    return await cachedJsonEndpoint('sports-events:payload', 45_000, forceRefresh, acceptEnc, async () => {
      return await fetchSportsEventsPayload(5000);
    });
  }

  if (route === '/api/sports-events/resolve') {
    const rawCode = String(urlObj.searchParams.get('id') || urlObj.searchParams.get('event') || '').trim().toLowerCase();
    if (!rawCode) {
      return jsonResponse({ error: 'Missing event code' }, 400);
    }
    if (sportsShortEventMap.size === 0 || forceRefresh) {
      await fetchSportsEventsPayload(5000);
    }
    let hit = sportsShortEventMap.get(rawCode) || (/^[0-9a-f]{8}$/i.test(rawCode) ? sportsShortEventMap.get(`se-${rawCode}`) : undefined);
    if (!hit) {
      await fetchSportsEventsPayload(5000);
      hit = sportsShortEventMap.get(rawCode) || (/^[0-9a-f]{8}$/i.test(rawCode) ? sportsShortEventMap.get(`se-${rawCode}`) : undefined);
    }
    if (!hit) {
      return jsonResponse({ error: 'Sports event not found' }, 404);
    }
    return jsonResponse(hit, 200, { 'Cache-Control': 'public, max-age=15, stale-while-revalidate=60' }, acceptEnc);
  }

  const shortEvtMatch = route.match(/^\/(?:e|event|play\/event)\/([^/]+)$/i);
  if (shortEvtMatch && shortEvtMatch[1]) {
    const rawCode = decodeURIComponent(shortEvtMatch[1]).trim();
    const normalized = /^[0-9a-f]{8}$/i.test(rawCode) ? `se-${rawCode.toLowerCase()}` : rawCode;
    return {
      statusCode: 302,
      headers: {
        Location: `/play?event=${encodeURIComponent(normalized)}`,
        ...CORS_HEADERS
      },
      body: ''
    };
  }

  if (route === '/api/stream-probe') {
    let targetUrl = String(urlObj.searchParams.get('url') || urlObj.searchParams.get('src') || urlObj.searchParams.get('u') || '').trim();
    const token = String(urlObj.searchParams.get('d') || urlObj.searchParams.get('token') || '').trim();
    let cookie = String(urlObj.searchParams.get('cookie') || '');
    let referer = String(urlObj.searchParams.get('ref') || urlObj.searchParams.get('referer') || '');
    let userAgent = String(urlObj.searchParams.get('ua') || urlObj.searchParams.get('userAgent') || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36');
    let origin = String(urlObj.searchParams.get('origin') || '');
    if (token) {
      try {
        const payload = JSON.parse(xorDecrypt(token, STREAM_OBFUSCATION_KEY));
        if (payload?.u) {
          targetUrl = payload.u;
          cookie = payload.c || cookie;
          referer = payload.r || referer;
          userAgent = payload.a || userAgent;
          origin = payload.o || origin;
        }
      } catch {}
    }
    if (!targetUrl || !isSafeProxyUrl(targetUrl)) {
      return jsonResponse({ ok: false, type: 'unknown', error: 'Invalid URL' }, 400);
    }
    const headers: Record<string, string> = { 'User-Agent': userAgent, 'Accept': '*/*' };
    if (cookie) headers['Cookie'] = cookie;
    if (referer) headers['Referer'] = referer;
    if (origin) headers['Origin'] = origin;
    const isHotstarReq = targetUrl.includes('hotstar.com') || targetUrl.includes('hotstarext.com');
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2400);
      let r = await fetch(targetUrl, { headers, redirect: 'follow', signal: controller.signal });
      if (!isHotstarReq && (r.status === 403 || r.status === 406) && userAgent.startsWith('Mozilla/')) {
        try { await r.body?.cancel(); } catch {}
        r = await fetch(targetUrl, {
          headers: { ...headers, 'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20' },
          redirect: 'follow',
          signal: controller.signal
        });
      }
      const finalUrl = r.url || targetUrl;
      const ct = String(r.headers.get('content-type') || '').toLowerCase();
      const chunks: Uint8Array[] = [];
      let total = 0;
      const reader = r.body?.getReader();
      if (reader) {
        try {
          while (total < 256) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            chunks.push(value);
            total += value.byteLength;
          }
        } catch {}
        try { await reader.cancel(); } catch {}
      }
      clearTimeout(timer);
      const buf = Buffer.concat(chunks.map(c => Buffer.from(c)));
      const headText = buf.subarray(0, 256).toString('utf8').trimStart();
      let type: 'hls' | 'mpegts' | 'mpd' | 'mp4' | 'unknown' = 'unknown';
      if (headText.includes('#EXTM3U') || headText.includes('#EXTINF:') || ct.includes('mpegurl')) {
        type = 'hls';
      } else if (headText.includes('<MPD') || ct.includes('dash+xml') || finalUrl.toLowerCase().includes('.mpd')) {
        type = 'mpd';
      } else if (buf[0] === 0x47 || ct.includes('mp2t') || ct.includes('octet-stream') || /\.(ts)(\?|$)/i.test(finalUrl) || /extension=ts\b/i.test(finalUrl)) {
        type = 'mpegts';
      } else if (ct.includes('video/mp4') || ct.includes('video/webm')) {
        type = 'mp4';
      } else if (finalUrl.toLowerCase().includes('.m3u8')) {
        type = 'hls';
      }
      return jsonResponse({ ok: r.status >= 200 && r.status < 400, status: r.status, type, finalUrl, contentType: ct }, 200, {
        'Cache-Control': 'public, max-age=60'
      });
    } catch (err: any) {
      return jsonResponse({ ok: false, status: 0, type: 'unknown', finalUrl: targetUrl, error: err?.message || 'Probe failed' });
    }
  }

  if (route === '/api/hotstar-license') {
    const licUrl = String(urlObj.searchParams.get('url') || '').trim();
    if (!licUrl || !isSafeProxyUrl(licUrl)) {
      return jsonResponse({ error: 'Invalid or missing license URL' }, 400);
    }
    const fetchLicUrl = licUrl.replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
    const isSflexLiveLic = /sflex\.live/i.test(fetchLicUrl);
    const isSflexLic = /sflex\.(?:fun|live)/i.test(fetchLicUrl);
    const res = await fetchTextWithTimeout(
      fetchLicUrl,
      isSflexLiveLic ? { 'User-Agent': 'VLC/3.0.18 LibVLC/3.0.18' } : (isSflexLic ? { 'User-Agent': 'okhttp/4.12.0' } : {}),
      5500
    );
    const data = parseJsonSafely(res?.text);
    const clearKeys: Record<string, string> = {};
    let firstKeyId = '';
    let firstKey = '';
    const b64ToHex = (b64: string) => {
      if (!b64) return '';
      let s = b64.replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4 !== 0) s += '=';
      return Buffer.from(s, 'base64').toString('hex').toLowerCase();
    };
    if (data && Array.isArray(data.keys)) {
      for (const item of data.keys) {
        const kid = b64ToHex(String(item?.kid || ''));
        const k = b64ToHex(String(item?.k || ''));
        if (kid && k) {
          clearKeys[kid] = k;
          if (!firstKeyId) {
            firstKeyId = kid;
            firstKey = k;
          }
        }
      }
    }
    if (firstKeyId && firstKey) {
      return jsonResponse({
        status: 'ok',
        keyId: firstKeyId,
        key: firstKey,
        licenseKey: `${firstKeyId}:${firstKey}`,
        clearKeys
      });
    }
    return jsonResponse({ error: 'Failed to resolve license key' }, 502);
  }

  if (route === '/api/resolve-sflex') {
    const rawUrl = String(urlObj.searchParams.get('url') || '').trim();
    if (!rawUrl || !isSafeProxyUrl(rawUrl) || !/sflex\.(?:fun|live)/i.test(rawUrl)) {
      return jsonResponse({ error: 'Invalid sflex URL' }, 400);
    }
    const fetchUrl = rawUrl.replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
    const isSflexLive = /sflex\.live/i.test(fetchUrl);
    try {
      const res = await fetch(fetchUrl, {
        headers: {
          'User-Agent': isSflexLive ? 'VLC/3.0.18 LibVLC/3.0.18' : 'okhttp/4.12.0',
          'Accept': '*/*'
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(5500)
      });
      const locHeader = res.headers.get('location') || '';
      if (!locHeader) {
        return jsonResponse({ error: 'No redirect location returned' }, 502);
      }
      const resolvedLocation = new URL(locHeader, fetchUrl).toString();
      const cleanToken = extractTokenParam(resolvedLocation);
      const cleanBase = resolvedLocation.split('?')[0];
      const cleanUrl = cleanToken ? `${cleanBase}?${cleanToken}` : resolvedLocation;
      return jsonResponse({
        status: 'ok',
        url: cleanUrl,
        stream_url: cleanBase,
        cookie: cleanToken
      });
    } catch (e: any) {
      return jsonResponse({ error: e?.message || 'Failed to resolve sflex stream' }, 502);
    }
  }

  if (route === '/api/prime-video' || route === '/api/prime' || route === '/api/primevideo') {
    const res = await fetchTextWithTimeout(`${PRIME_VIDEO_M3U_URL}?_=${Date.now()}`, {}, 4500);
    const channels = res?.status === 200 ? parsePrimeVideoPayload(res.text) : [];
    return jsonResponse(channels, 200, {}, acceptEnc);
  }

  if (route === '/api/willow-match' || route === '/api/willow') {
    const channels = await fetchWillowChannelsList(4500);
    return jsonResponse({ channels }, 200, {}, acceptEnc);
  }

  if (route === '/api/tapmad' || route === '/api/tapmad-matches' || route === '/api/tapmad-events') {
    const channels = await fetchTapmadChannelsList(4500);
    return jsonResponse({ channels }, 200, {}, acceptEnc);
  }

  if (route === '/api/star' || route === '/api/star-channels') {
    return await cachedJsonEndpoint('star:list', 60_000, forceRefresh, acceptEnc, async () => {
      const channels = await fetchStarChannelsList(4000, forceRefresh);
      return { channels };
    });
  }

  if (route === '/api/fancode' || route === '/api/fc' || route === '/api/fancode-m3u') {
    const channels = await fetchFancodeChannelsList(4500);
    return jsonResponse({ channels }, 200, {}, acceptEnc);
  }

  if (route === '/api/tnt' || route === '/api/tnt-sports' || route === '/api/tntsports') {
    const res = await fetchTextWithTimeout(`${TNT_M3U_URL}?_=${Date.now()}`, {}, 4500);
    const channels = res?.status === 200 ? parseTntM3U(res.text) : DEFAULT_TNT_CHANNELS;
    return jsonResponse(channels.length > 0 ? channels : DEFAULT_TNT_CHANNELS, 200, {}, acceptEnc);
  }

  if (route === '/api/hotstar' || route === '/api/hotstar-channels') {
    return jsonResponse({ channels: [] }, 200, {}, acceptEnc);
  }

  if (route === '/api/sf-m3u') {
    const playlistText = (await fetchLiveStreamFlexPlaylistText(5000)) || (await fetchLiveGioM3uText(4500));
    if (playlistText) {
      return textResponse(playlistText, 200, 'audio/x-mpegurl; charset=utf-8');
    }
    return textResponse('#EXTM3U\n', 503, 'audio/x-mpegurl; charset=utf-8');
  }

  if (route === '/api/sf-cookies') {
    const [playlistText, starChannels, jioJsonChannels] = await Promise.all([
      fetchLiveStreamFlexPlaylistText(4500),
      fetchStarChannelsList(3500, forceRefresh).catch(() => []),
      fetchMergedJioJsonList(4500, forceRefresh).catch(() => [])
    ]);
    const parsedSf = playlistText && (playlistText.includes('#EXTINF:') || playlistText.includes('#EXTM3U'))
      ? parseM3U(playlistText, 'General', 'sf-')
      : [];
    const combinedChannels = [...parsedSf, ...(Array.isArray(jioJsonChannels) ? jioJsonChannels : [])];
    if (combinedChannels.length > 0 || (Array.isArray(starChannels) && starChannels.length > 0)) {
      return jsonResponse(buildNetlifySfCookieSummaryFromChannels(combinedChannels, starChannels));
    }
    const stbChannels = await fetchJioStbChannelsList(4500, forceRefresh, starChannels).catch(() => []);
    return jsonResponse(buildNetlifySfCookieSummaryFromChannels(stbChannels, starChannels));
  }

  if (route === '/api/jio-cookie' || route === '/api/cookie' || route === '/api/cookies') {
    const [playlistText, starChannels, jioJsonChannels] = await Promise.all([
      fetchLiveStreamFlexPlaylistText(4500),
      fetchStarChannelsList(3500, forceRefresh).catch(() => []),
      fetchMergedJioJsonList(4500, forceRefresh).catch(() => [])
    ]);
    const parsedSf = playlistText && (playlistText.includes('#EXTINF:') || playlistText.includes('#EXTM3U'))
      ? parseM3U(playlistText, 'General', 'sf-')
      : [];
    const sfSummary = buildNetlifySfCookieSummaryFromChannels(
      [...parsedSf, ...(Array.isArray(jioJsonChannels) ? jioJsonChannels : [])],
      starChannels
    );
    const cookie = await fetchLiveJioCookie(4000, sfSummary, starChannels);
    const expMatch = cookie ? cookie.match(/exp=(\d+)/) : null;
    return jsonResponse({
      success: Boolean(cookie || sfSummary.count > 0),
      cookie,
      expires: expMatch ? expMatch[1] : null,
      sfCookieCount: sfSummary.count,
      sfMaxExp: sfSummary.maxExp,
      sfUpdatedAt: sfSummary.updatedAt ? new Date(sfSummary.updatedAt).toISOString() : null,
      refreshedAt: new Date().toISOString()
    });
  }

  if (route === '/api/tamil-local') {
    return await cachedJsonEndpoint('tamil-local:list', 45_000, forceRefresh, acceptEnc, async () => {
      const channels = await fetchTamilLocalChannelsList(3500);
      return { channels };
    });
  }
  if (route === '/api/tamil-local-gitlab-m3u') {
    const res = await fetchTextWithTimeout(`${TAMIL_LOCAL_GITLAB_M3U_URL}?_=${Date.now()}`, {}, 4500);
    return textResponse(res?.text || '', res?.status || 200);
  }

  if (route === '/api/channels') {
    const isCompact = urlObj.searchParams.get('compact') === '1' || urlObj.searchParams.get('compact') === 'true';
    return await cachedJsonEndpoint(
      isCompact ? 'channels:compact' : 'channels:full',
      45_000,
      forceRefresh,
      acceptEnc,
      async () => {
        const [
          sfRes,
          jioMergedRes,
          sonyM3uRes,
          kidsRes,
          zeeRes,
          sonyLivRes,
          fcRes,
          primeRes,
          tntRes,
          hotstarRes,
          tamilLocalRes,
          starRes,
          willowRes,
          tapmadRes,
          streamliveRes,
          fmRes
        ] = await Promise.allSettled([
          fetchLiveStreamFlexPlaylistText(4500),
          fetchMergedJioJsonList(4500, forceRefresh),
          SONY_M3U_URL ? fetchTextWithTimeout(`${SONY_M3U_URL}?_=${Date.now()}`, {}, 3500) : Promise.resolve(null),
          KIDS_CARTOONS_M3U_URL ? fetchTextWithTimeout(`${KIDS_CARTOONS_M3U_URL}?_=${Date.now()}`, {}, 3500) : Promise.resolve(null),
          fetchZee5ChannelsList(3500),
          fetchSonyLivChannelsList(3500),
          fetchFancodeChannelsList(3500),
          PRIME_VIDEO_M3U_URL ? fetchTextWithTimeout(`${PRIME_VIDEO_M3U_URL}?_=${Date.now()}`, {}, 3500) : Promise.resolve(null),
          TNT_M3U_URL ? fetchTextWithTimeout(`${TNT_M3U_URL}?_=${Date.now()}`, {}, 3500) : Promise.resolve(null),
          Promise.resolve([]),
          fetchTamilLocalChannelsList(3500),
          fetchStarChannelsList(3500, forceRefresh),
          fetchWillowChannelsList(3500),
          fetchTapmadChannelsList(3500),
          STREAMLIVE_M3U_URL ? fetchTextWithTimeout(`${STREAMLIVE_M3U_URL}?_=${Date.now()}`, {}, 3500) : Promise.resolve(null),
          STREAMLIVE_FM_URL ? fetchTextWithTimeout(`${STREAMLIVE_FM_URL}?_=${Date.now()}`, {}, 3500) : Promise.resolve(null)
        ]);

        const sfText = sfRes.status === 'fulfilled' ? sfRes.value : null;
        const star = starRes.status === 'fulfilled' && Array.isArray(starRes.value)
          ? starRes.value
          : [];
        const mergedJioRaw = jioMergedRes.status === 'fulfilled' && Array.isArray(jioMergedRes.value) ? jioMergedRes.value : [];
        const gioM3uText = await fetchLiveGioM3uText(4500).catch(() => null);

        let gio: any[] = [];
        if (gioM3uText && (gioM3uText.includes('#EXTM3U') || gioM3uText.includes('#EXTINF'))) {
          const usedIds = new Set<string>();
          gio = parseM3U(gioM3uText, 'General', 'jio-').map((c, idx) => {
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
            };
          });
          if (gio.length > 0) {
            cachedGioChannelsWarm = gio;
            lastGioWarmFetch = Date.now();
          }
        } else if (mergedJioRaw.length > 0) {
          const usedIds = new Set<string>();
          const mappedGio = mergedJioRaw.map((ch: any, idx: number) => {
            const rawId = String(ch.raw_id || idx + 1).trim();
            const cat = String(ch.event_category || 'General').trim() || 'General';
            const baseId = rawId ? `jio-${rawId}` : `jio-${idx + 1}`;
            let finalId = baseId;
            let counter = 1;
            while (usedIds.has(finalId)) {
              counter++;
              finalId = `${baseId}-${counter}`;
            }
            usedIds.add(finalId);
            return {
              ...ch,
              id: finalId,
              raw_id: rawId,
              category: cat,
              group: cat,
              source: 'jio',
              is_stb: false
            };
          });
          gio = enrichChannelsWithSfText(mappedGio, sfText, star);
          if (gio.length > 0) {
            cachedGioChannelsWarm = gio;
            lastGioWarmFetch = Date.now();
          }
        } else if (sfText || gioM3uText || star.length > 0) {
          gio = await fetchGioChannelsList(2500, sfText || gioM3uText, forceRefresh, star);
        }

        // Match preview server.ts: build Jio STB from pl.php / ZioTvPlus.php enriched with mergedJioRaw & Star cookies
        const stb = buildJioStbFromSources(sfText, gioM3uText, mergedJioRaw, star);
        if (stb.length > 0) {
          cachedStbChannelsWarm = stb;
          lastStbWarmFetch = Date.now();
        }

        const zee = zeeRes.status === 'fulfilled' ? zeeRes.value : DEFAULT_ZEE5_CHANNELS;
        const kids = kidsRes.status === 'fulfilled' && kidsRes.value?.status === 200
          ? parseM3U(kidsRes.value.text, 'Kids & Cartoons', 'kidscartoons-').map(c => ({
              ...c,
              category: 'Kids & Cartoons',
              group: 'Kids & Cartoons',
              source: 'kidscartoons'
            }))
          : [];
        const sonyLiv = sonyLivRes.status === 'fulfilled' ? sonyLivRes.value : [];
        const fc = fcRes.status === 'fulfilled' ? fcRes.value : [];
        const prime = primeRes.status === 'fulfilled' && primeRes.value?.status === 200
          ? parsePrimeVideoPayload(primeRes.value.text)
          : [];
        const tnt = tntRes.status === 'fulfilled' && tntRes.value?.status === 200
          ? parseTntM3U(tntRes.value.text)
          : DEFAULT_TNT_CHANNELS;
        const hotstar = hotstarRes.status === 'fulfilled' && Array.isArray(hotstarRes.value)
          ? hotstarRes.value
          : [];
        const tamilLocal = tamilLocalRes.status === 'fulfilled' && Array.isArray(tamilLocalRes.value)
          ? tamilLocalRes.value
          : [];
        const willow = willowRes.status === 'fulfilled' && Array.isArray(willowRes.value)
          ? willowRes.value
          : [];
        const tapmad = tapmadRes.status === 'fulfilled' && Array.isArray(tapmadRes.value)
          ? tapmadRes.value
          : [];
        const streamlive = streamliveRes.status === 'fulfilled' && streamliveRes.value?.status === 200
          ? parseM3U(streamliveRes.value.text, 'STREAMLIVE', 'streamlive-')
          : [];
        const fmRaw = fmRes.status === 'fulfilled' && fmRes.value?.status === 200
          ? parseJsonSafely(fmRes.value.text)
          : null;
        const fm = Array.isArray(fmRaw)
          ? fmRaw
              .map((ch: any, idx: number) => {
                const stream_url = ch.url || ch.stream_url || '';
                return {
                  id: `fm-${ch.id || idx + 1}`,
                  name: String(ch.name || ch.title || 'FM Radio'),
                  stream_url,
                  url: stream_url,
                  logo: String(ch.logo || ch.image || ''),
                  category: 'FM RADIO',
                  group: 'FM RADIO',
                  language: String(ch.language || 'Tamil'),
                  event_category: String(ch.language || 'Tamil')
                };
              })
              .filter((c: any) => c.id && c.stream_url)
          : [];

        const sonyM3uText = sonyM3uRes.status === 'fulfilled' && sonyM3uRes.value?.status === 200 ? sonyM3uRes.value.text : null;
        const sony = await fetchSonyChannelsList(forceRefresh, gio, stb, sonyM3uText, true);

        const combined = [
          ...gio,
          ...stb,
          ...star,
          ...kids,
          ...sony,
          ...zee,
          ...sonyLiv,
          ...fc,
          ...prime,
          ...willow,
          ...tapmad,
          ...streamlive,
          ...fm,
          ...tamilLocal,
          ...(tnt.length > 0 ? tnt : DEFAULT_TNT_CHANNELS)
        ];
        if (combined.length > 0 && (listHasFreshCookie(gio) || listHasFreshCookie(stb))) {
          bumpNetlifyPlaylistVersion(combined.length);
        } else if (combined.length > 0) {
          netlifyLastChannelCount = combined.length;
        }
        return isCompact ? combined.map(compactNetlifyChannel) : combined;
      },
      (payload) => {
        if (!Array.isArray(payload) || payload.length === 0) return 3_000;
        const jioSubset = payload.filter((c: any) => c?.source === 'jio' || c?.source === 'jiostb');
        // Never cache expired/degraded Jio payloads for 45s — retry quickly on next call
        return jioSubset.length >= 20 && listHasFreshCookie(jioSubset) ? 45_000 : 5_000;
      }
    );
  }

  if (
    route.startsWith('/api/sliv-stream') ||
    route.startsWith('/api/stream-proxy') ||
    route.startsWith('/api/live-proxy') ||
    route.startsWith('/api/live/') ||
    route.startsWith('/api/stream/') ||
    route.startsWith('/.netlify/functions/stream-proxy') ||
    route.startsWith('/api/fancode-proxy') ||
    route.startsWith('/api/fc-proxy') ||
    route.startsWith('/api/fc-master') ||
    route.startsWith('/api/fancode-master')
  ) {
    if (route.startsWith('/api/fc-master') || route.startsWith('/api/fancode-master')) {
      const target = processFancodeUrl(urlObj.searchParams.get('url') || '');
      if (!target || !isSafeProxyUrl(target)) {
        return textResponse('Invalid FanCode URL', 400);
      }
      if (/(1080p|720p|540p|480p|360p|240p)(?:\.|%2e)m3u8/i.test(target)) {
        const getVariant = (resName: string) => {
          const variantUrl = target
            .replace(/(1080p|720p|540p|480p|360p|240p)\.m3u8/gi, `${resName}.m3u8`)
            .replace(/(1080p|720p|540p|480p|360p|240p)%2Em3u8/gi, `${resName}%2Em3u8`);
          return `${proxyBasePrefix}/fancode-proxy?url=${encodeURIComponent(variantUrl)}`;
        };
        const masterM3u8 = [
          '#EXTM3U',
          '#EXT-X-VERSION:3',
          '#EXT-X-INDEPENDENT-SEGMENTS',
          '#EXT-X-STREAM-INF:BANDWIDTH=3322120,AVERAGE-BANDWIDTH=3322120,RESOLUTION=1920x1080,FRAME-RATE=25.000,NAME="1080p Full HD"',
          getVariant('1080p'),
          '#EXT-X-STREAM-INF:BANDWIDTH=1789512,AVERAGE-BANDWIDTH=1789512,RESOLUTION=1280x720,FRAME-RATE=25.000,NAME="720p HD"',
          getVariant('720p'),
          '#EXT-X-STREAM-INF:BANDWIDTH=1278664,AVERAGE-BANDWIDTH=1278664,RESOLUTION=960x540,FRAME-RATE=25.000,NAME="540p"',
          getVariant('540p'),
          '#EXT-X-STREAM-INF:BANDWIDTH=1023224,AVERAGE-BANDWIDTH=1023224,RESOLUTION=854x480,FRAME-RATE=25.000,NAME="480p SD"',
          getVariant('480p'),
          '#EXT-X-STREAM-INF:BANDWIDTH=702376,AVERAGE-BANDWIDTH=702376,RESOLUTION=640x360,FRAME-RATE=25.000,NAME="360p"',
          getVariant('360p'),
          '#EXT-X-STREAM-INF:BANDWIDTH=446936,AVERAGE-BANDWIDTH=446936,RESOLUTION=426x240,FRAME-RATE=25.000,NAME="240p"',
          getVariant('240p')
        ].join('\n');
        return textResponse(masterM3u8, 200, 'application/vnd.apple.mpegurl; charset=utf-8');
      }
      let res = await fetchTextWithTimeout(target, {
        'Referer': 'https://www.fancode.com/',
        'Origin': 'https://www.fancode.com'
      }, 8000);
      if (!res || res.status === 403) {
        const altRes = await fetchTextWithTimeout(target, {
          'User-Agent': 'ReactNativeVideo/9.11.1 (Linux;Android 13) AndroidXMedia3/1.6.1',
          'Referer': 'https://www.fancode.com/',
          'Origin': 'https://www.fancode.com'
        }, 8000);
        if (altRes && (altRes.status < 400 || !res)) {
          res = altRes;
        }
      }
      if (!res) return textResponse('Upstream FanCode timeout', 502);
      const rewritten = res.text.includes('#EXTM3U')
        ? rewriteM3u8Manifest(res.text, res.finalUrl || target, '', 'https://www.fancode.com/', 'Mozilla/5.0', 'https://www.fancode.com', proxyBasePrefix)
        : res.text;
      return textResponse(rewritten, res.status, 'application/vnd.apple.mpegurl; charset=utf-8');
    }
    return await handleStreamProxy(event, urlObj, proxyBasePrefix);
  }

  return jsonResponse({ error: 'Not found', route }, 404);
};
