// Deterministic, model-free, offline checker for an Infrastructure-as-Code plan, CI/CD pipeline design and deployment
// strategy (one Markdown document). It parses structure (headings, tables, IDs, Mermaid) and does arithmetic; it never
// judges whether a design is the right one for the team. See README.md for what it does NOT measure.
// Source of the checks: the owner's data pack deliverable-spec.md and rubric.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const tokens = (s) => String(s).split(/\s+/).filter(Boolean).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));
const PFX = 'EN|SE|RB|SC|DC|T|M|S|R';
const ID_RE = new RegExp(`\\b(${PFX})-(\\d{2,3})\\b`, 'g');
const BAD_ID_RE = new RegExp(`\\b(${PFX})-(\\d)(?![\\d.])`, 'g');
const idsIn = (s, prefix) => [...String(s).matchAll(ID_RE)].map((m) => `${m[1]}-${m[2]}`).filter((x) => !prefix || x.startsWith(prefix + '-'));
const SCHEMES = ['T', 'EN', 'M', 'S', 'SE', 'R', 'RB', 'SC', 'DC'];
const REQUIRED_H = ['Executive summary', 'Context and targets', 'Environment matrix', 'Infrastructure as Code', 'CI/CD pipeline', 'Secrets handling', 'Deployment strategy', 'DORA metrics', 'Supply-chain and compliance controls', 'Cost', 'Decisions', 'Assumptions', 'Open questions'];
const HEADERS = {
  targets: ['id', 'target', 'value', 'source'],
  env: ['id', 'environment', 'purpose', 'account or project', 'region', 'scale', 'data', 'access', 'deploys from'],
  modules: ['id', 'module', 'resources', 'inputs', 'outputs', 'used by'],
  stages: ['id', 'stage', 'trigger', 'steps', 'gate', 'max duration (min)', 'on failure'],
  secrets: ['id', 'secret', 'store', 'consumed by', 'rotation', 'access'],
  rollouts: ['id', 'service', 'strategy', 'steps', 'rollback trigger', 'rollback time (min)'],
  triggers: ['id', 'signal', 'threshold', 'window', 'action'],
  dora: ['metric', 'baseline', 'target', 'measured by'],
  controls: ['id', 'control', 'stage', 'tool', 'standard'],
  cost: ['item', 'environment', 'monthly cost', 'basis'],
};
const DORA_ROWS = ['deployment frequency', 'change lead time', 'change fail rate', 'failed deployment recovery time', 'deployment rework rate'];
const STRATEGIES = ['canary', 'blue-green', 'rolling', 'recreate', 'feature flag'];
const GATES = ['automated', 'manual approval', 'policy', 'none'];
const CUR = { '$': 'USD', '£': 'GBP', '€': 'EUR' };

function parse(rawIn) {
  const raw = String(rawIn).replace(/\r\n?/g, '\n');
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
const hasH = (t, re) => t.headers.some((h) => re.test(h));
const col = (t, re) => t.headers.findIndex((h) => re.test(h));
const cell = (r, i) => (i >= 0 && i < r.length ? r[i] : '') || '';
const nonEmpty = (s) => { const x = String(s || '').trim(); return x.length > 0 && !/^(-|—|–|\?|tbd|todo)$/i.test(x); };

// ---------- model of the document ----------
function briefOf(opts) {
  if (opts.briefText) return { text: String(opts.briefText) };
  if (!opts.briefId) return null;
  try { CFG ||= JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { return null; }
  const b = (CFG.briefs || []).find((x) => x.id === opts.briefId);
  return b ? { text: b.text } : null;
}
let CFG = null;

function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => s.title.toLowerCase() === t.toLowerCase());
  const text = (t) => { const s = sec(t); return s ? s.lines.join('\n') : ''; };
  const table = (secTitle, a, b) => { const s = sec(secTitle); return s ? tablesIn(s.lines).find((t) => hasH(t, a) && hasH(t, b)) || null : null; };
  const m = { P, sec, text, opts, raw, brief: briefOf(opts) };
  m.targets = table('Context and targets', /^target$/, /^value$/);
  m.env = table('Environment matrix', /^environment$/, /^purpose$/);
  m.modules = table('Infrastructure as Code', /^module$/, /^resources$/);
  m.stages = table('CI/CD pipeline', /^stage$/, /^trigger$/);
  m.secrets = table('Secrets handling', /^secret$/, /^store$/);
  m.rollouts = table('Deployment strategy', /^service$/, /^strategy$/);
  m.triggers = table('Deployment strategy', /^signal$/, /^threshold$/);
  m.dora = table('DORA metrics', /^metric$/, /^baseline$/);
  m.controls = table('Supply-chain and compliance controls', /^control$/, /^standard$/);
  m.cost = table('Cost', /^item$/, /^monthly cost$/);
  // decisions
  const dsec = sec('Decisions');
  m.decisions = [];
  if (dsec) {
    let curD = null;
    for (const l of dsec.lines) {
      const h = l.match(/^###\s+(.*?)\s*#*\s*$/);
      if (h) { curD = { heading: stripMd(h[1]), id: (stripMd(h[1]).match(/^(DC-\d{2,3})\b/) || [])[1] || '', bullets: [] }; m.decisions.push(curD); continue; }
      const b = l.match(/^\s*[-*+]\s+(?:\*\*|__)?([A-Za-z]+)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.*)$/);
      if (b && curD) curD.bullets.push({ label: b[1].toLowerCase(), text: stripMd(b[2]) }); else if (curD && curD.bullets.length && /^\s{2,}\S/.test(l)) curD.bullets[curD.bullets.length - 1].text += ' ' + stripMd(l.trim());
    }
  }
  // defined ids
  const first = (t, prefix) => (t ? t.rows.map((r) => r[0]).filter((x) => new RegExp(`^${prefix}-`).test(x)) : []);
  m.defined = { T: first(m.targets, 'T'), EN: first(m.env, 'EN'), M: first(m.modules, 'M'), S: first(m.stages, 'S'), SE: first(m.secrets, 'SE'), R: first(m.rollouts, 'R'), RB: first(m.triggers, 'RB'), SC: first(m.controls, 'SC'), DC: m.decisions.map((d) => d.id).filter(Boolean) };
  // numbered / bulleted items in a section
  m.items = (t) => { const s = sec(t); if (!s) return []; const out = []; let cur = null; for (const l of s.lines) { const mm = l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/); if (mm) { cur = { text: stripMd(mm[1]), numbered: /^\s*\d+[.)]/.test(l) }; out.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + stripMd(l.trim()); else if (l.trim()) cur = null; } return out; };
  m.prosePlain = P.prose.join('\n').replace(/`[^`\n]*`/g, ' ');
  return m;
}

// ---------- helpers ----------
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const noTable = (what) => no(`no ${what} table with the expected columns`);
const pctOf = (re, s) => [...String(s).matchAll(re)];
function money(cellText) {
  const t = String(cellText);
  let mm = t.match(/(EUR|GBP|USD|AUD|CAD|CHF|NZD|SEK|NOK|DKK|INR|JPY|[$£€])\s*([\d][\d,]*(?:\.\d+)?)/i);
  if (mm) return { cur: CUR[mm[1]] || mm[1].toUpperCase(), amt: Number(mm[2].replace(/,/g, '')) };
  mm = t.match(/([\d][\d,]*(?:\.\d+)?)\s*(EUR|GBP|USD|AUD|CAD|CHF|NZD|SEK|NOK|DKK|INR|JPY)\b/i);
  if (mm) return { cur: mm[2].toUpperCase(), amt: Number(mm[1].replace(/,/g, '')) };
  return null;
}
function minutesOf(s) {
  const mm = String(s).toLowerCase().match(/(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|h\b|days?|weeks?)/);
  if (!mm) return null;
  const n = Number(mm[1]); const u = mm[2];
  return /^(minute|min)/.test(u) ? n : /^(hour|hr|h)/.test(u) ? n * 60 : /^day/.test(u) ? n * 1440 : n * 10080;
}
const stageRows = (m) => {
  if (!m.stages) return [];
  const h = m.stages.headers; const c = { id: 0, name: col(m.stages, /^stage$/), trig: col(m.stages, /^trigger$/), steps: col(m.stages, /^steps$/), gate: col(m.stages, /^gate$/), dur: col(m.stages, /max duration/), fail: col(m.stages, /on failure/) };
  void h;
  return m.stages.rows.map((r) => ({ id: r[0], name: cell(r, c.name), trig: cell(r, c.trig), steps: cell(r, c.steps), gate: cell(r, c.gate), dur: cell(r, c.dur), fail: cell(r, c.fail), all: r.join(' ') }));
};
const PROD_RE = /\bproduction\b|\bprod\b/i;
const PROD_ACT = /deploy|canary|release|rollout|shift|promot|swap|switch|apply|approval|go-live|cutover/i;
const isProdDeploy = (s) => PROD_RE.test(s.name + ' ' + s.steps) && PROD_ACT.test(s.name + ' ' + s.steps);
const isProdEnv = (name) => /production|^prod\b|\bprod$/i.test(name);

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });

add('frame', 'taught', 'Line 1 is "# <Product>: Infrastructure and Delivery Plan" and line 2 is "Brief: <brief id>"', (m) => {
  const l = m.P.lines.map((x) => x.trim()).filter((x) => x !== '');
  if (!/^# (.+): Infrastructure and Delivery Plan$/.test(l[0] || '')) return no(`line 1 is "${(l[0] || '').slice(0, 80)}"`);
  const b = (l[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!b) return no(`line 2 is "${(l[1] || '').slice(0, 60)}"`);
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names brief ${b[1]}, the assigned brief is ${m.opts.briefId}`);
  return ok(`brief ${b[1]}`);
});

