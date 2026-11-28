// Deterministic, model-free, offline checker for a Product Requirements Document written in Markdown.
// Parses structure (headings, tables, lists) rather than matching keywords wherever possible.
import fs from 'node:fs';

// ---------- structural parser ----------
export function parseMarkdown(raw) {
  const text = raw.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  const lines = text.split('\n');
  let fence = false;
  const headings = [];
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (fence) return;
    const m = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (m) headings.push({ level: m[1].length, title: m[2].replace(/[*_`]/g, '').trim(), line: i });
  });
  const sections = headings.map((h, k) => {
    let end = lines.length; let ownEnd = lines.length;
    for (let j = k + 1; j < headings.length; j++) {
      if (ownEnd === lines.length) ownEnd = headings[j].line;
      if (headings[j].level <= h.level) { end = headings[j].line; break; }
    }
    return { ...h, end, ownEnd, body: lines.slice(h.line + 1, end), own: lines.slice(h.line + 1, ownEnd) };
  });
  return { raw: text, lines, headings, sections };
}

const stripMd = (s) => s.replace(/\*\*|__|`/g, '').replace(/\[(.*?)\]\(.*?\)/g, '$1').trim();
const wordCount = (s) => (s.match(/[A-Za-z0-9][A-Za-z0-9'’%.\-]*/g) || []).length;
const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => stripMd(c.trim()));

/** Tables inside a block of lines: [{headers, rows:[cells[]]}] */
export function tablesIn(lines) {
  const out = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (/^\s*\|.*\|?\s*$/.test(lines[i]) && lines[i].includes('|') && isSep(lines[i + 1])) {
      const headers = splitRow(lines[i]);
      const rows = [];
      let j = i + 2;
      while (j < lines.length && /^\s*\|/.test(lines[j])) { rows.push(splitRow(lines[j])); j++; }
      out.push({ headers, rows }); i = j;
    }
  }
  return out;
}

/** Top-level list items of a block of lines (nested bullets are folded into the parent). */
export function listItems(lines) {
  const items = []; let cur = null; let baseIndent = null; let fence = false;
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    const m = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (m && !/^\s*\|/.test(l)) {
      const indent = m[1].length;
      if (cur && baseIndent !== null && indent > baseIndent) { cur.text += ' ' + m[3]; continue; }
      cur = { text: m[3] }; baseIndent = indent; items.push(cur);
    } else if (cur && /^\s+\S/.test(l) && !/^\s*\|/.test(l)) cur.text += ' ' + l.trim();
    else if (!l.trim()) { /* blank keeps list open */ } else cur = null;
  }
  return items.map((i) => ({ text: stripMd(i.text) }));
}

/** Items of a section: child headings, list items and table rows. */
export function sectionItems(doc, sec) {
  const items = [];
  const childLevel = sec.level + 1;
  const kids = doc.sections.filter((s) => s.line > sec.line && s.line < sec.end && s.level === childLevel);
  for (const k of kids) items.push({ text: `${k.title}\n${k.body.join('\n')}`, name: k.title, kind: 'heading' });
  for (const t of tablesIn(sec.own)) for (const r of t.rows) items.push({ text: r.join(' | '), cells: r, headers: t.headers, kind: 'row', name: r[0] });
  for (const li of listItems(sec.own)) items.push({ text: li.text, kind: 'li' });
  return items;
}

const findSec = (doc, re, notRe) => doc.sections.find((s) => re.test(s.title) && !(notRe && notRe.test(s.title)));
const findAll = (doc, re, notRe) => doc.sections.filter((s) => re.test(s.title) && !(notRe && notRe.test(s.title)));
const secText = (s) => (s ? s.body.join('\n') : '');
const colIdx = (headers, re) => headers.findIndex((h) => re.test(h));
const pct = (a, b) => (b ? a / b : 0);

// ---------- requirement extraction ----------
// Accepted id prefixes: R, FR, NFR and F (F1, F-2). An F id followed by ".<digit>" (F1.1) is a sub-item of F1,
// not a new requirement, so it is not read as a (duplicate) definition.
const REQ_DEF = /^\s*(?:[-*+]\s+|\d+[.)]\s+|\|\s*|(#{1,6})\s+)?[*_]*\[?\s*((?:N?FR|R)-?\d{1,3}|F-?\d{1,3}(?!\.\d))\b\]?[*_]*/i;
const REQ_REF = /\b((?:N?FR|R)-?\d{1,3}|F-?\d{1,3}(?!\.\d))\b/gi;
const normId = (s) => s.toUpperCase().replace('-', '');

export function extractRequirements(doc) {
  const reqSecs = findAll(doc, /requirement|functional|features?\b|scope|user stories/i, /non-?goal|out of scope|traceab|metric|risk/i);
  const traceSecs = findAll(doc, /traceab|coverage|matrix/i);
  const ranges = [];
  const mark = (s) => ranges.push([s.line + 1, s.end]);
  if (reqSecs.length) reqSecs.forEach(mark); else ranges.push([0, doc.lines.length]);
  const inRange = (i) => ranges.some(([a, b]) => i >= a && i < b) && !traceSecs.some((t) => i > t.line && i < t.end);
  const inAcceptance = (i) => doc.sections.some((s) => /acceptance|criteria|test/i.test(s.title) && i > s.line && i < s.end && !/requirement/i.test(s.title));
  const defs = []; const dupes = []; const seen = new Map();
  let fence = false;
  doc.lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (fence || !inRange(i)) return;
    const m = l.match(REQ_DEF);
    if (!m) return;
    const id = normId(m[2]);
    if (/^\s*\|/.test(l) && isSep(l)) return;
    if (seen.has(id)) {
      if (inAcceptance(i)) { seen.get(id).extra.push(i); return; }
      dupes.push(id); return;
    }
    const owner = doc.sections.filter((s) => s.line < i && i < s.end).sort((a, b) => b.level - a.level)[0];
    const d = { id, line: i, headingLevel: m[1] ? m[1].length : null, ownerLevel: owner ? owner.level : 1, isRow: /^\s*\|/.test(l), extra: [] };
    seen.set(id, d); defs.push(d);
  });
  // block extents
  const starts = defs.map((d) => d.line);
  for (const d of defs) {
    let end = doc.lines.length;
    if (d.isRow) end = d.line + 1;
    else {
      const lvl = d.headingLevel ?? d.ownerLevel;
      const nextDef = starts.filter((s) => s > d.line)[0];
      const nextHead = doc.headings.find((h) => h.line > d.line && h.level <= lvl);
      end = Math.min(nextDef ?? end, nextHead ? nextHead.line : end);
    }
    let blk = doc.lines.slice(d.line, end).join('\n');
    for (const x of d.extra) blk += '\n' + doc.lines[x];
    d.block = blk;
  }
  return { defs, dupes, traceSecs };
}

const GWT = /\bgiven\b[\s\S]*?\bwhen\b[\s\S]*?\bthen\b/i;

// ---------- vague wording ----------
const sentences = (doc) => {
  const out = []; let fence = false;
  for (const l of doc.lines) {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence || /^\s*#{1,6}\s/.test(l) || isSep(l)) continue;
    for (const part of l.replace(/^\s*([-*+]|\d+[.)])\s+/, '').split(/\||(?<=[.!?])\s+/)) if (part.trim()) out.push(stripMd(part));
  }
  return out;
};
const CORE_VAGUE = /\b(fast|faster|quick|quickly|easy|easily|simple|simply|intuitive|intuitively)\b/i;
const WIDE_VAGUE = /\b(seamless(ly)?|robust|scalable|user-?friendly|flexible|efficient(ly)?|significantly|world-?class|best-in-class|state-of-the-art|delightful|lightweight|high[- ]performance|blazing|snappy|smooth(ly)?|modern|powerful|effortless(ly)?)\b/i;
const vagueHits = (doc, re) => sentences(doc).filter((s) => re.test(s) && !/\d/.test(s));

const NUM = /\d/;
const WINDOW = /(within|by|over|after|in|per|for)\s+(the\s+)?(first\s+|next\s+|last\s+)?\d+\s*(days?|weeks?|months?|quarters?|years?|hours?)|\bQ[1-4]\s*(FY)?\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d+\s*(days?|weeks?|months?|quarters?)\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}/i;

// ---------- checks ----------
export function runChecks(raw) {
  const doc = parseMarkdown(raw);
  const checks = [];
  const add = (id, group, label, pass, detail) => checks.push({ id, group, label, pass: !!pass, detail: String(detail) });
  const T = 'taught', H = 'held-out';
  const reqs = extractRequirements(doc);
  const defs = reqs.defs;

  // structure
  const h1s = doc.headings.filter((h) => h.level === 1).length;
  const h2s = doc.headings.filter((h) => h.level === 2).length;
  const words = wordCount(doc.raw);
  add('structure', T, 'One H1 title, at least 8 H2 sections, 700-7000 words', h1s === 1 && h2s >= 8 && words >= 700 && words <= 7000, `H1=${h1s}, H2=${h2s}, words=${words}`);

  // problem vs solution
  const prob = findSec(doc, /problem|background|opportunity|context|pain|why now/i, /non-?goal|statement of work/i);
  // The document's own title (the single H1, first heading, e.g. "X: Product Requirements Document") wraps the whole
  // document; it is never the solution section, so it is skipped here.
  const titleSec = h1s === 1 && doc.headings[0]?.level === 1 ? doc.sections[0] : null;
  const solSec = doc.sections.find((s) => s !== titleSec && /solution|proposal|proposed|requirements?|approach|scope|features?\b/i.test(s.title) && !/problem|non-?goal|out of scope/i.test(s.title));
  const probText = secText(prob);
  // F ids count as a leak only when this document actually uses F ids for its requirements.
  const usesF = defs.some((d) => /^F\d/.test(d.id));
  const leak = (usesF ? /\b(?:N?FR|R|F)-?\d{1,3}\b/i : /\b(?:N?FR|R)-?\d{1,3}\b/i).test(probText) || /\bshall\b|\bwe will (build|add|launch|implement|create)\b/i.test(probText);
  add('problem-separate', T, 'Problem statement is its own section (>=40 words, before the solution/requirements, free of requirement IDs and solution commitments)',
    prob && wordCount(probText) >= 40 && solSec && solSec.line > prob.line && !leak,
    prob ? `problem words=${wordCount(probText)}, solution section ${solSec ? (solSec.line > prob.line ? 'after' : 'BEFORE') : 'missing'}, leaks solution=${leak}` : 'no problem/background section found');

  // segments
  const segSec = findSec(doc, /\b(users?|personas?|segments?|audience|customers?|target)\b/i, /non-?goal|stor(y|ies)/i);
  const segItems = segSec ? sectionItems(doc, segSec) : [];
  const named = segItems.filter((i) => i.kind !== 'li' || /^[A-Z][\w &/'’-]{1,40}?\s*(:|[-–—]\s)/.test(i.text) || /^[\w &/'’-]{2,40}:/.test(i.text));
  add('segments', T, 'At least 2 named user segments (name + description) in a users/personas section', named.length >= 2 && wordCount(segItems.map((i) => i.text).join(' ')) >= 40, segSec ? `named segments=${named.length} of ${segItems.length} items` : 'no users/segments section');

  // goals / non-goals
  const goalSec = findSec(doc, /\b(goals?|objectives?)\b/i, /non-?goal|not goal/i);
  const goalItems = goalSec ? sectionItems(doc, goalSec).filter((i) => wordCount(i.text) >= 4) : [];
  add('goals', T, 'Goals section lists at least 2 goals', goalItems.length >= 2, goalSec ? `goals=${goalItems.length}` : 'no goals section');
  let ngItems = [];
  const ngSec = findSec(doc, /non-?goals?|out of scope|not in scope|explicitly not|will not/i);
  if (ngSec) ngItems = sectionItems(doc, ngSec).filter((i) => wordCount(i.text) >= 3);
  if (ngItems.length < 2) { // labelled list inside another section
    const i = doc.lines.findIndex((l) => /^\s*[*_]*non-?goals?[*_]*\s*:?[*_]*\s*$/i.test(l));
    if (i >= 0) ngItems = listItems(doc.lines.slice(i + 1, i + 30));
  }
  add('non-goals', T, 'Explicit non-goals / out-of-scope list with at least 2 items', ngItems.length >= 2, `non-goals=${ngItems.length}`);

  // requirement ids
  add('req-ids', T, 'At least 6 uniquely identified requirements (R1, R2, ...) with no duplicate IDs', defs.length >= 6 && reqs.dupes.length === 0, `defined=${defs.length}, duplicates=${[...new Set(reqs.dupes)].join(',') || 'none'}`);

  // GWT
  const gwtOk = defs.filter((d) => GWT.test(d.block));
  add('gwt', T, 'At least 80% of requirements carry Given/When/Then acceptance criteria (parsed per requirement block)', defs.length >= 6 && pct(gwtOk.length, defs.length) >= 0.8,
    `${gwtOk.length}/${defs.length} with Given+When+Then; missing: ${defs.filter((d) => !GWT.test(d.block)).map((d) => d.id).slice(0, 8).join(',') || 'none'}`);

  // metrics
  const metSecs = findAll(doc, /metric|kpis?|success|measure/i, /non-?goal/i);
  let metRows = []; let metDetail = 'no metrics section';
  let complete = 0; let totalM = 0;
  for (const s of metSecs) {
    for (const t of tablesIn(s.body)) {
      const b = colIdx(t.headers, /baseline|current|today|as-is/i);
      const g = colIdx(t.headers, /target|goal|threshold/i);
      const w = colIdx(t.headers, /window|time ?frame|timeline|horizon|by when|deadline|period|date|measured|when|over/i);
      if (b < 0 || g < 0) continue;
      for (const r of t.rows) {
        totalM++;
        const bOk = NUM.test(r[b] || '') || /^(none|zero|n\/a|new|unmeasured)\b/i.test(r[b] || '');
        const gOk = NUM.test(r[g] || '');
        const wOk = (w >= 0 && (WINDOW.test(r[w] || '') || NUM.test(r[w] || ''))) || WINDOW.test(r.join(' '));
        metRows.push({ r, ok: bOk && gOk && wOk });
        if (bOk && gOk && wOk) complete++;
      }
    }
    for (const li of listItems(s.own)) {
      if (!/baseline|currently|today/i.test(li.text) && !/target/i.test(li.text)) continue;
      totalM++;
      const ok = /baseline|currently|today|from \d/i.test(li.text) && /target|to \d|reach|\bgoal\b/i.test(li.text) && NUM.test(li.text) && WINDOW.test(li.text);
      if (ok) complete++;
    }
  }
  if (metSecs.length) metDetail = `complete metrics (baseline + target + time window) = ${complete}/${totalM}`;
  add('metrics', T, 'At least 3 success metrics, >=80% with numeric baseline, numeric target and a time window', complete >= 3 && pct(complete, totalM) >= 0.8, metDetail);

  // traceability
  const goalIds = new Set();
  if (goalSec) for (const m of secText(goalSec).matchAll(/\bG-?(\d{1,2})\b/g)) goalIds.add('G' + m[1]);
  const reqToGoals = new Map(defs.map((d) => [d.id, new Set([...d.block.matchAll(/\bG-?(\d{1,2})\b/g)].map((m) => 'G' + m[1]))]));
  for (const t of reqs.traceSecs) for (const row of t.body.filter((l) => /^\s*\|/.test(l) && !isSep(l))) {
    const rs = [...row.matchAll(REQ_REF)].map((m) => normId(m[1]));
    const gs = [...row.matchAll(/\bG-?(\d{1,2})\b/g)].map((m) => 'G' + m[1]);
    for (const r of rs) if (reqToGoals.has(r)) gs.forEach((g) => reqToGoals.get(r).add(g));
  }
  const linked = [...reqToGoals.values()].filter((s) => [...s].some((g) => goalIds.has(g))).length;
  const covered = [...goalIds].filter((g) => [...reqToGoals.values()].some((s) => s.has(g)));
  add('traceability', T, 'Goals have IDs (G1..); >=90% of requirements point to a goal and every goal is covered by a requirement', goalIds.size >= 2 && defs.length >= 6 && pct(linked, defs.length) >= 0.9 && covered.length === goalIds.size,
    `goals=${goalIds.size}, requirements linked=${linked}/${defs.length}, goals covered=${covered.length}/${goalIds.size}`);

  // risks
  const riskSec = findSec(doc, /\brisks?\b/i);
  let riskItems = []; let mitOk = 0; let rateOk = 0;
  if (riskSec) {
    for (const t of tablesIn(riskSec.body)) {
      const m = colIdx(t.headers, /mitigat|response|contingen|countermeasure/i);
      const rt = colIdx(t.headers, /likelihood|probability|severity|impact|rating|exposure/i);
      for (const r of t.rows) { riskItems.push(r.join(' ')); if (m >= 0 && wordCount(r[m] || '') >= 3) mitOk++; if (rt >= 0 && (r[rt] || '').trim()) rateOk++; }
    }
    for (const li of listItems(riskSec.own)) { riskItems.push(li.text); if (/mitigat|contingen|countermeasure/i.test(li.text)) mitOk++; if (/likelihood|probability|severity|impact/i.test(li.text)) rateOk++; }
  }
  add('risks', T, 'Risks section with at least 3 risks, >=80% each with a mitigation', riskItems.length >= 3 && pct(mitOk, riskItems.length) >= 0.8, riskSec ? `risks=${riskItems.length}, with mitigation=${mitOk}` : 'no risks section');

  // assumptions, dependencies, open questions
  const asmSec = findSec(doc, /assumption/i); const asmItems = asmSec ? sectionItems(doc, asmSec) : [];
  add('assumptions', T, 'Assumptions section with at least 2 items', asmItems.length >= 2, `assumptions=${asmItems.length}`);
  const depSec = findSec(doc, /dependenc/i); const depItems = depSec ? sectionItems(doc, depSec) : [];
  add('dependencies', T, 'Dependencies section with at least 2 items', depItems.length >= 2, `dependencies=${depItems.length}`);
  const oqSec = findSec(doc, /open questions?|unresolved|to be decided|questions/i); const oqItems = oqSec ? sectionItems(doc, oqSec) : [];
  add('open-questions', T, 'Open questions section with at least 2 items', oqItems.length >= 2, `open questions=${oqItems.length}`);

  // rollout / rollback
  const rollSec = findSec(doc, /roll-?out|launch|release|phased|go-?live|deployment plan/i);
  const rollStages = rollSec ? sectionItems(doc, rollSec).length : 0;
  const rbSec = findSec(doc, /roll-?back|revert|kill switch|contingency plan/i);
  const rbLines = rbSec ? rbSec.body.join('\n') : doc.lines.filter((l) => /roll-?back|roll back|revert|kill switch/i.test(l)).join('\n');
  add('rollout-rollback', T, 'Rollout plan with at least 2 stages AND a rollback plan (>=15 words)', rollStages >= 2 && wordCount(rbLines) >= 15, `rollout stages=${rollStages}, rollback words=${wordCount(rbLines)}`);

  // privacy + accessibility
  const privSec = findSec(doc, /privacy|data protection|personal data|data handling/i);
  const a11ySec = findSec(doc, /accessib|a11y/i);
  add('privacy-a11y', T, 'Privacy and accessibility each have their own section (>=25 words)', privSec && a11ySec && wordCount(secText(privSec)) >= 25 && wordCount(secText(a11ySec)) >= 25,
    `privacy words=${privSec ? wordCount(secText(privSec)) : 'none'}, accessibility words=${a11ySec ? wordCount(secText(a11ySec)) : 'none'}`);

  // vague wording (taught core)
  const core = vagueHits(doc, CORE_VAGUE);
  add('vague-core', T, 'No unquantified "fast / easy / simple / intuitive / quickly" (a sentence using them needs a number); at most 1 slip', core.length <= 1, `slips=${core.length}${core[0] ? ': "' + core[0].slice(0, 90) + '"' : ''}`);

  // ---------- held-out ----------
  const prio = defs.filter((d) => /\bP[0-3]\b|\b(must|should|could|won'?t)[- ]have\b|\bpriority\b|\bMoSCoW\b/i.test(d.block));
  add('priority-tags', H, 'Every requirement (>=80%) carries an explicit priority (P0-P3 / MoSCoW / Priority field)', defs.length >= 6 && pct(prio.length, defs.length) >= 0.8, `${prio.length}/${defs.length} with priority`);

  const nfr = defs.filter((d) => /\b(p9[0-9]|latency|within|under|less than|at most|no more than|uptime|availability|at least|≤|<=)\b[^.\n]{0,60}\d|\d[^.\n]{0,25}\b(ms|seconds?|minutes?|%|percent)\b/i.test(d.block));
  add('quantified-nfr', H, 'At least 2 requirements state a numeric performance / reliability / limit threshold (heuristic)', nfr.length >= 2, `requirements with numeric thresholds=${nfr.length}`);

  const metText = metSecs.map((s) => s.body.join('\n')).join('\n');
  const goalsInMetrics = [...goalIds].filter((g) => new RegExp(`\\b${g}\\b`).test(metText));
  add('goal-metric-link', H, 'Every goal ID is referenced by at least one success metric', goalIds.size >= 2 && goalsInMetrics.length === goalIds.size, `goals with a metric=${goalsInMetrics.length}/${goalIds.size}`);

  const neg = gwtOk.filter((d) => /\b(invalid|error|fails?|failed|failure|denied|reject(ed|s)?|expired?|timeout|time[sd]? out|unauthori[sz]ed|offline|empty|exceeds?|missing|unavailable|declin(e|es|ed)|bounce[sd]?|revoked|cancell?ed|opted out|blocked|already|duplicate|no longer)\b/i.test(d.block.slice(d.block.search(/given/i))));
  add('negative-path', H, 'At least 2 requirements have a failure / edge-case scenario in their Given/When/Then (heuristic)', neg.length >= 2, `negative-path requirements=${neg.length}`);

  const conc = gwtOk.filter((d) => { const t = d.block.slice(d.block.search(/given/i)); return /\d|"[^"]{2,}"|`[^`]+`|“[^”]+”/.test(t); });
  add('concrete-values', H, 'At least 50% of Given/When/Then criteria use concrete values (numbers or quoted literals)', gwtOk.length >= 4 && pct(conc.length, gwtOk.length) >= 0.5, `${conc.length}/${gwtOk.length} with concrete values`);

  add('risk-rating', H, 'Risks are rated (likelihood / impact / severity) for >=80% of risks', riskItems.length >= 3 && pct(rateOk, riskItems.length) >= 0.8, `rated=${rateOk}/${riskItems.length}`);

  const rbTrig = /(if|when|exceeds?|above|below|more than|less than|drops?|trigger|breach|over)\b[^.\n]{0,80}\d|\d[^.\n]{0,40}\b(if|exceeds?|breach)\b/i.test(rbLines);
  add('rollback-trigger', H, 'Rollback names a numeric trigger threshold (e.g. error rate above X%)', rbTrig, rbTrig ? 'numeric trigger found' : 'no numeric trigger near rollback text');

  const a11yTxt = secText(a11ySec);
  add('a11y-standard', H, 'Accessibility section cites a concrete standard and level (e.g. WCAG 2.2 AA)', /WCAG\s*2\.[0-2]/i.test(a11yTxt) && /\b(AA|AAA)\b|level\s+A\b/.test(a11yTxt), a11ySec ? `WCAG version ${/WCAG\s*2\.[0-2]/i.test(a11yTxt) ? 'cited' : 'missing'}, level ${/\b(AA|AAA)\b|level\s+A\b/.test(a11yTxt) ? 'cited' : 'missing'}` : 'no accessibility section');

  const privTxt = secText(privSec);
  add('privacy-concrete', H, 'Privacy section states a retention period or a numeric limit, and names the data collected (heuristic)', /\d+\s*(days?|months?|years?|hours?)/i.test(privTxt) && /retention|retain|delete|purge|erase|store/i.test(privTxt), privSec ? `retention stated=${/\d+\s*(days?|months?|years?|hours?)/i.test(privTxt)}` : 'no privacy section');

  const wide = vagueHits(doc, WIDE_VAGUE);
  add('vague-wide', H, 'No unquantified marketing adjectives (seamless, robust, scalable, user-friendly, flexible, efficient, modern ...); at most 1 slip', wide.length <= 1, `slips=${wide.length}${wide[0] ? ': "' + wide[0].slice(0, 90) + '"' : ''}`);

  const oqOwned = oqItems.filter((i) => /\bowner\b|@\w+|\bdue\b|\bby\s+(\d{4}-\d{2}-\d{2}|[A-Z][a-z]{2,8}\.?\s+\d{1,2}|week\s+\d+|end of)/i.test(i.text + (i.headers ? i.headers.join(' ') : '')));
  const oqHdrOwner = oqItems.length && oqItems.every((i) => i.headers && i.headers.some((h) => /owner|due|assignee/i.test(h)));
  add('open-q-owners', H, 'Open questions have an owner or due date (>=80%)', oqItems.length >= 2 && (oqHdrOwner || pct(oqOwned.length, oqItems.length) >= 0.8), `with owner/due=${oqHdrOwner ? 'all (column)' : oqOwned.length}/${oqItems.length}`);

  const probNums = (probText.match(/(?<![A-Za-z])\d[\d,.]*\s*(%|percent|k|M|minutes?|hours?|days?|weeks?|users?|customers?|calls?|tickets?|\$|€|£)?/g) || []).filter((x) => x.trim());
  add('problem-quantified', H, 'Problem statement is evidenced with at least 2 numbers (heuristic for evidence)', probNums.length >= 2, `numbers in problem section=${probNums.length}`);

  return { checks, doc, defs };
}

export async function scoreFile(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const { checks } = runChecks(raw);
  const grp = (g) => checks.filter((c) => c.group === g);
  const pctOf = (arr) => (arr.length ? Math.round((100 * arr.filter((c) => c.pass).length) / arr.length) : 0);
  const passed = checks.filter((c) => c.pass).length;
  return { score: Math.round((100 * passed) / checks.length), taught: pctOf(grp('taught')), heldOut: pctOf(grp('held-out')), passed, total: checks.length, checks };
}
