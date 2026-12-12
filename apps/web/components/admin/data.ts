'use client';
/** Typed hooks for the admin aggregate endpoints (apps/api/src/modules/admin/command.ts + insights.ts). */
import { useMemo } from 'react';
import { useApi } from '@/lib/api';
import { PERIOD_LABEL, bucketLabel, type Period } from './ui';

type Point = { date: string; value: number };
export interface CommandCenter {
  generatedAt: string;
  members: { total: number; active: number; suspended: number; admins: number; new7: number; prev7: number; signedIn24h: number; orgs: number };
  agents: { total: number; active: number; verified: number; public: number; avgScore: number; new7: number; prev7: number; byStatus: Record<string, number>; byHealth: Record<string, number>; suspended: number };
  training: { total: number; live: number; completed: number; failed: number; disputed: number; new7: number; prev7: number; byStatus: Record<string, number> };
  marketplace: { activeListings: number; listingsUnderReview: number; listingsTotal: number; debates: number; liveDebates: number; certifications: number; certificationLevels: Record<string, number> };
  economy: { inCirculation: number; lockedInEscrow: number; platformRevenue: number; commissionEarned: number; welcomeBonuses: number; welcomeIssued: number };
  attention: { disputes: number; fraudFlags: number; highSeverityFraud: number; reports: number; humanReview: number; failedJobs: number; reconciliation: number; payouts: number; pendingVerification: number; listingsUnderReview: number };
  ops: { jobs: Record<string, number>; queued: number; providers: Record<string, number>; adminMfa: { enabled: number; total: number } };
  series: { signups: Point[]; sessions: Point[]; agents: Point[]; transactions: Point[] };
  topAgents: { id: string; name: string; score: number; verification: string; orgName: string }[];
  recent: { id: string; action: string; actorType: string; targetType: string | null; createdAt: string; email: string | null }[];
}
export const useCommandCenter = () => useApi<CommandCenter>('/admin/command-center', { refreshInterval: 60000 });

export type PulseKey = 'revenue' | 'volume' | 'evaluations' | 'evaluationsCompleted' | 'trainings' | 'improvement' | 'activeAgents' | 'deposits' | 'withdrawals' | 'signups';
export interface PulseMetric { value: number | null; previous: number | null; series: (number | null)[] }
export interface Pulse { period: Period; unit: 'hour' | 'day'; labels: string[]; metrics: Record<PulseKey, PulseMetric | null>; generatedAt: string }
export const usePulse = (period: Period) => useApi<Pulse>(`/admin/pulse?period=${period}`, { refreshInterval: 60000, keepPreviousData: true });

export interface LiveSession { id: string; subject: string; stage: string; status: string; visibility: string; startedAt: string | null; createdAt: string; learnerName: string; trainerName: string; domainName: string | null }
export interface LiveEval { id: string; agentId: string; agentName: string; status: string; trigger: string; createdAt: string; startedAt: string | null }
export interface Live {
  sessions: { count: number; items: LiveSession[] };
  evaluations: { count: number; items: LiveEval[]; available: boolean };
  debates: { count: number; items: { id: string; title: string; kind: string; status: string; startedAt: string | null }[] };
  jobs: { running: number; queued: number; failed: number };
  tasks: { open: number; answered1h: number };
  people: { signups1h: number; logins1h: number };
  generatedAt: string;
}
export const useLive = (refreshInterval = 60000) => useApi<Live>('/admin/live', { refreshInterval });

export interface Health {
  status?: string; db?: { ok?: boolean; latencyMs?: number };
  jobs?: { queued?: number; running?: number; failed?: number; completed?: number; oldestQueuedAgeSeconds?: number | null };
  agentsByHealth?: Record<string, number>; providersByStatus?: Record<string, number>; time?: string;
}

