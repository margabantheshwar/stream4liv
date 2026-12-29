import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Channel } from '../types';
import { ensureBackendResolved, getApiUrl, isStaticNoBackend, SPORTS_EVENTS_URLS } from '../data/config';
import { buildSportsEventTargetUrl } from '../utils/streamObfuscator';
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Play,
  Radio,
  RefreshCw,
  Share2,
  Shield,
  Tv,
  Trophy,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SportsGridSkeleton } from './SkeletonLoaders';

export interface SportsStreamItem {
  channel_name: string;
  stream_url: string;
  kid?: string;
  key?: string;
  license_key?: string;
  referer?: string;
  user_agent?: string;
}

export interface SportsMatchItem {
  id?: string;
  status: string;
  Category?: string;
  event_name: string;
  eventInfo?: {
    teamA?: string;
    teamB?: string;
    teamAFlag?: string;
    teamBFlag?: string;
    eventName?: string;
    event_logo?: string;
    startTime?: string;
  };
  streams?: SportsStreamItem[];
}

export interface SportsDataPayload {
  name?: string;
  last_update_time?: string;
  total_matches?: number;
  live_match?: number;
  matches: SportsMatchItem[];
}

interface SportsPageProps {
  onBackToChannels: () => void;
  onPlayChannel: (channel: Channel) => void;
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
}

const SPORTS_DIRECT_URLS = SPORTS_EVENTS_URLS;
const SPORTS_CACHE_KEY = 'streamlive_sports_events_cache_v4';

const cleanSportsStreamUrl = (rawUrl: any): string => {
  const s = String(rawUrl || '').replace(/&amp;/g, '&').trim();
  return s.endsWith('?') ? s.slice(0, -1) : s;
};

const sanitizeSportImageUrl = (rawUrl?: string): string => {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (/^http:\/\/img\.sofascore\.com\//i.test(s)) {
    return s.replace(/^http:\/\//i, 'https://');
  }
  return s;
};

const SportImg: React.FC<{
  src?: string;
  className?: string;
  fallback: React.ReactNode;
}> = ({ src, className = 'w-full h-full object-contain', fallback }) => {
  const cleanSrc = sanitizeSportImageUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(prev => (prev ? false : prev));
  }, [cleanSrc]);

  if (!cleanSrc || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={cleanSrc}
      alt=""
      loading="lazy"
      decoding="async"
      className={className}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
};

const parseDrmPairString = (rawPair: any): { kid?: string; key?: string; license_key?: string } => {
  const s = String(rawPair || '').trim();
  if (!s || !s.includes(':')) return {};
  const [k1, k2] = s.split(':');
  const kid = (k1 || '').trim();
  const key = (k2 || '').trim();
  if (!kid || !key) return {};
  return { kid, key, license_key: `${kid}:${key}` };
};

const inferSportCategoryFromText = (text: string, fallback = 'Sports'): string => {
  const t = text.toLowerCase();
  if (/\b(cricket|ipl|t20|odi|test|bbl|psl|sa20|ilt20|wpl|asia cup|world test|willow|cric)\b/.test(t)) return 'Cricket';
  if (/\b(football|soccer|uefa|champions league|premier league|laliga|la liga|serie a|bundesliga|ligue 1|europa|afc|fifa|world cup|wsl)\b/.test(t)) return 'Football';
  if (/\b(nba|wnbl|basketball|euroleague|fiba)\b/.test(t)) return 'Basketball';
  if (/\b(tennis|atp|wta|wimbledon|grand slam|us open|roland garros)\b/.test(t)) return 'Tennis';
  if (/\b(f1|formula 1|motogp|motorsport|nascar|racing)\b/.test(t)) return 'Motorsports';
  if (/\b(boxing|ufc|mma|wwe|fight)\b/.test(t)) return 'Boxing';
  if (/\b(hockey|nhl|fih)\b/.test(t)) return 'Hockey';
  return fallback;
};

