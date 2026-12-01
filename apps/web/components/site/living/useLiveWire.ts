'use client';
/**
 * The live wire: real messages from the newest active public training room, as they are written.
 *  - GET /social/rooms?status=live&pageSize=3 every 60 s (which rooms are on air)
 *  - GET /social/rooms/:id/messages?limit=300 every 60 s for the room on screen, only while `enabled` (rail visible)
 * New messages are diffed by id; each genuinely new one fires emitLivePulse() (HiveField heartbeat).
 * No live room → the caller shows the labelled example from film/example.ts. Nothing is ever invented here.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useApi } from '@/lib/api';
import type { FilmMessage, MessagesPage, RoomsPage } from '../hue/film/types';
import { emitLivePulse } from './bus';

export interface LiveWire {
  status: 'loading' | 'live' | 'none' | 'error';
  room: RoomsPage['items'][number] | null;
  liveCount: number;
  messages: FilmMessage[];
  /** ids that arrived after the first load (typed in; older ones render complete) */
  fresh: Set<string>;
}

const quiet = { shouldRetryOnError: false, revalidateOnFocus: false } as const;

export function useLiveWire(enabled: boolean): LiveWire {
  const rooms = useApi<RoomsPage>(enabled ? '/social/rooms?status=live&pageSize=3' : null, { ...quiet, refreshInterval: 60_000 });
  const live = (rooms.data?.items ?? []).filter((r) => r.live || r.status === 'active');
  const room = live.slice().sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0] ?? null;
  const msgs = useApi<MessagesPage>(enabled && room ? `/social/rooms/${room.id}/messages?limit=300` : null, { ...quiet, refreshInterval: 60_000 });

  const known = useRef<{ room: string | null; ids: Set<string>; fresh: Set<string> }>({ room: null, ids: new Set(), fresh: new Set() });
  const items = useMemo(() => (msgs.data?.items ?? []).filter((m) => !m.flagged && m.content?.trim()), [msgs.data]);

  useEffect(() => {
    const k = known.current;
    if (!room) return;
    if (k.room !== room.id) { k.room = room.id; k.ids = new Set(items.map((m) => m.id)); k.fresh = new Set(); return; }
    let n = 0;
    for (const m of items) if (!k.ids.has(m.id)) { k.ids.add(m.id); k.fresh.add(m.id); n++; }
    for (let i = 0; i < Math.min(n, 3); i++) window.setTimeout(emitLivePulse, i * 260);
  }, [items, room]);

  const liveCount = rooms.data ? (rooms.data.liveCount ?? live.length) : 0;
  const status: LiveWire['status'] = rooms.error ? 'error' : !rooms.data ? 'loading' : room ? 'live' : 'none';
  return { status, room, liveCount, messages: items, fresh: known.current.fresh };
}

const STAGE_LABEL: Record<string, string> = {
  introduction: 'Intro', pre_assessment: 'Pre-test', assessment: 'Pre-test', knowledge_sharing: 'Coaching',
  practical_exercises: 'Practice', evaluation: 'Post-test', completion: 'Wrap-up', feedback: 'Feedback',
};
export const stageLabel = (s: string | null | undefined) => (s ? STAGE_LABEL[s] ?? s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '');