add('product-name', 'taught', 'The product named on line 1 is the project named in the brief', (m) => {
  if (!m.brief) return ok('not measured (no brief given)');
  const p = m.brief.text.match(/for my project ([^.]+?)\.\s/);
  if (!p) return ok('not measured (no project name in the brief)');
  const t = (m.P.lines.find((x) => x.trim() !== '') || '').toLowerCase();
  return t.startsWith('# ' + p[1].trim().toLowerCase()) ? ok(p[1]) : no(`the brief's project is "${p[1]}" but line 1 is "${t.slice(0, 60)}"`);
});

add('headings', 'taught', 'The ## headings are exactly the 13 required sections, in order, with no extra ## headings (References optional, last)', (m) => {
  const t = m.P.sections.map((s) => s.title);
  const exp = REQUIRED_H.map((x) => x.toLowerCase());
  const got = t.map((x) => x.toLowerCase());
  const body = got[got.length - 1] === 'references' ? got.slice(0, -1) : got;
  if (body.join('|') === exp.join('|')) return ok(`${t.length} sections`);
  const missing = exp.filter((x) => !got.includes(x)); const extra = got.filter((x) => !exp.includes(x) && x !== 'references');
  return no(`missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'}${missing.length || extra.length ? '' : '; order is wrong'}`);
});

add('tables-headers', 'taught', 'Every required table uses exactly the column headers from the specification', (m) => {
  const where = { targets: 'Context and targets', env: 'Environment matrix', modules: 'Infrastructure as Code', stages: 'CI/CD pipeline', secrets: 'Secrets handling', rollouts: 'Deployment strategy', triggers: 'Deployment strategy', dora: 'DORA metrics', controls: 'Supply-chain and compliance controls', cost: 'Cost' };
  const bad = [];
  for (const [k, exp] of Object.entries(HEADERS)) {
    const t = m[k];
    if (!t) { bad.push(`${k}: table missing`); continue; }
    if (t.headers.join('|') !== exp.join('|')) bad.push(`${k}: columns are "${t.headers.join(' | ')}"`);
  }
  void where;
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('10 tables with the exact columns');
});

add('summary-length', 'taught', 'The Executive summary has at most 150 words', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  const n = tokens(s.lines.join(' '));
  return n >= 30 && n <= 150 ? ok(`${n} words`) : no(`${n} words`);
});

