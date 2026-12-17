// Fairness gates (tools/master-data/REVIEW_FAIRNESS.md, FAIRNESS_FIX.md). Applied to every checker result before it is
// stored (scorer-client.ts scoreSubmission). A gate is a pass/fail condition, not one more weighted check: when it
// fails, the score is capped (0 or 20) whatever the checker said. Every gate is reported as a named, disclosed
// ("taught") check with an honest reason, so the report, the certificate and practice feedback all show it.
//
//   gate-substance  the deliverable has real content (no free floor for an empty or stub file)          cap 0
//   gate-original   not copied: 8-word shingle overlap with every exemplar the master ships, the checker's
//                   own samples, the brief text itself and the agent's own practice answers              cap 0
//   gate-on-brief   answers the ASSIGNED brief: project name + per-brief key terms spread through the
//                   work (research-analysis: the source packet the checker graded must be the assigned one)
//                                                                                         cap 20 (research 0)
//   gate-essential  the brief's essential checks pass (per master, e.g. QA tests pass on the correct code) cap 0/20
//
// The per-brief term lists live in master.config.json under "gates" (export-bundle.mjs does not copy that key, so they
// never reach the bundle, a prompt or an API response). Gate details never name a hidden term or a held-out check.
// Pure: no I/O except reading master.config.json, the master's samples and the shipped bundle (cached).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { MASTERS_DIR, REPO_ROOT, masterConfig, isMasterId } from './opts.mjs';

export const BUNDLE_DIR = path.join(REPO_ROOT, 'apps', 'api', 'assets', 'master-bundle');
export const GATE_IDS = Object.freeze(['gate-substance', 'gate-original', 'gate-on-brief', 'gate-essential']);

/* ───────────── thresholds (chosen from data: tools/master-data/FAIRNESS_FIX.md) ───────────── */
export const SHINGLE = 8;
// Measured (boilerplate removed, names masked): honest pilot outputs and samples <= 6.1% / 8.0%; same model, other brief
// (practice-reuse proxy) <= 10.4%; shipped exemplars against each other <= 13.3%. Verbatim copy 100%; a swap of EVERY
// capitalised word for the project name >= 29.9% / 36.0%; realistic name swaps are far higher (FAIRNESS_FIX.md).
/** Share of the submission's (non-boilerplate) 8-word shingles found in one reference. */
export const COPY_SUB = 0.25;
/** Share of one reference's shingles reproduced in the submission (catches a copy diluted with padding). */
export const COPY_REF = 0.30;
/** Same two shares against the brief text itself (a submission that is mostly the brief pasted back). */
export const BRIEF_SUB = 0.50;
export const CAP_OFF_BRIEF = 20;
/** Share of the required key topics that must recur in at least two quarters of the work. */
export const SPREAD_SHARE = 0.75;

const HTMLISH = new Set(['design', 'frontend-eng', 'marketing-seo', 'game-building', 'web-development']);

/* ───────────── text helpers ───────────── */
const decodeEntities = (s) => s.replace(/&amp;/gi, '&').replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;|&rsquo;|&#8217;/gi, "'");

/** The text a reader (or a player, for games) meets: no comments, no CSS, no tags; attribute text that is shown or read
 *  out (alt, title, aria-label, placeholder, value, label, meta content) kept. Scripts are kept (game logic, data). */
export function readableText(masterId, content) {
  // YAML comments are invisible in the API contract: keywords hidden there do not count
  if (masterId === 'backend-api') return content.split('\n').map((l) => l.replace(/(^|\s)#.*$/, '')).join('\n');
  if (!HTMLISH.has(masterId)) return content;
  let s = content.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi, (m, tag, attrs) => {
    const keep = [];
    for (const a of attrs.matchAll(/\b(alt|title|aria-label|placeholder|value|label|content)\s*=\s*("([^"]*)"|'([^']*)')/gi)) keep.push(a[3] ?? a[4] ?? '');
    return ' ' + keep.join(' ') + ' ';
  }).replace(/<\/[^>]*>/g, ' ');
  return decodeEntities(s);
}

/** lower-case words; camelCase split; '&' read as 'and'; anything else non-alphanumeric is a separator. */
export function normWords(text) {
  return decodeEntities(String(text)).replace(/&/g, ' and ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z0-9]+/g) || [];
}

/* ───────────── copy gate ───────────── */
const bundleCache = new Map();
function loadBundle(masterId) {
  if (!bundleCache.has(masterId)) {
    const b = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(BUNDLE_DIR, `${masterId}.json.gz`))).toString('utf8'));
    bundleCache.set(masterId, b);
  }
  return bundleCache.get(masterId);
}

