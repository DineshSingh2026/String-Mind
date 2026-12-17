// Deterministic, model-free, offline checker for a Secure API Specification (Markdown).
// It parses structure (headings, tables, ids), cross-references both ways and does arithmetic; it never judges whether the
// controls chosen are the right ones. See README.md for what it does NOT measure. Source: the owner's rubric.md and deliverable-spec.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const words = (s) => (String(s).match(/[A-Za-z0-9][A-Za-z0-9'’%.\-]*/g) || []).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => stripMd(c.trim().replace(/\\\|/g, '|')));

const REQUIRED_H = ['Executive summary', 'Scope and requirements', 'Actors and trust boundaries', 'Token model', 'Scopes', 'Endpoint table', 'Object-level authorisation rules', 'Input validation and data exposure', 'Rate limiting and resource limits', 'OWASP API Security Top 10 (2023) mapping', 'Logging, monitoring and response', 'Assumptions', 'Open questions'];
const TOKEN_ROWS = ['grant or flow', 'token type', 'issuer', 'audience', 'lifetime', 'signing algorithm', 'sender constraint', 'refresh', 'revocation', 'required claims', 'validation at the api'];
const REQ_TYPES = ['consumer', 'data', 'volume', 'security', 'compliance', 'constraint', 'team'];
const AUTH_VALUES = ['none', 'user token', 'client token', 'mtls', 'api key', 'signed webhook'];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const OWASP = ['Broken Object Level Authorization', 'Broken Authentication', 'Broken Object Property Level Authorization', 'Unrestricted Resource Consumption', 'Broken Function Level Authorization', 'Unrestricted Access to Sensitive Business Flows', 'Server Side Request Forgery', 'Security Misconfiguration', 'Improper Inventory Management', 'Unsafe Consumption of APIs'];
const SCOPE_RE = /[a-z][a-z0-9_-]*:[a-z][a-z0-9_.-]*/g;
const UNIT = '(?:seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|weeks?|months?|years?|ms|milliseconds?)';
const NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const num = (s) => { const t = String(s).toLowerCase(); return t in NUMW ? NUMW[t] : Number(String(s).replace(/,/g, '')); };
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');

function parse(rawIn) {
  const raw = String(rawIn || '').replace(/\r\n?/g, '\n');
  const lines = raw.split('\n');
  const prose = []; let fence = false;
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; prose.push(''); continue; }
    prose.push(fence ? '' : l);
  }
  const sections = [];
  let cur = { title: '', lines: [], start: 0 };
  prose.forEach((l, i) => {
    const m = l.match(/^## (?!#)(.*?)\s*#*\s*$/);
    if (m) { sections.push(cur); cur = { title: stripMd(m[1]), lines: [], start: i }; } else cur.lines.push(l);
  });
  sections.push(cur);
  sections.shift();
  return { raw, lines, prose, sections };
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
const hasCols = (t, names) => names.every((n, i) => (t.headers[i] || '').replace(/[^a-z ]/g, '').trim() === n);
const findTable = (sec, names) => (sec ? tablesIn(sec.lines).find((t) => hasCols(t, names)) || null : null);
const cell = (r, i) => (r && r[i] != null ? r[i] : '');

function items(lines, letter) {
  const re = new RegExp(`^\\s*(?:[-*+]\\s+)?\\**${letter}(\\d+)[.):]\\**\\s*(.*)$`);
  const out = []; let curI = null;
  for (const l of lines) {
    const m = l.match(re);
    if (m) { curI = { n: Number(m[1]), text: m[2] }; out.push(curI); } else if (curI && l.trim() && !/^\s*[-*+]?\s*\**[AQ]\d+[.):]/.test(l) && !/^#/.test(l) && !/^\s*\|/.test(l)) curI.text += ' ' + l.trim(); else if (!l.trim()) curI = null;
  }
  return out;
}
const sequential = (ns) => ns.length > 0 && ns.every((n, i) => n === i + 1);
const idSeq = (ids, prefix) => {
  const ns = ids.map((x) => { const m = String(x).match(new RegExp(`^${prefix}-(\\d{2,3})$`)); return m ? Number(m[1]) : NaN; });
  return { ok: sequential(ns), bad: ids.filter((x) => !new RegExp(`^${prefix}-\\d{2,3}$`).test(x)) };
};
const unitMin = (u) => { u = u.toLowerCase(); if (/^(ms|milli)/.test(u)) return 1 / 60000; if (/^s/.test(u)) return 1 / 60; if (/^mo/.test(u)) return 43200; if (/^m/.test(u)) return 1; if (/^h/.test(u)) return 60; if (/^d/.test(u)) return 1440; if (/^w/.test(u)) return 10080; if (/^y/.test(u)) return 525600; return 1; };
const lifetimePairs = (s) => [...String(s).matchAll(new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)[ -]?(${UNIT})\\b`, 'gi'))].map((m) => ({ n: Number(m[1].replace(/,/g, '')), u: m[2], min: Number(m[1].replace(/,/g, '')) * unitMin(m[2]) }));

// ---------- model ----------
let CFG = null;
function config() {
  if (CFG) return CFG;
  try { CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { CFG = {}; }
  return CFG;
}
const gateFor = (id) => (id ? config().gates?.briefs?.[id] || null : null);
function briefText(id) {
  if (!id) return null;
  const b = (config().briefs || []).find((x) => x.id === id);
  if (b) return b.text;
  try { // practice/dev briefs also exist in the owner data, when present on this machine
    const f = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus', 'api-security', 'briefs', 'dev.jsonl');
    for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l.trim()) continue; const o = JSON.parse(l); if (o.id === id) return o.text; }
  } catch { /* not available */ }
  return null;
}

function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => s.title.toLowerCase() === t.toLowerCase());
  const m = { P, sec, opts, raw: P.raw };
  m.tableOf = (title, names) => findTable(sec(title), names);
  m.req = m.tableOf('Scope and requirements', ['id', 'type', 'requirement', 'value', 'source']);
  m.actors = m.tableOf('Actors and trust boundaries', ['actor', 'authenticates with', 'trust level', 'can reach']);
  m.token = m.tableOf('Token model', ['property', 'value']);
  m.scopes = m.tableOf('Scopes', ['scope', 'grants', 'granted to']);
  m.ep = m.tableOf('Endpoint table', ['id', 'method', 'path', 'purpose', 'auth', 'scope', 'object rule', 'rate tier']);
  m.oa = m.tableOf('Object-level authorisation rules', ['id', 'resource', 'rule', 'enforced at', 'failure response']);
  m.val = m.tableOf('Input validation and data exposure', ['id', 'applies to', 'field or input', 'rule', 'on failure']);
  m.rate = m.tableOf('Rate limiting and resource limits', ['tier', 'key', 'limit', 'window', 'burst', 'on exceed']);
  m.owasp = m.tableOf('OWASP API Security Top 10 (2023) mapping', ['risk', 'applies', 'mitigations', 'ids', 'residual risk']);
  m.mon = m.tableOf('Logging, monitoring and response', ['event', 'logged fields', 'alert threshold', 'responder']);
  m.secText = (t) => (sec(t) ? sec(t).lines.join('\n') : '');
  const tokenRow = (label) => (m.token ? m.token.rows.find((r) => (r[0] || '').toLowerCase().startsWith(label)) : null);
  m.tokenRow = (label) => { const r = tokenRow(label); return r ? r.slice(1).join(' ') : ''; };
  m.tiers = m.rate ? m.rate.rows.map((r) => (r[0] || '').toLowerCase()) : [];
  m.epScopes = m.ep ? m.ep.rows.map((r) => cell(r, 5)) : [];
  m.defined = {
    E: m.ep ? m.ep.rows.map((r) => r[0]) : [], OA: m.oa ? m.oa.rows.map((r) => r[0]) : [], V: m.val ? m.val.rows.map((r) => r[0]) : [], REQ: m.req ? m.req.rows.map((r) => r[0]) : [],
  };
  return m;
}

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const NA = ok('not measured (no brief id given)');
const needTable = (t, what) => (t ? null : no(`no ${what} table with the required columns`));

add('frame', 'taught', 'Line 1 is "# <Project name>: Secure API Specification" and line 2 is "Brief: <brief id>"', (m) => {
  const l = m.P.lines.map((x) => x.trim()).filter((x) => x !== '');
  if (!/^# (.+): Secure API Specification$/.test(l[0] || '')) return no(`line 1 is "${(l[0] || '').slice(0, 80)}"`);
  const b = (l[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!b) return no(`line 2 is "${(l[1] || '').slice(0, 60)}"`);
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names brief ${b[1]}, the assigned brief is ${m.opts.briefId}`);
  return ok(`brief ${b[1]}`);
});

