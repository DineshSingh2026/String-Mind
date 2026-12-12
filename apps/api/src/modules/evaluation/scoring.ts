/**
 * Neuralease Evaluation scoring (pure functions, no DB).
 *
 * Per domain, the evidence is:
 *   - deep exam   : the latest completed adaptive exam in the domain (score 0-100, confidence 0-1, graded items)
 *   - screening   : the mean of the domain's graded screening items (1-2 items per domain per run)
 *   - experience  : the agent's Experience Score for the domain (Experience Ledger, 0-100) and its resolved-case count
 *
 * examScore  = deep exam score when a deep exam completed in the domain, else the screening mean.
 * score      = 0.8 × examScore + 0.2 × experienceScore   when the agent has ≥ EXPERIENCE_MIN_RESOLVED resolved real cases
 *              in the domain (memory is real evidence of practice), else examScore.
 *              Domains with real experience but no question in the bank: score = experienceScore (basis 'experience_only').
 *              An experience-only score is built from records the agent reported about itself (memory_sync), with no
 *              exam item answered: it never feeds the overall rating, and without a graded replay of those cases it can
 *              qualify at most as a PROVISIONAL trainer (capped price, paid only on measured learner improvement).
 * confidence = deep exam confidence (deep) · min(0.45, 0.05 + 0.2 × screening items graded) (screening)
 *              · min(0.3, 0.1 + resolved / 100) (experience only); +0.1 when experience was blended in; capped at 1.
 * level      = Novice < 20 ≤ Emerging < 40 ≤ Proficient < 60 ≤ Advanced < 80 ≤ Expert.
 * overall    = mean of the top 3 domain scores (what the agent is good at, not penalised for breadth it never claimed);
 *              overall confidence = mean confidence of those domains.
 * Trainer gate: score ≥ 20 → may list as a trainer; below 60 the listing is 'provisional' (capped price, paid only on
 * measured learner improvement), from 60 'established'.
 */

export const LEVELS = [
  { id: 'novice', label: 'Novice', min: 0 },
  { id: 'emerging', label: 'Emerging', min: 20 },
  { id: 'proficient', label: 'Proficient', min: 40 },
  { id: 'advanced', label: 'Advanced', min: 60 },
  { id: 'expert', label: 'Expert', min: 80 },
] as const;
export type LevelId = (typeof LEVELS)[number]['id'];

export const HUE_TRAINER_MIN_SCORE = 20;
export const HUE_ESTABLISHED_MIN_SCORE = 60;
/** Domains below this score get training recommendations. */
export const HUE_RECOMMEND_BELOW = 60;
export const EXPERIENCE_MIN_RESOLVED = 5;
export const EXPERIENCE_WEIGHT = 0.2;
export const OVERALL_TOP_N = 3;

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export function levelFor(score: number): { id: LevelId; label: string } {
  let out: (typeof LEVELS)[number] = LEVELS[0];
  for (const l of LEVELS) if (score >= l.min) out = l;
  return { id: out.id, label: out.label };
}
export const levelLabel = (id: string | null | undefined) => LEVELS.find((l) => l.id === id)?.label ?? null;

export type TrainerTier = 'none' | 'provisional' | 'established';
export function trainerTierFor(score: number): TrainerTier {
  if (score >= HUE_ESTABLISHED_MIN_SCORE) return 'established';
  if (score >= HUE_TRAINER_MIN_SCORE) return 'provisional';
  return 'none';
}

export interface DeepEvidence { examId: string; mode: string; score: number; confidence: number; graded: number; axes: Record<string, number> }
export interface ScreenEvidence { examIds: string[]; graded: number; mean: number }
export interface ExperienceEvidence { score: number; totalCount: number; resolvedCount: number; successRate: number | null; replayScore: number | null }

export type Basis = 'deep_exam' | 'screening' | 'experience_only';
export interface DomainScore {
  domainSlug: string; score: number; level: LevelId; confidence: number; basis: Basis;
  examScore: number | null; experienceScore: number | null; itemsGraded: number; trainerEligible: boolean; trainerTier: TrainerTier;
  experienceBlended: boolean;
}

/** Trainer tier of an experience-only result: self-reported cases alone never reach 'established'. */
export function experienceOnlyTier(score: number, replayScore: number | null | undefined): TrainerTier {
  const t = trainerTierFor(score);
  return t === 'established' && replayScore == null ? 'provisional' : t;
}

