#!/usr/bin/env node
/**
 * master-data fetcher: collect open-source knowledge for a master agent's domain, with a mandatory licence gate.
 *
 *   node tools/master-data/fetch.mjs --domain design [--only id1,id2]
 *
 * For each source in manifest.json[domain].sources:
 *   git source: shallow clone -> read LICENSE -> gate -> copy only useful text files (capped) -> delete the clone
 *   hf source : read dataset card licence -> gate -> sample rows via the datasets-server API (text columns only)
 * Output (gitignored): knowledge-library/<domain>/<source-id>/..., plus _provenance.json and _report.md.
 * Rejected / unknown-licence sources are NOT kept; they appear in the report with the reason.
 * No model tokens are used anywhere in this script.
 *
 * Reads HUGGINGFACE_TOKEN / HF_TOKEN (optional) from tools/master-data/.env, apps/api/.env, .env or the environment.
 * The token is only ever sent to huggingface.co and is never printed or written to disk.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyLicenseText, classifyHfLicense, classifySpdxId } from './license.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

const args = parseArgs(process.argv.slice(2));
const domain = String(args.domain || 'design');
const only = args.only ? new Set(String(args.only).split(',')) : null;

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2);
    const n = argv[i + 1];
    if (n === undefined || n.startsWith('--')) o[k] = true; else { o[k] = n; i++; }
  }
  return o;
}

function loadToken() {
  for (const f of [path.join(HERE, '.env'), path.join(ROOT, 'apps', 'api', '.env'), path.join(ROOT, '.env')]) {
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(HF_TOKEN|HUGGINGFACE_TOKEN)\s*=\s*(.*?)\s*$/);
      if (m && m[2]) return m[2].replace(/^["']|["']$/g, '');
    }
  }
  return process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || '';
}

const HF_TOKEN = loadToken();
const OUT_ROOT = path.join(ROOT, 'knowledge-library', domain);
const TMP_ROOT = path.join(OUT_ROOT, '.tmp-clone');

// ---------- small utils ----------
function rm(p) {
  if (!fs.existsSync(p)) return;
  try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch {
    if (process.platform === 'win32') { try { execFileSync('cmd', ['/c', 'rmdir', '/s', '/q', p], { stdio: 'ignore' }); } catch { /* leave it; .tmp-clone is gitignored */ } }
  }
}
function run(cmd, a, opts = {}) {
  return execFileSync(cmd, a, {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 50 * 1024 * 1024, timeout: opts.timeout ?? 15 * 60 * 1000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}
const mb = (n) => (n / 1024 / 1024).toFixed(1);

// ---------- git sources ----------
const SKIP_DIRS = new Set(['.git', '.github', 'node_modules', 'dist', 'build', '.next', 'coverage', '__snapshots__', '__tests__', 'test', 'tests', 'e2e', 'fixtures', 'locales', 'i18n', 'vendor', 'fonts', 'images', 'img']);
const TIER = { '.md': 1, '.mdx': 1, '.markdown': 1, '.txt': 1, '.njk': 2, '.json': 2, '.css': 2, '.scss': 2, '.less': 2, '.html': 2, '.yml': 2, '.yaml': 2, '.ts': 3, '.tsx': 3, '.js': 3, '.jsx': 3 };
const SKIP_NAME = /^(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|package\.json|tsconfig.*\.json|changelog.*|code_of_conduct.*|\..*)$|\.min\.|\.d\.ts$|\.test\.|\.spec\./i;
const MAX_FILE = 250 * 1024;
const MAX_JSON = 200 * 1024;

function* walk(dir, rel = '') {
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name.toLowerCase())) yield* walk(dir, r); }
    else if (e.isFile()) yield r;
  }
}

function findLicenseText(dir) {
  const files = fs.readdirSync(dir).filter((f) => /^(licen[cs]e|copying|unlicense)(\.|$)/i.test(f)).slice(0, 3);
  const text = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8').slice(0, 60_000)).join('\n\n');
  return { text, files };
}

function gateGit(dir) {
  const { text, files } = findLicenseText(dir);
  let v = classifyLicenseText(text);
  let via = files.join(', ') || 'none';
  if (v.verdict === 'unknown') {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      const decl = typeof pkg.license === 'string' ? pkg.license : pkg.license?.type;
      if (decl) { const p = classifySpdxId(decl); if (p.verdict === 'accept') { v = p; via = 'package.json license field'; } }
    } catch { /* no package.json */ }
  }
  return { ...v, via };
}

