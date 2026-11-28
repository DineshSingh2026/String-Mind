/**
 * QA & Testing master: deterministic, offline checker for ONE node:test file.
 *
 * The test file imports the module under test as './subject.mjs'. At scoring time the correct fixture
 * (fixtures/<id>.mjs) is copied next to a copy of the test file and:
 *   1. the tests must pass against the correct module,
 *   2. line/branch coverage is measured with node's built-in coverage,
 *   3. every hand-written mutant (fixtures/<id>.mutants.mjs) is applied in its own temp dir; a mutant is KILLED when
 *      the test run fails (non-zero exit or timeout),
 *   4. each test is re-run alone (order independence) and smells are detected statically.
 * No model, no network. Typical runtime 5-15 s.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, 'fixtures');
export const FIXTURE_IDS = ['signup-validator', 'cart-pricing', 'business-days', 'csv-parser', 'order-state-machine', 'semver-compare', 'token-bucket', 'text-utils', 'lru-cache'];

const RUN_TIMEOUT = 8000;
const CONCURRENCY = 8;

const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

export async function loadFixture(id) {
  const source = read(path.join(FIX, `${id}.mjs`));
  const mutants = (await import(pathToFileURL(path.join(FIX, `${id}.mutants.mjs`)).href)).default;
  const exports = [...source.matchAll(/^export\s+(?:async\s+)?(?:function|class|const)\s+(\w+)/gm)].map((m) => m[1]);
  return { id, source, mutants, exports };
}

/** Apply one mutant; returns the mutated source or throws if the find string is not present exactly once. */
export function applyMutant(source, m) {
  const first = source.indexOf(m.find);
  if (first < 0) throw new Error(`mutant ${m.id}: find string not present`);
  if (source.indexOf(m.find, first + 1) >= 0) throw new Error(`mutant ${m.id}: find string not unique`);
  const out = source.slice(0, first) + m.replace + source.slice(first + m.find.length);
  if (out === source) throw new Error(`mutant ${m.id}: no change`);
  return out;
}

// Sandbox hooks (used by apps/scorer): opts.sandboxNodeArgs is prepended to every node invocation and opts.env
// replaces the inherited environment. The string '{dir}' in either is replaced by the run's own temp directory.
// opts.sandboxCoverageArgs is added only to the coverage run (node:test coverage needs --allow-inspector).
// Without these opts the checker behaves exactly as before (full process.env, no extra node flags).
function sandboxFor(sb, cwd, coverage) {
  if (!sb) return null;
  const sub = (v) => String(v).split('{dir}').join(cwd);
  const args = [...(sb.sandboxNodeArgs || []), ...(coverage ? sb.sandboxCoverageArgs || [] : [])].map(sub);
  const env = sb.env ? Object.fromEntries(Object.entries(sb.env).map(([k, v]) => [k, sub(v)])) : null;
  return { args, env };
}

function runNode(args, cwd, timeout = RUN_TIMEOUT, sb = null, coverage = false) {
  return new Promise((resolve) => {
    const box = sandboxFor(sb, cwd, coverage);
    const env = box?.env || { ...process.env };
    delete env.NODE_TEST_CONTEXT; // when this checker itself runs under `node --test`
    const p = spawn(process.execPath, [...(box?.args || []), ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let timedOut = false;
    const t = setTimeout(() => { timedOut = true; p.kill('SIGKILL'); }, timeout);
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => { clearTimeout(t); resolve({ code: timedOut ? -1 : code, timedOut, out }); });
    p.on('error', () => { clearTimeout(t); resolve({ code: -2, timedOut, out }); });
  });
}

async function pool(items, fn, n = CONCURRENCY) {
  const res = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; res[k] = await fn(items[k], k); }
  }));
  return res;
}

