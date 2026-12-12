/**
 * Self-improvement: pure helpers (no database), shared by the engine, the routes and the tests.
 *
 *   tracks        'experience:<domainSlug>' (graded against the agent's own recorded outcomes, works for every agent)
 *                 'master:<masterId>'       (graded by the master's deterministic checker, after a completed course)
 *   rules block   what a candidate version adds to the agent's instructions: one marked block per track, replaced
 *                 (never appended twice) so the instructions cannot grow without bound
 *   reflection    the agent's own reply (RULES + NOTE), screened before it can become a candidate
 *   held-out set  a STABLE split of the agent's cases per track: a held-out case is never practised, never shown in a
 *                 reflection and never put in the agent's context, so the gate always measures problems it has not seen
 *   gate          paired comparison of the live version and the candidate on the same held-out problems
 */
import { createHash } from 'node:crypto';
import { sanitizeContent } from '../../engine/training.js';

export type TrackKind = 'experience' | 'master';
export interface Track { key: string; kind: TrackKind; id: string }

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function parseTrack(key: string): Track | null {
  const m = /^(experience|master):(.+)$/.exec(key);
  if (!m || !SLUG.test(m[2]!)) return null;
  return { key, kind: m[1] as TrackKind, id: m[2]! };
}
export const trackKey = (kind: TrackKind, id: string) => `${kind}:${id}`;

/* ───────────── rules block in the instructions ───────────── */

export const MAX_RULES = 10;
export const MIN_RULE_CHARS = 12;
export const MAX_RULE_CHARS = 240;
export const MAX_RULES_CHARS = 1_800;
export const MAX_NOTE_WORDS = 150;
/** agents.instructions is limited to 20,000 characters (modules/agents/service.ts) */
export const MAX_INSTRUCTIONS = 20_000;
/** a rule may not copy this many consecutive words from a problem or its reference: rules must be general */
export const VERBATIM_WORDS = 15;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const open = (key: string) => `<!-- hue-learned:${key} -->`;
const close = (key: string) => `<!-- /hue-learned:${key} -->`;
const blockRe = (key: string) => new RegExp(`\\n*${esc(open(key))}[\\s\\S]*?${esc(close(key))}\\n*`);

/** The rules the live instructions already hold for this track (empty when there is no block). */
export function extractRules(instructions: string, key: string): string[] {
  const m = blockRe(key).exec(instructions ?? '');
  if (!m) return [];
  return m[0].split('\n').map((l) => /^\s*-\s+(.+)$/.exec(l)?.[1]?.trim()).filter((x): x is string => !!x);
}

export function renderBlock(key: string, label: string, version: number, rules: string[]): string {
  return [
    open(key),
    `## Learned rules for ${label} work (v${version}, written by you in Neuralease self-improvement)`,
    `Apply these when the task is about ${label}. They come from your own graded practice.`,
    ...rules.map((r) => `- ${r}`),
    close(key),
  ].join('\n');
}

/** Instructions with this track's block replaced by the new rules (appended when the track has no block yet). */
export function applyRules(instructions: string, key: string, label: string, version: number, rules: string[]): string {
  const base = (instructions ?? '').replace(blockRe(key), '\n\n').trim();
  return `${base}${base ? '\n\n' : ''}${renderBlock(key, label, version, rules)}`;
}

/* ───────────── the agent's reflection ───────────── */

export interface Reflection { rules: string[]; note: string }

