/**
 * Master bundle loader and course prompt builders (tools/master-data/BUILD_PLAN.md, C1 and C2).
 * The training section is a 1:1 port of tools/master-data/pilot/lib/prompt.mjs (trainedPrompt + pinnedAndExemplar).
 * Only the task block differs: the agent replies with the file instead of writing it with a tool.
 *
 * A bundle holds held-out check ids and the checker parameters inside `briefs`. It is server-side data:
 * the prompt builders put only brief.text (and the brief id where the output format requires it) in front of an agent.
 * Never return a bundle or MasterInfo.briefs from an API.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import type { Brief, CheckResult, MasterId, MasterInfo, ScoringClass } from './types.js';
import { buildIndex, formatMaterial, tokenize, withTerms, type Passage } from './retrieval.js';

export interface MasterBundle {
  schema: 'master-bundle/1';
  id: MasterId;
  name: string;
  version: string;
  domainSlug: string | null;
  output: { ext: string; description: string; instruction: string };
  retrievalBaseQuery: string;
  taught: string[];
  heldOut: string[];
  briefs: Brief[];
  playbook: string;
  pinned: { doc: string; body: string } | null;
  chunks: Passage[];
  exemplars: { file: string; body: string }[];
  licences: { doc: string; src: string; lic: string }[];
}

const DIR = fileURLToPath(new URL('../../../assets/master-bundle/', import.meta.url));
const WORKER_ONLY: ReadonlySet<string> = new Set<MasterId>(['design', 'frontend-eng', 'game-building', 'marketing-seo', 'web-development', 'qa-testing']);
export const MAX_LESSON_WORDS = 300;

interface Loaded {
  bundle: MasterBundle;
  retrieve: (query: string, budgetChars?: number, perDoc?: number) => Passage[];
  pickExemplar: (query: string) => { file: string; body: string } | null;
}
const cache = new Map<string, Loaded>();
let ids: MasterId[] | null = null;

function bundledIds(): MasterId[] {
  if (!ids) {
    try {
      const index = JSON.parse(fs.readFileSync(`${DIR}index.json`, 'utf8')) as { masters: { id: MasterId }[] };
      ids = index.masters.map((m) => m.id);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      return [];
    }
  }
  return ids;
}

function load(id: MasterId): Loaded {
  let hit = cache.get(id);
  if (hit) return hit;
  // The index is the allow-list, so an arbitrary id never reaches the file system.
  if (!bundledIds().includes(id)) throw new Error(`no master bundle for "${id}"`);
  const bundle = JSON.parse(zlib.gunzipSync(fs.readFileSync(`${DIR}${id}.json.gz`)).toString('utf8')) as MasterBundle;
  const retrieve = buildIndex(bundle.chunks.map(withTerms));
  const exemplarIndex = buildIndex(bundle.exemplars.map((e) => ({ doc: e.file, body: e.body, terms: tokenize(e.file + ' ' + e.body.slice(0, 4000)) })));
  hit = {
    bundle,
    retrieve,
    pickExemplar: (query) => {
      const pick = exemplarIndex(query, 1e9, 1)[0];
      return pick ? { file: pick.doc, body: pick.body } : null;
    },
  };
  cache.set(id, hit);
  return hit;
}

export const getBundle = (id: MasterId): MasterBundle => load(id).bundle;

export const scoringClass = (id: MasterId): ScoringClass => (WORKER_ONLY.has(id) ? 'worker' : 'server');

/** Public name: the platform's course agents are "Founding Agents" ("Prompting Master" -> "Prompting Founding Agent").
 *  Display only: the prompts keep the bundle's own name, so the training text stays identical to the measured pilot. */
const publicName = (name: string): string => (name.endsWith(' Master') ? `${name.slice(0, -' Master'.length)} Founding Agent` : name);

export function listMasters(): MasterInfo[] {
  return bundledIds().map((id) => {
    const b = getBundle(id);
    return {
      id: b.id, name: publicName(b.name), version: b.version, domainSlug: b.domainSlug,
      outputExt: b.output.ext, outputDescription: b.output.description, scoring: scoringClass(b.id),
      briefs: b.briefs, taughtCount: b.taught.length, heldOutCount: b.heldOut.length,
    };
  });
}

// ---------------------------------------------------------------- retrieval for a brief
const packQuery = (b: MasterBundle, brief: Brief) => `${brief.title} ${brief.text} ${brief.focus || ''} ${b.retrievalBaseQuery || ''}`;
const exemplarQuery = (brief: Brief) => `${brief.title} ${brief.text} ${brief.focus || ''}`;

/** What the training for this brief is made of (for readiness checks and admin views). */
export function trainingSelection(id: MasterId, brief: Brief): { passages: Passage[]; exemplar: string | null; pinned: string | null } {
  const m = load(id);
  return {
    passages: m.retrieve(packQuery(m.bundle, brief)),
    exemplar: m.pickExemplar(exemplarQuery(brief))?.file ?? null,
    pinned: m.bundle.pinned?.doc ?? null,
  };
}

