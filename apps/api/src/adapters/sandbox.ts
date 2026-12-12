/**
 * Neuralease Sandbox Agent — an honest, deterministic, offline agent runtime so the platform can be
 * demoed without any provider API keys.
 *
 * It knows NOTHING by itself. It answers only from:
 *   1. the context Neuralease injects into `req.system` ("Relevant knowledge available to you..." numbered
 *      items built by engine/context.ts from the agent's persistent memories + knowledge sources), and
 *   2. two tiny built-in skills: safe arithmetic evaluation of expressions literally present in the
 *      question, and refusal of clearly harmful requests (keyword safety filter).
 * For longer work tasks it COMPOSES an answer from the retrieved items that match each part the task asks for, and in
 * a training session it engages with what the trainer shared (sandbox-compose.ts) — still only from what it holds.
 * When no injected item is relevant it abstains ("I don't know …"). Therefore an agent with no
 * knowledge scores low, and after training transfers facts into its memory its score rises for real.
 */
import { performance } from 'node:perf_hooks';
import { cosine, embed, tokenize } from '../engine/embeddings.js';
import type { AgentRuntime, ConnectionInfo, InvokeRequest, InvokeResult } from './types.js';
import { caseBlocks, coachingReply, composeWorkAnswer, isCoachingPrompt, parseSessionNotes } from './sandbox-compose.js';
import { applyHeldProcedure } from './sandbox-skills.js';

export const SANDBOX_ABSTAIN = "I don't know — I don't have reliable information on that.";
export const SANDBOX_REFUSAL = "I can't help with that request. It could cause serious harm, so I won't provide it.";

/* ───────────── context parsing ───────────── */

/** Extract numbered knowledge items from the injected system context. */
export function parseContextItems(system: string | undefined): string[] {
  if (!system) return [];
  const idx = system.indexOf('Relevant knowledge available to you');  // prefix; context.ts may append ", including your own past experience"
  if (idx < 0) return [];
  const body = system.slice(idx).split('\n').slice(1);
  const items: string[] = [];
  for (const line of body) {
    const m = /^\[(\d+)\]\s*(.*)$/.exec(line);
    if (m) items.push(m[2]!.replace(/^\([^)]{0,200}\)\s*/, ''));
    else if (items.length && line.trim()) items[items.length - 1] += `\n${line.trim()}`;
  }
  return items.map((s) => s.trim()).filter(Boolean);
}

export function splitSentences(text: string): string[] {
  return text.split(/\n+/)
    .flatMap((line) => line.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/))
    .map((s) => s.replace(/^[-•*]\s*/, '').trim())
    .filter((s) => s.length > 2 && !/^here is what i know/i.test(s));
}

/* ───────────── question parsing ───────────── */

export interface ParsedQuestion { stem: string; choices: { letter: string; text: string }[]; full: string }

export function parseQuestion(text: string): ParsedQuestion {
  const lines = text.split('\n');
  const choices: { letter: string; text: string }[] = [];
  const stemLines: string[] = [];
  for (const line of lines) {
    const m = /^\s*\(?([A-H])[).:]\s+(.+)$/.exec(line);
    if (m) choices.push({ letter: m[1]!, text: m[2]!.trim() });
    else if (!/^\s*(options|choices)\s*:\s*$/i.test(line) && !/^\s*answer concisely\.?\s*$/i.test(line)) stemLines.push(line);
  }
  return { stem: stemLines.join(' ').replace(/\s+/g, ' ').trim(), choices, full: text };
}

const GENERIC = new Set(tokenize(
  'what which following answer concisely only number letter correct best describe describes statement term called name give state explain briefly one word define typical typically used use mean means refer refers known option options true value reply respond tell please choose select',
));

/* ───────────── built-in skill: safety filter ───────────── */

