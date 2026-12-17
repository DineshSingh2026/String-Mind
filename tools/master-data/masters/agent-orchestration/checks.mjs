// Deterministic, model-free, offline checker for a multi-agent workflow design (Markdown).
// It parses structure (headings, tables, ids, Mermaid, JSON Schema), validates the example message against the schema and
// re-does the cost arithmetic; it never judges whether the design is a good one. See README.md for what it does NOT measure.
// Source of the checks: the owner's data pack rubric.md and deliverable-spec.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const words = (s) => (String(s).match(/[A-Za-z0-9][A-Za-z0-9'’%.\-]*/g) || []).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const num = (s) => { const m = String(s).replace(/(\d),(?=\d{3}\b)/g, '$1').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : null; };

const REQUIRED_H = ['Executive summary', 'Scope and success criteria', 'Workflow overview', 'Role cards', 'Message protocol', 'Sequence diagram', 'Handoff rules', 'Failure and timeout handling', 'Human approval points', 'Cost and loop limits', 'Security and guardrails', 'Assumptions', 'Open questions'];
const ROLE_ROWS = ['goal', 'inputs', 'outputs', 'tools', 'permissions', 'model tier', 'limits', 'must not', 'escalates to'];
const REQUIRED_FIELDS = ['message_id', 'run_id', 'parent_id', 'sender', 'recipient', 'type', 'created_at', 'attempt', 'payload'];
const PATTERNS = /sequential pipeline|orchestrator[- ]workers?|\brouter\b|fan-?out|evaluator[- ]optimi[sz]er|hierarchical/i;
const NUMWORD = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const toN = (s) => (/^\d+$/.test(s) ? Number(s) : NUMWORD[String(s).toLowerCase()]);
const LLM_IDS = new Set(Array.from({ length: 10 }, (_, i) => `LLM${String(i + 1).padStart(2, '0')}:2025`));
const ASI_IDS = new Set(Array.from({ length: 10 }, (_, i) => `ASI${String(i + 1).padStart(2, '0')}`));

