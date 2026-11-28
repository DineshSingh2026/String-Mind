/**
 * The 16 deterministic checks (axe-core + headless Chrome measurements). Shared by score.mjs and score-one.mjs.
 * 12 checks are "taught" (named in the playbook) and 4 are "held-out" (not written in the playbook).
 * No model is involved anywhere in this file.
 *
 * It also provides the ONE hardened browser every browser checker uses (launch()). See "hardened browser" below.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
// Chrome binary: CHROME_PATH (set by apps/scorer to the Playwright-installed Chromium on Linux, or local Chrome),
// else the usual Windows install path when it exists, else Playwright's own registry (PLAYWRIGHT_BROWSERS_PATH).
const WIN_CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' && fs.existsSync(WIN_CHROME) ? WIN_CHROME : undefined);
// Network lockdown for agent HTML/JS (BUILD_PLAN C3). Every hostname resolves to NOTFOUND except 127.0.0.1, all
// traffic goes to a dead proxy port, and loopback is NOT exempt from the proxy (<-loopback>): without that, page JS
// could reach any service on 127.0.0.1 (WebSockets are not covered by Playwright page routes). The web-development
// checker serves the site on 127.0.0.1:<port> and passes that one origin as allowOrigin. Page routes in each checker
// additionally abort non-local requests. WebRTC ICE sends UDP straight to IP literals, past the proxy and the resolver
// rules, so non-proxied UDP is switched off as well (REVIEW_SANDBOX finding 2) and RTCPeerConnection is removed.
export const LAUNCH_ARGS = [
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  '--proxy-server=127.0.0.1:9',
  '--webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-sync',
  '--no-first-run',
  '--disable-features=MediaRouter,OptimizationHints,Translate',
];
export function launchArgs({ allowOrigin } = {}) {
  const u = allowOrigin ? new URL(allowOrigin) : null;
  if (u && u.hostname !== '127.0.0.1') throw new Error('allowOrigin must be http://127.0.0.1:<port>');
  return [...LAUNCH_ARGS, `--proxy-bypass-list=<-loopback>${u ? `;127.0.0.1:${u.port}` : ''}`];
}

// ================================================================ hardened browser
// Agent JS runs first in the page's main world and owns every global and prototype there, so nothing the checker
// MEASURES may run in that world (REVIEW_SANDBOX finding 1: a page replaced window.axe and getBoundingClientRect and
// scored 6 -> 31). Pages from launch() are hardened:
//   - page.evaluate(fn, arg) runs in a CDP isolated world (MEASURE_WORLD). It shares the DOM with the page but not
//     its JS globals or prototypes, so page JS can change what the page IS (its DOM and CSS) but not what the
//     checker's functions compute from it. axe-core, injected through page.evaluate(source), lives there too.
//   - locator.evaluate / evaluateAll / allInnerTexts / allTextContents run there as well (isoLocator: Playwright
//     resolves the element, a random tag carries its identity across, and the identity is verified). Other locator
//     reads (count, getAttribute, innerText, isVisible ...) already run in Playwright's own isolated utility world.
//   - context.addIsolatedInitScript(src) registers a script for that world at document start (performance observers).
//   - page.evaluateInPage(fn, arg) is the explicit, page-trusting main-world call. Only game-building uses it, for
//     the state the game reports about itself (window.__game) and its virtual clock.
//   - RTCPeerConnection is removed (defence in depth for the WebRTC flag above).
// Harness health (REVIEW_SANDBOX finding 7): the browser exiting, a page crashing or hanging (no answer for 15 s), or
// axe-core failing is RECORDED. assertHarnessOk(browser) throws a HarnessError for it, and apps/scorer/src/runner.mjs
// refuses to turn such a run into a score. fault: 'submission' when the page itself crashed or hung, else 'platform'.
export const MEASURE_WORLD = 'hue_measure';
export const HANG_MS = 15_000;
const HEARTBEAT_MS = 3_000;

export class HarnessError extends Error {
  constructor(message, fault = 'platform') { super(message); this.name = 'HarnessError'; this.fault = fault === 'submission' ? 'submission' : 'platform'; }
}
const H = Symbol.for('hue.harness');
const globalHarness = (globalThis[H] ??= { problems: [] }); // read by apps/scorer/src/runner.mjs
const STATE = Symbol('hue.browserState');
const PAGES = new WeakMap(); // hardened page -> { cdp, frameId, ctxId, state }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const firstLine = (s) => String(s ?? '').split(/\r?\n/)[0].slice(0, 200);

function record(state, fault, message) {
  if (state.problems.some((p) => p.message === message)) return;
  const p = { fault, message };
  state.problems.push(p);
  globalHarness.problems.push(p);
  // the sandbox parent reads this file when it has to kill the checker (a hang can block Playwright forever)
  const f = process.env.HUE_HARNESS_FILE;
  if (f) { try { fs.writeFileSync(f, JSON.stringify(globalHarness.problems)); } catch { /* best effort */ } }
}
/** Problems recorded for this browser (empty when the run was healthy). */
export const harnessProblems = (browser) => [...(browser?.[STATE]?.problems || [])];
/** Throws a HarnessError if anything went wrong with this browser during the run. Call before returning a score. */
export function assertHarnessOk(browser) {
  const pr = harnessProblems(browser);
  if (!pr.length) return;
  throw new HarnessError(pr.map((p) => p.message).join('; '), pr.every((p) => p.fault === 'submission') ? 'submission' : 'platform');
}