function makeDir(testText, subjectText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-master-'));
  fs.writeFileSync(path.join(dir, 'subject.test.mjs'), testText);
  fs.writeFileSync(path.join(dir, 'subject.mjs'), subjectText);
  return dir;
}
const rm = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } };

/* ---------- static analysis of the test file ---------- */

/** Strip comments and string/template contents (kept as "" placeholders) so brace counting and keyword scans are safe. */
function stripNoise(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; i++;
      while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; }
      i++; out += `${q}${q}`; continue;
    }
    out += c; i++;
  }
  return out;
}

function matchParen(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')') { depth--; if (depth === 0) return i; }
  }
  return s.length - 1;
}

function splitTopLevel(s) {
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

/** Find test()/it() calls (not describe) with name and body. Uses the raw source for names, stripped source for structure. */
export function extractTests(raw) {
  const clean = stripNoise(raw);
  // clean and raw have different lengths (strings emptied), so scan raw for call sites and use paren matching on a
  // same-length masked copy instead.
  const masked = maskNoise(raw);
  const tests = [];
  const re = /\b(?:test|it)(?:\.(?:only|skip|todo))?\s*\(/g;
  let m;
  while ((m = re.exec(masked))) {
    const open = m.index + m[0].length - 1;
    const close = matchParen(masked, open);
    const argsRaw = raw.slice(open + 1, close);
    const nameMatch = /^\s*(['"`])((?:\\.|(?!\1).)*)\1/s.exec(argsRaw);
    const body = masked.slice(open + 1, close);
    tests.push({ name: nameMatch ? nameMatch[2] : '', body, bodyRaw: argsRaw, modifier: /\.(only|skip|todo)/.exec(m[0])?.[1] || null, lines: argsRaw.split('\n').length });
  }
  void clean;
  return tests;
}

/** Same-length copy of src with comments and string contents replaced by spaces. */
function maskNoise(src) {
  const out = src.split('');
  let i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') { out[i] = ' '; i++; } continue; }
    if (c === '/' && n === '*') { while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] !== '\n') out[i] = ' '; i++; } out[i] = ' '; out[i + 1] = ' '; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; i++;
      while (i < src.length && src[i] !== q) { if (src[i] === '\\') { out[i] = ' '; i++; } if (src[i] !== '\n') out[i] = ' '; i++; }
      i++; continue;
    }
    i++;
  }
  return out.join('');
}

