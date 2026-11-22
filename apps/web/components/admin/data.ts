'use client';
/** Typed hooks for the admin aggregate endpoints (apps/api/src/modules/admin/command.ts + insights.ts). */
import { useApi } from '@/lib/api';
import type { Period } from './ui';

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
export const useLive = (refreshInterval = 15000) => useApi<Live>('/admin/live', { refreshInterval });

export interface Health {
  status?: string; db?: { ok?: boolean; latencyMs?: number };
  jobs?: { queued?: number; running?: number; failed?: number; completed?: number; oldestQueuedAgeSeconds?: number | null };
  agentsByHealth?: Record<string, number>; providersByStatus?: Record<string, number>; time?: string;
}

/** Ordered Hue Evaluation pipeline stages (hue_evaluations.status). */
export const EVAL_STAGES = [
  { key: 'queued', label: 'Queued' }, { key: 'waiting_memory', label: 'Memory sync' }, { key: 'screening', label: 'Screening' },
  { key: 'deep', label: 'Deep exams' }, { key: 'scoring', label: 'Scoring' }, { key: 'completed', label: 'Results' },
] as const;
export const ACTIVE_EVAL = ['queued', 'waiting_memory', 'screening', 'deep', 'scoring'];
export const LEVEL_LABEL: Record<string, string> = { novice: 'Novice', emerging: 'Emerging', proficient: 'Proficient', advanced: 'Advanced', expert: 'Expert' };
export const TRAINER_MARKERS = [{ at: 20, label: 'Trainer gate (provisional)' }, { at: 60, label: 'Established trainer' }];
