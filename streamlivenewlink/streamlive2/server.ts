import express from "express";
import compression from "compression";
import path from "path";
import fs from "fs";
import http from "http";
import https from "https";
import zlib from "zlib";
import dns from "dns";
dns.setDefaultResultOrder("verbatim");
import { createServer as createViteServer } from "vite";
import axios from "axios";
import { DEFAULT_ZEE5_CHANNELS } from "./src/data/zee5Channels";
const DEFAULT_HOTSTAR_CHANNELS: any[] = [];
const DEFAULT_HOTSTAR_COOKIE = "";
const DEFAULT_HOTSTAR_UA = "Virat";
const DEFAULT_HOTSTAR_REF = "https://www.hotstar.com/";
const DEFAULT_HOTSTAR_ORIGIN = "https://www.hotstar.com";
import {
  base64ToHex,
  sanitizeDrmPart,
  unwrapWorkerProxyUrl,
  parseM3U,
  parseOttM3U,
  unwrapFancodeProxyUrl,
  processFancodeUrl,
  parseSonyLivJson,
  parseSonyM3U,
  parsePrimeVideoPayload,
  unwrapHotstarProxyUrl,
  parseJioPlusData,
  mergeJioStbChannelLists
} from "./src/channelService";
import { resolveOttMoviePostersBatchServer } from "./src/utils/ottPosterResolver";
import { DEFAULT_TNT_CHANNELS, TNT_M3U_URL, TNT_LOGOS, parseTntM3U } from "./src/data/tntChannels";

const hotstarHttpsAgent = new https.Agent({ family: 6, keepAlive: true, maxSockets: 64 });
const streamHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 128 });
const streamHttpsAgent = new https.Agent({ keepAlive: true, maxSockets: 128, rejectUnauthorized: false });
axios.defaults.httpAgent = streamHttpAgent;
axios.defaults.httpsAgent = streamHttpsAgent;

const JIO_PLUS_JSON_URL = "https://allinonereborn2.online/jtv-fetch/jstarcookie/cookie.json";
const JIO_STR4WEB_JSON_URL = "https://giotv-6op.pages.dev/jstr4web.json";
const HOTSTAR_URL = "";
const STREAMLIVE_M3U_URL = "https://raw.githubusercontent.com/margabantheshwar/Streamliveplatlist.m3u/refs/heads/main/streamlive.m3u";
const STREAMLIVE_FM_URL = "https://raw.githubusercontent.com/margabantheshwar/Streamliveplatlist.m3u/refs/heads/main/streamlivefm";
const TAMIL_LOCAL_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/tamil-local-iptv/refs/heads/main/channels-nortmp.m3u";
const TAMIL_LOCAL_ML_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/tamil-local-iptv/refs/heads/main/channels-ml.m3u";
const TAMIL_LOCAL_KN_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/tamil-local-iptv/refs/heads/main/channels-kn.m3u";
const TAMIL_LOCAL_GITLAB_M3U_URL = "https://gitlab.com/Arunjunan20/tamil-iptv/-/raw/main/index.m3u";
const JAYAMOTT_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/m3u/refs/heads/main/jayamott.m3u";
const GIO_M3U_URL = "http://sflex.live/Sflex-Jio/ZioTvPlus.php";
const IPTV_M3U_URL = "https://raw.githubusercontent.com/iptv-org/iptv/refs/heads/master/streams/in.m3u";
const SRILANKA_M3U_URL = "https://iptv-org.github.io/iptv/countries/lk.m3u";
const NELEN_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/m3u/refs/heads/main/nelen.m3u";
const KIDS_CARTOONS_M3U_URL = "https://pastefy.app/W1p1VecD/raw";
const SPORTS_EVENTS_JSON_URLS = [
  "https://raw.githubusercontent.com/sm-monirulislam/Upcoming-and-Live-Sports-Data/main/Sports_data.json"
];
let activeHotstarCookie = DEFAULT_HOTSTAR_COOKIE;
const HOTSTAR_PROXY_PREFIX = "https://vk10.lovable.app/api/public/proxy?u=";

function isTokenExpired(cookieOrToken?: string): boolean {
  if (!cookieOrToken) return true;
  const match = cookieOrToken.match(/exp=(\d+)/);
  if (!match) return false;
  const expTimestamp = parseInt(match[1], 10);
  return (expTimestamp - 30) < Math.floor(Date.now() / 1000);
}

function getEffectiveHotstarCookie(requestedCookie?: string): string {
  if (requestedCookie && !isTokenExpired(requestedCookie) && !requestedCookie.includes('ttl=1800') && !requestedCookie.includes('1788986042')) {
    return requestedCookie;
  }
  if (activeHotstarCookie && !isTokenExpired(activeHotstarCookie)) {
    return activeHotstarCookie;
  }
  const cachedHs = cachedHotstarChannels.find((c: any) => c?.cookie && !isTokenExpired(c.cookie));
  if (cachedHs?.cookie) {
    return cachedHs.cookie;
  }
  return requestedCookie || DEFAULT_HOTSTAR_COOKIE;
}

function processHotstarUrl(
  url: string,
  _cookie?: string,
  _ref?: string,
  _ua?: string,
  _origin?: string
): string {
  if (!url) return '';
  let cleanUrl = String(url).trim().replace(/___/g, '://');

  // Unwrap cineplyrios.pages.dev/?url=, stream-through-spark.lovable.app/api/proxy?u=, cinearena.fun/proxy/universal.php?url=, or vk10.lovable.app/api/public/proxy?u= if nested/repeated
  while (
    cleanUrl.includes('cineplyrios.pages.dev/?url=') ||
    cleanUrl.includes('stream-through-spark.lovable.app/api/proxy?u=') ||
    cleanUrl.includes('cinearena.fun/proxy/universal.php?url=') ||
    cleanUrl.includes('vk10.lovable.app/api/public/proxy?u=')
  ) {
    if (cleanUrl.includes('cineplyrios.pages.dev/?url=')) {
      const idx = cleanUrl.indexOf('cineplyrios.pages.dev/?url=');
      cleanUrl = cleanUrl.substring(idx + 'cineplyrios.pages.dev/?url='.length);
    } else if (cleanUrl.includes('stream-through-spark.lovable.app/api/proxy?u=')) {
      const idx = cleanUrl.indexOf('stream-through-spark.lovable.app/api/proxy?u=');
      cleanUrl = cleanUrl.substring(idx + 'stream-through-spark.lovable.app/api/proxy?u='.length);
    } else if (cleanUrl.includes('cinearena.fun/proxy/universal.php?url=')) {
      const idx = cleanUrl.indexOf('cinearena.fun/proxy/universal.php?url=');
      cleanUrl = cleanUrl.substring(idx + 'cinearena.fun/proxy/universal.php?url='.length);
    } else {
      const idx = cleanUrl.indexOf('vk10.lovable.app/api/public/proxy?u=');
      cleanUrl = cleanUrl.substring(idx + 'vk10.lovable.app/api/public/proxy?u='.length);
    }
    try {
      if (cleanUrl.startsWith('http%3A') || cleanUrl.startsWith('https%3A')) {
        cleanUrl = decodeURIComponent(cleanUrl);
      }
    } catch {}
  }

  // Extract from proxy query if already wrapped
  if (cleanUrl.includes('proxy?u=')) {
    const m = cleanUrl.match(/proxy\?u=([^&]+)/);
    if (m) {
      try {
        cleanUrl = decodeURIComponent(m[1]);
      } catch {
        cleanUrl = m[1];
      }
    }
  }

  // Extract from live-proxy?url= query if wrapped with older proxy
  if (cleanUrl.includes('live-proxy?url=')) {
    const m = cleanUrl.match(/live-proxy\?url=([^&]+)/);
    if (m) {
      try {
        cleanUrl = decodeURIComponent(m[1]);
      } catch {
        cleanUrl = m[1];
      }
    }
  }

  // Strip legacy proxy prefixes
  while (
    cleanUrl.startsWith('https://m3u8-player-ashen.vercel.app/api/live-proxy?url=') ||
    cleanUrl.startsWith('/api/stream-proxy?url=') ||
    cleanUrl.startsWith('/api/live-proxy?url=') ||
    cleanUrl.startsWith('https://yashlivetv.fun/sony.php?url=') ||
    cleanUrl.startsWith('https://yashlivetv.fun/fancode.php?url=') ||
    cleanUrl.startsWith('http://yashlivetv.fun/sony.php?url=') ||
    cleanUrl.startsWith('http://yashlivetv.fun/fancode.php?url=')
  ) {
    cleanUrl = cleanUrl
      .replace(/^https:\/\/m3u8-player-ashen\.vercel\.app\/api\/live-proxy\?url=/, '')
      .replace(/^\/api\/stream-proxy\?url=/, '')
      .replace(/^\/api\/live-proxy\?url=/, '')
      .replace(/^https?:\/\/yashlivetv\.fun\/(?:sony|fancode)\.php\?url=/, '');
  }

  // If wrapped in /api/stream-proxy?url=..., unwrap
  if (cleanUrl.includes('/api/stream-proxy') && cleanUrl.includes('url=')) {
    const match = cleanUrl.match(/url=([^&]+)/);
    if (match) {
      try {
        cleanUrl = decodeURIComponent(match[1]);
      } catch {}
    }
  }

  // Strip IPTV piped parameters (?|cookie=... or |cookie=...)
  if (cleanUrl.includes('|cookie=') || cleanUrl.includes('?|') || cleanUrl.includes('&|')) {
    cleanUrl = cleanUrl.replace(/[?&]?\|.*$/, '');
  }

  // Strip trailing &referer=, &origin=, &user-agent= from the underlying raw stream
  cleanUrl = cleanUrl.replace(/[?&](referer|origin|user-agent)=[^&]*/gi, '');

  if (HOTSTAR_PROXY_PREFIX && /^https?:\/\//i.test(cleanUrl)) {
    return `${HOTSTAR_PROXY_PREFIX}${cleanUrl}`;
  }

  return cleanUrl;
}

const WORKING_HOTSTAR_FREE_TOKEN = "exp=1790319038~acl=%2f*~id=4e808913509055171fae4b3b3823b56f~data=hdntl~hmac=a4c796b079b1cb1b196239f4a4ba5a063450dfa90a4613aa83df727ce12c5475";
const AKASHGO_M3U_URL = "https://raw.githubusercontent.com/amazeyourself/m3u/refs/heads/main/akashgo.m3u";
const ZEE5_M3U_URL = "https://pastyx.pages.dev/api/paste/vzy-playlist-m3u/raw";
const PRIME_VIDEO_M3U_URL = "https://raw.githubusercontent.com/srhady/sonyliv_X_prime/refs/heads/main/live.json";
const SONY_M3U_URL = "https://raw.githubusercontent.com/sportlive18/Sonyliv-Playlist-Autoupdate/main/sony.m3u";
const SONY_JSON_URL = SONY_M3U_URL;
const WILLOW_MATCH_JSON_URL = "https://raw.githubusercontent.com/srhady/willow-event/refs/heads/main/live_sports.json";
const TAPMAD_JSON_URL = "https://gist.githubusercontent.com/srhady/fc7a6cd99138fa74090822c84cbe8b73/raw/tapmad_bd.json";
const TAPMAD_JSON_FALLBACK_URL = "https://raw.githubusercontent.com/srhady/tapmad-bd/a4bef3e343471a155f4e9d2973dd9406d5e9264d/tapmad_bd.json";
const HOTSTAR_M3U_URL: string = "";
const HOTSTAR_M3U_FALLBACK_URL: string = "";
const FANCODE_JSON_URL = "https://sportlink-fancode10.pages.dev/fan.json";
const STAR_JSON_URL = "https://sportlink-tv10.pages.dev/Data.json";
const SONYLIV_JSON_URL = "https://raw.githubusercontent.com/drmlive/sliv-live-events/refs/heads/main/sonyliv.json";
const OTT_MOVIES_M3U_URL = "https://raw.githubusercontent.com/pocket-tamil/m3u_source/refs/heads/main/movies/Tamil_Movies.m3u";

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

let cachedChannels: any[] = [
  ...DEFAULT_ZEE5_CHANNELS,
  ...DEFAULT_TNT_CHANNELS
];
let lastChannelsFetchTime = 0;
let isChannelsFetching = false;
let inFlightChannelsPromise: Promise<any[]> | null = null;
let cachedOttChannels: any[] = [];
let lastOttFetchTime = 0;
let inFlightOttPromise: Promise<any[]> | null = null;
let cachedZee5Channels: any[] = [];
let lastZee5FetchTime = 0;
let inFlightZee5Promise: Promise<any[]> | null = null;
let cachedCookie = "";
let lastCookieFetchTime = 0;

async function refreshOttChannels(): Promise<any[]> {
  if (inFlightOttPromise) return inFlightOttPromise;
  inFlightOttPromise = (async () => {
    try {
      const res = await axios.get(OTT_MOVIES_M3U_URL, { timeout: 8000 });
      if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
        const parsed = parseOttM3U(res.data);
        if (parsed.length > 0) {
          cachedOttChannels = parsed;
          lastOttFetchTime = Date.now();
          return cachedOttChannels;
        }
      }
    } catch (err: any) {
      console.error("Error fetching OTT movies M3U on server:", err.message);
    } finally {
      inFlightOttPromise = null;
    }
    return cachedOttChannels;
  })();
  return inFlightOttPromise;
}

async function getOrFetchOttChannels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedOttChannels.length > 0) {
    if (now - lastOttFetchTime >= 15 * 60 * 1000) {
      refreshOttChannels().catch(() => {});
    }
    return cachedOttChannels;
  }
  return await refreshOttChannels();
}

async function refreshZee5Channels(): Promise<any[]> {
  if (inFlightZee5Promise) return inFlightZee5Promise;
  inFlightZee5Promise = (async () => {
    try {
      if (ZEE5_M3U_URL) {
        const sep = ZEE5_M3U_URL.includes('?') ? '&' : '?';
        let zeeRes: any = null;
        let lastErr: any = null;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            zeeRes = await axios.get(`${ZEE5_M3U_URL}${sep}_=${Date.now()}`, {
              timeout: 15000,
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept': '*/*'
              }
            });
            break;
          } catch (e: any) {
            lastErr = e;
          }
        }
        if (!zeeRes && lastErr) {
          throw lastErr;
        }
        if (typeof zeeRes?.data === 'string' && (zeeRes.data.includes('#EXTM3U') || zeeRes.data.includes('#EXTINF:'))) {
          const rawZee = parseM3U(zeeRes.data, 'ZEE5', 'zee5-');
          const mapped = rawZee.map(c => ({
            ...c,
            id: c.id.startsWith('zee5-') ? c.id : `zee5-${c.id}`,
            group: 'ZEE5',
            category: 'ZEE5',
            source: 'zee5'
          }));
          if (mapped.length > 0) {
            cachedZee5Channels = mapped;
            lastZee5FetchTime = Date.now();
            return cachedZee5Channels;
          }
        }
      }
    } catch (err: any) {
      console.warn("Fallback to cached/default Zee5 channels after M3U fetch issue:", err.message);
    } finally {
      inFlightZee5Promise = null;
    }
    return cachedZee5Channels.length > 0 ? cachedZee5Channels : DEFAULT_ZEE5_CHANNELS;
  })();
  return inFlightZee5Promise;
}

async function getOrFetchZee5Channels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedZee5Channels.length > 0) {
    if (now - lastZee5FetchTime >= 5 * 60 * 1000) {
      refreshZee5Channels().catch(() => {});
    }
    return cachedZee5Channels;
  }
  return await refreshZee5Channels();
}

function parseHotstarM3USafely(content: string): any[] {
  if (!content || typeof content !== 'string') return [];
  const lines = content.split(/\r?\n/);
  const channels: any[] = [];
  const usedIds = new Set<string>();
  let cur: any = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("#EXTINF:")) {
      let name = "";
      const lastQuoteIdx = trimmed.lastIndexOf('"');
      if (lastQuoteIdx !== -1) {
        const afterQuote = trimmed.substring(lastQuoteIdx + 1).trim();
        name = afterQuote.startsWith(',') ? afterQuote.substring(1).trim() : afterQuote;
      }
      if (!name) {
        const lastCommaIdx = trimmed.lastIndexOf(',');
        name = lastCommaIdx !== -1 ? trimmed.substring(lastCommaIdx + 1).trim() : "";
      }
      const logoMatch = trimmed.match(/tvg-logo="([^"]+)"/);
      const logo = logoMatch ? logoMatch[1] : "";
      const groupMatch = trimmed.match(/group-title="([^"]+)"/);
      const group = groupMatch ? groupMatch[1].trim() : "";
      const tvgIdMatch = trimmed.match(/tvg-id="([^"]+)"/);
      const tvgId = tvgIdMatch ? tvgIdMatch[1].trim() : "";

      const lowerName = name.toLowerCase();
      let language = "";
      if (lowerName.includes("tamil") || lowerName.includes("vijay")) language = "Tamil";
      else if (lowerName.includes("telugu") || lowerName.includes("maa")) language = "Telugu";
      else if (lowerName.includes("malayalam") || lowerName.includes("asianet")) language = "Malayalam";
      else if (lowerName.includes("kannada") || lowerName.includes("suvarna")) language = "Kannada";
      else if (lowerName.includes("bangla") || lowerName.includes("bengali") || lowerName.includes("jalsha")) language = "Bengali";
      else if (lowerName.includes("marathi") || lowerName.includes("pravah")) language = "Marathi";
      else if (lowerName.includes("gujarati")) language = "Gujarati";
      else if (lowerName.includes("select") || lowerName.includes("infinity") || lowerName.includes("national geographic") || lowerName.includes("fox") || lowerName.includes("disney") || lowerName.includes("espn") || lowerName.includes("english")) language = "English";
      else if (lowerName.includes("hindi")) language = "Hindi";

      cur = {
        name: name || `Hotstar Channel ${channels.length + 1}`,
        logo,
        event_category: group,
        group: "Hotstar",
        category: "Hotstar",
        source: "hotstar",
        status: "LIVE",
        language,
        userAgent: DEFAULT_HOTSTAR_UA,
        referer: DEFAULT_HOTSTAR_REF,
        origin: DEFAULT_HOTSTAR_ORIGIN,
        cookie: ""
      };
      if (tvgId) cur.tvgId = tvgId;
    } else if (trimmed.startsWith("#KODIPROP:inputstream.adaptive.license_key=")) {
      if (cur) {
        const lk = trimmed.substring("#KODIPROP:inputstream.adaptive.license_key=".length).trim();
        cur.licenseKey = lk;
        cur.licenseUrl = lk;
        cur.license_url = lk;
        if (lk.includes(":") && !lk.startsWith("http://") && !lk.startsWith("https://")) {
          const [kid, k] = lk.split(":");
          cur.key_id = kid.trim();
          cur.keyId = kid.trim();
          cur.key = k.trim();
        }
      }
    } else if (trimmed.startsWith("#KODIPROP:inputstream.adaptive.stream_headers=")) {
      if (cur) {
        const hStr = trimmed.substring("#KODIPROP:inputstream.adaptive.stream_headers=".length).trim();
        const parts = hStr.split("&");
        for (const p of parts) {
          const [k, v] = p.split("=");
          if (k && v) {
            if (k.toLowerCase() === "user-agent") cur.userAgent = decodeURIComponent(v);
            if (k.toLowerCase() === "referer") cur.referer = decodeURIComponent(v);
            if (k.toLowerCase() === "origin") cur.origin = decodeURIComponent(v);
            if (k.toLowerCase() === "cookie") cur.cookie = decodeURIComponent(v);
          }
        }
      }
    } else if (trimmed.startsWith("#EXTHTTP:")) {
      if (cur) {
        try {
          const jsonStr = trimmed.substring(9).trim();
          const parsedHeaders = JSON.parse(jsonStr);
          if (parsedHeaders["User-Agent"]) cur.userAgent = parsedHeaders["User-Agent"];
          if (parsedHeaders["Referer"]) cur.referer = parsedHeaders["Referer"];
          if (parsedHeaders["Origin"]) cur.origin = parsedHeaders["Origin"];
          if (parsedHeaders["Cookie"]) cur.cookie = parsedHeaders["Cookie"];
        } catch {}
      }
    } else if (trimmed.startsWith("#EXTVLCOPT:http-cookie=")) {
      if (cur) cur.cookie = trimmed.substring("#EXTVLCOPT:http-cookie=".length).trim();
    } else if (trimmed.startsWith("#EXTVLCOPT:http-user-agent=")) {
      if (cur) cur.userAgent = trimmed.substring("#EXTVLCOPT:http-user-agent=".length).trim();
    } else if (trimmed.startsWith("#EXTVLCOPT:http-referrer=")) {
      if (cur) cur.referer = trimmed.substring("#EXTVLCOPT:http-referrer=".length).trim();
    } else if (trimmed.startsWith("#EXTVLCOPT:http-origin=")) {
      if (cur) cur.origin = trimmed.substring("#EXTVLCOPT:http-origin=".length).trim();
    } else if (trimmed.startsWith("#EXTVLCOPT:http-extra-headers=")) {
      if (cur) {
        const extra = trimmed.substring("#EXTVLCOPT:http-extra-headers=".length).trim();
        if (extra.toLowerCase().startsWith("origin:")) {
          cur.origin = extra.substring(7).trim();
        }
      }
    } else if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      if (cur) {
        let streamUrl = trimmed;
        if (streamUrl.includes("cookie=")) {
          const cMatch = streamUrl.match(/[?&|]cookie=([^&]+)/);
          if (cMatch && !cur.cookie) cur.cookie = decodeURIComponent(cMatch[1]);
        }
        if (streamUrl.includes("user-agent=")) {
          const uMatch = streamUrl.match(/[?&|]user-agent=([^&]+)/);
          if (uMatch && !cur.userAgent) cur.userAgent = decodeURIComponent(uMatch[1]);
        }
        if (streamUrl.includes("referer=")) {
          const rMatch = streamUrl.match(/[?&|]referer=([^&]+)/);
          if (rMatch && !cur.referer) cur.referer = decodeURIComponent(rMatch[1]);
        }
        if (streamUrl.includes("origin=")) {
          const oMatch = streamUrl.match(/[?&|]origin=([^&]+)/);
          if (oMatch && !cur.origin) cur.origin = decodeURIComponent(oMatch[1]);
        }

        const idSlug = cur.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const baseId = `hotstar-${idSlug || channels.length + 1}`;
        let uniqueId = baseId;
        let counter = 1;
        while (usedIds.has(uniqueId)) {
          counter++;
          uniqueId = `${baseId}-${counter}`;
        }
        usedIds.add(uniqueId);
        cur.id = uniqueId;
        const cookie = getEffectiveHotstarCookie(cur.cookie);
        const userAgent = cur.userAgent || DEFAULT_HOTSTAR_UA;
        const referer = cur.referer || DEFAULT_HOTSTAR_REF;
        const origin = cur.origin || DEFAULT_HOTSTAR_ORIGIN;
        const proxied = processHotstarUrl(streamUrl, cookie, referer, userAgent, origin);
        cur.stream_url = proxied;
        cur.url = proxied;
        cur.manifestType = proxied.toLowerCase().includes(".mpd") ? "mpd" : "hls";
        cur.cookie = cookie;
        cur.userAgent = userAgent;
        cur.referer = referer;
        cur.origin = origin;
        cur.headers = {
          "User-Agent": userAgent,
          "Referer": referer,
          "Origin": origin,
          "Cookie": cookie
        };
        channels.push(cur);
        cur = null;
      }
    }
  }

  return channels;
}

let cachedHotstarChannels: any[] = [];
let hotstarChannelsLastFetched = 0;
const hotstarLicenseCache = new Map<string, { keyId: string; key: string }>();

const multiLicenseCache = new Map<string, { keyId: string; key: string; clearKeys: Record<string, string> }>();

async function fetchHotstarLicenseKey(licUrl: string): Promise<{ keyId: string; key: string; clearKeys?: Record<string, string> } | null> {
  if (!licUrl || !licUrl.startsWith("http")) return null;
  if (multiLicenseCache.has(licUrl)) return multiLicenseCache.get(licUrl)!;
  if (hotstarLicenseCache.has(licUrl)) return hotstarLicenseCache.get(licUrl)!;
  try {
    const fetchUrl = /^http:\/\/sflex\.(?:fun|live)\//i.test(licUrl) ? licUrl.replace(/^http:\/\//i, 'https://') : licUrl;
    const isSflexLive = /sflex\.live/i.test(fetchUrl);
    const isSflex = /sflex\.(?:fun|live)/i.test(fetchUrl);
    const res = await axios.get(fetchUrl, {
      headers: { "User-Agent": isSflexLive ? "VLC/3.0.18 LibVLC/3.0.18" : (isSflex ? "okhttp/4.12.0" : "Mozilla/5.0 (Windows NT 10.0; Win64; x64)") },
      timeout: 6000
    });
    const clearKeys: Record<string, string> = {};
    let firstKeyId = "";
    let firstKey = "";
    if (res.data && Array.isArray(res.data.keys)) {
      for (const item of res.data.keys) {
        const kid = base64ToHex(item?.kid);
        const k = base64ToHex(item?.k);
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
      const pair = { keyId: firstKeyId, key: firstKey };
      hotstarLicenseCache.set(licUrl, pair);
      const rich = { keyId: firstKeyId, key: firstKey, clearKeys };
      multiLicenseCache.set(licUrl, rich);
      return rich;
    }
  } catch {}
  return null;
}

let hotstarFetchInFlight: Promise<any[]> | null = null;
let lastHotstarForceRefreshAt = 0;

function applyHotstarCookieToChannel(ch: any, freshCookie: string, freshStreamBase?: string): any {
  const existingCookie = String(ch?.cookie || '');
  const useCookie = (existingCookie && !isTokenExpired(existingCookie)) ? existingCookie : freshCookie;
  if (!useCookie) return ch;
  const rawExisting = unwrapHotstarProxyUrl(String(ch?.stream_url || ch?.url || ''));
  const targetBase = freshStreamBase ? freshStreamBase.split('?')[0] : rawExisting.split('?')[0];
  const updatedRaw = `${targetBase}?cookie=${encodeURIComponent(useCookie)}`;
  const proxied = processHotstarUrl(updatedRaw, useCookie, ch?.referer, ch?.userAgent, ch?.origin);
  return {
    ...ch,
    stream_url: proxied,
    url: proxied,
    cookie: useCookie,
    headers: {
      ...(ch?.headers || {}),
      "User-Agent": ch?.userAgent || DEFAULT_HOTSTAR_UA,
      "Referer": ch?.referer || DEFAULT_HOTSTAR_REF,
      "Origin": ch?.origin || DEFAULT_HOTSTAR_ORIGIN,
      "Cookie": useCookie
    }
  };
}

async function getOrFetchHotstarChannels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  const hasValidCachedCookie = cachedHotstarChannels.some((c: any) => c?.cookie && !isTokenExpired(c.cookie));
  if (!forceRefresh && cachedHotstarChannels.length > 0 && hasValidCachedCookie && (now - hotstarChannelsLastFetched) < 10 * 60 * 1000) {
    return cachedHotstarChannels;
  }
  if (forceRefresh && cachedHotstarChannels.length > 0 && hasValidCachedCookie && (now - lastHotstarForceRefreshAt) < 15_000) {
    return cachedHotstarChannels;
  }
  if (hotstarFetchInFlight) {
    return hotstarFetchInFlight;
  }

  hotstarFetchInFlight = (async (): Promise<any[]> => {
    if (forceRefresh) lastHotstarForceRefreshAt = Date.now();
    let staleAlexParsed: any[] = [];

    // 1. Primary fetch from Hotstar playlist URL
    if (HOTSTAR_M3U_URL) {
      try {
        const sep = HOTSTAR_M3U_URL.includes('?') ? '&' : '?';
        const res = await axios.get(`${HOTSTAR_M3U_URL}${sep}_=${Date.now()}`, {
          timeout: 12000,
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            Accept: "*/*"
          }
        });
        if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
          const parsed = parseHotstarM3USafely(res.data);
          if (parsed.length > 0) {
            const validHsCookie = parsed.find((c: any) => c?.cookie && !isTokenExpired(c.cookie))?.cookie;
            if (validHsCookie) {
              activeHotstarCookie = validHsCookie;
              cachedHotstarChannels = parsed;
              hotstarChannelsLastFetched = Date.now();
              return cachedHotstarChannels;
            }
            staleAlexParsed = parsed;
          }
        }
      } catch {}
    }

    // 2. Refresh live non-expired Bigg Boss token & streams from live upstream generator when alex.m3u token is expired/unavailable
    if (HOTSTAR_M3U_FALLBACK_URL) {
      try {
        const res = await axios.get(HOTSTAR_M3U_FALLBACK_URL, {
          timeout: 18000,
          headers: {
            "User-Agent": "okhttp/4.12.0",
            Accept: "*/*"
          }
        });
        if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
          const parsedFallback = parseHotstarM3USafely(res.data);
          const freshCookie = parsedFallback.find((c: any) => c?.cookie && !isTokenExpired(c.cookie))?.cookie || '';
          if (freshCookie) {
            activeHotstarCookie = freshCookie;
          }
          if (staleAlexParsed.length > 0 && freshCookie) {
            const refreshed = staleAlexParsed.map((ch: any) => {
              const match = parsedFallback.find((fb: any) =>
                (fb.name && ch.name && fb.name.toLowerCase() === ch.name.toLowerCase()) ||
                (fb.language && ch.language && fb.language.toLowerCase() === ch.language.toLowerCase())
              );
              const fbRaw = match ? unwrapHotstarProxyUrl(match.stream_url || match.url || '') : undefined;
              return applyHotstarCookieToChannel(ch, match?.cookie || freshCookie, fbRaw);
            });
            cachedHotstarChannels = refreshed;
            hotstarChannelsLastFetched = Date.now();
            return cachedHotstarChannels;
          }
          if (parsedFallback.length > 0) {
            cachedHotstarChannels = parsedFallback;
            hotstarChannelsLastFetched = Date.now();
            return cachedHotstarChannels;
          }
        }
      } catch {}
    }

    if (staleAlexParsed.length > 0) {
      cachedHotstarChannels = staleAlexParsed;
      hotstarChannelsLastFetched = Date.now();
      return cachedHotstarChannels;
    }

    return cachedHotstarChannels.length > 0 ? cachedHotstarChannels : DEFAULT_HOTSTAR_CHANNELS;
  })().finally(() => {
    hotstarFetchInFlight = null;
  });

  return hotstarFetchInFlight;
}