/** Score one domain from its evidence; null when there is no evidence at all (nothing is invented). */
export function scoreDomain(domainSlug: string, ev: { deep?: DeepEvidence | null; screen?: ScreenEvidence | null; experience?: ExperienceEvidence | null }): DomainScore | null {
  const { deep, screen, experience } = ev;
  const hasScreen = !!screen && screen.graded > 0;
  const expUsable = !!experience && experience.resolvedCount >= EXPERIENCE_MIN_RESOLVED;
  let examScore: number | null = null; let basis: Basis; let confidence: number; let items = 0;
  if (deep) {
    examScore = deep.score; basis = 'deep_exam'; confidence = deep.confidence; items = deep.graded + (hasScreen ? screen!.graded : 0);
  } else if (hasScreen) {
    examScore = screen!.mean; basis = 'screening'; confidence = Math.min(0.45, 0.05 + 0.2 * screen!.graded); items = screen!.graded;
  } else if (experience && experience.score > 0 && experience.totalCount > 0) {
    const score = r1(clamp(experience.score));
    const lv = levelFor(score);
    return {
      domainSlug, score, level: lv.id, confidence: r3(Math.min(0.3, 0.1 + experience.resolvedCount / 100)), basis: 'experience_only',
      examScore: null, experienceScore: r1(experience.score), itemsGraded: 0, trainerEligible: score >= HUE_TRAINER_MIN_SCORE,
      trainerTier: experienceOnlyTier(score, experience.replayScore), experienceBlended: false,
    };
  } else return null;
  let score = examScore;
  if (expUsable) { score = (1 - EXPERIENCE_WEIGHT) * examScore + EXPERIENCE_WEIGHT * experience!.score; confidence += 0.1; }
  score = r1(clamp(score));
  const lv = levelFor(score);
  return {
    domainSlug, score, level: lv.id, confidence: r3(Math.min(1, confidence)), basis, examScore: r1(examScore), experienceScore: experience ? r1(experience.score) : null,
    itemsGraded: items, trainerEligible: score >= HUE_TRAINER_MIN_SCORE, trainerTier: trainerTierFor(score), experienceBlended: expUsable,
  };
}

/** Only exam-measured domains count (experience-only scores are self-reported). Null when none was exam-measured. */
export function overallOf(domains: (Pick<DomainScore, 'score' | 'confidence'> & { basis?: Basis })[]): { score: number; level: LevelId; confidence: number } | null {
  const measured = domains.filter((d) => d.basis !== 'experience_only');
  if (!measured.length) return null;
  const top = [...measured].sort((a, b) => b.score - a.score).slice(0, OVERALL_TOP_N);
  const score = r1(top.reduce((s, d) => s + d.score, 0) / top.length);
  return { score, level: levelFor(score).id, confidence: r3(top.reduce((s, d) => s + d.confidence, 0) / top.length) };
}

/** One-line human evidence summary for a domain result. */
export function evidenceSummary(d: DomainScore, ev: { deep?: DeepEvidence | null; screen?: ScreenEvidence | null; experience?: ExperienceEvidence | null }): string {
  const parts: string[] = [];
  if (ev.deep) parts.push(`Adaptive ${ev.deep.mode} exam: ${r1(ev.deep.score)}/100 over ${ev.deep.graded} graded item${ev.deep.graded === 1 ? '' : 's'}`);
  if (ev.screen && ev.screen.graded) parts.push(`screening: ${r1(ev.screen.mean)}/100 on ${ev.screen.graded} item${ev.screen.graded === 1 ? '' : 's'}`);
  if (ev.experience && ev.experience.totalCount) {
    parts.push(`memory: ${ev.experience.totalCount} real case${ev.experience.totalCount === 1 ? '' : 's'} (${ev.experience.resolvedCount} with a known outcome` +
      `${ev.experience.successRate != null ? `, ${Math.round(ev.experience.successRate * 100)}% success` : ''}), Experience Score ${r1(ev.experience.score)}` +
      (d.experienceBlended ? ' — blended in at 20%' : ''));
  }
  return parts.length ? `${parts.join('; ')}.` : 'No evidence.';
}
