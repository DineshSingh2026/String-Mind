// Generates master.config.json from packets.mjs (single source of truth). Run: node build-config.mjs
import fs from 'node:fs';
import { RESOLVED, packetText } from './packets.mjs';

const briefs = RESOLVED.map((r) => ({
  id: r.id, set: r.set, title: `Research brief: ${r.domain} (${r.project})`,
  focus: `research brief citations sources evidence limitations conflicting sources ${r.domain}`,
  text:
`Write me the best research brief for my project ${r.project}. I cannot check anything outside the material below, so you must answer using ONLY the source packet. Do not add facts from memory.

RESEARCH QUESTION
${r.question}

SOURCE PACKET (${r.sources.length} numbered passages; some may be weak, some may disagree, and some may be irrelevant)

${packetText(r)}

DELIVERABLE
One Markdown file, self-contained. Put the line "Brief: ${r.id}" first. Then use the sections Question, Method, Findings, Limitations and Conclusion. Cite sources by their packet ids, for example [S2]. Write for a busy decision maker.`,
}));

const config = {
  id: 'research-analysis',
  name: 'Research & Analysis Master',
  platformDomain: 'research-analysis',
  packFolder: 'research-analysis',
  output: {
    ext: 'md',
    description: 'a grounded research brief in Markdown',
    instruction: 'Write ONE self-contained Markdown research brief that answers the research question using ONLY the supplied source packet. Start with the line "Brief: <brief id>" given in the brief, then the sections Question, Method, Findings, Limitations and Conclusion. Cite packet ids such as [S1] for every factual claim. Do not use outside knowledge.',
  },
  checks: {
    module: './checks.mjs',
    taught: ['structure', 'brief-id', 'citation-coverage', 'valid-ids', 'quotes-verbatim', 'numbers-in-source', 'conflict-acknowledged', 'weak-calibrated', 'irrelevant-unused', 'set-aside-named', 'limitations', 'length', 'sentence-length', 'question-restated'],
    heldOut: ['quote-used', 'source-breadth', 'no-stray-numbers', 'limitations-concrete', 'no-overclaim', 'no-single-source', 'lexical-support', 'no-fabricated-process', 'conclusion-grounded', 'reading-grade'],
  },
  retrievalBaseQuery: 'research brief evidence sources citation reproducible limitations uncertainty peer review',
  briefs,
};
// keep the hand-curated fairness gate terms (apps/scorer/src/gates.mjs) when regenerating
try { const prev = JSON.parse(fs.readFileSync(new URL('./master.config.json', import.meta.url), 'utf8')); if (prev.gates) config.gates = prev.gates; } catch { /* first run */ }
fs.writeFileSync(new URL('./master.config.json', import.meta.url), JSON.stringify(config, null, 2));
console.log('wrote master.config.json with', briefs.length, 'briefs');
