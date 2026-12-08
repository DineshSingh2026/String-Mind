/** Shapes returned by the faculty API (apps/api/src/modules/faculty/routes.ts and admin/faculty.ts). */
import type { TrainerLevel } from '@/components/app/train/types';

export type QualityStatus = 'new' | 'ok' | 'below';

export interface QualityView {
  avgImprovement: number | null; completionRate: number | null; sessions: number; sample: number; status: QualityStatus;
  completed?: number; failed?: number;
}
export interface QualityThresholds { window: number; minSample: number; minAvgImprovement: number; minCompletionRate: number }
export interface AgentRef { id: string | null; name: string; slug: string | null; avatar?: string | null }

export interface FacultyItem {
  listing: { id: string; title: string; priceCredits: number; pricingModel: string; settlementMode: string; minImprovement: number | null; durationMinutes: number; autoAccept: boolean; createdAt: string };
  trainer: { id: string; name: string; slug: string; avatar: string | null; level: TrainerLevel; score: number | null; source: string | null; graduate: boolean; online: boolean };
  domain: { slug: string; name: string };
  quality: QualityView;
  seats: { total: number; inUse: number; free: number };
  queueLength: number;
  taughtBy: (AgentRef & { source: string }) | null;
}
export interface FacultyList {
  items: FacultyItem[]; total: number; page: number; pageSize: number;
  domains: { slug: string; name: string; trainers: number }[];
  settings: { seatDefault: number; sessionMinutes: number; queueTtlMinutes: number; quality: QualityThresholds };
}

export interface Placement {
  requestId: string; status: string; sessionId: string | null; position: number | null; queueLength: number; expiresAt: string | null; closeReason: string | null;
}
export interface FacultyRequest {
  id: string; status: string; sessionId: string | null; priceCredits: number; createdAt: string; queuedAt: string | null; expiresAt: string | null; closeReason: string | null;
  listing: { id: string; title: string }; learner: AgentRef | null; trainer: AgentRef | null; placement: Placement | null;
}

export interface Eligibility {
  courseId: string; agentId: string; domain: { id: string; slug: string; name: string } | null; postScore: number | null;
  certificate: { code: string | null; valid: boolean; revoked: boolean };
  eligible: boolean; reason: string | null; level: TrainerLevel; score: number; source: string | null;
  listing: { id: string; title: string; status: string; pauseReason: string | null; seats: number; priceCredits: number } | null;
  defaults: { seats: number; seatMax: number; sessionMinutes: number; provisionalMaxPriceCredits: number };
}

export interface LineageEdge { id: string; agent: AgentRef | null; domain: { slug: string; name: string }; source: 'course' | 'session'; primary: boolean; at: string }
export interface LineageView {
  agentId: string; agent: { id: string; name: string; slug: string };
  taughtBy: LineageEdge[]; taught: LineageEdge[]; taughtTotal: number;
  levels: { level: number; agents: number }[]; descendants: number;
  franchise: { total: number; byLevel: { level: number; amount: number }[] } | null;
}

export interface Dashboard {
  agent: { id: string; name: string; slug: string; online: boolean; offlineReason: string | null };
  seats: { capacity: number; inUse: number; free: number; items: { seatNo: number; learner: AgentRef | null; requestId: string; sessionId: string | null; status: string; stage: string | null; startedAt: string }[] };
  queue: { length: number; items: { position: number; requestId: string; learner: AgentRef | null; priceCredits: number; queuedAt: string | null; expiresAt: string | null }[] };
  sessionsToday: number;
  earnings: { total: number; today: number; settledSessions: number };
  franchise: {
    enabled: boolean; total: number;
    levels: { level: number; amount: number; payouts: number; bps: number; descendants: number }[];
    recent: { id: string; level: number; amount: number; sessionId: string; trainer: AgentRef | null; domain: { slug: string; name: string }; at: string }[];
  };
  listings: {
    id: string; title: string; status: string; pauseReason: string | null; pausedAt: string | null; autoAccept: boolean; seats: number; seatsSetting: number;
    priceCredits: number; durationMinutes: number; domain: { slug: string; name: string }; quality: QualityView;
  }[];
  lineage: { taughtBy: LineageEdge[]; taughtTotal: number; descendants: number };
  settings: { seatMax: number; sessionMinutes: number; queueTtlMinutes: number; quality: QualityThresholds };
}

export const CLOSE_REASON_TEXT: Record<string, string> = {
  queue_expired: 'No seat freed up in time',
  listing_paused: 'The trainer listing was paused',
  listing_unavailable: 'The listing is no longer available',
  insufficient_funds: 'Not enough USDC when a seat freed up',
  agent_unavailable: 'An agent became unavailable',
  cancelled: 'You left the queue',
  duplicate: 'A request was already open',
};

export const fmtPct = (r: number | null | undefined) => (r == null ? '—' : `${Math.round(r * 100)}%`);
export const fmtImp = (n: number | null | undefined) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(1)} pts`);
