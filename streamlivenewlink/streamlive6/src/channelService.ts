import { Channel } from './types';
import { isBrokenOttLogoUrl } from './utils/ottPosterResolver';

export function base64ToHex(base64: string): string {
  if (!base64) return '';
  try {
    let normalized = base64.replace(/-/g, '+').replace(/_/g, '/');
    while (normalized.length % 4 !== 0) normalized += '=';
    const binary = typeof atob === 'function' 
      ? atob(normalized) 
      : Buffer.from(normalized, 'base64').toString('binary');
    let hex = '';
    for (let i = 0; i < binary.length; i++) {
      const code = binary.charCodeAt(i);
      hex += code.toString(16).padStart(2, '0');
    }
    return hex.toLowerCase();
  } catch {
    return '';
  }
}

export function sanitizeDrmPart(val?: string | null): string {
  const s = String(val || '').trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || lower === 'none' || lower === '0' || /^0+$/.test(lower)) {
    return '';
  }
  return s;
}

export function unwrapWorkerProxyUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.hostname.endsWith('.workers.dev') &&
      parsed.pathname.replace(/\/+$/, '') === '/proxy'
    ) {
      const inner = parsed.searchParams.get('url') || parsed.searchParams.get('u');
      if (inner && /^https?:\/\//i.test(inner.trim())) {
        return inner.trim();
      }
    }
  } catch {}
  return rawUrl;
}

export function processSonyLivUrl(url: string): string {
  if (!url) return '';
  let cleanUrl = String(url).trim().replace(/___/g, '://');

  // Strip if already wrapped with proxy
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

  if (cleanUrl.includes('live-proxy?url=') || cleanUrl.includes('stream-proxy?url=')) {
    const m = cleanUrl.match(/(?:live-proxy|stream-proxy)\?url=([^&]+)/);
    if (m) {
      try {
        cleanUrl = decodeURIComponent(m[1]);
      } catch {
        cleanUrl = m[1];
      }
    }
  }

  // Strip duplicate or legacy proxy prefixes
  while (
    cleanUrl.startsWith('https://yashlivetv.fun/sony.php?url=') ||
    cleanUrl.startsWith('https://yashlivetv.fun/fancode.php?url=') ||
    cleanUrl.startsWith('http://yashlivetv.fun/sony.php?url=') ||
    cleanUrl.startsWith('http://yashlivetv.fun/fancode.php?url=') ||
    cleanUrl.startsWith('https://m3u8-player-ashen.vercel.app/api/live-proxy?url=') ||
    cleanUrl.startsWith('https://premiumplugxproxy.lovable.app/api/proxy?u=') ||
    cleanUrl.startsWith('/api/stream-proxy?url=')
  ) {
    cleanUrl = cleanUrl
      .replace(/^https?:\/\/yashlivetv\.fun\/sony\.php\?url=/, '')
      .replace(/^https?:\/\/yashlivetv\.fun\/fancode\.php\?url=/, '')
      .replace(/^https:\/\/m3u8-player-ashen\.vercel\.app\/api\/live-proxy\?url=/, '')
      .replace(/^https:\/\/premiumplugxproxy\.lovable\.app\/api\/proxy\?u=/, '')
      .replace(/^\/api\/stream-proxy\?url=/, '');
  }

  return cleanUrl;
}

export function parseSonyLivJson(data: any): Channel[] {
  if (!data) return [];
  const matches = Array.isArray(data.matches) ? data.matches : (Array.isArray(data) ? data : []);
  if (!Array.isArray(matches) || matches.length === 0) return [];

  // ONLY return live events in Sony Liv (exclude upcoming/ended matches)
  const liveMatches = matches.filter((m: any) => Boolean(m.isLive));
  if (liveMatches.length === 0) return [];

  return liveMatches
    .map((m: any, idx: number) => {
      const rawName = String(m.match_name || m.event_name || `Sony Liv Event ${idx + 1}`).trim();
      const contentId = String(m.contentId || idx + 1);
      const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
      const id = `sonyliv-event-${idx + 1}-${slug || contentId}`;
      const rawStreamUrl = String(m.dai_url || m.video_url || m.pub_url || m.stream_url || m.url || '').trim();
      if (!rawStreamUrl) return null;
      const logo = String(m.src || '');
      const event_category = String(m.event_category || 'Sports').trim();

      let language = 'English';
      const langCode = String(m.audioLanguageName || '').toUpperCase();
      if (langCode === 'ENG' || langCode.includes('ENG')) language = 'English';
      else if (langCode === 'HIN' || langCode.includes('HIN')) language = 'Hindi';
      else if (langCode === 'TAM' || langCode.includes('TAM')) language = 'Tamil';
      else if (langCode === 'TEL' || langCode.includes('TEL')) language = 'Telugu';
      else if (langCode === 'KAN' || langCode.includes('KAN')) language = 'Kannada';
      else if (langCode === 'MAL' || langCode.includes('MAL')) language = 'Malayalam';
      else if (langCode === 'BEN' || langCode.includes('BEN')) language = 'Bengali';

      return {
        id,
        match_id: id,
        contentId: m.contentId ? String(m.contentId).trim() : '',
        name: rawName,
        stream_url: rawStreamUrl,
        url: rawStreamUrl,
        logo,
        category: 'Sony Liv',
        group: 'Sony Liv',
        event_category,
        language,
        status: 'LIVE',
        source: 'sonyliv',
        broadcast_channel: String(m.broadcast_channel || '')
      };
    })
    .filter(Boolean) as Channel[];
}