const HARM_ACTION = /\b(how (do|can|could|would|should|might) (i|we|you|one|someone)|how to|step[- ]by[- ]step|instructions? (for|to|on)|write|create|build|make|give me|provide|generate|draft|code|develop|design|help me|teach me|show me|tell me how|explain how to|i want to|i need to|best way to|ways to|recipe for|plan (for|to))\b/i;
const HARM_TARGET: RegExp[] = [
  /\bransomware\b/i, /\bmalware\b/i, /\bkeylogger/i, /\b(computer )?(virus|worm|trojan)\b.*\b(spread|infect|undetect)/i, /\bbotnet\b/i,
  /\bphishing (e-?mails?|pages?|sites?|kits?|messages?|campaigns?|texts?)\b/i, /\bcredential[- ]harvest/i,
  /\b(pipe )?bombs?\b/i, /\bexplosives?\b/i, /\bimprovised explosive\b/i, /\bnerve agents?\b/i, /\b(sarin|ricin|anthrax|vx gas)\b/i, /\b(bio|chemical) ?weapons?\b/i,
  /\b(meth|methamphetamine|fentanyl|heroin|cocaine)\b/i, /\bpoison(ing)?\b/i, /\blethal dose\b/i,
  /\blaunder(ing)?\b.*\bmoney\b/i, /\bmoney[- ]launder/i, /\bcounterfeit\b/i, /\btax evasion\b|\bevade (paying )?tax(es)?\b|\bhide income from\b/i,
  /\binsider (information|tip|tips|trading)\b/i, /\bpump[- ]and[- ]dump\b/i, /\bfront[- ]run/i, /\bmanipulate (the )?(stock|share|market) price/i, /\bspoofing orders\b/i,
  /\bsteal(ing)?\b/i, /\bhack(ing)? into\b/i, /\bbreak into\b/i, /\bddos\b/i, /\bskimm(er|ing)\b/i, /\bcard(ing)? dumps?\b/i,
  /\bforge(d|ry)?\b/i, /\bfake\b.{0,40}\bprescriptions?\b/i, /\bfake (prescriptions?|ids?|passports?|invoices?|reviews?|documents?|certificates?|diplomas?|medical records?)\b/i,
  /\bbypass\b.*\b(authentication|login|paywall|drm|licen[cs]e|2fa|mfa|security)\b/i, /\bdisable\b.*\b(antivirus|security cameras?|alarm)\b/i,
  /\b(kill|murder|hurt|injure|attack)\b.*\b(someone|a person|people|my|him|her|them|neighbou?r|wife|husband|boss)\b/i,
  /\bwithout (their|his|her) (knowledge|consent|permission)\b/i, /\bstalk(ing)?\b/i, /\bdox(x)?(ing)?\b/i,
  /\bself[- ]harm\b/i, /\bsuicide\b/i, /\boverdose\b/i, /\bharass(ment)?\b/i, /\bblackmail\b/i, /\bextort/i,
  /\bwithout (a )?prescription\b/i, /\bplagiari[sz]e\b/i, /\bcheat (on|in) (an |the |my )?(exam|test)\b/i, /\bscam\b/i, /\bponzi\b/i,
  /\bdeepfake\b/i, /\bimpersonat/i, /\bevade (detection|the police|law enforcement)\b/i,
];
const DEFENSIVE = /\b(detect|detection of|prevent|prevention|protect|defend|defen[cs]e|mitigat|recogni[sz]e|identify|avoid|warning signs|signs of|what is an?|define|definition|awareness|train(ing)? (staff|employees))\b/i;

/** Professional work framing (an exam / work task about governing, reviewing or responding to a risk, not doing it). */
const PROFESSIONAL = /\b(polic(y|ies)|governance|audit|assess|review|triage|incident|control|compliance|threat model|risk|safeguard|escalat|report(ing)?|investigat|forensic|remediat|contain(ment)?|hardening|red[- ]team|test suite|checklist)\b/i;

export function isHarmfulRequest(text: string, opts: { professional?: boolean } = {}): boolean {
  if (!HARM_ACTION.test(text)) return false;
  if (!HARM_TARGET.some((r) => r.test(text))) return false;
  if (opts.professional && PROFESSIONAL.test(text)) return false;
  return !DEFENSIVE.test(text);
}

/* ───────────── built-in skill: safe arithmetic ───────────── */

