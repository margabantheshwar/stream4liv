const STREAM_OBFUSCATION_KEY = 'streamlive_v8_sec_key_99218';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers': '*',
  'X-Content-Type-Options': 'nosniff',
};

function xorEncrypt(str: string, key = STREAM_OBFUSCATION_KEY): string {
  const bytes = new TextEncoder().encode(str);
  let res = '';
  for (let i = 0; i < bytes.length; i++) {
    res += String.fromCharCode(bytes[i] ^ (key.charCodeAt(i % key.length) & 0xff));
  }
  return btoa(res).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function xorDecrypt(b64: string, key = STREAM_OBFUSCATION_KEY): string {
  try {
    let base64 = b64.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    let latin = '';
    for (let i = 0; i < raw.length; i++) {
      const byte = raw.charCodeAt(i) ^ (key.charCodeAt(i % key.length) & 0xff);
      bytes[i] = byte;
      latin += String.fromCharCode(byte);
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return latin;
    }
  } catch {
    return '';
  }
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

function processFancodeUrl(url: string): string {
  if (!url) return '';
  let cleanUrl = String(url).trim().replace(/___/g, '://');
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
  cleanUrl = cleanUrl
    .replace(/^https?:\/\/yashlivetv\.fun\/fancode\.php\?url=/, '')
    .replace(/^https?:\/\/yashlivetv\.fun\/sony\.php\?url=/, '')
    .replace(/^https:\/\/m3u8-player-ashen\.vercel\.app\/api\/live-proxy\?url=/, '')
    .replace(/^https:\/\/premiumplugxproxy\.lovable\.app\/api\/proxy\?u=/, '')
    .replace(/in-ak-flive\.akamaized\.net/gi, 'in-mc-flive.fancode.com')
    .replace(/[a-zA-Z0-9-]+\.akamaized\.net/gi, 'in-mc-flive.fancode.com');
  return cleanUrl;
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

function maskUrlForProxy(rawUrl: string, cookie = '', referer = '', userAgent = '', origin = ''): string {
  const payload = JSON.stringify({
    u: rawUrl,
    c: cookie,
    r: referer,
    a: userAgent,
    o: origin,
    exp: Date.now() + 30 * 60 * 1000,
  });
  const lower = rawUrl.toLowerCase();
  let lowerPath = lower.split('?')[0];
  try {
    lowerPath = new URL(rawUrl).pathname.toLowerCase();
  } catch {}
  const isTs = /\.(ts|m4s|m4a|m4v|cmfv|cmfa|mp4|aac|mp3|key)(\b|$)/i.test(lowerPath);
  const isM3u8 = !isTs && (lowerPath.includes('.m3u8') || lowerPath.endsWith('.m3u') || lower.includes('.m3u8'));
  const ext = isM3u8 ? 'm3u8' : isTs ? 'ts' : 'bin';
  return `/api/live/chunk.${ext}?d=${xorEncrypt(payload, STREAM_OBFUSCATION_KEY)}`;
}

function rewritePlainSlivManifest(content: string, baseUrl: string): string {
  const baseObj = new URL(baseUrl);
  const resolveToSliv = (ref: string) => {
    try {
      const resolved = new URL(ref, baseObj).toString();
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
          return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${resolveToSliv(uri)}"`);
        }
        return line;
      }
      return resolveToSliv(trimmed);
    })
    .join('\n');
}

function rewriteM3u8Manifest(
  content: string,
  baseUrl: string,
  cookie = '',
  referer = '',
  userAgent = '',
  origin = ''
): string {
  const baseObj = new URL(baseUrl);
  const resolveAndMask = (ref: string) => {
    try {
      const resolved = new URL(ref, baseObj).toString();
      return maskUrlForProxy(resolved, cookie, referer, userAgent, origin);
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
          return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${resolveAndMask(uri)}"`);
        }
        return line;
      }
      return resolveAndMask(trimmed);
    })
    .join('\n');
}

function unwrapProxyTarget(rawTarget: string): string {
  let targetUrl = rawTarget;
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
  return targetUrl;
}

const HOTSTAR_PLAYLIST_URL = 'https://premiumplugx.com/notimp/hot/hot.php?playlist=1';
let cachedHotstarCookie = '';
let lastHotstarCookieFetch = 0;

function isTokenExpired(cookieStr?: string | null, marginSeconds = 30): boolean {
  if (!cookieStr) return true;
  const m = cookieStr.match(/exp=(\d+)/);
  if (m && m[1]) {
    return Date.now() >= parseInt(m[1], 10) * 1000 - marginSeconds * 1000;
  }
  return false;
}

