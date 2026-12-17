// Deterministic, model-free, offline checker for a Frontend Architecture Plan (Markdown).
// It parses structure (headings, tables, IDs, Mermaid) and does arithmetic; it never judges whether the architecture is wise.
// See README.md for what it does NOT measure. Source of the checks: the owner's data pack rubric.md and deliverable-spec.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const toks = (s) => String(s).split(/\s+/).filter((t) => /[A-Za-z0-9]/.test(t)).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));
const ID_RE = /\b(QT|RT|CMP|ST|DQ|PB|AX|AD)-(\d{2,3})\b/g;
const idsIn = (s, prefix) => [...String(s).matchAll(ID_RE)].map((m) => `${m[1]}-${m[2]}`).filter((x) => !prefix || x.startsWith(prefix + '-'));
const PREFIXES = ['QT', 'RT', 'CMP', 'ST', 'DQ', 'PB', 'AX', 'AD'];
const num = (s) => { const m = String(s).replace(/,/g, '').match(/\d+(?:\.\d+)?|\.\d+/); return m ? parseFloat(m[0]) : NaN; };

const REQUIRED_H = ['Executive summary', 'Context and quality targets', 'Rendering strategy', 'Component tree', 'State ownership', 'Data fetching and caching', 'Performance budget', 'Accessibility', 'Testing approach', 'Architecture decisions', 'Assumptions', 'Open questions'];
const RENDER = ['SSG', 'ISR', 'SSR', 'CSR', 'Native shell'];
const KINDS = ['Layout', 'Page', 'Feature', 'Shared', 'Primitive'];
const CATS = ['Local', 'Shared', 'Server cache', 'URL'];
// WCAG 2.2 success criteria at Level A and AA (4.1.1 Parsing was removed in 2.2)
const SC_AA = new Set(['1.1.1', '1.2.1', '1.2.2', '1.2.3', '1.2.4', '1.2.5', '1.3.1', '1.3.2', '1.3.3', '1.3.4', '1.3.5', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.4.10', '1.4.11', '1.4.12', '1.4.13', '2.1.1', '2.1.2', '2.1.4', '2.2.1', '2.2.2', '2.3.1', '2.4.1', '2.4.2', '2.4.3', '2.4.4', '2.4.5', '2.4.6', '2.4.7', '2.4.11', '2.5.1', '2.5.2', '2.5.3', '2.5.4', '2.5.7', '2.5.8', '3.1.1', '3.1.2', '3.2.1', '3.2.2', '3.2.3', '3.2.4', '3.2.6', '3.3.1', '3.3.2', '3.3.3', '3.3.4', '3.3.7', '3.3.8', '4.1.2', '4.1.3']);
const SC_NEW = new Set(['2.4.11', '2.5.7', '2.5.8', '3.2.6', '3.3.7', '3.3.8']);
const FRAMEWORKS = /Next\.?js|Remix|React Router|Astro|SvelteKit|Nuxt|Angular|Vite|SolidStart|Qwik|Gatsby|Eleventy|TanStack Start|Vue|Svelte|React|Expo|Ionic|Capacitor|single-spa|Module Federation|Webpack|Hugo|Laravel|Rails|Django|Express|Node\.js|Fastify|Hono|Koa|Preact|Lit\b|htmx|ASP\.NET|Blazor|Phoenix|Flask|Spring|Lit\b|Solid/i;
const HEADERS = {
  qt: ['id', 'attribute', 'target', 'source'],
  routes: ['id', 'route', 'rendering', 'data', 'caching', 'auth'],
  comps: ['id', 'component', 'kind', 'responsibility', 'route'],
  state: ['id', 'state', 'category', 'owner', 'source of truth', 'lifetime'],
  data: ['id', 'data', 'source', 'fetched on', 'cache key', 'stale time', 'invalidated by'],
  pb: ['id', 'metric', 'target', 'condition', 'measured by'],
  lcp: ['phase', 'budget (ms)'],
  js: ['chunk', 'size (kb)'],
  ax: ['id', 'requirement', 'wcag 2.2 sc', 'applies to', 'verified by'],
  test: ['layer', 'tool', 'scope', 'share of tests', 'runs'],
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
      out.push({ headers, rows, line: i }); i = j - 1;
    }
  }
  return out;
}
const col = (t, re) => t.headers.findIndex((h) => re.test(h));
const findTable = (lines, test) => tablesIn(lines).find(test);
const items = (lines, numbered) => {
  const out = []; let cur = null;
  for (const l of lines) {
    const m = l.match(numbered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (m) { cur = { text: m[1] }; out.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + l.trim(); else if (l.trim()) cur = null;
  }
  return out.map((i) => stripMd(i.text));
};
const proseOnly = (lines) => lines.filter((l) => !/^\s*\|/.test(l)).join('\n');
const sentences = (s) => String(s).split(/(?<=[.!?])\s+|\n+/).filter(Boolean);

// ---------- model ----------
function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => s.title.toLowerCase() === t.toLowerCase());
  const m = { P, sec, opts, raw: P.raw };
  const S = (t) => sec(t)?.lines || [];
  const ctx = S('Context and quality targets'), rend = S('Rendering strategy'), comp = S('Component tree'), st = S('State ownership');
  const dat = S('Data fetching and caching'), perf = S('Performance budget'), ax = S('Accessibility'), tst = S('Testing approach');
  m.qt = findTable(ctx, (t) => col(t, /attribute/) >= 0 && col(t, /target/) >= 0);
  m.routes = findTable(rend, (t) => col(t, /^route$/) >= 0 && col(t, /rendering/) >= 0);
  m.comps = findTable(comp, (t) => col(t, /^component$/) >= 0 && col(t, /kind/) >= 0);
  m.state = findTable(st, (t) => col(t, /category/) >= 0 && col(t, /owner/) >= 0);
  m.data = findTable(dat, (t) => col(t, /fetched on/) >= 0 && col(t, /cache key/) >= 0);
  m.pb = findTable(perf, (t) => col(t, /^metric$/) >= 0 && col(t, /target/) >= 0 && col(t, /^id$/) >= 0);
  m.lcp = findTable(perf, (t) => col(t, /^phase$/) >= 0);
  m.js = findTable(perf, (t) => col(t, /^chunk$/) >= 0);
  m.ax = findTable(ax, (t) => col(t, /requirement/) >= 0 && col(t, /wcag/) >= 0);
  m.test = findTable(tst, (t) => col(t, /^layer$/) >= 0 && col(t, /share/) >= 0);
  m.mermaid = (sec('Component tree')?.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  const rows = (t, f) => (t ? t.rows.map((r) => f(r)) : []);
  m.adHeads = [];
  P.lines.forEach((l, i) => { if (!P.prose[i]) return; const mm = l.match(/^###\s+(AD-\d{2,3})\b\s*(.*)$/); if (mm) m.adHeads.push({ id: mm[1], title: mm[2], line: i }); });
  m.defined = {
    QT: rows(m.qt, (r) => r[0]), RT: rows(m.routes, (r) => r[0]), CMP: rows(m.comps, (r) => r[0]), ST: rows(m.state, (r) => r[0]),
    DQ: rows(m.data, (r) => r[0]), PB: rows(m.pb, (r) => r[0]), AX: rows(m.ax, (r) => r[0]), AD: m.adHeads.map((a) => a.id),
  };
  return m;
}

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const needs = (m, key, name) => (m[key] ? null : `no ${name} table found`);
const cellsOf = (t, re) => { const i = col(t, re); return t.rows.map((r) => r[i] || ''); };
const toMs = (txt) => {
  const mm = String(txt).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|sec|secs|seconds?)\b/i);
  if (!mm) return NaN; const v = parseFloat(mm[1]); return /^m/i.test(mm[2]) ? v : v * 1000;
};
const toKb = (txt) => {
  const mm = String(txt).replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(kb|kib|mb)\b/i);
  if (!mm) return NaN; const v = parseFloat(mm[1]); return /^m/i.test(mm[2]) ? v * 1000 : v;
};
function pbRows(m) {
  if (!m.pb) return null;
  const mi = col(m.pb, /^metric$/), ti = col(m.pb, /target/), ci = col(m.pb, /condition/), by = col(m.pb, /measured/);
  return m.pb.rows.map((r) => ({ id: r[0], metric: r[mi] || '', target: r[ti] || '', cond: r[ci] || '', by: r[by] || '', all: r.join(' ') }));
}
const isLcp = (r) => /\bLCP\b|largest contentful/i.test(r.metric) && !/\b(image|byte|weight|size|kb)\b/i.test(r.metric);
const isInp = (r) => /\bINP\b|interaction to next/i.test(r.metric);
const isCls = (r) => /\bCLS\b|cumulative layout/i.test(r.metric);
const isJs = (r) => /javascript|\bjs\b|bundle/i.test(r.metric) && !isInp(r) && Number.isFinite(toKb(r.target));
const totalRow = (t) => t.rows.find((r) => /^total\b/i.test(r[0]));

add('frame', 'taught', 'Line 1 is "# <Product name>: Frontend Architecture Plan", line 2 is "Brief: <id>" and line 3 is blank', (m) => {
  const L = m.P.lines;
  if (!/^# \S.*: Frontend Architecture Plan\s*$/.test(L[0] || '')) return no(`line 1 is "${(L[0] || '').slice(0, 60)}"`);
  const b = (L[1] || '').match(/^Brief: (\S+)\s*$/);
  if (!b) return no(`line 2 is "${(L[1] || '').slice(0, 40)}"`);
  if ((L[2] || '').trim() !== '') return no('line 3 is not blank');
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`brief id is ${b[1]}, expected ${m.opts.briefId}`);
  return ok(`Brief: ${b[1]}`);
});

add('headings', 'taught', 'The ## headings are exactly the required ones in order (## References optional and last), with no others', (m) => {
  const t = m.P.sections.map((s) => s.title);
  const want = [...REQUIRED_H];
  const lower = t.map((x) => x.toLowerCase());
  if (lower[lower.length - 1] === 'references') lower.pop();
  const bad = lower.length !== want.length || want.some((h, i) => h.toLowerCase() !== lower[i]);
  return bad ? no(`found: ${t.join(' | ').slice(0, 220) || 'none'}`) : ok(`${t.length} headings`);
});

add('word-count', 'taught', 'The document has 1,500 to 5,000 words', (m) => {
  const n = toks(m.raw);
  return n >= 1500 && n <= 5000 ? ok(`${n} words`) : no(`${n} words`);
});

add('summary-length', 'taught', 'The Executive summary has at most 150 words (and is not empty)', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no Executive summary');
  const n = toks(s.lines.join('\n'));
  return n >= 30 && n <= 150 ? ok(`${n} words`) : no(`${n} words`);
});