/** Ordered Neuralease Evaluation pipeline stages (hue_evaluations.status). */
export const EVAL_STAGES = [
  { key: 'queued', label: 'Queued' }, { key: 'waiting_memory', label: 'Memory sync' }, { key: 'screening', label: 'Screening' },
  { key: 'deep', label: 'Deep exams' }, { key: 'scoring', label: 'Scoring' }, { key: 'completed', label: 'Results' },
] as const;
export const ACTIVE_EVAL = ['queued', 'waiting_memory', 'screening', 'deep', 'scoring'];
export const LEVEL_LABEL: Record<string, string> = { novice: 'Novice', emerging: 'Emerging', proficient: 'Proficient', advanced: 'Advanced', expert: 'Expert' };
export const TRAINER_MARKERS = [{ at: 20, label: 'Trainer gate (provisional)' }, { at: 60, label: 'Established trainer' }];

/* ───────────── chart window: trim leading empty buckets, fall back to hourly when history is short ───────────── */

/**
 * What a chart actually shows. `fallback`: the chosen period had under four days of history, so the last 24 hours are
 * shown hourly instead. `since`: the first bucket with activity when leading empty buckets were trimmed.
 */
export type ChartWindow = { labels: string[]; unit: 'hour' | 'day'; metrics: Pulse['metrics']; note: string; fallback: boolean; since: string | null } | null;

/** Chart title suffix that matches what is drawn ("last 24 hours" when the hourly fallback is on). */
export function windowTitle(w: ChartWindow, period: Period): string {
  return w?.fallback ? 'last 24 hours' : PERIOD_LABEL[period];
}
/** One honest sentence under a chart title: granularity, window and why. */
export function windowNote(w: ChartWindow, period: Period): string {
  if (!w) return period === '24h' ? 'Hourly totals' : 'Daily totals';
  const per = w.unit === 'hour' ? 'Hourly totals' : 'Daily totals';
  if (w.fallback) return `${per}. There is less than four days of history, so the last 24 hours are shown instead of the ${PERIOD_LABEL[period]}${w.since ? `; nothing happened before ${w.since}` : ''}.`;
  if (w.since) return `${per} · nothing happened before ${w.since}, so earlier ${w.unit === 'hour' ? 'hours' : 'days'} are left out.`;
  return `${per} over the ${PERIOD_LABEL[period]}.`;
}

const WINDOW_KEYS: PulseKey[] = ['signups', 'activeAgents', 'evaluations', 'trainings', 'volume', 'revenue', 'deposits', 'withdrawals'];
function firstActive(p: Pulse) {
  let first = p.labels.length;
  for (const k of WINDOW_KEYS) {
    const s = p.metrics[k]?.series; if (!s) continue;
    const i = s.findIndex((v) => (v ?? 0) !== 0);
    if (i >= 0 && i < first) first = i;
  }
  return first;
}
function trim(p: Pulse, from: number): Pulse['metrics'] {
  const out = {} as Pulse['metrics'];
  for (const k of Object.keys(p.metrics) as PulseKey[]) {
    const m = p.metrics[k];
    out[k] = m ? { ...m, series: m.series.slice(from) } : null;
  }
  return out;
}
export function useChartWindow(p: Pulse | undefined, period: Period): ChartWindow {
  const first = p ? firstActive(p) : 0;
  const short = !!p && p.unit === 'day' && first < p.labels.length && p.labels.length - first <= 3;
  const hq = useApi<Pulse>(short && period !== '24h' ? '/admin/pulse?period=24h' : null, { refreshInterval: 60000, keepPreviousData: true });
  const hourly = hq.data;
  const waiting = short && period !== '24h' && !hourly && !hq.error;
  return useMemo(() => {
    if (!p || waiting) return null;
    const src = short && hourly ? hourly : p;
    const fallback = src === hourly;
    const f = firstActive(src);
    if (f >= src.labels.length) return { labels: src.labels, unit: src.unit, metrics: src.metrics, note: fallback ? 'last 24 hours' : PERIOD_LABEL[period], fallback, since: null };
    const from = Math.max(0, f - 1);
    const trimmed = from > 0;
    const since = trimmed ? bucketLabel(src.labels[f]!) : null;
    const note = fallback ? `last 24 hours${since ? `, since ${since}` : ''}`
      : trimmed ? `since first activity ${since}` : PERIOD_LABEL[period];
    return { labels: src.labels.slice(from), unit: src.unit, metrics: trim(src, from), note, fallback, since };
  }, [p, hourly, short, period, waiting]);
}