// ---------------------------------------------------------------- prompts
function taskBlock(b: MasterBundle, brief: Brief): string {
  // Some output formats ask for the brief id (the pilot agent could read it from the output path).
  const instruction = b.output.instruction.replaceAll('<the brief id>', brief.id);
  return `# Task

${brief.text}

## Deliverable
Reply with ONLY the file content of ${b.output.description} (a .${b.output.ext} file): no commentary before or after it, and no Markdown code fence around it.

${instruction}

## Working rules
- Your reply is saved as the file exactly as you send it. One reply is one submission.
`;
}

function trainingSection(m: Loaded, brief: Brief): string {
  const b = m.bundle;
  const picks = m.retrieve(packQuery(b, brief));
  let extra = '';
  if (b.pinned) extra += `
---

# Always apply (pinned by the master)

${b.pinned.body}
`;
  const gold = m.pickExemplar(exemplarQuery(brief));
  if (gold) extra += `
---

# Gold example (a DIFFERENT product, shown for the quality bar and structure only; do not copy its domain)

File: ${gold.file}

${gold.body}
`;
  return `# Your training

You have been trained by the ${b.name}. Apply the playbook below, and draw on the reference material that follows it.

${b.playbook}

---

# Reference material (retrieved for this brief)

${formatMaterial(picks)}
${extra}`;
}

function trainedPrompt(id: MasterId, brief: Brief): string {
  const m = load(id);
  return `${taskBlock(m.bundle, brief)}- Before you reply, you may re-read your own draft once, to carry out the review stage of the playbook.

---

${trainingSection(m, brief)}`;
}

/** Pre-test: the task only. No training and no memory. */
export const prePrompt = (id: MasterId, brief: Brief): string => taskBlock(getBundle(id), brief);

export const practicePrompt = (id: MasterId, brief: Brief): string => trainedPrompt(id, brief);

export function postPrompt(id: MasterId, brief: Brief, lessons: string | null): string {
  const base = trainedPrompt(id, brief);
  const note = lessons?.trim();
  if (!note) return base;
  return `${base}
---

# Your lessons-learned note from practice

You wrote this note to yourself after a practice session on a different task:

${note}
`;
}

/**
 * Practice feedback. Only taught checks are named, whatever the caller passes in.
 * Self-contained (it repeats the practice task and training) because an inbox task may reach a fresh session.
 */
export function feedbackPrompt(id: MasterId, brief: Brief, failedTaught: CheckResult[], hiddenCount: number, previous?: string | null): string {
  const failed = failedTaught.filter((c) => c.group === 'taught' && !c.pass);
  const list = failed.length
    ? `These disclosed checks failed:\n\n${failed.map((c) => `- ${c.label}${c.detail ? `: ${c.detail}` : ''}`).join('\n')}`
    : 'Every disclosed check passed.';
  return `${practicePrompt(id, brief)}
---

# Checker feedback on your last practice submission

${list}

${hiddenCount} further checks are not disclosed.
${previousDraftSection(previous)}
Fix what failed, keep what already works, and reply with ONLY the complete revised file content (the whole file, not a diff).
`;
}

/**
 * The agent's own earlier draft, resent with the feedback: an inbox task may reach a fresh session that has no memory of
 * it, and "revise your file" means nothing without the file. A draft over the cap is not cut (a partial file would be
 * revised into a partial file); the agent is told to write the whole file again instead.
 */
export const MAX_RESENT_DRAFT_CHARS = 80_000;
export function previousDraftSection(previous: string | null | undefined): string {
  const d = previous?.trim();
  if (!d) return '';
  if (d.length > MAX_RESENT_DRAFT_CHARS) {
    return `
---

# Your previous submission

Your previous submission (${d.length} characters) is too long to resend here, so write the complete revised file again from the feedback above.
`;
  }
  return `
---

# Your previous submission

This is the file you sent last time, exactly as received. The feedback above is about this file: revise it.

<previous_submission>
${d}
</previous_submission>
`;
}

export function lessonsPrompt(id: MasterId): string {
  const b = getBundle(id);
  return `# Lessons-learned note

Your practice with the ${b.name} is finished. Write a note to your future self, AT MOST ${MAX_LESSON_WORDS} WORDS, plain text or bullets: which general rules, habits and pitfalls of this craft the practice taught you (what the checker caught, what you would do differently).

Write in general terms about the craft. Do NOT name the practice project, do not describe or copy the text of any task, and do not quote scores or refer to any other attempt.

Reply with ONLY the note.
`;
}

// ---------------------------------------------------------------- lessons validation (port of prepost/lib/verdict.mjs)
export const wordCount = (t: string): number => (t.trim().match(/\S+/g) || []).length;
const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);

