import { Channel } from '../types';
import axios from 'axios';
import { getApiUrl } from './config';
import { encryptStreamPath, xorEncrypt, STREAM_OBFUSCATION_KEY } from '../utils/streamObfuscator';

export const TNT_M3U_URL = "https://raw.githubusercontent.com/sportlive18/playlist/refs/heads/main/Sports.m3u";

export const TNT_LOGOS: Record<string, string> = {
  "1": "https://raw.githubusercontent.com/tv-logo/tv-logos/main/countries/united-kingdom/tnt-sports-1-uk.png",
  "2": "https://raw.githubusercontent.com/tv-logo/tv-logos/main/countries/united-kingdom/tnt-sports-2-uk.png",
  "3": "https://raw.githubusercontent.com/tv-logo/tv-logos/main/countries/united-kingdom/tnt-sports-3-uk.png",
  "4": "https://raw.githubusercontent.com/tv-logo/tv-logos/main/countries/united-kingdom/tnt-sports-4-uk.png"
};

export const ALL_TNT_KEYS: Record<string, string> = {
  "69a5aa835a061ce64a630d1046727e40": "d02feac8a999bd06bf4059bf33411749",
  "f3df7843080ae743bf865dc5fdf64c68": "567c863bc12eb74788ea74888c042e1b",
  "cc91508324ce9dcaf425a43d58f1d9d4": "643e5474d9edd87c7d9091c8c97994ca",
  "fa34fa8c90336dd528c7a23871cad1fe": "552a78d1aeb74f1650d68255c5749408"
};

export function isTntChannel(channel?: Partial<Channel> | null): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const name = String(channel.name || '').toLowerCase();
  const src = String((channel as any)?.source || '').toLowerCase();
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

/**
 * Extracts normalized TNT Sports channel number (1, 2, 3, or 4)
 */
export function getTntChannelNumber(channel?: Partial<Channel> | null): string {
  if (!channel) return "1";
  const str = `${channel.id || ''} ${channel.name || ''} ${(channel as any)?.matchId || ''}`;
  const m = str.match(/tnt[-_ ]?([1-4])/i) || str.match(/\b([1-4])\b/) || str.match(/\d+/);
  return m ? m[1] || m[0] : "1";
}

/**
 * Ultra-short encrypted token for TNT Sports channels (e.g. "BxoGX1A" - only 7 characters!)
 */
export function getTntEncryptedToken(channel: Channel): string {
  const num = getTntChannelNumber(channel);
  return xorEncrypt(`tnt:${num}`, STREAM_OBFUSCATION_KEY);
}

/**
 * Ultra-short encrypted play URL (e.g. "https://domain/play?id=BxoGX1A")
 */