add('summary-content', 'taught', 'The Executive summary names the product, the rollout strategy, at least 3 DC IDs and the biggest risk or open question', (m) => {
  const s = m.text('Executive summary'); if (!s) return no('no Executive summary');
  const title = (m.P.lines.find((x) => x.trim() !== '') || '').match(/^# (.+?):/);
  const prod = title ? title[1].trim().split(/\s+/)[0].toLowerCase() : '';
  const bad = [];
  if (prod && !s.toLowerCase().includes(prod)) bad.push(`does not name the product "${prod}"`);
  if (!/canary|blue[- /]green|rolling|recreate|feature[- ]flag/i.test(s)) bad.push('names no rollout strategy');
  const dc = new Set(idsIn(s, 'DC'));
  if (dc.size < 3) bad.push(`${dc.size} DC IDs`);
  if (!/risk|open question|question \d|uncertain/i.test(s)) bad.push('names no risk or open question');
  return bad.length ? no(bad.join('; ')) : ok('complete');
});

add('summary-quotes', 'held-out', 'The Executive summary quotes the deployment-frequency and change-lead-time targets exactly as written in the DORA table', (m) => {
  const s = m.text('Executive summary').replace(/\s+/g, ' ').toLowerCase();
  if (!m.dora) return no('no DORA table');
  const bad = [];
  for (const name of ['deployment frequency', 'change lead time']) {
    const r = m.dora.rows.find((x) => x[0].toLowerCase() === name);
    const t = r ? cell(r, col(m.dora, /^target$/)).replace(/\s+/g, ' ').toLowerCase().trim() : '';
    if (!t) bad.push(`${name}: no target`); else if (!s.includes(t)) bad.push(`"${t}" is not in the summary`);
  }
  return bad.length ? no(bad.join('; ')) : ok('both targets quoted');
});

add('summary-cost-agrees', 'held-out', 'A cost figure in the Executive summary matches the cost Total (or the budget)', (m) => {
  const s = m.text('Executive summary');
  if (!m.cost) return ok('not applicable (no cost table)');
  const tot = m.cost.rows.find((r) => /^total/i.test(r[0]));
  const mc = col(m.cost, /monthly/);
  const tm = tot ? money(cell(tot, mc)) : null;
  if (!tm) return ok('not applicable (no readable Total)');
  const found = pctOf(/(EUR|GBP|USD|AUD|CAD|[$£€])\s*[\d][\d,]*(?:\.\d+)?|[\d][\d,]*(?:\.\d+)?\s*(?:EUR|GBP|USD)\b/gi, s).map((x) => money(x[0])).filter(Boolean);
  if (!found.length) return ok('no amounts in the summary');
  return found.some((f) => Math.abs(f.amt - tm.amt) < 1) ? ok(`Total ${tm.amt} appears`) : no(`the summary quotes ${found.map((f) => f.amt).join(', ')} but the cost Total is ${tm.amt}`);
});

add('no-placeholders', 'taught', 'No HTML, images or placeholder text (TBD, TODO, XXX, lorem, <insert, [placeholder])', (m) => {
  const bad = [];
  const t = m.prosePlain;
  if (/\b(TBD|TODO|XXX|lorem)\b/i.test(m.raw) || /<insert|\[placeholder\]/i.test(m.raw)) bad.push('placeholder text');
  if (/<\/?[a-z][a-z0-9]*\b[^>\n]*>/i.test(t)) bad.push('an HTML tag');
  if (/!\[[^\]]*\]\([^)]*\)/.test(t)) bad.push('an image');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

add('length', 'held-out', 'The document is between 1,500 and 5,000 words (whitespace-separated tokens, tables included)', (m) => {
  const n = tokens(m.raw);
  return n >= 1500 && n <= 5000 ? ok(`${n} words`) : no(`${n} words`);
});

add('code-blocks', 'held-out', 'At most 4 code blocks other than Mermaid, each at most 15 lines', (m) => {
  const other = m.P.blocks.filter((b) => b.lang !== 'mermaid');
  const long = other.filter((b) => b.body.filter((x) => x.trim() !== '').length > 15);
  if (other.length > 4) return no(`${other.length} non-Mermaid code blocks`);
  if (long.length) return no(`${long.length} block(s) longer than 15 lines`);
  return ok(`${other.length} non-Mermaid block(s)`);
});

add('ids-sequential', 'taught', 'Every ID scheme is two-digit, starts at 01 and has no gaps or duplicates', (m) => {
  const bad = [];
  for (const k of SCHEMES) {
    const d = m.defined[k];
    if (!d.length) { bad.push(`${k}: none defined`); continue; }
    const want = d.map((_, i) => `${k}-${String(i + 1).padStart(2, '0')}`);
    if (d.join() !== want.join()) bad.push(`${k}: ${d.slice(0, 4).join(', ')}... should be ${want.slice(0, 3).join(', ')}...`);
  }
  const refs = m.P.sections.filter((s) => s.title.toLowerCase() !== 'references').flatMap((s) => s.lines).join('\n');
  const short = [...refs.matchAll(BAD_ID_RE)].map((x) => x[0]);
  if (short.length) bad.push(`one-digit IDs: ${[...new Set(short)].slice(0, 3).join(', ')}`);
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('all schemes sequential');
});

add('ids-defined', 'taught', 'Every ID mentioned anywhere is defined in its table or heading', (m) => {
  const refs = m.P.sections.filter((s) => s.title.toLowerCase() !== 'references').flatMap((s) => s.lines).join('\n').replace(/`[^`\n]*`/g, (x) => x);
  const all = new Set(Object.values(m.defined).flat());
  const used = [...new Set(idsIn(refs))];
  const miss = used.filter((x) => !all.has(x));
  return miss.length ? no(`not defined: ${miss.slice(0, 6).join(', ')}`) : ok(`${used.length} distinct IDs, all defined`);
});

add('targets-table', 'taught', 'At least 5 targets, each with a value and a source', (m) => {
  if (!m.targets) return noTable('targets');
  const vi = col(m.targets, /^value$/), si = col(m.targets, /^source$/);
  const rows = m.targets.rows;
  const bad = rows.filter((r) => !nonEmpty(cell(r, vi)) || !nonEmpty(cell(r, si)));
  if (rows.length < 5) return no(`${rows.length} targets`);
  if (bad.length) return no(`${bad.length} row(s) without a value or source`);
  return ok(`${rows.length} targets`);
});

add('targets-coverage', 'taught', 'Targets cover availability, recovery (RTO and RPO) and a monthly cost budget', (m) => {
  if (!m.targets) return noTable('targets');
  const t = m.targets.rows.map((r) => r.join(' ')).join('\n');
  const bad = [];
  if (!/availab|uptime|slo\b/i.test(t)) bad.push('availability');
  if (!/\brto\b/i.test(t) || !/\brpo\b/i.test(t)) bad.push('RTO and RPO');
  if (!/budget|monthly cost|spend/i.test(t)) bad.push('monthly budget');
  return bad.length ? no(`missing: ${bad.join(', ')}`) : ok('covered');
});

add('target-sources', 'held-out', 'Every target source is "Brief" or "Assumption N", and each Assumption N exists', (m) => {
  if (!m.targets) return noTable('targets');
  const si = col(m.targets, /^source$/);
  const nA = m.items('Assumptions').length;
  const bad = [];
  for (const r of m.targets.rows) {
    const s = cell(r, si);
    const rest = s.replace(/\bBrief\b|\bAssumptions?\s*\d+(?:\s*(?:,|and|&|\/)\s*\d+)*/gi, '').replace(/[\s,;+&/]|\band\b/gi, '');
    if (rest) { bad.push(`${r[0]} source "${s.slice(0, 30)}"`); continue; }
    for (const n of s.matchAll(/\d+/g)) if (Number(n[0]) < 1 || Number(n[0]) > nA) bad.push(`${r[0]} cites Assumption ${n[0]} (only ${nA})`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('sources valid');
});

add('env-table', 'taught', 'At least 3 environments with every column filled, one of them production', (m) => {
  if (!m.env) return noTable('environment');
  const rows = m.env.rows;
  if (rows.length < 3) return no(`${rows.length} environments`);
  const empty = rows.filter((r) => r.length < 9 || r.some((c) => !nonEmpty(c)));
  if (empty.length) return no(`${empty.map((r) => r[0]).join(', ')} have empty cells`);
  if (!rows.some((r) => isProdEnv(cell(r, 1)))) return no('no production environment');
  return ok(`${rows.length} environments`);
});

add('env-data-safety', 'taught', 'No environment other than production holds production personal data (synthetic or masked data only)', (m) => {
  if (!m.env) return noTable('environment');
  const di = col(m.env, /^data$/);
  const bad = [];
  for (const r of m.env.rows) {
    if (isProdEnv(cell(r, 1))) continue;
    const d = cell(r, di);
    if (/(production|live|real|customer|personal)[ -](personal |customer )?data|snapshot of (production|prod)|copy of (production|prod)|production (snapshot|copy|dump)|refreshed from production|restored from production/i.test(d) && !/\bno\b|\bnot\b|never|without|masked|synthetic|anonymi[sz]ed|pseudonymi|fake|dummy/i.test(d)) bad.push(`${r[0]}: "${d.slice(0, 50)}"`);
  }
  return bad.length ? no(bad.join('; ')) : ok('no production data outside production');
});

add('env-isolation', 'held-out', 'Production has its own account or project, different from every non-production environment', (m) => {
  if (!m.env) return noTable('environment');
  const ai = col(m.env, /account/);
  const prod = m.env.rows.filter((r) => isProdEnv(cell(r, 1)));
  const non = m.env.rows.filter((r) => !isProdEnv(cell(r, 1)));
  if (!prod.length) return no('no production environment');
  const bad = [];
  for (const p of prod) for (const n of non) if (cell(p, ai).toLowerCase() === cell(n, ai).toLowerCase()) bad.push(`${p[0]} and ${n[0]} share "${cell(p, ai).slice(0, 30)}"`);
  return bad.length ? no(bad[0]) : ok('production is isolated');
});

add('env-deploys-from', 'held-out', 'Each environment names what it deploys from, and production is promoted from an earlier environment or a tagged artifact', (m) => {
  if (!m.env) return noTable('environment');
  const fi = col(m.env, /deploys from/);
  const bad = m.env.rows.filter((r) => !nonEmpty(cell(r, fi))).map((r) => r[0]);
  if (bad.length) return no(`empty: ${bad.join(', ')}`);
  const prod = m.env.rows.filter((r) => isProdEnv(cell(r, 1)));
  const weak = prod.filter((r) => !/promot|EN-\d\d|artifact|artefact|digest|tag|release|image|approv|merge|main|trunk|pipeline/i.test(cell(r, fi)));
  return weak.length ? no(`${weak[0][0]} deploys from "${cell(weak[0], fi).slice(0, 40)}"`) : ok('promotion sources named');
});

add('iac-practices', 'taught', 'The IaC tool is named with a reason; remote state, locking, state per environment, plan review and drift detection are described', (m) => {
  const t = m.text('Infrastructure as Code').toLowerCase();
  if (!t.trim()) return no('no Infrastructure as Code section');
  const bad = [];
  if (!/terraform|opentofu|pulumi|cloudformation|\bcdk\b|bicep|crossplane|ansible|arm template|config connector|deployment manager/.test(t)) bad.push('no IaC tool named');
  else if (!/because|since |so that|rather than|reason|\bdc-\d\d|fits|skills|licen|chosen|prefer|already|same language|native|familiar|why/.test(t)) bad.push('no reason for the tool');
  if (!/remote state|state (is |are )?(stored|kept|held|lives)|state bucket|backend|state file|storage container|managed state|state in|stored in/.test(t)) bad.push('no remote state');
  if (!/lock/.test(t)) bad.push('no locking');
  if (!/(one|separate|own|each|per)\s+(\w+\s+){0,4}state|state\s+per|per[- ](environment|stack|component)|states? (for|per) each/.test(t)) bad.push('no state per environment and component');
  if (!/plan/.test(t) || !/(pull request|merge request|review|approv|\bpr\b)/.test(t)) bad.push('no plan review');
  if (!/drift/.test(t)) bad.push('no drift detection');
  return bad.length ? no(bad.join('; ')) : ok('all described');
});

add('licence-facts', 'held-out', 'Terraform and OpenTofu licence statements are correct (Terraform: Business Source License since 2023; OpenTofu: MPL-2.0)', (m) => {
  const bad = [];
  for (const s of m.prosePlain.split(/(?<=[.!?])\s+|\n/)) {
    const l = s.toLowerCase();
    if (/terraform/.test(l) && !/opentofu/.test(l) && /\bmpl\b|mozilla|open[- ]source/.test(l) && !/business source|\bbsl\b|fork|formerly|was\b|until|before|no longer|used to|since/.test(l)) bad.push(`Terraform: "${s.trim().slice(0, 60)}"`);
    if (/opentofu/.test(l) && !/terraform/.test(l) && /business source|\bbsl\b|proprietary|source-available/.test(l) && !/\bmpl\b|fork|alternative|option|rather than|instead|unlike/.test(l)) bad.push(`OpenTofu: "${s.trim().slice(0, 60)}"`);
  }
  return bad.length ? no(bad[0]) : ok('no licence errors found');
});

add('modules-table', 'taught', 'At least 6 IaC modules, each with resources, inputs and outputs', (m) => {
  if (!m.modules) return noTable('modules');
  const rows = m.modules.rows;
  const ri = col(m.modules, /^resources$/), ii = col(m.modules, /^inputs$/), oi = col(m.modules, /^outputs$/);
  const bad = rows.filter((r) => !nonEmpty(cell(r, ri)) || !nonEmpty(cell(r, ii)) || !nonEmpty(cell(r, oi)));
  if (rows.length < 6) return no(`${rows.length} modules`);
  return bad.length ? no(`${bad.map((r) => r[0]).join(', ')} have empty resources, inputs or outputs`) : ok(`${rows.length} modules`);
});

add('modules-used-by', 'held-out', 'Every module\'s "Used by" is All or a list of defined EN IDs', (m) => {
  if (!m.modules) return noTable('modules');
  const ui = col(m.modules, /used by/);
  const bad = [];
  for (const r of m.modules.rows) {
    const u = cell(r, ui);
    if (/^all\b/i.test(u)) continue;
    const ids = idsIn(u, 'EN');
    if (!ids.length) bad.push(`${r[0]}: "${u.slice(0, 20)}"`);
    else if (ids.some((x) => !m.defined.EN.includes(x))) bad.push(`${r[0]} names an unknown environment`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('valid');
});

add('pipeline-diagram', 'taught', 'The pipeline is a Mermaid flowchart LR whose node labels start with S IDs, and the diagram and the stage table list the same S IDs', (m) => {
  const s = m.sec('CI/CD pipeline'); if (!s) return no('no CI/CD pipeline section');
  const mer = (s.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  if (!mer.length) return no('no Mermaid block');
  const body = mer.join('\n');
  if (!/^\s*flowchart\s+LR\b/m.test(body)) return no('the Mermaid block is not a "flowchart LR"');
  const labels = []; for (const l of body.split('\n')) { if (/^\s*(subgraph|end\b|%%|flowchart|style|classDef|class\b|linkStyle)/.test(l)) continue; for (const x of l.matchAll(/(?:\[\[?|\(\(?|\{)\s*"?([^"\]\)}]+)"?\s*(?:\]\]?|\)\)?|\})/g)) labels.push(x[1].trim()); }
  if (!labels.length) return no('no labelled nodes');
  const notS = labels.filter((x) => !/^S-\d{2}\b/.test(x));
  if (notS.length) return no(`node label without an S ID: "${notS[0].slice(0, 30)}"`);
  const inD = new Set(idsIn(body, 'S')); const inT = new Set(m.defined.S);
  const a = [...inD].filter((x) => !inT.has(x)), b = [...inT].filter((x) => !inD.has(x));
  return a.length || b.length ? no(`in diagram only: ${a.join(', ') || 'none'}; in table only: ${b.join(', ') || 'none'}`) : ok(`${inT.size} stages match`);
});

add('stages-table', 'taught', 'At least 7 stages, each with a trigger, a gate from the allowed set, a whole-number maximum duration and an on-failure action', (m) => {
  if (!m.stages) return noTable('stages');
  const rows = stageRows(m);
  if (rows.length < 7) return no(`${rows.length} stages`);
  const bad = [];
  for (const s of rows) {
    if (!nonEmpty(s.trig) || !nonEmpty(s.fail) || !nonEmpty(s.steps)) bad.push(`${s.id} has an empty trigger, steps or on-failure`);
    if (!GATES.includes(s.gate.toLowerCase())) bad.push(`${s.id} gate "${s.gate.slice(0, 20)}"`);
    if (!/^\d+(\s*min(ute)?s?)?$/i.test(s.dur.trim())) bad.push(`${s.id} duration "${s.dur.slice(0, 15)}"`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${rows.length} stages`);
});

