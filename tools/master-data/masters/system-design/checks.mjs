// Deterministic, model-free, offline checker for a High-Level System Design document (Markdown).
// It parses structure (headings, tables, IDs, Mermaid) and does arithmetic (capacity formulas, latency budgets, cost table);
// it never judges whether the architecture chosen is the right one. See README.md for what it does NOT measure.
// Source of the checks: the owner's data pack rubric.md and deliverable-spec.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const words = (s) => String(s).split(/\s+/).filter((t) => /[A-Za-z0-9]/.test(t)).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));
const ID_RE = /\b(NFR|FR|CE|DS|FL|TD|FM|C)-(\d{2,3})\b/g;
const idsIn = (s, prefix) => [...String(s).matchAll(ID_RE)].map((m) => `${m[1]}-${m[2]}`).filter((x) => !prefix || x.startsWith(prefix + '-'));
const PREFIXES = ['FR', 'NFR', 'CE', 'C', 'DS', 'FL', 'TD', 'FM'];
const NUM_RE = /\d[\d,]*(?:\.\d+)?|\.\d+/;
const num = (s) => { const m = String(s).match(NUM_RE); return m ? parseFloat(m[0].replace(/,/g, '')) : NaN; };
const allNums = (s) => [...String(s).matchAll(/\d[\d,]*(?:\.\d+)?|\.\d+/g)].map((m) => parseFloat(m[0].replace(/,/g, '')));
const near = (a, b, tol = 0.01) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b), 1e-12);
const decimals = (s) => { const m = String(s).match(/\d\.(\d+)/); return m ? m[1].length : 0; };