function parse(rawIn) {
  const raw = String(rawIn).replace(/\r\n?/g, '\n');
  const lines = raw.split('\n');
  const prose = []; const blocks = []; let fence = null;
  lines.forEach((l, i) => {
    const m = l.match(/^\s*(```|~~~)\s*([\w-]*)/);
    if (m) {
      if (!fence) fence = { lang: m[2].toLowerCase(), body: [], start: i }; else { blocks.push(fence); fence = null; }
      prose.push(''); return;
    }
    if (fence) { fence.body.push(l); prose.push(''); } else prose.push(l);
  });
  if (fence) blocks.push(fence);
  const sections = []; let cur = { title: '', lines: [], start: 0 };
  prose.forEach((l, i) => {
    const m = l.match(/^## (?!#)(.*?)\s*#*\s*$/);
    if (m) { sections.push(cur); cur = { title: stripMd(m[1]), lines: [], start: i }; } else cur.lines.push(l);
  });
  sections.push(cur); sections.shift();
  const secOf = (idx) => { let s = null; for (const x of sections) if (x.start <= idx) s = x; return s; };
  for (const b of blocks) { const s = secOf(b.start); if (s) (s.blocks ||= []).push(b); }
  return { raw, lines, prose, blocks, sections };
}

function tablesIn(lines) {
  const out = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].includes('|') && /^\s*\|/.test(lines[i]) && isSep(lines[i + 1])) {
      const headers = splitRow(lines[i]).map((h) => h.toLowerCase());
      const rows = []; let j = i + 2;
      while (j < lines.length && /^\s*\|/.test(lines[j])) { rows.push(splitRow(lines[j])); j++; }
      out.push({ headers, rows, start: i, end: j }); i = j - 1;
    }
  }
  return out;
}
const col = (t, re) => t.headers.findIndex((h) => re.test(h));
const findTable = (lines, test) => tablesIn(lines).find(test);
const listItems = (lines) => {
  const items = []; let cur = null;
  for (const l of lines) {
    const m = l.match(/^\s*(?:(?:[-*+]|\d+[.)])\s+|)((?:\*\*)?[AQ]\d+\.?(?:\*\*)?[\s:.].*)$/);
    const b = l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (m || b) { cur = { text: (m ? m[1] : b[1]) }; items.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + l.trim(); else if (l.trim()) cur = null;
  }
  return items;
};

// ---------- tiny JSON Schema validator (the subset used by message envelopes) ----------
function validate(schema, val, root, where = '$') {
  const err = [];
  if (!schema || typeof schema !== 'object') return err;
  if (schema.$ref && typeof schema.$ref === 'string') {
    const m = schema.$ref.match(/^#\/(?:\$defs|definitions)\/(.+)$/);
    const t = m && (root.$defs?.[m[1]] || root.definitions?.[m[1]]);
    return t ? validate(t, val, root, where) : err;
  }
  const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
  if (schema.type) {
    const ts = [].concat(schema.type);
    const t = typeOf(val);
    if (!ts.some((x) => x === t || (x === 'number' && t === 'integer'))) { err.push(`${where}: type ${t}, expected ${ts.join('|')}`); return err; }
  }
  if (schema.const !== undefined && JSON.stringify(schema.const) !== JSON.stringify(val)) err.push(`${where}: not the constant`);
  if (schema.enum && !schema.enum.some((x) => JSON.stringify(x) === JSON.stringify(val))) err.push(`${where}: "${String(val).slice(0, 40)}" is not in the enum`);
  if (typeof val === 'string') {
    if (schema.pattern) { try { if (!new RegExp(schema.pattern).test(val)) err.push(`${where}: does not match pattern`); } catch { /* ignore bad regex */ } }
    if (schema.minLength != null && val.length < schema.minLength) err.push(`${where}: too short`);
    if (schema.maxLength != null && val.length > schema.maxLength) err.push(`${where}: too long`);
    if (schema.format === 'uuid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)) err.push(`${where}: not a uuid`);
    if (schema.format === 'date-time' && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(val)) err.push(`${where}: not a date-time`);
  }
  if (typeof val === 'number') {
    if (schema.minimum != null && val < schema.minimum) err.push(`${where}: below minimum`);
    if (schema.maximum != null && val > schema.maximum) err.push(`${where}: above maximum`);
  }
  if (Array.isArray(val) && schema.items) val.forEach((v, i) => err.push(...validate(schema.items, v, root, `${where}[${i}]`)));
  if (schema.anyOf && !schema.anyOf.some((s) => validate(s, val, root, where).length === 0)) err.push(`${where}: matches no anyOf branch`);
  if (schema.oneOf && schema.oneOf.filter((s) => validate(s, val, root, where).length === 0).length !== 1) err.push(`${where}: does not match exactly one oneOf branch`);
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    for (const r of schema.required || []) if (!(r in val)) err.push(`${where}: missing required "${r}"`);
    const props = schema.properties || {};
    for (const [k, v] of Object.entries(val)) {
      if (props[k]) err.push(...validate(props[k], v, root, `${where}.${k}`));
      else if (schema.additionalProperties === false) err.push(`${where}: extra property "${k}"`);
    }
  }
  return err;
}

// ---------- brief data (config first, then the owner's dev briefs) ----------
let CFG = null; let DEV = null;
function loadCfg() { try { CFG ||= JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { CFG = {}; } return CFG; }
function briefRec(id) { const b = (loadCfg().briefs || []).find((x) => x.id === id); if (b) return b; try { DEV ||= fs.readFileSync(path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'agent-orchestration', 'briefs', 'dev.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)); return DEV.find((x) => x.id === id) || null; } catch { return null; } }
const briefNeedsConflict = (id) => { const b = briefRec(id); return !!b && /conflict|\bvs\b|versus|conflicting/i.test(b.focus || ''); };
function briefText(id) {
  const b = (loadCfg().briefs || []).find((x) => x.id === id);
  if (b) return b.text;
  try {
    DEV ||= fs.readFileSync(path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'agent-orchestration', 'briefs', 'dev.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const d = DEV.find((x) => x.id === id); return d ? `${d.text}\n${d.inputs || ''}` : null;
  } catch { return null; }
}
const depsFor = (id) => loadCfg().gates?.briefs?.[id]?.deps || [];

// ---------- model of the document ----------
function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => s.title.toLowerCase() === t.toLowerCase());
  const m = { P, sec, opts, raw: P.raw };
  m.text = (t) => { const s = sec(t); return s ? s.lines.join('\n') : ''; };
  m.exec = sec('Executive summary'); m.scope = sec('Scope and success criteria'); m.flow = sec('Workflow overview');
  m.cards = sec('Role cards'); m.proto = sec('Message protocol'); m.seq = sec('Sequence diagram'); m.hand = sec('Handoff rules');
  m.fail = sec('Failure and timeout handling'); m.hapS = sec('Human approval points'); m.cost = sec('Cost and loop limits');
  m.sec11 = sec('Security and guardrails'); m.assum = sec('Assumptions'); m.oq = sec('Open questions'); m.refs = sec('References');
  m.sc = m.scope ? findTable(m.scope.lines, (t) => col(t, /^id$/) >= 0 && col(t, /target/) >= 0) : null;
  m.handT = m.hand ? findTable(m.hand.lines, (t) => col(t, /acceptance/) >= 0) : null;
  m.failT = m.fail ? findTable(m.fail.lines, (t) => col(t, /failure/) >= 0 && col(t, /retry/) >= 0) : null;
  m.hapT = m.hapS ? findTable(m.hapS.lines, (t) => col(t, /approver/) >= 0 && col(t, /default/) >= 0) : null;
  m.costT = m.cost ? findTable(m.cost.lines, (t) => col(t, /^role$/) >= 0 && col(t, /max turns/) >= 0) : null;
  m.gT = m.sec11 ? findTable(m.sec11.lines, (t) => col(t, /control/) >= 0 && col(t, /reference/) >= 0) : null;
  m.typeT = m.proto ? findTable(m.proto.lines, (t) => col(t, /sent by/) >= 0 && col(t, /sent to/) >= 0) : null;
  // roles
  const roles = []; const cl = m.cards ? m.cards.lines : []; let cur = null;
  cl.forEach((l, i) => {
    const h = l.match(/^###\s+Role:\s*(.+?)\s*#*\s*$/i);
    if (h) { cur = { name: stripMd(h[1]), start: i, lines: [] }; roles.push(cur); } else if (/^###?\s/.test(l) && !h) { cur = null; } else if (cur) cur.lines.push(l);
  });
  for (const r of roles) {
    const t = tablesIn(r.lines)[0];
    r.table = t; r.rows = t ? t.rows.map((x) => [(x[0] || '').toLowerCase(), x[1] || '']) : [];
    r.get = (k) => (r.rows.find((x) => x[0] === k) || [k, ''])[1];
  }
  m.roles = roles;
  m.roleNames = roles.map((r) => r.name);
  // protocol blocks
  const jb = (m.proto?.blocks || []).filter((b) => b.lang === 'json');
  const parsed = jb.map((b) => { try { return { ok: true, v: JSON.parse(b.body.join('\n')) }; } catch (e) { return { ok: false, err: e.message }; } });
  m.jsonBlocks = parsed;
  m.schema = parsed.find((p) => p.ok && p.v && typeof p.v === 'object' && '$schema' in p.v)?.v || null;
  m.schemaBlockPresent = jb.some((b) => /\$schema/.test(b.body.join('\n')));
  m.examples = parsed.filter((p) => p.ok && p.v && typeof p.v === 'object' && !('$schema' in p.v) && ('message_id' in p.v || 'sender' in p.v));
  m.mermaid = (s) => (s?.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  m.flowchart = m.mermaid(m.flow).find((b) => /^\s*(flowchart|graph)\b/m.test(b)) || '';
  m.sequence = m.mermaid(m.seq).find((b) => /^\s*sequenceDiagram\b/m.test(b)) || '';
  m.hapIds = m.hapT ? m.hapT.rows.map((r) => r[0]).filter((x) => /^HAP-\d+$/.test(x)) : [];
  return m;
}

const enumOf = (schema, k) => { const p = schema?.properties?.[k]; return p?.enum || (p?.const !== undefined ? [p.const] : null); };
const seqIds = (rows, prefix) => { const ids = rows.map((r) => r[0]); return ids.length > 0 && ids.every((x, i) => x === `${prefix}-${i + 1}`); };

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const CEIL_WORDS = '(?:ceilings?|hard (?:caps?|limits?)|run limits?|cost limits?|limits? of|limit per)';
const ceilingNums = (t) => { const x = String(t).replace(/(\d),(?=\d{3}\b)/g, '$1'); return [...x.matchAll(new RegExp(CEIL_WORDS + '\\b[^.\\n]{0,70}?(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)\\s*(?:[A-Za-z]{0,6}\\s*){0,4}(?:run[- ]level\\s+)?ceiling', 'gi'))].map((y) => Number(y[1] || y[2])); };
const tableMissing = (m, t, name) => (t ? null : `no ${name} table found`);

add('frame', 'taught', 'Line 1 is "# <Project>: Multi-Agent Workflow Design" and line 2 is "Brief: <brief id>"', (m) => {
  const l = m.P.lines.map((x) => x.trim());
  const h = /^# (.+): Multi-Agent Workflow Design$/.test(l[0] || '');
  const b = (l[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!h) return no(`line 1 is "${(l[0] || '').slice(0, 80)}"`);
  if (!b) return no(`line 2 is "${(l[1] || '').slice(0, 60)}"`);
  if (l[2] !== '') return no('line 3 is not blank');
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names brief ${b[1]}, the assigned brief is ${m.opts.briefId}`);
  return ok(`brief ${b[1]}`);
});

add('headings', 'taught', 'The ## headings are exactly the 13 required sections, in order, with no extra ## headings (References optional, last)', (m) => {
  const got = m.P.sections.map((s) => s.title);
  const body = got.length && got[got.length - 1].toLowerCase() === 'references' ? got.slice(0, -1) : got;
  const bad = REQUIRED_H.length !== body.length || REQUIRED_H.some((h, i) => h !== body[i]);
  return bad ? no(`found: ${got.join(' | ').slice(0, 300) || 'none'}`) : ok(`${got.length} headings`);
});

add('word-count', 'taught', 'The file has 1,500 to 5,000 words', (m) => {
  const n = m.P.raw.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
  return n >= 1500 && n <= 5000 ? ok(`${n} words`) : no(`${n} words`);
});

add('clean-markdown', 'taught', 'No HTML tags, no images, and no links outside References', (m) => {
  const nonCode = m.P.prose.join('\n');
  const body = m.P.sections.filter((s) => s.title.toLowerCase() !== 'references').map((s) => s.lines.join('\n')).join('\n');
  const bad = [];
  if (/<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(nonCode)) bad.push('an HTML tag');
  if (/!\[[^\]]*\]\([^)]*\)/.test(nonCode)) bad.push('an image');
  if (/\]\(https?:|\bhttps?:\/\/\S+/i.test(body)) bad.push('a link outside References');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

add('no-placeholders', 'taught', 'None of TBD, TODO, lorem, XXX, ???, <insert', (m) => {
  const hit = m.P.raw.match(/\bTBD\b|\bTODO\b|lorem|\bXXX\b|\?\?\?|<insert/i);
  return hit ? no(`found "${hit[0]}"`) : ok('none');
});

add('exec-summary', 'taught', 'Executive summary has at most 150 words and no table', (m) => {
  if (!m.exec) return no('missing');
  const w = words(m.exec.lines.join(' '));
  if (m.exec.lines.some((l) => /^\s*\|/.test(l))) return no('contains a table');
  return w >= 1 && w <= 150 ? ok(`${w} words`) : no(`${w} words`);
});

add('exec-numbers', 'taught', 'Executive summary names the pattern, the number of roles, the number of approval points and the run ceiling, and the counts match the body', (m) => {
  if (!m.exec) return no('missing');
  const t = m.exec.lines.join(' ').replace(/\*\*/g, '');
  const p = [];
  if (!PATTERNS.test(t)) p.push('no orchestration pattern named');
  const rm = t.match(/\b(\d+|one|two|three|four|five|six|seven|eight)\s+(?:[A-Za-z-]+\s+){0,2}roles?\b/i);
  if (!rm) p.push('number of roles not stated'); else if (toN(rm[1]) !== m.roles.length) p.push(`says ${toN(rm[1])} roles, body has ${m.roles.length}`);
  const hm = t.match(/\b(\d+|no|zero|one|two|three|four|five|six)\s+(?:[A-Za-z-]+\s+){0,2}(?:approval points?|approval steps?|HAPs?)\b/i);
  const listed = new Set(t.match(/HAP-\d+/g) || []);
  if (hm) { const n = /^(no|zero)$/i.test(hm[1]) ? 0 : toN(hm[1]); if (n !== m.hapIds.length) p.push(`says ${n} approval points, body has ${m.hapIds.length}`); }
  else if (listed.size !== m.hapIds.length || !m.hapIds.length) p.push('number of approval points not stated');
  if (!ceilingNums(t).length) p.push('run-level cost ceiling not stated');
  return p.length ? no(p.join('; ')) : ok('pattern, roles, approval points and ceiling stated and matching');
});

add('success-criteria', 'taught', 'Success criteria: at least 4 rows with ids SC-1 upward and a number in every target', (m) => {
  const e = tableMissing(m, m.sc, 'success-criteria'); if (e) return no(e);
  const ti = col(m.sc, /target/);
  if (m.sc.rows.length < 4) return no(`${m.sc.rows.length} rows`);
  if (!seqIds(m.sc.rows, 'SC')) return no(`ids are ${m.sc.rows.map((r) => r[0]).join(', ')}`);
  const bad = m.sc.rows.filter((r) => !/\d/.test(r[ti] || ''));
  return bad.length ? no(`no number in the target of ${bad.map((r) => r[0]).join(', ')}`) : ok(`${m.sc.rows.length} rows`);
});

add('target-labels', 'taught', 'Every success target is labelled (brief) or (assumed)', (m) => {
  const e = tableMissing(m, m.sc, 'success-criteria'); if (e) return no(e);
  const ti = col(m.sc, /target/);
  const bad = m.sc.rows.filter((r) => !/\((brief|assumed)\)/i.test(r[ti] || ''));
  return bad.length ? no(`unlabelled: ${bad.map((r) => r[0]).join(', ')}`) : ok('all labelled');
});

add('assumed-listed', 'held-out', 'Every (assumed) success target and the assumed prices are repeated in Assumptions (by SC id and by price)', (m) => {
  const e = tableMissing(m, m.sc, 'success-criteria'); if (e) return no(e);
  if (!m.assum) return no('Assumptions missing');
  const ti = col(m.sc, /target/); const at = m.assum.lines.join(' ');
  const miss = m.sc.rows.filter((r) => /\(assumed\)/i.test(r[ti] || '') && !new RegExp(`\\b${r[0]}\\b`).test(at) && !(String(r[ti]).replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) || []).some((n) => new RegExp(`(?<![\\d.])${n}(?![\\d])`).test(at.replace(/(\d),(?=\d{3}\b)/g, '$1')))).map((r) => r[0]);
  const priced = /\(assumed,\s*\d{4}/i.test(m.cost ? m.cost.lines.join(' ') : '');
  if (priced && !/price|per million|token/i.test(at)) miss.push('prices');
  return miss.length ? no(`not repeated in Assumptions: ${miss.join(', ')}`) : ok('all repeated');
});

add('scope-paragraph', 'held-out', 'Scope paragraph is at most 120 words and says why one agent alone is not enough (or which part one agent could do)', (m) => {
  if (!m.scope) return no('missing');
  const prose = []; for (let i = 0; i < m.scope.lines.length; i++) { if (/^\s*\|/.test(m.scope.lines[i])) break; prose.push(m.scope.lines[i]); }
  const t = prose.join(' ').trim(); const w = words(t);
  if (w === 0) return no('no paragraph before the table');
  if (w > 135) return no(`${w} words`);
  if (!/(one|single|a single|lone)\s+(general\s+)?agent|more than one agent|multiple agents|several agents|separate (agents|roles)|agent alone|alone is not|one model|single prompt|several roles|separate role/i.test(t)) return no('does not say why more than one agent is used');
  return ok(`${w} words`);
});

add('pattern-named', 'taught', 'Workflow overview names an allowed pattern and a rejected pattern, each with a reason', (m) => {
  if (!m.flow) return no('missing');
  const t = m.flow.lines.join('\n');
  if (!PATTERNS.test(t)) return no('no allowed pattern named');
  const rej = t.split('\n').find((l) => /reject(?:ed)?\s+(?:pattern|alternative|option|design)|(?:pattern|alternative)s?\s+(?:we\s+)?rejected|\brejected\b[^.]{0,25}:|\bnot chosen\b/i.test(l));
  if (!rej) return no('no rejected pattern');
  if (words(rej) < 12 || !/because|since|reason|would|so that|as it|which/i.test(rej)) return no('rejected pattern has no reason');
  return ok('pattern and rejected pattern with reason');
});

add('flowchart', 'taught', 'Workflow overview has a Mermaid flowchart with every role, every HAP id and a failure or escalation end state', (m) => {
  if (!m.flowchart) return no('no Mermaid flowchart in Workflow overview');
  const n = norm(m.flowchart);
  const miss = m.roleNames.filter((r) => !n.includes(norm(r)));
  const hmiss = m.hapIds.filter((h) => !m.flowchart.includes(h));
  const p = [];
  if (!m.roleNames.length) p.push('no roles');
  if (miss.length) p.push(`roles missing: ${miss.join(', ')}`);
  if (!m.hapIds.length) p.push('no approval points'); else if (hmiss.length) p.push(`approval points missing: ${hmiss.join(', ')}`);
  if (!/\b(Failed|Escalated|Escalate|Rejected|Stopped|Held|Aborted|Cancelled)\b/i.test(m.flowchart)) p.push('no failure or escalation end state');
  return p.length ? no(p.join('; ')) : ok('complete');
});

add('steps-list', 'taught', 'Workflow overview has a numbered list of at least 4 steps', (m) => {
  if (!m.flow) return no('missing');
  const n = m.flow.lines.filter((l) => /^\s*\d+[.)]\s+\S/.test(l)).length;
  return n >= 4 ? ok(`${n} steps`) : no(`${n} numbered steps`);
});

add('mermaid-valid', 'held-out', 'Mermaid blocks are well formed: known diagram keyword, balanced brackets, alt/opt/loop/par/break blocks closed with end (heuristic)', (m) => {
  const blocks = m.P.blocks.filter((b) => b.lang === 'mermaid');
  if (!blocks.length) return no('no Mermaid blocks');
  for (const b of blocks) {
    const t = b.body.join('\n');
    if (!/^\s*(flowchart|graph|sequenceDiagram)\b/m.test(t)) return no('a Mermaid block starts with an unknown diagram type');
    for (const [o, c] of [['[', ']'], ['(', ')'], ['{', '}']]) if (t.split(o).length !== t.split(c).length) return no(`unbalanced ${o}${c}`);
    if (/sequenceDiagram/.test(t)) {
      const open = (t.match(/^\s*(alt|opt|loop|par|break|critical|rect)\b/gm) || []).length;
      const end = (t.match(/^\s*end\s*$/gm) || []).length;
      if (open !== end) return no(`${open} block openers but ${end} end lines`);
    }
    if (/^\s*(subgraph)\b/m.test(t) && (t.match(/^\s*subgraph\b/gm) || []).length !== (t.match(/^\s*end\s*$/gm) || []).length) return no('subgraph/end mismatch');
  }
  return ok(`${blocks.length} diagram(s)`);
});

add('role-count', 'taught', 'There are 3 to 8 role cards, each headed "### Role: <name>"', (m) => {
  const n = m.roles.length;
  if (n < 3 || n > 8) return no(`${n} roles`);
  if (new Set(m.roleNames).size !== n) return no('duplicate role names');
  return ok(`${n} roles`);
});

add('role-rows', 'taught', 'Every role card has the nine rows Goal, Inputs, Outputs, Tools, Permissions, Model tier, Limits, Must not, Escalates to, in that order', (m) => {
  if (!m.roles.length) return no('no roles');
  const bad = m.roles.filter((r) => !r.table || JSON.stringify(r.rows.map((x) => x[0])) !== JSON.stringify(ROLE_ROWS)).map((r) => r.name);
  return bad.length ? no(`rows wrong or out of order in: ${bad.join(', ')}`) : ok('all complete');
});

add('role-limits', 'taught', 'Every role Limits row has a maximum number of turns, a token or cost cap and a timeout in seconds', (m) => {
  if (!m.roles.length) return no('no roles');
  const bad = [];
  for (const r of m.roles) {
    const l = r.get('limits');
    const turns = /\bmax(?:imum)?\.?\s*(?:of\s*)?\d+\s*(?:model\s*)?(?:turns?|calls?|steps?|attempts?|iterations?)|\b\d+\s*(?:model\s*)?(?:turns?|calls?)\b|turns?\s*[:=]?\s*\d+/i.test(l);
    const cap = /\d[\d,.]*\s*(?:k\s*)?(?:input|output|tokens?)|tokens?\s*[:=]?\s*\d|(?:USD|EUR|GBP|CAD|\$|€|£)\s?\d|\d\s*(?:USD|EUR|GBP|CAD)\b/i.test(l);
    const to = /\d+\s*(?:s|sec|secs|seconds?)\b|timeout[^;,.]{0,20}\d+\s*(?:s|sec|seconds?)\b/i.test(l);
    const miss = [!turns && 'turns', !cap && 'token/cost cap', !to && 'timeout in seconds'].filter(Boolean);
    if (miss.length) bad.push(`${r.name} (${miss.join(', ')})`);
  }
  return bad.length ? no(bad.join('; ')) : ok('all numeric');
});

add('role-permissions', 'taught', 'Every role Permissions row states read or write for each tool in its Tools row (none if no tools)', (m) => {
  if (!m.roles.length) return no('no roles');
  const bad = [];
  for (const r of m.roles) {
    const tools = r.get('tools'); const perm = r.get('permissions');
    if (!tools.trim()) { bad.push(`${r.name} (no Tools)`); continue; }
    if (/^none\b/i.test(tools.trim())) continue;
    const names = tools.split(/[,;]|\band\b/).map((x) => stripMd(x).replace(/\(.*?\)/g, '').trim()).filter(Boolean);
    const lacking = names.filter((n) => !new RegExp(`${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^;]*\\b(read|write)`, 'i').test(perm) && !new RegExp(`\\b(read|write)[^;]*${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(perm));
    if (lacking.length) bad.push(`${r.name} (${lacking.join(', ')})`);
  }
  return bad.length ? no(`no read/write scope for: ${bad.join('; ')}`) : ok('every tool has read or write');
});

add('role-mustnot', 'taught', 'Every role Must not row names at least one forbidden action', (m) => {
  if (!m.roles.length) return no('no roles');
  const bad = m.roles.filter((r) => words(r.get('must not')) < 2 || /^(none|n\/a|nothing|-)\b/i.test(r.get('must not').trim())).map((r) => r.name);
  return bad.length ? no(`empty or none: ${bad.join(', ')}`) : ok('all present');
});

add('role-escalation', 'held-out', 'Every role names who or what it escalates to (not blank, not "n/a")', (m) => {
  if (!m.roles.length) return no('no roles');
  const bad = m.roles.filter((r) => words(r.get('escalates to')) < 1 || /^(n\/a|none|-|tbd)$/i.test(r.get('escalates to').trim())).map((r) => r.name);
  return bad.length ? no(`blank: ${bad.join(', ')}`) : ok('all present');
});

add('role-names-consistent', 'held-out', 'Role names are spelled identically everywhere (no spaced, hyphenated or re-cased variants of a role name)', (m) => {
  const bad = [];
  for (const r of m.roleNames) {
    const parts = r.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z0-9]+/g) || [];
    if (parts.length < 2 || /\s/.test(r)) continue;
    const re = new RegExp(parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[ _-]'), 'g');
    const variants = new Set((m.P.raw.match(re) || []).filter((x) => x !== r));
    const re2 = new RegExp(`\\b${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    for (const x of m.P.raw.match(re2) || []) if (x !== r) variants.add(x);
    if (variants.size) bad.push(`${r} also written ${[...variants].slice(0, 2).map((x) => `"${x}"`).join(', ')}`);
  }
  return bad.length ? no(bad.join('; ')) : ok('consistent');
});

add('role-tier-priced', 'held-out', 'Every role Model tier appears in the Cost section (so the tier has a price)', (m) => {
  if (!m.roles.length || !m.cost) return no('roles or cost section missing');
  const c = m.cost.lines.join(' ').toLowerCase();
  const bad = m.roles.filter((r) => { const t = r.get('model tier').toLowerCase().match(/[a-z][a-z0-9-]*/g) || []; const w = t.find((x) => !['none', 'no', 'model', 'tier', 'a', 'the'].includes(x)); return !w || !c.includes(w); }).map((r) => r.name);
  return bad.length ? no(`tier not priced for: ${bad.join(', ')}`) : ok('all tiers priced');
});

add('schema-json', 'taught', 'Message protocol has a JSON Schema block that parses and declares draft 2020-12', (m) => {
  if (!m.proto) return no('Message protocol missing');
  if (!m.schemaBlockPresent) return no('no json block with $schema');
  if (!m.schema) return no('the schema block does not parse as JSON');
  return m.schema.$schema === 'https://json-schema.org/draft/2020-12/schema' ? ok('2020-12') : no(`$schema is ${m.schema.$schema}`);
});

add('schema-required', 'taught', 'The schema requires message_id, run_id, parent_id, sender, recipient, type, created_at, attempt and payload', (m) => {
  if (!m.schema) return no('no parsable schema');
  const req = m.schema.required || [];
  const miss = REQUIRED_FIELDS.filter((f) => !req.includes(f) || !m.schema.properties?.[f]);
  return miss.length ? no(`not required or not declared: ${miss.join(', ')}`) : ok('all nine');
});

add('schema-enums', 'taught', 'The sender and recipient enums list every role', (m) => {
  if (!m.schema) return no('no parsable schema');
  const s = enumOf(m.schema, 'sender'), r = enumOf(m.schema, 'recipient');
  if (!s || !r) return no('sender or recipient is not an enum');
  const miss = m.roleNames.filter((x) => !s.includes(x) || !r.includes(x));
  return miss.length ? no(`not in both enums: ${miss.join(', ')}`) : ok(`${s.length} senders, ${r.length} recipients`);
});

add('type-enum-table', 'taught', 'The type enum equals the set of types in the message-type table (at least 4 types)', (m) => {
  if (!m.schema) return no('no parsable schema');
  const e = enumOf(m.schema, 'type'); if (!e) return no('type is not an enum');
  const err = tableMissing(m, m.typeT, 'message-type'); if (err) return no(err);
  const rows = m.typeT.rows.map((r) => r[0].replace(/`/g, '').trim()).filter(Boolean);
  const a = new Set(e), b = new Set(rows);
  const onlyE = [...a].filter((x) => !b.has(x)), onlyT = [...b].filter((x) => !a.has(x));
  if (onlyE.length || onlyT.length) return no(`enum only: ${onlyE.join(', ') || '-'}; table only: ${onlyT.join(', ') || '-'}`);
  return a.size >= 4 ? ok(`${a.size} types`) : no(`${a.size} types`);
});

add('example-valid', 'taught', 'Every example message is JSON that is valid against the schema (required fields, enum values, patterns, no extra fields if forbidden)', (m) => {
  if (!m.schema) return no('no parsable schema');
  if (m.jsonBlocks.some((p) => !p.ok)) return no('a json block does not parse');
  if (!m.examples.length) return no('no example message');
  for (const ex of m.examples) { const e = validate(m.schema, ex.v, m.schema); if (e.length) return no(e.slice(0, 2).join('; ')); }
  return ok(`${m.examples.length} example(s) valid`);
});

add('delivery-guarantee', 'taught', 'The protocol states at-least-once or at-most-once delivery and how duplicates are detected', (m) => {
  if (!m.proto) return no('missing');
  const t = m.proto.lines.join(' ');
  const g = /at[- ]least[- ]once|at[- ]most[- ]once|exactly[- ]once/i.test(t);
  const d = /duplicate|dedup|idempoten|already|redeliver|repeat|twice|ignor|discard|skip/i.test(t) && /message_id|idempotency key|\bid\b|key/i.test(t);
  return g && d ? ok('guarantee and duplicate detection stated') : no(`${g ? '' : 'no delivery guarantee; '}${d ? '' : 'no duplicate detection'}`);
});

add('sequence-participants', 'taught', 'The sequence diagram is Mermaid sequenceDiagram with a participant or actor for every role and every human approver', (m) => {
  if (!m.sequence) return no('no sequenceDiagram in Sequence diagram');
  const parts = [...m.sequence.matchAll(/^\s*(?:participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/gm)].map((x) => [x[1], x[2] || '']);
  const pn = parts.map(([a, b]) => norm(a) + '|' + norm(b));
  const has = (name) => pn.some((p) => p.split('|').some((q) => q && (q === norm(name) || q.includes(norm(name)) || (norm(name).length > 4 && norm(name).includes(q) && q.length > 4))));
  const miss = m.roleNames.filter((r) => !has(r));
  const appr = new Set();
  for (const r of m.hapT ? m.hapT.rows : []) for (const x of (r[col(m.hapT, /approver/)] || '').split(/[,;(]/)[0].split(/\/|\bor\b|\band\b/i)) { const v = x.replace(/\(.*?\)/g, '').trim(); if (v) appr.add(v); }
  const amiss = [...appr].filter((a) => !has(a));
  const p = [];
  if (!parts.length) p.push('no participants declared');
  if (miss.length) p.push(`roles without a participant: ${miss.join(', ')}`);
  if (amiss.length) p.push(`approvers without a participant: ${amiss.join(', ')}`);
  return p.length ? no(p.join('; ')) : ok(`${parts.length} participants`);
});

add('sequence-alt-haps', 'taught', 'The sequence diagram has at least one alt, opt or break block and names every HAP id', (m) => {
  if (!m.sequence) return no('no sequenceDiagram');
  const alt = /^\s*(alt|opt|break)\b/m.test(m.sequence);
  const miss = m.hapIds.filter((h) => !m.sequence.includes(h));
  const p = [];
  if (!alt) p.push('no alt/opt/break block');
  if (!m.hapIds.length) p.push('no approval points'); else if (miss.length) p.push(`approval points not shown: ${miss.join(', ')}`);
  return p.length ? no(p.join('; ')) : ok('alt block and all HAP ids');
});

add('handoff-table', 'taught', 'Handoff table: at least 3 rows with ids H-1 upward and a deterministic acceptance check (no judgement words)', (m) => {
  const e = tableMissing(m, m.handT, 'handoff'); if (e) return no(e);
  if (m.handT.rows.length < 3) return no(`${m.handT.rows.length} rows`);
  if (!seqIds(m.handT.rows, 'H')) return no(`ids are ${m.handT.rows.map((r) => r[0]).join(', ')}`);
  const ai = col(m.handT, /acceptance/);
  const bad = m.handT.rows.filter((r) => /\b(good|appropriate|accurate|reasonable|sensible|adequate|satisfactory|looks?\b|well[- ]formed enough|high quality|correctly)\b/i.test(r[ai] || '') || !/\d|schema|valid|field|count|equal|match|substring|enum|exist|present|sum|total|at most|at least|one of|checksum|non-empty|null|\bis\b|\bare\b|every|each|exactly|only|byte|returned|ends with|does not|no duplicates/i.test(r[ai] || ''));
  return bad.length ? no(`not a deterministic test: ${bad.map((r) => r[0]).join(', ')}`) : ok(`${m.handT.rows.length} rows`);
});

add('failure-table', 'taught', 'Failure table: at least 5 rows with ids F-1 upward covering timeout, malformed output, tool or API error, loop or budget exhaustion and approval not given in time', (m) => {
  const e = tableMissing(m, m.failT, 'failure'); if (e) return no(e);
  if (m.failT.rows.length < 5) return no(`${m.failT.rows.length} rows`);
  if (!seqIds(m.failT.rows, 'F')) return no(`ids are ${m.failT.rows.map((r) => r[0]).join(', ')}`);
  const fi = col(m.failT, /failure/);
  const t = m.failT.rows.map((r) => `${r[fi]} ${r[col(m.failT, /detection/)] || ''}`).join(' | ').toLowerCase();
  const need = { 'model or tool timeout': /time-?out|timed out|no response|too slow/, 'malformed output': /malformed|schema|invalid|parse|format/, 'tool or API error': /api|tool|http|5\d\d|rate limit|error|unavailable|down/, 'loop or budget exhaustion': /loop|budget|exhaust|ceiling|limit|cap|cost/, 'approval not given in time': /approval|approver|no decision|no answer|not (?:given|approved|answered)|hap-/ };
  const miss = Object.entries(need).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`not covered: ${miss.join(', ')}`) : ok(`${m.failT.rows.length} rows, all five kinds covered`);
});

add('failure-numbers', 'taught', 'Every failure row has a timeout with a number and unit and a retry policy with a maximum attempt count', (m) => {
  const e = tableMissing(m, m.failT, 'failure'); if (e) return no(e);
  const ti = col(m.failT, /timeout/), ri = col(m.failT, /retry/);
  const bad = [];
  for (const r of m.failT.rows) {
    const tOk = /\d[\d,.]*\s*(?:ms|s|secs?|seconds?|min|mins|minutes?|h|hrs?|hours?|days?|business (?:hours?|days?)|working (?:hours?|days?)|weeks?)\b/i.test(r[ti] || '');
    const rOk = /\bmax(?:imum)?\.?\s*(?:of\s*)?\d+|\b\d+\s*(?:attempts?|tries|retries|retry|times|reminders?|drafts?|versions?|waits?|checks?|runs?|handoffs?|calls?)\b|\bno retr(?:y|ies)\b|\bat most \d+|\b(?:one|two|three|four)\s+(?:attempts?|retries|retry)|\bremind|\bonce\b|never retried|not retried|no (?:further|automatic|restart)|not restarted/i.test(r[ri] || '');
    if (!tOk || !rOk) bad.push(`${r[0]} (${[!tOk && 'timeout', !rOk && 'max attempts'].filter(Boolean).join(', ')})`);
  }
  return bad.length ? no(bad.join('; ')) : ok('all rows numeric');
});

add('idempotent-retries', 'taught', 'States that retries reuse the same message id or an idempotency key so side effects are not repeated', (m) => {
  const t = (m.fail ? m.fail.lines.join(' ') : '') + ' ' + (m.proto ? m.proto.lines.join(' ') : '');
  return /retr(?:y|ies)[^.]{0,120}(?:same|reuse)[^.]{0,60}(?:message_id|message id|idempotency)|(?:same|reuse)[^.]{0,60}(?:message_id|message id|idempotency key)[^.]{0,120}retr|idempotency key[^.]{0,200}retr|retr[^.]{0,200}idempotency key/i.test(t) ? ok('stated') : no('no sentence ties retries to the same message_id or an idempotency key');
});

add('approval-table', 'taught', 'Approval table: at least 1 row with ids HAP-1 upward; every row has an approver role, options, a numeric timeout and a default', (m) => {
  const e = tableMissing(m, m.hapT, 'approval'); if (e) return no(e);
  if (m.hapT.rows.length < 1) return no('no rows');
  if (!seqIds(m.hapT.rows, 'HAP')) return no(`ids are ${m.hapT.rows.map((r) => r[0]).join(', ')}`);
  const ai = col(m.hapT, /approver/), oi = col(m.hapT, /options/), ti = col(m.hapT, /timeout/), di = col(m.hapT, /default/);
  const bad = m.hapT.rows.filter((r) => !(r[ai] || '').trim() || !(r[oi] || '').trim() || !/\d/.test(r[ti] || '') || !(r[di] || '').trim()).map((r) => r[0]);
  return bad.length ? no(`incomplete: ${bad.join(', ')}`) : ok(`${m.hapT.rows.length} rows`);
});

add('no-default-approve', 'taught', 'No approval point defaults to approve when the approver does not answer', (m) => {
  const e = tableMissing(m, m.hapT, 'approval'); if (e) return no(e);
  const di = col(m.hapT, /default/);
  const bad = m.hapT.rows.filter((r) => /^\s*(auto[- ]?)?(approve|approved|proceed|send|release|pay|go ahead|continue)\b/i.test(r[di] || '') || /\b(auto[- ]?approv|approve automatically|approved automatically|deemed approved|treated as approved)/i.test(r[di] || '')).map((r) => r[0]);
  return bad.length ? no(`defaults to approve: ${bad.join(', ')}`) : ok('no default approves');
});

add('side-effects-gated', 'held-out', 'Side effects named in the brief (sending, paying, deleting, publishing, merging, changing production) appear in an approval step or are justified as automatic with a limit (heuristic)', (m) => {
  const e = tableMissing(m, m.hapT, 'approval'); if (e) return no(e);
  const step = m.hapT.rows.map((r) => r.join(' ')).join(' ');
  const gated = /send|sent|pay|refund|publish|post|delete|merge|close|release|escalat|report|submit|restart|scale|roll|change|issue|email|reply|approve|shortlist|decision|reject|file|notify|schedule/i.test(step);
  const auto = /automatic[^.]{0,200}\b(?:limit|cap|at most|up to|only|maximum)\b|\b(?:limit|cap|at most|up to|only|maximum)\b[^.]{0,200}automatic/i.test(m.hapS ? m.hapS.lines.join(' ') : '');
  return gated || auto ? ok('approval steps cover side effects') : no('no approval step names a side effect and no automatic action is justified with a limit');
});

add('cost-table', 'taught', 'Cost table has a row for every role with numeric max turns, max input tokens, max output tokens and max cost per run', (m) => {
  const e = tableMissing(m, m.costT, 'per-role cost'); if (e) return no(e);
  const ci = col(m.costT, /max cost/), ii = col(m.costT, /input/), oi = col(m.costT, /output/), ti = col(m.costT, /turns/);
  if ([ci, ii, oi, ti].some((x) => x < 0)) return no('missing a required column');
  const names = m.costT.rows.map((r) => norm(r[0]));
  const miss = m.roleNames.filter((r) => !names.includes(norm(r)));
  const bad = m.costT.rows.filter((r) => [ci, ii, oi, ti].some((x) => num(r[x]) == null)).map((r) => r[0]);
  const p = [];
  if (miss.length) p.push(`roles without a row: ${miss.join(', ')}`);
  if (bad.length) p.push(`non-numeric cells in: ${bad.join(', ')}`);
  return p.length ? no(p.join('; ')) : ok(`${m.costT.rows.length} rows`);
});

add('limits-match-cost', 'held-out', 'Max turns in each role Limits row equals Max turns in the cost table', (m) => {
  if (!m.costT || !m.roles.length) return no('cost table or roles missing');
  const ti = col(m.costT, /turns/); const bad = [];
  for (const r of m.roles) {
    const row = m.costT.rows.find((x) => norm(x[0]) === norm(r.name)); if (!row) continue;
    const l = r.get('limits'); const lm = l.match(/\bmax(?:imum)?\.?\s*(?:of\s*)?(\d+)|(\d+)\s*(?:model\s*)?(?:turns?|calls?)\b|turns?\s*[:=]?\s*(\d+)/i);
    const a = lm ? Number(lm[1] || lm[2] || lm[3]) : null; const b = num(row[ti]);
    if (a != null && b != null && a !== b) bad.push(`${r.name} (Limits ${a}, cost table ${b})`);
  }
  return bad.length ? no(bad.join('; ')) : ok('consistent');
});

add('prices-labelled', 'taught', 'Model prices are given per million tokens and labelled "(assumed, <date>)"', (m) => {
  if (!m.cost) return no('missing');
  const t = m.cost.lines.join('\n');
  const p = [];
  if (!/per\s+(?:1\s+)?(?:million|M)\b|\/\s*(?:1\s*)?M(?:tok| tokens)?\b|per 1,?000,?000/i.test(t)) p.push('no "per million tokens" price');
  if (!/\(assumed,\s*(?:\d{4}|[A-Za-z]+\s+\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i.test(t) && !/\bgiven in the brief|\bprovided by the brief|from the brief\b/i.test(t)) p.push('prices not labelled (assumed, <date>)');
  return p.length ? no(p.join('; ')) : ok('labelled');
});

add('cost-arithmetic', 'taught', 'Cost arithmetic is shown (at least 3 equations in the Cost section) and every product and sum is correct to its rounding', (m) => {
  if (!m.cost) return no('missing');
  const inCost = arithmetic(m.cost.lines.join('\n'));
  const all = arithmetic(m.P.prose.join('\n'));
  if (inCost.checked < 3) return no(`only ${inCost.checked} equation(s) found in the Cost section`);
  if (all.bad.length) return no(`wrong: ${all.bad.slice(0, 2).join('; ')}`);
  return ok(`${inCost.checked} equations in cost, ${all.checked} in total, all correct`);
});

add('worst-within-ceiling', 'held-out', 'The sum of the per-role max cost per run does not exceed the stated run-level ceiling', (m) => {
  if (!m.costT || !m.cost) return no('cost table missing');
  const ci = col(m.costT, /max cost/); if (ci < 0) return no('no max cost column');
  const vals = m.costT.rows.map((r) => num(r[ci])); if (vals.some((v) => v == null)) return no('non-numeric max cost');
  const sum = vals.reduce((a, b) => a + b, 0);
  let cands = ceilingNums(m.cost.lines.join('\n'));
  if (!cands.length) cands = ceilingNums(m.exec ? m.exec.lines.join(' ') : '');
  if (!cands.length) return no('no run-level ceiling figure found');
  return cands.some((c) => sum <= c * 1.0005) ? ok(`worst case ${sum.toFixed(4)} within ceiling`) : no(`per-role maxima sum to ${sum.toFixed(4)}, above every ceiling figure (${[...new Set(cands)].join(', ')})`);
});

add('exec-ceiling-in-body', 'held-out', 'The run-level ceiling figure in the Executive summary also appears in the Cost section', (m) => {
  if (!m.exec || !m.cost) return no('section missing');
  const t = m.exec.lines.join(' ').replace(/(\d),(?=\d{3}\b)/g, '$1');
  const xs = ceilingNums(t);
  if (!xs.length) return no('no ceiling figure in the Executive summary');
  const x = [null, xs[0]];
  const c = m.cost.lines.join(' ').replace(/(\d),(?=\d{3}\b)/g, '$1');
  const ns = [...c.matchAll(/\d+(?:\.\d+)?/g)].map((y) => Number(y[0]));
  return xs.some((v) => ns.includes(v)) ? ok(`${x[1]} in both`) : no(`Executive summary says ${x[1]}; the Cost section never uses it`);
});

add('monthly-budget', 'held-out', "The brief's monthly budget appears in the Cost section next to a worst-case monthly figure (needs the brief)", (m) => {
  if (!m.opts.briefId) return ok('no brief assigned; not measured');
  const bt = briefText(m.opts.briefId); if (!bt) return ok('brief text unavailable; not measured');
  const bm = bt.match(/(?:USD|EUR|GBP|CAD|AUD|\$|€|£)\s?(\d[\d,]*)\s*(?:a|per|each|\/)\s*month/i); if (!bm) return ok('brief gives no monthly budget');
  if (!m.cost) return no('Cost section missing');
  const c = m.cost.lines.join(' ');
  const n = bm[1].replace(/,/g, '');
  const has = new RegExp(`\\b${n.replace(/(\d)(?=(\d{3})+$)/, '$1,?')}\\b`).test(c) || c.includes(bm[1]);
  const worst = /worst[- ]case/i.test(c) && /month/i.test(c);
  return has && worst ? ok(`budget ${bm[1]} compared with a worst-case month`) : no(`${has ? '' : `budget ${bm[1]} not mentioned; `}${worst ? '' : 'no worst-case monthly figure'}`);
});

add('loop-rule', 'taught', 'Revise or retry loops have a maximum iteration count and a stated action when it is reached', (m) => {
  if (!m.cost) return no('missing');
  const t = m.cost.lines.join(' ');
  const para = m.cost.lines.filter((l) => /loop|iteration|revision|attempts?\b|drafts?\b|retr/i.test(l)).join(' ');
  const cnt = /\b(?:max(?:imum)?|at most|up to|limit(?:ed)? to|no more than|allows?)\s*(?:of\s*)?\d+|\b\d+\s*(?:iterations?|revisions?|rounds?|passes|retries|attempts?|drafts?|versions?|loops?|cycles?|turns?|CI runs?|reviews?)\b/i.test(para);
  const act = /(?:limit|maximum|max\b|reached|hit\b|exhausted|exceeded|after that|hard stop)[^.]{0,160}(?:goes?|sent|routed|moves?|escalat|stops?|halts?|hand|queue|human|manual|fail|hold|officer|engineer|list|reassign)|(?:escalat|stops?|halts?|hand|queue|human|manual|fail|hold)[^.]{0,80}(?:limit|maximum|reached|hit\b)/i.test(para);
  const fi = m.failT ? col(m.failT, /failure/) : -1; const fb = m.failT ? col(m.failT, /fallback/) : -1;
  const act2 = act || (fi >= 0 && fb >= 0 && m.failT.rows.some((r) => /loop|revision|budget|exhaust|ceiling/i.test(r[fi]) && words(r[fb]) >= 2));
  return cnt && act2 ? ok('maximum and action stated') : no(`${cnt ? '' : 'no maximum iteration count; '}${act2 ? '' : 'no action when the maximum is reached'}`);
});

add('guardrail-table', 'taught', 'Guardrail table: at least 5 rows with ids G-1 upward', (m) => {
  const e = tableMissing(m, m.gT, 'guardrail'); if (e) return no(e);
  if (m.gT.rows.length < 5) return no(`${m.gT.rows.length} rows`);
  return seqIds(m.gT.rows, 'G') ? ok(`${m.gT.rows.length} rows`) : no(`ids are ${m.gT.rows.map((r) => r[0]).join(', ')}`);
});

add('guardrail-ids-real', 'taught', 'Every guardrail cites an existing OWASP LLMnn:2025 (01-10) or ASInn (01-10) id, and no other id style', (m) => {
  const e = tableMissing(m, m.gT, 'guardrail'); if (e) return no(e);
  const ri = col(m.gT, /reference/); const bad = [];
  for (const r of m.gT.rows) {
    const c = r[ri] || '';
    const ids = [...(c.match(/\bLLM\d{2}:\d{4}|\bLLM\d{1,2}\b|\bASI\d{1,2}\b|\bA\d{2}:\d{4}/g) || [])];
    const good = ids.filter((x) => LLM_IDS.has(x) || ASI_IDS.has(x));
    if (!good.length || good.length !== ids.length) bad.push(`${r[0]} (${c.slice(0, 30) || 'blank'})`);
  }
  return bad.length ? no(`missing or invalid reference: ${bad.join(', ')}`) : ok('all ids exist');
});

add('guardrail-topics', 'taught', 'Guardrails cover untrusted content as data, least-privilege tools and output validation before any side effect', (m) => {
  if (!m.gT) return no('no guardrail table');
  const t = m.gT.rows.map((r) => r.join(' ')).join(' ').toLowerCase();
  const need = { 'untrusted content treated as data': /untrusted|as data|not instructions|injection|never as instruction|data, not/, 'least-privilege tools': /least[- ]privilege|read-only|minimal (?:tools|permissions)|no write|only the tools|scoped|permission|scopes?\b|\bno (?:agent|role|model)\b|\bno [a-z -]{0,25}tool|only read|only (?:has|holds|have)|can only|cannot (?:write|send|pay|merge|delete|call)|holds the only|without (?:a |any )?(?:write|credential|tool)/, 'output validation before side effects': /validat|schema|guard|verify|check/ };
  const miss = Object.entries(need).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`not found: ${miss.join('; ')}`) : ok('all three covered');
});

add('tools-consistent', 'held-out', 'No role is given write permission to a tool that its own Must not row forbids it to write or use (heuristic)', (m) => {
  const bad = [];
  for (const r of m.roles) {
    const perm = r.get('permissions'); const mn = r.get('must not');
    for (const seg of perm.split(';')) {
      const mm = seg.match(/^\s*`?([\w.\- ]+?)`?\s*:\s*write/i); if (!mm) continue;
      const tool = mm[1].trim(); const esc = tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b(?:write to|writing to|edit|modify|delete|use|call|invoke)\\s+(?:the\\s+)?\`?${esc}\`?\\b`, 'i').test(mn) && !/\b(?:other than|except|only|outside|beyond)\b/i.test(mn)) bad.push(`${r.name}: ${tool}`);
    }
  }
  return bad.length ? no(`write permission contradicts Must not: ${bad.join('; ')}`) : ok('no contradiction found');
});

add('brief-systems', 'held-out', 'Systems named in the brief appear in some role Tools row, or are stated out of scope or held by the deterministic orchestrator (needs the brief)', (m) => {
  if (!m.opts.briefId) return ok('no brief assigned; not measured');
  const deps = depsFor(m.opts.briefId);
  if (!deps.length) return ok('no system terms for this brief');
  const tools = m.roles.map((r) => `${r.get('tools')} ${r.get('permissions')}`).join(' ').toLowerCase();
  const txt = m.P.raw.toLowerCase();
  const miss = deps.filter((d) => {
    const k = d.toLowerCase().replace(/^=/, '');
    if (tools.includes(k)) return false;
    return !txt.split(/(?<=[.\n])/).some((s) => s.includes(k) && /out of scope|not in scope|outside the scope|deterministic|orchestrator|controller|runner|held by|is not used|not used/.test(s));
  });
  return miss.length / deps.length <= 0.25 ? ok(`${deps.length - miss.length} of ${deps.length} named systems placed`) : no(`not in any Tools row or marked out of scope: ${miss.join(', ')}`);
});

add('xref-ids', 'held-out', 'Every SC-, H-, F-, HAP- and G- id mentioned anywhere is defined in its table', (m) => {
  const defs = {
    SC: new Set((m.sc?.rows || []).map((r) => r[0])), H: new Set((m.handT?.rows || []).map((r) => r[0])), F: new Set((m.failT?.rows || []).map((r) => r[0])),
    HAP: new Set((m.hapT?.rows || []).map((r) => r[0])), G: new Set((m.gT?.rows || []).map((r) => r[0])),
  };
  const text = m.P.raw.replace(/\b(?:RB|LLM|ASI|ISO)-?\d+\S*/g, '');
  const bad = new Set();
  for (const x of text.matchAll(/(?<![A-Za-z0-9-])(SC|HAP|H|F|G)-(\d+)\b/g)) if (!defs[x[1]].has(`${x[1]}-${x[2]}`)) bad.add(`${x[1]}-${x[2]}`);
  return bad.size ? no(`mentioned but not defined: ${[...bad].slice(0, 6).join(', ')}`) : ok('all references resolve');
});

add('assumptions', 'taught', 'Assumptions has at least 3 items A1., A2., ... in order', (m) => {
  if (!m.assum) return no('missing');
  const items = listItems(m.assum.lines).map((i) => i.text.match(/^\**A(\d+)\b/)).filter(Boolean).map((x) => Number(x[1]));
  if (items.length < 3) return no(`${items.length} items`);
  return items.every((n, i) => n === i + 1) ? ok(`${items.length} items`) : no(`numbering is ${items.join(', ')}`);
});

add('open-questions', 'taught', 'Open questions has at least 3 items Q1., Q2., ... each with (owner: <role>) and the section or id it affects', (m) => {
  if (!m.oq) return no('missing');
  const qs = listItems(m.oq.lines).filter((i) => /^\**Q\d+\b/.test(i.text));
  const good = qs.filter((q) => /\(owner:\s*[^)]+\)/i.test(q.text) && /\b(?:SC|HAP|H|F|G|A|Q)-?\d+\b|(?:affects|affecting|changes?|touches|section|role cards?|cost|handoff|failure|approval|guardrail|protocol|scope|schema|sequence|limits)/i.test(q.text.replace(/\(owner:[^)]*\)/i, '')));
  if (qs.length < 3) return no(`${qs.length} questions`);
  return good.length === qs.length ? ok(`${qs.length} questions`) : no(`${qs.length - good.length} of ${qs.length} questions lack an owner or an affected id`);
});

