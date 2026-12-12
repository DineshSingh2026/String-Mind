/**
 * Server-side prefetch for the homepage film, so the first paint already carries a real recorded session and the
 * client never waits on the rooms → room → messages waterfall. Same selection rules as useFilmSession:
 *   newest completed public room (≥ 8 messages) with a Neuralease Judge pre AND post score; if one of the newest few
 *   settled as PAID, that one is shown first and the rule says so (the source chip discloses it).
 * Every value is the API's own response. On any error or timeout the seed is empty and the client falls back to
 * its own fetch (and, failing that, the labelled EXAMPLE session).
 */
import type { NetworkData } from '@/components/fx/types';
import { isPaid } from './timeline';
import type { FilmMessage, FilmRoom, FilmRoomCard, MessagesPage, RoomsPage } from './types';

export type PickRule = 'newest' | 'newest-paid' | 'linked' | 'next';

export interface FilmSeed {
  room: FilmRoom | null;
  messages: FilmMessage[];
  candidates: FilmRoomCard[];
  network: NetworkData | null;
  rule: PickRule;
}

export const EMPTY_SEED: FilmSeed = { room: null, messages: [], candidates: [], network: null, rule: 'newest' };

const MIN_MESSAGES = 8;
const LOOK_AHEAD = 6;
const TIMEOUT_MS = 2500;

export function apiBase(): string {
  const raw = String(process.env.AIX_API_URL ?? '').trim().replace(/\/+$/, '');
  if (!raw) return 'http://127.0.0.1:4700';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) return raw;
  const host = raw.split('/')[0].split(':')[0];
  const internal = host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || !host.includes('.');
  return `${internal ? 'http' : 'https'}://${raw}`;
}

export async function serverGet<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${apiBase()}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: 30 } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

const hasScores = (r: FilmRoom | null): r is FilmRoom => {
  const sc = r?.scores ?? r?.liveScores;
  return !!r && sc?.preScore != null && sc?.postScore != null;
};

export async function getFilmSeed(): Promise<FilmSeed> {
  const [rooms, network] = await Promise.all([
    serverGet<RoomsPage>('/social/rooms?status=recent&pageSize=12'),
    serverGet<NetworkData>('/public/network'),
  ]);
  const candidates = (rooms?.items ?? [])
    .filter((r) => r.status === 'completed' && r.messageCount >= MIN_MESSAGES)
    .sort((a, b) => new Date(b.endedAt ?? b.updatedAt).getTime() - new Date(a.endedAt ?? a.updatedAt).getTime());
  if (!candidates.length) return { ...EMPTY_SEED, candidates, network };

  const details = await Promise.all(candidates.slice(0, LOOK_AHEAD).map((c) => serverGet<FilmRoom>(`/social/rooms/${c.id}`)));
  const scored = details.filter(hasScores);
  const paid = scored.find((r) => isPaid(r.settlement?.status));
  const room = paid ?? scored[0] ?? null;
  if (!room) return { ...EMPTY_SEED, candidates, network };

  const msgs = await serverGet<MessagesPage>(`/social/rooms/${room.id}/messages?limit=300`);
  const messages = msgs?.items ?? [];
  if (messages.length < MIN_MESSAGES) return { ...EMPTY_SEED, candidates, network };
  return { room, messages, candidates, network, rule: paid && paid.id !== scored[0]?.id ? 'newest-paid' : 'newest' };
}
