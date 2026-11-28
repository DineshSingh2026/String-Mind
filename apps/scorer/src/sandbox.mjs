// Runs ONE scoring in a fresh, locked-down child process (BUILD_PLAN C3). Used by the scorer worker (server.mjs)
// and, for server-safe scoring, by the API (apps/api/src/modules/master-courses/scorer-client.ts).
//
//   child = [timeout -s KILL <limit+10> (Linux)] node --permission --allow-fs-read=<this master's dir, bench (browser
//                masters), the exact npm packages its checker imports, jobdir> --allow-fs-write=<jobdir>
//                [--allow-child-process (browser masters, QA only)] --max-old-space-size=<128|256> --import no-net.mjs
//                runner.mjs <jobdir>/job.json
//   env   = PATH, HOME/TMP/TEMP/TMPDIR = jobdir, CHROME_PATH, HUE_HARNESS_FILE, HUE_BROWSER_POOL (+ SystemRoot on
//           Windows). Nothing else.
//   limit = 60 s (text) / 120 s (browser, QA) wall clock, then the whole process tree is killed. Linux: an RSS cap on
//           the tree sized to the host (treeCapMb).
//   after = the job dir is deleted. Job dirs left behind by a crash are swept at start-up (sweepStaleJobDirs).
//
// Every error result carries `fault`: 'submission' only with evidence that the agent's content caused it (too large,
// a hung or crashed page, a renderer/QA test process that blew the memory cap); otherwise 'platform'.
import { spawn, execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { MASTERS_DIR, MASTER_DATA, isMasterId, outputExt, checkerOpts, needsChildProcess, timeoutMs, normalise, failure, asFault, usesBrowser, WORKER_ONLY } from './opts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const NO_NET = path.join(HERE, 'no-net.mjs');
const RUNNER = path.join(HERE, 'runner.mjs');
export const MAX_CONTENT_BYTES = 400_000; // web-development bundles reach ~120 KB; DB keeps at most 150K chars
const MAX_STDOUT = 4_000_000;
const HEAP_MB = { text: 128, worker: 256 };
const QA_HEAP_MB = 128;
export const JOB_PREFIX = 'hue-score-';

/** FIFO concurrency gate. maxQueue bounds the number of WAITING jobs (beyond it the call rejects with code BUSY);
 *  an AbortSignal removes a job that has not started yet (rejects with code ABORTED). */
export function createGate(n, { maxQueue = Infinity } = {}) {
  let active = 0; const queue = [];
  const next = () => {
    if (active >= n || !queue.length) return;
    active++;
    const { fn, res, rej } = queue.shift();
    Promise.resolve().then(fn).then(res, rej).finally(() => { active--; next(); });
  };
  const gate = (fn, { signal } = {}) => new Promise((res, rej) => {
    if (signal?.aborted) return rej(Object.assign(new Error('request abandoned'), { code: 'ABORTED' }));
    if (active >= n && queue.length >= maxQueue) return rej(Object.assign(new Error('scorer busy'), { code: 'BUSY' }));
    const item = { fn, res, rej };
    queue.push(item);
    signal?.addEventListener('abort', () => {
      const i = queue.indexOf(item);
      if (i >= 0) { queue.splice(i, 1); rej(Object.assign(new Error('request abandoned'), { code: 'ABORTED' })); }
    }, { once: true });
    next();
  });
  gate.stats = () => ({ active, waiting: queue.length });
  return gate;
}

const existing = (...ps) => ps.filter((p) => { try { fs.accessSync(p); return true; } catch { return false; } });
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

// ---------------------------------------------------------------- fs allow-list (REVIEW_SANDBOX finding 3)
// npm workspaces put links in the repo's node_modules (node_modules/@aix/api -> apps/api), and Node's permission model
// follows links, so allowing a whole node_modules folder allows apps/api. Instead the child may read exactly the
// packages its checker imports, plus their dependencies, each as its REAL path, and only if that real path lies
// inside a node_modules folder (a workspace link resolves to apps/... and is dropped).

/** Packages each checker imports from node_modules (resolved from the master's dir and, for browser masters, bench). */
export function checkerPackages(masterId) {
  if (usesBrowser(masterId)) return ['playwright-core', 'axe-core'];
  if (masterId === 'backend-api') return ['yaml', '@stoplight/spectral-core', '@stoplight/spectral-parsers', '@stoplight/spectral-rulesets', '@stoplight/spectral-functions', 'ajv', 'ajv-formats'];
  return [];
}

const NM = `${path.sep}node_modules${path.sep}`;
function findPackageDir(name, fromDir) {
  for (let d = path.resolve(fromDir); ; d = path.dirname(d)) {
    const cand = path.join(d, 'node_modules', ...name.split('/'));
    if (isFile(path.join(cand, 'package.json'))) return cand;
    if (path.dirname(d) === d) return null;
  }
}

/**
 * Real paths of `names` and everything they depend on (dependencies, optionalDependencies, peerDependencies), resolved
 * the way Node resolves them (nearest node_modules upwards). Anything whose real path is not inside a node_modules
 * folder (workspace links) is skipped and reported in `rejected`.
 * @returns {{dirs: string[], rejected: string[]}}
 */
export function packageClosure(names, fromDirs) {
  const dirs = new Set(); const rejected = [];
  const queue = [];
  for (const from of fromDirs) for (const n of names) queue.push([n, from]);
  while (queue.length) {
    const [name, from] = queue.shift();
    const dir = findPackageDir(name, from);
    if (!dir) continue;
    let real;
    try { real = fs.realpathSync.native(dir); } catch { continue; }
    if (!(real + path.sep).includes(NM)) { if (!rejected.includes(real)) rejected.push(real); continue; }
    if (dirs.has(real)) continue;
    dirs.add(real);
    let pj = {};
    try { pj = JSON.parse(fs.readFileSync(path.join(real, 'package.json'), 'utf8')); } catch { /* no manifest: no deps */ }
    for (const dep of Object.keys({ ...pj.dependencies, ...pj.optionalDependencies, ...pj.peerDependencies })) queue.push([dep, real]);
  }
  return { dirs: [...dirs], rejected };
}

const within = (p, roots) => roots.some((r) => p === r || p.startsWith(r.endsWith(path.sep) ? r : r + path.sep));

/** Paths the checker child may read. Never a whole node_modules folder, never apps/api, .env files or storage. */
export function readAllowList(masterId, jobDir, chromePath) {
  const masterDir = path.join(MASTERS_DIR, masterId);
  const bench = path.join(MASTER_DATA, 'bench');
  const roots = existing(masterDir, ...(usesBrowser(masterId) ? [bench] : []));
  const from = usesBrowser(masterId) ? [bench, masterDir] : [masterDir];
  const realRoots = roots.map((r) => { try { return fs.realpathSync.native(r); } catch { return r; } });
  const pkgs = packageClosure(checkerPackages(masterId), from).dirs.filter((d) => !within(d, realRoots));
  return [
    ...roots, ...pkgs,
    RUNNER, NO_NET, jobDir,
    ...(chromePath && usesBrowser(masterId) ? existing(chromePath) : []),
  ];
}

/** QA coverage inside the sandbox needs the inspector permission flag (Node >= 24). */
export const qaSupported = () => process.allowedNodeEnvironmentFlags.has('--allow-inspector');

// ---------------------------------------------------------------- memory (REVIEW_SANDBOX finding 6)
/** Memory this process may use, in MB: the cgroup limit when there is one (Render), else physical RAM. */
export function hostMemoryMb() {
  const total = os.totalmem();
  const c = typeof process.constrainedMemory === 'function' ? Number(process.constrainedMemory()) : 0;
  return Math.floor((c > 0 && c < total ? c : total) / 1048576);
}
/**
 * RSS ceiling (MB) for one scoring's whole process tree (enforced on Linux). Defaults: 224 MB text, 1536 MB browser/QA,
 * never more than 44% (text) / 70% (browser, QA) of the host's memory, so one scoring cannot OOM-kill the API
 * (starter: 512 MB -> 224 / 358 MB). Override with SCORER_TEXT_RSS_MB / SCORER_BROWSER_RSS_MB.
 */
export function treeCapMb(kind, env = process.env, hostMb = hostMemoryMb()) {
  const text = kind === 'text';
  const fromEnv = Number(env[text ? 'SCORER_TEXT_RSS_MB' : 'SCORER_BROWSER_RSS_MB']);
  let cap = Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : (text ? 224 : 1536);
  if (hostMb > 0) cap = Math.min(cap, Math.floor(hostMb * (text ? 0.44 : 0.7)));
  return Math.max(96, Math.floor(cap));
}
/** Parallel pages / test processes a checker may run for a given tree cap (browser checkers and QA honour it). */
export const workerPool = (capMb) => (capMb >= 1200 ? 8 : capMb >= 700 ? 4 : 2);

/** Node flags for the QA grandchild (the agent's own test file): its own temp dir only, no child processes. */
export function qaSandboxOpts(capMb = treeCapMb('worker')) {
  return {
    sandboxNodeArgs: ['--permission', '--allow-fs-read={dir}', '--allow-fs-write={dir}', `--allow-fs-read=${NO_NET}`, `--max-old-space-size=${QA_HEAP_MB}`, '--import', pathToFileURL(NO_NET).href, '--experimental-test-isolation=none'],
    // Node >= 24: node:test coverage needs the inspector permission (no-net.mjs disables the public inspector API).
    // Node 22 has no inspector permission (and no such flag); coverage works there without it.
    sandboxCoverageArgs: qaSupported() ? ['--allow-inspector'] : [],
    env: { TMP: '{dir}', TEMP: '{dir}', TMPDIR: '{dir}', HOME: '{dir}', ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot || 'C:\\Windows' } : {}) },
    concurrency: workerPool(capMb),
  };
}

