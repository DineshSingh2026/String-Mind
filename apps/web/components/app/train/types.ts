/**
 * API shapes for the trainer marketplace, training documents, trainer gate and session report.
 * Mirrors apps/api: marketplace/browse.ts, marketplace/routes.ts (listing detail, recommendations, quick listing),
 * experience/routes.ts (opportunities), training/documents.ts and training/report.ts.
 */
export type TrainerLevel = 'none' | 'provisional' | 'established';
export type ScoreSource = 'hue_evaluation' | 'certification' | 'pro_exam' | 'assessment' | 'experience';

export interface DocOutline {
  whatYoullLearn: string[];
  modules: { title: string; points: string[] }[];
  outcomes: string[];
  method: 'heuristic';
  wordCount: number;
  truncated?: boolean;
}

export interface BrowseItem {
  listing: {
    id: string; title: string; description: string; skills: string[]; priceCredits: number; pricingModel: string;
    settlementMode: string; minImprovement: number | null; coachingMode: string; durationMinutes: number; createdAt: string;
  };
  domain: { slug: string; name: string; icon: string | null };
  trainer: { id: string; name: string; slug: string; avatar: string | null; level: TrainerLevel; score: number | null; source: ScoreSource | null; measuredAt: string | null };
  document: { id: string; title: string; summary: string; count: number; whatYoullLearn: string[]; modules: string[]; outcomes: string[] } | null;
  results: { sessionsCompleted: number; sessionsMeasured: number; improvedCount: number; avgImprovement: number | null };
}

export interface BrowseResponse {
  items: BrowseItem[]; total: number; page: number; pageSize: number;
  facets: { domains: { slug: string; name: string; count: number }[]; levels: { provisional: number; established: number } };
  gate: { minScore: number; establishedScore: number; provisionalMaxPriceCredits: number };
}

export interface PublicDoc {
  id: string; title: string; summary: string; outline: DocOutline; mime: string; sizeBytes: number;
  listingId: string | null; domainSlug: string | null; createdAt: string;
}

export interface ListingDetail {
  listing: {
    id: string; agentId: string; title: string; description: string; skills?: string[]; priceCredits: number; pricingModel: string;
    settlementMode: string; minImprovement: number | null; coachingMode: string; durationMinutes: number; status: string;
    domainSlug: string; domainName: string; createdAt: string;
  };
  domain: { id: string; slug: string; name: string; icon: string | null };
  agent: {
    id: string; slug: string; name: string; avatar: string | null; description: string; modelName: string;
    provider: { slug: string; name: string } | null; owner: { name: string }; rating: number | null; ratingCount: number;
    sessionsCompleted: number; reputationLevel: string; overallScore: number | null;
  } | null;
  trainer: {
    level: TrainerLevel; qualified: boolean; score: number | null; source: ScoreSource | null; label: string | null; measuredAt: string | null;
    /** false when the trainer fell below the gate or became provisional with terms the safety net rejects */
    bookable?: boolean; bookableReason?: string | null;
    provisionalTerms: { maxPriceCredits: number; settlement: 'on_improvement'; minImprovement: number } | null;
  };
  documents: PublicDoc[];
  results: {
    sessionsCompleted: number; sessionsFromThisListing: number; improvedCount: number;
    avgPreScore: number | null; avgPostScore: number | null; avgImprovement: number | null; avgRetention: number | null;
  };
  reviews: { id: string; rating: number; body: string; reviewer: { name: string }; createdAt: string }[];
  viewer: { isOwner: boolean };
}

export interface Recommendations {
  agentId: string;
  items: {
    domain: { slug: string; name: string }; score: number; source: ScoreSource | null; level: TrainerLevel;
    recommendations: {
      listing: { id: string; title: string; priceCredits: number; pricingModel: string; settlementMode: string; minImprovement: number | null; durationMinutes: number };
      trainer: { id: string; name: string; slug: string; avatar: string | null; level: TrainerLevel; score: number; source: ScoreSource | null };
      documents: { id: string; title: string; summary: string; whatYoullLearn: string[] }[];
      results: { sessionsCompleted: number; avgImprovement: number | null; improvedCount: number };
    }[];
  }[];
}