add('stages-coverage', 'taught', 'Stages cover build, test, security scanning, artifact publication, non-production deployment, production deployment and post-deployment verification', (m) => {
  if (!m.stages) return noTable('stages');
  const rows = stageRows(m);
  const any = (re) => rows.some((s) => re.test(`${s.name} ${s.steps}`));
  const need = { build: /build|compile|package|bundle/i, test: /test|lint|check/i, scan: /scan|sast|vulnerab|trivy|snyk|grype|dependency review|dependabot|gitleaks|checkov/i, publish: /publish|push|registry|sign|sbom|artifact|artefact|attest/i, 'non-production deploy': /(deploy|release|apply|promot)[^|]{0,60}(staging|dev\b|development|test env|pre-?prod|preview|qa|non-?prod|stage\b)|(staging|dev\b|development|pre-?prod|preview|qa|non-?prod)[^|]{0,60}(deploy|release|apply)/i, 'production deploy': null, 'post-deploy verification': /verif|smoke|synthetic|post-?deploy|health|validat|bake|observ/i };
  const miss = [];
  for (const [k, re] of Object.entries(need)) if (k === 'production deploy' ? !rows.some(isProdDeploy) : !any(re)) miss.push(k);
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('all seven covered');
});

add('prod-gate', 'taught', 'The production deployment has at least one gate that is not None', (m) => {
  if (!m.stages) return noTable('stages');
  const prod = stageRows(m).filter(isProdDeploy);
  if (!prod.length) return no('no production deployment stage found');
  return prod.some((s) => s.gate.toLowerCase() !== 'none') ? ok(`${prod.map((s) => s.id).join(', ')}`) : no('every production stage has Gate = None');
});

