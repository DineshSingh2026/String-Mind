// Deterministic, model-free, offline checker for an end-to-end ML pipeline design document (Markdown).
// It parses structure (headings, tables, IDs, Mermaid), does arithmetic and cross-reference checks; it never judges whether the
// design is a good one. See README.md for what it does NOT measure. Source of the checks: the owner's data pack rubric.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const wc = (s) => String(s).split(/\s+/).filter(Boolean).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));
const PFX = 'RQ|DS|FT|EM|PG|MN|RT|DD';
const ID_RE = new RegExp(`\\b(${PFX})-(\\d{2,3})\\b`, 'g');
const idsIn = (s, prefix) => [...String(s).matchAll(ID_RE)].map((m) => `${m[1]}-${m[2]}`).filter((x) => !prefix || x.startsWith(prefix + '-'));
const uniq = (a) => [...new Set(a)];
const num = (s) => { const m = String(s).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/); return m ? Number(m[0]) : NaN; };
const lc = (s) => String(s).toLowerCase();

const REQUIRED_H = ['Executive summary', 'Context and requirements', 'Pipeline architecture', 'Data sources and lineage', 'Features', 'Training and evaluation', 'Model registry and promotion', 'Serving and latency budget', 'Monitoring and drift', 'Retraining', 'Cost', 'Security and governance', 'Design decisions', 'Assumptions', 'Open questions'];
const STAGES = ['Ingest', 'Validate', 'Feature', 'Train', 'Evaluate', 'Register', 'Deploy', 'Serve', 'Monitor', 'Retrain'];
const PERSONAL = ['Yes', 'No', 'Pseudonymised'];
const FTYPES = ['Numeric', 'Categorical', 'Boolean', 'Text', 'Embedding', 'Timestamp', 'Image'];
const AVAIL = ['Online and offline', 'Offline only', 'Request time'];
const GATE = ['Blocking', 'Warning'];
const REG_STAGES = ['Candidate', 'Staging', 'Shadow', 'Canary', 'Production', 'Archived'];
const PCT = ['p50', 'p95', 'p99'];
const KINDS = ['Data quality', 'Data drift', 'Prediction drift', 'Concept drift', 'Performance', 'Service'];
const TRIGGERS = ['Scheduled', 'Drift', 'Performance', 'Data volume', 'Manual'];
const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const eqi = (a, b) => lc(a).trim() === lc(b).trim();
const inList = (v, list) => list.some((x) => eqi(v, x));

function parse(rawIn) {
  const raw = String(rawIn ?? '').replace(/\r\n?/g, '\n');
  const lines = raw.split('\n');
  const prose = []; const blocks = []; let fence = null;
  lines.forEach((l, i) => {
    const m = l.match(/^\s*(```|~~~)\s*([\w-]*)/);
    if (m) {
      if (!fence) { fence = { lang: m[2].toLowerCase(), body: [], start: i }; } else { blocks.push(fence); fence = null; }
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
  sections.shift();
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
      out.push({ headers, rows }); i = j - 1;
    }
  }
  return out;
}
const col = (t, re) => t.headers.findIndex((h) => re.test(h));
const hdrIs = (t, arr) => t.headers.length === arr.length && arr.every((re, i) => re.test(t.headers[i]));
const findTable = (lines, arr) => tablesIn(lines).find((t) => hdrIs(t, arr));

const listItems = (lines) => {
  const items = []; let cur = null;
  for (const l of lines) {
    const m = l.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (m) { cur = { n: Number(m[1]), text: m[2] }; items.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + l.trim(); else if (l.trim()) cur = null;
  }
  return items;
};

const H = {
  req: [/^id$/, /^requirement$/, /^value$/, /^source$/],
  comp: [/^stage$/, /^component$/, /^tool$/, /^trigger$/, /^output$/],
  ds: [/^id$/, /^source$/, /^owner$/, /^format and store$/, /^volume$/, /^freshness$/, /^personal data$/],
  lin: [/^dataset$/, /^built from$/, /^transformation$/, /^version key$/, /^retention$/],
  ft: [/^id$/, /^feature$/, /^type$/, /^source$/, /^computation$/, /^availability$/, /^freshness$/],
  em: [/^id$/, /^metric$/, /^slice$/, /^baseline$/, /^threshold$/, /^gate$/],
  pg: [/^id$/, /^from$/, /^to$/, /^check$/, /^evidence$/, /^approver$/],
  lat: [/^stage$/, /^budget \((ms|minutes)\)$/, /^percentile$/, /^notes$/],
  mn: [/^id$/, /^signal$/, /^kind$/, /^method$/, /^window$/, /^threshold$/, /^action$/],
  rt: [/^id$/, /^trigger$/, /^condition$/, /^action$/, /^max frequency$/],
  cost: [/^item$/, /^basis$/, /^monthly cost \([a-z]{3}\)$/],
  role: [/^role$/, /^access$/, /^used by$/],
};

// ---------- model of the document ----------
let CFG;
function config() {
  if (CFG === undefined) { try { CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { CFG = null; } }
  return CFG;
}
function briefText(opts) {
  if (typeof opts.briefText === 'string') return opts.briefText;
  const b = config()?.briefs?.find((x) => x.id === opts.briefId);
  return b ? b.text : '';
}

function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => lc(s.title) === lc(t));
  const m = { P, sec, opts, raw: P.raw };
  const L = (t) => sec(t)?.lines || [];
  m.req = findTable(L('Context and requirements'), H.req);
  m.arch = sec('Pipeline architecture');
  m.comp = findTable(L('Pipeline architecture'), H.comp);
  m.ds = findTable(L('Data sources and lineage'), H.ds);
  m.lin = findTable(L('Data sources and lineage'), H.lin);
  m.ft = findTable(L('Features'), H.ft);
  m.em = findTable(L('Training and evaluation'), H.em);
  m.pg = findTable(L('Model registry and promotion'), H.pg);
  m.lat = findTable(L('Serving and latency budget'), H.lat);
  m.mn = findTable(L('Monitoring and drift'), H.mn);
  m.rt = findTable(L('Retraining'), H.rt);
  m.cost = findTable(L('Cost'), H.cost);
  m.role = findTable(L('Security and governance'), H.role);
  m.mermaid = (m.arch?.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  m.assume = listItems(L('Assumptions'));
  m.open = listItems(L('Open questions'));
  // design decisions
  const dd = []; let curD = null;
  for (const l of L('Design decisions')) {
    const h = l.match(/^###\s+(DD-\d{2,3})\b\s*(.*)$/);
    if (h) { curD = { id: h[1], title: h[2], bullets: [] }; dd.push(curD); continue; }
    if (/^#{1,6}\s/.test(l)) { curD = null; continue; }
    const b = l.match(/^\s*[-*]\s*(Context|Decision|Rejected|Consequences)\s*:\s*(.*)$/i);
    if (b && curD) { curD.bullets.push({ k: lc(b[1]), text: b[2] }); continue; }
    if (curD && curD.bullets.length && l.trim() && /^\s{2,}\S/.test(l)) curD.bullets[curD.bullets.length - 1].text += ' ' + l.trim();
  }
  m.dd = dd;
  const rows = (t, i) => (t ? t.rows.map((r) => r[i] || '') : []);
  m.defined = {
    RQ: rows(m.req, 0), DS: rows(m.ds, 0), FT: rows(m.ft, 0), EM: rows(m.em, 0), PG: rows(m.pg, 0), MN: rows(m.mn, 0), RT: rows(m.rt, 0), DD: dd.map((d) => d.id),
  };
  m.body = P.prose.join('\n');
  m.allText = m.body + '\n' + P.blocks.map((b) => b.body.join('\n')).join('\n');
  return m;
}

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const need = (m, key, what) => (m[key] ? null : no(`no ${what} table with the required column headers`));
const secText = (m, t) => (m.sec(t)?.lines || []).join('\n');

// ---- format ----
add('frame', 'taught', 'Line 1 is "# <Product>: ML Pipeline Design" and line 2 is "Brief: <brief id>"', (m) => {
  const l = m.P.lines.map((x) => x.trim()).filter((x) => x !== '');
  if (!/^# (.+): ML Pipeline Design$/.test(l[0] || '')) return no(`line 1 is "${(l[0] || '').slice(0, 80)}"`);
  const b = (l[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!b) return no(`line 2 is "${(l[1] || '').slice(0, 60)}"`);
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names brief ${b[1]}, the assigned brief is ${m.opts.briefId}`);
  return ok(`brief ${b[1]}`);
});

add('headings', 'taught', 'The ## headings are the 15 required sections in order (References optional, last), with no extra ## headings', (m) => {
  const got = m.P.sections.map((s) => lc(s.title));
  const body = got[got.length - 1] === 'references' ? got.slice(0, -1) : got;
  const exp = REQUIRED_H.map(lc);
  if (JSON.stringify(body) === JSON.stringify(exp)) return ok(`${body.length} sections in order`);
  const missing = exp.filter((h) => !got.includes(h));
  const extra = got.filter((h) => !exp.includes(h) && h !== 'references');
  return no(missing.length ? `missing: ${missing.join(', ')}` : extra.length ? `extra: ${extra.join(', ')}` : 'order differs from the spec');
});

add('exec-length', 'taught', 'The executive summary is at most 150 words', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no executive summary');
  const n = wc(s.lines.join(' '));
  return n > 0 && n <= 150 ? ok(`${n} words`) : no(`${n} words`);
});

add('exec-content', 'taught', 'The executive summary names the ML task, the serving mode, the latency target and budgeted Total, the primary metric with a threshold, and at least 3 DD IDs', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no executive summary');
  const t = s.lines.join(' '); const l = lc(t);
  const bad = [];
  if (uniq(idsIn(t, 'DD')).length < 3) bad.push('fewer than 3 DD IDs');
  if (!/classif|regress|ranking|rank |forecast|detect|recommend|predict|scor|extract|estimat|routing|triage|propensity|pricing|moderat|diagnos/.test(l)) bad.push('no ML task named');
  if (!/online|batch|streaming|on-device|on the device|offline/.test(l)) bad.push('no serving mode');
  if (!/total/.test(l) || !/\d/.test(l)) bad.push('no budgeted Total');
  if (!(/(>=|<=|≥|≤|at or (below|above)|at least|at most|no more than|no worse|above|below|under|over|within)\s*[\w.$£€]*\d/.test(l) || /\d\s*(%|percent)/.test(l)) || !/em-\d\d|metric|auc|wape|recall|precision|ndcg|mae|f1|rmse|error|accuracy|calibration|cost/.test(l)) bad.push('no primary metric with a threshold');
  return bad.length ? no(bad.join('; ')) : ok('present');
});