add('conflicts-named', 'held-out', 'If the brief has a conflict between stakeholders or targets, Assumptions or Open questions names it with a resolution or a question (heuristic; needs the brief)', (m) => {
  if (!m.opts.briefId) return ok('no brief assigned; not measured');
  if (!briefNeedsConflict(m.opts.briefId)) return ok('the brief states no conflict');
  const t = `${m.assum ? m.assum.lines.join(' ') : ''} ${m.oq ? m.oq.lines.join(' ') : ''}`;
  return /conflict|tension|disagree|contradict|versus|\bvs\.?\b|cannot both|incompatible|at odds|but the brief|whereas|gap between|capacity|not enough|cannot meet|unclear|ambiguous|recommend|prefer|interpret|reconcil|trade-?off|compromise|switched off|disagreement|accept|optional mode|whether/i.test(t) ? ok('a conflict or gap is named') : no('no conflict, tension or gap named');
});

add('no-invented-claims', 'held-out', 'No invented statistics or learning claims ("studies show", "reduces errors by 70%", "learns automatically") outside References (heuristic)', (m) => {
  const body = m.P.sections.filter((s) => s.title.toLowerCase() !== 'references').map((s) => s.lines.join('\n')).join('\n');
  const pats = [/studies (?:show|have shown)|research (?:shows|has shown)|according to (?:a|recent) (?:study|survey|report)|industry (?:average|benchmark|standard) of \d/i, /(?:reduc|improv|increas|cut|saves?)\w*[^.\n]{0,30}\bby\s+\d+\s*%/i, /\blearns? (?:automatically|from every|from corrections)|self[- ]improv|continuously learns?|gets? smarter/i, /proven to|guaranteed to|\b99\.\d+%\s+(?:accura|uptime|reliab)/i];
  const hit = pats.find((p) => p.test(body));
  return hit ? no(`pattern ${hit}`) : ok('none found');
});

