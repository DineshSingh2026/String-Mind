// Deterministic, model-free, offline checker for a threat model and security requirements document (Markdown).
// It parses structure (headings, tables, IDs, Mermaid) and does arithmetic; it never judges whether the threats found are
// the important ones. See README.md for what it does NOT measure. Source of the checks: the owner's data pack rubric.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const words = (s) => (String(s).match(/[A-Za-z0-9][A-Za-z0-9'’%.\-]*/g) || []).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));
const ID_RE = /\b(DF|TB|SR|A|E|C|D|T)-(\d{2,3})\b/g;
const idsIn = (s, prefix) => [...String(s).matchAll(ID_RE)].map((m) => `${m[1]}-${m[2]}`).filter((x) => !prefix || x.startsWith(prefix + '-'));

const REQUIRED_H = ['Executive summary', 'Scope and security objectives', 'System description', 'Trust boundaries', 'Data-flow diagram', 'Rating method', 'STRIDE analysis', 'Security requirements', 'Residual risk', 'Verification and maintenance', 'Assumptions', 'Open questions'];
const STRIDE = ['Spoofing', 'Tampering', 'Repudiation', 'Information disclosure', 'Denial of service', 'Elevation of privilege'];
const VERIFICATION = ['automated test', 'configuration check', 'code review', 'design review', 'penetration test', 'log review', 'manual test'];
const band = (s) => (s <= 4 ? 'Low' : s <= 9 ? 'Medium' : s <= 16 ? 'High' : s >= 20 ? 'Critical' : 'invalid');

function parse(rawIn) {
  const raw = rawIn.replace(/\r\n?/g, '\n');
  const lines = raw.split('\n');
  // split into fenced blocks and prose lines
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
  // sections by ## (prose lines only)
  const sections = [];
  let cur = { title: '', lines: [], start: 0, preamble: true };
  prose.forEach((l, i) => {
    const m = l.match(/^## (?!#)(.*?)\s*#*\s*$/);
    if (m) { sections.push(cur); cur = { title: stripMd(m[1]), lines: [], start: i }; } else cur.lines.push(l);
  });
  sections.push(cur);
  const pre = sections.shift();
  // fenced blocks per section: assign by line index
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
      out.push({ headers, rows, end: j }); i = j - 1;
    }
  }
  return out;
}
const col = (t, re) => t.headers.findIndex((h) => re.test(h));
const findTable = (lines, test) => tablesIn(lines).find(test);

const listItems = (lines) => {
  const items = []; let cur = null;
  for (const l of lines) {
    const m = l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (m) { cur = { text: m[1] }; items.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + l.trim(); else if (l.trim()) cur = null;
  }
  return items.map((i) => ({ text: i.text }));
};

// ---------- model of the document ----------
function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => s.title.toLowerCase() === t.toLowerCase());
  const m = { P, sec, opts, raw };
  const scope = sec('Scope and security objectives'), sys = sec('System description'), tb = sec('Trust boundaries'), dfd = sec('Data-flow diagram');
  const rating = sec('Rating method'), stride = sec('STRIDE analysis'), req = sec('Security requirements'), res = sec('Residual risk');
  m.assets = scope ? findTable(scope.lines, (t) => col(t, /^asset$/) >= 0 && col(t, /classification/) >= 0) : null;
  m.entityTables = sys ? tablesIn(sys.lines) : [];
  m.tb = tb ? findTable(tb.lines, (t) => col(t, /boundary/) >= 0 && col(t, /cross/) >= 0) : null;
  m.flows = dfd ? findTable(dfd.lines, (t) => col(t, /^from$/) >= 0 && col(t, /^to$/) >= 0 && col(t, /protocol/) >= 0) : null;
  m.threats = stride ? findTable(stride.lines, (t) => col(t, /stride/) >= 0 && col(t, /mitigation/) >= 0) : null;
  m.cover = stride ? findTable(stride.lines, (t) => t.headers.length === 7 && ['s', 't', 'r', 'i', 'd', 'e'].every((x, i) => t.headers[i + 1] === x)) : null;
  m.reqs = req ? findTable(req.lines, (t) => col(t, /^requirement$/) >= 0 && col(t, /verification/) >= 0) : null;
  m.resid = res ? findTable(res.lines, (t) => col(t, /inherent/) >= 0 && col(t, /residual/) >= 0) : null;
  m.accept = res ? findTable(res.lines, (t) => col(t, /owner/) >= 0 && col(t, /review/) >= 0) : null;
  m.mermaid = (dfd?.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  // derived rows
  const T = [];
  if (m.threats) {
    const c = { id: col(m.threats, /^id$/), el: col(m.threats, /element/), st: col(m.threats, /stride/), th: col(m.threats, /^threat$/), l: col(m.threats, /^l$/), i: col(m.threats, /^i$/), sc: col(m.threats, /score/), b: col(m.threats, /band/), mi: col(m.threats, /mitigation/) };
    for (const r of m.threats.rows) T.push({ id: r[c.id] || '', el: r[c.el] || '', st: r[c.st] || '', th: r[c.th] || '', l: r[c.l], i: r[c.i], sc: r[c.sc], b: r[c.b] || '', mi: r[c.mi] || '' });
  }
  m.T = T;
  const R = [];
  if (m.reqs) {
    const c = { id: col(m.reqs, /^id$/), rq: col(m.reqs, /^requirement$/), mi: col(m.reqs, /mitigates/), rf: col(m.reqs, /reference/), v: col(m.reqs, /verification/), p: col(m.reqs, /priority/) };
    for (const r of m.reqs.rows) R.push({ id: r[c.id] || '', rq: r[c.rq] || '', mi: r[c.mi] || '', rf: r[c.rf] || '', v: r[c.v] || '', p: r[c.p] || '' });
  }
  m.R = R;
  const first = (t, prefix) => (t ? t.rows.map((r) => r[0]).filter((x) => x.startsWith(prefix + '-')) : []);
  m.defined = {
    A: first(m.assets, 'A'),
    E: m.entityTables.flatMap((t) => (col(t, /entity/) >= 0 ? first(t, 'E') : [])),
    C: m.entityTables.flatMap((t) => (col(t, /component/) >= 0 ? first(t, 'C') : [])),
    D: m.entityTables.flatMap((t) => (col(t, /store/) >= 0 ? first(t, 'D') : [])),
    DF: first(m.flows, 'DF'), TB: first(m.tb, 'TB'), T: T.map((t) => t.id), SR: R.map((r) => r.id),
  };
  m.score = (t) => Number(t.sc);
  return m;
}

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const dups = (a) => a.filter((x, i) => a.indexOf(x) !== i);
const noteT = (m) => m.T.length ? null : 'no threat table found';

