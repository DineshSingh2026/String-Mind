// Deterministic, model-free, offline checker for a cloud architecture design (Markdown).
// It parses structure (headings, tables, ids, Mermaid) and does arithmetic; it never judges whether the chosen services are
// the best ones. See README.md for what it does NOT measure. Source of the checks: the owner's data pack rubric.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const wordsIn = (s) => String(s).split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');

const REQUIRED_H = ['Executive summary', 'Requirements and constraints', 'Architecture diagram', 'Service selection', 'Trade-off decisions', 'Reliability and disaster recovery', 'Cost estimate', 'Security and operations', 'Assumptions', 'Open questions'];
const REQ_TYPES = ['workload', 'availability', 'recovery', 'security', 'compliance', 'budget', 'team', 'constraint'];
const STRATS = [
  ['backup and restore', /backup[\s-]+and[\s-]+restore/i],
  ['pilot light', /pilot[\s-]+light/i],
  ['warm standby', /warm[\s-]+standby/i],
  ['multi-site active/active', /(multi[\s-]*site[\s-]+)?active[\s/-]+active/i],
];
const CUR = '(?:USD|GBP|EUR|CAD|CHF|AUD|NZD|SEK|NOK|DKK|JPY|INR|SGD|US\\$|[$£€])';
const MONEY_G = new RegExp(`${CUR}\\s*(\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+)`, 'g');
const MONEY_1 = new RegExp(`${CUR}\\s*(\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+)`);
const num = (s) => Number(String(s).replace(/,/g, ''));
const money = (s) => [...String(s).matchAll(MONEY_G)].map((m) => num(m[1]));
const DATE_RE = /\b(\d{4})-(\d{2})-(\d{2})\b/;
const REGION_RE = new RegExp([
  '\\b(?:us|eu|ap|ca|sa|me|af|il|mx)-[a-z]+-\\d\\b',
  '\\b(?:europe|us|asia|northamerica|southamerica|australia|me|africa)-[a-z]+\\d+\\b',
  '\\b(?:eur|nam|asia)\\d\\b',
  '\\b(?:UK South|UK West|North Europe|West Europe|Canada Central|Canada East|Switzerland North|Switzerland West|Germany West Central|Germany North|France Central|France South|Sweden Central|Norway East|Norway West|Poland Central|Italy North|Spain Central|East US(?: 2)?|West US(?: [23])?|Central US|South Central US|North Central US|West Central US|Australia East|Australia Southeast|Australia Central|Southeast Asia|East Asia|Japan East|Japan West|Korea Central|Korea South|Central India|South India|West India|Brazil South|UAE North|South Africa North|Qatar Central|Israel Central|Mexico Central|New Zealand North)\\b',
].join('|'), 'i');

