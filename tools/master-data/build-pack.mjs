#!/usr/bin/env node
/**
 * Build a master's training pack from fetched sources. Extractive and deterministic: NO model tokens.
 *
 *   node tools/master-data/build-pack.mjs --domain design
 *
 * Reads tools/master-data/packs/<domain>.json and knowledge-library/<domain>/<source>/..., writes
 * knowledge-library/<domain>/_pack/NN-<id>[-pK].md (each <=190K chars, <=25 documents: the platform's DOC_LIMITS)
 * plus _pack/_index.json. Every document starts with the source, licence and commit so attribution travels with it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const argv = process.argv.slice(2);
const domain = argv[argv.indexOf('--domain') + 1] || 'design';

const DOC_MAX_CHARS = 190_000; // platform allows 200K; keep headroom for the header
const MAX_DOCS = 25;

const spec = JSON.parse(fs.readFileSync(path.join(HERE, 'packs', `${domain}.json`), 'utf8'));
const LIB = path.join(ROOT, 'knowledge-library', domain);
const OUT = path.join(LIB, '_pack');
const prov = JSON.parse(fs.readFileSync(path.join(LIB, '_provenance.json'), 'utf8'));
const provById = Object.fromEntries(prov.map((p) => [p.id, p]));

function* walk(dir, rel = '') {
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) yield* walk(dir, r);
    else if (e.isFile()) yield r;
  }
}

const ENT = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&rsquo;': "'", '&lsquo;': "'", '&ldquo;': '"', '&rdquo;': '"', '&ndash;': '-', '&mdash;': '-', '&hellip;': '...' };
const decode = (s) => s.replace(/&[#\w]+;/g, (m) => ENT[m] ?? m);
const tidy = (s) => s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
const stripTemplating = (s) => s.replace(/\{%[\s\S]*?%\}/g, '').replace(/\{\{[\s\S]*?\}\}/g, '');

function htmlToText(s) {
  return tidy(decode(stripTemplating(s)
    .replace(/<(script|style|nav|footer|svg)[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<h([1-6])[^>]*>/gi, (_, l) => `\n${'#'.repeat(Number(l))} `)
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|tr|section|article|pre|ul|ol|table|dt|dd|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')));
}

function mdToText(s) {
  let title = '', description = '';
  const fm = s.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (fm) {
    const get = (k) => (fm[1].match(new RegExp(`^${k}:\\s*(?:["']?)(.+?)(?:["']?)\\s*$`, 'm')) || [])[1] || '';
    title = get('title'); description = get('description'); s = s.slice(fm[0].length);
  }
  s = stripTemplating(s)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{frontmatter\.title\}/g, title)
    .replace(/\{frontmatter\.description\}/g, description)
    .replace(/<[A-Z][\w.]*(?:\s[^<>]*?)?\/>/g, '')            // self-closing components: <Props ... />, <Examples />
    .replace(/<[A-Z][\w.]*\s[^<>]*?\/>/g, '')                  // (multi-line variants)
    .replace(/<\/?[A-Z][\w.]*(?:\s[^<>]*)?>/g, '')             // paired components: keep inner prose
    .replace(/<(img|picture|source|video|iframe)\b[^>]*>/gi, '')
    .replace(/<\/(picture|video|iframe)>/gi, '')
    .split(/\r?\n/).filter((l) => !/^\s*(import|export)\s.+/.test(l)).join('\n');
  s = tidy(s);
  const head = [title && !/^#\s/.test(s) ? `# ${title}` : '', description && !s.includes(description.slice(0, 40)) ? description : ''].filter(Boolean).join('\n\n');
  return head ? `${head}\n\n${s}` : s;
}

function transform(kind, raw) { return kind === 'html' ? htmlToText(raw) : mdToText(raw); }

function header(title, sourceId) {
  const p = provById[sourceId] || {};
  return [
    `# ${title}`, '',
    `Source: ${p.url || sourceId}${p.commit ? ` @ ${String(p.commit).slice(0, 10)}` : ''}`,
    `Licence: ${p.license || 'unknown'} (attribution required). Retrieved ${String(p.fetchedAt || '').slice(0, 10)}.`,
    'Extractive compilation: text is reproduced from the source; nothing in this document is generated.', '', '---', '',
  ].join('\n');
}

// Empty the folder rather than deleting it: on Windows a folder that is any process's working directory cannot be removed.
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) fs.rmSync(path.join(OUT, f), { recursive: true, force: true });

const index = [];
let seq = 0;

// The master's own authored playbook (if any) leads the pack as document 00. It is our content, so no licence header.
const playbookPath = path.join(HERE, 'packs', `${domain}.playbook.md`);
if (fs.existsSync(playbookPath)) {
  const body = fs.readFileSync(playbookPath, 'utf8');
  const name = `00-${domain}-playbook.md`;
  fs.writeFileSync(path.join(OUT, name), body);
  index.push({ file: name, title: 'Master playbook (authored by Hue Mind)', source: 'hue-mind', licence: 'owned', files: 1, chars: body.length });
}
for (const d of spec.docs) {
  const p = provById[d.source];
  if (!p || p.status !== 'accepted') { console.log(`SKIP  ${d.id}: source "${d.source}" not accepted`); continue; }
  const srcDir = path.join(LIB, d.source.replace(/[^\w.-]/g, '_'));
  const inc = d.include.map((r) => new RegExp(r));
  const exc = (d.exclude || []).map((r) => new RegExp(r));
  const files = [...walk(srcDir)].filter((f) => inc.some((r) => r.test(f)) && !exc.some((r) => r.test(f))).sort();

  // Fair share: pick the largest per-file cap (<= perFileMax) so that EVERY usable file fits within maxChars,
  // instead of filling alphabetically and silently dropping the tail (e.g. the newest WCAG 2.2 criteria).
  const items = [];
  for (const f of files) {
    const text = transform(d.transform, fs.readFileSync(path.join(srcDir, f), 'utf8'));
    if (text.length >= 200) items.push({ f, text });
  }
  const overhead = (it) => it.f.length + 8;
  const total = (cap) => items.reduce((s, it) => s + Math.min(it.text.length, cap) + overhead(it), 0);
  let cap = d.perFileMax;
  while (cap > 800 && total(cap) > d.maxChars) cap -= 100;
  const sections = [];
  let used = 0;
  for (const it of items) {
    let text = it.text;
    if (text.length > cap) text = text.slice(0, cap).replace(/\s+\S*$/, '') + '\n[... truncated]';
    const sec = `\n\n## ${it.f}\n\n${text}`;
    if (used + sec.length > d.maxChars) break;
    sections.push({ f: it.f, sec }); used += sec.length;
  }
  // chunk sections into documents of <= DOC_MAX_CHARS
  const parts = [];
  let cur = { body: '', files: 0 };
  for (const { sec } of sections) {
    if (cur.body.length + sec.length > DOC_MAX_CHARS && cur.files) { parts.push(cur); cur = { body: '', files: 0 }; }
    cur.body += sec; cur.files++;
  }
  if (cur.files) parts.push(cur);
  parts.forEach((part, i) => {
    seq++;
    const name = `${String(seq).padStart(2, '0')}-${d.id}${parts.length > 1 ? `-p${i + 1}` : ''}.md`;
    const title = parts.length > 1 ? `${d.title} (part ${i + 1} of ${parts.length})` : d.title;
    const body = header(title, d.source) + part.body.trim() + '\n';
    fs.writeFileSync(path.join(OUT, name), body);
    index.push({ file: name, title, source: d.source, licence: p.license, files: part.files, chars: body.length });
  });
  console.log(`${d.id.padEnd(24)} ${String(files.length).padStart(4)} matched, ${String(sections.length).padStart(4)} used, ${parts.length} doc(s), ${(used / 1000).toFixed(0)}K chars`);
}

// Optional authored/extracted extra documents (spec.extraDocs = [{id,title,file}], file relative to tools/master-data/packs/), appended last.
for (const x of spec.extraDocs || []) {
  const fp = path.join(HERE, 'packs', x.file);
  if (!fs.existsSync(fp)) { console.log(`SKIP  extra ${x.id}: ${x.file} missing`); continue; }
  seq++;
  const body = fs.readFileSync(fp, 'utf8');
  const name = `${String(seq).padStart(2, '0')}-${x.id}.md`;
  fs.writeFileSync(path.join(OUT, name), body);
  index.push({ file: name, title: x.title, source: 'hue-mind-craft', licence: 'owned+attributed', files: 1, chars: body.length });
  console.log(`${x.id.padEnd(24)} extra doc, ${(body.length / 1000).toFixed(0)}K chars`);
}

if (index.length > MAX_DOCS) { console.error(`\nERROR: ${index.length} documents exceeds the platform limit of ${MAX_DOCS}. Lower maxChars in packs/${domain}.json.`); process.exit(1); }
fs.writeFileSync(path.join(OUT, '_index.json'), JSON.stringify({ domain, builtAt: new Date().toISOString(), documents: index }, null, 2));
const total = index.reduce((s, x) => s + x.chars, 0);
console.log(`\n${index.length} documents, ${(total / 1e6).toFixed(2)} MB, ${index.reduce((s, x) => s + x.files, 0)} source files. Output: knowledge-library/${domain}/_pack/`);
