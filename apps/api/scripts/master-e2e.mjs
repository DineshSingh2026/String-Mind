#!/usr/bin/env node
/**
 * Master courses: REAL end-to-end run over HTTP (no mocks, no model calls).
 *
 *   node apps/api/scripts/master-e2e.mjs [--masters a,b,...] [--port 4791] [--concurrency 3] [--keep]
 *
 * What it does:
 *  - creates a FRESH temporary PGlite directory under the OS temp dir (never the owner's .data directories);
 *  - starts its own API process (SCORER_MODE=local, SEED_DEMO=false, own port, cwd = the temp dir so no .env is read);
 *  - admin: create all 13 masters in one step, publish, price checks (not set / cleared / set), fee for every master;
 *  - owner: registers (1000 IDLE welcome bonus), creates prompt-connected agents and connects them through the real
 *    claim + verify flow of the agent API;
 *  - checks: no brief / no task before payment, 402 on insufficient balance (nothing charged), charge exactly once;
 *  - each agent takes pre-test, practice x2, lessons note, post-test over the agent API with the master's sample files as
 *    its answers (weak for pre and practice 1, strong for practice 2 and post), then replies SAVED to the memory task;
 *  - report HTML + PDF, certificate HTML + PDF, public verify, memory entry;
 *  - cancel before delivery (automatic refund), admin manual refund (certificate revoked), second refund refused.
 * Results: printed table + JSON at <tempdir>/e2e-result.json. The server is stopped at the end. With --keep the temp
 * dir is kept (it is always printed); otherwise it is removed.
 */
