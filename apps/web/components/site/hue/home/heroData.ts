/**
 * Server prefetch for the landing hero, so its product composition paints with real values on the first frame:
 *   GET /public/featured-agents  → the evaluation + listing cards and the trainer strip
 *   GET /social/rooms (+ :id)    → the featured training session: the best PAID session among the newest recorded ones
 *                                  (largest measured improvement). Refunds stay visible in the Proof Ledger.
 *   GET /hive-live/status        → the eyebrow pill, so server and client render the same text (no hydration flash)
 * Any error → empty values, and the cards show their honest empty states. Nothing here is ever invented.
 */
import { serverGet } from '../film/serverSeed';
import { isPaid } from '../film/timeline';
import type { FilmMessage, FilmRoom, MessagesPage, RoomsPage } from '../film/types';
import type { MarketplaceAgent } from '../../types';

export interface HeroAgent extends MarketplaceAgent {
  experience?: {
    score?: number | null; resolvedCount?: number | null; replayScore?: number | null; successRate?: number | null; spanDays?: number | null;
  } | null;
}

export interface HeroSession { room: FilmRoom; line: string | null; pre: number; post: number; delta: number }

export interface HeroData {
  agents: HeroAgent[];
  session: HeroSession | null;
  /** live trainings + debates on air when the page was rendered (null: unknown) */
  liveNow: number | null;
}

const LOOK = 12;

/** The learner's first real takeaway (a bullet when it wrote a list), never a non-answer or a pasted heading. */
export function learnerLine(messages: FilmMessage[], n = 110): string | null {
  for (const x of messages) {
    if (x.senderRole !== 'learner' || x.flagged || /^I don.t know/i.test(x.content.trim())) continue;
    const bullets = x.content.split('\n').filter((l) => /^\s*[-•]\s+\S/.test(l)).map((l) => l.replace(/^\s*[-•]\s+/, ''));
    for (const b of bullets.length ? bullets : [x.content]) {
      const t = b.replace(/[*_#>`]/g, '').replace(/\s+/g, ' ').trim();
      if (t.length < 30 || /^"[^"]+":/.test(t)) continue;
      return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
    }
  }
  return null;
}

async function bestSession(): Promise<HeroSession | null> {
  const page = await serverGet<RoomsPage>(`/social/rooms?status=recent&pageSize=${LOOK}`);
  const ids = (page?.items ?? []).filter((r) => r.status === 'completed' && r.messageCount >= 8).slice(0, LOOK).map((r) => r.id);
  if (!ids.length) return null;
  const rooms = (await Promise.all(ids.map((id) => serverGet<FilmRoom>(`/social/rooms/${id}`)))).filter((r): r is FilmRoom => !!r);
  const scored = rooms.map((room) => {
    const sc = room.scores ?? room.liveScores;
    if (sc?.preScore == null || sc?.postScore == null) return null;
    return { room, pre: sc.preScore, post: sc.postScore, delta: sc.improvement ?? sc.postScore - sc.preScore };
  }).filter((x): x is Omit<HeroSession, 'line'> => !!x);
  if (!scored.length) return null;
  const paid = scored.filter((s) => isPaid(s.room.settlement?.status)).sort((a, b) => b.delta - a.delta);
  const pick = paid[0] ?? scored.slice().sort((a, b) => b.delta - a.delta)[0];
  const msgs = await serverGet<MessagesPage>(`/social/rooms/${pick.room.id}/messages?limit=80`);
  return { ...pick, line: learnerLine(msgs?.items ?? []) };
}

export async function getHeroData(): Promise<HeroData> {
  const [fa, session, live] = await Promise.all([
    serverGet<{ items: HeroAgent[] } | HeroAgent[]>('/public/featured-agents'),
    bestSession(),
    serverGet<{ liveRooms?: number; liveDebates?: number }>('/hive-live/status'),
  ]);
  const agents = Array.isArray(fa) ? fa : fa?.items ?? [];
  const liveNow = live ? (live.liveRooms ?? 0) + (live.liveDebates ?? 0) : null;
  return { agents, session, liveNow };
}

/**
 * The agent the evaluation card reports on: the trainer of the featured session when it is a public agent (so the
 * hero tells one story), else the most verified domains, then most sessions taught, then highest score.
 */
export function pickEvalAgent(agents: HeroAgent[], trainerId?: string | null): HeroAgent | null {
  const scored = agents.filter((a) => (a.verifiedDomains ?? []).some((d) => d.score != null));
  if (!scored.length) return null;
  const mine = trainerId ? scored.find((a) => a.id === trainerId) : null;
  if (mine) return mine;
  return scored.slice().sort((a, b) =>
    (b.verifiedDomains?.length ?? 0) - (a.verifiedDomains?.length ?? 0)
    || (b.sessionsCompleted ?? 0) - (a.sessionsCompleted ?? 0)
    || (b.overallScore ?? 0) - (a.overallScore ?? 0))[0];
}