add('req-table', 'taught', 'Requirements table: exact headers, at least 6 rows, every Source is "Brief" or "Assumption N"', (m) => {
  const e = need(m, 'req', 'requirements'); if (e) return e;
  if (m.req.rows.length < 6) return no(`${m.req.rows.length} rows`);
  const bad = m.req.rows.filter((r) => !/^(brief|assumption\s+\d+)\b/i.test(r[3] || '') && !/\b(brief|assumption\s+\d+)\b/i.test(r[3] || ''));
  const empty = m.req.rows.filter((r) => !(r[2] || '').trim());
  return bad.length ? no(`bad Source: ${bad.slice(0, 3).map((r) => r[0]).join(', ')}`) : empty.length ? no(`empty Value: ${empty[0][0]}`) : ok(`${m.req.rows.length} requirements`);
});

add('req-coverage', 'taught', 'Requirements cover prediction volume or rate, the latency target or batch window, the monthly budget, label availability or delay, and a compliance need', (m) => {
  const e = need(m, 'req', 'requirements'); if (e) return e;
  const t = m.req.rows.map((r) => lc(`${r[1]} ${r[2]}`));
  const groups = {
    volume: /volume|rate|throughput|per (second|day|hour|month|week|year)|requests?|predictions?|forecasts?|traffic|peak|scor|studies|tickets|invoices|queries|events/,
    latency: /latenc|window|deadline|response|within|p9[59]|\bms\b|by \d\d:\d\d|time limit|turnaround/,
    budget: /budget|monthly cost|cloud spend/,
    label: /label|ground truth|outcome|feedback|delay|confirm|arriv/,
    compliance: /complian|regulat|gdpr|privacy|pci|hipaa|\blaw\b|legal|personal data|mdr|ai act|data protection|residency|consent|audit/,
  };
  const miss = Object.entries(groups).filter(([, re]) => !t.some((x) => re.test(x))).map(([k]) => k);
  return miss.length ? no(`not covered: ${miss.join(', ')}`) : ok('all five covered');
});

add('mermaid-flowchart', 'taught', 'Pipeline architecture has a Mermaid flowchart (LR or TD) covering sources, validation, features, training, evaluation, registry, deployment, serving and monitoring', (m) => {
  if (!m.mermaid.length) return no('no mermaid block in Pipeline architecture');
  const t = m.mermaid.join('\n');
  if (!/^\s*(flowchart|graph)\s+(LR|TD|TB|RL|BT)\b/m.test(t)) return no('first line is not "flowchart LR" or "flowchart TD"');
  const l = lc(t);
  const parts = { source: /source|ingest|extract|raw|ds-\d\d/, validate: /validat|expectation|schema|quality/, feature: /feature|feast|redis|online store|embedding/, train: /train/, evaluate: /evaluat|backtest|test/, registry: /registry|register/, deploy: /deploy|release|promot|rollout/, serve: /serv|scor|endpoint|inference|predict/, monitor: /monitor/ };
  const miss = Object.entries(parts).filter(([, re]) => !re.test(l)).map(([k]) => k);
  return miss.length ? no(`diagram lacks: ${miss.join(', ')}`) : ok('all stages drawn');
});

