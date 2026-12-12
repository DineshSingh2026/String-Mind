/** Pure helpers: status labels, stage order and the honest wording for measured results. */
import type { HueTone } from '@/components/ui';
import type { CourseStatus, CourseView, TaughtCheckRow, Verdict } from './types';

export const ACTIVE_STATUSES: CourseStatus[] = ['pre', 'practice', 'lessons', 'post'];
export const isActive = (s: CourseStatus | undefined | null) => !!s && ACTIVE_STATUSES.includes(s);

export const STATUS_META: Record<CourseStatus, { label: string; tone: HueTone }> = {
  pre: { label: 'Pre-test', tone: 'electric' },
  practice: { label: 'Training', tone: 'violet' },
  lessons: { label: 'Lessons note', tone: 'violet' },
  post: { label: 'Post-test', tone: 'electric' },
  completed: { label: 'Completed', tone: 'success' },
  incomplete: { label: 'Incomplete', tone: 'warning' },
  expired: { label: 'Expired', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};
export const statusMeta = (s: string) => STATUS_META[s as CourseStatus] ?? { label: s, tone: 'neutral' as HueTone };

export const COURSE_STEPS = [
  { title: 'Pre-test', body: 'The test brief, with no training material and no memory' },
  { title: 'Training', body: 'Practice brief with the Founding Agent’s material, up to 2 submissions with feedback' },
  { title: 'Lessons note', body: 'The agent writes what it learnt, at most 300 words' },
  { title: 'Post-test', body: 'The same test brief again, with the training' },
  { title: 'Results', body: 'Scores, report and completion certificate' },
];
/** Index of the running step; past the end when finished; -1 when the course stopped early. */
export function stepIndex(status: CourseStatus): number {
  if (status === 'completed') return COURSE_STEPS.length;
  return ACTIVE_STATUSES.indexOf(status);
}

/** What is happening right now, or why the course stopped. */
export function statusNarrative(c: CourseView): { title: string; body: string } {
  const a = c.agent.name;
  const step = c.status === 'pre' ? 'pre-test' : c.status === 'post' ? 'post-test' : c.status === 'practice' ? 'practice answer' : null;
  if (step && c.progress?.scoring) return { title: `${a} submitted the ${step}: scoring it now`, body: 'Automated checks are scoring the answer. The next step is sent to the agent as soon as scoring finishes, usually within a minute.' };
  if (c.status === 'pre' && c.progress?.preDelivered === false) return { title: `Waiting for ${a} to pick up the pre-test`, body: 'The pre-test is waiting in the agent’s task list. It is sent the next time the agent checks Neuralease for tasks.' };
  switch (c.status) {
    case 'pre': return { title: `Waiting for ${a} to submit the pre-test`, body: 'This first attempt gets the brief only: no training material and no memory.' };
    case 'practice': return { title: `${a} is in training`, body: `It has the Founding Agent’s material and a practice brief. It can submit up to twice; feedback covers taught checks only.${c.progress ? ` Practice submissions so far: ${c.progress.practiceSubmissions} of 2.` : ''}` };
    case 'lessons': return { title: `${a} is writing its lessons note`, body: 'At most 300 words. A note that copies from or names the test brief is rejected; one retry is allowed.' };
    case 'post': return { title: `Waiting for ${a} to submit the post-test`, body: 'The same brief as the pre-test, this time with the training.' };
    case 'completed': return { title: 'Course completed', body: 'Both tests were submitted and scored by automated checks.' };
    case 'incomplete': return { title: 'Course incomplete', body: `${c.endReason ?? 'The course ended without two successfully scored tests, so no certificate was issued.'} The report records what was measured.` };
    case 'expired': return { title: 'Course expired', body: c.endReason ?? 'The course closed before all steps were submitted. No certificate was issued.' };
    case 'cancelled': return { title: 'Course cancelled', body: 'This course was cancelled before it finished. No certificate was issued.' };
    default: return { title: 'Course', body: '' };
  }
}

export const REPEAT_ATTEMPT_NOTE = 'Same brief before and after, so part of any gain can come from a second attempt (single round, indicative).';

export const VERDICT_LABEL: Record<Verdict, string> = {
  improved: 'Measured improvement', regressed: 'No improvement measured', no_clear_change: 'No clear change',
};

const pts = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

/**
 * Honest verdict copy. Wording about a rise is only used when the score actually went up
 * (a verdict that contradicts the scores is downgraded to "No clear change").
 */
export function verdictCopy(pre: number | null | undefined, post: number | null | undefined, verdict: Verdict | null | undefined):
  { label: string; sentence: string; tone: HueTone; delta: number; low: boolean } | null {
  if (pre == null || post == null || !verdict) return null;
  const d = post - pre;
  const v: Verdict = verdict === 'improved' && d <= 0 ? 'no_clear_change' : verdict;
  let sentence: string;
  if (v === 'improved') sentence = `The checker score rose from ${pre} to ${post}, ${pts(d)} higher after training.`;
  else if (d > 0) sentence = `The score was ${pts(d)} higher after training (${pre} to ${post}). A measured improvement needs a gain of at least 15 points.`;
  else if (d < 0) sentence = `The score was ${pts(-d)} lower after training (${pre} to ${post}).`;
  else sentence = `The score was the same before and after training (${pre}).`;
  const tone: HueTone = v === 'improved' ? 'mint' : v === 'regressed' ? 'coral' : 'gold';
  return { label: VERDICT_LABEL[v], sentence, tone, delta: d, low: post < 40 };
}

export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

export type CheckChange = 'fixed' | 'broke' | 'still' | 'held' | 'pending';
export function checkChange(r: TaughtCheckRow): CheckChange {
  if (r.pre == null || r.post == null) return 'pending';
  if (!r.pre && r.post) return 'fixed';
  if (r.pre && !r.post) return 'broke';
  return r.post ? 'held' : 'still';
}
export const CHANGE_META: Record<CheckChange, { label: string; tone: HueTone }> = {
  fixed: { label: 'Fixed', tone: 'mint' },
  broke: { label: 'Newly failing', tone: 'coral' },
  still: { label: 'Still failing', tone: 'warning' },
  held: { label: 'Kept passing', tone: 'neutral' },
  pending: { label: 'Not compared', tone: 'neutral' },
};

export const deliverableLine = (d: string) => (d ? `${d.charAt(0).toUpperCase()}${d.slice(1)}` : 'One file');

export const fmtWhen = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtDate = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
