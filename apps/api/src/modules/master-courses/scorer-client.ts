/**
 * Scorer client (BUILD_PLAN C3, C7; owned by WP2). The only way the API scores a master-course submission or
 * renders a PDF.
 *
 * Modes (env):
 *  - SCORER_MODE=local    dev only: all 13 masters are scored on this machine in the same sandbox as the worker
 *                         (fresh child process, --permission, cleared env, no-net preload), using local Chrome.
 *                         IGNORED when NODE_ENV=production: the worker-only masters run agent code (Chromium with
 *                         --no-sandbox, node with --allow-child-process) and must never run on the API host, which
 *                         holds DATABASE_URL and ENCRYPTION_KEY. Production then behaves as remote / server-only.
 *  - SCORER_URL set       remote: the 7 server-safe masters are scored here in the sandbox child; the 6 worker-only
 *                         masters (agent code executes) go to the private `hue-scorer` service, HMAC-signed with
 *                         SCORER_SECRET. PDFs are rendered by the worker.
 *  - neither              server-only: the 7 server-safe masters only; worker-only masters are unavailable and
 *                         renderPdf returns null (callers use the HTML fallback).
 * MASTERS_DISABLED (comma list) marks masters unavailable; qa-testing is always off in production unless QA_ENABLED=true.
 * Every error result carries `fault`: 'platform' (scorer unavailable, busy, crashed) or 'submission' (the content:
 * too large, agent code that hung or crashed the page, ...).
 *
 * The sandbox code lives in apps/scorer (plain ESM, so it can run under `node --permission` without a loader) and is
 * imported dynamically here.
 */
import crypto from 'node:crypto';
import type { Brief, MasterId, ScoreResult } from './types.js';

type Mode = 'remote' | 'local' | 'server-only';
export interface ScorerStatus { mode: Mode; chromium: boolean; available: Record<MasterId, boolean> }

