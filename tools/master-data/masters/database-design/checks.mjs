// Deterministic, model-free, offline checker for a database design document (Markdown: schema DDL, indexing, access patterns).
// It parses structure (headings, tables, IDs, Mermaid, SQL DDL) and does arithmetic; it never runs SQL and never judges whether
// the design is the best one. See README.md for what it does NOT measure. Source of the checks: the owner's data pack rubric.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- text helpers ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const wc = (s) => String(s).split(/\s+/).filter(Boolean).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => stripMd(c.trim().replace(/\\\|/g, '|')));
const ID_RE = /\b(RQ|AP|NM|TX|MG|DD)-(\d{2,3})\b/g;
const SCHEMES = ['RQ', 'AP', 'NM', 'TX', 'MG', 'DD'];
const idsIn = (s) => [...String(s).matchAll(ID_RE)].map((m) => `${m[1]}-${m[2]}`);
const lc = (s) => String(s || '').toLowerCase();
const bare = (n) => String(n).replace(/"/g, '').split('.').pop().toLowerCase();

const REQUIRED_H = ['Executive summary', 'Context and requirements', 'Entity-relationship model', 'Tables', 'Schema DDL', 'Access patterns and indexes', 'Normalisation and denormalisation', 'Transactions and concurrency', 'Migrations', 'Retention and archiving', 'Security and access', 'Design decisions', 'Assumptions', 'Open questions'];
const OPTIONAL_H = 'References';
const HDR = {
  req: ['ID', 'Requirement', 'Value', 'Source'],
  tables: ['Table', 'Purpose', 'Primary key', 'Rows in 3 years', 'Avg row size (bytes)', 'Size in 3 years'],
  ap: ['ID', 'Access pattern', 'Frequency', 'Query shape', 'Index', 'Est. rows touched'],
  nm: ['ID', 'Choice', 'Kind', 'Reason', 'Kept consistent by'],
  tx: ['ID', 'Operation', 'Isolation', 'Locking or constraint', 'Retry'],
  mg: ['ID', 'Change', 'Steps', 'Lock risk', 'Rollback'],
  ret: ['Data', 'Retention', 'Mechanism', 'Basis'],
  roles: ['Role', 'Privileges', 'Used by'],
};
const normH = (h) => lc(stripMd(h)).replace(/\s+/g, ' ').replace(/[:.]+$/, '').trim();

// ---------- markdown parsing ----------
function parse(rawIn) {
  const raw = String(rawIn).replace(/\r\n?/g, '\n');
  const lines = raw.split('\n');
  const prose = []; const blocks = []; let fence = null;
  lines.forEach((l, i) => {
    const m = l.match(/^\s*(```|~~~)\s*([\w+-]*)/);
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
  const pre = sections.shift();
  const secOf = (idx) => { let s = null; for (const x of sections) if (x.start <= idx) s = x; return s; };
  for (const b of blocks) { const s = secOf(b.start); if (s) (s.blocks ||= []).push(b); }
  return { raw, lines, prose, blocks, sections, pre };
}

function tablesIn(lines) {
  const out = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].includes('|') && /^\s*\|/.test(lines[i]) && isSep(lines[i + 1])) {
      const headers = splitRow(lines[i]);
      const rows = []; let j = i + 2;
      while (j < lines.length && /^\s*\|/.test(lines[j])) { rows.push(splitRow(lines[j])); j++; }
      out.push({ headers, rows, end: j }); i = j - 1;
    }
  }
  return out;
}
const exactHdr = (t, exp) => t.headers.length === exp.length && exp.every((h, i) => normH(t.headers[i]) === normH(h));
const colOf = (t, name) => t.headers.findIndex((h) => normH(h) === normH(name));
// first table in a section with the expected first header (so a typo in one header does not break every other check)
function looseTable(sec, exp) {
  if (!sec) return null;
  const ts = tablesIn(sec.lines);
  return ts.find((t) => exactHdr(t, exp)) || ts.find((t) => normH(t.headers[0]) === normH(exp[0]) && t.headers.length >= exp.length - 1) || null;
}
const cell = (t, r, name) => { const i = colOf(t, name); return i >= 0 ? r[i] || '' : ''; };

const listItems = (lines) => {
  const items = []; let cur = null;
  for (const l of lines) {
    const m = l.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (m) { cur = { n: Number(m[1]), text: m[2] }; items.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + l.trim(); else if (l.trim()) cur = null;
  }
  return items;
};

// ---------- SQL parsing (heuristic, no execution) ----------
function scanSql(sql) {
  // returns { stmts, depthError, unterminated }; strips comments, honours quotes and dollar quoting
  const stmts = []; let cur = ''; let depth = 0; let i = 0; let depthError = false;
  while (i < sql.length) {
    const c = sql[i];
    if (c === '-' && sql[i + 1] === '-') { while (i < sql.length && sql[i] !== '\n') i++; continue; }
    if (c === '/' && sql[i + 1] === '*') { const e = sql.indexOf('*/', i + 2); i = e < 0 ? sql.length : e + 2; cur += ' '; continue; }
    if (c === "'") {
      let j = i + 1;
      while (j < sql.length) { if (sql[j] === "'") { if (sql[j + 1] === "'") { j += 2; continue; } break; } j++; }
      cur += sql.slice(i, j + 1); i = j + 1; continue;
    }
    if (c === '$') {
      const m = sql.slice(i, i + 40).match(/^\$([A-Za-z_]\w*)?\$/);
      if (m) { const e = sql.indexOf(m[0], i + m[0].length); const j = e < 0 ? sql.length : e + m[0].length; cur += sql.slice(i, j); i = j; continue; }
    }
    if (c === '(') depth++;
    if (c === ')') { depth--; if (depth < 0) { depthError = true; depth = 0; } }
    if (c === ';' && depth === 0) { if (cur.trim()) stmts.push(cur.trim()); cur = ''; i++; continue; }
    cur += c; i++;
  }
  const rest = cur.trim();
  return { stmts, depthError: depthError || depth !== 0, unterminated: rest.length > 0 };
}
function splitTop(str, sep = ',') {
  const out = []; let cur = ''; let depth = 0; let i = 0;
  while (i < str.length) {
    const c = str[i];
    if (c === "'") { let j = i + 1; while (j < str.length) { if (str[j] === "'") { if (str[j + 1] === "'") { j += 2; continue; } break; } j++; } cur += str.slice(i, j + 1); i = j + 1; continue; }
    if (c === '(') depth++; if (c === ')') depth--;
    if (c === sep && depth === 0) { out.push(cur.trim()); cur = ''; i++; continue; }
    cur += c; i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function parenAfter(str, from) {
  const open = str.indexOf('(', from); if (open < 0) return null;
  let depth = 0; let i = open;
  while (i < str.length) {
    const c = str[i];
    if (c === "'") { let j = i + 1; while (j < str.length) { if (str[j] === "'") { if (str[j + 1] === "'") { j += 2; continue; } break; } j++; } i = j + 1; continue; }
    if (c === '(') depth++;
    if (c === ')') { depth--; if (depth === 0) return { body: str.slice(open + 1, i), open, close: i }; }
    i++;
  }
  return { body: str.slice(open + 1), open, close: str.length, broken: true };
}
const colList = (s) => splitTop(s).map((x) => bare(x.trim().split(/\s+/)[0].replace(/[()]/g, ''))).filter(Boolean);
const leadIdent = (s) => { const m = String(s).trim().match(/[A-Za-z_]\w*/g); return m ? (m[0].toLowerCase() === 'lower' || m[0].toLowerCase() === 'upper' || m[0].toLowerCase() === 'date' || m[0].toLowerCase() === 'coalesce' ? (m[1] || m[0]).toLowerCase() : m[0].toLowerCase()) : ''; };

const NAME_PK = new Set(['email', 'username', 'phone', 'sku', 'slug', 'handle', 'name', 'tracking_number', 'customer_code', 'login']);
const MONEY_TOKENS = new Set(['price', 'amount', 'total', 'cost', 'fee', 'balance', 'salary', 'charge', 'revenue', 'tax', 'discount', 'money', 'budget', 'wage', 'commission', 'tip', 'payout', 'refund', 'deposit', 'rent', 'fare', 'subtotal', 'credit', 'debit']);
const SHIPPED_EXT = new Set(['btree_gist', 'btree_gin', 'citext', 'pgcrypto', 'pg_trgm', 'hstore', 'ltree', 'uuid-ossp', 'pg_stat_statements', 'unaccent', 'fuzzystrmatch', 'intarray', 'cube', 'tablefunc', 'pg_buffercache', 'pgstattuple', 'postgres_fdw', 'file_fdw', 'pageinspect', 'amcheck', 'bloom', 'isn', 'lo', 'pg_visibility', 'pg_prewarm', 'seg', 'tcn', 'tsm_system_rows', 'tsm_system_time', 'sslinfo', 'xml2', 'earthdistance', 'dict_int', 'dict_xsyn', 'pg_freespacemap', 'pg_surgery', 'pg_walinspect', 'pgrowlocks', 'plpgsql', 'pg_logicalinspect', 'dblink', 'adminpack', 'autoinc', 'insert_username', 'moddatetime', 'refint', 'pgstattuple', 'old_snapshot', 'basic_archive', 'pg_overexplain']);

function parseDdl(blocks) {
  const d = { tables: [], partitions: [], indexes: [], extensions: [], policies: [], rls: 0, other: [], depthError: false, unterminated: false, stmtCount: 0, text: '' };
  for (const b of blocks) {
    const sql = b.body.join('\n');
    d.text += sql + '\n';
    const s = scanSql(sql);
    d.depthError ||= s.depthError; d.unterminated ||= s.unterminated;
    for (const st of s.stmts) {
      d.stmtCount++;
      let m;
      if ((m = st.match(/^create\s+(?:(?:global\s+|local\s+)?(?:temp|temporary)\s+|unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/i))) {
        const name = bare(m[1]);
        if (/\bpartition\s+of\b/i.test(st)) { d.partitions.push(name); continue; }
        const t = { name, cols: [], pk: [], pkName: null, uniques: [], fks: [], checks: 0, excludes: [], partitioned: /\bpartition\s+by\b/i.test(st), raw: st };
        const p = parenAfter(st, m[0].length);
        if (!p || p.broken) { d.other.push(`unbalanced table ${name}`); d.tables.push(t); continue; }
        for (const item of splitTop(p.body)) {
          const il = item.replace(/\s+/g, ' ');
          let cm = il.match(/^constraint\s+("?\w+"?)\s+(.*)$/i);
          const cname = cm ? bare(cm[1]) : null; const rest = cm ? cm[2] : il;
          let r;
          if ((r = rest.match(/^primary\s+key\s*\(([^)]*)\)/i))) { t.pk = colList(r[1].replace(/\bwithout\s+overlaps\b/gi, '')); t.pkName = cname; }
          else if ((r = rest.match(/^unique\s*(?:nulls\s+(?:not\s+)?distinct\s*)?\(([^)]*)\)/i))) { t.uniques.push({ cols: colList(r[1]), name: cname, partial: /\)\s*where\b/i.test(rest) }); }
          else if (/^foreign\s+key\b/i.test(rest)) { const f = rest.match(/^foreign\s+key\s*\(([^)]*)\)\s*references\s+([\w."]+)/i); t.fks.push({ cols: f ? colList(f[1]) : [], ref: f ? bare(f[2]) : '', onDelete: (rest.match(/on\s+delete\s+(cascade|restrict|set\s+null|set\s+default|no\s+action)/i) || [])[1]?.toLowerCase().replace(/\s+/g, ' ') || null }); }
          else if (/^check\s*\(/i.test(rest)) { t.checks++; }
          else if (/^exclude\b/i.test(rest)) { const ex = parenAfter(rest, 0); t.excludes.push({ name: cname, using: (rest.match(/using\s+(\w+)/i) || [])[1]?.toLowerCase(), elems: ex ? splitTop(ex.body) : [], where: /\)\s*where\b/i.test(rest), cols: ex ? splitTop(ex.body).map((e) => leadIdent(e)) : [] }); }
          else if (/^like\b/i.test(rest)) { /* LIKE other table */ }
          else {
            const cmm = il.match(/^("?[A-Za-z_]\w*"?)\s+(.*)$/);
            if (!cmm) continue;
            const name2 = bare(cmm[1]); const body = cmm[2];
            const tm = body.match(/^(double\s+precision|timestamp(?![\w])(?:\s*\(\d+\))?(?:\s+with(?:out)?\s+time\s+zone)?|time(?![\w])(?:\s*\(\d+\))?(?:\s+with(?:out)?\s+time\s+zone)?|character\s+varying(?:\s*\(\d+\))?|bit\s+varying(?:\s*\(\d+\))?|[A-Za-z_][\w.]*(?:\s*\([^)]*\))?)(\s*\[\s*\d*\s*\])*/i);
            const col = { name: name2, type: tm ? tm[0].toLowerCase().replace(/\s+/g, ' ') : '', rawBody: body, notNull: /\bnot\s+null\b/i.test(body) };
            t.cols.push(col);
            if (/\bprimary\s+key\b/i.test(body)) { t.pk = [name2]; }
            if (/\bunique\b/i.test(body)) t.uniques.push({ cols: [name2], name: null, partial: false });
            if (/\breferences\s+/i.test(body)) { const f = body.match(/references\s+([\w."]+)/i); t.fks.push({ cols: [name2], ref: bare(f[1]), onDelete: (body.match(/on\s+delete\s+(cascade|restrict|set\s+null|set\s+default|no\s+action)/i) || [])[1]?.toLowerCase().replace(/\s+/g, ' ') || null }); }
            if (/\bcheck\s*\(/i.test(body)) t.checks++;
          }
        }
        d.tables.push(t);
      } else if ((m = st.match(/^create\s+(unique\s+)?index\s+(concurrently\s+)?(?:if\s+not\s+exists\s+)?("?[\w]+"?)\s+on\s+(?:only\s+)?([\w."]+)\s*(?:using\s+(\w+)\s*)?/i))) {
        const p = parenAfter(st, m[0].length - 1 >= 0 ? m[0].length - 1 : 0);
        d.indexes.push({ name: bare(m[3]), table: bare(m[4]), unique: !!m[1], concurrently: !!m[2], method: (m[5] || 'btree').toLowerCase(), elems: p ? splitTop(p.body) : [], lead: p ? leadIdent(splitTop(p.body)[0] || '') : '', partial: /\)\s*(?:include\s*\([^)]*\)\s*)?where\b/i.test(st), raw: st });
      } else if ((m = st.match(/^create\s+extension\s+(?:if\s+not\s+exists\s+)?"?([\w-]+)"?/i))) {
        d.extensions.push(m[1].toLowerCase());
      } else if (/^create\s+policy\b/i.test(st)) { d.policies.push(st); }
      else if (/^alter\s+table\b[\s\S]*\benable\s+row\s+level\s+security\b/i.test(st) || /\bforce\s+row\s+level\s+security\b/i.test(st)) { d.rls++; }
      else if ((m = st.match(/^alter\s+table\s+(?:only\s+)?(?:if\s+exists\s+)?([\w."]+)\s+add\s+(?:constraint\s+("?\w+"?)\s+)?foreign\s+key\s*\(([^)]*)\)\s*references\s+([\w."]+)/i))) {
        const t = d.tables.find((x) => x.name === bare(m[1]));
        const f = { cols: colList(m[3]), ref: bare(m[4]), onDelete: (st.match(/on\s+delete\s+(cascade|restrict|set\s+null|set\s+default|no\s+action)/i) || [])[1]?.toLowerCase().replace(/\s+/g, ' ') || null };
        if (t) t.fks.push(f);
      }
      else d.other.push(st.slice(0, 120));
    }
  }
  // names that count as indexes in an access-pattern "Index" cell
  d.indexNames = new Set(d.indexes.map((i) => i.name));
  d.constraintIndexNames = new Set();
  for (const t of d.tables) {
    d.constraintIndexNames.add(t.pkName || `${t.name}_pkey`); d.constraintIndexNames.add(`${t.name}_pkey`);
    for (const u of t.uniques) { d.constraintIndexNames.add(u.name || `${t.name}_${u.cols.join('_')}_key`); }
    for (const e of t.excludes) { d.constraintIndexNames.add(e.name || `${t.name}_${e.cols.join('_')}_excl`); }
  }
  return d;
}

// ---------- brief info (hidden config + optional opts.briefText) ----------
let CFG = null;
function cfg() {
  if (CFG === null) { try { CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { CFG = {}; } }
  return CFG;
}
function briefTextFor(opts) {
  if (opts.briefText) return String(opts.briefText);
  if (!opts.briefId) return '';
  const b = (cfg().briefs || []).find((x) => x.id === opts.briefId);
  return b ? b.text : '';
}
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30 };
const MULT = { million: 1e6, m: 1e6, billion: 1e9, bn: 1e9, b: 1e9, thousand: 1e3, k: 1e3 };
function numbersIn(text, { skipVersions = false } = {}) {
  const out = [];
  const re = /(\d[\d,]*(?:\.\d+)?)(?:\s*(million|billion|thousand|bn|k|m)\b)?/gi;
  let m;
  while ((m = re.exec(text))) {
    const pre = text.slice(Math.max(0, m.index - 16), m.index).toLowerCase();
    if (skipVersions && /(postgresql|postgres|sqlite|version|redis|django|rails|node(?:\.js)?|python|java|mysql)\s*v?$/.test(pre)) continue;
    let v = Number(m[1].replace(/,/g, '')); if (Number.isNaN(v)) continue;
    if (m[2]) v *= MULT[m[2].toLowerCase()];
    out.push(Math.round(v * 1000) / 1000);
  }
  return out;
}

// ---------- model ----------
function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => lc(s.title) === lc(t));
  const m = { P, sec, opts, raw: P.raw };
  m.brief = briefTextFor(opts);
  const ctx = sec('Context and requirements'), er = sec('Entity-relationship model'), tabs = sec('Tables'), ddlS = sec('Schema DDL'), ap = sec('Access patterns and indexes');
  const nm = sec('Normalisation and denormalisation'), tx = sec('Transactions and concurrency'), mg = sec('Migrations'), ret = sec('Retention and archiving'), secu = sec('Security and access');
  const dd = sec('Design decisions'), asm = sec('Assumptions'), oq = sec('Open questions'), sum = sec('Executive summary');
  m.t = {
    req: looseTable(ctx, HDR.req), tables: looseTable(tabs, HDR.tables), ap: looseTable(ap, HDR.ap), nm: looseTable(nm, HDR.nm), tx: looseTable(tx, HDR.tx),
    mg: looseTable(mg, HDR.mg), ret: looseTable(ret, HDR.ret), roles: looseTable(secu, HDR.roles),
  };
  m.sqlBlocks = (ddlS?.blocks || []).filter((b) => b.lang !== 'mermaid');
  m.ddl = parseDdl(m.sqlBlocks);
  m.hasDdl = m.ddl.tables.length > 0;
  m.mermaid = (er?.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  m.assumptions = asm ? listItems(asm.lines) : [];
  m.questions = oq ? listItems(oq.lines) : [];
  // design decisions
  m.dds = [];
  if (dd) {
    let cur = null;
    for (const l of dd.lines) {
      const h = l.match(/^###\s+(DD-\d{2,3})\b\s*(.*)$/);
      if (h) { cur = { id: h[1], title: stripMd(h[2]), bullets: [], lines: [] }; m.dds.push(cur); continue; }
      if (/^#{1,3}\s/.test(l) && !h) { cur = null; continue; }
      if (!cur) continue;
      const b = l.match(/^\s*[-*]\s+\**(Context|Decision|Rejected|Consequences)\**\s*:\**\s*(.*)$/i);
      if (b) cur.bullets.push({ key: b[1].toLowerCase(), text: b[2] }); else if (cur.bullets.length && l.trim()) cur.bullets[cur.bullets.length - 1].text += ' ' + l.trim();
      cur.lines.push(l);
    }
  }
  const col0 = (t) => (t ? t.rows.map((r) => r[0]) : []);
  m.defined = { RQ: col0(m.t.req), AP: col0(m.t.ap), NM: col0(m.t.nm), TX: col0(m.t.tx), MG: col0(m.t.mg), DD: m.dds.map((d) => d.id) };
  m.summaryText = sum ? stripMd(sum.lines.join(' ')).replace(/\s+/g, ' ').trim() : '';
  // engine version stated by the document (summary) or the brief
  const bv = m.brief.match(/(?:PostgreSQL|Postgres)\s+(\d{1,2})/i);
  const sv = m.summaryText.match(/(?:PostgreSQL|Postgres)\s+(\d{1,2})/i);
  m.pgVersion = sv ? Number(sv[1]) : bv ? Number(bv[1]) : null;
  return m;
}

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const noDdl = (m) => (m.hasDdl ? null : 'no CREATE TABLE statements found in the Schema DDL section');
const needBrief = (m) => (m.brief ? null : 'no brief assigned; not measured');

// ---- format ----
add('frame', 'taught', 'Line 1 is "# <Product>: Database Design" and line 2 is "Brief: <brief id>"', (m) => {
  const l = m.P.lines;
  if (!/^# [^#].*: Database Design\s*$/.test(l[0] || '')) return no(`line 1 is "${(l[0] || '').slice(0, 60)}"`);
  const b = (l[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!b) return no(`line 2 is "${(l[1] || '').slice(0, 60)}"`);
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names ${b[1]}, expected ${m.opts.briefId}`);
  return ok('both lines present');
});

add('headings', 'taught', 'The ## headings are exactly the 14 required sections, in order (References optional, last), with no other ## headings', (m) => {
  const got = m.P.sections.map((s) => lc(s.title));
  let want = REQUIRED_H.map(lc);
  const withRef = [...want, lc(OPTIONAL_H)];
  const okExact = JSON.stringify(got) === JSON.stringify(want) || JSON.stringify(got) === JSON.stringify(withRef);
  if (okExact) return ok(`${got.length} headings`);
  const missing = want.filter((h) => !got.includes(h));
  const extra = got.filter((h) => !withRef.includes(h));
  return no(`missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'}; order ${missing.length || extra.length ? 'n/a' : 'wrong'}`);
});

add('summary-length', 'taught', 'The Executive summary has at most 150 words', (m) => {
  if (!m.summaryText) return no('no Executive summary section');
  const n = wc(m.summaryText);
  return n <= 150 ? ok(`${n} words`) : no(`${n} words`);
});

add('summary-engine', 'taught', 'The Executive summary names the engine and its version', (m) => {
  const hit = m.summaryText.match(/\b(PostgreSQL|Postgres|SQLite|MySQL|MariaDB|SQL Server|Oracle)\s+(?:version\s+)?v?\d+(?:\.\d+)?/i);
  return hit ? ok(hit[0]) : no('no engine name followed by a version number');
});

add('summary-decisions', 'taught', 'The Executive summary names at least 3 different DD IDs, all defined', (m) => {
  const ids = [...new Set(idsIn(m.summaryText).filter((x) => x.startsWith('DD-')))];
  const undefd = ids.filter((x) => !m.defined.DD.includes(x));
  return ids.length >= 3 && !undefd.length ? ok(`${ids.length} DD IDs`) : no(`${ids.length} DD IDs${undefd.length ? `; undefined: ${undefd.join(', ')}` : ''}`);
});

add('table-headers', 'taught', 'All eight tables (requirements, Tables, access patterns, normalisation, transactions, migrations, retention, roles) use the exact column headers', (m) => {
  const bad = [];
  for (const [k, exp] of Object.entries(HDR)) {
    const t = m.t[k];
    if (!t) bad.push(`${k}: table missing`); else if (!exactHdr(t, exp)) bad.push(`${k}: headers are "${t.headers.join(' | ')}"`);
  }
  return bad.length ? no(bad.join('; ')) : ok('all headers exact');
});

add('no-placeholders', 'held-out', 'No TBD, TODO, XXX, lorem, <insert ...> or [placeholder] text', (m) => {
  const txt = m.raw;
  const hit = txt.match(/\b(TBD|TODO|XXX|lorem ipsum|lorem)\b|<insert|\[placeholder\]|\[insert[^\]]*\]/i);
  return hit ? no(`found "${hit[0]}"`) : ok('none found');
});

add('plain-markdown', 'held-out', 'Plain Markdown only: no HTML tags, no images, and no links outside References', (m) => {
  const prose = m.P.prose.join('\n');
  if (/<\/?(?:[a-z][a-z0-9]*)(?:\s[^>]*)?>/i.test(prose) && /<\/?(?:div|span|br|p|table|tr|td|th|img|a|b|i|ul|li|h\d|center|font|script|style|details|summary|sup|sub|code|pre|hr|iframe|svg)\b/i.test(prose)) return no('HTML tag in the text');
  if (/!\[[^\]]*\]\([^)]*\)/.test(prose)) return no('an image');
  const body = m.P.sections.filter((s) => lc(s.title) !== 'references').map((s) => s.lines.join('\n')).join('\n');
  if (/\[[^\]]+\]\(https?:[^)]*\)/.test(body) || /https?:\/\/\S+/.test(body)) return no('a link outside References');
  return ok('plain');
});

