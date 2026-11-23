'use client';
/**
 * One snapshot of GET /public/stats per page view. The site layout prefetches it on the server and seeds the shared
 * SWR cache, so the hero, the counts band and the footer all render the SAME value on the first paint and change
 * together on each refresh (they all read the one '/public/stats' cache key through usePublicStats()).
 */
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import type { PublicStatsData } from '@/components/fx/types';

export function StatsProvider({ stats, children }: { stats: PublicStatsData | null; children: ReactNode }) {
  return <SWRConfig value={stats ? { fallback: { '/public/stats': stats } } : {}}>{children}</SWRConfig>;
}