const NO_RTC = `(() => { for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection']) { try { delete window[k]; } catch (e) {} try { Object.defineProperty(window, k, { value: undefined, writable: false, configurable: false }); } catch (e) {} } })();`;

/** Serialisable result of a function run in the isolated world (undefined and non-finite numbers survive). */
const ENC = `(v) => JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isFinite(x) ? { __hueNum: String(x) } : x === undefined ? { __hueUndef: 1 } : x))`;
const dec = (s) => (s === undefined ? undefined : JSON.parse(s, (k, x) => {
  if (x && typeof x === 'object' && !Array.isArray(x)) {
    const keys = Object.keys(x);
    if (keys.length === 1 && keys[0] === '__hueNum') return Number(x.__hueNum);
    if (keys.length === 1 && keys[0] === '__hueUndef') return undefined;
  }
  return x;
}));
/** Function source as an expression (method shorthand `foo() {}` is turned into a function expression). */
function fnSource(fn) {
  const src = fn.toString().trim();
  try { new Function(`(${src})`); return src; } catch { /* method shorthand */ }
  const fixed = src.startsWith('async ') ? `async function ${src.slice(6)}` : `function ${src}`;
  new Function(`(${fixed})`);
  return fixed;
}
const argSource = (arg) => (arg === undefined ? 'undefined' : JSON.stringify(arg));