add('length', 'held-out', 'The document is between 1,500 and 5,000 words (every whitespace-separated token counts)', (m) => {
  const n = wc(m.raw);
  return n >= 1500 && n <= 5000 ? ok(`${n} words`) : no(`${n} words`);
});

add('code-blocks', 'taught', 'Outside the Schema DDL section there are at most 3 code blocks (the ER diagram is not counted), each at most 15 lines', (m) => {
  const outside = m.P.blocks.filter((b) => b.lang !== 'mermaid' && !m.sqlBlocks.includes(b));
  const long = outside.filter((b) => b.body.length > 15);
  if (outside.length > 3) return no(`${outside.length} other code blocks`);
  if (long.length) return no(`a code block has ${long[0].body.length} lines`);
  const other = m.P.blocks.filter((b) => b.lang === 'mermaid').length;
  return other > 1 ? no(`${other} Mermaid blocks`) : ok(`${outside.length} other code block(s)`);
});

add('ids-sequential', 'held-out', 'IDs (RQ, AP, NM, TX, MG, DD) have two digits, start at 01, have no gaps and no duplicates', (m) => {
  const bad = [];
  for (const s of SCHEMES) {
    const ids = m.defined[s].filter((x) => x.startsWith(`${s}-`));
    if (!ids.length) { bad.push(`${s}: none defined`); continue; }
    if (ids.some((x) => !/^[A-Z]{2}-\d{2}$/.test(x))) { bad.push(`${s}: not two digits`); continue; }
    const nums = ids.map((x) => Number(x.slice(3)));
    if (new Set(nums).size !== nums.length) { bad.push(`${s}: duplicate`); continue; }
    const sorted = [...nums].sort((a, b) => a - b);
    if (sorted.some((n, i) => n !== i + 1)) bad.push(`${s}: gap or does not start at 01 (${sorted.join(',')})`);
  }
  return bad.length ? no(bad.join('; ')) : ok('all schemes sequential');
});