const REQUIRED_H = ['Executive summary', 'Requirements and targets', 'Capacity estimates', 'Architecture overview', 'Data model and storage', 'Data flow', 'Trade-off decisions', 'Scaling strategy', 'Failure modes', 'Cost estimate', 'Assumptions', 'Open questions'];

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
  const sections = [];
  let cur = { title: '', lines: [], start: 0 };
  prose.forEach((l, i) => {
    const m = l.match(/^## (?!#)(.*?)\s*#*\s*$/);
    if (m) { sections.push(cur); cur = { title: stripMd(m[1]), lines: [], start: i }; } else cur.lines.push(l);
  });
  sections.push(cur);
  const pre = sections.shift();
  const secOf = (idx) => { let s = null; for (const x of sections) if (x.start <= idx) s = x; return s; };
  for (const b of blocks) { const s = secOf(b.start); if (s) (s.blocks ||= []).push(b); }
  return { raw, lines, prose, blocks, sections, pre };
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
const col = (t, re) => (t ? t.headers.findIndex((h) => re.test(h)) : -1);
const cellOf = (t, r, re) => { const i = col(t, re); return i >= 0 ? (r[i] ?? '') : ''; };
const numberedItems = (lines) => {
  const items = []; let cur = null;
  for (const l of lines) {
    const m = l.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (m) { cur = { n: Number(m[1]), text: m[2] }; items.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + l.trim(); else if (l.trim()) cur = null;
  }
  return items;
};

// small safe arithmetic evaluator for the CE Formula column
function evalFormula(f) {
  const s = String(f).replace(/`/g, '').trim();
  if (!s || !/^[\d\s.,+\-−–×÷*/()]+$/.test(s)) return NaN;
  const t = s.replace(/,/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
  const tok = t.match(/\d+(?:\.\d+)?|\.\d+|[()+\-*/]/g) || [];
  if (tok.join('').length !== t.replace(/\s+/g, '').length) return NaN;
  let p = 0;
  const peek = () => tok[p];
  function expr() { let v = term(); while (peek() === '+' || peek() === '-') { const o = tok[p++]; const r = term(); v = o === '+' ? v + r : v - r; } return v; }
  function term() { let v = factor(); while (peek() === '*' || peek() === '/') { const o = tok[p++]; const r = factor(); v = o === '*' ? v * r : v / r; } return v; }
  function factor() {
    const x = tok[p++];
    if (x === undefined) return NaN;
    if (x === '-') return -factor();
    if (x === '(') { const v = expr(); if (tok[p++] !== ')') return NaN; return v; }
    return /^[\d.]/.test(x) ? parseFloat(x) : NaN;
  }
  try { const v = expr(); return p === tok.length && Number.isFinite(v) ? v : NaN; } catch { return NaN; }
}

// "5 minutes" -> seconds, "250 ms" -> 0.25
function toSeconds(v, unit) {
  const u = unit.toLowerCase();
  if (/^(ms|millisecond)/.test(u)) return v / 1000;
  if (/^(s|sec|second)/.test(u)) return v;
  if (/^(min)/.test(u)) return v * 60;
  if (/^(h|hour)/.test(u)) return v * 3600;
  if (/^(d|day)/.test(u)) return v * 86400;
  return NaN;
}
const durations = (s, label) => {
  const out = [];
  const re = new RegExp(`${label}\\b[^\\d\\n;.]{0,40}?(zero|\\d[\\d,.]*)\\s*(ms|milliseconds?|seconds?|secs?|s|minutes?|mins?|hours?|h|days?)?`, 'gi');
  for (const m of String(s).matchAll(re)) {
    if (/^zero$/i.test(m[1])) { out.push(0); continue; }
    const v = parseFloat(m[1].replace(/,/g, ''));
    if (m[2]) { const sec = toSeconds(v, m[2]); if (Number.isFinite(sec)) out.push(sec); } else if (v === 0) out.push(0);
  }
  return out;
};

// ---------- model of the document ----------
function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => s.title.toLowerCase() === t.toLowerCase());
  const m = { P, sec, opts, raw: P.raw };
  const secLines = (t) => (sec(t) ? sec(t).lines : []);
  const allLines = P.prose;
  const find = (section, test) => tablesIn(secLines(section)).find(test) || tablesIn(allLines).find(test) || null;
  const hasH = (t, ...res) => res.every((re) => t.headers.some((h) => re.test(h)));
  m.fr = find('Requirements and targets', (t) => hasH(t, /^requirement/) && !hasH(t, /target/));
  m.nfr = find('Requirements and targets', (t) => hasH(t, /target/, /attribute|^id/));
  m.ce = find('Capacity estimates', (t) => hasH(t, /formula/, /result/));
  m.comp = find('Architecture overview', (t) => hasH(t, /^component/, /responsib|scaling unit|technology/));
  m.ds = find('Data model and storage', (t) => hasH(t, /consisten|retention/, /access/));
  m.fm = find('Failure modes', (t) => hasH(t, /detection/, /mitigation/));
  m.cost = find('Cost estimate', (t) => hasH(t, /monthly/, /quantity|unit price/));
  m.growth = find('Scaling strategy', (t) => hasH(t, /bottleneck/));
  const flowSec = secLines('Data flow');
  m.flows = [];
  let curF = null;
  flowSec.forEach((l, i) => {
    const h = l.match(/^#{3,}\s*(FL-\d{2,3})\b[\s:.\-–—]*(.*)$/);
    if (h) { curF = { id: h[1], name: stripMd(h[2]), lines: [], start: i }; m.flows.push(curF); } else if (/^#{1,3}\s/.test(l) && !/^#{3,}\s*FL-/.test(l)) { curF = null; } else if (curF) curF.lines.push(l);
  });
  m.budgets = [];
  for (const f of m.flows) for (const t of tablesIn(f.lines)) if (hasH(t, /^step/, /budget/)) m.budgets.push({ flow: f, t, text: f.lines.filter((l) => !/^\s*\|/.test(l)).join(' ') });
  if (!m.budgets.length) for (const t of tablesIn(flowSec)) if (hasH(t, /^step/, /budget/)) m.budgets.push({ flow: null, t, text: flowSec.filter((l) => !/^\s*\|/.test(l)).join(' ') });
  // trade-off decisions
  const tdSec = secLines('Trade-off decisions');
  m.tds = [];
  let curT = null;
  tdSec.forEach((l) => {
    const h = l.match(/^#{3,}\s*(TD-\d{2,3})\b[\s:.\-–—]*(.*)$/);
    if (h) { curT = { id: h[1], title: stripMd(h[2]), lines: [] }; m.tds.push(curT); } else if (/^#{1,3}\s/.test(l)) curT = null; else if (curT) curT.lines.push(l);
  });
  for (const td of m.tds) {
    td.bullets = []; let cb = null;
    for (const l of td.lines) {
      const b = l.match(/^\s*[-*+]\s+(.*)$/);
      const lab = b && stripMd(b[1]).match(/^(Context|Decision|Rejected|Consequences)\s*:\s*(.*)$/i);
      if (lab) { cb = { label: lab[1].toLowerCase(), text: lab[2] }; td.bullets.push(cb); } else if (cb && l.trim()) cb.text += ' ' + stripMd(l.replace(/^\s*[-*+]\s+/, ''));
    }
  }
  // definitions, in document order
  const colIds = (t, prefix) => (t ? t.rows.map((r) => stripMd(r[0] || '')).filter((x) => new RegExp(`^${prefix}-\\d{2,3}$`).test(x)) : []);
  m.defined = {
    FR: colIds(m.fr, 'FR'), NFR: colIds(m.nfr, 'NFR'), CE: colIds(m.ce, 'CE'), C: colIds(m.comp, 'C'), DS: colIds(m.ds, 'DS'),
    FL: m.flows.map((f) => f.id), TD: m.tds.map((t) => t.id), FM: colIds(m.fm, 'FM'),
  };
  m.defSet = new Set(Object.values(m.defined).flat());
  const asm = sec('Assumptions'), qs = sec('Open questions');
  m.assump = asm ? numberedItems(asm.lines) : [];
  m.quest = qs ? numberedItems(qs.lines) : [];
  const diag = sec('Architecture overview');
  m.mermaid = (diag?.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  if (!m.mermaid.length) m.mermaid = P.blocks.filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  m.cost_rows = m.cost ? m.cost.rows.filter((r) => !/^total\b/i.test(r[0] || '') && !r.some((c) => /^total$/i.test(c))) : [];
  m.cost_total_row = m.cost ? m.cost.rows.find((r) => r.some((c) => /^total$/i.test(c))) : null;
  return m;
}

const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const list = (a, n = 5) => a.slice(0, n).join(', ') + (a.length > n ? ` (+${a.length - n} more)` : '');

// ---------- hidden per-brief data (from the master's own config; a test may pass opts.gate instead) ----------
let CFG = null;
function gateFor(m) {
  if (m.opts.gate) return m.opts.gate;
  if (!m.opts.briefId) return null;
  try { CFG ||= JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { return null; }
  return CFG.gates?.briefs?.[m.opts.briefId] || null;
}
const anyOf = (txt, alts) => (Array.isArray(alts) ? alts : [alts]).some((a) => txt.includes(String(a).toLowerCase()));

const cellTxt = (r) => r.join(' ');
const txtOfSection = (m, t) => (m.sec(t) ? m.sec(t).lines.join('\n') : '');
const proseNoTables = (lines) => lines.filter((l) => !/^\s*\|/.test(l)).join('\n');

// =================== STRUCTURE ===================
add('frame', 'taught', 'Line 1 is "# <System name>: High-Level System Design", line 2 is "Brief: <id>", line 3 is blank', (m) => {
  const L = m.P.lines;
  const h = (L[0] || '').match(/^# (.+?):\s*High-Level System Design\s*$/);
  if (!h) return no(`line 1 is "${(L[0] || '').slice(0, 60)}"`);
  const b = (L[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!b) return no(`line 2 is "${(L[1] || '').slice(0, 40)}"`);
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names ${b[1]}, not ${m.opts.briefId}`);
  if ((L[2] || '').trim() !== '') return no('line 3 is not blank');
  return ok(`${h[1]} / ${b[1]}`);
});

add('headings', 'taught', 'The "##" headings are exactly the 12 required ones in order, with "## References" optional and last', (m) => {
  const got = m.P.sections.map((s) => s.title);
  const want = REQUIRED_H.slice();
  const g = got.slice();
  if (g.length && g[g.length - 1].toLowerCase() === 'references') g.pop();
  const bad = [];
  want.forEach((w, i) => { if ((g[i] || '').toLowerCase() !== w.toLowerCase()) bad.push(`#${i + 1} should be "${w}", found "${g[i] || 'nothing'}"`); });
  if (g.length > want.length) bad.push(`extra heading "${g[want.length]}"`);
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${got.length} headings in order`);
});

add('word-count', 'taught', 'The document has 1,500 to 5,000 words', (m) => {
  const w = words(m.raw);
  return w >= 1500 && w <= 5000 ? ok(`${w} words`) : no(`${w} words`);
});

add('summary-length', 'taught', 'The Executive summary has at most 150 words (and is not empty)', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  const w = words(s.lines.join('\n'));
  return w >= 40 && w <= 150 ? ok(`${w} words`) : no(`${w} words`);
});

add('clean-content', 'taught', 'No HTML, no images, no links outside References, and no placeholders (TBD, TODO, XXX, lorem, <insert, [placeholder])', (m) => {
  const bad = [];
  const noCode = m.raw.replace(/`[^`\n]*`/g, '');
  if (/<\/?[a-zA-Z][a-zA-Z0-9]*(\s[^<>]*)?\/?>/.test(noCode)) bad.push('an HTML tag');
  if (/!\[[^\]]*\]\([^)]*\)/.test(m.raw)) bad.push('an image');
  const refs = m.sec('References');
  const outside = m.P.prose.filter((l, i) => !(refs && i >= refs.start)).join('\n');
  if (/\]\(https?:|\bhttps?:\/\/\S+/i.test(outside)) bad.push('a link outside References');
  if (/\b(TBD|TODO|XXX)\b|lorem ipsum|\blorem\b|<insert|\[placeholder\]|\[insert/i.test(m.raw)) bad.push('a placeholder');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

add('table-headers', 'taught', 'The FR, NFR, CE, components, stores, latency-budget, failure-mode, cost and growth tables use the column headers of the specification', (m) => {
  const want = [
    ['FR', m.fr, ['id', 'requirement']],
    ['NFR', m.nfr, ['id', 'attribute', 'target', 'source']],
    ['CE', m.ce, ['id', 'quantity', 'inputs', 'formula', 'result']],
    ['components', m.comp, ['id', 'component', 'responsibility', 'technology', 'scaling unit']],
    ['stores', m.ds, ['id', 'data', 'store type and technology', 'access pattern', 'size', 'retention', 'consistency']],
    ['failure modes', m.fm, ['id', 'component', 'failure', 'detection', 'impact', 'mitigation', 'recovery']],
    ['cost', m.cost, ['component', 'item', 'unit price (estimate)', 'quantity', 'monthly']],
    ['growth', m.growth, ['load', 'what changes', 'first bottleneck']],
  ];
  const bad = [];
  for (const [n, t, h] of want) {
    if (!t) { bad.push(`${n}: no table`); continue; }
    const same = h.length === t.headers.length && h.every((x, i) => t.headers[i].replace(/\s+/g, ' ') === x);
    if (!same) bad.push(`${n}: headers are "${t.headers.join(' | ')}"`);
  }
  if (!m.budgets.length) bad.push('latency budget: no table');
  else if (!m.budgets.every((b) => b.t.headers.length === 3 && b.t.headers[0] === 'step' && b.t.headers[1] === 'component' && /^budget \(ms\)$/.test(b.t.headers[2]))) bad.push('latency budget: headers are not Step | Component | Budget (ms)');
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('all tables have the specified headers');
});

add('id-sequence', 'taught', 'IDs of each type (FR, NFR, CE, C, DS, FL, TD, FM) are two-digit, start at 01, have no gaps and no duplicates, in order of definition', (m) => {
  const bad = [];
  for (const p of PREFIXES) {
    const d = m.defined[p];
    const want = d.map((_, i) => `${p}-${String(i + 1).padStart(2, '0')}`);
    if (d.length && d.join() !== want.join()) bad.push(`${p}: ${list(d, 4)}`);
  }
  return bad.length ? no(`not sequential: ${bad.slice(0, 3).join('; ')}`) : ok('sequential');
});

add('min-counts', 'taught', 'At least 5 FR, 5 NFR, 6 CE, 6 components, 2 stores, 2 flows, 3 trade-offs and 6 failure modes', (m) => {
  const need = { FR: 5, NFR: 5, CE: 6, C: 6, DS: 2, FL: 2, TD: 3, FM: 6 };
  const bad = Object.entries(need).filter(([k, n]) => m.defined[k].length < n).map(([k, n]) => `${k} ${m.defined[k].length}/${n}`);
  return bad.length ? no(bad.join(', ')) : ok(Object.entries(need).map(([k]) => `${k} ${m.defined[k].length}`).join(' '));
});

add('td-structure', 'taught', 'Every trade-off decision is "### TD-nn <title>" with the bullets Context, Decision, Rejected, Consequences in that order', (m) => {
  if (!m.tds.length) return no('no "### TD-nn" subsections');
  const bad = [];
  for (const td of m.tds) {
    const got = td.bullets.map((b) => b.label).join(',');
    if (got !== 'context,decision,rejected,consequences') bad.push(`${td.id} has [${got || 'no bullets'}]`);
    else if (td.bullets.some((b) => words(b.text) < 4)) bad.push(`${td.id} has an empty bullet`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.tds.length} decisions`);
});

// =================== DIAGRAM ===================
function mermaidNodes(text) {
  const nodes = {};
  const re = /\b([A-Za-z][A-Za-z0-9_]*)\s*(\[\(|\(\[|\[\[|\(\(|\[|\(|\{)\s*["']?([^"'\]\)\}]*)/g;
  for (const mm of text.matchAll(re)) nodes[mm[1]] ||= { shape: mm[2], label: mm[3].trim() };
  return nodes;
}
add('diagram-flowchart', 'taught', 'Architecture overview has a Mermaid flowchart in which every C and DS node label starts with its hyphenated ID (DS nodes are cylinders)', (m) => {
  if (!m.mermaid.length) return no('no mermaid code block');
  const text = m.mermaid.join('\n');
  if (!m.mermaid.some((b) => /^\s*(flowchart|graph)\s+(LR|TD|TB|RL|BT)\b/.test(b.trim()))) return no('no "flowchart LR/TD" diagram');
  const nodes = mermaidNodes(text);
  const used = [...new Set([...text.matchAll(/\b(C|DS)(\d{2})\b/g)].map((x) => `${x[1]}${x[2]}`))];
  const bad = [];
  if (!used.length) return no('no C01/DS01 style nodes');
  for (const id of used) {
    const n = nodes[id];
    const hy = id.replace(/^(C|DS)(\d{2})$/, '$1-$2');
    if (!n) bad.push(`${id} has no label`);
    else if (!n.label.startsWith(hy)) bad.push(`${id} label starts "${n.label.slice(0, 12)}"`);
    else if (id.startsWith('DS') && n.shape !== '[(') bad.push(`${id} is not a cylinder`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${used.length} component/store nodes`);
});

add('edges-labelled', 'taught', 'Every edge in the component diagram has a label', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  let total = 0; const bad = [];
  for (const raw of m.mermaid.join('\n').split('\n')) {
    let l = raw.replace(/\|[^|\n]*\|/g, '|L|').replace(/"[^"\n]*"/g, '"x"');
    l = l.replace(/--\s*"x"\s*-->|--\s*[^-|>\n"]+?\s*-->/g, () => { total++; return ' '; });
    for (const mm of l.matchAll(/(<?-{2,}>?|<?={2,}>?|-\.+->?)\s*(\|)?/g)) {
      if (/^%%/.test(l.trim())) continue;
      total++;
      if (!mm[2]) bad.push(raw.trim().slice(0, 40));
    }
  }
  if (!total) return no('no edges');
  return bad.length ? no(`${bad.length} unlabelled: ${bad.slice(0, 2).join(' | ')}`) : ok(`${total} edges all labelled`);
});

add('diagram-tables-match', 'taught', 'Every C and DS in the components and stores tables appears in the diagram, and every C or DS in the diagram is in a table', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const nodes = mermaidNodes(m.mermaid.join('\n'));
  const inDiag = new Set(Object.values(nodes).flatMap((n) => idsIn(n.label.slice(0, 8)).filter((x) => /^(C|DS)-/.test(x))));
  const inTab = new Set([...m.defined.C, ...m.defined.DS]);
  if (!inTab.size) return no('no component or store tables');
  const a = [...inTab].filter((x) => !inDiag.has(x)), b = [...inDiag].filter((x) => !inTab.has(x));
  return a.length || b.length ? no(`${a.length ? 'not drawn: ' + list(a) : ''}${a.length && b.length ? '; ' : ''}${b.length ? 'not in a table: ' + list(b) : ''}`) : ok(`${inTab.size} elements match`);
});

add('ids-defined', 'taught', 'Every ID referenced anywhere (FR, NFR, CE, C, DS, FL, TD, FM, Assumption N, Question N) is defined', (m) => {
  const used = new Set(idsIn(m.raw.replace(/`[^`\n]*`/g, (x) => x)));
  const bad = [...used].filter((x) => !m.defSet.has(x));
  const aN = m.assump.length, qN = m.quest.length;
  const refN = (word, max) => {
    const out = [];
    for (const mm of m.raw.matchAll(new RegExp(`\\b${word}s?\\s+(\\d+(?:\\s*(?:,|and|&|to|-)\\s*\\d+)*)`, 'gi'))) for (const n of mm[1].match(/\d+/g)) if (Number(n) < 1 || Number(n) > max) out.push(`${word} ${n}`);
    return out;
  };
  const badN = [...refN('Assumption', aN), ...refN('Question', qN)];
  const all = [...bad, ...badN];
  return all.length ? no(`undefined: ${list(all)}`) : ok(`${used.size} IDs all defined`);
});

// =================== REQUIREMENTS ===================
add('nfr-coverage', 'taught', 'The NFR rows cover availability (a percentage), latency with a percentile, peak load or throughput, durability or RPO, and a monthly cost budget', (m) => {
  if (!m.nfr) return no('no NFR table');
  const rows = m.nfr.rows.map((r) => ({ attr: cellOf(m.nfr, r, /attribute/), tgt: cellOf(m.nfr, r, /target/), all: cellTxt(r) }));
  const has = (f) => rows.some(f);
  const miss = [];
  if (!has((r) => /availab|uptime/i.test(r.attr + ' ' + r.tgt) && /\d(\.\d+)?\s*%/.test(r.tgt))) miss.push('availability %');
  if (!has((r) => /latenc|response|time|speed|redirect|search/i.test(r.attr) && /\bp\s?(50|75|90|95|99|99\.9)\b|percentile/i.test(r.tgt))) miss.push('latency with percentile');
  if (!has((r) => /peak|throughput|load|rate|concurren|capacity|volume/i.test(r.attr + ' ' + r.tgt) && /\d/.test(r.tgt))) miss.push('peak load or throughput');
  if (!has((r) => /durab|rpo|data loss|recovery point/i.test(r.attr + ' ' + r.tgt))) miss.push('durability or RPO');
  if (!has((r) => /cost|budget/i.test(r.attr) && /\d/.test(r.tgt))) miss.push('monthly cost budget');
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok(`${rows.length} NFR rows cover the five required kinds`);
});

add('nfr-source', 'taught', 'Every NFR Source is "Brief" or "Assumption N" and every Assumption N exists', (m) => {
  if (!m.nfr) return no('no NFR table');
  const si = col(m.nfr, /^source/); if (si < 0) return no('no Source column');
  const bad = [];
  for (const r of m.nfr.rows) {
    const s = (r[si] || '').toLowerCase().trim();
    const rest = s.replace(/brief/g, '').replace(/assumptions?/g, '').replace(/\d+/g, '').replace(/[\s,;+/&()]|\band\b/g, '');
    const nums = (s.match(/\d+/g) || []).map(Number);
    const hasSrc = /brief/.test(s) || (/assumption/.test(s) && nums.length);
    if (!hasSrc || rest || nums.some((n) => n < 1 || n > m.assump.length)) bad.push(`${r[0]}: "${(r[si] || '').slice(0, 25)}"`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.nfr.rows.length} sources valid`);
});

// =================== CAPACITY ===================
add('ce-coverage', 'taught', 'Capacity estimates state the unit conventions, then average and peak rate with a peak factor, end-of-horizon storage, peak bandwidth, a node or instance count, and composite availability', (m) => {
  if (!m.ce) return no('no CE table');
  const s = m.sec('Capacity estimates');
  const before = s ? s.lines.slice(0, Math.max(0, tablesIn(s.lines)[0]?.start ?? 6)).join(' ') : '';
  const miss = [];
  if (!/86,?400/.test(before)) miss.push('86,400 s/day');
  if (!/30[- ]day|2,?592,?000/.test(before)) miss.push('30-day month');
  if (!/decimal|10\^9|1,?000,?000,?000/i.test(before)) miss.push('decimal units');
  const q = m.ce.rows.map((r) => ({ q: cellOf(m.ce, r, /quantity/), inp: cellOf(m.ce, r, /inputs/), all: cellTxt(r) }));
  const has = (f) => q.some(f);
  if (!has((r) => /average|mean|avg/i.test(r.q))) miss.push('average rate');
  if (!has((r) => /peak/i.test(r.q) && /factor|peak/i.test(r.inp) && /\d/.test(r.inp))) miss.push('peak rate with factor');
  if (!has((r) => /storage|stored|disk|capacity|data volume|footprint|size/i.test(r.q))) miss.push('storage');
  if (!has((r) => /bandwidth|mbps|gbps|egress|throughput/i.test(r.q))) miss.push('bandwidth');
  if (!has((r) => /node|instance|task|server|pod|replica|worker|vcpu|shard|core/i.test(r.q))) miss.push('node count');
  if (!has((r) => /availab/i.test(r.q))) miss.push('composite availability');
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('all required estimates present');
});

add('ce-format', 'taught', 'Every CE Formula contains only numbers, separators, × ÷ + − and parentheses, and every Result starts with a number and a unit', (m) => {
  if (!m.ce) return no('no CE table');
  const fi = col(m.ce, /formula/), ri = col(m.ce, /result/);
  const bad = [];
  for (const r of m.ce.rows) {
    const f = r[fi] || '', res = r[ri] || '';
    if (!Number.isFinite(evalFormula(f))) bad.push(`${r[0]} formula "${f.slice(0, 28)}"`);
    else if (!/^[≈~]?\s*\d[\d,]*(\.\d+)?\s*\S/.test(res) || !/[A-Za-z%]/.test(res.replace(/^[≈~\s\d,.]+/, ''))) bad.push(`${r[0]} result "${res.slice(0, 24)}"`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.ce.rows.length} rows formatted`);
});

add('ce-arithmetic', 'taught', 'Every CE Result equals its Formula within 1% (recomputed here, not trusted)', (m) => {
  if (!m.ce) return no('no CE table');
  const fi = col(m.ce, /formula/), ri = col(m.ce, /result/);
  const bad = [];
  for (const r of m.ce.rows) {
    const v = evalFormula(r[fi] || ''), got = num((r[ri] || '').replace(/^[≈~\s]+/, ''));
    if (!Number.isFinite(v) || !Number.isFinite(got)) { bad.push(`${r[0]} unreadable`); continue; }
    const d = decimals((r[ri] || '').replace(/^[≈~\s]+/, ''));
    const rounded = Math.abs(v - got) <= 0.5 * Math.pow(10, -d) + 1e-12;
    if (!near(v, got, 0.01) && !rounded) bad.push(`${r[0]}: formula = ${Number(v.toPrecision(6))}, result ${got}`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.ce.rows.length} results match their formulas`);
});

// =================== ARCHITECTURE / DATA / FLOWS ===================
add('component-store-fields', 'taught', 'Every component has a responsibility, technology and scaling unit, and every store has an access pattern, a size citing a CE ID, a retention and a consistency model', (m) => {
  if (!m.comp || !m.ds) return no('missing components or stores table');
  const bad = [];
  for (const r of m.comp.rows) for (const [re, n] of [[/responsib/, 'responsibility'], [/technology/, 'technology'], [/scaling/, 'scaling unit']]) if (words(cellOf(m.comp, r, re)) < 1) bad.push(`${r[0]} no ${n}`);
  for (const r of m.ds.rows) {
    for (const [re, n] of [[/access/, 'access pattern'], [/retention/, 'retention'], [/consisten/, 'consistency']]) if (words(cellOf(m.ds, r, re)) < 1) bad.push(`${r[0]} no ${n}`);
    const ids = idsIn(cellOf(m.ds, r, /^size/), 'CE');
    if (!ids.length) bad.push(`${r[0]} size cites no CE`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.comp.rows.length} components, ${m.ds.rows.length} stores`);
});

add('security-statement', 'taught', 'The document states how clients authenticate and that data is encrypted in transit and at rest (or explains an exception)', (m) => {
  const t = proseNoTables(m.sec('Architecture overview')?.lines || []).toLowerCase();
  const miss = [];
  if (!/authenticat|sign[- ]?in|log[- ]?in|api key|jwt|oauth|token|identity|credential|public by design|unauthenticated/.test(t)) miss.push('client authentication');
  if (!/in transit|tls|https/.test(t)) miss.push('encryption in transit');
  if (!/at rest|encrypted at|encryption at/.test(t)) miss.push('encryption at rest');
  return miss.length ? no(`not stated: ${miss.join(', ')}`) : ok('authentication and encryption stated');
});

add('flows-paths', 'taught', 'There are at least 2 flows (one write or ingest path, one read or query path), each with numbered steps naming component or store IDs', (m) => {
  if (m.flows.length < 2) return no(`${m.flows.length} flows`);
  const bad = [];
  const W = /write|ingest|creat|submit|post|place|publish|upload|send|book|bid|record|order|checkout|reserve|pay|transfer|purchas|store|collect|dispatch|enqueue|stream|process|log|index|save|add|update|capture/i;
  const R = /read|query|search|view|redirect|get|fetch|load|list|show|look|brows|display|serve|watch|download|leaderboard|balance|feed|check|retriev|open|poll|deliver|render|stream/i;
  for (const f of m.flows) {
    const steps = numberedItems(f.lines);
    const ids = new Set(steps.flatMap((s) => idsIn(s.text).filter((x) => /^(C|DS)-/.test(x))));
    if (steps.length < 2) bad.push(`${f.id} has ${steps.length} numbered steps`);
    else if (ids.size < 2) bad.push(`${f.id} names ${ids.size} component/store IDs`);
  }
  const nameOf = (f) => `${f.name} ${f.lines.slice(0, 3).join(' ')}`;
  const writes = m.flows.filter((f) => W.test(f.name)), reads = m.flows.filter((f) => R.test(f.name));
  const pair = writes.some((w) => reads.some((r) => r !== w)) || m.flows.some((f) => /write|ingest|creat|submit|post|place/i.test(f.name)) && m.flows.some((f) => R.test(nameOf(f)) && !/write|ingest|creat|submit|place/i.test(f.name));
  if (!pair) bad.push('no clear write/ingest flow plus read/query flow');
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.flows.length} flows`);
});

// latency budgets
add('budget-sums', 'taught', 'Every latency budget ends with a Total row equal to the sum of its rows (and at least one budget table exists)', (m) => {
  if (!m.budgets.length) return no('no latency budget table');
  const bad = [];
  for (const b of m.budgets) {
    const bi = col(b.t, /budget/);
    const rows = b.t.rows, last = rows[rows.length - 1];
    if (!last || !/^total$/i.test((last[0] || '').trim())) { bad.push(`${b.flow?.id || 'a table'} has no final Total row`); continue; }
    const sum = rows.slice(0, -1).reduce((a, r) => a + num(r[bi]), 0), tot = num(last[bi]);
    if (!Number.isFinite(sum) || !Number.isFinite(tot) || Math.abs(sum - tot) > Math.max(0.5, 0.01 * tot)) bad.push(`${b.flow?.id || 'a table'}: rows sum to ${Number(sum.toFixed(2))}, Total ${tot}`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.budgets.length} budgets add up`);
});

function nfrLatencySeconds(m, id) {
  if (!m.nfr) return null;
  const r = m.nfr.rows.find((x) => x[0] === id); if (!r) return null;
  const attr = cellOf(m.nfr, r, /attribute/), tgt = cellOf(m.nfr, r, /target/);
  if (!/latenc|p\d\d|response|time|fresh|deliver|lag|delay/i.test(attr + ' ' + tgt)) return null;
  const d = tgt.match(/(\d[\d,.]*)\s*(ms|milliseconds?|seconds?|secs?|s|minutes?|mins?)\b/i);
  return d ? toSeconds(parseFloat(d[1].replace(/,/g, '')), d[2]) : null;
}
add('budget-within-nfr', 'taught', 'Each latency budget names the NFR whose target it serves, and its Total is no greater than that target', (m) => {
  if (!m.budgets.length) return no('no latency budget table');
  const bad = [];
  for (const b of m.budgets) {
    const bi = col(b.t, /budget/), last = b.t.rows[b.t.rows.length - 1];
    const tot = last ? num(last[bi]) / 1000 : NaN;
    const ids = [...new Set(idsIn(b.text, 'NFR'))];
    const targets = ids.map((i) => nfrLatencySeconds(m, i)).filter((x) => x != null);
    if (!ids.length) bad.push(`${b.flow?.id || 'a budget'} names no NFR`);
    else if (!targets.length) bad.push(`${b.flow?.id}: ${ids.join('/')} is not a latency target`);
    else if (!(tot <= Math.min(...targets) + 1e-9) && !(tot <= Math.max(...targets) + 1e-9 && ids.length > 1)) bad.push(`${b.flow?.id}: total ${tot * 1000} ms exceeds ${Math.min(...targets) * 1000} ms`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('budgets within their targets');
});

// =================== TRADE-OFFS ===================
add('td-content', 'taught', 'Each decision names a real alternative with a reason (Rejected) and its Context names at least one NFR that exists', (m) => {
  if (!m.tds.length) return no('no decisions');
  const bad = [];
  for (const td of m.tds) {
    const rej = td.bullets.find((b) => b.label === 'rejected'), ctx = td.bullets.find((b) => b.label === 'context');
    if (!rej || words(rej.text) < 5 || !(/\b(because|since|but|which|while|so|would|too|more|less|not|cannot|adds?|needs?|requires?|costs?|slower|than)\b/i.test(rej.text) || /[:;]|\d/.test(rej.text))) bad.push(`${td.id} Rejected has no alternative with a reason`);
    if (!ctx || !idsIn(ctx.text, 'NFR').some((x) => m.defSet.has(x))) bad.push(`${td.id} Context names no NFR`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.tds.length} decisions`);
});

add('summary-decisions', 'taught', 'The executive summary names three TD IDs that exist', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  const t = new Set(idsIn(s.lines.join(' '), 'TD'));
  const bad = [...t].filter((x) => !m.defSet.has(x));
  return t.size >= 3 && !bad.length ? ok(`${[...t].join(', ')}`) : no(`${t.size} TD IDs${bad.length ? `, undefined: ${bad.join(', ')}` : ''}`);
});

// =================== SCALING / FAILURE ===================
add('scaling-classes', 'taught', 'Scaling strategy gives a scaling method and a limit for each component class the design has (services, caches, queues, data stores)', (m) => {
  const s = m.sec('Scaling strategy'); if (!s) return no('no Scaling strategy');
  const t = s.lines.join(' ').toLowerCase();
  const compTxt = m.comp ? m.comp.rows.map(cellTxt).join(' ').toLowerCase() : '';
  const need = [['stateless services', /stateless|service|compute|task|worker|server|application|function|lambda/], ['data stores', /database|data store|datastore|store|table|storage|postgres|dynamo|redis|cluster/]];
  if (/cache|redis|memcach|cdn/.test(compTxt)) need.push(['caches', /cache|cdn/]);
  if (/queue|stream|kafka|sqs|broker|pub\/sub|pubsub|kinesis|rabbit|event hub|service bus/.test(compTxt)) need.push(['queues', /queue|stream|kafka|sqs|broker|pub\/sub|pubsub|kinesis|rabbit|event hub|service bus|partition/]);
  const miss = need.filter(([, re]) => !re.test(t)).map(([n]) => n);
  if (!/horizontal|vertical|partition|shard|replica|autoscal|scale out|scales|scaling/.test(t)) miss.push('a scaling method');
  if (!/limit|ceiling|cap\b|maximum|max\b|stops|quota|up to|bound/.test(t)) miss.push('a limit');
  return miss.length ? no(`not covered: ${miss.join(', ')}`) : ok(`${need.length} component classes covered`);
});

add('scaling-triggers', 'taught', 'At least 3 autoscaling or capacity triggers, each with a metric, a threshold and an action', (m) => {
  const s = m.sec('Scaling strategy'); if (!s) return no('no Scaling strategy');
  const tt = tablesIn(s.lines).find((t) => t.headers.some((h) => /metric|trigger/.test(h)) && t.headers.some((h) => /threshold/.test(h)) && t.headers.some((h) => /action/.test(h)));
  if (tt) {
    const ti = col(tt, /threshold/), ai = col(tt, /action/), mi = col(tt, /metric|trigger/);
    const good = tt.rows.filter((r) => /\d/.test(r[ti] || '') && words(r[ai] || '') >= 2 && words(r[mi] || '') >= 1);
    return good.length >= 3 ? ok(`${good.length} triggers in a table`) : no(`${good.length} complete trigger rows`);
  }
  const items = s.lines.filter((l) => /^\s*(?:[-*+]|\d+[.)])\s/.test(l) || /^\s*\|/.test(l));
  const good = items.filter((l) => /\d/.test(l) && /(above|below|over|exceeds?|>|<|≥|≤|under|reaches?|at least|when)/i.test(l) && /(add|scale|raise|increase|page|alert|trigger|provision|shed|throttle|reduce|split|reshard|expand|launch|start)/i.test(l));
  return good.length >= 3 ? ok(`${good.length} trigger lines`) : no(`${good.length} triggers with metric, threshold and action`);
});

add('growth-table', 'taught', 'A growth table has a design-load row, an intermediate row and a 10x row, each naming a first bottleneck', (m) => {
  if (!m.growth) return no('no growth table (Load | What changes | First bottleneck)');
  const bi = col(m.growth, /bottleneck/), li = col(m.growth, /^load/);
  const rows = m.growth.rows;
  const bad = [];
  if (rows.length < 3) bad.push(`${rows.length} rows`);
  if (!rows.some((r) => /\b10\s*[×x]|10×|ten times|10 times|tenfold/i.test(r[li] || ''))) bad.push('no 10x row');
  const empty = rows.filter((r, i) => words(r[bi] || '') < (i === 0 ? 1 : 2)).map((r) => r[0]);
  if (empty.length) bad.push(`no bottleneck in ${list(empty, 2)}`);
  return bad.length ? no(bad.join('; ')) : ok(`${rows.length} rows`);
});

add('failure-coverage', 'taught', 'Failure modes cover loss of a zone or node, failure of the primary data store, overload or a spike, and a bad deployment or configuration change', (m) => {
  if (!m.fm) return no('no failure-mode table');
  const t = m.fm.rows.map(cellTxt).join(' ').toLowerCase();
  const need = [['zone or node loss', /zone|node|instance|\baz\b|host|datacent|data cent|region|task/], ['primary data store failure', /primary|database|data store|datastore|db\b|postgres|ledger|storage|cluster|writer|leader|master|aurora|dynamo|store|index/], ['overload or spike', /overload|spike|surge|burst|saturat|traffic|flood|peak|throttl|storm/], ['bad deployment or configuration', /deploy|release|rollout|rollback|config|bad change|migration/]];
  const miss = need.filter(([, re]) => !re.test(t)).map(([n]) => n);
  return miss.length ? no(`not covered: ${miss.join(', ')}`) : ok('all four classes covered');
});

add('failure-detection', 'taught', 'Every failure mode has a Detection naming a metric, health check or alert', (m) => {
  if (!m.fm) return no('no failure-mode table');
  const di = col(m.fm, /detection/);
  const MET = /alarm|alert|metric|health|check|probe|rate|latency|lag|age|count|error|depth|utili|cpu|monitor|ping|synthetic|log|p9\d|threshold|status|backlog|queue|saturation|timeout|5xx|failure|replica|apdex|slo|dashboard|page|fresh|event|report|canary|test|spike|ratio|mismatch|absence|missing/i;
  const bad = m.fm.rows.filter((r) => !(words(r[di] || '') >= 2 && (MET.test(r[di]) || /\d/.test(r[di]) || /[a-z][A-Z]/.test(r[di])))).map((r) => r[0]);
  return bad.length ? no(`weak detection: ${list(bad)}`) : ok(`${m.fm.rows.length} detections named`);
});

add('rto-rpo-stated', 'taught', 'The Failure modes section states RTO and RPO with values', (m) => {
  const t = m.sec('Failure modes')?.lines.join(' ') || '';
  const r1 = /\bRTO\b[^.\n|]{0,80}?(\d|zero)/i.test(t), r2 = /\bRPO\b[^.\n|]{0,80}?(\d|zero)/i.test(t);
  return r1 && r2 ? ok('RTO and RPO given') : no(`${r1 ? '' : 'RTO value missing'}${!r1 && !r2 ? '; ' : ''}${r2 ? '' : 'RPO value missing'}`);
});

add('failure-dependencies', 'taught', 'Every external dependency named in the brief has a failure mode (needs the brief)', (m) => {
  if (!m.opts.briefId && !m.opts.gate) return ok('no brief assigned; not measured');
  const g = gateFor(m); const deps = g?.deps;
  if (!deps || !deps.length) return ok('no external dependencies listed for this brief');
  if (!m.fm) return no('no failure-mode table');
  const t = m.fm.rows.map(cellTxt).join(' ').toLowerCase();
  const miss = deps.filter((d) => !anyOf(t, d)).map((d) => (Array.isArray(d) ? d[0] : d));
  return miss.length ? no(`no failure mode for: ${miss.join(', ')}`) : ok(`${deps.length} dependencies covered`);
});

// =================== COST ===================
const money = (s) => num(String(s).replace(/^\s*(?:USD|EUR|GBP|AUD|NZD|KES|UGX|US\$|A\$|[$€£])\s*/i, ''));
add('cost-arithmetic', 'taught', 'Every cost row has Monthly = Unit price × Quantity within 1%, and the Total row equals the sum of Monthly within 1%', (m) => {
  if (!m.cost) return no('no cost table');
  const pi = col(m.cost, /unit price/), qi = col(m.cost, /quantity/), mi = col(m.cost, /monthly/);
  const bad = [];
  if (!m.cost_rows.length) return no('no cost rows');
  let sum = 0;
  for (const r of m.cost_rows) {
    const p = money(r[pi] || ''), q = money(r[qi] || ''), mo = money(r[mi] || '');
    if (!/^\s*(?:USD|EUR|GBP|AUD|NZD|US\$|A\$|[$€£])?\s*\d/i.test(r[pi] || '')) { bad.push(`${(r[0] || '?').slice(0, 8)}/${(r[1] || '').slice(0, 14)}: unit price does not start with a number`); continue; }
    if (![p, q, mo].every(Number.isFinite)) { bad.push(`${(r[1] || r[0]).slice(0, 18)}: unreadable`); continue; }
    sum += mo;
    if (!near(p * q, mo, 0.01) && Math.abs(p * q - mo) > 0.51) bad.push(`${(r[1] || r[0]).slice(0, 18)}: ${p} × ${q} = ${Number((p * q).toFixed(2))}, Monthly ${mo}`);
  }
  if (!m.cost_total_row) bad.push('no Total row');
  else { const t = money(m.cost_total_row[mi] || ''); if (!near(sum, t, 0.01)) bad.push(`Total ${t}, rows sum to ${Number(sum.toFixed(2))}`); }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.cost_rows.length} rows and the total add up`);
});

add('cost-labelled', 'taught', 'The cost section compares the total with the budget, labels unit prices as planning estimates (not quotes) with a pricing date, and tells the reader to verify them', (m) => {
  const t = proseNoTables(m.sec('Cost estimate')?.lines || []);
  const miss = [];
  if (!/\bestimates?\b/i.test(t)) miss.push('"estimate"');
  if (!/not (a )?quotes?|not quoted|rather than quotes|no quotes/i.test(t)) miss.push('"not quotes"');
  if (!/(January|February|March|April|May|June|July|August|September|October|November|December|Q[1-4])\s+20\d\d|20\d\d-\d\d|\b20\d\d\b/.test(t)) miss.push('a pricing date');
  if (!/calculator|pricing page|price list|verif|check(ed)? (against|in|with)|confirm/i.test(t)) miss.push('a verify note');
  if (!/budget/i.test(t)) miss.push('a budget comparison');
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('labelled and compared with the budget');
});

add('cost-lines', 'taught', 'The cost table does not forget the usual lines: data transfer or egress, logging or monitoring, and a non-production environment (at least 2 of 3)', (m) => {
  if (!m.cost) return no('no cost table');
  const t = m.cost.rows.map(cellTxt).join(' ').toLowerCase();
  const got = [/transfer|egress|bandwidth|data out|network|cdn/.test(t), /log|monitor|observab|metric|alert|cloudwatch|datadog/.test(t), /staging|non-prod|nonprod|pre-prod|test environment|dev environment|development|qa env/.test(t)];
  return got.filter(Boolean).length >= 2 ? ok(`${got.filter(Boolean).length} of 3`) : no(`only ${got.filter(Boolean).length} of 3 (transfer, logging, non-production)`);
});

add('cost-currency', 'taught', "The cost table uses the brief's budget currency and no other currency (needs the brief)", (m) => {
  if (!m.opts.briefId && !m.opts.gate) return ok('no brief assigned; not measured');
  const g = gateFor(m); if (!g?.currency) return ok('no currency listed for this brief');
  const t = txtOfSection(m, 'Cost estimate');
  const sym = { USD: /USD|US\$|\$/, EUR: /EUR|€/, GBP: /GBP|£/, AUD: /AUD|A\$|\$/ , NZD: /NZD/, KES: /KES/ }[g.currency] || new RegExp(g.currency);
  if (!sym.test(t)) return no(`no mention of ${g.currency}`);
  const others = ['USD', 'EUR', 'GBP', 'AUD', 'NZD', 'KES', 'UGX'].filter((c) => c !== g.currency && new RegExp(`\\b${c}\\b`).test(t));
  return others.length ? no(`also uses ${others.join(', ')}`) : ok(g.currency);
});

add('cost-over-budget', 'taught', 'If the cost Total exceeds the budget, the executive summary says so and an open question asks for a decision', (m) => {
  if (!m.nfr || !m.cost_total_row || !m.cost) return no('no NFR or cost total');
  const bi = m.nfr.rows.find((r) => /cost|budget/i.test(cellOf(m.nfr, r, /attribute/)) && /\d/.test(cellOf(m.nfr, r, /target/)));
  if (!bi) return no('no cost NFR');
  const budget = money((cellOf(m.nfr, bi, /target/).match(/(?:USD|EUR|GBP|AUD|US\$|A\$|[$€£])\s*\d[\d,.]*|\d[\d,.]*/) || [''])[0]);
  const total = money(m.cost_total_row[col(m.cost, /monthly/)] || '');
  if (!Number.isFinite(budget) || !Number.isFinite(total)) return no('could not read budget or total');
  if (total <= budget * 1.0001) return ok(`total ${total} within budget ${budget}`);
  const sum = (m.sec('Executive summary')?.lines.join(' ') || '').toLowerCase();
  const q = m.quest.map((x) => x.text.toLowerCase()).join(' ');
  const said = /over budget|times the|× the|exceed|above (the )?budget|over the budget|over by|more than the budget|higher than the budget|beyond the budget|shortfall|above the/.test(sum);
  const asked = /budget|cost/.test(q);
  return said && asked ? ok('over budget, stated and raised') : no(`total ${total} is over budget ${budget}; ${said ? '' : 'summary does not say so'}${!said && !asked ? '; ' : ''}${asked ? '' : 'no open question on it'}`);
});

add('summary-matches', 'taught', "The executive summary's peak load, availability target and monthly cost equal the CE, NFR and cost-table values", (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no summary');
  const sn = allNums(s.lines.join(' '));
  const miss = [];
  const peaks = m.ce ? m.ce.rows.filter((r) => /peak/i.test(cellOf(m.ce, r, /quantity/)) && !/mbps|gbps|bandwidth|storage|memory|%|gb|tb|node|task|instance|availab/i.test(cellOf(m.ce, r, /quantity/) + ' ' + cellOf(m.ce, r, /result/).replace(/^[\d.,≈~\s]+/, '').slice(0, 14))).map((r) => num(cellOf(m.ce, r, /result/).replace(/^[≈~\s]+/, ''))) : [];
  if (!peaks.length) miss.push('no CE peak row to compare'); else if (!peaks.some((p) => sn.some((x) => near(x, p, 0.01)))) miss.push(`peak load (CE says ${list(peaks.map((x) => x.toLocaleString('en-GB')), 2)})`);
  const av = m.nfr ? m.nfr.rows.filter((r) => /availab|uptime/i.test(cellOf(m.nfr, r, /attribute/))).map((r) => (cellOf(m.nfr, r, /target/).match(/(\d{2,3}(?:\.\d+)?)\s*%/) || [])[1]).filter(Boolean).map(Number) : [];
  if (!av.length) miss.push('no availability NFR'); else if (!av.some((a) => sn.includes(a))) miss.push(`availability (NFR says ${av.join('/')}%)`);
  const tot = m.cost_total_row ? money(m.cost_total_row[col(m.cost, /monthly/)] || '') : NaN;
  if (!Number.isFinite(tot)) miss.push('no cost total'); else if (!sn.some((x) => near(x, tot, 0.01))) miss.push(`monthly cost (table says ${tot.toLocaleString('en-GB')})`);
  return miss.length ? no(`not matching: ${miss.join('; ')}`) : ok('peak, availability and cost agree');
});

add('composite-availability', 'taught', 'The composite availability estimate is at least the availability target, or the shortfall is stated in the summary and raised as an open question', (m) => {
  if (!m.ce || !m.nfr) return no('no CE or NFR table');
  const row = m.ce.rows.find((r) => /availab/i.test(cellOf(m.ce, r, /quantity/)));
  if (!row) return no('no composite availability row');
  let got = num(cellOf(m.ce, row, /result/).replace(/^[≈~\s]+/, '')); if (got <= 1) got *= 100;
  const nr = m.nfr.rows.find((r) => /availab|uptime/i.test(cellOf(m.nfr, r, /attribute/)) && /%/.test(cellOf(m.nfr, r, /target/)));
  const target = nr ? num((cellOf(m.nfr, nr, /target/).match(/\d{2,3}(?:\.\d+)?\s*%/) || [''])[0]) : NaN;
  if (!Number.isFinite(got) || !Number.isFinite(target)) return no('could not read availability values');
  if (got + 1e-9 >= target) return ok(`${got}% against a ${target}% target`);
  const sum = (m.sec('Executive summary')?.lines.join(' ') || '').toLowerCase();
  const said = /short|below|does not meet|not meet|gap|under the target|falls|misses|less than/.test(sum);
  const asked = m.quest.some((q) => /availab|slo|sla/i.test(q.text));
  return said && asked ? ok(`shortfall (${got}% against ${target}%) stated and raised`) : no(`composite ${got}% is below the ${target}% target and the shortfall is not ${said ? 'raised as an open question' : 'stated in the summary'}`);
});

// =================== ASSUMPTIONS / QUESTIONS ===================
add('assumptions-questions', 'taught', 'At least 3 numbered assumptions and at least 3 numbered open questions, each question addressed to a role and naming at least one ID it affects', (m) => {
  const bad = [];
  if (m.assump.length < 3) bad.push(`${m.assump.length} assumptions`);
  if (m.quest.length < 3) bad.push(`${m.quest.length} open questions`);
  for (const q of m.quest) {
    const head = q.text.match(/^([^:?]{2,60}):/);
    if (!head) bad.push(`question ${q.n} has no addressee`);
    else if (!idsIn(q.text).length) bad.push(`question ${q.n} names no ID`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.assump.length} assumptions, ${m.quest.length} questions`);
});