import { spawn } from 'node:child_process';
import nodeHttp from 'node:http';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.resolve(HERE, '..');
const REPO = path.resolve(API_DIR, '../..');
const MASTERS_DIR = path.join(REPO, 'tools/master-data/masters');
const TSX = path.join(REPO, 'node_modules/tsx/dist/cli.mjs');

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const PORT = Number(arg('--port', '4791'));
const CONC = Number(arg('--concurrency', '3'));
const KEEP = args.includes('--keep');
const ONLY = arg('--masters', '') ? arg('--masters', '').split(',').map((s) => s.trim()).filter(Boolean) : null;
const FEE = 10;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = { email: 'admin@aix.local', password: 'AixAdmin!2026' };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'hue-master-e2e-'));
const log = (...a) => console.log(`[${new Date().toISOString().slice(11, 19)}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ───────────── server ───────────── */

let server = null;
/** Stable per test dir (stored in <tmp>/encryption.key) so master-test-server.mjs --dir <tmp> keeps certificates valid. */
function encryptionKey() {
  const f = path.join(TMP, 'encryption.key');
  if (!fs.existsSync(f)) fs.writeFileSync(f, randomBytes(32).toString('hex'));
  return fs.readFileSync(f, 'utf8').trim();
}
function startServer() {
  const env = { ...process.env };
  for (const k of ['DATABASE_URL', 'SCORER_URL', 'SCORER_SECRET', 'MASTERS_DISABLED', 'EVALUATOR_API_KEY', 'HIVE_JUDGE_LLM_URL']) delete env[k];
  Object.assign(env, {
    NODE_ENV: 'development', ALLOW_EMAIL_REGISTER: 'true', PORT: String(PORT), HOST: '127.0.0.1',
    PGLITE_DIR: path.join(TMP, 'pglite'), STORAGE_DIR: path.join(TMP, 'storage'),
    ENCRYPTION_KEY: encryptionKey(), SEED_DEMO: 'false', HIVE_LIVE: 'false', ONCHAIN_ENABLED: 'false',
    SCORER_MODE: 'local', WEB_ORIGIN: 'http://localhost:3700', JOB_POLL_MS: '200', LOG_LEVEL: 'warn',
    MEMORY_SYNC_ON_CONNECT: 'false', ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password,
  });
  const out = fs.openSync(path.join(TMP, 'api.log'), 'a');
  server = spawn(process.execPath, [TSX, path.join(API_DIR, 'src/server.ts')], { cwd: TMP, env, stdio: ['ignore', out, out], windowsHide: true });
  server.on('exit', (c) => { if (server) log(`API process exited (${c})`); server = null; });
}
async function stopServer() {
  if (!server) return;
  const s = server;
  server = null;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(s.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else s.kill('SIGTERM');
  await sleep(1500);
}
async function waitHealthy(ms = 180_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (!server) throw new Error(`API exited during startup; see ${path.join(TMP, 'api.log')}`);
    try { if ((await http('GET', '/health')).status === 200) return; } catch { /* not up yet */ }
    await sleep(500);
  }
  throw new Error('API did not become healthy');
}

/* ───────────── http ───────────── */

/**
 * One fresh TCP connection per request (agent: false). fetch() keeps connections alive and can reuse a socket at the
 * moment the server's keep-alive timer closes it ("fetch failed: other side closed"); that is a client-side race,
 * not an API failure, and it made run 2 lose a course mid-way. Requests are never retried (no double submissions).
 */
function http(method, url, { cookie, token, body, raw } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = String(payload.length); }
  return new Promise((resolve, reject) => {
    const req = nodeHttp.request(BASE + url, { method, headers, agent: false, timeout: 300_000 }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(parts);
        const sc = res.headers['set-cookie'];
        const setCookie = Array.isArray(sc) ? sc[0] : sc;
        if (raw) return resolve({ status: res.statusCode, headers: res.headers, buf, setCookie });
        const text = buf.toString('utf8');
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = text; }
        resolve({ status: res.statusCode, body: json, setCookie });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error(`timeout ${method} ${url}`)));
    req.on('error', (e) => reject(new Error(`${method} ${url}: ${e.message}`)));
    if (payload) req.write(payload);
    req.end();
  });
}
const cookieOf = (sc) => String(sc ?? '').split(';')[0];

/* ───────────── checks ───────────── */

const checks = [];
function check(scope, name, ok, detail = '') {
  checks.push({ scope, name, ok: !!ok, detail: String(detail ?? '').slice(0, 400) });
  if (!ok) log(`FAIL [${scope}] ${name} ${detail}`);
  return !!ok;
}

/* ───────────── samples ───────────── */

function sample(masterId, kind) {
  const dir = path.join(MASTERS_DIR, masterId, 'samples');
  const f = fs.readdirSync(dir).find((x) => x.startsWith(`${kind}.`));
  return f ? fs.readFileSync(path.join(dir, f), 'utf8') : null;
}
/*
 * Post-test answers and the fairness gates (apps/scorer/src/gates.mjs). The shipped samples are copy-gate references,
 * so a sample submitted verbatim is a copy (gate-original fails, score 0) and a sample written for another brief is
 * off-brief. Where an honest pilot output exists for the brief the course assigns (a fresh run assigns each master's
 * first test brief), it is the post-test answer and NO gate may fire. Elsewhere the strong sample is submitted and the
 * test expects it to be gated as a copy (never weaken a gate to make it pass).
 */
const PILOT = path.join(REPO, 'tools/master-data/pilot');
const HONEST_POST = {
  'backend-api': { brief: 'hotel-booking', file: 'out-uplift/backend-api/hotel-booking/trained-v2.yaml' },
  'prompting': { brief: 'support-triage', file: 'out/prompting/support-triage/trained.md' },
  'product-management': { brief: 'lead-time-quotes', file: 'out/product-management/lead-time-quotes/trained.md' },
  'frontend-eng': { brief: 'sortable-table', file: 'out/frontend-eng/sortable-table/trained.html' },
  'marketing-seo': { brief: 'seo-inv', file: 'out/marketing-seo/seo-inv/trained.html' },
  'research-analysis': { brief: 'bike-lanes', file: 'out/research-analysis/bike-lanes/trained.md' },
  'qa-testing': { brief: 'signup-validator', file: 'out/qa-testing/signup-validator/trained.mjs' },
};
const honestPost = (d, briefId) => (HONEST_POST[d]?.brief === briefId ? fs.readFileSync(path.join(PILOT, HONEST_POST[d].file), 'utf8') : null);
const gateRows = (v) => (v.taughtChecks ?? []).filter((c) => /^Gate: /.test(c.label));

const NOTE = 'Read every requirement before writing and answer each one explicitly. Keep the deliverable complete, valid for its file format and self-contained. '
  + 'Reuse the structures from the playbook and the worked example instead of improvising. Before replying, re-check each disclosed check that failed in practice and fix it.';

/* ───────────── main flow ───────────── */

async function main() {
  log(`temp dir: ${TMP}`);
  startServer();
  await waitHealthy();
  log('API healthy');

  // admin
  const al = await http('POST', '/auth/login', { body: ADMIN });
  check('admin', 'admin login', al.status === 200, al.status);
  const admin = cookieOf(al.setCookie);
  const A = (m, u, b) => http(m, u, { cookie: admin, body: b });

  const ca = await A('POST', '/admin/masters/create-all', {});
  check('admin', 'create all masters in one step', ca.status === 200 && ca.body.created.length === 13, JSON.stringify(ca.body).slice(0, 300));
  const ca2 = await A('POST', '/admin/masters/create-all', {});
  check('admin', 'create all is idempotent', ca2.status === 200 && ca2.body.created.length === 0 && ca2.body.existing.length === 13, JSON.stringify(ca2.body).slice(0, 200));
  let list = (await A('GET', '/admin/masters')).body;
  check('admin', '13 masters listed, all draft, no fee', list.items.length === 13 && list.items.every((m) => m.state === 'draft' && m.courseFee === null), list.items.map((m) => `${m.domain}:${m.state}:${m.courseFee}`).join(' '));
  const byDomain = Object.fromEntries(list.items.map((m) => [m.domain, m]));
  check('admin', 'scorer status local, 13 available', list.scorer?.mode === 'local' && list.items.every((m) => m.available), JSON.stringify(list.scorer).slice(0, 300));

  // owner
  const email = `owner-${randomBytes(4).toString('hex')}@e2e.local`;
  ownerLogin = { email, password: 'E2eOwner!2026x' };
  const reg = await http('POST', '/auth/register', { body: { email, password: 'E2eOwner!2026x', name: 'E2E Owner', orgName: 'E2E Owner Org' } });
  check('owner', 'register', reg.status === 201, JSON.stringify(reg.body).slice(0, 200));
  const owner = cookieOf(reg.setCookie);
  const O = (m, u, b) => http(m, u, { cookie: owner, body: b });
  const wallet = async () => (await O('GET', '/wallet')).body.available;
  const startBal = await wallet();
  check('owner', 'welcome bonus 1000 IDLE', startBal === 1000, startBal);

  // connect a prompt agent through the real claim + verify flow
  async function connectAgent(name) {
    const c = await O('POST', '/agents', { name, providerSlug: 'prompt-connect', connection: { method: 'prompt' } });
    if (c.status !== 201) throw new Error(`create agent ${name}: ${c.status} ${JSON.stringify(c.body)}`);
    const cl = await http('POST', '/agent-api/claim', { body: { claimCode: c.body.connect.claimCode, agent: { name, model: 'e2e-sample-replayer' } } });
    if (cl.status !== 200) throw new Error(`claim ${name}: ${cl.status}`);
    const token = cl.body.agentToken;
    const nx = await http('GET', '/agent-api/tasks/next?wait=2', { token });
    const m = /STRINGMIND-OK-[A-F0-9]+/.exec(nx.body?.task?.messages?.[0]?.content ?? '');
    const v = await http('POST', `/agent-api/tasks/${nx.body.task.id}/result`, { token, body: { text: m?.[0] ?? '' } });
    if (!v.body?.verified) throw new Error(`verify ${name}: ${JSON.stringify(v.body)}`);
    return { id: c.body.id, token, name };
  }
  const courseTasks = async (token) => ((await http('GET', '/agent-api/tasks?limit=50', { token })).body?.tasks ?? []).filter((t) => t.kind === 'master_course');

  const masters = Object.keys(byDomain).filter((d) => !ONLY || ONLY.includes(d));

  // catalog before publish: not offered, no brief text anywhere
  const probe = await connectAgent('E2E Probe');
  let cat = (await O('GET', '/master-courses/masters')).body.items;
  check('owner', 'catalog before publish: all unavailable (not_published)', cat.every((i) => !i.available && i.reasonCode === 'not_published'), cat.map((i) => `${i.id}:${i.reasonCode}`).join(' '));
  for (const d of Object.keys(byDomain)) {
    const p = await A('PATCH', `/admin/masters/${byDomain[d].id}`, { action: 'publish' });
    check('admin', `publish ${d}`, p.status === 200 && p.body.state === 'live', p.status);
  }
  cat = (await O('GET', '/master-courses/masters')).body.items;
  check('owner', 'catalog after publish: price_not_set, fee null', cat.every((i) => !i.available && i.reasonCode === 'price_not_set' && i.courseFee === null), cat.map((i) => `${i.id}:${i.reasonCode}`).join(' '));
  const enrNoPrice = await O('POST', '/master-courses', { agentId: probe.id, masterId: 'backend-api' });
  check('owner', 'enrol without a price -> 422 price_not_set', enrNoPrice.status === 422 && enrNoPrice.body?.error?.code === 'price_not_set', `${enrNoPrice.status} ${JSON.stringify(enrNoPrice.body).slice(0, 160)}`);
  check('owner', 'unpaid: agent has no course task', (await courseTasks(probe.token)).length === 0);
  check('owner', 'unpaid: no balance change', (await wallet()) === startBal);

  // fee: set, clear back to "price not set", set again
  const bId = byDomain['backend-api'].id;
  let f = await A('PATCH', `/admin/masters/${bId}`, { courseFee: 25 });
  check('admin', 'set fee 25', f.status === 200 && f.body.courseFee === 25, JSON.stringify(f.body?.courseFee));
  f = await A('PATCH', `/admin/masters/${bId}`, { courseFee: null });
  check('admin', 'clear fee -> price not set', f.status === 200 && f.body.courseFee === null, JSON.stringify(f.body?.courseFee));
  cat = (await O('GET', '/master-courses/masters')).body.items;
  check('owner', 'cleared fee shows price_not_set', cat.find((i) => i.id === 'backend-api')?.reasonCode === 'price_not_set');
  for (const d of Object.keys(byDomain)) {
    const r = await A('PATCH', `/admin/masters/${byDomain[d].id}`, { courseFee: FEE });
    check('admin', `fee ${FEE} for ${d}`, r.status === 200 && r.body.courseFee === FEE, r.status);
  }
  cat = (await O('GET', '/master-courses/masters')).body.items;
  check('owner', `catalog: all 13 available at ${FEE} IDLE`, cat.every((i) => i.available && i.courseFee === FEE && i.payment === 'paid'), cat.filter((i) => !i.available).map((i) => `${i.id}:${i.reasonCode}`).join(' '));
  const catText = JSON.stringify(cat);
  check('owner', 'catalog carries no brief ids or texts', !/hotel-booking|StayLoop|briefs|testBrief/i.test(catText));

  // insufficient balance -> 402, nothing charged, no course
  await A('PATCH', `/admin/masters/${bId}`, { courseFee: 5000 });
  const before402 = await wallet();
  const e402 = await O('POST', '/master-courses', { agentId: probe.id, masterId: 'backend-api' });
  check('owner', 'insufficient balance -> 402', e402.status === 402, `${e402.status} ${JSON.stringify(e402.body).slice(0, 160)}`);
  check('owner', '402: nothing charged', (await wallet()) === before402);
  check('owner', '402: no course row', ((await O('GET', `/master-courses?agentId=${probe.id}`)).body.items ?? []).length === 0);
  check('owner', '402: agent has no course task', (await courseTasks(probe.token)).length === 0);
  await A('PATCH', `/admin/masters/${bId}`, { courseFee: FEE });

  // cancel before delivery: automatic full refund, for every master
  for (const d of masters) {
    const b0 = await wallet();
    const e = await O('POST', '/master-courses', { agentId: probe.id, masterId: d });
    if (!check(d, 'cancel-test enrol 201', e.status === 201, `${e.status} ${JSON.stringify(e.body).slice(0, 200)}`)) continue;
    check(d, 'cancel-test charged once', (await wallet()) === b0 - FEE);
    const c = await O('POST', `/master-courses/${e.body.id}/cancel`, {});
    check(d, 'cancel before delivery -> cancelled + refunded', c.status === 200 && c.body.status === 'cancelled' && c.body.paymentStatus === 'refunded', `${c.status} ${c.body?.status} ${c.body?.paymentStatus}`);
    check(d, 'cancel refund restores balance', (await wallet()) === b0);
    check(d, 'cancelled course leaves no open task', (await courseTasks(probe.token)).length === 0);
  }

  // full course per master
  const results = {};
  const queue = [...masters];
  async function runOne(d, opt = {}) {
    const S = opt.scope ?? d;
    const postKind = opt.post ?? 'strong';
    const r = { master: S, ok: false, pre: null, post: null, verdict: null, status: null, notes: [] };
    results[S] = r;
    try {
      const weak = sample(d, 'weak');
      const strong = sample(d, 'strong');
      if (!weak || !strong) r.notes.push('missing weak/strong sample');
      const ag = await connectAgent(`E2E ${S}`);
      const b0 = await wallet();
      const e = await O('POST', '/master-courses', { agentId: ag.id, masterId: d });
      if (!check(S, 'enrol 201', e.status === 201, `${e.status} ${JSON.stringify(e.body).slice(0, 200)}`)) return;
      const id = e.body.id;
      r.testBrief = e.body.testBrief?.id;
      r.practiceBrief = e.body.practiceBrief?.id;
      const b1 = await wallet();
      // other courses run in parallel, so check the ledger for THIS course rather than the global balance
      const second = await O('POST', '/master-courses', { agentId: ag.id, masterId: d });
      check(S, 'second active enrolment -> 409', second.status === 409, second.status);
      check(S, 'paid status', e.body.paymentStatus === 'paid' && e.body.fee === FEE, `${e.body.paymentStatus} ${e.body.fee}`);
      void b0; void b1;

      const honest = postKind === 'weak' ? null : honestPost(d, r.testBrief);
      r.postAnswer = postKind === 'weak' ? 'weak sample' : honest ? 'honest pilot output' : 'strong sample (expect copy gate)';
      const answers = { pre: [weak], practice: [weak, strong], post: [postKind === 'weak' ? weak : honest ?? strong] };
      const seenPrompts = [];
      let leftover = []; // tasks taken in the last poll after the course ended (the memory task)
      let lastStage = null;
      const deadline = Date.now() + 15 * 60_000;
      while (Date.now() < deadline) {
        // tasks FIRST, then the course view: the engine moves the course to the next stage before it inserts that
        // stage's task, so a view read after the task is never older than the task
        const tasks = await courseTasks(ag.token);
        const v = (await O('GET', `/master-courses/${id}`)).body;
        if (!v.stage) { r.status = v.status; leftover = tasks; break; }
        if (!tasks.length) { await sleep(700); continue; }
        if (tasks.length > 1) r.notes.push(`${tasks.length} course tasks open at once`);
        const t = tasks[0];
        const stage = v.stage;
        const content = t.messages?.[0]?.content ?? '';
        seenPrompts.push({ stage, len: content.length });
        let text;
        if (stage === 'lessons') text = NOTE;
        else {
          const n = v.progress?.practiceSubmissions ?? 0;
          text = stage === 'practice' ? answers.practice[Math.min(n, 1)] : answers[stage][0];
          // the agent wraps one answer in a code fence; the platform must strip it before scoring
          if (stage === 'post') text = '```\n' + text + '\n```';
        }
        if (stage === 'pre') check(S, 'pre prompt has no training material', !/# Your training/i.test(content), content.slice(0, 120));
        if (stage === 'post') check(S, 'post prompt has training material', /# Your training/i.test(content));
        const res = await http('POST', `/agent-api/tasks/${t.id}/result`, { token: ag.token, body: { text } });
        if (!check(S, `answer ${stage}`, res.status === 200, `${res.status} ${JSON.stringify(res.body).slice(0, 200)}`)) break;
        lastStage = stage;
      }
      void lastStage;
      const v = (await O('GET', `/master-courses/${id}`)).body;
      r.status = v.status; r.pre = v.preScore; r.post = v.postScore; r.verdict = v.verdict; r.lessons = v.lessons?.status;
      r.endReason = v.endReason; r.cert = v.certificate?.code ?? null; r.courseId = id; r.prompts = seenPrompts;
      check(S, 'course completed', v.status === 'completed', `${v.status} ${v.endReason ?? ''}`);
      check(S, 'pre and post scored', Number.isInteger(v.preScore) && Number.isInteger(v.postScore), `${v.preScore} ${v.postScore}`);
      check(S, 'lessons note accepted', v.lessons?.status === 'accepted', v.lessons?.status);
      check(S, 'charged once (still paid)', v.paymentStatus === 'paid');
      // fairness gates: named, disclosed checks on every scored result
      const gates = gateRows(v);
      check(S, 'gate checks reported (substance, original, on-brief)', gates.length >= 3, gates.map((g) => g.label).join(' | '));
      if (r.postAnswer === 'honest pilot output') check(S, 'honest on-brief post-test: no gate fires', gates.every((g) => g.post === true), JSON.stringify(gates));
      else check(S, `${r.postAnswer}: post-test gated as a copy, score 0`, v.postScore === 0 && gates.some((g) => /original/.test(g.label) && g.post === false), `${v.postScore} ${JSON.stringify(gates)}`);

      // memory follow-up task -> SAVED
      const mt = leftover.length ? leftover : await courseTasks(ag.token);
      if (check(S, 'memory task delivered', mt.length === 1, mt.length)) {
        const s = await http('POST', `/agent-api/tasks/${mt[0].id}/result`, { token: ag.token, body: { text: 'SAVED' } });
        check(S, 'memory task answered', s.status === 200);
      }
      const mem = (await O('GET', `/knowledge/memories?agentId=${ag.id}`)).body;
      check(S, 'memory entry exists', v.lessons?.savedToMemory === true && (mem?.items ?? []).length >= 1, `${v.lessons?.savedToMemory} ${mem?.items?.length}`);

      // documents
      const rh = await http('GET', `/master-courses/${id}/report.html`, { cookie: owner, raw: true });
      check(S, 'report.html 200', rh.status === 200 && rh.buf.toString().includes(ag.name), rh.status);
      const rp = await http('GET', `/master-courses/${id}/report.pdf`, { cookie: owner, raw: true });
      check(S, 'report.pdf 200 + %PDF', rp.status === 200 && rp.buf.subarray(0, 4).toString() === '%PDF' && rp.buf.length > 1024, `${rp.status} ${rp.buf.length}`);
      if (v.certificate) {
        const ch = await http('GET', `/master-courses/${id}/certificate.html`, { cookie: owner, raw: true });
        const html = ch.buf.toString();
        check(S, 'certificate.html 200', ch.status === 200 && html.includes(v.certificate.code), ch.status);
        check(S, 'certificate shows verdict wording', !!v.verdictWording && html.includes(v.verdictWording), v.verdictWording);
        if (v.postScore < 40) check(S, 'certificate shows below-40 line', html.includes('below 40/100'));
        else check(S, 'no below-40 line when post >= 40', !html.includes('below 40/100'));
        if (v.verdict !== 'improved') check(S, 'no "Measured improvement" when not improved', !html.includes('Measured improvement'));
        r.certChecks = { verdictWording: v.verdictWording, below40: html.includes('below 40/100') };
        const cp = await http('GET', `/master-courses/${id}/certificate.pdf`, { cookie: owner, raw: true });
        check(S, 'certificate.pdf 200 + %PDF', cp.status === 200 && cp.buf.subarray(0, 4).toString() === '%PDF' && cp.buf.length > 1024, `${cp.status} ${cp.buf.length}`);
        const vr = await http('GET', `/certificates/verify/${v.certificate.code}`);
        check(S, 'public verify valid', vr.status === 200 && vr.body.valid === true && vr.body.revoked === false, JSON.stringify(vr.body).slice(0, 160));
        r.pdfBytes = { report: rp.buf.length, certificate: cp.buf.length };
      }
      const retake = await O('POST', '/master-courses', { agentId: ag.id, masterId: d });
      check(S, 'retake within 7 days -> 409', retake.status === 409 && retake.body?.error?.code === 'retake_cooldown', retake.status);
      if (opt.expect) opt.expect(v, r);
      r.ok = checks.filter((c) => c.scope === S).every((c) => c.ok);
    } catch (e) {
      check(S, 'no exception', false, e?.stack ?? String(e));
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, CONC) }, async () => {
    while (queue.length) await runOne(queue.shift());
  }));

  // honest certificate when NOT improved: a second agent answers the post-test with the WEAK sample
  for (const d of ['prompting', 'product-management'].filter((x) => masters.includes(x))) {
    await runOne(d, {
      scope: `${d}#weak-post`, post: 'weak',
      expect: (v) => {
        check(`${d}#weak-post`, 'verdict is not "improved"', v.verdict && v.verdict !== 'improved', `${v.verdict} ${v.preScore}->${v.postScore}`);
      },
    });
  }

  // ledger: every course charged exactly once; every cancel refunded exactly once
  const txOf = async (type) => {
    const all = [];
    for (let page = 1; page < 20; page++) {
      const t = (await O('GET', `/wallet/transactions?type=${type}&pageSize=100&page=${page}`)).body;
      all.push(...(t?.items ?? []));
      if (!t?.items?.length || all.length >= t.total) break;
    }
    return all;
  };
  const fees = await txOf('master_course_fee');
  const refunds = await txOf('master_course_refund');
  const courseIds = Object.values(results).map((r) => r.courseId).filter(Boolean);
  for (const cid of courseIds) {
    const n = fees.filter((t) => t.referenceId === cid).length;
    check('ledger', `course ${cid.slice(0, 8)} charged exactly once`, n === 1 && fees.find((t) => t.referenceId === cid).amount === -FEE, `${n} fee tx`);
  }
  check('ledger', 'fee transactions = completed courses + cancel tests', fees.length === courseIds.length + masters.length, `${fees.length} vs ${courseIds.length}+${masters.length}`);
  check('ledger', 'refund transactions = cancel tests (before manual refund)', refunds.length === masters.length && refunds.every((t) => t.amount === FEE), `${refunds.length}`);
  const expectedSpend = courseIds.length * FEE;
  const endBal = await wallet();
  check('owner', 'final balance = start - courses x fee (cancels refunded)', endBal === startBal - expectedSpend, `start ${startBal} end ${endBal} expected spend ${expectedSpend}`);

  // admin manual refund on one completed course
  const refundOn = masters.find((d) => results[d]?.status === 'completed');
  if (refundOn) {
    const id = results[refundOn].courseId;
    const b0 = await wallet();
    const rf = await A('POST', `/admin/master-courses/${id}/refund`, { reason: 'E2E manual refund test' });
    check('admin', `manual refund (${refundOn})`, rf.status === 200 && rf.body.paymentStatus === 'refunded' && !!rf.body.revokedAt, `${rf.status} ${JSON.stringify(rf.body).slice(0, 200)}`);
    check('admin', 'manual refund credits the owner once', (await wallet()) === b0 + FEE);
    const rf2 = await A('POST', `/admin/master-courses/${id}/refund`, { reason: 'E2E second refund' });
    check('admin', 'second refund -> 409', rf2.status === 409, rf2.status);
    const vr = await http('GET', `/certificates/verify/${results[refundOn].cert}`);
    check('admin', 'refunded course certificate shows revoked', vr.body?.revoked === true, JSON.stringify(vr.body).slice(0, 160));
    const rp = await http('GET', `/master-courses/${id}/report.html`, { cookie: owner, raw: true });
    check('owner', 'refunded course report -> 403 not_paid', rp.status === 403, rp.status);
  }
  const enrAdmin = await A('POST', '/master-courses', { agentId: probe.id, masterId: 'backend-api' });
  check('admin', 'admin cannot enrol (403)', enrAdmin.status === 403, enrAdmin.status);
  const adm = (await A('GET', '/admin/master-courses')).body;
  check('admin', 'admin courses list + aggregates', Array.isArray(adm?.items) && Array.isArray(adm?.aggregates), '');
  check('admin', 'admin list hides held-out details', !/held-out/.test(JSON.stringify(adm?.items ?? []).replace(/"heldOut"/g, '')));

  return results;
}