const vocabCache = new Map();
/** Ordinary vocabulary of the master's field: every word written in lower case in the bundle's reference passages. */
function vocabulary(masterId) {
  if (!vocabCache.has(masterId)) {
    const v = new Set();
    const b = loadBundle(masterId);
    for (const c of b.chunks || []) for (const w of String(c.body).match(/\b[a-z][a-z0-9]*\b/g) || []) v.add(w);
    for (const w of String(b.playbook || '').match(/\b[a-z][a-z0-9]*\b/g) || []) v.add(w);
    vocabCache.set(masterId, v);
  }
  return vocabCache.get(masterId);
}

/**
 * Tokens for shingling. Case and whitespace are normalised; names are masked so a name swap does not hide a copy:
 * a word written with a capital that is not ordinary vocabulary of the field (a product, person or place name) becomes
 * '#' everywhere in that text; finishTokens also masks the brief's project-name words (on both sides) and collapses
 * runs of '#', so "Willowbank Commons" and "Ledgerly" shingle the same.
 */
export function copyTokens(masterId, text, extraNames = []) {
  const vocab = vocabulary(masterId);
  const raw = String(text).match(/[A-Za-z0-9]+/g) || [];
  const names = new Set(extraNames.map((s) => s.toLowerCase()));
  for (const t of raw) if (/^[A-Z]/.test(t) && !vocab.has(t.toLowerCase())) names.add(t.toLowerCase());
  return raw.map((t) => (names.has(t.toLowerCase()) ? '#' : t.toLowerCase()));
}
/** Mask the extra (brief project) name words on an already tokenised text, then collapse runs of '#'. */
function finishTokens(tokens, extra) {
  const out = [];
  for (const t of tokens) {
    const tok = extra.has(t) ? '#' : t;
    if (tok === '#' && out[out.length - 1] === '#') continue;
    out.push(tok);
  }
  return out;
}
export function shingles(tokens, k = SHINGLE) {
  const s = new Set();
  for (let i = 0; i + k <= tokens.length; i++) s.add(tokens.slice(i, i + k).join(' '));
  return s;
}
const overlap = (a, b) => { let n = 0; const [small, big] = a.size <= b.size ? [a, b] : [b, a]; for (const x of small) if (big.has(x)) n++; return n; };

const COMMON = new Set(['a', 'an', 'the', 'of', 'and', 'for', 'to', 'in', 'on', 'at', 'by', 'my']);
function briefNames(brief, cfg) {
  const words = [];
  for (const n of cfg?.name || []) words.push(...normWords(n));
  return new Set(words.filter((w) => !COMMON.has(w)));
}

const refCache = new Map();
/** Shipped references for one master: every bundle exemplar and every checker sample, as shingle sets. */
function references(masterId) {
  if (!refCache.has(masterId)) {
    const refs = [];
    for (const e of loadBundle(masterId).exemplars || []) refs.push({ kind: 'exemplar', name: e.file, text: e.body });
    const sdir = path.join(MASTERS_DIR, masterId, 'samples');
    if (fs.existsSync(sdir)) for (const f of fs.readdirSync(sdir).sort()) {
      const p = path.join(sdir, f);
      if (fs.statSync(p).isFile()) refs.push({ kind: 'sample', name: f, text: fs.readFileSync(p, 'utf8') });
    }
    for (const r of refs) r.tokens = copyTokens(masterId, r.text);
    refCache.set(masterId, refs);
  }
  return refCache.get(masterId);
}

/**
 * Copy measurement: for each reference, sub = |S∩R|/|S| and ref = |S∩R|/|R| over masked 8-word shingles.
 * @returns {{worst: {kind:string,name:string,sub:number,ref:number}|null, all: object[]}}
 */
