#!/usr/bin/env node
/**
 * Export the runtime bundle of every platform master (BUILD_PLAN.md C1). Deterministic and extractive: no model is called.
 *
 *   node tools/master-data/export-bundle.mjs                    writes apps/api/assets/master-bundle/<id>.json.gz + index.json
 *   node tools/master-data/export-bundle.mjs --parity-fixture   writes the pilot trained-prompt fixture used by the parity test
 *
 * Inputs: masters/<id>/master.config.json, knowledge-library/<packFolder>/_pack, knowledge-library/_opus/<id>/exemplars.
 * Licence rule: a pack document without a "Licence:" header line is REFUSED (left out and listed in index.json "refusedDocs").
 * An exemplar without a licence in its .meta.json, or one that answers a test brief, is refused the same way.
 * The playbook is the one exception to the header rule: it is never chunked and must be recorded as owned in _index.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chunkText } from './prepost/lib/retrieval.mjs';

const MD = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(MD, '..', '..');
const OUT = path.join(ROOT, 'apps', 'api', 'assets', 'master-bundle');
const FIXTURE = path.join(ROOT, 'apps', 'api', 'test', 'fixtures', 'master-parity-backend-api-hotel-booking.json');

export const MASTERS = ['design', 'prompting', 'backend-api', 'qa-testing', 'frontend-eng', 'research-analysis', 'product-management', 'marketing-seo', 'game-building', 'script-writing', 'content-creation', 'image-prompting', 'web-development', 'cybersecurity', 'system-design', 'devops-infra', 'mlops', 'design-systems', 'frontend-architecture', 'database-design', 'api-security', 'cloud-architecture', 'agent-orchestration'];

const DOMAINS = {
  'design': 'design', 'image-prompting': 'design',
  'marketing-seo': 'marketing',
  'game-building': 'game-development-simulation',
  'product-management': 'product-management-entrepreneurship',
  'backend-api': 'programming', 'frontend-eng': 'programming', 'web-development': 'programming', 'qa-testing': 'programming',
  'content-creation': 'content', 'script-writing': 'content',
  'prompting': 'ai-ml',
  'research-analysis': 'data-science',
  'cybersecurity': 'cybersecurity',
  'system-design': 'programming',
  'devops-infra': 'programming',
  'mlops': 'ai-ml',
  'design-systems': 'design',
  'frontend-architecture': 'programming',
  'database-design': 'programming',
  'api-security': 'cybersecurity',
  'cloud-architecture': 'programming',
  'agent-orchestration': 'automation',
};

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const read = (f) => fs.readFileSync(f, 'utf8');
const headerOf = (text) => text.split('\n').slice(0, 12).join('\n');
const licenceHeader = (text) => (headerOf(text).match(/^Licence:[ \t]*(\S[^\r\n]*)/m) || [])[1]?.trim() || null;
const sourceHeader = (text) => (headerOf(text).match(/^Source:[ \t]*(\S[^\r\n]*)/m) || [])[1]?.trim() || '';

function buildMaster(id, refused) {
  const config = readJson(path.join(MD, 'masters', id, 'master.config.json'));
  const packDir = path.join(ROOT, 'knowledge-library', config.packFolder, '_pack');
  if (!fs.existsSync(packDir)) throw new Error(`${id}: pack not built at ${packDir}`);
  const files = fs.readdirSync(packDir).sort();
  const licences = [];
  const refuse = (doc, reason) => refused.push({ master: id, doc, reason });

  // Playbook: same pick as pilot/lib/prompt.mjs getPack.
  const pbFile = files.find((f) => /^00-.*playbook.*\.md$/.test(f)) || files.find((f) => f.startsWith('00-'));
  if (!pbFile) throw new Error(`${id}: no playbook (00-*) in the pack`);
  const record = readJson(path.join(packDir, '_index.json')).documents.find((d) => d.file === pbFile);
  if (record?.licence !== 'owned') throw new Error(`${id}: playbook ${pbFile} is not recorded as owned in _index.json`);
  const playbook = read(path.join(packDir, pbFile));
  licences.push({ doc: pbFile, src: record.source, lic: record.licence });

  // Retrieval passages: same file filter and order as prepost/lib/retrieval.mjs loadPack.
  const chunks = [];
  const accepted = new Set();
  for (const f of files.filter((x) => /^\d\d-.+\.md$/.test(x) && !x.startsWith('00-'))) {
    const text = read(path.join(packDir, f));
    const lic = licenceHeader(text);
    if (!lic) { refuse(f, 'no "Licence:" header'); continue; }
    accepted.add(f);
    licences.push({ doc: f, src: sourceHeader(text), lic });
    for (const c of chunkText(f, text)) chunks.push({ doc: c.doc, heading: c.heading, body: c.body, lic: c.lic, src: c.src });
  }

  // Pinned pitfalls: same pick as the pilot.
  const pinnedFile = files.find((x) => x.includes('opus-pitfalls'));
  if (pinnedFile && !accepted.has(pinnedFile)) throw new Error(`${id}: pinned document ${pinnedFile} was refused or is not a pack document`);
  const pinned = pinnedFile ? { doc: pinnedFile, body: read(path.join(packDir, pinnedFile)) } : null;

  // Exemplars: same filter as the pilot, plus the licence and test-leak refusals.
  const exemplars = [];
  const exDir = path.join(ROOT, 'knowledge-library', '_opus', id, 'exemplars');
  const testIds = new Set(config.briefs.filter((b) => b.set !== 'practice').map((b) => b.id));
  const exFiles = fs.existsSync(exDir)
    ? fs.readdirSync(exDir).filter((x) => !x.endsWith('.meta.json') && !x.endsWith('.subject.mjs') && !x.endsWith('.mutants.json')).sort()
    : [];
  for (const f of exFiles) {
    const metaFile = path.join(exDir, `${f}.meta.json`);
    const meta = fs.existsSync(metaFile) ? readJson(metaFile) : null;
    if (!meta?.license) { refuse(`exemplars/${f}`, 'no licence in .meta.json'); continue; }
    if (testIds.has(meta.answers_brief)) { refuse(`exemplars/${f}`, `answers test brief ${meta.answers_brief}`); continue; }
    exemplars.push({ file: f, body: read(path.join(exDir, f)) });
    licences.push({ doc: `exemplars/${f}`, src: meta.origin || '', lic: meta.license });
  }

  const content = {
    schema: 'master-bundle/1',
    id: config.id,
    name: config.name,
    domainSlug: DOMAINS[id] ?? null,
    output: { ext: config.output.ext, description: config.output.description, instruction: config.output.instruction },
    retrievalBaseQuery: config.retrievalBaseQuery || '',
    taught: config.checks.taught,
    heldOut: config.checks.heldOut,
    briefs: config.briefs,
    playbook,
    pinned,
    chunks,
    exemplars,
    licences,
  };
  const version = crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex').slice(0, 12);
  const { schema, id: bid, name, ...rest } = content;
  return { schema, id: bid, name, version, ...rest };
}

function exportAll() {
  fs.mkdirSync(OUT, { recursive: true });
  const refused = [];
  const index = [];
  // Build everything first so a failing master does not leave a half-written bundle set.
  const bundles = MASTERS.map((id) => buildMaster(id, refused));
  for (const b of bundles) {
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(b), 'utf8'), { level: 9 });
    fs.writeFileSync(path.join(OUT, `${b.id}.json.gz`), gz);
    index.push({ id: b.id, name: b.name, version: b.version, domainSlug: b.domainSlug, file: `${b.id}.json.gz`, chunks: b.chunks.length, exemplars: b.exemplars.length, bytes: gz.length });
    console.log(`${b.id.padEnd(20)} ${b.version}  ${String(b.chunks.length).padStart(5)} passages  ${b.exemplars.length} exemplars  ${(gz.length / 1024).toFixed(0)} KB`);
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ schema: 'master-bundle-index/1', masters: index, refusedDocs: refused }, null, 2) + '\n');
  console.log(`total ${(index.reduce((s, m) => s + m.bytes, 0) / 1024 / 1024).toFixed(2)} MB in ${OUT}`);
  if (refused.length) {
    console.warn(`\nREFUSED ${refused.length} document(s); they are NOT in the bundle:`);
    for (const r of refused) console.warn(`  ${r.master}/${r.doc}: ${r.reason}`);
  }
}

/** Golden output of the measured pilot builder, from "# Your training" to the end. */
async function writeParityFixture() {
  const { trainedPrompt } = await import('./pilot/lib/prompt.mjs');
  const config = readJson(path.join(MD, 'masters', 'backend-api', 'master.config.json'));
  const brief = config.briefs.find((b) => b.id === 'hotel-booking');
  const full = trainedPrompt(config, brief, 'OUTPUT_PATH');
  const training = full.slice(full.indexOf('# Your training'));
  fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
  // JSON keeps the exact characters even when git converts line endings on checkout.
  fs.writeFileSync(FIXTURE, JSON.stringify({ source: 'tools/master-data/pilot/lib/prompt.mjs trainedPrompt', master: 'backend-api', brief: 'hotel-booking', training }) + '\n');
  console.log(`parity fixture written (${training.length} chars): ${FIXTURE}`);
}

if (process.argv.includes('--parity-fixture')) await writeParityFixture();
else exportAll();