const SCORER_SRC = new URL('../../../../scorer/src/', import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (name: string): Promise<any> => import(new URL(name, SCORER_SRC).href);

const SCORE_TIMEOUT_MS = 150_000;
const PDF_TIMEOUT_MS = 60_000;
const HEALTH_TTL_MS = 30_000;
// One scoring at a time on the API host (a sandboxed checker may use up to ~224 MB next to the API on a 512 MB
// instance), and at most LOCAL_MAX_QUEUE more waiting; beyond that the call returns a 'platform' error at once.
export const LOCAL_CONCURRENCY = 1;
export const LOCAL_MAX_QUEUE = 4;

let warnedLocal = false;
function mode(): Mode {
  if (process.env.SCORER_MODE === 'local') {
    if (process.env.NODE_ENV !== 'production') return 'local';
    if (!warnedLocal) { warnedLocal = true; console.error('[scorer-client] SCORER_MODE=local is ignored in production: agent code never runs on the API host'); }
  }
  if (process.env.SCORER_URL) return 'remote';
  return 'server-only';
}

type Fault = 'platform' | 'submission';
let gate: ((fn: () => Promise<ScoreResult>) => Promise<ScoreResult>) | null = null;
async function localScore(masterId: MasterId, brief: Brief | null, content: string, withChrome: boolean): Promise<ScoreResult> {
  const [{ scoreInSandbox, createGate }, { resolveChrome }] = await Promise.all([load('sandbox.mjs'), load('chrome.mjs')]);
  gate ??= createGate(LOCAL_CONCURRENCY, { maxQueue: LOCAL_MAX_QUEUE });
  const chromePath = withChrome ? resolveChrome() : null;
  try {
    return await gate!(() => scoreInSandbox({ masterId, brief, content, chromePath }));
  } catch (e) {
    if ((e as { code?: string })?.code === 'BUSY') return failure('scorer busy: too many scorings waiting, try again shortly');
    throw e;
  }
}

function failure(error: string, ms = 0, fault: Fault = 'platform'): ScoreResult {
  return { score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error, fault, ms };
}
const asFault = (f: unknown): Fault => (f === 'submission' ? 'submission' : 'platform');

// Render's `fromService ... property: hostport` gives "hue-scorer:4800" (private network, plain HTTP)
function scorerBase(): string {
  const raw = String(process.env.SCORER_URL || '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
}

async function signed(method: 'GET' | 'POST', path: string, body: string, timeoutMs: number): Promise<Response> {
  const secret = process.env.SCORER_SECRET || '';
  if (method === 'POST' && secret.length < 32) throw new Error('SCORER_SECRET missing or shorter than 32 characters');
  const { signedHeaders } = await load('hmac.mjs');
  const headers: Record<string, string> = method === 'POST' ? { 'content-type': 'application/json', ...signedHeaders(secret, method, path, body) } : {};
  return fetch(scorerBase() + path, { method, headers, body: method === 'POST' ? body : undefined, signal: AbortSignal.timeout(timeoutMs) });
}

export interface ScoreInput { masterId: MasterId; brief: Brief | null; content: string; practice?: string[] }

/**
 * Score one submission. Never throws: any problem is returned as a ScoreResult with `error` set. A scored result then
 * goes through the fairness gates (apps/scorer/src/gates.mjs, pure); a gate failure is a 'platform' error (fail closed).
 */
export async function scoreSubmission(input: ScoreInput): Promise<ScoreResult> {
  const r = await scoreUngated(input);
  if (r.error) return r;
  try {
    const { applyGates } = await load('gates.mjs');
    return applyGates({ masterId: input.masterId, brief: input.brief, content: input.content, result: r, practice: Array.isArray(input.practice) ? input.practice : [] }) as ScoreResult;
  } catch (e) {
    return failure('scoring failed: gate error: ' + String((e as Error)?.message || e).slice(0, 200));
  }
}

async function scoreUngated(input: ScoreInput): Promise<ScoreResult> {
  const t0 = Date.now();
  try {
    const opts = await load('opts.mjs');
    const { masterId, brief, content } = input;
    if (!opts.isMasterId(masterId)) return failure('unknown master');
    if (opts.disabledMasters().has(masterId)) return failure('master disabled');
    if (typeof content !== 'string') return failure('content must be a string', 0, 'submission');
    const m = mode();
    if (m === 'local') return await localScore(masterId, brief, content, opts.usesBrowser(masterId));
    // server-safe masters only parse text: they are scored here in the sandbox child; nothing else ever is
    if (opts.scoringClass(masterId) === 'server') return await localScore(masterId, brief, content, false);
    if (m !== 'remote') return failure('scoring unavailable: no scorer worker configured');
    const body = JSON.stringify({ masterId, brief: brief ? { ...brief } : null, content });
    const res = await signed('POST', '/score', body, SCORE_TIMEOUT_MS);
    if (res.status === 503) return failure('scorer busy: too many scorings waiting, try again shortly', Date.now() - t0);
    if (!res.ok) return failure(`scorer worker HTTP ${res.status}`, Date.now() - t0);
    const raw = (await res.json()) as Partial<ScoreResult>;
    const r = opts.normalise(raw, Number.isFinite(raw?.ms) ? raw.ms : Date.now() - t0) as ScoreResult;
    if (raw?.error) { r.error = String(raw.error).slice(0, 500); r.fault = asFault(raw.fault); }
    else if (!r.total) { r.error = 'scorer returned no checks'; r.fault = 'platform'; }
    return r;
  } catch (e) {
    return failure('scoring failed: ' + String((e as Error)?.message || e).slice(0, 300), Date.now() - t0);
  }
}

/** Serialise local PDF renders (FIFO). */
let pdfChain: Promise<unknown> = Promise.resolve();
function pdfGate<T>(fn: () => Promise<T>): Promise<T> {
  const run = pdfChain.then(fn, fn);
  pdfChain = run.catch(() => undefined);
  return run;
}

// PDF cache: regenerated from DB data on each download, cached in memory (C7, LRU 50).
const pdfCache = new Map<string, Buffer>();
const PDF_CACHE_MAX = 50;

/** Render trusted HTML to a PDF. Returns null when no Chromium/worker is available (callers serve the HTML fallback). */
export async function renderPdf(html: string): Promise<Buffer | null> {
  if (typeof html !== 'string' || !html) return null;
  const key = crypto.createHash('sha256').update(html).digest('hex');
  const hit = pdfCache.get(key);
  if (hit) { pdfCache.delete(key); pdfCache.set(key, hit); return hit; }
  let buf: Buffer | null = null;
  try {
    const m = mode();
    if (m === 'local') {
      const [{ htmlToPdf }, { resolveChrome }] = await Promise.all([load('pdf.mjs'), load('chrome.mjs')]);
      const chrome = resolveChrome();
      if (!chrome) return null;
      // one Chromium at a time for PDFs (scoring already runs up to 2 browsers), one retry: a launch can time out
      // under load, and a transient failure should not turn into a 503 for the owner
      buf = await pdfGate(async () => {
        try { return await htmlToPdf(html, chrome, { timeoutMs: 60_000 }); } catch (e) {
          console.warn(`[scorer-client] local PDF render failed, retrying once: ${String((e as Error)?.message || e).slice(0, 200)}`);
          return htmlToPdf(html, chrome, { timeoutMs: 60_000 });
        }
      });
    } else if (m === 'remote') {
      const res = await signed('POST', '/pdf', JSON.stringify({ html }), PDF_TIMEOUT_MS);
      if (!res.ok || !String(res.headers.get('content-type') || '').includes('application/pdf')) {
        console.error(`[scorer-client] remote PDF render failed: HTTP ${res.status}`);
        return null;
      }
      buf = Buffer.from(await res.arrayBuffer());
    } else return null;
  } catch (e) {
    console.error(`[scorer-client] PDF render failed: ${String((e as Error)?.message || e).slice(0, 300)}`);
    return null;
  }
  if (!buf || buf.length < 100 || buf.subarray(0, 5).toString('latin1') !== '%PDF-') return null;
  pdfCache.set(key, buf);
  while (pdfCache.size > PDF_CACHE_MAX) pdfCache.delete(pdfCache.keys().next().value as string);
  return buf;
}

let health: { at: number; chromium: boolean; available: Record<string, boolean> } | null = null;
async function workerHealth(): Promise<{ chromium: boolean; available: Record<string, boolean> }> {
  if (health && Date.now() - health.at < HEALTH_TTL_MS) return health;
  try {
    const res = await signed('GET', '/health', '', 5000);
    const j = (await res.json()) as { chromium?: boolean; available?: Record<string, boolean> };
    health = { at: Date.now(), chromium: j.chromium === true, available: j.available && typeof j.available === 'object' ? j.available : {} };
  } catch {
    health = { at: Date.now(), chromium: false, available: {} };
  }
  return health;
}

/** What can be scored right now, per master. Server-safe masters are always scorable on the API host. */
export async function scorerStatus(): Promise<ScorerStatus> {
  const opts = await load('opts.mjs');
  const disabled: Set<string> = opts.disabledMasters();
  const m = mode();
  let chromium = false;
  let remote: Record<string, boolean> = {};
  if (m === 'local') chromium = !!(await load('chrome.mjs')).resolveChrome();
  else if (m === 'remote') { const h = await workerHealth(); chromium = h.chromium; remote = h.available; }
  const available = {} as Record<MasterId, boolean>;
  for (const id of opts.MASTER_IDS as MasterId[]) {
    let ok: boolean;
    if (opts.scoringClass(id) === 'server') ok = true;
    else if (m === 'local') ok = id === 'qa-testing' ? (await load('sandbox.mjs')).qaSupported() : chromium;
    else if (m === 'remote') ok = remote[id] === true;
    else ok = false;
    available[id] = ok && !disabled.has(id);
  }
  return { mode: m, chromium, available };
}