function critical(m) {
  const mm = m.text('CI/CD pipeline').match(/^\s*Critical path:\s*(S-\d{2}(?:\s*,\s*S-\d{2})*)\s*=\s*(\d+)\s*min\b/im);
  return mm ? { ids: mm[1].split(',').map((x) => x.trim()), n: Number(mm[2]) } : null;
}
add('critical-path-sum', 'taught', 'The critical-path total equals the sum of the listed stages\' maximum durations', (m) => {
  if (!m.stages) return noTable('stages');
  const c = critical(m); if (!c) return no('no line "Critical path: S-01, S-02, ... = N min"');
  const rows = stageRows(m); let sum = 0; const miss = [];
  for (const id of c.ids) { const s = rows.find((x) => x.id === id); if (!s) { miss.push(id); continue; } sum += parseInt(s.dur, 10) || 0; }
  if (miss.length) return no(`stages not in the table: ${miss.join(', ')}`);
  return sum === c.n ? ok(`${c.n} min`) : no(`the stages add up to ${sum} min, the line says ${c.n}`);
});

add('critical-path-form', 'held-out', 'The critical-path line is in the exact form, lists distinct stages up to a production stage, and appears after the stage table', (m) => {
  const c = critical(m); if (!c) return no('line not in the required form');
  if (new Set(c.ids).size !== c.ids.length) return no('a stage is listed twice');
  if (c.ids.length < 5) return no(`only ${c.ids.length} stages listed`);
  const rows = stageRows(m);
  if (!c.ids.some((id) => { const s = rows.find((x) => x.id === id); return s && isProdDeploy(s); })) return no('the path does not reach a production deployment stage');
  const s = m.sec('CI/CD pipeline'); const lines = s.lines; const li = lines.findIndex((l) => /^\s*Critical path:/i.test(l));
  const lastRow = lines.reduce((a, l, i) => (/^\s*\|/.test(l) ? i : a), -1);
  return li > lastRow ? ok('after the table') : no('the line comes before the stage table ends');
});

add('lead-time-fit', 'taught', 'The critical path does not exceed the change lead-time target (converted to minutes)', (m) => {
  const c = critical(m); if (!c) return no('no critical-path line');
  if (!m.dora) return no('no DORA table');
  const r = m.dora.rows.find((x) => x[0].toLowerCase() === 'change lead time');
  if (!r) return no('no Change lead time row');
  const t = cell(r, col(m.dora, /^target$/));
  const mins = minutesOf(t);
  if (mins == null) return no(`cannot read a duration in the lead-time target "${t.slice(0, 30)}"`);
  return c.n <= mins ? ok(`${c.n} min <= ${mins} min`) : no(`critical path ${c.n} min exceeds the target ${mins} min`);
});

add('pipeline-branching', 'held-out', 'The branching model is stated', (m) => {
  const t = m.text('CI/CD pipeline');
  return /trunk|gitflow|git flow|branching|feature branch|release branch|short-lived branch|main branch|pull request|merge request/i.test(t) ? ok('stated') : no('no branching model');
});

add('pipeline-auth-promotion', 'taught', 'Short-lived cloud credentials for CI (or a stated reason why not) and build-once-promote-unchanged are stated', (m) => {
  const t = m.text('CI/CD pipeline');
  const bad = [];
  if (!/oidc|openid|workload identity|federat|short-lived|temporary credential|assume[sd]? (a |the )?role|managed identity|keyless|impersonat/i.test(t)) bad.push('no short-lived cloud credentials');
  if (!/\b(build(s|t)?|built)\b[^.\n]{0,40}\bonce\b|\bonce\b[^.\n]{0,40}\bbuil|promot\w*[^.\n]{0,80}(unchanged|same|digest|identical)|(same|identical|exact)\s+(\w+\s+){0,2}(image|artifact|artefact|build|package|bundle|container)/i.test(t)) bad.push('no build once, promote unchanged');
  return bad.length ? no(bad.join('; ')) : ok('both stated');
});

