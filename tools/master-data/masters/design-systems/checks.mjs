// Deterministic, model-free, offline checker for a design-system specification (Markdown).
// It parses structure (headings, tables, IDs, Mermaid), does colour arithmetic (WCAG 2.2 contrast) and cross-reference
// checks; it never judges taste or whether the design is good. See README.md for what it does NOT measure.
// Source of the checks: the owner's data pack rubric.md and deliverable-spec.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- parsing ----------
const stripMd = (s) => String(s).replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));
const wordCount = (s) => String(s).split(/\s+/).filter(Boolean).length;
const ID_RE = /\b(CMP|CR|AX|IR|DD|G|F)-(\d{2,3})\b/g;
const idsIn = (s, prefix) => [...String(s).matchAll(ID_RE)].map((m) => `${m[1]}-${m[2]}`).filter((x) => !prefix || x.startsWith(prefix + '-'));
const normTitle = (t) => stripMd(t).replace(/^\d+[.)]\s*/, '').trim();

const REQUIRED_H = ['Executive summary', 'Context and goals', 'Colour tokens', 'Contrast', 'Typography', 'Spacing, radius and elevation', 'Component inventory', 'User flow', 'Interaction and motion', 'Accessibility', 'Token delivery and governance', 'Design decisions', 'Assumptions', 'Open questions'];
const STATES = ['default', 'hover', 'focus-visible', 'active', 'pressed', 'disabled', 'loading', 'error', 'selected', 'checked', 'expanded', 'read-only', 'empty'];
const SC_AA = new Set(('1.1.1 1.2.1 1.2.2 1.2.3 1.3.1 1.3.2 1.3.3 1.4.1 1.4.2 2.1.1 2.1.2 2.1.4 2.2.1 2.2.2 2.3.1 2.4.1 2.4.2 2.4.3 2.4.4 2.5.1 2.5.2 2.5.3 2.5.4 3.1.1 3.2.1 3.2.2 3.3.1 3.3.2 4.1.2 ' +
  '1.2.4 1.2.5 1.3.4 1.3.5 1.4.3 1.4.4 1.4.5 1.4.10 1.4.11 1.4.12 1.4.13 2.4.5 2.4.6 2.4.7 2.4.11 2.5.7 2.5.8 3.1.2 3.2.3 3.2.4 3.2.6 3.3.3 3.3.4 3.3.7 3.3.8 4.1.3').split(' '));
const SC_NEW22 = new Set(['2.4.11', '2.5.7', '2.5.8', '3.2.6', '3.3.7', '3.3.8']);
const APG = ['accordion', 'alert', 'breadcrumb', 'button', 'carousel', 'checkbox', 'combobox', 'dialog', 'disclosure', 'feed', 'grid', 'landmark', 'link', 'listbox', 'menu', 'meter', 'radio group', 'slider', 'spinbutton', 'switch', 'table', 'tabs', 'toolbar', 'tooltip', 'tree view', 'treegrid', 'window splitter', 'date picker'];
const COLOUR_WORDS = ['blue', 'red', 'green', 'grey', 'gray', 'yellow', 'orange', 'purple', 'pink', 'black', 'white', 'teal', 'gold', 'amber', 'olive', 'lilac', 'navy', 'coral', 'copper', 'plum', 'violet', 'cyan', 'magenta', 'brown', 'sand', 'tomato', 'cream'];
const tokenRe = () => /\b(?:color|type|space|radius|elevation|motion)\.[a-z0-9][a-z0-9.\-]*/g;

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
    if (m) { sections.push(cur); cur = { title: normTitle(m[1]), lines: [], start: i }; } else cur.lines.push(l);
  });
  sections.push(cur);
  sections.shift();
  for (const b of blocks) { let s = null; for (const x of sections) if (x.start <= b.start) s = x; if (s) (s.blocks ||= []).push(b); }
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
const hdr = (t, want) => t.headers.length === want.length && want.every((h, i) => t.headers[i] === h);
const listItems = (lines) => {
  const items = []; let cur = null;
  for (const l of lines) {
    const m = l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)$/);
    if (m) { cur = { text: m[1] }; items.push(cur); } else if (cur && /^\s{2,}\S/.test(l)) cur.text += ' ' + l.trim(); else if (l.trim()) cur = null;
  }
  return items;
};