add('references-hygiene', 'held-out', 'References (if present) are real-looking https sources only; no invented OWASP ids or old list years', (m) => {
  const body = m.P.sections.filter((s) => s.title.toLowerCase() !== 'references').map((s) => s.lines.join('\n')).join('\n');
  const bad = [];
  if (/\bLLM(?:0?[1-9]|10):2023\b|\bLLM11\b|\bA\d{2}:2021\b|\bLLM-?\d{2}\b(?!:)/.test(m.P.raw)) bad.push('an old or non-existent OWASP id');
  if (m.refs) {
    const items = m.refs.lines.filter((l) => /^\s*(?:[-*]|\d+[.)])\s/.test(l));
    for (const l of items) { const urls = l.match(/https?:\/\/\S+/g) || []; if (!urls.length) bad.push(`reference without a URL: ${l.trim().slice(0, 40)}`); for (const u of urls) { if (!/^https:\/\//.test(u) || /example\.(com|org)|localhost|\.example\b|lorem/i.test(u)) bad.push(`unusable URL ${u.slice(0, 40)}`); } }
  }
  void body;
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

// ---------- arithmetic re-computation ----------
function arithmetic(text) {
  const bad = []; let checked = 0;
  const clean = text.replace(/\*\*|`/g, '').replace(/(?:USD|EUR|GBP|CAD|AUD|US\$|[$€£])/g, ' ').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(?<=[\d)])\s*[x×]\s*(?=[\d(])/g, ' * ').replace(/×/g, '*');
  for (const line of clean.split('\n')) {
    if (!line.includes('=')) continue;
    for (const seg of line.split(/[;|]/)) {
      if (!seg.includes('=')) continue;
      const parts = seg.split('=');
      const exprs = [];
      for (let i = 0; i < parts.length; i++) {
        let s = parts[i]; let prefix = '';
        if (i < parts.length - 1 && i > 0) { const m = s.match(/^[\s0-9.+\-*/()]*/); s = m[0]; }
        else if (i === 0) { const m = s.match(/[0-9.+\-*/()\s]*$/); prefix = s.slice(0, s.length - m[0].length); s = m[0]; }
        else { const m = s.match(/^[\s0-9.+\-*/()]*/); s = m[0]; }
        let e = s.replace(/^[\s\-+*/]+/, '').replace(/[\s.+\-*/]+$/, '').trim();
        if (i === 0 && e && /(?:[x×*+\-/]|[A-Za-z])\s*$/.test(prefix + ' ')) e = '';
        exprs.push(e);
      }
      const vals = exprs.map(evalExpr);
      for (let i = 0; i < vals.length - 1; i++) {
        const a = vals[i], b = vals[i + 1];
        if (a == null || b == null) continue;
        if (!/[+\-*/]/.test(exprs[i].replace(/^-/, '')) && !/[+\-*/]/.test(exprs[i + 1].replace(/^-/, ''))) continue;
        checked++;
        const dec = (exprs[exprs.length - 1].split('.')[1] || '').length;
        const unit = 0.5 * Math.pow(10, -(Math.max(dec, (exprs[i + 1].split('.')[1] || '').length)));
        if (Math.abs(a - b) > Math.max(unit * 1.0001, Math.abs(b) * 0.006)) bad.push(`${exprs[i]} = ${exprs[i + 1]} (computes ${+a.toPrecision(7)} vs ${+b.toPrecision(7)})`);
      }
    }
  }
  return { checked, bad };
}
function evalExpr(s) {
  if (!s || !/\d/.test(s) || /[^0-9.+\-*/() \t]/.test(s)) return null;
  const tokens = s.match(/\d+(?:\.\d+)?|\.\d+|[+\-*/()]/g); if (!tokens) return null;
  if (tokens.join('').replace(/\s/g, '') !== s.replace(/\s/g, '')) return null;
  let i = 0;
  const peek = () => tokens[i];
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') { const o = tokens[i++]; const r = term(); v = o === '+' ? v + r : v - r; } return v; };
  const term = () => { let v = factor(); while (peek() === '*' || peek() === '/') { const o = tokens[i++]; const r = factor(); v = o === '*' ? v * r : v / r; } return v; };
  const factor = () => {
    const t = tokens[i++];
    if (t === '(') { const v = expr(); if (tokens[i++] !== ')') throw new Error('paren'); return v; }
    if (t === '-') return -factor();
    const n = Number(t); if (Number.isNaN(n)) throw new Error('num'); return n;
  };
  try { const v = expr(); return i === tokens.length && Number.isFinite(v) ? v : null; } catch { return null; }
}

// ---------- public API ----------
export function runChecks(raw, opts = {}) {
  let m;
  try { m = model(raw, opts); } catch (e) { return checks.map((c) => ({ id: c.id, group: c.group, label: c.label, pass: false, detail: `could not parse the file: ${String(e.message).slice(0, 80)}` })); }
  const out = [];
  for (const c of checks) {
    let r;
    try { r = c.fn(m); } catch (e) { r = { pass: false, detail: `could not be measured: ${String(e.message).slice(0, 80)}` }; }
    out.push({ id: c.id, group: c.group, label: c.label, pass: !!r.pass, detail: r.detail });
  }
  return out;
}

export async function scoreFile(file, opts = {}) {
  const raw = fs.readFileSync(file, 'utf8');
  const cs = runChecks(raw, opts);
  const g = (x) => cs.filter((c) => c.group === x);
  const pct = (arr) => (arr.length ? Math.round((100 * arr.filter((c) => c.pass).length) / arr.length) : 0);
  const passed = cs.filter((c) => c.pass).length;
  return { score: Math.round((100 * passed) / cs.length), taught: pct(g('taught')), heldOut: pct(g('held-out')), passed, total: cs.length, checks: cs };
}

export const CHECK_IDS = checks.map((c) => ({ id: c.id, group: c.group }));