add('no-placeholders', 'taught', 'No placeholders (TBD, TODO, XXX, lorem, <insert, [placeholder])', (m) => {
  const h = m.raw.match(/\bTBD\b|\bTODO\b|\bXXX\b|lorem ipsum|\blorem\b|<insert|\[placeholder\]/i);
  return h ? no(`found "${h[0]}"`) : ok('none');
});

add('plain-markdown', 'held-out', 'Plain Markdown only: no HTML tags (also inside Mermaid), no images, no links outside References', (m) => {
  const refS = m.sec('References');
  const prose = m.P.prose.filter((_, i) => !(refS && i >= refS.start)).join('\n').replace(/`[^`\n]*`/g, '');
  const bad = [];
  if (/<\/?[a-z][a-z0-9]*(\s[^>]*)?\/?>/i.test(prose)) bad.push('an HTML tag');
  if (m.P.blocks.some((b) => b.lang === 'mermaid' && /<\/?[a-z][a-z0-9]*(\s[^>]*)?\/?>/i.test(b.body.join('\n')))) bad.push('an HTML tag inside Mermaid');
  if (/!\[[^\]]*\]\([^)]*\)/.test(m.P.prose.join('\n'))) bad.push('an image');
  if (/\]\(https?:|\bhttps?:\/\/\S+/i.test(prose)) bad.push('a link outside References');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

add('code-blocks', 'taught', 'At most 3 code blocks other than Mermaid, each at most 15 lines', (m) => {
  const c = m.P.blocks.filter((b) => b.lang !== 'mermaid');
  const long = c.filter((b) => b.body.length > 15);
  if (c.length > 3) return no(`${c.length} non-Mermaid code blocks`);
  if (long.length) return no(`a code block has ${long[0].body.length} lines`);
  return ok(`${c.length} code blocks`);
});

add('table-headers', 'taught', 'The ten tables use exactly the column headers from the specification', (m) => {
  const bad = [];
  for (const [k, want] of Object.entries(HEADERS)) {
    const t = m[k];
    if (!t) { bad.push(`${k}: missing`); continue; }
    if (t.headers.join('|') !== want.join('|')) bad.push(`${k}: "${t.headers.join(' | ')}"`);
  }
  return bad.length ? no(bad.join('; ').slice(0, 300)) : ok('all ten tables');
});

add('ids-sequential', 'taught', 'IDs of each type (QT, RT, CMP, ST, DQ, PB, AX, AD) are two-digit, start at 01 and run without gaps', (m) => {
  const bad = [];
  for (const p of PREFIXES) {
    const d = m.defined[p];
    if (!d.length) { bad.push(`${p}: none defined`); continue; }
    d.forEach((id, i) => { const want = `${p}-${String(i + 1).padStart(2, '0')}`; if (id !== want && !bad.some((b) => b.startsWith(p))) bad.push(`${p}: found ${id}, expected ${want}`); });
  }
  return bad.length ? no(bad.join('; ').slice(0, 300)) : ok('all eight schemes complete');
});

add('ids-defined', 'taught', 'Every ID referenced anywhere (QT, RT, CMP, ST, DQ, PB, AX, AD) is defined', (m) => {
  const defined = new Set(Object.values(m.defined).flat());
  const refs = new Set(idsIn(m.P.prose.join('\n') + '\n' + m.P.blocks.map((b) => b.body.join('\n')).join('\n')));
  const bad = [...refs].filter((x) => !defined.has(x));
  return !defined.size ? no('nothing is defined') : bad.length ? no(`undefined: ${bad.slice(0, 8).join(', ')}`) : ok(`${refs.size} references resolve`);
});

add('qt-table', 'taught', 'At least 5 QT rows, each with Source "Brief" or "Assumption N" where that assumption exists', (m) => {
  const e = needs(m, 'qt', 'quality target'); if (e) return no(e);
  if (m.qt.rows.length < 5) return no(`${m.qt.rows.length} QT rows`);
  const a = m.sec('Assumptions'); const n = a ? items(a.lines, true).length : 0;
  const bad = [];
  for (const r of m.qt.rows) {
    const s = r[col(m.qt, /source/)] || '';
    const refs = [...s.matchAll(/Assumptions?\s+(\d+)/gi)].map((x) => Number(x[1]));
    if (!/\bBrief\b/i.test(s) && !refs.length) bad.push(`${r[0]} source "${s.slice(0, 20)}"`);
    if (refs.some((x) => x < 1 || x > n)) bad.push(`${r[0]} cites a missing assumption`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${m.qt.rows.length} QT rows, sources valid`);
});

