/**
 * Shared BM25 retrieval over a built pack (knowledge-library/<folder>/_pack/NN-*.md), same method as bench/make-prompts.mjs.
 * Extractive only: nothing is generated. The playbook (document 00-*) is excluded here and loaded separately.
 */
import fs from 'node:fs';
import path from 'node:path';

const STOP = new Set('a an and are as at be by for from has have how in is it its of on or that the this to was with you your into than then there their them these those not no if but so such also each any all more most other some can should would will'.split(' '));
export const tokenize = (t) => t.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));

export function chunkText(doc, text) {
  const lic = (text.match(/^Licence: (.+?) \(/m) || [])[1] || '';
  const src = (text.match(/^Source: (\S+)/m) || [])[1] || '';
  const out = [];
  for (const sec of text.split(/\n(?=## )/).slice(1)) {
    const heading = sec.split('\n', 1)[0].replace(/^##\s*/, '');
    let body = sec.slice(sec.indexOf('\n') + 1).trim();
    if (body.length < 300) continue;
    if (body.length > 3200) body = body.slice(0, 3200).replace(/\s+\S*$/, '') + ' [...]';
    out.push({ doc, heading, body, lic, src, terms: tokenize(heading + ' ' + body) });
  }
  return out;
}

export function buildIndex(chunks) {
  const N = chunks.length || 1;
  const avgLen = chunks.reduce((s, c) => s + c.terms.length, 0) / N || 1;
  const df = new Map();
  for (const c of chunks) for (const t of new Set(c.terms)) df.set(t, (df.get(t) || 0) + 1);
  for (const c of chunks) { c.tf = new Map(); for (const t of c.terms) c.tf.set(t, (c.tf.get(t) || 0) + 1); }
  const bm25 = (q, c) => {
    const k1 = 1.4, b = 0.75; let s = 0;
    for (const w of new Set(q)) {
      const f = c.tf.get(w); if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c.terms.length / avgLen));
    }
    return s;
  };
  return function retrieve(query, budgetChars = 34_000, perDoc = 3) {
    const q = tokenize(query);
    const ranked = chunks.map((c) => ({ c, s: bm25(q, c) })).sort((a, b) => b.s - a.s);
    const picked = [], per = {}; let used = 0;
    for (const { c, s } of ranked) {
      if (s <= 0) break;
      if ((per[c.doc] || 0) >= perDoc || used + c.body.length > budgetChars) continue;
      picked.push(c); per[c.doc] = (per[c.doc] || 0) + 1; used += c.body.length;
    }
    return picked;
  };
}

export function loadPack(packDir) {
  const chunks = [];
  for (const f of fs.readdirSync(packDir).filter((x) => /^\d\d-.+\.md$/.test(x) && !x.startsWith('00-')).sort())
    chunks.push(...chunkText(f, fs.readFileSync(path.join(packDir, f), 'utf8')));
  return { chunks, retrieve: buildIndex(chunks) };
}

export const formatMaterial = (picks) => picks.map((c, i) => `### Reference ${i + 1}: ${c.heading}\n(${c.src}, licence ${c.lic})\n\n${c.body}`).join('\n\n');
