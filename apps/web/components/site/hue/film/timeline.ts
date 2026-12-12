/**
 * buildTimeline — pure, deterministic scene table for the training film. No React, no randomness:
 * the same room + messages always give the same film, so scrubbing is exact.
 *
 * Numbers in this file are timing constants (seconds) and layout counts only. Every score, amount and line
 * the film shows is read from the API objects passed in.
 */
import { DOMAINS } from '@aix/shared';
import { CORE_CELLS, hash01, spectrum } from './geom';
import {
  caseCount, escrowLine, excerpt, hasTrainingDocument, humanise, keyLine, memoryLine, testSize, tidy, topic,
} from './extract';
import type { ExerciseBeat, Film, FilmMessage, FilmRoom, FilmSource, PacketBeat, Scene, SceneId, Verdict } from './types';

/** Compressed 40 s cut (seconds). */
export const CUT = {
  escrow: 0, pre: 3.5, coach: 8, practice: 22, memory: 30, verdict: 33, end: 38, duration: 40,
} as const;
/** In-scene offsets (seconds after the scene starts). */
export const BEAT = {
  travel: 1.2, replyDelay: 0.2, verdictCard: 3, exerciseLen: 4, realCap: 360,
} as const;
const MAX_PACKETS = 5;
const MAX_EXERCISES = 2;
const MAX_REPLIES = 2;

export const CHAPTER_LABEL: Record<SceneId, string> = {
  escrow: 'Escrow', pre: 'Pre-test', coach: 'Coaching', practice: 'Practice', memory: 'Memory', verdict: 'Verdict', end: 'End',
};

export interface TimelineOpts {
  source: FilmSource;
  trainerScore?: number | null;
  realTime?: boolean;
  /** excerpt length for captions: 140 desktop, 110 phone */
  excerptLen?: number;
}

/** A settlement that paid the trainer. The API reports it as 'settled' (older records: 'released'). */
export const isPaid = (s: string | null | undefined): boolean => s === 'released' || s === 'settled';