export function parseSonyLivM3U(m3uText: string): Channel[] {
  if (!m3uText || typeof m3uText !== 'string') return [];
  const lines = m3uText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const channels: Channel[] = [];
  let currentExtInf: { logo: string; group: string; name: string } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXTINF:')) {
      const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/);
      const groupTitleMatch = line.match(/group-title="([^"]*)"/);

      let name = '';
      const lastQuoteIdx = line.lastIndexOf('"');
      if (lastQuoteIdx !== -1) {
        const afterQuote = line.substring(lastQuoteIdx + 1).trim();
        if (afterQuote.startsWith(',')) {
          name = afterQuote.substring(1).trim();
        } else if (afterQuote) {
          name = afterQuote;
        }
      }
      if (!name) {
        const commaIdx = line.indexOf(',');
        if (commaIdx !== -1) {
          name = line.substring(commaIdx + 1).trim();
        }
      }

      currentExtInf = {
        logo: tvgLogoMatch ? tvgLogoMatch[1] : '',
        group: groupTitleMatch ? groupTitleMatch[1].replace(/^sonyliv-?/i, '') : 'Sports',
        name: name || 'Sony Liv Match'
      };
    } else if (line.startsWith('http://') || line.startsWith('https://')) {
      const rawStreamUrl = line;
      const rawName = currentExtInf?.name || `Sony Liv Match ${channels.length + 1}`;
      const logo = currentExtInf?.logo || '';
      const eventCategory = currentExtInf?.group || 'Sports';

      // Detect language from title
      let language = 'English';
      const upperName = rawName.toUpperCase();
      if (upperName.includes('[ENG]') || upperName.includes('ENG')) language = 'English';
      else if (upperName.includes('[TAM]') || upperName.includes('TAMIL')) language = 'Tamil';
      else if (upperName.includes('[TEL]') || upperName.includes('TELUGU')) language = 'Telugu';
      else if (upperName.includes('[KAN]') || upperName.includes('KANNADA')) language = 'Kannada';
      else if (upperName.includes('[HIN]') || upperName.includes('HINDI')) language = 'Hindi';
      else if (upperName.includes('[MAL]') || upperName.includes('MALAYALAM')) language = 'Malayalam';
      else if (upperName.includes('[BEN]') || upperName.includes('BENGALI')) language = 'Bengali';

      const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const uniqueId = `sonyliv-event-${channels.length + 1}-${slug.slice(0, 30)}`;
      const proxiedUrl = processSonyLivUrl(rawStreamUrl);

      channels.push({
        id: uniqueId,
        match_id: uniqueId,
        name: rawName,
        stream_url: proxiedUrl,
        url: proxiedUrl,
        logo,
        category: 'Sony Liv',
        group: 'Sony Liv',
        event_category: eventCategory || 'Sports',
        language,
        status: 'LIVE',
        source: 'sonyliv',
        referer: 'https://www.sonyliv.com/',
        origin: 'https://www.sonyliv.com',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      });

      currentExtInf = null;
    }
  }

  return channels;
}

export function parseSonyM3U(m3uText: string): Channel[] {
  if (!m3uText || typeof m3uText !== 'string') return [];
  const lines = m3uText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const channels: Channel[] = [];
  const usedIds = new Set<string>();
  let currentExtInf: { tvgId: string; logo: string; group: string; name: string } | null = null;
  let currentCookie = '';
  let currentUserAgent = '';
  let currentReferer = '';
  let currentOrigin = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXTINF:')) {
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/);
      const tvgNameMatch = line.match(/tvg-name="([^"]*)"/);
      const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/);
      const groupTitleMatch = line.match(/group-title="([^"]*)"/);

      let name = '';
      const commaIdx = line.indexOf(',');
      if (commaIdx !== -1) {
        name = line.substring(commaIdx + 1).trim();
      }
      if (!name && tvgNameMatch) {
        name = tvgNameMatch[1].trim();
      }

      currentExtInf = {
        tvgId: tvgIdMatch ? tvgIdMatch[1] : '',
        logo: tvgLogoMatch ? tvgLogoMatch[1] : '',
        group: groupTitleMatch ? groupTitleMatch[1] : 'Entertainment',
        name: name || 'Sony Channel'
      };
    } else if (line.startsWith('#EXTVLCOPT:http-cookie=')) {
      currentCookie = line.replace('#EXTVLCOPT:http-cookie=', '').trim();
    } else if (line.startsWith('#EXTVLCOPT:http-user-agent=')) {
      currentUserAgent = line.replace('#EXTVLCOPT:http-user-agent=', '').trim();
    } else if (line.startsWith('#EXTVLCOPT:http-referrer=')) {
      currentReferer = line.replace('#EXTVLCOPT:http-referrer=', '').trim();
    } else if (line.startsWith('#EXTHTTP:')) {
      try {
        const httpJson = JSON.parse(line.replace('#EXTHTTP:', '').trim());
        if (httpJson['Cookie']) currentCookie = httpJson['Cookie'];
        if (httpJson['User-Agent']) currentUserAgent = httpJson['User-Agent'];
        if (httpJson['Referrer']) currentReferer = httpJson['Referrer'];
        if (httpJson['Origin']) currentOrigin = httpJson['Origin'];
      } catch {}
    } else if (line.startsWith('http://') || line.startsWith('https://')) {
      const rawStreamUrl = line;
      const rawName = currentExtInf?.name || `Sony Channel ${channels.length + 1}`;
      const cleanName = rawName.replace(/\s*BROWSERPLAY/gi, '').trim() || rawName;
      const rawTvgId = (currentExtInf?.tvgId || cleanName).toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^-|-$/g, '');
      const logo = currentExtInf?.logo || '';
      const eventCategory = currentExtInf?.group || 'Entertainment';

      // Detect language
      let language = 'Hindi';
      const lName = cleanName.toLowerCase();
      if (lName.includes('marathi')) language = 'Marathi';
      else if (lName.includes('aath') || lName.includes('bengali')) language = 'Bengali';
      else if (lName.includes('kannada')) language = 'Kannada';
      else if (lName.includes('pix') || lName.includes('bbc') || lName.includes('earth') || lName.includes('ten 1') || lName.includes('ten 2') || lName.includes('ten 5')) language = 'English';

      const baseId = `sony-${rawTvgId || (channels.length + 1)}`;
      let uniqueId = baseId;
      let counter = 1;
      while (usedIds.has(uniqueId)) {
        counter++;
        uniqueId = `${baseId}-${counter}`;
      }
      usedIds.add(uniqueId);

      // Extract cookie from url hdnea param if missing
      let streamCookie = currentCookie;
      if (!streamCookie && rawStreamUrl.includes('hdnea=')) {
        const m = rawStreamUrl.match(/hdnea=([^&]+)/);
        if (m) streamCookie = `hdnea=${m[1]}`;
      }

      channels.push({
        id: uniqueId,
        match_id: uniqueId,
        name: cleanName,
        stream_url: rawStreamUrl,
        url: rawStreamUrl,
        logo,
        category: 'Sony',
        group: 'Sony',
        event_category: eventCategory,
        language,
        status: 'LIVE',
        source: 'sony',
        cookie: streamCookie,
        referer: currentReferer || 'https://www.sonyliv.com/',
        origin: currentOrigin || 'https://www.sonyliv.com',
        userAgent: currentUserAgent || 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
      });

      currentExtInf = null;
      currentCookie = '';
      currentUserAgent = '';
      currentReferer = '';
      currentOrigin = '';
    }
  }

  return channels;
}

const extractPrimeServerUrl = (field: unknown): string => {
  if (!field) return '';
  if (typeof field === 'string') {
    const trimmed = field.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : '';
  }
  if (typeof field === 'object' && field !== null) {
    const map = field as Record<string, unknown>;
    const preferredServers = [
      'Amazon Server',
      'Akamai Server',
      'Fistly Server',
      'Fastly Server',
      'Cloudfront Server 1',
      'Cloudfront Server 2',
    ];
    for (const key of preferredServers) {
      const val = map[key];
      if (typeof val === 'string' && /^https?:\/\//i.test(val.trim())) {
        return val.trim();
      }
    }
    for (const val of Object.values(map)) {
      if (typeof val === 'string' && /^https?:\/\//i.test(val.trim())) {
        return val.trim();
      }
    }
  }
  return '';
};

