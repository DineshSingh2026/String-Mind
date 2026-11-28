/**
 * Script Writing master: deterministic checks for ONE short screenplay in Fountain format. No model, no network,
 * no dependencies (own small Fountain parser; fountain-js and the Fountain spec were read as reference only).
 * 18 "taught" checks (named in the playbook) and 7 "held-out" checks (not spelled out in the playbook).
 * Rules that are approximations say "(heuristic)" in their label. See README.md for what is NOT measured.
 *
 * Brief-driven checks need the brief: scoreFile(file, { brief }) where brief is a brief id or a brief object
 * { characters, locations, prop, line, pagesMin, pagesMax, maxCharacters }. Without it the brief is identified
 * from the script (see identifyBrief); if none can be identified the brief-driven checks fail.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const config = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));

export const LINES_PER_PAGE = 55;
const W_ACTION = 60, W_DIALOGUE = 35, W_PAREN = 25;

export function wrapCount(text, width) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  let lines = 1, len = 0;
  for (const w of words) {
    if (len === 0) len = w.length;
    else if (len + 1 + w.length <= width) len += 1 + w.length;
    else { lines++; len = w.length; }
  }
  return lines;
}

const TIMES = 'DAY|NIGHT|MORNING|AFTERNOON|EVENING|DAWN|DUSK|SUNRISE|SUNSET|LATER|CONTINUOUS|MOMENTS LATER|SAME|MAGIC HOUR|LATE NIGHT|PRE-DAWN|NOON|MIDNIGHT';
const HEADING_OK = new RegExp(`^(INT\\.|EXT\\.|INT\\.\\/EXT\\.|INT\\/EXT\\.|I\\/E\\.)\\s+\\S.*?\\s+-\\s+(${TIMES})\\s*$`);
const HEADING_LIKE = /^(\.[A-Za-z0-9]|(INT|EXT|EST|I\/E)(\.|\s|\/))/i;
const TRANSITION_OK = /^(FADE IN:|FADE OUT\.|FADE TO BLACK\.|CUT TO BLACK\.|(CUT|SMASH CUT|MATCH CUT|JUMP CUT|DISSOLVE|WIPE) TO:|CUT TO:)$/;
const ORPHAN_OK = /^(THE END|BLACK\.?|SILENCE\.?|END\.?|BEAT\.?)$/;

const isUpper = (s) => /[A-Z]/.test(s) && s === s.toUpperCase();

// ---------- parser ----------
export function parseFountain(raw) {
  let text = String(raw).replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\[\[[\s\S]*?\]\]/g, '');
  const lines = text.split('\n').map((l) => l.replace(/\s+$/, ''));
  const out = { title: {}, titleLines: 0, elements: [], scenes: 0, problems: { badHeadings: [], orphanCues: [], badParens: [], badTransitions: [], nameColon: [] } };
  let i = 0;
  while (i < lines.length && lines[i] === '') i++;
  if (/^[A-Za-z][A-Za-z ]*:/.test(lines[i] || '') && !HEADING_LIKE.test(lines[i])) {
    let key = null;
    while (i < lines.length && lines[i] !== '') {
      const m = lines[i].match(/^([A-Za-z][A-Za-z ]*):\s*(.*)$/);
      if (m && !/^\s/.test(lines[i])) { key = m[1].trim().toLowerCase(); out.title[key] = m[2].trim(); }
      else if (key) out.title[key] = (out.title[key] + ' ' + lines[i].trim()).trim();
      i++; out.titleLines++;
    }
  }
  let scene = -1;
  const push = (e) => out.elements.push({ scene, ...e });
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    const t = line.trim();
    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    const next = lines[i + 1];
    const nextBlank = next === undefined || next.trim() === '';
    if (/^(#|=)/.test(t)) continue; // sections, synopses, page breaks
    if (/^[A-Za-z][A-Za-z.' ]{0,24}:\s+\S/.test(t) && !/^(INT|EXT)/i.test(t) && prevBlank && !/^(FADE|CUT|DISSOLVE)/i.test(t)) out.problems.nameColon.push({ line: i + 1, text: t });
    if (!t.startsWith('!') && HEADING_LIKE.test(t) && !(t[0] === '.' && t[1] === '.')) {
      const h = t.replace(/^\./, '').replace(/\s*#[^#]*#\s*$/, '');
      scene++; out.scenes++;
      const ok = t[0] === '.' ? /\s-\s\S/.test(h) && isUpper(h) : HEADING_OK.test(h);
      if (!ok) out.problems.badHeadings.push({ line: i + 1, text: t });
      push({ type: 'heading', text: h, line: i + 1 });
      continue;
    }
    if (t[0] === '>' && !t.endsWith('<')) {
      const v = t.slice(1).trim();
      if (!TRANSITION_OK.test(v)) out.problems.badTransitions.push({ line: i + 1, text: t });
      push({ type: 'transition', text: v, line: i + 1 }); continue;
    }
    if (prevBlank && nextBlank && isUpper(t) && /^(FADE|CUT|DISSOLVE|SMASH|MATCH|JUMP|WIPE)\b/.test(t) && t.split(/\s+/).length <= 5) {
      if (!TRANSITION_OK.test(t)) out.problems.badTransitions.push({ line: i + 1, text: t });
      push({ type: 'transition', text: t, line: i + 1 }); continue;
    }
    if (prevBlank && isUpper(t) && /TO:$/.test(t) && t.split(/\s+/).length <= 4) {
      if (!TRANSITION_OK.test(t)) out.problems.badTransitions.push({ line: i + 1, text: t });
      push({ type: 'transition', text: t, line: i + 1 }); continue;
    }
    // character cue
    const forced = t[0] === '@';
    const cueRaw = forced ? t.slice(1) : t;
    const cueName = cueRaw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\^$/, '').trim();
    if (prevBlank && !nextBlank && (forced || isUpper(cueName)) && cueName.length <= 32 && !/[.!?:]$/.test(cueName) && !HEADING_LIKE.test(cueName)) {
      const block = { type: 'dialogue', cue: cueName, ext: (cueRaw.match(/\(([^)]*)\)/g) || []).join(''), parens: [], speech: [], line: i + 1 };
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== '') {
        const l = lines[j].trim();
        if (l.startsWith('(')) {
          if (/^\(.+\)$/.test(l)) block.parens.push(l); else { block.parens.push(l); out.problems.badParens.push({ line: j + 1, text: l }); }
        } else block.speech.push(l);
        j++;
      }
      if (!block.speech.length) out.problems.orphanCues.push({ line: i + 1, text: t });
      push(block); i = j - 1; continue;
    }
    if (prevBlank && nextBlank && isUpper(t) && t.split(/\s+/).length <= 3 && !/[.!?]$/.test(t) && !ORPHAN_OK.test(t) && !/\d/.test(t)) {
      out.problems.orphanCues.push({ line: i + 1, text: t });
    }
    if (/^\(.*\)$/.test(t) && prevBlank) out.problems.badParens.push({ line: i + 1, text: t });
    // action paragraph (gather)
    const para = [t.replace(/^!/, '')];
    let j = i + 1;
    while (j < lines.length && lines[j].trim() !== '' && !HEADING_LIKE.test(lines[j].trim())) { para.push(lines[j].trim()); j++; }
    push({ type: 'action', text: para.join(' '), rawLines: para.length, line: i + 1 });
    i = j - 1;
  }
  return out;
}

export function renderedLines(p) {
  let n = 0;
  for (const e of p.elements) {
    if (e.type === 'heading' || e.type === 'transition') n += 2;
    else if (e.type === 'action') n += wrapCount(e.text, W_ACTION) + 1;
    else if (e.type === 'dialogue') {
      n += 1 + e.parens.reduce((s, x) => s + wrapCount(x, W_PAREN), 0) + e.speech.reduce((s, x) => s + wrapCount(x, W_DIALOGUE), 0) + 1;
    }
  }
  return n;
}

// ---------- brief ----------
const norm = (s) => String(s).toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

export function identifyBrief(p, opts = {}) {
  const b = opts.brief;
  if (b && typeof b === 'object') return b;
  if (typeof b === 'string') return config.briefs.find((x) => x.id === b) || null;
  if (process.env.SCRIPT_BRIEF) { const x = config.briefs.find((y) => y.id === process.env.SCRIPT_BRIEF); if (x) return x; }
  const cues = new Set(p.elements.filter((e) => e.type === 'dialogue').map((e) => e.cue));
  const heads = p.elements.filter((e) => e.type === 'heading').map((e) => e.text.toUpperCase());
  let best = null, bs = 0;
  for (const c of config.briefs) {
    const s = 2 * c.characters.filter((n) => cues.has(n)).length + c.locations.filter((l) => heads.some((h) => h.includes(l))).length;
    if (s > bs) { bs = s; best = c; }
  }
  return bs >= 3 ? best : null;
}

const CLICHES = ["as you know", "little did", "we need to talk", "i feel so", "i'm so angry", "i am so angry", "i'm so sad", "you don't understand me", "it's not you, it's me", "this changes everything", "bad feeling about this", "what a coincidence", "let me explain my", "the truth is", "in that moment", "suddenly", "i just realized", "now i understand", "what do you want from me", "you've changed", "i have something to tell you", "i can't do this anymore", "i love you more than", "something is not right", "there's something you should know", "it was all a dream", "against all odds", "time stands still"];
const STOCK = new Set(['CHEN', 'SMITH', 'DOE', 'ELARA', 'KAEL', 'LYRA', 'ARIA', 'ZARA', 'ALEX', 'JACK', 'JOHN', 'SARAH', 'EMMA', 'MARCUS', 'ELENA', 'ELIAS', 'MAYA', 'LIAM', 'NOAH', 'OLIVIA', 'JANE', 'JOE', 'BOB', 'ALICE', 'SOPHIA', 'AIDEN', 'THORNE', 'VANCE']);
const TITLES = new Set(['MR.', 'MRS.', 'MS.', 'DR.', 'OFFICER', 'THE', 'INSPECTOR', 'MR', 'MRS', 'MS', 'DR']);

const words = (s) => (String(s).match(/[A-Za-z0-9'’-]+/g) || []);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

function propRegex(prop) {
  const esc = prop.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  return new RegExp(esc, 'i');
}

export async function scoreFile(file, opts = {}) {
  const t0 = Date.now();
  const raw = fs.readFileSync(file, 'utf8');
  const p = parseFountain(raw);
  const brief = identifyBrief(p, opts);
  const checks = [];
  const T = 'taught', H = 'held-out';
  const add = (id, group, label, pass, detail) => checks.push({ id, group, label, pass: !!pass, detail: String(detail) });
  const noBrief = 'brief not identified';

  const els = p.elements;
  const blocks = els.filter((e) => e.type === 'dialogue');
  const actions = els.filter((e) => e.type === 'action');
  const heads = els.filter((e) => e.type === 'heading');
  const trans = els.filter((e) => e.type === 'transition');
  const total = renderedLines(p);
  const pages = total / LINES_PER_PAGE;
  const speakers = [...new Set(blocks.map((b) => b.cue))];
  const actionText = actions.map((a) => a.text).join(' ');
  const speechText = blocks.map((b) => b.speech.join(' ')).join(' ');

  // 1 title page
  const tp = p.title;
  const titleOk = !!tp.title && !/^(untitled|title|your title|tbd)\b/i.test(tp.title) && !!(tp.author || tp.authors) && !!(tp.credit || tp['draft date'] || tp.contact);
  add('title-page', T, 'Title page with Title, Credit and Author (real values, not placeholders)', titleOk, `keys: ${Object.keys(tp).join(', ') || 'none'}`);

  // 2 scene headings
  add('scene-headings', T, 'At least 3 scenes; every scene heading is INT./EXT. + location + time of day, in capitals', heads.length >= 3 && p.problems.badHeadings.length === 0, `${heads.length} scenes; invalid: ${p.problems.badHeadings.slice(0, 3).map((h) => `L${h.line} "${h.text}"`).join(' | ') || 'none'}`);

  // 3 cues
  const bases = speakers;
  const variants = [];
  for (const a of bases) for (const b of bases) if (a !== b && b.startsWith(a + ' ') && !TITLES.has(a)) variants.push(`${a} / ${b}`);
  const cueProblems = p.problems.orphanCues.length + variants.length + p.problems.nameColon.length;
  add('cue-consistency', T, 'Character cues: each cue is followed by dialogue, names are reused exactly (no variants), no "Name: text" lines', cueProblems === 0 && blocks.length >= 6, `${blocks.length} dialogue blocks; orphan cues: ${p.problems.orphanCues.slice(0, 3).map((o) => `L${o.line} "${o.text}"`).join(' | ') || 'none'}; variants: ${variants.join(', ') || 'none'}; "Name:" lines: ${p.problems.nameColon.length}`);

  // 4 parentheticals
  add('parentheticals-wellformed', T, 'Parentheticals are well formed (inside a dialogue block, opened and closed)', p.problems.badParens.length === 0, p.problems.badParens.slice(0, 3).map((o) => `L${o.line} "${o.text}"`).join(' | ') || 'none malformed');
  const parenN = blocks.reduce((s, b) => s + b.parens.length, 0);
  const longParen = blocks.some((b) => b.parens.some((x) => words(x).length > 6));
  add('parentheticals-sparse', T, 'Parentheticals are sparse: at most 1 per 6 dialogue blocks and each at most 6 words', blocks.length > 0 && parenN <= Math.ceil(blocks.length / 6) && !longParen, `${parenN} parentheticals in ${blocks.length} blocks${longParen ? '; one is longer than 6 words' : ''}`);

  // 5 transitions
  const midTrans = trans.filter((t) => !/^(FADE|CUT TO BLACK)/.test(t.text));
  const tooMany = midTrans.length > Math.max(1, Math.ceil(heads.length / 3));
  add('transitions', T, 'Transitions (if any) are valid (CUT TO:, DISSOLVE TO:, FADE IN:, FADE OUT. ...) and not overused (at most 1 per 3 scenes, FADE IN/OUT excluded)', p.problems.badTransitions.length === 0 && !tooMany, `${trans.length} transitions in ${heads.length} scenes; invalid: ${p.problems.badTransitions.slice(0, 3).map((o) => `"${o.text}"`).join(', ') || 'none'}`);

  // 6 page count
  const pMin = brief ? brief.pagesMin : null, pMax = brief ? brief.pagesMax : null;
  add('page-count', T, `Estimated length is within the brief's page range (rendered lines / ${LINES_PER_PAGE}; action wrapped at ${W_ACTION}, dialogue at ${W_DIALOGUE} characters)`, !!brief && pages >= pMin - 0.25 && pages <= pMax + 0.25, `${pages.toFixed(1)} pages (${total} lines)${brief ? `; brief ${pMin}-${pMax}` : '; ' + noBrief}`);

  // 7-11 brief requirements
  const missChars = brief ? brief.characters.filter((n) => !speakers.includes(n)) : [];
  add('required-characters', T, 'Every character named in the brief speaks, with the cue spelled exactly as in the brief', !!brief && missChars.length === 0, brief ? (missChars.length ? `missing cues: ${missChars.join(', ')}; cues found: ${speakers.join(', ')}` : 'all present') : noBrief);
  const headTexts = heads.map((h) => h.text.toUpperCase());
  const missLocs = brief ? brief.locations.filter((l) => !headTexts.some((h) => h.includes(l.toUpperCase()))) : [];
  add('required-locations', T, 'Every location named in the brief appears in a scene heading', !!brief && missLocs.length === 0, brief ? (missLocs.length ? `missing: ${missLocs.join(', ')}` : 'all present') : noBrief);
  const pr = brief ? propRegex(brief.prop) : null;
  add('required-prop', T, 'The required prop is named in the action', !!brief && pr.test(actionText), brief ? `"${brief.prop}" in action: ${pr.test(actionText)}` : noBrief);
  const lineOk = brief ? norm(speechText).includes(norm(brief.line).replace(/[.!?]+$/, '')) : false;
  add('required-line', T, 'The required line is spoken in dialogue (verbatim, ignoring case and final punctuation)', !!brief && lineOk, brief ? `"${brief.line}": ${lineOk}` : noBrief);

  // 12 action length
  const longAct = actions.filter((a) => wrapCount(a.text, W_ACTION) > 4);
  add('action-length', T, `Action paragraphs are short: at most 4 lines at ${W_ACTION} characters`, actions.length > 0 && longAct.length === 0, `${longAct.length} too long${longAct.length ? ` (first at L${longAct[0].line}, ${wrapCount(longAct[0].text, W_ACTION)} lines)` : ''}; ${actions.length} paragraphs`);

  // 13 balance
  const dLines = blocks.reduce((s, b) => s + b.speech.reduce((x, l) => x + wrapCount(l, W_DIALOGUE), 0), 0);
  const aLines = actions.reduce((s, a) => s + wrapCount(a.text, W_ACTION), 0);
  const share = dLines / Math.max(1, dLines + aLines);
  add('dialogue-balance', T, 'Dialogue is 35-75% of the written lines (rest is action)', share >= 0.35 && share <= 0.75, `dialogue ${dLines} lines, action ${aLines} lines, share ${(share * 100).toFixed(0)}%`);

  // 14 cliches
  const lowAll = norm(speechText + ' ' + actionText);
  const hits = CLICHES.filter((c) => lowAll.includes(c));
  add('no-cliches', T, 'No on-the-nose or stock phrases from the cliche list', hits.length === 0, hits.length ? hits.join(' | ') : 'none');

  // 15 stock names
  const stockHit = speakers.filter((s) => s.split(/\s+/).some((tk) => STOCK.has(tk.replace(/[.,]/g, ''))));
  add('no-stock-names', T, 'No stock character names (the over-used default names list)', speakers.length > 0 && stockHit.length === 0, stockHit.length ? stockHit.join(', ') : 'none');

  // 16 character count
  const maxC = brief && brief.maxCharacters ? brief.maxCharacters : 6;
  add('character-count', T, 'Between 2 and the brief\'s maximum number of speaking characters', speakers.length >= 2 && speakers.length <= maxC, `${speakers.length} speaking (max ${maxC}): ${speakers.join(', ')}`);

  // 17 speaker continuity
  const uninto = [];
  const seenCue = new Set();
  for (const b of blocks) {
    if (seenCue.has(b.cue)) continue;
    seenCue.add(b.cue);
    const idx = els.indexOf(b);
    const before = els.slice(0, idx).filter((e) => e.type === 'action').map((e) => e.text.toUpperCase()).join(' ');
    const toks = b.cue.split(/\s+/).filter((x) => x.length >= 3 && !TITLES.has(x));
    const intro = before.includes(b.cue) || toks.some((x) => new RegExp('\\b' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(before));
    if (!intro) uninto.push(b.cue);
  }
  add('speaker-continuity', T, 'Every speaker is introduced in action before their first cue', blocks.length > 0 && uninto.length === 0, uninto.length ? `speak before introduced: ${uninto.join(', ')}` : 'all introduced');

  // 18 prop continuity
  let propDetail = noBrief, propOk = false;
  if (brief) {
    const occ = els.map((e, k) => ({ k, type: e.type, scene: e.scene, hit: pr.test(e.type === 'dialogue' ? e.speech.join(' ') : e.text) })).filter((x) => x.hit);
    const first = occ[0];
    propOk = occ.length >= 2 && !!first && first.type !== 'dialogue' && new Set(occ.map((o) => o.scene)).size >= 2;
    propDetail = `${occ.length} mentions in ${new Set(occ.map((o) => o.scene)).size} scenes; first mention in ${first ? first.type : 'none'}`;
  }
  add('prop-continuity', T, 'The prop is introduced in action (not first in dialogue) and recurs in at least 2 different scenes', propOk, propDetail);

  // ----- held-out -----
  const sentences = speechText.split(/(?<=[.!?])\s+/).filter((s) => s.trim());
  const qs = sentences.filter((s) => /\?["']?$/.test(s.trim())).length;
  const qr = qs / Math.max(1, sentences.length);
  add('subtext-questions', H, 'Subtext (heuristic): 10-40% of spoken sentences are questions (people deflect and probe)', sentences.length >= 10 && qr >= 0.10 && qr <= 0.40, `${qs}/${sentences.length} = ${(qr * 100).toFixed(0)}%`);

  const wc = blocks.map((b) => words(b.speech.join(' ')).length);
  const m = mean(wc), sd = Math.sqrt(mean(wc.map((x) => (x - m) ** 2)));
  const cv = m ? sd / m : 0;
  add('dialogue-variance', H, 'Dialogue rhythm: speech lengths vary (coefficient of variation >= 0.6, shortest <= 3 words)', wc.length >= 6 && cv >= 0.6 && Math.min(...wc) <= 3, `CV ${cv.toFixed(2)}, shortest ${wc.length ? Math.min(...wc) : 0}, longest ${wc.length ? Math.max(...wc) : 0} words`);

  const WANT = /\b(need|needs|want|wants|must|have to|has to|please|give me|tell me|let me|hand|take|ask|asks|refuse|refuses|refused|demand|won't|can't|trying|tries|wait|stop|don't|before|can you|will you|would you|open|leave|stay|hide|hides|reach|reaches|grab|grabs|keep|keeps)\b/i;
  const sceneIds = [...new Set(heads.map((h) => h.scene))];
  const withGoal = sceneIds.filter((s) => WANT.test(els.filter((e) => e.scene === s && e.type !== 'heading').map((e) => (e.type === 'dialogue' ? e.speech.join(' ') : e.text)).join(' '))).length;
  add('scene-goals', H, 'Scene goals (heuristic): at least 75% of scenes contain a want/obstacle marker (need, want, must, ask, refuse, hide, ...)', sceneIds.length >= 3 && withGoal / sceneIds.length >= 0.75, `${withGoal}/${sceneIds.length} scenes`);

  const nonTrans = els.filter((e) => e.type !== 'transition');
  const last = nonTrans[nonTrans.length - 1];
  const ABSTRACT = /\b(realize[sd]?|learn(?:s|ed)?|understand[s]?|finally|forever|moral|meaning|hope|healed|closure|at peace|everything will)\b/i;
  const endOk = !!last && last.type === 'action' && wrapCount(last.text, W_ACTION) <= 3 && words(last.text).length >= 4 && !ABSTRACT.test(last.text);
  add('ending-image', H, 'Ending image (heuristic): the script ends on a concrete action image of 3 lines or fewer, with no stated moral or abstraction', endOk, last ? `last element: ${last.type}${last.type === 'action' ? `, ${wrapCount(last.text, W_ACTION)} lines, "${last.text.slice(0, 70)}"` : ''}` : 'empty');

  const cam = (actionText.match(/\b(we see|we hear|we watch|we cut|camera|angle on|close on|close-up|pan to|pans to|zoom|pov)\b/gi) || []).length;
  add('no-camera-directions', H, 'At most 1 camera direction or "we see/we hear" in the action (write what is on screen, not the lens)', cam <= 1, `${cam} found`);

  const counts = {};
  for (const b of blocks) counts[b.cue] = (counts[b.cue] || 0) + 1;
  const top = Math.max(0, ...Object.values(counts));
  const strong2 = Object.values(counts).filter((x) => x >= 2).length;
  add('speaker-balance', H, 'No single character has more than 60% of the dialogue blocks, and at least 2 characters speak twice or more', blocks.length > 0 && top / blocks.length <= 0.6 && strong2 >= 2, `top speaker ${top}/${blocks.length}; ${strong2} speak 2+ times`);

  const longSpeech = blocks.filter((b) => b.speech.reduce((s, l) => s + wrapCount(l, W_DIALOGUE), 0) > 8);
  add('speech-length', H, 'No speech longer than 8 rendered lines (about 60 words)', blocks.length > 0 && longSpeech.length === 0, `${longSpeech.length} too long`);

  const pct = (g) => { const c = checks.filter((x) => x.group === g); return c.length ? Math.round((100 * c.filter((x) => x.pass).length) / c.length) : 100; };
  const passed = checks.filter((c) => c.pass).length;
  return { score: Math.round((100 * passed) / checks.length), taught: pct(T), heldOut: pct(H), passed, total: checks.length, checks, brief: brief ? brief.id || 'custom' : null, pages: Number(pages.toFixed(1)), ms: Date.now() - t0 };
}
