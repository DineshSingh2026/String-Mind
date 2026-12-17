#!/usr/bin/env node
/**
 * Compiles the owner-supplied data pack into the pack inputs the builder expects (deterministic; no model):
 *   packs/mlops.playbook.md, packs/mlops.extra/{pitfalls,recipes,critiques,standards}.md
 * Removes the "- Rubric: n, n" lines from pitfalls (they point at the hidden checklist, which agents never see).
 *   node tools/master-data/masters/mlops/build-extras.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MD = path.resolve(HERE, '..', '..');
const SRC = path.resolve(MD, '..', '..', 'knowledge-library', '_opus', 'mlops');
const OUT = path.join(MD, 'packs');
const EX = path.join(OUT, 'mlops.extra');
fs.mkdirSync(EX, { recursive: true });
const read = (f) => fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\r\n?/g, '\n');
const header = (title) => `# mlops: ${title}\n\nSource: hue-mind-synthetic (synthetic original text)\nLicence: CC0-1.0 (synthetic-original)\n\n`;

fs.writeFileSync(path.join(OUT, 'mlops.playbook.md'), read('playbook.md'));

const strip = (s) => s.split('\n').filter((l) => !/^\s*-\s*Rubric:/i.test(l)).join('\n');
fs.writeFileSync(path.join(EX, 'pitfalls.md'), header('Authoring pitfalls and pre-submit checklist') + strip(read('pitfalls.md')));
fs.writeFileSync(path.join(EX, 'recipes.md'), header('Reusable recipes') + read('recipes.md'));
fs.writeFileSync(path.join(EX, 'standards.md'), header('Standards and frameworks') + read('standards.md'));

const briefs = Object.fromEntries(read('briefs/dev.jsonl').trim().split('\n').map((l) => JSON.parse(l)).map((b) => [b.id, b]));
const pairs = read('critiques/pairs.jsonl').trim().split('\n').map((l) => JSON.parse(l));
let md = header('Worked critiques: weak versus strong') + '# Worked ML pipeline design critiques\n\nEach critique gives the brief, a weak excerpt of the kind small models produce, the defects in it, and a corrected strong excerpt. The excerpts are short on purpose: they show the failure and its fix, not a whole document.\n\n---\n';
pairs.forEach((p, i) => {
  const b = briefs[p.brief_id];
  md += `\n## Critique ${i + 1}. ${b ? b.title : p.brief_id}\n\n**Brief:** ${b ? b.text : ''}\n\n### Weak version\n\n${read(p.weak_file).trim()}\n\n### Defects\n\n`;
  p.defects.forEach((d, k) => { md += `${k + 1}. **${d.what}.** ${d.why_it_matters} Fix: ${d.fix}\n`; });
  md += `\n### Strong version\n\n${read(p.strong_file).trim()}\n\n---\n`;
});
fs.writeFileSync(path.join(EX, 'critiques.md'), md);

const spec = {
  _comment: 'Pack spec for the MLOps master. No open-source fetching: the pack is the owner-supplied CC0 text (playbook, recipes, pitfalls, critiques, standards); the gold exemplars travel in the bundle.',
  domain: 'mlops',
  docs: [],
  extraDocs: [
    { id: 'opus-pitfalls', title: 'Authoring pitfalls and pre-submit checklist', file: 'mlops.extra/pitfalls.md' },
    { id: 'opus-recipes', title: 'Reusable recipes', file: 'mlops.extra/recipes.md' },
    { id: 'opus-critiques', title: 'Worked critiques: weak versus strong', file: 'mlops.extra/critiques.md' },
    { id: 'opus-standards', title: 'Standards and frameworks', file: 'mlops.extra/standards.md' },
  ],
};
fs.writeFileSync(path.join(OUT, 'mlops.json'), JSON.stringify(spec, null, 2) + '\n');
console.log('wrote playbook, 4 extra docs and the pack spec');