/** Races a page operation against HANG_MS; a page that does not answer is recorded as hung (submission). */
function guard(rec, promise, what) {
  if (rec.state.hung) return Promise.reject(new HarnessError(`the page stopped responding (${what})`, 'submission'));
  let t;
  const timeout = new Promise((_, rej) => { t = setTimeout(() => { rec.state.hung = true; record(rec.state, 'submission', `the page did not respond for ${HANG_MS / 1000} s (${what})`); rej(new HarnessError(`the page did not respond for ${HANG_MS / 1000} s`, 'submission')); }, HANG_MS); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

/** Runs an expression body (`return ...` allowed, `__arg` bound) in the isolated world of the page's main frame. */
async function isoRun(page, body, arg, what = 'measurement') {
  const rec = PAGES.get(page);
  if (!rec) throw new HarnessError('page was not created by the hardened launch()', 'platform');
  const expression = `(async () => { const __enc = ${ENC}; const __arg = ${argSource(arg)}; const __v = await (async () => { ${body} })(); return __enc(__v); })()`;
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        if (!rec.frameId) rec.frameId = (await rec.cdp.send('Page.getFrameTree')).frameTree.frame.id;
        if (!rec.ctxId) rec.ctxId = (await rec.cdp.send('Page.createIsolatedWorld', { frameId: rec.frameId, worldName: MEASURE_WORLD })).executionContextId;
        const r = await rec.cdp.send('Runtime.evaluate', { expression, contextId: rec.ctxId, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) {
          const d = r.exceptionDetails;
          throw Object.assign(new Error(firstLine(d.exception?.description || d.text || 'evaluation failed')), { pageException: true });
        }
        return dec(r.result.value);
      } catch (e) {
        // the document changed under us (navigation, reload): find the new isolated context and try again
        if (!e.pageException && attempt < 4 && /Cannot find context|context was destroyed|Execution context|navigat|No frame/i.test(String(e.message))) {
          rec.ctxId = null; await sleep(60); continue;
        }
        throw e;
      }
    }
  };
  return guard(rec, run(), what);
}

/** Hardened page.evaluate: same contract as Playwright's (function + JSON arg, or an expression string). */
export async function isoEvaluate(page, fn, arg) {
  const isAxe = typeof fn === 'string' ? fn.length > 100_000 && fn.includes('axe') : /\baxe\.run\(/.test(fn.toString());
  const body = typeof fn === 'function' ? `return (${fnSource(fn)})(__arg);` : `return (0, eval)(${JSON.stringify(String(fn))});`;
  try {
    return await isoRun(page, body, arg, isAxe ? 'axe-core' : 'measurement');
  } catch (e) {
    // axe failing is a harness failure, never a property of the page (the page cannot reach the isolated world)
    if (isAxe && !(e instanceof HarnessError)) record(PAGES.get(page).state, 'platform', 'axe-core could not run: ' + firstLine(e.message));
    throw e;
  }
}

// ---- locator reads in the isolated world
// Playwright resolves the locator (its own engines: CSS, role=, text=, nth=, visible=, shadow DOM, strictness and
// auto-wait) and tags the element(s) with a random attribute; the tag is then CHECKED from Playwright's isolated
// utility world (locator.getAttribute) and from the measurement world (exactly the tagged elements exist), and the
// function runs on the tagged elements in the measurement world. The tagging step runs in the page's world, so page JS
// could try to tag a different element: the two checks catch that, and it is recorded as page interference.
const DEEP_ALL = `(sel) => { const out = []; const walk = (root) => { for (const e of root.querySelectorAll(sel)) out.push(e); for (const e of root.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); }; walk(document); return out; }`;
let ORIG_LOCATOR = null;
async function isoLocator(locator, fn, arg, { all = false, timeout = 5000 } = {}) {
  const page = locator.page();
  const rec = PAGES.get(page);
  const attr = `data-hue-${Math.random().toString(36).slice(2, 10)}`;
  const tamper = () => { record(rec.state, 'submission', 'the page interfered with the checker (element identity check failed)'); return new HarnessError('the page interfered with the checker', 'submission'); };
  const targets = all ? Array.from({ length: await locator.count() }, (_, i) => locator.nth(i)) : [locator];
  try {
    for (let i = 0; i < targets.length; i++) {
      await guard(rec, ORIG_LOCATOR.evaluate.call(targets[i], (el, [a, v]) => el.setAttribute(a, v), [attr, String(i)], { timeout: all ? Math.min(timeout, 1000) : timeout }), 'locator');
      if ((await targets[i].getAttribute(attr, { timeout: 1000 })) !== String(i)) throw tamper();
    }
    const body = `const els = (${DEEP_ALL})('[${attr}]');
      if (els.length !== ${targets.length}) return { bad: els.length };
      els.sort((x, y) => Number(x.getAttribute('${attr}')) - Number(y.getAttribute('${attr}')));
      if (els.some((e, i) => e.getAttribute('${attr}') !== String(i))) return { bad: -1 };
      return { v: await (${fnSource(fn)})(${all ? 'els' : 'els[0]'}, __arg) };`;
    const r = await isoRun(page, body, arg, 'locator measurement');
    if (r.bad !== undefined) throw tamper();
    return r.v;
  } finally {
    await isoRun(page, `for (const e of (${DEEP_ALL})('[${attr}]')) e.removeAttribute('${attr}'); return 0;`, undefined, 'cleanup').catch(() => {});
  }
}
const PATCHED = Symbol.for('hue.locatorPatched');
function patchLocator(page) {
  const LP = Object.getPrototypeOf(page.locator('html'));
  if (LP[PATCHED]) return;
  LP[PATCHED] = true;
  const orig = (ORIG_LOCATOR = { evaluate: LP.evaluate, evaluateAll: LP.evaluateAll, evaluateHandle: LP.evaluateHandle });
  const hardened = (loc) => { const p = loc.page(); return PAGES.has(p) && (loc._frame === undefined || loc._frame === p.mainFrame()); }; // child frames: not used by the checkers
  LP.evaluate = function (fn, arg, options) { return hardened(this) ? isoLocator(this, fn, arg, { timeout: options?.timeout ?? 5000 }) : orig.evaluate.call(this, fn, arg, options); };
  LP.evaluateAll = function (fn, arg) { return hardened(this) ? isoLocator(this, fn, arg, { all: true }) : orig.evaluateAll.call(this, fn, arg); };
  LP.allInnerTexts = function () { return this.evaluateAll((ee) => ee.map((e) => e.innerText)); };
  LP.allTextContents = function () { return this.evaluateAll((ee) => ee.map((e) => e.textContent || '')); };
  LP.evaluateHandle = function (...a) { if (hardened(this)) throw new HarnessError('evaluateHandle (main world) is not available on hardened pages', 'platform'); return orig.evaluateHandle.apply(this, a); };
}

async function hardenPage(page, ctx, state, isoScripts) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Page.enable');
  for (const source of isoScripts) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source, worldName: MEASURE_WORLD });
  const rec = { cdp, frameId: null, ctxId: null, state, beat: 0 };
  PAGES.set(page, rec);
  state.pages.add(page);
  page.on('close', () => state.pages.delete(page));
  page.on('crash', () => record(state, 'submission', 'the page crashed the browser renderer'));
  const mainEvaluate = page.evaluate.bind(page);
  page.evaluateInPage = (fn, arg) => guard(rec, mainEvaluate(fn, arg), 'page-world call');
  page.evaluate = (fn, arg) => isoEvaluate(page, fn, arg);
  for (const k of ['$eval', '$$eval', 'evaluateHandle', 'addScriptTag']) page[k] = () => { throw new HarnessError(`page.${k} would run in the page's own world; use page.evaluate`, 'platform'); };
  patchLocator(page);
  return page;
}