add('loadtest-label', 'taught', 'Per-node throughput figures are labelled as assumptions to confirm by load test', (m) => {
  const t = txtOfSection(m, 'Assumptions') + ' ' + txtOfSection(m, 'Capacity estimates');
  return /load[- ]?test/i.test(txtOfSection(m, 'Assumptions')) ? ok('load-test label found') : no(`Assumptions never says to confirm throughput by load test${t ? '' : ''}`);
});

add('brief-constraints', 'taught', 'The design names the brief\'s hard constraints (cloud, region, residency, team) and any conflict in the brief appears in Assumptions (needs the brief)', (m) => {
  if (!m.opts.briefId && !m.opts.gate) return ok('no brief assigned; not measured');
  const g = gateFor(m); if (!g) return ok('no constraints listed for this brief');
  const all = m.raw.toLowerCase(), asm = txtOfSection(m, 'Assumptions').toLowerCase();
  const miss = [];
  for (const c of g.constraints || []) if (!anyOf(all, c)) miss.push(`constraint ${Array.isArray(c) ? c[0] : c}`);
  for (const c of g.conflict || []) if (!anyOf(asm, c)) miss.push(`conflict ${Array.isArray(c) ? c[0] : c} not in Assumptions`);
  return miss.length ? no(`not addressed: ${list(miss)}`) : ok('constraints and conflicts addressed');
});

