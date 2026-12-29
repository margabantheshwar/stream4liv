/**
 * Client Configuration for Dynamic Backend Server URL
 * Highly resilient solution for environments like Netlify, Vercel, or custom domains.
 */

// Stable full-stack backend URL on Cloud Run (used as fallback when static drop lacks Netlify Functions)
export const DEFAULT_CLOUDRUN_BACKEND = "https://ais-pre-7ox4fr3lvwn3pvgqmlsbii-349879607683.asia-southeast1.run.app";

/* ── CONFIGURATION ── */
export const JIO_CHANNELS_URL   = "https://giotv-6op.pages.dev/jstr4web.json";
export const JIO_STB_M3U_URL: string  = "";
export const JIO_PLUS_JSON_URL  = "https://allinonereborn2.online/jtv-fetch/jstarcookie/cookie2.json";
export const JIO_STR4WEB_JSON_URL = "https://giotv-6op.pages.dev/jstr4web.json";
export const JIO_COOKIES_URL    = "";
export const HOTSTAR_M3U_URL: string = "";
export const HOTSTAR_M3U_FALLBACK_URL: string = "";
export const HOTSTAR_URL: string     = "";
export const CHANNELS_URL       = JIO_CHANNELS_URL;
export const STREAMLIVE_M3U_URL = "https://raw.githubusercontent.com/margabantheshwar/Streamliveplatlist.m3u/refs/heads/main/streamlive.m3u";
export const STREAMLIVE_FM_URL  = "https://raw.githubusercontent.com/margabantheshwar/Streamliveplatlist.m3u/refs/heads/main/streamlivefm";
export const TAMIL_LOCAL_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/tamil-local-iptv/refs/heads/main/channels-nortmp.m3u";
export const TAMIL_LOCAL_ML_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/tamil-local-iptv/refs/heads/main/channels-ml.m3u";
export const TAMIL_LOCAL_KN_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/tamil-local-iptv/refs/heads/main/channels-kn.m3u";
export const TAMIL_LOCAL_GITLAB_M3U_URL = "https://gitlab.com/Arunjunan20/tamil-iptv/-/raw/main/index.m3u";
export const JAYAMOTT_M3U_URL       = "https://raw.githubusercontent.com/amazeyourself/m3u/refs/heads/main/jayamott.m3u";
export const GIO_M3U_URL            = "https://giotv-6op.pages.dev/jstr4web.json";
export const STREAMFLEX_PROXY_PATH  = "/api/playlist.php";
export const IPTV_M3U_URL           = "https://raw.githubusercontent.com/iptv-org/iptv/refs/heads/master/streams/in.m3u";
export const SRILANKA_M3U_URL       = "https://iptv-org.github.io/iptv/countries/lk.m3u";
export const BIGG_BOSS_FEED_URL = "https://jtv-proxy.sanjusanjay0444.workers.dev/?feed=hotstar";
export const BIGG_BOSS_M3U_URL      = "https://premiumplugx.com/htt/hot.php?playlist=1";
export const BIGG_BOSS_M3U_FALLBACK_URL = "";
export const HOTSTAR_PROXY_PREFIX   = "";
export const AKASHGO_M3U_URL        = "https://raw.githubusercontent.com/amazeyourself/m3u/refs/heads/main/akashgo.m3u";
export const ZEE5_M3U_URL       = "https://pastyx.pages.dev/api/paste/vzy-playlist-m3u/raw";
export const NELEN_M3U_URL      = "https://raw.githubusercontent.com/amazeyourself/m3u/refs/heads/main/nelen.m3u";
export const KIDS_CARTOONS_M3U_URL = "https://pastefy.app/W1p1VecD/raw";
export const PRIME_VIDEO_M3U_URL = "https://raw.githubusercontent.com/srhady/sonyliv_X_prime/refs/heads/main/live.json";
export const SONY_M3U_URL      = "https://raw.githubusercontent.com/sportlive18/Sonyliv-Playlist-Autoupdate/main/sony.m3u";
export const SONY_CHANNELS_URL = SONY_M3U_URL;
export const SONY_JSON_URL      = SONY_M3U_URL;
export const SONYLIV_JSON_URL   = "https://raw.githubusercontent.com/drmlive/sliv-live-events/refs/heads/main/sonyliv.json";
export const SONYLIV_M3U_URL    = "";
export const SONYLIV_M3U_FALLBACK_URL = "";
export const SONYLIV_PROXY_PREFIX = "";
export const WILLOW_MATCH_JSON_URL = "https://raw.githubusercontent.com/srhady/willow-event/refs/heads/main/live_sports.json";
export const TAPMAD_JSON_URL = "https://gist.githubusercontent.com/srhady/fc7a6cd99138fa74090822c84cbe8b73/raw/tapmad_bd.json";
export const TAPMAD_JSON_FALLBACK_URL = "https://raw.githubusercontent.com/srhady/tapmad-bd/a4bef3e343471a155f4e9d2973dd9406d5e9264d/tapmad_bd.json";
export const STAR_JSON_URL = "https://sportlink-tv10.pages.dev/Data.json";
export const FANCODE_JSON_URL = "https://sportlink-fancode10.pages.dev/fan.json";
export const FANCODE_JSON_FALLBACK_URL: string = "";
export const FANCODE_M3U_URL: string = "";
export const SPORTS_LINK_JSON_URL = "https://sonujson-v5.pages.dev/Data/sports.json";
export const SPORTS_EVENTS_JSON_URL = "https://raw.githubusercontent.com/sm-monirulislam/Upcoming-and-Live-Sports-Data/main/Sports_data.json";
export const SPORTS_EVENTS_URLS = [
  "https://raw.githubusercontent.com/sm-monirulislam/Upcoming-and-Live-Sports-Data/main/Sports_data.json"
];
export const OTT_MOVIES_M3U_URL = "https://raw.githubusercontent.com/pocket-tamil/m3u_source/refs/heads/main/movies/Tamil_Movies.m3u";
export const COOKIE_PRIMARY     = JIO_COOKIES_URL;
export const COOKIE_FALLBACK    = "";
export const COOKIE_STAR_SPORTS = "https://allinonereborn2.online/jtv-fetch/jstarcookie/cookie2.json";

