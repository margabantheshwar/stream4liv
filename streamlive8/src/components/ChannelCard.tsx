import React, { memo, useState, useMemo, useEffect, useRef } from 'react';
import { Channel, isFancodeChannel, isSonyLivChannel, isPrimeVideoChannel, isWillowMatchChannel, isTapmadChannel, isOttChannel, isBrokenOttLogoUrl, getCachedOttLogo, requestOttMovieLogo, markOttLogoFailed } from '../data/channels';
import { Play, Lock } from 'lucide-react';

interface ChannelCardProps {
  channel: Channel;
  isActive: boolean;
  onClick: (channel: Channel) => void;
  priority?: boolean;
}

const getInitials = (name: string) => {
  const cleanName = name
    .replace(/[\(\[].*?[\)\]]/g, '') // remove brackets
    .replace(/\b(HD|SD|TV|LIVE|PLUS|CHANNEL|TAMIL|MALAYALAM|KANNADA|TELUGU|ASIA|SPORTS|NEWS)\b/gi, '') // remove common suffixes
    .trim();
  
  const parts = cleanName.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (parts.length === 0) return name.substring(0, 2).toUpperCase();
  if (parts.length === 1) return parts[0].substring(0, 3).toUpperCase();
  return (parts[0][0] + (parts[1]?.[0] || '') + (parts[2]?.[0] || '')).toUpperCase();
};

const getGradient = (name: string, group?: string) => {
  const gr = (group || '').toLowerCase();
  if (gr === 'sports') return 'from-emerald-600 to-teal-900 text-emerald-100';
  if (gr === 'ott' || gr === 'movies' || gr === 'sunnxt' || gr === 'yuppa') return 'from-rose-600 to-purple-900 text-rose-100';
  if (gr === 'news') return 'from-red-600 to-rose-950 text-red-100';
  if (gr === 'music') return 'from-fuchsia-600 to-indigo-900 text-fuchsia-100';
  if (gr.includes('tamil')) return 'from-amber-600 to-red-900 text-amber-100';
  
  let charSum = 0;
  for (let i = 0; i < name.length; i++) charSum += name.charCodeAt(i);
  const index = charSum % 5;
  const gradients = [
    'from-red-600 to-rose-950 text-red-100',
    'from-violet-600 to-purple-950 text-violet-100',
    'from-amber-600 to-yellow-950 text-amber-100',
    'from-emerald-600 to-green-950 text-emerald-100',
    'from-teal-600 to-cyan-950 text-teal-100'
  ];
  return gradients[index];
};

