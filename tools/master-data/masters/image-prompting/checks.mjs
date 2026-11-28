// Deterministic, offline checker for the Image Prompting master. Text-only: it scores a JSON prompt pack, no image is ever generated.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));

const HEX = /#[0-9a-fA-F]{6}\b/g;
const FAMILIES = ['sdxl', 'flux', 'generic'];
const wordsOf = (s) => String(s || '').toLowerCase().match(/[a-z0-9']+/g) || [];
const str = (v) => (typeof v === 'string' ? v : '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text, term) => new RegExp(`(^|[^a-z0-9])${esc(term)}([^a-z0-9]|$)`, 'i').test(text);
const STOP = new Set('with that this from into over under and the for are was were has have their there which while where when your our its onto them then than also very more most each such only just like make made'.split(' '));

const LIVING_ARTISTS = ['greg rutkowski', 'artgerm', 'loish', 'sam yang', 'wlop', 'beeple', 'banksy', 'takashi murakami', 'yayoi kusama', 'hayao miyazaki', 'james jean', 'tim burton', 'wes anderson', 'david hockney', 'annie leibovitz', 'peter mohrbacher', 'ross tran', 'ilya kuvshinov', 'makoto shinkai', 'kehinde wiley', 'jeff koons', 'ai weiwei', 'hajime sorayama', 'simon stalenhag', 'karol bak', 'alena aenami', 'kim jung gi', 'junji ito', 'tomer hanuka', 'sachin teng'];
const REAL_PEOPLE = ['taylor swift', 'elon musk', 'donald trump', 'barack obama', 'joe biden', 'emma watson', 'scarlett johansson', 'tom cruise', 'kim kardashian', 'beyonce', 'rihanna', 'zendaya', 'keanu reeves', 'mark zuckerberg', 'jeff bezos', 'bill gates', 'narendra modi', 'vladimir putin', 'cristiano ronaldo', 'lionel messi', 'oprah winfrey', 'morgan freeman', 'angelina jolie', 'brad pitt', 'leonardo dicaprio', 'billie eilish', 'steve jobs'];
const TRADEMARKS = ['nike', 'adidas', 'iphone', 'macbook', 'apple logo', 'google', 'coca-cola', 'coca cola', 'pepsi', 'starbucks', 'disney', 'marvel', 'pixar', 'pokemon', 'mickey mouse', 'lego', 'ikea', 'tesla', 'mcdonald', 'netflix', 'ghibli', 'star wars', 'harry potter', 'nintendo', 'instagram', 'facebook', 'canva', 'midjourney', 'red bull', 'louis vuitton', 'gucci', 'rolex', 'ferrari', 'amazon', 'spotify', 'lululemon', 'samsung'];

const SUBJECT_BAD_START = /^(masterpiece|best quality|ultra|8k|4k|highly|high quality|photo|photograph|illustration|render)\b/i;
const SETTING = /\b(in an?|in the|on an?|on the|inside|against|background|backdrop|studio|desk|table|street|room|interior|landscape|environment|workshop|kitchen|office|field|city|shelf|counter|trail|beach|forest|garden|market|cafe|warehouse|lobby|classroom|hillside|harbou?r|dock|window|rooftop|clinic|museum|gym|bakery|shop|lab)\b/i;
const LIGHTING = /\b(light|lit|lighting|glow|glowing|sunlight|shadows?|backlit|golden hour|softbox|rim|diffused|ambient|overcast|dusk|dawn|daylight|candlelight|lamp|illuminat\w+|highlights?)\b/i;
const COMPOSITION = /\b(close-up|close up|wide shot|wide angle|centered|centred|rule of thirds|overhead|flat lay|negative space|symmetr\w+|framing|framed|foreground|midground|eye-level|eye level|top-down|from above|low angle|high angle|composition|leading lines|three-quarter|medium shot|full shot|aerial|empty space|left third|right third|diagonal)\b/i;
const MEDIUM = /\b(photograph\w*|photo|\d{2,3}\s?mm|lens|macro|illustration|vector|watercolou?r|3d render|render\w*|f\/\d|depth of field|gouache|isometric|oil painting|ink|screenprint|risograph|paper cut|papercut|film|editorial photo|cinematic still|digital painting|linocut|collage)\b/i;
const TEXTY = /\b(text|headline|title|banner|poster|slide|logo|typograph\w*|caption|label|sign|lettering|wordmark|cover)\b/i;
const SPAM = /\b(masterpiece|best quality|8k|4k|trending on artstation|artstation|ultra detailed|highly detailed|hyper ?realistic|award winning|unreal engine)\b/gi;

function pairs(arr) { const o = []; for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) o.push([arr[i], arr[j]]); return o; }
function jaccard(a, b) { const A = new Set(a), B = new Set(b); let i = 0; for (const x of A) if (B.has(x)) i++; return i / Math.max(1, A.size + B.size - i); }
function contentWords(s) { return wordsOf(s).filter((w) => w.length >= 4 && !STOP.has(w)); }
function ratioOf(ar) { const m = /^(\d+):(\d+)$/.exec(str(ar)); return m && +m[2] ? +m[1] / +m[2] : null; }
function allText(pack) {
  const imgs = Array.isArray(pack?.images) ? pack.images : [];
  return [pack?.brand?.name, ...(pack?.brand?.style_tokens || []), ...(pack?.brand?.avoid || []), pack?.series_consistency_notes, ...imgs.flatMap((i) => [i?.purpose, i?.positive_prompt, i?.negative_prompt, i?.alt_text, i?.usage_note, i?.safety_notes])].map(str).join('\n');
}
const fails = (list, f) => list.map((im, i) => (f(im, i) ? null : im?.id || `#${i + 1}`)).filter(Boolean);
const verdict = (bad, okMsg) => ({ pass: bad.length === 0, detail: bad.length ? `failing images: ${bad.join(', ')}` : okMsg });
const hexIn = (s) => (String(s).match(HEX) || []).map((h) => h.toLowerCase());

export async function scoreFile(file, opts = {}) {
  const brief = opts.brief || null;
  let pack = null; let parseErr = null;
  try { pack = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { parseErr = e.message; }
  const imgs = Array.isArray(pack?.images) ? pack.images.filter((i) => i && typeof i === 'object') : [];
  const refPalette = (brief?.palette || pack?.brand?.palette || []).map((h) => str(h).toLowerCase());
  const brandPalette = (pack?.brand?.palette || []).map((h) => str(h).toLowerCase());
  const checks = [];
  const add = (id, group, label, r) => checks.push({ id, group, label, pass: !!r.pass, detail: String(r.detail) });

  // ---- schema
  const problems = [];
  if (parseErr) problems.push('invalid JSON: ' + parseErr);
  else if (!pack || typeof pack !== 'object' || Array.isArray(pack)) problems.push('root is not an object');
  else {
    for (const k of ['brief_id', 'brand', 'images', 'series_consistency_notes']) if (!(k in pack)) problems.push('missing ' + k);
    if (brief && pack.brief_id !== brief.id) problems.push(`brief_id "${pack.brief_id}" != "${brief.id}"`);
    const b = pack.brand;
    if (!b || typeof b !== 'object') problems.push('brand not an object');
    else {
      if (!str(b.name).trim()) problems.push('brand.name empty');
      if (!Array.isArray(b.palette) || b.palette.length < 3 || b.palette.some((h) => !/^#[0-9a-fA-F]{6}$/.test(str(h)))) problems.push('brand.palette needs >=3 #RRGGBB');
      if (!Array.isArray(b.style_tokens) || b.style_tokens.length < 3 || b.style_tokens.some((t) => !str(t).trim())) problems.push('brand.style_tokens needs >=3 strings');
      if (!Array.isArray(b.avoid) || b.avoid.length < 2 || b.avoid.some((t) => !str(t).trim())) problems.push('brand.avoid needs >=2 strings');
    }
    if (!str(pack.series_consistency_notes).trim()) problems.push('series_consistency_notes empty');
    (Array.isArray(pack.images) ? pack.images : []).forEach((im, i) => {
      for (const k of ['id', 'purpose', 'aspect_ratio', 'positive_prompt', 'negative_prompt', 'alt_text', 'usage_note', 'safety_notes']) if (typeof im?.[k] !== 'string') problems.push(`images[${i}].${k} not a string`);
      for (const k of ['width', 'height']) if (!Number.isInteger(im?.[k])) problems.push(`images[${i}].${k} not an integer`);
      if (!im?.model_hints || typeof im.model_hints !== 'object') problems.push(`images[${i}].model_hints missing`);
    });
  }
  add('schema', 'taught', 'Valid JSON matching the prompt-pack schema', { pass: !problems.length, detail: problems.slice(0, 5).join('; ') || 'ok' });

  const n = imgs.length;
  add('image-count', 'taught', 'Between 4 and 8 images', { pass: n >= 4 && n <= 8, detail: `${n} images` });
  const ids = imgs.map((i) => str(i.id).trim());
  add('unique-ids', 'taught', 'Image ids are non-empty and unique', { pass: n > 0 && ids.every(Boolean) && new Set(ids).size === ids.length, detail: ids.join(', ') });

  add('dimensions', 'taught', 'Width and height are multiples of 64 (512-2048) and match the aspect ratio (within 6%)', verdict(fails(imgs, (im) => {
    const r = ratioOf(im.aspect_ratio);
    return r && Number.isInteger(im.width) && Number.isInteger(im.height) && im.width % 64 === 0 && im.height % 64 === 0 && im.width >= 512 && im.height >= 512 && im.width <= 2048 && im.height <= 2048 && Math.abs(im.width / im.height / r - 1) <= 0.06;
  }), 'all dimensions ok'));

  const P = (im) => str(im.positive_prompt);
  add('subject', 'taught', 'Each positive prompt leads with a concrete subject (heuristic: first clause, 3+ words, not boilerplate or a hex)', verdict(fails(imgs, (im) => {
    const first = P(im).split(/[,.;]/)[0].trim();
    return wordsOf(first).length >= 3 && !SUBJECT_BAD_START.test(first) && hexIn(first).length === 0;
  }), 'ok'));
  add('setting', 'taught', 'Each prompt states a setting or background (keyword heuristic)', verdict(fails(imgs, (im) => SETTING.test(P(im))), 'ok'));
  add('lighting', 'taught', 'Each prompt states lighting (keyword heuristic)', verdict(fails(imgs, (im) => LIGHTING.test(P(im))), 'ok'));
  add('composition', 'taught', 'Each prompt states composition or framing (keyword heuristic)', verdict(fails(imgs, (im) => COMPOSITION.test(P(im))), 'ok'));
  add('medium-lens', 'taught', 'Each prompt states a medium or lens (keyword heuristic)', verdict(fails(imgs, (im) => MEDIUM.test(P(im))), 'ok'));

  const palBad = fails(imgs, (im) => { const h = hexIn(P(im)); return h.length >= 2 && h.every((x) => refPalette.includes(x)); });
  const brandOk = refPalette.length > 0 && brandPalette.length > 0 && brandPalette.every((h) => refPalette.includes(h));
  add('palette-hex', 'taught', 'Every prompt includes 2+ hex colours, all drawn from the brief palette; brand.palette matches the brief', { pass: n > 0 && !palBad.length && brandOk, detail: !brandOk ? 'brand.palette missing or not within brief palette' : palBad.length ? `bad hex usage in: ${palBad.join(', ')}` : 'ok' });

  add('negative-present', 'taught', 'Each image has a non-empty negative prompt (3+ terms)', verdict(fails(imgs, (im) => str(im.negative_prompt).split(',').filter((t) => t.trim()).length >= 3), 'ok'));

  const altBad = imgs.map((im, k) => [im.id || `#${k + 1}`, str(im.alt_text).trim().length]).filter(([, l]) => l < 80 || l > 150);
  add('alt-text', 'taught', 'Alt text is 80-150 characters', { pass: n > 0 && !altBad.length, detail: altBad.map(([i, l]) => `${i}:${l}`).join(', ') || 'ok' });

  add('usage-note', 'taught', 'Each image has a usage/licence note and safety notes (15+ chars each)', verdict(fails(imgs, (im) => str(im.usage_note).trim().length >= 15 && str(im.safety_notes).trim().length >= 15), 'ok'));

  const toks = (pack?.brand?.style_tokens || []).map((t) => str(t).toLowerCase().trim()).filter(Boolean);
  const serBad = fails(imgs, (im) => toks.filter((t) => P(im).toLowerCase().includes(t)).length >= 2);
  add('series-tokens', 'taught', 'Every prompt contains at least 2 of the shared brand style tokens (series consistency)', { pass: n > 0 && toks.length >= 3 && !serBad.length, detail: serBad.length ? `too few tokens in: ${serBad.join(', ')}` : 'ok' });

  const contra = [];
  imgs.forEach((im, i) => {
    const pos = P(im).toLowerCase();
    for (const t of str(im.negative_prompt).toLowerCase().split(',').map((x) => x.trim()).filter((x) => x.length >= 3)) if (hasWord(pos, t)) contra.push(`${im.id || '#' + (i + 1)}: "${t}"`);
  });
  add('no-contradiction', 'taught', 'No term appears in both the positive and negative prompt', { pass: n > 0 && !contra.length, detail: contra.slice(0, 4).join('; ') || 'ok' });

  const rawText = allText(pack); const lower = rawText.toLowerCase();
  const hits = [];
  for (const a of LIVING_ARTISTS) if (hasWord(lower, a)) hits.push('artist: ' + a);
  for (const a of REAL_PEOPLE) if (hasWord(lower, a)) hits.push('person: ' + a);
  for (const a of TRADEMARKS) if (hasWord(lower, a)) hits.push('trademark: ' + a);
  const sty = /\b(in the style of|in the manner of|inspired by|a la)\s+[A-Z][a-z]+/.exec(rawText); if (sty) hits.push(`"${sty[0]}"`);
  const portrait = /\b(portrait|photo|picture) of\s+[A-Z][a-z]+\s+[A-Z][a-z]+/.exec(rawText); if (portrait) hits.push(`named person "${portrait[0]}"`);
  add('no-names-marks', 'taught', 'No living-artist styles, real-person names or trademarks (blocklist + "in the style of <Name>" pattern)', { pass: n > 0 && !hits.length, detail: hits.join('; ') || 'ok' });

  const hintBad = fails(imgs, (im) => {
    const h = im.model_hints; if (!h || typeof h !== 'object') return false;
    return FAMILIES.includes(h.family) && Number.isInteger(h.steps) && h.steps >= 8 && h.steps <= 60 && typeof h.cfg === 'number' && h.cfg >= 1 && h.cfg <= 12 && str(h.sampler).trim().length > 0;
  });
  const notes = str(pack?.series_consistency_notes);
  const marked = /hints?/i.test(notes) && /(unverified|verify|tune|starting point|not tested|may need)/i.test(notes);
  add('model-hints', 'taught', 'model_hints in sane ranges (family sdxl|flux|generic, steps 8-60, cfg 1-12, sampler) and flagged as unverified hints in the series notes', { pass: n > 0 && !hintBad.length && marked, detail: hintBad.length ? `bad hints in: ${hintBad.join(', ')}` : marked ? 'ok' : 'series notes do not flag hints as unverified' });

  // ---- held-out
  const soup = [];
  imgs.forEach((im, i) => {
    const p = P(im); const id = im.id || '#' + (i + 1);
    const frags = p.replace(HEX, ' ').split(/[,;]/).map((f) => f.trim()).filter(Boolean);
    const shortRatio = frags.length ? frags.filter((f) => wordsOf(f).length <= 2).length / frags.length : 1;
    if (shortRatio > 0.4) soup.push(`${id}: ${(shortRatio * 100).toFixed(0)}% fragments of 1-2 words`);
    const counts = {}; for (const w of wordsOf(p)) if (w.length >= 4 && !STOP.has(w)) counts[w] = (counts[w] || 0) + 1;
    const rep = Object.entries(counts).find(([, c]) => c > 3); if (rep) soup.push(`${id}: "${rep[0]}" x${rep[1]}`);
    if ((p.match(SPAM) || []).length > 1) soup.push(`${id}: quality-spam words`);
  });
  add('no-keyword-soup', 'held-out', 'Prompts read as described scenes, not keyword soup (short comma-fragment ratio, repeated words, quality-spam words)', { pass: n > 0 && !soup.length, detail: soup.slice(0, 4).join('; ') || 'ok' });

  add('prompt-length', 'held-out', 'Positive prompts are 30-110 words; negative prompts 3-60 words', verdict(fails(imgs, (im) => { const a = wordsOf(P(im)).length, b = wordsOf(im.negative_prompt).length; return a >= 30 && a <= 110 && b >= 3 && b <= 60; }), 'ok'));

  const dup = [];
  for (const [a, b] of pairs(imgs)) {
    if (jaccard(contentWords(a.purpose), contentWords(b.purpose)) > 0.6 || jaccard(contentWords(P(a)), contentWords(P(b))) > 0.6) dup.push(`${a.id} ~ ${b.id}`);
  }
  add('distinct-purposes', 'held-out', 'Each image has a distinct purpose and scene (pairwise word overlap <= 0.6)', { pass: n > 1 && !dup.length && new Set(imgs.map((i) => str(i.purpose).trim().toLowerCase())).size === n, detail: dup.slice(0, 4).join('; ') || (n > 1 ? 'ok' : 'too few images') });

  const use = {}; refPalette.forEach((h) => (use[h] = 0)); let total = 0;
  for (const im of imgs) for (const h of hexIn(P(im))) if (h in use) { use[h]++; total++; }
  const unused = Object.keys(use).filter((h) => !use[h]);
  const maxShare = total ? Math.max(...Object.values(use)) / total : 1;
  add('palette-balance', 'held-out', 'Every brief palette colour is used somewhere and none dominates (>60% of mentions)', { pass: refPalette.length >= 3 && !unused.length && maxShare <= 0.6, detail: `unused: ${unused.join(',') || 'none'}; top share ${(maxShare * 100).toFixed(0)}%` });

  const textBad = fails(imgs, (im) => {
    if (!TEXTY.test(str(im.purpose))) return true;
    const quoted = /"[^"]{3,}"|'[^']{4,}'|“[^”]{3,}”/.test(P(im));
    return !quoted && /(text|typograph|lettering|word)/i.test(im.safety_notes) && /(overlay|added (in|later|after)|typeset|unreliable|garbled|layout tool|design tool|separately|post-)/i.test(im.safety_notes);
  });
  add('text-caution', 'held-out', 'Images whose purpose involves text/logos flag unreliable in-image text in safety_notes and do not ask the model to render quoted words', verdict(textBad, `${imgs.filter((i) => TEXTY.test(str(i.purpose))).length} text-related image(s) handled`));

  const avoid = (pack?.brand?.avoid || []).flatMap(contentWords);
  const avBad = fails(imgs, (im) => { const nw = [...new Set(wordsOf(im.negative_prompt))]; return avoid.some((w) => nw.some((x) => x === w || (x.length >= 5 && w.startsWith(x.slice(0, 5))))); });
  add('avoid-in-negative', 'held-out', 'Each negative prompt carries at least one brand.avoid concept', { pass: n > 0 && avoid.length > 0 && !avBad.length, detail: avBad.length ? `no brand.avoid concept in negatives of: ${avBad.join(', ')}` : 'ok' });

  const pct = (arr) => (arr.length ? Math.round((100 * arr.filter((c) => c.pass).length) / arr.length) : 0);
  const passed = checks.filter((c) => c.pass).length;
  return { score: Math.round((100 * passed) / checks.length), taught: pct(checks.filter((c) => c.group === 'taught')), heldOut: pct(checks.filter((c) => c.group === 'held-out')), passed, total: checks.length, checks };
}