let cachedStarChannels: any[] = [];
let starChannelsLastFetched = 0;
let starFetchInFlight: Promise<any[]> | null = null;
const STAR_CACHE_TTL_MS = 5 * 60 * 1000;

function parseStarDataPayload(raw: any): any[] {
  const rawList = Array.isArray(raw)
    ? raw
    : (raw && Array.isArray(raw.channels) ? raw.channels : []);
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
        ? [ `${keyId}:${key}`, ...sportlink.filter(p => p !== `${keyId}:${key}`) ].join(',')
        : sportlink.join(',');

      return {
        id: rawId.toLowerCase().startsWith('star-') ? rawId : `star-${rawId}`,
        raw_id: rawId,
        name,
        logo: normalizeFastLogoUrl(String(ch?.logo || ch?.logo_url || ch?.image || '')),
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

async function getOrFetchStarChannels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedStarChannels.length > 0 && now - starChannelsLastFetched < STAR_CACHE_TTL_MS) {
    return cachedStarChannels;
  }
  if (!forceRefresh && starFetchInFlight) {
    return starFetchInFlight;
  }

  starFetchInFlight = (async (): Promise<any[]> => {
    try {
      const sep = STAR_JSON_URL.includes('?') ? '&' : '?';
      const url = forceRefresh ? `${STAR_JSON_URL}${sep}_=${Date.now()}` : STAR_JSON_URL;
      const res = await axios.get(url, {
        timeout: 10000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'application/json'
        }
      });
      const parsed = parseStarDataPayload(res.data);
      if (parsed.length > 0) {
        cachedStarChannels = parsed;
        starChannelsLastFetched = Date.now();
        return cachedStarChannels;
      }
    } catch (e: any) {
      console.warn('Error fetching Star channels JSON:', e.message);
    }
    return cachedStarChannels;
  })().finally(() => {
    starFetchInFlight = null;
  });

  return starFetchInFlight;
}

function isCookieExpired(cookie: string | null | undefined, marginSeconds = 30): boolean {
  if (!cookie) return true;
  const expMatch = cookie.match(/exp=(\d+)/);
  if (expMatch && expMatch[1]) {
    const expTime = parseInt(expMatch[1], 10) * 1000;
    return Date.now() >= (expTime - marginSeconds * 1000);
  }
  return false;
}

function extractCookieFromData(data: any): string {
  let cookie = '';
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
  return cookie;
}

const _sfDecode = (b64: string) => Buffer.from(b64, 'base64').toString('utf8');
const SF_M3U_URL = _sfDecode('aHR0cHM6Ly9saXR0bGVjb2Rlci5kZXYvV2ViL3BsLnBocA==');
const SF_WORKER_AUTH = _sfDecode('c2Z4X3cwcmszcl9zM2NyM3RfMjAyNA==');
const SF_M3U_CACHE_TTL_MS = 15 * 60 * 1000; // 15 min
const SERVER_COOKIE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 min

interface SfCookieEntry {
  cookie: string;
  expires: string;
  expNum: number;
  aclPrefix: string;
  url: string;
  rawId: string;
  normName: string;
  key_id: string;
  keyId: string;
  key: string;
  licenseKey: string;
  sportlink?: string[];
}

interface SfCookieMap {
  byBaseUrl: Map<string, SfCookieEntry>;
  byPath: Map<string, SfCookieEntry>;
  byAclPrefix: Map<string, SfCookieEntry>;
  byRawId: Map<string, SfCookieEntry>;
  byNormName: Map<string, SfCookieEntry>;
  wildcardCookie: string;
  fallbackCookie: string;
  count: number;
  maxExp: number;
  updatedAt: number;
}

let cachedSfM3uText = '';
let cachedSfM3uTs = 0;
let cachedSfCookieMap: SfCookieMap | null = null;
let inFlightSfM3uPromise: Promise<string> | null = null;
let lastSf404Ts = 0;

function getCookieExpNum(cookie?: string | null): number {
  if (!cookie) return 0;
  const m = String(cookie).match(/exp=(\d+)/);
  return m && m[1] ? parseInt(m[1], 10) : 0;
}

function isWildcardCookieToken(cookie?: string | null): boolean {
  if (!cookie) return false;
  return cookie.includes('acl=/*') || cookie.includes('acl=%2f*') || !cookie.includes('acl=');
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
  if (cookie.includes('acl=/*') || cookie.includes('acl=%2f*') || !cookie.includes('acl=')) {
    return true;
  }
  const aclPrefix = extractAclPrefix(cookie);
  if (!aclPrefix) return true;
  const path = getNormalizedUrlPath(streamUrl);
  return Boolean(path && path.startsWith(aclPrefix));
}

function normalizeChannelNameKey(name?: string | null): string {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function buildSfCookieMapFromChannels(
  parsed: any[],
  options?: { allowRecentExpiredSeconds?: number }
): SfCookieMap {
  const map: SfCookieMap = {
    byBaseUrl: new Map(),
    byPath: new Map(),
    byAclPrefix: new Map(),
    byRawId: new Map(),
    byNormName: new Map(),
    wildcardCookie: '',
    fallbackCookie: '',
    count: 0,
    maxExp: 0,
    updatedAt: Date.now()
  };
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return map;
  }
  const upsert = (target: Map<string, SfCookieEntry>, key: string, entry: SfCookieEntry) => {
    if (!key) return;
    const existing = target.get(key);
    if (!existing || entry.expNum >= existing.expNum) {
      target.set(key, entry);
    }
  };

  const allowRecentMs = options?.allowRecentExpiredSeconds ? options.allowRecentExpiredSeconds * 1000 : 0;
  let bestFreshCookie = '';
  let bestFreshExp = 0;
  let bestRecentCookie = '';
  let bestRecentExp = 0;

  for (const ch of parsed) {
    const rawUrl = String(ch.url || ch.stream_url || '').trim();
    if (!rawUrl) continue;
    const lowerUrl = rawUrl.toLowerCase();
    if (lowerUrl.includes('slivcdn.com')) continue;

    const tok = extractTokenParam(ch.cookie) || extractTokenParam(rawUrl);
    if (!tok) continue;
    const expNum = getCookieExpNum(tok);
    const isFresh = !isCookieExpired(tok, 30);
    const isRecent = Boolean(allowRecentMs > 0 && expNum > 0 && (expNum * 1000 >= Date.now() - allowRecentMs));
    if (!isFresh && !isRecent) continue;

    const expStr = expNum ? String(expNum) : '';
    const aclPrefix = extractAclPrefix(tok);
    const baseKey = rawUrl.split('?')[0].toLowerCase().replace(/\/+$/, '');
    const urlPath = getNormalizedUrlPath(rawUrl);
    const rawId = String(ch.raw_id || '').trim().toLowerCase();
    const normName = normalizeChannelNameKey(ch.name);

    const entry: SfCookieEntry = {
      cookie: tok,
      expires: expStr,
      expNum,
      aclPrefix,
      url: rawUrl,
      rawId,
      normName,
      key_id: String(ch.key_id || ''),
      keyId: String(ch.keyId || ch.key_id || ''),
      key: String(ch.key || ''),
      licenseKey: String(ch.licenseKey || ''),
      ...(Array.isArray(ch.sportlink) && ch.sportlink.length > 0 ? { sportlink: ch.sportlink } : {})
    };

    upsert(map.byBaseUrl, baseKey, entry);
    upsert(map.byPath, urlPath, entry);
    if (aclPrefix && aclPrefix !== '/') {
      upsert(map.byAclPrefix, aclPrefix, entry);
    }
    if (rawId) {
      upsert(map.byRawId, rawId, entry);
    }
    if (normName) {
      upsert(map.byNormName, normName, entry);
    }
    if (!map.wildcardCookie && isFresh && isWildcardCookieToken(tok)) {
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
    map.count++;
  }

  map.fallbackCookie = map.wildcardCookie || bestFreshCookie || bestRecentCookie || '';
  return map;
}

function mergeSfCookieMaps(primary: SfCookieMap | null, secondary: SfCookieMap | null): SfCookieMap {
  if (!primary || primary.count === 0) {
    return secondary || buildSfCookieMapFromChannels([]);
  }
  if (!secondary || secondary.count === 0) {
    return primary;
  }
  const merged: SfCookieMap = {
    byBaseUrl: new Map(primary.byBaseUrl),
    byPath: new Map(primary.byPath),
    byAclPrefix: new Map(primary.byAclPrefix),
    byRawId: new Map(primary.byRawId),
    byNormName: new Map(primary.byNormName),
    wildcardCookie: primary.wildcardCookie || secondary.wildcardCookie || '',
    fallbackCookie: primary.wildcardCookie || secondary.wildcardCookie || primary.fallbackCookie || secondary.fallbackCookie || '',
    count: primary.count,
    maxExp: Math.max(primary.maxExp, secondary.maxExp),
    updatedAt: Math.max(primary.updatedAt, secondary.updatedAt)
  };
  const mergeTarget = (target: Map<string, SfCookieEntry>, src: Map<string, SfCookieEntry>) => {
    for (const [k, entry] of src.entries()) {
      const existing = target.get(k);
      if (!existing || entry.expNum >= existing.expNum) {
        target.set(k, entry);
      }
    }
  };
  mergeTarget(merged.byBaseUrl, secondary.byBaseUrl);
  mergeTarget(merged.byPath, secondary.byPath);
  mergeTarget(merged.byAclPrefix, secondary.byAclPrefix);
  mergeTarget(merged.byRawId, secondary.byRawId);
  mergeTarget(merged.byNormName, secondary.byNormName);
  merged.count = merged.byBaseUrl.size;
  return merged;
}

function buildSfCookieMap(m3uText: string): SfCookieMap {
  if (!m3uText || (!m3uText.includes('#EXTINF:') && !m3uText.includes('#EXTM3U'))) {
    return buildSfCookieMapFromChannels([]);
  }
  const parsed = parseM3U(m3uText, 'General', 'sf-');
  return buildSfCookieMapFromChannels(parsed);
}


function findSfCookieEntry(ch: any, map: SfCookieMap | null): SfCookieEntry | null {
  if (!ch || !map || map.count === 0) return null;
  const rawUrl = String(ch.url || ch.stream_url || '').trim();
  const lowerUrl = rawUrl.toLowerCase();
  if (!rawUrl || lowerUrl.includes('slivcdn.com')) return null;

  const chToken = extractTokenParam(ch.cookie) || extractTokenParam(rawUrl);
  const chExp = getCookieExpNum(chToken);
  const chExpired = !chToken || isCookieExpired(chToken, 30);
  const isEntryUsable = (entry?: SfCookieEntry | null): entry is SfCookieEntry => {
    if (!entry) return false;
    if (!isCookieExpired(entry.cookie, 30)) return true;
    return chExpired && entry.expNum > chExp;
  };

  const baseKey = rawUrl.split('?')[0].toLowerCase().replace(/\/+$/, '');
  const byBase = map.byBaseUrl.get(baseKey);
  if (isEntryUsable(byBase)) return byBase;

  const urlPath = getNormalizedUrlPath(rawUrl);
  if (urlPath) {
    const byPath = map.byPath.get(urlPath);
    if (isEntryUsable(byPath)) return byPath;

    for (const [prefix, entry] of map.byAclPrefix.entries()) {
      if (urlPath.startsWith(prefix) && isEntryUsable(entry)) {
        return entry;
      }
    }
  }

  const rawId = String(ch.raw_id || ch.id || '').replace(/^(?:jio|jiostb)-/i, '').trim().toLowerCase();
  if (rawId) {
    const byId = map.byRawId.get(rawId);
    if (isEntryUsable(byId) && aclMatchesStreamUrl(byId.cookie, rawUrl)) {
      return byId;
    }
  }

  const normName = normalizeChannelNameKey(ch.name);
  if (normName) {
    const byName = map.byNormName.get(normName);
    if (isEntryUsable(byName) && aclMatchesStreamUrl(byName.cookie, rawUrl)) {
      return byName;
    }
  }

  return null;
}

function applySfCookieMapToChannels(channels: any[], map: SfCookieMap | null): number {
  if (!Array.isArray(channels) || channels.length === 0 || !map || map.count === 0) return 0;
  let updatedCount = 0;

  for (const ch of channels) {
    if (!ch) continue;
    const rawUrl = String(ch.url || ch.stream_url || '');
    const lowerUrl = rawUrl.toLowerCase();
    if (!rawUrl || lowerUrl.includes('slivcdn.com') || lowerUrl.includes('sflex.fun') || lowerUrl.includes('sflex.live')) continue;

    const entry = findSfCookieEntry(ch, map);
    if (!entry) continue;

    const currentToken = extractTokenParam(ch.cookie) || extractTokenParam(rawUrl);
    const currentExp = getCookieExpNum(currentToken);
    const shouldUpgradeCookie =
      !currentToken ||
      (isCookieExpired(currentToken, 30) && entry.expNum > currentExp) ||
      (!isCookieExpired(entry.cookie, 30) && entry.expNum > currentExp);

    if (shouldUpgradeCookie) {
      ch.cookie = entry.cookie;
      ch.cookie_expires = entry.expires;
      const inlineToken = extractTokenParam(rawUrl);
      if (inlineToken) {
        const nextUrl = replaceOrAttachTokenInUrl(rawUrl, entry.cookie);
        ch.url = nextUrl;
        ch.stream_url = ch.stream_url && extractTokenParam(ch.stream_url)
          ? replaceOrAttachTokenInUrl(ch.stream_url, entry.cookie)
          : nextUrl;
      }
      updatedCount++;
    }

    if (!ch.licenseKey && entry.licenseKey) {
      ch.key_id = entry.key_id;
      ch.keyId = entry.keyId;
      ch.key = entry.key;
      ch.licenseKey = entry.licenseKey;
      if (Array.isArray(entry.sportlink) && entry.sportlink.length > 0 && !ch.sportlink) {
        ch.sportlink = entry.sportlink;
      }
    }
  }

  return updatedCount;
}

async function fetchFreshSfM3uText(): Promise<string> {
  if (inFlightSfM3uPromise) {
    return await inFlightSfM3uPromise;
  }
  const now = Date.now();
  const sfCooldownActive = lastSf404Ts > 0 && (now - lastSf404Ts < 10 * 60 * 1000);
  inFlightSfM3uPromise = (async () => {
    let m3uMap: SfCookieMap | null = null;
    if (!sfCooldownActive) {
      const attemptHeadersList = [
        {
          'X-SF-Worker-Auth': SF_WORKER_AUTH,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Referer': 'https://littlecoder.dev/Web/',
          'Accept': '*/*'
        },
        {
          'X-SF-Worker-Auth': SF_WORKER_AUTH,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Referer': 'https://sflexzio.pages.dev/',
          'Accept': '*/*'
        }
      ];
      for (let attempt = 0; attempt < attemptHeadersList.length; attempt++) {
        try {
          const sep = SF_M3U_URL.includes('?') ? '&' : '?';
          const response = await fetch(`${SF_M3U_URL}${sep}_=${Date.now()}`, {
            signal: AbortSignal.timeout(8000),
            headers: attemptHeadersList[attempt]
          });
          if (response.status === 404) {
            lastSf404Ts = Date.now();
            break;
          }
          if (!response.ok) {
            throw new Error(`Playlist ${response.status}`);
          }
          const text = await response.text();
          if (text && (text.includes('#EXTINF:') || text.includes('#EXTM3U'))) {
            cachedSfM3uText = text;
            cachedSfM3uTs = Date.now();
            m3uMap = buildSfCookieMap(text);
            break;
          }
        } catch {
          // Fall back to Star / Jio JSON cookie map
        }
      }
    }

    // Hydrate & augment sfCookieMap with live Star (Data.json) and Jio cookie.json + jstr4web cookies
    try {
      const [starChannels, jsonChannels] = await Promise.all([
        getOrFetchStarChannels(false).catch(() => []),
        fetchMergedJioPlusAndJstrChannels(false).catch(() => [])
      ]);
      const starMap = buildSfCookieMapFromChannels(starChannels, { allowRecentExpiredSeconds: 24 * 3600 });
      const jsonMap = buildSfCookieMapFromChannels(jsonChannels);
      const combinedMap = mergeSfCookieMaps(mergeSfCookieMaps(m3uMap, jsonMap), starMap);
      if (combinedMap.count > 0) {
        cachedSfCookieMap = combinedMap;
        cachedSfM3uTs = Date.now();
        applySfCookieMapToChannels(cachedChannels, cachedSfCookieMap);
        applySfCookieMapToChannels(cachedGioChannels, cachedSfCookieMap);
        applySfCookieMapToChannels(cachedJioStbChannels, cachedSfCookieMap);
        broadcastPlaylistUpdate('cookie-map');
      }
    } catch {}
    inFlightSfM3uPromise = null;
    return cachedSfM3uText || '';
  })();
  return await inFlightSfM3uPromise;
}

async function getOrFetchSfM3u(forceRefresh = false): Promise<string> {
  const now = Date.now();
  const hasFreshCache = Boolean(
    !forceRefresh &&
    cachedSfCookieMap &&
    cachedSfCookieMap.count > 0 &&
    (now - cachedSfM3uTs < SF_M3U_CACHE_TTL_MS) &&
    cachedSfCookieMap.maxExp * 1000 > now + 45 * 1000
  );

  if (hasFreshCache) {
    // Silently refresh in background if older than 2 min
    if (now - cachedSfM3uTs >= 2 * 60 * 1000) {
      fetchFreshSfM3uText().catch(() => {});
    }
    return cachedSfM3uText;
  }

  return await fetchFreshSfM3uText();
}

async function getOrFetchSfCookieMap(forceRefresh = false): Promise<SfCookieMap | null> {
  await getOrFetchSfM3u(forceRefresh);
  return cachedSfCookieMap;
}

function syncChannelsWithCookie(newCookie: string) {
  if (cachedSfCookieMap && cachedSfCookieMap.count > 0 && cachedChannels && cachedChannels.length > 0) {
    applySfCookieMapToChannels(cachedChannels, cachedSfCookieMap);
  }
  if (!newCookie || !cachedChannels || cachedChannels.length === 0) return;
  const isWildcardOrGlobal = isWildcardCookieToken(newCookie) && !isCookieExpired(newCookie, 30);
  const newExpNum = getCookieExpNum(newCookie);
  const expMatch = newCookie.match(/exp=(\d+)/);
  const cookieExpires = expMatch ? expMatch[1] : '';
  for (const ch of cachedChannels) {
    const grp = String(ch.group || ch.category || '').toLowerCase();
    const srcStr = String(ch.source || '').toLowerCase();
    const idStr = String(ch.id || '').toLowerCase();
    const rawUrl = String(ch.stream_url || ch.url || '');
    const streamUrlLower = rawUrl.toLowerCase();
    // Never overwrite SonyLiv slivcdn tokens or Star/Hotstar tokens with Jio cookies
    if (streamUrlLower.includes('slivcdn.com') || srcStr === 'star' || grp === 'star') {
      continue;
    }
    const isJioOrSony = grp.includes('jio') || grp.includes('sony') || srcStr === 'sony' || srcStr === 'jio' || srcStr === 'jiostb' || idStr.startsWith('jio-') || idStr.startsWith('jiostb-') || idStr.startsWith('sony-');
    if (!isJioOrSony) continue;

    const currentTok = extractTokenParam(ch.cookie) || extractTokenParam(rawUrl);
    const currentExp = getCookieExpNum(currentTok);
    const currentExpired = !currentTok || isCookieExpired(currentTok, 30);

    if (isWildcardOrGlobal) {
      // Preserve valid non-expired per-channel Jio STB / jiotvpllive / jiotvmblive tokens; replace expired/missing cookies live
      if ((srcStr === 'jiostb' || streamUrlLower.includes('jiotvpllive') || streamUrlLower.includes('jiotvmblive')) && !currentExpired) {
        continue;
      }
    } else {
      // Non-wildcard Star fallback cookie: only upgrade channels with missing/expired tokens that are older than newCookie
      if (!currentExpired || (currentExp > 0 && newExpNum <= currentExp)) {
        continue;
      }
    }

    ch.cookie = newCookie;
    ch.cookie_expires = cookieExpires || ch.cookie_expires;
    const inlineToken = extractTokenParam(rawUrl);
    if (inlineToken) {
      const nextUrl = replaceOrAttachTokenInUrl(rawUrl, newCookie);
      ch.url = nextUrl;
      ch.stream_url = ch.stream_url && extractTokenParam(ch.stream_url)
        ? replaceOrAttachTokenInUrl(ch.stream_url, newCookie)
        : nextUrl;
    }
  }
}

async function fetchLiveCookieFromSources(): Promise<string> {
  // Always refresh per-channel cookie map (includes Star Data.json) in parallel
  getOrFetchSfM3u(false).catch(() => {});

  // 1. Extract live wildcard __hdnea__ cookie from Jio JSON / STB channels
  try {
    const jsonList = await fetchMergedJioPlusAndJstrChannels(false);
    for (const s of [...jsonList, ...cachedJioStbChannels]) {
      const tok = extractTokenParam(s.cookie) || extractTokenParam(s.url || s.stream_url);
      if (tok && tok.includes('acl=/*') && !isCookieExpired(tok, 30)) {
        cachedCookie = tok;
        lastCookieFetchTime = Date.now();
        syncChannelsWithCookie(tok);
        return tok;
      }
    }
  } catch {}

  // 2. Fallback: extract cookie from working Star section channels (Data.json)
  try {
    const starChannels = await getOrFetchStarChannels(false);
    const bundle = extractStarCookieBundle(starChannels);
    if (bundle.fallbackCookie) {
      cachedCookie = bundle.fallbackCookie;
      lastCookieFetchTime = Date.now();
      syncChannelsWithCookie(bundle.fallbackCookie);
      return bundle.fallbackCookie;
    }
  } catch {}

  return '';
}

async function getOrFetchCookie(forceRefresh = false): Promise<string> {
  const now = Date.now();
  // Ensure pl.php per-channel cookie map stays warm alongside wildcard cookie
  getOrFetchSfM3u(forceRefresh).catch(() => {});

  // Try cache first — instant return if within 15 min TTL and not expired, with silent background refresh
  if (!forceRefresh && cachedCookie && !isCookieExpired(cachedCookie, 45) && (now - lastCookieFetchTime < SERVER_COOKIE_CACHE_TTL_MS)) {
    if (now - lastCookieFetchTime >= 2 * 60 * 1000) {
      fetchLiveCookieFromSources().catch(() => {});
    }
    return cachedCookie;
  }

  const fresh = await fetchLiveCookieFromSources();
  if (fresh) {
    return fresh;
  }

  // Stale cache fallback if live fetch failed
  return cachedCookie || '';
}

function extractCleanUnderlyingUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  let url = String(rawUrl).trim();
  try {
    while (url.includes('%3A%2F%2F') || url.includes('%2F')) {
      url = decodeURIComponent(url);
    }
  } catch {}
  if (url.includes('url=')) {
    try {
      const m = url.match(/url=([^&]+)/);
      if (m) {
        url = decodeURIComponent(m[1]);
      }
    } catch {}
  }
  while (url.startsWith('https://yashlivetv.fun/sony.php?url=') || url.startsWith('https://yashlivetv.fun/fancode.php?url=')) {
    url = url.replace('https://yashlivetv.fun/sony.php?url=', '').replace('https://yashlivetv.fun/fancode.php?url=', '');
  }
  return url;
}

