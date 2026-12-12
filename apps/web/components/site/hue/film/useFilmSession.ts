'use client';
/**
 * Picks the recorded session the film replays. Rules (disclosed in the source chip):
 *  1. Completed public rooms with ≥ 8 messages, newest first (GET /social/rooms?status=recent&pageSize=12).
 *  2. A room is accepted only when the API reports a Neuralease Judge pre AND post score.
 *  3. If one of the newest few settled as PAID, it is shown first ("newest paid session"); otherwise the newest.
 *     Nothing else is filtered, refunded sessions stay in "Watch another" and in the Proof Ledger.
 *  4. `#film=<id>` in the URL puts that room first (Proof Ledger "Open in film", "Replay session" links).
 *  5. The server prefetches the first pick (FilmSeedProvider) so the film starts on first paint; without a seed
 *     the first candidates are fetched in parallel, not one after another.
 *  6. Any error, or nothing acceptable → the labelled EXAMPLE session.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useHiveLiveStatus, useNetworkData, useRecentRooms } from '@/components/fx/hooks';
import { EXAMPLE_MESSAGES, EXAMPLE_ROOM, EXAMPLE_ROOM_REFUNDED } from './example';
import { useFilmSeed } from './seed';
import type { PickRule } from './serverSeed';
import { isPaid } from './timeline';
import type { FilmMessage, FilmRoom, FilmRoomCard, FilmSource, MessagesPage, RoomsPage } from './types';

export interface LoadedSession { room: FilmRoom; messages: FilmMessage[] }
export type { PickRule };

const MIN_MESSAGES = 8;
const FIRST_TRIES = 3;
const MAX_ACCEPTED = 6;

const cache = new Map<string, Promise<LoadedSession | null>>();

/** Room + transcript, cached per id for the page lifetime (shared by the hero, the annotated film and the ledger). */
export function loadSession(id: string): Promise<LoadedSession | null> {
  let p = cache.get(id);
  if (!p) {
    p = Promise.all([
      api.get<FilmRoom>(`/social/rooms/${id}`),
      api.get<MessagesPage>(`/social/rooms/${id}/messages?limit=300`),
    ]).then(([room, m]) => ({ room, messages: m.items ?? [] })).catch(() => null);
    cache.set(id, p);
    p.then((v) => { if (!v) cache.delete(id); });
  }
  return p;
}

export const acceptable = (s: LoadedSession | null): s is LoadedSession => {
  const sc = s?.room.scores ?? s?.room.liveScores;
  return !!s && sc?.preScore != null && sc?.postScore != null && s.messages.length >= MIN_MESSAGES;
};

export function readFilmHash(): string | null {
  if (typeof window === 'undefined') return null;
  const m = /film=([0-9a-f-]{36})/i.exec(window.location.hash);
  return m ? m[1] : null;
}

export const RULE_TEXT: Record<PickRule, string> = {
  newest: 'Shown: the newest recorded session with a graded pretest and posttest. Not hand-picked.',
  'newest-paid': 'Shown: the newest session that settled as paid among the latest few. Refunded sessions are in “Watch another” and the Proof Ledger.',
  linked: 'Shown: the session you opened by link.',
  next: 'Shown: the next most recent recorded session (“Watch another”).',
};

export interface FilmSessionState {
  status: 'loading' | 'ready';
  source: FilmSource;
  session: LoadedSession | null;
  /** the trainer's Neuralease score in THIS session's domain (null when the API can't attribute it to the domain) */
  trainerScore: number | null;
  rule: PickRule;
  /** advance to the next accepted session (or the other example variant) */
  next: () => void;
  canNext: boolean;
  /** warm the next session's data (called at t = 30 s) */
  prefetchNext: () => void;
  liveRoom: { id: string; subject: string } | null;
  /** position among accepted sessions, 1-based, and how many are known */
  position: { index: number; known: number };
}

