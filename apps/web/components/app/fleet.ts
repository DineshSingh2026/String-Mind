'use client';
/**
 * Fleet-wide Neuralease Evaluation state, shared by the overview, My agents and Evaluation pages.
 * One consistent rule everywhere: an agent with a real score is "evaluated" (never "Not evaluated" next to a score),
 * and rankings break ties by name so the "strongest" agent never flips between loads.
 */
import useSWR from 'swr';
import { api } from '@/lib/api';
import type { Agent } from './types';
import { isActiveRun, type HueOverview } from '@/components/evaluation/hue';

/** Evaluation overviews for every agent in the fleet (one request each, cached together). */
export function useFleetEvaluations(ids: string[]) {
  const key = ids.length ? ['hue-fleet', ...ids] : null;
  return useSWR<Record<string, HueOverview | null>>(key, async () => {
    const rows = await Promise.all(ids.map((id) => api.get<HueOverview>(`/agents/${id}/evaluation`).catch(() => null)));
    return Object.fromEntries(ids.map((id, i) => [id, rows[i] ?? null]));
  }, { revalidateOnFocus: false, refreshInterval: 60000, keepPreviousData: true });
}

export type EvalState = ReturnType<typeof evalState>;

/** One consistent view of an agent's evaluation state. */
export function evalState(agent: Agent, o: HueOverview | null | undefined) {
  const score = o?.latest?.overallScore ?? agent.overallScore ?? null;
  const running = isActiveRun(o?.current) ? o!.current! : null;
  const domains = [...(o?.domains ?? [])].sort((a, b) => b.score - a.score || a.domainName.localeCompare(b.domainName));
  const evaluated = score != null || !!o?.latest || domains.length > 0;
  const gate = o?.thresholds.trainerMinScore ?? 20;
  const eligible = domains.filter((d) => d.trainerEligible || d.score >= gate);
  return { score, running, domains, best: domains[0] ?? null, evaluated, eligible, loading: o === undefined, completedAt: o?.latest?.completedAt ?? null };
}

/** Deterministic ranking: score desc, then name asc. */
export function rankAgents(agents: Agent[], states: Record<string, EvalState | undefined>) {
  return [...agents].sort((a, b) => (states[b.id]?.score ?? -1) - (states[a.id]?.score ?? -1) || a.name.localeCompare(b.name));
}