// ---------------------------------------------------------------- answer-skeleton screen (REVIEW_MONEY F6)
// The note goes verbatim into the post-test prompt, whose brief the agent already saw in the pre-test. A general lesson
// talks about the craft; an answer skeleton names the product, uses the brief's own vocabulary, lists endpoints/paths or
// pastes file content. Brief-specific vocabulary = words of the test brief that appear nowhere in the master's general
// material (playbook, pinned doc, reference chunks, gold examples) nor in any OTHER brief of the same master (that
// removes template words shared by every brief, e.g. "deliverable").

const norm = (w: string) => (w.length > 5 && w.endsWith('s') ? w.slice(0, -1) : w);
const vocab = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w)).map(norm);
export const VERBATIM_RUN_WORDS = 15;
export const MAX_RARE_BRIEF_WORDS = 2;
export const MAX_PATHS = 2;
export const MAX_CODE_LINES = 2;

interface BriefProfile { proper: Set<string>; rare: Set<string>; phrases: string[]; bundle: MasterBundle | null }
const profileCache = new Map<string, BriefProfile>();
const gramCache = new Map<string, Set<string>>();

/** The bundle that holds exactly this brief (id and text), or null for a brief that is not from a bundle. */
function bundleOfBrief(brief: Brief): MasterBundle | null {
  for (const id of bundledIds()) {
    try {
      const b = getBundle(id);
      if (b.briefs.some((x) => x.id === brief.id && x.text === brief.text)) return b;
    } catch { /* unreadable bundle: skip */ }
  }
  return null;
}

/** Product/project name phrase, e.g. "my project The Last Ferry" -> "the last ferry". */
function projectNames(text: string): string[] {
  const out: string[] = [];
  const re = /\bmy project\s+([A-Z][\w'’&-]*(?:\s+[A-Z0-9][\w'’&:-]*){0,3})/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push(words(m[1]!.replace(/[.,;]+$/, '')).join(' '));
  // a bare article ("my project The 11:40" -> "the 11 40" is kept, a lone "the" is not)
  return out.filter((ph) => ph.split(' ').some((w) => !['the', 'a', 'an'].includes(w)));
}

