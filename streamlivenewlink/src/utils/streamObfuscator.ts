/**
 * Stream Obfuscator & Token Security Utility
 * - Masks raw stream URLs, headers, and media file extensions (.m3u8, .mpd, .ts)
 * - Prevents browser extensions (FetchV, M3U8 Getter, Stream Downloader) from sniffing stream sources
 */

export const STREAM_OBFUSCATION_KEY = "streamlive_v8_sec_key_99218";

export function xorEncrypt(str: string, key: string = STREAM_OBFUSCATION_KEY): string {
  const bytes = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(str)
    : Uint8Array.from(Array.from(str).map(ch => ch.charCodeAt(0) & 0xff));
  let res = "";
  for (let i = 0; i < bytes.length; i++) {
    res += String.fromCharCode(bytes[i] ^ (key.charCodeAt(i % key.length) & 0xff));
  }
  // URL-safe base64
  return btoa(res)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function xorDecrypt(b64: string, key: string = STREAM_OBFUSCATION_KEY): string {
  try {
    let base64 = b64.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    let latin = "";
    for (let i = 0; i < raw.length; i++) {
      const byte = raw.charCodeAt(i) ^ (key.charCodeAt(i % key.length) & 0xff);
      bytes[i] = byte;
      latin += String.fromCharCode(byte);
    }
    if (typeof TextDecoder !== 'undefined') {
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        return latin;
      }
    }
    return latin;
  } catch {
    return '';
  }
}

export function isSportsEventChannelObj(channel?: any): boolean {
  if (!channel) return false;
  const src = String(channel.source || '').toLowerCase();
  const id = String(channel.id || '').toLowerCase();
  return src === 'sports-events' || id.startsWith('sports-evt-');
}

function hashSportsKeyHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function getSportsEventShortId(channel?: any): string {
  if (!channel) return '';
  const explicitShort = String(channel.shortId || '').trim();
  if (/^se-[0-9a-f]{8}$/i.test(explicitShort)) return explicitShort.toLowerCase();
  const idStr = String(channel.id || '').trim();
  if (/^se-[0-9a-f]{8}$/i.test(idStr)) return idStr.toLowerCase();
  const trailingHex = idStr.match(/(?:sports-evt|evt)-.*-([0-9a-f]{8})$/i);
  if (trailingHex && trailingHex[1]) {
    return `se-${trailingHex[1].toLowerCase()}`;
  }
  const fallbackKey = String(channel.stream_url || channel.url || idStr || channel.name || '').trim();
  return `se-${hashSportsKeyHex(fallbackKey)}`;
}

export function buildSportsEventTargetUrl(channel: any): string {
  if (!channel) return '/';
  const shortId = getSportsEventShortId(channel);
  if (shortId) {
    return `/play?event=${encodeURIComponent(shortId)}`;
  }
  return '/';
}