add('refs-resolve', 'held-out', 'Every ID mentioned anywhere is defined, and every "Assumption N" / "Open question N" reference exists', (m) => {
  const defd = new Set(Object.values(m.defined).flat());
  const mentioned = new Set(idsIn(m.P.prose.join('\n')));
  const undef = [...mentioned].filter((x) => !defd.has(x));
  const na = m.assumptions.length; const nq = m.questions.length;
  const prose = m.P.prose.join('\n');
  const badA = []; const badQ = [];
  for (const mm of prose.matchAll(/\bAssumptions?\s+((?:\d+(?:\s*(?:,|and|&|to|-)\s*)?)+)/g)) for (const n of mm[1].match(/\d+/g)) if (Number(n) > na || Number(n) < 1) badA.push(n);
  for (const mm of prose.matchAll(/\bOpen questions?\s+((?:\d+(?:\s*(?:,|and|&|to|-)\s*)?)+)/gi)) for (const n of mm[1].match(/\d+/g)) if (Number(n) > nq || Number(n) < 1) badQ.push(n);
  const bad = [];
  if (undef.length) bad.push(`undefined IDs: ${undef.slice(0, 6).join(', ')}`);
  if (badA.length) bad.push(`Assumption ${badA.join(', ')} does not exist`);
  if (badQ.length) bad.push(`Open question ${badQ.join(', ')} does not exist`);
  if (!defd.size) return no('no IDs defined');
  return bad.length ? no(bad.join('; ')) : ok(`${mentioned.size} IDs resolve`);
});

