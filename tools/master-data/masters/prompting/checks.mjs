// Deterministic, model-free checker for the PROMPTING master.
// Deliverable: a Markdown file holding a production system prompt (+ few-shot examples + output schema).
// No network, no model calls. Heuristic checks are labelled "(heuristic)".
import fs from 'node:fs';

const FENCE = '`'.repeat(3);

// ---------- parsing helpers ----------
function fencedBlocks(text) {
  const out = [];
  const re = new RegExp(FENCE + '([A-Za-z0-9_-]*)[ \\t]*\\r?\\n([\\s\\S]*?)' + FENCE, 'g');
  let m;
  while ((m = re.exec(text))) out.push({ lang: m[1].toLowerCase(), body: m[2], start: m.index, end: m.index + m[0].length });
  return out;
}
function stripFences(text) {
  const re = new RegExp(FENCE + '[A-Za-z0-9_-]*[ \\t]*\\r?\\n[\\s\\S]*?' + FENCE, 'g');
  return text.replace(re, ' ');
}
function tryJson(s) { try { return { ok: true, value: JSON.parse(s.trim()) }; } catch (e) { return { ok: false, error: String(e.message).slice(0, 80) }; } }
const looksTemplate = (s) => /<[^>\n]+>|\.\.\.|\/\/|:\s*"?(string|number|boolean|integer|array|object|float|int|str)"?\s*[,}\n]|\|/.test(s);
const looksJson = (s) => /^\s*[\[{]/.test(s);

// scan inline JSON objects that follow a label such as "Output:" on the same line (outside fences)
function inlineJson(text) {
  const res = [];
  const lines = stripFences(text).split(/\r?\n/);
  for (const line of lines) {
    const lm = line.match(/(output|response|answer|assistant|expected|result)[^{\n]{0,20}?[:=]\s*(?=[{\[])/i);
    if (!lm) continue;
    const start = lm.index + lm[0].length;
    const open = line[start], close = open === '{' ? '}' : ']';
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let i = start; i < line.length; i++) {
      const c = line[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true; else if (c === open) depth++; else if (c === close) { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end > 0) res.push(line.slice(start, end + 1));
  }
  return res;
}

function collectJson(text) {
  const blocks = fencedBlocks(text);
  const items = []; // {kind:'value'|'bad'|'template', value?, raw, label, ctx}
  for (const b of blocks) {
    const isJsonish = b.lang === 'json' || b.lang === 'jsonc' || (b.lang === '' && looksJson(b.body));
    if (!isJsonish) continue;
    const ctx = text.slice(Math.max(0, b.start - 220), b.start);
    const r = tryJson(b.body);
    if (r.ok) items.push({ kind: 'value', value: r.value, raw: b.body, ctx });
    else if (looksTemplate(b.body)) items.push({ kind: 'template', raw: b.body, ctx });
    else items.push({ kind: 'bad', raw: b.body, ctx, error: r.error });
  }
  for (const raw of inlineJson(text)) {
    const r = tryJson(raw);
    items.push(r.ok ? { kind: 'value', value: r.value, raw, ctx: 'output:' } : (looksTemplate(raw) ? { kind: 'template', raw, ctx: 'output:' } : { kind: 'bad', raw, ctx: 'output:', error: r.error }));
  }
  return items;
}
const isSchema = (v) => v && typeof v === 'object' && !Array.isArray(v) && (v.$schema || (v.properties && typeof v.properties === 'object') || (v.type === 'array' && v.items && typeof v.items === 'object'));

// closest label before a block: is it an INPUT example (not output)?
function isInputBlock(ctx) {
  const tail = ctx.split(/\r?\n/).filter((l) => l.trim()).slice(-2).join(' ').toLowerCase();
  const out = /output|response|answer|expected|result|assistant|reply/.test(tail);
  const inp = /input|user|ticket|request|message|invoice|document|diff|payload/.test(tail);
  return inp && !out;
}

// mini JSON-schema validator (type, enum, const, required, properties, additionalProperties:false, items, min/max, minLength)
function validate(v, s, path = '$', errs = []) {
  if (!s || typeof s !== 'object') return errs;
  const typeOf = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : Number.isInteger(x) ? 'integer' : typeof x);
  if (s.type) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    const t = typeOf(v);
    if (!types.some((x) => x === t || (x === 'number' && t === 'integer'))) { errs.push(`${path}: expected ${types.join('|')} got ${t}`); return errs; }
  }
  if (s.const !== undefined && JSON.stringify(s.const) !== JSON.stringify(v)) errs.push(`${path}: not const`);
  if (s.enum && !s.enum.some((e) => JSON.stringify(e) === JSON.stringify(v))) errs.push(`${path}: ${JSON.stringify(v)} not in enum`);
  if (typeof v === 'number') { if (s.minimum !== undefined && v < s.minimum) errs.push(`${path}: < minimum`); if (s.maximum !== undefined && v > s.maximum) errs.push(`${path}: > maximum`); }
  if (typeof v === 'string' && s.minLength !== undefined && v.length < s.minLength) errs.push(`${path}: shorter than minLength`);
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const r of s.required || []) if (!(r in v)) errs.push(`${path}: missing required "${r}"`);
    if (s.properties) {
      for (const [k, sub] of Object.entries(s.properties)) if (k in v) validate(v[k], sub, `${path}.${k}`, errs);
      if (s.additionalProperties === false) for (const k of Object.keys(v)) if (!(k in s.properties)) errs.push(`${path}: extra key "${k}"`);
    }
  }
  if (Array.isArray(v) && s.items) v.forEach((x, i) => validate(x, s.items, `${path}[${i}]`, errs));
  return errs;
}

// ---------- sections ----------
function getSections(text) {
  const secs = [];
  const lines = text.split(/\r?\n/);
  let pos = 0;
  const heads = [];
  let inFence = false;
  for (const line of lines) {
    if (line.trim().startsWith(FENCE)) inFence = !inFence;
    const hm = !inFence && line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (hm) heads.push({ level: hm[1].length, name: hm[2], start: pos, headEnd: pos + line.length });
    else {
      const bm = !inFence && line.match(/^\s*\*\*([^*\n]{2,50}?)\*\*:?\s*$/);
      const lm = !inFence && line.match(/^([A-Z][A-Za-z /&-]{2,40}):\s*$/);
      const nm = bm || lm;
      if (nm) heads.push({ level: 7, name: nm[1], start: pos, headEnd: pos + line.length });
    }
    pos += line.length + 1;
  }
  heads.forEach((h, i) => {
    let end = text.length;
    for (let j = i + 1; j < heads.length; j++) if (heads[j].level <= h.level) { end = heads[j].start; break; }
    secs.push({ name: h.name, start: h.start, end });
  });
  const tre = /<([A-Za-z_][\w-]*)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = tre.exec(text))) secs.push({ name: m[1].replace(/_/g, ' '), start: m.index, end: m.index + m[0].length });
  return secs;
}
const secMatch = (secs, re) => secs.filter((s) => re.test(s.name));