function copyFiltered(srcDir, outDir, maxBytes) {
  const cands = [];
  for (const rel of walk(srcDir)) {
    const base = path.basename(rel);
    const tier = TIER[path.extname(base).toLowerCase()];
    if (!tier || SKIP_NAME.test(base)) continue;
    const size = fs.statSync(path.join(srcDir, rel)).size;
    if (size === 0 || size > MAX_FILE || (base.endsWith('.json') && size > MAX_JSON)) continue;
    cands.push({ rel, size, tier });
  }
  cands.sort((a, b) => a.tier - b.tier || a.rel.localeCompare(b.rel));
  let bytes = 0, kept = 0, skippedCap = 0;
  const byTier = { 1: 0, 2: 0, 3: 0 };
  rm(outDir);
  for (const c of cands) {
    if (bytes + c.size > maxBytes) { skippedCap++; continue; }
    const buf = fs.readFileSync(path.join(srcDir, c.rel));
    if (buf.subarray(0, 4096).includes(0)) continue; // binary
    const text = buf.toString('utf8');
    const lines = text.split('\n').length;
    if (text.length > 5000 && text.length / lines > 400) continue; // minified / generated blob
    const dest = path.join(outDir, c.rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, text);
    bytes += c.size; kept++; byTier[c.tier]++;
  }
  return { kept, bytes, skippedCap, byTier };
}

function fetchGit(src) {
  const dir = path.join(TMP_ROOT, src.id.replace(/[^\w.-]/g, '_'));
  const outDir = path.join(OUT_ROOT, src.id.replace(/[^\w.-]/g, '_'));
  rm(dir);
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  run('git', ['-c', 'core.longpaths=true', 'clone', '--depth', '1', '--single-branch', src.url, dir]);
  const commit = run('git', ['-C', dir, 'rev-parse', 'HEAD']).trim();
  const gate = gateGit(dir);
  if (gate.verdict !== 'accept') {
    rm(dir);
    return { status: gate.verdict === 'reject' ? 'rejected' : 'rejected-unknown', license: gate.spdx.join(' + ') || 'n/a', reason: gate.reason, commit };
  }
  const r = copyFiltered(dir, outDir, (src.maxMB ?? 10) * 1024 * 1024);
  rm(dir);
  return {
    status: 'accepted', license: gate.spdx.join(' + '), licenseSource: gate.via, attribution: gate.reason, commit,
    files: r.kept, bytes: r.bytes, docs: r.byTier[1], config: r.byTier[2], code: r.byTier[3], skippedForCap: r.skippedCap,
  };
}