// ---- requirements ----
add('reqs', 'taught', 'At least 5 requirements (RQ-nn), each with a value (a number with a unit or a checkable statement) and a Source of "Brief" or "Assumption N" with N existing', (m) => {
  const t = m.t.req; if (!t) return no('no requirements table');
  if (t.rows.length < 5) return no(`${t.rows.length} rows`);
  const bad = [];
  for (const r of t.rows) {
    const id = r[0]; const val = cell(t, r, 'Value'); const src = cell(t, r, 'Source');
    if (!/^RQ-\d{2}$/.test(id)) bad.push(`${id || '?'} id`);
    else if (!val || (!/\d/.test(val) && wc(val) < 4)) bad.push(`${id} value`);
    const parts = src.split(/\s*(?:,|;|\band\b|&)\s*/i).filter(Boolean);
    if (!parts.length || !parts.every((p) => /^brief$/i.test(p) || (/^assumption\s+\d+$/i.test(p) && Number(p.match(/\d+/)[0]) >= 1 && Number(p.match(/\d+/)[0]) <= m.assumptions.length))) bad.push(`${id} source "${src.slice(0, 24)}"`);
  }
  return bad.length ? no(bad.slice(0, 5).join('; ')) : ok(`${t.rows.length} requirements`);
});

add('req-coverage', 'taught', 'Requirements cover volume, throughput or latency, and retention', (m) => {
  const t = m.t.req; if (!t) return no('no requirements table');
  const txt = t.rows.map((r) => r.join(' ')).join(' ').toLowerCase();
  const miss = [];
  if (!/(volume|rows|users|records|patients|customers|orders|events|devices|per (year|month|day)|million|billion|growth|size|count|total|tenants|appointments|bookings|households|members|accounts)/.test(txt)) miss.push('volume');
  if (!/(per second|per minute|per hour|\bp9\d|\bms\b|millisecond|latency|throughput|peak|qps|tps|rate|response)/.test(txt)) miss.push('throughput or latency');
  if (!/(retention|retain|retained|kept|erasure|delete|years? after|archiv|purge)/.test(txt)) miss.push('retention');
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('volume, rate and retention covered');
});