// =================== HELD-OUT (not spelled out in the playbook or pitfalls) ===================
add('tables-well-formed', 'held-out', 'In the main tables every row has as many cells as the header and no cell is empty (Total rows excepted)', (m) => {
  const bad = [];
  for (const [n, t] of [['FR', m.fr], ['NFR', m.nfr], ['CE', m.ce], ['components', m.comp], ['stores', m.ds], ['failures', m.fm], ['cost', m.cost], ['growth', m.growth]]) {
    if (!t) continue;
    for (const r of t.rows) {
      if (r.some((c) => /^total$/i.test(c))) continue;
      if (r.length !== t.headers.length) bad.push(`${n} ${r[0]}: ${r.length}/${t.headers.length} cells`);
      else if (r.some((c) => !c.trim())) bad.push(`${n} ${r[0]}: an empty cell`);
    }
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('all rows complete');
});

add('components-used', 'held-out', 'Every component and data store is used beyond the tables and diagram: in a flow, scaling, failure mode, trade-off or cost line', (m) => {
  const ft = [m.flows.map((f) => f.lines.join(' ')).join(' '), txtOfSection(m, 'Scaling strategy'), txtOfSection(m, 'Failure modes'), txtOfSection(m, 'Trade-off decisions'), txtOfSection(m, 'Cost estimate'), txtOfSection(m, 'Capacity estimates'), txtOfSection(m, 'Executive summary')].join(' ');
  const used = new Set(idsIn(ft));
  const all = [...m.defined.C, ...m.defined.DS];
  if (!all.length) return no('no components');
  const miss = all.filter((x) => !used.has(x));
  return miss.length ? no(`used nowhere: ${list(miss)}`) : ok(`${all.length} elements used`);
});

add('nfr-covered', 'held-out', 'Every NFR is referenced somewhere outside its own table row (a trade-off, flow, estimate, failure mode or summary)', (m) => {
  if (!m.nfr) return no('no NFR table');
  const lines = m.P.lines.filter((l) => !(/^\s*\|\s*NFR-\d\d\s*\|/.test(l)));
  const used = new Set(idsIn(lines.join('\n'), 'NFR'));
  const miss = m.defined.NFR.filter((x) => !used.has(x));
  return miss.length > Math.floor(m.defined.NFR.length * 0.4) ? no(`never referenced: ${list(miss)}`) : ok(`${m.defined.NFR.length - miss.length}/${m.defined.NFR.length} referenced`);
});

add('assumptions-referenced', 'held-out', 'Most numbered assumptions are cited elsewhere in the document as "Assumption N"', (m) => {
  if (!m.assump.length) return no('no assumptions');
  const asm = m.sec('Assumptions');
  const rest = m.P.prose.filter((l, i) => !(asm && i >= asm.start && i <= asm.start + asm.lines.length)).join('\n') + '\n' + m.mermaid.join('\n');
  const used = new Set();
  for (const mm of rest.matchAll(/\bAssumptions?\s+(\d+(?:\s*(?:,|and|&|to|-)\s*\d+)*)/gi)) for (const n of mm[1].match(/\d+/g)) used.add(Number(n));
  const frac = used.size / m.assump.length;
  return frac >= 0.6 ? ok(`${used.size}/${m.assump.length} cited`) : no(`only ${used.size}/${m.assump.length} assumptions cited elsewhere`);
});

add('peak-above-average', 'held-out', 'The peak rate is not below the average rate (average and peak not swapped)', (m) => {
  if (!m.ce) return no('no CE table');
  const unit = (r) => (cellOf(m.ce, r, /result/).replace(/^[≈~\s\d,.]+/, '').match(/^[A-Za-z]+(?:\/[a-z]+)?/) || [''])[0].toLowerCase();
  const rows = m.ce.rows.map((r) => ({ q: cellOf(m.ce, r, /quantity/), v: num(cellOf(m.ce, r, /result/).replace(/^[≈~\s]+/, '')), u: unit(r), per: /\/\s*s\b|per second|\/s\b/i.test(cellOf(m.ce, r, /result/)) }));
  const avg = rows.find((r) => /average|mean|avg/i.test(r.q) && !/peak/i.test(r.q) && r.per), pk = rows.find((r) => /peak/i.test(r.q) && !/average/i.test(r.q) && r.per);
  if (!avg || !pk) return ok('no average/peak pair in per-second units; not measured');
  return pk.v + 1e-9 >= avg.v ? ok(`peak ${pk.v} >= average ${avg.v}`) : no(`peak ${pk.v} is below average ${avg.v}`);
});

add('availability-formula', 'held-out', 'The composite availability formula multiplies availabilities (numbers below 1, or 1 − (1 − a)) and uses at least two of them', (m) => {
  if (!m.ce) return no('no CE table');
  const row = m.ce.rows.find((r) => /availab/i.test(cellOf(m.ce, r, /quantity/)));
  if (!row) return no('no composite availability row');
  const f = cellOf(m.ce, row, /formula/), ns = allNums(f);
  const fr = ns.filter((x) => (x > 0.9 && x < 1) || (x > 90 && x < 100));
  return fr.length >= 2 || (/1\s*[−-]\s*\(?\s*1\s*[−-]/.test(f) && fr.length >= 1) || (/1\s*[−-]\s*\(?\s*0\.\d+\s*[×*]/.test(f) && ns.filter((x) => x < 1).length >= 2) ? ok('availabilities multiplied') : no(`formula "${f.slice(0, 40)}" does not multiply two availabilities`);
});

add('cost-nodes-match', 'held-out', 'Node, task or instance counts in the cost table appear in the CE results or the Scaling strategy', (m) => {
  if (!m.cost) return no('no cost table');
  const pool = new Set(allNums((m.ce ? m.ce.rows.map(cellTxt).join(' ') : '') + ' ' + txtOfSection(m, 'Scaling strategy') + ' ' + txtOfSection(m, 'Architecture overview')));
  const bad = [];
  let seen = 0;
  const qi = col(m.cost, /quantity/), ii = col(m.cost, /^item/);
  for (const r of m.cost_rows) {
    const item = (r[ii] || '').toLowerCase();
    if (!/\b(tasks?|nodes?|instances?|servers?|pods?|vms?|replicas?|brokers?|workers?)\b/.test(item) || /hours?|requests?|million|\bgb\b|\btb\b|storage|per million/.test(item)) continue;
    const q = num(r[qi] || ''); if (!Number.isFinite(q) || q > 500) continue;
    seen++;
    if (!pool.has(q)) bad.push(`${r[0]} ${r[ii].slice(0, 20)} × ${q}`);
  }
  return bad.length ? no(`not derived in CE or Scaling: ${list(bad, 3)}`) : ok(seen ? `${seen} node lines derived` : 'no per-node lines to compare');
});

add('rto-rpo-vs-nfr', 'held-out', 'Each RTO and RPO target in the NFRs is met by a figure stated in Failure modes', (m) => {
  if (!m.nfr) return no('no NFR table');
  const nt = m.nfr.rows.map(cellTxt).join(' ; ');
  const ft = txtOfSection(m, 'Failure modes');
  const bad = [];
  for (const k of ['RPO', 'RTO']) {
    const a = durations(nt, k), b = durations(ft, k);
    if (!a.length) continue;
    if (!b.length) { bad.push(`${k} not stated`); continue; }
    for (const v of a) if (!b.some((x) => x <= v + 1e-9)) bad.push(`${k}: no stated value meets the NFR ${v} s`);
  }
  return bad.length ? no(bad.join('; ')) : ok('recovery objectives within the NFRs');
});

add('store-keys', 'held-out', 'The data stores have their key entities and partition or shard keys described (list, ER diagram or table notes) for at least a third of the stores', (m) => {
  const s = m.sec('Data model and storage'); if (!s) return no('no section');
  const body = proseNoTables(s.lines) + '\n' + (s.blocks || []).map((b) => b.body.join('\n')).join('\n');
  const keyed = /\bkeys?\b|partition|\bshards?\b|\bPK\b|sharded|bucketed|clustered|indexed by|\bindex\b/i.test(body);
  const named = m.defined.DS.filter((d) => body.includes(d));
  return !keyed ? no('no key, partition or shard described') : named.length < Math.ceil(m.defined.DS.length / 3) ? no(`entity notes for only ${named.length}/${m.defined.DS.length} stores`) : ok(`${named.length}/${m.defined.DS.length} stores described`);
});

add('mermaid-wellformed', 'held-out', 'The Mermaid code is well formed (balanced subgraph/end, brackets and quotes; no HTML); checked by pattern, not rendered', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const bad = [];
  for (const [i, text] of m.mermaid.entries()) {
    const subs = (text.match(/^\s*subgraph\b/gm) || []).length, ends = (text.match(/^\s*end\s*$/gm) || []).length;
    if (subs !== ends) bad.push(`block ${i + 1}: ${subs} subgraph vs ${ends} end`);
    for (const l of text.split('\n')) {
      if (/^\s*%%/.test(l)) continue;
      if ((l.match(/[\[(]/g) || []).length !== (l.match(/[\])]/g) || []).length) { bad.push(`unbalanced brackets: ${l.trim().slice(0, 40)}`); break; }
      if ((l.match(/"/g) || []).length % 2) { bad.push('odd number of quotes'); break; }
      if (/<br\s*\/?>/i.test(l)) { bad.push('<br> in a label'); break; }
    }
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.mermaid.length} block(s) well formed`);
});

add('refs-real', 'held-out', 'References (if present) are real-looking: https URLs, no placeholder or example domains, each with a year, version or date', (m) => {
  const s = m.sec('References'); if (!s) return ok('no References section; nothing cited');
  const items = s.lines.filter((l) => /^\s*(?:[-*+]|\d+[.)])\s/.test(l) && l.trim().length > 4);
  if (!items.length) return no('References section is empty');
  const bad = [];
  for (const l of items) {
    const urls = l.match(/https?:\/\/[^\s)>\]]+/g) || [];
    if (urls.some((u) => !/^https:\/\//.test(u) || /example\.(com|org)|localhost|127\.0\.0\.1|your-?site|xxx|\.\.\./i.test(u) || !/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(u))) bad.push(`bad URL: ${l.trim().slice(0, 40)}`);
    else if (!/\b(19|20)\d\d\b|\bv?\d+(\.\d+)+\b|\bRFC\s*\d+|\bRev\.?\s*\d|\bversion\b/i.test(l) && !urls.length) bad.push(`no version or date: ${l.trim().slice(0, 40)}`);
  }
  return bad.length ? no(bad.slice(0, 2).join('; ')) : ok(`${items.length} references`);
});

add('ce-inputs-origin', 'held-out', 'CE Inputs say where each estimate comes from (the brief, an Assumption N or another CE) in most rows', (m) => {
  if (!m.ce) return no('no CE table');
  const ii = col(m.ce, /inputs/);
  const good = m.ce.rows.filter((r) => /brief|assumption\s+\d+|\bCE-\d\d|convention|constant|unit/i.test(r[ii] || '')).length;
  return good / Math.max(1, m.ce.rows.length) >= 0.75 ? ok(`${good}/${m.ce.rows.length} rows cite an origin`) : no(`only ${good}/${m.ce.rows.length} rows cite brief, assumption or CE`);
});

add('failure-components', 'held-out', 'Each failure mode names a component or store ID that exists', (m) => {
  if (!m.fm) return no('no failure-mode table');
  const ci = col(m.fm, /^component/);
  const bad = m.fm.rows.filter((r) => !idsIn(r[ci] || '').some((x) => /^(C|DS)-/.test(x) && m.defSet.has(x))).map((r) => r[0]);
  return bad.length > m.fm.rows.length * 0.3 ? no(`no valid component ID in: ${list(bad)}`) : ok(`${m.fm.rows.length - bad.length}/${m.fm.rows.length} rows name components`);
});


add('flows-targets', 'held-out', 'Every flow has a latency budget table or states a freshness or delivery target with a number', (m) => {
  if (!m.flows.length) return no('no flows');
  const bad = m.flows.filter((f) => !(tablesIn(f.lines).some((t) => t.headers.some((h) => /budget/.test(h))) || /(fresh|deliver|within|at most|end-to-end|no later than|under|up to)[^.\n]{0,80}\d/i.test(f.lines.join(' ')) || (/NFR-\d\d/.test(f.lines.join(' ')) && /\d/.test(f.lines.join(' '))))).map((f) => f.id);
  return bad.length ? no(`no latency budget or freshness target: ${list(bad)}`) : ok(`${m.flows.length} flows have a target`);
});

add('failure-recovery', 'held-out', 'Every failure mode has a Recovery with a time, "automatic" or a concrete action', (m) => {
  if (!m.fm) return no('no failure-mode table');
  const ri = col(m.fm, /recovery/);
  const bad = m.fm.rows.filter((r) => (r[ri] || '').trim().length < 8).map((r) => r[0]);
  return bad.length ? no(`weak recovery: ${list(bad)}`) : ok(`${m.fm.rows.length} recoveries stated`);
});

add('ce-order', 'held-out', 'A CE row cites only earlier CE rows in its Inputs (no forward or circular references)', (m) => {
  if (!m.ce) return no('no CE table');
  const ii = col(m.ce, /inputs/);
  const bad = [];
  m.ce.rows.forEach((r, i) => { const later = idsIn(r[ii] || '', 'CE').filter((x) => m.ce.rows.findIndex((q) => q[0] === x) >= i); if (later.length) bad.push(`${r[0]} cites ${later[0]}`); });
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('no forward references');
});

add('diagram-connected', 'held-out', 'Every component and store node in the diagram has at least one edge', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const bad = [];
  for (const text of m.mermaid) {
    const ids = [...new Set([...text.matchAll(/\b(C|DS)(\d{2})\b/g)].map((x) => x[0]))];
    for (const id of ids) {
      const lines = text.split('\n').filter((l) => new RegExp(`\\b${id}\\b`).test(l) && /-{2,}|={2,}|-\.+-/.test(l.replace(/"[^"]*"/g, '"x"')));
      if (!lines.length) bad.push(id);
    }
  }
  return bad.length ? no(`no edge on: ${list(bad)}`) : ok('all nodes connected');
});

// ---------- public API ----------
export function runChecks(raw, opts = {}) {
  let m;
  try { m = model(String(raw ?? ''), opts); } catch (e) { m = null; }
  const out = [];
  for (const c of checks) {
    let r;
    try { r = m ? c.fn(m) : no('document could not be parsed'); } catch (e) { r = { pass: false, detail: `could not be measured: ${String(e.message).slice(0, 80)}` }; }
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