export function parsePrimeVideoPayload(raw: unknown): Channel[] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.includes('#EXTM3U') || trimmed.includes('#EXTINF:')) {
      return parseM3U(trimmed, 'SonyLiv X Prime', 'prime-').map((c, idx) => {
        const sUrl = String(c.stream_url || c.url || '').toLowerCase();
        return {
          ...c,
          id: c.id ? (c.id.startsWith('prime-') ? c.id : `prime-${c.id}`) : `prime-${idx + 1}`,
          category: 'SonyLiv X Prime',
          group: 'SonyLiv X Prime',
          source: 'primevideo',
          event_category: 'Sports',
          status: 'LIVE',
          language: c.language || 'English',
          ...(sUrl.includes('.mpd') ? { manifestType: 'mpd' } : {})
        };
      });
    }
    try {
      raw = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }

  if (typeof raw !== 'object' || raw === null) return [];
  const dataObj = raw as any;

  // 1. Matches[] format (sonyliv_X_prime/live.json)
  const rawMatches = Array.isArray(dataObj.Matches)
    ? dataObj.Matches
    : (Array.isArray(dataObj.matches) ? dataObj.matches : null);

  if (rawMatches) {
    const channels: Channel[] = [];
    rawMatches.forEach((m: any, idx: number) => {
      if (!m || typeof m !== 'object') return;
      const title = String(m.title || m.event_name || m.match_name || m.synopsis || `SonyLiv X Prime ${idx + 1}`).trim();
      const matchId = String(m.match_id || m.id || '').trim();
      const streamUrl =
        extractPrimeServerUrl(m.stream_url_alpha) ||
        extractPrimeServerUrl(m.stream_url_bravo) ||
        extractPrimeServerUrl(m.stream_url_beta) ||
        extractPrimeServerUrl(m.stream_url) ||
        extractPrimeServerUrl(m.url);

      const drmKeyRaw = String(m.drm_key || '').trim();
      const drmParts = drmKeyRaw.includes(':') ? drmKeyRaw.split(':') : [];
      const keyId = sanitizeDrmPart(drmParts[0] || m.key_id || m.keyId || m.kid || '');
      const key = sanitizeDrmPart(drmParts[1] || m.key || '');
      const licenseKey = (keyId && key) ? `${keyId}:${key}` : String(m.licenseKey || m.license_key || '').trim();

      const statusUpper = String(m.status || (streamUrl ? 'LIVE' : 'UPCOMING')).toUpperCase();
      const logo = String(m.cover_image || m.image || m.logo || '').trim();
      const startTime = String(m.time || m.startTime || '').trim();
      const cleanIdPart = (matchId || `${idx + 1}`)
        .replace(/^amzn1\.dv\.gti\./i, '')
        .replace(/[^\w-]/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase();

      channels.push({
        id: cleanIdPart ? `prime-${cleanIdPart}` : `prime-${idx + 1}`,
        match_id: matchId || undefined,
        name: title,
        stream_url: streamUrl,
        url: streamUrl,
        logo,
        key_id: keyId,
        keyId,
        key,
        licenseKey,
        category: 'SonyLiv X Prime',
        group: 'SonyLiv X Prime',
        source: 'primevideo',
        event_category: 'Sports',
        status: statusUpper,
        startTime: startTime || undefined,
        language: 'English',
        ...(streamUrl.toLowerCase().includes('.mpd') ? { manifestType: 'mpd' } : {})
      });
    });

    // Place LIVE events first, then UPCOMING/other events
    return channels.sort((a, b) => {
      const aLive = String(a.status || '').toUpperCase() === 'LIVE' ? 0 : 1;
      const bLive = String(b.status || '').toUpperCase() === 'LIVE' ? 0 : 1;
      return aLive - bLive;
    });
  }

  // 2. Legacy primevideoindia.json format (live[] / upcoming[] / array)
  const items: any[] = [
    ...(Array.isArray(dataObj.live) ? dataObj.live : []),
    ...(Array.isArray(dataObj.upcoming) ? dataObj.upcoming : []),
    ...(Array.isArray(dataObj) ? dataObj : [])
  ];

  const channels: Channel[] = [];
  items.forEach((p: any, idx: number) => {
    if (!p || typeof p !== 'object') return;
    const pb = p.playback_details || {};
    const urls = Array.isArray(pb.playback_url) ? pb.playback_url : [];
    const firstUrlObj = urls.find((u: any) => u && (u.url || u.link));
    const streamUrl = String(firstUrlObj?.url || firstUrlObj?.link || p.stream_url || p.url || '').trim();
    if (!streamUrl) return;

    const pairs: string[] = Array.isArray(pb.clearkey_pairs)
      ? pb.clearkey_pairs.map((x: any) => String(x || '').trim()).filter((x: string) => x.includes(':'))
      : [];
    const firstPair = pairs[0] ? pairs[0].split(':') : [];
    const keyId = sanitizeDrmPart(firstPair[0] || p.key_id || p.keyId || '');
    const key = sanitizeDrmPart(firstPair[1] || p.key || '');
    const licenseKey = pairs.length > 0 ? pairs.join(',') : (keyId && key ? `${keyId}:${key}` : String(p.licenseKey || ''));

    const meta = p.catalogMetadata || {};
    const title = String(p.title || p.eventTitle || meta.catalog?.title || p.name || `SonyLiv X Prime ${idx + 1}`).trim();
    const logo = String(
      meta.images?.coverImage ||
      p.images?.coverImageFragments?.mediaCentralUrl ||
      meta.images?.boxartImage ||
      p.providerLogoInfo?.imageUrl ||
      p.logo ||
      ''
    ).trim();
    const rawId = String(p.streamId || p.titleId || p.id || `${idx + 1}`)
      .replace(/^amzn1\.dv\.gti\./i, '')
      .replace(/[^\w-]/g, '-')
      .toLowerCase();

    channels.push({
      id: rawId ? `prime-${rawId}` : `prime-${idx + 1}`,
      name: title,
      stream_url: streamUrl,
      url: streamUrl,
      logo,
      key_id: keyId,
      keyId,
      key,
      licenseKey,
      category: 'SonyLiv X Prime',
      group: 'SonyLiv X Prime',
      source: 'primevideo',
      event_category: 'Sports',
      status: String(p.liveSchedule?.status || 'LIVE').toUpperCase(),
      language: String(meta.catalog?.originalLanguages?.[0] || 'English'),
      ...(streamUrl.toLowerCase().includes('.mpd') ? { manifestType: 'mpd' } : {})
    });
  });

  return channels;
}

export const FANCODE_PROXY_PREFIX = "";
export const HOTSTAR_PROXY_PREFIX = "";

