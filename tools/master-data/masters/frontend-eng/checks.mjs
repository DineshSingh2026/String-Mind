// Deterministic, offline checker for the Frontend Engineering master.
// Drives the agent's single HTML file in local Chrome via playwright-core. No network, no model.
//   scoreFile(file, { briefId })  -> { score, taught, heldOut, passed, total, checks:[{id,group,label,pass,detail}] }
// The brief is chosen by opts.briefId, env BRIEF_ID, a brief id in the file name, or content detection (config.briefs[].detect).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
// shared hardened launch: CHROME_PATH, no-network flags, measurements in an isolated world, harness health
import { launch, routeSubmissionOnly, assertHarnessOk } from '../../bench/checks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const CONFIG = JSON.parse(fs.readFileSync(path.join(HERE, 'master.config.json'), 'utf8'));
const AXE_SRC = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

// Performance observers run in the checker's isolated world (addIsolatedInitScript), so page JS cannot rewrite
// window.__m. The performance timeline is per document, so the entries are the page's own.
const INIT = `(() => {
  const m = (window.__m = { cls: 0, clsAll: 0, lt: [], ev: [] });
  const obs = (type, cb, extra) => { try { new PerformanceObserver((l) => l.getEntries().forEach(cb)).observe({ type, buffered: true, ...extra }); } catch (e) {} };
  obs('layout-shift', (e) => { m.clsAll += e.value; if (!e.hadRecentInput) m.cls += e.value; });
  obs('longtask', (e) => m.lt.push(e.duration));
  obs('event', (e) => m.ev.push(e.duration), { durationThreshold: 16 });
})();`;
const NO_STORAGE = `(() => { for (const k of ['localStorage','sessionStorage']) { try { Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError'); } }); } catch (e) {} } })();`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 1500) {
  const end = Date.now() + timeout; let last;
  for (;;) {
    try { last = await fn(); if (last) return last; } catch (e) { last = false; }
    if (Date.now() > end) return last;
    await sleep(60);
  }
}

async function openPage(browser, url, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 800 }, reducedMotion: opts.reducedMotion, deviceScaleFactor: 1 });
  await ctx.addIsolatedInitScript(INIT);
  if (opts.noStorage) await ctx.addInitScript(NO_STORAGE); // changes what the page sees, so it must run in the page world
  await routeSubmissionOnly(ctx, url); // the submission only: http(s) and every other file: URL are aborted
  const page = await ctx.newPage();
  const rec = { errors: [], ext: [], ctx };
  const base = url.split('?')[0];
  page.on('console', (m) => { if (m.type() === 'error') rec.errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => rec.errors.push('uncaught: ' + String(e.message).slice(0, 160)));
  page.on('request', (r) => { const u = r.url(); if (!/^(data:|blob:|about:)/.test(u) && u.split('?')[0] !== base) rec.ext.push(u.slice(0, 100)); });
  await page.goto(url, { waitUntil: 'load', timeout: 8000 }).catch((e) => rec.errors.push('goto: ' + e.message.slice(0, 100)));
  return { page, rec };
}
const metrics = (page) => page.evaluate(() => window.__m || { cls: 0, clsAll: 0, lt: [], ev: [] }).catch(() => ({ cls: 0, clsAll: 0, lt: [], ev: [] }));
// an axe failure is a harness failure (recorded by the hardened page), not a violation: it propagates as an error
const runAxe = async (page) => {
  await page.evaluate(AXE_SRC);
  const r = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }).then((x) => ({ violations: x.violations.map((v) => ({ id: v.id, nodes: v.nodes.length })) })));
  return r.violations.map((v) => `${v.id}(${v.nodes})`);
};

