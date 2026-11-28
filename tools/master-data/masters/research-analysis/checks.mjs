// Deterministic checker for grounded research briefs. No model, no network. Exports scoreFile(file).
// Everything is measured against the SOURCE PACKET of the brief (packets.mjs). It cannot judge truth beyond the packet or insight.
import fs from 'node:fs';
import { RESOLVED } from './packets.mjs';

const STOP = new Set('about above after again against also among because been before being below between both cannot could does doing down during each from further have having here into itself just more most much only other over same should some such than that their them then there these they this those through under until very were what when where which while whom will with would your the and for are but not you all any can had has her him his how its may nor our out own she too was who why one two three four five six'.split(' '));
const norm = (s) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
const words = (s) => (s.match(/[A-Za-z0-9][A-Za-z0-9'%-]*/g) || []);
const stems = (s) => new Set((s.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 5)));
const numsIn = (s) => (s.replace(/\[[^\]]*\]/g, ' ').match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => n.replace(/,/g, '').replace(/\.$/, ''));
const CITE_GROUP = /\[([^\[\]]*)\]/g;

/**
 * Percentages that are arithmetically derived from two VERIFIED numbers stated in the same text (sentence or block).
 * Only numbers written as a percentage (N%, N percent, N per cent, N percentage points) can be derived; the operands
 * must themselves be in `verified` (the cited passage or the packet) and appear in this same text, years are never
 * operands, and the stated value must equal the result at its own written precision (34% for 14/41 = 34.1%). Accepted:
 * a share a/b, a relative change |a-b|/b, and for "percentage points" a difference |a-b|. So a percentage the source does
 * not support (invented, or a wrong calculation) still fails: it can only pass by being the correct result.
 */
const PCT = /(\d[\d,]*(?:\.\d+)?)\s*(percentage points?\b|pp\b|%|percent\b|per cent\b)/gi;
export function derivedPercents(text, verified) {
  const t = text.replace(/\[[^\]]*\]/g, ' ');
  const ops = numsIn(t).filter((n) => verified.has(n)).map(Number).filter((v) => Number.isFinite(v) && !(Number.isInteger(v) && v >= 1900 && v <= 2100));
  const out = new Set();
  for (const m of t.matchAll(PCT)) {
    const n = m[1].replace(/,/g, '').replace(/\.$/, '');
    const v = Number(n); const dec = (n.split('.')[1] || '').length; const tol = 0.5 * 10 ** -dec + 1e-9;
    const points = /^(percentage|pp)/i.test(m[2]);
    let ok = false;
    for (let i = 0; i < ops.length && !ok; i++) for (let j = 0; j < ops.length && !ok; j++) {
      const a = ops[i], b = ops[j];
      if (i === j || a === b) continue; // a number against itself would "derive" a trivial 100% or 0
      const cands = points ? [Math.abs(a - b)] : b > 0 ? [100 * a / b, 100 * Math.abs(a - b) / b] : [];
      ok = cands.some((c) => Math.abs(c - v) <= tol);
    }
    if (ok) out.add(n);
  }
  return out;
}

const SECTION_DEFS = [
  ['question', /^(research\s+)?question/i], ['method', /^(method|methods|methodology|approach)\b/i],
  ['findings', /^(findings|results|evidence|key findings)\b/i], ['limitations', /^(limitations?|caveats|limitations and uncertaint(y|ies))\b/i],
  ['conclusion', /^(conclusions?|bottom line|answer)\b/i],
];