add('frame', 'taught', 'Line 1 is "# <System>: Threat Model and Security Requirements" and line 2 is "Brief: <brief id>"', (m) => {
  const l = m.P.lines.map((x) => x.trim()).filter((x) => x !== '');
  const h = /^# (.+): Threat Model and Security Requirements$/.test(l[0] || '');
  const b = (l[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!h) return no(`line 1 is "${(l[0] || '').slice(0, 80)}"`);
  if (!b) return no(`line 2 is "${(l[1] || '').slice(0, 60)}"`);
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names brief ${b[1]}, the assigned brief is ${m.opts.briefId}`);
  return ok(`brief ${b[1]}`);
});

add('headings', 'taught', 'The ## headings are exactly the 12 required sections, in order, with no extra ## headings (References optional, last)', (m) => {
  const t = m.P.sections.map((s) => s.title);
  const exp = REQUIRED_H.map((x) => x.toLowerCase());
  const got = t.map((x) => x.toLowerCase());
  const body = got[got.length - 1] === 'references' ? got.slice(0, -1) : got;
  if (body.join('|') === exp.join('|')) return ok(`${t.length} sections`);
  const missing = exp.filter((x) => !got.includes(x)); const extra = got.filter((x) => !exp.includes(x) && x !== 'references');
  return no(`missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'}; ${missing.length || extra.length ? '' : 'order is wrong'}`);
});

add('summary-length', 'taught', 'The Executive summary has at most 150 words', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  const n = words(s.lines.join(' ')); return n >= 20 && n <= 150 ? ok(`${n} words`) : no(`${n} words`);
});

add('dfd-diagram', 'taught', 'The Data-flow diagram section has a Mermaid flowchart/graph block', (m) => {
  const ok1 = m.mermaid.length && m.mermaid.every((b) => /^\s*(flowchart|graph)\b/.test(b.trim()));
  return ok1 ? ok(`${m.mermaid.length} Mermaid block(s)`) : no(m.mermaid.length ? 'a Mermaid block does not start with flowchart or graph' : 'no Mermaid block in the section');
});

add('boundaries-drawn', 'taught', 'Every trust boundary (TB-nn) is drawn as a subgraph whose label contains its ID', (m) => {
  if (!m.defined.TB.length) return no('no trust boundary table');
  const sub = m.mermaid.join('\n').split('\n').filter((l) => /^\s*subgraph\b/.test(l)).join('\n');
  const miss = m.defined.TB.filter((id) => !sub.includes(id));
  return miss.length ? no(`not drawn: ${miss.join(', ')}`) : ok(`${m.defined.TB.length} boundaries drawn`);
});

add('flows-labelled', 'taught', 'Every diagram edge carries a DF-nn label, and the diagram and the flow table list the same flows', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const edgeRe = /(-{2,}>|={2,}>|-\.+->|-{3,}|<-{2,}>|--[ox])/;
  const edges = m.mermaid.join('\n').split('\n').filter((l) => edgeRe.test(l) && !/^\s*(%%|subgraph|end\b|flowchart|graph)/.test(l));
  const unlabelled = edges.filter((l) => !/\bDF-\d{2,3}\b/.test(l));
  const inDiagram = new Set(edges.flatMap((l) => idsIn(l, 'DF')));
  const inTable = new Set(m.defined.DF);
  const a = [...inDiagram].filter((x) => !inTable.has(x)), b = [...inTable].filter((x) => !inDiagram.has(x));
  if (!edges.length) return no('the diagram has no edges');
  if (unlabelled.length) return no(`${unlabelled.length} edge(s) without a DF label`);
  if (a.length || b.length) return no(`in diagram only: ${a.join(', ') || 'none'}; in table only: ${b.join(', ') || 'none'}`);
  return ok(`${inTable.size} flows match`);
});

add('system-tables', 'taught', 'System description has entity, component and data-store tables with correctly prefixed IDs', (m) => {
  const kinds = { E: m.entityTables.filter((t) => col(t, /entity/) >= 0), C: m.entityTables.filter((t) => col(t, /component/) >= 0), D: m.entityTables.filter((t) => col(t, /store/) >= 0) };
  const miss = Object.entries(kinds).filter(([, v]) => !v.length).map(([k]) => k);
  if (miss.length) return no(`missing table(s) for ${miss.join(', ')}`);
  const bad = [];
  for (const [k, ts] of Object.entries(kinds)) for (const t of ts) for (const r of t.rows) if (!new RegExp(`^${k}-\\d{2}$`).test(r[0])) bad.push(r[0] || '(empty)');
  return bad.length ? no(`wrong ID prefix: ${bad.slice(0, 5).join(', ')}`) : ok(`${m.defined.E.length} entities, ${m.defined.C.length} components, ${m.defined.D.length} stores`);
});

add('assets', 'taught', 'At least 5 assets with A-nn IDs and a classification', (m) => {
  if (!m.assets) return no('no asset table with Asset and Classification columns');
  const ci = col(m.assets, /classification/);
  const good = m.assets.rows.filter((r) => /^A-\d{2}$/.test(r[0]) && (r[ci] || '').length > 1);
  return good.length >= 5 ? ok(`${good.length} assets`) : no(`${good.length} classified assets`);
});