const fnv1aHex = (input: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const slugifyEventTitle = (raw: string): string => {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'event';
};

export const getSportsMatchDisplayTitle = (match: SportsMatchItem): string => {
  const teamA = (match.eventInfo?.teamA || '').trim();
  const teamB = (match.eventInfo?.teamB || '').trim();
  if (teamA && teamB && teamA.toLowerCase() !== teamB.toLowerCase()) {
    return `${teamA} vs ${teamB}`;
  }
  return (match.eventInfo?.eventName || match.event_name || 'Sports Event').trim();
};

export const buildSportsMatchId = (match: SportsMatchItem): string => {
  const title = getSportsMatchDisplayTitle(match);
  const slug = slugifyEventTitle(title);
  const baseKey = [
    match.id || '',
    match.event_name || '',
    match.Category || '',
    match.eventInfo?.eventName || '',
    match.eventInfo?.startTime || ''
  ].join('|');
  return `evt-${slug}-${fnv1aHex(baseKey)}`;
};

export const buildSportsEventShortId = (
  match: SportsMatchItem,
  stream: SportsStreamItem,
  streamIdx = 0
): string => {
  const cleanUrl = cleanSportsStreamUrl(stream.stream_url);
  const streamKey = [
    match.id || '',
    match.event_name || '',
    match.Category || '',
    match.eventInfo?.startTime || '',
    stream.channel_name || `stream-${streamIdx + 1}`,
    cleanUrl
  ].join('|');
  return `se-${fnv1aHex(streamKey)}`;
};

export const buildSportsEventId = (
  match: SportsMatchItem,
  stream: SportsStreamItem,
  streamIdx = 0
): string => {
  const title = getSportsMatchDisplayTitle(match);
  const slug = slugifyEventTitle(title);
  const cleanUrl = cleanSportsStreamUrl(stream.stream_url);
  const streamKey = [
    match.id || '',
    match.event_name || '',
    match.Category || '',
    match.eventInfo?.startTime || '',
    stream.channel_name || `stream-${streamIdx + 1}`,
    cleanUrl
  ].join('|');
  return `sports-evt-${slug}-${fnv1aHex(streamKey)}`;
};

export const buildSportsChannelObj = (
  match: SportsMatchItem,
  stream: SportsStreamItem,
  streamIdx = 0
): Channel => {
  const title = getSportsMatchDisplayTitle(match);
  const cleanUrl = cleanSportsStreamUrl(stream.stream_url);
  const eventId = buildSportsEventId(match, stream, streamIdx);
  const matchId = buildSportsMatchId(match);
  return {
    id: eventId,
    match_id: matchId,
    matchId,
    name: `${title} — ${stream.channel_name || `Stream ${streamIdx + 1}`}`,
    stream_url: cleanUrl,
    url: cleanUrl,
    logo: sanitizeSportImageUrl(match.eventInfo?.event_logo || match.eventInfo?.teamAFlag || ''),
    category: 'Sports',
    group: match.Category || 'Sports Events',
    event_category: match.eventInfo?.eventName || match.Category || 'Sports',
    status: match.status,
    startTime: match.eventInfo?.startTime,
    source: 'sports-events',
    key_id: stream.kid || undefined,
    keyId: stream.kid || undefined,
    key: stream.key || undefined,
    licenseKey: stream.license_key || (stream.kid && stream.key ? `${stream.kid}:${stream.key}` : undefined),
    referer: stream.referer || undefined,
    userAgent: stream.user_agent || undefined
  };
};

export const normalizeSingleSportsFeed = (raw: any): SportsDataPayload | null => {
  if (!raw || typeof raw !== 'object') return null;
  const updatedAt = String(raw.last_updated || raw.last_update_time || raw['last update time'] || raw.HeaderInfo?.Updated || '').trim();

  if (Array.isArray(raw.events)) {
    const matches: SportsMatchItem[] = raw.events.map((ev: any) => {
      const info = ev?.event || {};
      const statusUpper = String(ev?.status || 'UPCOMING').toUpperCase();
      const streams: SportsStreamItem[] = Array.isArray(ev?.streams)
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
              } as SportsStreamItem;
            })
            .filter(Boolean) as SportsStreamItem[]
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
    const liveCount = matches.filter((m) => statusRank(m.status) === 0).length;
    return { name: 'Sports Events', last_update_time: updatedAt, total_matches: matches.length, live_match: liveCount, matches };
  }

  if (Array.isArray(raw.matches)) {
    const matches: SportsMatchItem[] = raw.matches.map((m: any) => {
      if (Array.isArray(m.streams) || m.eventInfo) {
        const cleanedStreams: SportsStreamItem[] = Array.isArray(m.streams)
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
              } as SportsStreamItem;
            })
          : [];
        return {
          ...m,
          status: String(m.status || 'UPCOMING').toUpperCase(),
          streams: cleanedStreams,
        } as SportsMatchItem;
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
      const streams: SportsStreamItem[] = [];
      for (const [label, u] of candidateUrls) {
        const cleanUrl = cleanSportsStreamUrl(u);
        if (cleanUrl && !seenUrls.has(cleanUrl)) {
          seenUrls.add(cleanUrl);
          streams.push({ channel_name: label, stream_url: cleanUrl });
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
    const liveCount = matches.filter((m) => statusRank(m.status) === 0).length;
    return { name: 'Sports Events', last_update_time: updatedAt, total_matches: matches.length, live_match: liveCount, matches };
  }

  if (Array.isArray(raw.Matches)) {
    const matches: SportsMatchItem[] = raw.Matches.map((m: any) => {
      const title = String(m.title || m.synopsis || 'Willow Event').trim();
      const drm = parseDrmPairString(m.drm_key);
      const streams: SportsStreamItem[] = [];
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
    const liveCount = matches.filter((m) => statusRank(m.status) === 0).length;
    return { name: 'Sports Events', last_update_time: updatedAt, total_matches: matches.length, live_match: liveCount, matches };
  }

  if (Array.isArray(raw.live) || Array.isArray(raw.upcoming)) {
    const mapPrimeItem = (p: any, defaultStatus: string): SportsMatchItem => {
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
      const startTime = meta.liveEventDateTime?.startTimeIST || p?.liveSchedule?.timeBadge || '';
      const pb = p?.playback_details || {};
      const pairs = Array.isArray(pb.clearkey_pairs)
        ? pb.clearkey_pairs.map((x: any) => String(x || '').trim()).filter((x: string) => x.includes(':'))
        : [];
      const firstDrm = pairs.length > 0 ? parseDrmPairString(pairs[0]) : {};
      const license_key = pairs.length > 0 ? pairs.join(',') : undefined;
      const urls = Array.isArray(pb.playback_url) ? pb.playback_url : [];
      const streams: SportsStreamItem[] = urls
        .map((uObj: any, idx: number) => {
          const cleanUrl = cleanSportsStreamUrl(uObj?.url || uObj?.link);
          if (!cleanUrl) return null;
          return {
            channel_name: String(uObj?.cdn || `Prime CDN ${idx + 1}`).trim(),
            stream_url: cleanUrl,
            kid: firstDrm.kid,
            key: firstDrm.key,
            license_key,
          } as SportsStreamItem;
        })
        .filter(Boolean) as SportsStreamItem[];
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
    const matches = [...liveItems, ...upcomingItems];
    const liveCount = matches.filter((m) => statusRank(m.status) === 0).length;
    return { name: 'Sports Events', last_update_time: updatedAt, total_matches: matches.length, live_match: liveCount, matches };
  }

  return null;
};

const statusRank = (status?: string) => {
  const s = (status || '').toUpperCase();
  if (s === 'LIVE' || s === 'STARTED') return 0;
  if (s === 'UPCOMING' || s === 'NOT_STARTED') return 1;
  return 2;
};

const SportsPage: React.FC<SportsPageProps> = ({
  onBackToChannels,
  onPlayChannel,
  searchQuery: controlledSearchQuery,
  onSearchQueryChange,
}) => {
  const [payload, setPayload] = useState<SportsDataPayload | null>(() => {
    try {
      sessionStorage.removeItem('streamlive_sports_events_cache_v1');
      sessionStorage.removeItem('streamlive_sports_events_cache_v2');
      sessionStorage.removeItem('streamlive_sports_events_cache_v3');
      const raw = sessionStorage.getItem(SPORTS_CACHE_KEY) || localStorage.getItem(SPORTS_CACHE_KEY);
      if (raw) {
        const parsed = normalizeSingleSportsFeed(JSON.parse(raw));
        if (parsed && Array.isArray(parsed.matches)) return parsed;
      }
    } catch {
      // Ignore storage parse error
    }
    return null;
  });
  const payloadRef = useRef<SportsDataPayload | null>(payload);
  payloadRef.current = payload;
  const [loading, setLoading] = useState<boolean>(() => !payload);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const searchQuery = controlledSearchQuery !== undefined ? controlledSearchQuery : internalSearchQuery;
  const setSearchQuery = useCallback(
    (q: string) => {
      if (onSearchQueryChange) {
        onSearchQueryChange(q);
      } else {
        setInternalSearchQuery(q);
      }
    },
    [onSearchQueryChange]
  );
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'LIVE' | 'UPCOMING' | 'ENDED'>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [activeMatchForStreams, setActiveMatchForStreams] = useState<{
    match: SportsMatchItem;
    index: number;
  } | null>(null);
  const [copiedShareKey, setCopiedShareKey] = useState<string | null>(null);

  const catBarRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateCatScroll = useCallback(() => {
    const el = catBarRef.current;
    if (!el) return;
    const nextLeft = el.scrollLeft > 2;
    const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setCanScrollLeft(prev => (prev === nextLeft ? prev : nextLeft));
    setCanScrollRight(prev => (prev === nextRight ? prev : nextRight));
  }, []);

  const loadSportsEvents = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else if (!payloadRef.current) setLoading(true);
    setError(null);

    try {
      let data: SportsDataPayload | null = null;
      try {
        await ensureBackendResolved();
        if (!isStaticNoBackend()) {
          const apiEndpoint = getApiUrl(`/api/sports-events${force ? '?force=true' : ''}`);
          const res = await fetch(apiEndpoint, { cache: 'no-store' });
          if (res.ok) {
            const normalized = normalizeSingleSportsFeed(await res.json());
            if (normalized && Array.isArray(normalized.matches) && normalized.matches.length > 0) {
              data = normalized;
            }
          }
        }
      } catch {
        // Fall through to direct multi-feed fetch
      }

      if (!data) {
        const results = await Promise.allSettled(
          SPORTS_DIRECT_URLS.map(async (feedUrl) => {
            const sep = feedUrl.includes('?') ? '&' : '?';
            const directRes = await fetch(`${feedUrl}${sep}_=${Date.now()}`, { cache: 'no-store' });
            if (!directRes.ok) throw new Error(`HTTP ${directRes.status}`);
            return normalizeSingleSportsFeed(await directRes.json());
          })
        );
        const allMatches: SportsMatchItem[] = [];
        let latestUpdate = '';
        for (const r of results) {
          if (r.status === 'fulfilled' && r.value) {
            if (r.value.matches.length > 0) {
              allMatches.push(...r.value.matches);
            }
            if (!latestUpdate && r.value.last_update_time) {
              latestUpdate = r.value.last_update_time;
            }
          }
        }
        if (allMatches.length > 0) {
          data = {
            name: 'Sports Events',
            last_update_time: latestUpdate || new Date().toLocaleString(),
            total_matches: allMatches.length,
            live_match: allMatches.filter((m) => statusRank(m.status) === 0).length,
            matches: allMatches,
          };
        }
      }

      if (data) {
        setPayload(data);
        try {
          const serialized = JSON.stringify(data);
          sessionStorage.setItem(SPORTS_CACHE_KEY, serialized);
          localStorage.setItem(SPORTS_CACHE_KEY, serialized);
        } catch {
          // Ignore quota errors
        }
      } else {
        setError('Unable to load sports events.');
      }
    } catch (err: any) {
      if (!payloadRef.current) {
        setError(err?.message || 'Failed to fetch sports events.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSportsEvents(false);
  }, []);

  const matches = useMemo(() => {
    const raw = payload?.matches || [];
    return [...raw].sort((a, b) => statusRank(a.status) - statusRank(b.status));
  }, [payload]);

  const sportCategories = useMemo(() => {
    const cats = new Set<string>();
    matches.forEach((m) => {
      const c = (m.Category || '').trim();
      if (c) cats.add(c);
    });
    const priority = [
      'Cricket',
      'Football',
      'Basketball',
      'Tennis',
      'Motorsports',
      'Boxing',
      'American football',
      'Hockey',
      'Sports',
      'Other'
    ];
    const ordered = priority.filter((c) => cats.has(c));
    const rest = Array.from(cats)
      .filter((c) => !priority.includes(c))
      .sort();
    return ['All', ...ordered, ...rest];
  }, [matches]);

  useEffect(() => {
    const raf = requestAnimationFrame(updateCatScroll);
    window.addEventListener('resize', updateCatScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateCatScroll);
    };
  }, [sportCategories, updateCatScroll]);

  const counts = useMemo(() => {
    let live = 0;
    let upcoming = 0;
    let ended = 0;
    matches.forEach((m) => {
      const s = (m.status || '').toUpperCase();
      if (s === 'LIVE' || s === 'STARTED') live += 1;
      else if (s === 'UPCOMING' || s === 'NOT_STARTED') upcoming += 1;
      else ended += 1;
    });
    return { all: matches.length, live, upcoming, ended };
  }, [matches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      const s = (m.status || '').toUpperCase();
      if (selectedStatus === 'LIVE' && s !== 'LIVE' && s !== 'STARTED') return false;
      if (selectedStatus === 'UPCOMING' && s !== 'UPCOMING' && s !== 'NOT_STARTED') return false;
      if (selectedStatus === 'ENDED' && (s === 'LIVE' || s === 'STARTED' || s === 'UPCOMING' || s === 'NOT_STARTED')) {
        return false;
      }

      if (selectedCategory !== 'All' && (m.Category || 'Other').toLowerCase() !== selectedCategory.toLowerCase()) {
        return false;
      }

      if (q) {
        const hay = [
          m.event_name,
          m.Category,
          m.eventInfo?.eventName,
          m.eventInfo?.teamA,
          m.eventInfo?.teamB,
          ...(m.streams || []).map((st) => st.channel_name)
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [matches, selectedStatus, selectedCategory, searchQuery]);

  const launchStream = useCallback(
    (match: SportsMatchItem, _matchIdx: number, stream: SportsStreamItem, streamIdx: number) => {
      const channelObj = buildSportsChannelObj(match, stream, streamIdx);
      setActiveMatchForStreams(null);
      onPlayChannel(channelObj);
    },
    [onPlayChannel]
  );

  const shareSportsEvent = useCallback(
    async (match: SportsMatchItem, stream: SportsStreamItem, streamIdx: number, feedbackKey: string) => {
      const channelObj = buildSportsChannelObj(match, stream, streamIdx);
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const shareUrl = `${origin}${buildSportsEventTargetUrl(channelObj)}`;
      const shareData = {
        title: `${channelObj.name} | STREAMLIVE`,
        text: `Watch ${channelObj.name} live on STREAMLIVE!`,
        url: shareUrl
      };

      try {
        if (typeof navigator !== 'undefined' && navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
          await navigator.share(shareData);
          return;
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }

      let copiedOk = false;
      try {
        if (navigator.clipboard?.writeText && document.hasFocus()) {
          await navigator.clipboard.writeText(shareUrl);
          copiedOk = true;
        }
      } catch {
        // Fallback below
      }
      if (!copiedOk && typeof document !== 'undefined') {
        try {
          const textarea = document.createElement('textarea');
          textarea.value = shareUrl;
          textarea.setAttribute('readonly', '');
          textarea.style.position = 'fixed';
          textarea.style.top = '-9999px';
          textarea.style.left = '-9999px';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.focus({ preventScroll: true });
          textarea.select();
          textarea.setSelectionRange(0, textarea.value.length);
          copiedOk = document.execCommand('copy');
          document.body.removeChild(textarea);
        } catch {
          copiedOk = false;
        }
      }

      if (copiedOk) {
        setCopiedShareKey(feedbackKey);
        setTimeout(() => {
          setCopiedShareKey((prev) => (prev === feedbackKey ? null : prev));
        }, 2000);
      }
    },
    []
  );

  const handleMatchClick = useCallback(
    (match: SportsMatchItem, idx: number) => {
      const validStreams = (match.streams || []).filter(
        (s) => s.stream_url && s.stream_url.trim() !== ''
      );
      if (validStreams.length === 1) {
        launchStream(match, idx, validStreams[0], 0);
      } else {
        setActiveMatchForStreams({ match, index: idx });
      }
    },
    [launchStream]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-zinc-950 overflow-hidden">
      {/* Top Sports Controls Bar */}
      <div className="bg-zinc-950 border-b border-zinc-900/90 py-2 sm:py-2.5 px-3 sm:px-6 shrink-0 flex flex-col gap-2">
        <div className="w-full max-w-[1600px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBackToChannels}
                title="Back to Channels"
                aria-label="Back to Channels"
                className="hidden md:flex items-center justify-center p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 hover:text-white transition-all cursor-pointer active:scale-95 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 rounded-lg bg-red-600/15 border border-red-500/30 text-red-500 shrink-0">
                  <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[13px] sm:text-sm font-black uppercase tracking-wider text-white truncate leading-tight">
                    Live &amp; Upcoming Sports
                  </h2>
                  {payload?.last_update_time && (
                    <p className="text-[10px] text-zinc-500 font-semibold truncate leading-tight">
                      Updated: {payload.last_update_time}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => loadSportsEvents(true)}
              disabled={refreshing}
              title="Refresh Sports Events"
              aria-label="Refresh Sports Events"
              className="sm:hidden p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white transition-all cursor-pointer active:scale-95 disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-red-500' : ''}`} />
            </button>
          </div>

          <div className="flex items-center gap-2 min-w-0">
            {/* Compact Status Filter Controls */}
            <div
              role="tablist"
              aria-label="Match status filters"
              className="w-full sm:w-auto grid grid-cols-4 sm:flex items-center bg-zinc-900/90 border border-zinc-800/90 rounded-xl p-0.5 sm:p-1 gap-0.5 min-w-0"
            >
              {(
                [
                  { id: 'ALL', label: 'All', count: counts.all },
                  { id: 'LIVE', label: 'Live', count: counts.live },
                  { id: 'UPCOMING', label: 'Upcoming', count: counts.upcoming },
                  { id: 'ENDED', label: 'Ended', count: counts.ended }
                ] as const
              ).map((tab) => {
                const isSelected = selectedStatus === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedStatus(tab.id)}
                    className={`relative px-1.5 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-[10px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap tabular-nums select-none active:scale-[0.98] ${
                      isSelected
                        ? tab.id === 'LIVE'
                          ? 'text-white'
                          : 'text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {isSelected && (
                      <span
                        className={`absolute inset-0 rounded-lg shadow-sm transition-colors duration-150 ${
                          tab.id === 'LIVE' ? 'bg-red-600' : 'bg-white'
                        }`}
                      />
                    )}
                    {tab.id === 'LIVE' && (
                      <span
                        className={`relative z-10 w-1.5 h-1.5 rounded-full shrink-0 ${
                          isSelected ? 'bg-white animate-pulse' : 'bg-red-500 animate-pulse'
                        }`}
                      />
                    )}
                    <span className="relative z-10 truncate">{tab.label}</span>
                    <span
                      className={`relative z-10 text-[9.5px] sm:text-[10px] font-extrabold tabular-nums ${
                        isSelected
                          ? tab.id === 'LIVE'
                            ? 'text-white/90'
                            : 'text-zinc-600'
                          : 'text-zinc-500'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => loadSportsEvents(true)}
              disabled={refreshing}
              title="Refresh Sports Events"
              aria-label="Refresh Sports Events"
              className="hidden sm:flex p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white transition-all cursor-pointer active:scale-95 disabled:opacity-50 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-red-500' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sport Categories Bar with Smooth Horizontal Scroll & Edge Fades */}
        <div className="w-full max-w-[1600px] mx-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => catBarRef.current?.scrollBy({ left: -240, behavior: 'smooth' })}
            disabled={!canScrollLeft}
            aria-label="Scroll sport categories left"
            className={`shrink-0 hidden md:flex items-center justify-center w-7 h-7 rounded-lg border border-zinc-800/80 bg-zinc-900/90 text-zinc-200 transition-all select-none ${
              canScrollLeft
                ? 'hover:bg-zinc-800 hover:border-zinc-700 hover:text-white active:scale-95 cursor-pointer shadow-sm'
                : 'opacity-25 cursor-default pointer-events-none'
            }`}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <div className="relative flex-1 min-w-0">
            {canScrollLeft && (
              <div className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-zinc-950 to-transparent z-10" />
            )}
            <div
              ref={catBarRef}
              onScroll={updateCatScroll}
              className="w-full flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5 touch-pan-x overscroll-x-contain"
            >
              {sportCategories.map((cat) => {
                const isActiveCat = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={(e) => {
                      setSelectedCategory(cat);
                      e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                    }}
                    className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider shrink-0 whitespace-nowrap transition-all duration-150 cursor-pointer select-none border active:scale-95 ${
                      isActiveCat
                        ? 'bg-white text-zinc-950 border-white font-black shadow-sm shadow-white/10'
                        : 'bg-zinc-900/85 text-zinc-300 border-zinc-800/80 hover:bg-zinc-800 hover:text-white hover:border-zinc-700'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
            {canScrollRight && (
              <div className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-l from-zinc-950 to-transparent z-10" />
            )}
          </div>

          <button
            type="button"
            onClick={() => catBarRef.current?.scrollBy({ left: 240, behavior: 'smooth' })}
            disabled={!canScrollRight}
            aria-label="Scroll sport categories right"
            className={`shrink-0 hidden md:flex items-center justify-center w-7 h-7 rounded-lg border border-zinc-800/80 bg-zinc-900/90 text-zinc-200 transition-all select-none ${
              canScrollRight
                ? 'hover:bg-zinc-800 hover:border-zinc-700 hover:text-white active:scale-95 cursor-pointer shadow-sm'
                : 'opacity-25 cursor-default pointer-events-none'
            }`}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Matches Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 pb-24 sm:p-5 sm:pb-24 md:p-6 custom-scrollbar">
        <div className="max-w-[1600px] mx-auto">
          {loading || refreshing ? (
            <SportsGridSkeleton count={8} />
          ) : error && filteredMatches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
              <p className="text-sm font-bold text-red-400">{error}</p>
              <button
                type="button"
                onClick={() => loadSportsEvents(true)}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-zinc-500 space-y-3">
              <Trophy className="w-12 h-12 opacity-20" />
              <p className="text-sm font-bold uppercase tracking-wider">No matching sports events found</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedStatus('ALL');
                  setSelectedCategory('All');
                }}
                className="text-xs font-bold text-red-500 hover:text-red-400 uppercase tracking-wider cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 items-stretch pb-4 md:pb-10">
              {filteredMatches.map((match, idx) => {
                const statusUpper = (match.status || 'UPCOMING').toUpperCase();
                const isLive = statusUpper === 'LIVE' || statusUpper === 'STARTED';
                const isUpcoming = statusUpper === 'UPCOMING' || statusUpper === 'NOT_STARTED';
                const info = match.eventInfo || {};
                const teamA = (info.teamA || '').trim();
                const teamB = (info.teamB || '').trim();
                const tournamentName = (info.eventName || match.Category || 'Sports Event').trim();
                const categoryLabel = (match.Category || 'Sports').trim();
                const sameTeam = !teamB || teamA.toLowerCase() === teamB.toLowerCase();
                const validStreams = (match.streams || []).filter(
                  (s) => s.stream_url && s.stream_url.trim() !== ''
                );

                return (
                  <div
                    key={`${match.event_name}-${info.startTime || ''}-${idx}`}
                    onClick={() => handleMatchClick(match, idx)}
                    className={`group relative h-full rounded-xl border bg-zinc-900/65 hover:bg-zinc-900 p-3 flex flex-col gap-2 transition-colors duration-150 cursor-pointer ${
                      isLive
                        ? 'border-red-500/40 hover:border-red-500/75'
                        : 'border-zinc-800/80 hover:border-zinc-700'
                    }`}
                  >
                    {/* Header Row: Status, Category & Stream Count */}
                    <div className="flex items-center justify-between gap-2 min-w-0 h-4">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[10.5px] font-black uppercase tracking-wider shrink-0 whitespace-nowrap ${
                            isLive
                              ? 'text-red-400'
                              : isUpcoming
                              ? 'text-amber-400'
                              : 'text-zinc-400'
                          }`}
                        >
                          {isLive && <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse shrink-0" />}
                          {statusUpper}
                        </span>
                        <span className="text-zinc-600 shrink-0" aria-hidden="true">·</span>
                        <span className="text-[10.5px] font-semibold text-zinc-400 truncate">
                          {categoryLabel}
                        </span>
                      </div>

                      {validStreams.length > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-400 whitespace-nowrap shrink-0 tabular-nums">
                          <Radio className="w-3 h-3 shrink-0" />
                          <span>{validStreams.length} {validStreams.length === 1 ? 'Stream' : 'Streams'}</span>
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-medium text-zinc-500 whitespace-nowrap shrink-0">
                          No streams
                        </span>
                      )}
                    </div>

                    {/* Tournament / Competition Row */}
                    <div className="flex items-center gap-2 min-w-0 h-5">
                      <div className="w-5 h-5 rounded-md bg-zinc-950/90 border border-zinc-800/80 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <SportImg
                          src={info.event_logo}
                          className="w-full h-full object-contain"
                          fallback={<Trophy className="w-3 h-3 text-zinc-500" />}
                        />
                      </div>
                      <p className="flex-1 min-w-0 text-[11px] font-bold text-zinc-300 tracking-wide truncate">
                        {tournamentName}
                      </p>
                    </div>

                    {/* Teams / Matchup Block (compact & aligned across all cards) */}
                    <div className="flex-1 flex items-center">
                      {sameTeam ? (
                        <div className="w-full min-h-[64px] bg-zinc-950/65 border border-zinc-800/65 rounded-lg px-2.5 py-2 flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-800/70 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            <SportImg
                              src={info.teamAFlag || info.event_logo}
                              className="w-full h-full object-contain"
                              fallback={<Trophy className="w-4 h-4 text-zinc-500" />}
                            />
                          </div>
                          <div className="min-w-0 flex-1 flex flex-col justify-center">
                            <h3 className="text-xs sm:text-[13px] font-extrabold text-white leading-snug line-clamp-2 break-words">
                              {teamA || match.event_name}
                            </h3>
                          </div>
                        </div>
                      ) : (
                        <div className="w-full min-h-[64px] bg-zinc-950/65 border border-zinc-800/65 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2.5">
                          <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
                            {/* Team A */}
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-6 h-6 rounded-md bg-zinc-900 border border-zinc-800/70 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                                <SportImg
                                  src={info.teamAFlag}
                                  className="w-full h-full object-contain"
                                  fallback={
                                    <span className="text-[9px] font-black text-zinc-400">
                                      {teamA.slice(0, 3).toUpperCase()}
                                    </span>
                                  }
                                />
                              </div>
                              <span className="text-xs font-bold text-white truncate">
                                {teamA}
                              </span>
                            </div>

                            {/* Team B */}
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-6 h-6 rounded-md bg-zinc-900 border border-zinc-800/70 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
                                <SportImg
                                  src={info.teamBFlag}
                                  className="w-full h-full object-contain"
                                  fallback={
                                    <span className="text-[9px] font-black text-zinc-400">
                                      {teamB.slice(0, 3).toUpperCase()}
                                    </span>
                                  }
                                />
                              </div>
                              <span className="text-xs font-bold text-white truncate">
                                {teamB}
                              </span>
                            </div>
                          </div>

                          <span className="text-[9px] font-black uppercase tracking-widest text-red-400 px-1.5 py-0.5 rounded bg-red-500/10 border border-red-500/20 shrink-0">
                            VS
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Footer: Start Time, Share & Watch CTA */}
                    <div className="mt-auto pt-2 border-t border-zinc-800/60 flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 min-w-0 tabular-nums">
                        <Clock className="w-3 h-3 text-zinc-500 shrink-0" />
                        <span className="truncate">{info.startTime || 'Scheduled'}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {validStreams.length > 0 && (() => {
                          const cardShareKey = `card-${buildSportsEventId(match, validStreams[0], 0)}`;
                          const isCopied = copiedShareKey === cardShareKey;
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void shareSportsEvent(match, validStreams[0], 0, cardShareKey);
                              }}
                              title="Share Live Event"
                              aria-label="Share Live Event"
                              className={`inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-bold transition-colors cursor-pointer active:scale-95 ${
                                isCopied
                                  ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-400'
                                  : 'bg-zinc-800/80 hover:bg-zinc-700 border-zinc-700/60 text-zinc-300 hover:text-white'
                              }`}
                            >
                              {isCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                              {isCopied && <span className="text-[10px]">Copied</span>}
                            </button>
                          );
                        })()}

                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-black uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                            validStreams.length > 0
                              ? 'bg-red-600 group-hover:bg-red-500 text-white'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          <Play className="w-3 h-3 fill-current shrink-0" />
                          <span>{validStreams.length > 0 ? 'Watch' : 'Info'}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Stream Selector Modal for Multi-Stream Sports Matches */}
      <AnimatePresence>
        {activeMatchForStreams && (
          <div
            key="sports-stream-selector-modal"
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setActiveMatchForStreams(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-zinc-950 border border-zinc-800 rounded-2xl w-full max-w-md p-5 shadow-2xl space-y-4 max-h-[85vh] flex flex-col"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-red-400 mb-1">
                    {activeMatchForStreams.match.Category || 'Sports'} · {activeMatchForStreams.match.status}
                  </p>
                  <h3 className="text-base font-black text-white leading-snug">
                    {(() => {
                      const m = activeMatchForStreams.match;
                      const a = (m.eventInfo?.teamA || '').trim();
                      const b = (m.eventInfo?.teamB || '').trim();
                      if (a && b && a.toLowerCase() === b.toLowerCase()) return a;
                      if (a && b) return `${a} vs ${b}`;
                      return m.event_name;
                    })()}
                  </h3>
                  {activeMatchForStreams.match.eventInfo?.startTime && (
                    <p className="text-[11px] text-zinc-400 mt-1 flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span>{activeMatchForStreams.match.eventInfo.startTime}</span>
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveMatchForStreams(null)}
                  className="p-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {(() => {
                  const allStreams = activeMatchForStreams.match.streams || [];
                  const validStreams = allStreams.filter(
                    (s) => s.stream_url && s.stream_url.trim() !== ''
                  );
                  if (validStreams.length === 0) {
                    return (
                      <div className="py-8 text-center bg-zinc-900/50 border border-zinc-800/60 rounded-xl px-4">
                        <Tv className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
                        <p className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
                          Streams Not Live Yet
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-1">
                          Stream links will appear automatically once the event goes live.
                        </p>
                      </div>
                    );
                  }
                  return validStreams.map((st, sIdx) => {
                    const isMpd = st.stream_url.toLowerCase().includes('.mpd') || Boolean((st.kid && st.key) || st.license_key);
                    const hasHeaders = Boolean(st.referer || st.user_agent);
                    const modalShareKey = `modal-${buildSportsEventId(activeMatchForStreams.match, st, sIdx)}`;
                    const isCopied = copiedShareKey === modalShareKey;
                    return (
                      <div
                        key={`${st.channel_name}-${sIdx}`}
                        className="w-full flex items-center gap-2"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            launchStream(activeMatchForStreams.match, activeMatchForStreams.index, st, sIdx)
                          }
                          className="flex-1 min-w-0 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-red-500/50 text-left transition-all cursor-pointer group"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-extrabold text-white group-hover:text-red-400 truncate uppercase tracking-wide">
                              {st.channel_name || `Server ${sIdx + 1}`}
                            </p>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                                {isMpd ? 'DASH / DRM' : 'HLS'}
                              </span>
                              {((st.kid && st.key) || st.license_key) && (
                                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                  <Shield className="w-2.5 h-2.5" />
                                  ClearKey
                                </span>
                              )}
                              {hasHeaders && (
                                <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                                  Proxied
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="p-2 rounded-full bg-red-600 group-hover:bg-red-500 text-white shrink-0 shadow-md shadow-red-600/20">
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void shareSportsEvent(activeMatchForStreams.match, st, sIdx, modalShareKey)
                          }
                          title={`Share ${st.channel_name || `Server ${sIdx + 1}`}`}
                          aria-label={`Share ${st.channel_name || `Server ${sIdx + 1}`}`}
                          className={`p-3 rounded-xl border transition-all cursor-pointer shrink-0 active:scale-95 ${
                            isCopied
                              ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-400'
                              : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300 hover:text-white'
                          }`}
                        >
                          {isCopied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                        </button>
                      </div>
                    );
                  });
                })()}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SportsPage;