export function sign(n: number, d = 2) { return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}`; }

export function deltaText(delta: number | null): { text: string; tone: 'up' | 'flat' | 'down' | 'none' } {
  if (delta == null) return { text: 'Change not recorded', tone: 'none' };
  if (delta > 0.05) return { text: `${sign(delta)} pts measured`, tone: 'up' };
  if (delta < -0.05) return { text: `${sign(delta)} pts measured`, tone: 'down' };
  return { text: 'No measurable change', tone: 'flat' };
}

/** Settlement terms in words, from room.settlement.terms only (set on the trainer's listing). */
export function termsOf(terms: { mode?: string; minImprovement?: number | null } | null | undefined): { bar: number | null; text: string | null } {
  if (!terms?.mode) return { bar: null, text: null };
  if (terms.mode === 'on_improvement') {
    const bar = terms.minImprovement ?? null;
    return { bar, text: bar != null ? `Paid only on +${bar} pts improvement · terms set on the listing` : 'Paid only on measured improvement · terms set on the listing' };
  }
  if (terms.mode === 'on_completion') return { bar: null, text: 'Paid when the session completes · terms set on the listing' };
  return { bar: null, text: `Terms: ${humanise(terms.mode)}` };
}

/** "+2.45 / bar +5" — the change always shown next to the bar it was judged against. */
export function deltaVsBar(delta: number | null, bar: number | null) {
  const d = deltaText(delta);
  return bar != null && delta != null ? `${d.text} · bar +${bar}` : d.text;
}

function buildVerdict(room: FilmRoom, delta: number | null, source: FilmSource): Verdict {
  const s = room.settlement;
  const dt = deltaText(delta);
  if (source === 'example') {
    if (isPaid(s?.status)) return { kind: 'released', text: `Learner improved ${delta != null ? sign(delta) : ''} → the trainer would be paid`, sub: 'Example wording only — no real USDC moved.' };
    return { kind: 'refunded', text: 'Below the improvement bar → the fee would go back to the learner. The trainer earns nothing.', sub: 'Example wording only — no real USDC moved.' };
  }
  if (!s || !s.status) return { kind: 'graded', text: `Graded by the Neuralease Judge · ${dt.text}`, sub: null };
  if (isPaid(s.status)) {
    return {
      kind: 'released',
      text: `Learner improved ${delta != null ? sign(delta) : ''} → trainer paid ${s.trainerEarningsIdle ?? '—'} USDC · Neuralease commission ${s.commissionIdle ?? '—'} USDC`,
      sub: null,
    };
  }
  if (s.status === 'refunded') {
    const bar = s.terms?.minImprovement;
    return {
      kind: 'refunded',
      text: `Below the +${bar ?? '—'} bar → ${s.feeIdle ?? '—'} USDC returned to the learner. The trainer earns nothing.`,
      sub: 'Neuralease shows the sessions that don’t work, too.',
    };
  }
  return { kind: 'other', text: `Settlement: ${humanise(s.status)}`, sub: null };
}

const evenly = <T,>(arr: T[], k: number): T[] => {
  if (arr.length <= k) return arr.slice();
  if (k <= 1) return arr.slice(0, 1);
  return Array.from({ length: k }, (_, i) => arr[Math.round((i * (arr.length - 1)) / (k - 1))]);
};

const calmOrNull = (s: string | null, slugs: { slug: string; name: string }[]) => (s ? tidy(s, { calm: true, slugs }) : null);

export function domainIndexOf(slug: string | null | undefined) {
  const i = DOMAINS.findIndex((d) => d.slug === slug);
  return i < 0 ? 0 : i;
}

export function buildTimeline(room: FilmRoom, messages: FilmMessage[], opts: TimelineOpts): Film {
  const n = opts.excerptLen ?? 140;
  const msgs = messages.slice().sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const objectives = room.objectives ?? [];
  const sc = room.scores ?? room.liveScores ?? null;
  const pre = sc?.preScore ?? null;
  const post = sc?.postScore ?? null;
  const delta = sc?.improvement ?? (pre != null && post != null ? post - pre : null);

  const coachTrainer = msgs.filter((m) => m.stage === 'knowledge_sharing' && m.senderRole === 'trainer');
  const picked = evenly(coachTrainer, MAX_PACKETS);
  const doc = hasTrainingDocument(msgs);

  // exercise groups: system "Exercise…" + learner attempt + trainer correction
  const practical = msgs.filter((m) => m.stage === 'practical_exercises');
  const groups: { sys: FilmMessage; attempt: FilmMessage | null; correction: FilmMessage | null }[] = [];
  practical.forEach((m, i) => {
    if (m.senderRole === 'system' && /^exercise/i.test(m.content.trim())) {
      const rest = practical.slice(i + 1);
      const stop = rest.findIndex((x) => x.senderRole === 'system');
      const scope = stop < 0 ? rest : rest.slice(0, stop);
      groups.push({ sys: m, attempt: scope.find((x) => x.senderRole === 'learner') ?? null, correction: scope.find((x) => x.senderRole === 'trainer') ?? null });
    }
  });
  const exGroups = evenly(groups, MAX_EXERCISES);

  /* ───── scene starts ───── */
  const realTime = !!opts.realTime && msgs.length > 1;
  const t0 = msgs.length ? new Date(msgs[0].createdAt).getTime() : 0;
  const tLast = msgs.length ? new Date(msgs[msgs.length - 1].createdAt).getTime() : 0;
  const realSpan = Math.max(1, (tLast - t0) / 1000);
  const scale = realSpan > BEAT.realCap ? BEAT.realCap / realSpan : 1;
  const at = (m: FilmMessage | null | undefined) => (m ? ((new Date(m.createdAt).getTime() - t0) / 1000) * scale : 0);

  let starts: Record<Exclude<SceneId, 'escrow'>, number> & { duration: number };
  if (realTime) {
    const firstEval = msgs.find((m) => m.senderRole === 'evaluator');
    const firstCoach = msgs.find((m) => m.stage === 'knowledge_sharing');
    const firstPrac = practical[0];
    const firstEvalStage = msgs.find((m) => m.stage === 'evaluation' || m.stage === 'completion');
    const postEval = msgs.find((m) => m.senderRole === 'evaluator' && (m.stage === 'evaluation' || m.stage === 'completion'));
    const raw = {
      pre: firstEval ? at(firstEval) - 0.5 : CUT.pre,
      coach: firstCoach ? at(firstCoach) : CUT.coach,
      practice: firstPrac ? at(firstPrac) : NaN,
      memory: firstEvalStage ? at(firstEvalStage) : NaN,
      verdict: postEval ? at(postEval) : NaN,
    };
    // keep chapters ordered with room for their animations
    const pre = Math.max(CUT.pre, raw.pre);
    const coach = Math.max(pre + (CUT.coach - CUT.pre), raw.coach);
    const coachMin = coach + Math.max(picked.length, 1) * 2;
    const practice = exGroups.length ? Math.max(coachMin, Number.isNaN(raw.practice) ? coachMin : raw.practice) : NaN;
    const afterCoach = exGroups.length ? practice + exGroups.length * BEAT.exerciseLen : coachMin;
    const memory = Math.max(afterCoach, Number.isNaN(raw.memory) ? afterCoach : raw.memory);
    const verdict = Math.max(memory + (CUT.verdict - CUT.memory), Number.isNaN(raw.verdict) ? memory + (CUT.verdict - CUT.memory) : raw.verdict);
    const end = Math.max(verdict + (CUT.end - CUT.verdict), at(msgs[msgs.length - 1]) + 1);
    starts = { pre, coach, practice: exGroups.length ? practice : memory, memory, verdict, end, duration: end + (CUT.duration - CUT.end) };
  } else {
    const practice = exGroups.length ? CUT.practice : CUT.memory;
    starts = { pre: CUT.pre, coach: CUT.coach, practice, memory: CUT.memory, verdict: CUT.verdict, end: CUT.end, duration: CUT.duration };
  }

  const order: SceneId[] = ['escrow', 'pre', 'coach', 'practice', 'memory', 'verdict', 'end'];
  const startOf = (id: SceneId) => (id === 'escrow' ? 0 : starts[id]);
  const scenes: Scene[] = order.map((id, i) => ({
    id, label: CHAPTER_LABEL[id], start: startOf(id), end: i < order.length - 1 ? startOf(order[i + 1]) : starts.duration,
  }));
  const coachEnd = starts.practice;

  /* ───── packets ───── */
  const coachLen = coachEnd - starts.coach;
  const spacing = picked.length ? coachLen / picked.length : 0;
  let lit = 0;
  const replyCandidates: number[] = [];
  const packets: PacketBeat[] = picked.map((m, i) => {
    const start = realTime ? Math.max(starts.coach, Math.min(coachEnd - BEAT.travel - 0.4, at(m))) : starts.coach + 0.3 + i * spacing;
    const arrive = start + BEAT.travel;
    const count = m.flagged ? 0 : 3 + Math.floor(hash01(m.id) * 3);
    const cells: number[] = [];
    for (let k = 0; k < count && lit < CORE_CELLS; k++) cells.push(lit++);
    const idx = msgs.indexOf(m);
    const next = msgs[idx + 1];
    const hasReply = !!next && next.senderRole === 'learner';
    if (hasReply) replyCandidates.push(i);
    return {
      id: m.id,
      start, arrive,
      topic: topic(m, objectives, i),
      excerpt: m.flagged ? '' : tidy(keyLine(m.content, ['Decision:', 'Lesson:'], n)),
      cells,
      received: coachTrainer.indexOf(m) + 1,
      doc: doc && i === 0,
      shield: m.flagged ? humanise(m.flagReason) : null,
      reply: null,
    };
  });
  // at most two learner captions: always the first, plus one picked evenly from the rest
  const chosen = new Set<number>(replyCandidates.length ? [replyCandidates[0]] : []);
  if (replyCandidates.length > 1 && MAX_REPLIES > 1) chosen.add(replyCandidates[Math.ceil((replyCandidates.length - 1) * 0.66)]);
  for (const i of chosen) {
    const m = picked[i];
    const next = msgs[msgs.indexOf(m) + 1];
    if (!next) continue;
    const text = next.flagged ? `Withheld by Neuralease safety: ${humanise(next.flagReason)}` : tidy(excerpt(next.content, Math.min(90, n)));
    const replyAt = realTime ? Math.max(packets[i].arrive + 0.2, at(next)) : packets[i].arrive + BEAT.replyDelay;
    packets[i].reply = { at: Math.min(replyAt, coachEnd - 0.2), text };
  }

  /* ───── exercises ───── */
  const exercises: ExerciseBeat[] = exGroups.map((g, i) => {
    const start = realTime ? Math.max(starts.practice + i * BEAT.exerciseLen, at(g.sys)) : starts.practice + i * BEAT.exerciseLen;
    const end = realTime ? (exGroups[i + 1] ? Math.max(start + BEAT.exerciseLen, at(exGroups[i + 1].sys)) : starts.memory) : start + BEAT.exerciseLen;
    const span = end - start;
    const attemptAt = realTime && g.attempt ? Math.min(end - 0.6, Math.max(start + 0.4, at(g.attempt))) : start + span * 0.15;
    const corrAt = realTime && g.correction ? Math.min(end - 0.3, Math.max(attemptAt + 0.4, at(g.correction))) : start + span * 0.48;
    const txt = (m: FilmMessage) => (m.flagged ? `Withheld by Neuralease safety: ${humanise(m.flagReason)}` : tidy(excerpt(m.content, Math.min(90, n))));
    return {
      id: g.sys.id, start, end,
      ticket: g.sys.flagged ? 'Withheld by Neuralease safety' : tidy(keyLine(g.sys.content, ['Situation:'], 70)),
      attempt: g.attempt ? { at: attemptAt, text: txt(g.attempt) } : null,
      correction: g.correction ? { at: corrAt, text: g.correction.flagged ? txt(g.correction) : tidy(keyLine(g.correction.content, ['Decision:', 'Lesson:'], Math.min(90, n))) } : null,
    };
  });

  const firstEval = msgs.find((m) => m.senderRole === 'evaluator' && !m.flagged);
  const postEval = msgs.find((m) => m.senderRole === 'evaluator' && !m.flagged && (m.stage === 'evaluation' || m.stage === 'completion'));
  const di = domainIndexOf(room.domain?.slug);
  const slugs = room.domain ? [room.domain] : [];

  return {
    source: opts.source,
    room,
    messages: msgs,
    scenes,
    duration: starts.duration,
    realTime,
    domainName: room.domain?.name ?? room.subject.split(':')[0] ?? 'Training session',
    domainIndex: di,
    hue: spectrum(di / Math.max(1, DOMAINS.length - 1)),
    trainerName: room.trainer?.name ?? 'Trainer',
    learnerName: room.learner?.name ?? 'Learner',
    objectivesCount: objectives.length,
    trainerScore: opts.trainerScore ?? null,
    pre, post, delta,
    testSize: testSize(msgs),
    caseCount: caseCount(msgs),
    escrowLine: calmOrNull(escrowLine(msgs), slugs),
    memoryLine: calmOrNull(memoryLine(msgs), slugs),
    preCaption: firstEval ? tidy(excerpt(firstEval.content, n), { calm: true, slugs }) : null,
    postCaption: postEval ? tidy(excerpt(postEval.content, n), { calm: true, slugs }) : null,
    fee: opts.source === 'example' ? null : room.settlement?.feeIdle ?? null,
    hasDoc: doc,
    packets,
    exercises,
    verdict: buildVerdict(room, delta, opts.source),
    demo: !!room.demo,
    bar: termsOf(room.settlement?.terms).bar,
    terms: opts.source === 'example' ? null : termsOf(room.settlement?.terms).text,
  };
}

const NICE = [10, 15, 20, 25, 30, 40, 50] as const;
/** The learner rail's axis maximum: the smallest round number holding Before, After and the bar with headroom (else 100). */
export function railMax(film: Pick<Film, 'pre' | 'post' | 'bar'>) {
  const need = Math.max(film.pre ?? 0, film.post ?? 0, film.pre != null && film.bar != null ? film.pre + film.bar : 0);
  return NICE.find((n) => n >= need * 1.12 + 0.5) ?? 100;
}

/** Scene active at time t. */
export function sceneAt(film: Pick<Film, 'scenes'>, t: number): Scene {
  for (let i = film.scenes.length - 1; i >= 0; i--) if (t >= film.scenes[i].start && film.scenes[i].end > film.scenes[i].start) return film.scenes[i];
  return film.scenes[0];
}

/** The six scrubber chapters (the end card folds into Verdict). */
export function chapters(film: Pick<Film, 'scenes' | 'duration'>) {
  return film.scenes.filter((s) => s.id !== 'end').map((s) => ({ ...s, end: s.id === 'verdict' ? film.duration : s.end }));
}

/** Absolute times (seconds) of every beat, derived from the scene table so both cuts share one choreography. */
export function marks(film: Pick<Film, 'scenes' | 'duration'>) {
  const s = Object.fromEntries(film.scenes.map((x) => [x.id, x])) as Record<SceneId, Scene>;
  return {
    hiveDive: 0.15, hiveEnd: 1.6, coresIn: 0, text: 0, cascade: 0.12, plates: 0,
    lensDown: s.pre.start, cardsPre: s.pre.start + 0.5, railIn: s.pre.start + 0.9, scanPre: s.pre.start + 1.6,
    prePin: s.pre.start + 2.4, absorbPre: s.coach.start - 0.9, lensUp: s.coach.start - 0.6,
    coach: s.coach.start, practice: s.practice.start, practiceEnd: s.memory.start, memory: s.memory.start,
    lensDown2: s.verdict.start, cardsPost: s.verdict.start + 0.4, scanPost: s.verdict.start + 1.2,
    postPin: s.verdict.start + 1.8, seal: s.verdict.start + 1.9, bracket: s.verdict.start + 2.2, stamp: s.verdict.start + 2.8,
    card: s.verdict.start + 3, end: s.end.start, duration: film.duration,
  };
}
export type Marks = ReturnType<typeof marks>;
