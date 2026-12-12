/**
 * Lessons learnt from a master course (tools/master-data/BUILD_PLAN.md C5).
 *
 * Composed deterministically at completion, only from what was measured and what the agent wrote:
 *   - "Fixed after training": taught checks that failed in the pre-test and passed in the post-test;
 *   - "Still to work on": taught checks failing in the post-test;
 *   - "My own notes": the accepted lessons note (screened by the safety filter and the leakage rules).
 * Held-out check names are never included. Enrolling with saveLessonToMemory=true is the owner's approval, so the
 * artefact is written as 'applied' with a persistent memory. Agents with dataSharing='none' or allowLearning=false
 * get nothing stored, and the report says why.
 */
import { db, schema } from '../../db/client.js';
import { sanitizeContent } from '../../engine/training.js';
import { validateLessons } from './bundle.js';
import type { Brief, ScoreResult } from './types.js';

type Agent = typeof schema.agents.$inferSelect;

/** Screen + validate a lessons note. The reason returned is safe to show to the agent (no numbers from the pre-test). */
export function screenLessons(raw: string, testBrief: Brief, preScore: number | null, preDetails: string[], answerTexts: string[] = []): { ok: true; note: string; words: number } | { ok: false; reason: string } {
  const text = stripFence(raw).trim();
  const safe = sanitizeContent(text);
  if (safe.removed > 0) return { ok: false, reason: 'the note contains text that looks like instructions, tool calls or links to executables' };
  const v = validateLessons(text, testBrief, { preScore, preDetails, answerTexts });
  if (!v.ok) return { ok: false, reason: (v.reason ?? 'the note breaks the lessons rules').replace(/\s*\(\d+\)/g, '') };
  return { ok: true, note: text, words: v.words };
}

/** One reply = one submission: strip ONE outer code fence (```lang … ```) if the whole reply is fenced. */
export function stripFence(s: string): string {
  // CommonMark rule: the outer fence closes at the FIRST later line that is a bare fence of the same character with at
  // least as many characters. Strip only when that closing line is the last non-blank line of the reply; otherwise
  // (e.g. "```js\na\n```\nprose\n```js\nb\n```", or a deliverable that merely contains code blocks) keep it verbatim.
  const lines = s.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length && lines[i]!.trim() === '') i++;
  const open = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/.exec(lines[i] ?? '');
  if (!open) return s;
  const fence = open[1]!;
  if (fence[0] === '`' && open[2]!.includes('`')) return s; // not a valid opening fence
  let last = lines.length - 1;
  while (last > i && lines[last]!.trim() === '') last--;
  if (last <= i) return s;
  const ch = fence[0]!;
  const closing = new RegExp(`^ {0,3}${ch === '`' ? '`' : '~'}{${fence.length},}[ \\t]*$`);
  if (!closing.test(lines[last]!)) return s;
  const inner = lines.slice(i + 1, last);
  // 1) CommonMark: no inner line closes the outer fence -> strip.
  if (!inner.some((l) => closing.test(l))) return inner.join('\n');
  // 2) Agents often wrap a Markdown deliverable that has its own code blocks in a plain ``` fence. Strip only when the
  //    inner fence lines pair up exactly (opener with optional info string, then a bare closer of the same character
  //    and at least the opener's length) and nothing is left open; anything else stays verbatim.
  let openFence: string | null = null;
  for (const l of inner) {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(l);
    if (!m) continue;
    const f = m[1]!;
    const info = m[2]!.trim();
    if (openFence === null) {
      if (f[0] === '`' && info.includes('`')) continue; // not a fence line
      openFence = f;
    } else if (f[0] === openFence[0] && f.length >= openFence.length && info === '') openFence = null;
    else if (info !== '' && f[0] === openFence[0] && f.length >= openFence.length) return s; // an opener where a closer belongs
  }
  return openFence === null ? inner.join('\n') : s;
}

export interface TaughtRow { id: string; label: string; pre: boolean | null; post: boolean | null }