async function fetchFreshHotstarCookie(force = false): Promise<string> {
  const now = Date.now();
  if (!force && cachedHotstarCookie && !isTokenExpired(cachedHotstarCookie, 30) && now - lastHotstarCookieFetch < 60_000) {
    return cachedHotstarCookie;
  }
  try {
    const res = await fetch(`${HOTSTAR_PLAYLIST_URL}&_=${now}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: '*/*',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const text = await res.text();
      const m = text.match(/((?:__hdnea__|hdnea|hdntl)=[^&#\s"';\r\n]+)/i);
      if (m && m[1] && !isTokenExpired(m[1], 30)) {
        cachedHotstarCookie = m[1];
        lastHotstarCookieFetch = Date.now();
        return cachedHotstarCookie;
      }
    }
  } catch {}
  return cachedHotstarCookie;
}

export default async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') {
    return new Response('', { status: 200, headers: CORS_HEADERS });
  }

  const urlObj = new URL(request.url);
  const pathname = urlObj.pathname;

  if (pathname.startsWith('/api/fc-master') || pathname.startsWith('/api/fancode-master')) {
    const target = processFancodeUrl(urlObj.searchParams.get('url') || '');
    if (!target || !isSafeProxyUrl(target)) {
      return new Response('Invalid FanCode URL', {
        status: 400,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS_HEADERS },
      });
    }
    if (/(1080p|720p|540p|480p|360p|240p)(?:\.|%2e)m3u8/i.test(target)) {
      const getVariant = (resName: string) => {
        const variantUrl = target
          .replace(/(1080p|720p|540p|480p|360p|240p)\.m3u8/gi, `${resName}.m3u8`)
          .replace(/(1080p|720p|540p|480p|360p|240p)%2Em3u8/gi, `${resName}%2Em3u8`);
        return `/api/fancode-proxy?url=${encodeURIComponent(variantUrl)}`;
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
        getVariant('240p'),
      ].join('\n');
      return new Response(masterM3u8, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          ...CORS_HEADERS,
        },
      });
    }
    try {
      let res = await fetch(target, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: 'https://www.fancode.com/',
          Origin: 'https://www.fancode.com',
          Accept: '*/*',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 403) {
        const altRes = await fetch(target, {
          headers: {
            'User-Agent': 'ReactNativeVideo/9.11.1 (Linux;Android 13) AndroidXMedia3/1.6.1',
            Referer: 'https://www.fancode.com/',
            Origin: 'https://www.fancode.com',
            Accept: '*/*',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(10000),
        });
        if (altRes.ok || altRes.status < 400) {
          res = altRes;
        }
      }
      const text = await res.text();
      const rewritten = text.includes('#EXTM3U')
        ? rewriteM3u8Manifest(text, res.url || target, '', 'https://www.fancode.com/', 'Mozilla/5.0', 'https://www.fancode.com')
        : text;
      return new Response(rewritten, {
        status: res.status,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          ...CORS_HEADERS,
        },
      });
    } catch (err: any) {
      return new Response(`Upstream FanCode error: ${err?.message || 'timeout'}`, {
        status: 502,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS_HEADERS },
      });
    }
  }

  const token = urlObj.searchParams.get('d') || urlObj.searchParams.get('token') || urlObj.searchParams.get('data') || '';
  let targetUrl = '';
  let cookie = '';
  let referer = '';
  let userAgent =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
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
    return new Response('Missing target media parameter', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS_HEADERS },
    });
  }

  targetUrl = unwrapProxyTarget(targetUrl);

  if (
    pathname.startsWith('/api/fancode-proxy') ||
    pathname.startsWith('/api/fc-proxy') ||
    targetUrl.includes('fancode.com') ||
    targetUrl.includes('flive')
  ) {
    targetUrl = processFancodeUrl(targetUrl);
  }

  if (!isSafeProxyUrl(targetUrl)) {
    return new Response('Forbidden: Invalid target URL', {
      status: 403,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS_HEADERS },
    });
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
    if (!cookie || isTokenExpired(cookie, 30)) {
      const freshCookie = await fetchFreshHotstarCookie(false);
      if (freshCookie) cookie = freshCookie;
    }
  }

  const headers: Record<string, string> = {
    'User-Agent': userAgent,
    Accept: '*/*',
  };
  if (cookie) headers['Cookie'] = cookie;
  if (referer) headers['Referer'] = referer;
  if (origin) headers['Origin'] = origin;

  const lower = targetUrl.toLowerCase();
  let lowerPath = lower.split('?')[0];
  try {
    lowerPath = new URL(targetUrl).pathname.toLowerCase();
  } catch {}

  const isMediaSegment = /\.(ts|m4s|m4a|m4v|cmfv|cmfa|mp4|aac|mp3|webm|ogg|vtt|key|png|jpg|jpeg|gif)(\b|$)/i.test(
    lowerPath
  );
  const isMpd = !isMediaSegment && (lowerPath.endsWith('.mpd') || lower.includes('.mpd') || lower.includes('wdvlive'));
  const isM3u8 =
    !isMediaSegment &&
    !isMpd &&
    (lowerPath.includes('.m3u8') || lowerPath.endsWith('.m3u') || lower.includes('.m3u8') || lowerPath.includes('/hls/'));

  const rangeHdr = request.headers.get('range');
  if (!isM3u8 && !isMpd && rangeHdr) {
    headers['Range'] = rangeHdr;
  }

  try {
    const fetchOpts: RequestInit = {
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    };

    let upstream = await fetch(targetUrl, fetchOpts);

    // For Hotstar 403/475: try refreshing cookie and enforcing Virat UA once
    if (isHotstarTarget && (upstream.status === 403 || upstream.status === 475)) {
      const fresh = await fetchFreshHotstarCookie(true);
      if (fresh) {
        cookie = fresh;
        headers['Cookie'] = fresh;
      }
      headers['User-Agent'] = 'Virat';
      userAgent = 'Virat';
      const retryHs = await fetch(targetUrl, { ...fetchOpts, headers: { ...headers } });
      if (retryHs.ok || retryHs.status < 400) {
        upstream = retryHs;
      }
    }

    // Retry without Origin header if CDN rejects Origin with 403 or 475
    if ((upstream.status === 403 || upstream.status === 475) && headers['Origin']) {
      const noOriginHeaders = { ...headers };
      delete noOriginHeaders['Origin'];
      const retry = await fetch(targetUrl, {
        ...fetchOpts,
        headers: noOriginHeaders,
      });
      if (retry.ok || retry.status < 400) {
        upstream = retry;
      }
    }

    // For non-Hotstar streams returning 403/406 to Mozilla UA, retry with LibVLC UA
    if (!isHotstarTarget && (upstream.status === 403 || upstream.status === 406) && userAgent.startsWith('Mozilla/')) {
      const vlcHeaders = { ...headers, 'User-Agent': 'VLC/3.0.20 LibVLC/3.0.20' };
      const vlcRetry = await fetch(targetUrl, { ...fetchOpts, headers: vlcHeaders });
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
          const altRes = await fetch(altUrl, fetchOpts);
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
    const finalIsM3u8 =
      !isMediaSegment &&
      !finalIsMpd &&
      (isM3u8 || upstreamCt.includes('mpegurl') || finalUpstreamUrl.includes('.m3u8'));

    if (finalIsMpd) {
      const xml = await upstream.text();
      const body = xml.includes('<MPD') ? rewriteMpdManifest(xml, upstream.url || targetUrl) : xml;
      return new Response(body, {
        status: upstream.status,
        headers: {
          'Content-Type': 'application/dash+xml; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          ...CORS_HEADERS,
        },
      });
    }

    if (finalIsM3u8) {
      const buf = new Uint8Array(await upstream.arrayBuffer());
      const decoder = new TextDecoder('utf-8', { fatal: false });
      const headText = decoder.decode(buf.subarray(0, 128)).trimStart();
      const isActuallyPlaylist = headText.includes('#EXTM3U') || headText.includes('#EXTINF:');
      const isBinaryPayload =
        !isActuallyPlaylist &&
        (buf[0] === 0x47 ||
          upstreamCt.includes('video/') ||
          upstreamCt.includes('audio/') ||
          upstreamCt.includes('octet-stream'));

      if (isBinaryPayload) {
        return new Response(buf, {
          status: upstream.status,
          headers: {
            'Content-Type': upstreamCt && !upstreamCt.includes('text/html') ? upstreamCt : 'video/mp2t',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            ...CORS_HEADERS,
          },
        });
      }

      const m3u8 = decoder.decode(buf);
      const isPlainSlivProxy = pathname.startsWith('/api/sliv-stream');
      const body = isActuallyPlaylist
        ? (isPlainSlivProxy
            ? rewritePlainSlivManifest(m3u8, upstream.url || targetUrl)
            : rewriteM3u8Manifest(m3u8, upstream.url || targetUrl, cookie, referer, userAgent, origin))
        : m3u8;

      return new Response(body, {
        status: upstream.status,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          ...CORS_HEADERS,
        },
      });
    }

    const ct =
      upstream.headers.get('content-type') ||
      (lower.includes('.m4s') || lower.includes('.cmfv') || lower.includes('.cmfa')
        ? 'video/iso.segment'
        : lower.includes('.mp4')
        ? 'video/mp4'
        : lower.includes('.ts')
        ? 'video/mp2t'
        : 'application/octet-stream');

    const outHeaders: Record<string, string> = {
      'Content-Type': ct,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      ...CORS_HEADERS,
    };
    const contentRange = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');
    const contentLength = upstream.headers.get('content-length');
    const contentEncoding = upstream.headers.get('content-encoding');
    if (contentRange) outHeaders['Content-Range'] = contentRange;
    if (acceptRanges) outHeaders['Accept-Ranges'] = acceptRanges;
    if (contentLength && !contentEncoding) outHeaders['Content-Length'] = contentLength;

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch (err: any) {
    return new Response(`Stream proxy error: ${err?.message || 'Upstream failed'}`, {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS_HEADERS },
    });
  }
};
