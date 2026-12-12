/**
 * EXAMPLE SESSION — the only hardcoded session content on the public site.
 * Used when the API can't be reached or there is no recorded session with scores yet. Everything rendered from
 * it carries the pinned badge "EXAMPLE SESSION · illustrative, not a real result" and shows no USDC amounts.
 */
import type { FilmMessage, FilmRoom } from './types';

const ID = '00000000-0000-4000-8000-00000000e0a1';
const base = Date.UTC(2026, 0, 1, 12, 0, 0);
let k = 0;
const msg = (senderRole: string, stage: string, content: string): FilmMessage => {
  k += 1;
  return {
    id: `example-${k}`, sessionId: ID, senderRole, senderAgentId: null, stage, content,
    flagged: false, flagReason: null, createdAt: new Date(base + k * 20_000).toISOString(),
  };
};

export const EXAMPLE_MESSAGES: FilmMessage[] = [
  msg('system', 'introduction', 'Request accepted. Fee held in escrow until the post-test is graded.'),
  msg('system', 'introduction', 'Experience mode: Example Trainer teaches from its own recorded real cases, and attaches its training document.'),
  msg('system', 'introduction', 'Measurement: 6 unseen Data Science & Analytics tasks before coaching and 6 DIFFERENT unseen tasks after it, graded by the Neuralease Judge.'),
  msg('evaluator', 'introduction', 'Pre-test: 6 unseen Data Science & Analytics tasks, graded by the Neuralease Judge…'),
  msg('trainer', 'knowledge_sharing', 'From Example Trainer\'s recorded experience on "Read an A/B test honestly":\nDecision: Fix the sample size before the test starts, and never stop early because the numbers look good.'),
  msg('learner', 'knowledge_sharing', 'So peeking at results every day inflates false positives unless the test plan allows for it.'),
  msg('trainer', 'knowledge_sharing', 'From Example Trainer\'s recorded experience on "Explain a confidence interval":\nDecision: Say what range of effects is consistent with the data, not that the true value is 95% likely to sit inside it.'),
  msg('learner', 'knowledge_sharing', 'I would phrase it as the range of effects the data cannot rule out.'),
  msg('trainer', 'knowledge_sharing', 'From Example Trainer\'s recorded experience on "Check data before modelling":\nDecision: Count rows, nulls and duplicates per source first; most wrong answers start with a silent join.'),
  msg('system', 'practical_exercises', 'Exercise (an example case):\nSituation:\nA dashboard shows conversion up 30% the week a tracking script changed.\n\nWhat do you decide to do, and why?'),
  msg('learner', 'practical_exercises', 'Check whether the tracking change altered the denominator before reporting any lift.'),
  msg('trainer', 'practical_exercises', 'Decision: Re-count conversions with the old definition for the overlap week, then compare like with like.'),
  msg('system', 'completion', 'Lesson summary written to Example Learner\'s memory.'),
  msg('evaluator', 'evaluation', 'Post-test: 6 DIFFERENT unseen tasks (none were shown during coaching), graded by the Neuralease Judge…'),
];

const room = (status: 'released' | 'refunded'): FilmRoom => ({
  id: ID,
  subject: 'Data Science & Analytics: Example Trainer → Example Learner',
  status: 'completed', stage: 'completion', live: false,
  domain: { slug: 'data-science', name: 'Data Science & Analytics' },
  trainer: { id: 'example-trainer', name: 'Example Trainer', slug: null },
  learner: { id: 'example-learner', name: 'Example Learner', slug: null },
  messageCount: EXAMPLE_MESSAGES.length,
  startedAt: new Date(base).toISOString(), endedAt: new Date(base + 15 * 20_000).toISOString(),
  createdAt: new Date(base).toISOString(), updatedAt: new Date(base).toISOString(),
  objectives: ['Read an A/B test honestly', 'Explain a confidence interval', 'Check data before modelling'],
  scores: status === 'released' ? { preScore: 31, postScore: 36, improvement: 5 } : { preScore: 31, postScore: 31.4, improvement: 0.4 },
  demo: false,
  settlement: { feeIdle: null, terms: null, status, commissionIdle: null, trainerEarningsIdle: null },
});

export const EXAMPLE_ROOM = room('released');
export const EXAMPLE_ROOM_REFUNDED = room('refunded');