export function getSportsEventShortPlayUrl(channel: any, baseUrl = ''): string {
  const shortId = getSportsEventShortId(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?event=${encodeURIComponent(shortId)}`;
}

/**
 * Extracts normalized FanCode match ID (e.g. "101890", "4249783_ENG")
 */
export function getFancodeMatchId(channel?: any): string {
  if (!channel) return '';
  if (channel.match_id) return String(channel.match_id).trim();
  if (channel.matchId) return String(channel.matchId).trim();
  const idStr = String(channel.id || '').trim();
  if (idStr.toLowerCase().startsWith('fc-') || idStr.toLowerCase().startsWith('fancode-')) {
    return idStr.replace(/^fancode[-_:]?|^fc[-_:]?/i, '').trim();
  }
  const streamUrl = String(channel.stream_url || channel.url || '');
  const urlMatch = streamUrl.match(/\/(\d{5,8}(?:_[a-z0-9]+)?)[_\/]/i);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  return idStr;
}

/**
 * Ultra-short encrypted token for FanCode channels
 */
export function getFancodeEncryptedToken(channel: any): string {
  const mid = getFancodeMatchId(channel);
  if (mid) {
    return xorEncrypt(`fc:${mid}`, STREAM_OBFUSCATION_KEY);
  }
  const rawStream = channel.stream_url || channel.url || '';
  const cleanUrl = rawStream
    .replace(/^https?:\/\/premiumplugxproxy\.lovable\.app\/api\/stream\?url=/, '')
    .replace(/^https?:\/\//, '');
  return xorEncrypt(`fc:u:${cleanUrl}`, STREAM_OBFUSCATION_KEY);
}

export function getFancodeEncryptedPlayUrl(channel: any, baseUrl = ''): string {
  const token = getFancodeEncryptedToken(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?id=${encodeURIComponent(token)}`;
}

export function getFancodeShortLink(channel: any, baseUrl = ''): string {
  const mid = getFancodeMatchId(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?fc=${encodeURIComponent(mid)}`;
}

export function getFancodeShortIdLink(channel: any, baseUrl = ''): string {
  const mid = getFancodeMatchId(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?id=fc-${encodeURIComponent(mid)}`;
}

/**
 * Extracts normalized Sony Liv content/match ID (e.g. "1090557402_ENG")
 */
export function getSonyLivMatchId(channel?: any): string {
  if (!channel) return '';
  if (channel.contentId) return String(channel.contentId).trim();
  if (channel.content_id) return String(channel.content_id).trim();
  const idStr = String(channel.id || '').trim();
  const mid = String(channel.match_id || channel.matchId || '').trim();
  if (mid && mid !== idStr) {
    return mid.replace(/^sonyliv[-_:]?(?:event[-_:]?)?|^sliv[-_:]?/i, '').trim();
  }
  if (idStr) {
    return idStr.replace(/^sonyliv[-_:]?(?:event[-_:]?)?|^sliv[-_:]?/i, '').trim();
  }
  return '';
}

/**
 * Ultra-short encrypted token for Sony Liv channels
 */
export function getSonyLivEncryptedToken(channel: any): string {
  const sid = getSonyLivMatchId(channel);
  if (sid) {
    return xorEncrypt(`sliv:${sid}`, STREAM_OBFUSCATION_KEY);
  }
  const rawStream = String(channel?.stream_url || channel?.url || '').replace(/^https?:\/\//, '');
  return xorEncrypt(`sliv:u:${rawStream}`, STREAM_OBFUSCATION_KEY);
}

export function getSonyLivEncryptedPlayUrl(channel: any, baseUrl = ''): string {
  const token = getSonyLivEncryptedToken(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?id=${encodeURIComponent(token)}`;
}

export function getSonyLivShortLink(channel: any, baseUrl = ''): string {
  const sid = getSonyLivMatchId(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?sliv=${encodeURIComponent(sid)}`;
}

export function getSonyLivShortIdLink(channel: any, baseUrl = ''): string {
  const sid = getSonyLivMatchId(channel);
  const prefix = baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${prefix}/play?id=sliv-${encodeURIComponent(sid)}`;
}

/**
 * Encrypts a stream path / channel link for the browser link: play?id=<encrypted_token>
 */
export function encryptStreamPath(
  streamUrl: string, 
  channelId?: string, 
  extra?: { 
    name?: string; 
    cookie?: string; 
    matchId?: string; 
    group?: string; 
    category?: string;
    keyId?: string;
    key?: string;
    licenseKey?: string;
    logo?: string;
    userAgent?: string;
    referer?: string;
    origin?: string;
    source?: string;
    status?: string;
    startTime?: string;
    eventCategory?: string;
  }
): string {
  if (!streamUrl && !channelId) return '';

  const isSportsEvent =
    extra?.source === 'sports-events' ||
    Boolean(channelId && channelId.toLowerCase().startsWith('sports-evt-'));

  if (!isSportsEvent) {
    const isFc = (channelId && (channelId.startsWith('fc-') || channelId.startsWith('fancode-'))) ||
                 extra?.source === 'fc' ||
                 extra?.group === 'FC' ||
                 extra?.category === 'FC';
    if (isFc) {
      const mid = extra?.matchId || getFancodeMatchId({ id: channelId, match_id: extra?.matchId, stream_url: streamUrl });
      if (mid) {
        return xorEncrypt(`fc:${mid}`, STREAM_OBFUSCATION_KEY);
      }
    }

    const isSliv = (channelId && (channelId.startsWith('sonyliv-') || channelId.startsWith('sliv-'))) ||
                   extra?.source === 'sonyliv' ||
                   extra?.source === 'sliv' ||
                   extra?.group === 'Sony Liv' ||
                   extra?.category === 'Sony Liv';
    if (isSliv) {
      const sid = getSonyLivMatchId({
        id: channelId,
        match_id: extra?.matchId,
        contentId: (extra as any)?.contentId,
        stream_url: streamUrl
      });
      if (sid) {
        return xorEncrypt(`sliv:${sid}`, STREAM_OBFUSCATION_KEY);
      }
    }
  }

  const payloadObj: any = {
    u: streamUrl || '',
    id: channelId || ''
  };
  if (extra?.matchId) payloadObj.mid = extra.matchId;
  if (extra?.name) payloadObj.n = extra.name;
  if (extra?.cookie) payloadObj.c = extra.cookie;
  if (extra?.group && extra.group !== 'General') payloadObj.g = extra.group;
  if (extra?.category && extra.category !== payloadObj.g) payloadObj.cat = extra.category;
  if (extra?.keyId) payloadObj.kid = extra.keyId;
  if (extra?.key) payloadObj.k = extra.key;
  if (extra?.licenseKey) payloadObj.lic = extra.licenseKey;
  if (extra?.logo) payloadObj.logo = extra.logo;
  if (extra?.userAgent) payloadObj.ua = extra.userAgent;
  if (extra?.referer) payloadObj.ref = extra.referer;
  if (extra?.origin) payloadObj.ori = extra.origin;
  if (extra?.source) payloadObj.src = extra.source;
  if (extra?.status) payloadObj.st = extra.status;
  if (extra?.startTime) payloadObj.stm = extra.startTime;
  if (extra?.eventCategory) payloadObj.ecat = extra.eventCategory;

  return xorEncrypt(JSON.stringify(payloadObj), STREAM_OBFUSCATION_KEY);
}

/**
 * Decrypts a stream path / channel token from the browser link: play?id=<encrypted_token>
 */
export function decryptStreamPath(token: string): { 
  streamUrl: string; 
  channelId?: string; 
  matchId?: string; 
  name?: string; 
  cookie?: string; 
  group?: string; 
  category?: string;
  keyId?: string;
  key?: string;
  licenseKey?: string;
  logo?: string;
  userAgent?: string;
  referer?: string;
  origin?: string;
  source?: string;
  status?: string;
  startTime?: string;
  eventCategory?: string;
} | null {
  if (!token) return null;
  if (token.startsWith('http://') || token.startsWith('https://')) {
    return { streamUrl: token };
  }
  const lowerToken = token.trim().toLowerCase();
  if (lowerToken.startsWith('tnt-') || lowerToken.startsWith('tnt:') || /^tnt[1-4]$/.test(lowerToken)) {
    const num = lowerToken.replace(/^tnt[:\-_ ]?/i, '') || '1';
    return {
      streamUrl: '',
      channelId: `tnt-${num}`,
      name: `TNT SPORTS ${num}`,
      group: 'TNT Sports',
      category: 'TNT Sports',
      source: 'tntsports'
    };
  }

  if (lowerToken.startsWith('fc-') || lowerToken.startsWith('fc:') || lowerToken.startsWith('fancode-') || lowerToken.startsWith('fancode:')) {
    const fcMatchId = token.trim().replace(/^fancode[-_:]?|^fc[-_:]?/i, '');
    return {
      streamUrl: '',
      channelId: `fc-${fcMatchId}`,
      matchId: fcMatchId,
      name: `FanCode Match ${fcMatchId}`,
      group: 'FC',
      category: 'FC',
      source: 'fc'
    };
  }

  if (lowerToken.startsWith('sliv-') || lowerToken.startsWith('sliv:') || lowerToken.startsWith('sonyliv-') || lowerToken.startsWith('sonyliv:')) {
    const slivMatchId = token.trim().replace(/^sonyliv[-_:]?(?:event[-_:]?)?|^sliv[-_:]?/i, '');
    return {
      streamUrl: '',
      channelId: `sonyliv-event-${slivMatchId}`,
      matchId: slivMatchId,
      name: `Sony Liv Match ${slivMatchId}`,
      group: 'Sony Liv',
      category: 'Sony Liv',
      source: 'sonyliv'
    };
  }

  const decrypted = xorDecrypt(token, STREAM_OBFUSCATION_KEY);
  if (!decrypted) return null;

  if (decrypted.toLowerCase().startsWith('tnt:') || decrypted.toLowerCase().startsWith('tnt-') || /^tnt[1-4]$/i.test(decrypted)) {
    const num = decrypted.replace(/^tnt[:\-_ ]?/i, '') || '1';
    return {
      streamUrl: '',
      channelId: `tnt-${num}`,
      name: `TNT SPORTS ${num}`,
      group: 'TNT Sports',
      category: 'TNT Sports',
      source: 'tntsports'
    };
  }

  if (decrypted.toLowerCase().startsWith('fc:') || decrypted.toLowerCase().startsWith('fancode:') || decrypted.toLowerCase().startsWith('fc-')) {
    const payloadStr = decrypted.replace(/^fancode:|^fc:|^fc-/i, '').trim();
    if (payloadStr.startsWith('u:')) {
      const rawUrl = payloadStr.substring(2);
      const fullUrl = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
      return {
        streamUrl: fullUrl,
        channelId: `fc-${Date.now()}`,
        name: '🔴 [LIVE] FanCode Match',
        group: 'FC',
        category: 'FC',
        source: 'fc'
      };
    }
    const matchId = payloadStr;
    return {
      streamUrl: '',
      channelId: `fc-${matchId}`,
      matchId: matchId,
      name: `FanCode Match ${matchId}`,
      group: 'FC',
      category: 'FC',
      source: 'fc'
    };
  }

  if (decrypted.toLowerCase().startsWith('sliv:') || decrypted.toLowerCase().startsWith('sonyliv:') || decrypted.toLowerCase().startsWith('sliv-')) {
    const payloadStr = decrypted.replace(/^sonyliv:|^sliv:|^sliv-/i, '').trim();
    if (payloadStr.startsWith('u:')) {
      const rawUrl = payloadStr.substring(2);
      const fullUrl = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`;
      return {
        streamUrl: fullUrl,
        channelId: `sonyliv-${Date.now()}`,
        name: '🔴 [LIVE] Sony Liv Match',
        group: 'Sony Liv',
        category: 'Sony Liv',
        source: 'sonyliv'
      };
    }
    const matchId = payloadStr;
    return {
      streamUrl: '',
      channelId: `sonyliv-event-${matchId}`,
      matchId: matchId,
      name: `Sony Liv Match ${matchId}`,
      group: 'Sony Liv',
      category: 'Sony Liv',
      source: 'sonyliv'
    };
  }

  try {
    const parsed = JSON.parse(decrypted);
    if (parsed && (parsed.u || parsed.id)) {
      return {
        streamUrl: parsed.u || '',
        channelId: parsed.id || '',
        matchId: parsed.mid || '',
        name: parsed.n || '',
        cookie: parsed.c || '',
        group: parsed.g || '',
        category: parsed.cat || '',
        keyId: parsed.kid || '',
        key: parsed.k || '',
        licenseKey: parsed.lic || '',
        logo: parsed.logo || '',
        userAgent: parsed.ua || '',
        referer: parsed.ref || '',
        origin: parsed.ori || '',
        source: parsed.src || '',
        status: parsed.st || '',
        startTime: parsed.stm || '',
        eventCategory: parsed.ecat || ''
      };
    }
  } catch {
    if (decrypted.startsWith('http://') || decrypted.startsWith('https://')) {
      return { streamUrl: decrypted };
    }
  }
  return null;
}

export function maskStreamUrl(
  rawUrl: string,
  options: {
    cookie?: string;
    referer?: string;
    userAgent?: string;
    origin?: string;
    isMpd?: boolean;
    ttlMs?: number;
  } = {}
): string {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;

  if (
    rawUrl.includes('/api/live/chunk.bin') || 
    rawUrl.includes('/api/live/chunk.ts') || 
    rawUrl.includes('/api/live/chunk.m3u8') || 
    rawUrl.includes('/api/live/buffer.bin') ||
    rawUrl.includes('premiumplugxproxy.lovable.app') ||
    rawUrl.includes('m3u8-player-ashen.vercel.app') ||
    rawUrl.includes('yashlivetv.fun')
  ) {
    return rawUrl;
  }

  if (rawUrl.includes('yashlivetv.fun')) {
    const m = rawUrl.match(/[?&]url=([^&]+)/);
    if (m) {
      try {
        rawUrl = decodeURIComponent(m[1]);
      } catch {
        rawUrl = m[1];
      }
    }
  }

  const payload = JSON.stringify({
    u: rawUrl,
    c: options.cookie || '',
    r: options.referer || '',
    a: options.userAgent || '',
    o: options.origin || '',
    m: options.isMpd ? 1 : 0,
    exp: Date.now() + (options.ttlMs || 15 * 60 * 1000)
  });

  const lowerUrl = rawUrl.toLowerCase();
  let lowerPath = lowerUrl.split('?')[0];
  try {
    lowerPath = new URL(rawUrl).pathname.toLowerCase();
  } catch {}
  const isTs = /\.(ts|m4s|m4a|m4v|cmfv|cmfa|mp4|aac|mp3|key)(\b|$)/i.test(lowerPath);
  const isM3u8 = !isTs && (lowerPath.includes('.m3u8') || lowerPath.endsWith('.m3u') || lowerUrl.includes('.m3u8'));
  const ext = isM3u8 ? 'm3u8' : (isTs ? 'ts' : 'bin');
  const token = xorEncrypt(payload, STREAM_OBFUSCATION_KEY);
  return `/api/live/chunk.${ext}?d=${token}`;
}