add('qt-coverage', 'held-out', 'The quality targets cover performance, accessibility conformance, browser or device support, and a delivery constraint', (m) => {
  const e = needs(m, 'qt', 'quality target'); if (e) return no(e);
  const t = m.qt.rows.map((r) => r.slice(1, 3).join(' ')).join(' | ').toLowerCase();
  const need = { performance: /performance|lcp|inp|cls|speed|load/, accessibility: /accessib|wcag/, support: /browser|device|support|safari|chrome|tablet/, delivery: /deadline|team|delivery|budget|bundle|weeks?|months?|launch|developer|hosting|cost|release/ };
  const miss = Object.entries(need).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`not covered: ${miss.join(', ')}`) : ok('all four covered');
});

add('constraints-list', 'taught', 'The Context section lists the hard constraints from the brief', (m) => {
  const s = m.sec('Context and quality targets'); if (!s) return no('no section');
  const txt = proseOnly(s.lines);
  const li = items(s.lines, false).length;
  const para = sentences(txt).find((x) => /constraint/i.test(x) && toks(x) >= 12);
  return /constraint/i.test(txt) && (li >= 2 || para) ? ok(`constraints stated (${li} list items)`) : no(`constraint wording: ${/constraint/i.test(txt)}, list items: ${li}`);
});

add('routes-table', 'taught', 'At least 4 routes, each with a rendering mode from SSG, ISR, SSR, CSR or Native shell', (m) => {
  const e = needs(m, 'routes', 'routes'); if (e) return no(e);
  const bad = cellsOf(m.routes, /^rendering$/).map((c, i) => ({ c, id: m.routes.rows[i][0] })).filter((x) => !RENDER.some((r) => new RegExp(`\\b${r}\\b`).test(x.c)));
  if (m.routes.rows.length < 4) return no(`${m.routes.rows.length} routes`);
  return bad.length ? no(`${bad[0].id} rendering "${bad[0].c.slice(0, 24)}"`) : ok(`${m.routes.rows.length} routes`);
});

add('rendering-justified', 'taught', 'The rendering choice is justified in prose with QT IDs, and a framework is named', (m) => {
  const s = m.sec('Rendering strategy'); if (!s) return no('no section');
  const qts = new Set(idsIn(proseOnly(s.lines), 'QT'));
  return qts.size >= 2 ? ok(`${qts.size} QT IDs cited`) : no(`${qts.size} QT IDs cited in the prose`);
});

add('framework-named', 'held-out', 'A real framework or toolkit is named in the Rendering strategy section', (m) => {
  const s = m.sec('Rendering strategy'); if (!s) return no('no section');
  const h = s.lines.join('\n').match(FRAMEWORKS);
  return h ? ok(`names ${h[0]}`) : no('no framework named');
});