export function useFilmSession(): FilmSessionState {
  const seed = useFilmSeed();
  const seeded = useMemo<LoadedSession | null>(() => {
    if (!seed?.room) return null;
    const s = { room: seed.room, messages: seed.messages };
    if (!acceptable(s)) return null;
    if (!cache.has(s.room.id)) cache.set(s.room.id, Promise.resolve(s));
    return s;
  }, [seed]);

  const recent = useRecentRooms<RoomsPage>(12, 'recent');
  const status = useHiveLiveStatus();
  const live = useRecentRooms<RoomsPage>(status.data && status.data.liveRooms > 0 ? 6 : null, 'live');
  const netLive = useNetworkData();
  const net = netLive.data ?? seed?.network ?? null;

  const [hashId, setHashId] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<LoadedSession[]>(() => (seeded ? [seeded] : []));
  const [rule, setRule] = useState<PickRule>(() => (seeded ? seed!.rule : 'newest'));
  const [cur, setCur] = useState(0);
  const [failed, setFailed] = useState(false);
  const [exampleIdx, setExampleIdx] = useState(0);
  const pointer = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    const on = () => setHashId(readFilmHash());
    on();
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const candidates = useMemo<FilmRoomCard[]>(() => {
    const src = recent.data?.items ?? seed?.candidates ?? [];
    const items = src.filter((r) => r.status === 'completed' && r.messageCount >= MIN_MESSAGES);
    return items.sort((a, b) => new Date(b.endedAt ?? b.updatedAt).getTime() - new Date(a.endedAt ?? a.updatedAt).getTime());
  }, [recent.data, seed]);

  // first pick: hash override, else (when not seeded) the first candidates in parallel
  const seededId = seeded?.room.id ?? null;
  useEffect(() => {
    if (!hashId && seededId) {
      // seeded: walk "Watch another" from the newest, skipping the seeded room
      pointer.current = 0;
      return;
    }
    if (recent.error && !candidates.length) { setFailed(true); return; }
    if (!recent.data && !candidates.length) return;
    let cancelled = false;
    (async () => {
      busy.current = true;
      const found: LoadedSession[] = [];
      let picked: PickRule = 'newest';
      if (hashId) {
        const s = await loadSession(hashId);
        if (acceptable(s)) { found.push(s); picked = 'linked'; }
      }
      const heads = candidates.filter((c) => c.id !== hashId).slice(0, FIRST_TRIES);
      pointer.current = Math.min(candidates.length, FIRST_TRIES + (hashId ? 1 : 0));
      const loaded = (await Promise.all(heads.map((c) => loadSession(c.id)))).filter(acceptable);
      if (!found.length) {
        const paid = loaded.find((s) => isPaid(s.room.settlement?.status));
        if (paid && paid !== loaded[0]) { found.push(paid); picked = 'newest-paid'; }
      }
      for (const s of loaded) if (!found.includes(s)) found.push(s);
      if (cancelled) return;
      busy.current = false;
      if (!found.length) { setFailed(true); return; }
      setFailed(false);
      setAccepted(found.slice(0, MAX_ACCEPTED));
      setRule(picked);
      setCur(0);
    })();
    return () => { cancelled = true; busy.current = false; };
  }, [recent.data, recent.error, candidates, hashId, seededId]);

  const loadMore = useCallback(async (): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    try {
      while (pointer.current < candidates.length) {
        const c = candidates[pointer.current++];
        if (accepted.some((a) => a.room.id === c.id)) continue;
        const s = await loadSession(c.id);
        if (acceptable(s)) {
          setAccepted((list) => (list.some((a) => a.room.id === s.room.id) || list.length >= MAX_ACCEPTED ? list : [...list, s]));
          return true;
        }
      }
      return false;
    } finally { busy.current = false; }
  }, [candidates, accepted]);

  const example = !accepted.length && (failed || (!!recent.data && !candidates.length));
  const next = useCallback(() => {
    if (example) { setExampleIdx((i) => (i + 1) % 2); return; }
    if (cur + 1 < accepted.length) { setCur(cur + 1); return; }
    if (accepted.length < MAX_ACCEPTED) {
      void loadMore().then((ok) => setCur((c) => (ok ? c + 1 : 0)));
      return;
    }
    setCur(0);
  }, [example, cur, accepted.length, loadMore]);

  const prefetchNext = useCallback(() => {
    if (example || cur + 1 < accepted.length || accepted.length >= MAX_ACCEPTED) return;
    void loadMore();
  }, [example, cur, accepted.length, loadMore]);

  const exampleSession = useMemo<LoadedSession>(() => ({ room: exampleIdx === 0 ? EXAMPLE_ROOM : EXAMPLE_ROOM_REFUNDED, messages: EXAMPLE_MESSAGES }), [exampleIdx]);
  const session: LoadedSession | null = example ? exampleSession : accepted[cur] ?? null;

  // The trainer's score in this session's domain. /public/network gives one score per agent (the mean over its
  // verified domains), so it is used only when that agent is verified in exactly this one domain.
  const trainerScore = useMemo(() => {
    const slug = session?.room.domain?.slug;
    if (example || !session?.room.trainer?.slug || !slug) return null;
    const node = net?.nodes.find((n) => n.slug === session.room.trainer?.slug);
    return node && node.domains.length === 1 && node.domains[0] === slug ? node.score : null;
  }, [example, session, net]);

  const liveItem = live.data?.items.find((r) => r.live) ?? null;

  return {
    status: example || session ? 'ready' : 'loading',
    source: example ? 'example' : 'replay',
    session,
    trainerScore,
    rule: cur === 0 ? rule : 'next',
    next,
    canNext: example || accepted.length > 1 || pointer.current < candidates.length,
    prefetchNext,
    liveRoom: liveItem ? { id: liveItem.id, subject: liveItem.subject } : null,
    position: { index: example ? exampleIdx + 1 : cur + 1, known: example ? 2 : accepted.length },
  };
}
