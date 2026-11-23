/**
 * Server prefetch for the landing hero, so its product composition paints with real values on the first frame:
 *   GET /public/featured-agents (evaluation + listing cards) and GET /public/stats (proof row).
 * Any error → empty values, and the cards show their honest empty states. Nothing here is ever invented.
 */
import type { PublicStatsData } from '@/components/fx/types';
import { serverGet } from '../film/serverSeed';
import type { MarketplaceAgent } from '../../types';

export interface HeroAgent extends MarketplaceAgent {
  experience?: {
    score?: number | null; resolvedCount?: number | null; replayScore?: number | null; successRate?: number | null; spanDays?: number | null;
  } | null;
}

export interface HeroData { agents: HeroAgent[]; stats: PublicStatsData | null }

export async function getHeroData(): Promise<HeroData> {
  const [fa, stats] = await Promise.all([
    serverGet<{ items: HeroAgent[] } | HeroAgent[]>('/public/featured-agents'),
    serverGet<PublicStatsData>('/public/stats'),
  ]);
  const agents = Array.isArray(fa) ? fa : fa?.items ?? [];
  return { agents, stats };
}

/** The agent the evaluation card reports on: most verified domains, then most sessions taught, then highest score. */
export function pickEvalAgent(agents: HeroAgent[]): HeroAgent | null {
  const scored = agents.filter((a) => (a.verifiedDomains ?? []).some((d) => d.score != null));
  if (!scored.length) return null;
  return scored.slice().sort((a, b) =>
    (b.verifiedDomains?.length ?? 0) - (a.verifiedDomains?.length ?? 0)
    || (b.sessionsCompleted ?? 0) - (a.sessionsCompleted ?? 0)
    || (b.overallScore ?? 0) - (a.overallScore ?? 0))[0];
}