// ---- ER model ----
function erEntities(src) {
  const ents = new Set(); const rels = []; const bad = [];
  for (const raw of src.split('\n')) {
    const l = raw.trim(); if (!l || /^erdiagram\b/i.test(l) || l.startsWith('%%')) continue;
    let r = l.match(/^([A-Za-z_]\w*)\s+([|}{o][|o]?(?:--|\.\.)[|o]?[|}{o])\s+([A-Za-z_]\w*)\s*(?::\s*(.*))?$/);
    if (r) { ents.add(r[1]); ents.add(r[3]); rels.push({ a: r[1], b: r[3], rel: r[2], label: (r[4] || '').trim() }); continue; }
    r = l.match(/^([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*\{\s*$/);
    if (r) { ents.add(r[1]); continue; }
    r = l.match(/^([A-Za-z_]\w*)\s*$/);
    if (r) { ents.add(r[1]); continue; }
    if (/^[}]$/.test(l) || /^\w+\s+\w+(\s+(PK|FK|UK))*(\s+".*")?$/.test(l)) continue; // attribute lines and block ends
    if (/--|\.\./.test(l)) bad.push(l.slice(0, 50));
  }
  return { ents, rels, bad };
}
add('er-diagram', 'taught', 'The ER model is a Mermaid erDiagram with crow\'s-foot relationships, each with a short label', (m) => {
  const b = m.mermaid.find((x) => /^\s*erDiagram\b/m.test(x));
  if (!b) return no('no Mermaid erDiagram block in the Entity-relationship model section');
  const { rels, bad } = erEntities(b);
  if (!rels.length) return no('no relationships parsed');
  if (bad.length) return no(`unparsed line: ${bad[0]}`);
  const unl = rels.filter((r) => !r.label);
  const nonCrow = rels.filter((r) => !/[{}]/.test(r.rel) && !/\|\|--\|\|/.test(r.rel) && !/o\|/.test(r.rel) && !/\|o/.test(r.rel));
  if (unl.length) return no(`${unl.length} relationship(s) without a label`);
  if (nonCrow.length) return no('a relationship does not use crow\'s-foot symbols');
  return ok(`${rels.length} relationships`);
});

add('er-matches-ddl', 'taught', 'The ER diagram entities are exactly the DDL tables (lowercase snake_case; partitions are not entities)', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const b = m.mermaid.find((x) => /^\s*erDiagram\b/m.test(x)); if (!b) return no('no erDiagram');
  const { ents } = erEntities(b);
  const want = new Set(m.ddl.tables.map((t) => t.name));
  const parts = new Set(m.ddl.partitions);
  const got = new Set([...ents].map((x) => x.toLowerCase()));
  const bad = [...ents].filter((x) => !/^[a-z][a-z0-9_]*$/.test(x));
  const missing = [...want].filter((x) => !got.has(x));
  const extra = [...got].filter((x) => !want.has(x));
  const partAsEnt = extra.filter((x) => parts.has(x));
  if (bad.length) return no(`not lowercase snake_case: ${bad.slice(0, 3).join(', ')}`);
  if (partAsEnt.length) return no(`partition drawn as an entity: ${partAsEnt[0]}`);
  return !missing.length && !extra.length ? ok(`${want.size} entities`) : no(`not in diagram: ${missing.slice(0, 4).join(', ') || 'none'}; not in DDL: ${extra.slice(0, 4).join(', ') || 'none'}`);
});

// ---- Tables section ----
add('tables-match-ddl', 'taught', 'The Tables section lists exactly the tables created in the DDL (partitions excluded)', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const t = m.t.tables; if (!t) return no('no Tables table');
  const listed = t.rows.map((r) => bare(r[0].replace(/[`()]/g, '').split(/\s+/)[0]));
  const want = m.ddl.tables.map((x) => x.name);
  const parts = new Set(m.ddl.partitions);
  const missing = want.filter((x) => !listed.includes(x));
  const extra = listed.filter((x) => !want.includes(x) && !parts.has(x));
  const dup = listed.filter((x, i) => listed.indexOf(x) !== i);
  return !missing.length && !extra.length && !dup.length ? ok(`${want.length} tables`) : no(`missing: ${missing.slice(0, 4).join(', ') || 'none'}; extra: ${extra.slice(0, 4).join(', ') || 'none'}${dup.length ? `; duplicate: ${dup[0]}` : ''}`);
});

const UNIT = { kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12 };
const intOf = (s) => { const x = String(s).replace(/[~≈]/g, '').trim(); return /^\d[\d,]*$/.test(x) ? Number(x.replace(/,/g, '')) : null; };
add('tables-numbers', 'taught', 'Rows in 3 years and average row size are whole numbers; size in 3 years carries a unit (KB, MB, GB or TB)', (m) => {
  const t = m.t.tables; if (!t) return no('no Tables table');
  const bad = [];
  for (const r of t.rows) {
    const n = r[0];
    if (intOf(cell(t, r, 'Rows in 3 years')) === null) bad.push(`${n} rows "${cell(t, r, 'Rows in 3 years').slice(0, 14)}"`);
    else if (intOf(cell(t, r, 'Avg row size (bytes)')) === null) bad.push(`${n} row size`);
    else if (!/^[~≈]?\s*\d[\d,]*(?:\.\d+)?\s*(KB|MB|GB|TB)\b/i.test(cell(t, r, 'Size in 3 years'))) bad.push(`${n} size unit`);
  }
  return t.rows.length && !bad.length ? ok(`${t.rows.length} rows`) : no(t.rows.length ? bad.slice(0, 4).join('; ') : 'no rows');
});

add('size-arithmetic', 'taught', 'Size in 3 years is within 15% of rows x average row size (decimal units)', (m) => {
  const t = m.t.tables; if (!t || !t.rows.length) return no('no Tables table');
  const bad = [];
  for (const r of t.rows) {
    const rows = intOf(cell(t, r, 'Rows in 3 years')); const avg = intOf(cell(t, r, 'Avg row size (bytes)'));
    const sm = cell(t, r, 'Size in 3 years').match(/^[~≈]?\s*(\d[\d,]*(?:\.\d+)?)\s*(KB|MB|GB|TB)\b/i);
    if (rows === null || avg === null || !sm) { bad.push(`${r[0]} unreadable`); continue; }
    const size = Number(sm[1].replace(/,/g, '')) * UNIT[sm[2].toLowerCase()];
    const prod = rows * avg;
    const dec = (sm[1].split('.')[1] || '').length;
    const slack = 0.5 * Math.pow(10, -dec) * UNIT[sm[2].toLowerCase()];
    if (Math.abs(size - prod) > 0.15 * prod + slack) bad.push(`${r[0]}: ${rows} x ${avg} = ${prod} bytes, stated ${sm[0]}`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('all sizes within 15%');
});

add('tables-estimate', 'taught', 'The Tables section labels rows and sizes as estimates (unless the brief gives them)', (m) => {
  const s = m.sec('Tables'); if (!s) return no('no Tables section');
  return /estimate|assumption|assumed/i.test(s.lines.join(' ')) ? ok('labelled') : no('no word "estimate" or "assumption" in the Tables section');
});

add('summary-table-count', 'held-out', 'The Executive summary states the number of tables and it equals the number of tables in the DDL', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const n = m.ddl.tables.length;
  const nums = [...m.summaryText.matchAll(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty)\s+(?:[A-Za-z-]+\s+){0,2}tables?\b/gi)].map((x) => (/^\d+$/.test(x[1]) ? Number(x[1]) : WORDNUM[x[1].toLowerCase()]));
  if (!nums.length) return no('no number of tables in the summary');
  return nums.includes(n) ? ok(`${n} tables`) : no(`summary says ${nums.join('/')}, DDL creates ${n}`);
});

add('pk-listed', 'held-out', 'The Primary key column of the Tables section names the same columns as the primary key in the DDL', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const t = m.t.tables; if (!t) return no('no Tables table');
  const bad = [];
  for (const r of t.rows) {
    const tab = m.ddl.tables.find((x) => x.name === bare(r[0].replace(/[`()]/g, '').split(/\s+/)[0]));
    if (!tab || !tab.pk.length) continue;
    const toks = new Set((cell(t, r, 'Primary key').toLowerCase().match(/[a-z_][a-z0-9_]*/g) || []));
    if (!tab.pk.every((c) => toks.has(c))) bad.push(`${tab.name}: DDL key is (${tab.pk.join(', ')})`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('keys agree');
});

// ---- DDL ----
add('ddl-present', 'taught', 'The Schema DDL section has SQL blocks that create at least 3 tables', (m) => {
  if (!m.sqlBlocks.length) return no('no code block in the Schema DDL section');
  return m.ddl.tables.length >= 3 ? ok(`${m.ddl.tables.length} tables, ${m.ddl.indexes.length} indexes`) : no(`${m.ddl.tables.length} CREATE TABLE statements`);
});

add('ddl-wellformed', 'held-out', 'The DDL is well-formed: balanced brackets, every statement ends with a semicolon, every column has a name and a type', (m) => {
  const e = noDdl(m); if (e) return no(e);
  if (m.ddl.depthError) return no('unbalanced brackets');
  if (m.ddl.unterminated) return no('the last statement has no semicolon');
  const bad = [];
  for (const t of m.ddl.tables) {
    if (t.cols.length < 2 && !t.partitioned) bad.push(`${t.name} has ${t.cols.length} column(s)`);
    for (const c of t.cols) if (!c.type || /^(not|null|default|primary|references|check|unique|constraint)$/i.test(c.type)) bad.push(`${t.name}.${c.name} has no type`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.ddl.stmtCount} statements`);
});

add('ddl-keys', 'held-out', 'Every table has a primary key', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = m.ddl.tables.filter((t) => !t.pk.length).map((t) => t.name);
  return bad.length ? no(`no primary key: ${bad.slice(0, 4).join(', ')}`) : ok('all tables keyed');
});

add('money-types', 'taught', 'No floating-point or money type for monetary columns (use numeric or integer minor units)', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = [];
  for (const t of m.ddl.tables) for (const c of t.cols) {
    const isFloat = /^(real|double precision|float\d?|float\(\d+\)|float4|float8)\b/.test(c.type);
    if (c.type === 'money') bad.push(`${t.name}.${c.name} money`);
    else if (isFloat && c.name.split('_').some((tok) => MONEY_TOKENS.has(tok))) bad.push(`${t.name}.${c.name} ${c.type}`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('none');
});

add('time-types', 'taught', 'Instants use timestamptz, never timestamp without time zone', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = [];
  for (const t of m.ddl.tables) for (const c of t.cols) if (/^timestamp(\s*\(\d+\))?(\s+without time zone)?$/.test(c.type)) bad.push(`${t.name}.${c.name}`);
  return bad.length ? no(`timestamp without time zone: ${bad.slice(0, 4).join(', ')}`) : ok('none');
});

add('text-types', 'taught', 'Text columns use text with CHECK constraints, not varchar(n) limits', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = [];
  for (const t of m.ddl.tables) for (const c of t.cols) if (/^(varchar|character varying)\s*\(\s*\d+\s*\)/.test(c.type)) bad.push(`${t.name}.${c.name}`);
  return bad.length ? no(`varchar(n): ${bad.slice(0, 4).join(', ')}`) : ok('none');
});

add('natural-keys', 'taught', 'No changeable natural key (email, username, phone, SKU, slug, name) is a single-column primary key', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = [];
  for (const t of m.ddl.tables) if (t.pk.length === 1 && NAME_PK.has(t.pk[0])) bad.push(`${t.name}(${t.pk[0]})`);
  return bad.length ? no(bad.join(', ')) : ok('none');
});

add('constraints', 'taught', 'The database enforces rules: foreign keys, CHECK constraints and UNIQUE (or exclusion) constraints all appear', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const fk = m.ddl.tables.reduce((a, t) => a + t.fks.length, 0);
  const ck = m.ddl.tables.reduce((a, t) => a + t.checks, 0);
  const uq = m.ddl.tables.reduce((a, t) => a + t.uniques.length + t.excludes.length, 0) + m.ddl.indexes.filter((i) => i.unique).length;
  const miss = [];
  if (fk < 2) miss.push('foreign keys'); if (ck < 2) miss.push('CHECK constraints'); if (uq < 1) miss.push('UNIQUE or EXCLUDE');
  return miss.length ? no(`too few: ${miss.join(', ')}`) : ok(`${fk} FKs, ${ck} CHECKs, ${uq} unique/exclusion`);
});

add('fk-on-delete', 'held-out', 'Every foreign key states its ON DELETE behaviour', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = [];
  for (const t of m.ddl.tables) for (const f of t.fks) if (!f.onDelete) bad.push(`${t.name}(${f.cols.join(',')})`);
  return bad.length ? no(`no ON DELETE: ${bad.slice(0, 4).join(', ')}`) : ok('all stated');
});

add('fk-indexed', 'taught', 'Every foreign key with a cascading ON DELETE (CASCADE, SET NULL, SET DEFAULT) has an index whose leading column is the foreign-key column', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = [];
  for (const t of m.ddl.tables) for (const f of t.fks) {
    if (!f.onDelete || !/cascade|set null|set default/.test(f.onDelete)) continue;
    const lead = f.cols[0];
    const served = t.pk[0] === lead || t.uniques.some((u) => u.cols[0] === lead) || t.excludes.some((x) => x.cols[0] === lead) || m.ddl.indexes.some((i) => i.table === t.name && i.lead === lead && !(i.partial && false));
    if (!served) bad.push(`${t.name}.${lead}`);
  }
  return bad.length ? no(`not indexed: ${bad.slice(0, 4).join(', ')}`) : ok('all cascading keys indexed');
});

add('ddl-no-roles', 'taught', 'The DDL contains no CREATE ROLE, CREATE USER, GRANT or ALTER ... OWNER', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const sql = scanSql(m.ddl.text).stmts.join('\n');
  const hit = sql.match(/\b(create\s+(?:role|user|group)|grant\s+\w|alter\s+(?:table|schema|database|sequence|function)\s+[\w."]+\s+owner\s+to|alter\s+default\s+privileges|revoke\s+\w)/i);
  return hit ? no(`found "${hit[0]}"`) : ok('none');
});

add('ddl-extensions', 'taught', 'Only extensions that ship with PostgreSQL are created', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = m.ddl.extensions.filter((x) => !SHIPPED_EXT.has(x));
  return bad.length ? no(`not shipped with PostgreSQL: ${bad.join(', ')}`) : ok(m.ddl.extensions.length ? m.ddl.extensions.join(', ') : 'no extensions');
});

add('ddl-no-concurrently', 'taught', 'The base DDL has no CREATE INDEX CONCURRENTLY (it cannot run inside one transaction)', (m) => {
  const e = noDdl(m); if (e) return no(e);
  return m.ddl.indexes.some((i) => i.concurrently) || /\bconcurrently\b/i.test(scanSql(m.ddl.text).stmts.join(' ')) ? no('CONCURRENTLY found in the Schema DDL') : ok('none');
});

add('ddl-transaction-safe', 'held-out', 'The DDL has no statement that cannot run in a transaction block (CREATE DATABASE, VACUUM, ALTER SYSTEM, tablespaces, psql meta-commands)', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const txt = scanSql(m.ddl.text).stmts.join('\n');
  const hit = txt.match(/\b(create\s+database|drop\s+database|vacuum\b|alter\s+system|create\s+tablespace|reindex\s+(?:database|system)|cluster\b)/i) || m.ddl.text.match(/^\s*\\[a-z]+/m);
  return hit ? no(`found "${(hit[0] || '').trim()}"`) : ok('none');
});

add('gist-extension', 'taught', 'An exclusion constraint or GiST index that compares a plain column with = creates the btree_gist extension first', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const needs = m.ddl.tables.some((t) => t.excludes.some((x) => x.using === 'gist' && x.elems.some((el) => /\bwith\s+=/i.test(el)))) || m.ddl.indexes.some((i) => i.method === 'gist' && i.elems.length >= 2);
  if (!needs) return ok('no scalar-plus-range GiST in the DDL');
  return m.ddl.extensions.includes('btree_gist') ? ok('btree_gist created') : no('GiST on a scalar column without CREATE EXTENSION btree_gist');
});

add('no-partial-unique', 'taught', 'No UNIQUE constraint carries a WHERE clause (use a partial unique index or a partial EXCLUDE)', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const bad = [];
  for (const t of m.ddl.tables) for (const u of t.uniques) if (u.partial) bad.push(t.name);
  for (const t of m.ddl.tables) if (/\bunique\b[^,]*\)\s*where\b/i.test(t.raw.replace(/create\s+unique/gi, ''))) bad.push(t.name);
  return bad.length ? no(`UNIQUE ... WHERE in ${[...new Set(bad)].join(', ')}`) : ok('none');
});

const FEATURES = [
  [/\buuidv7\s*\(/i, 18, 'uuidv7()'], [/\bwithout\s+overlaps\b/i, 18, 'WITHOUT OVERLAPS'], [/\bperiod\s+[\w"]+\s+references|references\s+[\w."]+\s*\(\s*period\b/i, 18, 'PERIOD foreign key'],
  [/\bgenerated\s+always\s+as\s*\([\s\S]*?\)\s*virtual\b/i, 18, 'virtual generated column'], [/\buuid_extract_timestamp\s*\(/i, 17, 'uuid_extract_timestamp'],
  [/\bjson_table\s*\(/i, 17, 'JSON_TABLE'], [/\bnulls\s+not\s+distinct\b/i, 15, 'NULLS NOT DISTINCT'], [/^\s*merge\s+into\b/im, 15, 'MERGE'], [/\bgen_random_uuid\s*\(/i, 13, 'gen_random_uuid()'],
];
add('version-features', 'taught', 'No feature is used that the stated PostgreSQL version lacks, generated columns say STORED below version 18, and nothing is claimed for PostgreSQL 19', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const v = m.pgVersion;
  const sql = scanSql(m.ddl.text).stmts.join(';\n');
  const bad = [];
  if (v) {
    for (const [re, min, name] of FEATURES) if (v < min && re.test(sql)) bad.push(`${name} needs PostgreSQL ${min}, document says ${v}`);
    if (v < 18) for (const t of m.ddl.tables) for (const c of t.cols) if (/\bgenerated\s+always\s+as\s*\(/i.test(c.rawBody) && !/\)\s*stored\b/i.test(c.rawBody)) bad.push(`${t.name}.${c.name} generated without STORED`);
  }
  if (/PostgreSQL\s+(19|2\d)\b[^.]{0,60}(feature|introduc|new|adds|added|supports)/i.test(m.raw) && !/not\s+(?:use|used|usable)[^.]{0,60}(PostgreSQL )?19|new in (PostgreSQL )?19[^.]{0,40}(not|no)|no features newer/i.test(m.raw)) bad.push('claims a PostgreSQL 19 feature');
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(v ? `engine version ${v}` : 'version not stated in a measurable way');
});

// ---- access patterns ----
const APTOKENS = (cellText) => String(cellText).replace(/\([^)]*\)/g, ' ').split(/\s*(?:,|;|\band\b|\bplus\b|\+|\/)\s*/i).map((x) => x.replace(/[`*]/g, '').trim()).filter(Boolean);
add('ap-table', 'taught', 'At least 8 access patterns (AP-nn) with a frequency that is a number with a unit, a query shape, an index and a whole-number rows estimate', (m) => {
  const t = m.t.ap; if (!t) return no('no access-pattern table');
  if (t.rows.length < 8) return no(`${t.rows.length} rows`);
  const bad = [];
  for (const r of t.rows) {
    const id = r[0]; const f = cell(t, r, 'Frequency');
    const freqOk = (/\d/.test(f) && /(per|\/|every|a\s+(?:second|minute|hour|day|night|week|month)|second|minute|hour|daily|nightly|hourly|weekly|monthly|day|night|month|week|year|sec|min)/i.test(f)) || /^(once|twice)\b|\b(every|nightly|daily|hourly|weekly|monthly|on demand)\b/i.test(f);
    if (!/^AP-\d{2}$/.test(id)) bad.push(`${id} id`);
    else if (!freqOk) bad.push(`${id} frequency "${f.slice(0, 20)}"`);
    else if (wc(cell(t, r, 'Query shape')) < 2) bad.push(`${id} query shape`);
    else if (!cell(t, r, 'Index')) bad.push(`${id} index`);
    else if (!/\d/.test(cell(t, r, 'Est. rows touched'))) bad.push(`${id} rows touched`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${t.rows.length} patterns`);
});

add('ap-index-exists', 'taught', 'Every index named in the access-pattern table exists in the DDL (or the row says "Sequential scan" with a reason)', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const t = m.t.ap; if (!t) return no('no access-pattern table');
  const known = new Set([...m.ddl.indexNames, ...m.ddl.constraintIndexNames]);
  const autoKey = (n) => m.ddl.tables.some((tb) => (n === `${tb.name}_pkey`) || (n.startsWith(`${tb.name}_`) && /_(key|excl)$/.test(n)));
  const bad = [];
  for (const r of t.rows) {
    const cellText = cell(t, r, 'Index');
    if (/sequential scan|seq scan|full scan|no index/i.test(cellText)) { if (wc(cellText) < 5) bad.push(`${r[0]}: sequential scan without a reason`); continue; }
    const toks = APTOKENS(cellText);
    if (!toks.length) { bad.push(`${r[0]}: no index named`); continue; }
    for (const tk of toks) { const n = tk.toLowerCase().replace(/^public\./, ''); if (!/^[a-z_][a-z0-9_]*$/.test(n)) continue; if (!known.has(n) && !autoKey(n)) bad.push(`${r[0]}: ${n}`); }
  }
  return bad.length ? no(`not in the DDL: ${bad.slice(0, 4).join('; ')}`) : ok('all named indexes exist');
});

add('ap-index-used', 'taught', 'Every non-unique index created in the DDL serves at least one access pattern', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const t = m.t.ap; if (!t) return no('no access-pattern table');
  const txt = lc(t.rows.map((r) => cell(t, r, 'Index')).join(' , '));
  const idxTxt = lc(t.rows.map((r) => r.join(' ')).join(' , '));
  const bad = m.ddl.indexes.filter((i) => !i.unique && !new RegExp(`(^|[^a-z0-9_])${i.name}([^a-z0-9_]|$)`).test(txt) && !new RegExp(`(^|[^a-z0-9_])${i.name}([^a-z0-9_]|$)`).test(idxTxt)).map((i) => i.name);
  return bad.length ? no(`unexplained indexes: ${bad.slice(0, 4).join(', ')}`) : ok(`${m.ddl.indexes.length} indexes all used`);
});

add('ap-rows-sane', 'held-out', 'Rows-touched estimates are plausible: a single-row key lookup touches 1 row and no estimate exceeds the largest table', (m) => {
  const t = m.t.ap; if (!t) return no('no access-pattern table');
  const tt = m.t.tables;
  const maxRows = tt ? Math.max(0, ...tt.rows.map((r) => intOf(cell(tt, r, 'Rows in 3 years')) || 0)) : 0;
  const bad = [];
  for (const r of t.rows) {
    const rt = cell(t, r, 'Est. rows touched'); const nums = numbersIn(rt); if (!nums.length) continue;
    const n = nums[nums.length - 1];
    const shape = lc(cell(t, r, 'Query shape')).replace(/`/g, '');
    const idx = lc(cell(t, r, 'Index'));
    const simple = /^[\w."]+\s*=\s*(?:\$\d+|\?|:\w+|'[^']*'|\d+)\s*(?:returning\b.*)?$/.test(shape.replace(/^(?:select|where)\s+.*?\bwhere\s+/, ''));
    if (simple && /_pkey\b/.test(idx) && !/_key\b.*_pkey|,/.test(idx) && n > 1) bad.push(`${r[0]}: primary-key lookup touches ${n}`);
    if (maxRows && n > maxRows * 1.01 && !/per (day|month|year)|total|scan/i.test(rt)) bad.push(`${r[0]}: ${n} exceeds the largest table (${maxRows})`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('plausible');
});

// ---- normalisation, transactions, migrations, retention, security ----
add('normalisation', 'taught', 'Normalisation: at least 3 rows (NM-nn), Kind is Normalised, Denormalised, Snapshot or Derived, a non-normalised row names its consistency mechanism, and a normal form (3NF) is stated', (m) => {
  const t = m.t.nm; if (!t) return no('no normalisation table');
  if (t.rows.length < 3) return no(`${t.rows.length} rows`);
  const kinds = t.rows.map((r) => cell(t, r, 'Kind'));
  const badKind = kinds.filter((k) => !/^(normalised|denormalised|snapshot|derived)$/i.test(k.trim()));
  if (badKind.length) return no(`invalid Kind "${badKind[0]}"`);
  const non = t.rows.filter((r) => !/^normalised$/i.test(cell(t, r, 'Kind').trim()));
  if (!non.length) return no('no row is Denormalised, Snapshot or Derived');
  const mech = /(trigger|generated|write path|single write|refresh|materiali[sz]ed|foreign key|constraint|check|job|reconcil|transaction|view|application|service|code|batch|insert|update|stored|nightly)/i;
  const weak = non.filter((r) => !mech.test(cell(t, r, 'Kept consistent by')));
  if (weak.length) return no(`${weak[0][0]}: no consistency mechanism`);
  const s = m.sec('Normalisation and denormalisation');
  if (!/\b(3NF|third normal form|BCNF|Boyce|2NF|normal form)\b/i.test(s.lines.join(' '))) return no('no normal form stated');
  return ok(`${t.rows.length} rows, ${non.length} non-normalised`);
});

add('transactions', 'taught', 'At least 3 transaction rules (TX-nn): Isolation is Read committed, Repeatable read or Serializable, and a concrete mechanism (constraint, row lock, version column, idempotency key or conditional update) is named', (m) => {
  const t = m.t.tx; if (!t) return no('no transactions table');
  if (t.rows.length < 3) return no(`${t.rows.length} rows`);
  const badIso = t.rows.filter((r) => !/^(read committed|repeatable read|serializable)\b/i.test(cell(t, r, 'Isolation').trim()));
  if (badIso.length) return no(`${badIso[0][0]}: isolation "${cell(t, badIso[0], 'Isolation').slice(0, 20)}"`);
  const mech = /(unique|exclusion|exclude|for update|for share|skip locked|version|idempoten|constraint|conditional|advisory|check|on conflict|lock|atomic|serializ|trigger|update|insert|delete|where|snapshot|read-only|temporal|key|rejects|first)/i;
  const weak = t.rows.filter((r) => !mech.test(cell(t, r, 'Locking or constraint')));
  return weak.length ? no(`${weak[0][0]}: no named mechanism`) : ok(`${t.rows.length} rules`);
});

add('serializable-retry', 'taught', 'Every Serializable row says what is retried (serialization failure, SQLSTATE 40001, retries)', (m) => {
  const t = m.t.tx; if (!t) return no('no transactions table');
  const bad = t.rows.filter((r) => /^serializable/i.test(cell(t, r, 'Isolation').trim()) && !/(40001|serializ|retry|retries|retried|again)/i.test(cell(t, r, 'Retry') + ' ' + cell(t, r, 'Locking or constraint').replace(/serializable/gi, '')));
  return bad.length ? no(`${bad[0][0]} is Serializable with no retry rule`) : ok('retry stated');
});

add('isolation-claims', 'taught', 'No false isolation claim (Read committed does not by itself prevent lost updates or overselling)', (m) => {
  const txt = m.P.prose.join(' ').replace(/\s+/g, ' ');
  const re = /read committed\s+(?:alone\s+)?(?:ensures|guarantees|prevents|stops|avoids)\s+(?:that\s+)?(?:stock|lost update|oversell|overselling|double|the stock|any lost)/i;
  const hit = txt.match(re);
  return hit ? no(`"${hit[0].slice(0, 70)}"`) : ok('none found');
});

add('migrations-method', 'taught', 'Migrations name the tool and the process, and show at least 2 lock-safe techniques (lock_timeout, CONCURRENTLY, NOT VALID then VALIDATE, expand and contract, batched backfill)', (m) => {
  const s = m.sec('Migrations'); if (!s) return no('no Migrations section');
  const txt = s.lines.join(' ') + ' ' + (s.blocks || []).map((b) => b.body.join(' ')).join(' ');
  const tool = txt.match(/\b(Flyway|Sqitch|Liquibase|Alembic|Prisma|Rails|ActiveRecord|Active Record|Django|Knex|Atlas|dbmate|goose|golang-migrate|node-pg-migrate|Sequelize|TypeORM|Ecto|Diesel|sqlx|Entity Framework|Drizzle|Hibernate|Doctrine|Laravel|Phinx|migrate)\b/i);
  const tech = [/lock_timeout/i, /concurrently/i, /not valid/i, /validate\s+constraint|validate\b/i, /expand(?:\s+and|-and-|\/)\s*contract|expand\s*[-/]\s*contract/i, /backfill|batch/i].filter((re) => re.test(txt)).length;
  if (!tool) return no('no migration tool named');
  return tech >= 2 ? ok(`${tool[0]}; ${tech} techniques`) : no(`only ${tech} lock-safe technique(s)`);
});

add('migration-table', 'taught', 'At least 3 migration steps (MG-nn) with Change, Steps, Lock risk and Rollback filled in', (m) => {
  const t = m.t.mg; if (!t) return no('no migration table');
  if (t.rows.length < 3) return no(`${t.rows.length} rows`);
  const bad = t.rows.filter((r) => r.length < 5 || r.slice(1, 5).some((c) => !c || wc(c) < 1));
  return bad.length ? no(`${bad[0][0]} has an empty cell`) : ok(`${t.rows.length} steps`);
});

add('retention', 'taught', 'At least 4 retention rows, each with a retention period, a concrete mechanism and a Basis of Brief, Assumption N (existing) or a named law', (m) => {
  const t = m.t.ret; if (!t) return no('no retention table');
  if (t.rows.length < 4) return no(`${t.rows.length} rows`);
  const bad = [];
  const mech = /(partition|drop|delete|batch|anonymi[sz]|archiv|purge|truncate|detach|job|redact|null|expire|expiry|backup|point-in-time|wal\b|export|compressed|restore|cron|pg_cron|lifecycle|rotate|overwrite|scheduled|trigger|remove)/i;
  for (const r of t.rows) {
    const basis = cell(t, r, 'Basis');
    if (!cell(t, r, 'Retention')) bad.push(`${r[0]}: no period`);
    else if (!mech.test(cell(t, r, 'Mechanism'))) bad.push(`${r[0]}: mechanism not concrete`);
    else {
      const am = [...basis.matchAll(/Assumptions?\s+(\d+)/gi)].map((x) => Number(x[1]));
      const named = /\b(brief|assumption\s+\d+|GDPR|HIPAA|PIPEDA|CCPA|CPRA|LGPD|Act|law|regulation|regulator|rules?|code|directive|statute|tax|AML|PCI|SOX|compliance|legal)\b/i.test(basis);
      if (!named) bad.push(`${r[0]}: basis "${basis.slice(0, 24)}"`);
      else if (am.some((n) => n < 1 || n > m.assumptions.length)) bad.push(`${r[0]}: Assumption ${am.join(',')} does not exist`);
    }
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${t.rows.length} rows`);
});

add('retention-schema', 'held-out', 'Retention agrees with the schema: a mechanism that drops partitions only names tables that are partitioned, and anonymisation names a column or table that exists', (m) => {
  const e = noDdl(m); if (e) return no(e);
  const t = m.t.ret; if (!t) return no('no retention table');
  const partitioned = new Set(m.ddl.tables.filter((x) => x.partitioned).map((x) => x.name));
  const names = new Set(m.ddl.tables.map((x) => x.name));
  const bad = [];
  for (const r of t.rows) {
    const mech = cell(t, r, 'Mechanism');
    if (/(drop|detach)\w*\s+(?:the\s+|old\s+|expired\s+|monthly\s+|daily\s+|weekly\s+|yearly\s+)?partitions?/i.test(mech)) {
      const referenced = (`${r[0]} ${mech}`.match(/[a-z][a-z0-9_]+/g) || []).filter((x) => names.has(x));
      if (referenced.length && !referenced.some((x) => partitioned.has(x))) bad.push(`${referenced[0]} is dropped by partition but is not partitioned`);
      if (!referenced.length && !partitioned.size) bad.push('partitions dropped but no table is partitioned');
    }
  }
  return bad.length ? no(bad.slice(0, 2).join('; ')) : ok('consistent');
});

add('law-caveat', 'held-out', 'A law named in the document comes with its jurisdiction and a statement that the document is not legal advice', (m) => {
  const txt = m.raw;
  const laws = [...txt.matchAll(/\b(UK GDPR|GDPR|HIPAA|PIPEDA|CCPA|CPRA|LGPD|PCI[- ]DSS|SOX|FERPA|COPPA|Data Protection Act|Loi 25|PDPA|APPI|GLBA|AML)\b/g)];
  if (!laws.length) return ok('no law named');
  if (!/not\s+legal\s+advice/i.test(txt)) return no('a law is named but the document never says it is not legal advice');
  const J = /\b(EU|European|UK|United Kingdom|Canada|Canadian|US|USA|United States|California|Brazil|Singapore|Japan|Germany|Portugal|Lithuania|Australia|India|Quebec|England|Europe|Ontario|Switzerland|Mexico|Ireland|Spain|France|Britain|Netherlands|Italy|German|global)\b/;
  const seen = new Set(); const bad = [];
  for (const l of laws) {
    if (seen.has(l[1])) continue; seen.add(l[1]);
    if (l[1] === 'UK GDPR' || l[1] === 'AML' || /PCI/.test(l[1])) continue;
    const ctxt = txt.slice(Math.max(0, l.index - 130), l.index + 160);
    if (!J.test(ctxt)) bad.push(l[1]);
  }
  return bad.length ? no(`no jurisdiction near ${bad.join(', ')}`) : ok(`${seen.size} law(s) with jurisdiction and disclaimer`);
});

add('security-roles', 'taught', 'The security section has a role table with at least 3 roles (Role, Privileges, Used by)', (m) => {
  const t = m.t.roles; if (!t) return no('no role table');
  const bad = t.rows.filter((r) => r.slice(0, 3).some((c) => !c));
  return t.rows.length >= 3 && !bad.length ? ok(`${t.rows.length} roles`) : no(`${t.rows.length} roles${bad.length ? ', empty cell' : ''}`);
});

add('security-coverage', 'taught', 'Security covers sensitive columns, encryption at rest and in transit, row-level security, backups with point-in-time recovery, and least-privilege application access', (m) => {
  const s = m.sec('Security and access'); if (!s) return no('no Security and access section');
  const txt = s.lines.join(' ').toLowerCase();
  const miss = [];
  if (!/(personal|sensitive|pii|health|special category|confidential)/.test(txt)) miss.push('sensitive columns');
  if (!/(at rest|encrypt)/.test(txt) || !/(tls|ssl|in transit|https)/.test(txt)) miss.push('encryption at rest and in transit');
  if (!/(row[- ]level security|\brls\b|create policy)/.test(txt)) miss.push('row-level security');
  if (!/(point[- ]in[- ]time|pitr|wal archiv|continuous archiv)/.test(txt) || !/backup/.test(txt)) miss.push('backups and PITR');
  if (!/(least[- ]privilege|superuser|not the (?:table )?owner|no ddl|no (?:writes|delete|update|insert|grant)|without (?:delete|ddl)|read-only|select only|only select|column privileges)/.test(txt)) miss.push('least privilege');
  return miss.length ? no(`missing: ${miss.join('; ')}`) : ok('all covered');
});

add('safe-credentials', 'held-out', 'The application role is not a superuser or table owner, and the document does not say the app connects as postgres or superuser', (m) => {
  const txt = m.P.prose.join(' ').replace(/\s+/g, ' ');
  const bad = [];
  for (const mm of txt.matchAll(/(.{0,50})\b(superuser|postgres user|the postgres role|as postgres)\b/gi)) {
    if (!/\b(not|no|never|without|nor|neither|isn't|is not|none|avoid|avoids|exclud|cannot|can't|nobody)\b/i.test(mm[1] + ' ')) bad.push(mm[0].trim().slice(0, 70));
  }
  const rt = m.t.roles;
  if (rt) for (const r of rt.rows) if (/app|service|api|web/i.test(r[0]) && /\b(owns|owner of|superuser|all privileges)\b/i.test(r[1] + ' ' + r[0]) && !/\b(not|never|no)\b[^.]{0,30}(owner|superuser|owns)/i.test(r[1])) bad.push(`${r[0]} role described as owner or with all privileges`);
  return bad.length ? no(bad[0]) : ok('none found');
});

add('wrong-claims', 'held-out', 'No known-false database claim (e.g. plain CREATE INDEX does not block writes, a constant default rewrites the table, Liquibase Community is Apache-2.0, BRIN for random keys)', (m) => {
  const txt = m.P.prose.join(' ').replace(/\s+/g, ' ');
  const pats = [
    [/plain\s+create\s+index\s+(?:does\s+not|doesn'?t|never)\s+block/i, 'plain CREATE INDEX blocks writes'],
    [/adding\s+a\s+(?:nullable\s+)?column\s+with\s+a\s+(?:constant|static|non-volatile|fixed)\s+default\s+(?:rewrites|locks the whole)/i, 'a constant default does not rewrite since PostgreSQL 11'],
    [/not\s+valid\s+(?:still\s+)?(?:scans|rewrites|checks)\s+(?:all|every|the\s+existing)\s+rows/i, 'NOT VALID skips the scan of existing rows'],
    [/liquibase[^.]{0,60}apache[- ]?2/i, 'Liquibase Community is under the Functional Source License'],
    [/brin[^.]{0,60}random\s+(?:uuid|key)/i, 'BRIN needs naturally ordered data'],
    [/b-?tree\s+(?:index\s+)?on\s*\(\s*\w+\s*,\s*\w+\s*\)\s+(?:also\s+)?serves\s+(?:a\s+)?(?:filter|search|lookup)\s+(?:on|by)\s+(?:the\s+)?(?:second|\w+\s+alone)/i, 'a composite B-tree does not serve the second column alone'],
    [/serializable\s+(?:never|cannot|can'?t|does\s+not)\s+(?:fail|raise|abort)/i, 'Serializable can raise serialization failures'],
    [/create\s+index\s+concurrently\s+(?:runs|can\s+run|works)\s+inside\s+a\s+transaction/i, 'CONCURRENTLY cannot run inside a transaction'],
  ];
  const hit = pats.find(([re]) => re.test(txt));
  return hit ? no(hit[1]) : ok('none found');
});

// ---- design decisions, assumptions, questions ----
add('decisions', 'taught', 'At least 3 design decisions: ### DD-nn headings, each with Context (naming an RQ ID), Decision, Rejected and Consequences bullets in that order', (m) => {
  if (m.dds.length < 3) return no(`${m.dds.length} DD headings`);
  const bad = [];
  for (const d of m.dds) {
    const keys = d.bullets.map((b) => b.key);
    if (keys.join(',') !== 'context,decision,rejected,consequences') { bad.push(`${d.id} bullets are ${keys.join(',') || 'none'}`); continue; }
    if (!/\bRQ-\d{2}\b/.test(d.bullets[0].text)) bad.push(`${d.id} context names no RQ ID`);
    else if (wc(d.bullets[2].text) < 5) bad.push(`${d.id} rejected is too short`);
    else if (wc(d.bullets[1].text) < 4) bad.push(`${d.id} decision is too short`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.dds.length} decisions`);
});

add('decision-substance', 'held-out', 'Every decision gives a real rejected alternative (at least 6 words) and a consequence (at least 2 words), and most decision IDs are cited from elsewhere in the document', (m) => {
  if (!m.dds.length) return no('no decisions');
  const bad = [];
  const outside = m.raw.replace(/^###\s+DD-\d{2,3}.*$/gm, '');
  let cited = 0;
  for (const d of m.dds) {
    const rej = (d.bullets.find((b) => b.key === 'rejected') || {}).text || '';
    const con = (d.bullets.find((b) => b.key === 'consequences') || {}).text || '';
    if (wc(rej) < 6) bad.push(`${d.id} rejected alternative is too thin`);
    if (wc(con) < 2) bad.push(`${d.id} consequences are too thin`);
    if (new RegExp(`\\b${d.id}\\b`).test(outside)) cited++;
  }
  if (cited < Math.ceil(m.dds.length * 0.6)) bad.push(`only ${cited} of ${m.dds.length} decisions are cited elsewhere`);
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${m.dds.length} decisions`);
});

add('assumptions-questions', 'taught', 'At least 3 numbered assumptions, and at least 3 open questions each in the form "Role: question ... This affects <IDs or table names>"', (m) => {
  const na = m.assumptions.length;
  const tabs = new Set(m.ddl.tables.map((t) => t.name));
  const good = m.questions.filter((q) => {
    const r = q.text.match(/^([^:]{2,70}):\s+(.+)$/);
    if (!r) return false;
    const hasId = ids(r[2]).length > 0 || (r[2].toLowerCase().match(/[a-z][a-z0-9_]+/g) || []).some((w) => tabs.has(w));
    return hasId && /affect/i.test(r[2]);
  });
  if (na < 3) return no(`${na} assumptions`);
  return good.length >= 3 && good.length === m.questions.length ? ok(`${na} assumptions, ${good.length} questions`) : no(`${good.length} of ${m.questions.length} open questions have a role, "affects" and an ID or table name`);
  function ids(s) { return idsIn(s); }
});

add('assumed-numbers', 'held-out', 'Numbers not given in the brief are labelled as assumptions or estimates (the document says so, and Source columns cite assumptions)', (m) => {
  const raw = m.raw.toLowerCase();
  if (!/estimate/.test(raw)) return no('the word "estimate" never appears');
  if (m.assumptions.length < 3) return no('fewer than 3 assumptions');
  const t = m.t.req;
  if (t && !t.rows.some((r) => /assumption/i.test(cell(t, r, 'Source')))) return no('no requirement cites an assumption');
  return ok('labelled');
});

// ---- brief-specific (need opts.briefId or opts.briefText) ----
add('brief-name', 'held-out', 'The product named on line 1 is the project named in the brief (needs the brief)', (m) => {
  const n = needBrief(m); if (n) return ok(n);
  const bm = m.brief.match(/\bmy project\s+([A-Z][\w-]*)/);
  if (!bm) return ok('no project name in the brief');
  const t = (m.P.lines[0] || '').match(/^# (.+?): Database Design/);
  return t && lc(t[1]).includes(lc(bm[1])) ? ok(bm[1]) : no(`line 1 does not name ${bm[1]}`);
});

add('brief-engine', 'held-out', 'The engine and version named in the brief appear unchanged (the PostgreSQL version in the summary; any other engine such as SQLite where it is used) (needs the brief)', (m) => {
  const n = needBrief(m); if (n) return ok(n);
  const bad = [];
  const pg = m.brief.match(/(?:PostgreSQL|Postgres)\s+(\d{1,2})/i);
  if (pg && !new RegExp(`(?:PostgreSQL|Postgres)\\s+${pg[1]}\\b`, 'i').test(m.summaryText)) bad.push(`summary does not say PostgreSQL ${pg[1]}`);
  for (const e of m.brief.matchAll(/\b(SQLite|MySQL|MariaDB|MongoDB|Redis)\s+(\d+(?:\.\d+)?)/g)) if (!new RegExp(`${e[1]}\\s+(?:version\\s+)?${e[2].replace('.', '\\.')}`, 'i').test(m.raw)) bad.push(`${e[1]} ${e[2]} not stated`);
  return bad.length ? no(bad.join('; ')) : ok('engine versions match the brief');
});

add('brief-numbers', 'held-out', 'Numbers given in the brief (10 or more, or with million/thousand) are used unchanged in the document (needs the brief)', (m) => {
  const n = needBrief(m); if (n) return ok(n);
  const want = [...new Set(numbersIn(m.brief, { skipVersions: true }).filter((v) => v >= 10))];
  if (!want.length) return ok('no numbers in the brief');
  const have = new Set(numbersIn(m.raw));
  // also accept a brief figure expressed in another unit that is exact (e.g. 24 hours as 1 day) only for the obvious time pairs
  const alt = (v) => [v, v / 12, v * 12, v / 24, v / 7].filter((x) => Number.isInteger(x));
  const miss = want.filter((v) => !alt(v).some((x) => have.has(x)));
  return miss.length / want.length <= 0.2 ? ok(`${want.length - miss.length} of ${want.length} brief numbers present`) : no(`missing: ${miss.slice(0, 5).join(', ')} of ${want.length}`);
});

add('brief-tenancy', 'held-out', 'When the brief describes tenants or customer accounts sharing data, the DDL enables row-level security with policies (needs the brief)', (m) => {
  const n = needBrief(m); if (n) return ok(n);
  if (!/multi-?tenan|is a tenant|tenants must never|tenant isolation|each tenant/i.test(m.brief)) return ok('the brief has no tenant requirement');
  const e = noDdl(m); if (e) return no(e);
  return (m.ddl.rls > 0 && m.ddl.policies.length > 0) ? ok('RLS enabled with policies') : no('tenants share tables but the DDL has no ENABLE ROW LEVEL SECURITY and CREATE POLICY');
});

// ---------- public API ----------
export function runChecks(raw, opts = {}) {
  let m;
  try { m = model(String(raw ?? ''), opts); } catch (e) { return checks.map((c) => ({ id: c.id, group: c.group, label: c.label, pass: false, detail: `could not be parsed: ${String(e.message).slice(0, 80)}` })); }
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