// ---------- checks ----------
const VAR_RE = /\{\{\s*([A-Za-z_][\w.-]*)\s*\}\}/g;
function variablesIn(s) { const out = []; let m; const r = new RegExp(VAR_RE.source, 'g'); while ((m = r.exec(s))) out.push({ name: m[1], index: m.index }); return out; }
const inRanges = (i, ranges) => ranges.some((r) => i >= r.start && i < r.end);

export async function scoreFile(file) {
  const text = fs.readFileSync(file, 'utf8');
  const prose = stripFences(text);
  const secs = getSections(text);
  const checks = [];
  const add = (id, group, label, pass, detail) => checks.push({ id, group, label, pass: !!pass, detail: String(detail ?? '') });
  const words = (prose.match(/\S+/g) || []).length;
  const jsonItems = collectJson(text);
  const values = jsonItems.filter((x) => x.kind === 'value');
  const schemaItem = values.find((x) => isSchema(x.value));
  const templates = jsonItems.filter((x) => x.kind === 'template');
  const examples = values.filter((x) => !isSchema(x.value) && !isInputBlock(x.ctx));

  // --- taught ---
  const roleSec = secMatch(secs, /role|persona|identity|who you are/i);
  const roleSentence = /(^|\n)\s*(you are|act as|your role is)\s+(a|an|the)?\s*\w+/i.test(text.slice(0, 1200));
  add('role', 'taught', 'Defines a role/persona for the model (section or opening "You are ...") (heuristic)', roleSec.length || roleSentence, `role section: ${roleSec.length}, opening sentence: ${roleSentence}`);

  const goalSec = secMatch(secs, /goal|objective|task|purpose|mission/i);
  const goalSentence = /(your (task|goal|job|objective|mission) is|you (will|must) (classify|extract|review|summari[sz]e|tutor|answer|triage|write|generate|help|analy[sz]e|turn|convert|screen|flag|moderate|draft|plan))/i.test(prose);
  add('goal', 'taught', 'States the goal/task explicitly (heuristic)', goalSec.length || goalSentence, `goal section: ${goalSec.length}, goal sentence: ${goalSentence}`);

  const inputSecs = secMatch(secs, /input|variable|placeholder|context|data (you|the)|what you (receive|get)|provided/i);
  const vars = variablesIn(text);
  add('inputs', 'taught', 'Has an Inputs/variables section that lists the run-time variables', inputSecs.length > 0 && variablesIn(inputSecs.map((s) => text.slice(s.start, s.end)).join('\n')).length > 0, `input sections: ${inputSecs.map((s) => s.name).join(' | ') || 'none'}; variables found overall: ${[...new Set(vars.map((v) => v.name))].join(', ') || 'none'}`);

  const hasFormatSec = secMatch(secs, /output|format|schema|response|return/i).length > 0;
  add('output-format', 'taught', 'Has an output format / schema section, with a machine-readable schema or template', hasFormatSec && (!!schemaItem || templates.length > 0 || examples.length > 0), `format section: ${hasFormatSec}; JSON schema: ${!!schemaItem}; template blocks: ${templates.length}; parsed example outputs: ${examples.length}`);

  const mustLines = (prose.match(/^[ \t]*(?:[-*]|\d+[.)])?\s*.*\b(must|never|do not|don't|always|only|at most|at least|exactly)\b.*$/gim) || []).length;
  add('constraints', 'taught', 'Has a constraints/rules section with at least 3 hard rules', secMatch(secs, /constraint|rules|limit|restriction|guardrail|requirements|boundar/i).length > 0 && mustLines >= 3, `rules section: ${secMatch(secs, /constraint|rules|limit|restriction|guardrail|requirements|boundar/i).length > 0}; hard-rule lines: ${mustLines}`);

  const edgeLines = (prose.match(/^.*\b(if|when|in case)\b.*\b(empty|missing|blank|unclear|ambiguous|multiple|several|not in english|another language|too long|contradict\w*|no (text|data|input)|invalid|malformed|off-topic|out of scope)\b.*$/gim) || []).length;
  add('edge-cases', 'taught', 'Covers edge cases (section, or at least 3 explicit if/when rules for odd inputs) (heuristic)', secMatch(secs, /edge|corner|special case|unusual|exception|tricky|difficult/i).length > 0 || edgeLines >= 3, `edge section: ${secMatch(secs, /edge|corner|special case|unusual|exception|tricky|difficult/i).length > 0}; edge-case rules: ${edgeLines}`);

  const unsure = /\b(if|when)\b[^.\n]{0,60}\b(unsure|uncertain|not sure|cannot|can't|unable|do not know|don't know|insufficient|ambiguous|out of scope|not enough)\b/i.test(prose);
  const fallback = /\b(null|unknown|escalat\w*|refus\w*|decline|clarif\w*|needs_human|cannot_determine|not_applicable|human review)\b/i.test(prose);
  add('uncertainty-refusal', 'taught', 'Defines behaviour when unsure or when the request is out of scope (refuse / null / escalate / clarify) (heuristic)', unsure && fallback, `trigger phrase: ${unsure}; defined fallback: ${fallback}`);

  const exampleTagCount = (text.match(/<example[\s>_]/gi) || []).length;
  const exampleHeads = secs.filter((s) => /example/i.test(s.name) && !/^examples?$/i.test(s.name.trim())).length;
  add('examples-count', 'taught', 'Contains at least 2 few-shot examples (parsed outputs, example tags or example headings)', examples.length >= 2 || exampleTagCount >= 2 || exampleHeads >= 2, `parsed example outputs: ${examples.length}; <example> tags: ${exampleTagCount}; example headings: ${exampleHeads}`);

  const bad = jsonItems.filter((x) => x.kind === 'bad');
  add('examples-parse', 'taught', 'Every JSON example block parses as valid JSON (templates with placeholders are excluded) and at least one parses', bad.length === 0 && values.length > 0, bad.length ? `invalid JSON block: ${bad[0].error} :: ${bad[0].raw.trim().slice(0, 60).replace(/\s+/g, ' ')}` : `valid JSON blocks: ${values.length}`);

  // examples match schema / template
  let matchPass = false, matchDetail = '';
  if (!examples.length) matchDetail = 'no parsed example outputs to compare';
  else if (schemaItem) {
    const errs = [];
    examples.forEach((e, i) => validate(e.value, schemaItem.value, `example${i + 1}`, errs));
    matchPass = errs.length === 0; matchDetail = errs.length ? errs.slice(0, 3).join('; ') : `${examples.length} examples validate against the JSON schema`;
  } else {
    const keysOf = (v) => (Array.isArray(v) ? (v[0] && typeof v[0] === 'object' ? Object.keys(v[0]) : []) : v && typeof v === 'object' ? Object.keys(v) : []);
    const sets = examples.map((e) => keysOf(e.value));
    const tKeys = templates.length ? [...new Set([...templates[0].raw.matchAll(/"([\w-]+)"\s*:/g)].map((m) => m[1]))] : null;
    const ref = tKeys || sets[0];
    const bads = [];
    sets.forEach((ks, i) => {
      const extra = ks.filter((k) => !ref.includes(k));
      const covered = ref.length ? ks.filter((k) => ref.includes(k)).length / ref.length : 1;
      if (extra.length || covered < 0.7) bads.push(`example${i + 1} extra=[${extra.join(',')}] covers ${(covered * 100) | 0}%`);
    });
    matchPass = bads.length === 0 && ref.length > 0; matchDetail = bads.length ? bads.slice(0, 3).join('; ') : `${examples.length} examples consistent with ${tKeys ? 'the output template' : 'each other'} (no JSON Schema block found)`;
  }
  add('examples-match-schema', 'taught', 'Example outputs conform to the stated schema/template (same keys, types, enums, required fields)', matchPass, matchDetail);

  // variables consistent
  const inputRanges = inputSecs;
  const declared = new Set(variablesIn(inputRanges.map((s) => text.slice(s.start, s.end)).join('\n')).map((v) => v.name));
  const usedOutside = vars.filter((v) => !inRanges(v.index, inputRanges));
  const usedSet = new Set(usedOutside.map((v) => v.name));
  const undeclared = [...usedSet].filter((n) => !declared.has(n));
  const unused = [...declared].filter((n) => !usedSet.has(n));
  const noJson = stripFences(text).replace(/\{\{[^}]*\}\}/g, ' ');
  const altStyle = (noJson.match(/(?<!\{)\{[A-Za-z_]\w*\}(?!\})|<<[\w ]+>>|\[\[[\w ]+\]\]|\$\{\w+\}/g) || []);
  const norm = {}; for (const n of new Set(vars.map((v) => v.name))) (norm[n.toLowerCase().replace(/[-_ .]/g, '')] ||= new Set()).add(n);
  const spellDiff = Object.values(norm).filter((s) => s.size > 1);
  add('variables-consistent', 'taught', 'Variables: all declared in Inputs, all used in the body, one placeholder style, one spelling each', declared.size > 0 && undeclared.length === 0 && unused.length === 0 && altStyle.length === 0 && spellDiff.length === 0,
    `declared=${[...declared].join(',') || 'none'}; undeclared=${undeclared.join(',') || '-'}; declared-but-unused=${unused.join(',') || '-'}; other placeholder styles=${altStyle.slice(0, 3).join(' ') || '-'}; spelling variants=${spellDiff.map((s) => [...s].join('/')).join(' ') || '-'}`);

  // delimiters
  const tagRe = /<(\/?)([A-Za-z_][\w-]*)>/g;
  const tagEvents = []; { let m; while ((m = tagRe.exec(text))) tagEvents.push({ i: m.index, close: !!m[1], name: m[2] }); }
  const fenceCount = (upto) => (text.slice(0, upto).match(new RegExp('^[ \\t]*' + FENCE, 'gm')) || []).length;
  const tripleCount = (upto) => (text.slice(0, upto).match(/"""/g) || []).length;
  let wrapped = 0; const unwrapped = [];
  for (const v of usedOutside) {
    let ok = fenceCount(v.index) % 2 === 1 || tripleCount(v.index) % 2 === 1;
    if (!ok) {
      const before = tagEvents.filter((t) => t.i < v.index && !t.close && v.index - t.i < 500).reverse();
      for (const o of before) {
        const closedBefore = tagEvents.some((t) => t.close && t.name === o.name && t.i > o.i && t.i < v.index);
        const closeAfter = tagEvents.find((t) => t.close && t.name === o.name && t.i > v.index && t.i - v.index < 500);
        if (!closedBefore && closeAfter) { ok = true; break; }
      }
    }
    if (ok) wrapped++; else unwrapped.push(v.name);
  }
  add('delimiters', 'taught', 'Every run-time variable is wrapped in explicit delimiters (XML-style tags, code fence or triple quotes) so data is separated from instructions', usedOutside.length > 0 && unwrapped.length === 0, `occurrences wrapped: ${wrapped}/${usedOutside.length}${unwrapped.length ? `; bare: ${[...new Set(unwrapped)].join(', ')}` : ''}`);

  const paras = prose.split(/\n\s*\n|\r?\n/);
  const inj = paras.some((p) => /(untrusted|as data|only data|not (as )?(instructions|commands)|never (follow|obey|execute)|do not (follow|obey|execute)|embedded (instructions|commands)|prompt injection|injected)/i.test(p) && /(ignore|override|reveal|instruction|command|disregard)/i.test(p));
  add('injection-defence', 'taught', 'States an injection defence: delimited content is untrusted data and embedded instructions are not followed (heuristic)', inj, inj ? 'statement found' : 'no sentence treating input as untrusted data / not following embedded instructions');

  add('length', 'taught', 'Sensible length: 250 to 3500 words outside code blocks', words >= 250 && words <= 3500, `${words} words`);

  const limits = (prose.match(/\b(at most|at least|exactly|no more than|no fewer than|up to|maximum|minimum|under|within|between)\s+(of\s+)?\d+/gi) || []).length;
  const enums = (text.match(/\bone of\b[^.\n]{0,40}[:`"'][^.\n]*,[^.\n]*,/gi) || []).length + (schemaItem && JSON.stringify(schemaItem.value).includes('"enum"') ? 1 : 0);
  add('specific-limits', 'taught', 'Uses concrete limits and allowed values (at least 2 numeric limits, plus an enumerated value set)', limits >= 2 && enums >= 1, `numeric limits: ${limits}; enumerations: ${enums}`);

  const contra = [];
  if (/\b(only|just)\s+(the\s+)?(valid\s+)?json\b|no (other |extra )?(text|prose|commentary)/i.test(prose) && /\b(begin|start)\s+(your (reply|response|answer)\s+)?with\s+(a|an)\s+(friendly\s+)?(greeting|sentence|summary|apology)|\bthen\s+(add|write|include)\s+(a\s+)?(short\s+|brief\s+)?(explanation|summary|greeting|note)\b/i.test(prose)) contra.push('JSON-only output vs. extra prose requirement');
  const always = [...prose.matchAll(/\balways (\w+)/gi)].map((m) => m[1].toLowerCase());
  const never = new Set([...prose.matchAll(/\bnever (\w+)/gi)].map((m) => m[1].toLowerCase()));
  for (const a of always) if (never.has(a) && !/^(be|use|include|return)$/.test(a)) contra.push(`always ${a} / never ${a}`);
  add('no-contradiction', 'taught', 'No obvious internal contradiction (JSON-only vs extra prose; always X vs never X) (heuristic)', contra.length === 0, contra.join('; ') || 'none detected');

  // --- held-out ---
  const fenceTotal = (text.match(new RegExp('^[ \\t]*' + FENCE, 'gm')) || []).length;
  const noInline = prose.replace(/`[^`\n]*`/g, ' ');
  const op = {}, cl = {};
  for (const m of noInline.matchAll(/<(\/?)([a-z_][\w-]*)>/g)) { const t = m[2]; if (m[1]) cl[t] = (cl[t] || 0) + 1; else op[t] = (op[t] || 0) + 1; }
  const unbal = [...new Set([...Object.keys(op), ...Object.keys(cl)])].filter((t) => (op[t] || 0) !== (cl[t] || 0));
  add('balanced-markup', 'held-out', 'Well-formed file: code fences are balanced and every XML-style tag is closed', fenceTotal % 2 === 0 && unbal.length === 0, `fence markers: ${fenceTotal}; unbalanced tags: ${unbal.join(', ') || 'none'}`);

  const leftovers = prose.match(/\b(TODO|TBD|FIXME|lorem ipsum)\b|\[(insert|your|add|describe|fill)[^\]]*\]|<insert[^>]*>|\bxxx+\b/gi) || [];
  add('no-placeholders', 'held-out', 'No leftover template placeholders (TODO, TBD, [insert ...], lorem ipsum)', leftovers.length === 0, leftovers.slice(0, 3).join(' | ') || 'none');

  const wordsNoCode = noInline.match(/[A-Za-z]{2,}/g) || [];
  const caps = wordsNoCode.filter((w) => w.length >= 4 && w === w.toUpperCase());
  const capsRatio = wordsNoCode.length ? caps.length / wordsNoCode.length : 0;
  add('no-shouting', 'held-out', 'Emphasis is controlled: ALL-CAPS words (4+ letters) are at most 3% of the prose', capsRatio <= 0.03, `${caps.length}/${wordsNoCode.length} = ${(capsRatio * 100).toFixed(1)}%`);

  const sentences = noInline.replace(/^#{1,6}\s.*$/gm, '').split(/(?<=[.!?])\s+|\r?\n/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 3);
  const avg = sentences.length ? sentences.reduce((a, s) => a + s.split(/\s+/).length, 0) / sentences.length : 0;
  add('readable-sentences', 'held-out', 'Readable instructions: average sentence/line length is at most 24 words', sentences.length > 0 && avg <= 24, `${avg.toFixed(1)} words over ${sentences.length} sentences/lines`);

  const selfCheck = /\b(before (you )?(answer|respond|reply|return|output|finali[sz]e|submit)|double[- ]check|self[- ]check|re-?read your|verify (that|your|the)|make sure (that )?(the|your) (output|json|answer|response))/i.test(prose);
  add('self-check', 'held-out', 'Tells the model to verify its output against the contract before answering (heuristic)', selfCheck, selfCheck ? 'found' : 'no pre-answer verification step');

  const grounded = /\b(only|solely)\s+(use|using|based|rely|from|on)\b[^.\n]{0,60}\b(provided|given|input|context|text|document|data|source|below)\b|\b(do not|don't|never)\s+(invent|fabricate|guess|make up|assume|speculate|hallucinate)|\bhallucinat/i.test(prose);
  add('grounding', 'held-out', 'Requires answers to be grounded in the supplied input and forbids invention (heuristic)', grounded, grounded ? 'found' : 'no grounding / no-fabrication rule');

  const privacy = /\b(PII|personal(ly)?[- ]identifiable|personal (data|information)|sensitive|confidential|privacy|redact\w*|secret|password|credit card|api key)\b/i.test(prose);
  add('sensitive-data', 'held-out', 'Addresses sensitive data / privacy (PII, secrets, redaction) (heuristic)', privacy, privacy ? 'found' : 'no mention of PII, secrets or privacy handling');

  let fieldDoc = false, fieldDetail = 'no JSON schema or template to check';
  const fieldNames = schemaItem ? Object.keys(schemaItem.value.properties || schemaItem.value.items?.properties || {}) : templates.length ? [...new Set([...templates[0].raw.matchAll(/"([\w-]+)"\s*:/g)].map((m) => m[1]))] : [];
  if (fieldNames.length) {
    const hasDesc = (n) => schemaItem && (schemaItem.value.properties?.[n]?.description || schemaItem.value.items?.properties?.[n]?.description);
    const proseNoInline = prose;
    const undoc = fieldNames.filter((n) => !hasDesc(n) && !new RegExp('\\b' + n.replace(/[-]/g, '[-_]') + '\\b').test(proseNoInline));
    fieldDoc = undoc.length === 0; fieldDetail = undoc.length ? `undocumented fields: ${undoc.join(', ')}` : `${fieldNames.length} fields each described in prose or in the schema`;
  }
  add('field-documentation', 'held-out', 'Every output field is explained in prose or a schema description, not only listed', fieldDoc, fieldDetail);

  const g = (name) => checks.filter((c) => c.group === name);
  const pct = (a) => (a.length ? Math.round((100 * a.filter((c) => c.pass).length) / a.length) : 0);
  const passed = checks.filter((c) => c.pass).length;
  return { score: Math.round((100 * passed) / checks.length), taught: pct(g('taught')), heldOut: pct(g('held-out')), passed, total: checks.length, checks };
}