const durMin = (s) => {
  const m = String(s).match(/(\d[\d,]*(?:\.\d+)?)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|h|days?|weeks?)\b/i);
  if (!m) return null;
  const v = num(m[1]); const u = m[2].toLowerCase();
  if (u.startsWith('s')) return v / 60;
  if (u.startsWith('m')) return v;
  if (u.startsWith('h')) return v * 60;
  if (u.startsWith('d')) return v * 1440;
  return v * 10080;
};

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
  let cur = { title: '', lines: [], start: 0, preamble: true };
  prose.forEach((l, i) => {
    const m = l.match(/^## (?!#)(.*?)\s*#*\s*$/);
    if (m) { sections.push(cur); cur = { title: stripMd(m[1]), rawTitle: m[1], lines: [], start: i }; } else cur.lines.push(l);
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
    if (/^\s*\|/.test(lines[i]) && isSep(lines[i + 1])) {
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
const proseOutsideTables = (lines) => { const skip = new Set(); for (const t of tablesIn(lines)) for (let i = t.start; i < t.end; i++) skip.add(i); return lines.filter((_, i) => !skip.has(i)); };
const sentences = (txt) => String(txt).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9(])/);

const listItemsPrefixed = (lines, letter) => {
  const items = []; let cur = null;
  const re = new RegExp(`^\\s*(?:[-*+]\\s+)?\\**${letter}(\\d+)\\**[.):]\\**\\s+(.*)$`);
  for (const l of lines) {
    const m = l.match(re);
    if (m) { cur = { n: Number(m[1]), text: m[2] }; items.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + l.trim(); else if (l.trim()) cur = null;
  }
  return items;
};

// ---------- brief-specific data (hidden config, read from the master's own config file) ----------
let CFG = null; let DEV = null;
function loadCfg() { if (CFG === null) { try { CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { CFG = {}; } } return CFG; }
function depsFor(briefId) { return loadCfg().gates?.briefs?.[briefId]?.deps || []; }
function briefText(briefId) {
  const b = (loadCfg().briefs || []).find((x) => x.id === briefId);
  if (b) return b.text;
  if (DEV === null) {
    DEV = {};
    try {
      const f = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'cloud-architecture', 'briefs', 'dev.jsonl');
      for (const l of fs.readFileSync(f, 'utf8').trim().split('\n')) { const j = JSON.parse(l); DEV[j.id] = j.text; }
    } catch { /* not available (for example inside a bundle): brief-specific checks report not measured */ }
  }
  return DEV[briefId] || null;
}

// ---------- model of the document ----------
function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => s.title.toLowerCase() === t.toLowerCase());
  const m = { P, sec, opts, raw: P.raw };
  const req = sec('Requirements and constraints'), dia = sec('Architecture diagram'), svc = sec('Service selection'), td = sec('Trade-off decisions');
  const rel = sec('Reliability and disaster recovery'), cost = sec('Cost estimate'), ops = sec('Security and operations');
  const reqT = req ? findTable(req.lines, (t) => col(t, /^id$/) >= 0 && col(t, /^type$/) >= 0 && col(t, /^source$/) >= 0) : null;
  m.reqT = reqT;
  m.R = reqT ? reqT.rows.map((r) => ({ id: r[col(reqT, /^id$/)] || '', type: r[col(reqT, /^type$/)] || '', rq: r[col(reqT, /^requirement$/)] || '', val: r[col(reqT, /^value$/)] || '', src: r[col(reqT, /^source$/)] || '' })) : [];
  m.svcT = svc ? findTable(svc.lines, (t) => col(t, /^component$/) >= 0 && col(t, /chosen/) >= 0 && col(t, /rejected/) >= 0) : null;
  m.drT = rel ? findTable(rel.lines, (t) => col(t, /scenario/) >= 0 && col(t, /rto/) >= 0 && col(t, /rpo/) >= 0) : null;
  m.costT = cost ? findTable(cost.lines, (t) => col(t, /^item$/) >= 0 && col(t, /unit price/) >= 0 && col(t, /monthly/) >= 0) : null;
  m.opsT = ops ? findTable(ops.lines, (t) => col(t, /^area$/) >= 0 && col(t, /control/) >= 0) : null;
  m.mermaid = (dia?.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  // trade-off blocks
  const tds = []; let curT = null;
  for (const l of (td?.lines || [])) {
    const h = l.match(/^###\s+TD-(\d+)\s*[:.\-–—]?\s*(.*)$/i);
    if (h) { curT = { n: Number(h[1]), title: h[2], text: [] }; tds.push(curT); } else if (curT) curT.text.push(l);
  }
  const LAB = ['Options', 'Decision', 'Cost impact', 'Reliability impact', 'Revisit when'];
  for (const t of tds) {
    const body = t.text.join('\n'); t.fields = {}; t.order = [];
    const re = /\*\*\s*(Options|Decision|Cost impact|Reliability impact|Revisit when)\s*:?\s*\*\*\s*:?/gi; const hits = [...body.matchAll(re)];
    hits.forEach((h, i) => { const name = LAB.find((x) => x.toLowerCase() === h[1].toLowerCase()); t.order.push(name); t.fields[name] = body.slice(h.index + h[0].length, i + 1 < hits.length ? hits[i + 1].index : body.length).trim(); });
  }
  m.TD = tds;
  // cost rows
  m.cost = null;
  if (m.costT) {
    const c = { item: col(m.costT, /^item$/), svc: col(m.costT, /^service$/), q: col(m.costT, /quantity/), p: col(m.costT, /unit price/), m: col(m.costT, /monthly/) };
    const rows = m.costT.rows.map((r) => ({ item: r[c.item] || '', svc: r[c.svc] || '', q: r[c.q] || '', p: r[c.p] || '', cost: r[c.m] || '' }));
    m.cost = { items: rows.filter((r) => !/^total\b/i.test(r.item)), total: rows.find((r) => /^total\b/i.test(r.item)) };
  }
  m.totalValue = (() => { const t = m.cost?.total; if (!t) return null; const a = money(t.cost); if (a.length) return a[a.length - 1]; const n = String(t.cost).match(/\d[\d,]*(?:\.\d+)?/); return n ? num(n[0]) : null; })();
  m.provider = (() => {
    const txt = `${cost ? cost.lines.filter((l) => /pricing basis/i.test(l)).join(' ') : ''} ${P.lines[0] || ''}`;
    const b = m.opts.briefId ? briefText(m.opts.briefId) || '' : '';
    const src = `${txt} ${b}`;
    if (/\bAWS\b|Amazon/.test(txt)) return 'aws'; if (/Azure|Microsoft/.test(txt)) return 'azure'; if (/Google|GCP|Firebase/.test(txt)) return 'gcp';
    if (/\bAWS\b|Amazon/.test(src)) return 'aws'; if (/Azure|Microsoft/.test(src)) return 'azure'; if (/Google|GCP|Firebase/.test(src)) return 'gcp';
    return null;
  })();
  return m;
}

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const body = (m, title) => (m.sec(title)?.lines || []).join('\n');
const execText = (m) => body(m, 'Executive summary');

add('frame', 'taught', 'Line 1 is "# <Project>: Cloud Architecture Design", line 2 is "Brief: <brief id>" and line 3 is blank', (m) => {
  const L = m.P.lines;
  if (!/^# (?!#).+: Cloud Architecture Design\s*$/.test(L[0] || '')) return no(`line 1 is "${(L[0] || '').slice(0, 80)}"`);
  const b = (L[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!b) return no(`line 2 is "${(L[1] || '').slice(0, 60)}"`);
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names brief ${b[1]}, the assigned brief is ${m.opts.briefId}`);
  if ((L[2] || '').trim() !== '') return no('line 3 is not blank');
  return ok(`brief ${b[1]}`);
});

add('headings', 'taught', 'The ## headings are exactly the required ones, in order, with References optional and last', (m) => {
  const t = m.P.sections.map((s) => s.rawTitle.trim());
  const want = [...REQUIRED_H];
  if (t[t.length - 1] === 'References') want.push('References');
  if (t.length === want.length && t.every((x, i) => x === want[i])) return ok(`${t.length} headings`);
  const missing = want.filter((x) => !t.includes(x)); const extra = t.filter((x) => !want.includes(x));
  return no(missing.length || extra.length ? `missing: ${missing.join(', ') || 'none'}; unexpected: ${extra.join(', ') || 'none'}` : `headings are in the wrong order: ${t.join(' > ')}`);
});

add('word-count', 'taught', 'The file has 1,500 to 5,000 words (tables and diagram code included)', (m) => {
  const w = wordsIn(m.P.lines.filter((l) => !isSep(l)).join('\n'));
  return w >= 1500 && w <= 5000 ? ok(`${w} words`) : no(`${w} words`);
});

add('no-placeholders', 'taught', 'None of TBD, TODO, lorem, XXX, ???, <insert appears', (m) => {
  const hit = (m.raw.match(/\bTBD\b|\bTODO\b|\bXXX\b|lorem|\?\?\?|<insert/i) || [])[0];
  return hit ? no(`found "${hit}"`) : ok('clean');
});

add('plain-markdown', 'held-out', 'Plain Markdown only: no HTML tags, no images and no links outside References', (m) => {
  const refS = m.P.sections.find((s) => s.title.toLowerCase() === 'references');
  const proseAll = m.P.prose.map((l, i) => (refS && i >= refS.start ? '' : l)).join('\n');
  const bad = [];
  if (/<\/?[a-z][a-z0-9]*(\s[^>]*)?\/?>/i.test(proseAll.replace(/<(?:https?:\/\/[^>]+)>/g, ''))) bad.push('an HTML tag');
  if (/!\[[^\]]*\]\([^)]*\)/.test(m.P.prose.join('\n'))) bad.push('an image');
  if (/\]\(https?:|\bhttps?:\/\/\S+/i.test(proseAll)) bad.push('a link outside References');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

add('exec-length', 'taught', 'The Executive summary has at most 150 words and contains no table', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  const w = wordsIn(s.lines.join('\n'));
  if (s.lines.some((l) => /^\s*\|/.test(l))) return no('contains a table');
  return w >= 1 && w <= 150 ? ok(`${w} words`) : no(`${w} words`);
});

add('exec-contents', 'taught', 'The Executive summary names the provider, region, DR strategy, RTO, RPO, monthly estimate, pricing date and the biggest risk or question', (m) => {
  const e = execText(m); if (!e.trim()) return no('no Executive summary');
  const miss = [];
  if (!/\bAWS\b|Amazon|Azure|Google Cloud|GCP/i.test(e)) miss.push('provider');
  if (!REGION_RE.test(e)) miss.push('region');
  if (!STRATS.some(([, re]) => re.test(e))) miss.push('DR strategy');
  if (!/\bRTO\b|recovery time|(back|restored?|redeployed?|recovered?|running)[^.]{0,40}within \d/i.test(e)) miss.push('RTO');
  if (!/\bRPO\b|recovery point|data loss|lose at most|loses? (at most|up to)/i.test(e)) miss.push('RPO');
  if (!MONEY_1.test(e)) miss.push('monthly estimate');
  if (!DATE_RE.test(e)) miss.push('pricing date');
  if (!/risk|question|\bQ\d|dependenc|depends|unresolved|uncertain/i.test(e)) miss.push('biggest risk');
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('all named');
});

add('exec-matches-body', 'taught', 'The Executive summary matches the body: same monthly total, same pricing date, same DR strategy', (m) => {
  const e = execText(m); if (!e.trim()) return no('no Executive summary');
  const bad = [];
  if (m.totalValue == null) bad.push('no cost Total row to compare');
  else { const cs = sentences(proseOutsideTables(m.sec('Cost estimate')?.lines || []).join(' ')).filter((x) => /steady|after wave|once|from month/i.test(x)).join(' '); const costAmts = money(cs); if (!money(e).some((a) => Math.abs(a - m.totalValue) <= Math.max(0.5, 0.01 * m.totalValue) || costAmts.some((c) => Math.abs(c - a) <= 0.01))) bad.push(`no amount in the summary equals the Total ${m.totalValue} or another figure in the Cost estimate`); }
  const pb = m.sec('Cost estimate')?.lines.find((l) => /pricing basis/i.test(l)) || '';
  const d1 = [...e.matchAll(new RegExp(DATE_RE, 'g'))].map((x) => x[0]), d2 = (pb.match(DATE_RE) || [])[0];
  if (d1.length && d2 && !d1.includes(d2)) bad.push(`summary dates ${d1.join(', ')} do not include the Pricing basis date ${d2}`);
  const strat = relStrategy(m);
  if (strat && !STRATS.find(([n]) => n === strat)[1].test(e)) bad.push(`summary does not name the body's strategy (${strat})`);
  return bad.length ? no(bad.join('; ')) : ok('consistent');
});

add('exec-numbers-in-body', 'held-out', 'Every figure with a unit in the Executive summary (percentages, times, amounts) also appears in the body', (m) => {
  const e = execText(m); if (!e.trim()) return no('no Executive summary');
  const rest = m.P.sections.filter((s) => s.title.toLowerCase() !== 'executive summary').map((s) => s.lines.join('\n') + '\n' + (s.blocks || []).map((b) => b.body.join('\n')).join('\n')).join('\n');
  const flat = rest.replace(/,/g, '').replace(/-/g, ' ').toLowerCase();
  const toks = [...e.replace(/,/g, '').matchAll(/\d+(?:\.\d+)?\s*(?:%|minutes?|hours?|seconds?|days?|weeks?)\b(?!\s*(?:a|per|each|every)\s+(?:day|week|month|year))/gi)].map((x) => x[0]);
  const amts = money(e).map(String);
  const miss = [];
  for (const t of toks) { const n = t.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').replace(/(minute|hour|second|day|week)s\b/, '$1'); const alt = n.replace(/ /g, ''); const bodyN = flat.replace(/(minute|hour|second|day|week)s\b/g, '$1'); if (!bodyN.includes(n) && !bodyN.includes(alt)) miss.push(t); }
  for (const a of amts) { const v = num(a); if (!(rest.match(MONEY_G) || []).some((x) => Math.abs(num(x.replace(/^\D+/, '')) - v) <= 0.01 * Math.max(1, v))) miss.push(a); }
  return miss.length ? no(`not found in the body: ${[...new Set(miss)].slice(0, 6).join(', ')}`) : ok(`${toks.length + amts.length} figures matched`);
});

add('req-table', 'taught', 'A requirements table | ID | Type | Requirement | Value | Source | with at least 6 rows', (m) => {
  if (!m.reqT) return no('no table with ID, Type and Source columns');
  if (col(m.reqT, /^requirement$/) < 0 || col(m.reqT, /^value$/) < 0) return no('Requirement or Value column missing');
  return m.R.length >= 6 ? ok(`${m.R.length} rows`) : no(`${m.R.length} rows`);
});

add('req-ids', 'taught', 'Requirement ids run REQ-01, REQ-02 ... unique and without gaps', (m) => {
  if (!m.R.length) return no('no requirement rows');
  const ids = m.R.map((r) => r.id);
  const bad = ids.filter((x, i) => x !== `REQ-${String(i + 1).padStart(2, '0')}`);
  return bad.length ? no(`out of sequence or invalid: ${bad.slice(0, 5).join(', ')}`) : ok(`${ids.length} ids in order`);
});

add('req-values', 'taught', 'Every requirement Type is from the allowed list and every Source is "brief" or "assumed"', (m) => {
  if (!m.R.length) return no('no requirement rows');
  const bt = m.R.filter((r) => !REQ_TYPES.includes(r.type.toLowerCase().trim())).map((r) => `${r.id} type "${r.type}"`);
  const bs = m.R.filter((r) => !/^(brief|assumed)$/i.test(r.src.trim())).map((r) => `${r.id} source "${r.src}"`);
  const all = [...bt, ...bs];
  return all.length ? no(all.slice(0, 4).join('; ')) : ok('all valid');
});

add('req-brief-numbers', 'held-out', 'The requirements repeat the figures given in the brief (needs the brief; heuristic)', (m) => {
  if (!m.opts.briefId) return ok('no brief assigned; not measured');
  const t = briefText(m.opts.briefId); if (!t) return ok('brief text not available; not measured');
  const cleaned = t.replace(/\d{4}-\d{2}-\d{2}/g, ' ').replace(/\d{1,2}:\d{2}/g, ' ');
  const nums = [...new Set([...cleaned.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((x) => x[0].replace(/,/g, '')).filter((x) => x.length >= 2 && !/^(19|20)\d\d$/.test(x)))];
  if (nums.length < 2) return ok('too few figures in the brief to measure');
  const R = m.sec('Requirements and constraints'); if (!R) return no('no Requirements section');
  const hay = R.lines.join(' ').replace(/,/g, '');
  const miss = nums.filter((n) => !new RegExp(`(?<![\\d.])${n.replace('.', '\\.')}(?!\\d)`).test(hay));
  const frac = 1 - miss.length / nums.length;
  return frac >= 0.6 ? ok(`${nums.length - miss.length} of ${nums.length} brief figures appear`) : no(`only ${nums.length - miss.length} of ${nums.length} brief figures appear (missing: ${miss.slice(0, 5).join(', ')})`);
});

add('assumed-in-assumptions', 'held-out', 'Every requirement whose Source is "assumed" is repeated in Assumptions (by REQ id or by value)', (m) => {
  const A = body(m, 'Assumptions'); if (!A.trim()) return no('no Assumptions section');
  const flat = A.replace(/,/g, '').toLowerCase();
  const miss = [];
  for (const r of m.R.filter((x) => /^assumed$/i.test(x.src.trim()))) {
    if (flat.includes(r.id.toLowerCase())) continue;
    const vals = (r.val.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) || []);
    if (!vals.length) continue; // a value with no figure cannot be matched mechanically
    if (vals.every((v) => flat.includes(v))) continue;
    miss.push(r.id);
  }
  return miss.length ? no(`assumed but not in Assumptions: ${miss.join(', ')}`) : ok('all assumed values repeated');
});

add('diagram-mermaid', 'taught', 'The diagram is one Mermaid flowchart (TB or LR) with balanced brackets', (m) => {
  if (m.mermaid.length !== 1) return no(`${m.mermaid.length} Mermaid blocks in the section`);
  const b = m.mermaid[0];
  if (!/^\s*(flowchart|graph)\s+(TB|TD|LR|BT|RL)\b/.test(b)) return no('does not start with flowchart TB or LR');
  const cnt = (c) => (b.match(new RegExp(`\\${c}`, 'g')) || []).length;
  if (cnt('[') !== cnt(']') || cnt('(') !== cnt(')') || cnt('{') !== cnt('}')) return no('unbalanced brackets');
  return ok('flowchart');
});

add('diagram-subgraphs', 'taught', 'At least one subgraph for a region, and every subgraph has a matching end', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const b = m.mermaid[0].split('\n');
  const subs = b.filter((l) => /^\s*subgraph\b/.test(l)).length; const ends = b.filter((l) => /^\s*end\s*$/.test(l)).length;
  if (!subs) return no('no subgraph');
  if (!b.some((l) => /^\s*subgraph\b.*(region|aws|azure|google|gcp|cloud|east|west|north|south|central|europe|us-|eu-|ap-|ca-|uk|canada)/i.test(l))) return no('no subgraph labelled as a region');
  return subs === ends ? ok(`${subs} subgraphs`) : no(`${subs} subgraph lines but ${ends} end lines`);
});

add('diagram-end-label', 'taught', 'The lowercase word "end" does not appear inside diagram labels', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const bad = m.mermaid[0].split('\n').filter((l) => !/^\s*end\s*$/.test(l) && /(^|[^A-Za-z0-9_-])end([^A-Za-z0-9_-]|$)/.test(l));
  return bad.length ? no(`"end" in: ${bad[0].trim().slice(0, 70)}`) : ok('clean');
});

add('diagram-services', 'taught', 'Every chosen service in the Service selection table appears in the diagram under the same name', (m) => {
  if (!m.svcT || !m.mermaid.length) return no('no service table or no diagram');
  const d = norm(m.mermaid[0]); const ci = col(m.svcT, /chosen/);
  const miss = [];
  for (const r of m.svcT.rows) {
    const cell = r[ci] || ''; if (!cell.trim()) continue;
    const full = norm(cell.replace(/\(.*?\)/g, '')); if (full && d.includes(full)) continue;
    const parts = cell.replace(/\(.*?\)/g, '').split(/;|,| and | \+ | & /).map(norm).filter(Boolean);
    if (parts.length > 1 && parts.every((p) => d.includes(p))) continue;
    miss.push(cell.slice(0, 40));
  }
  return miss.length ? no(`not in the diagram: ${miss.slice(0, 4).join(' | ')}`) : ok('all services drawn');
});

add('diagram-legend', 'taught', 'A legend sentence under the diagram says what an arrow means', (m) => {
  const s = m.sec('Architecture diagram'); if (!s) return no('no section');
  const after = s.lines.join('\n');
  return /\b(legend|arrows?|solid|dotted|dashed)\b/i.test(after) && wordsIn(after) >= 8 ? ok('legend present') : no('no sentence about what arrows mean');
});

add('diagram-replication', 'taught', 'Replication, backup or failover paths to another zone or region are drawn with a label', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const hit = m.mermaid[0].split('\n').filter((l) => /(-->|---|==>|-\.->|-\.-|--)/.test(l) && /replicat|backup|snapshot|failover|export|copy|restore|archive|sync|geo|standby|mirror/i.test(l));
  if (hit.length) return ok(`${hit.length} labelled path(s)`);
  const note = (m.sec('Architecture diagram')?.lines || []).join(' ');
  return /replicat|backup|failover|copied|snapshot/i.test(note) ? ok('replication explained in the diagram section') : no('no edge or legend mentions replication, backup, copy or failover');
});

add('diagram-zonal', 'held-out', 'The diagram or its section shows zonal placement or states that the design is regional or zone-redundant', (m) => {
  const s = m.sec('Architecture diagram'); if (!s) return no('no section');
  const t = `${s.lines.join(' ')} ${m.mermaid.join(' ')}`;
  return /zone|zonal|multi-?az|\baz\b|availability|regional|region-redundant|multi-?region/i.test(t) ? ok('zones addressed') : no('no mention of zones or regional redundancy near the diagram');
});

add('services-table', 'taught', 'A service selection table with the five required columns and at least 6 rows', (m) => {
  if (!m.svcT) return no('no table with Component, Chosen service and Rejected options');
  if (col(m.svcT, /^why$/) < 0 || col(m.svcT, /reason/) < 0) return no('Why or Reason rejected column missing');
  return m.svcT.rows.length >= 6 ? ok(`${m.svcT.rows.length} rows`) : no(`${m.svcT.rows.length} rows`);
});

add('services-rejected', 'taught', 'Every service row names a rejected option and a reason', (m) => {
  if (!m.svcT) return no('no service table');
  const ri = col(m.svcT, /rejected/), rr = col(m.svcT, /reason/);
  const empty = (x) => !x || x.trim().length < 3 || /^(none|n\/a|na|-+|—|–|tbd|nil)\.?$/i.test(x.trim());
  const bad = m.svcT.rows.filter((r) => empty(r[ri]) || empty(r[rr])).map((r) => r[0]);
  return bad.length ? no(`rows without a rejected option or reason: ${bad.slice(0, 4).join(', ')}`) : ok(`${m.svcT.rows.length} rows complete`);
});

const OTHER = {
  aws: /\b(Azure|Google|GCP)\b|Microsoft Entra|Cloud Run|Firestore|BigQuery|Pub\/Sub|\bGKE\b|Cloud SQL|Cloud Storage|Cloud CDN|Firebase/i,
  azure: /\b(AWS|Amazon|Google|GCP)\b|Fargate|DynamoDB|CloudFront|Aurora|Cloud Run|Firestore|BigQuery|Pub\/Sub|\bGKE\b|Cloud SQL|Cloud Storage/i,
  gcp: /\b(AWS|Amazon|Azure)\b|Microsoft Entra|Fargate|DynamoDB|CloudFront|Aurora|\bRDS\b|Cosmos DB|Blob Storage|Key Vault/i,
};
const INFORMAL = /\bAzure Web Apps?\b|\bAzure SQL Server\b|Google Functions|Google Lambda|\bAWS Lambda Functions\b|\bAzure Lambda\b|\bAmazon Kubernetes\b/i;
add('services-provider', 'taught', 'Chosen services belong to the provider named in the brief and use official names (heuristic)', (m) => {
  if (!m.svcT) return no('no service table');
  const ci = col(m.svcT, /chosen/);
  const bad = [];
  for (const r of m.svcT.rows) {
    const c = r[ci] || '';
    if (INFORMAL.test(c)) bad.push(`informal name "${c.slice(0, 30)}"`);
    if (m.provider && OTHER[m.provider].test(c)) bad.push(`"${c.slice(0, 30)}" is not a ${m.provider.toUpperCase()} service`);
  }
  if (!m.provider) return no('provider could not be determined (name it in the Pricing basis line)');
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.provider}: ${m.svcT.rows.length} services`);
});

add('brief-dependency', 'held-out', 'The design mentions a third party or constraint named in the brief (heuristic: needs the brief)', (m) => {
  if (!m.opts.briefId) return ok('no brief assigned; not measured');
  const deps = depsFor(m.opts.briefId);
  if (!deps.length) return ok('no dependency terms for this brief');
  const txt = [body(m, 'Requirements and constraints'), body(m, 'Service selection'), m.mermaid.join(' ')].join(' ').toLowerCase();
  const hit = deps.find((d) => txt.includes(d.toLowerCase()));
  return hit ? ok(`names "${hit}"`) : no('none of the third parties or constraints from the brief appear in the requirements, service table or diagram');
});

add('td-count', 'taught', 'At least 3 trade-off decisions headed "### TD-n:" with unique numbers', (m) => {
  const n = m.TD.length; const ids = m.TD.map((t) => t.n);
  if (n < 3) return no(`${n} decisions`);
  return new Set(ids).size === n ? ok(`${n} decisions`) : no('duplicate TD numbers');
});

add('td-labels', 'taught', 'Each decision has **Options:**, **Decision:**, **Cost impact:**, **Reliability impact:**, **Revisit when:** in that order', (m) => {
  if (!m.TD.length) return no('no decisions');
  const want = ['Options', 'Decision', 'Cost impact', 'Reliability impact', 'Revisit when'];
  const bad = m.TD.filter((t) => t.order.join('|') !== want.join('|')).map((t) => `TD-${t.n}`);
  return bad.length ? no(`labels missing or out of order in ${bad.join(', ')}`) : ok(`${m.TD.length} decisions complete`);
});

add('td-cost-numbers', 'taught', 'Every Cost impact gives a monthly amount or a percentage', (m) => {
  if (!m.TD.length) return no('no decisions');
  const bad = m.TD.filter((t) => { const c = t.fields['Cost impact'] || ''; return !(money(c).length || /\d\s*%|percent/.test(c)); }).map((t) => `TD-${t.n}`);
  return bad.length ? no(`no amount or percentage in ${bad.join(', ')}`) : ok('all numeric');
});

add('td-cost-consistent', 'held-out', 'Where a trade-off says an amount is "x% of the total", the percentage agrees with the cost table total', (m) => {
  if (m.totalValue == null) return no('no cost Total to compare against');
  const bad = []; let seen = 0;
  for (const t of m.TD) {
    const c = String(t.fields['Cost impact'] || '').replace(/\s+/g, ' ');
    for (const hit of c.matchAll(/(\d+(?:\.\d+)?)\s*%\s*of the (?:month-?\d*\s+)?total/gi)) {
      const before = c.slice(Math.max(0, hit.index - 140), hit.index); const a = [...before.matchAll(MONEY_G)]; if (!a.length) continue;
      const amt = num(a[a.length - 1][1]); seen++;
      const exp = (100 * amt) / m.totalValue;
      if (Math.abs(exp - Number(hit[1])) > Math.max(0.2, 0.01 * exp)) bad.push(`TD-${t.n}: ${amt} is ${exp.toFixed(1)}% not ${hit[1]}%`);
    }
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(seen ? `${seen} percentages agree` : 'no amount-and-percentage pairs to test');
});

add('td-revisit', 'taught', 'Every "Revisit when" contains a measurable trigger (a number with a unit, or a date)', (m) => {
  if (!m.TD.length) return no('no decisions');
  const bad = m.TD.filter((t) => !/\d/.test(t.fields['Revisit when'] || '')).map((t) => `TD-${t.n}`);
  return bad.length ? no(`no number in ${bad.join(', ')}`) : ok('all measurable');
});

function relStrategy(m) {
  const s = m.sec('Reliability and disaster recovery'); if (!s) return null;
  const txt = proseOutsideTables(s.lines).join(' ');
  const ss = sentences(txt);
  for (const x of ss) if (/strateg/i.test(x)) { const f = STRATS.filter(([, re]) => re.test(x)); if (f.length === 1) return f[0][0]; }
  const f = STRATS.filter(([, re]) => re.test(txt));
  return f.length === 1 ? f[0][0] : (f.length ? f[0][0] : null);
}

add('dr-strategy', 'taught', 'The Reliability section names one DR strategy: backup and restore, pilot light, warm standby or multi-site active/active', (m) => {
  const s = m.sec('Reliability and disaster recovery'); if (!s) return no('no section');
  const st = relStrategy(m);
  return st ? ok(st) : no('no DR strategy named');
});

add('dr-zones', 'taught', 'The Reliability section states how availability zones are used (or why not)', (m) => {
  const s = m.sec('Reliability and disaster recovery'); if (!s) return no('no section');
  const t = proseOutsideTables(s.lines).join(' ');
  return /zone|\baz\b|multi-?az|zonal/i.test(t) ? ok('zones addressed') : no('no sentence about availability zones');
});

add('dr-table', 'taught', 'A DR table | Component | Failure scenario | RTO | RPO | Mechanism | Tested by | with at least 4 rows', (m) => {
  if (!m.drT) return no('no table with Failure scenario, RTO and RPO');
  if (col(m.drT, /mechanism/) < 0 || col(m.drT, /tested/) < 0 || col(m.drT, /component/) < 0) return no('Component, Mechanism or Tested by column missing');
  return m.drT.rows.length >= 4 ? ok(`${m.drT.rows.length} rows`) : no(`${m.drT.rows.length} rows`);
});

add('dr-scenarios', 'taught', 'The DR table covers zone failure, region failure (or says it is out of scope), data corruption or deletion, and a deployment error', (m) => {
  if (!m.drT) return no('no DR table');
  const si = col(m.drT, /scenario/), ci = col(m.drT, /component/);
  const sc = m.drT.rows.map((r) => `${r[si] || ''} ${r[ci] || ''}`.toLowerCase());
  const any = (re) => sc.some((x) => re.test(x));
  const miss = [];
  if (!any(/zone|\baz\b/)) miss.push('zone failure');
  if (!sc.some((x) => /region|whole|site loss|data cent|outage/.test(x) || (REGION_RE.test(x) && !/zone|\baz\b/.test(x))) && !/out of scope|not in scope|not covered/i.test(body(m, 'Reliability and disaster recovery'))) miss.push('region failure');
  if (!any(/corrupt|delet|bad data|wrong|ransom|accident|overwrit|malicious|bad (migration|load|import)|data loss/)) miss.push('data corruption or deletion');
  if (!any(/deploy|release|rollout|bad change|rollback|bad config|faulty/)) miss.push('deployment error');
  return miss.length ? no(`not covered: ${miss.join(', ')}`) : ok('all four scenarios');
});

add('dr-numbers', 'taught', 'Every RTO and RPO in the DR table is a number with a unit', (m) => {
  if (!m.drT) return no('no DR table');
  const ri = col(m.drT, /rto/), pi = col(m.drT, /rpo/);
  const bad = m.drT.rows.filter((r) => durMin(r[ri]) == null || durMin(r[pi]) == null).map((r) => (r[0] || '?').slice(0, 24));
  return bad.length ? no(`no number and unit in RTO or RPO for: ${bad.slice(0, 4).join(', ')}`) : ok('all numeric');
});

add('dr-tested', 'taught', 'Every row names a test or drill and a frequency', (m) => {
  if (!m.drT) return no('no DR table');
  const ti = col(m.drT, /tested/);
  const freq = /every|quarterly|monthly|weekly|daily|annual|yearly|twice|each|per release|before launch|before go-live|\d+\s*(?:months?|weeks?|days?|times)/i;
  const lazy = /^(automatic|auto|not needed|n\/a|none|-+|—)\b/i;
  const bad = m.drT.rows.filter((r) => { const c = r[ti] || ''; return !freq.test(c) || lazy.test(c.trim()) || /provider tests|microsoft tests|aws tests|google tests/i.test(c); }).map((r) => (r[0] || '?').slice(0, 24));
  return bad.length ? no(`no drill with a frequency for: ${bad.slice(0, 4).join(', ')}`) : ok('all rows tested');
});

add('dr-vs-requirements', 'held-out', 'When a DR row is slower than the stated recovery requirement, the section says so (heuristic)', (m) => {
  if (!m.drT) return no('no DR table');
  const kind = (re) => m.R.filter((r) => re.test(`${r.rq} ${r.type}`)).map((r) => durMin(r.val) ?? durMin(r.rq)).filter((x) => x != null);
  const rto = kind(/recovery time|\bRTO\b|\bdown(time)?\b/i), rpo = kind(/recovery point|\bRPO\b|data loss/i);
  if (!rto.length && !rpo.length) return ok('no numeric recovery requirement to compare; not measured');
  const ri = col(m.drT, /rto/), pi = col(m.drT, /rpo/);
  const maxR = rto.length ? Math.max(...rto) : Infinity, maxP = rpo.length ? Math.max(...rpo) : Infinity;
  const over = m.drT.rows.filter((r) => (durMin(r[ri]) ?? 0) > maxR || (durMin(r[pi]) ?? 0) > maxP);
  if (!over.length) return ok('every row meets the requirement');
  const t = proseOutsideTables(m.sec('Reliability and disaster recovery').lines).join(' ');
  return /meets?\s+REQ|\bmiss|exceed|\bgap|not meet|shortfall|fall(s)? short|longer than|above the|compar|does not meet|REQ-\d+/i.test(t) ? ok(`${over.length} slower row(s) are discussed`) : no(`${over.length} DR row(s) are slower than the requirement and the text does not say so`);
});

add('dr-mechanism-rpo', 'held-out', 'No mechanism is claimed to deliver an RPO it cannot (daily backups under 24 hours, asynchronous replication at zero) (heuristic)', (m) => {
  if (!m.drT) return no('no DR table');
  const pi = col(m.drT, /rpo/), mi = col(m.drT, /mechanism/);
  const bad = [];
  for (const r of m.drT.rows) {
    const p = durMin(r[pi]); const mech = r[mi] || '';
    if (p == null) continue;
    if (/(nightly|daily|weekly)\s+(\w+\s+)?(backup|snapshot)/i.test(mech) && p < 1440 && !/point-in-time|PITR|replicat|transaction log|continuous|hourly|every \d+\s*(minutes?|hours?)|log shipping|\bWAL\b|journal|(?<![a-z])synchronous|multi-az|zone-redundant|snapshots? every/i.test(mech)) bad.push(`${(r[0] || '?').slice(0, 20)}: daily backup with RPO ${r[pi].slice(0, 15)}`);
    if (p === 0 && /asynchronous|\basync\b|geo-replicat|cross-region replic/i.test(mech) && !/(?<![a-z])synchronous|multi-az|replay|re-?send|zone-redundant|zone|commit|acknowledge/i.test(mech)) bad.push(`${(r[0] || '?').slice(0, 20)}: asynchronous replication with RPO 0`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('mechanisms are plausible for the stated RPOs');
});

add('cost-basis', 'taught', 'A "Pricing basis:" line names provider, region, currency, a YYYY-MM-DD date and says the figures are estimates', (m) => {
  const s = m.sec('Cost estimate'); if (!s) return no('no Cost estimate');
  const l = s.lines.find((x) => /^\s*\**\s*Pricing basis\s*:/i.test(x)); if (!l) return no('no "Pricing basis:" line');
  const miss = [];
  if (!/\bAWS\b|Amazon|Azure|Google|GCP|Firebase/i.test(l)) miss.push('provider');
  if (!(REGION_RE.test(l) || /region/i.test(l))) miss.push('region');
  if (!new RegExp(`\\b(?:USD|GBP|EUR|CAD|CHF|AUD|NZD|SEK|NOK|DKK|JPY|INR|SGD)\\b|[$£€]`).test(l)) miss.push('currency');
  if (!DATE_RE.test(l)) miss.push('date');
  if (!/estimate/i.test(l)) miss.push('the word "estimates"');
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('complete');
});

add('cost-table', 'taught', 'A cost table with five columns, at least 6 item rows and a Total row', (m) => {
  if (!m.cost) return no('no table with Item, Unit price and Monthly cost');
  if (col(m.costT, /^service$/) < 0 || col(m.costT, /quantity/) < 0) return no('Service or Quantity column missing');
  if (!m.cost.total) return no('no Total row');
  return m.cost.items.length >= 6 ? ok(`${m.cost.items.length} item rows`) : no(`${m.cost.items.length} item rows`);
});

add('cost-labels', 'taught', 'Every unit price ends with "(verified YYYY-MM-DD)" or "(unverified)"', (m) => {
  if (!m.cost) return no('no cost table');
  const bad = m.cost.items.filter((r) => !/\((?:unverified|verified\s+\d{4}-\d{2}-\d{2})\)\s*\.?\s*$/i.test(r.p.trim())).map((r) => r.item.slice(0, 24));
  return bad.length ? no(`unlabelled prices: ${bad.slice(0, 4).join(', ')}`) : ok(`${m.cost.items.length} prices labelled`);
});

function expectedCost(r) {
  const pm = r.p.match(MONEY_1); const cm = r.cost.match(MONEY_1) || r.cost.match(/\d[\d,]*(?:\.\d+)?/);
  if (!pm || !cm) return null;
  const price = num(pm[1]); const cost = num(cm[1] ?? cm[0]);
  if (price === 0) return { exp: 0, cost };
  const qt = r.q.toLowerCase().replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d),(\d{3})/g, '$1$2');
  const seg = qt.includes('=') ? qt.slice(qt.lastIndexOf('=') + 1) : qt;
  const qm = seg.match(/(\d+(?:\.\d+)?)\s*(million|thousand)?/); if (!qm) return null;
  let q = Number(qm[1]); const units = /units?\s+of/.test(seg);
  if (qm[2] === 'million') q *= 1e6; else if (qm[2] === 'thousand') q *= 1e3;
  let N = 1;
  if (!units) { const pn = r.p.toLowerCase().replace(/(\d),(\d{3})/g, '$1$2').match(/per\s+(million|\d{3,})\b/); if (pn) N = pn[1] === 'million' ? 1e6 : Number(pn[1]); }
  return { exp: (q * price) / N, cost };
}
add('cost-arithmetic', 'taught', 'Every Monthly cost equals the quantity (after the last "=") times the unit price, to 2 decimals', (m) => {
  if (!m.cost) return no('no cost table');
  let checked = 0; const bad = [];
  for (const r of m.cost.items) {
    const e = expectedCost(r); if (!e) continue; checked++;
    if (Math.abs(e.exp - e.cost) > Math.max(0.02, 0.003 * e.cost)) bad.push(`${r.item.slice(0, 22)}: ${e.exp.toFixed(2)} expected, ${e.cost} written`);
  }
  if (bad.length) return no(bad.slice(0, 3).join('; '));
  return checked >= Math.ceil(0.6 * m.cost.items.length) && checked > 0 ? ok(`${checked} of ${m.cost.items.length} rows verified`) : no(`only ${checked} of ${m.cost.items.length} rows could be multiplied (put the computed quantity after the last "=" and the price in the Unit price cell)`);
});

add('cost-total', 'taught', 'The Total equals the sum of the item rows', (m) => {
  if (!m.cost || !m.cost.total) return no('no Total row');
  let sum = 0;
  for (const r of m.cost.items) { const c = r.cost.match(MONEY_1) || r.cost.match(/\d[\d,]*(?:\.\d+)?/); if (!c) return no(`row "${r.item.slice(0, 20)}" has no amount`); sum += num(c[1] ?? c[0]); }
  return m.totalValue != null && Math.abs(sum - m.totalValue) <= Math.max(0.05, 0.0005 * sum) ? ok(`sum ${sum.toFixed(2)}`) : no(`rows sum to ${sum.toFixed(2)}, Total says ${m.totalValue}`);
});

add('cost-derivation', 'held-out', 'Hours per month are stated and the derivation of the largest item is shown', (m) => {
  const s = m.sec('Cost estimate'); if (!s) return no('no section');
  const t = proseOutsideTables(s.lines).join('\n');
  if (!/730|hours (per|a|each) month|hours\/month|8,?760/i.test(t)) return no('hours per month are not stated');
  if (!/deriv|sized|sizing|because|calculated|works out/i.test(t) || !/\d[\d,.]*\s*(x|×|\*|times)\s*\d|=/.test(t)) return no('no derivation of the largest item (show the multiplication)');
  return ok('hours and derivation present');
});

add('cost-budget', 'taught', 'The Cost estimate compares the total with the brief\'s budget (when the requirements give one)', (m) => {
  const b = m.R.find((r) => /budget/i.test(r.type)); if (!b) return ok('no budget requirement; not applicable');
  const t = proseOutsideTables((m.sec('Cost estimate')?.lines) || []).join(' ');
  return sentences(t).some((x) => /budget|ceiling|limit|\bcap\b|allowance/i.test(x) && (/\d\s*%/.test(x) || /headroom|under|within|over|exceed/i.test(x))) ? ok('comparison present') : no('no sentence compares the total with the budget');
});

add('cost-budget-correct', 'held-out', 'The percentage of the budget stated in the Cost estimate is arithmetically correct', (m) => {
  const b = m.R.find((r) => /budget/i.test(r.type)); if (!b) return ok('no budget requirement; not applicable');
  const bud = money(`${b.val} ${b.rq}`)[0]; if (!bud || m.totalValue == null) return ok('budget or total not parseable; not measured');
  const t = proseOutsideTables((m.sec('Cost estimate')?.lines) || []).join(' ');
  const ps = sentences(t).filter((x) => /budget|ceiling|limit|\bcap\b/i.test(x)).flatMap((x) => [...x.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((y) => Number(y[1])));
  if (!ps.length) return no('no percentage of the budget stated');
  const exp = (100 * m.totalValue) / bud;
  return ps.some((p) => Math.abs(p - exp) <= 0.25) ? ok(`${exp.toFixed(1)}% of ${bud}`) : no(`the total is ${exp.toFixed(1)}% of the budget ${bud}; the text says ${ps.slice(0, 3).join(', ')}%`);
});

add('cost-sensitivity', 'taught', 'At least one sensitivity line gives a recalculated total', (m) => {
  const t = proseOutsideTables((m.sec('Cost estimate')?.lines) || []).join(' ');
  const hit = sentences(t).some((x) => /sensitivity|if (the )?(traffic|load|volume|usage|[\w ]{1,30}) (doubles|grows|rises|triples|increases)|during a (region )?failover/i.test(x));
  const para = (m.sec('Cost estimate')?.lines || []).filter((l) => /sensitivity/i.test(l)).join(' ');
  return hit && money(para || t).length ? ok('sensitivity line present') : no('no sensitivity line with a recalculated total');
});

add('cost-transfer-backup', 'held-out', 'Data transfer (egress) and backup storage are priced, or stated as negligible with a reason', (m) => {
  if (!m.cost) return no('no cost table');
  const tbl = m.cost.items.map((r) => `${r.item} ${r.svc} ${r.q}`).join(' ').toLowerCase();
  const prose = proseOutsideTables(m.sec('Cost estimate').lines).join(' ').toLowerCase();
  const tr = /transfer|egress|bandwidth|outbound|data out|cdn|data processed|internet/.test(tbl) || /(transfer|egress|bandwidth|outbound)[^.]{0,120}(negligible|free|small|within|included|zero|none|no charge)/.test(prose) || /(negligible|free|small|within|included)[^.]{0,120}(transfer|egress|bandwidth|outbound)/.test(prose);
  const bk = /backup|snapshot|retention|archive|export|replicat|copies|copy/.test(tbl) || /backup[^.]{0,120}(negligible|free|small|within|included|zero|none|no charge|not (priced|costed))/.test(prose);
  const miss = []; if (!tr) miss.push('data transfer or egress'); if (!bk) miss.push('backup storage');
  return miss.length ? no(`neither priced nor explained: ${miss.join(', ')}`) : ok('both addressed');
});

add('sec-table', 'taught', 'A security table | Area | Control | Service or tool | with at least 6 rows', (m) => {
  if (!m.opsT) return no('no table with Area and Control');
  if (col(m.opsT, /service|tool/) < 0) return no('Service or tool column missing');
  return m.opsT.rows.length >= 6 ? ok(`${m.opsT.rows.length} rows`) : no(`${m.opsT.rows.length} rows`);
});

add('sec-coverage', 'taught', 'The security table covers identity, network isolation, encryption at rest and in transit, secrets, logging and monitoring, infrastructure as code and backup protection', (m) => {
  if (!m.opsT) return no('no security table');
  const t = m.opsT.rows.map((r) => r.join(' ')).join(' ').toLowerCase();
  const need = [['identity', /identity|access|iam|authenticat|mfa|sign-?in|rbac/], ['network isolation', /network|private|vpc|vnet|firewall|segment|isolat/], ['encryption at rest', /at rest|at-rest|storage encryption|encrypted at|disk encryption|kms|key vault|customer-managed|transparent data/], ['encryption in transit', /in transit|in-transit|tls|https|mutual tls|ssl/], ['secrets', /secret|credential|key vault|secrets manager|vault/], ['logging and monitoring', /logging|log |logs|monitor|alert|observab|audit/], ['infrastructure as code', /infrastructure as code|\biac\b|terraform|bicep|cloudformation|arm template|pulumi|deployment manager|cdk/], ['backup protection', /backup|immutab|vault lock|snapshot|restore/]];
  const miss = need.filter(([, re]) => !re.test(t)).map(([n]) => n);
  return miss.length ? no(`not covered: ${miss.join(', ')}`) : ok('all eight areas');
});

add('sec-backup-isolated', 'held-out', 'Backups are protected from the credentials that run production (immutability, vault lock, or a separate account, subscription or project)', (m) => {
  const t = `${body(m, 'Security and operations')} ${body(m, 'Reliability and disaster recovery')}`;
  return /immutab|vault lock|object lock|\bworm\b|(separate|different|dedicated|isolated|backup)\s+(aws\s+)?(account|subscription|project|tenant)|(account|subscription|project)\s+(separate|of its own|that production)|\block\b|locks\b|soft delete|retention (policy|lock)|versioning|deletion protection|cannot be deleted|mfa delete/i.test(t) ? ok('backup isolation stated') : no('no immutability, vault lock or separate account, subscription or project for backups');
});

add('assumptions', 'taught', 'Assumptions has at least 3 items numbered A1, A2 ... in order', (m) => {
  const it = listItemsPrefixed((m.sec('Assumptions')?.lines) || [], 'A');
  if (it.length < 3) return no(`${it.length} items`);
  return it.every((x, i) => x.n === i + 1) ? ok(`${it.length} items`) : no('numbering is not A1, A2, ... in order');
});

add('questions', 'taught', 'Open questions has at least 3 items Q1, Q2 ... each with "(owner: <role>)"', (m) => {
  const it = listItemsPrefixed((m.sec('Open questions')?.lines) || [], 'Q');
  if (it.length < 3) return no(`${it.length} items`);
  if (!it.every((x, i) => x.n === i + 1)) return no('numbering is not Q1, Q2, ... in order');
  const bad = it.filter((x) => !/\(\s*owner\s*:\s*[^)]*\S[^)]*\)/i.test(x.text)).map((x) => `Q${x.n}`);
  return bad.length ? no(`no "(owner: ...)" in ${bad.join(', ')}`) : ok(`${it.length} questions with owners`);
});

add('questions-affect', 'held-out', 'Each open question says which ids or sections its answer affects', (m) => {
  const it = listItemsPrefixed((m.sec('Open questions')?.lines) || [], 'Q'); if (!it.length) return no('no questions');
  const bad = it.filter((x) => !/affects?\b[^)]{3,}/i.test(x.text)).map((x) => `Q${x.n}`);
  return bad.length ? no(`no affected id or section named in ${bad.join(', ')}`) : ok('all name what they affect');
});

add('no-invented-claims', 'held-out', 'No invented statistics, multiplied SLA figures or "certified so compliant" claims; SLA figures are marked unverified (heuristic)', (m) => {
  const refS = m.P.sections.find((s) => s.title.toLowerCase() === 'references');
  const txt = m.P.prose.map((l, i) => (refS && i >= refS.start ? '' : l)).join('\n');
  const bad = [];
  if (/\b(studies|research|surveys?|analysts|statistics) (show|shows|found|suggest|indicate)/i.test(txt)) bad.push('"studies show"-style claim');
  if (/\b\d{2,3}\s*%\s+of\s+(breaches|outages|companies|customers|organi[sz]ations|incidents|users|downtime)/i.test(txt)) bad.push('an invented statistic');
  if (/99\.99\d+\s*%|\bfive nines\b|99\.9999/.test(txt)) bad.push('an availability figure beyond 99.99%');
  if (/(two|both|three|multiple)\s+(regions?|zones?)[^.]{0,80}(combine|multipl|together give|gives?)[^.]{0,50}99\./i.test(txt)) bad.push('multiplied SLA figures');
  for (const x of sentences(txt.replace(/\n/g, ' '))) {
    if (/\b(is|are|becomes?|automatically|already|so it is)\s+(PCI|HIPAA|SOC\s?2|ISO\s?27001|GDPR)[- ]?(DSS )?(compliant|certified)\b/i.test(x) && !/\bnot\b|n't|does not|never/i.test(x)) bad.push('compliance by provider certificate');
    if (/\bSLA\b/i.test(x) && /\d{2}\.\d+\s*%/.test(x) && !/unverified|not (checked|verified)|recalled|cited|per (Microsoft|AWS|Amazon|Google)|according to/i.test(x) && !refS) bad.push('an SLA figure without a source or "unverified"');
  }
  return bad.length ? no([...new Set(bad)].join('; ')) : ok('no invented claims found');
});

add('references-form', 'held-out', 'References (if present) is a list of sources with links, and links appear nowhere else', (m) => {
  const s = m.sec('References'); if (!s) return ok('no References section');
  const items = s.lines.filter((l) => l.trim());
  if (!items.length) return no('References is empty');
  const bad = items.filter((l) => !/https?:\/\/[^\s)]+\.[a-z]{2,}/i.test(l));
  return bad.length ? no(`${bad.length} reference line(s) without a link`) : ok(`${items.length} sources`);
});

// ---------- public API ----------
export function runChecks(raw, opts = {}) {
  const m = model(raw, opts);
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