let resolvedSameOriginApi: boolean | null = null;
let resolvedNetlifyDirectPrefix = false;
let resolvedStaticNoBackend = false;
let backendProbePromise: Promise<string> | null = null;

const BACKEND_PROBE_CACHE_KEY = 'sl_backend_mode_v2';
const STATIC_NEG_CACHE_TTL_MS = 15 * 1000;
const POSITIVE_CACHE_TTL_MS = 10 * 60 * 1000;

// Hydrate synchronously from sessionStorage to eliminate startup probe delay on reloads
if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
  try {
    sessionStorage.removeItem('sl_backend_mode_v1');
    const raw = sessionStorage.getItem(BACKEND_PROBE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const age = parsed && parsed.ts ? Date.now() - parsed.ts : Infinity;
      const ttl = parsed?.staticNoBackend ? STATIC_NEG_CACHE_TTL_MS : POSITIVE_CACHE_TTL_MS;
      if (parsed && age < ttl) {
        resolvedSameOriginApi = Boolean(parsed.sameOrigin);
        resolvedNetlifyDirectPrefix = Boolean(parsed.netlifyDirect);
        resolvedStaticNoBackend = Boolean(parsed.staticNoBackend);
      } else if (parsed?.staticNoBackend) {
        sessionStorage.removeItem(BACKEND_PROBE_CACHE_KEY);
      }
    }
  } catch {}
}

function saveBackendProbeCache(sameOrigin: boolean, netlifyDirect: boolean, staticNoBackend = false) {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(
      BACKEND_PROBE_CACHE_KEY,
      JSON.stringify({ sameOrigin, netlifyDirect, staticNoBackend, ts: Date.now() })
    );
  } catch {}
}

export function markBackendAlive(netlifyDirect = false): void {
  resolvedSameOriginApi = true;
  resolvedNetlifyDirectPrefix = Boolean(netlifyDirect);
  resolvedStaticNoBackend = false;
  saveBackendProbeCache(true, Boolean(netlifyDirect), false);
}

export function isStaticNoBackend(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('CUSTOM_BACKEND_URL');
    if (saved && saved.trim()) return false;
  }
  const hostname = (window.location.hostname || '').toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0' || hostname.endsWith('.run.app')) {
    return false;
  }
  return resolvedStaticNoBackend;
}