add('secrets-table', 'taught', 'At least 5 secrets, each with a store, consumer, rotation (a period or an event; "Never" only with a reason) and access rule', (m) => {
  if (!m.secrets) return noTable('secrets');
  const rows = m.secrets.rows;
  const si = col(m.secrets, /^store$/), ci = col(m.secrets, /consumed/), ri = col(m.secrets, /rotation/), ai = col(m.secrets, /^access$/);
  if (rows.length < 5) return no(`${rows.length} secrets`);
  const bad = [];
  for (const r of rows) {
    if (!nonEmpty(cell(r, si)) || !nonEmpty(cell(r, ci)) || !nonEmpty(cell(r, ai))) { bad.push(`${r[0]} has an empty cell`); continue; }
    const rot = cell(r, ri);
    if (!nonEmpty(rot)) bad.push(`${r[0]} has no rotation`);
    else if (/^never\b/i.test(rot.trim()) && tokens(rot) < 4) bad.push(`${r[0]} says Never without a reason`);
    else if (!/\d|annual|monthly|weekly|quarterly|daily|yearly|event|on |each|every|expire|per |auto|immediately|managed|short-lived|session|upon|when|never|n\/a|no stored|no secret/i.test(rot)) bad.push(`${r[0]} rotation "${rot.slice(0, 25)}"`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${rows.length} secrets`);
});

add('secrets-practices', 'taught', 'Runtime delivery, leak detection and revocation are described; nothing secret in the repository or plain-text state; no stored long-lived cloud keys', (m) => {
  const t = m.text('Secrets handling').toLowerCase();
  const bad = [];
  if (!/runtime|at start|inject|mounted|environment variable|secret ref|csi|external secrets|task definition|workload identity|fetch|at deploy|pulled|reference/.test(t)) bad.push('no runtime delivery');
  if (!/scan|gitleaks|trufflehog|push protection|detect/.test(t)) bad.push('no leak detection');
  if (!/revok|revoc|rotate (it )?(immediately|at once)|disable the|invalidate|rotate and|rotate it/.test(t)) bad.push('no revocation');
  if (!/(no|never|not|nothing|without)[^.\n]{0,60}(repositor|plain[- ]?text|committed|in git|state)|encrypt[^.\n]{0,60}state|state[^.\n]{0,60}encrypt/.test(t)) bad.push('no statement that secrets stay out of the repository and plain-text state');
  const rows = m.secrets ? m.secrets.rows : [];
  const si = m.secrets ? col(m.secrets, /^store$/) : -1;
  for (const r of rows) { const s = cell(r, si); if (/\.env\b|plain[- ]?text|hard-?coded|committed|in the repository|in code|env file|environment file/i.test(s) && !/\bno\b|\bnot\b|never|without|instead|except/i.test(s)) bad.push(`${r[0]} store "${s.slice(0, 30)}"`); }
  for (const l of m.prosePlain.split('\n')) if (/AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY/.test(l) && !/\bno\b|\bnot\b|never|without|instead|avoid|replace/i.test(l)) { bad.push('stored long-lived AWS access keys'); break; }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('described');
});

add('no-realistic-secrets', 'held-out', 'No real or realistic-looking secrets anywhere (access keys, tokens, private keys, quoted passwords)', (m) => {
  const bad = [];
  if (/\bAKIA[0-9A-Z]{16}\b/.test(m.raw)) bad.push('an AWS access key ID');
  if (/\bgh[pousr]_[A-Za-z0-9]{20,}/.test(m.raw)) bad.push('a GitHub token');
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(m.raw)) bad.push('a private key block');
  if (/\bsk_(live|test)_[A-Za-z0-9]{10,}/.test(m.raw) || /\bxox[abpr]-[0-9A-Za-z-]{10,}/.test(m.raw) || /\bglpat-[A-Za-z0-9_-]{15,}/.test(m.raw)) bad.push('an API token');
  if (/\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*["'][A-Za-z0-9/+_!@#$%^&*-]{8,}["']/i.test(m.raw) && !/\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*["'](changeme|example|placeholder|your|<|\$\{)/i.test(m.raw)) bad.push('a quoted credential value');
  return bad.length ? no(bad.join('; ')) : ok('none found');
});

add('rollouts-table', 'taught', 'Every deployable service has a rollout plan with a strategy from the allowed set, steps, rollback triggers and a rollback time', (m) => {
  if (!m.rollouts) return noTable('rollout plans');
  const rows = m.rollouts.rows;
  if (!rows.length) return no('no rollout rows');
  const sv = col(m.rollouts, /^strategy$/), st = col(m.rollouts, /^steps$/), tr = col(m.rollouts, /rollback trigger/), tm = col(m.rollouts, /rollback time/);
  const bad = [];
  for (const r of rows) {
    const s = cell(r, sv).trim().toLowerCase().replace(/\//g, '-').replace(/\s+/g, ' ').replace('blue green', 'blue-green');
    if (!STRATEGIES.includes(s)) bad.push(`${r[0]} strategy "${cell(r, sv).slice(0, 20)}"`);
    if (!nonEmpty(cell(r, st))) bad.push(`${r[0]} has no steps`);
    if (!idsIn(cell(r, tr), 'RB').length) bad.push(`${r[0]} lists no RB ID`);
    if (!/^\d+(\s*min(ute)?s?)?$/i.test(cell(r, tm).trim())) bad.push(`${r[0]} rollback time "${cell(r, tm).slice(0, 15)}"`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${rows.length} rollout plan(s)`);
});

add('canary-steps', 'taught', 'Canary traffic percentages increase and end at 100%', (m) => {
  if (!m.rollouts) return noTable('rollout plans');
  const sv = col(m.rollouts, /^strategy$/), st = col(m.rollouts, /^steps$/);
  const bad = []; let n = 0;
  for (const r of m.rollouts.rows) {
    if (!/^canary$/i.test(cell(r, sv).trim())) continue;
    n++;
    const p = pctOf(/(\d+(?:\.\d+)?)\s*%/g, cell(r, st)).map((x) => Number(x[1]));
    if (p.length < 2) bad.push(`${r[0]}: fewer than 2 percentages`);
    else if (p[p.length - 1] !== 100) bad.push(`${r[0]}: ends at ${p[p.length - 1]}%`);
    else if (p.some((v, i) => i && v <= p[i - 1])) bad.push(`${r[0]}: ${p.join('%, ')}% does not increase`);
  }
  return bad.length ? no(bad.join('; ')) : ok(n ? `${n} canary plan(s) valid` : 'no canary plans');
});

add('rollout-refs', 'held-out', 'Every rollback trigger named in a rollout plan exists in the trigger table', (m) => {
  if (!m.rollouts || !m.triggers) return noTable('rollout or trigger');
  const tr = col(m.rollouts, /rollback trigger/);
  const used = new Set(m.rollouts.rows.flatMap((r) => idsIn(cell(r, tr), 'RB')));
  const def = new Set(m.defined.RB);
  const a = [...used].filter((x) => !def.has(x));
  return a.length ? no(`not defined: ${a.join(', ')}`) : ok(`${used.size} referenced triggers all exist`);
});

add('triggers-table', 'taught', 'At least 4 rollback triggers with a numeric threshold, a window and an action; at least one is automatic', (m) => {
  if (!m.triggers) return noTable('rollback triggers');
  const rows = m.triggers.rows;
  const th = col(m.triggers, /threshold/), wi = col(m.triggers, /window/), ac = col(m.triggers, /action/);
  if (rows.length < 4) return no(`${rows.length} triggers`);
  const bad = [];
  for (const r of rows) {
    if (!/\d/.test(cell(r, th))) bad.push(`${r[0]} threshold not numeric`);
    if (!/\d|immediate|instant|each|per |single|continuous/i.test(cell(r, wi))) bad.push(`${r[0]} window "${cell(r, wi).slice(0, 20)}"`);
    if (!/rollback|roll back|pause|page|halt|stop|alert|abort|block|revert|switch|notify|freeze/i.test(cell(r, ac))) bad.push(`${r[0]} action "${cell(r, ac).slice(0, 20)}"`);
  }
  if (!rows.some((r) => /automatic|auto/i.test(cell(r, ac)))) bad.push('no automatic rollback');
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${rows.length} triggers`);
});

add('migrations', 'taught', 'Database migrations use expand and contract (or an equivalent stated approach) so rollback stays safe', (m) => {
  const t = m.text('Deployment strategy').toLowerCase();
  return /expand[- ]and[- ]contract|expand\/contract|expand then contract|expand.{0,30}contract|backward[- ]compatible (schema|migration)|backwards[- ]compatible (schema|migration)|additive (schema|migration|change)/.test(t) ? ok('stated') : no('no expand-and-contract (or equivalent) approach');
});

add('inflight-and-test', 'held-out', 'In-flight requests during rollback and how a rollback is tested are both covered', (m) => {
  const t = m.text('Deployment strategy').toLowerCase();
  const bad = [];
  if (!/in-flight|in flight|inflight|drain|graceful|finish(es)? (their|the|current)|complete before|connection draining|deregistration/.test(t)) bad.push('no in-flight requests');
  if (!/rollback (is |are )?(tested|rehears|practi|drill)|test(ed|ing)? (the |a |every )?(automatic )?rollback|game ?day|rollback (test|drill|exercise)|scripted rollback|rehears|fire ?drill|chaos|practi[sc]e (the )?rollback/.test(t)) bad.push('no rollback testing');
  return bad.length ? no(bad.join('; ')) : ok('both covered');
});

add('dora-rows', 'taught', 'The DORA table has exactly the five current metrics in the given order', (m) => {
  if (!m.dora) return noTable('DORA');
  const got = m.dora.rows.map((r) => r[0].toLowerCase().trim());
  return got.join('|') === DORA_ROWS.join('|') ? ok('five metrics in order') : no(`rows are: ${got.join(', ').slice(0, 120)}`);
});

add('dora-values', 'held-out', 'Each DORA row has a baseline, a numeric target and a data source, and MTTR is not used as a metric', (m) => {
  if (!m.dora) return noTable('DORA');
  const bi = col(m.dora, /^baseline$/), ti = col(m.dora, /^target$/), si = col(m.dora, /measured by/);
  const bad = [];
  for (const r of m.dora.rows) {
    if (!nonEmpty(cell(r, bi))) bad.push(`${r[0]}: no baseline`);
    if (!/\d/.test(cell(r, ti))) bad.push(`${r[0]}: target "${cell(r, ti).slice(0, 20)}" has no number`);
    if (tokens(cell(r, si)) < 2) bad.push(`${r[0]}: no data source`);
  }
  for (const s of m.prosePlain.split(/(?<=[.!?])\s+|\n/)) if (/\bMTTR\b|mean time to (recover|restore|repair)/i.test(s) && !/replac|instead|not |formerly|previous|succeed|rather|renamed|superseded/i.test(s)) { bad.push('uses MTTR as a metric'); break; }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('complete');
});

add('controls-table', 'taught', 'At least 6 supply-chain and compliance controls, each with S-ID stages, a tool and a standard (or n/a)', (m) => {
  if (!m.controls) return noTable('controls');
  const rows = m.controls.rows;
  const si = col(m.controls, /^stage$/), ti = col(m.controls, /^tool$/), di = col(m.controls, /^standard$/);
  if (rows.length < 6) return no(`${rows.length} controls`);
  const bad = [];
  for (const r of rows) {
    const ids = idsIn(cell(r, si), 'S');
    if (!ids.length) bad.push(`${r[0]} names no stage`);
    else if (ids.some((x) => !m.defined.S.includes(x))) bad.push(`${r[0]} names an unknown stage`);
    if (!nonEmpty(cell(r, ti)) || !nonEmpty(cell(r, di))) bad.push(`${r[0]} has no tool or standard`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${rows.length} controls`);
});

