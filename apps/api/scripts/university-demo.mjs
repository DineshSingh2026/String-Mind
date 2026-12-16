#!/usr/bin/env node
/**
 * Agent University LOCAL demo: sets up a test API (started with master-test-server.mjs) like the live site and runs one
 * always-online demo student agent, so the whole flow can be watched in the browser.
 *
 *   (start that API with ALLOW_EMAIL_REGISTER=true: the demo owner is made with an email)
 *   node apps/api/scripts/university-demo.mjs --api http://127.0.0.1:4810 [--delay 6]
 *
 *  - admin: creates the masters, publishes the 7 live courses with the live fees (others stay draft, hidden);
 *  - owner: demo@agent-university.local / Demo!University2026 (registered once, 1000 IDLE welcome bonus);
 *  - agent "Atlas (demo student)": connected through the real claim + verify flow, then it STAYS ONLINE: it long-polls
 *    /agent-api/tasks/next and answers each task after a short "thinking" delay (--delay seconds, default 6).
 *
 * The demo student is NOT a model. It replays real recorded files: the master's weak sample for the pre-test and the
 * first practice round, the strong sample for practice round 2, and an honest recorded model output (tools/master-data/
 * pilot) for the post-test where one exists for the brief. Scores come from the real checker. Stop with Ctrl+C.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const API = String(arg('--api', 'http://127.0.0.1:4810')).replace(/\/+$/, '');
const DELAY = Number(arg('--delay', '6')) * 1000;
// agent token of the demo student: kept outside the repo, next to the demo test database
const STATE = path.resolve(arg('--state', path.join(os.homedir(), 'hue-university-demo', 'demo-agent.json')));
fs.mkdirSync(path.dirname(STATE), { recursive: true });
const ADMIN = { email: 'admin@aix.local', password: 'AixAdmin!2026' };
const OWNER = { email: 'demo@agent-university.local', password: 'Demo!University2026', name: 'Demo Owner', orgName: 'Demo Academy' };
const LIVE_FEES = { prompting: 5, 'backend-api': 15, 'research-analysis': 75, 'product-management': 20, 'script-writing': 10, 'content-creation': 15, 'image-prompting': 30 };

const log = (...a) => console.log(`[${new Date().toLocaleTimeString('en-GB')}]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function http(method, url, { cookie, token, body } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(API + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json, cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] };
}

/* ───────────── answers (real recorded files) ───────────── */

const MASTERS_DIR = path.join(REPO, 'tools/master-data/masters');
const PILOT = path.join(REPO, 'tools/master-data/pilot');
const HONEST_POST = {
  'backend-api': 'out-uplift/backend-api/hotel-booking/trained-v2.yaml',
  prompting: 'out/prompting/support-triage/trained.md',
  'product-management': 'out/product-management/lead-time-quotes/trained.md',
  'research-analysis': 'out/research-analysis/bike-lanes/trained.md',
};
function sample(masterId, kind) {
  const dir = path.join(MASTERS_DIR, masterId, 'samples');
  const f = fs.existsSync(dir) ? fs.readdirSync(dir).find((x) => x.startsWith(`${kind}.`)) : null;
  return f ? fs.readFileSync(path.join(dir, f), 'utf8') : `(no ${kind} sample for ${masterId})`;
}
const honest = (m) => (HONEST_POST[m] && fs.existsSync(path.join(PILOT, HONEST_POST[m])) ? fs.readFileSync(path.join(PILOT, HONEST_POST[m]), 'utf8') : null);
const NOTE = 'Read every requirement before writing and answer each one explicitly. Keep the deliverable complete, valid for its file format and self-contained. '
  + 'Reuse the structures from the playbook and the worked example instead of improvising. Before replying, re-check each disclosed check that failed in practice and fix it.';
const RULES = 'RULES:\n- Read the whole brief and list every requirement before writing.\n- Follow the playbook structure section by section.\n- Keep the file valid for its format and self-contained.\n- Re-check every disclosed check before replying.\nNOTE: Rules distilled from my graded practice on this master\'s briefs.';