add('components-table', 'taught', 'At least 10 components, each with a Kind from the allowed set and a Route that is an RT ID or All', (m) => {
  const e = needs(m, 'comps', 'components'); if (e) return no(e);
  if (m.comps.rows.length < 10) return no(`${m.comps.rows.length} components`);
  const ki = col(m.comps, /^kind$/), ri = col(m.comps, /^route$/); const bad = [];
  for (const r of m.comps.rows) {
    if (!KINDS.includes(r[ki])) bad.push(`${r[0]} kind "${(r[ki] || '').slice(0, 16)}"`);
    else if (!(/\bAll\b/i.test(r[ri] || '') || idsIn(r[ri], 'RT').length)) bad.push(`${r[0]} route "${(r[ri] || '').slice(0, 16)}"`);
    else if (idsIn(r[ri], 'RT').some((x) => !m.defined.RT.includes(x))) bad.push(`${r[0]} route names an unknown RT`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${m.comps.rows.length} components`);
});

function diagramInfo(m) {
  const blocks = m.mermaid.filter((b) => /^\s*flowchart\b/.test(b.trim()));
  const ids = new Set(); const defs = []; const edgeIds = new Set();
  for (const b of blocks) {
    for (const raw of b.split('\n')) {
      if (/^\s*(subgraph|end\b|classDef|class\b|style\b|linkStyle|%%|flowchart|direction)/.test(raw)) continue;
      const l = raw.replace(/\|[^|\n]*\|/g, ' ').replace(/--\s*[^-\n>]*\s*-->/g, '-->');
      for (const mm of l.matchAll(/([A-Za-z_][\w]*)\s*(?:\[\[|\[\(|\(\(|\[|\(|\{)\s*"?([^"\]\)\}\n]*)"?\s*(?:\]\]|\)\]|\)\)|\]|\)|\})/g)) defs.push({ id: mm[1], label: mm[2].trim() });
      for (const mm of l.matchAll(/\bCMP-?(\d{2,3})\b/g)) ids.add(`CMP-${mm[1]}`);
      if (/-->|---|-\.->|==>/.test(l)) for (const mm of l.matchAll(/\bCMP-?(\d{2,3})\b/g)) edgeIds.add(`CMP-${mm[1]}`);
    }
  }
  return { blocks, ids, defs, edgeIds };
}

add('diagram', 'taught', 'The Component tree has a Mermaid flowchart whose node labels all start with a CMP-nn ID', (m) => {
  const d = diagramInfo(m);
  if (!d.blocks.length) return no('no Mermaid flowchart in Component tree');
  if (!d.defs.length) return no('no labelled nodes');
  const bad = d.defs.filter((x) => !/^CMP-\d{2,3}\b/.test(x.label));
  return bad.length ? no(`label "${bad[0].label.slice(0, 30)}" does not start with CMP-nn`) : ok(`${d.defs.length} labelled nodes`);
});

add('diagram-table-match', 'taught', 'Every CMP in the components table is in the diagram, and every CMP node in the diagram is in the table', (m) => {
  const e = needs(m, 'comps', 'components'); if (e) return no(e);
  const d = diagramInfo(m); if (!d.blocks.length) return no('no diagram');
  const T = new Set(m.comps.rows.map((r) => r[0]));
  const a = [...T].filter((x) => !d.ids.has(x)); const b = [...d.ids].filter((x) => !T.has(x));
  return a.length || b.length ? no(`in table only: ${a.slice(0, 5).join(', ') || '-'}; in diagram only: ${b.slice(0, 5).join(', ') || '-'}`) : ok(`${T.size} components match`);
});

add('diagram-nodes', 'held-out', 'Diagram node ids match their labels (CMP03 is labelled CMP-03), and every node is joined by at least one edge', (m) => {
  const d = diagramInfo(m); if (!d.blocks.length) return no('no diagram');
  const bad = [];
  for (const x of d.defs) { const a = x.id.match(/^CMP(\d{2,3})$/); const b = x.label.match(/^CMP-(\d{2,3})/); if (!a || !b || a[1] !== b[1]) bad.push(`${x.id}/"${x.label.slice(0, 14)}"`); }
  const lone = [...d.ids].filter((x) => !d.edgeIds.has(x));
  if (d.blocks.length && !/(-->|---|-\.->|==>)/.test(d.blocks.join('\n'))) return no('no edges');
  return bad.length ? no(`id and label differ: ${bad.slice(0, 3).join(', ')}`) : lone.length ? no(`no edge for ${lone.slice(0, 4).join(', ')}`) : ok('consistent');
});

add('client-boundary', 'held-out', 'For server-component frameworks, the Component tree says which components run on the client', (m) => {
  const needsIt = /server components?|use client|App Router|SvelteKit|Nuxt|Remix|React Router|Astro|islands?|streaming/i.test(m.sec('Rendering strategy')?.lines.join(' ') || '');
  if (!needsIt) return ok('no server-component framework; not applicable');
  const s = [m.sec('Component tree'), m.sec('Rendering strategy')].filter(Boolean).map((x) => x.lines.join(' ')).join(' ');
  return /client component|client[- ]side|run on the client|runs? in the browser|hydrat|islands?|use client|client boundar|client-only|interactive leaves|ship(s)? JavaScript/i.test(s) ? ok('client boundary stated') : no('no statement of which components run on the client');
});

add('state-table', 'taught', 'At least 8 state items; Category is exactly Local, Shared, Server cache or URL, and all four are used', (m) => {
  const e = needs(m, 'state', 'state'); if (e) return no(e);
  const cats = cellsOf(m.state, /category/);
  if (m.state.rows.length < 8) return no(`${m.state.rows.length} state items`);
  const bad = cats.filter((c) => !CATS.includes(c));
  if (bad.length) return no(`invalid category "${bad[0].slice(0, 20)}"`);
  const miss = CATS.filter((c) => !cats.includes(c));
  return miss.length ? no(`category not used: ${miss.join(', ')}`) : ok(`${m.state.rows.length} state items`);
});

add('state-owner', 'taught', 'Owners follow the rules: CMP ID for Local and URL, a store plus provider CMP ID for Shared, a DQ ID for Server cache', (m) => {
  const e = needs(m, 'state', 'state'); if (e) return no(e);
  const ci = col(m.state, /category/), oi = col(m.state, /owner/); const bad = [];
  for (const r of m.state.rows) {
    const c = r[ci], o = r[oi] || '';
    if ((c === 'Local' || c === 'URL') && !idsIn(o, 'CMP').length) bad.push(`${r[0]} ${c} owner lacks a CMP ID`);
    else if (c === 'Shared' && (!idsIn(o, 'CMP').length || !o.replace(ID_RE, '').replace(/[^A-Za-z]/g, '').replace(/provided|by|provider|in|the|and|from|of|a/gi, '').length)) bad.push(`${r[0]} Shared owner needs a store name and a provider CMP`);
    else if (c === 'Server cache' && !idsIn(o, 'DQ').length) bad.push(`${r[0]} Server cache owner lacks a DQ ID`);
    else if (idsIn(o).some((x) => !m.defined[x.split('-')[0]]?.includes(x))) bad.push(`${r[0]} owner names an undefined ID`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('owners valid');
});

add('state-rules', 'taught', 'State ownership gives rules for where new state goes', (m) => {
  const s = m.sec('State ownership'); if (!s) return no('no section');
  const txt = s.lines.join('\n');
  const rules = /rules?\b[^\n]{0,60}(new state|where|decide|place|go)|new state|where (new )?state|deciding where/i.test(txt);
  const li = items(s.lines.filter((l) => !/^\s*\|/.test(l)), false).length;
  return rules && li >= 3 ? ok(`rules with ${li} list items`) : no(`rules wording: ${rules}, list items: ${li}`);
});

add('single-source', 'held-out', 'No fact has two sources of truth: Shared state does not hold server data, and no state is listed twice', (m) => {
  const e = needs(m, 'state', 'state'); if (e) return no(e);
  const ci = col(m.state, /category/), si = col(m.state, /^state$/), oi = col(m.state, /owner/), ti = col(m.state, /source/); const bad = [];
  const seen = new Set();
  for (const r of m.state.rows) {
    const key = (r[si] || '').toLowerCase().replace(/[^a-z]/g, '');
    if (key && seen.has(key)) bad.push(`${r[0]} duplicates another row`); seen.add(key);
    if (r[ci] === 'Shared' && (idsIn(r[oi], 'DQ').length || /\b(copy of|copied from|mirror(s|ed)? of|duplicate of)\b/i.test(r.join(' ')))) bad.push(`${r[0]} Shared state copies server data`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('one source per fact');
});

add('data-table', 'taught', 'At least 5 DQ rows, each with Fetched on (Server, Client or Build), a cache key and a stale time', (m) => {
  const e = needs(m, 'data', 'data'); if (e) return no(e);
  if (m.data.rows.length < 5) return no(`${m.data.rows.length} DQ rows`);
  const fi = col(m.data, /fetched on/), ki = col(m.data, /cache key/), si = col(m.data, /stale/); const bad = [];
  for (const r of m.data.rows) {
    if (!/\b(Server|Client|Build)\b/.test(r[fi] || '')) bad.push(`${r[0]} fetched on "${(r[fi] || '').slice(0, 14)}"`);
    else if (!(r[ki] || '').trim() || /^(n\/a|none|-|—)$/i.test(r[ki].trim())) bad.push(`${r[0]} has no cache key`);
    else if (!/\d+(?:\.\d+)?\s*(ms|s|sec|seconds?|min|minutes?|h|hours?|d|days?|weeks?)\b|revalidate on demand|\b0\b|immutable|never/i.test(r[si] || '')) bad.push(`${r[0]} stale time "${(r[si] || '').slice(0, 18)}"`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${m.data.rows.length} DQ rows`);
});

function mutationItems(m) {
  const s = m.sec('Data fetching and caching'); if (!s) return [];
  const txt = s.lines.filter((l) => !/^\s*\|/.test(l));
  const li = items(txt, false);
  const paras = txt.join('\n').split(/\n\s*\n/).map((p) => stripMd(p.replace(/\n/g, ' ')));
  const cand = [...li, ...paras.filter((p) => !/^\s*(-|\d+\.)\s/.test(p))];
  return [...new Set(cand)].filter((t) => (/^M\d+\b/.test(t) || /\b(optimistic|pessimistic)\b/i.test(t)) && !/^(loading|empty|error|waterfall)/i.test(t));
}

add('mutations', 'taught', 'At least 2 mutations, each marked optimistic or pessimistic, with failure/rollback behaviour and what it invalidates', (m) => {
  const mu = mutationItems(m);
  const s = m.sec('Data fetching and caching')?.lines.join(' ') || '';
  const kind = (s.match(/\b(optimistic|pessimistic)\b/gi) || []).length;
  const fail = /roll(s|ed)? ?back|rollback|restor|revert|undo|snapshot|compensat|fail|error|nothing (is )?(lost|added|counted)|reject/i.test(s);
  const inv = mu.filter((t) => /invalidat|revalidat|refetch|refresh|no DQ|nothing to invalidate/i.test(t));
  return mu.length >= 2 && kind >= 1 && fail && inv.length >= 2 ? ok(`${mu.length} mutations, ${inv.length} with invalidation`) : no(`${mu.length} mutation descriptions; optimistic/pessimistic mentions ${kind}; failure wording ${fail}; with invalidation ${inv.length}`);
});

add('mutation-dq', 'held-out', 'Mutations name the DQ IDs they invalidate', (m) => {
  const mu = mutationItems(m).filter((t) => /invalidat|revalidat|refetch/i.test(t));
  const withId = mu.filter((t) => idsIn(t, 'DQ').length);
  return withId.length >= 2 ? ok(`${withId.length} mutations name DQ IDs`) : no(`${withId.length} mutations name a DQ ID`);
});

add('states-waterfall', 'taught', 'Loading, empty and error states, retry policy and waterfall avoidance are described', (m) => {
  const s = m.sec('Data fetching and caching'); if (!s) return no('no section');
  const t = s.lines.join(' ').toLowerCase();
  const need = { loading: /loading|skeleton|spinner|streaming/, empty: /empty|no results|nothing to show|zero results/, error: /error/, retry: /retry|retries|backoff/, waterfall: /waterfall|in parallel|parallel|concurrently/ };
  const miss = Object.entries(need).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`not described: ${miss.join(', ')}`) : ok('all described');
});