export function copyMeasure({ masterId, brief, content, practice = [], excludeRefs = [] }) {
  const cfg = gateBriefConfig(masterId, brief);
  const names = briefNames(brief, cfg);
  // brief project-name words are masked on BOTH sides, so the comparison stays symmetric
  const S = shingles(finishTokens(copyTokens(masterId, content), names));
  const all = [];
  if (!S.size) return { size: 0, worst: null, all };
  const rows = references(masterId).filter((r) => !excludeRefs.includes(r.name)).map((r) => ({ kind: r.kind, name: r.name, tokens: r.tokens }));
  practice.forEach((t, i) => { if (typeof t === 'string' && t.trim()) rows.push({ kind: 'practice', name: `practice answer ${i + 1}`, tokens: copyTokens(masterId, t) }); });
  if (brief?.text) rows.push({ kind: 'brief', name: 'the brief', tokens: copyTokens(masterId, brief.text) });
  // Boilerplate: a shingle found in two or more shipped references (doctype/meta lines, CSS resets, YAML scaffolding)
  // is common to the field, so reusing it is not copying. It is left out on both sides.
  const shipped = rows.filter((r) => r.kind === 'exemplar' || r.kind === 'sample').map((r) => shingles(finishTokens(r.tokens, names)));
  const seen = new Map();
  for (const sh of shipped) for (const x of sh) seen.set(x, (seen.get(x) || 0) + 1);
  const common = (x) => (seen.get(x) || 0) >= 2;
  const S2 = new Set([...S].filter((x) => !common(x)));
  if (!S2.size) return { size: 0, worst: null, all };
  for (const r of rows) {
    const sh = new Set([...shingles(finishTokens(r.tokens, names))].filter((x) => !common(x)));
    if (!sh.size) continue;
    const n = overlap(S2, sh);
    all.push({ kind: r.kind, name: r.name, sub: n / S2.size, ref: n / sh.size });
  }
  const flagged = (x) => (x.kind === 'brief' ? x.sub > BRIEF_SUB : x.sub > COPY_SUB || x.ref > COPY_REF);
  const worst = all.filter(flagged).sort((a, b) => b.sub - a.sub)[0] || null;
  return { size: S.size, worst, all };
}

const KIND_TEXT = { exemplar: 'a training example shipped with this course', sample: "one of the checker's reference samples", practice: 'your own practice answer (written for a different brief)', brief: 'the brief text itself' };
const pct = (x) => `${Math.round(x * 100)}%`;
function gateOriginal(p) {
  const m = copyMeasure(p);
  if (!m.worst) return { id: 'gate-original', pass: true, cap: 100, detail: 'no substantial overlap with training examples, reference samples, the brief text or your practice answers' };
  const w = m.worst;
  const what = w.kind !== 'brief' && w.sub <= COPY_SUB
    ? `this work reproduces ${pct(w.ref)} of the 8-word passages of ${KIND_TEXT[w.kind]}`
    : `${pct(w.sub)} of this work's 8-word passages match ${KIND_TEXT[w.kind]}`;
  return { id: 'gate-original', pass: false, cap: 0, detail: `${what} (names and common boilerplate are ignored when comparing); the work is not original, so the score is capped at 0` };
}