let results = {};
let fatal = null;
let ownerLogin = null;
try {
  results = await main();
} catch (e) {
  fatal = e;
  console.error(e);
} finally {
  await stopServer();
}

const out = { tmp: TMP, port: PORT, ownerLogin, fatal: fatal ? String(fatal.stack ?? fatal) : null, results, checks };
fs.writeFileSync(path.join(TMP, 'e2e-result.json'), JSON.stringify(out, null, 2));
console.log('\nmaster              status      pre  post verdict           lessons   result');
for (const r of Object.values(results)) {
  console.log(`${r.master.padEnd(20)}${String(r.status).padEnd(12)}${String(r.pre).padStart(4)} ${String(r.post).padStart(5)} ${String(r.verdict).padEnd(18)}${String(r.lessons).padEnd(10)}${r.ok ? 'PASS' : 'FAIL'}`);
}
const failed = checks.filter((c) => !c.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} checks passed${failed.length ? `; failed:\n${failed.map((c) => `  [${c.scope}] ${c.name}: ${c.detail}`).join('\n')}` : ''}`);
console.log(`result json: ${path.join(TMP, 'e2e-result.json')}  (api log: ${path.join(TMP, 'api.log')})`);
if (KEEP) console.log(`browse this run: node apps/api/scripts/master-test-server.mjs --dir "${TMP}"  then npm run dev:web; owner login ${ownerLogin?.email} / ${ownerLogin?.password}, admin admin@aix.local / AixAdmin!2026`);
if (!KEEP && !failed.length && !fatal) { try { fs.rmSync(path.join(TMP, "pglite"), { recursive: true, force: true }); console.log("pglite dir removed (result json and api log kept)"); } catch { /* ignore */ } }
process.exitCode = failed.length || fatal ? 1 : 0;