export function getTntEncryptedPlayUrl(channel: Channel, baseUrl = ''): string {
  const token = getTntEncryptedToken(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?id=${encodeURIComponent(token)}`;
}

/**
 * Ultra-short clean direct channel play link (e.g. "https://domain/play?tnt=1")
 */
export function getTntShortLink(channel: Channel, baseUrl = ''): string {
  const num = getTntChannelNumber(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?tnt=${num}`;
}

/**
 * Ultra-short ID play link (e.g. "https://domain/play?id=tnt-1")
 */
export function getTntShortIdLink(channel: Channel, baseUrl = ''): string {
  const num = getTntChannelNumber(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?id=tnt-${num}`;
}

export const DEFAULT_TNT_CHANNELS: Channel[] = [
  {
    id: "tnt-1",
    name: "TNT SPORTS 1",
    stream_url: "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/rhf2dwosdt/out/v1/ee550d2a68d846c797e6ce4de2e8b76d/cenc.mpd",
    url: "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/rhf2dwosdt/out/v1/ee550d2a68d846c797e6ce4de2e8b76d/cenc.mpd",
    logo: TNT_LOGOS["1"],
    category: "TNT Sports",
    group: "TNT Sports",
    key_id: "69a5aa835a061ce64a630d1046727e40",
    keyId: "69a5aa835a061ce64a630d1046727e40",
    key: "d02feac8a999bd06bf4059bf33411749",
    licenseKey: "69a5aa835a061ce64a630d1046727e40:d02feac8a999bd06bf4059bf33411749",
    source: "tntsports",
    status: "LIVE"
  },
  {
    id: "tnt-2",
    name: "TNT SPORTS 2",
    stream_url: "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/puehlftk5j/out/v1/f7f0da1ee112481ca0024e6d4dd97f4a/cenc.mpd",
    url: "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/puehlftk5j/out/v1/f7f0da1ee112481ca0024e6d4dd97f4a/cenc.mpd",
    logo: TNT_LOGOS["2"],
    category: "TNT Sports",
    group: "TNT Sports",
    key_id: "f3df7843080ae743bf865dc5fdf64c68",
    keyId: "f3df7843080ae743bf865dc5fdf64c68",
    key: "567c863bc12eb74788ea74888c042e1b",
    licenseKey: "f3df7843080ae743bf865dc5fdf64c68:567c863bc12eb74788ea74888c042e1b",
    source: "tntsports",
    status: "LIVE"
  },
  {
    id: "tnt-3",
    name: "TNT SPORTS 3",
    stream_url: "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/dev1hjwzh9/out/v1/a5f0ee7ad7b24906b14f43bebbbe4678/cenc.mpd",
    url: "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/dev1hjwzh9/out/v1/a5f0ee7ad7b24906b14f43bebbbe4678/cenc.mpd",
    logo: TNT_LOGOS["3"],
    category: "TNT Sports",
    group: "TNT Sports",
    key_id: "cc91508324ce9dcaf425a43d58f1d9d4",
    keyId: "cc91508324ce9dcaf425a43d58f1d9d4",
    key: "643e5474d9edd87c7d9091c8c97994ca",
    licenseKey: "cc91508324ce9dcaf425a43d58f1d9d4:643e5474d9edd87c7d9091c8c97994ca",
    source: "tntsports",
    status: "LIVE"
  },
  {
    id: "tnt-4",
    name: "TNT SPORTS 4",
    stream_url: "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/tdijwiga2k/out/v1/f5fde318678f4f7583bf27b7231bde1f/cenc.mpd",
    url: "https://otte.cache.aiv-cdn.net/bom-nitro/live/clients/dash/enc/tdijwiga2k/out/v1/f5fde318678f4f7583bf27b7231bde1f/cenc.mpd",
    logo: TNT_LOGOS["4"],
    category: "TNT Sports",
    group: "TNT Sports",
    key_id: "fa34fa8c90336dd528c7a23871cad1fe",
    keyId: "fa34fa8c90336dd528c7a23871cad1fe",
    key: "552a78d1aeb74f1650d68255c5749408",
    licenseKey: "fa34fa8c90336dd528c7a23871cad1fe:552a78d1aeb74f1650d68255c5749408",
    source: "tntsports",
    status: "LIVE"
  }
];

export function parseTntM3U(m3uText: string): Channel[] {
  if (!m3uText || typeof m3uText !== 'string') return DEFAULT_TNT_CHANNELS;
  const lines = m3uText.split(/\r?\n/);
  const channels: Channel[] = [];

  let currentKeyId = '';
  let currentKey = '';
  let currentLicenseKey = '';
  let currentName = '';
  let currentTvgId = '';
  let currentLogo = '';

  for (let line of lines) {
    line = line.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/);
      const tvgNameMatch = line.match(/tvg-name="([^"]*)"/);
      const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/);
      const commaIdx = line.lastIndexOf(',');
      let name = '';
      if (commaIdx !== -1) {
        name = line.substring(commaIdx + 1).trim();
      }
      if (!name && tvgNameMatch) {
        name = tvgNameMatch[1].trim();
      }

      currentName = name || 'TNT Sports';
      currentTvgId = tvgIdMatch ? tvgIdMatch[1] : '';
      currentLogo = tvgLogoMatch ? tvgLogoMatch[1] : '';
    } else if (
      line.startsWith('#KODIPROP:inputstream.adaptive.license_key=') ||
      line.startsWith('#KODIPROP:license_key=')
    ) {
      const val = line.substring(line.indexOf('=') + 1).trim();
      currentLicenseKey = val;
      if (val.includes(':')) {
        const parts = val.split(':');
        currentKeyId = parts[0].trim();
        currentKey = parts[1].trim();
      } else {
        currentKey = val.trim();
      }
    } else if (line.startsWith('http://') || line.startsWith('https://')) {
      const streamUrl = line;
      const lowerName = currentName.toLowerCase();
      const lowerTvgId = currentTvgId.toLowerCase();
      const isTnt = lowerName.includes('tnt') || lowerTvgId.includes('tnt');

      if (isTnt) {
        const numMatch = currentName.match(/\d+/) || currentTvgId.match(/\d+/);
        const num = numMatch ? numMatch[0] : `${channels.length + 1}`;
        const logo = currentLogo || TNT_LOGOS[num] || TNT_LOGOS["1"];

        channels.push({
          id: `tnt-${num}`,
          name: currentName || `TNT SPORTS ${num}`,
          stream_url: streamUrl,
          url: streamUrl,
          logo,
          category: 'TNT Sports',
          group: 'TNT Sports',
          key_id: currentKeyId,
          keyId: currentKeyId,
          key: currentKey,
          licenseKey: currentLicenseKey || (currentKeyId && currentKey ? `${currentKeyId}:${currentKey}` : ''),
          source: 'tntsports',
          status: 'LIVE'
        });
      }

      currentKeyId = '';
      currentKey = '';
      currentLicenseKey = '';
      currentName = '';
      currentTvgId = '';
      currentLogo = '';
    }
  }

  return channels.length > 0 ? channels : DEFAULT_TNT_CHANNELS;
}

export async function fetchTntChannels(): Promise<Channel[]> {
  // 1. Try local backend /api/tnt first
  try {
    const res = await axios.get(getApiUrl('/api/tnt'), { timeout: 6000 });
    const list = res.data?.channels || (Array.isArray(res.data) ? res.data : []);
    if (Array.isArray(list) && list.length > 0) {
      return list;
    }
  } catch {}

  // 2. Direct fetch from TNT_M3U_URL
  try {
    const res = await axios.get(TNT_M3U_URL, { timeout: 8000 });
    if (typeof res.data === 'string' && (res.data.includes('#EXTM3U') || res.data.includes('#EXTINF:'))) {
      return parseTntM3U(res.data);
    }
  } catch (err) {
    console.warn("Direct fetch from TNT_M3U_URL failed, using default TNT channels:", err);
  }

  return DEFAULT_TNT_CHANNELS;
}
