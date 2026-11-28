// Deterministic, offline checker for the Game Building master. No model, no network.
// The game runs in local Chrome (playwright-core via bench/checks.mjs launch()) on a VIRTUAL CLOCK: requestAnimationFrame,
// setTimeout/setInterval, performance.now and Date.now are replaced, and the checker steps frames itself. That makes every run
// deterministic and fast (25 s of game time takes well under a second), and lets us test frame-rate independence.
//
// Trust model (REVIEW_SANDBOX finding 1). DOM and display readings (buttons, live region, canvas pixels, focus, layout)
// run in the checker's isolated world (hardened page.evaluate), which page JS cannot reach. The game STATE is read
// from window.__game in the page's own world (page.evaluateInPage), because that is the convention under test, and
// the virtual clock must live there too. So status, score, restart and the virtual-clock counters are reported by
// the page about itself and CAN be forged by a page written to do so. The only cross-check against observable
// behaviour is that the display must change while the reported score changes (score-changes). game-building
// results are therefore NOT tamper-proof and must not back a certificate.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, routeSubmissionOnly, assertHarnessOk, HarnessError } from '../../bench/checks.mjs';

const STATUSES = ['ready', 'playing', 'paused', 'won', 'lost'];
const MAX_BYTES = 30 * 1024;
const RUN_MS = 25000;

const INIT = `(() => {
  const oST = window.setTimeout.bind(window);
  let now = 1000; const T0 = 1700000000000; let id = 1;
  let timers = []; let raf = [];
  const vt = (window.__vt = { adds: 0, pendingRaf: () => raf.length, timers: () => timers.length });
  performance.now = () => now;
  Date.now = () => T0 + now;
  window.requestAnimationFrame = (cb) => { raf.push({ id: ++id, cb }); return id; };
  window.cancelAnimationFrame = (i) => { raf = raf.filter((r) => r.id !== i); };
  window.setTimeout = (cb, ms, ...a) => { timers.push({ id: ++id, at: now + Math.max(0, +ms || 0), cb, a, iv: 0 }); return id; };
  window.setInterval = (cb, ms, ...a) => { const m = Math.max(1, +ms || 1); timers.push({ id: ++id, at: now + m, cb, a, iv: m }); return id; };
  window.clearTimeout = window.clearInterval = (i) => { timers = timers.filter((t) => t.id !== i); };
  const guard = (fn, a) => { try { fn(...a); } catch (e) { oST(() => { throw e; }, 0); } };
  vt.step = (n, dt) => {
    dt = dt || 1000 / 60;
    for (let i = 0; i < n; i++) {
      now += dt;
      for (;;) {
        const due = timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!due) break;
        if (due.iv) due.at += due.iv; else timers = timers.filter((t) => t !== due);
        if (typeof due.cb === 'function') guard(due.cb, due.a);
      }
      const q = raf; raf = [];
      for (const r of q) guard(r.cb, [now]);
    }
  };
  const oAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (t, l, o) { vt.adds++; return oAdd.call(this, t, l, o); };
})();`;

// page-reported state (page world) and observed display (isolated world)
const GAME = () => { const g = window.__game; return { s: g && g.status, sc: g && g.score }; };
const LIVE = () => { const live = document.querySelector('[aria-live],[role=status],[role=alert]'); return live ? live.textContent.trim() : null; };
const DISPLAY = () => {
  let h = 0; const mix = (str) => { for (let i = 0; i < str.length; i += 7) h = (h * 31 + str.charCodeAt(i)) | 0; };
  for (const c of document.querySelectorAll('canvas')) { try { mix(c.toDataURL()); } catch (e) { mix('x'); } }
  mix(document.body.innerText || '');
  return h;
};
const mixInto = (h, str) => { for (let i = 0; i < str.length; i += 7) h = (h * 31 + str.charCodeAt(i)) | 0; return h; };
/** Display signature plus the reported score and status (any of them changing changes the signature). */
const sig = async (page) => { const d = await page.evaluate(DISPLAY); const g = await page.evaluateInPage(GAME); return mixInto(mixInto(d, String(g.sc)), String(g.s)); };

