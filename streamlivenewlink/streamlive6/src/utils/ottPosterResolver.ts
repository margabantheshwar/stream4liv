export interface OttPosterCacheEntry {
  url: string;
  ts: number;
}

const serverPosterCache = new Map<string, OttPosterCacheEntry>();
const serverInFlight = new Map<string, Promise<string>>();

const HIT_TTL_MS = 6 * 60 * 60 * 1000;
const MISS_TTL_MS = 5 * 60 * 1000;

export function isBrokenOttLogoUrl(logo?: string | null): boolean {
  if (!logo || typeof logo !== 'string') return true;
  const trimmed = logo.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return true;
  if (/image-resizer-cloud-api\.akamaized\.net/i.test(trimmed)) return true;
  return false;
}

export function optimizeOttPosterUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let out = rawUrl.trim();
  if (/m\.media-amazon\.com\/images\/M\//i.test(out)) {
    out = out.replace(/\._V1_.*\.(jpg|jpeg|png|webp)$/i, '._V1_UX420_.$1');
  }
  if (/mzstatic\.com\/image\/thumb\//i.test(out)) {
    out = out.replace(/\/\d+x\d+bb\.(jpg|jpeg|png|webp)$/i, '/400x400bb.$1');
  }
  return out;
}

function normalizeTitle(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeCompact(s: string): string {
  return normalizeTitle(s).replace(/\s+/g, '');
}

export function buildOttTitleCandidates(rawTitle: string): string[] {
  const clean = String(rawTitle || '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(4k|uhd|hd|hq|tamil|telugu|malayalam|kannada|hindi|dubbed)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];

  const list: string[] = [];
  const dashJoined = clean.replace(/\s+-\s+/g, ' ').replace(/\s+/g, ' ').trim();
  if (dashJoined) list.push(dashJoined);
  if (clean !== dashJoined) list.push(clean);

  // For subtitles like "See - Saw Twisted Balance of Life", keep first 2 words ("See Saw") before falling back to before ":"/"-"
  const joinedWords = dashJoined.split(' ').filter(Boolean);
  if (clean.includes(' - ') && joinedWords.length >= 3) {
    list.push(joinedWords.slice(0, 2).join(' '));
  }

  const beforeColon = clean.split(/[:|]/)[0].trim();
  if (beforeColon && !list.includes(beforeColon)) list.push(beforeColon);

  const beforeDash = clean.split(/\s+-\s+/)[0].trim();
  if (beforeDash && beforeDash.length >= 4 && !list.includes(beforeDash)) {
    list.push(beforeDash);
  }

  return Array.from(new Set(list));
}

function scoreTitleMatch(candidateTitle: string, resultTitle: string, meta?: { qid?: string; year?: number; stars?: string }): number {
  const targetNorm = normalizeTitle(candidateTitle);
  const targetCompact = normalizeCompact(candidateTitle);
  const resNorm = normalizeTitle(resultTitle);
  const resCompact = normalizeCompact(resultTitle);
  if (!targetNorm || !resNorm) return -1;

  let score = 0;
  if (resCompact === targetCompact) {
    score += 120;
  } else if (resNorm.startsWith(targetNorm) || targetNorm.startsWith(resNorm)) {
    const lenRatio = Math.min(targetNorm.length, resNorm.length) / Math.max(targetNorm.length, resNorm.length, 1);
    if (lenRatio < 0.45) return -1;
    score += 70 + lenRatio * 20;
  } else {
    const tWords = new Set(targetNorm.split(' ').filter(Boolean));
    const rWords = resNorm.split(' ').filter(Boolean);
    const overlap = rWords.filter(w => tWords.has(w)).length;
    const ratio = overlap / Math.max(tWords.size, rWords.length, 1);
    if (ratio < 0.6) return -1;
    score += ratio * 65;
  }

  if (meta?.qid === 'movie') score += 20;
  else if (meta?.qid === 'tvMovie' || meta?.qid === 'tvSeries' || meta?.qid === 'tvMiniSeries') score += 10;

  if (meta?.year && meta.year >= 2015) score += 8;
  if (meta?.stars && /tam|tel|mal|kan|hin|vijay|ajith|sethupathi|dhanush|suriya|karthi|sivakarthikeyan|rajini|kamal|vikram|nayanthara|trisha|dhanush|india/i.test(meta.stars)) {
    score += 15;
  }

  return score;
}

async function queryImdbSuggestion(candidate: string, timeoutMs = 2400): Promise<string> {
  const slug = candidate
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!slug || !/^[a-z0-9]/.test(slug)) return '';

  const slugShort = slug.split('_').slice(0, 3).join('_');
  const queries = slugShort && slugShort !== slug ? [slug, slugShort] : [slug];

  for (const q of queries) {
    try {
      const url = `https://v3.sg.media-imdb.com/suggestion/${q[0]}/${encodeURIComponent(q)}.json`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!res.ok) continue;
      const data = await res.json();
      const items = Array.isArray(data?.d)
        ? data.d.filter(
            (it: any) =>
              it?.i?.imageUrl &&
              (it.qid === 'movie' || it.qid === 'tvMovie' || it.qid === 'tvSeries' || it.qid === 'tvMiniSeries')
          )
        : [];
      let bestUrl = '';
      let bestScore = -1;
      for (const it of items) {
        const s = scoreTitleMatch(candidate, String(it.l || ''), {
          qid: it.qid,
          year: typeof it.y === 'number' ? it.y : undefined,
          stars: String(it.s || '')
        });
        if (s > bestScore) {
          bestScore = s;
          bestUrl = String(it.i.imageUrl || '');
        }
      }
      if (bestUrl && bestScore >= 48) {
        return optimizeOttPosterUrl(bestUrl);
      }
    } catch {}
  }
  return '';
}

