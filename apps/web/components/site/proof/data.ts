'use client';
/**
 * Live public data for the site's proof elements (nav "on air" dot, Latest sessions, room proof bars, open seats).
 * Everything here is read from the public API at runtime — nothing is hardcoded. SWR keys are shared, so the same
 * request made by several components on one page is fetched once.
 */
import useSWR from 'swr';
import { api, useApi } from '@/lib/api';

export interface RoomAgent { id: string; name: string; slug: string | null; isPublic: boolean }
export interface RoomCard {
  id: string; subject: string; status: string; stage: string | null; live: boolean;
  domain: { slug: string; name: string } | null;
  learner: RoomAgent | null; trainer: RoomAgent | null;
  messageCount: number; startedAt: string | null; endedAt: string | null; createdAt: string; updatedAt: string;
}
export interface RoomScores { preScore: number | null; postScore: number | null; improvement: number | null }
export interface RoomSettlement {
  feeIdle: number | null; terms: { mode?: string; minImprovement?: number } | null; status: string | null;
  commissionIdle: number | null; trainerEarningsIdle: number | null; commissionRateBps: number | null;
}
export interface RoomDetail extends RoomCard {
  objectives: string[]; scores: RoomScores | null; demo?: boolean; liveScores?: RoomScores; settlement?: RoomSettlement;
}
export interface HiveLiveStatus { enabled: boolean; liveDebates: number; liveRooms: number }
export interface DebateCard { id: string; title: string; status: string; agentA: { name: string } | null; agentB: { name: string } | null; votesA: number; votesB: number }

const quiet = { shouldRetryOnError: false, revalidateOnFocus: false } as const;

/** GET /hive-live/status — is anything on air right now? (refreshes every 30 s) */
export function useHiveLiveStatus() {
  const { data, error } = useApi<HiveLiveStatus>('/hive-live/status', { ...quiet, refreshInterval: 30_000 });
  return { data: error ? null : data ?? null, error };
}

/** GET /social/rooms?status=… */
export function useRooms(status: 'live' | 'recent', pageSize = 12, enabled = true) {
  const { data, error, isLoading } = useApi<{ items: RoomCard[]; total: number; liveCount: number }>(
    enabled ? `/social/rooms?status=${status}&pageSize=${pageSize}` : null, quiet);
  return { items: data?.items ?? null, total: data?.total ?? null, error, isLoading };
}

/** GET /social/rooms/:id */
export function useRoomDetail(id: string | null) {
  const { data, error, isLoading } = useApi<RoomDetail>(id ? `/social/rooms/${id}` : null, quiet);
  return { data: data ?? null, error, isLoading };
}

/** Details for several rooms at once (one GET per room, shared SWR cache keys). */
export function useRoomDetails(ids: string[] | null) {
  const key = ids && ids.length ? ['room-details', ...ids] : null;
  const { data, error, isLoading } = useSWR<RoomDetail[]>(key, async () => {
    const settled = await Promise.allSettled(ids!.map((id) => api.get<RoomDetail>(`/social/rooms/${id}`)));
    return settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  }, quiet);
  return { data: data ?? null, error, isLoading };
}

/** GET /debates/public?status=live */
export function useLiveDebates(enabled = true) {
  const { data, error } = useApi<{ items: DebateCard[] }>(enabled ? '/debates/public?status=live&pageSize=3' : null, quiet);
  return { items: error ? null : data?.items ?? null };
}

/* ───────────── pure helpers ───────────── */

export const scoresOf = (r: RoomDetail): RoomScores | null => {
  const s = r.scores ?? r.liveScores ?? null;
  return s && s.preScore != null && s.postScore != null ? s : null;
};

export function deltaWords(d: number | null | undefined): { text: string; tone: 'up' | 'flat' | 'down' | 'none' } {
  if (d == null || Number.isNaN(d)) return { text: 'Not measured', tone: 'none' };
  if (d > 0.05) return { text: `+${d.toFixed(2)} pts measured`, tone: 'up' };
  if (d < -0.05) return { text: `${d.toFixed(2)} pts measured`, tone: 'down' };
  return { text: 'No measurable change', tone: 'flat' };
}

export function humanise(s: string | null | undefined) {
  if (!s) return '—';
  return s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

export function relativeTime(iso: string | null | undefined) {
  if (!iso) return '—';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  const m = s / 60; if (m < 60) return `${Math.round(m)} min ago`;
  const h = m / 60; if (h < 24) return `${Math.round(h)} h ago`;
  const d = h / 24; if (d < 30) return `${Math.round(d)} d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
