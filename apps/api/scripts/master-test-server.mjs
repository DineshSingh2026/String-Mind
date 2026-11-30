#!/usr/bin/env node
/**
 * Start the API for LOCAL testing of the master courses on a separate test database (never the owner's .data dirs).
 *
 *   node apps/api/scripts/master-test-server.mjs                 fresh database in the OS temp dir (printed)
 *   node apps/api/scripts/master-test-server.mjs --dir <path>    reuse a test dir (e.g. one kept by master-e2e.mjs --keep)
 *   options: --port 4700 (default; the web dev server proxies /api to 127.0.0.1:4700)  --demo (seed demo data)
 *            --like-live  same course availability as the live site (no scorer service + render.yaml's MASTERS_DISABLED)
 *            --like-live  same course availability as the live site: no scorer service, and the MASTERS_DISABLED
 *                         list from render.yaml. Use this to check what real users will see.
 *            --web <origin>  the web app origin in use (default: $WEB_ORIGIN, else http://localhost:3700). Certificates
 *                            print their verification link on this origin, so it must match the web server you open.
 *
 * Runs with cwd = the test dir, so apps/api/.env is NOT read; every setting is passed explicitly:
 * SCORER_MODE=local (all 13 masters scored on this machine, local Chrome), PGlite in <dir>/pglite, a stable
 * ENCRYPTION_KEY stored in <dir>/encryption.key (certificates keep verifying across restarts of this test dir),
 * admin login admin@aix.local / AixAdmin!2026 (development default). Stop with Ctrl+C.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const API_DIR = path.resolve(HERE, '..');
const REPO = path.resolve(API_DIR, '../..');
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const PORT = arg('--port', '4700');
const WEB = String(arg('--web', '') || process.env.WEB_ORIGIN || 'http://localhost:3700').replace(/\/+$/, '');
if (!/^https?:\/\/[^\s/]+$/i.test(WEB)) { console.error(`--web must be an origin such as http://localhost:3795 (got "${WEB}").`); process.exit(1); }
const dir = path.resolve(arg('--dir', '') || fs.mkdtempSync(path.join(os.tmpdir(), 'hue-masters-test-')));
fs.mkdirSync(dir, { recursive: true });
if (/[\\/]\.data([\\/]|$)/.test(dir)) { console.error('Refusing to use a .data directory: pick a separate test dir.'); process.exit(1); }

const keyFile = path.join(dir, 'encryption.key');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, randomBytes(32).toString('hex'));
const env = { ...process.env };
for (const k of ['DATABASE_URL', 'SCORER_URL', 'SCORER_SECRET', 'MASTERS_DISABLED']) delete env[k];
Object.assign(env, {
  NODE_ENV: 'development', PORT, HOST: '127.0.0.1', PGLITE_DIR: path.join(dir, 'pglite'), STORAGE_DIR: path.join(dir, 'storage'),
  ENCRYPTION_KEY: fs.readFileSync(keyFile, 'utf8').trim(), SCORER_MODE: 'local', SEED_DEMO: args.includes('--demo') ? 'true' : 'false',
  HIVE_LIVE: 'false', ONCHAIN_ENABLED: 'false', WEB_ORIGIN: WEB, ADMIN_EMAIL: 'admin@aix.local', ADMIN_PASSWORD: 'AixAdmin!2026',
});
if (args.includes('--like-live')) {
  const list = /key: MASTERS_DISABLED\s*\n\s*value: (\S+)/.exec(fs.readFileSync(path.join(REPO, 'render.yaml'), 'utf8'))?.[1];
  if (!list) { console.error('--like-live: MASTERS_DISABLED was not found in render.yaml'); process.exit(1); }
  delete env.SCORER_MODE;
  env.MASTERS_DISABLED = list;
}
console.log(`test dir: ${dir}\nAPI: http://localhost:${PORT}  (${env.SCORER_MODE ? 'SCORER_MODE=local' : 'like the live site'})\nweb origin (certificate verify links): ${WEB}\nadmin: admin@aix.local / AixAdmin!2026\n`);
const child = spawn(process.execPath, [path.join(REPO, 'node_modules/tsx/dist/cli.mjs'), path.join(API_DIR, 'src/server.ts')], { cwd: dir, env, stdio: 'inherit' });
const stop = () => child.kill('SIGINT');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (c) => process.exit(c ?? 0));