function childEnv(jobDir, chromePath, extra) {
  const env = { PATH: process.env.PATH || process.env.Path || '', HOME: jobDir, TMP: jobDir, TEMP: jobDir, TMPDIR: jobDir, ...extra };
  if (chromePath) env.CHROME_PATH = chromePath;
  // Windows: Chrome refuses DevTools-pipe launches when USERPROFILE points at an unusual folder ("requires a
  // non-default data directory"), so USERPROFILE/LOCALAPPDATA are left unset rather than redirected.
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot || 'C:\\Windows';
  return env;
}

// Linux: the child's descendants from /proc (ppid links). Playwright starts Chromium detached (its own process
// group and session), so a process-group kill alone would miss it; walking ppid links finds it while its parent lives.
function procTable() {
  const rows = [];
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const stat = fs.readFileSync(`/proc/${d}/stat`, 'utf8');
      const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      rows.push({ pid: Number(d), ppid: Number(f[1]), rssKb: Number(f[21]) * 4 });
    } catch { /* process ended */ }
  }
  return rows;
}
export function descendants(rootPid, table = procTable()) {
  const kids = new Map();
  for (const r of table) { if (!kids.has(r.ppid)) kids.set(r.ppid, []); kids.get(r.ppid).push(r); }
  const out = []; const stack = [rootPid];
  while (stack.length) { const p = stack.pop(); for (const r of kids.get(p) || []) { out.push(r); stack.push(r.pid); } }
  return out;
}
function treeRows(pid) {
  const table = procTable();
  const self = table.find((r) => r.pid === pid);
  return [...(self ? [self] : []), ...descendants(pid, table)];
}
const cmdline = (pid) => { try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').join(' '); } catch { return ''; } };
/** Agent code runs in Chromium renderers and in the QA test-file process (its temp dir is qa-master-*). */
export const isAgentProcess = (cmd) => /--type=renderer\b/.test(cmd) || /qa-master-/.test(cmd);
/** Whose fault is a memory-cap kill? The agent's only if one agent process alone holds more than half the cap. */
export function memoryFault(rows, capMb, cmdOf = (r) => cmdline(r.pid)) {
  const big = rows.filter((r) => r.rssKb / 1024 > capMb / 2);
  return big.some((r) => isAgentProcess(cmdOf(r))) ? 'submission' : 'platform';
}

/** Kill a process and everything it started (Chromium, QA test runs). */
export function killTree(child) {
  if (!child?.pid) return;
  try {
    if (process.platform === 'win32') {
      if (child.exitCode === null && child.signalCode === null) execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
      return;
    }
    const pids = process.platform === 'linux' ? descendants(child.pid).map((r) => r.pid) : [];
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* group gone */ } // detached => the child leads its own group
    for (const pid of pids) { try { process.kill(-pid, 'SIGKILL'); } catch { /* not a group leader */ } try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
  } catch { try { child.kill('SIGKILL'); } catch { /* gone */ } }
}

function rmDir(dir) {
  for (let i = 0; i < 10; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); return true; } catch { /* Chrome may still hold files on Windows */ }
    const until = Date.now() + 300; while (Date.now() < until) { /* brief spin; rare path */ }
  }
  return false;
}