const ChannelCard: React.FC<ChannelCardProps> = memo(({ channel, isActive, onClick, priority = false }) => {
  const isOtt = isOttChannel(channel);
  const baseLogo = useMemo(() => {
    if (!channel.logo) return '';
    if (isOtt && isBrokenOttLogoUrl(channel.logo)) return '';
    return channel.logo;
  }, [channel.logo, isOtt]);

  const [resolvedOttLogo, setResolvedOttLogo] = useState<string>(() =>
    isOtt && !baseLogo ? getCachedOttLogo(channel.name) : ''
  );
  const [failedLogo, setFailedLogo] = useState<string | null>(null);

  const resolvedOttLogoRef = useRef(resolvedOttLogo);
  resolvedOttLogoRef.current = resolvedOttLogo;

  const activeLogo = useMemo(() => {
    if (baseLogo && failedLogo !== baseLogo) return baseLogo;
    if (resolvedOttLogo && failedLogo !== resolvedOttLogo) return resolvedOttLogo;
    return '';
  }, [baseLogo, resolvedOttLogo, failedLogo]);

  const imgError = !activeLogo;

  useEffect(() => {
    if (!isOtt) return;
    if (baseLogo && failedLogo !== baseLogo) return;
    const cached = getCachedOttLogo(channel.name);
    if (cached) {
      if (failedLogo === cached) return;
      setResolvedOttLogo(prev => (prev === cached ? prev : cached));
      return;
    }
    if (resolvedOttLogoRef.current && failedLogo !== resolvedOttLogoRef.current) return;
    return requestOttMovieLogo(channel.name, url => {
      setResolvedOttLogo(prev => (prev === url ? prev : url));
    });
  }, [isOtt, channel.id, channel.name, baseLogo, failedLogo]);

  const initials = useMemo(() => getInitials(channel.name), [channel.name]);
  const gradientClass = useMemo(() => getGradient(channel.name, channel.group), [channel.name, channel.group]);

  const isTextOnly = useMemo(() => {
    const grp = channel.group?.toLowerCase() || '';
    const cat = channel.category?.toLowerCase() || '';
    const id = channel.id?.toLowerCase() || '';
    const src = String((channel as any).source || '').toLowerCase();
    return src === 'iptv' || id.startsWith('iptv-') || cat === 'iptv' || grp === 'iptv';
  }, [channel]);

  const isLiveEventMatch = useMemo(() => {
    const isTargetSection =
      isFancodeChannel(channel) ||
      isSonyLivChannel(channel) ||
      isPrimeVideoChannel(channel) ||
      isWillowMatchChannel(channel) ||
      isTapmadChannel(channel);
    if (!isTargetSection) return false;

    const statusUpper = String(channel.status || '').trim().toUpperCase();
    const urlStr = String(channel.stream_url || channel.url || '').trim().toLowerCase();
    if (urlStr === 'upcoming-match' || urlStr === 'custom-upcoming') return false;
    if (channel.name?.toLowerCase().startsWith('upcoming')) return false;
    if (statusUpper === 'UPCOMING' || statusUpper === 'NOT_STARTED' || statusUpper === 'COMPLETED' || statusUpper === 'ENDED') {
      return false;
    }
    return (statusUpper === 'LIVE' || statusUpper === 'STARTED') && Boolean(urlStr);
  }, [channel]);

  if (isTextOnly) {
    return (
      <div
        onClick={() => onClick(channel)}
        className={`
          relative group flex items-center justify-center rounded-xl transition-colors duration-150 w-full h-full cursor-pointer overflow-hidden
          px-2.5 py-2.5 sm:px-3 sm:py-3 min-h-[56px] sm:min-h-[64px]
          active:scale-[0.98] channel-card-render-optimized select-none
          ${isActive
            ? 'bg-zinc-800 border border-red-500 font-bold'
            : 'bg-zinc-900 border border-zinc-800 hover:border-red-500 hover:bg-zinc-800/80'}
        `}
      >
        <h3 className={`
          text-[10.5px] sm:text-xs font-extrabold uppercase tracking-wide leading-snug line-clamp-2 text-center transition-colors duration-150
          ${isActive ? 'text-red-400' : 'text-zinc-200 group-hover:text-white'}
        `}>
          {channel.name}
        </h3>
        {isActive && (
          <div className="absolute top-1 right-1 flex items-center justify-center p-1 bg-red-600 text-white rounded-full">
            <Play className="w-1.5 h-1.5 text-white fill-current" />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      onClick={() => onClick(channel)}
      className={`
        relative group flex flex-col h-full rounded-xl transition-colors duration-150 w-full cursor-pointer overflow-hidden
        active:scale-[0.98] channel-card-render-optimized
        ${isActive 
          ? 'bg-zinc-800 border border-red-500 font-bold' 
          : 'bg-zinc-900 border border-zinc-800 hover:border-red-500 hover:bg-zinc-800/80'}
      `}
    >
      {/* Top portion: Uniform Logo Container with centered fit */}
      <div className="relative w-full aspect-[4/3] shrink-0 bg-zinc-950/55 flex items-center justify-center overflow-hidden p-1.5 sm:p-2">
        {!imgError ? (
          <img
            src={activeLogo}
            alt={channel.name}
            className="w-full h-full object-contain object-center block will-change-transform transition-transform duration-150 group-hover:scale-105"
            referrerPolicy="no-referrer"
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            decoding="async"
            onError={() => {
              setFailedLogo(activeLogo);
              if (isOtt && activeLogo === resolvedOttLogo) {
                markOttLogoFailed(channel.name, activeLogo);
                setResolvedOttLogo('');
              }
            }}
          />
        ) : (
          <div className={`absolute inset-0 bg-gradient-to-br ${gradientClass} flex flex-col items-center justify-center font-bold p-2 select-none`}>
            <span className="text-[14px] sm:text-[18px] font-black tracking-wider text-center select-none line-clamp-1">
              {initials}
            </span>
            <div className="absolute bottom-1 bg-black/45 px-1 py-0.5 rounded text-[7px] sm:text-[8px] text-zinc-300 scale-90 select-none">
              {(channel.group || 'General').replace(/[\(\[]?\s*tamil\s+fm\s+radio\s*[\)\]]?/gi, '').trim() || 'General'}
            </div>
          </div>
        )}

        {/* Jio STB source badge */}
        {(channel.source === 'jiostb' || (channel.id && channel.id.startsWith('jiostb-'))) && (
          <div className="absolute top-1.5 right-1.5 z-10 flex items-center">
            <span className="px-1.5 py-0.5 rounded text-[7.5px] sm:text-[8.5px] font-black uppercase tracking-wider bg-blue-600/95 text-white border border-blue-400/40">
              STB
            </span>
          </div>
        )}

        {/* Live Event Match Badge */}
        {isLiveEventMatch && (
          <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 bg-red-600 text-white px-1.5 py-0.5 rounded text-[7.5px] sm:text-[8.5px] font-black uppercase tracking-wider border border-red-400/50">
            <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
            <span>LIVE</span>
          </div>
        )}

        {/* TNT Sports Encrypted DRM badge */}
        {(channel.category === 'TNT Sports' || channel.group === 'TNT Sports' || (channel.id && channel.id.startsWith('tnt-'))) && (
          <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1 bg-zinc-950/95 border border-emerald-500/60 text-emerald-400 px-1.5 py-0.5 rounded text-[7px] sm:text-[8px] font-black uppercase tracking-wider">
            <Lock className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
            <span className="tracking-wider">ENCRYPTED</span>
          </div>
        )}

        {/* Desktop hover play button overlay */}
        <div className="hidden sm:flex absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity items-center justify-center duration-150 pointer-events-none">
          <div className="p-3 bg-red-600 rounded-full text-white transform scale-90 group-hover:scale-100 transition-transform duration-150">
            <Play className="w-5 h-5 fill-current" />
          </div>
        </div>
      </div>

      {/* Bottom portion: Uniform Channel Name footer */}
      <div className="w-full h-[34px] sm:h-[40px] mt-auto shrink-0 flex items-center justify-center px-1.5 py-1 bg-zinc-950/50 group-hover:bg-red-950/80 border-t border-zinc-800/40 group-hover:border-red-900/30 transition-colors duration-150 select-none">
        <h3 className={`
          text-[9px] sm:text-[10.5px] font-extrabold uppercase tracking-wide leading-tight line-clamp-2 text-center transition-colors duration-150
          ${isActive ? 'text-red-400' : 'text-zinc-300 group-hover:text-white'}
        `}>
          {channel.name}
        </h3>
      </div>

      {/* Active state custom corner indicator */}
      {isActive && (
        <div className="absolute top-1 right-1 flex items-center justify-center p-1 bg-red-600 text-white rounded-full">
          <Play className="w-1.5 h-1.5 text-white fill-current" />
        </div>
      )}
    </div>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.isActive === nextProps.isActive &&
    prevProps.priority === nextProps.priority &&
    prevProps.channel.id === nextProps.channel.id &&
    prevProps.channel.name === nextProps.channel.name &&
    prevProps.channel.logo === nextProps.channel.logo &&
    prevProps.channel.status === nextProps.channel.status &&
    prevProps.channel.stream_url === nextProps.channel.stream_url &&
    prevProps.channel.url === nextProps.channel.url &&
    prevProps.onClick === nextProps.onClick
  );
});

ChannelCard.displayName = 'ChannelCard';

export default ChannelCard;