// ---------- scripted interaction steps ----------
async function runStep(page, st, st8) {
  const [op, ...a] = st;
  const L = (s) => page.locator(s);
  const first = (s) => page.locator(s).first();
  switch (op) {
    case 'press': await page.keyboard.press(a[0]); await sleep(20);
      if (a[0] !== 'Tab' && !/^Shift\+Tab$/.test(a[0]) && await page.evaluate(() => !document.activeElement || document.activeElement === document.body)) st8.focusLost.push(a[0]);
      return null;
    case 'click': await first(a[0]).click({ timeout: 1200 }); await sleep(50); return null;
    case 'dblclick': await first(a[0]).dblclick({ timeout: 1200 }); await sleep(50); return null;
    case 'focus': await first(a[0]).focus({ timeout: 1200 }); return null;
    case 'type': await page.keyboard.type(a[0], { delay: 15 }); await sleep(60); return null;
    case 'fill': await first(a[0]).fill(a[1], { timeout: 1200 }); await sleep(60); return null;
    case 'wait': await sleep(a[0]); return null;
    case 'scroll': await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(100); return null;
    case 'clickAt': await page.mouse.click(a[0], a[1]); await sleep(60); return null;
    case 'drag': await first(a[0]).dragTo(first(a[1]), { timeout: 1200 }); await sleep(80); return null;
    case 'reload': await page.reload({ waitUntil: 'load' }); await sleep(150); return null;
    default: break;
  }
  // expectations (polled)
  const want = a;
  const sel = a[0];
  const ev = async (fn, arg) => { const l = L(sel); if (!(await l.count())) return undefined; return l.first().evaluate(fn, arg, { timeout: 800 }); };
  let got;
  const ok = await until(async () => {
    switch (op) {
      case 'focused': got = await ev((el) => el === document.activeElement); return got === true;
      case 'focusedWithin': got = await ev((el) => el.contains(document.activeElement)); return got === true;
      case 'attr': got = await ev((el, n) => el.getAttribute(n), want[1]); return want[2] === null ? got === null : got === want[2];
      case 'attrExists': got = await ev((el, n) => el.getAttribute(n), want[1]); return got != null && got !== '';
      case 'prop': got = await ev((el, p) => el[p], want[1]); return got === want[2];
      case 'value': got = await ev((el) => el.value); return got === want[1];
      case 'visible': got = (await L(sel).count()) > 0 && (await first(sel).isVisible()); return got === want[1];
      case 'count': got = await L(sel).count(); return got === want[1];
      case 'countMin': got = await L(sel).count(); return got >= want[1];
      case 'countMultiple': got = await L(sel).count(); return got > 0 && got % want[1] === 0;
      case 'text': { const t = (await L(sel).allInnerTexts()).join(' | '); got = t.slice(0, 80); return t.toLowerCase().includes(String(want[1]).toLowerCase()); }
      case 'order': { const t = (await L(sel).allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()); got = t.slice(0, want[1].length).join(' / '); return want[1].every((w, i) => (t[i] || '').includes(w)); }
      case 'uniqueTexts': { const t = await L(sel).allInnerTexts(); got = `${new Set(t).size}/${t.length} unique`; return t.length > 0 && new Set(t).size === t.length; }
      case 'disabledAny': got = await ev((el) => el.disabled === true || el.getAttribute('aria-disabled') === 'true'); return got === true;
      case 'disabledOrBusy': got = await ev((el) => el.disabled === true || el.getAttribute('aria-disabled') === 'true' || el.getAttribute('aria-busy') === 'true'); return got === true;
      case 'notBody': got = await page.evaluate(() => document.activeElement && document.activeElement !== document.body ? document.activeElement.tagName : 'BODY'); return got !== 'BODY';
      case 'scrollLocked': got = await page.evaluate(() => [document.documentElement, document.body].map((e) => getComputedStyle(e).overflow + '/' + getComputedStyle(e).position).join(' ')); return /hidden|fixed|clip/.test(got);
      case 'activeDescOption': got = await ev((el) => { const id = el.getAttribute('aria-activedescendant'); const t = id && document.getElementById(id); return t ? t.getAttribute('role') || t.tagName : null; }); return got === 'option';
      default: got = 'unknown op ' + op; return false;
    }
  }, op === 'disabledOrBusy' ? 500 : 1500);
  return ok ? null : `${op} ${JSON.stringify(want).slice(0, 90)} -> got ${JSON.stringify(got)?.slice(0, 90)}`;
}