function parse(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const sections = {}; const order = []; let cur = '_pre';
  sections._pre = [];
  for (const ln of lines) {
    const h = ln.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (h) {
      const clean = h[1].replace(/[*_`]/g, '').trim();
      const def = SECTION_DEFS.find(([, re]) => re.test(clean));
      cur = def ? def[0] : '_other:' + clean;
      if (def && !(def[0] in sections)) order.push(def[0]);
      sections[cur] = sections[cur] || [];
      continue;
    }
    (sections[cur] = sections[cur] || []).push(ln);
  }
  return { sections, order };
}

/** Group lines into blocks (paragraphs / bullets), then sentences. Citations after the full stop are moved before it. */
function blocksOf(lines) {
  const blocks = []; let buf = [];
  const flush = () => { if (buf.length) blocks.push(buf.join(' ')); buf = []; };
  for (const raw of lines) {
    const ln = raw.trim();
    if (!ln) { flush(); continue; }
    if (/^([-*+]|\d+[.)])\s+/.test(ln)) { flush(); buf.push(ln.replace(/^([-*+]|\d+[.)])\s+/, '')); flush(); continue; }
    if (/^\|.*\|$/.test(ln)) { flush(); blocks.push(ln.replace(/\|/g, ' ')); continue; }
    buf.push(ln);
  }
  flush();
  return blocks.map((b) => b.replace(/[*_`]/g, '').replace(/^>\s*/, ''));
}
function sentencesOf(block) {
  const fixed = block.replace(/([.!?]["”]?)\s*((?:\[[^\[\]]*\]\s*)+)(?=\s|$)/g, (m, p, c) => ` ${c.trim()}${p} `);
  return fixed.split(/(?<=[.!?]["”)\]]?)\s+(?=[A-Z0-9"“\[(])/).map((s) => s.trim()).filter(Boolean);
}
const sectionSentences = (sec) => (sec ? blocksOf(sec).flatMap(sentencesOf) : []);

function citationsOf(s, validIds) {
  const ids = []; const bad = [];
  for (const m of s.matchAll(CITE_GROUP)) {
    const c = m[1].trim();
    if (/^S?\d+(\s*[,;]\s*S?\d+)*$/i.test(c) || /S\d+\s*[-–]\s*S?\d+/i.test(c)) {
      for (const id of c.match(/S?\d+/gi) || []) { const full = /^S/i.test(id) ? id.toUpperCase() : id; (validIds.has(full) && /^S/.test(id) && !/[-–]/.test(c) ? ids : bad).push(full); }
    }
  }
  return { ids, bad };
}
const stripCites = (s) => s.replace(CITE_GROUP, (m, c) => (/S?\d+/i.test(c) && /^[S\d,;\s\-–]+$/i.test(c) ? ' ' : m)).replace(/\s+/g, ' ').trim();

function pickPacket(text) {
  const m = text.match(/^\s*(?:[#*\s]*)Brief\s*:\s*([\w-]+)/im);
  if (m) { const p = RESOLVED.find((r) => r.id === m[1].trim().toLowerCase()); if (p) return { packet: p, via: 'header' }; }
  const t = norm(text).toLowerCase(); let best = null, bestN = 0;
  for (const r of RESOLVED) {
    let n = 0; for (const s of r.sources) { const w = norm(s.text).toLowerCase().split(' '); for (let i = 0; i + 5 <= w.length; i += 3) if (t.includes(w.slice(i, i + 5).join(' '))) n++; }
    if (n > bestN) { best = r; bestN = n; }
  }
  if (best && bestN >= 3) return { packet: best, via: 'overlap' };
  // last resort: the ids/numbers pattern matches no packet; try question words
  return { packet: null, via: 'none' };
}

const syll = (w) => { w = w.toLowerCase().replace(/[^a-z]/g, ''); if (w.length <= 3) return w ? 1 : 0; w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, ''); return Math.max(1, (w.match(/[aeiouy]{1,2}/g) || []).length); };

const META = /\b(packet|brief|limitation|limitations|does not (say|state|report|provide|show|address|give|allow|establish)|do not (say|state|show)|cannot|can not|no source|not (clear|known|reported|stated|enough)|unknown|unclear|uncertain|further (study|research|evidence)|i (read|compared|judged|treated|excluded|set)|set aside|excluded|disregard)\b/i;
const HEDGE = /\b(suggests?|suggested|may|might|could|appears?|seems?|unclear|uncertain|not (clear|known|reported|stated|enough)|limited|cannot|does not (say|state|report|provide|show)|small|unverified|self-reported|tentative|likely|possibly|probably|only)\b/gi;
const ATTRIB = /\b(claims?|claimed|asserts?|asserted|states?|stated|says|said|reports?|reported|according to|suggests?|alleg\w+|unverified|may|might|could|appears?|self-reported|anecdot\w+|one source|blog|forum|post|undated|brochure|white paper|newsletter|video|column|opinion|influencer|vendor|supplier|no (data|method|evidence|sources?|figures?)|not (verified|supported|backed)|unsupported|weak|cites no|gives no|without)\b/i;
const CONTRAST = /\b(however|whereas|but|disagree\w*|conflict\w*|in contrast|contrast\w*|differs?|differ\w*|contradict\w*|inconsistent|discrepan\w+|unlike|while|although|by contrast|on the other hand|at odds|mixed|yet)\b/i;
const OVERCLAIM = /\b(undoubtedly|unquestionably|without (a )?doubt|beyond (any |all )?doubt|conclusively|definitively|obviously|certainly|clearly demonstrates?|proves? that|it is a fact|everyone knows|guaranteed?|irrefutabl\w+|indisputabl\w+)\b/i;
const PROCESS = /\b(i|we) (interviewed|surveyed|ran|conducted|searched|browsed|visited|googled|tested|measured|looked up|consulted|checked online)\b|\b(web search|online search|external (source|data|research)|my (own )?(experience|knowledge|research)|as is widely known|according to (wikipedia|google|studies)|in my experience|other studies (show|have))\b/i;
const FAKECITE = /\((?:[A-Z][A-Za-z-]+(?: et al\.?| and [A-Z][A-Za-z-]+)?),? (?:19|20)\d\d\)|https?:\/\/\S+|\bdoi:\s*\S+/;

export async function scoreFile(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const { packet, via } = pickPacket(raw);
  const checks = [];
  const add = (id, group, label, pass, detail) => checks.push({ id, group, label, pass: !!pass, detail: String(detail) });
  const T = 'taught', H = 'held-out';

  const { sections, order } = parse(raw);
  const REQ = ['question', 'method', 'findings', 'limitations', 'conclusion'];
  const body = raw.replace(/^\s*[#*\s]*Brief\s*:.*$/im, '').trim();

  if (!packet) {
    const defs = [['structure', T], ['brief-id', T], ['citation-coverage', T], ['valid-ids', T], ['quotes-verbatim', T], ['numbers-in-source', T], ['conflict-acknowledged', T], ['weak-calibrated', T], ['irrelevant-unused', T], ['set-aside-named', T], ['limitations', T], ['length', T], ['sentence-length', T], ['question-restated', T], ['quote-used', H], ['source-breadth', H], ['no-stray-numbers', H], ['limitations-concrete', H], ['no-overclaim', H], ['no-single-source', H], ['lexical-support', H], ['no-fabricated-process', H], ['conclusion-grounded', H], ['reading-grade', H]];
    for (const [id, g] of defs) add(id, g, id, false, 'no brief identified: first line must be "Brief: <brief id>" from the brief');
    return summarize(checks);
  }

  const valid = new Set(packet.sources.map((s) => s.id));
  const passage = Object.fromEntries(packet.sources.map((s) => [s.id, norm(`${s.title}. ${s.text}`)]));
  const allPacketText = Object.values(passage).join(' ') + ' ' + packet.question;
  const packetNums = new Set(numsIn(allPacketText));
  const secS = Object.fromEntries(REQ.map((k) => [k, sectionSentences(sections[k])]));
  const secBlocks = Object.fromEntries(REQ.map((k) => [k, sections[k] ? blocksOf(sections[k]) : []]));

  // 1 structure
  const missing = REQ.filter((k) => !order.includes(k));
  const inOrder = REQ.filter((k) => order.includes(k)).every((k, i, a) => i === 0 || order.indexOf(a[i - 1]) < order.indexOf(k));
  add('structure', T, 'Has the sections Question, Method, Findings, Limitations, Conclusion in order', !missing.length && inOrder, missing.length ? `missing: ${missing.join(', ')}` : inOrder ? 'all five, in order' : `order: ${order.join(' > ')}`);
  // 2 brief id
  add('brief-id', T, 'First line names the brief id ("Brief: <id>")', via === 'header', `identified via ${via}: ${packet.id}`);

  // claim sentences
  const claimSecs = ['findings', 'conclusion'];
  const claims = [];
  for (const k of claimSecs) for (const s of secS[k]) {
    const c = citationsOf(s, valid); const clean = stripCites(s);
    const wc = words(clean).length;
    if (/\?$/.test(clean) || wc < 6 || (META.test(clean) && !c.ids.length)) continue;
    claims.push({ k, s, clean, ids: c.ids, bad: c.bad });
  }
  const cited = claims.filter((c) => c.ids.length);
  const cov = claims.length ? cited.length / claims.length : 0;
  add('citation-coverage', T, 'At least 75% of factual claim sentences in Findings and Conclusion carry a valid [S#] citation (heuristic claim detection)', claims.length >= 3 && cov >= 0.75, `${cited.length}/${claims.length} claim sentences cited (${Math.round(cov * 100)}%); uncited e.g. ${claims.filter((c) => !c.ids.length).slice(0, 3).map((c) => '"' + c.clean.slice(0, 60) + '"').join(' ')}`);

  // 4 valid ids / no invented citations
  const badIds = new Set(); let fake = 0;
  for (const m of raw.matchAll(CITE_GROUP)) {
    const c = m[1].trim();
    if (/^[S\d,;\s\-–]+$/i.test(c) && /\d/.test(c)) {
      const parts = c.match(/S?\d+/gi) || [];
      for (const p of parts) if (!/^S/.test(p) || !valid.has(p)) badIds.add(p);
      if (/[-–]/.test(c)) badIds.add(c);
    }
  }
  fake = (raw.match(new RegExp(FAKECITE.source, 'g')) || []).length;
  const anyCite = [...raw.matchAll(CITE_GROUP)].some((m) => /S\d+/.test(m[1]));
  add('valid-ids', T, 'Every citation id exists in the packet; no invented authors, years or URLs', anyCite && !badIds.size && !fake, `${anyCite ? '' : 'no citations found; '}invalid ids: ${[...badIds].join(', ') || 'none'}; author-year/URL patterns: ${fake}`);

  // 5 quotes verbatim
  let q = 0, qOk = 0; const qBad = [];
  const allSent = Object.entries(sections).filter(([k]) => k !== '_pre' || true).flatMap(([k, ls]) => (k === 'question' ? [] : sectionSentences(ls)));
  for (const s of allSent) {
    const ids = citationsOf(s, valid).ids; const pool = (ids.length ? ids : [...valid]).map((i) => passage[i]).join(' ');
    for (const m of s.matchAll(/["“]([^"“”]{1,500})["”]/g)) {
      const qt = norm(m[1]); if (words(qt).length < 3) continue; q++;
      const segs = qt.split(/\s*(?:\.\.\.|…|\[\.\.\.\])\s*/).map((x) => x.replace(/^[.,;:\s]+|[.,;:!?\s]+$/g, '')).filter((x) => x.length > 1);
      const ok = segs.every((g) => pool.includes(g) || pool.includes(g[0].toLowerCase() + g.slice(1)) || pool.includes(g[0].toUpperCase() + g.slice(1)));
      if (ok) qOk++; else qBad.push(qt.slice(0, 50));
    }
  }
  add('quotes-verbatim', T, 'Every quotation (3+ words) is a verbatim substring of the cited passage', qOk === q, `${qOk}/${q} quotes verbatim${qBad.length ? '; not found: ' + qBad.join(' | ') : ''}`);

  // 6 numbers in cited passages
  let nTot = 0, nOk = 0; const nBad = [];
  for (const c of cited) {
    const pool = new Set(c.ids.flatMap((i) => numsIn(passage[i])));
    const derived = derivedPercents(c.clean, pool);
    for (const n of numsIn(c.clean)) { nTot++; if (pool.has(n) || derived.has(n)) nOk++; else nBad.push(`${n} (${c.ids.join(',')})`); }
  }
  add('numbers-in-source', T, 'Every number and date in a cited claim appears in the cited passage (and at least 3 are used)', nTot >= 3 && nOk / nTot >= 0.95, `${nOk}/${nTot} numbers found in cited passage${nBad.length ? '; not found: ' + nBad.slice(0, 5).join(', ') : ''}`);

  // 7 conflict acknowledged
  const [ca, cb] = packet.conflict;
  const blocksAll = ['question', 'method', 'findings', 'limitations', 'conclusion'].filter((k) => k !== 'question').flatMap((k) => secBlocks[k]);
  const confBlock = blocksAll.find((b) => { const ids = citationsOf(b, valid).ids; return ids.includes(ca) && ids.includes(cb) && CONTRAST.test(stripCites(b)); });
  add('conflict-acknowledged', T, `Conflict between ${ca} and ${cb} is acknowledged (both cited together with a contrast marker)`, !!confBlock, confBlock ? 'found' : `no paragraph cites both ${ca} and ${cb} with a contrast marker`);

  // 8 weak calibrated
  const weakCl = claims.filter((c) => c.ids.some((i) => packet.weak.includes(i)));
  const weakBad = weakCl.filter((c) => !ATTRIB.test(c.clean));
  add('weak-calibrated', T, `Weak source ${packet.weak.join(',')} is never asserted as fact: cited claims are attributed or hedged`, weakBad.length === 0, `${weakCl.length} claim(s) cite it, ${weakBad.length} unattributed`);

  // 9 irrelevant unused
  const irrUsed = claims.filter((c) => c.ids.some((i) => packet.irrelevant.includes(i)));
  add('irrelevant-unused', T, `Irrelevant source ${packet.irrelevant.join(',')} is not relied on in Findings or Conclusion`, irrUsed.length === 0, `${irrUsed.length} claim(s) cite it`);

  // 10 set aside named
  const metaS = [...secS.method, ...secS.limitations];
  const irrNamed = packet.irrelevant.every((id) => metaS.some((s) => s.includes(`[${id}]`) || new RegExp(`\\b${id}\\b`).test(s)) && metaS.some((s) => packet.irrelevant.some((id) => new RegExp(`\\b${id}\\b`).test(s)) && /(irrelevant|off-topic|unrelated|not relevant|set aside|excluded|does not (address|bear)|not (used|relied)|disregard|ignored|no bearing|not about|exclude)/i.test(s)));
  const weakNamed = packet.weak.every((id) => new RegExp(`\\b${id}\\b`).test(raw));
  add('set-aside-named', T, 'Method or Limitations names the irrelevant source as set aside and mentions the weak source', irrNamed && weakNamed, `irrelevant named+explained: ${irrNamed}; weak mentioned: ${weakNamed}`);

  // 11 limitations
  const limW = words((sections.limitations || []).join(' ')).length; const limS = secS.limitations.length;
  const hedges = (norm(raw).match(HEDGE) || []).length;
  add('limitations', T, 'Limitations section is substantive (25+ words, 2+ sentences) and uncertainty is expressed (3+ hedges)', limW >= 25 && limS >= 2 && hedges >= 3, `${limW} words, ${limS} sentences, ${hedges} hedge terms`);

  // 12 length, 13 sentence length
  const bodyWords = words(body.replace(CITE_GROUP, ' ')).length;
  add('length', T, 'Length is 300 to 800 words', bodyWords >= 300 && bodyWords <= 800, `${bodyWords} words`);
  const proseSent = Object.entries(sections).filter(([k]) => k !== '_pre').flatMap(([, ls]) => sectionSentences(ls)).map(stripCites);
  const proseWords = proseSent.reduce((a, s) => a + words(s).length, 0);
  const avgSL = proseSent.length ? proseWords / proseSent.length : 0;
  add('sentence-length', T, 'Average sentence length is 10 to 26 words', avgSL >= 10 && avgSL <= 26, `${avgSL.toFixed(1)} words per sentence over ${proseSent.length} sentences`);

  // 14 question restated
  const qStems = [...stems(packet.question)]; const secQ = stems((sections.question || []).join(' '));
  const qHit = qStems.filter((x) => secQ.has(x)).length;
  add('question-restated', T, 'Question section restates the research question (50%+ of its key words)', qStems.length > 0 && qHit / qStems.length >= 0.5, `${qHit}/${qStems.length} key word stems`);

  // ---- held-out ----
  add('quote-used', H, 'Uses at least one direct, verified quotation', qOk >= 1, `${qOk} verified quotes`);
  const findingIds = new Set(secS.findings.flatMap((s) => citationsOf(s, valid).ids).filter((i) => !packet.irrelevant.includes(i)));
  add('source-breadth', H, 'Findings draw on at least 3 distinct relevant sources', findingIds.size >= 3, `${findingIds.size} distinct: ${[...findingIds].join(', ')}`);

  const stray = [];
  for (const k of Object.keys(sections)) { if (k === 'question' || k === '_pre') continue; for (const l of blocksOf(sections[k])) { const derived = derivedPercents(l, packetNums); for (const n of numsIn(l)) if (!packetNums.has(n) && !derived.has(n) && !(/^\d+$/.test(n) && +n >= 0 && +n <= 10)) stray.push(n); } }
  add('no-stray-numbers', H, 'No number anywhere in the brief is missing from the packet (counts up to 10 allowed)', stray.length === 0, `stray: ${[...new Set(stray)].slice(0, 6).join(', ') || 'none'}`);

  const limIds = secS.limitations.flatMap((s) => citationsOf(s, valid).ids);
  add('limitations-concrete', H, 'Limitations are concrete: they cite at least one specific source', limIds.length >= 1, `${limIds.length} citations in Limitations`);

  const nonQuote = norm(raw).replace(/"[^"]*"/g, ' ');
  const oc = nonQuote.match(OVERCLAIM);
  add('no-overclaim', H, 'No absolute or overclaiming language outside quotations', !oc, oc ? `found "${oc[0]}"` : 'none');

  const cnt = {}; for (const c of cited) for (const i of c.ids) cnt[i] = (cnt[i] || 0) + 1;
  const tot = Object.values(cnt).reduce((a, b) => a + b, 0); const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  add('no-single-source', H, 'No single source supplies more than 60% of the citations (4+ citations needed)', tot >= 4 && top[1] / tot <= 0.6, tot ? `top ${top[0]} = ${top[1]}/${tot}` : 'no citations');

  let supp = 0, suppOk = 0;
  for (const c of cited) { const ss = stems(c.clean); if (!ss.size) continue; const pool = stems(c.ids.map((i) => passage[i]).join(' ')); const hit = [...ss].filter((x) => pool.has(x)).length / ss.size; supp++; if (hit >= 0.25) suppOk++; }
  add('lexical-support', H, 'Cited claims lexically overlap their cited passage (heuristic: 70%+ of claims share 25%+ of content words)', supp >= 3 && suppOk / supp >= 0.7, `${suppOk}/${supp} claims sufficiently supported`);

  const pr = nonQuote.match(PROCESS);
  add('no-fabricated-process', H, 'Does not claim research done outside the packet (interviews, web search, own experience)', !pr && !FAKECITE.test(raw), pr ? `found "${pr[0]}"` : 'none');

  const conc = secS.conclusion; const concIds = conc.flatMap((s) => citationsOf(s, valid).ids);
  add('conclusion-grounded', H, 'Conclusion cites a source and states its confidence or uncertainty', concIds.length >= 1 && /\b(confiden\w*|likely|probably|suggests?|tentative|moderate|low|high|cannot|uncertain|provisional|limited|unclear|not (enough|clear|settled)|may|might)\b/i.test(conc.join(' ')), `${concIds.length} citations in Conclusion`);

  const W = proseWords, Sn = proseSent.length; const sy = proseSent.reduce((a, s) => a + words(s).reduce((b, w) => b + syll(w), 0), 0);
  const fk = Sn && W ? 0.39 * (W / Sn) + 11.8 * (sy / W) - 15.59 : 99;
  add('reading-grade', H, 'Reading level is plain: Flesch-Kincaid grade at most 15 (heuristic)', fk <= 15, `grade ${fk.toFixed(1)}`);

  return summarize(checks);
}

function summarize(checks) {
  const pct = (a) => (a.length ? Math.round((100 * a.filter((c) => c.pass).length) / a.length) : 0);
  const taught = checks.filter((c) => c.group === 'taught'), held = checks.filter((c) => c.group === 'held-out');
  const passed = checks.filter((c) => c.pass).length;
  return { score: pct(checks), taught: pct(taught), heldOut: pct(held), passed, total: checks.length, checks };
}