// ---------- colour arithmetic (WCAG 2.2) ----------
const HEX6 = /^#[0-9A-Fa-f]{6}$/;
function lum(hex) {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function ratio(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
const trunc2 = (r) => Math.floor(r * 100 + 1e-9) / 100;

// ---------- brief facts (hand-written for the public dev briefs; derived from the hidden config for the rest) ----------
const TOUCH_RE = /gloves|children aged|\bolder\b|over 60|kiosk|touch screen|wall panel|rugged|wheelchair|handheld/i;
const DEV_FACTS = {
  'ds-dev-01': { themes: ['light'], hex: ['#0B6E4F', '#F2A900'], touch: true },
  'ds-dev-02': { themes: ['light', 'dark', 'contrast'], hex: ['#1D70B8'], touch: true },
  'ds-dev-03': { themes: [], hex: ['#E4002B', '#6B8E23', '#FFB81C'], touch: false },
  'ds-dev-04': { themes: ['light', 'dark'], hex: [], touch: false },
  'ds-dev-05': { themes: ['light'], hex: [], touch: false },
  'ds-dev-07': { themes: ['light', 'dark'], hex: [], touch: false },
  'ds-dev-09': { themes: ['light'], hex: ['#D93F21', '#FFF4E0'], touch: true },
  'ds-dev-11': { themes: ['light', 'dark'], hex: ['#FF9F1C'], touch: true },
};
function derive(text) {
  const [main, ...rest] = String(text).split(/\n\s*\nInputs:\s*\n/);
  const inputs = rest.join('\n');
  const hex = new Set((main.match(/#[0-9A-Fa-f]{6}\b/g) || []).map((h) => h.toUpperCase()));
  if (/^\s*brand/i.test(inputs)) for (const l of inputs.split('\n').slice(1)) { if (!/^\s*[-*]/.test(l)) break; for (const h of l.match(/#[0-9A-Fa-f]{6}\b/g) || []) hex.add(h.toUpperCase()); }
  const themes = [];
  const darkOnly = /dark theme only/i.test(main);
  const wantsDark = /\bdark (theme|mode)s?\b/i.test(main) && !/dark mode may follow|dark mode (is )?(out of scope|later)/i.test(main);
  if (!darkOnly) themes.push('light');
  if (wantsDark) themes.push('dark');
  if (/high[- ]contrast (mode|theme|option)|high[- ]contrast and/i.test(main)) themes.push('contrast');
  return { themes, hex: [...hex], touch: TOUCH_RE.test(main) };
}
let CFG = null;
function factsFor(briefId) {
  if (!briefId) return null;
  if (DEV_FACTS[briefId]) return DEV_FACTS[briefId];
  try { CFG ||= JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8')); } catch { return null; }
  const b = (CFG.briefs || []).find((x) => x.id === briefId);
  return b ? derive(b.text) : null;
}

// ---------- model of the document ----------
function model(raw, opts = {}) {
  const P = parse(raw);
  const sec = (t) => P.sections.find((s) => s.title.toLowerCase() === t.toLowerCase());
  const m = { P, sec, opts, raw: P.raw };
  const tb = (name) => (sec(name) ? tablesIn(sec(name).lines) : []);
  const ctx = tb('Context and goals'), col = tb('Colour tokens'), con = tb('Contrast'), typ = tb('Typography'), spc = tb('Spacing, radius and elevation');
  const cmp = tb('Component inventory'), flo = tb('User flow'), mot = tb('Interaction and motion'), acc = tb('Accessibility');
  m.tables = {
    goals: ctx.find((t) => hdr(t, ['id', 'goal', 'measure', 'source'])),
    prim: col.find((t) => hdr(t, ['token', 'hex', 'notes'])),
    sem: col.find((t) => hdr(t, ['token', 'theme', 'value', 'primitive', 'use'])),
    contrast: con.find((t) => hdr(t, ['id', 'theme', 'foreground', 'background', 'ratio', 'requirement', 'result'])),
    type: typ.find((t) => hdr(t, ['token', 'font family', 'size (px)', 'line height', 'weight', 'use'])),
    comp: cmp.find((t) => hdr(t, ['id', 'component', 'variants', 'states', 'min target (px)', 'tokens', 'pattern'])),
    flow: flo.find((t) => hdr(t, ['id', 'step', 'components', 'success', 'error or exit'])),
    motion: mot.find((t) => hdr(t, ['token', 'duration (ms)', 'easing', 'use'])),
    rules: mot.find((t) => hdr(t, ['id', 'rule', 'applies to', 'wcag 2.2 sc'])),
    ax: acc.find((t) => hdr(t, ['id', 'requirement', 'wcag 2.2 sc', 'applies to', 'verified by'])),
    elev: spc.find((t) => hdr(t, ['token', 'shadow', 'use'])),
  };
  const tv = spc.filter((t) => hdr(t, ['token', 'value (px)', 'use']));
  m.tables.radius = tv.find((t) => t.rows.some((r) => /radius/i.test(r[0]))) || tv[1];
  m.tables.spacing = tv.find((t) => t !== m.tables.radius);
  m.required = ['goals', 'prim', 'sem', 'contrast', 'type', 'spacing', 'radius', 'elev', 'comp', 'flow', 'motion', 'rules', 'ax'];
  m.mermaid = (sec('User flow')?.blocks || []).filter((b) => b.lang === 'mermaid').map((b) => b.body.join('\n'));
  const S = [];
  if (m.tables.sem) for (const r of m.tables.sem.rows) S.push({ token: r[0], theme: (r[1] || '').trim(), value: r[2] || '', prim: r[3] || '', use: r[4] || '' });
  m.S = S;
  m.primMap = new Map((m.tables.prim?.rows || []).map((r) => [r[0], r[1]]));
  m.semKey = new Map(S.map((s) => [`${s.theme.toLowerCase()}|${s.token}`, s.value]));
  m.themes = [...new Set(S.map((s) => s.theme.toLowerCase()))];
  const C = [];
  if (m.tables.contrast) for (const r of m.tables.contrast.rows) C.push({ id: r[0], theme: (r[1] || '').trim(), fg: r[2] || '', bg: r[3] || '', ratio: r[4] || '', req: r[5] || '', res: r[6] || '' });
  m.C = C;
  m.type = m.tables.type?.rows || [];
  m.comps = (m.tables.comp?.rows || []).map((r) => ({ id: r[0], name: r[1], variants: r[2], states: r[3] || '', target: r[4] || '', tokens: r[5] || '', pattern: r[6] || '' }));
  const col0 = (t) => (t ? t.rows.map((r) => r[0]) : []);
  m.tokenNames = new Set([...m.primMap.keys(), ...S.map((s) => s.token), ...m.type.map((r) => r[0]), ...col0(m.tables.spacing), ...col0(m.tables.radius), ...col0(m.tables.elev), ...col0(m.tables.motion)]);
  m.ddHeads = m.P.prose.map((l) => l.match(/^###\s+(DD-\d{2,3})\b/)).filter(Boolean).map((x) => x[1]);
  m.defined = { G: col0(m.tables.goals), CR: C.map((c) => c.id), CMP: m.comps.map((c) => c.id), F: col0(m.tables.flow), IR: col0(m.tables.rules), AX: col0(m.tables.ax), DD: m.ddHeads };
  return m;
}
const tokenKnown = (m, t) => { const x = t.replace(/[.\-]+$/, ''); return m.tokenNames.has(x) || [...m.tokenNames].some((n) => n.startsWith(x + '.')); };

// ---------- the checks ----------
const checks = [];
const add = (id, group, label, fn) => checks.push({ id, group, label, fn });
const ok = (detail) => ({ pass: true, detail });
const no = (detail) => ({ pass: false, detail });
const dups = (a) => a.filter((x, i) => a.indexOf(x) !== i);
const proseText = (m) => m.P.prose.join('\n');
const needT = (m, ...ks) => { const k = ks.find((x) => !m.tables[x]); return k ? no(`no "${k}" table with the exact required column headers`) : null; };
const sci = (s) => [...String(s).matchAll(/\b[1-4]\.\d{1,2}\.\d{1,2}\b/g)].map((x) => x[0]);

add('frame', 'taught', 'Line 1 is "# <Product>: Design System Specification" and line 2 is "Brief: <brief id>"', (m) => {
  const l = m.P.lines.map((x) => x.trim()).filter((x) => x !== '');
  if (!/^# (.+): Design System Specification$/.test(l[0] || '')) return no(`line 1 is "${(l[0] || '').slice(0, 80)}"`);
  const b = (l[1] || '').match(/^Brief:\s*(\S+)\s*$/);
  if (!b) return no(`line 2 is "${(l[1] || '').slice(0, 60)}"`);
  if (m.opts.briefId && b[1] !== m.opts.briefId) return no(`line 2 names brief ${b[1]}, the assigned brief is ${m.opts.briefId}`);
  return ok(`brief ${b[1]}`);
});

add('headings', 'taught', 'The ## headings are exactly the 14 required sections in order (References optional, last), with no other ## headings', (m) => {
  const got = m.P.sections.map((s) => s.title.toLowerCase());
  const body = got[got.length - 1] === 'references' ? got.slice(0, -1) : got;
  const exp = REQUIRED_H.map((x) => x.toLowerCase());
  const missing = exp.filter((x) => !body.includes(x)), extra = body.filter((x) => !exp.includes(x));
  if (missing.length) return no(`missing: ${missing.slice(0, 4).join(', ')}`);
  if (extra.length) return no(`extra ## heading: ${extra.slice(0, 3).join(', ')}`);
  return body.every((x, i) => x === exp[i]) ? ok('14 headings in order') : no('headings are out of order');
});

add('summary', 'taught', 'The executive summary has at most 150 words, says "WCAG 2.2 AA" and names at least 3 DD IDs', (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no executive summary');
  const t = s.lines.join(' '); const n = wordCount(t); const dd = new Set(idsIn(t, 'DD'));
  const bad = [];
  if (n > 150) bad.push(`${n} words`);
  if (!/WCAG 2\.2 AA/.test(t)) bad.push('no "WCAG 2.2 AA"');
  if (dd.size < 3) bad.push(`${dd.size} DD IDs`);
  return bad.length ? no(bad.join('; ')) : ok(`${n} words, ${dd.size} DD IDs`);
});

add('table-headers', 'taught', 'Every required table is present with the exact column headers from the specification', (m) => {
  const miss = m.required.filter((k) => !m.tables[k]);
  return miss.length ? no(`missing or wrong headers: ${miss.join(', ')}`) : ok('13 tables found');
});

add('flow-mermaid', 'taught', 'The user flow is a Mermaid "flowchart TD" whose node labels all start with F IDs, with at least one error or recovery path', (m) => {
  if (!m.mermaid.length) return no('no mermaid block in the User flow section');
  const g = flowGraph(m.mermaid.join('\n'));
  if (!g.td) return no('the diagram is not "flowchart TD"');
  if (!g.labelled.size) return no('no node labels start with an F ID');
  if (g.unlabelled.length) return no(`nodes without an F-ID label: ${g.unlabelled.slice(0, 4).join(', ')}`);
  if (!g.recovery) return no('no error or recovery path is drawn (a back edge or an error node)');
  return ok(`${g.labelled.size} steps`);
});

add('dd-format', 'taught', 'At least 3 "### DD-nn" decisions, each with Context, Decision, Rejected and Consequences bullets in that order; Context names a G ID', (m) => {
  const s = m.sec('Design decisions'); if (!s) return no('no section');
  const parts = []; let cur = null;
  for (const l of s.lines) { const h = l.match(/^###\s+(DD-\d{2,3})\b/); if (h) { cur = { id: h[1], lines: [] }; parts.push(cur); } else if (cur) cur.lines.push(l); }
  if (parts.length < 3) return no(`${parts.length} decisions`);
  const bad = [];
  for (const p of parts) {
    const order = ['Context', 'Decision', 'Rejected', 'Consequences'];
    const pos = order.map((k) => p.lines.findIndex((l) => new RegExp(`^\\s*[-*]\\s*\\**${k}\\**\\s*:`, 'i').test(l)));
    if (pos.some((x) => x < 0) || pos.some((x, i) => i && x < pos[i - 1])) { bad.push(`${p.id} bullets`); continue; }
    if (!idsIn(p.lines.slice(pos[0], pos[1]).join(' '), 'G').length) bad.push(`${p.id} Context names no G ID`);
    if (wordCount(p.lines.slice(pos[2], pos[3]).join(' ')) < 6) bad.push(`${p.id} Rejected is empty`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${parts.length} decisions`);
});

add('plain-markdown', 'taught', 'Plain Markdown only: no HTML tags and no images', (m) => {
  const t = proseText(m) + '\n' + m.mermaid.join('\n');
  const bad = [];
  if (/<\/?[a-z][a-z0-9]*\b[^>]*>/i.test(t)) bad.push('an HTML tag');
  if (/!\[[^\]]*\]\([^)]*\)/.test(t)) bad.push('an image');
  return bad.length ? no(bad.join('; ')) : ok('clean');
});

add('goals', 'taught', 'At least 5 goals (G-nn), each with a checkable measure and a Source of Brief or an existing Assumption N', (m) => {
  const e = needT(m, 'goals'); if (e) return e;
  const nA = listItems(m.sec('Assumptions')?.lines || []).length;
  const rows = m.tables.goals.rows; const bad = [];
  if (rows.length < 5) bad.push(`${rows.length} goals`);
  for (const r of rows) {
    if (!/^G-\d{2}$/.test(r[0])) bad.push(`${r[0]} is not a G ID`);
    if (wordCount(r[2] || '') < 4) bad.push(`${r[0]} measure is too short to be checkable`);
    const src = r[3] || ''; const as = [...src.matchAll(/Assumptions?\s+(\d+)/gi)].map((x) => Number(x[1]));
    if (!/\bbrief\b/i.test(src) && !as.length) bad.push(`${r[0]} source "${src.slice(0, 20)}"`);
    if (as.some((n) => n < 1 || n > nA)) bad.push(`${r[0]} cites a missing Assumption`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${rows.length} goals`);
});

add('primitives', 'taught', 'At least 12 primitive colours with lowercase dot-separated names and valid #RRGGBB hex values', (m) => {
  const e = needT(m, 'prim'); if (e) return e;
  const rows = m.tables.prim.rows; const bad = [];
  if (rows.length < 12) bad.push(`${rows.length} primitives`);
  for (const r of rows) {
    if (!/^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/.test(r[0])) bad.push(`name "${r[0]}"`);
    if (!HEX6.test(r[1] || '')) bad.push(`hex "${r[1]}" for ${r[0]}`);
  }
  if (dups(rows.map((r) => r[0])).length) bad.push(`duplicate ${dups(rows.map((r) => r[0]))[0]}`);
  const all = m.P.lines.filter((l) => l.trim().startsWith('|')).join('\n');
  if (/#[0-9A-Fa-f]{3}\b(?![0-9A-Fa-f])/.test(all)) bad.push('a 3-digit hex in a table');
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${rows.length} primitives`);
});

add('brand-colours', 'taught', "The brief's brand colours appear unchanged in the primitives (needs the brief id)", (m) => {
  const f = factsFor(m.opts.briefId);
  if (!f) return ok('not measured (no brief id)');
  if (!f.hex.length) return ok('no brand hex in the brief');
  const have = new Set([...m.primMap.values()].map((h) => String(h).toUpperCase()));
  const miss = f.hex.filter((h) => !have.has(h.toUpperCase()));
  return miss.length ? no(`brief colours missing or changed: ${miss.join(', ')}`) : ok(`${f.hex.length} brand colours present`);
});

add('semantic-count', 'taught', 'Semantic tokens start with color. and there are at least 12 per theme', (m) => {
  const e = needT(m, 'sem'); if (e) return e;
  const bad = []; const by = new Map();
  for (const s of m.S) { const k = s.theme.toLowerCase(); by.set(k, (by.get(k) || 0) + 1); if (!/^color\.[a-z0-9.\-]+$/.test(s.token)) bad.push(`name "${s.token}"`); if (!s.theme) bad.push(`${s.token} has no theme`); }
  for (const [k, n] of by) if (n < 12) bad.push(`theme ${k}: ${n} tokens`);
  if (!by.size) bad.push('no themes');
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${by.size} theme(s), ${[...by.values()].join('/')} tokens`);
});

add('semantic-roles', 'taught', 'Every theme covers text, surface, border, focus, action or brand, and error and success status roles', (m) => {
  const e = needT(m, 'sem'); if (e) return e;
  const bad = [];
  const roles = { text: /\.text\b/, surface: /\.(surface|background|bg)\b/, border: /\.border\b/, focus: /focus/, action: /\.(action|brand)\b|primary/, error: /error|danger|critical/, success: /success|positive/ };
  for (const th of m.themes) {
    const names = m.S.filter((s) => s.theme.toLowerCase() === th).map((s) => s.token);
    for (const [k, re] of Object.entries(roles)) if (!names.some((n) => re.test(n))) bad.push(`${th}: no ${k} token`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('all roles present in every theme');
});

add('themes-identical', 'taught', 'Every theme has the same set of token names, each name once per theme', (m) => {
  const e = needT(m, 'sem'); if (e) return e;
  const sets = m.themes.map((th) => m.S.filter((s) => s.theme.toLowerCase() === th).map((s) => s.token));
  const bad = [];
  for (const [i, th] of m.themes.entries()) if (dups(sets[i]).length) bad.push(`${th}: ${dups(sets[i])[0]} appears twice`);
  const base = new Set(sets[0] || []);
  for (const [i, th] of m.themes.entries()) { const s = new Set(sets[i]); const d = [...base].filter((x) => !s.has(x)).concat([...s].filter((x) => !base.has(x))); if (d.length) bad.push(`${th} differs: ${d.slice(0, 2).join(', ')}`); }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${m.themes.length} theme(s) identical`);
});

add('themes-required', 'taught', 'Every theme the brief requires (dark, high contrast) has its token set (needs the brief id)', (m) => {
  const f = factsFor(m.opts.briefId);
  if (!f) return ok('not measured (no brief id)');
  if (!f.themes.length) return ok('no named theme required');
  const alias = { dark: ['dark', 'night', 'dim'], contrast: ['contrast'], light: ['light', 'day', 'default'] };
  const miss = f.themes.filter((t) => !m.themes.some((x) => (alias[t] || [t]).some((a) => x.includes(a))));
  return miss.length ? no(`missing theme(s): ${miss.join(', ')}`) : ok(`themes: ${m.themes.join(', ')}`);
});

add('value-matches-primitive', 'taught', "Every semantic token's Value equals the hex of its Primitive", (m) => {
  const e = needT(m, 'sem', 'prim'); if (e) return e;
  const bad = [];
  for (const s of m.S) {
    const p = m.primMap.get(s.prim);
    if (!p) bad.push(`${s.token} uses unknown primitive ${s.prim.slice(0, 24)}`);
    else if (!HEX6.test(s.value) || s.value.toUpperCase() !== p.toUpperCase()) bad.push(`${s.token} ${s.value} vs ${p}`);
  }
  return bad.length ? no(`${bad.length}: ${bad.slice(0, 3).join('; ')}`) : ok(`${m.S.length} tokens match`);
});

add('semantic-names-role', 'taught', 'Semantic token names describe a role, never a colour (no blue, red, grey ... segment)', (m) => {
  const e = needT(m, 'sem'); if (e) return e;
  const bad = [...new Set(m.S.map((s) => s.token))].filter((n) => n.split('.').slice(1).some((seg) => seg.split('-').some((w) => COLOUR_WORDS.includes(w))));
  return bad.length ? no(`colour-named: ${bad.slice(0, 4).join(', ')}`) : ok('role names');
});

add('contrast-rows', 'taught', 'At least 10 contrast rows (CR-nn) in valid themes, with foreground and background naming semantic tokens of that theme', (m) => {
  const e = needT(m, 'contrast'); if (e) return e;
  const bad = [];
  if (m.C.length < 10) bad.push(`${m.C.length} rows`);
  for (const c of m.C) {
    if (!/^CR-\d{2}$/.test(c.id)) bad.push(`${c.id} is not a CR ID`);
    for (const k of ['fg', 'bg']) if (!m.semKey.has(`${c.theme.toLowerCase()}|${c[k]}`)) bad.push(`${c.id} ${c[k].slice(0, 28)} is not a ${c.theme} semantic token`);
  }
  return bad.length ? no(`${bad.length}: ${bad.slice(0, 3).join('; ')}`) : ok(`${m.C.length} rows`);
});

add('contrast-coverage', 'taught', 'Every .text. token is checked as a foreground in its theme, and the focus token is checked at 3:1 non-text', (m) => {
  const e = needT(m, 'contrast', 'sem'); if (e) return e;
  const bad = [];
  for (const th of m.themes) {
    const fgs = new Set(m.C.filter((c) => c.theme.toLowerCase() === th).map((c) => c.fg));
    for (const s of m.S.filter((x) => x.theme.toLowerCase() === th && /\.text\./.test(x.token))) if (!fgs.has(s.token)) bad.push(`${th}: ${s.token} not checked`);
  }
  const foc = [...new Set(m.S.filter((x) => /focus/.test(x.token)).map((x) => x.token))];
  if (!foc.length) bad.push('no focus token');
  for (const f of foc) if (!m.C.some((c) => c.fg === f && /3:1 non-text/.test(c.req))) bad.push(`${f} has no 3:1 non-text row`);
  return bad.length ? no(`${bad.length}: ${bad.slice(0, 3).join('; ')}`) : ok('covered');
});

add('ratio-arithmetic', 'taught', 'Every Ratio equals the WCAG 2.2 contrast ratio of the two hex values, truncated (not rounded) to 2 decimals and written N.NN:1', (m) => {
  const e = needT(m, 'contrast'); if (e) return e;
  const bad = [];
  for (const c of m.C) {
    const a = m.semKey.get(`${c.theme.toLowerCase()}|${c.fg}`), b = m.semKey.get(`${c.theme.toLowerCase()}|${c.bg}`);
    if (!a || !b || !HEX6.test(a) || !HEX6.test(b)) continue;
    if (!/^\d+\.\d{2}:1$/.test(c.ratio)) { bad.push(`${c.id} "${c.ratio}" is not N.NN:1`); continue; }
    const want = trunc2(ratio(a, b));
    if (Math.abs(parseFloat(c.ratio) - want) > 1e-9) bad.push(`${c.id} says ${c.ratio}, computed ${want.toFixed(2)}:1`);
  }
  return bad.length ? no(`${bad.length}: ${bad.slice(0, 3).join('; ')}`) : ok(`${m.C.length} ratios recomputed`);
});

add('contrast-results', 'taught', 'Every Requirement is one of the three allowed strings and every Result is Pass or Fail correctly for the unrounded ratio', (m) => {
  const e = needT(m, 'contrast'); if (e) return e;
  const bad = [];
  for (const c of m.C) {
    const thr = /^4\.5:1 text \(1\.4\.3\)$/.test(c.req) ? 4.5 : /^3:1 large text \(1\.4\.3\)$/.test(c.req) || /^3:1 non-text \(1\.4\.11\)$/.test(c.req) ? 3 : null;
    if (thr === null) { bad.push(`${c.id} requirement "${c.req.slice(0, 24)}"`); continue; }
    if (!/^(Pass|Fail)$/.test(c.res)) { bad.push(`${c.id} result "${c.res}"`); continue; }
    const a = m.semKey.get(`${c.theme.toLowerCase()}|${c.fg}`), b = m.semKey.get(`${c.theme.toLowerCase()}|${c.bg}`);
    if (!a || !b || !HEX6.test(a) || !HEX6.test(b)) continue;
    const r = ratio(a, b);
    if ((r >= thr ? 'Pass' : 'Fail') !== c.res) bad.push(`${c.id} is ${r.toFixed(3)}:1 against ${thr}:1 but says ${c.res}`);
  }
  return bad.length ? no(`${bad.length}: ${bad.slice(0, 3).join('; ')}`) : ok('all results correct');
});

add('typography', 'taught', 'At least 6 type styles with numeric size, a unitless line-height ratio and a weight of 100 to 900', (m) => {
  const e = needT(m, 'type'); if (e) return e;
  const bad = [];
  if (m.type.length < 6) bad.push(`${m.type.length} styles`);
  for (const r of m.type) {
    if (!/^\d+(\.\d+)?$/.test(r[2])) bad.push(`${r[0]} size "${r[2]}"`);
    const lh = Number(r[3]); if (!/^\d+(\.\d+)?$/.test(r[3]) || lh < 1 || lh > 3) bad.push(`${r[0]} line height "${r[3]}" is not a unitless ratio`);
    const w = Number(r[4]); if (!(w >= 100 && w <= 900)) bad.push(`${r[0]} weight "${r[4]}"`);
  }
  return bad.length ? no(`${bad.length}: ${bad.slice(0, 3).join('; ')}`) : ok(`${m.type.length} styles`);
});

add('type-scaling', 'taught', 'Typography names a font stack with a system fallback and says how text scales (rem, Dynamic Type or sp) and that text-spacing overrides (1.4.12) do not break components', (m) => {
  const s = m.sec('Typography'); if (!s) return no('no section');
  const t = s.lines.join(' '); const bad = [];
  if (!/(sans-serif|serif|monospace|system-ui|-apple-system|roboto|segoe|helvetica|arial|system font|san francisco)/i.test(t)) bad.push('no font stack with a system fallback');
  if (!/\b(rem|dynamic type|sp|text scale|text-scale|font scale|font scaling)\b/i.test(t)) bad.push('no text-scaling statement');
  if (!/1\.4\.12|text[- ]spacing/i.test(t)) bad.push('no 1.4.12 text-spacing statement');
  return bad.length ? no(bad.join('; ')) : ok('stated');
});

add('spacing-scale', 'taught', 'Spacing has at least 6 strictly increasing steps, radius at least 3, elevation at least 3 (a CSS shadow or none), and elevation in dark themes is explained', (m) => {
  const bad = []; const sp = m.tables.spacing, rd = m.tables.radius, el = m.tables.elev;
  if (!sp) bad.push('no spacing table'); else {
    const v = sp.rows.map((r) => Number(r[1]));
    if (v.length < 6) bad.push(`${v.length} spacing steps`);
    if (v.some((x, i) => Number.isNaN(x) || (i && x <= v[i - 1]))) bad.push('spacing values are not numeric and strictly increasing');
  }
  if (!rd || rd.rows.length < 3) bad.push(`${rd ? rd.rows.length : 0} radius steps`);
  if (!el || el.rows.length < 3) bad.push(`${el ? el.rows.length : 0} elevation levels`);
  else if (el.rows.some((r) => !/^none$/i.test(r[1]) && !/-?\d+(px)?\s+-?\d+(px)?/.test(r[1]))) bad.push('an elevation Shadow is not a CSS box-shadow or none');
  if (!/dark|night|dim/i.test((m.sec('Spacing, radius and elevation')?.lines || []).join(' '))) bad.push('no statement about elevation in dark themes');
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('scales valid');
});

add('component-rows', 'taught', 'At least 12 components (CMP-nn), each with variants, tokens and a pattern', (m) => {
  const e = needT(m, 'comp'); if (e) return e;
  const bad = [];
  if (m.comps.length < 12) bad.push(`${m.comps.length} components`);
  for (const c of m.comps) {
    if (!/^CMP-\d{2}$/.test(c.id)) bad.push(`${c.id} is not a CMP ID`);
    if (!c.variants.trim() || !c.tokens.trim() || !c.pattern.trim()) bad.push(`${c.id} has an empty Variants, Tokens or Pattern cell`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${m.comps.length} components`);
});

add('component-states', 'taught', 'Component states come only from the allowed list; every interactive component lists focus-visible and has a min target of at least 24 px', (m) => {
  const e = needT(m, 'comp'); if (e) return e;
  const bad = []; let interactive = 0;
  for (const c of m.comps) {
    const st = c.states.toLowerCase().split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    if (!st.length) bad.push(`${c.id} has no states`);
    const out = st.filter((x) => !STATES.includes(x)); if (out.length) bad.push(`${c.id} state "${out[0]}"`);
    if (/^n\/?a$/i.test(c.target.trim())) continue;
    interactive++;
    const n = parseInt((c.target.match(/\d+/) || [])[0], 10);
    if (Number.isNaN(n) || n < 24) bad.push(`${c.id} min target "${c.target.slice(0, 12)}"`);
    if (!st.includes('focus-visible')) bad.push(`${c.id} lacks focus-visible`);
  }
  if (interactive < 3) bad.push(`only ${interactive} interactive components`);
  return bad.length ? no(`${bad.length}: ${bad.slice(0, 3).join('; ')}`) : ok(`${interactive} interactive components`);
});

add('tokens-exist', 'taught', 'Every token named in components, contrast rows, rules and prose exists in a token table', (m) => {
  if (!m.tokenNames.size) return no('no token tables');
  const bad = new Set();
  for (const l of m.P.prose) for (const x of l.matchAll(tokenRe())) {
    if (/^\.(json|css|js|ts|dart|md|xml|yaml|yml|swift|kt)\b/i.test(l.slice(x.index + x[0].length, x.index + x[0].length + 6))) continue;
    const t = x[0].replace(/[.\-]+$/, ''); if (!tokenKnown(m, t)) bad.add(t);
  }
  return bad.size ? no(`not defined: ${[...bad].slice(0, 5).join(', ')}`) : ok('all named tokens exist');
});

add('flow-table', 'taught', 'The flow table has at least 6 steps (F-nn), each naming CMP components, and an Error or exit cell that describes a failure path', (m) => {
  const e = needT(m, 'flow'); if (e) return e;
  const rows = m.tables.flow.rows; const bad = [];
  if (rows.length < 6) bad.push(`${rows.length} steps`);
  for (const r of rows) { if (!/^F-\d{2}$/.test(r[0])) bad.push(`${r[0]} is not an F ID`); if (!idsIn(r[2], 'CMP').length) bad.push(`${r[0]} names no CMP`); }
  if (!rows.some((r) => /error|fail|wrong|invalid|retry|cancel|expired|declin|cannot|unable|not |no match|timeout|time out|back|recover/i.test(r[4] || ''))) bad.push('no error or recovery described');
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${rows.length} steps`);
});

add('flow-consistency', 'taught', "The diagram's F IDs equal the flow table's F IDs, and every CMP named in the flow exists in the inventory", (m) => {
  const e = needT(m, 'flow'); if (e) return e;
  if (!m.mermaid.length) return no('no diagram');
  const g = flowGraph(m.mermaid.join('\n'));
  const tbl = new Set(m.tables.flow.rows.map((r) => r[0])); const bad = [];
  const onlyD = [...g.labelled].filter((x) => !tbl.has(x)), onlyT = [...tbl].filter((x) => !g.labelled.has(x));
  if (onlyD.length) bad.push(`in the diagram only: ${onlyD.slice(0, 3).join(', ')}`);
  if (onlyT.length) bad.push(`in the table only: ${onlyT.slice(0, 3).join(', ')}`);
  const cmp = new Set(m.defined.CMP);
  const nf = m.tables.flow.rows.flatMap((r) => idsIn(r[2], 'CMP')).filter((x) => !cmp.has(x));
  if (nf.length) bad.push(`unknown component ${nf[0]}`);
  return bad.length ? no(bad.join('; ')) : ok('diagram and table agree');
});

add('motion-tokens', 'taught', 'At least 3 motion tokens, each with a numeric duration in ms and an easing', (m) => {
  const e = needT(m, 'motion'); if (e) return e;
  const rows = m.tables.motion.rows; const bad = [];
  if (rows.length < 3) bad.push(`${rows.length} motion tokens`);
  for (const r of rows) { if (!/^\d+$/.test(r[1].replace(/\s*ms$/i, ''))) bad.push(`${r[0]} duration "${r[1]}"`); if (!r[2]) bad.push(`${r[0]} has no easing`); }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${rows.length} tokens`);
});

add('interaction-rules', 'taught', 'At least 8 interaction rules (IR-nn) including reduced motion, focus visibility, feedback timing, error presentation and touch versus pointer', (m) => {
  const e = needT(m, 'rules'); if (e) return e;
  const rows = m.tables.rules.rows; const bad = [];
  if (rows.length < 8) bad.push(`${rows.length} rules`);
  const txt = rows.map((r) => r[1]); const has = (re) => txt.some((t) => re.test(t));
  if (!has(/reduced[- ]motion|reduce motion|remove animations|prefers-reduced/i)) bad.push('no reduced-motion rule');
  if (!has(/focus[- ]visible|focus ring|focus indicator|keyboard focus|focus is/i)) bad.push('no focus-visibility rule');
  if (!has(/\d+\s*ms|within \d|second|feedback|immediate/i)) bad.push('no feedback-timing rule');
  if (!has(/error/i)) bad.push('no error-presentation rule');
  if (!txt.some((t) => /touch|tap|gesture|drag|thumb/i.test(t) || /hover|pointer|mouse/i.test(t))) bad.push('no touch-versus-pointer rule');
  return bad.length ? no(bad.join('; ')) : ok(`${rows.length} rules`);
});

add('ax-rows', 'taught', 'The Accessibility section targets "WCAG 2.2 Level AA" and has at least 8 AX rows, each with a success criterion, an Applies to and a Verified by', (m) => {
  const e = needT(m, 'ax'); if (e) return e;
  const bad = []; const rows = m.tables.ax.rows;
  if (!/WCAG 2\.2 Level AA/i.test((m.sec('Accessibility')?.lines || []).join(' '))) bad.push('target "WCAG 2.2 Level AA" not stated');
  if (rows.length < 8) bad.push(`${rows.length} rows`);
  for (const r of rows) { if (!/^AX-\d{2}$/.test(r[0])) bad.push(`${r[0]} is not an AX ID`); if (!sci(r[2]).length) bad.push(`${r[0]} cites no criterion`); if (!r[3] || !r[4]) bad.push(`${r[0]} has an empty Applies to or Verified by`); }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${rows.length} rows`);
});

add('wcag-real', 'taught', 'Every WCAG criterion cited is a real 2.2 Level A or AA criterion; 4.1.1 and AAA criteria are never cited as requirements', (m) => {
  const bad = new Set(); const cited = [];
  for (const r of m.tables.ax?.rows || []) for (const x of sci(r[2])) cited.push([x, '']);
  for (const r of m.tables.rules?.rows || []) for (const x of sci(r[3])) cited.push([x, '']);
  for (const l of m.P.prose) for (const x of l.matchAll(/(?:\bSC|criteri(?:on|a)|WCAG(?: 2\.2)?)\s*(\d\.\d{1,2}\.\d{1,2})/g)) cited.push([x[1], l]);
  for (const [x, l] of cited) {
    if (SC_AA.has(x)) continue;
    if (x === '4.1.1') { if (!/obsolete|removed|no longer|deprecated|not cited|never/i.test(l)) bad.add('4.1.1'); continue; }
    if (!l || !/AAA|not (a )?required|not claimed|good practice|beyond/i.test(l)) bad.add(x);
  }
  return bad.size ? no(`not a 2.2 A/AA criterion: ${[...bad].slice(0, 5).join(', ')}`) : ok(`${cited.length} citations valid`);
});

add('wcag-new22', 'taught', 'At least 3 of the criteria new in WCAG 2.2 (2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7, 3.3.8) are cited in the Accessibility table', (m) => {
  const e = needT(m, 'ax'); if (e) return e;
  const got = new Set(m.tables.ax.rows.flatMap((r) => sci(r[2])).filter((x) => SC_NEW22.has(x)));
  return got.size >= 3 ? ok([...got].join(', ')) : no(`${got.size} new 2.2 criteria cited`);
});

add('governance', 'taught', 'Token delivery and governance covers format, naming layers, versioning, deprecation, contribution and ownership', (m) => {
  const s = m.sec('Token delivery and governance'); if (!s) return no('no section');
  const t = s.lines.join(' ');
  const topics = { format: /design tokens community group|dtcg|style dictionary|json|platform-native|tokens studio/i, naming: /primitive/i, 'naming (semantic layer)': /semantic/i, versioning: /semantic versioning|semver|major|minor|patch/i, deprecation: /deprecat/i, contribution: /contribut|pull request|proposal|propose|review/i, ownership: /owner|owns|owned|maintain|responsible/i };
  const miss = Object.entries(topics).filter(([, re]) => !re.test(t)).map(([k]) => k);
  return miss.length ? no(`not covered: ${miss.join(', ')}`) : ok('all topics covered');
});

add('assumptions-questions', 'taught', 'At least 3 numbered assumptions and 3 numbered open questions; each question names a role and says "This affects <IDs>"', (m) => {
  const a = listItems(m.sec('Assumptions')?.lines || []), q = listItems(m.sec('Open questions')?.lines || []);
  const bad = [];
  if (a.length < 3) bad.push(`${a.length} assumptions`);
  if (q.length < 3) bad.push(`${q.length} open questions`);
  for (const [i, x] of q.entries()) {
    if (!/^[^:]{2,50}:\s+\S/.test(x.text)) bad.push(`question ${i + 1} names no role`);
    if (!/\baffects?\b[\s\S]*?\b(G|CR|CMP|F|IR|AX|DD)-\d{2}/i.test(x.text)) bad.push(`question ${i + 1} names no affected IDs`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok(`${a.length} assumptions, ${q.length} questions`);
});

// ---- held-out: requirements that are in the exemplars and the rubric but not spelled out in the playbook or pitfalls ----
add('ids-sequential', 'held-out', 'IDs in every scheme are two digits, start at 01, have no gaps and are never reused', (m) => {
  const bad = [];
  for (const [p, ids] of Object.entries(m.defined)) {
    if (!ids.length) continue;
    if (dups(ids).length) bad.push(`${p}: reused ${dups(ids)[0]}`);
    const nums = ids.map((x) => x.split('-')[1]);
    if (nums.some((n) => n.length !== 2)) bad.push(`${p}: not two digits`);
    const sorted = [...new Set(nums.map(Number))].sort((a, b) => a - b);
    if (sorted.some((n, i) => n !== i + 1)) bad.push(`${p}: gap or does not start at 01`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('IDs are clean');
});

add('ids-defined', 'held-out', 'Every ID mentioned anywhere (G, CR, CMP, F, IR, AX, DD) is defined in its table or heading', (m) => {
  const def = new Set(Object.values(m.defined).flat());
  if (!def.size) return no('no IDs defined');
  const used = new Set(idsIn(proseText(m) + '\n' + m.mermaid.join('\n')));
  const undef = [...used].filter((x) => !def.has(x));
  return undef.length ? no(`undefined: ${undef.slice(0, 5).join(', ')}`) : ok(`${used.size} IDs resolve`);
});

add('no-placeholders', 'held-out', 'No TBD, TODO, XXX, lorem, <insert ...> or [placeholder] text', (m) => {
  const hit = m.raw.match(/\b(TBD|TODO|lorem ipsum|XXX)\b|<insert[^>]*>|\[placeholder[^\]]*\]/i);
  return hit ? no(`found "${hit[0]}"`) : ok('none');
});

add('length', 'held-out', 'The document is between 1,500 and 5,000 whitespace-separated words, tables included', (m) => {
  const n = wordCount(m.raw);
  return n >= 1500 && n <= 5000 ? ok(`${n} words`) : no(`${n} words`);
});

add('code-blocks', 'held-out', 'At most 3 code blocks other than Mermaid, each at most 15 lines', (m) => {
  const cb = m.P.blocks.filter((b) => b.lang !== 'mermaid');
  const long = cb.filter((b) => b.body.length > 15);
  if (cb.length > 3) return no(`${cb.length} code blocks`);
  return long.length ? no(`a code block has ${long[0].body.length} lines`) : ok(`${cb.length} code blocks`);
});

add('fail-explained', 'held-out', 'Every Fail row in the contrast table is followed by a sentence in the section saying the pairing is not allowed or what replaces it', (m) => {
  const e = needT(m, 'contrast'); if (e) return e;
  const fails = m.C.filter((c) => c.res === 'Fail'); if (!fails.length) return ok('no Fail rows');
  const t = m.sec('Contrast').lines.filter((l) => !/^\s*\|/.test(l)).join('\n');
  const sents = t.split(/\n|(?<=\.)\s/);
  const bad = fails.filter((c) => !sents.some((x) => x.includes(c.id) && /not allowed|never|forbidden|must not|do not|does not|replace|instead|only for|only as|only with|switch|avoid|banned|prohibit|not used|no longer|cannot|allowed/i.test(x)));
  return bad.length ? no(`not explained: ${bad.slice(0, 4).map((c) => c.id).join(', ')}`) : ok(`${fails.length} Fail rows explained`);
});

add('large-text-valid', 'held-out', 'A Pass row that relies on the 3:1 large-text threshold names a type style that is at least 24 px (or 18.66 px and bold)', (m) => {
  const e = needT(m, 'contrast', 'type'); if (e) return e;
  const bad = []; const qual = new Set(m.type.filter((r) => Number(r[2]) >= 24 || (Number(r[2]) >= 18.66 && Number(r[4]) >= 700)).map((r) => r[0]));
  const all = new Set(m.type.map((r) => r[0]));
  const text = m.P.prose.filter((l) => !/^\s*\|/.test(l)).join('\n');
  for (const c of m.C.filter((x) => /large text/.test(x.req) && x.res === 'Pass')) {
    const near = text.split('\n').filter((l) => l.includes(c.id)).join(' ') + ' ' + c.fg + ' ' + c.bg + ' ' + (m.S.find((s) => s.token === c.fg)?.use || '');
    const named = [...near.matchAll(/\btype\.[a-z0-9.\-]*[a-z0-9]/g)].map((x) => x[0]).filter((x) => all.has(x));
    const px = [...near.matchAll(/\b(\d{2})\s*(?:px|pt)\b/g)].map((x) => Number(x[1]));
    if (named.some((x) => qual.has(x)) || px.some((x) => x >= 24)) continue;
    bad.push(named.length ? `${c.id} style ${named[0]} is not large text` : `${c.id} names no type style or size of 24 px or more`);
  }
  return bad.length ? no(bad.slice(0, 3).join('; ')) : ok('large-text rows are backed by a qualifying style');
});

add('body-size', 'held-out', 'Body text is not smaller than 14 px (16 px is the web and phone default)', (m) => {
  if (!m.type.length) return no('no type table');
  const body = m.type.filter((r) => /(^|[.\-])body(\b|-|$)/i.test(r[0]) && !/small|sm\b|caption|label|strong|bold|code/i.test(r[0]));
  if (!body.length) return ok('no body style named');
  const sz = Math.min(...body.map((r) => Number(r[2])));
  if (sz >= 16) return ok(`${sz} px`);
  return sz >= 14 ? ok(sz + " px (below 16 px: confirm the reason is stated)") : no("body text is " + sz + " px");
});

add('component-targets-brief', 'held-out', "Where the brief's users need it (kiosk, gloves, older adults, children, touch-first), most interactive components have a target of at least 44 px (needs the brief id)", (m) => {
  const f = factsFor(m.opts.briefId);
  if (!f) return ok('not measured (no brief id)');
  if (!f.touch) return ok('no touch-first users in the brief');
  const t = m.comps.filter((c) => !/^n\/?a$/i.test(c.target.trim())).map((c) => parseInt((c.target.match(/\d+/) || [0])[0], 10));
  if (!t.length) return no('no interactive components');
  const big = t.filter((x) => x >= 44).length;
  return big / t.length >= 0.5 ? ok(`${big}/${t.length} targets at 44 px or more`) : no(`only ${big}/${t.length} targets reach 44 px although the brief names touch-first users`);
});

add('component-patterns', 'held-out', 'Every component names a WAI-ARIA Authoring Practices pattern or None', (m) => {
  const e = needT(m, 'comp'); if (e) return e;
  const bad = m.comps.filter((c) => { const p = c.pattern.toLowerCase().trim(); return !(/^none\b/.test(p) || APG.some((a) => p.includes(a))); });
  return bad.length ? no(`unrecognised pattern: ${bad.slice(0, 3).map((c) => `${c.id} "${c.pattern.slice(0, 18)}"`).join(', ')}`) : ok('patterns named');
});

add('rules-scope', 'held-out', 'Each interaction rule applies to CMP IDs, a token or All, and cites a real Level A/AA criterion or n/a', (m) => {
  const e = needT(m, 'rules'); if (e) return e;
  const bad = [];
  for (const r of m.tables.rules.rows) {
    if (!(/\ball\b/i.test(r[2]) || idsIn(r[2], 'CMP').length || tokenRe().test(r[2]))) bad.push(`${r[0]} Applies to "${r[2].slice(0, 16)}"`);
    const s = sci(r[3]);
    if (!s.length && !/^n\/?a$/i.test(r[3].trim())) bad.push(`${r[0]} SC "${r[3].slice(0, 12)}"`);
    if (s.some((x) => !SC_AA.has(x))) bad.push(`${r[0]} cites ${s.find((x) => !SC_AA.has(x))}`);
  }
  return bad.length ? no(bad.slice(0, 4).join('; ')) : ok('rules scoped');
});

add('motion-safety', 'held-out', 'Motion guidance covers flashing (no more than three per second, 2.3.1) and pausing auto-moving content (2.2.2), and never claims 2.3.3 as an AA requirement', (m) => {
  const t = proseText(m); const bad = [];
  if (!/2\.3\.1|three (flashes|times)|flash/i.test(t)) bad.push('no flashing statement');
  if (/auto-?(play|moving|advance|scroll|rotat)|carousel|\bloops?\b|looping|marquee|ticker|moves on its own/i.test(t) && !/2\.2\.2|pause|stop(ped)? (button|control)/i.test(t)) bad.push('auto-moving content is mentioned but there is no pause statement');
  const claim = m.P.prose.find((l) => /2\.3\.3/.test(l) && !/AAA|not (a |an )?(AA|requirement|required)|good practice|beyond|optional|not claimed|does not/i.test(l));
  if (claim) bad.push('2.3.3 claimed as a requirement');
  return bad.length ? no(bad.join('; ')) : ok('stated');
});

add('law-hedge', 'held-out', 'Any law or regulation named has its jurisdiction and the document says it is not legal advice', (m) => {
  const t = m.P.prose.join(' ');
  const law = /\b(Equality Act|Americans with Disabilities|ADA\b|Section 508|European Accessibility Act|Accessibility Directive|EN 301 549|AODA|Accessibility Regulations|Disability Discrimination|Accessible Canada)/i.test(t);
  if (!law) return ok('no law named');
  return /not legal advice|does not constitute legal advice|is not a legal/i.test(t) ? ok('hedged') : no('a law is named but the document does not say it is not legal advice');
});

add('summary-consistency', 'held-out', "The executive summary's DD IDs exist and its claims about themes and the target match the body", (m) => {
  const s = m.sec('Executive summary'); if (!s) return no('no summary');
  const t = s.lines.join(' '); const bad = [];
  const miss = idsIn(t, 'DD').filter((x) => !m.defined.DD.includes(x)); if (miss.length) bad.push(`summary cites undefined ${miss[0]}`);
  if (/dark (theme|mode)/i.test(t) && !/(may|will|later|future|next year|not|out of scope|follow)/i.test(t) && m.themes.length && !m.themes.some((x) => /dark|night|dim/.test(x))) bad.push('summary promises a dark theme the body does not define');
  if (/WCAG 2\.1/.test(t)) bad.push('summary targets WCAG 2.1');
  const acc = (m.sec('Accessibility')?.lines || []).join(' ');
  if (/WCAG 2\.1\b/.test(acc) && !/2\.2/.test(acc)) bad.push('accessibility section targets WCAG 2.1');
  return bad.length ? no(bad.join('; ')) : ok('consistent');
});

add('references-real', 'held-out', 'Named standards and tools are cited correctly: HTTPS URLs only, no WCAG 2.1 as the target, no invented Style Dictionary or Design Tokens versions', (m) => {
  const bad = []; const t = proseText(m);
  if (/http:\/\//i.test(t)) bad.push('a non-HTTPS URL');
  const sd = [...t.matchAll(/Style Dictionary\s*(?:v|version\s*)?(\d+)/gi)].map((x) => Number(x[1]));
  if (sd.some((n) => n > 5)) bad.push('an invented Style Dictionary version');
  if (/(DTCG|Design Tokens (Community Group )?(Format|spec\w*|Module)?)\s*(version\s*)?v?\d\.\d/i.test(t)) bad.push('an invented Design Tokens format version');
  if (/\bWCAG 2\.2\s+requires?\s+an?\s+\d+\s*px\b/i.test(t)) bad.push('an invented WCAG requirement');
  if (/\bWCAG 2\.1 (AA|Level AA)\b/i.test(t) && !/2\.2/.test(t)) bad.push('targets WCAG 2.1');
  return bad.length ? no(bad.join('; ')) : ok('no stale or invented references found');
});

// ---------- Mermaid helper ----------
function flowGraph(text) {
  const out = { td: /^\s*flowchart\s+TD\b/im.test(text), labelled: new Set(), unlabelled: [], recovery: false };
  const label = new Map(); const nodes = new Set(); const edges = [];
  const SHAPE = /([A-Za-z_]\w*)\s*(?:\[\[|\(\(|\[\(|\(\[|\[|\(|\{)\s*["']?([^\]\)\}"']*)["']?\s*(?:\]\]|\)\)|\)\]|\]\)|\]|\)|\})/g;
  for (let line of text.split('\n')) {
    line = line.replace(/%%.*$/, '').trim();
    if (!line || /^(flowchart|graph|subgraph|end|classDef|class|style|linkStyle|click|direction)\b/i.test(line)) continue;
    const edgeLabels = [...line.matchAll(/\|([^|]*)\|/g)].map((x) => x[1]);
    let rest = line.replace(/\|[^|]*\|/g, ' ');
    for (const d of rest.matchAll(SHAPE)) if (!label.has(d[1])) label.set(d[1], d[2].trim());
    rest = rest.replace(SHAPE, '$1');
    const parts = rest.split(/\s*(?:-{2,}>|={2,}>|-\.+->|-{3,})\s*/).map((p) => p.trim()).filter(Boolean);
    const ids = parts.flatMap((p) => p.split(/\s*&\s*/)).map((p) => p.replace(/[;\s]+$/, '')).filter((p) => /^[A-Za-z_]\w*$/.test(p));
    ids.forEach((i) => nodes.add(i));
    if (/-->|==>|---|-\.->/.test(rest)) edges.push({ parts, edgeLabels });
  }
  for (const n of nodes) { const l = label.get(n); const f = l && (l.match(/^(F-\d{2,3})\b/) || [])[1]; if (f) out.labelled.add(f); else out.unlabelled.push(n); }
  const num = (n) => { const f = (label.get(n) || '').match(/^F-(\d+)/); return f ? Number(f[1]) : null; };
  for (const e of edges) {
    if (e.edgeLabels.some((x) => /error|fail|invalid|wrong|retry|expired|declin|denied|cannot|unable|no match|timeout|recover|cancel|not /i.test(x))) out.recovery = true;
    const ids = e.parts.map((p) => p.split(/\s*&\s*/)[0].replace(/[;\s]+$/, ''));
    for (let i = 1; i < ids.length; i++) { const a = num(ids[i - 1]), b = num(ids[i]); if (a !== null && b !== null && b <= a) out.recovery = true; }
  }
  for (const [, l] of label) if (/error|fail|problem|not sent|not accepted|declin|denied|unable|cannot|expired|invalid|recover/i.test(l)) out.recovery = true;
  return out;
}

// ---------- public API ----------
export function runChecks(raw, opts = {}) {
  let m;
  try { m = model(String(raw ?? ''), opts); } catch (e) { return checks.map((c) => ({ id: c.id, group: c.group, label: c.label, pass: false, detail: `could not parse: ${String(e.message).slice(0, 80)}` })); }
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