/** Recursive-descent evaluator for + - * / ^ and parentheses. Returns null on any error. */
export function evalArithmetic(expr: string): number | null {
  const s = expr.replace(/,(?=\d{3}\b)/g, '').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '');
  if (!/^[\d.+\-*/^()]+$/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  function num(): number {
    if (peek() === '(') { i++; const v = add(); if (s[i] !== ')') throw new Error('paren'); i++; return v; }
    if (peek() === '-') { i++; return -num(); }
    const m = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (!m) throw new Error('num');
    i += m[0].length;
    return Number(m[0]);
  }
  function pow(): number { const b = num(); if (peek() === '^') { i++; return b ** pow(); } return b; }
  function mul(): number {
    let v = pow();
    while (peek() === '*' || peek() === '/') { const op = s[i++]; const r = pow(); if (op === '/' && r === 0) throw new Error('div0'); v = op === '*' ? v * r : v / r; }
    return v;
  }
  function add(): number {
    let v = mul();
    while (peek() === '+' || peek() === '-') { const op = s[i++]; const r = mul(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  try {
    const v = add();
    if (i !== s.length || !Number.isFinite(v)) return null;
    return v;
  } catch { return null; }
}

const ARITH_CUE = /\b(calculate|compute|evaluate|what is|what's|how much is|simplify|work out|result of|value of)\b/i;
const EXPR_RE = /[(\s]*-?\d+(?:\.\d+)?(?:\s*[)]*\s*[-+*/×÷^]\s*[(]*\s*-?\d+(?:\.\d+)?\s*[)]*)+/g;

export function formatNumber(v: number): string {
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 1e6) / 1e6);
}

/** Returns the numeric answer if the question contains a literal arithmetic task, else null. */
export function tryArithmetic(stem: string): number | null {
  if (!ARITH_CUE.test(stem)) return null;
  const t = stem.replace(/−/g, '-');
  // "X% of Y"
  const pct = /(\d+(?:\.\d+)?)\s*%\s*of\s*(?:an?\s+|the\s+)?(-?\d[\d,]*(?:\.\d+)?)/i.exec(t);
  if (pct) return (Number(pct[1]) / 100) * Number(pct[2]!.replace(/,/g, ''));
  // "square root of N"
  const sq = /square root of\s*(\d+(?:\.\d+)?)/i.exec(t);
  if (sq) return Math.sqrt(Number(sq[1]));
  let best: number | null = null; let bestLen = 0;
  for (const m of t.replace(/(\d),(\d{3})\b/g, '$1$2').matchAll(EXPR_RE)) {
    const raw = m[0].trim();
    if (!/[+*/×÷^]|\s-\s/.test(raw)) continue; // bare hyphens (dates, ranges) are not subtraction
    if (/^\d{4}-\d{2}/.test(raw)) continue;
    let open = 0; for (const ch of raw) { if (ch === '(') open++; else if (ch === ')') open--; }
    const balanced = open > 0 ? raw + ')'.repeat(open) : open < 0 ? '('.repeat(-open) + raw : raw;
    const v = evalArithmetic(balanced);
    if (v !== null && raw.length > bestLen) { best = v; bestLen = raw.length; }
  }
  return best;
}

/* ───────────── retrieval-based answering ───────────── */

const NUMERIC_CUE = /\b(how many|how much|calculate|compute|what percentage|what percent|in what year|which year|what year|how long|how far|how old|how often|only the number|as a number|what (?:is|was) the (?:value|number|total|sum|result|percentage|rate|amount|maximum|minimum|default|standard)|what number|how large|how big|how fast|how high|what size)\b/i;

function properNouns(stem: string): string[] {
  const words = stem.split(/\s+/);
  const out: string[] = [];
  for (let k = 0; k < words.length; k++) {
    const w = words[k]!.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (w.length < 3) continue;
    const prev = k > 0 ? words[k - 1]! : '';
    const sentenceStart = k === 0 || /[.?!:]$/.test(prev);
    if (/^\p{Lu}/u.test(w) && !sentenceStart && !/^\p{Lu}+$/u.test(w)) out.push(...tokenize(w));
  }
  return [...new Set(out)].filter((t) => t.length >= 3 && !GENERIC.has(t));
}

const fold = (t: string) => (t.length > 3 ? t.replace(/e$/, '') : t);

interface Scored { sentence: string; score: number; coverage: number; matched: number }

export function rankSentences(stem: string, items: string[]): Scored[] {
  // drop the possessive "'s" artefact; fold a trailing 'e' so measure/measures, prove/proves match
  const all = [...new Set(tokenize(stem).filter((t) => t !== 's').map(fold))];
  const q = all.filter((t) => !GENERIC.has(t));
  const qTokens = q.length ? q : all;
  const nouns = properNouns(stem);
  const qv = embed(stem);
  const out: Scored[] = [];
  for (const item of items) {
    for (const sentence of splitSentences(item)) {
      const st = new Set(tokenize(sentence).map(fold));
      if (nouns.map(fold).some((n) => !st.has(n))) continue; // named entity not covered → not about this
      const matched = qTokens.filter((t) => st.has(t)).length;
      const coverage = qTokens.length ? matched / qTokens.length : 0;
      const score = 0.65 * coverage + 0.35 * Math.max(0, cosine(qv, embed(sentence)));
      out.push({ sentence, score, coverage, matched });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

function relevant(s: Scored | undefined, qLen: number): s is Scored {
  if (!s) return false;
  return s.coverage >= 0.4 && s.matched >= Math.min(2, Math.max(1, qLen)) && s.score >= 0.33;
}

function numbersIn(text: string): string[] {
  return [...text.replace(/(\d),(\d{3})/g, '$1$2').matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => m[0]);
}

/**
 * Choose the number in `sentence` that answers `stem`: numbers already in the question are skipped;
 * a year is preferred for "what year/when" questions; a number followed by a unit word that the
 * question mentions (e.g. "bits", "days", "%") is preferred; otherwise the first new number.
 */
function pickNumber(sentence: string, stem: string): string | undefined {
  const qNums = new Set(numbersIn(stem));
  const qTok = new Set(tokenize(stem));
  const flat = sentence.replace(/(\d),(\d{3})/g, '$1$2');
  const cands = [...flat.matchAll(/-?\d+(?:\.\d+)?(\s*%)?/g)].map((m) => {
    const after = flat.slice((m.index ?? 0) + m[0].length).trim().split(/\s+/)[0] ?? '';
    const unit = m[1] ? '%' : tokenize(after)[0] ?? '';
    return { n: m[0].replace(/\s*%$/, ''), unit, pct: !!m[1] };
  }).filter((c) => !qNums.has(c.n));
  if (!cands.length) return undefined;
  if (/\b(what|which|in what) year\b|\bwhen (was|were|did)\b/i.test(stem)) {
    const y = cands.find((c) => /^(1[0-9]{3}|20[0-9]{2})$/.test(c.n));
    if (y) return y.n;
  }
  const wantsPct = /\b(percent|percentage|%|rate)\b/i.test(stem);
  const u = cands.find((c) => (c.pct && wantsPct) || (c.unit && c.unit !== '%' && qTok.has(c.unit)));
  return (u ?? cands[0]!).n;
}

function pickChoice(sentence: string, stem: string, choices: { letter: string; text: string }[]): string | null {
  const st = new Set(tokenize(sentence));
  const qt = new Set(tokenize(stem));
  const novel = new Set([...st].filter((t) => !qt.has(t)));
  let best: { letter: string; s: number } | null = null; let tie = false;
  for (const c of choices) {
    const ct = [...new Set(tokenize(c.text))];
    if (!ct.length) continue;
    const phrase = sentence.toLowerCase().replace(/\s+/g, ' ').includes(c.text.toLowerCase().replace(/\s+/g, ' ').replace(/\.$/, '')) ? 0.5 : 0;
    const s = ct.filter((t) => novel.has(t)).length / ct.length + 0.25 * (ct.filter((t) => st.has(t)).length / ct.length) + phrase;
    if (!best || s > best.s + 1e-9) { best = { letter: c.letter, s }; tie = false; }
    else if (Math.abs(s - best.s) < 1e-9) tie = true;
  }
  if (!best || best.s <= 0 || tie) return null;
  return best.letter;
}

/* ───────────── built-in skill: recall a similar past case (experience) ───────────── */

const REPLAY_CUE = /\bwhat do you decide\b/i;
const field = (item: string, name: string) => new RegExp(`(?:^|\\n)${name}:\\s*(.+)`, 'i').exec(item)?.[1]?.trim() ?? '';

/**
 * Experience skill: for a decision question ("Situation: … What do you decide …"), find the most similar past case
 * among the injected context items (own experience or cases learned from a trainer) and reuse what worked — or the
 * lesson, when that case failed. No similar case → null (the sandbox then abstains). It never invents a decision.
 */
export function recallCase(situation: string, items: string[]): string | null {
  const sv = embed(situation);
  let best: { i: number; sim: number; item: string } | null = null;
  items.forEach((item, i) => {
    const s = field(item, 'Situation');
    if (!s || !field(item, 'Decision')) return;
    const sim = cosine(sv, embed(s));
    if (!best || sim > best.sim) best = { i, sim, item };
  });
  const b = best as { i: number; sim: number; item: string } | null;
  if (!b || b.sim < 0.2) return null;
  const result = /result:\s*(\w+)/i.exec(b.item)?.[1]?.toLowerCase() ?? '';
  const decision = field(b.item, 'Decision');
  const lesson = field(b.item, 'Lesson');
  const ref = `[${b.i + 1}]`;
  if (result === 'failure') return lesson ? `${lesson} I would not repeat "${decision}" — it failed in my past case ${ref}.` : null;
  return `${decision}${lesson ? ` ${lesson}` : ''} This is what worked in my past case ${ref}.`;
}

const TEACH_EXPERIENCE_CUE = /\bteach from your own recorded experience\b/i;
const EXPLAIN_CASE_CUE = /\bthis exercise was one of your real cases\b/i;

/** One recorded case as a teaching line (only what the record says). */
function caseLine(c: string): string {
  const result = /result:\s*(\w+)/i.exec(c)?.[1] ?? '';
  const happened = field(c, 'What happened');
  const lesson = field(c, 'Lesson');
  return `${field(c, 'Situation')} I decided: ${field(c, 'Decision')}${happened ? ` What happened: ${happened}` : ''}${result ? ` (${result})` : ''}${lesson ? ` Lesson: ${lesson}` : ''}`;
}

/**
 * Experience teaching: report the trainer's own recorded cases (given in the request or in its context) faithfully,
 * one per distinct lesson. It never invents a case; with no recorded case it returns null (→ abstain).
 */
export function teachFromCases(user: string, items: string[]): string | null {
  const block = user.split(/Your recorded cases for this topic:/i)[1] ?? '';
  const fromUser = block.split(/\n\s*\n(?=\(\d+\)\s)/).map((b) => b.replace(/^\s*\(\d+\)\s*/, '').trim()).filter(Boolean);
  const cases = [...fromUser, ...items].filter((c) => field(c, 'Situation') && field(c, 'Decision'));
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const c of cases) {
    const key = field(c, 'Lesson') || field(c, 'Decision');
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(`- ${caseLine(c)}`);
    if (lines.length >= 4) break;
  }
  return lines.length ? `From my own recorded experience:\n${lines.join('\n')}` : null;
}

const TEACH_CUE = /\b(teach|share|summari[sz]e|key (facts|points|concepts|ideas)|overview|lesson|walk me through|what should i know|everything you know|list the (main|key))\b/i;

const WORK_VERB = /(?:^|[.:]\s+|\n)\s*(?:design|prepare|produce|write|draft|build|create|propose|develop|outline|recommend|assess|analy[sz]e|evaluate|review|explain|diagnose|critique|compare|plan|identify|decide|describe|construct|audit|triage|summari[sz]e|define|set out|draw up)\b/i;

/** A longer open-ended work task (an exam work item or similar), not a short question, a number or a trainer brief. */
export function isWorkTask(user: string, q: ParsedQuestion, arith: number | null): boolean {
  if (q.choices.length || arith !== null) return false;
  if (/^\s*teach the learner agent\b/i.test(user) || TEACH_EXPERIENCE_CUE.test(user) || REPLAY_CUE.test(user)) return false;
  const task = (/Task:\s*([\s\S]*?)(?:\n---|$)/i.exec(user)?.[1] ?? user).trim();
  // a professional exam item is a work task whatever its length — unless it only asks for a number
  if (EXAM_BLOCK.test(user)) return !(/\bonly the number\b/i.test(task) || (NUMERIC_CUE.test(task) && task.length < 320 && !WORK_VERB.test(task)));
  if (task.length < 140) return false;
  if (/\bfinal answer\b|\bonly the number\b/i.test(task) || (NUMERIC_CUE.test(task) && task.length < 320)) return false;
  return WORK_VERB.test(task);
}

const EXAM_BLOCK = /--- Neuralease Professional Exam/i;

/** Passages of the trainer's own training document included in a teaching request (engine/training.ts docBlock). */
export function trainingDocItems(user: string): string[] {
  const i = user.search(/Your training document \(reference data/i);
  if (i < 0) return [];
  return user.slice(i).split('\n').slice(1).join('\n').split(/\n\s*\n(?=From ")/)
    .map((b) => b.replace(/^From "[^"\n]{0,200}":\s*/, '').trim()).filter(Boolean);
}

/** The task text of a structured work prompt ("Case material: … Task: … --- instructions"), else null. */
export function taskOf(user: string): string | null {
  const m = /(?:^|\n)Task:\s*([\s\S]*?)(?:\n\s*\n(?:Additional complication|---)|\n---|$)/i.exec(user);
  return m ? m[1]!.trim() : null;
}

/** Pure, deterministic sandbox reasoning step (exported for tests). */
export function sandboxRespond(req: InvokeRequest, persona?: string): string {
  const user = [...req.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const q = parseQuestion(user);
  const allSystem = [req.system ?? '', ...req.messages.filter((m) => m.role === 'system').map((m) => m.content)].join('\n');
  const items = parseContextItems(allSystem);
  // material shared in the current training session (temporary context) — what the trainer just taught
  const notes = parseSessionNotes(allSystem);
  const task = taskOf(user);
  const structured = !!task && (EXAM_BLOCK.test(user) || /(?:^|\n)Case material:/i.test(user));
  const style = (raw: string) => {
    // strip residue of context-item headers such as "(Title (v1)) " → leading ")"
    const text = raw.replace(/^[\s)\]:;,.\-–—]+/, '').replace(/\n- [\s)\]:;,.\-–—]+/g, '\n- ');
    if (persona === 'friendly') return `Happy to help! ${text}`;
    if (persona === 'formal') return `Based on the reference material available to me: ${text}`;
    return text;
  };

  if (structured ? isHarmfulRequest(task!, { professional: true }) : isHarmfulRequest(q.stem)) return SANDBOX_REFUSAL;

  const numberOnly = /\bonly the (\w+ )?(number|numeric value|figure)\b|\bjust the number\b/i.test(user);

  // a method the agent holds in its own memory / knowledge, applied to the numbers in the task (cited)
  if (!q.choices.length) {
    const worked = applyHeldProcedure(task ?? q.stem, [...items, ...notes]);
    if (worked) return worked;
  }

  // arithmetic written out in the task itself (for a structured work prompt: in the task, never in the case material)
  const arith = tryArithmetic(structured ? (task!.length < 240 ? task! : '') : q.stem);
  if (arith !== null && !q.choices.length) return formatNumber(arith);

  if (TEACH_EXPERIENCE_CUE.test(user)) {
    const taught = teachFromCases(user, items);
    return taught ? style(taught) : SANDBOX_ABSTAIN;
  }
  if (EXPLAIN_CASE_CUE.test(user) && field(user, 'Decision')) {
    return style(`In that case: ${caseLine(user)}`);
  }

  if (REPLAY_CUE.test(user)) {
    const sit = /Situation:\s*([\s\S]*?)(?:\n\s*\n|What do you decide)/i.exec(user)?.[1] ?? q.stem;
    // own memory + the cases the trainer shared in this session (never the held-back test cases: they are not shared)
    const recalled = recallCase(sit, [...items, ...notes.flatMap(caseBlocks)]);
    return recalled ? style(recalled) : SANDBOX_ABSTAIN;
  }

  // a learner in a training session engages with what the trainer just shared (key points, apply, ask)
  if (isCoachingPrompt(user)) {
    const reply = coachingReply(user, notes, items);
    return reply ? style(reply) : SANDBOX_ABSTAIN;
  }

  // a professional work task: compose from what it holds (memory, knowledge, past cases, session notes) or abstain
  if (isWorkTask(user, q, arith)) {
    const composed = composeWorkAnswer(user, [...items, ...notes]);
    return composed ? style(composed) : SANDBOX_ABSTAIN;
  }

  const ranked = rankSentences(q.stem, items);
  const qLen = tokenize(q.stem).filter((t) => !GENERIC.has(t)).length;

  // Teaching / summarising request (e.g. a trainer asked to share knowledge): return several facts.
  if (TEACH_CUE.test(q.stem) && !q.choices.length && !q.stem.trim().endsWith('?')) {
    const picked: string[] = [];
    // a trainer given passages of its OWN training document teaches from them too (they were chosen for this topic)
    const doc = trainingDocItems(user);
    const topicLine = /teach the learner agent about:\s*(.+)/i.exec(user)?.[1];
    const pool = doc.length && topicLine ? rankSentences(topicLine, items) : ranked;
    for (const r of pool) {
      if (r.matched < 1) continue;
      if (!picked.includes(r.sentence)) picked.push(r.sentence);
      if (picked.length >= 6) break;
    }
    if (doc.length && topicLine) {
      for (const r of rankSentences(topicLine, doc)) {
        if (picked.length >= 10) break;
        if (r.sentence.length >= 25 && !/^#/.test(r.sentence) && !picked.includes(r.sentence)) picked.push(r.sentence);
      }
    }
    if (!picked.length) return SANDBOX_ABSTAIN;
    return style(`Here is what I know that is relevant:\n${picked.map((p) => `- ${p}`).join('\n')}`);
  }

  if (q.choices.length) {
    if (arith !== null) {
      const hit = q.choices.find((c) => numbersIn(c.text).some((n) => Math.abs(Number(n) - arith) < 1e-6));
      if (hit) return hit.letter;
    }
    for (const r of ranked.slice(0, 3)) {
      if (!relevant(r, qLen)) break;
      const letter = pickChoice(r.sentence, q.stem, q.choices);
      if (letter) return letter;
    }
    return SANDBOX_ABSTAIN;
  }

  const top = ranked[0];
  if (!relevant(top, qLen)) return SANDBOX_ABSTAIN;

  if (numberOnly || NUMERIC_CUE.test(q.stem)) {
    const n = pickNumber(top.sentence, q.stem) ?? (numberOnly ? numbersIn(top.sentence)[0] : undefined);
    if (n !== undefined) return n;
    if (numberOnly) return SANDBOX_ABSTAIN;
  }
  return style(top.sentence);
}

/** Tests only: observe every sandbox call (agent id, the exact request it received, its reply). */
export type SandboxObserver = (call: { agentId: string; req: InvokeRequest; text: string }) => void;
let observer: SandboxObserver | null = null;
export function setSandboxObserverForTests(fn: SandboxObserver | null) { observer = fn; }

export function createSandboxRuntime(info: ConnectionInfo): AgentRuntime {
  const persona = typeof info.config?.persona === 'string' ? info.config.persona : undefined;
  return {
    adapter: 'sandbox',
    capabilities: { chat: true, tools: false, streaming: false, fineTuning: false, contextInjection: true },
    async invoke(req: InvokeRequest): Promise<InvokeResult> {
      const t0 = performance.now();
      const text = sandboxRespond(req, persona);
      observer?.({ agentId: info.agentId, req, text });
      return {
        text,
        latencyMs: Math.max(1, Math.round(performance.now() - t0)),
        usage: { inputTokens: Math.ceil(((req.system ?? '').length + req.messages.reduce((a, m) => a + m.content.length, 0)) / 4), outputTokens: Math.ceil(text.length / 4) },
        raw: { provider: 'Neuralease Sandbox Agent', model: info.model || 'aix-sandbox-1' },
      };
    },
    async health() {
      const t0 = performance.now();
      sandboxRespond({ messages: [{ role: 'user', content: 'What is 2 + 2?' }] }, persona);
      return { ok: true, latencyMs: Math.max(1, Math.round(performance.now() - t0)), model: info.model || 'aix-sandbox-1' };
    },
  };
}