/** Reads "RULES:" (bullet or numbered lines) and "NOTE:" from a reply. Tolerates code fences and markdown headings. */
export function parseReflection(raw: string): Reflection {
  const text = (raw ?? '').replace(/^```[a-z]*\s*|```\s*$/gim, '').replace(/\r/g, '');
  const rulesAt = text.search(/^\s*(?:#+\s*|\*\*)?rules\b\s*(?:\*\*)?\s*:?\s*(?:\*\*)?/im);
  const noteAt = text.search(/^\s*(?:#+\s*|\*\*)?(?:note|why)\b\s*(?:\*\*)?\s*:?\s*(?:\*\*)?/im);
  const section = (from: number, to: number) => (from < 0 ? '' : text.slice(from, to > from ? to : undefined).replace(/^[^\n]*\n?/, ''));
  const rulesText = rulesAt >= 0 ? section(rulesAt, noteAt) : text;
  const rules = rulesText.split('\n')
    .map((l) => /^\s*(?:[-*•]|\d{1,2}[.)])\s+(.+)$/.exec(l)?.[1]?.trim() ?? '')
    .map((r) => r.replace(/\s+/g, ' ').replace(/^\*\*|\*\*$/g, '').trim())
    .filter(Boolean);
  let note = '';
  if (noteAt >= 0) {
    const firstLine = text.slice(noteAt).split('\n')[0]!.replace(/^\s*(?:#+\s*|\*\*)?(?:note|why)\b\s*(?:\*\*)?\s*:?\s*(?:\*\*)?/i, '').trim();
    note = `${firstLine}\n${section(noteAt, rulesAt > noteAt ? rulesAt : -1)}`.trim();
  }
  return { rules, note };
}

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const wordCount = (s: string) => (s.trim().match(/\S+/g) ?? []).length;

function shingles(text: string, n: number): Set<string> {
  const w = words(text);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' '));
  return out;
}

/** The first `VERBATIM_WORDS`-word run of `text` that also appears in one of `sources`, or null. */
export function verbatimRun(text: string, sources: string[]): string | null {
  const mine = shingles(text, VERBATIM_WORDS);
  if (!mine.size) return null;
  for (const src of sources) for (const s of shingles(src, VERBATIM_WORDS)) if (mine.has(s)) return s;
  return null;
}

export interface Screened { ok: boolean; rules: string[]; note: string; problems: string[] }

/**
 * Screen a reflection before it may become a candidate. Unsafe lines are removed (prompt-injection filter), and the
 * reply is refused (with reasons the agent sees on its retry) when it has no usable rule, too many or too long rules,
 * a long note, or a rule that copies a problem instead of stating a general rule.
 */
export function screenReflection(r: Reflection, sources: string[]): Screened {
  const problems: string[] = [];
  const rules: string[] = [];
  let unsafe = 0;
  for (const raw of r.rules) {
    const s = sanitizeContent(raw);
    if (s.removed > 0) { unsafe++; continue; }
    const rule = s.text.replace(/\s+/g, ' ').trim();
    if (rule.length < MIN_RULE_CHARS) continue;
    if (rule.length > MAX_RULE_CHARS) { problems.push(`A rule is longer than ${MAX_RULE_CHARS} characters: "${rule.slice(0, 60)}…". Keep each rule to one short sentence.`); continue; }
    const copied = verbatimRun(rule, sources);
    if (copied) { problems.push(`A rule copies a problem word for word ("${copied.split(' ').slice(0, 8).join(' ')}…"). Write general rules, not answers to one case.`); continue; }
    if (!rules.some((x) => x.toLowerCase() === rule.toLowerCase())) rules.push(rule);
  }
  if (unsafe) problems.push(`${unsafe} rule(s) were removed by the safety filter (instructions about the system, tools or links are not allowed).`);
  if (!rules.length) problems.push('No usable rule was found. Start a line with "RULES:" and write each rule on its own line starting with "- ".');
  if (rules.length > MAX_RULES) problems.push(`Write at most ${MAX_RULES} rules (you wrote ${rules.length}). Merge or drop the weakest.`);
  if (rules.join('\n').length > MAX_RULES_CHARS) problems.push(`All rules together must stay under ${MAX_RULES_CHARS} characters.`);
  const note = sanitizeContent(r.note ?? '').text.trim();
  if (wordCount(note) > MAX_NOTE_WORDS) problems.push(`Keep the NOTE under ${MAX_NOTE_WORDS} words.`);
  const fatal = !rules.length || rules.length > MAX_RULES || rules.join('\n').length > MAX_RULES_CHARS || wordCount(note) > MAX_NOTE_WORDS;
  // dropped rules alone are not fatal: the remaining rules are tested at the gate
  return { ok: !fatal, rules: rules.slice(0, MAX_RULES), note, problems };
}

/* ───────────── stable held-out split ───────────── */

/** 40 of every 100 cases of a track are held out, deterministically, for the life of the agent. */
export const HELD_OUT_PERCENT = 40;
export function isHeldOut(agentId: string, key: string, caseId: string): boolean {
  return createHash('sha256').update(`hue-self-improve:${agentId}:${key}:${caseId}`).digest().readUInt32BE(0) % 100 < HELD_OUT_PERCENT;
}

/* ───────────── gate decision ───────────── */

/** Minimum mean gain (points out of 100) for a candidate to pass. */
export const GATE_MIN_GAIN = 5;
/** A regression check fails when another domain drops by more than this (points out of 100). */
export const REGRESSION_TOLERANCE = 5;
/** A pair counts as a tie when the two scores are this close. */
export const TIE_MARGIN = 2;

export interface GateInput {
  /** paired scores 0..100 on the same held-out problems (null = not answered, counted as 0) */
  pairs: { current: number | null; candidate: number | null }[];
  /** other domains: mean score of each arm on a small sample */
  regression: { domain: string; current: number; candidate: number; n: number }[];
}
export interface GateResult {
  passed: boolean; current: number; candidate: number; gain: number; wins: number; losses: number; ties: number;
  regressions: { domain: string; drop: number }[]; reasons: string[];
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function decideGate(g: GateInput): GateResult {
  const n = g.pairs.length;
  const cur = g.pairs.map((p) => p.current ?? 0);
  const cand = g.pairs.map((p) => p.candidate ?? 0);
  const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const current = r1(mean(cur));
  const candidate = r1(mean(cand));
  const gain = r1(candidate - current);
  let wins = 0, losses = 0, ties = 0;
  for (let i = 0; i < n; i++) {
    const d = cand[i]! - cur[i]!;
    if (Math.abs(d) <= TIE_MARGIN) ties++; else if (d > 0) wins++; else losses++;
  }
  const regressions = g.regression.filter((r) => r.current - r.candidate > REGRESSION_TOLERANCE).map((r) => ({ domain: r.domain, drop: r1(r.current - r.candidate) }));
  const reasons: string[] = [];
  if (!n) reasons.push('There were no gate problems to compare on.');
  if (gain < GATE_MIN_GAIN) reasons.push(`The new version scored ${candidate} against ${current} for the live version: a gain of ${gain}, below the required ${GATE_MIN_GAIN} points.`);
  if (wins <= losses) reasons.push(`The new version did better on ${wins} problem(s) and worse on ${losses}: it has to do better on more problems than it does worse on.`);
  for (const r of regressions) reasons.push(`It got worse in ${r.domain} by ${r.drop} points (more than ${REGRESSION_TOLERANCE} is not allowed).`);
  return { passed: n > 0 && gain >= GATE_MIN_GAIN && wins > losses && !regressions.length, current, candidate, gain, wins, losses, ties, regressions, reasons };
}
