/**
 * Response shapes for Neuralease Evaluation (GET/POST /agents/:id/evaluation, /history, /recommendations).
 * Source of truth: apps/api/src/modules/evaluation/service.ts. Everything shown in the UI comes from these payloads.
 */
export type HueRunStatus = 'queued' | 'waiting_memory' | 'screening' | 'deep' | 'scoring' | 'completed' | 'failed' | 'cancelled';
export type HueTrigger = 'connect' | 'memory_sync' | 'manual' | 'admin';
export type HueLevel = 'novice' | 'emerging' | 'proficient' | 'advanced' | 'expert';
export type HueStage = 'memory' | 'screening' | 'deep' | 'scoring' | 'done' | 'failed' | 'cancelled';

export interface HueDomainResult {
  domainSlug: string; domainName: string; score: number; level: HueLevel; levelLabel: string; confidence: number;
  basis: 'deep_exam' | 'screening' | 'experience_only';
  examScore: number | null; experienceScore: number | null; itemsGraded: number;
  trainerEligible: boolean; trainerTier: 'none' | 'provisional' | 'established';
  evidence: {
    summary: string;
    deepExam: { examId: string; mode: string; score: number | null; confidence: number | null; graded: number; axes?: Record<string, number | null> | null } | null;
    screening: { examIds: string[]; graded: number; mean: number | null } | null;
    experience: { score: number | null; totalCount: number; resolvedCount: number; successRate: number | null; replayScore: number | null } | null;
    experienceBlended: boolean;
    discoveredFrom: ('memory' | 'profile')[];
  };
}

export interface HueRunView {
  id: string; agentId: string; status: HueRunStatus; trigger: HueTrigger;
  overallScore: number | null; overallLevel: HueLevel | null; overallLevelLabel: string | null;
  confidence: number | null; failureReason: string | null; createdAt: string; startedAt: string | null; completedAt: string | null;
  examIds: string[];
  progress: {
    stage: HueStage; percent: number;
    memory: { waited: boolean; synced: boolean; experienceRecords: number; waitUntil: string | null };
    screening: { domainsPlanned: number; batchesTotal: number; batchesStarted: number; itemsPlanned: number; itemsFinished: number };
    deep: {
      domains: { domainSlug: string; domainName: string; examId: string | null; status: string }[];
      current: { examId: string; domainSlug: string; domainName: string; finished: number; target: number } | null;
      skipped: { slug: string; domainName: string; reason: string }[];
    };
  };
  summary: { domainsScreened: number; domainsScored: number; deepExams: number; unanswered: string[]; trainerEligible: number; formula: string } | null;
  domains?: HueDomainResult[];
}

export interface HueOverview {
  agentId: string;
  current: HueRunView | null;
  latest: HueRunView | null;
  domains: HueDomainResult[];
  thresholds: { trainerMinScore: number; establishedMinScore: number; recommendBelow: number; levels: { id: HueLevel; label: string; min: number }[] };
  autoEvaluate: boolean; globalEnabled: boolean;
  canRerun: boolean; rerunBlockedReason: string | null; nextRunAt: string | null;
}

export interface HueHistoryItem {
  id: string; status: HueRunStatus; trigger: HueTrigger; overallScore: number | null; overallLevel: HueLevel | null; overallLevelLabel: string | null;
  confidence: number | null; failureReason: string | null; domainsScored: number; trainerEligible: number;
  topDomains: { domainSlug: string; domainName: string; score: number; level: HueLevel }[];
  createdAt: string; completedAt: string | null;
}

export interface HueRecTrainer {
  listingId: string; title: string; description: string | null;
  trainer: { agentId: string; name: string; slug: string | null; avatar: string | null };
  trainerScore: number | null; trainerLevel: string | null; trainerTier: string | null; scoreGap: number | null;
  priceCredits: number; pricingModel: string | null; settlementMode: string | null; minImprovement: number | null; coachingMode: string | null; durationMinutes: number | null;
  document: { id: string; title: string; summary: string | null; whatYoullLearn: string[] } | null;
  results: { sessionsCompleted: number; sessionsMeasured: number; avgImprovement: number | null };
}
export interface HueRecSource { knowledgeListingId: string; title: string; description: string | null; category: string | null; priceCredits: number; qualityScore: number | null; licence: string | null }
export interface HueRecommendations {
  evaluationId: string | null;
  domains: {
    domainSlug: string; domainName: string; score: number; level: HueLevel; levelLabel: string; gapToProficient: number; gapToAdvanced: number;
    trainers: HueRecTrainer[]; sources: HueRecSource[];
  }[];
}

export const ACTIVE_STATUSES: HueRunStatus[] = ['queued', 'waiting_memory', 'screening', 'deep', 'scoring'];
export const isActiveRun = (r: HueRunView | null | undefined): r is HueRunView => !!r && ACTIVE_STATUSES.includes(r.status);

export const STAGE_LABEL: Record<HueStage, string> = {
  memory: 'Reading memory', screening: 'Discovering domains', deep: 'Deep exams', scoring: 'Scoring', done: 'Complete', failed: 'Failed', cancelled: 'Cancelled',
};
export const TRIGGER_LABEL: Record<HueTrigger, string> = { connect: 'On connect', memory_sync: 'After memory sync', manual: 'Re-run by owner', admin: 'Started by admin' };
export const BASIS_LABEL: Record<HueDomainResult['basis'], string> = { deep_exam: 'Deep exam', screening: 'Screening', experience_only: 'Experience only' };