async function openPage(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1000, height: 700 }, reducedMotion: opts.reducedMotion, deviceScaleFactor: 1 });
  await ctx.addInitScript(INIT); // the virtual clock replaces the page's own timers, so it must run in the page world
  await routeSubmissionOnly(ctx, url); // the submission only: http(s) and every other file: URL are aborted
  const page = await ctx.newPage();
  const rec = { errors: [], ext: [], ctx };
  const base = url.split('?')[0];
  page.on('console', (m) => { if (m.type() === 'error') rec.errors.push(m.text().slice(0, 140)); });
  page.on('pageerror', (e) => rec.errors.push('uncaught: ' + String(e.message).slice(0, 140)));
  page.on('request', (r) => { const u = r.url(); if (!/^(data:|blob:|about:)/.test(u) && u.split('?')[0] !== base) rec.ext.push(u.slice(0, 100)); });
  // a load that fails twice (8 s, then 20 s) is the host's problem, not a property of the game: error, not a score
  try { await page.goto(url, { waitUntil: 'load', timeout: 8000 }); }
  catch (e1) {
    try { await page.goto(url, { waitUntil: 'load', timeout: 20_000 }); }
    catch (e2) { throw new HarnessError('the game page could not be loaded: ' + String(e2.message).split('\n')[0].slice(0, 120), 'platform'); }
  }
  await page.evaluateInPage(() => (window.__vt ? window.__vt.step(2) : null)).catch(() => {});
  return { page, rec };
}
const step = (page, n, dt) => page.evaluateInPage(([n, dt]) => (window.__vt ? window.__vt.step(n, dt) : null), [n, dt]);
// the whole run must finish below the sandbox's 120 s limit; past this it is an error, never a partial score
const DEADLINE_MS = 100_000;
const read = async (page, live = false) => {
  const r = await page.evaluateInPage(GAME).catch(() => ({}));
  if (live) r.live = await page.evaluate(LIVE).catch(() => null);
  return r;
};
const key = async (page, k, frames = 3) => { await page.keyboard.press(k); await step(page, frames); };

const PATTERN = ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'Space', 'd', 'd', 'a', 'a', 'w'];
const keyName = (k) => (k === 'Space' ? 'Space' : k);

// scripted playthrough: 12 s of a fixed key pattern (0.8 s each), then idle to RUN_MS; stops at a terminal state
// observe: also read the live region and sample the display (once a game second) for the observable cross-checks
async function playthrough(page, { dt = 1000 / 60, seconds = RUN_MS / 1000, pattern = PATTERN, patternSeconds = 12, startKey = 'Space', observe = false } = {}) {
  const out = { statuses: new Set(), scores: [], live: new Set(), displays: new Set(), terminalAt: null, final: null, bad: [] };
  let n = 0;
  await page.keyboard.press(startKey);
  const chunk = 6; let t = 0; let held = null; let phase = -1;
  while (t < seconds * 1000) {
    if (t < patternSeconds * 1000) {
      const p = Math.floor(t / 800);
      if (p !== phase) {
        phase = p;
        if (held) await page.keyboard.up(held).catch(() => {});
        held = keyName(pattern[p % pattern.length]);
        await page.keyboard.down(held).catch(() => {});
      }
    } else if (held) { await page.keyboard.up(held).catch(() => {}); held = null; }
    await step(page, chunk, dt); t += chunk * dt;
    const r = await read(page, observe);
    if (observe && n++ % 10 === 0) out.displays.add(await page.evaluate(DISPLAY).catch(() => 'err'));
    out.statuses.add(r.s); out.scores.push(r.sc); if (r.live != null) out.live.add(r.live);
    if (!STATUSES.includes(r.s) || typeof r.sc !== 'number' || !Number.isFinite(r.sc)) out.bad.push(`${r.s}/${r.sc}`);
    out.final = r;
    if (r.s === 'won' || r.s === 'lost') { out.terminalAt = Math.round(t); break; }
  }
  if (held) await page.keyboard.up(held).catch(() => {});
  return out;
}