// ---------------------------------------------------------------- crash leftovers (REVIEW_SANDBOX finding 11)
const ACTIVE = new Set();
/** Deletes `<root>/hue-score-*` directories older than maxAgeMs that no scoring in this process is using. */
export function sweepStaleJobDirs(root = os.tmpdir(), maxAgeMs = 10 * 60_000, now = Date.now()) {
  let removed = 0;
  let names = [];
  try { names = fs.readdirSync(root); } catch { return 0; }
  for (const name of names) {
    if (!name.startsWith(JOB_PREFIX)) continue;
    const p = path.join(root, name);
    try {
      const st = fs.lstatSync(p);
      if (!st.isDirectory() || st.isSymbolicLink() || now - st.mtimeMs < maxAgeMs) continue;
      if (ACTIVE.has(fs.realpathSync.native(p))) continue;
      fs.rmSync(p, { recursive: true, force: true });
      removed++;
    } catch { /* in use or already gone */ }
  }
  return removed;
}
const sweptRoots = new Set();

// Linux: a hard lifetime for the child even if this process dies (the kill timer lives here). Chromium follows when
// its DevTools pipe to the checker closes.
const TIMEOUT_BIN = process.platform === 'linux' ? ['/usr/bin/timeout', '/bin/timeout'].find(isFile) || null : null;