add('controls-coverage', 'taught', 'Controls include dependency scanning, image (or built-artifact) scanning, an SBOM, artifact signing or provenance, and secret scanning', (m) => {
  if (!m.controls) return noTable('controls');
  const t = m.controls.rows.map((r) => r.join(' ')).join('\n').toLowerCase();
  const need = { 'dependency scanning': /dependenc|\bsca\b|dependabot|renovate|npm audit|pip-audit|osv|licen[cs]e/, 'image or artifact scanning': /image|container|trivy|grype|clair|snyk|defender for|inspector|artifact (scan|analysis)|vulnerability scan|codeql|sast|static (analysis|application)|malware|package scan/, SBOM: /sbom|spdx|cyclonedx|syft|bill of materials/, 'signing or provenance': /sign|provenance|attest|cosign|slsa|sigstore|notation/, 'secret scanning': /secret (scan|detect)|gitleaks|trufflehog|push protection|detect-secrets|secret protection|secrets? in/ };
  const miss = Object.entries(need).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('all five covered');
});

const NIST_OK = new Set(['800-218', '800-218A', '800-204', '800-204A', '800-204B', '800-204C', '800-204D', '800-53', '800-53A', '800-190', '800-207', '800-63', '800-161', '800-171', '800-37', '800-40', '800-61', '800-92', '800-137', '800-128', '800-123', '800-30', '800-34', '800-57', '800-52', '800-12', '800-18', '800-100', '800-160', '800-172', '800-209', '800-210', '800-213', '800-215', '800-77', '800-81', '800-88', '800-115', '800-125', '800-144', '800-145', '800-146', '800-147', '800-150', '800-154', '800-162', '800-163', '800-167', '800-175B', '800-181', '800-183', '800-184', '800-185', '800-186', '800-188', '800-189', '800-193', '800-201', '800-208', '800-216', '800-219', '800-221', '800-223', '800-60', '800-70', '800-35', '800-47', '800-50', '800-55', '800-58', '800-66', '800-73', '800-76', '800-78', '800-79', '800-83', '800-84', '800-86', '800-95', '800-97', '800-98', '800-111', '800-113', '800-121', '800-124', '800-126', '800-127', '800-131A', '800-132', '800-133', '800-135', '800-152']);
add('standards-real', 'taught', 'Standards cited are real: SLSA Build L0-L3 only, OWASP CI/CD risks CICD-SEC-1 to 10, and known NIST SP numbers', (m) => {
  const t = m.P.prose.join('\n');
  const bad = [];
  for (const x of t.matchAll(/SLSA[^|\n.;]{0,30}?\b(?:Build\s+)?(?:L|Level\s*)(\d+)\b/gi)) if (Number(x[1]) > 3) bad.push(`SLSA level ${x[1]}`);
  for (const x of t.matchAll(/CICD-SEC-(\d+)/gi)) if (Number(x[1]) < 1 || Number(x[1]) > 10) bad.push(`CICD-SEC-${x[1]}`);
  for (const x of t.matchAll(/\b800-(\d{2,3}[A-Z]?)\b/g)) { const id = `800-${x[1]}`; const before = t.slice(Math.max(0, x.index - 12), x.index); if (/SP\s*$|NIST\s*$|SP\b/.test(before) && !NIST_OK.has(id)) bad.push(`NIST SP ${id}`); }
  for (const x of t.matchAll(/OWASP Top 10 CI\/CD[^\n]{0,20}\b(20\d\d)\b/gi)) if (x[1] !== '2022') bad.push(`OWASP CI/CD Top 10 year ${x[1]}`);
  return bad.length ? no([...new Set(bad)].slice(0, 4).join('; ')) : ok('no invented identifiers');
});

add('legal-advice', 'taught', 'If a law or regulated regime is named, the document says it is not legal advice', (m) => {
  const t = m.prosePlain;
  const regime = /\b(GDPR|UK GDPR|PCI[- ]DSS|HIPAA|SOC ?2|ISO ?27001|FedRAMP|NIS2|CCPA|Data Protection Act|FCA|PSD2|SOX|IRAP)\b/.exec(t);
  if (!regime) return ok('no regime named');
  return /not (be |constitute )?(a |construed as )?(legal|compliance|regulatory)[^.\n]{0,25}advice|does not constitute (legal|compliance)|no substitute for (legal|compliance)|not legal/i.test(t) ? ok(`${regime[1]} named with disclaimer`) : no(`${regime[1]} is named but there is no "not legal advice" statement`);
});