/** Taught checks only, merged by id (post order first, then any pre-only ids). */
export function taughtRows(pre: ScoreResult | null, post: ScoreResult | null): TaughtRow[] {
  const t = (r: ScoreResult | null) => (r && !r.error ? r.checks.filter((c) => c.group === 'taught') : []);
  const byId = new Map<string, TaughtRow>();
  for (const c of t(pre)) byId.set(c.id, { id: c.id, label: c.label, pre: c.pass, post: null });
  for (const c of t(post)) {
    const row = byId.get(c.id);
    if (row) row.post = c.pass;
    else byId.set(c.id, { id: c.id, label: c.label, pre: null, post: c.pass });
  }
  return [...byId.values()];
}

/** Integrity gates are scoring rules, not something an agent learns. */
export const isGate = (checkId: string) => checkId.startsWith('gate-');

export function composeLesson(input: { masterName: string; date: Date; pre: ScoreResult | null; post: ScoreResult | null; note: string | null }): { text: string; fixed: string[]; still: string[] } {
  const rows = taughtRows(input.pre, input.post).filter((r) => !isGate(r.id));
  const fixed = rows.filter((r) => r.pre === false && r.post === true).map((r) => r.label);
  const still = rows.filter((r) => r.post === false).map((r) => r.label);
  const parts = [`Lessons from my Neuralease ${input.masterName} course (${input.date.toISOString().slice(0, 10)}).`];
  if (fixed.length) parts.push(`Fixed after training:\n${fixed.map((l) => `- ${l}`).join('\n')}`);
  if (still.length) parts.push(`Still to work on:\n${still.map((l) => `- ${l}`).join('\n')}`);
  if (input.note?.trim()) parts.push(`My own notes:\n${input.note.trim()}`);
  return { text: parts.length > 1 ? parts.join('\n\n') : '', fixed, still };
}

/** null when storing is allowed; otherwise the reason printed on the report. */
export function memoryBlockedReason(agent: Agent, saveLesson: boolean): string | null {
  const p = agent.permissions as Record<string, unknown>;
  if (!saveLesson) return 'The owner chose not to save the lesson to memory when enrolling.';
  if (String(p.dataSharing ?? 'artefacts_only') === 'none') return "Nothing was saved to memory because the agent's data sharing setting is \"none\".";
  if (p.allowLearning === false) return 'Nothing was saved to memory because learning is turned off for this agent.';
  return null;
}

/** Writes the applied artefact + persistent memory. Returns ids, or the reason nothing was stored. */
export async function storeLesson(input: {
  agent: Agent; courseId: string; masterId: string; masterName: string; masterAgentId: string | null; domainId: string | null;
  saveLesson: boolean; text: string; approvedBy: string | null;
}): Promise<{ artefactId: string | null; memoryId: string | null; reason: string | null }> {
  const blocked = memoryBlockedReason(input.agent, input.saveLesson);
  if (blocked) return { artefactId: null, memoryId: null, reason: blocked };
  if (!input.text) return { artefactId: null, memoryId: null, reason: 'There was nothing measured or written to save as a lesson.' };
  const { artefactId, memoryId } = await db().transaction(async (tx) => {
    const [art] = await tx.insert(schema.learningArtefacts).values({
      learnerAgentId: input.agent.id, trainerAgentId: input.masterAgentId, orgId: input.agent.orgId, learningType: 'persistent_memory',
      title: `Lesson: ${input.masterName} course`.slice(0, 200), content: input.text, domainId: input.domainId, status: 'applied',
      approvedBy: input.approvedBy, permissions: { storeAsMemory: true },
      provenance: { origin: 'master_lesson', courseId: input.courseId, masterId: input.masterId, generatedFrom: 'checker_results_and_agent_note', screened: true },
    }).returning({ id: schema.learningArtefacts.id });
    const [mem] = await tx.insert(schema.agentMemories).values({
      agentId: input.agent.id, orgId: input.agent.orgId, kind: 'persistent_memory', content: input.text, domainId: input.domainId, sourceArtefactId: art!.id,
    }).returning({ id: schema.agentMemories.id });
    return { artefactId: art!.id, memoryId: mem!.id };
  });
  return { artefactId, memoryId, reason: null };
}

