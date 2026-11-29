#!/usr/bin/env node
/**
 * Load a built training pack into a platform-owned master on a Hue Mind server (creates the master if it is missing).
 *
 *   node tools/master-data/load-pack.mjs --url http://localhost:4700 --email <admin email> --password <admin password> \
 *        --pack design --domain ui-ux --name "UI/UX Master" [--description "..."] [--publish]
 *   (or env HIVE_URL, HIVE_ADMIN_EMAIL, HIVE_ADMIN_PASSWORD)
 *
 *   --pack     folder under knowledge-library/ whose _pack/ was built by build-pack.mjs
 *   --domain   the master's domain slug on the platform (default: same as --pack)
 *   --publish  also publish it (the server refuses to publish a master with no pack)
 *
 * Node 20+, no dependencies. Replaces the master's whole pack (version bumps on every load). Nothing is generated.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const url = (arg('url', process.env.HIVE_URL) || '').replace(/\/+$/, '');
const email = arg('email', process.env.HIVE_ADMIN_EMAIL);
const password = arg('password', process.env.HIVE_ADMIN_PASSWORD);
const pack = arg('pack');
const domain = arg('domain', pack);
const name = arg('name', domain ? `${domain} master` : undefined);
if (!url || !email || !password || !pack) { console.error('Usage: --url <api base> --email <admin> --password <pw> --pack <folder> [--domain <slug>] [--name "<name>"] [--publish]'); process.exit(1); }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = join(ROOT, 'knowledge-library', pack, '_pack');
const files = readdirSync(dir).filter((f) => /^\d\d-.+\.md$/.test(f)).sort();
if (!files.length) { console.error(`No pack documents in ${dir}. Run: node tools/master-data/build-pack.mjs --domain ${pack}`); process.exit(1); }
const documents = files.map((f) => {
  const text = readFileSync(join(dir, f), 'utf8');
  return { title: (text.match(/^#\s+(.+)$/m) || [, f])[1].trim().slice(0, 200), text, filename: f };
});
const chars = documents.reduce((s, d) => s + d.text.length, 0);

const login = await fetch(`${url}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
if (!login.ok) { console.error(`Login failed: ${login.status} ${await login.text()}`); process.exit(1); }
const cookie = (login.headers.getSetCookie?.() ?? [login.headers.get('set-cookie') ?? '']).map((c) => c.split(';')[0]).join('; ');
const call = async (method, path, body) => {
  const r = await fetch(`${url}${path}`, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(`✗ ${method} ${path}: ${r.status} ${JSON.stringify(json)}`); process.exit(1); }
  return json;
};

let master = (await call('GET', '/admin/masters')).items.find((m) => m.domain === domain);
if (master) console.log(`Found master "${master.name}" (${domain}), pack v${master.packVersion}.`);
else {
  master = await call('POST', '/admin/masters', { name, domain, description: arg('description', '') });
  console.log(`Created master "${master.name}" (${domain}).`);
}
const loaded = await call('PUT', `/admin/masters/${master.id}/pack`, { documents });
console.log(`✓ Loaded ${loaded.packDocs} documents (${(chars / 1e6).toFixed(2)} MB) as pack v${loaded.packVersion}.`);
if (has('publish')) {
  const p = await call('PATCH', `/admin/masters/${master.id}`, { action: 'publish' });
  console.log(`✓ Published: state = ${p.state}.`);
} else console.log(`State: ${loaded.state} (add --publish to publish).`);