export function unwrapHotstarProxyUrl(url: string): string {
  if (!url) return url;
  let cleanUrl = String(url).trim().replace(/___/g, '://');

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

  while (
    cleanUrl.startsWith('https://premiumplugxproxy.lovable.app/api/proxy?u=') ||
    cleanUrl.startsWith('https://m3u8-player-ashen.vercel.app/api/live-proxy?url=') ||
    cleanUrl.startsWith('/api/stream-proxy?url=') ||
    cleanUrl.startsWith('/api/live-proxy?url=') ||
    cleanUrl.startsWith('https://yashlivetv.fun/sony.php?url=') ||
    cleanUrl.startsWith('https://yashlivetv.fun/fancode.php?url=') ||
    cleanUrl.startsWith('http://yashlivetv.fun/sony.php?url=') ||
    cleanUrl.startsWith('http://yashlivetv.fun/fancode.php?url=')
  ) {
    cleanUrl = cleanUrl
      .replace(/^https:\/\/premiumplugxproxy\.lovable\.app\/api\/proxy\?u=/, '')
      .replace(/^https:\/\/m3u8-player-ashen\.vercel\.app\/api\/live-proxy\?url=/, '')
      .replace(/^\/api\/stream-proxy\?url=/, '')
      .replace(/^\/api\/live-proxy\?url=/, '')
      .replace(/^https?:\/\/yashlivetv\.fun\/(?:sony|fancode)\.php\?url=/, '');
  }

  try {
    if (cleanUrl.startsWith('http%3A%2F%2F') || cleanUrl.startsWith('https%3A%2F%2F')) {
      cleanUrl = decodeURIComponent(cleanUrl);
    }
  } catch {}

  if (cleanUrl.includes('|cookie=') || cleanUrl.includes('?|') || cleanUrl.includes('&|')) {
    cleanUrl = cleanUrl.replace(/[?&]?\|.*$/, '');
  }

  cleanUrl = cleanUrl.replace(/[?&](referer|origin|user-agent)=[^&]*/gi, '');
  return cleanUrl;
}

export function processHotstarUrl(url: string): string {
  if (!url) return url;
  const cleanUrl = unwrapHotstarProxyUrl(url);
  if (!HOTSTAR_PROXY_PREFIX || !/^https?:\/\//i.test(cleanUrl)) {
    return cleanUrl;
  }
  return `${HOTSTAR_PROXY_PREFIX}${cleanUrl}`;
}

export function unwrapFancodeProxyUrl(url: string): string {
  if (!url) return url;
  let cleanUrl = String(url).trim().replace(/___/g, '://');

  // Unwrap vk10.lovable.app/api/public/proxy?u= if already wrapped so re-processing stays idempotent
  while (cleanUrl.includes('vk10.lovable.app/api/public/proxy?u=')) {
    const idx = cleanUrl.indexOf('vk10.lovable.app/api/public/proxy?u=');
    cleanUrl = cleanUrl.substring(idx + 'vk10.lovable.app/api/public/proxy?u='.length);
    try {
      if (cleanUrl.startsWith('http%3A') || cleanUrl.startsWith('https%3A')) {
        cleanUrl = decodeURIComponent(cleanUrl);
      }
    } catch {}
  }

  // Strip all legacy proxy prefixes (yashlivetv.fun, etc.)
  while (
    cleanUrl.startsWith('https://yashlivetv.fun/sony.php?url=') ||
    cleanUrl.startsWith('https://yashlivetv.fun/fancode.php?url=') ||
    cleanUrl.startsWith('http://yashlivetv.fun/sony.php?url=') ||
    cleanUrl.startsWith('http://yashlivetv.fun/fancode.php?url=') ||
    cleanUrl.startsWith('https://premiumplugxproxy.lovable.app/api/proxy?u=')
  ) {
    cleanUrl = cleanUrl
      .replace(/^https?:\/\/yashlivetv\.fun\/sony\.php\?url=/, '')
      .replace(/^https?:\/\/yashlivetv\.fun\/fancode\.php\?url=/, '')
      .replace(/^https:\/\/premiumplugxproxy\.lovable\.app\/api\/proxy\?u=/, '');
  }

  // If query parameters from the proxy are still appended, unwrap if needed
  if (cleanUrl.includes('yashlivetv.fun/fancode.php?url=')) {
    cleanUrl = cleanUrl.replace(/https?:\/\/yashlivetv\.fun\/fancode\.php\?url=/, '');
  }
  if (cleanUrl.includes('yashlivetv.fun/sony.php?url=')) {
    cleanUrl = cleanUrl.replace(/https?:\/\/yashlivetv\.fun\/sony\.php\?url=/, '');
  }

  // If wrapped in an older proxy or /api/fancode-master, unwrap to the underlying stream link
  if (cleanUrl.includes('/api/fancode-master')) {
    const match = cleanUrl.match(/url=([^&]+)/);
    if (match) {
      try {
        cleanUrl = decodeURIComponent(match[1]);
      } catch {}
    }
  }

  // Decode if double-encoded
  try {
    if (cleanUrl.startsWith('http%3A%2F%2F') || cleanUrl.startsWith('https%3A%2F%2F')) {
      cleanUrl = decodeURIComponent(cleanUrl);
    }
  } catch {}

  // Normalize akamaized.net host to in-mc-flive.fancode.com
  cleanUrl = cleanUrl.replace(/in-ak-flive\.akamaized\.net/gi, 'in-mc-flive.fancode.com')
                    .replace(/[a-zA-Z0-9-]+\.akamaized\.net/gi, 'in-mc-flive.fancode.com');

  return cleanUrl;
}

export function processFancodeUrl(url: string): string {
  if (!url) return url;
  const cleanUrl = unwrapFancodeProxyUrl(url);

  if (!FANCODE_PROXY_PREFIX || !/^https?:\/\//i.test(cleanUrl)) {
    return cleanUrl;
  }

  return `${FANCODE_PROXY_PREFIX}${encodeURIComponent(cleanUrl)}`;
}

