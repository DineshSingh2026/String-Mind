// Prompt builders. Task block is IDENTICAL for raw / raw.sonnet / trained; trained appends training + retrieved material.
import fs from 'node:fs';
import path from 'node:path';
import { packDir } from './common.mjs';
import { loadPack, formatMaterial, tokenize, buildIndex } from '../../prepost/lib/retrieval.mjs';
import { ROOT } from './common.mjs';

// Pinned pitfalls doc + one whole gold exemplar (only when Opus data was imported for this master; see ingest/add-to-pack.mjs).
function pinnedAndExemplar(config, brief) {
  let out = '';
  const pd = packDir(config.id);
  const pf = fs.existsSync(pd) ? fs.readdirSync(pd).find((x) => x.includes('opus-pitfalls')) : null;
  if (pf) out += `
---

# Always apply (pinned by the master)

${fs.readFileSync(path.join(pd, pf), 'utf8')}
`;
  const ed = path.join(ROOT, 'knowledge-library', '_opus', config.id, 'exemplars');
  const files = fs.existsSync(ed) ? fs.readdirSync(ed).filter((x) => !x.endsWith('.meta.json') && !x.endsWith('.subject.mjs') && !x.endsWith('.mutants.json')) : [];
  if (files.length) {
    const chunks = files.map((f) => { const t = fs.readFileSync(path.join(ed, f), 'utf8'); return { doc: f, heading: f, body: t, terms: tokenize(f + ' ' + t.slice(0, 4000)) }; });
    const pick = buildIndex(chunks)(`${brief.title} ${brief.text} ${brief.focus || ''}`, 1e9, 1)[0];
    if (pick) out += `
---

# Gold example (a DIFFERENT product, shown for the quality bar and structure only; do not copy its domain)

File: ${pick.doc}

${pick.body}
`;
  }
  return out;
}

export function taskBlock(config, brief, outPath) {
  return `# Task

${brief.text}

## Deliverable
Write ${config.output.description} to this exact path (use the Write tool):
${outPath}

${config.output.instruction}

## Working rules
- Use only the Read tool (to read this prompt file) and the Write tool (to create the deliverable).
- Do not read, search or open any other file in this project.
- When you are finished, reply with exactly: DONE
`;
}

const packCache = new Map();
export function getPack(id) {
  if (!packCache.has(id)) {
    const dir = packDir(id);
    const pb = fs.readdirSync(dir).find((f) => /^00-.*playbook.*\.md$/.test(f)) || fs.readdirSync(dir).find((f) => f.startsWith('00-'));
    packCache.set(id, { playbook: fs.readFileSync(path.join(dir, pb), 'utf8'), ...loadPack(dir) });
  }
  return packCache.get(id);
}

export function trainedPrompt(config, brief, outPath) {
  const pack = getPack(config.id);
  const q = `${brief.title} ${brief.text} ${brief.focus || ''} ${config.retrievalBaseQuery || ''}`;
  const picks = pack.retrieve(q, 34_000, 3);
  return `${taskBlock(config, brief, outPath)}- You may also re-read your own deliverable once, to carry out the review stage of the playbook.

---

# Your training

You have been trained by the ${config.name}. Apply the playbook below, and draw on the reference material that follows it.

${pack.playbook}

---

# Reference material (retrieved for this brief)

${formatMaterial(picks)}
${pinnedAndExemplar(config, brief)}`;
}