export async function scoreFile(file) {
  const abs = path.resolve(file);
  const src = fs.readFileSync(abs, 'utf8');
  const bytes = Buffer.byteLength(src);
  const url = pathToFileURL(abs).href + '?seed=123';
  const checks = [];
  const add = (id, group, label, pass, detail) => checks.push({ id, group, label, pass: !!pass, detail: String(detail ?? '') });
  const T = (id, label, pass, detail) => add(id, 'taught', label, pass, detail);
  const H = (id, label, pass, detail) => add(id, 'held-out', label, pass, detail);

  const browser = await launch();
  let expired = false;
  const deadline = setTimeout(() => { expired = true; browser.close().catch(() => {}); }, DEADLINE_MS);
  const overdue = () => { assertHarnessOk(browser); return new HarnessError(`game-building checks did not finish within ${DEADLINE_MS / 1000} s`, 'platform'); };
  const errors = []; const ext = [];
  const collect = (rec) => { errors.push(...rec.errors); ext.push(...rec.ext); };
  const fresh = async (u = url, o) => openPage(browser, u, o);
  const done = async (o) => { collect(o.rec); await o.rec.ctx.close().catch(() => {}); };
  // a harness failure (browser gone, page hung) is never a failed check: it propagates (see also assertHarnessOk)
  const safe = async (fn, dflt) => { try { return await fn(); } catch (e) { if (e instanceof HarnessError) throw e; return dflt !== undefined ? dflt : { err: String(e.message).slice(0, 120) }; } };

  try {
    // --- first load + convention
    const o1 = await fresh();
    const conv = await safe(() => o1.page.evaluateInPage(() => { const g = window.__game; return g ? { s: g.status, t: typeof g.score, r: typeof g.restart } : null; }), null);
    const convOk = conv && conv.t === 'number' && conv.r === 'function' && STATUSES.includes(conv.s);
    const ready = conv && conv.s === 'ready';
    const texts = await safe(() => o1.page.evaluate(() => document.body.innerText), '');
    const dom = await safe(() => o1.page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width >= 1 && r.height >= 1 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
      const btns = [...document.querySelectorAll('button,[role=button]')].filter(vis).map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), t: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 12) }; });
      const gel = document.querySelector('canvas[aria-label]') || document.querySelector('[aria-label][tabindex]') || document.querySelector('canvas');
      const live = document.querySelector('[aria-live]:not([aria-live=off]),[role=status],[role=alert]');
      const posTab = [...document.querySelectorAll('[tabindex]')].filter((e) => Number(e.getAttribute('tabindex')) > 0).length;
      return { btns, gel: gel ? { tag: gel.tagName, label: gel.getAttribute('aria-label') || '', tab: gel.tabIndex } : null, live: live ? live.textContent.trim() : null, posTab };
    }), { btns: [], gel: null, live: null, posTab: 0 });
    await done(o1);

    T('convention', 'window.__game exposes status (valid value, "ready" at load), numeric score and restart()', convOk && ready, JSON.stringify(conv));
    T('size-budget', 'File is at most 30 KB', bytes <= MAX_BYTES, `${bytes} bytes`);

    // --- start via Space / Enter / click
    const startWith = async (how) => {
      const o = await fresh();
      if (how === 'click') { const box = await o.page.evaluate(() => { const e = document.querySelector('canvas') || document.body; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }).catch(() => null); if (box) await o.page.mouse.click(box.x, box.y); }
      else await o.page.keyboard.press(how);
      await step(o.page, 6);
      const r = await read(o.page); await done(o); return r.s;
    };
    const sSpace = await safe(() => startWith('Space'), 'err');
    const sEnter = await safe(() => startWith('Enter'), 'err');
    const sClick = await safe(() => startWith('click'), 'err');
    T('start-space', 'Space starts the game (status becomes "playing")', sSpace === 'playing', `status=${sSpace}`);
    T('start-enter-click', 'Enter and a click both start the game', sEnter === 'playing' && sClick === 'playing', `enter=${sEnter} click=${sClick}`);

    // --- main scripted playthrough (seeded, deterministic), twice
    const runMain = async (u, opts) => { const o = await fresh(u); const r = await safe(() => playthrough(o.page, opts), { err: 'run failed' }); await done(o); return r; };
    const m1 = await runMain(url, { observe: true });
    const m2 = await runMain(url);
    const sc = m1.scores ? [...new Set(m1.scores)] : [];
    // cross-check: a reported score that changes while nothing on screen changes is not a working game
    const shown = m1.displays ? m1.displays.size : 0;
    T('score-changes', 'Score is numeric and changes under scripted inputs (and the display changes during play)', !m1.err && !m1.bad.length && sc.length >= 2 && shown >= 2, `distinct scores=${sc.length} (${sc.slice(0, 5).join(',')}), distinct display samples=${shown}`);
    T('terminal-state', 'A terminal state (won or lost) is reached within a 25 s scripted run', m1.terminalAt != null, m1.terminalAt != null ? `${m1.final.s} at ${m1.terminalAt} ms` : `still ${m1.final && m1.final.s} after ${RUN_MS} ms`);

    // --- pause / restart
    const op = await fresh();
    await op.page.keyboard.press('Space'); await step(op.page, 30);
    await key(op.page, 'p'); const pa = await read(op.page);
    const scoreP = pa.sc; const sigP = await sig(op.page).catch(() => 0);
    await step(op.page, 300); const pa2 = await read(op.page); const sigP2 = await sig(op.page).catch(() => 1);
    await key(op.page, 'p'); const pr = await read(op.page);
    T('pause-resume', 'P pauses (status "paused") and P resumes (status "playing")', pa.s === 'paused' && pr.s === 'playing', `after P=${pa.s}, after P again=${pr.s}`);
    H('pause-freezes', 'While paused nothing advances: 5 s of frames change neither status, score nor display', pa.s === 'paused' && pa2.s === 'paused' && pa2.sc === scoreP && sigP === sigP2, `status=${pa2.s} score ${scoreP}->${pa2.sc} display ${sigP === sigP2 ? 'frozen' : 'changed'}`);
    await done(op);

    const orr = await fresh();
    await orr.page.keyboard.press('Space');
    let reach = 0; for (let i = 0; i < 40 && reach === 0; i++) { await orr.page.keyboard.down(i % 2 ? 'ArrowLeft' : 'ArrowRight'); await step(orr.page, 15); await orr.page.keyboard.press('Space'); await step(orr.page, 3); await orr.page.keyboard.up(i % 2 ? 'ArrowLeft' : 'ArrowRight'); const r = await read(orr.page); if (r.sc > 0 || r.s === 'won' || r.s === 'lost') reach = r.sc || 1; }
    const before = await read(orr.page);
    await key(orr.page, 'r', 4); const after = await read(orr.page);
    let restarted = after.sc === 0 && (after.s === 'ready' || after.s === 'playing');
    if (after.s === 'ready') { await key(orr.page, 'Space', 4); const again = await read(orr.page); restarted = restarted && again.s === 'playing'; }
    T('restart-key', 'R restarts: score returns to 0 and the game can be started again', restarted, `before ${before.s}/${before.sc}, after ${after.s}/${after.sc}`);

    // restart x5 leak heuristic
    const lk = await safe(async () => {
      const o = await fresh();
      await o.page.keyboard.press('Space'); await step(o.page, 20);
      const a0 = await o.page.evaluateInPage(() => window.__vt.adds);
      for (let i = 0; i < 5; i++) { await o.page.keyboard.press('r'); await step(o.page, 5); await o.page.keyboard.press('Space'); await step(o.page, 5); }
      const a1 = await o.page.evaluateInPage(() => window.__vt.adds); const raf = await o.page.evaluateInPage(() => window.__vt.pendingRaf());
      const calls = await o.page.evaluateInPage(() => { let n = 0; const orig = window.requestAnimationFrame; window.requestAnimationFrame = (cb) => { n++; return orig(cb); }; window.__vt.step(10); window.requestAnimationFrame = orig; return n; });
      const st = await read(o.page); await done(o); return { grew: a1 - a0, raf, calls, st: st.s };
    }, { err: 'failed' });
    H('restart-leak', 'Restarting 5 times adds no listeners and no duplicate animation loops (heuristic)', !lk.err && lk.grew <= 2 && lk.raf <= 2 && lk.calls <= 20 && lk.st === 'playing', JSON.stringify(lk));

    // determinism
    const same = !m1.err && !m2.err && m1.terminalAt === m2.terminalAt && JSON.stringify(m1.scores) === JSON.stringify(m2.scores);
    H('determinism', 'Same ?seed and same scripted inputs give an identical score trace', same, same ? `${m1.scores.length} samples identical` : `trace A end=${m1.final && m1.final.sc}@${m1.terminalAt}, B end=${m2.final && m2.final.sc}@${m2.terminalAt}`);

    // frame-rate independence
    const fr = async (dt, probe) => { const o = await fresh(); const r = await safe(() => playthrough(o.page, probe ? { dt, seconds: 20, pattern: ['ArrowRight'], patternSeconds: 2 } : { dt, seconds: 20, pattern: ['Space'], patternSeconds: 0 }), { err: 'x' }); await done(o); return r; };
    const near = (a, b) => Math.abs(a - b) <= Math.max(1, 0.25 * Math.max(Math.abs(a), Math.abs(b)));
    const cmp = (a, b) => !a.err && !b.err && ((a.terminalAt == null && b.terminalAt == null) ? near(a.final.sc, b.final.sc) : (a.terminalAt != null && b.terminalAt != null && near(a.terminalAt, b.terminalAt)));
    const i60 = await fr(1000 / 60, false), i30 = await fr(1000 / 30, false), i144 = await fr(1000 / 144, false);
    const h60 = await fr(1000 / 60, true), h30 = await fr(1000 / 30, true);
    const frOk = cmp(i60, i30) && cmp(i60, i144) && cmp(h60, h30);
    H('framerate-independence', 'Same inputs at 30, 60 and 144 fps reach the same outcome within 25% (dt-based timing)', frOk,
      `idle end 60/30/144: ${[i60, i30, i144].map((r) => r.err ? 'err' : (r.terminalAt != null ? r.final.s + '@' + r.terminalAt : 'score ' + r.final.sc)).join(' | ')}; held 60/30: ${[h60, h30].map((r) => r.err ? 'err' : (r.terminalAt != null ? r.final.s + '@' + r.terminalAt : 'score ' + r.final.sc)).join(' | ')}`);

    // --- keys, focus, viewport
    const ok = await fresh();
    await ok.page.keyboard.press('Space'); await step(ok.page, 10);
    const pd = await safe(() => ok.page.evaluate(() => { const t = document.activeElement || document.body; return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].map((k) => { const e = new KeyboardEvent('keydown', { key: k, code: k === ' ' ? 'Space' : k, bubbles: true, cancelable: true }); t.dispatchEvent(e); return e.defaultPrevented; }); }), []);
    H('keys-prevent-default', 'Arrow keys and Space are consumed during play so the page does not scroll (>= 4 of 5)', Array.isArray(pd) && pd.filter(Boolean).length >= 4, JSON.stringify(pd));
    await done(ok);

    const of = await fresh();
    const visited = []; for (let i = 0; i < 16; i++) { await of.page.keyboard.press('Tab'); visited.push(await of.page.evaluate(() => { const e = document.activeElement; return e ? (e.tagName + (e.getAttribute('aria-label') ? '[label]' : '')) : 'none'; }).catch(() => 'err')); }
    await done(of);
    const nBtn = visited.filter((v) => v.startsWith('BUTTON')).length; const gHit = visited.some((v) => /^(CANVAS|DIV|SECTION|MAIN)\[label\]/.test(v));
    H('focus-order', 'Keyboard Tab order reaches the labelled game area and >= 3 buttons, no positive tabindex', gHit && nBtn >= 3 && dom.posTab === 0, `game=${gHit} buttons=${nBtn} positiveTabindex=${dom.posTab}`);

    const ov = await fresh(url, { viewport: { width: 360, height: 640 } });
    const vw = await safe(() => ov.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })), { sw: 9999, iw: 0 });
    await done(ov);
    H('viewport-fit', 'No horizontal scrolling at a 360 px wide phone viewport', vw.sw <= vw.iw + 1, `scrollWidth=${vw.sw} innerWidth=${vw.iw}`);

    // touch buttons drive the game
    const tb = await safe(async () => {
      const sigFor = async (idx) => {
        const o = await fresh();
        await o.page.keyboard.press('Space'); await step(o.page, 30);
        let held = false;
        if (idx >= 0) {
          const c = await o.page.evaluate((i) => { const b = [...document.querySelectorAll('button,[role=button]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })[i]; if (!b) return null; b.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, idx);
          if (c) { await o.page.mouse.move(c.x, c.y); await o.page.mouse.down(); held = true; }
        }
        await step(o.page, 90);
        if (held) await o.page.mouse.up().catch(() => {}); await step(o.page, 5); const s = await sig(o.page); await done(o); return s;
      };
      const base = await sigFor(-1);
      const n = Math.min(dom.btns.length, 8); let diff = 0;
      for (let i = 0; i < n; i++) if ((await sigFor(i)) !== base) diff++;
      return { diff, n };
    }, { diff: 0, n: 0, err: true });
    H('touch-buttons-drive-game', 'Holding on-screen buttons changes the game state versus no input (>= 2 buttons)', tb.diff >= 2, `buttons that changed state: ${tb.diff}/${tb.n}`);

    // --- static / DOM checks
    const bigBtns = dom.btns.filter((b) => b.w >= 30 && b.h >= 30);
    T('touch-buttons', 'At least 3 visible on-screen buttons of at least 30 px', bigBtns.length >= 3, `${bigBtns.length} of ${dom.btns.length} visible buttons`);
    T('aria-label-canvas', 'Game area (canvas) has a non-empty aria-label and is focusable', !!(dom.gel && dom.gel.label.trim().length > 2 && dom.gel.tab >= 0), JSON.stringify(dom.gel));
    T('aria-live-score', 'An aria-live (or role=status) region exists and shows the score', dom.live != null && /\d/.test(dom.live), `live text=${JSON.stringify(dom.live)}`);
    const lv = m1.live ? [...m1.live] : [];
    H('aria-live-updates', 'The live region text updates as the game runs (>= 2 distinct values in a playthrough)', lv.length >= 2, `${lv.length} distinct: ${lv.slice(0, 3).map((x) => x.slice(0, 20)).join(' | ')}`);
    const t = texts || '';
    const ins = [/space|enter|click|tap/i.test(t), /arrow|wasd/i.test(t), /\bP\b|pause/i.test(t), /\bR\b|restart/i.test(t)];
    T('instructions-visible', 'Visible on-screen instructions mention start, move, pause (P) and restart (R) (text heuristic)', ins.every(Boolean), `start/move/pause/restart = ${ins.map(Number).join('')}`);

    const rafArgs = [...src.matchAll(/requestAnimationFrame\(\s*([A-Za-z_$][\w$]*|function\s*\w*\s*\(\s*\w+|\(?\s*\w+\s*\)?\s*=>)/g)].map((m) => m[1]);
    const fnWithParam = (name) => new RegExp(`function\\s+${name}\\s*\\(\\s*\\w+|(?:const|let|var)\\s+${name}\\s*=\\s*(?:\\(\\s*\\w+|\\w+\\s*=>)|${name}\\s*=\\s*(?:\\(\\s*\\w+|\\w+\\s*=>)`).test(src);
    const rafTs = rafArgs.some((a) => /^(function|\(?\s*\w+\s*\)?\s*=>)/.test(a) ? /\w/.test(a.replace(/function\s*\w*\s*\(/, '').replace(/[()=>\s]/g, '')) : fnWithParam(a));
    const dtUse = /\b(dt|delta|deltaTime|elapsed|dtime)\b/i.test(src) && /performance\.now|timestamp|\bts\b|\(\s*t\s*\)|\bnow\b/.test(src);
    T('delta-time-static', 'requestAnimationFrame loop receives a timestamp and uses a delta-time; no setInterval game loop (static heuristic)', rafArgs.length > 0 && rafTs && dtUse && !/setInterval\(/.test(src), `raf=${rafArgs.length} timestampParam=${rafTs} dtUse=${dtUse} setInterval=${/setInterval\(/.test(src)}`);
    T('reduced-motion-query', 'Respects prefers-reduced-motion (media query or matchMedia present)', /prefers-reduced-motion/.test(src), /prefers-reduced-motion/.test(src) ? 'present' : 'absent');
    T('seed-param', 'Reads ?seed= from the URL (static heuristic)', /seed/i.test(src) && /URLSearchParams|location\.(search|href|hash)/.test(src), `seed mention=${/seed/i.test(src)} url read=${/URLSearchParams|location\./.test(src)}`);

    H('status-vocabulary', 'status is always one of ready/playing/paused/won/lost and score always a finite number', !m1.err && m1.bad.length === 0 && [...m1.statuses].every((s) => STATUSES.includes(s)), m1.bad ? `invalid samples: ${m1.bad.slice(0, 3).join(',') || 'none'}; seen ${[...(m1.statuses || [])].join(',')}` : 'run failed');

    T('console-clean', 'No console errors or uncaught exceptions during the whole check run', errors.length === 0, errors.slice(0, 2).join(' | ') || 'none');
    assertHarnessOk(browser);
    T('no-external', 'No network requests beyond the file itself (offline)', ext.length === 0 && !/(<script[^>]+src=|<link[^>]+href=|@import|\bfetch\(|XMLHttpRequest|https?:\/\/(?!www\.w3\.org))/i.test(src), ext.slice(0, 2).join(' | ') || (/(<script[^>]+src=|<link[^>]+href=|@import|\bfetch\()/i.test(src) ? 'external reference in source' : 'none'));
  } catch (e) {
    if (expired) throw overdue();
    throw e;
  } finally {
    clearTimeout(deadline);
    await browser.close().catch(() => {});
  }
  if (expired) throw overdue(); // safe() may have swallowed the failures that the closed browser caused

  const pct = (arr) => (arr.length ? Math.round((100 * arr.filter((c) => c.pass).length) / arr.length) : 0);
  const taught = checks.filter((c) => c.group === 'taught'); const held = checks.filter((c) => c.group === 'held-out');
  const passed = checks.filter((c) => c.pass).length;
  return { score: Math.round((100 * passed) / checks.length), taught: pct(taught), heldOut: pct(held), passed, total: checks.length, checks };
}