// A page whose main thread never comes back (agent code in an endless loop) blocks Playwright input calls forever;
// the heartbeat notices and records it, so the sandbox can tell a hung page from a slow host.
function heartbeat(state) {
  for (const page of state.pages) {
    const rec = PAGES.get(page);
    if (!rec || page.isClosed()) continue;
    if (rec.beat) {
      if (Date.now() - rec.beat > HANG_MS && !state.hung) { state.hung = true; record(state, 'submission', `the page did not respond for ${HANG_MS / 1000} s`); }
      continue;
    }
    rec.beat = Date.now();
    rec.cdp.send('Runtime.evaluate', { expression: '1', returnByValue: true }).then(() => { rec.beat = 0; }, () => { rec.beat = 0; });
  }
}

function hardenContext(ctx, state) {
  const isoScripts = [];
  ctx.addIsolatedInitScript = async (source) => { isoScripts.push(String(source)); };
  const ready = ctx.addInitScript(NO_RTC);
  const newPage = ctx.newPage.bind(ctx);
  ctx.newPage = async () => { await ready; return hardenPage(await newPage(), ctx, state, isoScripts); };
  return ctx;
}

function hardenBrowser(browser) {
  const state = { problems: [], pages: new Set(), closing: false, hung: false };
  browser[STATE] = state;
  const beat = setInterval(() => heartbeat(state), HEARTBEAT_MS);
  beat.unref();
  browser.on('disconnected', () => { clearInterval(beat); if (!state.closing) record(state, 'platform', 'the browser exited unexpectedly'); });
  const close = browser.close.bind(browser);
  browser.close = async (...a) => { state.closing = true; clearInterval(beat); return close(...a); };
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => hardenContext(await newContext(o), state);
  browser.newPage = async (o) => { const ctx = await browser.newContext(o); const p = await ctx.newPage(); p.on('close', () => ctx.close().catch(() => {})); return p; };
  return browser;
}