// ---------- Hugging Face datasets ----------
async function getJson(url, { auth = false } = {}) {
  const headers = {};
  if (auth && HF_TOKEN) headers.Authorization = `Bearer ${HF_TOKEN}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
  return res.json();
}

function cleanRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && ('src' in v || 'bytes' in v)) continue; // image / binary cell
    out[k] = typeof v === 'string' && v.length > 20_000 ? v.slice(0, 20_000) : v;
  }
  return out;
}

async function fetchHf(src) {
  const info = await getJson(`https://huggingface.co/api/datasets/${src.id}`, { auth: true });
  const tagLic = (info.tags || []).filter((t) => t.startsWith('license:')).map((t) => t.slice(8));
  const license = info.cardData?.license ?? (tagLic.length ? tagLic : undefined);
  const gate = classifyHfLicense(license);
  if (gate.verdict !== 'accept') {
    return { status: gate.verdict === 'reject' ? 'rejected' : 'rejected-unknown', license: gate.spdx.join(' + ') || 'n/a', reason: gate.reason };
  }
  const splits = (await getJson(`https://datasets-server.huggingface.co/splits?dataset=${encodeURIComponent(src.id)}`, { auth: true })).splits || [];
  const pick = splits.find((s) => s.split === 'train') || splits[0];
  if (!pick) return { status: 'skipped', license: gate.spdx.join(' + '), reason: 'no splits available through the datasets-server' };
  const want = src.sample ?? 200;
  const outDir = path.join(OUT_ROOT, src.id.replace(/[^\w.-]/g, '_'));
  rm(outDir); fs.mkdirSync(outDir, { recursive: true });
  const lines = [];
  for (let offset = 0; offset < want; offset += 100) {
    const len = Math.min(100, want - offset);
    const u = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(src.id)}&config=${encodeURIComponent(pick.config)}&split=${encodeURIComponent(pick.split)}&offset=${offset}&length=${len}`;
    const page = await getJson(u, { auth: true });
    if (!page.rows?.length) break;
    for (const r of page.rows) lines.push(JSON.stringify(cleanRow(r.row)));
  }
  const body = lines.join('\n') + '\n';
  fs.writeFileSync(path.join(outDir, 'sample.jsonl'), body);
  return { status: 'accepted', license: gate.spdx.join(' + '), licenseSource: 'dataset card', attribution: gate.reason, files: 1, rows: lines.length, bytes: Buffer.byteLength(body), config: pick.config, split: pick.split, gated: Boolean(info.gated) };
}

// ---------- main ----------
async function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(HERE, 'manifest.json'), 'utf8'));
  const sources = (manifest[domain]?.sources || []).filter((s) => !only || only.has(s.id));
  if (!sources.length) { console.error(`No sources for domain "${domain}"${only ? ' matching --only' : ''}.`); process.exit(1); }
  fs.mkdirSync(OUT_ROOT, { recursive: true });
  console.log(`master-data: domain=${domain}, ${sources.length} sources, HF token ${HF_TOKEN ? 'present' : 'absent'}\n`);

  const results = [];
  for (const src of sources) {
    const t0 = Date.now();
    let res;
    try { res = src.kind === 'hf' ? await fetchHf(src) : fetchGit(src); }
    catch (e) {
      const msg = String(e.stderr || e.message || e).split('\n').filter(Boolean).slice(-2).join(' ').slice(0, 240);
      res = { status: e.status === 404 ? 'not-found' : (e.status === 401 || e.status === 403) ? 'no-access' : 'error', reason: msg };
    }
    const entry = { id: src.id, kind: src.kind, url: src.url || `https://huggingface.co/datasets/${src.id}`, note: src.note, fetchedAt: new Date().toISOString(), ...res };
    results.push(entry);
    const tail = entry.status === 'accepted' ? `${entry.license} | ${entry.files} files, ${mb(entry.bytes)} MB` : `${entry.license ?? ''} ${entry.reason ?? ''}`.trim();
    console.log(`${entry.status.toUpperCase().padEnd(17)} ${src.id.padEnd(30)} ${tail}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  rm(TMP_ROOT);

  // A partial run (--only) must not erase the record of sources fetched earlier: merge by id.
  const provPath = path.join(OUT_ROOT, '_provenance.json');
  let previous = [];
  try { previous = JSON.parse(fs.readFileSync(provPath, 'utf8')); } catch { /* first run */ }
  const fresh = new Set(results.map((r) => r.id));
  const order = (manifest[domain]?.sources || []).map((s) => s.id);
  const merged = [...previous.filter((r) => !fresh.has(r.id) && order.includes(r.id)), ...results].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  fs.writeFileSync(provPath, JSON.stringify(merged, null, 2));
  results.length = 0; results.push(...merged);
  const acc = results.filter((r) => r.status === 'accepted');
  const totalBytes = acc.reduce((s, r) => s + (r.bytes || 0), 0);
  const rows = [
    `# master-data report: ${domain}`, '', `Generated ${new Date().toISOString()}. Accepted ${acc.length}/${results.length} sources, ${mb(totalBytes)} MB.`, '',
    '| source | status | licence | files | MB | note / reason |', '|---|---|---|---|---|---|',
    ...results.map((r) => `| ${r.id} | ${r.status} | ${r.license ?? ''} | ${r.files ?? ''} | ${r.bytes ? mb(r.bytes) : ''} | ${(r.status === 'accepted' ? r.attribution : r.reason) ?? ''} |`),
  ];
  fs.writeFileSync(path.join(OUT_ROOT, '_report.md'), rows.join('\n') + '\n');
  console.log(`\nAccepted ${acc.length}/${results.length}, ${mb(totalBytes)} MB. Report: knowledge-library/${domain}/_report.md`);
}

main().catch((e) => { console.error(e); process.exit(1); });