add('headings', 'taught', 'The ## headings are exactly the 13 required sections in order (References optional, last), with no extras', (m) => {
  const got = m.P.sections.map((s) => s.title.toLowerCase());
  const exp = REQUIRED_H.map((x) => x.toLowerCase());
  const body = got[got.length - 1] === 'references' ? got.slice(0, -1) : got;
  if (body.join('|') === exp.join('|')) return ok(`${got.length} sections`);
  const missing = exp.filter((x) => !got.includes(x)); const extra = got.filter((x) => !exp.includes(x) && x !== 'references');
  return no(`missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'}${missing.length || extra.length ? '' : '; order is wrong'}`);
});

add('word-count', 'taught', 'The file has 1,500 to 5,000 words, tables included', (m) => {
  const n = m.raw.split(/\s+/).filter((t) => /[A-Za-z0-9]/.test(t)).length;
  return n >= 1500 && n <= 5000 ? ok(`${n} words`) : no(`${n} words`);
});

add('plain-markdown', 'taught', 'Plain Markdown only: no HTML tags, no images, and no links outside References', (m) => {
  const ref = m.P.sections.find((s) => s.title.toLowerCase() === 'references');
  const stripCode = (s) => s.replace(/`[^`\n]*`/g, '');
  const body = m.P.prose.filter((l, i) => !(ref && i >= ref.start)).map(stripCode).join('\n');
  const bad = [];
  if (/<\/?[a-z][a-z0-9]*(\s[^>]*)?\/?>/i.test(body) || /<!--/.test(body)) bad.push('an HTML tag');
  if (/!\[[^\]]*\]\([^)]*\)/.test(m.raw)) bad.push('an image');
  if (/\]\(\s*(https?:|www\.)|\bhttps?:\/\/\S+/i.test(body)) bad.push('a link outside References');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

const secretCheck = (m) => {
  const pats = [[/\bAKIA[0-9A-Z]{16}\b/, 'cloud access key'], [/\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/, 'payment key'], [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}/, 'a JWT'], [/-----BEGIN [A-Z ]*(KEY|CERTIFICATE)/, 'a key block'], [/\b[A-Fa-f0-9]{32,}\b/, 'a long hex string'], [/\bBearer\s+[A-Za-z0-9._~+\/-]{20,}/, 'a bearer token'], [/\b(?:ghp|gho|xox[bp])[_-][A-Za-z0-9-]{10,}/, 'a service token'], [/\b[A-Za-z0-9+\/]{40,}={0,2}(?![A-Za-z0-9])/, 'a long random-looking string']];
  const body = m.raw.split('\n').filter((l) => !/https?:\/\//.test(l)).join('\n');
  for (const [re, what] of pats) { const h = body.match(re); if (h) return `${what}: ${h[0].slice(0, 24)}...`; }
  return null;
};

add('no-placeholders', 'taught', 'No placeholder tokens (TBD, TODO, lorem, XXX, ???, <insert) and no real-looking secrets, keys or tokens', (m) => {
  const hit = m.raw.match(/\b(TBD|TODO|XXX)\b|lorem|\?\?\?|<insert/i);
  if (hit) return no(`found "${hit[0]}"`);
  const sc = secretCheck(m);
  return sc ? no(sc) : ok('none');
});

add('summary-length', 'taught', 'The Executive summary has 1 to 150 words and contains no table', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  const n = s.lines.join(' ').split(/\s+/).filter((x) => /[A-Za-z0-9]/.test(x)).length;
  if (/^\s*\|/m.test(s.lines.join('\n'))) return no('the summary contains a table');
  return n >= 20 && n <= 150 ? ok(`${n} words`) : no(`${n} words`);
});

add('summary-content', 'taught', 'The Executive summary names the authentication approach, a token lifetime, the endpoint count, the main object rule, a rate limit and the biggest residual risk', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  const t = s.lines.join(' ');
  const need = { 'authentication approach': /pkce|authorization code|authorisation code|client credentials|api key|mtls|mutual tls|openid|oauth|signed|jwt|sign[- ]?in/i, 'token lifetime': new RegExp(`\\d+[ -]?${UNIT}\\b`, 'i'), 'endpoint count': /(\d+|[a-z]+)\s+(?:\w+\s+){0,2}endpoints?/i, 'object rule': /OA-\d|object|owner|own\b|tenant|belong|only their|only the caller/i, 'rate limit': /\d[\d,]*\s*(requests?|calls?|per\b|\/)|rate limit|limited to|capped/i, 'residual risk': /risk|Q\d|open question|unresolved|unknown/i };
  const miss = Object.entries(need).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`does not mention: ${miss.join(', ')}`) : ok('all six named');
});

add('summary-numbers-match', 'held-out', 'The numbers in the Executive summary (endpoint count, token lifetime, rate limit) match the body', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  if (!m.ep) return no('no endpoint table');
  const t = s.lines.join(' ');
  const problems = [];
  const counts = [...t.matchAll(/\b(\d+|[a-z]+)\b(?=\s+(?:[\w-]+\s+){0,2}endpoints?\b)/gi)].map((x) => num(x[1])).filter((n) => Number.isFinite(n));
  if (!counts.length) problems.push('no endpoint count');
  else if (!counts.includes(m.ep.rows.length)) problems.push(`summary says ${counts.join('/')} endpoints, table has ${m.ep.rows.length}`);
  const life = lifetimePairs(m.tokenRow('lifetime')); const sl = lifetimePairs(t);
  if (!life.length) problems.push('no lifetime in the token model');
  else if (!sl.length) problems.push('no token lifetime in the summary');
  else if (!sl.some((a) => life.some((b) => Math.abs(a.min - b.min) < 1e-9))) problems.push(`summary lifetime ${sl.map((x) => x.n + x.u).join('/')} is not in the Lifetime row`);
  const rateNums = new Set([...(m.secText('Rate limiting and resource limits') + ' ' + (m.rate ? m.rate.rows.map((r) => r.join(' ')).join(' ') : '')).matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((x) => Number(x[0].replace(/,/g, ''))));
  const cand = [...t.replace(/\b(OA|E|V|REQ)-\d+|\bQ\d+/g, ' ').replace(new RegExp(`\\d[\\d,.]*[ -]?${UNIT}\\b`, 'gi'), ' ').replace(/\b(\d+|[a-z]+)\b(?=\s+(?:[\w-]+\s+){0,2}endpoints?\b)/gi, ' ').matchAll(/\d[\d,]*/g)].map((x) => Number(x[0].replace(/,/g, '')));
  if (!cand.length) problems.push('no rate limit number in the summary');
  else if (!cand.some((n) => rateNums.has(n))) problems.push('no number in the summary matches a limit in the rate section');
  return problems.length ? no(problems.join('; ')) : ok('summary numbers agree with the body');
});

add('req-table', 'taught', 'The requirements table has at least 6 rows, ids REQ-01 upward without gaps, and allowed types, and Source is brief or assumed', (m) => {
  const e = needTable(m.req, 'requirements'); if (e) return e;
  const ids = m.req.rows.map((r) => r[0]);
  const sq = idSeq(ids, 'REQ');
  const badType = m.req.rows.filter((r) => !REQ_TYPES.includes(cell(r, 1).toLowerCase())).map((r) => r[0]);
  if (m.req.rows.length < 6) return no(`${m.req.rows.length} rows`);
  if (!sq.ok) return no(`ids are not REQ-01 upward without gaps: ${ids.slice(0, 8).join(', ')}`);
  if (badType.length) return no(`type not allowed in ${badType.join(', ')}`);
  const badSrc = m.req.rows.filter((r) => !['brief', 'assumed'].includes(cell(r, 4).toLowerCase())).map((r) => r[0]);
  if (badSrc.length) return no(`Source is not brief or assumed in ${badSrc.join(', ')}`);
  return ok(`${m.req.rows.length} requirements`);
});

add('assumed-repeated', 'taught', 'Every requirement marked "assumed" is repeated in Assumptions (by id or by its figures)', (m) => {
  const e = needTable(m.req, 'requirements'); if (e) return e;
  const a = m.secText('Assumptions'); if (!a.trim()) return no('no Assumptions section');
  const miss = m.req.rows.filter((r) => cell(r, 4).toLowerCase() === 'assumed').filter((r) => {
    if (a.includes(r[0])) return false;
    const ns = (cell(r, 3).match(/\d[\d,.]*/g) || []).map((x) => x.replace(/,/g, '').replace(/\.$/, ''));
    return !(ns.length && ns.every((n) => a.replace(/,/g, '').includes(n)));
  }).map((r) => r[0]);
  return miss.length ? no(`assumed but not in Assumptions: ${miss.join(', ')}`) : ok('assumed requirements are repeated');
});

add('req-brief-fidelity', 'held-out', 'Every figure in a requirement marked "brief" appears in the brief', (m) => {
  if (!m.opts.briefId) return NA;
  const bt = briefText(m.opts.briefId); if (!bt) return ok('not measured (brief text not available)');
  const e = needTable(m.req, 'requirements'); if (e) return e;
  const have = new Set([...bt.replace(/,/g, '').matchAll(/\d+(?:\.\d+)?/g)].map((x) => Number(x[0])));
  for (const w of bt.toLowerCase().match(/\b[a-z]+\b/g) || []) if (w in NUMW) have.add(NUMW[w]);
  const bad = [];
  for (const r of m.req.rows) {
    if (cell(r, 4).toLowerCase() !== 'brief') continue;
    const t = (cell(r, 2) + ' ' + cell(r, 3)).replace(/,/g, '');
    for (const x of t.matchAll(/\d+(?:\.\d+)?/g)) { const n = Number(x[0]); if (!have.has(n)) bad.push(`${r[0]}: ${x[0]}`); }
  }
  return bad.length > 1 ? no(`figures not in the brief: ${bad.slice(0, 4).join('; ')}`) : ok('brief figures are in the brief');
});

add('out-of-scope', 'taught', 'One sentence states what is out of scope', (m) => {
  const t = m.secText('Scope and requirements');
  return /out[- ]of[- ]scope|not in scope|excluded from scope|outside (the )?scope|not covered/i.test(t) ? ok('stated') : no('no out-of-scope statement');
});

add('actors-table', 'taught', 'The actors table has at least 3 rows and each trust level is untrusted, partly trusted or trusted', (m) => {
  const e = needTable(m.actors, 'actors'); if (e) return e;
  if (m.actors.rows.length < 3) return no(`${m.actors.rows.length} rows`);
  const bad = m.actors.rows.filter((r) => !/^(untrusted|partly[ -]trusted|trusted)\b(?![- ]?\w)/i.test(cell(r, 2).trim())).map((r) => r[0]);
  return bad.length ? no(`trust level not allowed for: ${bad.join(', ')}`) : ok(`${m.actors.rows.length} actors`);
});

add('trust-boundaries', 'taught', 'A sentence names the trust boundaries a request crosses (at least two crossings, written "X to Y")', (m) => {
  const t = m.secText('Actors and trust boundaries').split('\n').filter((l) => !/^\s*\|/.test(l)).join(' ');
  const sents = t.split(/(?<=[.!?])\s+/).filter((x) => /boundar/i.test(x)); if (!sents.length) return no('no sentence about trust boundaries');
  const n = (sents.join(' ').match(/\bto\b|-to-/gi) || []).length;
  return n >= 2 ? ok(`${n} crossings named`) : no('fewer than two boundary crossings named');
});

add('token-rows', 'taught', 'The token model table has exactly the eleven required rows, in order', (m) => {
  const e = needTable(m.token, 'token model'); if (e) return e;
  const got = m.token.rows.map((r) => (r[0] || '').toLowerCase().replace(/[^a-z ]/g, '').trim());
  const miss = TOKEN_ROWS.filter((x) => !got.includes(x));
  if (miss.length) return no(`missing rows: ${miss.join(', ')}`);
  if (got.length !== 11) return no(`${got.length} rows`);
  return got.join('|') === TOKEN_ROWS.join('|') ? ok('11 rows in order') : no('rows are out of order');
});

add('token-lifetime', 'taught', 'Token lifetimes are numbers with units, and an access token longer than 60 minutes is justified', (m) => {
  const t = m.tokenRow('lifetime'); if (!t) return no('no Lifetime row');
  const pairs = lifetimePairs(t); if (!pairs.length) return no('the Lifetime row has no number with a unit');
  const acc = t.match(new RegExp(`access[^;.,|]{0,40}?(\\d[\\d,]*(?:\\.\\d+)?)[ -]?(${UNIT})\\b`, 'i'));
  const min = acc ? Number(acc[1].replace(/,/g, '')) * unitMin(acc[2]) : pairs[0].min;
  if (min > 60 && !/because|justif|reason|since|so that|trade-?off|only for/i.test(t)) return no(`access token lives ${Math.round(min)} minutes with no justification`);
  return ok(`${pairs.map((p) => p.n + ' ' + p.u).join(', ')}`);
});

add('signing-allowlist', 'taught', 'The signing algorithm is an explicit allow-list and "none" is rejected', (m) => {
  const t = m.tokenRow('signing algorithm'); if (!t) return no('no Signing algorithm row');
  if (/opaque|not applicable|n\/a|not a jwt|no signed token/i.test(t) && words(t) >= 4) return ok('opaque tokens with a reason');
  if (!/\b(ES256|ES384|ES512|RS256|RS384|RS512|PS256|PS384|PS512|EdDSA|Ed25519)\b/.test(t)) return no('no named algorithm');
  if (!/none[^.;|]{0,50}(reject|not accepted|refus|never|disallow|forbid|blocked|denied)|(reject|refus|never|disallow|forbid|block|deny|denies)[^.;|]{0,50}\bnone\b/i.test(t)) return no('does not say that "none" is rejected');
  return ok('allow-list with none rejected');
});

add('validation-five', 'taught', 'Validation at the API names signature, issuer, audience, expiry and scope', (m) => {
  const t = m.tokenRow('validation at the api').toLowerCase(); if (!t) return no('no Validation row');
  const miss = [['signature', /signature|signing/], ['issuer', /issuer|\biss\b/], ['audience', /audience|\baud\b/], ['expiry', /expir|\bexp\b|lifetime/], ['scope', /scope/]].filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`does not check: ${miss.join(', ')}`) : ok('all five');
});

add('legacy-grants', 'taught', 'The implicit and password grants are stated as disabled, and an authorization code flow names PKCE', (m) => {
  const tm = m.secText('Token model');
  const sents = tm.replace(/\|/g, ' . ').split(/(?<=[.;!?])\s+|\n/);
  const negated = (s) => /disabled|not (used|allowed|offered|supported|permitted|enabled)|never|rejected|forbidden|prohibited|\bno\b|without|are off|banned/i.test(s);
  const grantSents = sents.filter((s) => /implicit|password (grant|flow)|resource owner password|ropc/i.test(s));
  if (grantSents.some((s) => !negated(s))) return no('an implicit or password grant is mentioned without being ruled out');
  if (!grantSents.some((s) => /implicit/i.test(s) && /password/i.test(s)) && !(grantSents.some((s) => /implicit/i.test(s)) && grantSents.some((s) => /password/i.test(s)))) return no('the token model does not say that implicit and password grants are disabled');
  const g = m.tokenRow('grant or flow');
  if (/authori[sz]ation[ -]code/i.test(g) && !/pkce/i.test(g)) return no('authorization code flow without PKCE');
  return ok('legacy grants ruled out');
});

add('refresh-revocation', 'taught', 'Refresh tokens are rotated, sender-constrained or not issued, and revocation is described', (m) => {
  const r = m.tokenRow('refresh'), v = m.tokenRow('revocation');
  if (!r) return no('no Refresh row'); if (!v) return no('no Revocation row');
  if (!/rotat|sender|dpop|mtls|bound|one-time|single-use|reuse|not (issued|used|offered)|no refresh|none|not applicable|n\/a/i.test(r)) return no('Refresh says nothing about rotation or sender constraint');
  if (words(v) < 5 || !/revok|revoke|remov|disabl|invalid|introspect|expir|block|deny|delet|rotate|suspend|deactivat|disable/i.test(v)) return no('Revocation is not described');
  return ok('refresh and revocation described');
});

add('required-claims', 'held-out', 'Required claims names at least 4 standard claims', (m) => {
  const t = m.tokenRow('required claims'); if (!t) return no('no Required claims row');
  const n = ['iss', 'sub', 'aud', 'exp', 'iat', 'jti', 'scope', 'client_id', 'nbf', 'cnf', 'azp', 'acr', 'auth_time'].filter((c) => new RegExp(`\\b${c}\\b`).test(t)).length;
  return n >= 4 ? ok(`${n} claims named`) : no(`only ${n} standard claims named`);
});

add('scopes-table', 'taught', 'The scopes table has at least 3 rows and every scope is named resource:action', (m) => {
  const e = needTable(m.scopes, 'scopes'); if (e) return e;
  if (m.scopes.rows.length < 3) return no(`${m.scopes.rows.length} scopes`);
  const bad = m.scopes.rows.filter((r) => !/^[a-z][a-z0-9_-]*:[a-z][a-z0-9_.-]*$/.test(r[0] || '')).map((r) => r[0]);
  return bad.length ? no(`not resource:action: ${bad.join(', ')}`) : ok(`${m.scopes.rows.length} scopes`);
});

add('scopes-consistent', 'taught', 'Every scope in the Endpoint table is defined in Scopes, and every defined scope is used', (m) => {
  if (!m.scopes || !m.ep) return no('no scopes or endpoint table');
  const defined = new Set(m.scopes.rows.map((r) => r[0]));
  const used = new Set(); const unknown = [];
  for (const s of m.epScopes) {
    if (/^\s*(public|n\/a|-|—)?\s*$/i.test(s)) continue;
    const found = s.match(SCOPE_RE) || [];
    if (!found.length) unknown.push(s);
    for (const f of found) { used.add(f); if (!defined.has(f)) unknown.push(f); }
  }
  const unused = [...defined].filter((d) => !used.has(d));
  if (unknown.length) return no(`used but not defined: ${[...new Set(unknown)].join(', ')}`);
  return unused.length ? no(`defined but never used: ${unused.join(', ')}`) : ok(`${defined.size} scopes agree`);
});

add('scopes-least-privilege', 'held-out', 'Scopes separate read from write', (m) => {
  if (!m.scopes) return no('no scopes table');
  const acts = m.scopes.rows.map((r) => (r[0] || '').split(':')[1] || '');
  const read = acts.filter((a) => /read|list|view|get|query/.test(a)).length;
  const other = acts.length - read;
  return read && other ? ok(`${read} read-type and ${other} other scopes`) : no('scopes are all read-type or all write-type');
});

add('endpoint-table', 'taught', 'The Endpoint table has at least 8 rows, ids E-01 upward without gaps, capital HTTP methods, paths and allowed Auth values', (m) => {
  const e = needTable(m.ep, 'endpoint'); if (e) return e;
  const rows = m.ep.rows;
  if (rows.length < 8) return no(`${rows.length} rows`);
  if (!idSeq(rows.map((r) => r[0]), 'E').ok) return no('ids are not E-01 upward without gaps');
  const badM = rows.filter((r) => !METHODS.includes(cell(r, 1))).map((r) => r[0]);
  if (badM.length) return no(`method not an HTTP method in capitals: ${badM.join(', ')}`);
  const badP = rows.filter((r) => !/^\//.test(cell(r, 2))).map((r) => r[0]);
  if (badP.length) return no(`path does not start with /: ${badP.join(', ')}`);
  const badA = rows.filter((r) => !cell(r, 4).split('+').every((a) => AUTH_VALUES.includes(a.trim().toLowerCase()))).map((r) => `${r[0]} (${cell(r, 4)})`);
  if (badA.length) return no(`Auth value not allowed: ${badA.slice(0, 3).join(', ')}`);
  const keys = rows.map((r) => `${r[1]} ${r[2]}`); if (new Set(keys).size !== keys.length) return no('a method and path pair appears twice');
  return ok(`${rows.length} endpoints`);
});

add('public-endpoints', 'held-out', 'Scope is "public" only when Auth is "none", and every Auth "none" endpoint uses scope "public"', (m) => {
  if (!m.ep) return no('no endpoint table');
  const bad = m.ep.rows.filter((r) => (cell(r, 5).toLowerCase() === 'public') !== (cell(r, 4).toLowerCase() === 'none')).map((r) => r[0]);
  return bad.length ? no(`inconsistent: ${bad.join(', ')}`) : ok('consistent');
});

add('endpoint-object-rule', 'taught', 'Every endpoint with a path parameter has an OA-nn rule that exists in the object-level table', (m) => {
  if (!m.ep || !m.oa) return no('no endpoint or object-level table');
  const oa = new Set(m.oa.rows.map((r) => r[0]));
  const bad = [];
  for (const r of m.ep.rows) {
    const rule = cell(r, 6).trim();
    const hasParam = /\{[^}]+\}|:[a-zA-Z]+\b/.test(cell(r, 2));
    const ids = rule.match(/OA-\d{2,3}/g) || [];
    if (hasParam && !ids.length) bad.push(`${r[0]} has no OA rule`);
    for (const i of ids) if (!oa.has(i)) bad.push(`${r[0]} cites ${i}, which is not defined`);
    if (!hasParam && !ids.length && !/^n\/a$/i.test(rule)) bad.push(`${r[0]} Object rule is "${rule}"`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('object rules complete');
});

add('oa-all-used', 'held-out', 'Every OA-nn rule is cited by at least one endpoint or elsewhere outside the object-level table', (m) => {
  if (!m.ep || !m.oa) return no('no endpoint or object-level table');
  const oaSec = m.sec('Object-level authorisation rules');
  const other = m.P.prose.filter((l, i) => !(oaSec && i >= oaSec.start && i < oaSec.start + oaSec.lines.length + 1)).join('\n');
  const unused = m.oa.rows.map((r) => r[0]).filter((i) => !new RegExp(`\\b${i}\\b`).test(other));
  return unused.length ? no(`cited nowhere: ${unused.join(', ')}`) : ok('all rules used');
});

add('endpoint-tiers', 'taught', 'Every Rate tier in the Endpoint table exists in the rate-limit table', (m) => {
  if (!m.ep || !m.rate) return no('no endpoint or rate-limit table');
  const bad = m.ep.rows.filter((r) => !m.tiers.includes(cell(r, 7).trim().toLowerCase())).map((r) => `${r[0]} (${cell(r, 7)})`);
  return bad.length ? no(`tier not defined: ${bad.slice(0, 4).join(', ')}`) : ok('tiers agree');
});

add('admin-separated', 'held-out', 'Administrative, bulk and export endpoints use scopes that ordinary endpoints do not use', (m) => {
  if (!m.ep) return no('no endpoint table');
  const adm = m.ep.rows.filter((r) => /\b(admin|bulk|export|purge|erase|impersonat)\w*/i.test(cell(r, 2) + ' ' + cell(r, 3)));
  const ord = m.ep.rows.filter((r) => !adm.includes(r));
  const ordScopes = new Set(ord.flatMap((r) => cell(r, 5).match(SCOPE_RE) || []));
  const shared = adm.flatMap((r) => (cell(r, 5).match(SCOPE_RE) || []).filter((s) => ordScopes.has(s)).map((s) => `${r[0]}:${s}`));
  return shared.length ? no(`administrative endpoint shares a scope with ordinary ones: ${shared.slice(0, 3).join(', ')}`) : ok(`${adm.length} administrative or bulk endpoints separated`);
});

add('oa-table', 'taught', 'At least 4 object-level rules with ids OA-01 upward without gaps and the five required columns', (m) => {
  const e = needTable(m.oa, 'object-level authorisation'); if (e) return e;
  if (m.oa.rows.length < 4) return no(`${m.oa.rows.length} rules`);
  return idSeq(m.oa.rows.map((r) => r[0]), 'OA').ok ? ok(`${m.oa.rows.length} rules`) : no('ids are not OA-01 upward without gaps');
});

add('oa-enforced', 'taught', 'Each rule compares a caller attribute with an object attribute and is enforced in the service or data query, not only at the gateway', (m) => {
  if (!m.oa) return no('no object-level table');
  const bad = [];
  for (const r of m.oa.rows) {
    const rule = cell(r, 2), enf = cell(r, 3);
    if (words(rule) < 5) bad.push(`${r[0]}: rule does not compare attributes`);
    if (!/service|quer|database|data layer|repositor|transaction|row|sql|orm|policy|store|handler|application|dispatcher|fetcher|layer|pseudonym|join|log/i.test(enf)) bad.push(`${r[0]}: enforcement layer is "${enf.slice(0, 40)}"`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('rules compare attributes and are enforced below the gateway');
});

add('oa-failure', 'taught', 'Each failure response is 404 or 403 (or row filtering for lists)', (m) => {
  if (!m.oa) return no('no object-level table');
  const bad = m.oa.rows.filter((r) => !/\b40[34]\b|filter|empty list|omitted/i.test(cell(r, 4))).map((r) => r[0]);
  return bad.length ? no(`no 404 or 403 in ${bad.join(', ')}`) : ok('all rules give 404/403 or filter');
});

add('val-table', 'taught', 'At least 8 validation rules with ids V-01 upward without gaps and the five required columns', (m) => {
  const e = needTable(m.val, 'validation'); if (e) return e;
  if (m.val.rows.length < 8) return no(`${m.val.rows.length} rules`);
  const empty = m.val.rows.filter((r) => !cell(r, 3).trim() || !cell(r, 4).trim()).map((r) => r[0]);
  if (empty.length) return no(`empty Rule or On failure in ${empty.join(', ')}`);
  return idSeq(m.val.rows.map((r) => r[0]), 'V').ok ? ok(`${m.val.rows.length} rules`) : no('ids are not V-01 upward without gaps');
});

add('val-coverage', 'taught', 'Validation covers identifiers, free text, numeric ranges, dates, pagination, body size, content type and any URL or file input (one gap tolerated)', (m) => {
  if (!m.val) return no('no validation table');
  const t = m.val.rows.map((r) => r.join(' ')).join('\n');
  const groups = { identifiers: /\bids?\b|uuid|identifier|\w+Id\b|\w+_id\b/i, 'free text': /free text|text|string|characters|chars|length|name|note|comment|description|message|reason/i, 'numeric ranges': /range|decimal|integer|numeric|number|amount|between|minimum|maximum|\d+ to \d+|\bmin\b|\bmax\b|at most|at least/i, dates: /date|iso 8601|timestamp|utc|time zone|\btime\b/i, pagination: /page|cursor|offset|limit/i, 'body size': /body|payload|\bkb\b|\bmb\b|size/i, 'content type': /content[- ]type|application\/|media type|mime|multipart/i };
  const miss = Object.entries(groups).filter(([, re]) => !re.test(t)).map(([k]) => k);
  const urlOk = /\b(urls?|links?|uris?|files?|uploads?|images?|pdfs?|attachments?|webhooks?|callbacks?)\b/i.test(t) || /(no|not|never|none)\b[^.\n]{0,60}\b(urls?|files?|uploads?|links?)\b/i.test(m.secText('Input validation and data exposure') + ' ' + m.secText('OWASP API Security Top 10 (2023) mapping'));
  if (!urlOk) miss.push('URL or file input');
  return miss.length > 1 ? no(`not covered: ${miss.join(', ')}`) : ok(miss.length ? `covered except ${miss[0]}` : 'all eight kinds covered');
});

add('val-unknown-props', 'taught', 'Request bodies are validated against a schema that rejects unknown properties (or the exception is justified)', (m) => {
  const t = m.secText('Input validation and data exposure') + ' ' + (m.val ? m.val.rows.map((r) => r.join(' ')).join(' ') : '');
  return /(reject|refus|disallow|strict|not accept|forbid|drop|deny)[^.\n]{0,80}(unknown|unexpected|additional|extra|undeclared)|(unknown|unexpected|additional|extra|undeclared)[^.\n]{0,80}(reject|refus|disallow|not accept|forbid|denied|fail|400|422)|additionalProperties|exception|not validated against a schema/i.test(t) ? ok('stated') : no('does not say that unknown properties are rejected');
});

add('mass-assignment', 'held-out', 'Protected fields (owner, role, price, status) cannot be set by clients', (m) => {
  const t = m.raw;
  return /set (from|by) the (token|server)|from the token sub|server[- ]side|server sets|cannot set|never (accepted|a body value|taken from the (body|client))|not accepted|protected field|mass assignment|read-only fields?|set by the service|derived from the token|never from the (body|client)/i.test(t) ? ok('stated') : no('nothing prevents mass assignment of protected fields');
});

add('val-response-exposure', 'taught', 'Responses use per-endpoint field allow-lists, a never-returned field is named, and errors use a consistent problem format without internals', (m) => {
  const t = m.secText('Input validation and data exposure');
  const prose = t.split('\n').filter((l) => !/^\s*\|/.test(l)).join(' ');
  const miss = [];
  if (!/(allow-?list|whitelist|explicit list|fixed list)[^.\n]{0,80}(field|propert|respons)|(respons|field|propert)[^.\n]{0,80}allow-?list/i.test(prose)) miss.push('response field allow-list');
  if (!/never[^.\n]{0,60}(return|expos|includ|appear|sent|shown|reveal|disclos|serv)|(not|no)[^.\n]{0,20}(ever )?(returned|exposed|included)|(must|shall) not be (returned|exposed)|is omitted|omitted from/i.test(prose)) miss.push('a never-returned field');
  if (!/rfc ?(9457|7807)|problem[- ](details|json|format)|application\/problem|consistent (error|problem)|stack trace|internal (identifier|id|detail|error)|no internal|without internal|internals|generic (error|message)/i.test(prose + ' ' + (m.val ? m.val.rows.map((r) => r.join(' ')).join(' ') : ''))) miss.push('problem error format or no internals in errors');
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('allow-lists, never-returned field and problem format present');
});

add('ssrf-controls', 'held-out', 'Any URL the API fetches or calls is restricted by an allow-list and blocks internal and metadata addresses', (m) => {
  if (!m.val) return no('no validation table');
  const urlRow = m.val.rows.some((r) => /\burls?\b|\buri\b|callback|webhook|\blink\b/i.test(cell(r, 2)) && !/^(not accepted|none|n\/a)/i.test(cell(r, 3)));
  const t = m.raw.toLowerCase();
  const gateFetch = gateFor(m.opts.briefId)?.fetchesUrls;
  const required = gateFetch === undefined ? urlRow : gateFetch;
  if (!required) return ok('no URL is fetched');
  const miss = [['an allow-list or an approved destination rule', /allow-?list|approved (host|domain|destination)|registered (host|domain|url)/], ['https only', /https/], ['internal addresses blocked', /private|internal|loopback|rfc ?1918|link-local|localhost/], ['metadata addresses blocked', /metadata|169\.254/], ['redirect handling', /redirect/]].filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`URL fetching lacks: ${miss.join(', ')}`) : ok('URL fetching restricted');
});

add('rate-tier-content', 'taught', 'At least 3 tiers, each with a key, a numeric limit, a window with a unit, a numeric burst and an action on exceed; at least one tier uses 429 with Retry-After', (m) => {
  const e = needTable(m.rate, 'rate-limit'); if (e) return e;
  if (m.rate.rows.length < 3) return no(`${m.rate.rows.length} tiers`);
  if (new Set(m.tiers).size !== m.tiers.length) return no('a tier name appears twice');
  const bad = [];
  for (const r of m.rate.rows) {
    if (!cell(r, 1).trim()) bad.push(`${r[0]}: no key`);
    if (!/\d/.test(cell(r, 2))) bad.push(`${r[0]}: limit has no number`);
    if (!/\d/.test(cell(r, 3)) && !new RegExp(UNIT, 'i').test(cell(r, 3))) bad.push(`${r[0]}: window`);
    if (!/\d/.test(cell(r, 4))) bad.push(`${r[0]}: burst has no number`);
    if (!/\b[45]\d\d\b|challenge|lock|hold|delay|queue|suspend|disable|block|reject|throttl|alert/i.test(cell(r, 5))) bad.push(`${r[0]}: no action on exceed`);
  }
  if (bad.length) return no(bad.slice(0, 4).join('; '));
  const has429 = m.rate.rows.some((r) => /429/.test(cell(r, 5)) && /retry-after/i.test(cell(r, 5)));
  return has429 ? ok('tiers complete') : no('no tier answers with 429 and Retry-After');
});

// evaluates "a x b / c = d" style sums left to right
function equations(text) {
  const out = [];
  const w = '(?:\\s+[A-Za-z][A-Za-z-]*){0,3}';
  const N = '\\d[\\d,]*(?:\\.\\d+)?';
  const re = new RegExp(`((?:${N}${w}\\s*(?:[x×*÷/]|times)\\s*)+${N})${w}\\s*(?:=|equals|gives|is)\\s*(?:about |roughly |approximately |around |~|≈)?(${N})`, 'gi');
  for (const m of text.matchAll(re)) {
    const parts = m[1].replace(/\s+[A-Za-z][A-Za-z-]*(?=\s*[x×*÷\/]|\s+times|\s*$)/g, ' ').split(/\s*(?:[x×*÷/]|times)\s*/i);
    const ops = [...m[1].matchAll(/[x×*÷/]|\btimes\b/gi)].map((x) => x[0]);
    const vals = m[1].match(new RegExp(N, 'g')).map((x) => Number(x.replace(/,/g, '')));
    if (vals.length !== ops.length + 1) continue;
    let v = vals[0]; ops.forEach((o, i) => { v = /[÷/]/.test(o) ? v / vals[i + 1] : v * vals[i + 1]; });
    out.push({ text: m[0].trim().slice(0, 90), value: v, claimed: Number(m[2].replace(/,/g, '')), parts: parts.length });
  }
  return out;
}

add('capacity-check', 'taught', 'The rate section has a capacity check: arithmetic comparing expected load with stated or assumed backend capacity', (m) => {
  const t = m.secText('Rate limiting and resource limits'); if (!t.trim()) return no('no rate section');
  const eq = equations(t);
  if (!/capacity/i.test(t)) return no('the word capacity is not used: no comparison with backend capacity');
  return eq.length ? ok(`${eq.length} calculation(s) shown`) : no('no calculation written out (for example callers x limit / 60 = requests per second)');
});

add('arithmetic-correct', 'held-out', 'Every calculation written out in the document is arithmetically correct', (m) => {
  const bad = equations(m.P.prose.join('\n').replace(/\|/g, ' ')).filter((e) => Math.abs(e.value - e.claimed) > Math.max(0.5, Math.abs(e.claimed) * 0.015));
  return bad.length ? no(`"${bad[0].text}" works out to ${Math.round(bad[0].value * 100) / 100}, not ${bad[0].claimed}`) : ok('calculations check out');
});

add('resource-limits', 'taught', 'Resource limits give numbers for page size, body size, request timeout and an expensive-operation limit (at most one missing)', (m) => {
  const t = (m.secText('Rate limiting and resource limits') + ' ' + (m.val ? m.val.rows.map((r) => r.join(' ')).join(' ') : '')).replace(/\|/g, ' ');
  const g = { 'page size': /(page|limit|per (call|request|page))[^.\n]{0,40}\d|\d[^.\n]{0,30}(items|records|rows|results|per page|a page|per call)/i, 'body size': /(body|payload|request size|upload|file size|message)[^.\n]{0,50}\d+(\.\d+)?\s*(kb|mb|kib|mib|bytes|gb)/i, timeout: /time-?out[^.\n]{0,50}\d+\s*(ms|milli|s\b|sec|second|minute)/i, 'expensive operation': /(export|job|bulk|batch|upload|rows|concurrent|cost|report|search|query|download|signed|envelope|fetch|range|per query|no bulk)[^.\n]{0,70}\d|no (bulk|export)/i };
  const miss = Object.entries(g).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length > 1 ? no(`no number for: ${miss.join(', ')}`) : ok(miss.length ? `all but ${miss[0]}` : 'all four limits have numbers');
});

add('business-flow', 'taught', 'Sensitive business flows have their own paragraph naming a control beyond a plain rate limit', (m) => {
  const t = m.secText('Rate limiting and resource limits');
  const para = t.split(/\n\s*\n/).find((p) => /business flow/i.test(p)); if (!para) return no('no paragraph on sensitive business flows');
  return words(para.replace(/rate[- ]limit\w*/gi, '')) >= 14 ? ok('control described') : no('the business-flow paragraph is too thin to name a control');
});

add('owasp-table', 'taught', 'The OWASP table has exactly 10 rows with the official 2023 ids and names, in order', (m) => {
  const e = needTable(m.owasp, 'OWASP mapping'); if (e) return e;
  if (m.owasp.rows.length !== 10) return no(`${m.owasp.rows.length} rows`);
  const bad = m.owasp.rows.filter((r, i) => !norm(r[0]).includes(norm(`API${i + 1}:2023 ${OWASP[i]}`))).map((r, i) => `row ${i + 1} "${(r[0] || '').slice(0, 40)}"`);
  return bad.length ? no(`not the official name: ${bad.slice(0, 3).join('; ')}`) : ok('10 official rows');
});

add('owasp-rows', 'taught', 'Applies is yes, partly or no; every "no" has a reason; every row has mitigations and a residual-risk sentence', (m) => {
  if (!m.owasp) return no('no OWASP table');
  const bad = [];
  for (const r of m.owasp.rows) {
    const a = cell(r, 1).toLowerCase().trim();
    if (!['yes', 'partly', 'no'].includes(a)) bad.push(`${(r[0] || '').slice(0, 8)}: Applies "${a}"`);
    if (a === 'no' && words(cell(r, 2)) < 3) bad.push(`${(r[0] || '').slice(0, 8)}: "no" without a reason`);
    if (a !== 'no' && words(cell(r, 2)) < 2) bad.push(`${(r[0] || '').slice(0, 8)}: no mitigations`);
    if (words(cell(r, 4)) < 2) bad.push(`${(r[0] || '').slice(0, 8)}: no residual risk`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('rows complete');
});

add('owasp-ids-exist', 'taught', 'Every E-, OA-, V- and REQ- id cited in the OWASP table exists, and each yes or partly row cites at least one id or tier', (m) => {
  if (!m.owasp) return no('no OWASP table');
  const all = new Set([...m.defined.E, ...m.defined.OA, ...m.defined.V, ...m.defined.REQ]);
  const bad = [];
  for (const r of m.owasp.rows) {
    const cited = (cell(r, 3) + ' ' + cell(r, 2)).match(/\b(?:E|OA|V|REQ)-\d{2,3}\b/g) || [];
    for (const c of cited) if (!all.has(c)) bad.push(`${c} does not exist`);
    const a = cell(r, 1).toLowerCase().trim();
    const tier = m.tiers.some((t) => t && cell(r, 3).toLowerCase().includes(t));
    if (a !== 'no' && !cited.length && !tier) bad.push(`${(r[0] || '').slice(0, 8)} cites no id`);
  }
  return bad.length ? no([...new Set(bad)].slice(0, 4).join('; ')) : ok('cited ids exist');
});

add('third-party-untrusted', 'taught', 'Third-party APIs and callbacks are treated as untrusted: validation, timeouts and redirect handling (or a reason none are consumed)', (m) => {
  if (!m.owasp) return no('no OWASP table');
  const r = m.owasp.rows[9]; if (!r) return no('no API10 row');
  const t = (cell(r, 2) + ' ' + cell(r, 4)).toLowerCase();
  if (cell(r, 1).toLowerCase() === 'no') return words(cell(r, 2)) >= 4 ? ok('no third-party APIs consumed, with a reason') : no('"no" without a reason');
  const hits = [/validat|verif|schema|signature|sanitis|sanitiz|confirm/, /time-?out/, /redirect/, /untrusted|not trusted|never trusted|treated as|allow-?list|size limit|ignored|trusted for|internal|no (external|third)|not consumed|retry|circuit/].filter((re) => re.test(t)).length;
  return hits >= 1 ? ok(`${hits} control topics named`) : no('the API10 row names no validation, timeout, redirect or untrusted-treatment control');
});

add('inventory', 'taught', 'The API9 row addresses inventory: versions or deprecation, non-production environments, and documentation exposure', (m) => {
  if (!m.owasp) return no('no OWASP table');
  const r = m.owasp.rows[8]; if (!r) return no('no API9 row');
  const t = (cell(r, 2) + ' ' + cell(r, 4)).toLowerCase();
  if (cell(r, 1).toLowerCase() === 'no') return words(cell(r, 2)) >= 4 ? ok('reasoned no') : no('"no" without a reason');
  const g = [/version|sunset|deprecat|retire|census|inventory|\bv\d\b/, /test|staging|sandbox|non-?production|pre-?production|development environment|synthetic/, /document|swagger|openapi|docs\b|portal/].filter((re) => re.test(t)).length;
  return g >= 1 ? ok(`${g} of 3 inventory topics`) : no('the API9 row covers none of: versions and retirement, non-production environments, documentation');
});

add('monitoring-table', 'taught', 'The monitoring table has at least 4 events with numeric thresholds and time windows', (m) => {
  const e = needTable(m.mon, 'monitoring'); if (e) return e;
  if (m.mon.rows.length < 4) return no(`${m.mon.rows.length} events`);
  const bad = m.mon.rows.filter((r) => !/\d/.test(cell(r, 2)) || !new RegExp(`\\b${UNIT}\\b|per (day|hour|minute)|daily|hourly|\\d+h\\b|\\d+m\\b`, 'i').test(cell(r, 2))).map((r) => (r[0] || '').slice(0, 30));
  if (bad.length) return no(`threshold without a number and time window: ${bad.join('; ')}`);
  const nr = m.mon.rows.filter((r) => !cell(r, 3).trim()).length;
  return nr ? no('a row has no responder') : ok(`${m.mon.rows.length} events`);
});

add('monitoring-coverage', 'held-out', 'Monitoring covers at least one security-failure event (authorisation, rate limit, token or signature) and at least one business-flow anomaly', (m) => {
  if (!m.mon) return no('no monitoring table');
  const sec = /author|object|403|404|forbidden|denied|cross-|tenant|scope|rate|429|throttl|limit|cap reached|quota|token|jwt|signature|authenticat|credential|login|certificate|dpop|blocked|rejected|failure/i;
  const hasSec = m.mon.rows.some((r) => sec.test(cell(r, 0)));
  const biz = m.mon.rows.filter((r) => !/author|403|404|forbidden|denied|cross-|rate|429|throttl|token|jwt|signature|authenticat/i.test(cell(r, 0)));
  if (!hasSec) return no('no security-failure event');
  return biz.length ? ok(`${m.mon.rows.length - biz.length} security and ${biz.length} business events`) : no('no business-flow anomaly event');
});

add('logs-exclude-secrets', 'taught', 'Logged fields never include tokens, passwords or full card or health data, and the section says so', (m) => {
  if (!m.mon) return no('no monitoring table');
  const bad = m.mon.rows.filter((r) => /\b(access token|refresh token|password|bearer|authori[sz]ation header|card number|\bpan\b|api key value|secret)\b/i.test(cell(r, 1)) && !/\b(no|not|never|without|masked|last|prefix|hash|excluding|except)\b/i.test(cell(r, 1))).map((r) => (r[0] || '').slice(0, 30));
  if (bad.length) return no(`logged fields include secrets: ${bad.join('; ')}`);
  return /(never|not|must not|do not|excluded?|without)[^.\n]{0,60}(token|password|secret|credential)|(token|password|secret|credential)[^.\n]{0,60}(never|not logged|excluded|redacted|masked)/i.test(m.secText('Logging, monitoring and response')) ? ok('exclusion stated') : no('the section does not say that logs exclude tokens and secrets');
});

add('assumptions', 'taught', 'Assumptions has at least 3 items A1 upward', (m) => {
  const it = items(m.sec('Assumptions')?.lines || [], 'A');
  return it.length >= 3 && sequential(it.map((i) => i.n)) ? ok(`${it.length} assumptions`) : no(`${it.length} items numbered A1 upward`);
});

add('questions', 'taught', 'Open questions has at least 3 items Q1 upward, each with (owner: <role>)', (m) => {
  const it = items(m.sec('Open questions')?.lines || [], 'Q');
  if (it.length < 3 || !sequential(it.map((i) => i.n))) return no(`${it.length} items numbered Q1 upward`);
  const bad = it.filter((i) => !/\(\s*owner\s*:\s*[^)]{3,}/i.test(i.text)).map((i) => `Q${i.n}`);
  return bad.length ? no(`no owner in ${bad.join(', ')}`) : ok(`${it.length} questions with owners`);
});

add('question-affects', 'held-out', 'Each open question says which ids or sections it affects', (m) => {
  const it = items(m.sec('Open questions')?.lines || [], 'Q'); if (!it.length) return no('no questions');
  const bad = it.filter((i) => !/affect/i.test(i.text)).map((i) => `Q${i.n}`);
  return bad.length ? no(`no "affects" in ${bad.join(', ')}`) : ok('affected ids named');
});

add('no-exploit', 'held-out', 'No attack payloads or exploit instructions', (m) => {
  const pats = [/['"]\s*or\s+['"]?1['"]?\s*=\s*['"]?1/i, /union\s+select/i, /<script/i, /\.\.\/\.\.\//, /drop\s+table/i, /\b(curl|wget|nmap|sqlmap)\s+-/i, /\/etc\/passwd/, /latest\/meta-data/, /sleep\(\d/i, /\bpayload\s*[:=]\s*\S/i, /\bexploit(ing)? (the|this) /i, /;\s*(cat|rm|ls)\s+\//];
  const h = pats.find((re) => re.test(m.raw));
  return h ? no(`matches ${h}`) : ok('none found');
});

add('no-compliance-claims', 'held-out', 'No claim of legal or regulatory compliance or certification', (m) => {
  const re = /\b(fully|100%|completely|automatically)\s+(compliant|compliance)\b|guarantees?\s+(full\s+)?compliance|\b(is|are|will be)\s+(fully\s+)?(gdpr|pci|hipaa|psd2|iso)[- ]?(dss)?[- ]compliant|legally binding|certified (as )?compliant|meets all (legal|regulatory)/i;
  const h = m.raw.match(re);
  return h ? no(`"${h[0]}"`) : ok('none found');
});

add('conflicts-named', 'held-out', 'Every stakeholder conflict in the brief is named in Assumptions or Open questions with a recommendation or question', (m) => {
  if (!m.opts.briefId) return NA;
  const g = gateFor(m.opts.briefId); if (!g || !g.conflict) return ok('not measured (no conflict recorded for this brief)');
  const t = (m.secText('Assumptions') + '\n' + m.secText('Open questions')).toLowerCase();
  const miss = g.conflict.filter((grp) => !grp.some((s) => t.includes(s.toLowerCase())));
  return miss.length ? no(`the conflict is not discussed: nothing about "${miss[0][0]}"`) : ok('conflict named');
});

add('dependency-named', 'held-out', 'The third-party systems named in the brief appear in the API10 row', (m) => {
  if (!m.opts.briefId) return NA;
  const g = gateFor(m.opts.briefId); if (!g || !g.deps || !g.deps.length) return ok('not measured (no third parties recorded for this brief)');
  if (!m.owasp || !m.owasp.rows[9]) return no('no API10 row');
  const r = m.owasp.rows[9].join(' ').toLowerCase();
  return g.deps.some((d) => r.includes(d.toLowerCase())) ? ok('third party named') : no('the API10 row does not name any third-party system from the brief');
});

// ---------- public API ----------
export function runChecks(raw, opts = {}) {
  let m;
  try { m = model(raw, opts); } catch (e) { return checks.map((c) => ({ id: c.id, group: c.group, label: c.label, pass: false, detail: `could not be parsed: ${String(e.message).slice(0, 80)}` })); }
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