function parseFancodeData(rawJson: any): any[] {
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
    const startTime = String(m.start_time || m.time || m.startTime || "").trim();
    const language = String(m.STREAMING_CDN?.language || m.language || "").trim();

    let streamUrl = "";
    let cookie = "";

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

    if (!streamUrl) {
      streamUrl = String(m.adfree_url || m.stream_url || m.dai_url || m.url || "").trim();
    }

    if (!streamUrl && m.akamai_m3u8_hex) {
      try {
        const decoded = Buffer.from(String(m.akamai_m3u8_hex), 'hex').toString('utf-8');
        const urls = decoded.match(/https?:\/\/[^\s\r\n]+/g);
        if (urls && urls.length > 0) {
          streamUrl = urls.find(u => u.includes('1080p.m3u8')) || urls[urls.length - 1] || urls[0];
        }
      } catch {}
    }

    if (!streamUrl && m.google_m3u8_hex) {
      try {
        const decoded = Buffer.from(String(m.google_m3u8_hex), 'hex').toString('utf-8');
        const urls = decoded.match(/https?:\/\/[^\s\r\n]+/g);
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

function detectChannelLanguage(name: string): string {
  const n = (name || '').toLowerCase();
  if (n.includes('tamil') || n.includes('sun tv') || n.includes('kalignar') || n.includes('kalaignar') || n.includes('vijay') || n.includes('jaya') || n.includes('raj tv') || n.includes('polimer') || n.includes('puthiyathalaimurai') || n.includes('thanthi') || n.includes('captain') || n.includes('murasu') || n.includes('sirippoli') || n.includes('seithigal') || n.includes('chithiram') || n.includes('ktv') || n.includes('isai aruvi')) return 'Tamil';
  if (n.includes('telugu') || n.includes('etv') || n.includes('gemini') || n.includes('maa tv') || n.includes('sakshi') || n.includes('tv9 telugu') || n.includes('ntv') || n.includes('v6 news') || n.includes('t news') || n.includes('abn') || n.includes('star maa')) return 'Telugu';
  if (n.includes('malayalam') || n.includes('asianet') || n.includes('surya') || n.includes('manorama') || n.includes('mathrubhumi') || n.includes('kairali') || n.includes('amrita') || n.includes('twentyfour') || n.includes('mediaone') || n.includes('mazhavil') || n.includes('kochu') || n.includes('kiran tv')) return 'Malayalam';
  if (n.includes('kannada') || n.includes('udaya') || n.includes('suvarna') || n.includes('tv9 kannada') || n.includes('public tv') || n.includes('dighvijay') || n.includes('kasthuri') || n.includes('ayush') || n.includes('colors kannada') || n.includes('siri kannada')) return 'Kannada';
  if (n.includes('bengali') || n.includes('bangla') || n.includes('aath') || n.includes('abp ananda') || n.includes('24 ghanta') || n.includes('colors bangla') || n.includes('star jalsha') || n.includes('jalsha') || n.includes('sangeet bangla') || n.includes('ruposhi')) return 'Bengali';
  if (n.includes('marathi') || n.includes('abp majha') || n.includes('tv9 marathi') || n.includes('saam tv') || n.includes('colors marathi') || n.includes('star pravah') || n.includes('zee 24 taas') || n.includes('fakt marathi') || n.includes('sun marathi')) return 'Marathi';
  if (n.includes('gujarati') || n.includes('abp asmita') || n.includes('tv9 gujarati') || n.includes('vtv') || n.includes('sandesh') || n.includes('colors gujarati') || n.includes('zee 24 kalak')) return 'Gujarati';
  if (n.includes('punjabi') || n.includes('ptc') || n.includes('mh one') || n.includes('zee punjabi') || n.includes('chhardikla') || n.includes('pitaara') || n.includes('fastway')) return 'Punjabi';
  if (n.includes('odia') || n.includes('tarang') || n.includes('otv') || n.includes('prameya') || n.includes('kalinga') || n.includes('kanak') || n.includes('nandighosha') || n.includes('zee sarthak') || n.includes('alankar')) return 'Odia';
  if (n.includes('assamese') || n.includes('pratidin') || n.includes('dy365') || n.includes('news live') || n.includes('prag news') || n.includes('assam talks') || n.includes('rang') || n.includes('rengoni')) return 'Assamese';
  if (n.includes('hindi') || n.includes('aaj tak') || n.includes('ndtv india') || n.includes('india tv') || n.includes('news18 india') || n.includes('zee news') || n.includes('abp news') || n.includes('bharat') || n.includes('samachar') || n.includes('sansad') || n.includes('cinema') || n.includes('kahani') || n.includes('dhamaka') || n.includes('sab') || n.includes('star plus') || n.includes('colors') || n.includes('zee tv')) return 'Hindi';
  if (n.includes('english') || n.includes('cnn') || n.includes('bbc') || n.includes('al jazeera') || n.includes('times now') || n.includes('republic tv') || n.includes('india today') || n.includes('wion') || n.includes('cnbc tv18') || n.includes('ndtv 24x7') || n.includes('movies now') || n.includes('mnx') || n.includes('romedy')) return 'English';
  return 'Hindi';
}

function parseJioStbM3U(text: string, jstrMap?: Map<string, any>): any[] {
  if (!text || typeof text !== 'string') return [];
  const lines = text.split(/\r?\n/);
  const channels: any[] = [];
  const usedIds = new Set<string>();

  let currentKeyId = '';
  let currentKey = '';
  let currentLicenseKey = '';
  let currentManifestType = '';
  let currentCookie = '';
  let currentReferer = '';
  let currentOrigin = '';
  let currentUserAgent = 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv';
  let currentExtInf: { id: string; name: string; logo: string; category: string; language?: string } | null = null;

  for (let line of lines) {
    line = line.trim();
    if (!line) continue;

    if (line.startsWith('#KODIPROP:inputstream.adaptive.manifest_type=') || line.startsWith('#KODIPROP:manifest_type=')) {
      currentManifestType = line.substring(line.indexOf('=') + 1).trim().toLowerCase();
    } else if (line.startsWith('#KODIPROP:inputstream.adaptive.license_key=') || line.startsWith('#KODIPROP:license_key=')) {
      const val = line.substring(line.indexOf('=') + 1).trim();
      if (val.startsWith('{')) {
        try {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed.keys) && parsed.keys.length > 0) {
            const validPairs = parsed.keys
              .map((kObj: any) => {
                const kid = sanitizeDrmPart(base64ToHex(kObj?.kid || ''));
                const key = sanitizeDrmPart(base64ToHex(kObj?.k || ''));
                return (kid && key) ? `${kid}:${key}` : '';
              })
              .filter(Boolean);
            if (validPairs.length > 0) {
              const [firstKid, firstKey] = validPairs[0].split(':');
              currentKeyId = firstKid;
              currentKey = firstKey;
              currentLicenseKey = validPairs.join(',');
            }
          }
        } catch {}
      } else if (val.includes(':')) {
        const validPairs = val
          .split(',')
          .map((chunk) => {
            const parts = chunk.trim().split(':');
            if (parts.length < 2) return '';
            const kid = sanitizeDrmPart(parts[0]);
            const key = sanitizeDrmPart(parts[1]);
            return (kid && key) ? `${kid}:${key}` : '';
          })
          .filter(Boolean);
        if (validPairs.length > 0) {
          const [firstKid, firstKey] = validPairs[0].split(':');
          currentKeyId = firstKid;
          currentKey = firstKey;
          currentLicenseKey = validPairs.join(',');
        } else {
          currentKeyId = '';
          currentKey = '';
          currentLicenseKey = '';
        }
      } else {
        currentKey = sanitizeDrmPart(val);
        currentLicenseKey = currentKey;
      }
    } else if (line.startsWith('#EXTVLCOPT:http-user-agent=')) {
      currentUserAgent = line.replace('#EXTVLCOPT:http-user-agent=', '').trim();
    } else if (line.startsWith('#EXTVLCOPT:http-cookie=')) {
      currentCookie = line.replace('#EXTVLCOPT:http-cookie=', '').trim();
    } else if (line.startsWith('#EXTVLCOPT:http-referrer=')) {
      currentReferer = line.replace('#EXTVLCOPT:http-referrer=', '').trim();
    } else if (line.startsWith('#EXTVLCOPT:http-origin=')) {
      currentOrigin = line.replace('#EXTVLCOPT:http-origin=', '').trim();
    } else if (line.startsWith('#EXTHTTP:')) {
      try {
        const json = JSON.parse(line.replace('#EXTHTTP:', '').trim());
        if (json.Cookie || json.cookie) currentCookie = json.Cookie || json.cookie;
        if (json.Referer || json.referer) currentReferer = json.Referer || json.referer;
        if (json.Origin || json.origin) currentOrigin = json.Origin || json.origin;
        if (json['User-Agent'] || json['user-agent']) currentUserAgent = json['User-Agent'] || json['user-agent'];
      } catch {}
    } else if (line.startsWith('#KODIPROP:inputstream.adaptive.stream_headers=')) {
      const hdrStr = line.substring(line.indexOf('=') + 1).trim();
      const cookieMatch = hdrStr.match(/Cookie=([^&]+)/i);
      if (cookieMatch && !currentCookie) {
        currentCookie = cookieMatch[1];
      }
      const uaMatch = hdrStr.match(/User-Agent=([^&]+)/i);
      if (uaMatch && !currentUserAgent) {
        currentUserAgent = uaMatch[1];
      }
    } else if (line.startsWith('#EXTINF:')) {
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/);
      const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/);
      const groupTitleMatch = line.match(/group-title="([^"]*)"/);
      const tvgNameMatch = line.match(/tvg-name="([^"]*)"/);
      const tvgLangMatch = line.match(/tvg-language="([^"]*)"/);

      let name = '';
      const commaIdx = line.lastIndexOf(',');
      if (commaIdx !== -1) {
        name = line.substring(commaIdx + 1).trim();
      }
      if (!name && tvgNameMatch) {
        name = tvgNameMatch[1].trim();
      }

      currentExtInf = {
        id: tvgIdMatch ? tvgIdMatch[1] : (tvgNameMatch ? tvgNameMatch[1] : ''),
        logo: tvgLogoMatch ? tvgLogoMatch[1] : '',
        category: groupTitleMatch ? groupTitleMatch[1] : 'Jio STB',
        name: name || 'Jio Channel',
        language: tvgLangMatch ? tvgLangMatch[1].trim() : ''
      };
    } else if (line.startsWith('http://') || line.startsWith('https://')) {
      let streamUrl = line;
      const pipeIdx = streamUrl.indexOf('|');
      if (pipeIdx !== -1) {
        const params = streamUrl.substring(pipeIdx + 1);
        streamUrl = streamUrl.substring(0, pipeIdx);
        if (streamUrl.endsWith('?') || streamUrl.endsWith('&')) {
          streamUrl = streamUrl.slice(0, -1);
        }
        if (params.includes('Cookie=') && !currentCookie) {
          const m = params.match(/Cookie=([^&]+)/);
          if (m) currentCookie = m[1];
        }
        if (params.includes('User-Agent=') && !currentUserAgent) {
          const m = params.match(/User-Agent=([^&]+)/);
          if (m) currentUserAgent = m[1];
        }
      }
      streamUrl = unwrapWorkerProxyUrl(streamUrl);

      const rawId = currentExtInf?.id || '';
      const name = currentExtInf?.name || 'Jio Channel';
      const rawGroup = currentExtInf?.category || '';
      let logo = String(currentExtInf?.logo || '').trim().replace(/^hhttps:\/\//i, 'https://');
      if (logo && !/^https?:\/\//i.test(logo) && logo.includes('.')) {
        logo = `https://${logo}`;
      }

      if (
        (name === 'Channel' && !logo) ||
        rawGroup.toLowerCase().includes('script by') ||
        name.toUpperCase() === 'AMARIA INFO' ||
        name.toUpperCase() === 'AMAIRA INFO' ||
        streamUrl.toLowerCase().includes('introx.mp4')
      ) {
        currentKeyId = '';
        currentKey = '';
        currentLicenseKey = '';
        currentManifestType = '';
        currentCookie = '';
        currentReferer = '';
        currentOrigin = '';
        currentUserAgent = 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv';
        currentExtInf = null;
        continue;
      }

      const baseId = rawId ? `jiostb-${rawId}` : `jiostb-${channels.length + 1}`;
      let uniqueId = baseId;
      let counter = 1;
      while (usedIds.has(uniqueId)) {
        counter++;
        uniqueId = `${baseId}-${counter}`;
      }
      usedIds.add(uniqueId);

      const knownLangs = ['Tamil', 'Telugu', 'Malayalam', 'Kannada', 'Hindi', 'Bengali', 'Marathi', 'Gujarati', 'Punjabi', 'Odia', 'Assamese', 'Urdu', 'English'];
      let language = currentExtInf?.language || '';
      if (!language && rawGroup) {
        const lowerGroup = rawGroup.toLowerCase();
        for (const l of knownLangs) {
          if (lowerGroup.includes(l.toLowerCase())) {
            language = l;
            break;
          }
        }
      }
      if (!language && jstrMap && rawId && jstrMap.has(rawId)) {
        const jstrCh = jstrMap.get(rawId);
        const jCat = String(jstrCh.category || '');
        const jGrp = String(jstrCh.group || '');
        for (const l of knownLangs) {
          if (jCat.toLowerCase() === l.toLowerCase() || jGrp.toLowerCase() === l.toLowerCase()) {
            language = l;
            break;
          }
        }
      }
      if (!language) {
        language = detectChannelLanguage(name);
      }

      const expMatch = currentCookie.match(/exp=(\d+)/);
      const cookieExpires = expMatch ? expMatch[1] : '';
      const lowerUrl = streamUrl.toLowerCase();
      const detectedManifestType = currentManifestType || ((lowerUrl.includes('.mpd') || lowerUrl.includes('wdvlive')) ? 'mpd' : (lowerUrl.includes('.m3u8') ? 'hls' : ''));

      channels.push({
        id: uniqueId,
        raw_id: rawId,
        name,
        stream_url: streamUrl,
        url: streamUrl,
        key_id: currentKeyId,
        keyId: currentKeyId,
        key: currentKey,
        licenseKey: currentLicenseKey || (currentKeyId && currentKey ? `${currentKeyId}:${currentKey}` : ''),
        manifestType: detectedManifestType || undefined,
        cookie: currentCookie,
        cookie_expires: cookieExpires,
        referer: currentReferer || undefined,
        origin: currentOrigin || undefined,
        logo,
        category: 'Jio STB',
        group: 'Jio STB',
        language: language || 'Hindi',
        source: 'jiostb',
        userAgent: currentUserAgent,
        is_stb: true
      });

      currentKeyId = '';
      currentKey = '';
      currentLicenseKey = '';
      currentManifestType = '';
      currentCookie = '';
      currentReferer = '';
      currentOrigin = '';
      currentUserAgent = 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv';
      currentExtInf = null;
    }
  }

  // Upgrade expired cookies & inline URL tokens on Jio streams using fresh wildcard cookie from the playlist
  const freshWildcardCookie = channels.find(c => {
    const ck = String(c.cookie || '');
    return ck.includes('acl=/*') && !isCookieExpired(ck, 30);
  })?.cookie || '';

  if (freshWildcardCookie) {
    const freshExpMatch = freshWildcardCookie.match(/exp=(\d+)/);
    const freshExp = freshExpMatch ? freshExpMatch[1] : '';
    for (const ch of channels) {
      const lowerUrl = String(ch.stream_url || ch.url || '').toLowerCase();
      const isJioHost = lowerUrl.includes('jio.com') || lowerUrl.includes('jiotv');

      if (ch.cookie && isCookieExpired(ch.cookie, 30)) {
        if (isJioHost) {
          ch.cookie = freshWildcardCookie;
          ch.cookie_expires = freshExp;
        } else {
          ch.cookie = '';
          ch.cookie_expires = '';
        }
      }

      const inlineTok = extractTokenParam(ch.stream_url || ch.url);
      if (inlineTok && isCookieExpired(inlineTok, 30)) {
        if (isJioHost) {
          const upgradedUrl = replaceOrAttachTokenInUrl(String(ch.stream_url || ch.url), freshWildcardCookie);
          ch.stream_url = upgradedUrl;
          ch.url = upgradedUrl;
        } else {
          const strippedUrl = String(ch.stream_url || ch.url)
            .replace(/([?&])(?:__hdnea__|hdnea|hdntl)=[^&#\s"';]+/gi, '$1')
            .replace(/[?&]+$/, '')
            .replace(/\?&/, '?');
          ch.stream_url = strippedUrl;
          ch.url = strippedUrl;
        }
      }
    }
  }

  return channels;
}

let cachedJstr4WebRaw: any[] = [];
let lastJstr4WebFetchTime = 0;
let inFlightJstr4WebPromise: Promise<any[]> | null = null;

async function getOrFetchJstr4WebRaw(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJstr4WebRaw.length > 0 && (now - lastJstr4WebFetchTime < 5 * 60 * 1000)) {
    return cachedJstr4WebRaw;
  }
  if (inFlightJstr4WebPromise) {
    return await inFlightJstr4WebPromise;
  }
  inFlightJstr4WebPromise = (async () => {
    try {
      const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, */*'
      };
      const res = await axios.get(JIO_STR4WEB_JSON_URL, {
        headers,
        timeout: 12000,
        validateStatus: (status) => status >= 200 && status < 400
      });
      const parsed = parseJsonSafely(res?.data);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cachedJstr4WebRaw = parsed;
        lastJstr4WebFetchTime = Date.now();
      }
    } catch (e: any) {
      console.warn("Error fetching jstr4web.json:", e.message);
    } finally {
      inFlightJstr4WebPromise = null;
    }
    return cachedJstr4WebRaw;
  })();
  return await inFlightJstr4WebPromise;
}

let cachedMergedJioJsonChannels: any[] = [];
let lastMergedJioJsonFetchTime = 0;
let inFlightMergedJioJsonPromise: Promise<any[]> | null = null;

async function fetchMergedJioPlusAndJstrChannels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedMergedJioJsonChannels.length > 0 && (now - lastMergedJioJsonFetchTime < 5 * 60 * 1000)) {
    return cachedMergedJioJsonChannels;
  }
  if (inFlightMergedJioJsonPromise) {
    return await inFlightMergedJioJsonPromise;
  }
  inFlightMergedJioJsonPromise = (async () => {
    try {
      const headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'application/json, */*'
      };

      const [jtvRes, jstrRaw] = await Promise.allSettled([
        JIO_PLUS_JSON_URL
          ? axios.get(`${JIO_PLUS_JSON_URL}${JIO_PLUS_JSON_URL.includes('?') ? '&' : '?'}_=${Date.now()}`, {
              headers,
              timeout: 12000,
              validateStatus: (status) => status >= 200 && status < 400
            })
          : Promise.resolve(null),
        getOrFetchJstr4WebRaw(forceRefresh)
      ]);

      const jtvParsedRaw = (jtvRes.status === 'fulfilled' && jtvRes.value)
        ? parseJsonSafely(jtvRes.value.data)
        : null;
      const jtvChannels = (Array.isArray(jtvParsedRaw) || (jtvParsedRaw && typeof jtvParsedRaw === 'object'))
        ? parseJioPlusData(jtvParsedRaw)
        : [];

      const jstrParsedRaw = (jstrRaw.status === 'fulfilled' && Array.isArray(jstrRaw.value))
        ? jstrRaw.value
        : [];
      const jstrChannels = jstrParsedRaw.length > 0
        ? parseJioPlusData(jstrParsedRaw)
        : [];

      const merged = mergeJioStbChannelLists(jtvChannels, jstrChannels);
      if (merged.length > 0) {
        cachedMergedJioJsonChannels = merged;
        lastMergedJioJsonFetchTime = Date.now();
      }
    } catch (e: any) {
      console.warn("Error fetching merged Jio JSON channels:", e.message);
    } finally {
      inFlightMergedJioJsonPromise = null;
    }
    return cachedMergedJioJsonChannels;
  })();
  return await inFlightMergedJioJsonPromise;
}

let cachedJioStbChannels: any[] = [];
let lastJioStbFetchTime = 0;
let isFetchingJioStb = false;
let inFlightJioStbPromise: Promise<any[]> | null = null;

