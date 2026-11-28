/**
 * Marketing & SEO master: deterministic checks for ONE landing page (HTML). No model, no network.
 * Page facts are measured in headless Chrome (playwright-core); every rule is computed here from those facts.
 * 14 "taught" checks (named in the playbook) and 9 "held-out" checks (not spelled out in the playbook).
 * Labels say "(heuristic)" where a rule is an approximation. See README.md for what none of this can measure.
 *
 * The primary keyword and the facts in the brief are needed by several checks. scoreFile(file, opts) accepts
 * opts.brief (a brief id) or opts.keyword; otherwise the brief is identified from the page itself: the brief
 * keyword that occurs most in title + h1 + text (see identifyBrief). If no brief keyword occurs at all, the
 * keyword checks fail, which is the truthful outcome: the page does not use the requested primary keyword.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// shared hardened launch: CHROME_PATH, no-network flags, page.evaluate in an isolated world, harness health
import { launch, routeSubmissionOnly, assertHarnessOk, CHROME as BENCH_CHROME } from '../../bench/checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CHROME = BENCH_CHROME;
export const config = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));

// ---------- page extraction (runs in the checker's isolated world of the page; must be self-contained) ----------
const extract = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();
  const meta = (sel) => { const m = document.querySelector(sel); return m ? (m.getAttribute('content') || '') : null; };
  const out = {};
  out.title = document.title || '';
  out.titleCount = document.querySelectorAll('head title').length;
  out.lang = document.documentElement.getAttribute('lang');
  out.charset = !!document.querySelector('meta[charset], meta[http-equiv="Content-Type" i]');
  out.viewport = meta('meta[name="viewport"]');
  out.metaDesc = meta('meta[name="description"]');
  out.robots = meta('meta[name="robots"]');
  out.canonicals = [...document.querySelectorAll('link[rel~="canonical"]')].map((l) => l.getAttribute('href') || '');
  out.og = {};
  for (const m of document.querySelectorAll('meta[property^="og:"]')) out.og[m.getAttribute('property')] = m.getAttribute('content') || '';
  out.ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent);
  out.h1 = [...document.querySelectorAll('h1')].map(txt);
  out.headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => ({ level: Number(h.tagName[1]), text: txt(h) }));
  out.mains = document.querySelectorAll('main').length;
  out.images = [...document.querySelectorAll('img')].map((i) => ({ alt: i.hasAttribute('alt') ? i.getAttribute('alt') : null, src: i.getAttribute('src') || '', role: i.getAttribute('role') }));
  out.svgs = [...document.querySelectorAll('svg')].map((s) => ({ role: s.getAttribute('role'), hidden: s.getAttribute('aria-hidden') === 'true' || !!s.closest('[aria-hidden="true"]'), label: s.getAttribute('aria-label') || s.getAttribute('aria-labelledby') || (s.querySelector('title') ? txt(s.querySelector('title')) : '') }));
  out.links = [...document.querySelectorAll('a')].map((a) => ({ href: a.getAttribute('href'), text: txt(a), label: a.getAttribute('aria-label') || '', onclick: a.hasAttribute('onclick'), hasImg: !!a.querySelector('img[alt]:not([alt=""])') }));
  out.bodyText = document.body.innerText || '';
  // paragraph-like text (not nav) for readability
  out.prose = [...document.querySelectorAll('p, li, blockquote, figcaption, dd')].filter((e) => !e.closest('nav') && vis(e)).map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  // claim contexts
  const claimEls = [...document.body.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,figcaption,dd,dt,summary,div,span,a,button,small,strong,em,b,cite')];
  const seen = new Set();
  out.claims = [];
  for (const el of claimEls) {
    if (!vis(el) || el.closest('script,style,noscript')) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    if (own.length < 3) continue;
    let ctx = el;
    while (ctx.parentElement && ctx.parentElement !== document.body && txt(ctx.parentElement).length <= 320) ctx = ctx.parentElement;
    const proofEl = !!(ctx.querySelector('cite, sup, figure, blockquote, a[href]:not([href="#"])') || ctx.closest('blockquote, figure'));
    const key = own + '|' + txt(ctx).slice(0, 60);
    if (seen.has(key)) continue; seen.add(key);
    out.claims.push({ own, ctx: txt(ctx), proofEl });
  }
  // above-the-fold CTA candidates at the current viewport
  const vh = window.innerHeight;
  const colorAlpha = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  out.cta = [...document.querySelectorAll('a[href], button, [role="button"], input[type="submit"], input[type="button"]')].filter((e) => vis(e) && !e.closest('nav')).map((e) => {
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    const label = (e.tagName === 'INPUT' ? e.value : txt(e)) || e.getAttribute('aria-label') || '';
    const cls = (e.className && e.className.baseVal === undefined ? e.className : '') || '';
    const styled = ['BUTTON', 'INPUT'].includes(e.tagName) || e.getAttribute('role') === 'button' || /btn|button|cta/i.test(cls) || (colorAlpha(cs.backgroundColor) > 0 && parseFloat(cs.paddingLeft) >= 10);
    return { label, top: r.top, bottom: r.bottom, styled, filled: colorAlpha(cs.backgroundColor) > 0.5, href: e.getAttribute('href'), tag: e.tagName };
  }).filter((c) => c.top < vh && c.bottom > 0);
  out.fold = vh;
  // mobile-ish measurements
  out.scrollW = document.documentElement.scrollWidth; out.innerW = window.innerWidth;
  let big = 0, total = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) { const n = walker.currentNode; const t = n.textContent.trim(); if (!t || !n.parentElement || !vis(n.parentElement) || n.parentElement.closest('script,style,noscript')) continue; const fs = parseFloat(getComputedStyle(n.parentElement).fontSize); total += t.length; if (fs >= 12) big += t.length; }
  out.legible = total ? big / total : 1;
  out.taps = [...document.querySelectorAll('a[href], button, input, select, textarea, [role="button"]')].filter((e) => vis(e) && getComputedStyle(e).display !== 'inline' && e.type !== 'hidden').map((e) => { const r = e.getBoundingClientRect(); return { label: (txt(e) || e.getAttribute('aria-label') || e.tagName).slice(0, 30), w: r.width, h: r.height }; });
  return out;
};

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const countPhrase = (hay, phrase) => { if (!phrase) return 0; const h = ` ${norm(hay)} `; const p = ` ${norm(phrase)} `; let n = 0, i = 0; while ((i = h.indexOf(p, i)) !== -1) { n++; i += p.length - 1; } return n; };
const words = (s) => (String(s).match(/[A-Za-z0-9'\u2019-]+/g) || []);
const syll = (w) => { w = w.toLowerCase().replace(/[^a-z]/g, ''); if (!w) return 0; if (w.length <= 3) return 1; w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, ''); const m = w.match(/[aeiouy]{1,2}/g); return Math.max(1, m ? m.length : 1); };
export function flesch(sentencesText) {
  const sents = sentencesText.flatMap((p) => p.split(/(?<=[.!?])\s+/)).map((s) => s.trim()).filter((s) => words(s).length >= 2);
  const ws = sents.flatMap(words);
  if (!sents.length || !ws.length) return { ease: 0, grade: 0, words: 0, sentences: 0 };
  const sy = ws.reduce((a, w) => a + syll(w), 0);
  const wps = ws.length / sents.length, spw = sy / ws.length;
  return { ease: 206.835 - 1.015 * wps - 84.6 * spw, grade: 0.39 * wps + 11.8 * spw - 15.59, words: ws.length, sentences: sents.length, wps };
}

export function identifyBrief(d, opts = {}) {
  const briefs = config.briefs;
  if (opts.brief) return briefs.find((b) => b.id === opts.brief) || null;
  if (opts.keyword) return { id: 'custom', keyword: opts.keyword, facts: [], text: '', domain: '', cta: '' };
  if (process.env.MARKETING_BRIEF) { const b = briefs.find((x) => x.id === process.env.MARKETING_BRIEF); if (b) return b; }
  let best = null, bestScore = 0;
  for (const b of briefs) {
    const s = 6 * countPhrase(d.title, b.keyword) + 6 * countPhrase(d.h1.join(' '), b.keyword) + countPhrase(d.bodyText, b.keyword);
    if (s > bestScore) { bestScore = s; best = b; }
  }
  return best;
}

const SUPER = /\b(best|#\s?1|no\.\s?1|number (one|1)|world[- ]class|leading|revolutionary|unbeatable|unmatched|unrivall?ed|cutting[- ]edge|game[- ]chang(?:ing|er)|industry[- ]leading|ultimate|flawless|guaranteed (?:results|success)|the (?:fastest|easiest|cheapest|safest|most [a-z]+)|risk[- ]free|100% (?:secure|safe|accurate|guaranteed)|trusted by thousands)\b/i;
const SUPER_OK = /best[- ]practices?|best[- ]suited|best[- ]fit/i;
const NUMCLAIM = /\d+(?:\.\d+)?\s?%|\b\d+(?:\.\d+)?\s?(?:x|\u00d7)\b|\b\d+\s?(?:hours?|minutes?|days?|weeks?|months?)\s+(?:faster|sooner|saved|less|earlier)\b|\bfaster\b[^.]*\d|\b(?:over|more than|trusted by|used by|serves?|helped|completed|reported)\s+(?:a\s+)?[\d,]{2,}|\bsaves?\s+(?:up to\s+)?[$\u00a3\u20ac]?\d|\brated\s+\d/i;
const CUE = /(according to|source\b|sources?:|study|survey|report|benchmark|audit|measured|as of|based on|data from|\bdata\b|analysis|records|logs?\b|\bn ?= ?\d|\b20[12]\d\b|case study|review(?:s)? on|capterra|g2\b|trustpilot|published|methodology|dataset|speed test|customer list|client list|directory)/i;
const GENERIC_LINK = /^(click here|here|read more|learn more|more|link|this|go|details|continue)$/i;
const VERBS = /^(start|get|try|book|build|create|download|see|view|join|request|claim|buy|order|sign|schedule|talk|contact|begin|explore|compare|browse|shop|install|launch|open|find|check|learn|reserve|subscribe|add|make|use|take|choose|pick|plan|calculate|ask|chat|call|speak|grab|watch|apply)\b/i;
const PLACEHOLDER = /lorem ipsum|dolor sit amet|\[(?:insert|your|company|name|todo|tbd|add|placeholder)[^\]]*\]|\bTODO\b|\bTBD\b|\bFIXME\b|your (?:text|company|product|name|tagline) here|\{\{|\}\}|placeholder text|\bx{3,}\b|coming soon|example text|sample text/i;

function numbersIn(s) {
  return [...String(s).matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, '').replace(/\.$/, ''));
}

export async function scoreFile(file, opts = {}) {
  const t0 = Date.now();
  const raw = fs.readFileSync(file, 'utf8');
  const browser = await launch();
  let d, m;
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const url = pathToFileURL(path.resolve(file)).href;
    await routeSubmissionOnly(ctx, url); // the submission only; other local files are aborted too
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(url, { waitUntil: 'load' });
    d = await page.evaluate(extract);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.waitForTimeout(100);
    m = await page.evaluate(extract);
    assertHarnessOk(browser);
  } finally { await browser.close(); }

  const brief = identifyBrief(d, opts);
  const kw = brief ? brief.keyword : null;
  const checks = [];
  const add = (id, group, label, pass, detail) => checks.push({ id, group, label, pass: !!pass, detail: String(detail) });
  const T = 'taught', H = 'held-out';
  const noKw = 'no brief keyword found on the page (the primary keyword is missing)';

  // ----- taught -----
  const tl = d.title.trim().length;
  add('title-length', T, 'Exactly one title tag, 30 to 60 characters', d.titleCount === 1 && tl >= 30 && tl <= 60, `${d.titleCount} title tag(s), ${tl} chars: "${d.title}"`);
  const ti = kw ? norm(d.title).indexOf(norm(kw)) : -1;
  add('title-keyword', T, 'Title contains the primary keyword near the front (starts within the first 20 characters)', ti >= 0 && ti <= 20, kw ? (ti < 0 ? `"${kw}" not in title "${d.title}"` : `keyword starts at char ${ti}`) : noKw);
  const dl = (d.metaDesc || '').trim().length;
  add('meta-length', T, 'Meta description present, 70 to 160 characters', d.metaDesc !== null && dl >= 70 && dl <= 160, d.metaDesc === null ? 'no meta description' : `${dl} chars`);
  const dc = kw ? countPhrase(d.metaDesc || '', kw) : 0;
  add('meta-keyword', T, 'Meta description contains the primary keyword once or twice', dc >= 1 && dc <= 2, kw ? `${dc} occurrence(s) of "${kw}"` : noKw);
  const h1k = kw ? countPhrase(d.h1[0] || '', kw) : 0;
  add('h1-keyword', T, 'Exactly one h1 and it contains the primary keyword', d.h1.length === 1 && h1k >= 1, `${d.h1.length} h1; h1 text: "${(d.h1[0] || '').slice(0, 90)}"${kw ? '' : ' / ' + noKw}`);
  let hierarchyOk = d.headings.length > 0 && d.headings[0].level === 1, jump = '';
  for (let i = 1; i < d.headings.length; i++) if (d.headings[i].level > d.headings[i - 1].level + 1) { hierarchyOk = false; jump = `h${d.headings[i - 1].level} then h${d.headings[i].level} ("${d.headings[i].text.slice(0, 30)}")`; break; }
  const h2n = d.headings.filter((h) => h.level === 2).length;
  add('heading-hierarchy', T, 'Heading hierarchy: starts at h1, no skipped levels, at least 3 h2 sections', hierarchyOk && h2n >= 3, `${d.headings.map((h) => 'h' + h.level).join(' ')}${jump ? '; skip: ' + jump : ''}; h2 count ${h2n}`);
  const bw = words(d.bodyText);
  const first = bw.slice(0, 120).join(' '), lastText = bw.slice(Math.floor(bw.length * 0.75)).join(' ');
  const kEarly = kw ? countPhrase(first, kw) : 0, kSub = kw ? d.headings.filter((h) => h.level >= 2 && countPhrase(h.text, kw)).length : 0, kLate = kw ? countPhrase(lastText, kw) : 0;
  add('keyword-placement', T, 'Primary keyword appears in the first 120 words, in at least one subheading and in the closing quarter', kEarly >= 1 && kSub >= 1 && kLate >= 1, kw ? `first-120-words ${kEarly}, subheadings ${kSub}, last-quarter ${kLate}` : noKw);
  const cands = d.cta.filter((c) => c.styled && c.label.trim());
  const labels = [...new Set(cands.map((c) => norm(c.label)))];
  const filledLabels = [...new Set(cands.filter((c) => c.filled).map((c) => norm(c.label)))];
  const ctaWordsOk = cands.some((c) => { const n = words(c.label).length; return n >= 1 && n <= 6 && (VERBS.test(c.label.trim()) || (brief && brief.cta && norm(c.label).includes(norm(brief.cta)))); });
  add('cta-above-fold', T, 'One clear primary call to action above the fold (heuristic): a verb-led button/link, at most one filled style, at most two distinct labels', cands.length > 0 && ctaWordsOk && labels.length <= 2 && filledLabels.length <= 1, `above-fold button-styled: ${cands.map((c) => `"${c.label.trim().slice(0, 30)}"${c.filled ? '(filled)' : ''}`).join(', ') || 'none'}`);
  const badAlt = d.images.filter((i) => i.alt === null || (i.alt !== '' && (/\.(png|jpe?g|gif|svg|webp)$/i.test(i.alt) || /^(image|img|photo|picture|graphic)\s*\d*$/i.test(i.alt.trim()))));
  const badSvg = d.svgs.filter((s) => s.role === 'img' && !s.label && !s.hidden);
  add('img-alt', T, 'Every image has meaningful alt text (and role=img SVGs are labelled)', badAlt.length === 0 && badSvg.length === 0, `${d.images.length} img, ${badAlt.length} missing/poor alt; ${d.svgs.length} svg, ${badSvg.length} unlabelled role=img`);
  // JSON-LD
  let ldOk = d.ld.length > 0, ldDetail = `${d.ld.length} JSON-LD block(s)`;
  const types = [];
  for (const block of d.ld) {
    try {
      const j = JSON.parse(block); const nodes = Array.isArray(j) ? j : (j['@graph'] ? j['@graph'] : [j]);
      const ctxOk = JSON.stringify(Array.isArray(j) ? j.map((x) => x['@context']) : j['@context']).includes('schema.org');
      if (!ctxOk) { ldOk = false; ldDetail += '; missing schema.org @context'; }
      for (const n of nodes) { if (!n['@type']) { ldOk = false; ldDetail += '; node without @type'; } else types.push([].concat(n['@type']).join('/')); if (n.name && !norm(d.bodyText + ' ' + d.title).includes(norm(n.name))) { ldOk = false; ldDetail += `; name "${n.name}" not visible on page`; } }
    } catch (e) { ldOk = false; ldDetail += `; invalid JSON (${e.message.slice(0, 50)})`; }
  }
  add('jsonld-valid', T, 'JSON-LD structured data parses, has schema.org @context and @type, and its name is visible on the page', ldOk, `${ldDetail}${types.length ? '; types: ' + types.join(', ') : ''}`);
  const dom = brief && brief.domain ? brief.domain.replace(/\/$/, '') : '';
  const canonOk = d.canonicals.length === 1 && /^https?:\/\/[^\s]+$/.test(d.canonicals[0]) && (!dom || d.canonicals[0].startsWith(dom));
  add('canonical', T, 'Exactly one canonical link, absolute URL on the brief\'s domain', canonOk, `canonicals: ${JSON.stringify(d.canonicals)}${dom ? ' expected prefix ' + dom : ''}`);
  const rawNoAttr = raw.replace(/placeholder\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
  const ph = rawNoAttr.match(PLACEHOLDER);
  const deadLinks = d.links.filter((l) => l.href === null || l.href.trim() === '' || l.href.trim() === '#' || /^javascript:/i.test(l.href)).length;
  add('no-placeholder', T, 'No placeholder text, TODOs or dead links (href empty, "#" or javascript:)', !ph && deadLinks === 0, `${ph ? 'placeholder: "' + ph[0] + '"' : 'no placeholder text'}; dead links ${deadLinks}`);
  const headOk = !!d.lang && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(d.lang) && !!d.viewport && /width\s*=\s*device-width/.test(d.viewport) && d.charset;
  add('head-basics', T, 'html lang, meta viewport (width=device-width) and charset present', headOk, `lang=${d.lang} viewport=${d.viewport} charset=${d.charset}`);
  const wc = bw.length;
  add('content-depth', T, 'Visible copy is 300 to 1200 words', wc >= 300 && wc <= 1200, `${wc} words`);

  // ----- held-out -----
  const occ = kw ? countPhrase(d.bodyText, kw) : 0;
  const rate = wc ? (occ / wc) * 100 : 0;
  add('keyword-density', H, 'Keyword used but not stuffed: 3 or more times and at most 1.6 per 100 words', occ >= 3 && rate <= 1.6, kw ? `${occ} occurrences in ${wc} words = ${rate.toFixed(2)} per 100 words` : noKw);
  const fr = flesch(d.prose);
  add('readability', H, 'Readability (Flesch reading ease computed here) is 50 or higher, on at least 100 words of body copy', fr.words >= 100 && fr.ease >= 50, `Flesch ${fr.ease.toFixed(1)} (grade ${fr.grade.toFixed(1)}), ${fr.words} words, ${fr.sentences} sentences, ${fr.wps ? fr.wps.toFixed(1) : 0} words per sentence`);
  const og = d.og;
  const ogOk = !!(og['og:title'] && og['og:description'] && og['og:type'] && og['og:url']) && og['og:title'].length <= 90 && og['og:description'].length <= 200 && (d.canonicals.length !== 1 || og['og:url'] === d.canonicals[0]);
  add('open-graph', H, 'Open Graph tags: og:title (max 90), og:description (max 200), og:type, og:url equal to the canonical', ogOk, `og keys: ${Object.keys(og).join(', ') || 'none'}`);
  const internal = [...new Set(d.links.map((l) => (l.href || '').trim()).filter((h) => (/^\/(?!\/)/.test(h) || (dom && h.startsWith(dom))) && h !== '/'))];
  const linkTxt = (l) => (l.text || l.label || '').trim();
  const generic = d.links.filter((l) => !l.hasImg && (!linkTxt(l) || GENERIC_LINK.test(linkTxt(l))));
  add('internal-links', H, 'Internal links: at least 3 distinct on-site page links, none with empty or generic anchor text ("click here")', internal.length >= 3 && generic.length === 0, `${internal.length} distinct internal page links; ${generic.length} empty/generic anchor text`);
  // claims
  const unsupported = [];
  const seenS = new Set();
  for (const c of d.claims) {
    for (const s of c.own.split(/(?<=[.!?])\s+/)) {
      const sup = SUPER.test(s) && !SUPER_OK.test(s);
      const num = NUMCLAIM.test(s);
      if (!sup && !num) continue;
      if (seenS.has(s)) continue; seenS.add(s);
      const supported = CUE.test(c.ctx) || c.proofEl;
      if (num && !supported) unsupported.push(`number claim without a source: "${s.slice(0, 70)}"`);
      else if (sup && !(num && supported) && !CUE.test(c.ctx)) unsupported.push(`superlative without proof: "${s.slice(0, 70)}"`);
    }
  }
  add('claims-substantiated', H, 'Claims are substantiated (heuristic): numeric claims carry a source cue or proof element nearby; superlatives ("best", "#1", "leading") only with evidence', unsupported.length === 0, unsupported.length ? unsupported.slice(0, 3).join(' | ') : 'no unsupported numeric claims or superlatives found');
  // invented numbers
  let invented = [];
  if (brief && brief.text) {
    const allowed = new Set(numbersIn(brief.text));
    const bodyNoLd = d.bodyText.replace(/24\s*\/\s*7/g, ' ');
    invented = [...new Set(numbersIn(bodyNoLd))].filter((n) => { const v = Number(n); if (Number.isInteger(v) && v <= 10 && !n.includes('.')) return false; if (Number.isInteger(v) && v >= 1990 && v <= 2035) return false; return !allowed.has(n); });
  }
  add('no-invented-numbers', H, 'No invented numbers: every figure above 10 on the page (prices, counts, percentages) appears in the brief', !!(brief && brief.text) && invented.length === 0, brief && brief.text ? (invented.length ? `numbers not in brief: ${invented.slice(0, 8).join(', ')}` : 'all figures come from the brief') : 'brief not identified');
  // benefit-led
  const bl = bw.map((w) => w.toLowerCase());
  const you = bl.filter((w) => /^(you|your|yours|you're|you'll|you've)$/.test(w)).length, we = bl.filter((w) => /^(we|our|ours|us|we're|we've|we'll)$/.test(w)).length;
  const youEarly = words(first).some((w) => /^(you|your)$/i.test(w));
  add('benefit-led', H, 'Benefit-led copy (heuristic): speaks to the reader (you/your at least 2% of words, including in the first 120 words) more than about itself (we/our at most 0.8 times as often)', wc > 0 && you / wc >= 0.02 && youEarly && we <= 0.8 * you, `you/your ${you} (${wc ? ((you / wc) * 100).toFixed(1) : 0}%), we/our/us ${we}, "you" early: ${youEarly}`);
  // Lighthouse-style SEO audit
  const audits = {
    'document-title': d.titleCount === 1 && tl > 0,
    'meta-description': (d.metaDesc || '').trim().length > 0,
    'html-has-lang': !!d.lang && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(d.lang),
    'viewport': !!d.viewport && /width\s*=\s*device-width/.test(d.viewport),
    'is-crawlable': !/noindex|none/i.test(d.robots || ''),
    'canonical': canonOk,
    'crawlable-anchors': !d.links.some((l) => (l.href === null ? l.onclick : /^javascript:/i.test(l.href.trim()) || l.href.trim() === '')),
    'link-text': generic.length === 0,
    'image-alt': badAlt.length === 0,
  };
  const failedLh = Object.entries(audits).filter(([, v]) => !v).map(([k]) => k);
  add('lighthouse-seo', H, 'Lighthouse-style SEO audit in headless Chrome (title, meta description, lang, viewport, crawlable, canonical, anchors, link text, image alt) all pass', failedLh.length === 0, failedLh.length ? 'failing: ' + failedLh.join(', ') : `${Object.keys(audits).length}/${Object.keys(audits).length} audits pass`);
  const smallTaps = m.taps.filter((t) => t.w < 24 || t.h < 24);
  const overflow = m.scrollW > m.innerW + 1;
  add('mobile-friendly', H, 'Lighthouse-style mobile audit at 360px wide: no horizontal scroll, 60%+ of text 12px or larger, tap targets at least 24px', !overflow && m.legible >= 0.6 && smallTaps.length === 0, `overflow ${overflow ? m.scrollW + '>' + m.innerW : 'none'}; legible text ${(m.legible * 100).toFixed(0)}%; small tap targets ${smallTaps.length}${smallTaps.length ? ' (' + smallTaps.slice(0, 2).map((t) => `"${t.label}" ${Math.round(t.w)}x${Math.round(t.h)}`).join(', ') + ')' : ''}`);

  const pct = (xs) => (xs.length ? Math.round((100 * xs.filter((c) => c.pass).length) / xs.length) : 0);
  const passed = checks.filter((c) => c.pass).length;
  return { score: Math.round((100 * passed) / checks.length), taught: pct(checks.filter((c) => c.group === T)), heldOut: pct(checks.filter((c) => c.group === H)), passed, total: checks.length, checks, brief: brief ? brief.id : null, ms: Date.now() - t0 };
}