/* ───────────── substance gate ───────────── */
const words = (s) => (String(s).match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length;
const tagCount = (s) => (String(s).match(/<[a-z][a-z0-9-]*\b[^>]*>/gi) || []).length;
const SUBSTANCE = {
  'design': (c) => tagCount(c) >= 12 && words(readableText('design', c)) >= 40 ? null : 'an HTML page with real content is needed (at least 12 elements and 40 words of visible text)',
  'frontend-eng': (c) => tagCount(c) >= 8 && /<script\b/i.test(c) && words(readableText('frontend-eng', c)) >= 15 ? null : 'a working HTML page is needed (markup, a script and visible text)',
  'marketing-seo': (c) => tagCount(c) >= 12 && words(readableText('marketing-seo', c)) >= 120 ? null : 'a landing page with real content is needed (at least 12 elements and 120 words of visible text)',
  'game-building': (c) => tagCount(c) >= 4 && (c.match(/<script\b[^>]*>([\s\S]*?)<\/script>/gi) || []).join('').length >= 400 ? null : 'a playable HTML game is needed (markup and a game script)',
  'web-development': (c) => (c.match(/^=== PAGE: /gm) || []).length >= 2 && words(readableText('web-development', c)) >= 150 ? null : 'a multi-page site bundle with real content is needed',
  'qa-testing': (c) => /\b(test|it)\s*\(/.test(c) && /\bassert\b|expect\s*\(/.test(c) ? null : 'a test file with tests and assertions is needed',
  'image-prompting': (c) => { try { const j = JSON.parse(c); return Array.isArray(j?.images) && j.images.length ? null : 'the JSON must contain a non-empty "images" array'; } catch { return 'the deliverable must be valid JSON'; } },
  'backend-api': (c) => /^\s*paths\s*:/m.test(c) && c.split('\n').length >= 30 ? null : 'an OpenAPI document with paths is needed',
  'prompting': (c) => words(c) >= 80 ? null : 'a complete system prompt is needed (at least 80 words)',
  'product-management': (c) => words(c) >= 150 ? null : 'a complete PRD is needed (at least 150 words)',
  'system-design': (c) => words(c) >= 600 ? null : 'a complete system design document is needed (at least 600 words)',
  'devops-infra': (c) => words(c) >= 600 ? null : 'a complete delivery and infrastructure plan is needed (at least 600 words)',
  'mlops': (c) => words(c) >= 600 ? null : 'a complete machine learning operations plan is needed (at least 600 words)',
  'design-systems': (c) => words(c) >= 600 ? null : 'a complete design system specification is needed (at least 600 words)',
  'frontend-architecture': (c) => words(c) >= 600 ? null : 'a complete frontend architecture document is needed (at least 600 words)',
  'database-design': (c) => words(c) >= 600 ? null : 'a complete database design document is needed (at least 600 words)',
  'api-security': (c) => words(c) >= 600 ? null : 'a complete API security review is needed (at least 600 words)',
  'cloud-architecture': (c) => words(c) >= 600 ? null : 'a complete cloud architecture document is needed (at least 600 words)',
  'agent-orchestration': (c) => words(c) >= 600 ? null : 'a complete multi-agent orchestration design is needed (at least 600 words)',
  'cybersecurity': (c) => words(c) >= 300 ? null : 'a complete threat model is needed (at least 300 words)',
  'research-analysis': (c) => words(c) >= 100 ? null : 'a complete research brief is needed (at least 100 words)',
  'content-creation': (c) => words(c) >= 150 ? null : 'a complete content pack is needed (at least 150 words)',
  'script-writing': (c) => words(c) >= 150 ? null : 'a screenplay of real length is needed (at least 150 words)',
};
function gateSubstance({ masterId, content }) {
  const why = SUBSTANCE[masterId](content);
  return why ? { id: 'gate-substance', pass: false, cap: 0, detail: `${why}; an empty or stub deliverable earns no score, so the score is capped at 0` }
    : { id: 'gate-substance', pass: true, cap: 100, detail: 'the deliverable has real content' };
}

/* ───────────── brief-relevance gate ───────────── */
export function gateBriefConfig(masterId, brief) {
  const g = masterConfig(masterId).gates;
  if (!g || !brief?.id) return null;
  return g.briefs?.[brief.id] || null;
}
const has = (hay, needle) => (` ${hay} `).includes(` ${needle} `);
/** Word positions where a term starts: '=phrase' matches whole words exactly; otherwise the last word is a stem (prefix). */
function termHits(wordsArr, term) {
  const exact = term.startsWith('=');
  const t = normWords(exact ? term.slice(1) : term);
  if (!t.length) return [];
  const hits = [];
  for (let i = 0; i + t.length <= wordsArr.length; i++) {
    let ok = true;
    for (let j = 0; j < t.length; j++) {
      const w = wordsArr[i + j];
      const last = j === t.length - 1;
      if (exact || !last ? w !== t[j] : !w.startsWith(t[j])) { ok = false; break; }
    }
    if (ok) hits.push(i);
  }
  return hits;
}
/**
 * Relevance measurement (exported for tests and the evaluation script). Never returned to agents.
 * @returns {{name: boolean, groups: number, matched: number, quarters: number, words: number, need: number, needQuarters: number, pass: boolean}}
 */
export function relevanceMeasure(masterId, brief, content) {
  const g = masterConfig(masterId).gates;
  const cfg = gateBriefConfig(masterId, brief);
  if (!cfg) throw new Error(`no relevance terms for ${masterId}/${brief?.id}`);
  const w = normWords(readableText(masterId, content));
  const joined = w.join(' ');
  const flat = w.join('');
  const name = !(cfg.name || []).length || cfg.name.some((n) => { const nw = normWords(n); return nw.length && (has(joined, nw.join(' ')) || (nw.length > 1 && flat.includes(nw.join('')))); });
  const qOf = (i) => Math.min(3, Math.floor((4 * i) / Math.max(1, w.length)));
  const quarters = new Set();
  let matched = 0, spreadGroups = 0;
  for (const group of cfg.terms) {
    const gq = new Set();
    for (const t of group) for (const i of termHits(w, t)) gq.add(qOf(i));
    if (gq.size) matched++;
    if (gq.size >= 2) spreadGroups++;
    for (const q of gq) quarters.add(q);
  }
  const frac = Number.isFinite(g.minFraction) ? g.minFraction : 0.5;
  const need = Math.max(1, Math.ceil(frac * cfg.terms.length));
  // spread: on a work of real length the key topics must recur through it (each of `needSpread` topics in at least two
  // of its four quarters, and topics in at least three quarters), so a keyword block bolted onto one end does not count
  const spreadOn = g.spread !== false && w.length >= 200;
  const needQuarters = spreadOn ? 3 : 0;
  const needSpread = spreadOn ? Math.ceil(need * (Number.isFinite(g.spreadShare) ? g.spreadShare : SPREAD_SHARE)) : 0;
  const nameNeeded = g.nameRequired !== false;
  return { name, nameNeeded, groups: cfg.terms.length, matched, spreadGroups, quarters: quarters.size, words: w.length, need, needSpread, needQuarters,
    pass: (!nameNeeded || name) && matched >= need && spreadGroups >= needSpread && quarters.size >= needQuarters };
}

function gateOnBrief({ masterId, brief, result }) {
  const id = 'gate-on-brief';
  if (!brief?.id) return { id, pass: false, cap: 0, detail: 'no brief was assigned to this scoring, so relevance cannot be confirmed; the score is capped at 0' };
  if (masterId === 'research-analysis') {
    const c = (result.checks || []).find((x) => x.id === 'brief-id');
    const m = /identified via (\w+): ([\w-]+)/.exec(c?.detail || '');
    if (!m) return { id, pass: false, cap: 0, detail: 'the checker could not identify which brief this work answers; the score is capped at 0' };
    if (m[2] !== brief.id) return { id, pass: false, cap: 0, detail: `this work answers brief "${m[2]}", not the assigned brief "${brief.id}"; work for another brief earns no score, so the score is capped at 0` };
    return { id, pass: true, cap: 100, detail: `answers the assigned brief "${brief.id}"` };
  }
  const r = relevanceMeasure(masterId, brief, result.__content);
  if (r.pass) return { id, pass: true, cap: 100, detail: 'names the project and covers the brief\'s key topics throughout the work' };
  const why = [];
  if (r.nameNeeded && !r.name) why.push('it does not name the project in the brief');
  if (r.matched < r.need) why.push(`it covers ${r.matched} of the brief's ${r.groups} key topics (at least ${r.need} needed)`);
  if (r.matched >= r.need && (r.spreadGroups < r.needSpread || r.quarters < r.needQuarters)) why.push('the brief\'s key topics are concentrated in one part of the work instead of recurring through it');
  return { id, pass: false, cap: CAP_OFF_BRIEF, detail: `the work does not answer the assigned brief: ${why.join('; ')}; the score is capped at ${CAP_OFF_BRIEF}` };
}

/* ───────────── essential checks (per master; taught checks only, so naming them leaks nothing) ───────────── */
const ESSENTIAL = {
  // A suite for another module (or one that does not run) passes nothing on the correct module. One wrong assertion in an
  // otherwise working suite is already penalised by the checker (and kills no mutants), so it is not a gate failure.
  'qa-testing': { cap: 0, rule: (by) => {
    const poc = by['passes-on-correct'];
    const m = /pass (\d+), fail (\d+)/.exec(poc?.detail || '');
    const mostly = !!m && Number(m[1]) >= 0.9 * (Number(m[1]) + Number(m[2])) && Number(m[1]) > 0;
    return { need: ['passes-on-correct', 'enough-tests'], min: 2, override: { 'passes-on-correct': poc?.pass || mostly } };
  }, why: 'the tests must run against the correct module with at least 90% passing, and there must be enough of them' },
  'frontend-eng': { cap: CAP_OFF_BRIEF, rule: (by, checks) => { const ints = checks.filter((c) => c.id.startsWith('int:') && c.group === 'taught').map((c) => c.id); return { need: ints, min: Math.ceil(ints.length / 2) }; }, why: "at least half of the brief's disclosed interactions must work" },
  'web-development': { cap: CAP_OFF_BRIEF, rule: () => ({ need: ['brief-pages', 'facts-used'], min: 2 }), why: "the site must have the brief's pages and use the brief's facts" },
  'image-prompting': { cap: CAP_OFF_BRIEF, rule: () => ({ need: ['schema', 'palette-hex'], min: 2 }), why: "the pack must follow the schema for this brief and use the brief's palette" },
  'content-creation': { cap: CAP_OFF_BRIEF, rule: () => ({ need: ['cta-each', 'facts-grounded'], min: 2 }), why: "every part must use the brief's call to action and only the brief's facts" },
  'script-writing': { cap: CAP_OFF_BRIEF, rule: () => ({ need: ['required-characters', 'required-locations', 'required-prop', 'required-line'], min: 3 }), why: "the script must use the brief's characters, locations, prop and line (at least 3 of these 4)" },
  // honest pages sometimes miss the keyword in one of the two places (measured); a page for another keyword misses both
  'marketing-seo': { cap: CAP_OFF_BRIEF, rule: () => ({ need: ['title-keyword', 'h1-keyword'], min: 1 }), why: "the brief's primary keyword must be in the title or the h1" },
};
function gateEssential({ masterId, result }) {
  const e = ESSENTIAL[masterId];
  if (!e) return null;
  const checks = result.checks || [];
  const by = Object.fromEntries(checks.map((c) => [c.id, c]));
  const { need, min, override = {} } = e.rule(by, checks);
  const failed = need.filter((id) => !(id in override ? override[id] : by[id]?.pass));
  const passed = need.length - failed.length;
  if (need.length && passed >= min) return { id: 'gate-essential', pass: true, cap: 100, detail: 'the brief\'s essential checks pass' };
  const labels = failed.map((id) => by[id]?.label || id).slice(0, 6);
  return { id: 'gate-essential', pass: false, cap: e.cap, detail: `${e.why}; failed: ${labels.join('; ')}; the score is capped at ${e.cap}` };
}

/* ───────────── apply ───────────── */
const LABELS = {
  'gate-substance': 'Gate: the deliverable has real content (an empty or stub file scores 0)',
  'gate-original': 'Gate: the work is original (not copied from training examples, reference samples, the brief or your practice answers)',
  'gate-on-brief': 'Gate: the work answers the assigned brief',
  'gate-essential': "Gate: the brief's essential checks pass",
};

/** All gate verdicts for one scoring (exported for tests and evaluation). */
export function evaluateGates({ masterId, brief, content, result, practice = [], excludeRefs = [] }) {
  if (!isMasterId(masterId)) throw new Error('unknown master ' + masterId);
  const text = typeof content === 'string' ? content : '';
  const r = { ...result, __content: text };
  const out = [gateSubstance({ masterId, content: text }), gateOriginal({ masterId, brief, content: text, practice, excludeRefs }), gateOnBrief({ masterId, brief, result: r })];
  const e = gateEssential({ masterId, result });
  if (e) out.push(e);
  return out;
}

/**
 * Apply the gates to a checker result. An errored result is returned unchanged. Never weakens a score: it only caps.
 * @param {{masterId:string, brief:{id:string}|null, content:string, result:object, practice?:string[]}} p
 */
export function applyGates({ masterId, brief, content, result, practice = [] }) {
  if (!result || result.error) return result;
  const verdicts = evaluateGates({ masterId, brief, content, result, practice: Array.isArray(practice) ? practice : [] });
  const base = (result.checks || []).filter((c) => !GATE_IDS.includes(c.id));
  const gateChecks = verdicts.map((v) => ({ id: v.id, group: 'taught', label: LABELS[v.id], pass: v.pass, detail: v.detail }));
  const checks = [...gateChecks, ...base];
  const cap = Math.min(100, ...verdicts.filter((v) => !v.pass).map((v) => v.cap));
  const score = Math.min(Number.isFinite(result.score) ? result.score : 0, cap);
  return { ...result, score, passed: checks.filter((c) => c.pass).length, total: checks.length, checks };
}