async function queryItunesMoviePoster(candidate: string, timeoutMs = 2200): Promise<string> {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(candidate)}&media=movie&country=in&limit=4`;
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return '';
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    let bestUrl = '';
    let bestScore = -1;
    for (const r of results) {
      const art = String(r?.artworkUrl100 || r?.artworkUrl60 || '').trim();
      if (!art) continue;
      const s = scoreTitleMatch(candidate, String(r?.trackName || ''), {
        qid: 'movie',
        year: r?.releaseDate ? parseInt(String(r.releaseDate).slice(0, 4), 10) : undefined
      });
      if (s > bestScore) {
        bestScore = s;
        bestUrl = art;
      }
    }
    if (bestUrl && bestScore >= 48) {
      return optimizeOttPosterUrl(bestUrl);
    }
  } catch {}
  return '';
}

export async function resolveOttMoviePosterServer(rawTitle: string, timeoutMs = 2800): Promise<string> {
  const key = normalizeCompact(rawTitle);
  if (!key) return '';

  const now = Date.now();
  const cached = serverPosterCache.get(key);
  if (cached && now - cached.ts < (cached.url ? HIT_TTL_MS : MISS_TTL_MS)) {
    return cached.url;
  }

  const existing = serverInFlight.get(key);
  if (existing) return existing;

  const task = (async (): Promise<string> => {
    const candidates = buildOttTitleCandidates(rawTitle);
    const deadline = Date.now() + timeoutMs;

    for (const cand of candidates) {
      const rem = deadline - Date.now();
      if (rem < 400) break;
      const imdbUrl = await queryImdbSuggestion(cand, Math.min(rem, 2000));
      if (imdbUrl) {
        serverPosterCache.set(key, { url: imdbUrl, ts: Date.now() });
        return imdbUrl;
      }
    }

    const remItunes = deadline - Date.now();
    if (remItunes >= 500 && candidates[0]) {
      const itunesUrl = await queryItunesMoviePoster(candidates[0], Math.min(remItunes, 1800));
      if (itunesUrl) {
        serverPosterCache.set(key, { url: itunesUrl, ts: Date.now() });
        return itunesUrl;
      }
    }

    serverPosterCache.set(key, { url: '', ts: Date.now() });
    return '';
  })().finally(() => {
    serverInFlight.delete(key);
  });

  serverInFlight.set(key, task);
  return task;
}

export async function resolveOttMoviePostersBatchServer(
  rawTitles: string[],
  maxTitles = 24,
  batchTimeoutMs = 4500
): Promise<Record<string, string>> {
  const uniqueTitles = Array.from(
    new Set(rawTitles.map(t => String(t || '').trim()).filter(Boolean))
  ).slice(0, maxTitles);

  const out: Record<string, string> = {};
  if (uniqueTitles.length === 0) return out;

  const perTitleBudget = Math.min(3200, Math.max(1500, batchTimeoutMs - 300));
  const work = Promise.allSettled(
    uniqueTitles.map(async title => {
      const url = await resolveOttMoviePosterServer(title, perTitleBudget);
      if (url) out[title] = url;
    })
  );

  await Promise.race([
    work,
    new Promise<void>(resolve => setTimeout(resolve, batchTimeoutMs))
  ]);

  return out;
}