add('rendering-agrees', 'held-out', 'Routes agree with the data table: an SSG route does not fetch on the server per request', (m) => {
  const e = needs(m, 'routes', 'routes') || needs(m, 'data', 'data'); if (e) return no(e);
  const ri = col(m.routes, /rendering/), di = col(m.routes, /^data$/), fi = col(m.data, /fetched on/); const bad = [];
  const fetched = Object.fromEntries(m.data.rows.map((r) => [r[0], r[fi] || '']));
  for (const r of m.routes.rows) {
    const mode = RENDER.find((x) => new RegExp(`\\b${x}\\b`).test(r[ri] || ''));
    for (const d of idsIn(r[di], 'DQ')) {
      if (mode === 'SSG' && /^Server\b/.test(fetched[d] || '')) bad.push(`${r[0]} is SSG but ${d} is fetched on the Server`);
    }
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('consistent');
});

add('pb-table', 'taught', 'At least 6 PB rows including LCP, INP, CLS and a JavaScript size budget in KB', (m) => {
  const R = pbRows(m); if (!R) return no('no performance budget table');
  const miss = [];
  if (R.length < 6) miss.push(`${R.length} rows`);
  if (!R.some(isLcp)) miss.push('LCP'); if (!R.some(isInp)) miss.push('INP'); if (!R.some(isCls)) miss.push('CLS'); if (!R.some(isJs)) miss.push('JavaScript KB');
  return miss.length ? no(`missing: ${miss.join(', ')}`) : ok(`${R.length} rows`);
});

add('pb-thresholds', 'taught', 'LCP target at most 2.5 s, INP at most 200 ms, CLS at most 0.1; no obsolete metrics (FID, Time to Interactive, Lighthouse score) as targets', (m) => {
  const R = pbRows(m); if (!R) return no('no performance budget table');
  const bad = R.filter((r) => /first input delay|\bFID\b|time to interactive|\bTTI\b|lighthouse (performance )?score|performance score/i.test(r.metric)).map((r) => `${r.id} obsolete metric "${r.metric.slice(0, 24)}"`);
  const l = R.filter(isLcp), i = R.filter(isInp), c = R.filter(isCls);
  if (!l.length || !i.length || !c.length) return no('LCP, INP or CLS row missing');
  for (const r of l) { const v = toMs(r.target); if (!(v <= 2500)) bad.push(`${r.id} LCP "${r.target.slice(0, 16)}"`); }
  for (const r of i) { const v = toMs(r.target); if (!(v <= 200)) bad.push(`${r.id} INP "${r.target.slice(0, 16)}"`); }
  for (const r of c) { const v = num(r.target); if (!(v <= 0.1)) bad.push(`${r.id} CLS "${r.target.slice(0, 16)}"`); }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('within the good thresholds');
});

add('pb-conditions', 'taught', 'LCP, INP and CLS are stated at the 75th percentile, with a device class or network given', (m) => {
  const R = pbRows(m); if (!R) return no('no performance budget table');
  const miss = [];
  for (const [n, f] of [['LCP', isLcp], ['INP', isInp], ['CLS', isCls]]) if (!R.filter(f).some((r) => /75th|\bp75\b|75 ?%|seventy-fifth/i.test(r.all))) miss.push(n);
  const dev = R.filter((r) => isLcp(r) || isInp(r) || isCls(r)).some((r) => /phone|mobile|desktop|tablet|laptop|device|network|4g|3g|5g|wi-?fi|throttl|broadband|connection|kiosk|low-end|handset/i.test(r.all));
  return miss.length ? no(`no 75th percentile for ${miss.join(', ')}`) : !dev ? no('no device class or network stated') : ok('stated');
});

add('pb-measured', 'held-out', 'Every PB row states a condition and how it is measured', (m) => {
  const R = pbRows(m); if (!R) return no('no performance budget table');
  const bad = R.filter((r) => r.cond.trim().length < 3 || r.by.trim().length < 3);
  return bad.length ? no(`${bad[0].id} lacks a condition or measurement`) : ok('complete');
});

add('lcp-breakdown', 'taught', 'The LCP breakdown has the four phases and a Total row equal to their sum and at most the LCP target', (m) => {
  if (!m.lcp) return no('no LCP breakdown table');
  const body = m.lcp.rows.filter((r) => !/^total\b/i.test(r[0])); const t = totalRow(m.lcp);
  const names = body.map((r) => r[0].toLowerCase());
  const need = [/time to first byte|ttfb/, /resource load delay|load delay/, /resource load duration|load duration/, /element render delay|render delay/];
  const miss = need.filter((re) => !names.some((n) => re.test(n)));
  if (miss.length || body.length !== 4) return no(`${body.length} phase rows; ${miss.length} of the four named phases missing`);
  if (!t) return no('no Total row');
  const sum = body.reduce((a, r) => a + num(r[1]), 0); const tot = num(t[1]);
  if (Math.abs(sum - tot) >= 0.5) return no(`phases sum to ${sum}, Total says ${tot}`);
  const R = pbRows(m); const targets = (R || []).filter(isLcp).map((r) => toMs(r.target)).filter(Number.isFinite);
  if (!targets.length) return no('no LCP target in the PB table');
  const best = Math.max(...targets);
  return tot <= best ? ok(`${sum} ms within ${best} ms`) : no(`Total ${tot} ms exceeds ${best} ms`);
});

add('js-budget', 'taught', 'The JavaScript budget table has a Total row equal to the sum of its chunks and at most the JavaScript PB target', (m) => {
  if (!m.js) return no('no JavaScript budget table');
  const body = m.js.rows.filter((r) => !/^total\b/i.test(r[0])); const t = totalRow(m.js);
  if (body.length < 2) return no('fewer than 2 chunks');
  if (!t) return no('no Total row');
  const sum = body.reduce((a, r) => a + num(r[1]), 0), tot = num(t[1]);
  if (Math.abs(sum - tot) >= 0.5) return no(`chunks sum to ${sum}, Total says ${tot}`);
  const R = pbRows(m); const targets = (R || []).filter(isJs).map((r) => toKb(r.target)); if (!targets.length) return no('no JavaScript PB target');
  const best = Math.max(...targets);
  return tot <= best ? ok(`${tot} KB within ${best} KB`) : no(`Total ${tot} KB exceeds ${best} KB`);
});

add('techniques-tied', 'taught', 'Performance techniques (image, code splitting, fonts, third parties) are tied to PB IDs, and enforcement (a CI check and field data) is described', (m) => {
  const s = m.sec('Performance budget'); if (!s) return no('no section');
  const p = proseOnly(s.lines); const pbs = new Set(idsIn(p, 'PB'));
  const kinds = [/image|srcset|avif|webp/i, /code[- ]split|split|lazy|dynamic import|defer/i, /font/i, /third[- ]party|analytics|tag manager|widget/i].filter((re) => re.test(p)).length;
  const t = s.lines.join(' ');
  const ci = /\bCI\b|continuous integration|pull request|pipeline/i.test(t), field = /field data|real[- ]user|\bRUM\b|web-vitals|CrUX|Chrome UX Report/i.test(t);
  return pbs.size >= 3 && kinds >= 2 && ci && field ? ok(`${pbs.size} PB IDs, ${kinds} technique kinds, CI and field data`) : no(`${pbs.size} PB IDs in prose, ${kinds} technique kinds (need 3 and 2); CI: ${ci}, field data: ${field}`);
});

add('lazy-lcp', 'held-out', 'The LCP image is never lazy-loaded', (m) => {
  const s = m.sec('Performance budget'), r = m.sec('Rendering strategy');
  const txt = [s, r].filter(Boolean).map((x) => x.lines.join('\n')).join('\n');
  const bad = sentences(txt).filter((x) => /lazy[- ]?load|loading="lazy"|lazily/i.test(x) && /\b(hero|LCP|above[- ]the[- ]fold)\b/i.test(x) && !/\b(not|never|no|without|except|avoid|don'?t|only|below|rather than|instead|excluding|exclude)\b/i.test(x));
  return bad.length ? no(`"${bad[0].slice(0, 90)}"`) : ok('none');
});

add('ax-table', 'taught', 'The accessibility target is WCAG 2.2 Level AA or stricter, with at least 8 requirements in the AX table', (m) => {
  const s = m.sec('Accessibility'); if (!s) return no('no section');
  const t = s.lines.join(' ');
  if (!(/WCAG 2\.2/.test(t) && /Level AA|\bAA\b|Level AAA|\bAAA\b/.test(t))) return no('does not state WCAG 2.2 Level AA');
  const e = needs(m, 'ax', 'accessibility'); if (e) return no(e);
  return m.ax.rows.length >= 8 ? ok(`${m.ax.rows.length} AX rows`) : no(`${m.ax.rows.length} AX rows`);
});

add('ax-criteria', 'taught', 'Every AX row cites only real WCAG 2.2 Level A or AA criteria; 4.1.1 is never cited', (m) => {
  const e = needs(m, 'ax', 'accessibility'); if (e) return no(e);
  const ci = col(m.ax, /wcag/); const bad = [];
  for (const r of m.ax.rows) {
    const sc = [...(r[ci] || '').matchAll(/\b\d\.\d{1,2}\.\d{1,2}\b/g)].map((x) => x[0]);
    if (!sc.length) bad.push(`${r[0]} cites no criterion`);
    else for (const s of sc) if (!SC_AA.has(s)) bad.push(`${r[0]} cites ${s}${s === '4.1.1' ? ' (removed in 2.2)' : ''}`);
  }
  const all = m.raw.match(/\b4\.1\.1\b/);
  if (all && !bad.length) bad.push('4.1.1 appears in the document');
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('all criteria real');
});

add('ax-new-criteria', 'taught', 'At least 3 AX rows cite criteria new in WCAG 2.2 (2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7, 3.3.8)', (m) => {
  const e = needs(m, 'ax', 'accessibility'); if (e) return no(e);
  const ci = col(m.ax, /wcag/);
  const n = m.ax.rows.filter((r) => [...(r[ci] || '').matchAll(/\b\d\.\d{1,2}\.\d{1,2}\b/g)].some((x) => SC_NEW.has(x[0]))).length;
  return n >= 3 ? ok(`${n} rows`) : no(`${n} rows`);
});

add('ax-applies', 'held-out', 'Every AX row says what it applies to (CMP IDs or All) and how it is verified', (m) => {
  const e = needs(m, 'ax', 'accessibility'); if (e) return no(e);
  const ai = col(m.ax, /applies/), vi = col(m.ax, /verified/); const bad = [];
  for (const r of m.ax.rows) {
    if (!(/\bAll\b/i.test(r[ai] || '') || idsIn(r[ai], 'CMP').length)) bad.push(`${r[0]} applies to "${(r[ai] || '').slice(0, 14)}"`);
    else if (!/manual|axe|test|review|screen[- ]reader|keyboard|audit|lint|check|voiceover|nvda|jaws|talkback|inspection|zoom|pass|validation/i.test(r[vi] || '')) bad.push(`${r[0]} verification unclear`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('complete');
});

add('apg-patterns', 'taught', 'Complex widgets name their WAI-ARIA Authoring Practices pattern', (m) => {
  const s = m.sec('Accessibility'); if (!s) return no('no section');
  const t = s.lines.join(' ');
  const apg = /Authoring Practices|\bAPG\b/.test(t);
  const pat = /\b(Dialog|Combobox|Tabs?|Grid|Listbox|Menu|Disclosure|Accordion|Tree|Spin ?button|Date Picker|Carousel|Toolbar|Slider|Tooltip|Treegrid|Feed|Switch|Radio Group|Alert)\b[^.\n]{0,25}\b(pattern|Pattern)|pattern[^.\n]{0,40}\b(Dialog|Combobox|Tabs?|Grid|Listbox|Menu|Disclosure|Accordion|Tree|Spin ?button|Date Picker|Carousel|Toolbar|Slider|Tooltip|Feed|Switch)\b/i.test(t);
  return apg && pat ? ok('APG patterns named') : no(`APG mentioned: ${apg}, a pattern named: ${pat}`);
});

add('legal-hedge', 'taught', 'Any law or procurement standard cited is named, and the plan says it is not legal advice', (m) => {
  const law = m.raw.match(/European Accessibility Act|Directive \(EU\) 2019\/882|EN 301 549|\bADA\b|Americans with Disabilities|Section 508|\bAODA\b|Equality Act|\bGDPR\b|\bHIPAA\b|\bPHIPA\b|\bPIPEDA\b|\bCOPPA\b|\bPCI[- ]DSS\b|\bRGAA\b|\bBITV\b|Public Sector Bodies|UU PDP|\bPSD2\b/);
  if (!law) return ok('no law cited');
  return /not legal advice/i.test(m.raw) ? ok(`${law[0]} cited with the hedge`) : no(`${law[0]} cited without "not legal advice"`);
});

add('test-table', 'taught', 'At least 4 test layers, each with a tool, scope and when it runs, and critical journeys named with RT IDs', (m) => {
  const e = needs(m, 'test', 'testing'); if (e) return no(e);
  if (m.test.rows.length < 4) return no(`${m.test.rows.length} layers`);
  const bad = m.test.rows.filter((r) => [1, 2, 4].some((i) => !(r[i] || '').trim()));
  const runs = col(m.test, /^runs$/);
  const noRun = m.test.rows.filter((r) => !/commit|pull request|\bPR\b|nightly|pre-?release|merge|deploy|release|schedule|weekly|build|push|daily|CI/i.test(r[runs] || ''));
  const t = m.sec('Testing approach').lines.join(' '); const rts = new Set(idsIn(t, 'RT'));
  if (bad.length) return no(`${bad[0][0]} has an empty cell`);
  if (noRun.length) return no(`${noRun[0][0]} does not say when it runs`);
  return /journey|journeys/i.test(t) && rts.size >= 2 ? ok(`${m.test.rows.length} layers, ${rts.size} RT IDs`) : no(`journey wording: ${/journey/i.test(t)}, RT IDs: ${rts.size}`);
});

add('test-shares', 'taught', 'Test shares are percentages summing to 100 across counting rows; other rows show n/a', (m) => {
  const e = needs(m, 'test', 'testing'); if (e) return no(e);
  const si = col(m.test, /share/); let sum = 0, n = 0; const bad = [];
  for (const r of m.test.rows) {
    const c = (r[si] || '').trim();
    if (/^(n\/a|na|not applicable|—|-|none)$/i.test(c)) continue;
    const mm = c.match(/^(\d+(?:\.\d+)?)\s*%$/);
    if (mm) { sum += parseFloat(mm[1]); n++; } else bad.push(`${r[0]} share "${c.slice(0, 14)}"`);
  }
  if (bad.length) return no(bad.slice(0, 3).join('; '));
  return n >= 3 && Math.abs(sum - 100) < 0.01 ? ok(`${n} rows sum to ${sum}`) : no(`${n} counting rows sum to ${sum}`);
});

function adBlocks(m) {
  const L = m.P.lines; const heads = m.adHeads;
  return heads.map((h) => {
    let end = L.length;
    for (let j = h.line + 1; j < L.length; j++) if (m.P.prose[j] && /^##\s/.test(m.P.prose[j]) || /^###\s+AD-\d/.test(m.P.prose[j] || '')) { end = j; break; }
    return { ...h, body: L.slice(h.line + 1, end) };
  });
}
const AD_KEYS = ['Context', 'Decision', 'Rejected', 'Consequences'];
function adParts(b) {
  const parts = {}; let cur = null; const order = [];
  for (const l of b.body) {
    const mm = l.match(/^\s*[-*]\s+(?:\*\*)?(Context|Decision|Rejected|Consequences)(?:\*\*)?\s*:(?:\*\*)?\s*(.*)$/i);
    if (mm) { cur = AD_KEYS.find((k) => k.toLowerCase() === mm[1].toLowerCase()); order.push(cur); parts[cur] = stripMd(mm[2]); }
    else if (cur && l.trim() && !/^#{1,6}\s/.test(l)) parts[cur] += ' ' + stripMd(l);
  }
  return { parts, order };
}

add('ad-structure', 'taught', 'At least 3 "### AD-nn <title>" decisions, each with exactly the bullets Context (naming a QT ID), Decision, Rejected, Consequences in that order', (m) => {
  const B = adBlocks(m);
  if (B.length < 3) return no(`${B.length} decisions`);
  const bad = [];
  for (const b of B) {
    const { order } = adParts(b);
    if (order.join('|') !== AD_KEYS.join('|')) bad.push(`${b.id} bullets: ${order.join(', ') || 'none'}`);
    if (!b.title.trim()) bad.push(`${b.id} has no title`);
    if (!idsIn(adParts(b).parts.Context || '', 'QT').length) bad.push(`${b.id} Context names no QT ID`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${B.length} decisions`);
});

add('ad-rejected', 'held-out', 'Every decision names a rejected alternative with a reason, and every Consequences bullet states a cost or risk', (m) => {
  const B = adBlocks(m); if (!B.length) return no('no decisions');
  const bad = [];
  for (const b of B) {
    const p = adParts(b).parts;
    if (toks(p.Rejected || '') < 12) bad.push(`${b.id} Rejected is too short to hold a reason`);
    else if (toks(p.Consequences || '') < 10) bad.push(`${b.id} Consequences is too short`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('reasons present');
});

add('summary-metrics', 'taught', 'The executive summary repeats the PB targets for LCP, INP and CLS and names three AD IDs that exist', (m) => {
  const s = m.sec('Executive summary'); const R = pbRows(m);
  if (!s) return no('no Executive summary'); if (!R) return no('no performance budget table');
  const t = s.lines.join(' ').replace(/,/g, '');
  const bad = [];
  const grab = (re) => [...t.matchAll(re)];
  const lcps = grab(/(?:LCP|Largest Contentful Paint)[^0-9]{0,40}?(\d+(?:\.\d+)?)\s*(ms|s|seconds?)\b/gi).map((x) => toMs(x[1] + ' ' + x[2]));
  const inps = grab(/(?:INP|Interaction to Next Paint)[^0-9]{0,40}?(\d+(?:\.\d+)?)\s*(ms|s|seconds?)\b/gi).map((x) => toMs(x[1] + ' ' + x[2]));
  const clss = grab(/(?:CLS|Cumulative Layout Shift)[^0-9]{0,40}?(\d*\.?\d+)/gi).map((x) => parseFloat(x[1]));
  const sets = { LCP: [lcps, R.filter(isLcp).map((r) => toMs(r.target))], INP: [inps, R.filter(isInp).map((r) => toMs(r.target))], CLS: [clss, R.filter(isCls).map((r) => num(r.target))] };
  for (const [k, [got, want]] of Object.entries(sets)) {
    if (!got.length) bad.push(`${k} not in summary`); else if (!got.some((g) => want.some((w) => Math.abs(g - w) < 1e-6))) bad.push(`${k} ${got[0]} is not a PB target`);
  }
  const ad = new Set(idsIn(s.lines.join(' '), 'AD'));
  const missing = [...ad].filter((x) => !m.defined.AD.includes(x));
  if (ad.size < 3 || missing.length) bad.push(`${ad.size} AD IDs named${missing.length ? `, undefined: ${missing.join(', ')}` : ''}`);
  return bad.length ? no(bad.join('; ')) : ok('values match, three decisions named');
});

add('question-roles', 'taught', 'Each open question is addressed to a role and names at least one ID it affects', (m) => {
  const q = m.sec('Open questions'); if (!q) return no('no section');
  const it = items(q.lines, true); if (!it.length) return no('no questions');
  const bad = [];
  it.forEach((t, i) => {
    if (!/^[A-Z][A-Za-z0-9 /&'’\-]{1,50}:\s/.test(t)) bad.push(`Question ${i + 1} has no "Role:" address`);
    else if (!idsIn(t).length) bad.push(`Question ${i + 1} names no ID`);
  });
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok(`${it.length} questions addressed`);
});

add('assumptions-questions', 'taught', 'At least 3 numbered assumptions and 3 numbered open questions, and every "Assumption N" or "Question N" cited exists', (m) => {
  const a = m.sec('Assumptions'), q = m.sec('Open questions');
  const na = a ? items(a.lines, true).length : 0, nq = q ? items(q.lines, true).length : 0;
  if (na < 3 || nq < 3) return no(`${na} assumptions, ${nq} questions`);
  const text = m.P.prose.filter((_, i) => !(i >= a.start && i < (m.P.sections.find((s) => s.start > a.start)?.start ?? 1e9))).join('\n');
  const bad = [];
  for (const x of text.matchAll(/Assumptions?\s+(\d+)(?:\s*(?:,|and|&)\s*(\d+))*/gi)) for (const n of [x[1], x[2]].filter(Boolean)) if (Number(n) < 1 || Number(n) > na) bad.push(`Assumption ${n}`);
  for (const x of text.matchAll(/Questions?\s+(\d+)(?:\s*(?:,|and|&)\s*(\d+))*/gi)) for (const n of [x[1], x[2]].filter(Boolean)) if (Number(n) < 1 || Number(n) > nq) bad.push(`Question ${n}`);
  return bad.length ? no(`missing: ${[...new Set(bad)].slice(0, 5).join(', ')}`) : ok(`${na} assumptions, ${nq} questions`);
});

add('estimates-labelled', 'held-out', 'Figures that are not from the brief are labelled estimates or targets (the JavaScript and LCP budgets, and an Assumption saying so)', (m) => {
  const p = m.sec('Performance budget')?.lines.join(' ') || '', a = m.sec('Assumptions')?.lines.join(' ') || '';
  const inPerf = /estimate|estimated|planning figure|to be measured|to confirm|assumed|assumption|target/i.test(p);
  const inAsm = /estimate|estimated|to be measured|measure/i.test(a);
  return inPerf && inAsm ? ok('estimates labelled') : no(`performance section: ${inPerf}, assumptions: ${inAsm}`);
});

add('references-hygiene', 'held-out', 'References, if present, are titled sources with https URLs, none from example or local hosts', (m) => {
  const r = m.sec('References'); if (!r) return ok('no References section (optional)');
  const it = items(r.lines, false); if (!it.length) return no('References is empty');
  const bad = it.filter((t) => !/https:\/\/[a-z0-9.-]+\.[a-z]{2,}\S*/i.test(t) || /example\.(com|org)|localhost|\bhttp:\/\//i.test(t) || t.split(/\s+/).length < 4);
  return bad.length ? no(`"${bad[0].slice(0, 70)}"`) : ok(`${it.length} references`);
});

// ---------- brief-specific data (hidden config, read from the master's own config file) ----------
let CFG = null;
function depsFor(briefId) {
  try { CFG ||= JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { return []; }
  return CFG.gates?.briefs?.[briefId]?.deps || [];
}

add('dependency-used', 'held-out', 'At least one third-party service or system named in the brief appears in the data table (heuristic: needs the brief)', (m) => {
  if (!m.opts.briefId) return ok('no brief assigned; not measured');
  const deps = depsFor(m.opts.briefId);
  if (!deps.length) return ok('no dependency terms for this brief');
  if (!m.data) return no('no data table');
  const txt = m.data.rows.map((r) => r.join(' ')).join(' ').toLowerCase();
  const hit = deps.find((d) => txt.includes(d.toLowerCase()));
  return hit ? ok(`the data table names "${hit}"`) : no('the data table names no third-party system from the brief');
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