export async function ensureBackendResolved(): Promise<string> {
  if (typeof window === 'undefined') return DEFAULT_CLOUDRUN_BACKEND;
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('CUSTOM_BACKEND_URL');
    if (saved && saved.trim()) {
      return saved.trim().replace(/\/+$/, '');
    }
  }
  const hostname = (window.location.hostname || '').toLowerCase();
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0';
  const isCloudRun = hostname.endsWith('.run.app');
  if (isLocal || isCloudRun) return '';

  if (resolvedSameOriginApi !== null && !resolvedStaticNoBackend) {
    return resolvedSameOriginApi ? '' : DEFAULT_CLOUDRUN_BACKEND;
  }

  if (!backendProbePromise) {
    const probeHealth = async (url: string, timeoutMs: number): Promise<boolean> => {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !ct.includes('application/json')) throw new Error('not-ok');
      const data = await res.json();
      if (!data || data.status !== 'ok') throw new Error('bad-status');
      return true;
    };

    backendProbePromise = (async () => {
      // 1. Prefer standard /api/health (works with Netlify redirects + Edge Functions without bypassing Edge)
      try {
        await probeHealth(`/api/health?_=${Date.now()}`, 6000);
        markBackendAlive(false);
        return '';
      } catch {}

      // 2. Fallback to direct Netlify Function path if /api/health redirect failed
      try {
        await probeHealth(`/.netlify/functions/api/health?_=${Date.now()}`, 6000);
        markBackendAlive(true);
        return '';
      } catch {}

      // 3. Fallback to Cloud Run backend if reachable
      if (DEFAULT_CLOUDRUN_BACKEND) {
        try {
          await probeHealth(`${DEFAULT_CLOUDRUN_BACKEND}/api/health?_=${Date.now()}`, 2200);
          resolvedSameOriginApi = false;
          resolvedNetlifyDirectPrefix = false;
          resolvedStaticNoBackend = false;
          saveBackendProbeCache(false, false, false);
          return DEFAULT_CLOUDRUN_BACKEND;
        } catch {}
      }

      // 4. Static-only deploy (e.g., Netlify Drop without Functions) — short negative TTL
      resolvedSameOriginApi = false;
      resolvedNetlifyDirectPrefix = false;
      resolvedStaticNoBackend = true;
      saveBackendProbeCache(false, false, true);
      return '';
    })().finally(() => {
      backendProbePromise = null;
    });
  }
  return await backendProbePromise;
}

export async function waitForBackendCheck(maxWaitMs = 1800): Promise<void> {
  if (typeof window === 'undefined') return;
  if (resolvedSameOriginApi !== null && !resolvedStaticNoBackend) return;
  try {
    await Promise.race([
      ensureBackendResolved(),
      new Promise<void>(resolve => setTimeout(resolve, maxWaitMs))
    ]);
  } catch {}
}

if (typeof window !== 'undefined') {
  const h = (window.location.hostname || '').toLowerCase();
  if (h && h !== 'localhost' && h !== '127.0.0.1' && h !== '0.0.0.0' && !h.endsWith('.run.app')) {
    ensureBackendResolved().catch(() => {});
  }
}

export function getBackendUrl(): string {
  // 1. Check if user configured a custom backend URL in localStorage
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('CUSTOM_BACKEND_URL');
    if (saved) {
      const cleaned = saved.trim().replace(/\/+$/, ''); // Strip trailing slashes
      if (cleaned) return cleaned;
    }
  }

  // 2. Running on standard server (localhost or Cloud Run container)
  if (typeof window !== 'undefined') {
    const hostname = (window.location.hostname || '').toLowerCase();
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0';
    const isCloudRun = hostname.endsWith('.run.app');

    // When running on localhost or the Cloud Run container itself, relative paths work directly
    if (isLocal || isCloudRun) {
      return '';
    }

    // If same-origin /api/health probe explicitly failed and Cloud Run is alive, use Cloud Run fallback
    if (resolvedSameOriginApi === false && !resolvedStaticNoBackend) {
      return DEFAULT_CLOUDRUN_BACKEND;
    }

    // On Netlify / Vercel / custom hosts with Netlify Functions or rewrites, prefer same-origin first
    return '';
  }

  return DEFAULT_CLOUDRUN_BACKEND;
}

export function getApiUrl(path: string): string {
  const base = getBackendUrl();
  let cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (!base && resolvedNetlifyDirectPrefix && cleanPath.startsWith('/api/')) {
    cleanPath = `/.netlify/functions/api/${cleanPath.slice('/api/'.length)}`;
  }
  return `${base}${cleanPath}`;
}