add('scope-objectives', 'taught', 'At least 2 out-of-scope items with a reason and at least 3 security objectives, most of them tied to an asset ID', (m) => {
  const s = m.sec('Scope and security objectives'); if (!s) return no('no section');
  const L = s.lines;
  const idx = (re) => L.findIndex((l) => re.test(stripMd(l)));
  const slice = (from) => { if (from < 0) return []; const out = []; for (let i = from + 1; i < L.length; i++) { if (/^\s*\*\*.+\*\*/.test(L[i]) && !/^\s*[-*+\d]/.test(L[i])) break; if (/^###/.test(L[i]) || isSep(L[i]) || /^\s*\|/.test(L[i])) break; out.push(L[i]); } return out; };
  const oosLine = idx(/out[- ]of[- ]scope/i);
  const inline = oosLine >= 0 ? L[oosLine] : '';
  let oos = listItems(slice(oosLine));
  if (oos.length < 2 && /out[- ]of[- ]scope/i.test(inline)) oos = stripMd(inline.split(/out[- ]of[- ]scope:?/i)[1] || '').split(/;|(?<=\.)\s+/).filter((x) => words(x) > 3).map((text) => ({ text }));
  const withReason = oos.filter((o) => words(o.text) >= 6);
  const objLine = idx(/security objectives/i);
  const objs = listItems(slice(objLine));
  const withAsset = objs.filter((o) => /\bA-\d{2}\b/.test(o.text));
  if (withReason.length < 2) return no(`${withReason.length} out-of-scope item(s) with a reason`);
  if (objs.length < 3 || withAsset.length < Math.ceil(objs.length / 2)) return no(`${objs.length} objectives, ${withAsset.length} name an asset (at least half must)`);
  return ok(`${withReason.length} out-of-scope items, ${objs.length} objectives`);
});

add('boundaries', 'taught', 'At least 3 trust boundaries, each naming the DF IDs that cross it', (m) => {
  if (!m.tb) return no('no boundary table');
  const rows = m.tb.rows.filter((r) => /^TB-\d{2}$/.test(r[0]));
  const withDf = rows.filter((r) => idsIn(r[r.length - 1], 'DF').length);
  return rows.length >= 3 && withDf.length === rows.length ? ok(`${rows.length} boundaries`) : no(`${rows.length} boundaries, ${withDf.length} name crossing flows`);
});

add('flows', 'taught', 'At least 8 data flows; every flow that crosses a boundary names a protocol and an authentication method', (m) => {
  if (!m.flows) return no('no flow table');
  const f = m.flows, pi = col(f, /protocol/), ai = col(f, /authentic/), xi = col(f, /cross/);
  const rows = f.rows.filter((r) => /^DF-\d{2}$/.test(r[0]));
  const bad = rows.filter((r) => /TB-\d{2}/.test(r[xi] || '') && (!(r[pi] || '').trim() || !(r[ai] || '').trim()));
  if (rows.length < 8) return no(`${rows.length} flows`);
  return bad.length ? no(`no protocol or authentication on: ${bad.slice(0, 4).map((r) => r[0]).join(', ')}`) : ok(`${rows.length} flows`);
});

add('rating-method', 'taught', 'Rating method defines 5 likelihood and 5 impact levels and the bands Low 1-4, Medium 5-9, High 10-16, Critical 20-25', (m) => {
  const s = m.sec('Rating method'); if (!s) return no('no section');
  const text = s.lines.join('\n');
  const tabs = tablesIn(s.lines);
  const covered = (re) => tabs.some((t) => { const c = col(t, re); if (c < 0) return false; const lv = new Set(t.rows.filter((r) => /^[1-5]$/.test(r[0]) && (r[c] || '').length > 3).map((r) => r[0])); return lv.size === 5; });
  const bands = [['Low', /low\D{0,15}\b1\s*(?:[–—-]|to)\s*4\b/i], ['Medium', /medium\D{0,15}\b5\s*(?:[–—-]|to)\s*9\b/i], ['High', /high\D{0,15}\b10\s*(?:[–—-]|to)\s*16\b/i], ['Critical', /critical\D{0,15}\b20\s*(?:[–—-]|to)\s*25\b/i]];
  const miss = [];
  if (!covered(/likelihood/)) miss.push('5 likelihood levels');
  if (!covered(/impact/)) miss.push('5 impact levels');
  for (const [n, re] of bands) if (!re.test(text)) miss.push(`band ${n}`);
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok('scales and bands defined');
});

add('threat-table', 'taught', 'The threat table has columns ID, Element, STRIDE, Threat, L, I, Score, Band, Mitigations and at least 12 threats', (m) => {
  if (!m.threats) return no('no table with STRIDE and Mitigations columns');
  const want = ['id', 'element', 'stride', 'threat', 'l', 'i', 'score', 'band', 'mitigations'];
  const miss = want.filter((w) => !m.threats.headers.some((h) => h === w));
  if (miss.length) return no(`missing column(s): ${miss.join(', ')}`);
  return m.T.length >= 12 ? ok(`${m.T.length} threats`) : no(`${m.T.length} threats`);
});

add('stride-categories', 'taught', 'Each threat has exactly one STRIDE category and all six categories appear', (m) => {
  const e = noteT(m); if (e) return no(e);
  const cat = (s) => STRIDE.filter((c) => new RegExp(`\\b${c}\\b`, 'i').test(s));
  const bad = m.T.filter((t) => cat(t.st).length !== 1 || !STRIDE.some((c) => c.toLowerCase() === stripMd(t.st).toLowerCase()));
  const seen = new Set(m.T.flatMap((t) => cat(t.st)));
  const absent = STRIDE.filter((c) => !seen.has(c));
  if (bad.length) return no(`not exactly one category: ${bad.slice(0, 4).map((t) => t.id).join(', ')}`);
  return absent.length ? no(`no threat for: ${absent.join(', ')}`) : ok('6 of 6 categories');
});

add('threat-asset', 'taught', 'Each threat names an affected asset by A-nn ID that exists in the asset table', (m) => {
  const e = noteT(m); if (e) return no(e);
  const A = new Set(m.defined.A);
  const bad = m.T.filter((t) => !idsIn(t.th, 'A').some((a) => A.has(a)));
  return bad.length ? no(`no valid asset ID in: ${bad.slice(0, 5).map((t) => t.id).join(', ')}`) : ok(`${m.T.length} threats name an asset`);
});

add('coverage-matrix', 'taught', 'The STRIDE-per-element matrix covers every component and data store, with valid cells and notes for NF cells', (m) => {
  if (!m.cover) return no('no matrix with columns Element, S, T, R, I, D, E');
  const rows = m.cover.rows;
  const labelIds = new Set(rows.flatMap((r) => idsIn(r[0])));
  const miss = [...m.defined.C, ...m.defined.D].filter((x) => !labelIds.has(x));
  const Tset = new Set(m.defined.T);
  const badCells = []; let nfRows = 0;
  for (const r of rows) {
    let nf = false;
    for (let k = 1; k <= 6; k++) {
      const c = (r[k] || '').trim();
      if (/^(—|–|-|NF)$/.test(c)) { if (c === 'NF') nf = true; continue; }
      const ids = c.split(/[,;\s]+/).filter(Boolean);
      if (!ids.length || !ids.every((x) => Tset.has(x))) badCells.push(`${r[0].slice(0, 16)}/${'STRIDE'[k - 1]}`);
    }
    if (nf) nfRows++;
  }
  const stride = m.sec('STRIDE analysis');
  const after = stride.lines.slice(m.cover.end ? stride.lines.findIndex((l) => l.includes(m.cover.rows[m.cover.rows.length - 1][0].slice(0, 6))) : 0).join('\n');
  const notes = listItems(after.split('\n')).length;
  if (miss.length) return no(`no row for: ${miss.slice(0, 6).join(', ')}`);
  if (badCells.length) return no(`invalid cell(s): ${badCells.slice(0, 5).join(', ')}`);
  if (nfRows && notes < Math.max(1, Math.ceil(nfRows / 5))) return no(`${nfRows} rows contain NF but only ${notes} note item(s) explain them (heuristic)`);
  return ok(`${rows.length} rows, ${nfRows} with NF, ${notes} notes`);
});

add('stride-applicability', 'taught', 'No threat uses a STRIDE category that does not apply to its element type', (m) => {
  const e = noteT(m); if (e) return no(e);
  const allowed = { E: ['spoofing', 'repudiation'], C: STRIDE.map((x) => x.toLowerCase()), D: ['tampering', 'information disclosure', 'denial of service', 'repudiation'], DF: ['tampering', 'information disclosure', 'denial of service'] };
  const bad = [];
  for (const t of m.T) {
    const k = (t.el.match(/^(DF|E|C|D)-/) || [])[1];
    if (!k) continue;
    const c = stripMd(t.st).toLowerCase();
    if (!allowed[k].includes(c)) bad.push(`${t.id} (${k}: ${c})`);
    else if (k === 'D' && c === 'repudiation' && !/log|audit/i.test(m.raw.split('\n').filter((l) => l.includes(t.el)).join(' '))) bad.push(`${t.id} (repudiation on a store that is not a log)`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('categories fit element types');
});

add('req-table', 'taught', 'The requirements table has columns ID, Requirement, Mitigates, Reference, Verification, Priority and at least 10 requirements', (m) => {
  if (!m.reqs) return no('no requirements table');
  const miss = ['id', 'requirement', 'mitigates', 'reference', 'verification', 'priority'].filter((w) => !m.reqs.headers.includes(w));
  if (miss.length) return no(`missing column(s): ${miss.join(', ')}`);
  return m.R.length >= 10 ? ok(`${m.R.length} requirements`) : no(`${m.R.length} requirements`);
});

add('req-concrete', 'taught', 'Every requirement uses "shall", is specific (at least 10 words) and avoids vague wording unless it gives a number (heuristic)', (m) => {
  if (!m.R.length) return no('no requirements');
  const vague = /\b(appropriate(ly)?|adequate(ly)?|as needed|as necessary|best practices?|industry[- ]standard|where possible|if possible|robust|secure manner|state[- ]of[- ]the[- ]art|reasonable|suitable|proper(ly)?)\b/i;
  const bad = m.R.filter((r) => !/\bshall\b/i.test(r.rq) || words(r.rq) < 10 || (vague.test(r.rq) && !/\d/.test(r.rq)));
  return bad.length ? no(`not specific "shall" statements: ${bad.slice(0, 5).map((r) => r.id).join(', ')}`) : ok(`${m.R.length} requirements`);
});

const REF_OK = [/ASVS\s*(?:v?5(?:\.0(?:\.0)?)?)?\s*V\d{1,2}\b/i, /Top 10[: ]\s*2025\s*A\d{2}/i, /API\s*Security\s*Top\s*10\s*(?:2023)?\s*API\d{1,2}/i, /\bAPI\d{1,2}\b/, /\bLLM\d{2}\b/, /Top 10 for LLM/i, /Cheat\s*Sheet/i, /\bMASVS\b/, /(?:NIST|SP\s*800-53)[^|;]*\b[A-Z]{2}-\d{1,2}\b/, /\b(?:AC|AU|AT|CA|CM|CP|IA|IR|MA|MP|PE|PL|PM|PS|PT|RA|SA|SC|SI|SR)-\d{1,2}\b/];
add('req-reference', 'taught', 'Every requirement cites a real reference of a permitted type (OWASP ASVS 5.0 chapter, Top 10:2025, API Top 10 2023, LLM Top 10 2025, Cheat Sheet or NIST SP 800-53 Rev. 5 control)', (m) => {
  if (!m.R.length) return no('no requirements');
  const bad = m.R.filter((r) => !REF_OK.some((re) => re.test(r.rf)));
  return bad.length ? no(`no recognised reference: ${bad.slice(0, 5).map((r) => r.id).join(', ')}`) : ok('all cite a permitted reference');
});

const highIds = (m) => m.T.filter((t) => m.score(t) >= 10).map((t) => t.id);
add('high-p1', 'taught', 'Every High or Critical threat is mitigated by at least one P1 requirement', (m) => {
  const e = noteT(m); if (e) return no(e);
  const p1 = m.R.filter((r) => /^P1$/i.test(r.p));
  const bad = highIds(m).filter((id) => !p1.some((r) => idsIn(r.mi, 'T').includes(id)));
  return bad.length ? no(`no P1 requirement for: ${bad.join(', ')}`) : ok(`${highIds(m).length} High/Critical threats covered`);
});

add('residual-table', 'taught', 'The residual-risk table lists every threat whose inherent band is High or Critical', (m) => {
  if (!m.resid) return no('no residual table (Inherent and Residual columns)');
  const rows = new Set(m.resid.rows.flatMap((r) => idsIn(r[0], 'T')));
  const miss = highIds(m).filter((id) => !rows.has(id));
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok(`${rows.size} rows`);
});

const acceptedIds = (m) => {
  const ids = new Set(m.T.filter((t) => /accept/i.test(t.mi)).map((t) => t.id));
  if (m.resid) { const ri = m.resid.headers.length - 1; for (const r of m.resid.rows) if (/^\**accepted\b/i.test(r[ri] || '')) idsIn(r[0], 'T').forEach((x) => ids.add(x)); }
  if (m.accept) for (const r of m.accept.rows) idsIn(r[0], 'T').forEach((x) => ids.add(x));
  return ids;
};
const needsAcceptance = (m) => {
  const ids = acceptedIds(m);
  if (m.resid) { const si = m.resid.headers.findIndex((h) => /residual score/.test(h)); for (const r of m.resid.rows) { const n = parseInt(((r[si] || '').match(/\d+/) || [])[0], 10); if (n >= 10) idsIn(r[0], 'T').forEach((x) => ids.add(x)); } }
  return [...ids];
};
add('acceptance', 'taught', 'Every accepted threat, or threat still above Medium after mitigation, has an owner role, a reason and a review date', (m) => {
  const need = needsAcceptance(m);
  if (!need.length) return ok('no threat needs acceptance');
  if (!m.accept) return no(`no acceptance table for: ${need.join(', ')}`);
  const oi = col(m.accept, /owner/), ri = col(m.accept, /reason/), di = col(m.accept, /review/);
  const rows = Object.fromEntries(m.accept.rows.map((r) => [idsIn(r[0], 'T')[0], r]));
  const bad = need.filter((id) => !rows[id] || !(rows[id][oi] || '').trim() || !(rows[id][ri] || '').trim() || !(rows[id][di] || '').trim());
  return bad.length ? no(`incomplete acceptance for: ${bad.join(', ')}`) : ok(`${need.length} accepted`);
});

add('triggers', 'taught', 'Verification and maintenance lists at least 3 re-model triggers', (m) => {
  const s = m.sec('Verification and maintenance'); if (!s) return no('no section');
  const L = s.lines; const i = L.findIndex((l) => /re-?model|triggers?/i.test(stripMd(l)));
  if (i < 0) return no('no re-model triggers found');
  let seg = L.slice(i, i + 12).join('\n');
  const head = stripMd(L[i]); const afterColon = head.includes(':') ? head.slice(head.indexOf(':') + 1) : '';
  let items = listItems(L.slice(i + 1, i + 14)).length;
  let n = Math.max(items, afterColon.split(/;|\s\(\d\)\s/).filter((x) => words(x) > 2).length);
  if (n < 3) n = afterColon.replace(/\([^)]*\)/g, '').split(/,\s+(?:and\s+|or\s+)?/).filter((x) => words(x) > 2).length;
  if (n < 3 && /^\s*(?:[-*+]|\d+[.)])\s/.test(L[i])) { items = listItems(L.slice(i, i + 14)).length; n = items; }
  return n >= 3 ? ok(`${n} triggers`) : no(`${n} trigger(s)`);
});

add('assumptions-questions', 'taught', 'At least 3 assumptions, and at least 3 open questions each addressed to a role and naming the T or SR it may change', (m) => {
  const a = m.sec('Assumptions'), q = m.sec('Open questions'); if (!a || !q) return no('Assumptions or Open questions missing');
  const na = listItems(a.lines).length; const qs = listItems(q.lines);
  const good = qs.filter((x) => /^\*{0,2}[A-Z][A-Za-z0-9 &/,'’-]{1,60}?\*{0,2}\s*:/.test(x.text.replace(/\*\*/g, '**')) && /\b(T|SR)-\d{2}\b/.test(x.text));
  if (na < 3) return no(`${na} assumption(s)`);
  return good.length >= 3 ? ok(`${na} assumptions, ${good.length} open questions`) : no(`${good.length} of ${qs.length} open questions have a role and a T/SR ID`);
});

add('dependency-threat', 'taught', "At least one threat targets a third-party service, supplier or dependency named in the brief (heuristic: needs the brief)", (m) => {
  const e = noteT(m); if (e) return no(e);
  if (!m.opts.briefId) return ok('no brief assigned; not measured');
  const deps = depsFor(m.opts.briefId);
  if (!deps.length) return ok('no dependency terms for this brief');
  const txt = m.T.map((t) => `${t.el} ${t.th}`).join(' ').toLowerCase();
  const hit = deps.find((d) => txt.includes(d.toLowerCase()));
  return hit ? ok(`a threat names "${hit}"`) : no('no threat names a third party, supplier or dependency from the brief');
});

add('no-exploit', 'taught', 'No exploit code, attack payloads or step-by-step attack instructions (heuristic)', (m) => {
  const code = m.P.blocks.filter((b) => b.lang !== 'mermaid');
  if (code.length) return no(`${code.length} code block(s) that are not Mermaid diagrams`);
  const pats = [/<script\b/i, /'\s*or\s*'?1'?\s*=\s*'?1/i, /union\s+select/i, /;\s*drop\s+table/i, /\.\.\/\.\.\//, /\brm\s+-rf\b/, /\bcurl\s+-[a-z]/i, /\bstep\s*\d+\s*[:.)]\s*(?:exploit|inject|bypass)/i, /\bpayload\s*[:=]/i];
  const hit = pats.find((re) => re.test(m.P.prose.join('\n')));
  return hit ? no(`pattern ${hit}`) : ok('none found');
});

add('summary-matches', 'taught', 'Executive summary threat total, per-band counts and top three threats match the threat table', (m) => {
  const e = noteT(m); if (e) return no(e);
  const s = m.sec('Executive summary'); if (!s) return no('no summary');
  const text = stripMd(s.lines.join(' '));
  const counts = { Critical: 0, High: 0, Medium: 0, Low: 0 };
  for (const t of m.T) { const b = band(m.score(t)); if (counts[b] !== undefined) counts[b]++; }
  const total = (text.match(/(\d+)\s+(?:distinct\s+|credible\s+)?threats?/i) || [])[1];
  const bad = [];
  if (Number(total) !== m.T.length) bad.push(`total says ${total ?? 'nothing'}, table has ${m.T.length}`);
  for (const b of Object.keys(counts)) { const mm = text.match(new RegExp(`(\\d+)\\s+${b}\\b`, 'i')); if (!mm || Number(mm[1]) !== counts[b]) bad.push(`${b}: says ${mm ? mm[1] : 'nothing'}, table has ${counts[b]}`); }
  const named = [...new Set(idsIn(text, 'T'))];
  const sc = Object.fromEntries(m.T.map((t) => [t.id, m.score(t)]));
  if (named.length < 3) bad.push(`names ${named.length} top threat(s), needs 3`);
  else if (named.some((id) => !(id in sc))) bad.push('names a threat that is not in the table');
  else { const lowestNamed = Math.min(...named.map((id) => sc[id])); const others = m.T.filter((t) => !named.includes(t.id)).map((t) => m.score(t)); if (others.length && Math.max(...others) > lowestNamed) bad.push('a higher-scoring threat is not named'); }
  return bad.length ? no(bad.join('; ')) : ok('counts and top threats match');
});

add('links-bidirectional', 'taught', 'Mitigation links match in both directions (T lists SR if and only if SR lists T)', (m) => {
  const e = noteT(m); if (e) return no(e);
  if (!m.R.length) return no('no requirements');
  const Tm = new Map(m.T.map((t) => [t.id, new Set(idsIn(t.mi, 'SR'))]));
  const Rm = new Map(m.R.map((r) => [r.id, new Set(idsIn(r.mi, 'T'))]));
  const bad = [];
  for (const [t, srs] of Tm) for (const s of srs) { if (!Rm.has(s)) bad.push(`${t} cites missing ${s}`); else if (!Rm.get(s).has(t)) bad.push(`${t} lists ${s} but ${s} does not list ${t}`); }
  for (const [s, ts] of Rm) { if (!ts.size) bad.push(`${s} mitigates nothing`); for (const t of ts) { if (!Tm.has(t)) bad.push(`${s} cites missing ${t}`); else if (!Tm.get(t).has(s)) bad.push(`${s} lists ${t} but ${t} does not list ${s}`); } }
  return bad.length ? no(`${bad.length} mismatch(es): ${bad.slice(0, 3).join('; ')}`) : ok('links are consistent');
});

add('scores-arithmetic', 'taught', 'For every threat, Score = L x I and the Band matches the thresholds', (m) => {
  const e = noteT(m); if (e) return no(e);
  const bad = m.T.filter((t) => { const l = Number(t.l), i = Number(t.i), s = Number(t.sc); return !(Number.isInteger(l) && Number.isInteger(i) && l >= 1 && l <= 5 && i >= 1 && i <= 5) || l * i !== s || band(s) !== stripMd(t.b); });
  return bad.length ? no(`wrong score or band: ${bad.slice(0, 5).map((t) => `${t.id} (${t.l}x${t.i}=${t.sc} ${t.b})`).join(', ')}`) : ok(`${m.T.length} scores correct`);
});

add('calibration', 'taught', 'No more than half of the threats are High or Critical (or the document says the scale is miscalibrated)', (m) => {
  const e = noteT(m); if (e) return no(e);
  const share = highIds(m).length / m.T.length;
  return share <= 0.5 || /calibrat|unfit to ship|not fit to ship/i.test(m.raw) ? ok(`${Math.round(share * 100)}% High/Critical`) : no(`${Math.round(share * 100)}% High/Critical`);
});

add('design-time', 'taught', 'States that this is a design-time analysis that does not replace security testing', (m) => {
  const t = m.P.prose.join(' ');
  return /design-time/i.test(t) && /(does not replace|do not replace|is not a substitute|no substitute|not replace)/i.test(t) ? ok('stated') : no('the design-time disclaimer is missing');
});

add('real-references', 'taught', 'Standards are cited at their current titles and versions: no ASVS 4.x, Top 10 2021 or SP 800-53 Rev. 4, and no ASVS requirement numbers (heuristic)', (m) => {
  const refs = m.R.map((r) => r.rf).join(' ; ') + ' ; ' + (m.sec('References')?.lines.join(' ') || '');
  const bad = [];
  if (/ASVS\s*(v|version\s*)?4\b|ASVS\s*4\.\d/i.test(refs)) bad.push('ASVS 4.x');
  if (/Top\s*10[: ]\s*2021|Top\s*10\s*\(2021\)|OWASP\s*2021/i.test(refs)) bad.push('OWASP Top 10 2021');
  if (/800-53\s*Rev\.?\s*[1-4]\b/i.test(refs)) bad.push('SP 800-53 before Rev. 5');
  if (/ASVS[^;|]*\bV\d{1,2}\.\d{1,2}(?:\.\d{1,2})?\b/i.test(refs)) bad.push('an ASVS requirement number');
  if (m.R.length && !m.sec('References')) bad.push('no References section although standards are cited');
  const urls = (m.sec('References')?.lines.join(' ') || '').match(/https?:\/\/\S+/g) || [];
  if (urls.some((u) => u.startsWith('http://'))) bad.push('a non-HTTPS URL');
  return bad.length ? no(bad.join('; ')) : ok('no stale or invented references found');
});

// ---- held-out: requirements that are in the exemplars and recipes but not spelled out in the playbook ----
add('ids-sequential', 'held-out', 'IDs are two digits, start at 01, have no gaps and are never reused', (m) => {
  const bad = [];
  for (const [p, ids] of Object.entries(m.defined)) {
    if (!ids.length) continue;
    const nums = ids.map((x) => x.split('-')[1]);
    if (nums.some((n) => n.length !== 2)) bad.push(`${p}: not two digits`);
    if (dups(ids).length) bad.push(`${p}: reused ${dups(ids)[0]}`);
    const sorted = [...new Set(nums.map(Number))].sort((a, b) => a - b);
    if (sorted.some((n, i) => n !== i + 1)) bad.push(`${p}: gap or does not start at 01`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('IDs are clean');
});

add('refs-resolve', 'held-out', 'Every ID mentioned anywhere is defined, and every flow starts and ends at a defined entity, component or store', (m) => {
  const def = new Set(Object.values(m.defined).flat());
  const used = new Set(idsIn(m.P.prose.join('\n')));
  const mer = idsIn(m.mermaid.join('\n'));
  const undef = [...used].filter((x) => !def.has(x));
  const bad = [];
  if (undef.length) bad.push(`undefined: ${undef.slice(0, 5).join(', ')}`);
  if (m.flows) { const fi = col(m.flows, /^from$/), ti = col(m.flows, /^to$/); const nodes = new Set([...m.defined.E, ...m.defined.C, ...m.defined.D]); for (const r of m.flows.rows) for (const k of [fi, ti]) if (!idsIn(r[k]).some((x) => nodes.has(x))) bad.push(`${r[0]} endpoint "${(r[k] || '').slice(0, 14)}"`); }
  const merUndef = mer.filter((x) => !def.has(x));
  if (merUndef.length) bad.push(`diagram mentions undefined ${merUndef[0]}`);
  if (!def.size) return no('no IDs defined');
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${used.size} IDs resolve`);
});

add('crossing-consistent', 'held-out', "The flow table's Crosses column agrees with the boundary table", (m) => {
  if (!m.flows || !m.tb) return no('flow or boundary table missing');
  const xi = col(m.flows, /cross/); const tbs = new Map(m.tb.rows.map((r) => [r[0], new Set(idsIn(r[r.length - 1], 'DF'))]));
  const bad = [];
  for (const r of m.flows.rows) for (const tb of idsIn(r[xi], 'TB')) { if (!tbs.has(tb)) bad.push(`${r[0]} crosses unknown ${tb}`); else if (!tbs.get(tb).has(r[0])) bad.push(`${r[0]} crosses ${tb} but ${tb} does not list it`); }
  for (const [tb, dfs] of tbs) for (const df of dfs) { const r = m.flows.rows.find((x) => x[0] === df); if (!r) bad.push(`${tb} lists unknown ${df}`); else if (!idsIn(r[xi], 'TB').includes(tb)) bad.push(`${tb} lists ${df} but the flow does not cross it`); }
  return bad.length ? no(`${bad.length}: ${bad.slice(0, 3).join('; ')}`) : ok('tables agree');
});

add('no-placeholders', 'held-out', 'No TBD, TODO, lorem, XXX, <insert ...> or [placeholder] text', (m) => {
  const t = m.P.prose.join('\n') + '\n' + m.P.blocks.map((b) => b.body.join('\n')).join('\n');
  const hit = t.match(/\b(TBD|TBC|TODO|lorem ipsum|XXX)\b|<insert[^>]*>|\[(placeholder|insert|to be (decided|determined))[^\]]*\]/i);
  return hit ? no(`found "${hit[0]}"`) : ok('none');
});

add('req-vocabulary', 'held-out', 'Verification is one of the seven standard methods and Priority is P1, P2 or P3', (m) => {
  if (!m.R.length) return no('no requirements');
  const bad = [];
  for (const r of m.R) {
    const vs = r.v.toLowerCase().split(/[,;/]|\band\b/).map((x) => x.trim()).filter(Boolean);
    if (!vs.length || !vs.every((v) => VERIFICATION.includes(v))) bad.push(`${r.id} verification "${r.v.slice(0, 24)}"`);
    if (!/^P[123]$/.test(r.p)) bad.push(`${r.id} priority "${r.p}"`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('all values valid');
});

add('residual-consistent', 'held-out', 'Residual score = L x I with the right band, never above the inherent score, and equal only for accepted threats', (m) => {
  if (!m.resid) return no('no residual table');
  const h = m.resid.headers; const ii = h.findIndex((x) => /inherent/.test(x)), li = h.findIndex((x) => /residual l/.test(x)), mi = h.findIndex((x) => /residual i/.test(x)), si = h.findIndex((x) => /residual score/.test(x));
  if ([ii, li, mi, si].some((x) => x < 0)) return no('the residual table needs Inherent, Residual L, Residual I and Residual score columns');
  const accepted = acceptedIds(m);
  const bad = [];
  for (const r of m.resid.rows) {
    const id = idsIn(r[0], 'T')[0]; if (!id) continue;
    const inh = parseInt((r[ii].match(/\d+/) || [])[0], 10), L = Number(r[li]), I = Number(r[mi]);
    const rs = parseInt((r[si].match(/\d+/) || [])[0], 10); const rb = (r[si].match(/\((\w+)\)/) || [])[1];
    const t = m.T.find((x) => x.id === id);
    if (!t) { bad.push(`${id} is not a threat`); continue; }
    if (inh !== m.score(t)) bad.push(`${id} inherent ${inh} vs table ${t.sc}`);
    if (L * I !== rs) bad.push(`${id} ${L}x${I} is not ${rs}`);
    else if (rb && band(rs) !== rb) bad.push(`${id} band ${rb} for ${rs}`);
    if (rs > inh) bad.push(`${id} residual above inherent`);
    else if (rs === inh && !accepted.has(id)) bad.push(`${id} residual equals inherent but is not accepted`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${m.resid.rows.length} rows consistent`);
});

add('review-dates', 'held-out', 'Acceptance review dates are valid ISO dates (YYYY-MM-DD)', (m) => {
  if (!m.accept) return needsAcceptance(m).length ? no('no acceptance table') : ok('nothing to accept; not applicable');
  const di = col(m.accept, /review/);
  const bad = m.accept.rows.filter((r) => { const d = (r[di] || '').trim(); const t = Date.parse(d); return !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== d; });
  return bad.length ? no(`invalid: ${bad.slice(0, 3).map((r) => `"${r[di]}"`).join(', ')}`) : ok(`${m.accept.rows.length} dates valid`);
});

add('length', 'held-out', 'The document is between 1,500 and 5,000 words', (m) => {
  const n = words(m.P.prose.join(' ') + ' ' + m.P.blocks.map((b) => b.body.join(' ')).join(' '));
  return n >= 1500 && n <= 5000 ? ok(`${n} words`) : no(`${n} words`);
});

add('dfd-shapes', 'held-out', 'Every entity, component and store appears in the diagram with its own shape, and the Mermaid is well formed (heuristic: nothing is rendered)', (m) => {
  if (!m.mermaid.length) return no('no diagram');
  const text = m.mermaid.join('\n');
  const bad = [];
  const subs = (text.match(/^\s*subgraph\b/gm) || []).length, ends = (text.match(/^\s*end\s*$/gm) || []).length;
  if (subs !== ends) bad.push(`${subs} subgraph vs ${ends} end`);
  for (const l of text.split('\n')) { const o = (l.match(/[\[(]/g) || []).length, c = (l.match(/[\])]/g) || []).length; if (o !== c) { bad.push(`unbalanced brackets: ${l.trim().slice(0, 40)}`); break; } if ((l.match(/"/g) || []).length % 2) { bad.push('odd number of quotes'); break; } }
  const shape = { E: /\[\[/, C: /^\(["']|^\((?!\[)/, D: /\[\(/ };
  const found = {};
  for (const l of text.split('\n')) { const mm = l.match(/^\s*([A-Za-z][\w]*)\s*(\[\[|\[\(|\(\[|\(\(|\[|\(|\{)\s*["']?(.*)$/); if (mm) for (const id of idsIn(mm[3]).filter((x) => /^(E|C|D)-/.test(x))) found[id] ||= mm[2]; }
  const want = [...m.defined.E, ...m.defined.C, ...m.defined.D];
  const missing = want.filter((x) => !(x in found));
  if (missing.length) bad.push(`not drawn as nodes: ${missing.slice(0, 5).join(', ')}`);
  for (const [id, sh] of Object.entries(found)) { const k = id[0]; const good = k === 'E' ? sh === '[[' : k === 'D' ? sh === '[(' : sh === '(' || sh === '(['; if (!good) bad.push(`${id} has the wrong shape ${sh}`); }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${want.length} nodes with correct shapes`);
});

add('assets-threatened', 'held-out', 'Every asset is the affected asset of at least one threat', (m) => {
  const e = noteT(m); if (e) return no(e);
  if (!m.defined.A.length) return no('no assets');
  const used = new Set(m.T.flatMap((t) => idsIn(t.th, 'A')));
  const miss = m.defined.A.filter((a) => !used.has(a));
  return miss.length ? no(`no threat affects: ${miss.join(', ')}`) : ok(`${m.defined.A.length} assets each have a threat`);
});

add('elements-connected', 'held-out', 'Every entity, component and data store takes part in at least one data flow', (m) => {
  if (!m.flows) return no('no flow table');
  const fi = col(m.flows, /^from$/), ti = col(m.flows, /^to$/);
  const used = new Set(m.flows.rows.flatMap((r) => [...idsIn(r[fi]), ...idsIn(r[ti])]));
  const all = [...m.defined.E, ...m.defined.C, ...m.defined.D];
  const miss = all.filter((x) => !used.has(x));
  return !all.length ? no('no elements') : miss.length ? no(`in no flow: ${miss.join(', ')}`) : ok(`${all.length} elements connected`);
});

add('dfd-legend', 'held-out', 'The diagram section explains the shapes (a legend for external entities, processes and data stores)', (m) => {
  const s = m.sec('Data-flow diagram'); if (!s) return no('no section');
  const t = s.lines.join(' ').toLowerCase();
  return /legend|key:/.test(t) && /external entit/.test(t) && /process|component/.test(t) && /data store|store/.test(t) ? ok('legend present') : no('no legend naming the three shapes');
});

add('plain-markdown', 'held-out', 'Plain Markdown only: no HTML tags, no images, and no links outside References', (m) => {
  const refStart = m.P.sections.find((s) => s.title.toLowerCase() === 'references');
  const prose = m.P.prose.filter((l, i) => !(refStart && i >= refStart.start)).join('\n');
  const bad = [];
  if (/<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(prose)) bad.push('an HTML tag');
  if (/!\[[^\]]*\]\([^)]*\)/.test(m.P.prose.join('\n'))) bad.push('an image');
  if (/\]\(https?:|\bhttps?:\/\/\S+/i.test(prose)) bad.push('a link outside References');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

// ---------- brief-specific data (hidden config, read from the master's own config file) ----------
let CFG = null;
function depsFor(briefId) {
  try { CFG ||= JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { return []; }
  return CFG.gates?.briefs?.[briefId]?.deps || [];
}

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
