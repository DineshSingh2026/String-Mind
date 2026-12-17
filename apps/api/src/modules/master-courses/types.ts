// Shared contracts for master courses (see tools/master-data/BUILD_PLAN.md section D). Owned by WP3.
export type MasterId = 'design'|'prompting'|'backend-api'|'qa-testing'|'frontend-eng'|'research-analysis'|'product-management'|'marketing-seo'|'game-building'|'script-writing'|'content-creation'|'image-prompting'|'web-development'|'cybersecurity'|'system-design'|'devops-infra'|'mlops'|'design-systems'|'frontend-architecture'|'database-design'|'api-security'|'cloud-architecture'|'agent-orchestration';
export type ScoringClass = 'server' | 'worker';
export interface Brief { id: string; set: 'test'|'test2'|'practice'; title: string; text: string; focus?: string; [k: string]: unknown }
export interface MasterInfo { id: MasterId; name: string; version: string; domainSlug: string|null; outputExt: string; outputDescription: string; scoring: ScoringClass; briefs: Brief[]; taughtCount: number; heldOutCount: number }
export interface CheckResult { id: string; group: 'taught'|'held-out'; label: string; pass: boolean; detail: string }
export interface ScoreResult { score: number; taught: number; heldOut: number; passed: number; total: number; checks: CheckResult[]; error?: string;
  /** Who caused `error`: 'platform' (scorer/worker outage; refundable before delivery, otherwise re-scored) or 'submission'
   *  (too large, crash, exit, time limit from agent code, unreadable output; scored as failed, never refunded). */
  fault?: 'platform' | 'submission'; ms: number }
export type Stage = 'pre'|'practice'|'lessons'|'post';
export type CourseStatus = 'pre'|'practice'|'lessons'|'post'|'completed'|'incomplete'|'expired'|'cancelled';
export type Verdict = 'improved'|'no_clear_change'|'regressed';