// Jio STB section now uses the main playlist (pl.php / ZioTvPlus.php, enriched for playback)
async function getOrFetchJioStbChannels(forceRefresh = false, _jstrMap?: Map<string, any>): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJioStbChannels.length > 0) {
    if (now - lastJioStbFetchTime >= 5 * 60 * 1000 && !inFlightJioStbPromise) {
      getOrFetchJioStbChannels(true, _jstrMap).catch(() => {});
    }
    return cachedJioStbChannels;
  }
  if (inFlightJioStbPromise) {
    return await inFlightJioStbPromise;
  }
  isFetchingJioStb = true;
  inFlightJioStbPromise = (async () => {
    try {
      const safeGioUrl = GIO_M3U_URL.replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
      const sep = safeGioUrl.includes('?') ? '&' : '?';
      const isSflexLive = /sflex\.live/i.test(safeGioUrl);
      const isSflexGio = /sflex\.(?:fun|live)/i.test(safeGioUrl);
      const [gioRes, sfText, jsonPool] = await Promise.all([
        safeGioUrl
          ? axios.get(`${safeGioUrl}${sep}_=${Date.now()}`, {
              headers: {
                'User-Agent': isSflexLive
                  ? 'VLC/3.0.18 LibVLC/3.0.18'
                  : (isSflexGio
                    ? 'okhttp/4.12.0'
                    : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'),
                'Accept': '*/*',
                'Cache-Control': 'no-cache, no-store, must-revalidate',
                'Pragma': 'no-cache'
              },
              timeout: 8000,
              maxRedirects: 5
            }).catch(() => null)
          : Promise.resolve(null),
        getOrFetchSfM3u(forceRefresh).catch(() => ''),
        fetchMergedJioPlusAndJstrChannels(false).catch(() => [])
      ]);

      const directByRawId = new Map<string, any>();
      const directByNormName = new Map<string, any>();
      for (const s of (Array.isArray(jsonPool) ? jsonPool : [])) {
        if (!s) continue;
        const sUrl = String(s.stream_url || s.url || '').trim();
        const rid = String(s.raw_id || s.id || '').replace(/^(?:jiostb|jio)-/i, '').trim().toLowerCase();
        const norm = normalizeChannelNameKey(s.name);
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
        (gioRes && typeof gioRes.data === 'string' && (gioRes.data.includes('#EXTINF') || gioRes.data.includes('#EXTM3U')))
          ? gioRes.data
          : (sfText && (sfText.includes('#EXTINF') || sfText.includes('#EXTM3U')))
            ? sfText
            : '';

      let mapped: any[] = [];
      if (rawPlaylistText) {
        const parsed = parseM3U(rawPlaylistText, 'General', 'jiostb-');
        mapped = parsed.map((c, idx) => {
          const baseUrl = String(c.stream_url || c.url || '').replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
          const urlIdMatch = baseUrl.match(/\/Sflex-Jio\/([^/]+)\//i);
          const rawIdKey = String(c.raw_id || urlIdMatch?.[1] || c.id || idx + 1).replace(/^(?:jiostb|jio)-/i, '').trim();
          const rawIdLower = rawIdKey.toLowerCase();
          const normName = normalizeChannelNameKey(c.name);
          const originalCat = String(c.category || c.group || 'General').trim() || 'General';
          const directMatch = (rawIdLower ? directByRawId.get(rawIdLower) : undefined) || (normName ? directByNormName.get(normName) : undefined);

          let chosenUrl = baseUrl;
          let chosenToken = extractTokenParam(c.cookie) || extractTokenParam(baseUrl);
          let chosenLogo = String(c.logo || '').trim();
          let chosenKid = c.key_id || c.keyId || '';
          let chosenKey = c.key || '';
          let chosenLicenseKey = c.licenseKey ? String(c.licenseKey).replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/') : '';
          let chosenSportlink = Array.isArray(c.sportlink) ? c.sportlink : (chosenLicenseKey && !/^https?:/i.test(chosenLicenseKey) ? chosenLicenseKey.split(',') : []);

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
            cookie_expires: expMatch?.[1] || c.cookie_expires || '',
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
        mapped = jsonPool.map((ch, idx) => ({
          ...ch,
          id: `jiostb-${String(ch.raw_id || idx + 1).trim()}`,
          category: 'Jio STB',
          group: 'Jio STB',
          source: 'jiostb',
          is_stb: true
        }));
      }

      if (mapped.length > 0) {
        const usedIds = new Set<string>();
        const uniqueChannels = mapped.map((ch, idx) => {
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

        const syncedStb = await enrichExpiredJioChannels(uniqueChannels, forceRefresh).catch(() => uniqueChannels);
        cachedJioStbChannels = syncedStb;
        lastJioStbFetchTime = Date.now();
        return cachedJioStbChannels;
      }
    } catch (e: any) {
      console.error("Error fetching Jio STB channels:", e.message);
    } finally {
      isFetchingJioStb = false;
      inFlightJioStbPromise = null;
    }

    return cachedJioStbChannels;
  })();

  return await inFlightJioStbPromise;
}

let cachedIptvChannels: any[] = [];
let lastIptvFetchTime = 0;
let isFetchingIptv = false;
let inFlightIptvPromise: Promise<any[]> | null = null;

let cachedSriLankaChannels: any[] = [];
let lastSriLankaFetchTime = 0;
let isFetchingSriLanka = false;
let inFlightSriLankaPromise: Promise<any[]> | null = null;

let cachedGioChannels: any[] = [];
let lastGioFetchTime = 0;
let isFetchingGio = false;
let inFlightGioPromise: Promise<any[]> | null = null;

let cachedNelenChannels: any[] = [];
let lastNelenFetchTime = 0;
let isFetchingNelen = false;
let inFlightNelenPromise: Promise<any[]> | null = null;

let cachedKidsCartoonsChannels: any[] = [];
let lastKidsCartoonsFetchTime = 0;
let lastKidsCartoonsAttemptTime = 0;
let isFetchingKidsCartoons = false;
let inFlightKidsCartoonsPromise: Promise<any[]> | null = null;

let cachedSportsEventsPayload: any = null;
let lastSportsEventsFetchTime = 0;
let inFlightSportsEventsPromise: Promise<any> | null = null;

function extractTokenParam(str?: string | null): string {
  if (!str || typeof str !== 'string') return '';
  const match = str.match(/((?:__hdnea__|hdnea|hdntl)=[^&#\s"';]+)/i);
  return match ? match[1] : '';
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

async function enrichExpiredJioChannels(channels: any[], forceRefresh = false): Promise<any[]> {
  if (!Array.isArray(channels) || channels.length === 0) return channels;

  // Always check cached/live pl.php + Star (Data.json) cookie maps so channels receive fresh tokens & ClearKeys
  const [sfMapRaw, starChannels] = await Promise.all([
    getOrFetchSfCookieMap(forceRefresh).catch(() => null),
    getOrFetchStarChannels(forceRefresh).catch(() => [])
  ]);
  const starMap = buildSfCookieMapFromChannels(starChannels, { allowRecentExpiredSeconds: 24 * 3600 });
  const starBundle = extractStarCookieBundle(starChannels);
  const sfMap = mergeSfCookieMaps(sfMapRaw, starMap);

  let hasExpiredOrUpgradableJio = false;
  for (const c of channels) {
    const rawUrl = String(c.url || c.stream_url || '');
    const inlineToken = extractTokenParam(rawUrl);
    const channelToken = extractTokenParam(c.cookie) || inlineToken;
    if (!channelToken || isCookieExpired(channelToken, 30)) {
      hasExpiredOrUpgradableJio = true;
      break;
    }
    if (sfMap.count > 0) {
      const sfMatch = findSfCookieEntry(c, sfMap);
      if (sfMatch && sfMatch.expNum > getCookieExpNum(channelToken)) {
        hasExpiredOrUpgradableJio = true;
        break;
      }
    }
  }

  if (!hasExpiredOrUpgradableJio) {
    return channels;
  }

  // First apply exact per-channel cookies & ClearKeys from pl.php + Star (Data.json)
  const preSynced = channels.map(c => ({ ...c }));
  if (sfMap.count > 0) {
    applySfCookieMapToChannels(preSynced, sfMap);
  }

  // Check if any channels still need STB, wildcard, or Star fallback cookie
  const stillNeedsFallback = preSynced.some(c => {
    const rawUrl = String(c.url || c.stream_url || '');
    if (rawUrl.toLowerCase().includes('slivcdn.com')) return false;
    const tok = extractTokenParam(c.cookie) || extractTokenParam(rawUrl);
    return !tok || isCookieExpired(tok, 30);
  });

  if (!stillNeedsFallback) {
    return preSynced;
  }

  const freshStbByBaseUrl = new Map<string, any>();
  const freshStbByRawId = new Map<string, any>();
  let freshStbWildcardToken = '';
  let freshGlobalCookie = sfMap?.wildcardCookie || '';

  const [stbRes, cookieRes] = await Promise.allSettled([
    cachedJioStbChannels.length > 0 ? Promise.resolve(cachedJioStbChannels) : Promise.resolve([]),
    getOrFetchCookie(forceRefresh)
  ]);

  if (stbRes.status === 'fulfilled' && Array.isArray(stbRes.value)) {
    for (const s of stbRes.value) {
      const sUrl = String(s.url || s.stream_url || '');
      const sToken = extractTokenParam(s.cookie) || extractTokenParam(sUrl);
      if (!sUrl || !sToken || isCookieExpired(sToken, 30)) continue;
      const baseKey = sUrl.split('?')[0].toLowerCase().replace(/\/+$/, '');
      if (!freshStbByBaseUrl.has(baseKey)) {
        freshStbByBaseUrl.set(baseKey, { channel: s, token: sToken });
      }
      const rawId = String(s.raw_id || s.id || '').replace(/^jiostb-/, '').toLowerCase();
      if (rawId && !freshStbByRawId.has(rawId)) {
        freshStbByRawId.set(rawId, { channel: s, token: sToken });
      }
      if (!freshStbWildcardToken && sToken.includes('acl=/*')) {
        freshStbWildcardToken = sToken;
      }
    }
  }

  if (cookieRes.status === 'fulfilled' && cookieRes.value) {
    const extracted = extractTokenParam(cookieRes.value) || cookieRes.value;
    if (!isCookieExpired(extracted, 30) || (!freshGlobalCookie && getCookieExpNum(extracted) > 0)) {
      freshGlobalCookie = extracted;
    }
  }

  const fallbackWildcardToken = freshStbWildcardToken || (isWildcardCookieToken(freshGlobalCookie) ? freshGlobalCookie : '') || starBundle.validWildcard;
  const fallbackStarCookie = freshGlobalCookie || starBundle.fallbackCookie || sfMap.fallbackCookie;
  if (!fallbackWildcardToken && !fallbackStarCookie && freshStbByBaseUrl.size === 0) {
    return preSynced;
  }

  return preSynced.map(c => {
    const rawUrl = String(c.url || c.stream_url || '');
    const lowerUrl = rawUrl.toLowerCase();
    if (lowerUrl.includes('slivcdn.com') || lowerUrl.includes('sflex.fun') || lowerUrl.includes('sflex.live')) return c;

    const inlineToken = extractTokenParam(rawUrl);
    const channelToken = extractTokenParam(c.cookie) || inlineToken;
    const channelExp = getCookieExpNum(channelToken);
    if (channelToken && !isCookieExpired(channelToken, 30)) {
      return c;
    }

    const baseKey = rawUrl.split('?')[0].toLowerCase().replace(/\/+$/, '');
    const rawId = String(c.raw_id || c.id || '').replace(/^(?:jio|jiostb)-/, '').toLowerCase();
    const rawIdMatch = rawId ? freshStbByRawId.get(rawId) : undefined;
    const stbMatch = freshStbByBaseUrl.get(baseKey) || (rawIdMatch && aclMatchesStreamUrl(rawIdMatch.token, rawUrl) ? rawIdMatch : undefined);

    if (stbMatch) {
      const freshToken = stbMatch.token;
      const expMatch = freshToken.match(/exp=(\d+)/);
      const updatedUrl = inlineToken ? replaceOrAttachTokenInUrl(rawUrl, freshToken) : rawUrl;
      const updatedStreamUrl = c.stream_url && extractTokenParam(c.stream_url)
        ? replaceOrAttachTokenInUrl(c.stream_url, freshToken)
        : updatedUrl;
      const srcCh = stbMatch.channel;
      const hasExistingDrm = Boolean(c.licenseKey || (c.key_id && c.key));
      return {
        ...c,
        url: updatedUrl,
        stream_url: updatedStreamUrl,
        cookie: freshToken,
        cookie_expires: expMatch ? expMatch[1] : (c.cookie_expires || ''),
        key_id: hasExistingDrm ? c.key_id : (srcCh.key_id || ''),
        keyId: hasExistingDrm ? (c.keyId || c.key_id) : (srcCh.keyId || srcCh.key_id || ''),
        key: hasExistingDrm ? c.key : (srcCh.key || ''),
        licenseKey: hasExistingDrm ? c.licenseKey : (srcCh.licenseKey || '')
      };
    }

    const wildcardToken = lowerUrl.includes('jiotvpllive')
      ? (freshStbWildcardToken || fallbackWildcardToken)
      : (fallbackWildcardToken || freshStbWildcardToken);

    const chosenFallback =
      (wildcardToken && aclMatchesStreamUrl(wildcardToken, rawUrl) ? wildcardToken : '') ||
      (fallbackStarCookie && (!channelToken || getCookieExpNum(fallbackStarCookie) > channelExp) ? fallbackStarCookie : '');

    if (chosenFallback) {
      const expMatch = chosenFallback.match(/exp=(\d+)/);
      const updatedUrl = inlineToken ? replaceOrAttachTokenInUrl(rawUrl, chosenFallback) : rawUrl;
      const updatedStreamUrl = c.stream_url && extractTokenParam(c.stream_url)
        ? replaceOrAttachTokenInUrl(c.stream_url, chosenFallback)
        : updatedUrl;
      return {
        ...c,
        url: updatedUrl,
        stream_url: updatedStreamUrl,
        cookie: chosenFallback,
        cookie_expires: expMatch ? expMatch[1] : (c.cookie_expires || '')
      };
    }

    return c;
  });
}

// Main playlist fetches directly from GIO_M3U_URL (http://sflex.live/Sflex-Jio/ZioTvPlus.php) with merged JSON fallback
async function getOrFetchGioChannels(forceRefresh = true): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedGioChannels.length > 0 && (now - lastGioFetchTime < 30 * 1000)) {
    return cachedGioChannels;
  }
  if (inFlightGioPromise) {
    return await inFlightGioPromise;
  }
  isFetchingGio = true;
  inFlightGioPromise = (async () => {
    try {
      // 1. Primary fetch from GIO_M3U_URL (sflex.live ZioTvPlus.php)
      if (GIO_M3U_URL) {
        const safeGioUrl = GIO_M3U_URL.replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
        const sep = safeGioUrl.includes('?') ? '&' : '?';
        const isSflexLive = /sflex\.live/i.test(safeGioUrl);
        try {
          const gioRes = await axios.get(`${safeGioUrl}${sep}_=${Date.now()}`, {
            headers: {
              'User-Agent': isSflexLive
                ? 'VLC/3.0.18 LibVLC/3.0.18'
                : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Accept': '*/*',
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              'Pragma': 'no-cache'
            },
            timeout: 12000,
            maxRedirects: 5
          });
          if (gioRes && typeof gioRes.data === 'string' && (gioRes.data.includes('#EXTINF') || gioRes.data.includes('#EXTM3U'))) {
            const usedIds = new Set<string>();
            const parsed = parseM3U(gioRes.data, 'General', 'jio-').map((c, idx) => {
              const rawStreamUrl = String(c.stream_url || c.url || '').trim().replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
              const urlIdMatch = rawStreamUrl.match(/\/Sflex-Jio\/([^/]+)\//i);
              const rawId = String(c.raw_id || urlIdMatch?.[1] || c.id || idx + 1).replace(/^(?:jio|jiostb)-/i, '').trim();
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
                licenseUrl: /^https?:\/\//i.test(rawLic) ? rawLic : (c.licenseUrl || ''),
                manifestType: rawStreamUrl.toLowerCase().includes('.mpd') ? 'mpd' : (c.manifestType || 'hls'),
                category: cat,
                group: cat,
                source: 'jio',
                is_stb: false
              };
            });
            if (parsed.length > 0) {
              cachedGioChannels = parsed;
              lastGioFetchTime = Date.now();
              return cachedGioChannels;
            }
          }
        } catch (err: any) {
          console.warn("Primary GIO_M3U_URL fetch failed, falling back to merged Jio JSON:", err?.message || err);
        }
      }

      // 2. Fallback to merged jtvplus3 + jstr4web Jio JSON channels
      const merged = await fetchMergedJioPlusAndJstrChannels(forceRefresh);
      if (Array.isArray(merged) && merged.length > 0) {
        const usedIds = new Set<string>();
        const mapped = merged.map((ch, idx) => {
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

        const enriched = await enrichExpiredJioChannels(mapped, forceRefresh);
        if (enriched.length > 0) {
          cachedGioChannels = enriched;
          lastGioFetchTime = Date.now();
          return cachedGioChannels;
        }
      }
    } catch (err: any) {
      console.warn("Error fetching GIO main playlist channels on server:", err.message);
    } finally {
      isFetchingGio = false;
      inFlightGioPromise = null;
    }
    return cachedGioChannels;
  })();
  return await inFlightGioPromise;
}

async function getOrFetchIptvChannels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedIptvChannels.length > 0) {
    if (now - lastIptvFetchTime >= 10 * 60 * 1000 && !inFlightIptvPromise) {
      getOrFetchIptvChannels(true).catch(() => {});
    }
    return cachedIptvChannels;
  }
  if (inFlightIptvPromise) {
    return await inFlightIptvPromise;
  }
  isFetchingIptv = true;
  inFlightIptvPromise = (async () => {
    try {
      const sep = IPTV_M3U_URL.includes('?') ? '&' : '?';
      const res = await axios.get(`${IPTV_M3U_URL}${sep}_=${Date.now()}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': '*/*'
        },
        timeout: 8000,
        validateStatus: (status) => status >= 200 && status < 400
      });
      if (res && typeof res.data === 'string' && (res.data.includes('#EXTINF') || res.data.includes('#EXTM3U'))) {
        const parsed = parseM3U(res.data, 'IPTV', 'iptv-');
        const enriched = parsed.map(c => ({
          ...c,
          id: c.id.startsWith('iptv-') ? c.id : `iptv-${c.id}`,
          logo: '',
          category: 'IPTV',
          group: 'IPTV',
          source: 'iptv'
        }));
        if (enriched.length > 0) {
          cachedIptvChannels = enriched;
          lastIptvFetchTime = Date.now();
          return cachedIptvChannels;
        }
      }
    } catch (err: any) {
      console.warn("Error fetching IPTV channels on server:", err.message);
    } finally {
      isFetchingIptv = false;
      inFlightIptvPromise = null;
    }
    return cachedIptvChannels;
  })();
  return await inFlightIptvPromise;
}

async function getOrFetchSriLankaChannels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedSriLankaChannels.length > 0) {
    if (now - lastSriLankaFetchTime >= 10 * 60 * 1000 && !inFlightSriLankaPromise) {
      getOrFetchSriLankaChannels(true).catch(() => {});
    }
    return cachedSriLankaChannels;
  }
  if (inFlightSriLankaPromise) {
    return await inFlightSriLankaPromise;
  }
  isFetchingSriLanka = true;
  inFlightSriLankaPromise = (async () => {
    try {
      const sep = SRILANKA_M3U_URL.includes('?') ? '&' : '?';
      const res = await axios.get(`${SRILANKA_M3U_URL}${sep}_=${Date.now()}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': '*/*'
        },
        timeout: 9000,
        validateStatus: (status) => status >= 200 && status < 400
      });
      if (res && typeof res.data === 'string' && (res.data.includes('#EXTINF') || res.data.includes('#EXTM3U'))) {
        const parsed = parseM3U(res.data, 'Sri Lanka', 'srilanka-');
        const enriched = parsed.map(c => ({
          ...c,
          id: c.id.startsWith('srilanka-') ? c.id : `srilanka-${c.id}`,
          category: 'Sri Lanka',
          group: 'Sri Lanka',
          source: 'srilanka'
        }));
        if (enriched.length > 0) {
          cachedSriLankaChannels = enriched;
          lastSriLankaFetchTime = Date.now();
          return cachedSriLankaChannels;
        }
      }
    } catch (err: any) {
      console.warn("Error fetching Sri Lanka channels on server:", err.message);
    } finally {
      isFetchingSriLanka = false;
      inFlightSriLankaPromise = null;
    }
    return cachedSriLankaChannels;
  })();
  return await inFlightSriLankaPromise;
}

async function getOrFetchNelenChannels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedNelenChannels.length > 0) {
    if (now - lastNelenFetchTime >= 5 * 60 * 1000 && !inFlightNelenPromise) {
      getOrFetchNelenChannels(true).catch(() => {});
    }
    return cachedNelenChannels;
  }
  if (inFlightNelenPromise) {
    return await inFlightNelenPromise;
  }
  isFetchingNelen = true;
  inFlightNelenPromise = (async () => {
    try {
      const sep = NELEN_M3U_URL.includes('?') ? '&' : '?';
      const res = await axios.get(`${NELEN_M3U_URL}${sep}_=${Date.now()}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': '*/*'
        },
        timeout: 8000,
        validateStatus: (status) => status >= 200 && status < 400
      });
      if (res && typeof res.data === 'string' && (res.data.includes('#EXTINF') || res.data.includes('#EXTM3U'))) {
        const parsed = parseM3U(res.data, 'Nelen', 'nelen-');
        const mapped = parsed.map(c => {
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
        if (mapped.length > 0) {
          cachedNelenChannels = mapped;
          lastNelenFetchTime = Date.now();
          return cachedNelenChannels;
        }
      }
    } catch (err: any) {
      console.warn("Error fetching Nelen channels on server:", err.message);
    } finally {
      isFetchingNelen = false;
      inFlightNelenPromise = null;
    }
    return cachedNelenChannels;
  })();
  return await inFlightNelenPromise;
}

async function getOrFetchKidsCartoonsChannels(forceRefresh = false): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedKidsCartoonsChannels.length > 0) {
    if (now - lastKidsCartoonsFetchTime >= 5 * 60 * 1000 && !inFlightKidsCartoonsPromise) {
      getOrFetchKidsCartoonsChannels(true).catch(() => {});
    }
    return cachedKidsCartoonsChannels;
  }
  if (!forceRefresh && lastKidsCartoonsAttemptTime > 0 && now - lastKidsCartoonsAttemptTime < 2 * 60 * 1000) {
    return cachedKidsCartoonsChannels;
  }
  if (inFlightKidsCartoonsPromise) {
    return await inFlightKidsCartoonsPromise;
  }
  isFetchingKidsCartoons = true;
  lastKidsCartoonsAttemptTime = now;
  inFlightKidsCartoonsPromise = (async () => {
    try {
      const sep = KIDS_CARTOONS_M3U_URL.includes('?') ? '&' : '?';
      const urlsToTry = [`${KIDS_CARTOONS_M3U_URL}${sep}_=${Date.now()}`, KIDS_CARTOONS_M3U_URL];
      for (const targetUrl of urlsToTry) {
        try {
          const res = await axios.get(targetUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Accept': '*/*'
            },
            timeout: 15000,
            validateStatus: () => true
          });
          if (res && res.status >= 200 && res.status < 400 && typeof res.data === 'string' && (res.data.includes('#EXTINF') || res.data.includes('#EXTM3U'))) {
            const parsed = parseM3U(res.data, 'Kids & Cartoons', 'kidscartoons-');
            const seenIds = new Set<string>();
            const mapped = parsed.map(c => {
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
                : (c.id.startsWith('kidscartoons-') ? c.id : `kidscartoons-${c.id}`).replace(/-+browserplay\b/gi, '');
              if (seenIds.has(cleanId)) {
                let idx = 2;
                while (seenIds.has(`${cleanId}-${idx}`)) idx++;
                cleanId = `${cleanId}-${idx}`;
              }
              seenIds.add(cleanId);
              return {
                ...c,
                name: cleanName,
                url: cleanUrl,
                stream_url: cleanUrl,
                id: cleanId,
                category: 'Kids & Cartoons',
                group: 'Kids & Cartoons',
                event_category: c.group || c.category || 'Kids & Cartoons',
                source: 'kidscartoons'
              };
            });
            if (mapped.length > 0) {
              cachedKidsCartoonsChannels = mapped;
              lastKidsCartoonsFetchTime = Date.now();
              return cachedKidsCartoonsChannels;
            }
          }
        } catch {
          // Upstream pastefy.app timed out or unreachable; try next URL or return cached channels gracefully
        }
      }
    } finally {
      isFetchingKidsCartoons = false;
      inFlightKidsCartoonsPromise = null;
    }
    return cachedKidsCartoonsChannels;
  })();
  return await inFlightKidsCartoonsPromise;
}

function cleanSportsStreamUrl(rawUrl: any): string {
  const s = String(rawUrl || '').replace(/&amp;/g, '&').trim();
  return s.endsWith('?') ? s.slice(0, -1) : s;
}

function parseDrmPairString(rawPair: any): { kid?: string; key?: string; license_key?: string } {
  const s = String(rawPair || '').trim();
  if (!s || !s.includes(':')) return {};
  const [k1, k2] = s.split(':');
  const kid = (k1 || '').trim();
  const key = (k2 || '').trim();
  if (!kid || !key) return {};
  return { kid, key, license_key: `${kid}:${key}` };
}

function inferSportCategoryFromText(text: string, fallback = 'Sports'): string {
  const t = text.toLowerCase();
  if (/\b(cricket|ipl|t20|odi|test|bbl|psl|sa20|ilt20|wpl|asia cup|world test|willow|cric)\b/.test(t)) return 'Cricket';
  if (/\b(football|soccer|uefa|champions league|premier league|laliga|la liga|serie a|bundesliga|ligue 1|europa|afc|fifa|world cup|wsl)\b/.test(t)) return 'Football';
  if (/\b(nba|wnbl|basketball|euroleague|fiba)\b/.test(t)) return 'Basketball';
  if (/\b(tennis|atp|wta|wimbledon|grand slam|us open|roland garros)\b/.test(t)) return 'Tennis';
  if (/\b(f1|formula 1|motogp|motorsport|nascar|racing)\b/.test(t)) return 'Motorsports';
  if (/\b(boxing|ufc|mma|wwe|fight)\b/.test(t)) return 'Boxing';
  if (/\b(hockey|nhl|fih)\b/.test(t)) return 'Hockey';
  return fallback;
}

function normalizeSingleSportsFeed(raw: any): { matches: any[]; updatedAt: string } {
  if (!raw || typeof raw !== 'object') return { matches: [], updatedAt: '' };
  const updatedAt = String(raw.last_updated || raw.last_update_time || raw['last update time'] || raw.HeaderInfo?.Updated || '').trim();

  // 1. sonujson-v6 events[] format (cricket.json / football.json)
  if (Array.isArray(raw.events)) {
    const matches = raw.events.map((ev: any) => {
      const info = ev?.event || {};
      const statusUpper = String(ev?.status || 'UPCOMING').toUpperCase();
      const streams = Array.isArray(ev?.streams)
        ? ev.streams
            .map((st: any) => {
              const cleanUrl = cleanSportsStreamUrl(st?.link || st?.stream_url);
              if (!cleanUrl) return null;
              let kid = st?.kid ? String(st.kid).trim() : '';
              let key = st?.key ? String(st.key).trim() : '';
              let license_key: string | undefined;
              const apiStr = String(st?.api || '').trim();
              if (!kid && !key && apiStr.includes(':')) {
                const parsed = parseDrmPairString(apiStr);
                kid = parsed.kid || '';
                key = parsed.key || '';
                license_key = parsed.license_key;
              } else if (kid && key) {
                license_key = `${kid}:${key}`;
              }
              return {
                channel_name: String(st?.title || st?.channel_name || 'Stream').trim(),
                stream_url: cleanUrl,
                kid: kid || undefined,
                key: key || undefined,
                license_key,
                referer: st?.referer || undefined,
                user_agent: st?.user_agent || undefined,
              };
            })
            .filter(Boolean)
        : [];
      return {
        status: statusUpper,
        Category: String(ev?.cat || info.category || 'Sports').trim(),
        event_name: String(ev?.title || info.name || 'Sports Event').trim(),
        eventInfo: {
          teamA: info.teamA || '',
          teamB: info.teamB || '',
          teamAFlag: info.teamAFlag || '',
          teamBFlag: info.teamBFlag || '',
          eventName: info.name || ev?.title || '',
          event_logo: info.logo || '',
          startTime: info.startTimeIST || info.startTime || '',
        },
        streams,
      };
    });
    return { matches, updatedAt };
  }

  // 2. sonyliv.json / generic matches[] format
  if (Array.isArray(raw.matches)) {
    const matches = raw.matches.map((m: any) => {
      // Already normalized Sports_data style
      if (Array.isArray(m.streams) || m.eventInfo) {
        const cleanedStreams = Array.isArray(m.streams)
          ? m.streams.map((st: any) => {
              const cleanUrl = cleanSportsStreamUrl(st?.stream_url || st?.link);
              const kid = st?.kid ? String(st.kid).trim() : '';
              const key = st?.key ? String(st.key).trim() : '';
              const license_key = st?.license_key
                ? String(st.license_key).trim()
                : (kid && key ? `${kid}:${key}` : undefined);
              return {
                ...st,
                channel_name: String(st?.channel_name || st?.title || 'Stream').trim(),
                stream_url: cleanUrl,
                kid: kid || undefined,
                key: key || undefined,
                license_key,
              };
            })
          : [];
        return {
          ...m,
          status: String(m.status || 'UPCOMING').toUpperCase(),
          streams: cleanedStreams,
        };
      }
      const statusUpper = m.isLive === true ? 'LIVE' : m.status ? String(m.status).toUpperCase() : 'UPCOMING';
      const baseName = String(m.match_name || m.event_name || 'SonyLIV Event').trim();
      const chLabel = String(m.broadcast_channel || 'SonyLIV').trim();
      const lang = m.audioLanguageName ? ` [${m.audioLanguageName}]` : '';
      const candidateUrls: Array<[string, any]> = [
        [`${chLabel}${lang}`, m.dai_url],
        [`${chLabel}${lang} (Pub)`, m.pub_url],
        [`${chLabel}${lang} (Direct)`, m.video_url],
        [`${chLabel}${lang}`, m.stream_url],
      ];
      const seenUrls = new Set<string>();
      const streams: any[] = [];
      for (const [label, u] of candidateUrls) {
        const cleanUrl = cleanSportsStreamUrl(u);
        if (cleanUrl && !seenUrls.has(cleanUrl)) {
          seenUrls.add(cleanUrl);
          streams.push({
            channel_name: label,
            stream_url: cleanUrl,
          });
        }
      }
      return {
        status: statusUpper,
        Category: String(m.event_category || m.Category || inferSportCategoryFromText(baseName, 'Sports')).trim(),
        event_name: baseName,
        eventInfo: {
          teamA: baseName,
          teamB: '',
          teamAFlag: m.src || '',
          teamBFlag: '',
          eventName: m.event_name || chLabel,
          event_logo: m.src || '',
          startTime: m.audioLanguageName ? `${chLabel} • ${m.audioLanguageName}` : chLabel,
        },
        streams,
      };
    });
    return { matches, updatedAt };
  }

  // 3. willow live_sports.json format (Matches[])
  if (Array.isArray(raw.Matches)) {
    const matches = raw.Matches.map((m: any) => {
      const title = String(m.title || m.synopsis || 'Willow Event').trim();
      const drm = parseDrmPairString(m.drm_key);
      const streams: any[] = [];
      const addServerMap = (obj: any) => {
        if (!obj || typeof obj !== 'object') return;
        for (const [serverName, rawU] of Object.entries(obj)) {
          const cleanUrl = cleanSportsStreamUrl(rawU);
          if (!cleanUrl) continue;
          streams.push({
            channel_name: String(serverName || 'Server').trim(),
            stream_url: cleanUrl,
            kid: drm.kid,
            key: drm.key,
            license_key: drm.license_key,
          });
        }
      };
      addServerMap(m.stream_url_alpha);
      addServerMap(m.stream_url_beta);
      if (m.stream_url) {
        const cleanUrl = cleanSportsStreamUrl(m.stream_url);
        if (cleanUrl) {
          streams.push({
            channel_name: 'Willow Stream',
            stream_url: cleanUrl,
            kid: drm.kid,
            key: drm.key,
            license_key: drm.license_key,
          });
        }
      }
      return {
        status: String(m.status || 'UPCOMING').toUpperCase(),
        Category: inferSportCategoryFromText(`${title} ${m.synopsis || ''}`, 'Cricket'),
        event_name: title,
        eventInfo: {
          teamA: title,
          teamB: '',
          teamAFlag: m.cover_image || '',
          teamBFlag: '',
          eventName: m.synopsis || 'Willow Sports',
          event_logo: m.cover_image || '',
          startTime: m.time || '',
        },
        streams,
      };
    });
    return { matches, updatedAt };
  }

  // 4. primevideoindia.json format (live[] & upcoming[])
  if (Array.isArray(raw.live) || Array.isArray(raw.upcoming)) {
    const mapPrimeItem = (p: any, defaultStatus: string) => {
      const meta = p?.catalogMetadata || {};
      const catMeta = meta.catalog || {};
      const title = String(p?.title || p?.eventTitle || catMeta.title || 'Prime Video Sport').trim();
      const rawStatus = String(p?.liveSchedule?.status || defaultStatus).toUpperCase();
      const cover =
        meta.images?.coverImage ||
        p?.images?.coverImageFragments?.mediaCentralUrl ||
        meta.images?.boxartImage ||
        '';
      const logo = p?.providerLogoInfo?.imageUrl || cover;
      const startTime =
        meta.liveEventDateTime?.startTimeIST ||
        p?.liveSchedule?.timeBadge ||
        '';
      const pb = p?.playback_details || {};
      const pairs = Array.isArray(pb.clearkey_pairs)
        ? pb.clearkey_pairs.map((x: any) => String(x || '').trim()).filter((x: string) => x.includes(':'))
        : [];
      const firstDrm = pairs.length > 0 ? parseDrmPairString(pairs[0]) : {};
      const license_key = pairs.length > 0 ? pairs.join(',') : undefined;
      const urls = Array.isArray(pb.playback_url) ? pb.playback_url : [];
      const streams = urls
        .map((uObj: any, idx: number) => {
          const cleanUrl = cleanSportsStreamUrl(uObj?.url || uObj?.link);
          if (!cleanUrl) return null;
          return {
            channel_name: String(uObj?.cdn || `Prime CDN ${idx + 1}`).trim(),
            stream_url: cleanUrl,
            kid: firstDrm.kid,
            key: firstDrm.key,
            license_key,
          };
        })
        .filter(Boolean);
      const providerName = p?.providerLogoInfo?.name ? `${p.providerLogoInfo.name} • Prime Video` : 'Prime Video';
      return {
        status: rawStatus,
        Category: inferSportCategoryFromText(
          `${title} ${p?.providerLogoInfo?.name || ''} ${(meta.entityClassifications || []).join(' ')}`,
          'Sports'
        ),
        event_name: title,
        eventInfo: {
          teamA: title,
          teamB: '',
          teamAFlag: cover,
          teamBFlag: '',
          eventName: providerName,
          event_logo: logo,
          startTime,
        },
        streams,
      };
    };

    const liveItems = Array.isArray(raw.live) ? raw.live.map((p: any) => mapPrimeItem(p, 'LIVE')) : [];
    const upcomingItems = Array.isArray(raw.upcoming) ? raw.upcoming.map((p: any) => mapPrimeItem(p, 'UPCOMING')) : [];
    return { matches: [...liveItems, ...upcomingItems], updatedAt };
  }

  return { matches: [], updatedAt };
}

let sportsShortEventMap = new Map<string, { match: any; stream: any; streamIndex: number }>();
let cachedSportsSerialized: { etag: string; rawBuf: Buffer; gzipBuf: Buffer } | null = null;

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

function rebuildSportsIndexes(payload: any) {
  const nextMap = new Map<string, { match: any; stream: any; streamIndex: number }>();
  const matches = Array.isArray(payload?.matches) ? payload.matches : [];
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
      const cleanUrl = cleanSportsStreamUrl(st?.stream_url);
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
  const rawBuf = Buffer.from(JSON.stringify(payload), 'utf8');
  const gzipBuf = zlib.gzipSync(rawBuf, { level: 6 });
  const etag = `W/"sports-${matches.length}-${lastSportsEventsFetchTime || Date.now()}"`;
  cachedSportsSerialized = { etag, rawBuf, gzipBuf };
}

async function getOrFetchSportsEvents(forceRefresh = false): Promise<any> {
  const now = Date.now();
  if (!forceRefresh && cachedSportsEventsPayload && Array.isArray(cachedSportsEventsPayload.matches) && cachedSportsEventsPayload.matches.length > 0) {
    if (now - lastSportsEventsFetchTime >= 60 * 1000 && !inFlightSportsEventsPromise) {
      getOrFetchSportsEvents(true).catch(() => {});
    }
    return cachedSportsEventsPayload;
  }
  if (inFlightSportsEventsPromise) {
    return await inFlightSportsEventsPromise;
  }
  inFlightSportsEventsPromise = (async () => {
    try {
      const results = await Promise.allSettled(
        SPORTS_EVENTS_JSON_URLS.map(async (feedUrl) => {
          const sep = feedUrl.includes('?') ? '&' : '?';
          const res = await axios.get(`${feedUrl}${sep}_=${Date.now()}`, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Accept': 'application/json, text/plain, */*'
            },
            timeout: 10000,
            validateStatus: (status) => status >= 200 && status < 400
          });
          return normalizeSingleSportsFeed(res?.data);
        })
      );

      const allMatches: any[] = [];
      let latestUpdate = '';
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value) {
          if (r.value.matches.length > 0) {
            allMatches.push(...r.value.matches);
          }
          if (!latestUpdate && r.value.updatedAt) {
            latestUpdate = r.value.updatedAt;
          }
        }
      }

      if (allMatches.length > 0) {
        const liveCount = allMatches.filter((m) => {
          const s = String(m.status || '').toUpperCase();
          return s === 'LIVE' || s === 'STARTED';
        }).length;
        cachedSportsEventsPayload = {
          name: 'Sports Events',
          last_update_time: latestUpdate || new Date().toLocaleString(),
          total_matches: allMatches.length,
          live_match: liveCount,
          matches: allMatches,
        };
        lastSportsEventsFetchTime = Date.now();
        rebuildSportsIndexes(cachedSportsEventsPayload);
        return cachedSportsEventsPayload;
      }
    } catch (err: any) {
      console.warn("Error fetching sports events feeds on server:", err.message);
    } finally {
      inFlightSportsEventsPromise = null;
    }
    return cachedSportsEventsPayload || { matches: [], total_matches: 0, live_match: 0 };
  })();
  return await inFlightSportsEventsPromise;
}

let cachedSonyChannels: any[] = [];
let lastSonyFetchTime = 0;
let isFetchingSony = false;
let inFlightSonyPromise: Promise<any[]> | null = null;
let lastSonyM3uProbeUrl = '';
let lastSonyM3uProbeOk = false;
let lastSonyM3uProbeTime = 0;

function isSonyStreamTokenExpired(urlOrCookie: string | null | undefined, marginSeconds = 60): boolean {
  if (!urlOrCookie) return false;
  const expMatch = String(urlOrCookie).match(/exp=(\d{9,11})/);
  if (!expMatch || !expMatch[1]) return false;
  const expMs = parseInt(expMatch[1], 10) * 1000;
  return Date.now() >= (expMs - marginSeconds * 1000);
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

async function buildLiveSonyChannelsFromGioAndJio(forceRefresh = false): Promise<any[]> {
  const results: any[] = [];
  const seenKeys = new Set<string>();
  const usedIds = new Set<string>();

  const pushSonyChannel = (ch: any, explicitCookie = '') => {
    const rawName = String(ch?.name || '').trim();
    const streamUrl = String(ch?.stream_url || ch?.url || '').trim();
    if (!rawName || !streamUrl) return;
    if (!/\bsony\b/i.test(rawName)) return;

    const effectiveCookie = String(explicitCookie || ch?.cookie || '').trim();
    // Skip any entry whose inline URL token or cookie is already expired
    if (isSonyStreamTokenExpired(streamUrl, 60)) return;
    if (!streamUrl.includes('__hdnea__=') && !streamUrl.includes('hdnea=') && effectiveCookie && isSonyStreamTokenExpired(effectiveCookie, 60)) {
      return;
    }

    const canonicalKey = normalizeSonyCanonicalKey(rawName);
    if (seenKeys.has(canonicalKey)) return;
    seenKeys.add(canonicalKey);

    const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `channel-${results.length + 1}`;
    let id = `sony-${slug}`;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `sony-${slug}-${suffix++}`;
    }
    usedIds.add(id);

    const { event_category, language, sortPriority } = classifySonyChannel(rawName);
    const keyId = String(ch.key_id || ch.keyId || '').trim();
    const key = String(ch.key || '').trim();
    const licenseKey = String(ch.licenseKey || (keyId && key ? `${keyId}:${key}` : '')).trim();

    results.push({
      id,
      name: rawName,
      category: 'Sony',
      group: 'Sony',
      source: 'sony',
      event_category,
      language: ch.language || language,
      logo: String(ch.logo || ch.logo_url || '').trim(),
      stream_url: streamUrl,
      url: streamUrl,
      key_id: keyId,
      keyId,
      key,
      licenseKey,
      cookie: streamUrl.toLowerCase().includes('jiotvpllive') ? '' : effectiveCookie,
      referer: String(ch.referer || '').trim(),
      origin: String(ch.origin || '').trim(),
      userAgent: String(ch.userAgent || '').trim(),
      _sortPriority: sortPriority
    });
  };

  // Priority A: Live GIO channels (fresh per-channel __hdnea__ tokens + multi-key ClearKey DRM for Sony Sports Ten 1-5 HD & Sony TV HD)
  try {
    const gioList = await getOrFetchGioChannels(forceRefresh);
    if (Array.isArray(gioList) && gioList.length > 0) {
      for (const ch of gioList) {
        if (/\bsony\b/i.test(String(ch?.name || ''))) {
          pushSonyChannel(ch);
        }
      }
    }
  } catch {}

  // Priority B: Live Jio STB channels if GIO had few/no Sony entries
  if (results.length < 10) {
    try {
      const stbList = await getOrFetchJioStbChannels(forceRefresh);
      if (Array.isArray(stbList) && stbList.length > 0) {
        for (const ch of stbList) {
          if (/\bsony\b/i.test(String(ch?.name || ''))) {
            pushSonyChannel(ch);
          }
        }
      }
    } catch {}
  }

  // Priority C: Fill any missing Sony channels (e.g., Sony YAY Hindi/Tamil/Telugu, Sony BBC Earth English/Tamil/Telugu) from Jio mobile feed with fresh live Jio cookie
  try {
    const liveCookie = await getOrFetchCookie(false).catch(() => '');
    const jioSourceList = cachedChannels.filter(c => String(c?.source || '').toLowerCase() === 'jio' && /\bsony\b/i.test(String(c?.name || '')));
    for (const ch of jioSourceList) {
      pushSonyChannel(ch, liveCookie);
    }
  } catch {}

  results.sort((a, b) => (a._sortPriority - b._sortPriority) || a.name.localeCompare(b.name));
  return results.map(({ _sortPriority, ...rest }) => rest);
}

async function probeSonyStreamUrl(url: string): Promise<boolean> {
  const now = Date.now();
  if (lastSonyM3uProbeUrl === url && now - lastSonyM3uProbeTime < 60 * 1000) {
    return lastSonyM3uProbeOk;
  }
  const probeTargets = [
    url,
    `https://cinearena.fun/proxy/universal.php?url=${encodeURIComponent(url)}`
  ];
  try {
    await Promise.any(
      probeTargets.map(async (target) => {
        const r = await axios.get(target, {
          timeout: 3000,
          responseType: 'text',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept': '*/*'
          },
          validateStatus: (status) => status >= 200 && status < 300
        });
        if (typeof r.data === 'string' && r.data.includes('#EXTM3U')) {
          return true;
        }
        throw new Error('not-m3u8');
      })
    );
    lastSonyM3uProbeUrl = url;
    lastSonyM3uProbeOk = true;
    lastSonyM3uProbeTime = now;
    return true;
  } catch {
    lastSonyM3uProbeUrl = url;
    lastSonyM3uProbeOk = false;
    lastSonyM3uProbeTime = now;
    return false;
  }
}

async function getOrFetchSonyChannels(forceRefresh = true): Promise<any[]> {
  const now = Date.now();
  if (!forceRefresh && cachedSonyChannels.length > 0 && now - lastSonyFetchTime < 30 * 1000) {
    return cachedSonyChannels;
  }
  if (inFlightSonyPromise) {
    return await inFlightSonyPromise;
  }
  isFetchingSony = true;
  inFlightSonyPromise = (async () => {
    try {
      // 1. Try live SONY_M3U_URL first, but strictly reject expired or HTTP 403/401 tokens!
      const sep = SONY_M3U_URL.includes('?') ? '&' : '?';
      const res = await axios.get(`${SONY_M3U_URL}${sep}_=${Date.now()}`, {
        timeout: 5000,
        responseType: 'text',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'Accept': '*/*'
        },
        validateStatus: (status) => status >= 200 && status < 400
      }).catch(() => null);

      if (res && typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
        const parsed = parseSonyM3U(res.data);
        const unexpired = parsed.filter((ch: any) => {
          const u = ch.stream_url || ch.url || '';
          return u && !isSonyStreamTokenExpired(u, 60) && !isSonyStreamTokenExpired(ch.cookie, 60);
        });
        if (unexpired.length > 0) {
          const sampleUrl = unexpired[0].stream_url || unexpired[0].url || '';
          const streamOk = await probeSonyStreamUrl(sampleUrl);
          if (streamOk) {
            // Sort Sports channels first
            const sorted = [...unexpired].sort((a: any, b: any) => {
              const pa = classifySonyChannel(a.name).sortPriority;
              const pb = classifySonyChannel(b.name).sortPriority;
              return (pa - pb) || String(a.name).localeCompare(String(b.name));
            });
            cachedSonyChannels = sorted;
            lastSonyFetchTime = Date.now();
            return cachedSonyChannels;
          }
        }
      }

      // 2. When SONY_M3U_URL tokens are expired or returning HTTP 403, automatically serve fresh live Sony Sports & Sony TV streams from GIO / JioSTB / Jio
      const liveFallback = await buildLiveSonyChannelsFromGioAndJio(forceRefresh);
      if (liveFallback.length > 0) {
        cachedSonyChannels = liveFallback;
        lastSonyFetchTime = Date.now();
        return cachedSonyChannels;
      }
    } catch (_e) {
      // Fall through to cached if available
    } finally {
      isFetchingSony = false;
      inFlightSonyPromise = null;
    }
    return cachedSonyChannels;
  })();
  return await inFlightSonyPromise;
}

const STREAM_OBFUSCATION_KEY = "streamlive_v8_sec_key_99218";

function xorEncrypt(str: string, key: string): string {
  let res = "";
  for (let i = 0; i < str.length; i++) {
    res += String.fromCharCode(str.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return Buffer.from(res, "binary").toString("base64url");
}

function xorDecrypt(b64: string, key: string): string {
  try {
    const str = Buffer.from(b64, "base64url").toString("binary");
    let res = "";
    for (let i = 0; i < str.length; i++) {
      res += String.fromCharCode(str.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    }
    return res;
  } catch {
    return "";
  }
}

function createMaskedStreamUrl(url: string, cookie?: string, referer?: string, ua?: string, origin?: string): string {
  let effectiveOrigin = origin || '';
  let effectiveReferer = referer || '';
  let effectiveUa = ua || '';
  let effectiveCookie = cookie || '';

  const isBiggBoss = url.toLowerCase().includes('biggboss');
  if (url.includes('hotstar.com') || url.includes('hotstarext.com') || isBiggBoss) {
    effectiveOrigin = effectiveOrigin || 'https://www.hotstar.com';
    effectiveReferer = effectiveReferer || 'https://www.hotstar.com/';
    if (!effectiveUa || effectiveUa.includes('Mozilla')) {
      effectiveUa = 'Hotstar;in.startv.hotstar/25.02.24.8.11169@Premium Plugx(Android/15)';
    }
    if (isBiggBoss) {
      effectiveCookie = getEffectiveHotstarCookie(effectiveCookie);
    }
  }

  const payload = JSON.stringify({
    u: url,
    c: effectiveCookie,
    r: effectiveReferer,
    a: effectiveUa,
    o: effectiveOrigin,
    exp: Date.now() + 30 * 60 * 1000 // 30 minutes
  });
  const lowerUrl = url.toLowerCase();
  let lowerPath = lowerUrl.split('?')[0];
  try {
    lowerPath = new URL(url).pathname.toLowerCase();
  } catch {}
  const isTs = /\.(ts|m4s|m4a|m4v|cmfv|cmfa|mp4|aac|mp3|key)(\b|$)/i.test(lowerPath);
  const isM3u8 = !isTs && (lowerPath.includes('.m3u8') || lowerPath.endsWith('.m3u') || lowerUrl.includes('.m3u8'));
  const ext = isM3u8 ? 'm3u8' : (isTs ? 'ts' : 'bin');
  return `/api/live/chunk.${ext}?d=${xorEncrypt(payload, STREAM_OBFUSCATION_KEY)}`;
}

function rewriteFancodePlaylist(content: string, baseUrlStr: string, referer?: string, ua?: string, cookie?: string): string {
  if (!content || typeof content !== 'string') return content;
  const lines = content.split(/\r?\n/);

  let effectiveCookie = cookie || "";
  if (!effectiveCookie && baseUrlStr.includes("hdntl=")) {
    const match = baseUrlStr.match(/(hdntl=[^&?]+)/);
    if (match) effectiveCookie = match[1];
  }

  const rewritten = lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    // Handle URI attributes in tags (#EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, etc.)
    if (trimmed.startsWith('#')) {
      if (trimmed.includes('URI="')) {
        return line.replace(/URI="([^"]+)"/g, (_match, p1) => {
          let fullUrl = p1;
          try {
            fullUrl = new URL(p1, baseUrlStr).toString();
          } catch {}
          if (effectiveCookie && !fullUrl.includes('hdntl=')) {
            fullUrl += (fullUrl.includes('?') ? '&' : '?') + effectiveCookie;
          }
          const proxied = createMaskedStreamUrl(fullUrl, effectiveCookie, referer || 'https://www.fancode.com/', ua || '', 'https://www.fancode.com');
          return `URI="${proxied}"`;
        });
      }
      return line;
    }

    // Media segment or sub-playlist line
    let fullUrl = trimmed;
    try {
      fullUrl = new URL(trimmed, baseUrlStr).toString();
    } catch {}
    if (effectiveCookie && !fullUrl.includes('hdntl=')) {
      fullUrl += (fullUrl.includes('?') ? '&' : '?') + effectiveCookie;
    }
    return createMaskedStreamUrl(fullUrl, effectiveCookie, referer || 'https://www.fancode.com/', ua || '', 'https://www.fancode.com');
  });

  return rewritten.join('\n');
}

function rewritePlaylist(content: string, baseUrlStr: string, referer?: string, ua?: string, cookie?: string, origin?: string): string {
  if (!content || typeof content !== 'string') return content;
  if (baseUrlStr.includes('fancode') || baseUrlStr.includes('flive')) {
    return rewriteFancodePlaylist(content, baseUrlStr, referer, ua, cookie);
  }
  const isBiggBoss = baseUrlStr.toLowerCase().includes('biggboss');
  const isHotstar = isBiggBoss || baseUrlStr.includes('hotstar.com') || baseUrlStr.includes('hotstarext.com');
  const effectiveOrigin = isHotstar ? 'https://www.hotstar.com' : (origin || '');
  const effectiveReferer = isHotstar ? 'https://www.hotstar.com/' : (referer || '');
  const effectiveUa = isHotstar ? (ua || 'Hotstar;in.startv.hotstar/25.02.24.8.11169@Premium Plugx(Android/15)') : (ua || '');
  const effectiveCookie = isBiggBoss ? getEffectiveHotstarCookie(cookie) : (cookie || '');

  const lines = content.split(/\r?\n/);
  const rewritten = lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith('#')) {
      if (trimmed.includes('URI="')) {
        return line.replace(/URI="([^"]+)"/g, (_match, p1) => {
          let fullUrl = p1;
          try {
            fullUrl = new URL(p1, baseUrlStr).toString();
          } catch {}
          const proxied = createMaskedStreamUrl(fullUrl, effectiveCookie, effectiveReferer, effectiveUa, effectiveOrigin);
          return `URI="${proxied}"`;
        });
      }
      return line;
    }
    let fullUrl = trimmed;
    try {
      fullUrl = new URL(trimmed, baseUrlStr).toString();
    } catch {}
    return createMaskedStreamUrl(fullUrl, effectiveCookie, effectiveReferer, effectiveUa, effectiveOrigin);
  });
  return rewritten.join('\n');
}