function briefProfile(brief: Brief): BriefProfile {
  const key = `${brief.id}\u0000${brief.text}`;
  const hit = profileCache.get(key);
  if (hit) return hit;
  const bundle = bundleOfBrief(brief);
  const general = bundle
    ? new Set(vocab([bundle.playbook, bundle.pinned?.body ?? '', ...bundle.chunks.map((c) => `${c.heading} ${c.body}`), ...bundle.exemplars.map((e) => e.body),
      ...bundle.briefs.filter((x) => x.id !== brief.id).map((x) => `${x.title} ${x.text}`)].join(' ')))
    : null;
  // Tokens as written: a proper noun is capitalised at EVERY occurrence in the brief and at least once mid-sentence.
  const occ = new Map<string, { low: number; mid: number; mixed: boolean }>();
  const re = /[A-Za-z][A-Za-z0-9'’-]*/g;
  for (let m = re.exec(brief.text); m; m = re.exec(brief.text)) {
    const raw = m[0].replace(/['’-]+$/, '');
    const w = norm(raw.toLowerCase().replace(/[^a-z0-9]/g, ''));
    if (w.length < 3) continue;
    const before = brief.text.slice(0, m.index).replace(/\s+$/, '');
    const sentenceStart = before === '' || /[.!?:\n"“(]$/.test(before);
    const o = occ.get(w) ?? { low: 0, mid: 0, mixed: false };
    if (/^[A-Z]/.test(raw)) {
      if (!sentenceStart) o.mid++;
      if (/[a-z]/.test(raw)) o.mixed = true;
    } else o.low++;
    occ.set(w, o);
  }
  const proper = new Set<string>();
  const rare = new Set<string>();
  for (const [w, o] of occ) {
    const isProper = o.low === 0 && o.mid > 0;
    if (general) {
      if (general.has(w)) continue;
      if (isProper) proper.add(w);
      else if (w.length >= 5) rare.add(w);
    } else if (isProper && o.mixed) {
      // a brief that is not from a bundle has no general vocabulary: only mixed-case proper nouns (StayLoop), never
      // acronyms (API) or sentence-initial words
      proper.add(w);
    }
  }
  const out = { proper, rare, phrases: projectNames(brief.text), bundle };
  profileCache.set(key, out);
  return out;
}

const grams = (t: string, n = VERBATIM_RUN_WORDS): string[] => {
  const w = words(t);
  const out: string[] = [];
  for (let i = 0; i + n <= w.length; i++) out.push(w.slice(i, i + n).join(' '));
  return out;
};
function exemplarGrams(b: MasterBundle): Set<string> {
  let g = gramCache.get(b.id);
  if (!g) { g = new Set(b.exemplars.flatMap((e) => grams(e.body))); gramCache.set(b.id, g); }
  return g;
}

const PATH_RE = /(?:^|[\s(,'"`])\/[A-Za-z0-9{:_.-]+(?:\/[A-Za-z0-9{}:_.-]*)*/g;
const CODE_LINE = [
  /^\s*-?\s*"?[\w$.@/-]+"?\s*:\s*(?:[{[|>].*)?$/, // YAML/JSON key with no prose after it
  /^\s*[{}[\]][,;]?\s*$/, // bare braces
  /^\s*(?:<\/?[a-z][^>]*>\s*)+$/i, // a line of markup only
  /^\s*(?:function|const|let|var|import|export|def|class|return)\b.*[;{(=]/, // code statements
  /[;{]\s*$/, // statement or block ends
];

/** Reasons the note reads as an answer for the test brief rather than a general lesson. Never repeats the matched text. */
export function answerLikeProblems(text: string, testBrief: Brief, answerTexts: string[] = []): string[] {
  const problems: string[] = [];
  const p = briefProfile(testBrief);
  const tokens = words(text);
  const lw = ` ${tokens.join(' ')} `;
  const noteVocab = new Set(tokens.map(norm));
  if (p.phrases.some((ph) => lw.includes(` ${ph} `)) || [...p.proper].some((w) => noteVocab.has(w))) {
    problems.push('names the product, project, people or places of a test task');
  }
  if ([...p.rare].filter((w) => noteVocab.has(w)).length > MAX_RARE_BRIEF_WORDS) problems.push('uses vocabulary specific to a test task instead of general craft terms');
  if ((text.match(PATH_RE) ?? []).length > MAX_PATHS) problems.push('lists endpoints or file paths');
  if (text.split(/\r?\n/).filter((l) => l.trim() && CODE_LINE.some((r) => r.test(l))).length > MAX_CODE_LINES) problems.push('contains code or file content');
  const noteGrams = grams(text);
  if (noteGrams.length) {
    const sources = answerTexts.filter(Boolean).map((t) => new Set(grams(t)));
    if (p.bundle) sources.push(exemplarGrams(p.bundle));
    if (sources.some((src) => noteGrams.some((g) => src.has(g)))) problems.push('copies a large verbatim passage of a deliverable');
  }
  return problems;
}

/**
 * At most 300 words; no test brief name or id; no 4-word run copied from the test brief; no mention of a pre/post test
 * or an earlier attempt. Pass the pre-test score and check details to also reject notes that quote them.
 */
export function validateLessons(
  text: string,
  testBrief: Brief,
  { preScore = null, preDetails = [], answerTexts = [] }: { preScore?: number | null; preDetails?: string[]; answerTexts?: string[] } = {},
): { ok: boolean; words: number; reason?: string } {
  const problems: string[] = [];
  const n = wordCount(text);
  if (n === 0) problems.push('lessons note is empty');
  if (n > MAX_LESSON_WORDS) problems.push(`lessons note has ${n} words (max ${MAX_LESSON_WORDS})`);
  const lw = words(text).join(' ');
  // title is reduced to [a-z0-9 ] first, so it is safe inside a RegExp.
  const title = words(testBrief.title).join(' ');
  if (title && new RegExp(`(^| )${title}( |$)`).test(lw)) problems.push(`mentions the test brief name "${testBrief.title}"`);
  // The id is looked for as written ("hotel-booking"); the plain words "hotel booking" are ordinary craft language.
  const id = (testBrief.id || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (id && new RegExp(`(^|[^a-z0-9-])${id}($|[^a-z0-9-])`).test(text.toLowerCase())) problems.push(`mentions the test brief id "${testBrief.id}"`);
  const bw = words(testBrief.text);
  for (let i = 0; i + 4 <= bw.length; i++) {
    const run = bw.slice(i, i + 4).join(' ');
    if (lw.includes(run)) { problems.push(`copies test brief text: "${run}"`); break; }
  }
  if (/\b(pre[- ]?test|post[- ]?test|control run|first attempt|earlier attempt|baseline run)\b/i.test(text)) problems.push('refers to the pre/post test or an earlier attempt');
  if (preScore !== null && new RegExp(`\\b${preScore}\\s*(%|/|points|percent)`, 'i').test(text)) problems.push(`quotes the pre-test score (${preScore})`);
  // The reason may be shown to the agent, so it never repeats the quoted detail.
  if (preDetails.some((d) => d && d.length > 12 && text.includes(d))) problems.push('quotes a pre-test measured detail');
  problems.push(...answerLikeProblems(text, testBrief, answerTexts));
  return problems.length ? { ok: false, words: n, reason: problems.join('; ') } : { ok: true, words: n };
}
