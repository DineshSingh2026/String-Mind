/**
 * BM25 retrieval for master courses. A 1:1 port of tools/master-data/prepost/lib/retrieval.mjs, the method that was measured.
 * Do not change the tokenizer, constants, budget or tie order without re-measuring (test/master-bundle.test.ts checks parity).
 */
const STOP = new Set('a an and are as at be by for from has have how in is it its of on or that the this to was with you your into than then there their them these those not no if but so such also each any all more most other some can should would will'.split(' '));

export const tokenize = (t: string): string[] =>
  t.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));

export const BUDGET_CHARS = 34_000;
export const PER_DOC = 3;

export interface Passage { doc: string; heading: string; body: string; lic: string; src: string }
export interface IndexedDoc { doc: string; body: string; terms: string[] }

/** Passages are already chunked in the bundle; this only adds the search terms, as chunkText does. */
export const withTerms = <T extends { heading: string; body: string }>(c: T): T & { terms: string[] } =>
  ({ ...c, terms: tokenize(c.heading + ' ' + c.body) });

export function buildIndex<T extends IndexedDoc>(chunks: T[]) {
  const N = chunks.length || 1;
  const avgLen = chunks.reduce((s, c) => s + c.terms.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const c of chunks) for (const t of new Set(c.terms)) df.set(t, (df.get(t) || 0) + 1);
  const tfs = new Map<T, Map<string, number>>();
  for (const c of chunks) {
    const tf = new Map<string, number>();
    for (const t of c.terms) tf.set(t, (tf.get(t) || 0) + 1);
    tfs.set(c, tf);
  }
  const bm25 = (q: string[], c: T) => {
    const k1 = 1.4, b = 0.75;
    let s = 0;
    for (const w of new Set(q)) {
      const f = tfs.get(c)!.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w)! + 0.5) / (df.get(w)! + 0.5));
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * c.terms.length / avgLen));
    }
    return s;
  };
  return function retrieve(query: string, budgetChars = BUDGET_CHARS, perDoc = PER_DOC): T[] {
    const q = tokenize(query);
    const ranked = chunks.map((c) => ({ c, s: bm25(q, c) })).sort((a, b) => b.s - a.s);
    const picked: T[] = [];
    const per: Record<string, number> = {};
    let used = 0;
    for (const { c, s } of ranked) {
      if (s <= 0) break;
      if ((per[c.doc] || 0) >= perDoc || used + c.body.length > budgetChars) continue;
      picked.push(c);
      per[c.doc] = (per[c.doc] || 0) + 1;
      used += c.body.length;
    }
    return picked;
  };
}

export const formatMaterial = (picks: Passage[]): string =>
  picks.map((c, i) => `### Reference ${i + 1}: ${c.heading}\n(${c.src}, licence ${c.lic})\n\n${c.body}`).join('\n\n');
