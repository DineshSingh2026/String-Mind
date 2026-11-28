// hue-scorer: the private scoring worker (Render private service). Holds NO database URL and no secret other than
// SCORER_SECRET. Every request except /health must carry a valid HMAC (hmac.mjs).
//   GET  /health -> {ok, chromium, available:{<masterId>:boolean}}
//   POST /score  {masterId, brief, content} -> ScoreResult (never 5xx for a checker problem; `error` is set instead)
//   POST /pdf    {html} -> application/pdf
// Env: SCORER_SECRET (required, >= 32 chars), PORT (default 4800), HOST (default 127.0.0.1; Render: 0.0.0.0),
//      CHROME_PATH (optional), MASTERS_DISABLED (qa-testing is always off in production unless QA_ENABLED=true),
//      SCORER_CONCURRENCY (default 1), SCORER_MAX_QUEUE (waiting jobs beyond the running ones, default 2; more -> 503).
// A job whose request is closed (the API gave up) is dropped from the queue, or killed if it is already running.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createVerifier } from './hmac.mjs';
import { scoreInSandbox, createGate, qaSupported, sweepStaleJobDirs } from './sandbox.mjs';
import { htmlToPdf, MAX_HTML_BYTES } from './pdf.mjs';
import { resolveChrome } from './chrome.mjs';
import { MASTER_IDS, isMasterId, usesBrowser, disabledMasters, failure } from './opts.mjs';

const MAX_BODY = 6_000_000;

export function availability(chromium, disabled) {
  return Object.fromEntries(MASTER_IDS.map((id) => [id, !disabled.has(id) && (!usesBrowser(id) || chromium) && (id !== 'qa-testing' || qaSupported())]));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('body too large'), { status: 413 })); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}

const send = (res, status, obj) => { const b = JSON.stringify(obj); res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(b), 'cache-control': 'no-store' }); res.end(b); };

/**
 * @param {{secret:string, chromePath?:string|null, disabled?:Set<string>, concurrency?:number, maxQueue?:number, score?:Function, pdf?:Function}} cfg
 */
export function createScorerServer(cfg) {
  const verify = createVerifier(cfg.secret);
  const chromePath = cfg.chromePath === undefined ? resolveChrome() : cfg.chromePath;
  const disabled = cfg.disabled || disabledMasters();
  const gate = createGate(cfg.concurrency || 1, { maxQueue: Number.isFinite(cfg.maxQueue) ? cfg.maxQueue : 2 });
  const score = cfg.score || ((p) => scoreInSandbox({ ...p, chromePath, workerHost: true }));
  const pdf = cfg.pdf || ((html) => htmlToPdf(html, chromePath));
  const busy = (res) => send(res, 503, { error: 'scorer busy', fault: 'platform' });

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://scorer');
    try {
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, chromium: !!chromePath, available: availability(!!chromePath, disabled) });
      if (req.method !== 'POST' || !['/score', '/pdf'].includes(url.pathname)) return send(res, 404, { error: 'not found' });
      const body = await readBody(req, MAX_BODY);
      const v = verify({ method: req.method, path: url.pathname, headers: req.headers, body });
      if (!v.ok) return send(res, 401, { error: 'unauthorized' });
      let input;
      try { input = JSON.parse(body.toString('utf8')); } catch { return send(res, 400, { error: 'invalid json' }); }

      if (url.pathname === '/score') {
        const { masterId, brief, content } = input || {};
        if (!isMasterId(masterId)) return send(res, 400, { error: 'unknown master' });
        if (disabled.has(masterId)) return send(res, 200, failure('master disabled on this scorer'));
        if (usesBrowser(masterId) && !chromePath) return send(res, 200, failure('scoring unavailable: no Chromium on the scorer'));
        if (typeof content !== 'string') return send(res, 400, { error: 'content must be a string' });
        const safeBrief = brief && typeof brief === 'object' && typeof brief.id === 'string' ? brief : null;
        // the API stops waiting after its own timeout: then drop the job (queued) or kill it (running)
        const ac = new AbortController();
        res.on('close', () => { if (!res.writableFinished) ac.abort(); });
        let result;
        try { result = await gate(() => score({ masterId, brief: safeBrief, content, signal: ac.signal }), { signal: ac.signal }); }
        catch (e) { if (e.code === 'BUSY') return busy(res); if (e.code === 'ABORTED') return res.destroy(); throw e; }
        if (ac.signal.aborted) return res.destroy();
        return send(res, 200, result);
      }
      // /pdf
      if (!chromePath) return send(res, 503, { error: 'no chromium' });
      if (typeof input?.html !== 'string' || Buffer.byteLength(input.html) > MAX_HTML_BYTES) return send(res, 400, { error: 'html required (max 5 MB)' });
      let buf;
      try { buf = await gate(() => pdf(input.html)); } catch (e) { if (e.code === 'BUSY') return busy(res); throw e; }
      res.writeHead(200, { 'content-type': 'application/pdf', 'content-length': buf.length, 'cache-control': 'no-store' });
      return res.end(buf);
    } catch (e) {
      if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'internal error' });
      else res.destroy();
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const secret = process.env.SCORER_SECRET || '';
  let server;
  const maxQueue = process.env.SCORER_MAX_QUEUE === undefined ? 2 : Math.max(0, Number(process.env.SCORER_MAX_QUEUE) || 0);
  try { server = createScorerServer({ secret, concurrency: Number(process.env.SCORER_CONCURRENCY) || 1, maxQueue }); }
  catch (e) { console.error('hue-scorer: ' + e.message); process.exit(1); }
  const port = Number(process.env.PORT) || 4800;
  const host = process.env.HOST || '127.0.0.1';
  server.requestTimeout = 180_000;
  const swept = sweepStaleJobDirs(); // job dirs left behind by a crash of an earlier run
  if (swept) console.log(`hue-scorer: removed ${swept} stale job dir(s)`);
  server.listen(port, host, () => {
    const chrome = resolveChrome();
    console.log(`hue-scorer listening on ${host}:${port}; chromium ${chrome ? 'found' : 'NOT found (browser masters and /pdf unavailable)'}; disabled: ${[...disabledMasters()].join(',') || 'none'}`);
  });
}