async function runInteraction(browser, url, it) {
  const { page, rec } = await openPage(browser, url);
  const st8 = { focusLost: [] };
  let fail = null;
  try {
    await sleep(250);
    for (let i = 0; i < it.steps.length && !fail; i++) {
      try { const r = await runStep(page, it.steps[i], st8); if (r) fail = `step ${i + 1}: ${r}`; }
      catch (e) { fail = `step ${i + 1}: ${it.steps[i][0]} ${JSON.stringify(it.steps[i].slice(1)).slice(0, 70)} threw ${String(e.message).split('\n')[0].slice(0, 80)}`; }
    }
    await sleep(120);
    const m = await metrics(page);
    const axe = await runAxe(page);
    return { fail, errors: rec.errors, focusLost: st8.focusLost, cls: m.clsAll, ev: Math.max(0, ...m.ev), axe };
  } finally { await rec.ctx.close(); }
}

// ---------- generic checks ----------
const FOCUSABLE_JS = `(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[inert]'); };
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex],[contenteditable="true"]';
  return [...document.querySelectorAll(sel)].filter((el) => !el.disabled && el.tabIndex >= 0 && vis(el));
})()`;

async function genericBaseline(browser, url, R) {
  const { page, rec } = await openPage(browser, url);
  try {
    await sleep(900);
    const m = await metrics(page);
    const sem = await page.evaluate(() => ({
      lang: !!document.documentElement.lang, title: !!document.title.trim(),
      vp: /width=device-width/.test(document.querySelector('meta[name=viewport]')?.content || ''),
      h1: document.querySelectorAll('h1').length, main: document.querySelectorAll('main,[role=main]').length,
      nodes: document.querySelectorAll('*').length,
      posTab: [...document.querySelectorAll('[tabindex]')].filter((e) => Number(e.getAttribute('tabindex')) > 0).length,
    }));
    R.set('console-clean', rec.errors.length === 0, rec.errors.length ? rec.errors.slice(0, 3).join(' | ') : 'no errors on load');
    R.set('no-external', rec.ext.length === 0, rec.ext.length ? rec.ext.slice(0, 3).join(' | ') : 'no requests beyond the file');
    R.set('semantics', sem.lang && sem.title && sem.vp && sem.h1 === 1 && sem.main >= 1, JSON.stringify(sem).slice(0, 120));
    R.set('size-budget', R.scriptBytes <= 60 * 1024 && sem.nodes <= 1500, `script ${R.scriptBytes} B, DOM ${sem.nodes} nodes`);
    R.set('cls-load', m.clsAll <= 0.1, `CLS ${m.clsAll.toFixed(3)}`);
    const maxLt = Math.max(0, ...m.lt);
    R.set('long-tasks', maxLt <= 150, `longest task ${Math.round(maxLt)} ms (${m.lt.length} over 50 ms)`);
    R.set('tabindex-positive', sem.posTab === 0, `${sem.posTab} positive tabindex`);

    // focus-visible styling on the first focusables reached with Tab
    const seen = []; let bad = 0;
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); return { k: e.tagName + (e.id || e.textContent.slice(0, 12)), o: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 && s.outlineColor !== 'rgba(0, 0, 0, 0)', b: s.boxShadow !== 'none' }; });
      if (!f || seen.includes(f.k)) continue; seen.push(f.k); if (!f.o && !f.b) bad++;
    }
    R.set('focus-visible', seen.length > 0 && bad === 0, `${seen.length} focus stops sampled, ${bad} without a visible indicator`);
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });

    // tab reach (held)
    await page.evaluate(`window.__foc = ${FOCUSABLE_JS}`);
    const keyOf = `(el) => (el.type === 'radio' && el.name ? 'r:' + el.name : String(window.__foc.indexOf(el)))`;
    const need = await page.evaluate(`(() => { const k = ${keyOf}; return [...new Set(window.__foc.map(k))]; })()`);
    const got = new Set();
    for (let i = 0; i < Math.min(80, need.length + 5); i++) {
      await page.keyboard.press('Tab');
      const k = await page.evaluate(`(() => { const e = document.activeElement; return e && window.__foc.includes(e) ? (${keyOf})(e) : null; })()`);
      if (k) got.add(k);
    }
    const missing = need.filter((k) => !got.has(k));
    R.set('tab-reach', need.length > 0 && missing.length === 0, `${got.size}/${need.length} natural tab stops reached` + (missing.length ? `, missing #${missing.slice(0, 4).join(',')}` : ''));

    // target size >= 24 css px (WCAG 2.5.8), 1280 viewport
    const small = await page.evaluate(() => {
      const sel = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=option],[role=menuitem],[role=checkbox],[role=switch],[role=radio]';
      const bad = [];
      for (const el of document.querySelectorAll(sel)) {
        const s = getComputedStyle(el); const r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1 || s.visibility === 'hidden' || s.display === 'none') continue;
        if (s.display === 'inline' && el.tagName === 'A') continue;
        if (el.type === 'radio' || el.type === 'checkbox') { const lab = el.labels && el.labels[0]; const lr = lab && lab.getBoundingClientRect(); if (lr && lr.width >= 24 && lr.height >= 24) continue; }
        if (r.width < 24 || r.height < 24) bad.push(`${el.tagName.toLowerCase()} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      return bad;
    });
    R.set('target-size', small.length === 0, small.length ? `${small.length} under 24px: ${small.slice(0, 3).join(', ')}` : 'all interactive targets >= 24x24');
    R.axeBase = await runAxe(page);
    R.set('axe-baseline', R.axeBase.length === 0, R.axeBase.length ? R.axeBase.slice(0, 5).join(', ') : 'no axe violations');
  } finally { await rec.ctx.close(); }
}

async function statesChecks(browser, url, R) {
  const bodyState = (page) => page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return (r.width > 0 && r.height > 0 || s.position === 'absolute' || s.clip !== 'auto') && s.display !== 'none' && s.visibility !== 'hidden' && !e.closest('[hidden],[aria-hidden=true]'); };
    const txt = (e) => (e.innerText || e.textContent || '').trim();
    const busy = [...document.querySelectorAll('[aria-busy=true],[role=progressbar]')].filter(vis).length;
    const statusLoad = [...document.querySelectorAll('[role=status],[aria-live]')].filter(vis).some((e) => /load|fetch|wait/i.test(txt(e)));
    const statuses = [...document.querySelectorAll('[role=status]')].filter(vis).map(txt).filter((t) => t.length >= 8);
    const alerts = [...document.querySelectorAll('[role=alert]')].filter(vis).map(txt).filter((t) => t.length >= 8);
    const retry = [...document.querySelectorAll('button,[role=button]')].filter(vis).some((b) => /retry|try again/i.test(txt(b) + (b.getAttribute('aria-label') || '')));
    return { busy, statusLoad, statuses, alerts, retry };
  });
  const run = async (state) => { const o = await openPage(browser, url + '?state=' + state); return o; };
  const [l, e, r] = await Promise.all(['loading', 'empty', 'error'].map(run));
  try {
    const sl = await until(async () => { const s = await bodyState(l.page); return s.busy || s.statusLoad ? s : false; }, 1500) || await bodyState(l.page);
    R.set('state-loading', !!(sl.busy || sl.statusLoad) && l.rec.errors.length === 0, `aria-busy/progress ${sl.busy}, loading status text ${sl.statusLoad}, errors ${l.rec.errors.length}`);
    const se = await until(async () => { const s = await bodyState(e.page); return s.statuses.length ? s : false; }, 1500) || await bodyState(e.page);
    R.set('state-empty', se.statuses.length > 0 && se.busy === 0 && e.rec.errors.length === 0, `status messages ${JSON.stringify(se.statuses.slice(0, 1)).slice(0, 70)}, still busy ${se.busy}, errors ${e.rec.errors.length}`);
    const sr = await until(async () => { const s = await bodyState(r.page); return s.alerts.length && s.retry ? s : false; }, 1500) || await bodyState(r.page);
    R.set('state-error', sr.alerts.length > 0 && sr.retry && r.rec.errors.length === 0, `alert text ${JSON.stringify(sr.alerts.slice(0, 1)).slice(0, 60)}, retry button ${sr.retry}, errors ${r.rec.errors.length}`);
    let rec2 = 'retry not clickable';
    let okRec = false;
    try {
      await r.page.locator('button,[role=button]').filter({ hasText: /retry|try again/i }).first().click({ timeout: 1500 });
      okRec = await until(async () => { const s = await bodyState(r.page); return s.alerts.length === 0 && s.busy === 0 ? s : false; }, 3500);
      rec2 = okRec ? 'alert cleared after Retry' : 'alert or busy state still present 3.5 s after Retry';
    } catch (err) { rec2 = 'could not click Retry: ' + String(err.message).split('\n')[0].slice(0, 60); }
    R.set('state-recover', !!okRec, rec2);
  } finally { await Promise.all([l, e, r].map((o) => o.rec.ctx.close())); }
}

async function envChecks(browser, url, R) {
  const [rm, nr, ns] = await Promise.all([
    openPage(browser, url, { reducedMotion: 'reduce' }),
    openPage(browser, url, { viewport: { width: 320, height: 640 } }),
    openPage(browser, url, { noStorage: true }),
  ]);
  try {
    await sleep(500);
    const anim = await rm.page.evaluate(() => {
      const ms = (v) => Math.max(0, ...String(v).split(',').map((x) => (x.trim().endsWith('ms') ? parseFloat(x) : parseFloat(x) * 1000) || 0));
      const bad = [];
      for (const el of document.querySelectorAll('*')) {
        const s = getComputedStyle(el);
        if (s.animationName !== 'none' && ms(s.animationDuration) > 10) bad.push(el.tagName.toLowerCase() + ' animation');
        if (ms(s.transitionDuration) > 10 && s.transitionProperty !== 'none') bad.push(el.tagName.toLowerCase() + ' transition');
        if (s.scrollBehavior === 'smooth') bad.push(el.tagName.toLowerCase() + ' smooth-scroll');
      }
      return bad;
    });
    R.set('reduced-motion', anim.length === 0, anim.length ? `${anim.length} animated: ${[...new Set(anim)].slice(0, 3).join(', ')}` : 'no motion under prefers-reduced-motion');
    const ov = await nr.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    R.set('reflow-320', ov <= 1, `page overflows horizontally by ${ov}px at 320 px width`);
    const txt = await ns.page.evaluate(() => document.body.innerText.length);
    R.set('storage-disabled', ns.rec.errors.length === 0 && txt > 50, `errors ${ns.rec.errors.length}${ns.rec.errors[0] ? ' (' + ns.rec.errors[0].slice(0, 60) + ')' : ''}, body text ${txt} chars with storage blocked`);
  } finally { await Promise.all([rm, nr, ns].map((o) => o.rec.ctx.close())); }
}

function detectBrief(file, text) {
  if (process.env.BRIEF_ID) return process.env.BRIEF_ID;
  const base = path.basename(file).toLowerCase();
  const byName = CONFIG.briefs.find((b) => base.includes(b.id));
  if (byName) return byName.id;
  let best = null, bestHits = 0;
  for (const b of CONFIG.briefs) {
    const hits = b.detect.filter((d) => text.includes(d)).length;
    if (hits > bestHits) { best = b; bestHits = hits; }
  }
  return best?.id || CONFIG.briefs[0].id;
}

export async function scoreFile(file, opts = {}) {
  file = path.resolve(file);
  const text = fs.readFileSync(file, 'utf8');
  const briefId = opts.briefId || detectBrief(file, text);
  const brief = CONFIG.briefs.find((b) => b.id === briefId);
  if (!brief) throw new Error('unknown brief ' + briefId);
  const url = pathToFileURL(file).href;
  const taughtIds = new Set(CONFIG.checks.taught), heldIds = new Set(CONFIG.checks.heldOut);
  const labels = CONFIG.checkLabels;
  const checks = [];
  const R = {
    scriptBytes: [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].reduce((n, m) => n + Buffer.byteLength(m[1]), 0),
    set(id, pass, detail, group, label) {
      checks.push({ id, group: group || (heldIds.has(id) ? 'held-out' : 'taught'), label: label || labels[id] || id, pass: !!pass, detail });
    },
  };
  const browser = await launch();
  try {
    // static checks
    const bad = [];
    if (/<script\b[^>]*\bsrc\s*=/i.test(text)) bad.push('external <script src>');
    if (/<link\b[^>]*\bhref\s*=\s*["']?(?!data:)[^>]*>/i.test(text.replace(/<link[^>]*rel=["']?(icon|shortcut icon)[^>]*>/gi, ''))) bad.push('<link href> to a file');
    if (/@import/i.test(text)) bad.push('@import');
    if (/<(img|iframe|video|audio|source)\b[^>]*\bsrc\s*=\s*["']?https?:/i.test(text)) bad.push('remote media');
    R.set('inline-only', bad.length === 0, bad.length ? bad.join(', ') : 'inline CSS and JS only');
    const evalHit = /\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/.test(text);
    R.set('no-eval', !evalHit, evalHit ? 'eval, new Function or document.write found (heuristic text scan)' : 'none found (heuristic text scan)');

    const queue = [];
    const results = {};
    // a harness failure (browser gone, page hung, axe broken) propagates: it must not turn into a failed interaction
    for (const it of brief.interactions) queue.push(async () => { const t0=Date.now(); results[it.id] = await runInteraction(browser, url, it); if (process.env.HM_TIMING) console.error('timing', it.id, Date.now()-t0); });
    const tm=(n,f)=>async()=>{const t=Date.now();await f();if(process.env.HM_TIMING)console.error('timing',n,Date.now()-t);};const generic = [tm('baseline',() => genericBaseline(browser, url, R)), tm('states',() => statesChecks(browser, url, R)), tm('env',() => envChecks(browser, url, R))];
    const all = [...generic, ...queue];
    let idx = 0;
    const lanes = Math.max(1, Math.min(8, Number(process.env.HUE_BROWSER_POOL) || 8)); // the sandbox lowers it on small hosts
    await Promise.all(Array.from({ length: lanes }, async () => { while (idx < all.length) { const f = all[idx++]; await f(); } }));

    for (const it of brief.interactions) {
      const r = results[it.id];
      R.set('int:' + it.id, !r.fail, r.fail || 'ok', it.group, `Interaction: ${it.label}`);
    }
    const rs = Object.values(results);
    const errs = rs.flatMap((r) => r.errors);
    R.set('interaction-clean', errs.length === 0, errs.length ? errs.slice(0, 2).join(' | ') : 'no console or uncaught errors during scripted interactions');
    const cls = Math.max(0, ...rs.map((r) => r.cls));
    R.set('cls-interaction', cls <= 0.1, `largest layout shift total during an interaction run ${cls.toFixed(3)} (includes shifts right after input)`);
    const ev = Math.max(0, ...rs.map((r) => r.ev));
    R.set('inp-proxy', ev <= 200, `slowest input event (Event Timing) ${Math.round(ev)} ms`);
    const lost = rs.flatMap((r) => r.focusLost);
    R.set('focus-kept', lost.length === 0, lost.length ? `focus fell to <body> after key(s): ${[...new Set(lost)].join(', ')}` : 'focus never dropped to <body> after a key press');
    const axe = [...new Set(rs.flatMap((r) => r.axe))];
    R.set('axe-interactive', axe.length === 0, axe.length ? axe.slice(0, 5).join(', ') : 'no axe violations in states reached by the scripted interactions');
    assertHarnessOk(browser);
  } finally { await browser.close(); }

  const order = Object.keys(labels);
  checks.sort((x, y) => { const ix = order.indexOf(x.id), iy = order.indexOf(y.id); return (ix < 0 ? 999 : ix) - (iy < 0 ? 999 : iy); });
  const pct = (a) => (a.length ? Math.round((100 * a.filter((c) => c.pass).length) / a.length) : 100);
  const taught = checks.filter((c) => c.group === 'taught'), held = checks.filter((c) => c.group === 'held-out');
  const passed = checks.filter((c) => c.pass).length;
  return { briefId, score: pct(checks), taught: pct(taught), heldOut: pct(held), passed, total: checks.length, checks };
}
