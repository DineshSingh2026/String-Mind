'use client';
/**
 * Real recent public sessions with their Neuralease Judge scores and settlement — one shared SWR cache for the marquee,
 * the Proof Ledger, the Before → After scrubber and the trainer cards' play buttons.
 *   GET /social/rooms?status=recent&pageSize=16  →  GET /social/rooms/:id for each completed one.
 * Rows without both a pre and a post score are dropped (never estimated).
 */
import { useMemo } from 'react';
import useSWR from 'swr';
import { api, useApi } from '@/lib/api';
import type { FilmRoom, RoomsPage } from '../hue/film/types';
import { termsOf } from '../hue/film/timeline';

export const SESSIONS_CAP = 16;

export interface SessionRow {
  room: FilmRoom;
  pre: number;
  post: number;
  delta: number;
  status: string | null;
  bar: number | null;
}

const quiet = { shouldRetryOnError: false, revalidateOnFocus: false } as const;

export function useSessions(enabled = true) {
  const recent = useApi<RoomsPage>(enabled ? `/social/rooms?status=recent&pageSize=${SESSIONS_CAP}` : null, { ...quiet, refreshInterval: 60_000 });
  const ids = useMemo(() => (recent.data?.items ?? []).filter((r) => r.status === 'completed').slice(0, SESSIONS_CAP).map((r) => r.id), [recent.data]);
  const detail = useSWR<FilmRoom[]>(ids.length ? ['hue-sessions', ...ids] : null,
    () => Promise.all(ids.map((id) => api.get<FilmRoom>(`/social/rooms/${id}`).catch(() => null))).then((xs) => xs.filter((x): x is FilmRoom => !!x)),
    quiet);
  const rows: SessionRow[] = useMemo(() => (detail.data ?? []).map((room) => {
    const sc = room.scores ?? room.liveScores;
    if (sc?.preScore == null || sc?.postScore == null) return null;
    return {
      room, pre: sc.preScore, post: sc.postScore, delta: sc.improvement ?? sc.postScore - sc.preScore,
      status: room.settlement?.status ?? null, bar: termsOf(room.settlement?.terms).bar,
    };
  }).filter((r): r is SessionRow => !!r), [detail.data]);
  const failed = !!recent.error || !!detail.error;
  const loading = !failed && (!recent.data || (ids.length > 0 && !detail.data));
  return { rows, loading, failed, total: recent.data?.total ?? null };
}

export function median(xs: number[]) {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const outcomeRgb = (d: number) => (d > 0.05 ? '75 227 155' : d < -0.05 ? '255 107 107' : '164 175 198');