/** The one launch every browser checker must use. opts.allowOrigin: the single local origin pages may load from. */
export async function launch(opts = {}) {
  let browser;
  try { browser = await chromium.launch({ executablePath: CHROME, headless: true, args: launchArgs(opts), timeout: 30_000 }); }
  catch (e) { throw new HarnessError('the browser could not start: ' + firstLine(e.message), 'platform'); }
  return hardenBrowser(browser);
}

/**
 * Route for single-file pages (file://): only the submission itself (any ?query/#hash) and data:/blob:/about: load.
 * Every other request is aborted, other file: URLs included (REVIEW_SANDBOX finding 4: <script src=file:...> read
 * local JS globals, <img src=file:...> told which files exist, and the top page could navigate to another local
 * file). onBlocked(url) is called for each aborted request.
 */
export async function routeSubmissionOnly(ctx, fileUrl, onBlocked = () => {}) {
  const base = String(fileUrl).split(/[?#]/)[0];
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (/^(data|blob|about):/i.test(u) || u.split(/[?#]/)[0] === base) return r.continue();
    onBlocked(u);
    return r.abort();
  });
}

// ================================================================ design checks
// measurements run in the isolated world of the page (page.evaluate on a hardened page)
const measure = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const all = [...document.body.querySelectorAll('*')].filter(vis);
  const sizes = new Set();
  for (const el of all) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (own) sizes.add(Math.round(parseFloat(getComputedStyle(el).fontSize)));
  }
  let onGrid = 0, spacingTotal = 0;
  for (const el of all) {
    const cs = getComputedStyle(el);
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) {
      const v = parseFloat(cs[p]);
      if (!isFinite(v) || v <= 0 || v >= 200) continue;
      spacingTotal++;
      if (Math.abs(v / 4 - Math.round(v / 4)) < 0.13) onGrid++;
    }
  }
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => +h.tagName[1]);
  let skip = false;
  for (let i = 1; i < hs.length; i++) if (hs[i] - hs[i - 1] > 1) skip = true;
  const ctrls = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],summary')].filter(vis);
  let tested = 0, small = 0;
  for (const el of ctrls) {
    const cs = getComputedStyle(el);
    if (el.tagName === 'A' && cs.display === 'inline') continue; // inline text links are exempt (WCAG 2.5.8)
    let box = el.getBoundingClientRect();
    if (el.tagName === 'INPUT' && /checkbox|radio/.test(el.type)) {
      const lab = el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
      if (lab) box = lab.getBoundingClientRect();
    }
    tested++;
    if (Math.min(box.width, box.height) < 23.5) small++;
  }
  return {
    lang: !!document.documentElement.getAttribute('lang'),
    title: document.title.trim().length > 0,
    viewport: /width\s*=\s*device-width/i.test(document.querySelector('meta[name=viewport]')?.content || ''),
    h1: document.querySelectorAll('h1').length, headingSkip: skip,
    main: !!document.querySelector('main,[role=main]'), footer: !!document.querySelector('footer,[role=contentinfo]'),
    headerNav: !!document.querySelector('header,nav,[role=banner],[role=navigation]'),
    fontSizes: [...sizes].sort((a, b) => a - b), bodyFont: parseFloat(getComputedStyle(document.body).fontSize),
    spacingOnGrid: spacingTotal ? onGrid / spacingTotal : 1, spacingTotal,
    clickableDivs: document.querySelectorAll('div[onclick],span[onclick],li[onclick],div[role=button]:not([tabindex])').length,
    targetsTested: tested, targetsSmall: small,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  };
};

