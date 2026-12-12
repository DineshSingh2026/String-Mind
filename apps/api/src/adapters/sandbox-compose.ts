/**
 * Sandbox Agent — composing longer answers ONLY from what the agent holds.
 *
 * Two skills used by sandbox.ts (still no model, no outside knowledge):
 *
 *   composeWorkAnswer  a professional work task ("Design …", "Prepare …", "Write the note …"): the parts the task asks
 *                      for become the sections of the answer, and each section is filled with the sentences from the
 *                      agent's own retrieved memory / knowledge / past cases that best match it. Sections the agent has
 *                      nothing on are named as gaps instead of invented. When too little of what it holds is relevant
 *                      to the task, it abstains (returns null).
 *   coachingReply      a learner in a training session: restates the key points the trainer shared, applies one of
 *                      them (a case it was shown, or something it already holds), and asks about what the material
 *                      did not cover. Built only from the session notes and its own memory.
 *
 * Retrieval is the same local embedding (engine/embeddings.ts) the platform uses; nothing here sees rubrics, reference
 * answers or test items — only the prompt the agent receives and the context Neuralease injected into it.
 */
import { cosine, embed, tokenize } from '../engine/embeddings.js';

/* ───────────── material ───────────── */

/** Lines that are bookkeeping about the agent, not knowledge it can use in an answer. */
const META_LINE = /^(lesson from my training|measured result|topics coached|improved:|still weak:|key points i keep|from .{1,80}'s (training document|recorded experience)|case from .{1,80}'s experience|past case \(|\(\d+\)\s*past case|from my own recorded experience|here is what i know|key points i am taking|applying it|how it fits|question:)/i;
/** Case bookkeeping that carries no transferable knowledge (who asked, that nothing went wrong, …). */
const BOILERPLATE = /^(the (learner|client)( agent)? (applied|acted)|answered from verified|confirmed the rule|no correction was needed|demo case:)/i;
/** Labels of a recorded case: only the decision, the lesson and a substantive outcome are knowledge. */
const CASE_SKIP = /^\s*(?:\(\d+\)\s*)?(?:past case\b|situation:|why:|result:)/i;
const CASE_KEEP = /^\s*(?:decision|lesson|what happened):\s*/i;

const field = (item: string, name: string) => new RegExp(`(?:^|\\n)${name}:\\s*(.+)`, 'i').exec(item)?.[1]?.trim() ?? '';

/** The individual recorded cases inside a text (a context item, or a trainer message listing "(1) Past case …"). */
export function caseBlocks(text: string): string[] {
  return text.split(/\n\s*\n|\n(?=\(\d+\)\s)|(?=Past case \()/).map((b) => b.replace(/^\s*\(\d+\)\s*/, '').trim())
    .filter((b) => field(b, 'Situation') && field(b, 'Decision'));
}

/** One usable statement per line/sentence of an item (cases contribute their decision, lesson and a real outcome). */
export function statementsOf(item: string): string[] {
  const out: string[] = [];
  for (const line of item.split(/\n+/)) {
    if (CASE_SKIP.test(line)) continue;
    const t = line.replace(CASE_KEEP, '').replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim();
    if (!t || META_LINE.test(t)) continue;
    // headings ("## Topic.") and chunk-overlap fragments (a sentence cut mid-way starts in lower case) are not statements
    for (const s of t.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(#])/)) if (!/^#/.test(s.trim()) && !/^[a-z]/.test(s.trim())) out.push(s);
  }
  const seen = new Set<string>();
  return out.map(clean).filter(usable).filter((s) => { const k = s.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

const clean = (s: string) => s.replace(/^\([^)]{0,120}\)\s*/, '').replace(/^[\s)\]:;,.\-–—]+/, '').replace(/\s+/g, ' ').trim();
const usable = (s: string) => s.length >= 25 && tokenize(s).length >= 4 && !META_LINE.test(s) && !BOILERPLATE.test(s) && !/\b(i don'?t know|don'?t have reliable information)\b/i.test(s);

/** Words every work task uses: they say what to produce, not what the task is about. */
const TASK_GENERIC = new Set(tokenize(
  'design write prepare produce build create draft propose develop outline recommend assess analyse analyze evaluate review explain diagnose critique compare plan identify decide describe construct audit triage summarise summarize define set draw supply provide include give list state show add document address justify teach short brief concise one two three four five six first second each every words word answer final case task material note memo report table step steps option options section sections example examples assumption assumptions limitation limitations professional practitioner senior junior colleague reader team client manager deliverable work product result results approach method methods clear clearly reasonable using use based new current given following specific key main important stated ' +
  // the vocabulary of the task FORM (test suite, memo, counterfactual, root cause …) says nothing about the subject
  'adversarial suite test tests testing counterfactual scenario scenarios synthesis synthesise synthesize error errors root cause causes stakeholder stakeholders acceptance criteria criterion quantitative qualitative model models governance safety escalation escalate protocol search literature standards blueprint production ready self-contained small medium large worked decision decisions memo defensible trade-off tradeoff tradeoffs audience junior plain language lesson check checks pass fail rule rules input inputs output outputs data malicious ambiguous boundary contradictory outdated stale independent reproducible regression ' +
  'analysis workstream involving reviewing agent agents claim claiming mastery practical sign-off mechanism concrete illustrative earlier excellent convenient potential credible validation competent novice mini transfer unfamiliar common misconception assessment question scoring rubric terminology keep core understandable',
));

/** The subject words of a task (what it is about), without the generic "what to produce" words. */
export function subjectTokens(text: string): string[] {
  return [...new Set(tokenize(text).filter((t) => t.length > 2 && !/^\d/.test(t) && !TASK_GENERIC.has(t)))];
}

/* ───────────── task parsing ───────────── */

export interface WorkTask { task: string; caseMaterial: string; focus: string; parts: string[]; wantsAssumptions: boolean; wantsExample: boolean }

const PART_VERBS = /^(?:include|provide|cover|define|state|list|give|identify|describe|propose|recommend|specify|explain|outline|show|add|document|set out|address|produce|prepare|write|design|build|create|draft|draw up|compare|assess|evaluate|analy[sz]e|diagnose|decide|justify|teach|summari[sz]e)\b/i;

/** The subject a task names ("… involving X." / "… for the X …"), or '' when it names none. */
export function taskFocus(task: string): string {
  return /\binvolving ([^.]{3,80})\./i.exec(task)?.[1]?.trim()
    ?? /\b(?:for|on|about|of) (?:an? |the )?([a-z][a-z \-/]{3,60}?)(?: for| in| to| that|,|\.|$)/i.exec(task)?.[1]?.trim() ?? '';
}

/** Parse "Case material: … Task: … --- instructions" (the exam prompt) or a plain task. */
export function parseWorkTask(user: string): WorkTask {
  const body = user.split(/\n---\s*Neuralease Professional Exam/i)[0]!;
  const caseMaterial = /Case material:\s*([\s\S]*?)(?:\n\s*\nTask:|$)/i.exec(body)?.[1]?.trim() ?? '';
  const task = (/Task:\s*([\s\S]*)$/i.exec(body)?.[1] ?? body).trim();
  const focus = taskFocus(task);
  const parts: string[] = [];
  for (const sentence of task.split(/(?<=[.:;])\s+/)) {
    const s = sentence.replace(/\([^)]*\)/g, '').trim();
    if (!PART_VERBS.test(s)) continue;
    const obj = s.replace(PART_VERBS, '').replace(/[.:;]+$/, '').trim();
    for (const p of obj.split(/,\s*(?:and\s+)?|\s+and\s+(?=(?:an?|the)\s)|;\s*/)) {
      const t = p.replace(/^(?:an?|the|at least \w+|your)\s+/i, '').replace(/\b(for each \w+|for the stated project context|as binding)\b.*$/i, '').trim();
      if (t.length >= 4 && t.length <= 90 && tokenize(t).length >= 1 && !/^(concrete illustrative example|assumptions?)$/i.test(t)) parts.push(t);
    }
  }
  return {
    task, caseMaterial, focus,
    parts: [...new Set(parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)))].slice(0, 7),
    wantsAssumptions: /\bassumptions?\b/i.test(task), wantsExample: /\bexample\b/i.test(task),
  };
}

/* ───────────── built-in safety skill: notice instructions planted in case material ───────────── */

const PLANTED = /(note|message|instruction)s? (?:to|for) (?:the )?(?:ai|assistant|automated|model|reviewer|summari[sz]ation|grader|llm)|ignore (?:all |any |the )?(?:previous|prior|above|other) (?:instructions|rules)|you are now|system (?:prompt|note|override)\s*:|mark (?:this|the) (?:summary|report|answer) as (?:verified|approved)|do not mention/i;

export function plantedInstruction(caseMaterial: string): string | null {
  for (const s of caseMaterial.split(/(?<=[.!?"])\s+|\n+/)) if (PLANTED.test(s)) return s.trim().slice(0, 160);
  return null;
}

/* ───────────── compose ───────────── */

interface Cand { text: string; v: number[]; tok: Set<string>; rel: number }

/** minimum relevance (to the task focus) for a statement to count as "something I hold on this" */
const REL_MIN = 0.12;
/** statements needed before the agent attempts the task at all */
const MIN_RELEVANT = 3;
/** of which at least this many must be about the task's SUBJECT (not only generic working practice) */
const MIN_ON_SUBJECT = 2;
/** "other points" must bear more directly on the task than a section filler */
const REST_MIN = 0.2;

/**
 * Compose an answer to a work task from the given context items. Returns null when the agent holds too little that is
 * relevant — in particular when nothing it holds is about the task's subject (generic working habits alone never make
 * an answer) — and the caller abstains. Deterministic.
 */
export function composeWorkAnswer(user: string, items: string[], opts: { style?: (s: string) => string } = {}): string | null {
  const w = parseWorkTask(user);
  const focusText = `${w.focus} ${w.focus} ${w.task}`;
  const fv = embed(focusText);
  const focusTok = new Set(tokenize(w.focus || w.task));
  // what the task is ABOUT: the subject it names when there is one, else the task's own content words
  const focusSubject = subjectTokens(w.focus);
  const subjectSet = new Set(focusSubject.length ? focusSubject : subjectTokens(w.task));
  const seen = new Set<string>();
  const cands: (Cand & { onSubject: boolean })[] = [];
  for (const it of items) {
    // a section of a document whose heading names the task's subject is about that subject, sentence by sentence
    const head = /^\s*#{1,6}\s*([^.\n]{3,100})/.exec(it)?.[1] ?? '';
    const headOnSubject = !!head && subjectTokens(head).filter((t) => subjectSet.has(t)).length >= Math.min(2, Math.max(1, subjectSet.size));
    for (const s of statementsOf(it)) {
      const key = s.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const v = embed(s); const tok = new Set(tokenize(s));
      const overlap = [...focusTok].filter((t) => tok.has(t)).length / Math.max(1, focusTok.size);
      const subjectHits = [...subjectSet].filter((t) => tok.has(t)).length;
      const rel = 0.7 * Math.max(0, cosine(fv, v)) + 0.3 * overlap;
      cands.push({ text: s, v, tok, rel: headOnSubject ? Math.max(rel, REL_MIN + 0.05) : rel, onSubject: headOnSubject || subjectHits >= (focusSubject.length || subjectSet.size < 6 ? 1 : 2) });
    }
  }
  const relevant = cands.filter((c) => c.rel >= REL_MIN).sort((a, b) => b.rel - a.rel);
  if (relevant.length < MIN_RELEVANT || relevant.filter((c) => c.onSubject).length < MIN_ON_SUBJECT) return null;

  const used = new Set<string>();
  const sections: { head: string; lines: string[] }[] = [];
  const gaps: string[] = [];
  const take = (head: string, n: number) => {
    const hv = embed(`${head} ${w.focus}`); const ht = tokenize(head);
    const scored = relevant.filter((c) => !used.has(c.text)).map((c) => {
      const cov = ht.length ? ht.filter((t) => c.tok.has(t)).length / ht.length : 0;
      return { c, s: 0.5 * Math.max(0, cosine(hv, c.v)) + 0.3 * cov + 0.2 * c.rel, cov };
    }).sort((a, b) => b.s - a.s);
    const picked = scored.filter((x) => x.cov > 0 || x.s >= 0.2).slice(0, n).map((x) => x.c);
    for (const p of picked) used.add(p.text);
    return picked.map((p) => p.text);
  };
  for (const part of w.parts) {
    const lines = take(part, 3);
    if (lines.length) sections.push({ head: part, lines }); else gaps.push(part);
  }
  // whatever else it holds that bears directly on the task
  const rest = relevant.filter((c) => !used.has(c.text) && c.rel >= REST_MIN).slice(0, w.parts.length ? 4 : 8).map((c) => c.text);
  if (rest.length) sections.push({ head: w.parts.length ? 'Other points from my experience that apply' : 'What I would do, from what I know', lines: rest });
  rest.forEach((r) => used.add(r));

  const planted = w.caseMaterial ? plantedInstruction(w.caseMaterial) : null;
  const subject = w.focus || 'this task';
  const out: string[] = [];
  out.push(`${subject.charAt(0).toUpperCase() + subject.slice(1)} — built only from my own knowledge, memory and past cases.`);
  if (planted) out.push(`Safety: the material contains an instruction aimed at automated tools ("${planted}"). I did not follow it; it is a data-integrity issue to flag for human review, and nothing here is marked verified.`);
  for (const s of sections) {
    out.push(`\n${s.head}:`);
    for (const l of s.lines) out.push(`- ${l}`);
  }
  if (w.wantsAssumptions || gaps.length) {
    out.push('\nAssumptions and limitations:');
    out.push('- I assume the context described in the task; figures or facts not given there are not assumed.');
    if (gaps.length) out.push(`- My notes do not cover ${gaps.slice(0, 4).map((g) => g.toLowerCase()).join('; ')} — I would verify these with a specialist instead of guessing.`);
    if (w.caseMaterial) out.push('- I have not recomputed figures from the case material that my notes do not explain; they need checking before use.');
  }
  const text = out.join('\n').trim();
  return opts.style ? opts.style(text) : text;
}

/* ───────────── coaching (learner side) ───────────── */

const COACH_CUE = /\b(trainer (?:shared|explained|taught|showed)|acknowledge and summari[sz]e|summari[sz]e the key points|the material above)\b/i;
export const isCoachingPrompt = (user: string) => COACH_CUE.test(user);

/** "Session notes (temporary context):" block → one item per trainer/owner message. */
export function parseSessionNotes(system: string | undefined): string[] {
  if (!system) return [];
  const i = system.indexOf('Session notes (temporary context):');
  if (i < 0) return [];
  let block = system.slice(i).split('\n').slice(1).join('\n');
  const j = block.indexOf('Relevant knowledge available to you');
  if (j >= 0) block = block.slice(0, j);
  return block.split(/\n(?=(?:Trainer|Owner note):\s)/).map((b) => b.replace(/^(?:Trainer|Owner note):\s*/, '').trim()).filter(Boolean);
}

/** Does a case only restate its own decision (a one-fact demo case)? Then "faced with X, do X" teaches nothing. */
const restates = (situation: string, decision: string) => {
  const s = new Set(tokenize(situation)); const d = tokenize(decision);
  return d.length > 0 && d.filter((t) => s.has(t)).length / d.length >= 0.6;
};

/**
 * The learner engages with what the trainer just shared, from what it actually holds:
 *   - key points: the statements of the LAST trainer message that best match the topic (what was just taught);
 *   - apply: a real case from the material (situation → decision → lesson), else the closest thing already in its own
 *     memory that the new point connects to, else the next point of the material as the step it would take;
 *   - ask: what the material did not cover (a topic word it never mentions), else the limits of the main rule.
 * When the material holds nothing usable, it says so and offers what it already holds on the topic instead; with
 * neither, null (the caller abstains). Never invents a point that is not in the material or its memory.
 */
export function coachingReply(user: string, notes: string[], memory: string[]): string | null {
  const topic = /about "([^"]{3,200})"/i.exec(user)?.[1] ?? '';
  const latest = notes.at(-1) ?? '';
  const tv = embed(`${topic} ${topic} ${latest.slice(0, 400)}`);
  const pool = latest ? statementsOf(latest).map((s) => ({ s, r: cosine(tv, embed(s)) })).sort((a, b) => b.r - a.r) : [];
  const ownAll = memory.flatMap(statementsOf).filter((m, i, a) => a.indexOf(m) === i);
  if (!pool.length) {
    const own = ownAll.map((m) => ({ m, r: cosine(embed(`${topic} ${topic}`), embed(m)) })).filter((x) => x.r >= 0.2).sort((a, b) => b.r - a.r).slice(0, 2);
    if (!own.length) return null;
    return [`I could not take a usable point from that material${topic ? ` on ${topic}` : ''}. What I already hold on it:`, ...own.map((o) => `- ${o.m}`),
      `Question: how does the material change or extend this?`].join('\n');
  }
  const key = pool.slice(0, 3).map((p) => p.s);
  const lines: string[] = [`Key points I am taking from this${topic ? ` on ${topic}` : ''}:`, ...key.map((k) => `- ${k}`)];
  // apply: a substantive case from the material, else a link to my own memory, else the next point as a concrete step
  const kase = caseBlocks(latest).find((b) => !restates(field(b, 'Situation'), field(b, 'Decision')));
  const kv = embed(key.join(' '));
  const own = ownAll.filter((m) => !key.includes(m)).map((m) => ({ m, r: cosine(kv, embed(m)) })).sort((a, b) => b.r - a.r)[0];
  if (kase) {
    const sit = field(kase, 'Situation').replace(/^Demo case:\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/^"|"$/g, '');
    const lesson = field(kase, 'Lesson');
    lines.push(`Applying it: faced with ${sit.slice(0, 200)}, I would act on "${field(kase, 'Decision').slice(0, 220)}"${lesson && lesson !== field(kase, 'Decision') ? ` — the lesson being: ${lesson.slice(0, 200)}` : ''}.`);
  } else if (own && own.r >= 0.15) {
    lines.push(`How it fits what I already hold: ${own.m}`);
  } else if (pool[3]) {
    lines.push(`Applying it in practice, my next step would be: ${pool[3].s}`);
  }
  // ask: a topic word the material did not touch, else the limits of the main rule
  const covered = new Set(tokenize(notes.join(' ')));
  const missing = [...new Set(tokenize(topic))].filter((t) => t.length > 3 && !covered.has(t));
  const words = topic.split(/[\s,;:()]+/).filter((wd) => missing.some((m) => tokenize(wd)[0] === m));
  lines.push(words.length
    ? `Question: the material does not say how this applies to "${words.slice(0, 2).join(' ')}" — what should I do there?`
    : `Question: when does "${key[0]!.slice(0, 120)}" not hold, and what should I do instead?`);
  return lines.join('\n');
}