const readHarness = (file) => { try { const p = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(p) ? p : []; } catch { return []; } };
const harnessFault = (problems) => (problems.length && problems.every((p) => p?.fault === 'submission') ? 'submission' : 'platform');

/**
 * Score one submission in the sandbox. Never throws: on any failure it returns a ScoreResult with `error` and `fault`.
 * workerHost: set only by the scorer worker (server.mjs). In production the API host refuses worker-only masters
 * (agent code executes there), whatever SCORER_MODE says.
 * @param {{masterId:string, brief?:{id:string}|null, content:string, chromePath?:string|null, jobRoot?:string, timeoutMs?:number, testChecker?:string, workerHost?:boolean, signal?:AbortSignal}} p
 * @returns {Promise<import('../../api/src/modules/master-courses/types.ts').ScoreResult & {killed?: string}>}
 */
export async function scoreInSandbox(p) {
  const t0 = Date.now();
  const ms = () => Date.now() - t0;
  if (!isMasterId(p.masterId)) return failure('unknown master', 0);
  if (typeof p.content !== 'string') return failure('content must be a string', 0, 'submission');
  if (Buffer.byteLength(p.content) > MAX_CONTENT_BYTES) return failure(`submission larger than ${MAX_CONTENT_BYTES} bytes`, 0, 'submission');
  const masterId = p.masterId;
  if (process.env.NODE_ENV === 'production' && WORKER_ONLY.includes(masterId) && !p.workerHost) return failure('scoring unavailable: this master runs agent code and is scored only on the scorer worker', 0);
  const chromePath = usesBrowser(masterId) ? (p.chromePath || null) : null;
  if (usesBrowser(masterId) && !chromePath) return failure('scoring unavailable: no Chromium on this host', 0);
  // Node 22's test runner produces no coverage at all under --permission (and has no --allow-inspector), so two QA
  // checks would silently fail. Refuse instead of scoring unfairly. Node >= 24 works (verified).
  if (masterId === 'qa-testing' && !qaSupported()) return failure('scoring unavailable: qa-testing needs Node 24 or newer on the scorer', 0);
  if (p.signal?.aborted) return failure('scoring abandoned: the request was closed', 0);

  const root = p.jobRoot || os.tmpdir();
  let jobDir;
  try {
    fs.mkdirSync(root, { recursive: true });
    if (!sweptRoots.has(root)) { sweptRoots.add(root); sweepStaleJobDirs(root); }
    jobDir = fs.realpathSync.native(fs.mkdtempSync(path.join(root, JOB_PREFIX)));
  } catch (e) { return failure('could not create job dir: ' + e.message, ms()); }
  ACTIVE.add(jobDir);

  const kind = needsChildProcess(masterId) ? 'worker' : 'text';
  const cap = treeCapMb(kind);
  const nonce = crypto.randomBytes(16).toString('hex');
  const file = path.join(jobDir, `submission.${outputExt(masterId)}`);
  const harnessFile = path.join(jobDir, 'harness.json');
  let opts;
  try { opts = { ...checkerOpts(masterId, p.brief || null), ...(masterId === 'qa-testing' ? qaSandboxOpts(cap) : {}) }; }
  catch (e) { ACTIVE.delete(jobDir); rmDir(jobDir); return failure('bad brief: ' + e.message, ms()); }
  fs.writeFileSync(file, p.content);
  // testChecker: escape tests only (a probe module standing in for a compromised checker). Never set by server.mjs,
  // which forwards only masterId/brief/content, and ignored in production.
  const probe = p.testChecker && process.env.NODE_ENV !== 'production' ? path.resolve(p.testChecker) : null;
  const checker = probe || path.join(MASTERS_DIR, masterId, 'checks.mjs');
  fs.writeFileSync(path.join(jobDir, 'job.json'), JSON.stringify({ checker, file, opts, nonce }));

  const nodeArgs = [
    '--permission',
    ...[...readAllowList(masterId, jobDir, chromePath), ...(probe ? [probe] : [])].map((r) => `--allow-fs-read=${r}`),
    `--allow-fs-write=${jobDir}`,
    ...(needsChildProcess(masterId) ? ['--allow-child-process'] : []),
    `--max-old-space-size=${HEAP_MB[kind]}`,
    '--import', pathToFileURL(NO_NET).href,
    RUNNER, path.join(jobDir, 'job.json'),
  ];
  const limit = p.timeoutMs || timeoutMs(masterId);
  const [cmd, args] = TIMEOUT_BIN
    ? [TIMEOUT_BIN, ['-s', 'KILL', String(Math.ceil(limit / 1000) + 10), process.execPath, ...nodeArgs]]
    : [process.execPath, nodeArgs];

  return await new Promise((resolve) => {
    let out = '', err = '', killed = null, killedFault = 'platform', done = false;
    const child = spawn(cmd, args, {
      cwd: jobDir, env: childEnv(jobDir, chromePath, { HUE_HARNESS_FILE: harnessFile, HUE_BROWSER_POOL: String(workerPool(cap)) }), stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true, detached: process.platform !== 'win32',
    });
    const stop = (why, fault = 'platform') => { if (killed) return; killed = why; killedFault = fault; killTree(child); };
    const timer = setTimeout(() => stop(`time limit ${Math.round(limit / 1000)} s`), limit);
    const onAbort = () => stop('the request was closed');
    p.signal?.addEventListener('abort', onAbort, { once: true });
    let watch = null;
    if (process.platform === 'linux') {
      watch = setInterval(() => {
        try {
          const rows = treeRows(child.pid);
          if (rows.reduce((n, r) => n + r.rssKb, 0) / 1024 > cap) stop(`memory limit ${cap} MB`, memoryFault(rows, cap));
        } catch { /* ignore */ }
      }, 250);
    }
    child.stdout.on('data', (d) => { if (out.length < MAX_STDOUT) out += d; });
    child.stderr.on('data', (d) => { if (err.length < 20_000) err += d; });
    const finish = (code) => {
      if (done) return; done = true;
      clearTimeout(timer); if (watch) clearInterval(watch);
      p.signal?.removeEventListener('abort', onAbort);
      killTree(child); // reap anything left behind (e.g. a hung Chromium)
      setTimeout(() => {
        const problems = readHarness(harnessFile);
        rmDir(jobDir); ACTIVE.delete(jobDir);
        const marker = `@@HUE_RESULT:${nonce}@@`;
        const at = out.lastIndexOf(marker);
        const why = problems.length ? ` (${String(problems[0]?.message || '').slice(0, 160)})` : '';
        if (killed === 'the request was closed') return resolve({ ...failure('scoring abandoned: the request was closed', ms()), killed });
        // a time-limit kill is the agent's fault only when the harness saw its page hang or crash
        if (killed) return resolve({ ...failure(`scoring stopped: ${killed}${why}`, ms(), killedFault === 'submission' ? 'submission' : harnessFault(problems)), killed });
        if (at < 0) return resolve(failure(`checker exited (${code}) without a result${why || (err ? ': ' + err.trim().split(/\r?\n/).slice(-1)[0].slice(0, 200) : '')}`, ms(), harnessFault(problems)));
        let msg;
        try { msg = JSON.parse(out.slice(at + marker.length).split('\n')[0]); } catch { return resolve(failure('unreadable checker result', ms())); }
        if (!msg.ok) return resolve(failure(msg.error || 'checker error', ms(), asFault(msg.fault)));
        const r = normalise(msg.result, ms());
        if (!r.total) return resolve({ ...r, error: 'checker returned no checks', fault: 'platform' });
        resolve(r);
      }, process.platform === 'win32' ? 150 : 0);
    };
    // 'close' fires once stdout is drained; if a leftover grandchild keeps the pipe open, stop waiting after 2 s
    child.on('close', (code) => finish(code));
    child.on('exit', (code) => { setTimeout(() => finish(code), 2000).unref(); });
    child.on('error', (e) => { err += String(e.message); finish(-1); });
  });
}