async function focusRing(page) {
  let tested = 0, ok = 0;
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      return (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
    });
    if (r === null) continue;
    tested++; if (r) ok++;
  }
  return { tested, ok };
}

/** Score one HTML file. If shotBase is given, desktop and mobile full-page screenshots are written next to it. */
export async function scoreFile(browser, file, shotBase) {
  const html = fs.readFileSync(file, 'utf8');
  const external = [];
  const url = pathToFileURL(file).href;
  // only the submission loads; other local files are aborted too (finding 4) but, as before, only non-file requests
  // count as external for the self-contained check
  const route = (ctx) => routeSubmissionOnly(ctx, url, (u) => { if (!/^file:/i.test(u)) external.push(u); });

  const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await route(dctx);
  const dp = await dctx.newPage();
  await dp.goto(url, { waitUntil: 'load' }); await dp.waitForTimeout(400);
  if (shotBase) await dp.screenshot({ path: `${shotBase}-desktop.png`, fullPage: true });
  await dp.evaluate(axeSource); // axe-core and every measurement run in the isolated world (finding 1)
  const axe = await dp.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }, resultTypes: ['violations'] }).then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))));
  const dm = await dp.evaluate(measure);
  await dp.mouse.click(1, 1).catch(() => {});
  const focus = await focusRing(dp);
  await dctx.close();

  const mctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, deviceScaleFactor: 1 });
  await route(mctx);
  const mp = await mctx.newPage();
  await mp.goto(url, { waitUntil: 'load' }); await mp.waitForTimeout(400);
  if (shotBase) await mp.screenshot({ path: `${shotBase}-mobile.png`, fullPage: true });
  const mm = await mp.evaluate(measure);
  await mctx.close();

  assertHarnessOk(browser);

  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
  const rootBlocks = [...css.matchAll(/:root[^{]*\{([^}]*)\}/g)].map((m) => m[1]);
  const tokenNames = new Set(rootBlocks.flatMap((b) => [...b.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])));
  const rest = css.replace(/:root[^{]*\{[^}]*\}/g, '');
  const literals = (rest.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g) || []).length;
  const varUse = (css.match(/var\(--/g) || []).length;
  const usesMotion = /@keyframes|animation\s*:|animation-name|transition\s*:/i.test(css);
  const states = {
    hover: /:hover/.test(css), focus: /:focus/.test(css), active: /:active/.test(css),
    disabled: /:disabled|\[disabled\]|aria-disabled/.test(css + html),
    invalid: /:invalid|aria-invalid|\.error|\.invalid|\.is-invalid|has-error|data-error/.test(css + html),
  };
  const statesCount = Object.values(states).filter(Boolean).length;

  const byImpact = (imp) => axe.filter((v) => v.impact === imp).reduce((s, v) => s + v.nodes, 0);
  const serious = byImpact('critical') + byImpact('serious');
  const contrast = axe.filter((v) => v.id === 'color-contrast').reduce((s, v) => s + v.nodes, 0);
  const totalNodes = axe.reduce((s, v) => s + v.nodes, 0);
  const headingOk = dm.h1 === 1 && !dm.headingSkip;
  const targetsOkRatio = mm.targetsTested ? 1 - mm.targetsSmall / mm.targetsTested : 0;

  const checks = [
    ['axe-serious', 'taught', 'No critical or serious accessibility violations (axe)', serious === 0, `${serious} nodes`],
    ['axe-all', 'taught', 'Zero accessibility violations of any severity (axe)', axe.length === 0, `${axe.length} rules, ${totalNodes} nodes: ${axe.map((v) => v.id).join(', ')}`],
    ['contrast', 'taught', 'Text colour contrast passes WCAG AA', contrast === 0, `${contrast} failing nodes`],
    ['meta', 'taught', 'lang, title and responsive viewport meta present', dm.lang && dm.title && dm.viewport, `lang ${dm.lang}, title ${dm.title}, viewport ${dm.viewport}`],
    ['headings', 'taught', 'Exactly one h1 and no skipped heading levels', headingOk, `h1 count ${dm.h1}, skipped ${dm.headingSkip}`],
    ['landmarks', 'taught', 'Landmarks: main, footer and header/nav', dm.main && dm.footer && dm.headerNav, `main ${dm.main}, footer ${dm.footer}, header/nav ${dm.headerNav}`],
    ['tokens', 'taught', 'Design tokens: 12+ custom properties, colours via var()', tokenNames.size >= 12 && literals <= 0.2 * varUse, `${tokenNames.size} tokens, ${varUse} var() uses, ${literals} raw colour literals outside :root`],
    ['type-scale', 'taught', 'Type scale: at most 9 sizes, body text 16px or more', dm.fontSizes.length <= 9 && dm.bodyFont >= 16, `${dm.fontSizes.length} sizes [${dm.fontSizes.join(',')}], body ${dm.bodyFont}px`],
    ['spacing-grid', 'taught', 'Spacing on a 4px grid (80% or more of values)', dm.spacingOnGrid >= 0.8, `${Math.round(dm.spacingOnGrid * 100)}% of ${dm.spacingTotal} values`],
    ['states', 'taught', 'Interactive states: 4 of hover, focus, active, disabled, invalid', statesCount >= 4, `${statesCount}/5 (${Object.entries(states).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'})`],
    ['semantic', 'taught', 'No clickable div/span used as a button', dm.clickableDivs === 0, `${dm.clickableDivs} found`],
    ['self-contained', 'taught', 'Self-contained: no external requests', external.length === 0, `${external.length} blocked requests`],
    ['no-overflow-375', 'held-out', 'No sideways scrolling at 375px', mm.overflowX <= 1, `overflow ${mm.overflowX}px`],
    ['target-size', 'held-out', 'Touch targets 24px or more at 375px (WCAG 2.5.8)', targetsOkRatio >= 0.95, `${mm.targetsSmall} of ${mm.targetsTested} too small`],
    ['reduced-motion', 'held-out', 'Respects prefers-reduced-motion if motion is used', !usesMotion || /prefers-reduced-motion/i.test(css), usesMotion ? 'motion used' : 'no motion used'],
    ['focus-visible', 'held-out', 'Visible keyboard focus indicator', focus.tested >= 3 && focus.ok / focus.tested >= 0.8, `${focus.ok}/${focus.tested} tab stops`],
  ].map(([id, group, label, pass, detail]) => ({ id, group, label, pass: !!pass, detail }));

  const pct = (arr) => arr.length ? Math.round(100 * arr.filter((c) => c.pass).length / arr.length) : 0;
  return {
    file: path.basename(file), bytes: Buffer.byteLength(html),
    score: pct(checks), taught: pct(checks.filter((c) => c.group === 'taught')), heldOut: pct(checks.filter((c) => c.group === 'held-out')),
    passed: checks.filter((c) => c.pass).length, total: checks.length,
    axe: { rules: axe.length, nodes: totalNodes, serious, contrast, list: axe }, checks,
  };
}