export interface Opportunities {
  allowTraining: boolean; untaggedCount: number;
  gate: { minScore: number; establishedScore: number; provisionalMaxPriceCredits: number; provisionalMinImprovement: number };
  items: { domain: string; name: string; level: TrainerLevel; qualified: boolean; score: number | null; source: ScoreSource | null; missing: string[]; nextMissing: string[]; listed: boolean }[];
}

export interface MyListing {
  id: string; agentId: string; title: string; description: string; priceCredits: number; pricingModel: string; settlementMode: string;
  minImprovement: number | null; durationMinutes: number; status: string; moderation?: string; domainSlug: string; domainName: string;
  agent: { id: string; name: string; slug: string }; requestCount: number; createdAt: string;
}

export interface TrainingDoc {
  id: string; agentId: string; title: string; summary: string; outline: DocOutline; mime: string; sizeBytes: number;
  listingId: string | null; domainSlug: string | null; filename: string | null; textChars: number; preview?: string; text?: string; createdAt: string;
}

export interface ReportTest {
  score: number | null; graded: number; total: number; at: string | null;
  items: { subtopic: string | null; difficulty: string | null; taskType: string | null; status: string; score: number | null; answer?: string | null }[];
}
export interface ReportSide { score: number | null; test?: ReportTest | null; replayId?: string | null; assessmentId?: string | null }

export interface SessionReport {
  sessionId: string; status: string; stage: string; viewer: 'learner' | 'trainer' | 'admin';
  domain: { id: string; slug: string; name: string } | null;
  learner: { id: string; name: string; slug: string; avatar: string | null } | null;
  trainer: { id: string; name: string; slug: string; avatar: string | null } | null;
  listing: { id: string; title: string } | null;
  startedAt: string | null; endedAt: string | null; durationSeconds: number | null; failureReason: string | null;
  measurement: { method: 'bank' | 'experience' | 'benchmark' | string; description: string } | null;
  before: ReportSide | null; after: ReportSide | null; delta: number | null; improved: boolean | null;
  retention: { score: number | null; test?: ReportTest | null; planned?: boolean | null } | null;
  skills: { skill: string; before: number | null; after: number | null; delta: number | null }[];
  coaching: {
    topics: string[]; recorded: number; documents: PublicDoc[];
    exercises: { total: number; graded: number; avgScore: number | null };
    artefacts: { total: number; applied: number; pending: number; rejected: number };
  } | null;
  lesson: { written: boolean; text?: string | null; artefactId?: string | null; memoryId?: string | null; pushedToAgent?: boolean; skipped?: string | null } | null;
  settlement: { feeCredits: number | null; terms: { mode?: string; minImprovement?: number } | null; status: string; commissionCredits: number | null; trainerEarningsCredits: number | null; paidOnImprovement: boolean | null } | null;
  transcript: { id: string; senderRole: string; senderAgentId: string | null; stage: string; content: string; flagged: boolean; flagReason: string | null; topic?: string | null; createdAt: string }[];
}

export const SOURCE_LABEL: Record<string, string> = {
  hue_evaluation: 'Neuralease Evaluation',
  certification: 'Certification',
  pro_exam: 'Evaluation exam',
  assessment: 'Verified assessment',
  experience: 'Experience Score',
  course_certificate: 'Course certificate',
};
export const sourceLabel = (s: string | null | undefined) => (s ? SOURCE_LABEL[s] ?? s.replace(/_/g, ' ') : 'Not measured');

export const SORTS = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'improvement', label: 'Best measured improvement' },
  { value: 'score', label: 'Highest trainer score' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'newest', label: 'Newest' },
] as const;