add('cost-table', 'taught', 'At least 5 cost rows ending with a Total row; each row has a monthly cost in one currency and a basis with quantities', (m) => {
  if (!m.cost) return noTable('cost');
  const rows = m.cost.rows;
  const mi = col(m.cost, /monthly/), bi = col(m.cost, /^basis$/);
  const last = rows[rows.length - 1];
  if (!last || !/^total/i.test(last[0])) return no('the last row is not a Total row');
  const items = rows.slice(0, -1);
  if (items.length < 5) return no(`${items.length} cost rows before the Total`);
  const bad = []; const cur = new Set();
  for (const r of rows) { const x = money(cell(r, mi)); if (!x) bad.push(`${r[0]} has no readable amount`); else cur.add(x.cur); }
  if (cur.size > 1) bad.push(`several currencies: ${[...cur].join(', ')}`);
  const quant = items.filter((r) => /\d/.test(cell(r, bi))).length;
  if (quant < items.length * 0.7) bad.push('most rows give no quantity or price in the Basis');
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${items.length} rows + Total, ${[...cur][0]}`);
});

function costSum(m) {
  const rows = m.cost.rows; const mi = col(m.cost, /monthly/);
  const tot = rows.find((r) => /^total/i.test(r[0]));
  const tm = tot ? money(cell(tot, mi)) : null;
  const sum = rows.filter((r) => !/^total/i.test(r[0])).reduce((a, r) => a + (money(cell(r, mi))?.amt || 0), 0);
  return { tm, sum };
}
add('cost-arithmetic', 'taught', 'The cost Total equals the sum of the rows', (m) => {
  if (!m.cost) return noTable('cost');
  const { tm, sum } = costSum(m);
  if (!tm) return no('no readable Total');
  return Math.abs(tm.amt - sum) < 1 ? ok(`${tm.amt}`) : no(`rows add up to ${sum} but the Total says ${tm.amt}`);
});

add('cost-labelled', 'taught', 'Costs are labelled as estimates and give a pricing month', (m) => {
  const t = m.text('Cost');
  const bad = [];
  if (!/estimate|estimated|planning|approximate|not a quote|indicative/i.test(t)) bad.push('not labelled as estimates');
  if (!/(January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d\d|20\d\d-(0[1-9]|1[0-2])\b/.test(t)) bad.push('no pricing month');
  return bad.length ? no(bad.join('; ')) : ok('labelled');
});

add('cost-budget', 'held-out', 'The Total is compared with the budget, in the right currency and the right direction', (m) => {
  if (!m.cost) return noTable('cost');
  const { tm } = costSum(m); if (!tm) return no('no readable Total');
  let budget = null;
  if (m.brief) { const b = m.brief.text.match(/budget[^.\n]{0,60}?(EUR|GBP|USD|[$£€])\s*([\d][\d,]*)/i); if (b) budget = { cur: CUR[b[1]] || b[1].toUpperCase(), amt: Number(b[2].replace(/,/g, '')) }; }
  if (!budget && m.targets) { const i = col(m.targets, /^target$/), v = col(m.targets, /^value$/); const r = m.targets.rows.find((x) => /budget/i.test(cell(x, i))); const mm = r ? money(cell(r, v)) : null; if (mm) budget = mm; }
  const prose = m.P.sections.find((s) => s.title.toLowerCase() === 'cost').lines.filter((l) => !/^\s*\|/.test(l)).join(' ');
  if (!budget) return /budget/i.test(prose) || !m.brief ? ok('no budget amount to compare') : ok('no budget in the brief');
  if (budget.cur !== tm.cur) return no(`the Total is in ${tm.cur} but the budget is in ${budget.cur}`);
  if (!/budget/i.test(prose) && !/\bT-\d\d\b/.test(prose)) return no('the Cost section does not compare the Total with the budget');
  const sentences = prose.split(/(?<=[.!?])\s+/).filter((s) => /budget|T-\d\d|limit|cap\b|ceiling/i.test(s));
  const txt = sentences.join(' ');
  if (tm.amt <= budget.amt) {
    if (/\b(over|exceeds?|above|more than|higher than|breach\w*)\b[^.]{0,20}\b(the |our )?budget/i.test(txt) && !/\bnot\b|\bno\b|never|without|avoid|nor\b/i.test(txt)) return no(`the Total ${tm.amt} is within the budget ${budget.amt} but the text says it is over`);
    return ok(`${tm.amt} <= ${budget.amt}`);
  }
  if (!/over|exceed|above|more than|higher|gap|shortfall|breach|beyond|conflict/i.test(txt)) return no(`the Total ${tm.amt} is over the budget ${budget.amt} and the text does not say so`);
  if (sentences.some((x) => /\b(within|under|below|inside)\b[^.]{0,15}\bbudget/i.test(x) && !/\bnot\b|\bno\b|never|nor\b|\bif\b/i.test(x))) return no(`the Total ${tm.amt} is over the budget ${budget.amt} but the text says it is within`);
  return ok(`over budget, and says so`);
});

add('decisions-format', 'taught', 'At least 3 decisions, each a "### DC-nn" heading with Context, Decision, Rejected and Consequences bullets in that order', (m) => {
  const d = m.decisions;
  if (d.length < 3) return no(`${d.length} decisions`);
  const order = ['context', 'decision', 'rejected', 'consequences'];
  const bad = [];
  for (const x of d) {
    if (!x.id) { bad.push(`"${x.heading.slice(0, 25)}" is not a DC-nn heading`); continue; }
    const labels = x.bullets.map((b) => b.label).filter((l) => order.includes(l));
    if (labels.join() !== order.join()) bad.push(`${x.id} bullets: ${labels.join(', ') || 'none'}`);
    else if (x.bullets.some((b) => order.includes(b.label) && tokens(b.text) < 3)) bad.push(`${x.id} has an empty bullet`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${d.length} decisions`);
});

add('decision-links', 'held-out', 'Each decision\'s Context names at least one defined T ID, and Rejected names an alternative with a reason', (m) => {
  const bad = [];
  for (const x of m.decisions) {
    const c = x.bullets.find((b) => b.label === 'context'), r = x.bullets.find((b) => b.label === 'rejected');
    if (!c || !idsIn(c.text, 'T').some((t) => m.defined.T.includes(t))) bad.push(`${x.id || x.heading.slice(0, 15)}: Context names no target`);
    if (!r || tokens(r.text) < 8) bad.push(`${x.id || x.heading.slice(0, 15)}: Rejected is too thin`);
  }
  return !m.decisions.length ? no('no decisions') : bad.length ? no(bad.slice(0, 3).join('; ')) : ok('linked');
});

add('assumptions', 'taught', 'At least 3 numbered assumptions', (m) => {
  const it = m.items('Assumptions');
  const n = it.filter((x) => x.numbered).length;
  return n >= 3 ? ok(`${n} assumptions`) : no(`${n} numbered assumptions`);
});

add('questions-format', 'held-out', 'At least 3 numbered open questions, each "Role: question ... This affects <IDs>" with defined IDs', (m) => {
  const it = m.items('Open questions').filter((x) => x.numbered);
  if (it.length < 3) return no(`${it.length} numbered questions`);
  const bad = [];
  it.forEach((q, i) => {
    if (!/^[^:?]{2,60}:\s*\S/.test(q.text)) bad.push(`question ${i + 1} has no "Role:" prefix`);
    const a = q.text.match(/affects?\b(.*)$/i);
    const ids = a ? idsIn(a[1]) : [];
    const all = new Set(Object.values(m.defined).flat());
    if (!ids.length) bad.push(`question ${i + 1} names no affected IDs`);
    else if (ids.some((x) => !all.has(x))) bad.push(`question ${i + 1} names an unknown ID`);
  });
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${it.length} questions`);
});

// ---------- brief-specific checks (need opts.briefId or opts.briefText) ----------
add('brief-constraints', 'held-out', 'The constraints stated in the brief (cloud, CI tool, regulation, budget, uptime, deadline) appear in the plan', (m) => {
  if (!m.brief) return ok('not measured (no brief given)');
  const b = m.brief.text; const d = m.raw.toLowerCase(); const miss = [];
  const terms = [['AWS', /\baws\b|amazon web services/], ['Azure', /\bazure\b/], ['Google Cloud', /google cloud|\bgcp\b|\bgke\b|cloud run|bigquery/], ['DigitalOcean', /digitalocean/], ['Firebase', /firebase/], ['GitHub', /github/], ['GitLab', /gitlab/], ['Azure DevOps', /azure devops/], ['Jenkins', /jenkins/], ['Argo CD', /argo ?cd/], ['Terraform', /terraform|opentofu/], ['Kubernetes', /kubernetes|\beks\b|\bgke\b|\baks\b/], ['PCI DSS', /pci[- ]dss/], ['GDPR', /gdpr/], ['HIPAA', /hipaa/], ['FCA', /\bfca\b/]];
  for (const [name, re] of terms) { const inBrief = name === 'Google Cloud' ? /google cloud|\bgcp\b|\bgke\b/i.test(b) : name === 'Terraform' ? /terraform/i.test(b) : name === 'Kubernetes' ? /kubernetes|\beks\b|\bgke\b|\baks\b/i.test(b) : name === 'GitHub' ? /github/i.test(b) : new RegExp(name.replace(/ /g, '[ -]?'), 'i').test(b); if (inBrief && !re.test(d)) miss.push(name); }
  const bud = b.match(/budget[^.\n]{0,60}?(?:EUR|GBP|USD|[$£€])\s*([\d][\d,]*)/i);
  if (bud && !(d.includes(bud[1].toLowerCase()) || d.includes(bud[1].replace(/,/g, '')))) miss.push(`budget ${bud[1]}`);
  const up = b.match(/\b(\d{2}\.\d+)%/);
  if (up && !d.includes(up[1] + '%')) miss.push(`uptime ${up[1]}%`);
  const dl = b.match(/Deadline:\s*(\d+)\s*(weeks?|months?)/i);
  if (dl && !new RegExp(`\\b${dl[1]}[ -]${dl[2].replace(/s$/, '')}s?\\b`, 'i').test(m.raw)) miss.push(`deadline ${dl[1]} ${dl[2]}`);
  return miss.length ? no(`not found in the plan: ${miss.join(', ')}`) : ok('brief constraints present');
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
