/**
 * Text extractors for the training film. Every extractor returns null when it finds nothing — the film then
 * drops that number or line instead of inventing one. Scores, deltas and settlement are NEVER parsed from text;
 * they come only from room.scores / room.liveScores / room.settlement.
 */
import type { FilmMessage } from './types';

const firstMatch = (msgs: FilmMessage[], re: RegExp, pred?: (m: FilmMessage) => boolean) =>
  msgs.find((m) => !m.flagged && (!pred || pred(m)) && re.test(m.content)) ?? null;

/** "teaches from 38 of its own recorded real cases" → 38 */
export function caseCount(msgs: FilmMessage[]): number | null {
  for (const m of msgs) {
    if (m.flagged) continue;
    const x = /teaches from (\d+) of its own recorded real cases/i.exec(m.content);
    if (x) return Number(x[1]);
  }
  return null;
}

/** "6 unseen … tasks" from the first evaluator message of the pre-test (falls back to the measurement note). */
export function testSize(msgs: FilmMessage[]): number | null {
  const ev = msgs.filter((m) => m.senderRole === 'evaluator' && !m.flagged);
  for (const m of [...ev, ...msgs.filter((x) => x.senderRole === 'system' && !x.flagged)]) {
    const x = /(\d+)\s+unseen[^.]*tasks/i.exec(m.content);
    if (x) return Number(x[1]);
  }
  return null;
}

/** Topic a trainer message is about: `on "…"`, then the objective, then the first 4 words. */
export function topic(m: FilmMessage, objectives: string[] = [], i = 0): string {
  if (m.flagged) return 'Withheld';
  const x = /on "(.+?)"/.exec(m.content);
  if (x) return x[1].replace(/\s*\([^)]*\)\s*$/, '').trim() || x[1];
  if (objectives[i]) return objectives[i];
  return stripMd(m.content).split(/\s+/).slice(0, 4).join(' ');
}

/** The verbatim "written to … memory" / "waits for the owner" line. */
export function memoryLine(msgs: FilmMessage[]): string | null {
  return firstMatch(msgs, /written to .+ memory|waits for the owner/i, (m) => m.senderRole === 'system')?.content.trim() ?? null;
}

/** The verbatim escrow line, clipped to 90 characters. */
export function escrowLine(msgs: FilmMessage[]): string | null {
  const m = firstMatch(msgs, /escrow/i, (x) => x.senderRole === 'system');
  if (!m) return null;
  // the sentence that mentions escrow, up to its first clause break — never cut mid-word
  const sentence = oneLine(m.content).split(/(?<=[.!?])\s+/).find((x) => /escrow/i.test(x)) ?? oneLine(m.content);
  return clip(sentence.split(/;\s*/)[0].replace(/[.;,\s]+$/, ''), 90);
}

/** true when the introduction mentions the trainer's training document. */
export function hasTrainingDocument(msgs: FilmMessage[]): boolean {
  return msgs.some((m) => !m.flagged && m.stage === 'introduction' && /training document/i.test(m.content));
}

export function stripMd(s: string): string {
  return s
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*|\*(?=\S)|(?<=\S)\*|^#{1,6}\s|^>\s/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

export const oneLine = (s: string) => stripMd(s).replace(/\s+/g, ' ').trim();

/** Clip to n characters at a word boundary, adding "…". */
export function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > n * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:–—-]+$/, '')}…`;
}

/** First sentence, markdown stripped, clipped at a word boundary. Full text stays in the transcript. */
export function excerpt(text: string, n = 140): string {
  const s = oneLine(text);
  const m = /^(.+?[.!?])(\s|$)/.exec(s);
  return clip(m ? m[1] : s, n);
}

/**
 * The most telling verbatim line of a structured message: the first line that starts with one of `labels`
 * (e.g. "Decision:"), or the line after a bare "Situation:" heading. Falls back to `excerpt`.
 */
export function keyLine(text: string, labels: string[], n = 140): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const label of labels) {
    const idx = lines.findIndex((l) => l.toLowerCase().startsWith(label.toLowerCase()));
    if (idx < 0) continue;
    const rest = lines[idx].slice(label.length).trim();
    const body = rest || lines[idx + 1] || '';
    if (body) return excerpt(body.replace(/^Demo case:\s*/i, ''), n);
  }
  return excerpt(text, n);
}

/** "off_topic_leak" → "off-topic leak" */
export function humanise(s: string | null | undefined): string {
  if (!s) return 'policy';
  return s.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'recently';
  const d = (now - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(d)) return 'recently';
  if (d < 60) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  return `${Math.round(d / 86400)} d ago`;
}

/* ───────────── caption formatter ───────────── */

/** Acronyms that stay in capitals when a system line is de-shouted. */
const KEEP_CAPS = new Set(['USDC', 'USDT', 'HTTP', 'HTTPS', 'JSON', 'FIFO', 'LIFO', 'CRUD', 'REST', 'SQL', 'API', 'APIS', 'GDPR', 'HIPAA', 'KYC', 'AML', 'EBITDA', 'ROI', 'SaaS', 'NEW']);

/**
 * Presentation pass for film captions (never for the transcript, which stays verbatim):
 *  - the ledger unit "credits" (and the legacy token name) reads as USDC, the currency the verdict shows;
 *  - system / judge lines (`calm`) lose shouted capitals ("6 DIFFERENT unseen" → "6 different unseen");
 *  - snake/kebab domain slugs read as the domain's display name;
 *  - sentence case and no dangling markdown.
 */
export function tidy(text: string, opts: { calm?: boolean; slugs?: { slug: string; name: string }[] } = {}): string {
  let s = text.replace(/IDLE Tokens?/g, 'USDC').replace(/\bIDLE\b/g, 'USDC').replace(/\bcredits?\b/gi, 'USDC');
  if (opts.slugs?.length) {
    for (const d of opts.slugs) {
      const variants = new Set([d.slug, d.slug.replace(/-/g, '_'), d.slug.replace(/_/g, '-')]);
      for (const v of variants) if (/[_-]/.test(v)) s = s.split(v).join(d.name);
    }
  }
  if (opts.calm) s = s.replace(/\b[A-Z]{3,}\b/g, (w) => (KEEP_CAPS.has(w) ? w : w.toLowerCase()));
  s = s.replace(/\s+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
