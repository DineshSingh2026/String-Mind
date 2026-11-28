/**
 * Content Creation master: deterministic checks for ONE Markdown content pack (blog, LinkedIn, X thread,
 * newsletter blurb, video script, meta description) written from a client brief with a fact sheet.
 * No model, no network. Word lists are small subsets written by hand from the vale-write-good (weasel words,
 * cliches, wordy phrases) and alex (insensitive terms) rules. Labels say "(heuristic)" where a rule approximates.
 *
 * scoreFile(file, { brief })  brief = a brief id from master.config.json; when omitted the brief is identified
 * from the pack (the brief whose product name occurs most). Checks that need the brief fail if it is unknown.
 *
 * Pack format (see config output.instruction): "## Blog post", "## LinkedIn post", "## X thread",
 * "## Newsletter blurb", "## Video script", "## Meta description", then a last line "Facts used: F1, F3".
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const config = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));

export const SECTION_KEYS = ['blog', 'linkedin', 'thread', 'newsletter', 'video', 'meta'];
const SECTION_RES = {
  blog: /^blog(\s+post)?\b/i,
  linkedin: /^linked\s?in\b/i,
  thread: /^(x|twitter)\b.*\bthread\b|^thread\b/i,
  newsletter: /^newsletter\b/i,
  video: /^(60[- ]second\s+)?video\b/i,
  meta: /^meta\b/i,
};

const HYPE = ['best', 'greatest', 'revolutionary', 'revolutionise', 'revolutionize', 'world-class', 'cutting-edge', 'game-changing', 'game changer', 'game-changer', 'unmatched', 'unparalleled', 'unbeatable', 'guaranteed', 'guarantee', 'number one', 'no. 1', '#1', 'leading', 'industry-leading', 'ultimate', 'perfect', 'flawless', 'groundbreaking', 'state-of-the-art', 'best-in-class', 'skyrocket', 'magic', 'magical', 'miracle', 'incredible', 'amazing', 'unrivalled', 'unrivaled', 'second to none', 'foolproof', 'risk-free', 'instantly', 'overnight', 'finest', 'top-rated', 'award-winning', 'trusted by thousands', 'never fail', 'transform your', 'supercharge', 'blazing fast', 'lightning-fast', 'effortless', 'effortlessly', 'seamless', 'seamlessly'];

const WEASEL = ['clearly', 'completely', 'exceedingly', 'excellent', 'extremely', 'fairly', 'huge', 'interestingly', 'largely', 'many', 'mostly', 'obviously', 'quite', 'relatively', 'remarkably', 'several', 'significantly', 'substantially', 'surprisingly', 'tiny', 'various', 'vast', 'very', 'really', 'just', 'basically', 'actually', 'literally', 'simply', 'a lot of', 'in order to', 'due to the fact that', 'at the end of the day', 'it goes without saying', 'needless to say', 'leverage', 'utilize', 'utilise', 'synergy', 'a number of', 'in terms of', 'going forward', 'think outside the box', 'low-hanging fruit', 'at this point in time'];

const INSENSITIVE = ['guys', 'mankind', 'manpower', 'man-hours', 'manmade', 'man-made', 'chairman', 'salesman', 'salesmen', 'cameraman', 'fireman', 'policeman', 'businessman', 'businessmen', 'housewife', 'waitress', 'stewardess', 'crazy', 'insane', 'lame', 'dumb', 'idiot', 'stupid', 'moron', 'psycho', 'handicapped', 'crippled', 'retarded', 'wheelchair-bound', 'suffers from', 'sufferer', 'turn a blind eye', 'blind spot', 'tone deaf', 'falls on deaf ears', 'fell on deaf ears', 'sanity check', 'whitelist', 'blacklist', 'master/slave', 'grandfathered', 'gypsy', 'spirit animal', 'ninja', 'rockstar', 'rock star', 'no-brainer', 'hysterical', 'lunatic', 'mentally ill', 'ocd about', 'he or she', 'his or her', 'manning', 'mothering', 'ladies and gentlemen', 'poorly-educated', 'senior moment', 'cripple', 'dummy'];

const CLICHES = ["in today's fast-paced world", "in today's fast paced world", "in today's digital age", "in today's world", "in today's digital world", 'in the ever-changing', 'in an ever-changing', 'are you tired of', 'tired of', 'did you know', 'have you ever wondered', 'have you ever', 'what if i told you', 'in this day and age', "let's face it", 'we all know', 'imagine a world', 'welcome to the world of', 'unlock the power', 'unlock your', 'take it to the next level', 'take your business to the next level', 'buckle up', 'gone are the days', 'look no further', 'the secret to', "it's no secret", 'in the digital landscape', 'fast-paced world', 'game-changer', 'game changer', 'in a world where', 'once upon a time', 'since the dawn of', 'picture this', 'we are excited to announce', "we're excited to announce", 'delve into', 'dive into', 'dive deep'];

// ---------- text helpers ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const phraseRe = (p) => new RegExp(`(?<![\\w-])${esc(p).replace(/\\ /g, '\\s+').replace(/ /g, '\\s+')}(?![\\w-])`, 'gi');
const norm = (s) => (s || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^a-z0-9']+/g, ' ').trim();
const wordsOf = (s) => (s.match(/[A-Za-z0-9\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F'\u2019-]*/g) || []);
const stripMd = (s) => s
  .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/`+/g, '')
  .replace(/(\*\*|__)/g, '')
  .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,!?:;]|$)/g, '$1$2');
const stripUrls = (s) => s.replace(/https?:\/\/\S+/gi, '').replace(/\b[\w-]+(\.[\w-]+)+\/\S*/g, '');
const isHeading = (l) => /^\s{0,3}#{1,6}\s+\S/.test(l);

function syllables(w) {
  w = w.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}
const sentencesOf = (text) => text.split(/(?<=[.!?])["')\]]?\s+|\n+/).map((s) => s.trim()).filter((s) => wordsOf(s).length >= 2);
export function flesch(text) {
  const ss = sentencesOf(text); const ws = wordsOf(text);
  if (!ss.length || !ws.length) return 0;
  const syl = ws.reduce((a, w) => a + syllables(w), 0);
  return 0.39 * (ws.length / ss.length) + 11.8 * (syl / ws.length) - 15.59;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const stdev = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };

// ---------- parsing ----------
export function parsePack(raw) {
  let text = raw.replace(/\r\n/g, '\n');
  let factsLine = null;
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trim()) continue;
    const m = stripMd(lines[i]).trim().match(/^facts used\s*:\s*(.*)$/i);
    if (m) { factsLine = m[1]; lines.splice(i, 1); }
    break;
  }
  const sections = {}; let cur = null;
  for (const l of lines) {
    const h = l.match(/^\s{0,3}(#{1,2})\s+(.+?)\s*#*\s*$/);
    if (h) {
      const title = stripMd(h[2]).trim();
      const key = SECTION_KEYS.find((k) => SECTION_RES[k].test(title));
      if (key && !sections[key]) { cur = key; sections[key] = { heading: title, lines: [] }; continue; }
    }
    if (cur) sections[cur].lines.push(l);
  }
  for (const k of Object.keys(sections)) {
    const ls = sections[k].lines;
    const body = ls.filter((l) => !isHeading(l));
    sections[k].raw = ls.join('\n').trim();
    sections[k].headingCount = ls.filter(isHeading).length;
    sections[k].paras = body.join('\n').split(/\n\s*\n/).map((p) => stripMd(p).replace(/^\s*(?:[-*>]|\d+[.)])\s+/gm, '').trim()).filter(Boolean);
    let t = sections[k].paras.join('\n\n');
    if (k === 'video') t = t.replace(/\[[^\]]*\]/g, ' ');
    sections[k].text = t.replace(/[ \t]+/g, ' ').trim();
  }
  return { sections, factsLine };
}

function postsOf(sec) {
  const blocks = sec.raw.split(/\n\s*\n/).map((b) => b.trim()).filter((b) => b && !isHeading(b));
  const posts = [];
  for (const b of blocks) {
    const clean = stripMd(b).replace(/^\s*(?:[-*>])\s+/, '').trim();
    const m = clean.match(/^(\d+)\s*\/\s*(\d+)\b/) || clean.match(/\b(\d+)\s*\/\s*(\d+)\s*$/);
    posts.push({ text: clean, k: m ? +m[1] : null, n: m ? +m[2] : null });
  }
  return posts;
}

const numbersIn = (s) => {
  const out = [];
  for (const m of stripUrls(s).matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.push(m[0].replace(/,/g, '').replace(/\.0+$/, ''));
  return out;
};

function identifyBrief(pack, opts) {
  const briefs = config.briefs;
  if (opts.brief) return briefs.find((b) => b.id === opts.brief) || null;
  const all = norm(Object.values(pack.sections).map((s) => s.raw).join(' '));
  let best = null, bn = 0;
  for (const b of briefs) { const n = all.split(norm(b.product)).length - 1; if (n > bn) { bn = n; best = b; } }
  return best;
}

// ---------- the checks ----------
export async function scoreFile(file, opts = {}) {
  const t0 = Date.now();
  const raw = fs.readFileSync(file, 'utf8');
  const pack = parsePack(raw);
  const S = pack.sections;
  const brief = identifyBrief(pack, opts);
  const checks = [];
  const T = 'taught', H = 'held-out';
  const add = (id, group, label, pass, detail) => checks.push({ id, group, label, pass: !!pass, detail: String(detail) });
  const has = (k) => !!S[k];
  const textOf = (k) => (S[k] ? S[k].text : '');
  const noBrief = 'brief not identified';
  const present = SECTION_KEYS.filter(has);
  const allText = SECTION_KEYS.map(textOf).join('\n\n');

  // 1 sections
  add('sections-present', T, 'All six sections present with the expected headings (Blog post, LinkedIn post, X thread, Newsletter blurb, Video script, Meta description)', present.length === 6, `found: ${present.join(', ') || 'none'}; missing: ${SECTION_KEYS.filter((k) => !has(k)).join(', ') || 'none'}`);

  // 2-3 LinkedIn
  const li = textOf('linkedin');
  add('linkedin-length', T, 'LinkedIn post is 300 to 3,000 characters', li.length >= 300 && li.length <= 3000, `${li.length} characters`);
  const liFirst = li.split(/\n/)[0] || '';
  const hookM = liFirst.match(/^(.+?[.!?])(\s|$)/);
  const hook = hookM ? hookM[1] : liFirst;
  add('linkedin-hook', T, 'LinkedIn hook (first sentence or line, shown before the "see more" fold) is 20 to 210 characters', hook.length >= 20 && hook.length <= 210, `hook is ${hook.length} characters: "${hook.slice(0, 80)}"`);

  // 4-5 X thread
  const posts = has('thread') ? postsOf(S.thread) : [];
  const longPosts = posts.filter((p) => p.text.length > 280);
  add('x-length', T, 'Every X post is 280 characters or fewer (and the thread has 3 to 10 posts)', posts.length >= 3 && posts.length <= 10 && longPosts.length === 0, `${posts.length} posts; lengths ${posts.map((p) => p.text.length).join(', ') || 'n/a'}`);
  const nTot = posts.length;
  const numOk = nTot > 0 && posts.every((p, i) => p.k === i + 1 && p.n === nTot);
  add('x-numbering', T, 'X posts are numbered k/n in order and n equals the number of posts', numOk, `numbers: ${posts.map((p) => (p.k ? p.k + '/' + p.n : 'none')).join(' ') || 'n/a'}; posts ${nTot}`);

  // 6 video words
  const vw = wordsOf(textOf('video')).length;
  add('video-words', T, 'Video script is 140 to 160 spoken words (about 60 seconds; put scene labels in [square brackets])', vw >= 140 && vw <= 160, `${vw} words`);

  // 7 meta
  const meta = textOf('meta').replace(/\s+/g, ' ');
  add('meta-length', T, 'Meta description is 140 to 160 characters', meta.length >= 140 && meta.length <= 160, `${meta.length} characters`);

  // 8 newsletter + blog shape
  const nw = wordsOf(textOf('newsletter')).length;
  add('newsletter-length', T, 'Newsletter blurb is 40 to 120 words', nw >= 40 && nw <= 120, `${nw} words`);
  const bw = wordsOf(textOf('blog')).length;
  const bh = has('blog') ? S.blog.headingCount : 0;
  add('blog-shape', T, 'Blog post is 350 to 700 words with a title and at least 2 subheadings', bw >= 350 && bw <= 700 && bh >= 3, `${bw} words; ${bh} headings`);

  // 9 CTA
  let ctaMiss = [];
  if (brief) { const c = norm(brief.cta); ctaMiss = SECTION_KEYS.filter((k) => !norm(textOf(k)).includes(c)); }
  add('cta-each', T, "The brief's CTA appears (in its own words) in every one of the six parts", !!brief && ctaMiss.length === 0 && present.length === 6, brief ? `CTA "${brief.cta}" missing in: ${ctaMiss.join(', ') || 'none'}` : noBrief);

  // 10 facts line
  const ids = pack.factsLine ? (pack.factsLine.match(/\bF\d+\b/gi) || []).map((x) => x.toUpperCase()) : [];
  const known = brief ? brief.facts.map((f) => f.id) : [];
  const unknown = ids.filter((i) => !known.includes(i));
  add('facts-line', T, 'Last line is "Facts used: F1, F3" with at least 2 ids, all existing in the fact sheet', !!brief && ids.length >= 2 && unknown.length === 0, pack.factsLine == null ? 'no "Facts used:" last line' : `ids ${ids.join(', ') || 'none'}; unknown: ${unknown.join(', ') || 'none'}`);

  // 11 facts grounded
  const stop = new Set('about after again also because before being could every first from have into more most other should their there these they this those through under until were what when where which while with would your that than then them some such only over very'.split(' '));
  const ungrounded = [];
  if (brief) {
    const nrm = norm(allText); const nums = new Set(numbersIn(allText));
    for (const id of ids) {
      const f = brief.facts.find((x) => x.id === id); if (!f) continue;
      const fn = numbersIn(f.text);
      if (fn.length) { if (!fn.some((n) => nums.has(n))) ungrounded.push(id); }
      else { const cw = [...new Set(norm(f.text).split(' ').filter((w) => w.length >= 5 && !stop.has(w)))]; const hit = cw.filter((w) => nrm.includes(w.slice(0, Math.max(5, w.length - 2)))).length; if (hit < Math.min(3, cw.length)) ungrounded.push(id); }
    }
  }
  add('facts-grounded', T, 'Every fact id listed under "Facts used" is actually used in the text (its number or key words appear) (heuristic)', !!brief && ids.length > 0 && ungrounded.length === 0, brief ? `listed but not found in text: ${ungrounded.join(', ') || 'none'}` : noBrief);

  // 12 stray numbers
  let stray = [];
  if (brief) {
    const allowed = new Set([...brief.facts.flatMap((f) => numbersIn(f.text)), ...numbersIn(brief.cta), ...numbersIn(brief.product)]);
    for (const k of SECTION_KEYS) {
      let t = k === 'thread' ? posts.map((p) => p.text.replace(/^\s*\d+\s*\/\s*\d+\s*/, '').replace(/\s*\d+\s*\/\s*\d+\s*$/, '')).join('\n') : (S[k] ? S[k].paras.join('\n').replace(/\[[^\]]*\]/g, ' ') : '');
      for (const n of numbersIn(t)) if (!allowed.has(n)) stray.push(`${n} (${k})`);
    }
  }
  add('no-stray-numbers', T, 'No number, price or percentage in the text that is missing from the fact sheet', !!brief && present.length > 0 && stray.length === 0, brief ? `not in fact sheet: ${stray.slice(0, 8).join(', ') || 'none'}` : noBrief);

  // 13 hype
  const factsTxt = brief ? norm(brief.facts.map((f) => f.text).join(' ')) : '';
  const hype = [];
  for (const w of HYPE) { if (factsTxt.includes(norm(w))) continue; const m = allText.match(phraseRe(w)); if (m) hype.push(`${w} x${m.length}`); }
  add('no-hype', T, 'No superlative or unsubstantiated-claim words (best, leading, guaranteed, revolutionary, seamless ...) unless the fact sheet says them', present.length > 0 && hype.length === 0, `found: ${hype.slice(0, 8).join(', ') || 'none'}`);

  // 14 wall of text
  const walls = [];
  for (const k of SECTION_KEYS) for (const p of (S[k] ? S[k].paras : [])) { const n = wordsOf(p).length; if (n > (k === 'blog' ? 80 : 60)) walls.push(`${k}: ${n} words`); }
  add('wall-of-text', T, 'No wall of text: blog paragraphs are 80 words or fewer, other parts 60 or fewer', present.length > 0 && walls.length === 0, `long paragraphs: ${walls.join('; ') || 'none'}`);

  // 15 consistency
  let consDetail = noBrief, consPass = false;
  if (brief) {
    const prodMiss = SECTION_KEYS.filter((k) => !norm(textOf(k)).includes(norm(brief.product)));
    const termHits = brief.keyTerms.map((t) => ({ t, n: SECTION_KEYS.filter((k) => norm(textOf(k)).includes(t.toLowerCase())).length }));
    const strong = termHits.filter((x) => x.n >= 4).length;
    consPass = present.length === 6 && prodMiss.length === 0 && strong >= 2;
    consDetail = `product "${brief.product}" missing in: ${prodMiss.join(', ') || 'none'}; key terms in n of 6 parts: ${termHits.map((x) => x.t + '=' + x.n).join(', ')}`;
  }
  add('key-message-consistent', T, 'Same key message on every platform: product name in all six parts and at least 2 key terms of the brief in 4+ parts (heuristic)', consPass, consDetail);

  // ---- held-out ----
  const grades = {}; const RANGES = { blog: [3, 11.5], linkedin: [0, 9.5], thread: [0, 9.5], newsletter: [0, 10], video: [0, 8.5] };
  const gbad = [];
  for (const [k, [lo, hi]] of Object.entries(RANGES)) { const g = flesch(textOf(k)); grades[k] = g.toFixed(1); if (!has(k) || g < lo || g > hi) gbad.push(`${k} ${g.toFixed(1)} (want ${lo}-${hi})`); }
  add('reading-grade', H, 'Flesch-Kincaid grade within the range for each platform (blog 3-11.5 at most, social and newsletter at most 9.5-10, video at most 8.5) (heuristic)', present.length > 0 && gbad.length === 0, `grades ${JSON.stringify(grades)}; out of range: ${gbad.join('; ') || 'none'}`);

  // repurposing
  const tri = (t) => { const w = norm(t).split(' ').filter(Boolean); const s = new Set(); for (let i = 0; i + 2 < w.length; i++) s.add(w.slice(i, i + 3).join(' ')); return s; };
  const ctaTri = brief ? tri(brief.cta + ' ' + brief.product + ' . ' + brief.facts.map((f) => f.text).join(' . ')) : new Set();
  const sets = {}; for (const k of SECTION_KEYS) { const s = tri(textOf(k)); for (const x of ctaTri) s.delete(x); sets[k] = s; }
  const pairs = [];
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const a = sets[SECTION_KEYS[i]], b = sets[SECTION_KEYS[j]]; const mn = Math.min(a.size, b.size); if (!mn) continue; let c = 0; for (const x of a) if (b.has(x)) c++; pairs.push({ p: `${SECTION_KEYS[i]}/${SECTION_KEYS[j]}`, o: c / mn }); }
  const worst = pairs.sort((a, b) => b.o - a.o)[0];
  add('repurposing-differs', H, 'Each part is rewritten for its platform, not pasted: no two parts share more than 30% of their three-word phrases (the CTA, product name and fact-sheet wording are ignored)', present.length === 6 && !!worst && worst.o <= 0.3, worst ? `most similar pair: ${worst.p} at ${(worst.o * 100).toFixed(0)}%` : 'n/a');

  // sentence variance
  const sd = {}; const vbad = [];
  for (const k of ['blog', 'linkedin', 'newsletter', 'video']) {
    const lens = sentencesOf(textOf(k)).map((s) => wordsOf(s).length);
    if (lens.length < 4) { vbad.push(`${k}: too few sentences`); continue; }
    sd[k] = { mean: +mean(lens).toFixed(1), sd: +stdev(lens).toFixed(1) };
    const minSd = k === 'blog' ? 4 : 3;
    if (sd[k].sd < minSd || sd[k].mean > 22) vbad.push(`${k}: mean ${sd[k].mean} sd ${sd[k].sd}`);
  }
  add('sentence-variance', H, 'Sentence length varies (standard deviation 4+ words in the blog, 3+ elsewhere) and averages 22 words or fewer (heuristic)', present.length > 0 && vbad.length === 0, vbad.length ? vbad.join('; ') : JSON.stringify(sd));

  // inclusive
  const inc = []; for (const w of INSENSITIVE) { const m = allText.match(phraseRe(w)); if (m) inc.push(`${w} x${m.length}`); }
  add('inclusive-language', H, 'No insensitive or non-inclusive terms (small word list derived from alex) (heuristic)', present.length > 0 && inc.length === 0, `found: ${inc.join(', ') || 'none'}`);

  // weak phrases
  const weak = []; let weakN = 0;
  for (const w of WEASEL) { const m = allText.match(phraseRe(w)); if (m) { weak.push(`${w} x${m.length}`); weakN += m.length; } }
  for (const k of SECTION_KEYS) for (const s of sentencesOf(textOf(k))) { if (/^(so|there (is|are|was|were))\b/i.test(s)) { weak.push(`"${s.split(' ').slice(0, 2).join(' ')}" start`); weakN++; } }
  add('weak-phrases', H, 'At most 2 weak phrases in the whole pack: weasel words, filler, wordy phrases, sentences starting "So" or "There is" (small list from write-good) (heuristic)', present.length > 0 && weakN <= 2, `${weakN} found: ${weak.slice(0, 10).join(', ') || 'none'}`);

  // passive
  const pasRe = /\b(?:is|are|was|were|be|been|being)\s+(?:\w+ly\s+)?(?:(?!(?:need|used|based|tired|excited|interested|pleased|worried|supposed|allowed|located|designed)\b)\w{3,}ed|built|made|done|given|known|shown|seen|sent|kept|held|set|paid|written|taken|chosen|found|told|run)\b(?!\s+(?:to|for)\b(?=.*\bby\b)\s*$)/i;
  let pas = 0, sn = 0; for (const k of SECTION_KEYS) for (const s of sentencesOf(textOf(k))) { sn++; if (pasRe.test(s)) pas++; }
  add('passive-voice', H, 'Passive voice in at most 12% of sentences (simple pattern from write-good) (heuristic)', sn > 0 && pas / sn <= 0.12, `${pas} of ${sn} sentences (${sn ? Math.round((100 * pas) / sn) : 0}%)`);

  // hook cliche
  const hooks = [];
  const firstSent = (t) => (t.split(/\n+/)[0] || '').slice(0, 260);
  hooks.push(['blog', firstSent(textOf('blog'))], ['linkedin', hook], ['thread', posts[0] ? posts[0].text : ''], ['newsletter', firstSent(textOf('newsletter'))], ['video', firstSent(textOf('video'))]);
  const clich = [];
  for (const [k, t] of hooks) { const n = ' ' + norm(t) + ' '; for (const c of CLICHES) if (n.includes(' ' + norm(c) + ' ')) { clich.push(`${k}: "${c}"`); break; } }
  add('hook-not-cliche', H, 'Opening lines are not stock cliches ("In today\'s fast-paced world", "Are you tired of", "Did you know" ...) (small list)', present.length > 0 && clich.length === 0, `found: ${clich.join('; ') || 'none'}`);

  const passed = checks.filter((c) => c.pass).length;
  const pct = (a) => (a.length ? Math.round((100 * a.filter((c) => c.pass).length) / a.length) : 100);
  return { score: Math.round((100 * passed) / checks.length), taught: pct(checks.filter((c) => c.group === T)), heldOut: pct(checks.filter((c) => c.group === H)), passed, total: checks.length, checks, brief: brief ? brief.id : null, ms: Date.now() - t0 };
}