function escapeXmlAttr(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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

  // Resolve relative initialization / media / sourceURL / href attributes only when they contain directory paths or non-template URLs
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

  // If no <BaseURL> exists before the first <Period>, inject one pointing at the upstream directory so Shaka resolves $Number$/$Time$ templates against the real CDN host
  const firstPeriodIdx = out.search(/<Period\b/i);
  const headSection = firstPeriodIdx !== -1 ? out.slice(0, firstPeriodIdx) : out;
  if (!/<BaseURL[\s>]/i.test(headSection)) {
    out = out.replace(/(<MPD\b[^>]*>)/i, `$1\n  <BaseURL>${escapeXmlAttr(baseDir)}</BaseURL>`);
  }

  return out;
}

function getAlternateSubdomain1Url(url: string): string | null {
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

function normalizeTamilLocalNameKey(name?: string | null): string {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function appendUniqueGitLabLocalChannels(m3uText: string, existingTamilLocal: any[]): any[] {
  if (!m3uText || (!m3uText.includes('#EXTM3U') && !m3uText.includes('#EXTINF:'))) return [];
  const existingKeys = new Set<string>(
    existingTamilLocal
      .map(c => normalizeTamilLocalNameKey(c?.name))
      .filter(Boolean)
  );
  const parsed = parseM3U(m3uText, '', 'tamil-local-gl-');
  const added: any[] = [];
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

function processTamilLocalChannels(channelList: any[]): any[] {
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

async function fetchLiveTamilLocalList(): Promise<any[]> {
  let tamilLocalList: any[] = [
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
    TAMIL_LOCAL_M3U_URL ? axios.get(TAMIL_LOCAL_M3U_URL, { timeout: 6000 }) : Promise.resolve(null),
    TAMIL_LOCAL_ML_M3U_URL ? axios.get(TAMIL_LOCAL_ML_M3U_URL, { timeout: 6000 }) : Promise.resolve(null),
    TAMIL_LOCAL_KN_M3U_URL ? axios.get(TAMIL_LOCAL_KN_M3U_URL, { timeout: 6000 }) : Promise.resolve(null),
    JAYAMOTT_M3U_URL ? axios.get(JAYAMOTT_M3U_URL, { timeout: 6000 }) : Promise.resolve(null),
    AKASHGO_M3U_URL ? axios.get(AKASHGO_M3U_URL, { timeout: 6000 }) : Promise.resolve(null),
    TAMIL_LOCAL_GITLAB_M3U_URL ? axios.get(TAMIL_LOCAL_GITLAB_M3U_URL, { timeout: 6000 }) : Promise.resolve(null)
  ]);

  if (tlR.status === 'fulfilled' && typeof tlR.value?.data === 'string' && (tlR.value.data.includes('#EXTM3U') || tlR.value.data.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(tlR.value.data, 'Tamil Local', 'tamil-local-'));
  }
  if (mlR.status === 'fulfilled' && typeof mlR.value?.data === 'string' && (mlR.value.data.includes('#EXTM3U') || mlR.value.data.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(mlR.value.data, 'Tamil Local', 'tamil-local-ml-').map(ch => ({
      ...ch,
      language: 'Malayalam',
      category: 'Tamil Local',
      group: 'Tamil Local'
    })));
  }
  if (knR.status === 'fulfilled' && typeof knR.value?.data === 'string' && (knR.value.data.includes('#EXTM3U') || knR.value.data.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(knR.value.data, 'Tamil Local', 'tamil-local-kn-').map(ch => ({
      ...ch,
      language: 'Kannada',
      category: 'Tamil Local',
      group: 'Tamil Local'
    })));
  }
  if (jayamR.status === 'fulfilled' && typeof jayamR.value?.data === 'string' && (jayamR.value.data.includes('#EXTM3U') || jayamR.value.data.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(jayamR.value.data, 'Tamil Local', 'jayamott-').map(ch => ({
      ...ch,
      language: 'Tamil',
      category: 'Tamil Local',
      group: 'Tamil Local',
      source: 'tamil-local',
      logo: (ch.logo || '').replace(/^http:\/\/phoenixcreations\.online/, 'https://phoenixcreations.online')
    })));
  }
  if (agR.status === 'fulfilled' && typeof agR.value?.data === 'string' && (agR.value.data.includes('#EXTM3U') || agR.value.data.includes('#EXTINF:'))) {
    tamilLocalList.push(...parseM3U(agR.value.data, 'Tamil Local', 'akashgo-'));
  }
  if (gitlabR.status === 'fulfilled' && typeof gitlabR.value?.data === 'string') {
    tamilLocalList.push(...appendUniqueGitLabLocalChannels(gitlabR.value.data, tamilLocalList));
  }

  return processTamilLocalChannels(tamilLocalList);
}

async function getOrFetchChannels(force = false): Promise<any[]> {
  const now = Date.now();
  // Return warm cache immediately and keep secondary/GIO feeds updated in background (no blocking wait!)
  if (!force && cachedChannels.length > 50) {
    if ((JIO_PLUS_JSON_URL || JIO_STR4WEB_JSON_URL || GIO_M3U_URL) && (now - lastGioFetchTime >= 60 * 1000 || !lastGioFetchTime) && !inFlightGioPromise) {
      getOrFetchGioChannels(true)
        .then(liveGio => {
          if (liveGio && liveGio.length > 0) {
            const nonGio = cachedChannels.filter((c: any) => c?.source !== 'jio');
            const prevGioCount = cachedChannels.length - nonGio.length;
            const prevFirstCookie = cachedChannels[0]?.cookie || '';
            const nextFirstCookie = liveGio[0]?.cookie || '';
            cachedChannels = [...liveGio, ...nonGio];
            if (prevGioCount !== liveGio.length || prevFirstCookie !== nextFirstCookie) {
              invalidateChannelsResponseCache();
              broadcastPlaylistUpdate('gio');
            } else {
              cachedChannelsCacheSourceRef = cachedChannels;
            }
          }
        })
        .catch(() => {});
    }
    if ((now - lastChannelsFetchTime >= 2 * 60 * 1000) && !inFlightChannelsPromise) {
      refreshAllChannels().catch(err => console.warn("Background channel sync error:", err.message));
    }
    return cachedChannels;
  }

  // On cold boot, return progressive main playlist as soon as core feeds arrive (max ~2.6s wait)
  // while letting any slow stragglers finish updating the RAM cache in background.
  const fullPromise = refreshAllChannels(force);
  if (force || cachedChannels.length > 0) {
    return await fullPromise;
  }

  return await new Promise<any[]>((resolve) => {
    let settled = false;
    fullPromise
      .then((res) => {
        if (!settled) {
          settled = true;
          resolve(res);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          resolve(cachedChannels);
        }
      });

    setTimeout(() => {
      if (!settled && cachedChannels.length >= 120) {
        settled = true;
        resolve(cachedChannels);
      }
    }, 2600);
  });
}

interface SerializedChannelsCache {
  etag: string;
  rawBuf: Buffer;
  gzipBuf: Buffer;
}
let cachedChannelsFullPayload: SerializedChannelsCache | null = null;
let cachedChannelsCompactPayload: SerializedChannelsCache | null = null;
let cachedChannelsCacheSourceRef: any[] | null = null;

let playlistVersion = 1;
let lastPlaylistUpdatedAt = Date.now();
const playlistEventClients = new Set<express.Response>();

function broadcastPlaylistUpdate(reason = 'refresh') {
  playlistVersion += 1;
  lastPlaylistUpdatedAt = Date.now();
  if (playlistEventClients.size === 0) return;
  const payload = JSON.stringify({
    version: playlistVersion,
    updatedAt: lastPlaylistUpdatedAt,
    count: cachedChannels.length,
    reason
  });
  for (const client of playlistEventClients) {
    try {
      client.write(`event: playlist-updated\ndata: ${payload}\n\n`);
    } catch {
      playlistEventClients.delete(client);
    }
  }
}

function invalidateChannelsResponseCache() {
  cachedChannelsFullPayload = null;
  cachedChannelsCompactPayload = null;
  cachedChannelsCacheSourceRef = null;
}

function normalizeFastLogoUrl(logo?: string): string {
  if (!logo || typeof logo !== 'string') return '';
  return logo
    .trim()
    .replace(/^hhttps:\/\//i, 'https://')
    .replace(/^http:\/\/(jiotv\.catchup\.cdn\.jio\.com|jiotvimages\.cdn\.jio\.com|img\.media\.jio\.com|phoenixcreations\.online)\//i, 'https://$1/');
}

function buildSanitizedChannelsList(channels: any[]): any[] {
  return channels.map(c => {
    const cleanLogo = normalizeFastLogoUrl(c.logo);
    if (c.source === 'sonyliv' || c.category === 'Sony Liv' || c.group === 'Sony Liv' || (c.id && c.id.startsWith('sonyliv-event-'))) {
      const directUrl = String(c.stream_url || c.url || '').trim();
      return { ...c, logo: cleanLogo, stream_url: directUrl, url: directUrl };
    }
    if (c.source === 'fc' || c.category === 'FC' || c.group === 'FC' || (c.id && c.id.startsWith('fc-'))) {
      const proxied = processFancodeUrl(c.stream_url || c.url || '');
      return { ...c, logo: cleanLogo, stream_url: proxied, url: proxied };
    }
    if (c.source === 'biggboss' || c.category === 'BB LIVE' || c.group === 'BB LIVE' || (c.id && c.id.startsWith('biggboss-')) || (c.name && c.name.toLowerCase().includes('bigg boss'))) {
      const proxied = processHotstarUrl(c.stream_url || c.url || '');
      return { ...c, logo: cleanLogo, stream_url: proxied, url: proxied };
    }
    if (c.source === 'hotstar' || c.category === 'Hotstar' || c.category === 'HOTSTAR' || c.group === 'Hotstar' || c.group === 'HOTSTAR' || (c.id && c.id.startsWith('hotstar-'))) {
      const proxied = processHotstarUrl(c.stream_url || c.url || '');
      const userAgent = c.userAgent || DEFAULT_HOTSTAR_UA;
      const referer = c.referer || DEFAULT_HOTSTAR_REF;
      const origin = c.origin || DEFAULT_HOTSTAR_ORIGIN;
      return {
        ...c,
        logo: cleanLogo,
        stream_url: proxied,
        url: proxied,
        category: 'Hotstar',
        group: 'Hotstar',
        source: 'hotstar',
        userAgent,
        referer,
        origin,
        headers: c.headers || {
          "User-Agent": userAgent,
          "Referer": referer,
          "Origin": origin,
          ...(c.cookie ? { "Cookie": c.cookie } : {})
        }
      };
    }
    return cleanLogo !== c.logo ? { ...c, logo: cleanLogo } : c;
  });
}

function compactChannelObject(c: any): any {
  const out: any = {};
  for (const [k, v] of Object.entries(c)) {
    if (v === '' || v === null || v === undefined) continue;
    if (k === 'headers') continue;
    if (k === 'url' && v === c.stream_url) continue;
    if (k === 'keyId' && v === c.key_id) continue;
    if (k === 'matchId' && v === c.match_id) continue;
    if (k === 'group' && v === c.category) continue;
    if ((k === 'licenseUrl' || k === 'license_url') && v === c.licenseKey) continue;
    out[k] = v;
  }
  return out;
}

function getSerializedChannelsPayload(channels: any[], compact: boolean): SerializedChannelsCache {
  if (cachedChannelsCacheSourceRef !== channels) {
    invalidateChannelsResponseCache();
    cachedChannelsCacheSourceRef = channels;
  }
  const existing = compact ? cachedChannelsCompactPayload : cachedChannelsFullPayload;
  if (existing) return existing;

  const sanitized = buildSanitizedChannelsList(channels);
  const payloadData = compact ? sanitized.map(compactChannelObject) : sanitized;
  const rawBuf = Buffer.from(JSON.stringify(payloadData), 'utf8');
  const gzipBuf = zlib.gzipSync(rawBuf, { level: 6 });
  const etag = `W/"ch-${compact ? 'c' : 'f'}-${channels.length}-${lastChannelsFetchTime || Date.now()}"`;
  const entry: SerializedChannelsCache = { etag, rawBuf, gzipBuf };
  if (compact) cachedChannelsCompactPayload = entry;
  else cachedChannelsFullPayload = entry;
  return entry;
}

async function refreshAllChannels(force = false): Promise<any[]> {
  if (inFlightChannelsPromise) return await inFlightChannelsPromise;
  isChannelsFetching = true;

  inFlightChannelsPromise = (async () => {
    const now = Date.now();
    try {
      const fetchJioTask = async () => {
        try {
          const gioChannels = await getOrFetchGioChannels(true);
          const jstrMap = new Map<string, any>();
          for (const ch of gioChannels) {
            const mapKey = String(ch.raw_id || ch.id || '').replace(/^jio-/, '');
            if (mapKey) jstrMap.set(mapKey, ch);
          }
          return { channels: gioChannels, jstrMap };
        } catch (e: any) {
          console.error("Error fetching main Jio channels:", e.message);
          return { channels: [], jstrMap: new Map<string, any>() };
        }
      };

      const fetchJioStbTask = async () => {
        try {
          return await getOrFetchJioStbChannels(true);
        } catch (e: any) {
          console.warn("Error loading Jio STB channels:", e.message);
          return [];
        }
      };

      const fetchZeeTask = async () => await getOrFetchZee5Channels(force);

      const fetchPrimeTask = async () => {
        if (!PRIME_VIDEO_M3U_URL) return [];
        try {
          const sep = PRIME_VIDEO_M3U_URL.includes('?') ? '&' : '?';
          const primeRes = await axios.get(`${PRIME_VIDEO_M3U_URL}${sep}_=${Date.now()}`, { timeout: 6000 });
          const parsed = parsePrimeVideoPayload(primeRes.data);
          if (parsed.length > 0) return parsed;
        } catch (e: any) {
          console.error("Error fetching Prime Video channels on server:", e.message);
        }
        return [];
      };

      const fetchTntTask = async () => {
        if (!TNT_M3U_URL) return DEFAULT_TNT_CHANNELS;
        try {
          const tntRes = await axios.get(TNT_M3U_URL, { timeout: 5000 });
          if (typeof tntRes.data === 'string' && (tntRes.data.includes('#EXTM3U') || tntRes.data.includes('#EXTINF:'))) {
            const rawTnt = parseTntM3U(tntRes.data);
            if (rawTnt && rawTnt.length > 0) return rawTnt;
          }
        } catch (e: any) {
          console.warn("Direct fetch from TNT_M3U_URL on server failed, using default TNT channels:", e.message);
        }
        return DEFAULT_TNT_CHANNELS;
      };

      const fetchSonyTask = async () => {
        try {
          return await getOrFetchSonyChannels(true);
        } catch (e: any) {
          console.warn("Live Sony channels fetch on server failed:", e.message);
        }
        return [];
      };

      const fetchStreamliveTask = async () => {
        if (!STREAMLIVE_M3U_URL) return [];
        try {
          const m3uRes = await axios.get(STREAMLIVE_M3U_URL, { timeout: 6000 });
          if (typeof m3uRes.data === 'string' && (m3uRes.data.includes('#EXTM3U') || m3uRes.data.includes('#EXTINF:'))) {
            return parseM3U(m3uRes.data, 'STREAMLIVE', 'streamlive-');
          }
        } catch (e: any) {
          console.error("Error fetching Streamlive M3U channels on server:", e.message);
        }
        return [];
      };

      const fetchFmTask = async () => {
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
        } catch (e: any) {
          console.error("Error fetching Streamlive FM channels on server:", e.message);
        }
        return [];
      };

      const fetchTamilLocalTask = () => fetchLiveTamilLocalList();

      const fetchWillowTask = async () => {
        if (!WILLOW_MATCH_JSON_URL) return [];
        try {
          const willowRes = await axios.get(WILLOW_MATCH_JSON_URL, { timeout: 6000 });
          const rawMatches = willowRes.data?.Matches || willowRes.data?.matches || (Array.isArray(willowRes.data) ? willowRes.data : []);
          if (Array.isArray(rawMatches) && rawMatches.length > 0) {
            return rawMatches.map((m: any, idx: number) => {
              const rawTitle = String(m.title || m.synopsis || `Willow Match ${idx + 1}`).trim();
              const matchId = String(m.match_id || `match-${idx + 1}`).trim();
              let streamUrl = '';
              if (typeof m.stream_url_alpha === 'string') {
                streamUrl = m.stream_url_alpha.trim();
              } else if (m.stream_url_alpha && typeof m.stream_url_alpha === 'object') {
                streamUrl = m.stream_url_alpha["Amazon Server"] || m.stream_url_alpha["Akamai Server"] || m.stream_url_alpha["Fistly Server"] || m.stream_url_alpha["Cloudfront Server 1"] || m.stream_url_alpha["Cloudfront Server 2"] || Object.values(m.stream_url_alpha).find(v => typeof v === 'string' && (v.startsWith('http://') || v.startsWith('https://'))) as string || '';
              }
              if (!streamUrl) {
                if (typeof m.stream_url_bravo === 'string') {
                  streamUrl = m.stream_url_bravo.trim();
                } else if (m.stream_url_bravo && typeof m.stream_url_bravo === 'object') {
                  streamUrl = m.stream_url_bravo["Amazon Server"] || m.stream_url_bravo["Akamai Server"] || m.stream_url_bravo["Fistly Server"] || m.stream_url_bravo["Cloudfront Server 1"] || m.stream_url_bravo["Cloudfront Server 2"] || Object.values(m.stream_url_bravo).find(v => typeof v === 'string' && (v.startsWith('http://') || v.startsWith('https://'))) as string || '';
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
              return {
                id: `willow-${matchId}`,
                match_id: matchId,
                name: rawTitle,
                stream_url: streamUrl,
                url: streamUrl,
                key_id: validKeyId,
                keyId: validKeyId,
                key: validKey,
                licenseKey: (validKeyId && validKey) ? `${validKeyId}:${validKey}` : '',
                logo: String(m.cover_image || m.image || m.logo || '').trim(),
                category: 'Willow Match',
                group: 'Willow Match',
                event_category: 'Cricket',
                status: String(m.status || (streamUrl ? 'LIVE' : 'UPCOMING')).toUpperCase(),
                startTime: String(m.time || '').trim(),
                source: 'willowmatch'
              };
            }).filter((c: any) => c.name);
          }
        } catch (e: any) {
          console.error("Error fetching Willow Match events on server:", e.message);
        }
        return [];
      };

      const fetchTapmadTask = async () => {
        if (!TAPMAD_JSON_URL) return [];
        try {
          let tapmadRes;
          try {
            tapmadRes = await axios.get(TAPMAD_JSON_URL, { timeout: 6000 });
          } catch (tapErr) {
            if (TAPMAD_JSON_FALLBACK_URL) {
              tapmadRes = await axios.get(TAPMAD_JSON_FALLBACK_URL, { timeout: 6000 });
            } else {
              throw tapErr;
            }
          }
          const rawMatches = tapmadRes.data?.Matches || tapmadRes.data?.matches || (Array.isArray(tapmadRes.data) ? tapmadRes.data : []);
          if (Array.isArray(rawMatches) && rawMatches.length > 0) {
            return rawMatches.map((m: any, idx: number) => {
              const rawTitle = String(m.VideoName || m.title || m.synopsis || `Tapmad Match ${idx + 1}`).trim();
              const matchId = String(m.EntityId || m.id || `tapmad-${idx + 1}`).trim();
              const streamUrl = String(m.stream_url || m.url || '').trim();
              const rawStatus = String(m.Status || m.status || (streamUrl ? 'LIVE' : 'UPCOMING')).trim();
              const statusUpper = rawStatus.toUpperCase();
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
            }).filter((c: any) => c.name);
          }
        } catch (e: any) {
          console.error("Error fetching Tapmad events on server:", e.message);
        }
        return [];
      };

      const fetchFcTask = async () => {
        if (!FANCODE_JSON_URL) return [];
        try {
          const sep = FANCODE_JSON_URL.includes('?') ? '&' : '?';
          const fcRes = await axios.get(`${FANCODE_JSON_URL}${sep}_=${Date.now()}`, {
            timeout: 8000,
            headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }
          });
          const parsedFc = parseFancodeData(fcRes.data);
          if (parsedFc.length > 0) return parsedFc;
        } catch (e: any) {
          console.error("Error fetching FanCode channels on server:", e.message);
        }
        return [];
      };

      const fetchSonyLivTask = async () => {
        if (SONYLIV_JSON_URL) {
          try {
            const sep = SONYLIV_JSON_URL.includes('?') ? '&' : '?';
            const slivJsonRes = await axios.get(`${SONYLIV_JSON_URL}${sep}_=${Date.now()}`, { timeout: 8000 });
            return parseSonyLivJson(slivJsonRes.data);
          } catch (e: any) {
            console.warn("Error fetching Sony Liv JSON on server:", e.message);
          }
        }
        return [];
      };

      const fetchHotstarTask = async () => {
        return [];
      };

      const fetchStarTask = async () => {
        try {
          return await getOrFetchStarChannels(force);
        } catch (e: any) {
          console.error("Error fetching Star channels on server:", e.message);
          return [];
        }
      };

      const isColdBoot = cachedChannels.length === 0;
      const partialBuckets: any[][] = isColdBoot ? Array.from({ length: 15 }, () => []) : [];
      const trackTask = <T>(idx: number, promise: Promise<T>, extract: (val: T) => any[]): Promise<T> => {
        if (!isColdBoot) return promise;
        return promise.then((val) => {
          const items = extract(val);
          if (Array.isArray(items) && items.length > 0) {
            partialBuckets[idx] = items;
            const snapshot = partialBuckets.flat().filter(c => {
              const g = (c.group || '').toLowerCase();
              const cat = (c.category || '').toLowerCase();
              const id = (c.id || '').toLowerCase();
              const src = (c.source || '').toLowerCase();
              return (
                src !== 'biggboss' &&
                !id.startsWith('biggboss') &&
                !g.includes('bigg boss') &&
                !cat.includes('bigg boss') &&
                !g.includes('bb live') &&
                !cat.includes('bb live') &&
                src !== 'hotstar' &&
                !id.startsWith('hotstar-') &&
                g !== 'hotstar' &&
                cat !== 'hotstar'
              );
            });
            if (snapshot.length > cachedChannels.length) {
              cachedChannels = snapshot;
              invalidateChannelsResponseCache();
            }
          }
          return val;
        });
      };

      const [
        jioRes,
        jioStbRes,
        zeeRes,
        primeRes,
        tntRes,
        sonyRes,
        streamliveRes,
        fmRes,
        tamilLocalRes,
        willowRes,
        tapmadRes,
        fcRes,
        slivRes,
        hotstarRes,
        starRes
      ] = await Promise.allSettled([
        trackTask(0, fetchJioTask(), v => v?.channels || []),
        trackTask(1, fetchJioStbTask(), v => Array.isArray(v) ? v : []),
        trackTask(2, fetchZeeTask(), v => Array.isArray(v) ? v : []),
        trackTask(3, fetchPrimeTask(), v => Array.isArray(v) ? v : []),
        trackTask(4, fetchTntTask(), v => Array.isArray(v) ? v : []),
        trackTask(5, fetchSonyTask(), v => Array.isArray(v) ? v : []),
        trackTask(6, fetchStreamliveTask(), v => Array.isArray(v) ? v : []),
        trackTask(7, fetchFmTask(), v => Array.isArray(v) ? v : []),
        trackTask(8, fetchTamilLocalTask(), v => Array.isArray(v) ? v : []),
        trackTask(9, fetchWillowTask(), v => Array.isArray(v) ? v : []),
        trackTask(10, fetchTapmadTask(), v => Array.isArray(v) ? v : []),
        trackTask(11, fetchFcTask(), v => Array.isArray(v) ? v : []),
        trackTask(12, fetchSonyLivTask(), v => Array.isArray(v) ? v : []),
        trackTask(13, fetchHotstarTask(), v => Array.isArray(v) ? v : []),
        trackTask(14, fetchStarTask(), v => Array.isArray(v) ? v : [])
      ]);

      let result: any[] = [];
      let jstrMap: Map<string, any> | undefined;

      if (jioRes.status === 'fulfilled' && jioRes.value) {
        result.push(...jioRes.value.channels);
        jstrMap = jioRes.value.jstrMap;
      }
      if (jioStbRes.status === 'fulfilled' && Array.isArray(jioStbRes.value)) {
        const stbList = jstrMap && jstrMap.size > 0
          ? jioStbRes.value.map(ch => {
              const rawId = ch.raw_id || String(ch.id || '').replace(/^jiostb-/, '');
              const meta = jstrMap!.get(rawId);
              if (!meta) return ch;
              return {
                ...ch,
                logo: ch.logo || meta.logo || meta.logo_url || meta.image || '',
                key_id: ch.key_id || meta.keyId || meta.key_id || '',
                keyId: ch.keyId || meta.keyId || meta.key_id || '',
                key: ch.key || meta.key || meta.key_data || '',
                licenseKey: ch.licenseKey || meta.licenseKey || '',
                sportlink: (Array.isArray(ch.sportlink) && ch.sportlink.length > 0) ? ch.sportlink : (meta.sportlink || [])
              };
            })
          : jioStbRes.value;
        result.push(...stbList);
      }
      if (zeeRes.status === 'fulfilled' && Array.isArray(zeeRes.value)) result.push(...zeeRes.value);
      else result.push(...DEFAULT_ZEE5_CHANNELS);
      if (primeRes.status === 'fulfilled' && Array.isArray(primeRes.value)) result.push(...primeRes.value);
      if (tntRes.status === 'fulfilled' && Array.isArray(tntRes.value)) result.push(...tntRes.value);
      else result.push(...DEFAULT_TNT_CHANNELS);
      if (sonyRes.status === 'fulfilled' && Array.isArray(sonyRes.value)) result.push(...sonyRes.value);
      if (streamliveRes.status === 'fulfilled' && Array.isArray(streamliveRes.value)) result.push(...streamliveRes.value);
      if (fmRes.status === 'fulfilled' && Array.isArray(fmRes.value)) result.push(...fmRes.value);
      if (tamilLocalRes.status === 'fulfilled' && Array.isArray(tamilLocalRes.value)) result.push(...tamilLocalRes.value);
      if (willowRes.status === 'fulfilled' && Array.isArray(willowRes.value)) result.push(...willowRes.value);
      if (tapmadRes.status === 'fulfilled' && Array.isArray(tapmadRes.value)) result.push(...tapmadRes.value);
      if (fcRes.status === 'fulfilled' && Array.isArray(fcRes.value)) result.push(...fcRes.value);
      if (slivRes.status === 'fulfilled' && Array.isArray(slivRes.value)) result.push(...slivRes.value);
      if (hotstarRes.status === 'fulfilled' && Array.isArray(hotstarRes.value)) result.push(...hotstarRes.value);
      if (starRes.status === 'fulfilled' && Array.isArray(starRes.value)) result.push(...starRes.value);

      // Ensure removed BB LIVE and Hotstar channels are excluded
      result = result.filter(c => {
        const g = (c.group || '').toLowerCase();
        const cat = (c.category || '').toLowerCase();
        const id = (c.id || '').toLowerCase();
        const src = (c.source || '').toLowerCase();
        return (
          src !== 'biggboss' &&
          !id.startsWith('biggboss') &&
          !g.includes('bigg boss') &&
          !cat.includes('bigg boss') &&
          !g.includes('bb live') &&
          !cat.includes('bb live') &&
          src !== 'hotstar' &&
          !id.startsWith('hotstar-') &&
          g !== 'hotstar' &&
          cat !== 'hotstar'
        );
      });

      if (result.length > 0) {
        const prevEtag = cachedChannelsCompactPayload?.etag || '';
        cachedChannels = result;
        lastChannelsFetchTime = Date.now();
        invalidateChannelsResponseCache();
        const nextPayload = getSerializedChannelsPayload(cachedChannels, true);
        if (nextPayload.etag !== prevEtag) {
          broadcastPlaylistUpdate('channels');
        }
      }

      return cachedChannels;
    } finally {
      isChannelsFetching = false;
      inFlightChannelsPromise = null;
    }
  })();

  return await inFlightChannelsPromise;
}

function isSafeProxyUrl(urlStr: string): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    // Block loopback, internal domains, cloud metadata, and private IP ranges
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

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // HTTP response compression for JSON/text/playlists (skip binary media chunks so Range & Content-Length stay intact for iOS AVPlayer)
  app.use(compression({
    filter: (req, res) => {
      const p = req.path || '';
      if (
        p.startsWith('/api/live/') ||
        p.startsWith('/api/stream/') ||
        p.startsWith('/api/stream-proxy') ||
        p.startsWith('/api/live-proxy') ||
        p.startsWith('/api/fancode-proxy') ||
        p.startsWith('/api/fc-proxy')
      ) {
        if (p.endsWith('.m3u8')) return compression.filter(req, res);
        return false;
      }
      return compression.filter(req, res);
    }
  }));

  // Security: Disable X-Powered-By header to obscure server technology
  app.disable('x-powered-by');

  // Global Security & CORS Middleware
  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS, PUT, DELETE, PATCH");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    if (req.method === 'OPTIONS') {
      res.sendStatus(200);
    } else {
      next();
    }
  });

  // Health check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Main Channels Endpoints (pre-serialized gzip + ETag fast path)
  app.get("/api/channels", async (req, res) => {
    try {
      const force = req.query.refresh === 'true' || req.query.force === 'true' || req.query.realtime === 'true';
      const compact = req.query.compact === '1' || req.query.compact === 'true';
      if (force) {
        lastChannelsFetchTime = 0;
        invalidateChannelsResponseCache();
      }
      const channels = await getOrFetchChannels(force);
      const cachedPayload = getSerializedChannelsPayload(channels, compact);

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('ETag', cachedPayload.etag);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader(
        'Cache-Control',
        force ? 'no-cache, must-revalidate' : 'public, max-age=15, stale-while-revalidate=60'
      );

      if (req.headers['if-none-match'] === cachedPayload.etag) {
        return res.status(304).end();
      }

      const acceptEnc = String(req.headers['accept-encoding'] || '').toLowerCase();
      if (acceptEnc.includes('gzip')) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', String(cachedPayload.gzipBuf.length));
        return res.end(cachedPayload.gzipBuf);
      }

      res.setHeader('Content-Length', String(cachedPayload.rawBuf.length));
      return res.end(cachedPayload.rawBuf);
    } catch (e: any) {
      res.status(500).json({ error: "Failed to fetch channels", details: e.message });
    }
  });

  app.get("/api/playlist-version", (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      version: playlistVersion,
      updatedAt: lastPlaylistUpdatedAt,
      count: cachedChannels.length
    });
  });

  app.get("/api/playlist-events", (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const initPayload = JSON.stringify({
      version: playlistVersion,
      updatedAt: lastPlaylistUpdatedAt,
      count: cachedChannels.length
    });
    res.write(`event: connected\ndata: ${initPayload}\n\n`);
    playlistEventClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        playlistEventClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      playlistEventClients.delete(res);
    });
  });

  app.get("/api/sf-m3u", async (req, res) => {
    try {
      const force = req.query.refresh === 'true' || req.query.force === 'true';
      const text = await getOrFetchSfM3u(force);
      if (!text) {
        return res.status(503).send('#EXTM3U\n');
      }
      res.setHeader('Content-Type', 'audio/x-mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.send(text);
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/sf-cookies", async (req, res) => {
    try {
      const force = req.query.refresh === 'true' || req.query.force === 'true';
      const map = await getOrFetchSfCookieMap(force);
      if (!map) {
        return res.json({ updatedAt: 0, maxExp: 0, count: 0, wildcardCookie: '', entries: [], byBaseUrl: {} });
      }
      const byBaseUrl: Record<string, { cookie: string; expires: string; rawId: string }> = {};
      const entries: Array<[string, string, string, string, string]> = [];
      for (const [k, v] of map.byBaseUrl.entries()) {
        byBaseUrl[k] = { cookie: v.cookie, expires: v.expires, rawId: v.rawId };
        entries.push([v.url, v.rawId, v.normName, v.cookie, v.licenseKey]);
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.json({
        updatedAt: map.updatedAt,
        maxExp: map.maxExp,
        count: map.count,
        wildcardCookie: map.wildcardCookie || '',
        entries,
        byBaseUrl
      });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  app.get(["/api/jio-cookie", "/api/cookie", "/api/cookies"], async (req, res) => {
    try {
      const force = req.query.refresh === 'true' || req.query.force === 'true' || req.query.realtime === 'true';
      const [cookie, sfMap] = await Promise.all([
        getOrFetchCookie(force),
        getOrFetchSfCookieMap(force).catch(() => null)
      ]);
      const expMatch = cookie ? cookie.match(/exp=(\d+)/) : null;
      res.json({
        cookie,
        expires: expMatch ? expMatch[1] : null,
        expired: isCookieExpired(cookie, 0),
        sfCookieCount: sfMap?.count || 0,
        sfMaxExp: sfMap?.maxExp || 0,
        sfUpdatedAt: sfMap?.updatedAt ? new Date(sfMap.updatedAt).toISOString() : null,
        refreshedAt: new Date().toISOString(),
        realtime: true
      });
    } catch (e: any) {
      res.json({ cookie: "", error: e.message });
    }
  });

  app.get("/api/tamil-local", async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true' || req.query.force === 'true';
      if (!forceRefresh && cachedChannels.length > 0) {
        const warm = cachedChannels.filter((c: any) =>
          c.category === 'Tamil Local' ||
          c.group === 'Tamil Local' ||
          c.group === 'Tamil Local Channel' ||
          c.source === 'tamil-local' ||
          String(c.id || '').startsWith('tamil-local-') ||
          String(c.id || '').startsWith('jayamott-') ||
          String(c.id || '').startsWith('akashgo-')
        );
        if (warm.length > 0) {
          return res.json({ channels: warm });
        }
      }
      const channels = await fetchLiveTamilLocalList();
      return res.json({ channels });
    } catch (e: any) {
      return res.status(500).json({ error: e.message, channels: [] });
    }
  });

  app.get("/api/tamil-local-gitlab-m3u", async (req, res) => {
    try {
      if (TAMIL_LOCAL_GITLAB_M3U_URL) {
        const glRes = await axios.get(TAMIL_LOCAL_GITLAB_M3U_URL, { timeout: 10000 });
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.send(glRes.data);
      }
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.send("");
    } catch (e: any) {
      res.status(500).send("Error fetching tamil-local gitlab m3u: " + e.message);
    }
  });

  app.get("/api/jiostb", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const forceRefresh = req.query.force === 'true' || req.query.refresh === 'true';
      const channels = await getOrFetchJioStbChannels(forceRefresh);
      res.json(channels);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/gio", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      const forceRefresh = req.query.force !== 'false' && req.query.refresh !== 'false';
      const channels = await getOrFetchGioChannels(forceRefresh);
      res.json({ channels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/iptv", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const forceRefresh = req.query.force === 'true' || req.query.refresh === 'true';
      const channels = await getOrFetchIptvChannels(forceRefresh);
      res.json({ channels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/srilanka", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const forceRefresh = req.query.force === 'true' || req.query.refresh === 'true';
      const channels = await getOrFetchSriLankaChannels(forceRefresh);
      res.json({ channels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/nelen", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const forceRefresh = req.query.force === 'true' || req.query.refresh === 'true';
      const channels = await getOrFetchNelenChannels(forceRefresh);
      res.json({ channels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/kids-cartoons", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const forceRefresh = req.query.force === 'true' || req.query.refresh === 'true';
      const channels = await getOrFetchKidsCartoonsChannels(forceRefresh);
      res.json({ channels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/sports-events", async (req, res) => {
    try {
      const forceRefresh = req.query.force === 'true' || req.query.refresh === 'true';
      const payload = await getOrFetchSportsEvents(forceRefresh);
      if (cachedSportsSerialized && !forceRefresh) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('ETag', cachedSportsSerialized.etag);
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
        if (req.headers['if-none-match'] === cachedSportsSerialized.etag) {
          return res.status(304).end();
        }
        const acceptEnc = String(req.headers['accept-encoding'] || '').toLowerCase();
        if (acceptEnc.includes('gzip')) {
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Content-Length', String(cachedSportsSerialized.gzipBuf.length));
          return res.end(cachedSportsSerialized.gzipBuf);
        }
        res.setHeader('Content-Length', String(cachedSportsSerialized.rawBuf.length));
        return res.end(cachedSportsSerialized.rawBuf);
      }
      res.setHeader('Cache-Control', forceRefresh ? 'no-store, no-cache, must-revalidate' : 'public, max-age=15, stale-while-revalidate=60');
      res.json(payload);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/sports-events/resolve", async (req, res) => {
    try {
      const rawCode = String(req.query.id || req.query.event || '').trim().toLowerCase();
      if (!rawCode) return res.status(400).json({ error: "Missing event code" });
      await getOrFetchSportsEvents(false);
      let hit = sportsShortEventMap.get(rawCode);
      if (!hit && /^[0-9a-f]{8}$/i.test(rawCode)) {
        hit = sportsShortEventMap.get(`se-${rawCode}`);
      }
      if (!hit) {
        await getOrFetchSportsEvents(true);
        hit = sportsShortEventMap.get(rawCode) || (/^[0-9a-f]{8}$/i.test(rawCode) ? sportsShortEventMap.get(`se-${rawCode}`) : undefined);
      }
      if (!hit) return res.status(404).json({ error: "Sports event not found" });
      res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=60');
      return res.json(hit);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(["/e/:code", "/event/:code", "/play/event/:code"], (req, res) => {
    const rawCode = String(req.params.code || '').trim();
    const normalized = /^[0-9a-f]{8}$/i.test(rawCode) ? `se-${rawCode.toLowerCase()}` : rawCode;
    return res.redirect(302, `/play?event=${encodeURIComponent(normalized)}`);
  });

  // Dedicated direct stream endpoint for local video players (VLC, MX Player, PotPlayer, MPV)
  app.get(["/api/play/:id.m3u8", "/api/play/:id", "/api/play", "/play.m3u8", "/api/biggboss/play/:id.m3u8", "/api/biggboss/play/:id"], async (req, res, next) => {
    // If request is from browser requesting HTML (e.g. /play?id=...), pass to SPA handler
    if ((req.path === '/play' || req.path === '/api/play') && req.accepts('html') && !req.query.format && !req.path.endsWith('.m3u8')) {
      return next();
    }
    try {
      let rawParam = (req.params.id || (req.query.id as string) || (req.query.matchId as string) || '').replace(/\.m3u8$/i, '').trim();
      let decryptedTargetUrl = '';
      let decryptedCookie = '';

      if (rawParam) {
        try {
          const dec = xorDecrypt(rawParam, STREAM_OBFUSCATION_KEY);
          if (dec) {
            if (dec.toLowerCase().startsWith('tnt:') || dec.toLowerCase().startsWith('tnt-') || /^tnt[1-4]$/i.test(dec)) {
              const num = dec.replace(/^tnt[:\-_ ]?/i, '') || '1';
              rawParam = `tnt-${num}`;
            } else {
              const parsed = JSON.parse(dec);
              if (parsed && parsed.u) {
                decryptedTargetUrl = parsed.u;
                decryptedCookie = parsed.c || '';
                if (parsed.id) rawParam = parsed.id;
              }
            }
          }
        } catch {}
      }

      if (decryptedTargetUrl) {
        return res.redirect(307, decryptedTargetUrl);
      }

      // Check if it's a TNT Sports channel
      const lowerRaw = rawParam.toLowerCase();
      if (lowerRaw.startsWith('tnt-') || lowerRaw.startsWith('tnt:') || /^tnt[1-4]$/.test(lowerRaw)) {
        const num = lowerRaw.replace(/^tnt[:\-_ ]?/i, '') || '1';
        const tntCh = DEFAULT_TNT_CHANNELS.find((c: any) => c.id === `tnt-${num}`) || DEFAULT_TNT_CHANNELS[0];
        if (tntCh && tntCh.stream_url) {
          return res.redirect(307, tntCh.stream_url);
        }
      }

      const hsChannels = await getOrFetchHotstarChannels();
      const channels = (hsChannels && hsChannels.length > 0) ? hsChannels : DEFAULT_HOTSTAR_CHANNELS;

      const channel = channels.find((c: any) => {
        const cId = (c.id || '').toLowerCase().replace(/\.m3u8$/i, '');
        const cLang = (c.language || '').toLowerCase();
        const cName = (c.name || '').toLowerCase();
        return cId === rawParam.toLowerCase() || 
               cId === `hotstar-${rawParam.toLowerCase()}` ||
               cId === `biggboss-${rawParam.toLowerCase()}` || 
               cLang === rawParam.toLowerCase() || 
               cName.includes(rawParam.toLowerCase());
      });

      if (!channel) {
        return res.status(404).send("Channel not found");
      }

      let rawTargetUrl = (req.query.url as string) || channel.stream_url || channel.url;
      const targetUrl = extractCleanUnderlyingUrl(rawTargetUrl);
      
      // Direct Indian CDN Handoff: External media players (VLC, MX Player, TiVimate)
      // redirect straight to the upstream Akamai CDN stream URL to prevent Cloud Run 403 Forbidden errors.
      const isFc = targetUrl.includes('fancode.com') || targetUrl.includes('flive');
      if (isFc) {
        return res.redirect(307, targetUrl);
      }
      const queryCookie = (req.query.hdntl ? `hdntl=${req.query.hdntl}` : '') ||
                          (req.query.cookie as string) ||
                          (req.query.hdnea ? `hdnea=${req.query.hdnea}` : '') ||
                          '';
      const effectiveCookie = getEffectiveHotstarCookie(queryCookie || channel.cookie);
      const headers = {
        'User-Agent': (req.query.ua as string) || channel.userAgent || DEFAULT_HOTSTAR_UA,
        'Referer': (req.query.ref as string) || channel.referer || DEFAULT_HOTSTAR_REF,
        'Origin': (req.query.origin as string) || channel.origin || DEFAULT_HOTSTAR_ORIGIN,
        'Cookie': effectiveCookie,
        'Accept': '*/*'
      };

      const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
      const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
      const originUrl = `${proto}://${host}`;
      const domainParam = (req.query.domain as string || '').replace(/\/+$/, '');
      const prefix = domainParam ? domainParam : (req.query.absolute === 'true' ? originUrl : '');

      let response: any;
      try {
        response = await axios.get(targetUrl, {
          headers,
          timeout: 12000,
          responseType: 'text',
          httpsAgent: hotstarHttpsAgent
        });
      } catch (fetchErr: any) {
        // If 403, attempt forced refresh of Hotstar channels & cookie once
        if (fetchErr.response?.status === 403) {
          await getOrFetchHotstarChannels(true);
          const freshCookie = getEffectiveHotstarCookie();
          const retryHeaders = {
            ...headers,
            Cookie: freshCookie
          };
          response = await axios.get(targetUrl, {
            headers: retryHeaders,
            timeout: 12000,
            responseType: 'text',
            httpsAgent: hotstarHttpsAgent
          });
        } else {
          throw fetchErr;
        }
      }

      if (!response || !response.data) {
        return res.status(502).send("Failed to retrieve upstream Bigg Boss stream");
      }

      // Rewrite playlist segments into masked URLs targeting /api/live/chunk.bin so players load them seamlessly with our backend agent
      const lines = String(response.data).split(/\r?\n/);
      const rewritten = lines.map(line => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith('#')) {
          if (trimmed.includes('URI="')) {
            return line.replace(/URI="([^"]+)"/g, (_match, p1) => {
              let fullUrl = p1;
              try {
                fullUrl = new URL(p1, targetUrl).toString();
              } catch {}
              const proxied = `${prefix}${createMaskedStreamUrl(fullUrl, effectiveCookie, headers['Referer'], headers['User-Agent'], headers['Origin'])}`;
              return `URI="${proxied}"`;
            });
          }
          return line;
        }
        let fullUrl = trimmed;
        try {
          fullUrl = new URL(trimmed, targetUrl).toString();
        } catch {}
        return `${prefix}${createMaskedStreamUrl(fullUrl, effectiveCookie, headers['Referer'], headers['User-Agent'], headers['Origin'])}`;
      }).join('\n');

      res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Headers", "*");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      return res.send(rewritten);
    } catch (err: any) {
      res.status(500).send("Error streaming Bigg Boss channel: " + err.message);
    }
  });

  // Dedicated short TNT channel playback route: /tnt/:num, /api/tnt/:num, /play/tnt/:num
  app.get(["/api/tnt/:num.mpd", "/api/tnt/:num.m3u8", "/api/tnt/:num", "/tnt/:num", "/play/tnt/:num"], async (req, res) => {
    const isBrowserHtml = req.accepts('html') && !req.query.format && !req.path.endsWith('.mpd') && !req.path.endsWith('.m3u8');
    const num = (req.params.num || '1').replace(/\D/g, '') || '1';
    if (isBrowserHtml) {
      return res.redirect(302, `/play?tnt=${num}`);
    }
    const tntCh = DEFAULT_TNT_CHANNELS.find((c: any) => c.id === `tnt-${num}`) || DEFAULT_TNT_CHANNELS[0];
    if (tntCh && tntCh.stream_url) {
      return res.redirect(307, tntCh.stream_url);
    }
    res.status(404).send("TNT Sports Channel not found");
  });

  let cachedSonyLivPayload: any[] = [];
  let lastSonyLivPayloadTs = 0;
  let inFlightSonyLivPayloadPromise: Promise<any[]> | null = null;

  const getOrFetchSonyLivEvents = async (forceRefresh = false): Promise<any[]> => {
    const now = Date.now();
    if (!forceRefresh && cachedSonyLivPayload.length > 0 && now - lastSonyLivPayloadTs < 45 * 1000) {
      return cachedSonyLivPayload;
    }
    if (!forceRefresh && cachedSonyLivPayload.length > 0 && now - lastSonyLivPayloadTs < 3 * 60 * 1000) {
      if (!inFlightSonyLivPayloadPromise) getOrFetchSonyLivEvents(true).catch(() => {});
      return cachedSonyLivPayload;
    }
    if (inFlightSonyLivPayloadPromise) return await inFlightSonyLivPayloadPromise;
    inFlightSonyLivPayloadPromise = (async () => {
      try {
        if (SONYLIV_JSON_URL) {
          const sep = SONYLIV_JSON_URL.includes('?') ? '&' : '?';
          const slivJsonRes = await axios.get(`${SONYLIV_JSON_URL}${sep}_=${Date.now()}`, { timeout: 10000 });
          const parsedJson = parseSonyLivJson(slivJsonRes.data);
          cachedSonyLivPayload = parsedJson;
          lastSonyLivPayloadTs = Date.now();
          return parsedJson;
        }
      } catch (jsonErr: any) {
        console.warn("Error fetching SONYLIV_JSON_URL in /api/sonyliv:", jsonErr.message);
      } finally {
        inFlightSonyLivPayloadPromise = null;
      }
      return cachedSonyLivPayload;
    })();
    return await inFlightSonyLivPayloadPromise;
  };

  app.get(["/api/sonyliv", "/api/sonyliv-events", "/api/sonyliv-m3u", "/api/sliv"], async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === 'true' || req.query.force === 'true';
      res.setHeader('Cache-Control', forceRefresh ? 'no-cache' : 'public, max-age=20, stale-while-revalidate=60');
      const parsedJson = await getOrFetchSonyLivEvents(forceRefresh);
      return res.json({ channels: parsedJson, matches: parsedJson });
    } catch (e: any) {
      console.warn("Error in /api/sonyliv-events:", e.message);
      res.json({ channels: [], matches: [] });
    }
  });

  app.get("/api/zee5", async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const forceRefresh = req.query.force === 'true' || req.query.refresh === 'true';
      const zeeChannels = await getOrFetchZee5Channels(forceRefresh);
      res.json({ channels: zeeChannels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(["/api/prime", "/api/primevideo", "/api/prime-video"], async (req, res) => {
    try {
      let primeChannels: any[] = [];
      if (PRIME_VIDEO_M3U_URL) {
        try {
          const sep = PRIME_VIDEO_M3U_URL.includes('?') ? '&' : '?';
          const primeRes = await axios.get(`${PRIME_VIDEO_M3U_URL}${sep}_=${Date.now()}`, { timeout: 12000 });
          primeChannels = parsePrimeVideoPayload(primeRes.data);
        } catch (err: any) {
          console.error("Error in /api/prime fetching feed:", err.message);
        }
      }
      res.json({ channels: primeChannels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(["/api/tnt", "/api/tnt-sports", "/api/tntsports"], async (req, res) => {
    try {
      let tntChannels = DEFAULT_TNT_CHANNELS;
      if (TNT_M3U_URL) {
        try {
          const tntRes = await axios.get(TNT_M3U_URL, { timeout: 8000 });
          if (typeof tntRes.data === 'string' && (tntRes.data.includes('#EXTM3U') || tntRes.data.includes('#EXTINF:'))) {
            const parsed = parseTntM3U(tntRes.data);
            if (parsed && parsed.length > 0) {
              tntChannels = parsed;
            }
          }
        } catch (err: any) {
          console.warn("Error in /api/tnt fetching M3U:", err.message);
        }
      }
      res.json({ channels: tntChannels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(["/api/willow-match", "/api/willow-match-events", "/api/willow-events"], async (req, res) => {
    try {
      let willowMatches: any[] = [];
      if (WILLOW_MATCH_JSON_URL) {
        try {
          const willowRes = await axios.get(WILLOW_MATCH_JSON_URL, { timeout: 12000 });
          const rawMatches = willowRes.data?.Matches || willowRes.data?.matches || (Array.isArray(willowRes.data) ? willowRes.data : []);
          if (Array.isArray(rawMatches) && rawMatches.length > 0) {
            willowMatches = rawMatches.map((m: any, idx: number) => {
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
        } catch (err: any) {
          console.error("Error in /api/willow-match fetching JSON:", err.message);
        }
      }
      res.json({ channels: willowMatches });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(["/api/tapmad", "/api/tapmad-matches", "/api/tapmad-events"], async (req, res) => {
    try {
      let tapmadMatches: any[] = [];
      if (TAPMAD_JSON_URL) {
        try {
          let tapmadRes;
          try {
            tapmadRes = await axios.get(TAPMAD_JSON_URL, { timeout: 12000 });
          } catch (tErr) {
            if (TAPMAD_JSON_FALLBACK_URL) {
              tapmadRes = await axios.get(TAPMAD_JSON_FALLBACK_URL, { timeout: 12000 });
            } else {
              throw tErr;
            }
          }
          const rawMatches = tapmadRes.data?.Matches || tapmadRes.data?.matches || (Array.isArray(tapmadRes.data) ? tapmadRes.data : []);
          if (Array.isArray(rawMatches) && rawMatches.length > 0) {
            tapmadMatches = rawMatches.map((m: any, idx: number) => {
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
        } catch (err: any) {
          console.error("Error in /api/tapmad fetching JSON:", err.message);
        }
      }
      res.json({ channels: tapmadMatches });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(["/api/star", "/api/star-channels"], async (req, res) => {
    try {
      const forceStar = req.query.refresh === 'true' || req.query.force === 'true';
      res.setHeader(
        "Cache-Control",
        forceStar ? "no-cache, no-store, must-revalidate" : "public, max-age=30, stale-while-revalidate=60"
      );
      const starChannels = await getOrFetchStarChannels(forceStar);
      res.json({ channels: starChannels });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(["/api/hotstar", "/api/hotstar-channels"], (_req, res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "*");
    return res.json({ channels: [] });
  });

  app.get("/api/hotstar-license", async (req, res) => {
    try {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "*");
      const licUrl = (req.query.url as string) || (req.query.id ? `https://premiumplugx.top/tivjh/playlist.php?route=license&id=${req.query.id}` : "");
      if (!licUrl) {
        return res.status(400).json({ error: "Missing license URL or channel id" });
      }
      const pair = await fetchHotstarLicenseKey(licUrl);
      if (pair) {
        return res.json({
          status: "ok",
          keyId: pair.keyId,
          key: pair.key,
          licenseKey: `${pair.keyId}:${pair.key}`,
          clearKeys: pair.clearKeys || { [pair.keyId]: pair.key }
        });
      }
      return res.status(502).json({ error: "Failed to resolve license key" });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/resolve-sflex", async (req, res) => {
    try {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "*");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const rawUrl = String(req.query.url || '').trim();
      if (!rawUrl || !isSafeProxyUrl(rawUrl) || !/sflex\.(?:fun|live)/i.test(rawUrl)) {
        return res.status(400).json({ error: "Invalid sflex URL" });
      }
      const fetchUrl = rawUrl.replace(/^http:\/\/sflex\.(fun|live)\//i, 'https://sflex.$1/');
      const isSflexLive = /sflex\.live/i.test(fetchUrl);
      const upstream = await axios.get(fetchUrl, {
        headers: {
          "User-Agent": isSflexLive ? "VLC/3.0.18 LibVLC/3.0.18" : "okhttp/4.12.0",
          "Accept": "*/*"
        },
        maxRedirects: 0,
        timeout: 6000,
        validateStatus: (s) => s >= 200 && s < 400
      });
      const locHeader = upstream.headers?.location ? String(upstream.headers.location).trim() : '';
      if (!locHeader) {
        return res.status(502).json({ error: "No redirect location returned" });
      }
      const resolvedLocation = new URL(locHeader, fetchUrl).toString();
      const cleanToken = extractTokenParam(resolvedLocation);
      const cleanBase = resolvedLocation.split('?')[0];
      const cleanUrl = cleanToken ? `${cleanBase}?${cleanToken}` : resolvedLocation;
      return res.json({
        status: "ok",
        url: cleanUrl,
        stream_url: cleanBase,
        cookie: cleanToken
      });
    } catch (e: any) {
      return res.status(502).json({ error: e.message || "Failed to resolve sflex stream" });
    }
  });

  app.get(["/api/fc-master", "/api/fancode-master", "/api/fc-master.m3u8"], (req, res) => {
    try {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "*");
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");

      const rawUrl = (req.query.url as string || '').trim();
      if (!rawUrl) {
        return res.status(400).send("Missing url parameter");
      }

      const getVariant = (resName: string) => {
        const variantUrl = rawUrl
          .replace(/(1080p|720p|540p|480p|360p|240p)\.m3u8/g, `${resName}.m3u8`)
          .replace(/(1080p|720p|540p|480p|360p|240p)%2Em3u8/gi, `${resName}%2Em3u8`);
        return `/api/fancode-proxy?url=${encodeURIComponent(variantUrl)}`;
      };

      const masterM3u8 = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-INDEPENDENT-SEGMENTS
#EXT-X-STREAM-INF:BANDWIDTH=3322120,AVERAGE-BANDWIDTH=3322120,RESOLUTION=1920x1080,FRAME-RATE=25.000,NAME="1080p Full HD"
${getVariant('1080p')}
#EXT-X-STREAM-INF:BANDWIDTH=1789512,AVERAGE-BANDWIDTH=1789512,RESOLUTION=1280x720,FRAME-RATE=25.000,NAME="720p HD"
${getVariant('720p')}
#EXT-X-STREAM-INF:BANDWIDTH=1278664,AVERAGE-BANDWIDTH=1278664,RESOLUTION=960x540,FRAME-RATE=25.000,NAME="540p"
${getVariant('540p')}
#EXT-X-STREAM-INF:BANDWIDTH=1023224,AVERAGE-BANDWIDTH=1023224,RESOLUTION=854x480,FRAME-RATE=25.000,NAME="480p SD"
${getVariant('480p')}
#EXT-X-STREAM-INF:BANDWIDTH=702376,AVERAGE-BANDWIDTH=702376,RESOLUTION=640x360,FRAME-RATE=25.000,NAME="360p"
${getVariant('360p')}
#EXT-X-STREAM-INF:BANDWIDTH=446936,AVERAGE-BANDWIDTH=446936,RESOLUTION=426x240,FRAME-RATE=25.000,NAME="240p"
${getVariant('240p')}
`;

      return res.send(masterM3u8);
    } catch (err: any) {
      return res.status(500).send(err.message);
    }
  });

  app.get(["/api/fancode", "/api/fc", "/api/fancode-m3u"], async (req, res) => {
    try {
      let fcChannels: any[] = [];
      if (FANCODE_JSON_URL) {
        try {
          const sep = FANCODE_JSON_URL.includes('?') ? '&' : '?';
          const fcRes = await axios.get(`${FANCODE_JSON_URL}${sep}_=${Date.now()}`, {
            timeout: 10000,
            headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }
          });
          const parsed = parseFancodeData(fcRes.data);
          if (parsed.length > 0) {
            fcChannels = parsed;
          }
        } catch (err: any) {
          console.warn("Error in /api/fancode fetching primary JSON:", err.message);
        }
      }
      const sanitized = fcChannels.map((c: any) => {
        const proxied = processFancodeUrl(c.stream_url || c.url || '');
        return {
          ...c,
          stream_url: proxied,
          url: proxied
        };
      });
      res.json({ channels: sanitized });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get(["/api/sony", "/api/sonyliv-channels"], async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      const forceRefresh = req.query.force !== 'false';
      const channels = await getOrFetchSonyChannels(forceRefresh);
      res.json({ channels });
    } catch (_e: any) {
      res.json({ channels: [] });
    }
  });

  // Dedicated OTT Movies endpoint
  app.get(["/api/ott", "/api/movies", "/api/tamil-movies"], async (req, res) => {
    try {
      const ottList = await getOrFetchOttChannels();
      res.json({ channels: ottList, count: ottList.length });
    } catch (e: any) {
      res.status(500).json({ error: e.message, channels: [] });
    }
  });

  app.all("/api/ott-logos", async (req, res) => {
    let titles: string[] = [];
    if (req.method === 'POST' && Array.isArray(req.body?.titles)) {
      titles = req.body.titles.map((t: unknown) => String(t || '').trim()).filter(Boolean);
    } else if (typeof req.query.titles === 'string') {
      const raw = req.query.titles;
      if (raw.startsWith('[')) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) titles = parsed.map((t: unknown) => String(t || '').trim()).filter(Boolean);
        } catch {}
      }
      if (titles.length === 0) {
        titles = raw.split('||').map(t => t.trim()).filter(Boolean);
      }
    }
    try {
      const logos = await resolveOttMoviePostersBatchServer(titles, 24, 5000);
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.json({ logos });
    } catch {
      res.json({ logos: {} });
    }
  });

  // Clean un-obfuscated Sony Liv CORS proxy (uses original dai_url directly without chunk.m3u8?d= tokens)
  const rewriteSonyLivPlainPlaylist = (content: string, baseUrlStr: string): string => {
    if (!content || typeof content !== 'string') return content;
    const resolveToSlivProxy = (ref: string) => {
      try {
        const resolved = new URL(ref, baseUrlStr).toString();
        return `/api/sliv-stream?url=${encodeURIComponent(resolved)}`;
      } catch {
        return ref;
      }
    };
    return content
      .split(/\r?\n/)
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return line;
        if (trimmed.startsWith('#')) {
          if (trimmed.includes('URI="')) {
            return line.replace(/URI="([^"]+)"/g, (_m, p1) => `URI="${resolveToSlivProxy(p1)}"`);
          }
          return line;
        }
        return resolveToSlivProxy(trimmed);
      })
      .join('\n');
  };

  app.all(["/api/sliv-stream", "/api/sliv-stream/*"], async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS, POST");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Access-Control-Expose-Headers", "*");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    if (req.method === 'OPTIONS') {
      return res.status(200).end();
    }

    let targetUrl = String(req.query.url || req.query.u || req.query.src || '').trim();
    if (!targetUrl) {
      return res.status(400).send("Missing url parameter");
    }
    try {
      if (targetUrl.startsWith('http%3A') || targetUrl.startsWith('https%3A')) {
        targetUrl = decodeURIComponent(targetUrl);
      }
    } catch {}
    if (!isSafeProxyUrl(targetUrl)) {
      return res.status(403).send("Forbidden: Invalid target URL");
    }

    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': '*/*',
      'Referer': 'https://www.sonyliv.com/',
      'Origin': 'https://www.sonyliv.com'
    };

    const lowerPath = (() => {
      try { return new URL(targetUrl).pathname.toLowerCase(); } catch { return targetUrl.toLowerCase().split('?')[0]; }
    })();
    const isMediaSegment = /\.(ts|m4s|m4a|m4v|cmfv|cmfa|mp4|aac|mp3|webm|ogg|vtt|key)(\b|$)/i.test(lowerPath);
    const isM3u8 = !isMediaSegment && (lowerPath.includes('.m3u8') || lowerPath.endsWith('.m3u') || targetUrl.toLowerCase().includes('.m3u8'));

    if (!isM3u8 && req.headers.range) {
      headers['Range'] = String(req.headers.range);
    }

    try {
      if (isM3u8) {
        const response = await axios.get(targetUrl, {
          headers,
          timeout: 7000,
          validateStatus: () => true,
          responseType: 'arraybuffer',
          httpAgent: streamHttpAgent,
          httpsAgent: streamHttpsAgent
        });
        const rawBuf = response?.data ? (Buffer.isBuffer(response.data) ? response.data : Buffer.from(response.data)) : Buffer.alloc(0);
        const headText = rawBuf.subarray(0, 128).toString('utf8').trimStart();
        const isPlaylist = headText.includes('#EXTM3U') || headText.includes('#EXTINF:');
        res.status(response?.status || 200);
        if (isPlaylist) {
          res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
          const resolvedBase = response?.request?.res?.responseUrl || targetUrl;
          return res.send(rewriteSonyLivPlainPlaylist(rawBuf.toString('utf8'), resolvedBase));
        }
        res.setHeader("Content-Type", String(response?.headers?.['content-type'] || "video/mp2t"));
        return res.send(rawBuf);
      }

      const response = await axios({
        method: req.method as any,
        url: targetUrl,
        headers,
        responseType: 'stream',
        validateStatus: () => true,
        timeout: 25000,
        httpAgent: streamHttpAgent,
        httpsAgent: streamHttpsAgent
      });
      res.status(response.status || 200);
      const upstreamCt = String(response.headers?.['content-type'] || '');
      res.setHeader("Content-Type", upstreamCt || (lowerPath.endsWith('.m4s') ? 'video/iso.segment' : 'video/mp2t'));
      if (response.headers?.['content-length']) res.setHeader('Content-Length', String(response.headers['content-length']));
      if (response.headers?.['content-range']) res.setHeader('Content-Range', String(response.headers['content-range']));
      if (response.headers?.['accept-ranges']) res.setHeader('Accept-Ranges', String(response.headers['accept-ranges']));
      response.data.pipe(res);
      return;
    } catch (err: any) {
      return res.status(502).send(`Sony Liv proxy error: ${err?.message || 'Upstream failed'}`);
    }
  });

  // Fast stream format probe with 90s bounded cache (peeks headers + first 256 bytes for extensionless/redirecting IPTV URLs)
  const streamProbeCache = new Map<string, { ts: number; payload: any }>();
  const STREAM_PROBE_CACHE_TTL_MS = 90 * 1000;

  app.get("/api/stream-probe", async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=60");
    let targetUrl = String(req.query.url || req.query.src || req.query.u || '').trim();
    const token = String(req.query.d || req.query.token || '').trim();
    let cookie = String(req.query.cookie || '');
    let referer = String(req.query.ref || req.query.referer || '');
    let userAgent = String(req.query.ua || req.query.userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36');
    let origin = String(req.query.origin || '');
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
      return res.status(400).json({ ok: false, type: 'unknown', error: 'Invalid URL' });
    }
    const cacheKey = `${targetUrl}|${cookie}|${referer}|${origin}`;
    const cachedEntry = streamProbeCache.get(cacheKey);
    if (cachedEntry && Date.now() - cachedEntry.ts < STREAM_PROBE_CACHE_TTL_MS) {
      return res.json({ ...cachedEntry.payload, cached: true });
    }
    const headers: Record<string, string> = { 'User-Agent': userAgent, 'Accept': '*/*' };
    if (cookie) headers['Cookie'] = cookie;
    if (referer) headers['Referer'] = referer;
    if (origin) headers['Origin'] = origin;
    const isHotstarReq = targetUrl.includes('hotstar.com') || targetUrl.includes('hotstarext.com');
    const activeHttpsAgent = isHotstarReq ? hotstarHttpsAgent : streamHttpsAgent;
    try {
      let r = await axios.get(targetUrl, {
        headers,
        timeout: 2800,
        maxRedirects: 5,
        responseType: 'stream',
        validateStatus: () => true,
        httpAgent: streamHttpAgent,
        httpsAgent: activeHttpsAgent
      });
      if (!isHotstarReq && (r.status === 403 || r.status === 406) && userAgent.startsWith('Mozilla/')) {
        try { r.data?.destroy?.(); } catch {}
        r = await axios.get(targetUrl, {
          headers: { ...headers, 'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20' },
          timeout: 2800,
          maxRedirects: 5,
          responseType: 'stream',
          validateStatus: () => true,
          httpAgent: streamHttpAgent,
          httpsAgent: activeHttpsAgent
        });
      }
      const finalUrl = r?.request?.res?.responseUrl || targetUrl;
      const ct = String(r?.headers?.['content-type'] || '').toLowerCase();
      const chunks: Buffer[] = [];
      let total = 0;
      await new Promise<void>((resolve) => {
        const t = setTimeout(() => { try { r.data?.destroy?.(); } catch {} resolve(); }, 900);
        r.data?.on('data', (c: Buffer) => {
          chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
          total += c.length;
          if (total >= 256) { clearTimeout(t); try { r.data?.destroy?.(); } catch {} resolve(); }
        });
        r.data?.on('end', () => { clearTimeout(t); resolve(); });
        r.data?.on('error', () => { clearTimeout(t); resolve(); });
      });
      const buf = Buffer.concat(chunks);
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
      const payload = { ok: r.status >= 200 && r.status < 400, status: r.status, type, finalUrl, contentType: ct };
      if (payload.ok && type !== 'unknown') {
        if (streamProbeCache.size >= 500) {
          const oldestKey = streamProbeCache.keys().next().value;
          if (oldestKey) streamProbeCache.delete(oldestKey);
        }
        streamProbeCache.set(cacheKey, { ts: Date.now(), payload });
      }
      return res.json(payload);
    } catch (err: any) {
      return res.json({ ok: false, status: 0, type: 'unknown', finalUrl: targetUrl, error: err?.message || 'Probe failed' });
    }
  });

  // Dedicated Obfuscated Media Gateway (Cloaked binary endpoint to evade browser stream sniffers & extensions)
  app.all([
    "/api/live/chunk.bin", 
    "/api/live/chunk.ts",
    "/api/live/chunk.m3u8",
    "/api/live/buffer.bin", 
    "/api/live/stream.bin",
    "/api/live/seg.bin",
    "/api/live/seg.ts",
    "/api/stream/chunk.bin",
    "/api/stream/chunk.ts",
    "/api/stream/chunk.m3u8",
    "/api/stream-proxy",
    "/api/stream-proxy/*",
    "/api/live-proxy",
    "/api/live-proxy/*"
  ], async (req, res) => {
    // Handle CORS preflight
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS, POST");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    if (req.method === 'OPTIONS') {
      return res.status(200).end();
    }

    let token = (req.query.d || req.query.token || req.query.data) as string;
    let targetUrl = '';
    let cookie = '';
    let referer = '';
    let userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
    let origin = '';

    if (token) {
      const decrypted = xorDecrypt(token, STREAM_OBFUSCATION_KEY);
      try {
        const payload = JSON.parse(decrypted);
        if (payload && payload.u) {
          targetUrl = payload.u;
          cookie = payload.c || '';
          referer = payload.r || '';
          userAgent = payload.a || userAgent;
          origin = payload.o || '';

          // Validate token freshness (allow generous grace window)
          if (payload.exp && typeof payload.exp === 'number' && Date.now() > payload.exp + 3600000) {
            return res.status(403).send("Forbidden: Stream session token has expired");
          }
        }
      } catch (err) {
        console.warn("Failed to parse stream token payload:", err);
      }
    }

    // Fallback if raw query params passed
    if (!targetUrl) {
      targetUrl = (req.query.url || req.query.src || req.query.u) as string;
      if (!targetUrl && req.params && (req.params as any)[0]) {
        targetUrl = (req.params as any)[0];
      }
      cookie = (req.query.cookie as string) || cookie;
      referer = (req.query.ref as string) || (req.query.referer as string) || referer;
      userAgent = (req.query.ua as string) || (req.query.userAgent as string) || userAgent;
      origin = (req.query.origin as string) || origin;
    }

    if (!targetUrl) {
      return res.status(400).send("Missing target media token or parameters");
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

    if (!isSafeProxyUrl(targetUrl)) {
      return res.status(403).send("Forbidden: Invalid or non-whitelisted target URL");
    }

    if (targetUrl.includes('fancode') || (targetUrl.includes('flive') && targetUrl.includes('akamaized.net'))) {
      targetUrl = targetUrl.replace(/in-ak-flive\.akamaized\.net/gi, 'in-mc-flive.fancode.com')
                           .replace(/[a-zA-Z0-9-]+\.akamaized\.net/gi, 'in-mc-flive.fancode.com');
      if (!origin) origin = 'https://www.fancode.com';
      if (!referer) referer = 'https://www.fancode.com/';
    } else if (targetUrl.includes('hotstar.com') || targetUrl.includes('hotstarext.com')) {
      if (!origin) origin = 'https://www.hotstar.com';
      if (!referer) referer = 'https://www.hotstar.com/';
      if (!userAgent || userAgent.includes('Mozilla')) {
        userAgent = DEFAULT_HOTSTAR_UA;
      }
      const isBiggBoss = targetUrl.toLowerCase().includes('biggboss');
      if (isBiggBoss) {
        cookie = getEffectiveHotstarCookie(cookie);
        if (!userAgent || userAgent.includes('Mozilla')) userAgent = 'Virat';
      } else {
        // Upgrade rate-limited token if present
        if (targetUrl.includes('ttl=1800') || (!cookie && !targetUrl.includes('type=free') && !targetUrl.includes('index_6.m3u8'))) {
          targetUrl = targetUrl.replace(/hdnea=exp=[^&]+/, `hdnea=${WORKING_HOTSTAR_FREE_TOKEN}`);
          if (!cookie) cookie = `hdntl=${WORKING_HOTSTAR_FREE_TOKEN}`;
        } else if (!cookie && targetUrl.includes('hdnea=')) {
          const match = targetUrl.match(/hdnea=([^&]+)/);
          if (match) cookie = `hdntl=${match[1]}`;
        }
        if (!cookie || cookie.includes('ttl=1800')) {
          cookie = `hdntl=${WORKING_HOTSTAR_FREE_TOKEN}`;
        }
      }
    }

    if (targetUrl.includes('cookie=')) {
      const match = targetUrl.match(/[?&|]cookie=([^&]+)/);
      if (match && (!cookie || isTokenExpired(cookie))) {
        try { cookie = decodeURIComponent(match[1]); } catch { cookie = match[1]; }
      }
    }
    if (!referer && targetUrl.includes('referer=')) {
      const match = targetUrl.match(/[?&|]referer=([^&]+)/);
      if (match) referer = decodeURIComponent(match[1]);
    }
    if (!origin && targetUrl.includes('origin=')) {
      const match = targetUrl.match(/[?&|]origin=([^&]+)/);
      if (match) origin = decodeURIComponent(match[1]);
    }
    if ((!userAgent || userAgent.includes('Mozilla')) && targetUrl.includes('user-agent=')) {
      const match = targetUrl.match(/[?&|]user-agent=([^&]+)/);
      if (match) userAgent = decodeURIComponent(match[1]);
    }

    // Clean custom IPTV player syntax (?|cookie=... or &referer=...) before requesting upstream
    if (targetUrl.includes('?|cookie=') || targetUrl.includes('&|cookie=')) {
      targetUrl = targetUrl.replace(/[?&]\|cookie=.*$/, '');
    }

    if (!cookie && targetUrl.includes('hdntl=')) {
      const match = targetUrl.match(/(hdntl=[^&?]+)/);
      if (match) cookie = match[1];
    }

    const isHotstarUrlTarget = targetUrl.includes('hotstar.com') || targetUrl.includes('hotstarext.com');
    const isTargetBiggBoss = targetUrl.toLowerCase().includes('biggboss');
    if (isHotstarUrlTarget) {
      try {
        const parsedHs = new URL(targetUrl);
        if (parsedHs.searchParams.has('cookie')) {
          parsedHs.searchParams.delete('cookie');
          targetUrl = parsedHs.toString();
        }
      } catch {}
    }

    if (isTargetBiggBoss || isHotstarUrlTarget) {
      cookie = getEffectiveHotstarCookie(cookie);
      if (!cookie || isTokenExpired(cookie) || cookie.includes('ttl=1800') || cookie.includes('1788986042')) {
        try {
          const freshHs = await getOrFetchHotstarChannels(true);
          const matchedHs = freshHs.find((c: any) => {
            const u = unwrapHotstarProxyUrl(String(c?.url || c?.stream_url || ''));
            const base = targetUrl.split('?')[0];
            return u.includes(base);
          }) || freshHs.find((c: any) => c?.cookie && !isTokenExpired(c.cookie));
          if (matchedHs?.cookie && !isTokenExpired(matchedHs.cookie)) {
            cookie = matchedHs.cookie;
            activeHotstarCookie = cookie;
          }
        } catch {}
      }
      if (!referer) referer = 'https://www.hotstar.com/';
      if (!origin) origin = 'https://www.hotstar.com';
      if (!userAgent || userAgent.includes('Mozilla')) {
        userAgent = 'Virat';
      }
    } else if (targetUrl.includes('m3u8-player-ashen.vercel.app')) {
      if (!referer) referer = 'https://m3u8-player-ashen.vercel.app/';
      if (!origin) origin = 'https://m3u8-player-ashen.vercel.app';
    } else if (targetUrl.includes('sonydaimenew.akamaized.net') || targetUrl.includes('sonyeventsglobal.akamaized.net') || targetUrl.includes('sonyliv.com') || targetUrl.includes('sliv-live-events')) {
      if (!referer) referer = 'https://www.sonyliv.com/';
      if (!origin) origin = 'https://www.sonyliv.com';
    }

    const headers: Record<string, string> = {
      'User-Agent': userAgent,
      'Accept': '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Site': 'cross-site'
    };

    if (cookie) headers['Cookie'] = cookie;
    if (referer) headers['Referer'] = referer;
    if (origin) headers['Origin'] = origin;

    const lowerTarget = targetUrl.toLowerCase();
    let lowerPath = lowerTarget.split('?')[0];
    try {
      lowerPath = new URL(targetUrl).pathname.toLowerCase();
    } catch {}
    const isMediaSegment = /\.(ts|m4s|m4a|m4v|cmfv|cmfa|mp4|aac|mp3|webm|ogg|vtt|key|png|jpg|jpeg|gif)(\b|$)/i.test(lowerPath) ||
                           /extension=ts\b/i.test(lowerTarget);
    const isMpd = !isMediaSegment && (lowerPath.endsWith('.mpd') || lowerTarget.includes('.mpd') || lowerTarget.includes('wdvlive'));
    const isM3u8 = !isMediaSegment && !isMpd && (
                   lowerPath.includes('.m3u8') ||
                   lowerPath.endsWith('.m3u') ||
                   lowerTarget.includes('.m3u8') ||
                   lowerPath.includes('/hls/'));
    const isHotstarReq = targetUrl.includes('hotstar.com') || targetUrl.includes('hotstarext.com');
    const activeHttpsAgent = isHotstarReq ? hotstarHttpsAgent : streamHttpsAgent;
    const isSportsProtectedReq = isHotstarReq || targetUrl.includes('fancode') || targetUrl.includes('sonyliv');

    if (!isM3u8 && !isMpd) {
      if (req.headers.range) headers['Range'] = String(req.headers.range);
      if (req.headers['if-range']) headers['If-Range'] = String(req.headers['if-range']);
    }

    const collectStreamBuffer = (stream: any, maxBytes = 2 * 1024 * 1024): Promise<Buffer> => {
      if (!stream || stream.readableEnded || stream.destroyed) {
        return Promise.resolve(Buffer.alloc(0));
      }
      return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        let total = 0;
        let settled = false;
        const cleanup = () => {
          stream.removeListener('data', onData);
          stream.removeListener('end', onEnd);
          stream.removeListener('close', onClose);
          stream.removeListener('error', onError);
        };
        const finish = (buf: Buffer) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(buf);
        };
        const onData = (chunk: Buffer) => {
          const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          chunks.push(b);
          total += b.length;
          if (total > maxBytes) {
            try { stream.destroy(); } catch {}
            finish(Buffer.concat(chunks));
          }
        };
        const onEnd = () => finish(Buffer.concat(chunks));
        const onClose = () => finish(Buffer.concat(chunks));
        const onError = (err: any) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };
        stream.on('data', onData);
        stream.on('end', onEnd);
        stream.on('close', onClose);
        stream.on('error', onError);
        if (typeof stream.resume === 'function') {
          stream.resume();
        }
      });
    };

    const pipeUpstreamStream = (upstreamStream: any) => {
      const cleanupUpstream = () => {
        try { upstreamStream?.destroy?.(); } catch {}
      };
      req.on('close', cleanupUpstream);
      res.on('close', cleanupUpstream);
      upstreamStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else try { res.end(); } catch {}
      });
      upstreamStream.pipe(res);
    };

    try {
      if (isMpd) {
        let response: any;
        try {
          response = await axios.get(targetUrl, {
            headers,
            timeout: 7000,
            validateStatus: () => true,
            responseType: 'text',
            httpAgent: streamHttpAgent,
            httpsAgent: activeHttpsAgent
          });
        } catch (mpdErr: any) {
          const altUrl = getAlternateSubdomain1Url(targetUrl);
          if (altUrl && isSafeProxyUrl(altUrl)) {
            response = await axios.get(altUrl, {
              headers,
              timeout: 7000,
              validateStatus: () => true,
              responseType: 'text',
              httpAgent: streamHttpAgent,
              httpsAgent: activeHttpsAgent
            });
            targetUrl = altUrl;
          } else {
            throw mpdErr;
          }
        }

        const finalMpdUrl = response?.request?.res?.responseUrl || targetUrl;
        res.status(response?.status || 200);
        res.setHeader("Content-Type", "application/dash+xml; charset=utf-8");
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Headers", "*");

        if (response?.data && typeof response.data === 'string' && response.data.includes('<MPD')) {
          const rewrittenMpd = rewriteMpdManifest(response.data, finalMpdUrl);
          return res.send(rewrittenMpd);
        } else {
          return res.send(response?.data || "");
        }
      }

      if (isM3u8) {
        let response: any;
        try {
          response = await axios.get(targetUrl, {
            headers,
            timeout: 7000,
            maxRedirects: 5,
            validateStatus: () => true,
            responseType: 'stream',
            httpAgent: streamHttpAgent,
            httpsAgent: activeHttpsAgent
          });
          if (isHotstarReq && (response?.status === 475 || response?.status === 403)) {
            try { response.data?.destroy?.(); } catch {}
            try {
              const freshHs = await getOrFetchHotstarChannels(true);
              const freshCookie = freshHs.find((c: any) => c?.cookie && !isTokenExpired(c.cookie))?.cookie;
              if (freshCookie && freshCookie !== cookie) {
                cookie = freshCookie;
                activeHotstarCookie = freshCookie;
                headers['Cookie'] = freshCookie;
              }
            } catch {}
            response = await axios.get(targetUrl, {
              headers,
              timeout: 7000,
              maxRedirects: 5,
              validateStatus: () => true,
              responseType: 'stream',
              httpsAgent: streamHttpsAgent
            });
          } else if (!isSportsProtectedReq && (response?.status === 406 || response?.status === 403) && userAgent.startsWith('Mozilla/')) {
            try { response.data?.destroy?.(); } catch {}
            const vlcHeaders: Record<string, string> = { 'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20', 'Accept': '*/*' };
            if (cookie) vlcHeaders['Cookie'] = cookie;
            if (referer) vlcHeaders['Referer'] = referer;
            if (origin) vlcHeaders['Origin'] = origin;
            response = await axios.get(targetUrl, {
              headers: vlcHeaders,
              timeout: 7000,
              maxRedirects: 5,
              validateStatus: () => true,
              responseType: 'stream',
              httpAgent: streamHttpAgent,
              httpsAgent: activeHttpsAgent
            });
          }
        } catch (fetchErr: any) {
          const altUrl = getAlternateSubdomain1Url(targetUrl);
          if (altUrl && isSafeProxyUrl(altUrl)) {
            response = await axios.get(altUrl, {
              headers,
              timeout: 7000,
              maxRedirects: 5,
              validateStatus: () => true,
              responseType: 'stream',
              httpAgent: streamHttpAgent,
              httpsAgent: activeHttpsAgent
            });
            targetUrl = altUrl;
          } else if (targetUrl.includes('m3u8-player-ashen.vercel.app')) {
            try {
              const m = targetUrl.match(/url=([^&]+)/);
              if (m) {
                const directUrl = decodeURIComponent(m[1]);
                if (directUrl && isSafeProxyUrl(directUrl)) {
                  response = await axios.get(directUrl, {
                    headers: {
                      ...headers,
                      Referer: 'https://www.sonyliv.com/',
                      Origin: 'https://www.sonyliv.com'
                    },
                    timeout: 7000,
                    maxRedirects: 5,
                    validateStatus: () => true,
                    responseType: 'stream',
                    httpAgent: streamHttpAgent,
                    httpsAgent: streamHttpsAgent
                  });
                  targetUrl = directUrl;
                }
              }
            } catch {}
            if (!response) {
              throw fetchErr;
            }
          } else {
            throw fetchErr;
          }
        }

        // If response is 404/5xx/475, try alternate subdomain with 1
        if (!response || response.status === 404 || response.status >= 500 || response.status === 475) {
          const altUrl = getAlternateSubdomain1Url(targetUrl);
          if (altUrl && isSafeProxyUrl(altUrl)) {
            try {
              const altResponse = await axios.get(altUrl, {
                headers,
                timeout: 7000,
                maxRedirects: 5,
                validateStatus: () => true,
                responseType: 'stream',
                httpAgent: streamHttpAgent,
                httpsAgent: activeHttpsAgent
              });
              if (altResponse && altResponse.status < 400) {
                try { response?.data?.destroy?.(); } catch {}
                response = altResponse;
                targetUrl = altUrl;
              } else {
                try { altResponse?.data?.destroy?.(); } catch {}
              }
            } catch {}
          }
        }

        const finalM3u8Url = response?.request?.res?.responseUrl || targetUrl;
        const upstreamCt = String(response?.headers?.['content-type'] || '').toLowerCase();

        // If an .m3u8 URL actually redirects to a live MPEG-TS/video stream, stream it directly instead of buffering
        if (upstreamCt.includes('mp2t') || upstreamCt.includes('video/')) {
          res.status(response?.status || 200);
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.setHeader("Access-Control-Allow-Headers", "*");
          res.setHeader("Content-Type", upstreamCt.includes('mp2t') ? "video/mp2t" : upstreamCt);
          if (req.method === 'HEAD') {
            try { response.data?.destroy?.(); } catch {}
            return res.end();
          }
          return pipeUpstreamStream(response.data);
        }

        // Fast path: when upstream already declares playlist/text content-type, collect buffer directly without chunk pause/resume
        let rawBuf: Buffer;
        if (upstreamCt.includes('mpegurl') || upstreamCt.includes('text/')) {
          rawBuf = response?.data ? await collectStreamBuffer(response.data) : Buffer.alloc(0);
        } else {
          // Peek first chunk to distinguish binary MPEG-TS (0x47) sent with octet-stream from HLS text
          const firstChunk: Buffer | null = await new Promise((resolve) => {
            const s = response.data;
            if (!s) return resolve(null);
            const onData = (c: Buffer) => {
              s.pause();
              s.removeListener('end', onEnd);
              s.removeListener('error', onErr);
              resolve(Buffer.isBuffer(c) ? c : Buffer.from(c));
            };
            const onEnd = () => {
              s.removeListener('data', onData);
              s.removeListener('error', onErr);
              resolve(null);
            };
            const onErr = () => {
              s.removeListener('data', onData);
              s.removeListener('end', onEnd);
              resolve(null);
            };
            s.once('data', onData);
            s.once('end', onEnd);
            s.once('error', onErr);
          });

          const firstHead = firstChunk ? firstChunk.subarray(0, 128).toString('utf8').trimStart() : '';
          const looksLikeMpegTs = Boolean(firstChunk && firstChunk[0] === 0x47 && !firstHead.includes('#EXTM3U'));
          if (looksLikeMpegTs) {
            res.status(response?.status || 200);
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.setHeader("Access-Control-Allow-Headers", "*");
            res.setHeader("Content-Type", "video/mp2t");
            if (req.method === 'HEAD') {
              try { response.data?.destroy?.(); } catch {}
              return res.end();
            }
            if (firstChunk) res.write(firstChunk);
            response.data.resume();
            return pipeUpstreamStream(response.data);
          }

          if (response?.data && typeof response.data.resume === 'function') {
            response.data.resume();
          }
          const restBuf = response?.data ? await collectStreamBuffer(response.data) : Buffer.alloc(0);
          rawBuf = firstChunk ? Buffer.concat([firstChunk, restBuf]) : restBuf;
        }
        const headText = rawBuf.subarray(0, 128).toString('utf8').trimStart();
        const isActuallyPlaylist = headText.includes('#EXTM3U') || headText.includes('#EXTINF:');
        const isBinaryPayload = !isActuallyPlaylist && (
          rawBuf[0] === 0x47 ||
          upstreamCt.includes('video/') ||
          upstreamCt.includes('audio/') ||
          upstreamCt.includes('octet-stream')
        );

        res.status(response?.status || 200);
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Headers", "*");

        if (isBinaryPayload) {
          res.setHeader("Content-Type", upstreamCt && !upstreamCt.includes('text/html') ? upstreamCt : "video/mp2t");
          return res.send(rawBuf);
        }

        res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
        const bodyText = rawBuf.toString('utf8');
        if (isActuallyPlaylist) {
          const rewritten = rewritePlaylist(bodyText, finalM3u8Url, referer, userAgent, cookie, origin);
          return res.send(rewritten);
        } else {
          return res.send(bodyText);
        }
      }

      // Stream media segments (.ts, .aac, .m4s, .mp4, keys) or unknown/extensionless IPTV streams
      let response: any;
      try {
        response = await axios({
          method: req.method as any,
          url: targetUrl,
          headers,
          responseType: 'stream',
          maxRedirects: 5,
          validateStatus: () => true,
          timeout: 25000,
          httpAgent: streamHttpAgent,
          httpsAgent: activeHttpsAgent
        });
        if (isHotstarReq && (response?.status === 475 || response?.status === 403)) {
          try { response.data?.destroy?.(); } catch {}
          response = await axios({
            method: req.method as any,
            url: targetUrl,
            headers,
            responseType: 'stream',
            maxRedirects: 5,
            validateStatus: () => true,
            timeout: 25000,
            httpsAgent: streamHttpsAgent
          });
        } else if (!isSportsProtectedReq && (response?.status === 406 || response?.status === 403) && userAgent.startsWith('Mozilla/')) {
          try { response.data?.destroy?.(); } catch {}
          const vlcHeaders: Record<string, string> = { 'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20', 'Accept': '*/*' };
          if (cookie) vlcHeaders['Cookie'] = cookie;
          if (referer) vlcHeaders['Referer'] = referer;
          if (origin) vlcHeaders['Origin'] = origin;
          if (headers['Range']) vlcHeaders['Range'] = headers['Range'];
          response = await axios({
            method: req.method as any,
            url: targetUrl,
            headers: vlcHeaders,
            responseType: 'stream',
            maxRedirects: 5,
            validateStatus: () => true,
            timeout: 25000,
            httpAgent: streamHttpAgent,
            httpsAgent: activeHttpsAgent
          });
        }
      } catch (streamErr: any) {
        const altUrl = getAlternateSubdomain1Url(targetUrl);
        if (altUrl && isSafeProxyUrl(altUrl)) {
          response = await axios({
            method: req.method as any,
            url: altUrl,
            headers,
            responseType: 'stream',
            maxRedirects: 5,
            validateStatus: () => true,
            timeout: 25000,
            httpAgent: streamHttpAgent,
            httpsAgent: activeHttpsAgent
          });
        } else {
          throw streamErr;
        }
      }

      if (response && (response.status === 404 || response.status >= 500)) {
        const altUrl = getAlternateSubdomain1Url(targetUrl);
        if (altUrl && isSafeProxyUrl(altUrl)) {
          try {
            const altResponse = await axios({
              method: req.method as any,
              url: altUrl,
              headers,
              responseType: 'stream',
              maxRedirects: 5,
              validateStatus: () => true,
              timeout: 25000,
              httpAgent: streamHttpAgent,
              httpsAgent: streamHttpsAgent
            });
            if (altResponse && altResponse.status < 400) {
              try { response.data?.destroy?.(); } catch {}
              response = altResponse;
            } else {
              try { altResponse.data?.destroy?.(); } catch {}
            }
          } catch {}
        }
      }

      const finalStreamUrl = response?.request?.res?.responseUrl || targetUrl;
      const streamCt = String(response?.headers?.['content-type'] || '').toLowerCase();

      // If an extensionless or .php redirect (e.g., jmp2.uk) resolves to an HLS playlist, rewrite it cleanly
      if (!isMediaSegment && req.method === 'GET' && (streamCt.includes('mpegurl') || finalStreamUrl.toLowerCase().includes('.m3u8'))) {
        const rawBuf = await collectStreamBuffer(response.data);
        const bodyText = rawBuf.toString('utf8');
        res.status(response.status || 200);
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Headers", "*");
        if (bodyText.includes('#EXTM3U') || bodyText.includes('#EXTINF:')) {
          res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
          return res.send(rewritePlaylist(bodyText, finalStreamUrl, referer, userAgent, cookie, origin));
        }
        res.setHeader("Content-Type", streamCt || "application/octet-stream");
        return res.send(rawBuf);
      }

      res.status(response.status || 200);
      const isUpstreamCompressed = Boolean(response.headers?.['content-encoding']);
      Object.entries(response.headers || {}).forEach(([key, value]) => {
        const kl = key.toLowerCase();
        if (
          value &&
          !['content-security-policy', 'transfer-encoding', 'connection', 'content-type'].includes(kl) &&
          !(kl === 'content-length' && isUpstreamCompressed) &&
          !kl.startsWith('access-control-')
        ) {
          res.setHeader(key, value as any);
        }
      });

      if (!res.getHeader('Accept-Ranges')) {
        res.setHeader("Accept-Ranges", "bytes");
      }
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS, POST");
      res.setHeader("Access-Control-Allow-Headers", "*");
      res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Content-Type, Accept-Ranges");

      // Media response Content-Type
      const lowerFinalPath = finalStreamUrl.toLowerCase();
      const isTs = lowerPath.includes('.ts') || lowerFinalPath.includes('.ts') || /extension=ts\b/i.test(lowerTarget);
      const isM4s = lowerPath.includes('.m4s') || lowerPath.includes('.mp4') || lowerPath.includes('.m4v') || lowerPath.includes('.cmfv') || lowerPath.includes('.cmfa');
      const isM4a = lowerPath.includes('.m4a');
      const isAac = lowerPath.includes('.aac');
      const isMp3 = lowerPath.includes('.mp3');
      const isMpdResp = lowerPath.includes('.mpd');
      if (isMpdResp) {
        res.setHeader('Content-Type', 'application/dash+xml; charset=utf-8');
      } else if (isTs) {
        res.setHeader('Content-Type', 'video/mp2t');
      } else if (isM4s) {
        res.setHeader('Content-Type', 'video/mp4');
      } else if (isM4a) {
        res.setHeader('Content-Type', 'audio/mp4');
      } else if (isAac) {
        res.setHeader('Content-Type', 'audio/aac');
      } else if (isMp3) {
        res.setHeader('Content-Type', 'audio/mpeg');
      } else if (response.headers['content-type'] && !response.headers['content-type'].includes('text/html')) {
        res.setHeader('Content-Type', response.headers['content-type']);
      } else {
        res.setHeader('Content-Type', 'application/octet-stream');
      }
      if (req.method === 'HEAD') {
        response.data?.destroy?.();
        return res.end();
      }
      pipeUpstreamStream(response.data);
    } catch (err: any) {
      const isTimeout = err.code === 'ECONNABORTED' || (err.message && err.message.toLowerCase().includes('timeout'));
      console.warn("Secure stream proxy warning:", err.message);
      if (isTimeout) {
        return res.status(504).send("Stream gateway timeout: " + err.message);
      }
      if (!res.headersSent) {
        res.status(502).send("Stream error: " + err.message);
      }
    }
  });

  // Dedicated FanCode stream proxy handler
  app.all(["/api/fancode-proxy", "/api/fancode-proxy/*", "/api/fc-proxy", "/api/fc-proxy/*"], async (req, res) => {
    // Handle CORS preflight
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS, POST");
    res.setHeader("Access-Control-Allow-Headers", "*");
    if (req.method === 'OPTIONS') {
      return res.status(200).end();
    }

    let targetUrl = (req.query.url || req.query.src || req.query.u) as string;
    if (!targetUrl && req.params && (req.params as any)[0]) {
      targetUrl = (req.params as any)[0];
    }
    if (!targetUrl) {
      return res.status(400).send("Missing target url parameter for FanCode proxy");
    }

    // Decode url if double-encoded
    try {
      while (targetUrl.includes('%3A%2F%2F') || targetUrl.includes('%2F')) {
        targetUrl = decodeURIComponent(targetUrl);
      }
    } catch {}

    if (targetUrl.includes('url=')) {
      try {
        const m = targetUrl.match(/url=([^&]+)/);
        if (m) {
          targetUrl = decodeURIComponent(m[1]);
        }
      } catch {}
    }

    // Unwrap vk10.lovable.app/api/public/proxy?u= or legacy FanCode proxy prefixes if passed into backend fallback
    targetUrl = unwrapFancodeProxyUrl(targetUrl);

    if (!isSafeProxyUrl(targetUrl)) {
      return res.status(403).send("Forbidden: Invalid or non-whitelisted target URL");
    }

    // Normalize akamaized.net host to in-mc-flive.fancode.com
    targetUrl = targetUrl.replace(/in-ak-flive\.akamaized\.net/gi, 'in-mc-flive.fancode.com')
                         .replace(/[a-zA-Z0-9-]+\.akamaized\.net/gi, 'in-mc-flive.fancode.com');

    const userAgent = (req.query.ua || req.query.userAgent) as string || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
    const referer = (req.query.ref || req.query.referer) as string || 'https://www.fancode.com/';
    let cookie = (req.query.cookie) as string || '';

    // Extract cookie from target URL if hdntl token is present in the url
    if (!cookie && targetUrl.includes('hdntl=')) {
      const match = targetUrl.match(/(hdntl=[^&?]+)/);
      if (match) {
        cookie = match[1];
      }
    }

    const headers: Record<string, string> = {
      'User-Agent': userAgent,
      'Referer': referer,
      'Origin': 'https://www.fancode.com',
      'Accept': '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Site': 'cross-site'
    };

    if (cookie) {
      headers['Cookie'] = cookie;
    }

    const forwardedFor = req.headers['x-forwarded-for'] || req.ip;
    if (forwardedFor) {
      headers['X-Forwarded-For'] = Array.isArray(forwardedFor) ? forwardedFor[0] : String(forwardedFor);
    }

    const isM3u8Request = targetUrl.toLowerCase().includes('.m3u8') || 
                          targetUrl.toLowerCase().includes('m3u') ||
                          targetUrl.toLowerCase().includes('/hls/');

    if (!isM3u8Request && req.headers.range) {
      headers['Range'] = String(req.headers.range);
    }

    try {
      if (isM3u8Request) {
        let response: any = null;
        try {
          response = await axios.get(targetUrl, {
            headers,
            timeout: 7000,
            validateStatus: () => true,
            responseType: 'text',
            httpAgent: streamHttpAgent,
            httpsAgent: streamHttpsAgent
          });
        } catch (directErr: any) {
          console.warn("Direct fetch error in fancode-proxy:", directErr.message);
        }

        res.status(response?.status || 200);
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");

        if (response?.data && typeof response.data === 'string' && (response.data.includes('#EXTM3U') || response.data.includes('#EXTINF:'))) {
          const rewritten = rewriteFancodePlaylist(response.data, targetUrl, referer, userAgent, cookie);
          return res.send(rewritten);
        } else {
          return res.send(response?.data || "");
        }
      }

      // Stream media segments (.ts, .aac, .m4s, .mp4, keys)
      const response = await axios({
        method: req.method as any,
        url: targetUrl,
        headers,
        responseType: 'stream',
        validateStatus: () => true,
        timeout: 25000,
        httpAgent: streamHttpAgent,
        httpsAgent: streamHttpsAgent
      });

      res.status(response.status || 200);
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Headers", "*");
      res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Content-Type, Accept-Ranges");

      const isFcCompressed = Boolean(response.headers?.['content-encoding']);
      Object.entries(response.headers || {}).forEach(([key, value]) => {
        const kl = key.toLowerCase();
        if (value && !['content-security-policy', 'transfer-encoding', 'connection'].includes(kl) && !(kl === 'content-length' && isFcCompressed)) {
          res.setHeader(key, value as any);
        }
      });

      if (!res.getHeader('Accept-Ranges')) {
        res.setHeader('Accept-Ranges', 'bytes');
      }

      if (targetUrl.includes('.ts') && !res.getHeader('Content-Type')) {
        res.setHeader('Content-Type', 'video/mp2t');
      }

      response.data.pipe(res);
    } catch (err: any) {
      console.warn("FanCode proxy warning:", err.message);
      if (err.code === 'ECONNABORTED' || (err.message && err.message.toLowerCase().includes('timeout'))) {
        return res.status(504).send("FanCode stream gateway timeout: " + err.message);
      }
      res.status(502).send("FanCode stream proxy error: " + err.message);
    }
  });

  app.get("/vendor/hls.min.js", (_req, res) => {
    const entryDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
    const candidates = [
      path.join(process.cwd(), "node_modules", "hls.js", "dist", "hls.min.js"),
      path.join(process.cwd(), "dist", "vendor", "hls.min.js"),
      path.join(entryDir, "vendor", "hls.min.js")
    ];
    const targetFile = candidates.find(f => fs.existsSync(f));
    if (targetFile) {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=604800, immutable");
      return res.sendFile(targetFile);
    }
    return res.redirect("https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js");
  });

  app.get("/vendor/shaka-player.compiled.js", (_req, res) => {
    const entryDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
    const candidates = [
      path.join(process.cwd(), "node_modules", "shaka-player", "dist", "shaka-player.compiled-es2021.js"),
      path.join(process.cwd(), "node_modules", "shaka-player", "dist", "shaka-player.compiled.js"),
      path.join(process.cwd(), "dist", "vendor", "shaka-player.compiled.js"),
      path.join(entryDir, "vendor", "shaka-player.compiled.js")
    ];
    const targetFile = candidates.find(f => fs.existsSync(f));
    if (targetFile) {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=604800, immutable");
      return res.sendFile(targetFile);
    }
    return res.redirect("https://cdn.jsdelivr.net/npm/shaka-player@4.12.6/dist/shaka-player.compiled.min.js");
  });

  app.get("/iptv-player.html", (_req, res) => {
    const entryDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
    const candidates = [
      path.join(process.cwd(), "public", "iptv-player.html"),
      path.join(process.cwd(), "dist", "iptv-player.html"),
      path.join(entryDir, "iptv-player.html"),
      path.join(entryDir, "public", "iptv-player.html"),
      path.join(entryDir, "dist", "iptv-player.html")
    ];
    const targetFile = candidates.find(f => fs.existsSync(f));
    if (targetFile) {
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.sendFile(targetFile);
    }
    return res.status(404).send("IPTV player page not found");
  });

  // Vite middleware for development / Static files for production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const entryDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
    const distPath = fs.existsSync(path.join(process.cwd(), 'dist'))
      ? path.join(process.cwd(), 'dist')
      : entryDir;
    app.use('/assets', express.static(path.join(distPath, 'assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(distPath, { maxAge: '10m' }));
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);

    const warmAllServerCaches = () => {
      Promise.allSettled([
        getOrFetchChannels(),
        getOrFetchSfM3u(false),
        getOrFetchCookie(true),
        getOrFetchOttChannels(),
        getOrFetchIptvChannels(),
        getOrFetchSriLankaChannels(),
        getOrFetchNelenChannels(),
        getOrFetchKidsCartoonsChannels(),
        getOrFetchSportsEvents(),
        getOrFetchStarChannels()
      ]).catch(() => {});
    };

    // Proactive parallel background pre-warming of ALL feeds at startup
    warmAllServerCaches();

    // Keep all channel caches hot every 2 minutes so live updates propagate in real time
    setInterval(() => {
      warmAllServerCaches();
    }, 2 * 60 * 1000);

    // 15-minute auto cookie update cycle from pl.php (sf_m3u_cache TTL)
    setInterval(() => {
      getOrFetchSfM3u(true).catch(() => {});
    }, SF_M3U_CACHE_TTL_MS);

    setInterval(() => {
      if (isCookieExpired(cachedCookie, 60)) {
        getOrFetchCookie(true).catch(() => {});
      }
      if (!cachedSfCookieMap || cachedSfCookieMap.count === 0 || (cachedSfCookieMap.maxExp * 1000 <= Date.now() + 60 * 1000)) {
        getOrFetchSfM3u(true).catch(() => {});
      }
    }, 45 * 1000);
  });
}

startServer();