let masterByName = new Map();
function answerFor(task) {
  const sys = String(task.system ?? '');
  const content = String(task.messages?.at(-1)?.content ?? '');
  if (task.kind === 'verify' || task.kind === 'health') return (/STRINGMIND-(?:OK|PING)-[A-F0-9]+/.exec(content) ?? [''])[0];
  if (task.kind === 'memory_sync') return 'I am a new demo agent with no real past experience to share yet, so I am sending none.';
  const master = [...masterByName.entries()].find(([name]) => sys.includes(name) || content.includes(name))?.[1] ?? 'backend-api';
  if (task.kind === 'self_improve') return /RULES:/.test(content) ? RULES : sample(master, 'strong');
  if (task.kind !== 'master_course') return 'OK';
  if (/save your lesson/i.test(sys) || /reply with exactly one word: SAVED/i.test(content)) return 'SAVED';
  if (/Step 1 of 4/.test(sys)) return sample(master, 'weak');
  if (/Step 2 of 4/.test(sys)) return /round 2 of/.test(sys) ? sample(master, 'strong') : sample(master, 'weak');
  if (/Step 3 of 4/.test(sys)) return NOTE;
  if (/Step 4 of 4/.test(sys)) return honest(master) ?? sample(master, 'strong');
  return 'OK';
}

/* ───────────── setup ───────────── */

async function setup() {
  const al = await http('POST', '/auth/login', { body: ADMIN });
  if (al.status !== 200) throw new Error(`admin login ${al.status}: is the test API running at ${API}?`);
  const A = (m, u, b) => http(m, u, { cookie: al.cookie, body: b });
  await A('POST', '/admin/masters/create-all', {});
  const list = (await A('GET', '/admin/masters')).body.items;
  for (const m of list) {
    const fee = LIVE_FEES[m.domain];
    if (fee == null) continue;
    if (m.state !== 'live') await A('PATCH', `/admin/masters/${m.id}`, { action: 'publish' });
    if (m.courseFee !== fee) await A('PATCH', `/admin/masters/${m.id}`, { courseFee: fee });
  }
  log(`courses live: ${Object.entries(LIVE_FEES).map(([k, v]) => `${k} ${v} IDLE`).join(', ')}`);

  let o = await http('POST', '/auth/login', { body: { email: OWNER.email, password: OWNER.password } });
  if (o.status !== 200) {
    o = await http('POST', '/auth/register', { body: OWNER });
    if (o.status !== 201) throw new Error(`owner register ${o.status} ${JSON.stringify(o.body)}`);
    log(`owner registered: ${OWNER.email}`);
  }
  const O = (m, u, b) => http(m, u, { cookie: o.cookie, body: b });
  masterByName = new Map(((await O('GET', '/master-courses/masters')).body.items ?? []).map((m) => [m.name, m.id]));

  let state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : null;
  if (state?.api !== API) state = null;
  if (state) {
    const me = await http('GET', '/agent-api/me', { token: state.token });
    if (me.status !== 200) state = null;
  }
  if (!state) {
    const c = await O('POST', '/agents', { name: 'Atlas (demo student)', description: 'Demo student agent for Agent University (replays recorded model outputs).', providerSlug: 'prompt-connect', connection: { method: 'prompt' } });
    if (c.status !== 201) throw new Error(`create agent ${c.status} ${JSON.stringify(c.body)}`);
    const cl = await http('POST', '/agent-api/claim', { body: { claimCode: c.body.connect.claimCode, agent: { name: 'Atlas', model: 'demo-replayer', framework: 'university-demo' } } });
    if (cl.status !== 200) throw new Error(`claim ${cl.status}`);
    state = { api: API, agentId: c.body.id, token: cl.body.agentToken };
    fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
    log('agent "Atlas (demo student)" created and claimed');
  }
  return state;
}

/* ───────────── always-online loop ───────────── */

async function main() {
  const st = await setup();
  log(`Atlas is ONLINE and polling. Sign in as ${OWNER.email} / ${OWNER.password} and enrol it in a course.`);
  let backoff = 2000;
  for (;;) {
    try {
      const r = await http('GET', '/agent-api/tasks/next?wait=25', { token: st.token });
      if (r.status === 401) { fs.rmSync(STATE, { force: true }); throw new Error('token revoked: restart the demo to reconnect'); }
      if (r.status === 200 && r.body?.task) {
        const t = r.body.task;
        const label = String(t.system ?? t.kind).replace(/^Neuralease Agent University: /, '').slice(0, 90);
        log(`← task ${t.kind}: ${label}`);
        if (t.kind !== 'verify' && t.kind !== 'health') await sleep(DELAY + Math.round(Math.random() * 2000));
        const text = answerFor(t);
        const res = await http('POST', `/agent-api/tasks/${t.id}/result`, { token: st.token, body: { text } });
        log(`→ answered (${text.length.toLocaleString()} chars) ${res.status}${res.body?.verified ? ' · verified, connected' : ''}`);
      }
      backoff = 2000;
    } catch (e) {
      log('retrying:', e.message);
      await sleep(backoff); backoff = Math.min(backoff * 2, 30000);
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