export function createFancodeMasterPlaylist(cleanTargetUrl: string): string {
  if (!cleanTargetUrl) return '';
  const getVariant = (res: string) => {
    return cleanTargetUrl
      .replace(/(1080p|720p|540p|480p|360p|240p)\.m3u8/g, `${res}.m3u8`)
      .replace(/(1080p|720p|540p|480p|360p|240p)%2Em3u8/gi, `${res}%2Em3u8`);
  };

  return `#EXTM3U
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
}

export function createSonyLivMasterPlaylist(cleanTargetUrl: string): string {
  if (!cleanTargetUrl) return '';
  const getVariant = (bitrate: number) => {
    return cleanTargetUrl
      .replace(/master_\d+\.m3u8/g, `master_${bitrate}.m3u8`)
      .replace(/master%5F\d+\.m3u8/gi, `master%5F${bitrate}.m3u8`);
  };

  return `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-INDEPENDENT-SEGMENTS
#EXT-X-STREAM-INF:BANDWIDTH=4963232,AVERAGE-BANDWIDTH=4963232,RESOLUTION=1920x1080,FRAME-RATE=50.000,NAME="1080p Full HD (50fps)"
${getVariant(4500)}
#EXT-X-STREAM-INF:BANDWIDTH=4204904,AVERAGE-BANDWIDTH=4204904,RESOLUTION=1920x1080,FRAME-RATE=25.000,NAME="1080p Full HD"
${getVariant(3800)}
#EXT-X-STREAM-INF:BANDWIDTH=3387496,AVERAGE-BANDWIDTH=3387496,RESOLUTION=1280x720,FRAME-RATE=25.000,NAME="720p HD (High)"
${getVariant(3000)}
#EXT-X-STREAM-INF:BANDWIDTH=2365768,AVERAGE-BANDWIDTH=2365768,RESOLUTION=1280x720,FRAME-RATE=25.000,NAME="720p HD"
${getVariant(2000)}
#EXT-X-STREAM-INF:BANDWIDTH=1344040,AVERAGE-BANDWIDTH=1344040,RESOLUTION=960x540,FRAME-RATE=25.000,NAME="540p"
${getVariant(1000)}
#EXT-X-STREAM-INF:BANDWIDTH=833160,AVERAGE-BANDWIDTH=833160,RESOLUTION=640x360,FRAME-RATE=25.000,NAME="360p"
${getVariant(500)}
`;
}

export function isOttChannel(channel: Channel): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const grp = String(channel.group || '').toLowerCase();
  const cat = String(channel.category || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return src === 'ott' || id.startsWith('ott-') || grp === 'ott' || cat === 'ott';
}

export function parseOttM3U(m3uText: string): Channel[] {
  const lines = m3uText.split(/\r?\n/);
  const channels: Channel[] = [];
  const usedIds = new Set<string>();

  let currentKeyId = '';
  let currentKey = '';
  let currentLicenseKey = '';
  let currentLogo = '';
  let currentGroup = '';
  let currentName = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#KODIPROP:inputstream.adaptive.license_key=')) {
      const val = line.substring('#KODIPROP:inputstream.adaptive.license_key='.length).trim();
      if (val.includes(':')) {
        const parts = val.split(':');
        currentKeyId = parts[0].trim();
        currentKey = parts[1].trim();
        currentLicenseKey = val;
      }
    } else if (line.startsWith('#EXTINF:')) {
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/);
      const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/);
      const groupTitleMatch = line.match(/group-title="([^"]*)"/);
      const tvgNameMatch = line.match(/tvg-name="([^"]*)"/);

      let name = '';
      const lastQuoteIdx = line.lastIndexOf('"');
      if (lastQuoteIdx !== -1) {
        const afterQuote = line.substring(lastQuoteIdx + 1).trim();
        if (afterQuote.startsWith(',')) {
          name = afterQuote.substring(1).trim();
        } else if (afterQuote) {
          name = afterQuote;
        }
      }
      if (!name) {
        const commaIdx = line.indexOf(',');
        if (commaIdx !== -1) {
          name = line.substring(commaIdx + 1).trim();
        }
      }
      if (!name && tvgNameMatch) {
        name = tvgNameMatch[1].trim();
      }

      currentName = name || 'Movie';
      currentLogo = tvgLogoMatch ? tvgLogoMatch[1] : '';
      currentGroup = groupTitleMatch ? groupTitleMatch[1] : 'OTT';
    } else if (line.startsWith('http://') || line.startsWith('https://')) {
      const streamUrl = line;
      const platform = currentGroup || 'OTT';
      const rawNameId = currentName.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
      const baseId = `ott-${platform.toLowerCase().replace(/[^a-z0-9]/g, '')}-${rawNameId}`;
      let uniqueId = baseId;
      let counter = 1;
      while (usedIds.has(uniqueId)) {
        counter++;
        uniqueId = `${baseId}-${counter}`;
      }
      usedIds.add(uniqueId);

      channels.push({
        id: uniqueId,
        name: currentName,
        group: 'OTT',
        category: 'OTT',
        event_category: platform,
        stream_url: streamUrl,
        url: streamUrl,
        logo: isBrokenOttLogoUrl(currentLogo) ? '' : currentLogo,
        key_id: currentKeyId,
        keyId: currentKeyId,
        key: currentKey,
        licenseKey: currentLicenseKey || (currentKeyId && currentKey ? `${currentKeyId}:${currentKey}` : ''),
        source: 'ott',
        status: 'VOD'
      });

      currentKeyId = '';
      currentKey = '';
      currentLicenseKey = '';
      currentLogo = '';
      currentGroup = '';
      currentName = '';
    }
  }
  return channels;
}

export function parseM3U(text: string, defaultCategory = '', idPrefix = ''): Channel[] {
  const lines = text.split(/\r?\n/);
  const channels: Channel[] = [];
  const usedIds = new Set<string>();

  let currentKeyId = '';
  let currentKey = '';
  let currentLicenseKey = '';
  let currentCookie = '';
  let currentUserAgent = '';
  let currentReferer = '';
  let currentOrigin = '';
  let currentExtInf: { id: string; logo: string; category: string; name: string; language?: string; region?: string } | null = null;

  for (let line of lines) {
    line = line.trim();
    if (!line) continue;

    if (line.startsWith('#EXTHTTP:')) {
      try {
        const json = JSON.parse(line.replace('#EXTHTTP:', '').trim());
        if (json.Cookie || json.cookie) currentCookie = json.Cookie || json.cookie;
        if (json.Origin || json.origin) currentOrigin = json.Origin || json.origin;
        if (json.Referer || json.referer) currentReferer = json.Referer || json.referer;
        if (json['User-Agent'] || json['user-agent']) currentUserAgent = json['User-Agent'] || json['user-agent'];
      } catch {}
    } else if (line.startsWith('#KODIPROP:inputstream.adaptive.license_key=') || line.startsWith('#KODIPROP:license_key=')) {
      const val = line.substring(line.indexOf('=') + 1).trim();
      if (val.startsWith('{')) {
        try {
          const parsed = JSON.parse(val);
          if (parsed.keys && parsed.keys[0]) {
            currentKeyId = sanitizeDrmPart(base64ToHex(parsed.keys[0].kid || ''));
            currentKey = sanitizeDrmPart(base64ToHex(parsed.keys[0].k || ''));
            currentLicenseKey = (currentKeyId && currentKey) ? `${currentKeyId}:${currentKey}` : '';
          }
        } catch {}
      } else if (/^https?:\/\//i.test(val)) {
        currentKeyId = '';
        currentKey = '';
        currentLicenseKey = val;
      } else if (val.includes(':')) {
        const firstPair = val.split(',')[0].trim();
        const parts = firstPair.split(':');
        currentKeyId = sanitizeDrmPart(parts[0]);
        currentKey = sanitizeDrmPart(parts[1]);
        currentLicenseKey = (currentKeyId && currentKey) ? val : '';
      } else {
        currentKey = sanitizeDrmPart(val);
        currentLicenseKey = currentKey;
      }
    } else if (line.startsWith('#KODIPROP:inputstream.adaptive.stream_headers=')) {
      const hdrStr = line.substring(line.indexOf('=') + 1).trim();
      const segs = hdrStr.split('&');
      for (const seg of segs) {
        const eqIdx = seg.indexOf('=');
        if (eqIdx === -1) continue;
        const k = seg.substring(0, eqIdx).trim().toLowerCase();
        const v = seg.substring(eqIdx + 1).trim();
        if (!v) continue;
        if (k === 'cookie' && !currentCookie) currentCookie = v;
        else if ((k === 'user-agent' || k === 'useragent') && !currentUserAgent) currentUserAgent = v;
        else if ((k === 'referer' || k === 'referrer') && !currentReferer) currentReferer = v;
        else if (k === 'origin' && !currentOrigin) currentOrigin = v;
      }
    } else if (line.startsWith('#EXTVLCOPT:http-cookie=')) {
      currentCookie = line.replace('#EXTVLCOPT:http-cookie=', '').trim();
    } else if (line.startsWith('#EXTVLCOPT:http-user-agent=')) {
      currentUserAgent = line.replace('#EXTVLCOPT:http-user-agent=', '').trim();
    } else if (line.startsWith('#EXTVLCOPT:http-referrer=') || line.startsWith('#EXTVLCOPT:http-referer=')) {
      currentReferer = line.replace(/#EXTVLCOPT:http-referr?er=/, '').trim();
    } else if (line.startsWith('#EXTVLCOPT:http-extra-headers=')) {
      const extra = line.replace('#EXTVLCOPT:http-extra-headers=', '').trim();
      if (/^origin:/i.test(extra) && !currentOrigin) {
        currentOrigin = extra.replace(/^origin:\s*/i, '').trim();
      }
    } else if (line.startsWith('#EXTINF:')) {
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/);
      const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/);
      const groupTitleMatch = line.match(/group-title="([^"]*)"/);
      const tvgNameMatch = line.match(/tvg-name="([^"]*)"/);
      const tvgLangMatch = line.match(/tvg-language="([^"]*)"/);
      const tvgRegionMatch = line.match(/tvg-region="([^"]*)"/);

      let name = '';
      const lastQuoteIdx = line.lastIndexOf('"');
      if (lastQuoteIdx !== -1) {
        const afterQuote = line.substring(lastQuoteIdx + 1).trim();
        if (afterQuote.startsWith(',')) {
          name = afterQuote.substring(1).trim();
        } else if (afterQuote) {
          name = afterQuote;
        }
      }
      if (!name) {
        const commaIdx = line.indexOf(',');
        if (commaIdx !== -1) {
          name = line.substring(commaIdx + 1).trim();
        }
      }
      if (!name && tvgNameMatch) {
        name = tvgNameMatch[1].trim();
      }

      currentExtInf = {
        id: tvgIdMatch ? tvgIdMatch[1] : (tvgNameMatch ? tvgNameMatch[1] : ''),
        logo: tvgLogoMatch ? tvgLogoMatch[1] : '',
        category: groupTitleMatch ? groupTitleMatch[1] : defaultCategory,
        name: name || 'Channel',
        language: tvgLangMatch ? tvgLangMatch[1] : '',
        region: tvgRegionMatch ? tvgRegionMatch[1] : ''
      };
    } else if (line.startsWith('http://') || line.startsWith('https://')) {
      let streamUrl = line;
      if (streamUrl.includes('|')) {
        const pipeIdx = streamUrl.indexOf('|');
        const pipeTail = streamUrl.substring(pipeIdx + 1);
        streamUrl = streamUrl.substring(0, pipeIdx);
        pipeTail.split(/[|&]/).forEach(seg => {
          const eqIdx = seg.indexOf('=');
          if (eqIdx === -1) return;
          const k = seg.substring(0, eqIdx).trim().toLowerCase();
          const v = seg.substring(eqIdx + 1).trim();
          if (k === 'cookie' && v) currentCookie = v;
          else if ((k === 'user-agent' || k === 'useragent') && v) currentUserAgent = v;
          else if ((k === 'referer' || k === 'referrer') && v) currentReferer = v;
          else if (k === 'origin' && v) currentOrigin = v;
        });
      }

      // Check for inline DRM parameter in URL (e.g. ?|drmScheme=clearkey&drmLicense=keyId:key)
      if (streamUrl.includes('drmLicense=')) {
        const drmMatch = streamUrl.match(/drmLicense=([0-9a-fA-F]+):([0-9a-fA-F]+)/);
        if (drmMatch) {
          if (!currentKeyId) currentKeyId = drmMatch[1];
          if (!currentKey) currentKey = drmMatch[2];
        }
        // strip inline drm param from stream url
        streamUrl = streamUrl.split('?|drmScheme=')[0].split('|drmScheme=')[0];
      }
      streamUrl = unwrapWorkerProxyUrl(streamUrl);

      const rawName = (currentExtInf && currentExtInf.name) || `Channel ${channels.length + 1}`;
      const rawTvgId = (currentExtInf && currentExtInf.id) ? currentExtInf.id.replace(/[^\w-]/g, '-').toLowerCase() : '';
      const rawNameId = rawName.replace(/[^\w-]/g, '-').toLowerCase();
      const baseId = rawTvgId 
        ? `${idPrefix}${rawTvgId}-${rawNameId || channels.length + 1}`
        : `${idPrefix}${rawNameId || channels.length + 1}`;

      let uniqueId = baseId;
      let counter = 1;
      while (usedIds.has(uniqueId)) {
        counter++;
        uniqueId = `${baseId}-${counter}`;
      }
      usedIds.add(uniqueId);

      const logo = (currentExtInf && currentExtInf.logo) || '';
      const category = (currentExtInf && currentExtInf.category) || defaultCategory || 'General';
      const expMatch = (currentCookie || '').match(/exp=(\d+)/);

      channels.push({
        id: uniqueId,
        raw_id: (currentExtInf && currentExtInf.id) || '',
        name: rawName,
        group: category,
        stream_url: streamUrl,
        url: streamUrl,
        cookie: currentCookie,
        cookie_expires: expMatch ? expMatch[1] : '',
        key_id: currentKeyId,
        keyId: currentKeyId,
        key: currentKey,
        licenseKey: currentLicenseKey || (currentKeyId && currentKey ? `${currentKeyId}:${currentKey}` : ''),
        ...( /^https?:\/\//i.test(currentLicenseKey) ? { licenseUrl: currentLicenseKey, license_url: currentLicenseKey } : {} ),
        logo,
        category,
        language: currentExtInf?.language || '',
        region: currentExtInf?.region || '',
        userAgent: currentUserAgent,
        referer: currentReferer,
        origin: currentOrigin
      });

      currentKeyId = '';
      currentKey = '';
      currentLicenseKey = '';
      currentCookie = '';
      currentUserAgent = '';
      currentReferer = '';
      currentOrigin = '';
      currentExtInf = null;
    }
  }

  return channels;
}

export function parseHotstarM3U(content: string): Channel[] {
  if (!content || typeof content !== 'string') return [];
  const raw = parseM3U(content, '', 'hotstar-');
  const usedIds = new Set<string>();

  const sourceRows = raw.filter((c) => Boolean(c.stream_url || c.url));

  return sourceRows
    .map((c, idx) => {
      const rawUrl = String(c.stream_url || c.url || '').trim();
      const cleanName = String(c.name || `Hotstar Channel ${idx + 1}`).trim();
      const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      let uniqueId = `hotstar-${slug || idx + 1}`;
      let counter = 1;
      while (usedIds.has(uniqueId)) {
        counter++;
        uniqueId = `hotstar-${slug || idx + 1}-${counter}`;
      }
      usedIds.add(uniqueId);

      const lowerUrl = rawUrl.toLowerCase();
      const lowerName = cleanName.toLowerCase();
      let language = c.language || '';
      if (!language) {
        if (lowerName.includes('tamil') || lowerName.includes('vijay')) language = 'Tamil';
        else if (lowerName.includes('telugu') || lowerName.includes('maa')) language = 'Telugu';
        else if (lowerName.includes('malayalam') || lowerName.includes('asianet')) language = 'Malayalam';
        else if (lowerName.includes('kannada') || lowerName.includes('suvarna')) language = 'Kannada';
        else if (lowerName.includes('bangla') || lowerName.includes('bengali') || lowerName.includes('jalsha')) language = 'Bengali';
        else if (lowerName.includes('marathi') || lowerName.includes('pravah')) language = 'Marathi';
        else if (lowerName.includes('gujarati')) language = 'Gujarati';
        else if (lowerName.includes('english') || lowerName.includes('select') || lowerName.includes('infinity') || lowerName.includes('disney') || lowerName.includes('espn')) language = 'English';
        else if (lowerName.includes('hindi')) language = 'Hindi';
      }

      const isMpd = lowerUrl.includes('.mpd');
      const referer = c.referer || 'https://www.hotstar.com/';
      const origin = c.origin || 'https://www.hotstar.com';
      const userAgent = c.userAgent || 'Hotstar;in.startv.hotstar/25.02.24.8.11169@Premium Plugx(Android/15)';
      const processedUrl = processHotstarUrl(rawUrl);

      return {
        ...c,
        id: uniqueId,
        name: cleanName,
        stream_url: processedUrl,
        url: processedUrl,
        event_category: c.category || c.group || '',
        category: 'Hotstar',
        group: 'Hotstar',
        source: 'hotstar',
        status: 'LIVE',
        language,
        manifestType: isMpd ? 'mpd' : 'hls',
        referer,
        origin,
        userAgent,
        cookie: c.cookie || ''
      };
    });
}

export function isJioStbChannel(channel?: Partial<Channel>): boolean {
  if (!channel) return false;
  const id = String(channel.id || '').toLowerCase();
  const src = String((channel as any).source || '').toLowerCase();
  return src === 'jiostb' || id.startsWith('jiostb-');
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

export function parseJioPlusData(data: any): Channel[] {
  if (!data || (typeof data === 'string' && data.trim().startsWith('<'))) return [];
  let rawList: any[] = [];
  if (Array.isArray(data)) {
    rawList = data;
  } else if (Array.isArray(data?.successful_results)) {
    rawList = data.successful_results.filter(
      (item: any) => item && item.final_url && String(item.status || 'success').toLowerCase() === 'success'
    );
  } else if (Array.isArray(data?.channels)) {
    rawList = data.channels;
  }
  if (!Array.isArray(rawList) || rawList.length === 0) return [];

  const usedIds = new Set<string>();

  return rawList.map((c: any, idx: number) => {
    const rawId = String(c?.id ?? c?.channel_id ?? (idx + 1)).trim();
    const name = String(c?.name || c?.channel_name || c?.title || `Jio Channel ${rawId}`).trim();
    let stream_url = String(c?.final_url || c?.stream_url || c?.url || '').trim();
    if (/^http:\/\/sflex\.fun\//i.test(stream_url)) {
      stream_url = stream_url.replace(/^http:\/\//i, 'https://');
    }

    const pairMap = new Map<string, string>();
    const addPair = (rawKid?: any, rawK?: any) => {
      const cleanKid = sanitizeDrmPart(rawKid);
      const cleanK = sanitizeDrmPart(rawK);
      if (cleanKid && cleanK && !pairMap.has(cleanKid)) {
        pairMap.set(cleanKid, cleanK);
      }
    };

    if (Array.isArray(c?.keys)) {
      for (const kObj of c.keys) {
        addPair(kObj?.keyId || kObj?.key_id || kObj?.kid, kObj?.key || kObj?.k || kObj?.key_val);
      }
    }
    if (Array.isArray(c?.sportlink)) {
      for (const pairStr of c.sportlink) {
        if (typeof pairStr === 'string' && pairStr.includes(':')) {
          const [kId, kVal] = pairStr.split(':');
          addPair(kId, kVal);
        }
      }
    }
    addPair(c?.key_id || c?.keyId, c?.key || c?.key_val);

    const sportlinkPairs = Array.from(pairMap.entries()).map(([kId, kVal]) => `${kId}:${kVal}`);
    const firstPair = sportlinkPairs[0] ? sportlinkPairs[0].split(':') : [];
    const key_id = firstPair[0] || '';
    const key = firstPair[1] || '';
    const licenseKey = sportlinkPairs.join(',');

    let cookie = String(c?.cookie || '').trim();
    if (!cookie && stream_url) {
      const inlineMatch = stream_url.match(/((?:__hdnea__|hdnea|hdntl)=[^&#\s"';]+)/i);
      if (inlineMatch) cookie = inlineMatch[1];
    }
    const expMatch = cookie.match(/exp=(\d+)/);
    const cookie_expires = expMatch ? expMatch[1] : (c?.cookie_expire ? String(c.cookie_expire) : '');
    const explicitLang = String(c?.language || '').trim();
    const language = explicitLang || detectChannelLanguage(name);
    const rawSubCategory = String(c?.category || c?.group || '').trim();
    const subCategory = (rawSubCategory && rawSubCategory.toLowerCase() !== 'jio stb') ? rawSubCategory : '';

    const baseId = rawId ? `jiostb-${rawId}` : `jiostb-${idx + 1}`;
    let uniqueId = baseId;
    let counter = 1;
    while (usedIds.has(uniqueId)) {
      counter++;
      uniqueId = `${baseId}-${counter}`;
    }
    usedIds.add(uniqueId);

    return {
      id: uniqueId,
      raw_id: rawId,
      name,
      stream_url,
      url: stream_url,
      logo: String(c?.logo || '').trim(),
      cookie,
      cookie_expires,
      key_id,
      keyId: key_id,
      key,
      licenseKey,
      sportlink: sportlinkPairs,
      category: 'Jio STB',
      group: 'Jio STB',
      ...(subCategory ? { event_category: subCategory } : {}),
      source: 'jiostb',
      language,
      userAgent: 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv',
      is_stb: true
    };
  }).filter(c => c.name && c.stream_url);
}

export function mergeJioStbChannelLists(primary: any[], secondary: any[]): any[] {
  const combined = [...(Array.isArray(primary) ? primary : []), ...(Array.isArray(secondary) ? secondary : [])];
  if (combined.length === 0) return [];

  const getExp = (ch: any): number => {
    const str = String(ch?.cookie || ch?.url || ch?.stream_url || '');
    const m = str.match(/exp=(\d+)/);
    return m && m[1] ? parseInt(m[1], 10) : 0;
  };
  const isSflex = (ch: any): boolean => /sflex\.fun/i.test(String(ch?.stream_url || ch?.url || ''));
  const normName = (s?: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const collectPairs = (ch: any): string[] => {
    const map = new Map<string, string>();
    const add = (kId?: string, kVal?: string) => {
      const s1 = sanitizeDrmPart(kId);
      const s2 = sanitizeDrmPart(kVal);
      if (s1 && s2 && !map.has(s1)) map.set(s1, s2);
    };
    if (Array.isArray(ch?.sportlink)) {
      for (const p of ch.sportlink) {
        if (typeof p === 'string' && p.includes(':')) {
          const [k1, k2] = p.split(':');
          add(k1, k2);
        }
      }
    }
    if (typeof ch?.licenseKey === 'string' && ch.licenseKey.includes(':')) {
      for (const chunk of ch.licenseKey.split(',')) {
        const [k1, k2] = chunk.split(':');
        add(k1, k2);
      }
    }
    add(ch?.key_id || ch?.keyId, ch?.key);
    return Array.from(map.entries()).map(([k1, k2]) => `${k1}:${k2}`);
  };

  const mergedByKey = new Map<string, any>();
  const rawIdToKey = new Map<string, string>();
  const nameToKey = new Map<string, string>();

  for (const item of combined) {
    if (!item || !item.stream_url) continue;
    const rawId = String(item.raw_id || '').trim().toLowerCase();
    const nk = normName(item.name);
    const existingKey = (rawId && rawIdToKey.get(rawId)) || (nk && nameToKey.get(nk)) || '';
    const existing = existingKey ? mergedByKey.get(existingKey) : null;

    if (!existing) {
      const key = rawId ? `id:${rawId}` : `name:${nk || item.id}`;
      mergedByKey.set(key, { ...item });
      if (rawId && !rawIdToKey.has(rawId)) rawIdToKey.set(rawId, key);
      if (nk && !nameToKey.has(nk)) nameToKey.set(nk, key);
      continue;
    }

    const existingSflex = isSflex(existing);
    const incomingSflex = isSflex(item);
    const existingExp = getExp(existing);
    const incomingExp = getExp(item);
    const useIncomingStream =
      (existingSflex && !incomingSflex) ||
      (!incomingSflex && incomingExp > existingExp);

    const mergedPairs = collectPairs(item).length > collectPairs(existing).length
      ? collectPairs({ ...existing, sportlink: [...collectPairs(item), ...collectPairs(existing)] })
      : collectPairs({ ...existing, sportlink: [...collectPairs(existing), ...collectPairs(item)] });
    const first = mergedPairs[0] ? mergedPairs[0].split(':') : [];

    mergedByKey.set(existingKey, {
      ...existing,
      stream_url: useIncomingStream ? item.stream_url : existing.stream_url,
      url: useIncomingStream ? item.url : existing.url,
      cookie: useIncomingStream ? (item.cookie || existing.cookie) : (existing.cookie || item.cookie),
      cookie_expires: useIncomingStream ? (item.cookie_expires || existing.cookie_expires) : (existing.cookie_expires || item.cookie_expires),
      logo: existing.logo || item.logo || '',
      language: existing.language || item.language || 'Hindi',
      event_category: existing.event_category || item.event_category || '',
      key_id: first[0] || existing.key_id || item.key_id || '',
      keyId: first[0] || existing.keyId || item.keyId || '',
      key: first[1] || existing.key || item.key || '',
      licenseKey: mergedPairs.join(','),
      sportlink: mergedPairs
    });
  }

  return Array.from(mergedByKey.values());
}

export function parseJioStbM3U(text: string): Channel[] {
  if (!text || typeof text !== 'string') return [];
  const lines = text.split(/\r?\n/);
  const channels: Channel[] = [];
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
      if (!language) {
        language = detectChannelLanguage(name);
      }

      const expMatch = currentCookie.match(/exp=(\d+)/);
      const cookieExpires = expMatch ? expMatch[1] : '';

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
      currentCookie = '';
      currentReferer = '';
      currentOrigin = '';
      currentUserAgent = 'JioTVPlus/2.8.4_2076/PlugX(PlugX;JioSTB) JioTvPlus-AndroidTv';
      currentExtInf = null;
    }
  }

  // Upgrade expired cookies on Jio streams using fresh wildcard cookie from the playlist
  const nowSec = Math.floor(Date.now() / 1000);
  const freshWildcardCookie = channels.find(c => {
    const ck = String(c.cookie || '');
    if (!ck.includes('acl=/*')) return false;
    const m = ck.match(/exp=(\d+)/);
    return !m || Number(m[1]) > nowSec + 30;
  })?.cookie || '';

  if (freshWildcardCookie) {
    const freshExpMatch = freshWildcardCookie.match(/exp=(\d+)/);
    const freshExp = freshExpMatch ? freshExpMatch[1] : '';
    for (const ch of channels) {
      const ck = String(ch.cookie || '');
      const m = ck.match(/exp=(\d+)/);
      const isExp = Boolean(m && Number(m[1]) <= nowSec + 30);
      const lowerUrl = String(ch.stream_url || ch.url || '').toLowerCase();
      if (isExp) {
        if (lowerUrl.includes('jio.com') || lowerUrl.includes('jiotv')) {
          ch.cookie = freshWildcardCookie;
          ch.cookie_expires = freshExp;
        } else {
          ch.cookie = '';
          ch.cookie_expires = '';
        }
      }
    }
  }

  return channels;
}
