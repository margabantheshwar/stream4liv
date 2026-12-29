import React from 'react';

interface ChannelGridSkeletonProps {
  count?: number;
}

export const ChannelGridSkeleton: React.FC<ChannelGridSkeletonProps> = ({ count = 24 }) => {
  return (
    <div
      className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8 gap-2 sm:gap-3 md:gap-3.5 items-stretch"
      aria-busy="true"
      aria-label="Loading channels"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-full rounded-xl bg-zinc-900 border border-zinc-800 flex flex-col overflow-hidden"
        >
          <div className="w-full aspect-[4/3] shrink-0 p-1.5 sm:p-2 bg-zinc-950/55">
            <div className="w-full h-full rounded-lg skeleton-shimmer" />
          </div>
          <div className="w-full h-[34px] sm:h-[40px] mt-auto shrink-0 px-2 flex items-center justify-center bg-zinc-950/50 border-t border-zinc-800/40">
            <div className="w-3/4 h-2.5 rounded-md skeleton-shimmer" />
          </div>
        </div>
      ))}
    </div>
  );
};

interface SportsGridSkeletonProps {
  count?: number;
}

export const SportsGridSkeleton: React.FC<SportsGridSkeletonProps> = ({ count = 8 }) => {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 items-stretch pb-4 md:pb-10"
      aria-busy="true"
      aria-label="Loading sports events"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-full rounded-xl border border-zinc-800/80 bg-zinc-900/65 p-3 flex flex-col gap-2"
        >
          {/* Header metadata row */}
          <div className="flex items-center justify-between gap-2 h-4">
            <div className="w-24 h-2.5 rounded-md skeleton-shimmer" />
            <div className="w-14 h-2.5 rounded-md skeleton-shimmer" />
          </div>

          {/* Competition row */}
          <div className="flex items-center gap-2 h-5">
            <div className="w-5 h-5 rounded-md skeleton-shimmer shrink-0" />
            <div className="h-2.5 w-2/3 rounded-md skeleton-shimmer" />
          </div>

          {/* Teams matchup block */}
          <div className="flex-1 flex items-center">
            <div className="w-full min-h-[64px] flex items-center justify-between gap-2.5 bg-zinc-950/65 border border-zinc-800/65 rounded-lg px-2.5 py-2">
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-md skeleton-shimmer shrink-0" />
                  <div className="w-3/4 h-3 rounded-md skeleton-shimmer" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-md skeleton-shimmer shrink-0" />
                  <div className="w-2/3 h-3 rounded-md skeleton-shimmer" />
                </div>
              </div>
              <div className="w-6 h-4 rounded skeleton-shimmer shrink-0" />
            </div>
          </div>

          {/* Footer row */}
          <div className="mt-auto pt-2 border-t border-zinc-800/60 flex items-center justify-between gap-2">
            <div className="w-24 h-2.5 rounded-md skeleton-shimmer" />
            <div className="w-14 h-6 rounded-lg skeleton-shimmer" />
          </div>
        </div>
      ))}
    </div>
  );
};