add('mermaid-retrain-edge', 'taught', 'The diagram has an edge from monitoring back to training labelled as retraining', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const text = m.mermaid.join('\n');
  const label = {};
  for (const x of text.matchAll(/\b([A-Za-z_]\w*)\s*(?:\(\[|\[\(|\[\[|\(\(|\[|\(|\{)\s*"?([^\]\)\}"]+)/g)) label[x[1]] ||= x[2];
  for (const l of text.split('\n')) {
    const a = l.match(/^\s*([A-Za-z_]\w*)[^\n]*?(?:-->|-\.->|==>|---)\s*(?:\|"?([^|]*)"?\|\s*)?([A-Za-z_]\w*)/) || null;
    const b = l.match(/^\s*([A-Za-z_]\w*)[^\n]*?--\s*"?([^->|"]+?)"?\s*-->\s*([A-Za-z_]\w*)/);
    for (const mm of [a, b]) {
      if (!mm) continue;
      const [, from, lab, to] = mm;
      if (!/retrain/i.test(lab || '')) continue;
      const f = lc(`${from} ${label[from] || ''}`), t = lc(`${to} ${label[to] || ''}`);
      if (/monitor|drift|alert|observ/.test(f) && /train/.test(t)) return ok(`${from} -> ${to}`);
    }
  }
  return no('no edge from a monitor node to a training node with a "retrain" label');
});

add('mermaid-ds', 'taught', 'Every DS ID appears in a node label of the diagram', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  if (!m.defined.DS.length) return no('no data sources defined');
  const t = m.mermaid.join('\n').split('\n').filter((l) => !/^\s*%%/.test(l)).join('\n');
  const miss = m.defined.DS.filter((d) => !t.includes(d));
  return miss.length ? no(`not drawn: ${miss.join(', ')}`) : ok(`${m.defined.DS.length} sources drawn`);
});

add('mermaid-wellformed', 'held-out', 'The Mermaid block is well formed: balanced brackets and quotes per line, subgraph/end pairs (heuristic: nothing is rendered)', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const text = m.mermaid.join('\n'); const bad = [];
  const subs = (text.match(/^\s*subgraph\b/gm) || []).length, ends = (text.match(/^\s*end\s*$/gm) || []).length;
  if (subs !== ends) bad.push(`${subs} subgraph vs ${ends} end`);
  for (const l of text.split('\n')) {
    const noq = l.replace(/"[^"]*"/g, '""');
    const o = (noq.match(/[\[({]/g) || []).length, c = (noq.match(/[\])}]/g) || []).length;
    if (o !== c) { bad.push(`unbalanced brackets: ${l.trim().slice(0, 40)}`); break; }
    if ((l.match(/"/g) || []).length % 2) { bad.push('odd number of quotes'); break; }
  }
  const edges = (text.match(/-->|-\.->|==>/g) || []).length;
  if (edges < 8) bad.push(`only ${edges} edges`);
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${edges} edges`);
});

add('components-table', 'taught', 'Component table: exact headers, at least 9 rows, Stage values allowed, each of the first 9 stages (Ingest to Monitor) present', (m) => {
  const e = need(m, 'comp', 'component'); if (e) return e;
  if (m.comp.rows.length < 9) return no(`${m.comp.rows.length} rows`);
  const bad = m.comp.rows.filter((r) => !inList(r[0], STAGES));
  if (bad.length) return no(`invalid Stage: "${bad[0][0]}"`);
  const miss = STAGES.slice(0, 9).filter((s) => !m.comp.rows.some((r) => eqi(r[0], s)));
  return miss.length ? no(`missing stages: ${miss.join(', ')}`) : ok(`${m.comp.rows.length} rows`);
});

add('components-fields', 'held-out', 'Every component row names a tool, a trigger (schedule, event or "On request") and an output', (m) => {
  const e = need(m, 'comp', 'component'); if (e) return e;
  const bad = m.comp.rows.filter((r) => [2, 3, 4].some((i) => (r[i] || '').replace(/[-—–]/g, '').trim().length < 3));
  return bad.length ? no(`empty Tool, Trigger or Output in row ${bad[0][0]}`) : ok('all filled');
});

add('sources-table', 'taught', 'Data sources: exact headers, at least 3 rows, Personal data is Yes, No or Pseudonymised', (m) => {
  const e = need(m, 'ds', 'data source'); if (e) return e;
  if (m.ds.rows.length < 3) return no(`${m.ds.rows.length} rows`);
  const bad = m.ds.rows.filter((r) => !inList(r[6], PERSONAL));
  return bad.length ? no(`invalid Personal data "${bad[0][6]}" in ${bad[0][0]}`) : ok(`${m.ds.rows.length} sources`);
});

add('sources-fields', 'held-out', 'Each source has an owner, a store, a volume and a freshness that are numbers with units', (m) => {
  const e = need(m, 'ds', 'data source'); if (e) return e;
  const unit = /[a-zA-Z%/]/;
  const bad = m.ds.rows.filter((r) => (r[2] || '').trim().length < 2 || (r[3] || '').trim().length < 2 || !/\d/.test(r[4] || '') || !unit.test((r[4] || '').replace(/[\d,.\s]/g, '')) || !/\d/.test(r[5] || '') || !/(second|minute|hour|day|week|month|year|min\b|\bs\b|\bh\b|ms)/i.test(r[5] || ''));
  return bad.length ? no(`${bad[0][0]}: volume "${bad[0][4]}" or freshness "${bad[0][5]}"`) : ok('all with units');
});

add('lineage-table', 'taught', 'Lineage table: exact headers, at least 4 rows, a version key and a retention on every row, ending at the training dataset and the model', (m) => {
  const e = need(m, 'lin', 'lineage'); if (e) return e;
  if (m.lin.rows.length < 4) return no(`${m.lin.rows.length} rows`);
  const bad = m.lin.rows.filter((r) => (r[3] || '').trim().length < 3 || /^(latest|none|n\/a|-)$/i.test((r[3] || '').trim()) || (r[4] || '').trim().length < 2);
  if (bad.length) return no(`version key or retention missing in "${bad[0][0]}"`);
  const last = m.lin.rows.slice(-3).map((r) => lc(r[0]));
  if (!last.some((x) => /train/.test(x))) return no('no training dataset row near the end');
  if (!/model/.test(last[last.length - 1] || '')) return no('the last lineage row is not the model');
  return ok(`${m.lin.rows.length} rows`);
});

add('lineage-references', 'held-out', 'Every Built from entry names a DS ID or a dataset defined in an earlier lineage row', (m) => {
  const e = need(m, 'lin', 'lineage'); if (e) return e;
  const norm = (s) => lc(s).replace(/[`*_]/g, '').trim();
  const known = [];
  const used = new Set();
  for (const r of m.lin.rows) {
    const from = r[1] || '';
    const ids = idsIn(from, 'DS'); ids.forEach((i) => used.add(i));
    const rest = from.replace(new RegExp(`\\bDS-\\d{2,3}\\b`, 'g'), '').split(/,|;|\band\b|\+/).map(norm).filter((x) => x.length > 1);
    const unknown = rest.filter((x) => !known.some((k) => k === x || k.includes(x) || x.includes(k)));
    if (!ids.length && !rest.length) return no(`"${r[0]}" is built from nothing`);
    if (unknown.length) return no(`"${r[0]}" is built from "${unknown[0]}", which is not an earlier dataset`);
    known.push(norm(r[0]));
  }
  if (!used.size) return no('the lineage names no DS ID');
  return ok('all references resolve');
});

add('features-table', 'taught', 'Features: exact headers, at least 8 rows, Type and Availability from the allowed lists, Source names defined DS IDs, Freshness has a unit or is "Request time"', (m) => {
  const e = need(m, 'ft', 'feature'); if (e) return e;
  if (m.ft.rows.length < 8) return no(`${m.ft.rows.length} rows`);
  for (const r of m.ft.rows) {
    if (!inList(r[2], FTYPES)) return no(`${r[0]}: Type "${r[2]}"`);
    if (!inList(r[5], AVAIL)) return no(`${r[0]}: Availability "${r[5]}"`);
    const ds = idsIn(r[3], 'DS');
    if (!ds.length || ds.some((d) => !m.defined.DS.includes(d))) return no(`${r[0]}: Source "${r[3]}" has no defined DS ID`);
    if (!(eqi(r[6], 'Request time') || (/\d/.test(r[6]) && /(second|minute|hour|day|week|month|ms|min\b)/i.test(r[6])))) return no(`${r[0]}: Freshness "${r[6]}"`);
  }
  return ok(`${m.ft.rows.length} features`);
});

add('features-computation', 'held-out', 'Every feature computation is a checkable rule of at least 3 words, and rolling or aggregate features state a time window', (m) => {
  const e = need(m, 'ft', 'feature'); if (e) return e;
  const bad = m.ft.rows.filter((r) => wc(r[4] || '') < 3);
  if (bad.length) return no(`${bad[0][0]}: computation too short`);
  const noWin = m.ft.rows.filter((r) => /\b(count|sum|mean|average|share|rolling|total|number of|max|min|ratio|median|percent|std)\b/i.test(r[4]) && !/\b(last|past|previous|prior|trailing|over|within|window|since|before|days?|hours?|minutes?|weeks?|months?|rolling|same|per|each|every|as of|at request|current|lifetime|history)\b|\d/i.test(r[4]));
  return noWin.length ? no(`${noWin[0][0]}: aggregate with no time window`) : ok('all checkable');
});

add('features-practice', 'taught', 'Features section describes point-in-time correct joins, training-serving skew prevention and at least one excluded candidate feature', (m) => {
  const t = lc(secText(m, 'Features')); const bad = [];
  if (!/point-in-time|as of the (prediction|event|scoring|request|label)|as-of|as of (its|the) (prediction|event)|point in time/.test(t)) bad.push('no point-in-time join');
  if (!/skew|parity/.test(t)) bad.push('no training-serving skew control');
  if (!/exclud|dropped|not used|removed|rejected/.test(t) || !/leak|fairness|proxy|available|availability|protected/.test(t)) bad.push('no excluded feature with a reason');
  return bad.length ? no(bad.join('; ')) : ok('all three present');
});

add('training-prose', 'taught', 'Training and evaluation names a baseline, a model family, a data split with its basis, a hyperparameter search budget and what is recorded for reproducibility', (m) => {
  const t = lc(secText(m, 'Training and evaluation')); const bad = [];
  if (!/baseline/.test(t)) bad.push('no baseline');
  if (!/lightgbm|xgboost|gradient|boost|logistic|regression|random forest|neural|network|transformer|cnn|resnet|efficientnet|mobilenet|bert|lstm|arima|prophet|catboost|model family|linear|tree|two-tower|embedding/.test(t)) bad.push('no model family');
  if (!/split/.test(t) || !/time|temporal|chronolog|date|window|group|patient|customer|entity|origin/.test(t)) bad.push('no split with a basis');
  if (!/hyperparameter|search|trials|optuna|sweep|tuning/.test(t) || !/\d/.test(t)) bad.push('no search budget');
  if (!/seed/.test(t) || !/commit/.test(t) || !/(image|digest|environment|container)/.test(t) || !/(data version|data asset|snapshot|content hash|hash|version key|dataset version|training_set|date range)/.test(t)) bad.push('reproducibility record incomplete (seeds, data version, commit, image)');
  return bad.length ? no(bad.join('; ')) : ok('all present');
});

const COMP = /^(>=|<=|>|<|≥|≤)\s*\S/;
add('metrics-table', 'taught', 'Metrics: exact headers, at least 6 rows, Gate is Blocking or Warning, every Threshold is a comparison with a number or a relative rule, every Baseline is a number or "Not measured"', (m) => {
  const e = need(m, 'em', 'metric'); if (e) return e;
  if (m.em.rows.length < 6) return no(`${m.em.rows.length} rows`);
  for (const r of m.em.rows) {
    if (!inList(r[5], GATE)) return no(`${r[0]}: Gate "${r[5]}"`);
    const th = (r[4] || '').trim();
    const good = (COMP.test(th) && /\d/.test(th)) || (/baseline|control|production|current|managers|no worse|no more|no better|within|× |x /i.test(th) && /\d/.test(th));
    if (!good) return no(`${r[0]}: Threshold "${th.slice(0, 40)}" is not a comparison with a number`);
    if (!(/\d/.test(r[3] || '') || /not measured/i.test(r[3] || ''))) return no(`${r[0]}: Baseline "${(r[3] || '').slice(0, 40)}"`);
    if (!(r[2] || '').trim()) return no(`${r[0]}: empty Slice`);
  }
  return ok(`${m.em.rows.length} metrics`);
});

add('metrics-coverage', 'taught', 'Metrics include a named slice that is not All, a calibration, fairness or business-cost metric, and an operational metric (latency, size or throughput)', (m) => {
  const e = need(m, 'em', 'metric'); if (e) return e;
  const bad = [];
  if (!m.em.rows.some((r) => !eqi(r[2], 'all') && (r[2] || '').trim())) bad.push('no named slice');
  if (!m.em.rows.some((r) => /calibrat|fair|parity|disparit|equal|cost|waste|saving|revenue|loss|business|bias|expected|regret|brier|reliab|false decline|sell-out|stock|review/i.test(r[1]))) bad.push('no calibration, fairness or cost metric');
  if (!m.em.rows.some((r) => /latenc|size|throughput|memory|runtime|duration|time|\bms\b|\bMB\b|\bmin\b|ram|build|speed|load/i.test(r[1]))) bad.push('no operational metric');
  return bad.length ? no(bad.join('; ')) : ok('present');
});

add('metric-claims', 'held-out', 'Metric claims avoid known errors: no accuracy as the lone primary metric, no plain MAPE as primary, no ROC-AUC sold as robust to imbalance (heuristic)', (m) => {
  const e = need(m, 'em', 'metric'); if (e) return e;
  const first = lc(m.em.rows[0]?.[1] || '');
  if (/\baccuracy\b/.test(first) && !/balanced|top-\d|top \d|per-class|class|routed|selective|abstain|coverage|at the|at a fixed|at fixed/.test(first)) return no('EM-01 is plain accuracy');
  if (/\bmape\b/.test(first) && !/wape|weighted|symmetric|smape|masked|excluding zero/.test(first)) return no('EM-01 is plain MAPE');
  const t = lc(m.body);
  if (/roc-auc[^.\n]{0,80}(is|are)\s+(robust|insensitive|unaffected|appropriate|ideal|well suited|the right metric)[^.\n]{0,60}imbalanc/.test(t) || /(robust|insensitive|unaffected)\s+to\s+(class\s+)?imbalance[^.\n]{0,40}roc-auc/.test(t)) return no('ROC-AUC described as robust to imbalance');
  return ok('no known error found');
});

add('registry-text', 'taught', 'Registry section names the registry, lists the stages it uses, and says what is stored with each version (artefact, data version, commit, environment, metrics, model card)', (m) => {
  const t = lc(secText(m, 'Model registry and promotion')); const bad = [];
  if (!/registry/.test(t)) bad.push('no registry named');
  const stages = REG_STAGES.filter((s) => t.includes(lc(s)));
  if (stages.length < 3) bad.push(`only ${stages.length} stage names`);
  const items = { artefact: /artefact|artifact|model file|weights/, 'data version': /data version|training data|dataset version|snapshot|hash|data/, commit: /commit/, environment: /environment|image|container/, metrics: /metric|evaluation/, 'model card': /model card/ };
  const miss = Object.entries(items).filter(([, re]) => !re.test(t)).map(([k]) => k);
  if (miss.length) bad.push(`not stored: ${miss.join(', ')}`);
  return bad.length ? no(bad.join('; ')) : ok(`${stages.length} stages named`);
});

add('gates-table', 'taught', 'Promotion gates: exact headers, at least 4 rows, From and To are registry stages, each with a check, evidence and an approver', (m) => {
  const e = need(m, 'pg', 'promotion gate'); if (e) return e;
  if (m.pg.rows.length < 4) return no(`${m.pg.rows.length} gates`);
  for (const r of m.pg.rows) {
    if (!inList(r[1], REG_STAGES) || !inList(r[2], REG_STAGES)) return no(`${r[0]}: From/To "${r[1]}" to "${r[2]}"`);
    if ((r[3] || '').trim().length < 4 || (r[4] || '').trim().length < 4 || (r[5] || '').trim().length < 3) return no(`${r[0]}: empty Check, Evidence or Approver`);
  }
  return ok(`${m.pg.rows.length} gates`);
});

add('gate-human', 'taught', 'At least one promotion gate needs a human approver (not "Automated")', (m) => {
  const e = need(m, 'pg', 'promotion gate'); if (e) return e;
  return m.pg.rows.some((r) => (r[5] || '').trim() && !/^automated$/i.test(r[5].trim())) ? ok('a human approver exists') : no('every gate is Automated');
});

add('blocking-gated', 'taught', 'Every Blocking metric (EM ID) appears in the Check column of at least one promotion gate', (m) => {
  const e = need(m, 'em', 'metric') || need(m, 'pg', 'promotion gate'); if (e) return e;
  const blocking = m.em.rows.filter((r) => eqi(r[5], 'Blocking')).map((r) => r[0]);
  if (!blocking.length) return no('no Blocking metric');
  const checked = new Set(m.pg.rows.flatMap((r) => idsIn(r[3], 'EM')));
  // a range such as "EM-01 to EM-04" is expanded
  for (const r of m.pg.rows) for (const x of (r[3] || '').matchAll(/EM-(\d{2})\s*(?:to|–|-|through)\s*EM-(\d{2})/g)) for (let i = Number(x[1]); i <= Number(x[2]); i++) checked.add(`EM-${String(i).padStart(2, '0')}`);
  const miss = blocking.filter((b) => !checked.has(b));
  return miss.length ? no(`not in any gate: ${miss.join(', ')}`) : ok(`${blocking.length} Blocking metrics gated`);
});

add('rollout-rollback', 'taught', 'The rollout method, an automatic rollback condition and how long the previous Production version stays ready are stated', (m) => {
  const t = lc(secText(m, 'Model registry and promotion')); const bad = [];
  if (!/canary|shadow|blue-green|blue green|staged rollout|phased/.test(t) || !/rollout|roll out|traffic|percent|%/.test(t)) bad.push('no rollout method');
  if (!/rollback|roll back|re-pin|revert/.test(t)) bad.push('no rollback condition');
  if (!/(previous|prior|old|last|former|earlier|superseded)[^.\n]{0,90}\d+\s*(days?|hours?|weeks?|months?|minutes?)/.test(t) && !/\d+\s*(days?|hours?|weeks?|months?)[^.\n]{0,80}(previous|prior|former|earlier)/.test(t)) bad.push('no retention period for the previous Production version');
  return bad.length ? no(bad.join('; ')) : ok('present');
});

add('serving-text', 'taught', 'Serving section states the mode; online paths give peak rate, replicas with arithmetic, autoscaling bounds and a fallback; batch paths give the window and schedule and a fallback', (m) => {
  const t = lc(secText(m, 'Serving and latency budget')); const bad = [];
  const mode = /\b(online|batch|streaming)\b/.test(t);
  if (!mode) return no('serving mode not stated');
  if (!/fallback|falls back|fall back|default to|instead/.test(t)) bad.push('no fallback');
  const online = /serving mode is (online|streaming)|mode is online|online,|online and|online path|online serving|online \(/.test(t) && !/serving mode is batch\b/.test(t);
  if (online) {
    if (!/peak/.test(t)) bad.push('no peak rate');
    if (!/replica|instance|node|pod|each phone/.test(t) || !(/÷|\//.test(t) || /divided/.test(t))) bad.push('no replica arithmetic');
    if (!/autoscal|scale|bounds/.test(t)) bad.push('no autoscaling bounds');
  } else if (!/window|schedule|\d\d:\d\d|nightly|daily|weekly|hourly|every/.test(t)) bad.push('no batch window or schedule');
  return bad.length ? no(bad.join('; ')) : ok(online ? 'online path complete' : 'batch path complete');
});

function parseTotal(t) {
  if (!t) return null;
  const idx = t.rows.findIndex((r) => /^total\b/i.test(r[0] || ''));
  return idx;
}
add('latency-table', 'taught', 'Latency budget: exact headers, at least 4 stage rows plus a Total row, Percentile is p50, p95 or p99 (or Max for batch)', (m) => {
  const e = need(m, 'lat', 'latency budget'); if (e) return e;
  const idx = parseTotal(m.lat);
  if (idx < 0) return no('no Total row');
  if (idx < 4) return no(`${idx} stage rows`);
  const batch = /minutes/.test(m.lat.headers[1]);
  for (const r of m.lat.rows) {
    const p = (r[2] || '').trim();
    if (!(PCT.includes(lc(p)) || (batch && /^max$/i.test(p)))) return no(`Percentile "${p}" in "${r[0]}"`);
    if (!/\d/.test(r[1] || '')) return no(`no budget number in "${r[0]}"`);
  }
  return ok(`${idx} stage rows`);
});

add('latency-sum', 'taught', "The latency Total equals the sum of the stage rows exactly", (m) => {
  const e = need(m, 'lat', 'latency budget'); if (e) return e;
  const idx = parseTotal(m.lat); if (idx < 0) return no('no Total row');
  const sum = m.lat.rows.slice(0, idx).reduce((a, r) => a + num(r[1]), 0);
  const tot = num(m.lat.rows[idx][1]);
  return Math.abs(sum - tot) < 0.0051 ? ok(`${tot} = sum`) : no(`rows sum to ${Math.round(sum * 100) / 100} but Total is ${tot}`);
});

const toBase = (v, unit, base) => {
  const u = lc(unit); let ms;
  if (/^ms|millisecond/.test(u)) ms = v; else if (/^s\b|^sec/.test(u)) ms = v * 1000; else if (/^min/.test(u)) ms = v * 60000; else if (/^h/.test(u)) ms = v * 3600000; else return NaN;
  return base === 'minutes' ? ms / 60000 : ms;
};
add('latency-target', 'taught', 'The latency Total is at or below the latency target (or batch window) in the requirements', (m) => {
  const e = need(m, 'lat', 'latency budget') || need(m, 'req', 'requirements'); if (e) return e;
  const idx = parseTotal(m.lat); if (idx < 0) return no('no Total row');
  const base = /minutes/.test(m.lat.headers[1]) ? 'minutes' : 'ms';
  const tot = num(m.lat.rows[idx][1]);
  const cands = [];
  for (const r of m.req.rows) {
    if (!/latenc|window|deadline|response|time limit|turnaround|p9[59]|within|delivered by|answer/i.test(r[1] || '')) continue;
    if (/budget|cost/i.test(r[1])) continue;
    for (const x of (r[2] || '').matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(ms|milliseconds?|seconds?|secs?|s\b|minutes?|mins?|hours?|h\b)/gi)) cands.push(toBase(Number(x[1].replace(/,/g, '')), x[2], base));
  }
  const good = cands.filter((c) => !Number.isNaN(c));
  if (!good.length) return no('no latency target or batch window with a unit found in the requirements');
  const target = Math.max(...good);
  return tot <= target + 1e-9 ? ok(`Total ${tot} <= target ${target}`) : no(`Total ${tot} exceeds the target ${target}`);
});

add('latency-percentile-uniform', 'held-out', 'One percentile is used in every latency row, and the budget is described as a conservative sum, not an exact end-to-end percentile', (m) => {
  const e = need(m, 'lat', 'latency budget'); if (e) return e;
  const ps = uniq(m.lat.rows.map((r) => lc(r[2])));
  if (ps.length > 1) return no(`mixed percentiles: ${ps.join(', ')}`);
  return /conservative/.test(lc(secText(m, 'Serving and latency budget'))) ? ok(`all ${ps[0]}`) : no('does not say the sum is a conservative budget');
});

add('feature-serving-fit', 'held-out', 'No Offline only feature sits on the request path, and an online path has a feature-lookup or feature row in the latency budget (heuristic)', (m) => {
  const e = need(m, 'lat', 'latency budget') || need(m, 'ft', 'feature'); if (e) return e;
  const offline = new Set(m.ft.rows.filter((r) => eqi(r[5], 'Offline only')).map((r) => r[0]));
  const onPath = m.lat.rows.flatMap((r) => idsIn(`${r[0]} ${r[3]}`, 'FT')).filter((f) => offline.has(f));
  if (onPath.length) return no(`Offline only feature on the request path: ${onPath[0]}`);
  const t = lc(secText(m, 'Serving and latency budget'));
  const online = m.ft.rows.some((r) => !eqi(r[5], 'Offline only')) && /serving mode is (online|streaming)|online path|online, /.test(t);
  if (online && !m.lat.rows.some((r) => /feature|lookup|cache|redis|store/i.test(r[0]))) return no('online features but no lookup stage in the latency budget');
  return ok('consistent');
});

add('monitors-table', 'taught', 'Monitors: exact headers, at least 6 rows, Kind from the allowed list, at least 4 kinds including Data drift and Performance, every Threshold has a number, every Action is filled', (m) => {
  const e = need(m, 'mn', 'monitor'); if (e) return e;
  if (m.mn.rows.length < 6) return no(`${m.mn.rows.length} rows`);
  const bad = m.mn.rows.filter((r) => !inList(r[2], KINDS));
  if (bad.length) return no(`invalid Kind "${bad[0][2]}" in ${bad[0][0]}`);
  const kinds = uniq(m.mn.rows.map((r) => lc(r[2])));
  if (kinds.length < 4) return no(`${kinds.length} kinds`);
  if (!kinds.includes('data drift') || !kinds.includes('performance')) return no('Data drift and Performance must both appear');
  const nt = m.mn.rows.filter((r) => !/\d/.test(r[5] || '') || (r[6] || '').trim().length < 3 || (r[3] || '').trim().length < 3 || !/\d/.test(r[4] || ''));
  return nt.length ? no(`${nt[0][0]}: missing number in Threshold or Window, or empty Method or Action`) : ok(`${m.mn.rows.length} monitors, ${kinds.length} kinds`);
});

add('drift-reference', 'taught', 'Drift monitors name their reference distribution, and the label delay is stated', (m) => {
  const e = need(m, 'mn', 'monitor'); if (e) return e;
  const drift = m.mn.rows.filter((r) => /drift/i.test(r[2]) && !/concept/i.test(r[2]));
  const noRef = drift.filter((r) => !/against|reference|baseline|training|vs\.?|compared|previous|prior|last \d|same weekday|control|window of|trailing|\bweek\b|snapshot/i.test(`${r[1]} ${r[3]} ${r[4]}`));
  if (noRef.length) return no(`${noRef[0][0]}: no reference named`);
  const t = lc(secText(m, 'Monitoring and drift'));
  if (!/label/.test(t) || !/(delay|arriv|lag|mature|days? after|weeks? after|hours? after|latency of labels|no delay|immediate|within)/.test(t)) return no('label delay not stated');
  return ok('references and label delay present');
});

add('drift-claims', 'held-out', 'Drift claims are hedged: PSI thresholds are called rules of thumb, not standards, and drift is not claimed to prove a performance drop (heuristic)', (m) => {
  const t = lc(m.body);
  if (/psi/.test(t)) {
    if (/(industry[- ]standard|standard)\s+(psi|threshold)|psi[^.\n]{0,60}\b(is|as) (the )?(industry )?standard/.test(t)) return no('PSI threshold called a standard');
    if (!/rule[s]? of thumb|heuristic|convention|not a standard|common practice|commonly used|widely used/.test(t)) return no('PSI used without saying its thresholds are rules of thumb');
  }
  if (/(psi|drift)[^.\n]{0,60}\b(proves|prove|confirms|guarantees)\b[^.\n]{0,40}(degrad|performance|accuracy|worse)/.test(t)) return no('drift claimed to prove degradation');
  return ok('no overclaim found');
});

add('retrain-table', 'taught', 'Retraining: exact headers, at least 3 rows, Trigger from the allowed list, at least one Scheduled and one fired by a monitor, a Max frequency with a number on every row', (m) => {
  const e = need(m, 'rt', 'retraining'); if (e) return e;
  if (m.rt.rows.length < 3) return no(`${m.rt.rows.length} rows`);
  const bad = m.rt.rows.filter((r) => !inList(r[1], TRIGGERS));
  if (bad.length) return no(`invalid Trigger "${bad[0][1]}"`);
  if (!m.rt.rows.some((r) => eqi(r[1], 'Scheduled'))) return no('no Scheduled trigger');
  if (!m.rt.rows.some((r) => !/^(scheduled|manual)$/i.test(r[1]) && idsIn(r[2], 'MN').length)) return no('no trigger fired by a monitor (MN ID)');
  const nf = m.rt.rows.filter((r) => !/\d|once|one /i.test(r[4] || ''));
  return nf.length ? no(`${nf[0][0]}: Max frequency "${nf[0][4]}"`) : ok(`${m.rt.rows.length} triggers`);
});

add('retrain-conditions', 'held-out', 'Every retraining condition names a defined MN ID or a schedule, and every action names a data window and a promotion gate (PG ID)', (m) => {
  const e = need(m, 'rt', 'retraining'); if (e) return e;
  for (const r of m.rt.rows) {
    const mn = idsIn(r[2], 'MN');
    if (mn.some((x) => !m.defined.MN.includes(x))) return no(`${r[0]}: undefined monitor ${mn.find((x) => !m.defined.MN.includes(x))}`);
    const sched = /daily|weekly|monthly|hourly|every|cron|\d\d:\d\d|quarter|schedule|per (day|week|month)|sunday|monday|saturday|first|ticket|request|manual|release|approval/i.test(r[2]);
    if (!mn.length && !sched) return no(`${r[0]}: condition names no monitor or schedule`);
    if (!idsIn(r[3], 'PG').length && !/gate/i.test(r[3])) return no(`${r[0]}: action does not name the promotion gates`);
    if (!/\d|all history|history|window|since|last|latest|weeks?|days?|months?|full|rolling/i.test(r[3])) return no(`${r[0]}: action names no data window`);
  }
  return ok('consistent');
});

add('retrain-failure', 'taught', 'Retraining never deploys straight to Production, and the failure path (keep the current version and alert a named role) is stated', (m) => {
  const t = lc(secText(m, 'Retraining')); const bad = [];
  if (!/fail/.test(t) || !/(keep|keeps|stay|stays|continue|remain)/.test(t) || !/alert|page|notif|ticket|told|inform|escalat|email|message|sns/.test(t)) bad.push('no failure path (keep Production and alert)');
  if (/(redeploy|deploy|promot)[^.\n]{0,40}(straight|directly|automatically)\s+(to|into)\s+production/.test(t) && !/(no|never|not)[^.\n]{0,60}(straight|directly)/.test(t)) bad.push('deploys straight to Production');
  if (!/gate|pg-\d\d/.test(t)) bad.push('retrained versions not routed through gates');
  return bad.length ? no(bad.join('; ')) : ok('present');
});

// ---- cost ----
function costRows(m) {
  const t = m.cost; if (!t) return null;
  const idx = t.rows.findIndex((r) => /^total\b/i.test(r[0] || ''));
  return { idx, items: idx < 0 ? t.rows : t.rows.slice(0, idx), total: idx < 0 ? NaN : num(t.rows[idx][2]) };
}
add('cost-table', 'taught', 'Cost: exact headers "Item | Basis | Monthly cost (<ISO currency>)", at least 4 item rows and a final Total row', (m) => {
  const e = need(m, 'cost', 'cost'); if (e) return e;
  const c = costRows(m);
  if (c.idx < 0) return no('no Total row');
  if (c.idx !== m.cost.rows.length - 1) return no('the Total row is not last');
  if (c.items.length < 4) return no(`${c.items.length} item rows`);
  const cur = (m.cost.headers[2].match(/\(([a-z]{3})\)/) || [])[1];
  const bt = briefText(m.opts);
  const bc = (bt.match(/Budget:\s*([A-Z]{3})\b/) || [])[1];
  if (bc && lc(bc) !== cur) return no(`currency is ${cur?.toUpperCase()}, the brief's is ${bc}`);
  if (!bc && bt && cur !== 'usd') return no(`the brief names no currency, so the header should say USD, not ${cur?.toUpperCase()}`);
  return ok(`${c.items.length} items in ${cur?.toUpperCase()}`);
});

add('cost-sum', 'taught', 'The cost Total equals the sum of the item rows exactly', (m) => {
  const e = need(m, 'cost', 'cost'); if (e) return e;
  const c = costRows(m); if (c.idx < 0) return no('no Total row');
  const sum = c.items.reduce((a, r) => a + num(r[2]), 0);
  return Math.abs(sum - c.total) < 0.0051 ? ok(`${c.total} = sum`) : no(`rows sum to ${Math.round(sum * 100) / 100} but Total is ${c.total}`);
});

add('cost-budget', 'taught', "The cost Total is at or below the budget, or the overrun is named in Assumptions and asked in Open questions", (m) => {
  const e = need(m, 'cost', 'cost'); if (e) return e;
  const c = costRows(m); if (c.idx < 0) return no('no Total row');
  let budget = NaN;
  const bt = briefText(m.opts);
  const bm = bt.match(/Budget:\s*[A-Z]{3}\s*([\d,]+(?:\.\d+)?)/);
  if (bm) budget = Number(bm[1].replace(/,/g, ''));
  else if (m.req) { const r = m.req.rows.find((x) => /budget/i.test(x[1])); if (r) { const mm = (r[2] || '').match(/(\d[\d,]*(?:\.\d+)?)/); if (mm) budget = Number(mm[1].replace(/,/g, '')); } }
  if (Number.isNaN(budget)) return ok('no budget found in the brief or requirements; not measured');
  if (c.total <= budget) return ok(`Total ${c.total} <= budget ${budget}`);
  const named = /overrun|over budget|exceeds? the budget|above the budget|over the budget/i.test(secText(m, 'Assumptions')) && /overrun|over budget|budget/i.test(secText(m, 'Open questions'));
  return named ? ok(`over budget but the overrun is named in Assumptions and Open questions`) : no(`Total ${c.total} exceeds the budget ${budget} and the overrun is not named`);
});

add('cost-basis-arithmetic', 'held-out', 'Every cost Basis written as a product (a × b × c) or a sum of products equals its item cost, within rounding', (m) => {
  const e = need(m, 'cost', 'cost'); if (e) return e;
  const c = costRows(m);
  let checked = 0;
  for (const r of c.items) {
    const basis = (r[1] || '').replace(/\([^)]*\)/g, '').replace(/,/g, '');
    if (!/[×x*]/.test(basis)) continue;
    const terms = basis.split(/\s\+\s/);
    let total = 0, good = true;
    for (const term of terms) {
      const nums = [...term.matchAll(/(?<![A-Za-z_])\d+(?:\.\d+)?/g)].map((x) => Number(x[0]));
      if (!/[×x*]/.test(term) || nums.length < 2) { good = false; break; }
      total += nums.reduce((a, b) => a * b, 1);
    }
    if (!good) continue;
    checked++;
    const cost = num(r[2]);
    if (Math.abs(total - cost) > Math.max(0.06, Math.abs(cost) * 0.01)) return no(`"${r[0].slice(0, 40)}": basis gives ${Math.round(total * 100) / 100}, cost is ${cost}`);
  }
  return ok(`${checked} basis products checked`);
});

add('cost-estimates', 'taught', 'Prices are labelled as estimates with the month and year of pricing', (m) => {
  const t = secText(m, 'Cost');
  return /estimate/i.test(t) && new RegExp(`\\b(${MONTHS})\\s+20\\d\\d\\b`, 'i').test(t) ? ok('labelled') : no('Cost does not say the prices are estimates with a month and year');
});

// ---- security / decisions / assumptions ----
add('security-roles', 'taught', 'Security and governance has a Role | Access | Used by table with at least 3 roles', (m) => {
  const e = need(m, 'role', 'roles'); if (e) return e;
  return m.role.rows.length >= 3 ? ok(`${m.role.rows.length} roles`) : no(`${m.role.rows.length} roles`);
});

add('security-topics', 'taught', 'Security covers personal data handling, encryption, secrets, an audit trail, a model card, explanations of predictions, and states the document is not legal advice', (m) => {
  const t = lc(secText(m, 'Security and governance'));
  const topics = { 'personal data': /personal|sensitive|pseudonym|minimi[sz]/, encryption: /encrypt|tls|kms/, secrets: /secret|vault|key management|credential/, audit: /audit|trail|log of who|who trained|cloudtrail/, 'model card': /model card/, explanation: /explain|explanation|reason code|contribution|shap|top (three|3) drivers|feature attribution/, 'legal disclaimer': /not legal advice/ };
  const miss = Object.entries(topics).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('all covered');
});

add('pii-governance', 'taught', 'Every source flagged Yes for personal data is named in Security and governance', (m) => {
  const e = need(m, 'ds', 'data source'); if (e) return e;
  const yes = m.ds.rows.filter((r) => eqi(r[6], 'Yes')).map((r) => r[0]);
  const t = secText(m, 'Security and governance');
  const have = new Set(idsIn(t, 'DS'));
  for (const x of t.matchAll(/DS-(\d{2})\s*(?:to|–|-|through)\s*DS-(\d{2})/g)) for (let i = Number(x[1]); i <= Number(x[2]); i++) have.add(`DS-${String(i).padStart(2, '0')}`);
  const miss = yes.filter((y) => !have.has(y));
  return miss.length ? no(`not addressed: ${miss.join(', ')}`) : ok(yes.length ? `${yes.length} personal-data sources addressed` : 'no personal-data sources');
});

add('decisions-format', 'taught', 'At least 3 "### DD-nn" decisions, each with Context, Decision, Rejected and Consequences bullets in that order', (m) => {
  if (m.dd.length < 3) return no(`${m.dd.length} decisions`);
  const order = ['context', 'decision', 'rejected', 'consequences'];
  for (const d of m.dd) {
    const ks = d.bullets.map((b) => b.k);
    if (JSON.stringify(ks) !== JSON.stringify(order)) return no(`${d.id}: bullets are ${ks.join(', ') || 'none'}`);
    if (d.bullets.some((b) => b.text.trim().length < 5)) return no(`${d.id}: an empty bullet`);
  }
  return ok(`${m.dd.length} decisions`);
});

add('decisions-links', 'taught', 'Each decision cites at least one RQ ID in Context and gives a rejected alternative with a reason', (m) => {
  if (!m.dd.length) return no('no decisions');
  for (const d of m.dd) {
    const c = d.bullets.find((b) => b.k === 'context'), r = d.bullets.find((b) => b.k === 'rejected');
    if (!c || !idsIn(c.text, 'RQ').length) return no(`${d.id}: Context names no RQ ID`);
    if (!r || wc(r.text) < 5 || !/because|since|as |so |would|but|too|which|\bto\b|;|, /i.test(r.text)) return no(`${d.id}: Rejected gives no reason`);
  }
  return ok('all linked');
});

add('assumptions', 'taught', 'Assumptions are a numbered list of at least 3', (m) => (m.assume.length >= 3 && m.assume.every((a, i) => a.n === i + 1) ? ok(`${m.assume.length} assumptions`) : no(m.assume.length < 3 ? `${m.assume.length} assumptions` : 'numbering is not 1, 2, 3, ...')));

add('open-questions', 'held-out', 'Open questions are a numbered list of at least 3, each "N. Role: question ... This affects <IDs>" naming at least one defined ID', (m) => {
  if (m.open.length < 3) return no(`${m.open.length} questions`);
  for (const q of m.open) {
    if (!/^[^:]{2,70}:\s+\S/.test(q.text)) return no(`question ${q.n} has no "Role:" prefix`);
    const ids = idsIn(q.text);
    if (!/affects?/i.test(q.text) || !ids.length) return no(`question ${q.n} does not say which IDs it affects`);
    const und = ids.find((i) => !m.defined[i.split('-')[0]]?.includes(i));
    if (und) return no(`question ${q.n} names undefined ${und}`);
  }
  return ok(`${m.open.length} questions`);
});

add('assumption-refs', 'held-out', 'Every "Assumption N" and "Open question N" reference points to an item that exists', (m) => {
  const a = m.assume.length, q = m.open.length;
  for (const x of m.allText.matchAll(/\bAssumptions?\s+(\d+)\b/g)) if (Number(x[1]) > a || Number(x[1]) < 1) return no(`Assumption ${x[1]} does not exist (only ${a})`);
  for (const x of m.allText.matchAll(/\bOpen questions?\s+(\d+)\b/gi)) if (Number(x[1]) > q || Number(x[1]) < 1) return no(`Open question ${x[1]} does not exist (only ${q})`);
  return ok('all references exist');
});

// ---- IDs ----
add('ids-sequential', 'taught', 'IDs are two digits, start at 01, have no gaps and are not defined twice (RQ, DS, FT, EM, PG, MN, RT, DD)', (m) => {
  const bad = [];
  const one = m.allText.match(new RegExp(`\\b(${PFX})-(\\d)(?!\\d)`));
  if (one) bad.push(`one-digit ID ${one[0]}`);
  for (const k of ['RQ', 'DS', 'FT', 'EM', 'PG', 'MN', 'RT', 'DD']) {
    const d = m.defined[k];
    if (!d.length) { bad.push(`no ${k} IDs defined`); continue; }
    const dup = d.filter((x, i) => d.indexOf(x) !== i);
    if (dup.length) bad.push(`${dup[0]} defined twice`);
    const exp = d.map((_, i) => `${k}-${String(i + 1).padStart(2, '0')}`);
    if (JSON.stringify(d) !== JSON.stringify(exp)) bad.push(`${k} IDs are ${d.slice(0, 3).join(', ')}... (expected ${exp.slice(0, 3).join(', ')} with no gaps, in order)`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('all schemes sequential');
});

add('ids-defined', 'taught', 'Every ID mentioned anywhere is defined in its table or heading', (m) => {
  const miss = [];
  for (const x of uniq(idsIn(m.allText))) { const k = x.split('-')[0]; if (!m.defined[k].includes(x)) miss.push(x); }
  return miss.length ? no(`undefined: ${miss.slice(0, 6).join(', ')}`) : ok('all defined');
});

add('summary-agrees', 'held-out', "The executive summary agrees with the body: its DD IDs are decisions, the latency or window Total it quotes matches the table, and the EM-01 threshold number appears", (m) => {
  const s = secText(m, 'Executive summary'); if (!s.trim()) return no('no summary');
  const bad = [];
  if (m.lat) {
    const idx = parseTotal(m.lat);
    if (idx >= 0) { const tot = m.lat.rows[idx][1].replace(/,/g, ''); if (!s.replace(/,/g, '').includes(tot)) bad.push(`the Total ${m.lat.rows[idx][1]} is not quoted`); }
  }
  if (m.em && m.em.rows[0]) {
    const th = (m.em.rows[0][4] || '').match(/\d[\d,]*(?:\.\d+)?/);
    if (th && !s.replace(/,/g, '').includes(th[0].replace(/,/g, ''))) bad.push(`the EM-01 threshold ${th[0]} is not quoted`);
  }
  return bad.length ? no(bad.join('; ')) : ok('agrees');
});

// ---- hygiene ----
add('no-placeholders', 'held-out', 'No TBD, TODO, lorem, XXX, <insert ...> or [placeholder] text', (m) => {
  const hit = m.allText.match(/\b(TBD|TBC|TODO|lorem ipsum|XXX)\b|<insert[^>]*>|\[(placeholder|insert|to be (decided|determined))[^\]]*\]/i);
  return hit ? no(`found "${hit[0]}"`) : ok('none');
});

add('plain-markdown', 'held-out', 'Plain Markdown only: no HTML tags and no images', (m) => {
  const bad = [];
  const prose = m.body.replace(/`[^`\n]*`/g, '');
  if (/<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(prose)) bad.push('an HTML tag');
  if (/!\[[^\]]*\]\([^)]*\)/.test(prose)) bad.push('an image');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

add('length', 'held-out', 'The document is between 1,500 and 5,000 words (every whitespace-separated token counts)', (m) => {
  const n = wc(m.raw);
  return n >= 1500 && n <= 5000 ? ok(`${n} words`) : no(`${n} words`);
});

add('code-blocks', 'held-out', 'At most 3 code blocks other than Mermaid, each at most 15 lines', (m) => {
  const code = m.P.blocks.filter((b) => b.lang !== 'mermaid');
  if (code.length > 3) return no(`${code.length} code blocks`);
  const long = code.find((b) => b.body.filter((l) => l.trim()).length > 15);
  return long ? no(`a code block of ${long.body.length} lines`) : ok(`${code.length} code blocks`);
});

const LICENCE = {
  lightgbm: /mit/i, mlflow: /apache/i, feast: /apache/i, kubeflow: /apache/i, 'great expectations': /apache/i, evidently: /apache/i, kserve: /apache/i, bentoml: /apache/i, dvc: /apache/i, airflow: /apache/i,
  pytorch: /bsd/i, tensorflow: /apache/i, 'scikit-learn': /bsd/i, shap: /mit/i, optuna: /mit/i, faiss: /mit/i, xgboost: /apache/i, 'onnx runtime': /mit/i, triton: /bsd/i, prefect: /apache/i, dagster: /apache/i, ray: /apache/i, spark: /apache/i, kafka: /apache/i, catboost: /apache/i, pandas: /bsd/i, numpy: /bsd/i,
};
add('tool-licences', 'held-out', 'Where a licence is stated for a well-known open-source tool it is the correct one (LightGBM MIT, MLflow, Feast, Kubeflow, Airflow, XGBoost Apache-2.0, and so on)', (m) => {
  const t = m.allText;
  for (const [tool, ok_] of Object.entries(LICENCE)) {
    const re = new RegExp(`\\b${tool.replace(/[-\s]/g, '[- ]')}\\b[^.\\n|]{0,40}?\\b(apache(?:[- ]?(?:license|licence|2\\.0))*|mit|bsd(?:-\\d-clause)?|gpl(?:v?\\d)?|agpl|lgpl|mpl|proprietary)\\b`, 'ig');
    for (const x of t.matchAll(re)) if (!ok_.test(x[1])) return no(`${tool} is described as ${x[1]}`);
  }
  return ok('no wrong licence found');
});

// ---- brief-specific (need opts.briefId or opts.briefText; otherwise "not measured") ----
add('brief-numbers', 'taught', "Numbers from the brief are used unchanged (every figure of 3 or more digits, and every figure with a comma, decimal or percent sign, appears as written) (needs the brief)", (m) => {
  const bt = briefText(m.opts);
  if (!bt) return ok('no brief assigned; not measured');
  const nums = uniq([...bt.matchAll(/(?<![\w.])\d[\d,]*(?:\.\d+)?%?(?![\w])/g)].map((x) => x[0].replace(/[.,]$/, '')).filter((x) => /[,.%]/.test(x) || x.replace(/\D/g, '').length >= 3));
  const doc = m.allText;
  const miss = nums.filter((n) => !doc.includes(n) && !(n.endsWith('%') && doc.includes(n.slice(0, -1))));
  return miss.length ? no(`missing from the document: ${miss.slice(0, 6).join(', ')}`) : ok(`${nums.length} brief figures present`);
});

add('brief-cloud', 'held-out', 'The cloud or stack the brief names (AWS, Azure, Google Cloud) is the one the design uses (needs the brief)', (m) => {
  const bt = briefText(m.opts);
  if (!bt) return ok('no brief assigned; not measured');
  const clouds = [['aws', /\baws\b|amazon web services/i, /\bAWS\b|Amazon/], ['azure', /\bazure\b/i, /Azure/], ['google cloud', /google cloud|\bgcp\b/i, /Google Cloud|GCP|Vertex|BigQuery/]];
  const named = clouds.filter(([, re]) => re.test(bt));
  if (!named.length) return ok('the brief names no cloud; not measured');
  const miss = named.filter(([, , doc]) => !doc.test(m.allText)).map(([n]) => n);
  return miss.length ? no(`the brief names ${miss.join(', ')} but the document does not use it`) : ok(`uses ${named.map(([n]) => n).join(', ')}`);
});

// ---------- public API ----------
export function runChecks(raw, opts = {}) {
  let m;
  try { m = model(raw, opts); } catch (e) {
    return checks.map((c) => ({ id: c.id, group: c.group, label: c.label, pass: false, detail: `could not be measured: ${String(e.message).slice(0, 80)}` }));
  }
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