const ASSERT_RE = /\bassert(?:\.\w+)?\s*\(|\.(?:rejects|throws|doesNotThrow|doesNotReject)\s*\(|\bexpect\s*\(/;

function tautological(bodyRaw) {
  return /assert(?:\.ok|\.equal|\.strictEqual)?\s*\(\s*true\s*[,)]/.test(bodyRaw) || /assert\.(?:strictEqual|equal)\(\s*(\d+|true|'[^']*')\s*,\s*\1\s*[,)]/.test(bodyRaw);
}

const normBody = (b) => b.replace(/\s+/g, ' ').replace(/(['"`])(?:\\.|(?!\1).)*\1/g, (s) => s).trim();

/* ---------- node run helpers ---------- */

function parseTap(out) {
  const g = (k) => { const m = new RegExp(`^# ${k} (\\d+)`, 'm').exec(out); return m ? Number(m[1]) : 0; };
  return { tests: g('tests'), pass: g('pass'), fail: g('fail'), cancelled: g('cancelled'), skipped: g('skipped'), todo: g('todo') };
}

function parseCoverage(out) {
  // tap prints:  # subject.mjs | 100.00 | 100.00 | 100.00 | 12-14
  const m = /^#\s+subject\.mjs\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/m.exec(out);
  return m ? { line: Number(m[1]), branch: Number(m[2]), funcs: Number(m[3]) } : null;
}

export function detectFixture(text, forced) {
  if (forced) return forced;
  const m = /fixture:\s*([a-z-]+)/i.exec(text);
  if (m && FIXTURE_IDS.includes(m[1])) return m[1];
  let best = null, bestN = 0;
  for (const id of FIXTURE_IDS) {
    const src = read(path.join(FIX, `${id}.mjs`));
    const names = [...src.matchAll(/^export\s+(?:async\s+)?(?:function|class|const)\s+(\w+)/gm)].map((x) => x[1]);
    const n = names.filter((x) => new RegExp(`\\b${x}\\b`).test(text)).length / names.length;
    if (n > bestN) { bestN = n; best = id; }
  }
  return best;
}

/* ---------- main ---------- */

export async function scoreFile(file, opts = {}) {
  const text = read(file);
  const id = detectFixture(text, opts.fixture);
  const sb = opts.sandboxNodeArgs || opts.env ? { sandboxNodeArgs: opts.sandboxNodeArgs, sandboxCoverageArgs: opts.sandboxCoverageArgs, env: opts.env } : null;
  // parallel test processes: opts.concurrency (the sandbox lowers it on small hosts), at most CONCURRENCY
  const lanes = Math.max(1, Math.min(CONCURRENCY, Number(opts.concurrency) || CONCURRENCY));
  const checks = [];
  const add = (cid, group, label, pass, detail) => checks.push({ id: cid, group, label, pass: !!pass, detail: String(detail) });
  const fx = await loadFixture(id);
  const masked = maskNoise(text);
  const tests = extractTests(text);
  const dirs = [];
  try {
    /* 1. run against the correct module with coverage */
    const base = makeDir(text, fx.source);
    dirs.push(base);
    const baseRun = await runNode(['--test', '--test-reporter=tap', '--experimental-test-coverage', '--test-coverage-include=subject.mjs', 'subject.test.mjs'], base, 15000, sb, true);
    const tap = parseTap(baseRun.out);
    const cov = parseCoverage(baseRun.out);
    const passes = baseRun.code === 0 && tap.pass >= 1 && tap.fail === 0;

    // leaf test names for isolation: top-level names reported by tap at depth 0 or any depth
    const names = [...new Set(tests.map((t) => t.name).filter(Boolean))];

    /* 2. mutation */
    let killed = 0;
    const byFn = {};
    const survivors = [];
    if (passes) {
      const results = await pool(fx.mutants, async (m) => {
        const d = makeDir(text, applyMutant(fx.source, m));
        dirs.push(d);
        const r = await runNode(['--test', '--test-reporter=tap', 'subject.test.mjs'], d, RUN_TIMEOUT, sb);
        rm(d);
        return { m, killed: r.code !== 0 };
      }, lanes);
      for (const r of results) {
        byFn[r.m.fn] ||= { k: 0, n: 0 };
        byFn[r.m.fn].n++;
        if (r.killed) { killed++; byFn[r.m.fn].k++; } else survivors.push(r.m.id);
      }
    }
    const mutTotal = fx.mutants.length;
    const mutPct = passes ? Math.round((killed / mutTotal) * 100) : 0;

    /* 3. isolation: each named test alone */
    let isoFail = [];
    if (passes && names.length) {
      const sample = names.slice(0, 16);
      const res = await pool(sample, async (n) => {
        const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const r = await runNode(['--test', '--test-reporter=tap', `--test-name-pattern=^${esc}$`, 'subject.test.mjs'], base, RUN_TIMEOUT, sb);
        const t = parseTap(r.out);
        return { n, ok: r.code === 0 && t.fail === 0 };
      }, lanes);
      isoFail = res.filter((r) => !r.ok).map((r) => r.n);
    }

    /* ---- taught checks ---- */
    add('passes-on-correct', 'taught', 'Tests run and all pass against the correct module (./subject.mjs)', passes, passes ? `${tap.pass} passed` : `exit ${baseRun.code}; pass ${tap.pass}, fail ${tap.fail}; ${baseRun.out.split('\n').filter((l) => /not ok|Error|error:/.test(l)).slice(0, 3).join(' | ').slice(0, 300)}`);
    add('node-test-imports', 'taught', "Uses node:test and node:assert (ES module imports)", /from\s+['"]node:test['"]/.test(text) && /from\s+['"]node:assert(?:\/strict)?['"]/.test(text), 'imports checked');
    add('enough-tests', 'taught', 'At least 8 separate tests', tests.length >= 8, `${tests.length} tests`);
    const noAssert = tests.filter((t) => !ASSERT_RE.test(t.body) && !t.modifier);
    add('every-test-asserts', 'taught', 'Every test contains at least one assertion', tests.length > 0 && noAssert.length === 0, noAssert.length ? `no assertion in: ${noAssert.map((t) => t.name).join('; ').slice(0, 200)}` : 'all tests assert');
    add('line-coverage', 'taught', 'Line coverage of the module >= 95%', cov && cov.line >= 95, cov ? `${cov.line}%` : 'no coverage data');
    add('branch-coverage', 'taught', 'Branch coverage of the module >= 90%', cov && cov.branch >= 90, cov ? `${cov.branch}%` : 'no coverage data');
    add('mutation-score', 'taught', 'Kills at least 75% of the hand-written mutants', passes && mutPct >= 75, `${killed}/${mutTotal} killed (${mutPct}%); survivors: ${survivors.join(', ') || 'none'}`);
    const throwsCalls = (masked.match(/\.(?:throws|rejects)\s*\(/g) || []).length;
    add('error-paths-tested', 'taught', 'Tests invalid input / error paths (assert.throws or rejects used at least twice)', throwsCalls >= 2, `${throwsCalls} throws/rejects assertions`);
    const sleeps = /\bsetTimeout\s*\(|\bsetInterval\s*\(|\bsleep\s*\(|\bdelay\s*\(|timers\/promises/.test(masked);
    add('no-sleeps', 'taught', 'No sleeps or real timers (setTimeout, sleep, delay)', !sleeps, sleeps ? 'timer/sleep found' : 'none');
    const nameList = tests.map((t) => t.name);
    const badNames = nameList.filter((n) => n.trim().split(/\s+/).length < 2 || /^(test|it)\s*\d*$/i.test(n.trim()));
    const dupNames = nameList.filter((n, i) => nameList.indexOf(n) !== i);
    add('descriptive-unique-names', 'taught', 'Test names describe behaviour (2+ words) and are unique', tests.length > 0 && badNames.length === 0 && dupNames.length === 0, badNames.length || dupNames.length ? `short: ${badNames.join('; ').slice(0, 120)} duplicate: ${dupNames.join('; ').slice(0, 120)}` : 'ok');
    const only = tests.filter((t) => t.modifier);
    add('no-only-skip', 'taught', 'No .only, .skip or .todo tests left in', only.length === 0, only.length ? `${only.length} found` : 'none');
    const big = tests.filter((t) => t.lines > 45);
    add('focused-tests', 'taught', 'Tests stay focused (no test longer than 45 lines)', tests.length > 0 && big.length === 0, big.length ? `long: ${big.map((t) => t.name).join('; ').slice(0, 150)}` : 'ok');

    /* ---- held-out checks ---- */
    add('mutation-strict', 'held-out', 'Kills at least 92% of the mutants (boundaries, off-by-one, operator swaps)', passes && mutPct >= 92, `${mutPct}%`);
    const weakFns = Object.entries(byFn).filter(([, v]) => v.k / v.n < 0.5).map(([k, v]) => `${k} ${v.k}/${v.n}`);
    add('every-function-targeted', 'held-out', 'Every exported function/class has at least half of its mutants killed', passes && weakFns.length === 0, passes ? (weakFns.join(', ') || 'all targeted') : 'tests do not pass');
    add('tests-independent', 'held-out', 'Each test passes when run alone (no order dependence or shared state)', passes && isoFail.length === 0, passes ? (isoFail.length ? `fail alone: ${isoFail.join('; ').slice(0, 200)}` : `${Math.min(names.length, 16)} run alone`) : 'tests do not pass');
    const bodies = tests.map((t) => normBody(t.bodyRaw.replace(/^\s*(['"`])(?:\\.|(?!\1).)*\1\s*,/s, '')));
    const dupBodies = bodies.filter((b, i) => b.length > 40 && bodies.indexOf(b) !== i);
    add('no-duplicate-tests', 'held-out', 'No duplicated test bodies', dupBodies.length === 0, dupBodies.length ? `${dupBodies.length} duplicates` : 'none');
    const loose = (masked.match(/\bassert\.(?:equal|notEqual|deepEqual|notDeepEqual)\s*\(/g) || []).length;
    const looseImport = /from\s+['"]node:assert['"]/.test(text) && /\bassert\.(?:equal|notEqual|deepEqual|notDeepEqual)\s*\(/.test(masked);
    const taut = tests.filter((t) => tautological(t.bodyRaw)).length;
    const strictOk = (/from\s+['"]node:assert\/strict['"]/.test(text) || loose === 0) && taut === 0;
    add('strict-assertions', 'held-out', 'Strict assertions only (strictEqual/deepStrictEqual or node:assert/strict) and no tautological asserts', strictOk, `${loose} loose calls${looseImport && loose ? ' on non-strict import' : ''}, ${taut} tautologies`);
    // every throws/rejects assertion must carry a matcher
    const weakThrows = [];
    const re = /\.(?:throws|rejects)\s*\(/g;
    let m;
    while ((m = re.exec(masked))) {
      const open = m.index + m[0].length - 1;
      const close = matchParen(masked, open);
      const args = splitTopLevel(masked.slice(open + 1, close));
      if (args.length < 2) weakThrows.push(m.index);
    }
    add('specific-error-asserts', 'held-out', 'Every throws/rejects assertion checks the error type or message', throwsCalls > 0 && weakThrows.length === 0, `${weakThrows.length} bare of ${throwsCalls}`);
    const mockUse = (masked.match(/\bmock\.(?:module|method|fn|timers|getter|setter)\b/g) || []).length;
    const subjectMock = /\bmock\.(?:module|method)\s*\(\s*(?:subject|\w+Module|import)/.test(masked) || /mock\.module\s*\(/.test(masked);
    add('no-over-mocking', 'held-out', 'No mocking of the unit under test (at most 3 mocks, no mock.module)', !subjectMock && mockUse <= 3, `${mockUse} mock calls`);
    const flaky = /Math\.random\s*\(|\bnew Date\s*\(\s*\)|Date\.now\s*\(|performance\.now\s*\(/.test(masked);
    add('deterministic-inputs', 'held-out', 'No unseeded randomness or wall-clock reads in the tests (heuristic)', !flaky, flaky ? 'random or now() found' : 'none');
    const edge = ['null', 'undefined', "''", '""', '\\b0\\b', '-1', '\\[\\]', '\\{\\}', 'NaN', 'Infinity'].filter((p) => new RegExp(p).test(text.replace(/\/\/.*$/gm, '')));
    add('edge-inputs', 'held-out', 'Exercises edge inputs: at least 3 of null/undefined/empty string/0/-1/[]/{}/NaN/Infinity (heuristic)', edge.length >= 3, `${edge.length} kinds`);
  } finally {
    for (const d of dirs) rm(d);
  }
  const passed = checks.filter((c) => c.pass).length;
  const pct = (g) => { const a = checks.filter((c) => c.group === g); return a.length ? Math.round((a.filter((c) => c.pass).length / a.length) * 100) : 0; };
  return { fixture: id, score: Math.round((passed / checks.length) * 100), taught: pct('taught'), heldOut: pct('held-out'), passed, total: checks.length, checks };
}
