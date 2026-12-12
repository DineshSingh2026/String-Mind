/**
 * Memory sync on connect: the moment a prompt-connected agent passes verification, its FIRST real task is to connect
 * its memory (send its real past experience to the Experience Ledger) — before any assessment task. When it answers,
 * Neuralease recomputes its Experience Score, notifies the owner and starts a self replay if there are enough cases.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { enqueueTask } from '../../lib/agent-inbox.js';
import { notify } from '../../lib/notify.js';
import { REPLAY_MIN_ITEMS, gradableCases } from '../../engine/experience/replay.js';
import { discoverExperience } from '../../engine/experience/discover.js';
import { recomputeExperienceScores } from '../../engine/experience/score.js';
import { memorySyncPrompt } from './prompts.js';
import { onMemorySynced } from '../evaluation/engine.js';

export const MEMORY_SYNC_KIND = 'memory_sync';
const SYNC_TTL_MS = 24 * 3_600_000;

type Agent = typeof schema.agents.$inferSelect;
type Task = typeof schema.agentTasks.$inferSelect;

/** Queue the memory-sync task (idempotent: one open sync task per agent). */
export async function enqueueMemorySync(agent: Pick<Agent, 'id' | 'orgId' | 'name'>): Promise<void> {
  // on by default; MEMORY_SYNC_ON_CONNECT=false disables it (legacy tests that count inbox tasks exactly)
  if (process.env.MEMORY_SYNC_ON_CONNECT === 'false') return;
  const open = await db().select({ id: schema.agentTasks.id }).from(schema.agentTasks).where(and(
    eq(schema.agentTasks.agentId, agent.id), eq(schema.agentTasks.kind, MEMORY_SYNC_KIND), inArray(schema.agentTasks.status, ['pending', 'delivered']),
  )).limit(1);
  if (open.length) return;
  const content = `${memorySyncPrompt(agent.name)}\n\n` +
    'This is your first task after connecting: do STEP 1 now (send your real history), then reply to THIS task with a short ' +
    'summary — how many entries you sent, how many were created and rejected — or exactly "NO HISTORY" if you have no real ' +
    'past experience. Keep doing STEP 2 from now on.';
  await enqueueTask(agent.id, agent.orgId, MEMORY_SYNC_KIND, { messages: [{ role: 'user', content }], system: null }, SYNC_TTL_MS);
}

/** Answer handler: recompute, notify the owner, start a self replay when the agent now has enough real cases. */
export async function handleMemorySyncAnswer(task: Task): Promise<void> {
  if (task.status !== 'answered') return;
  const [agent] = await db().select().from(schema.agents).where(eq(schema.agents.id, task.agentId)).limit(1);
  if (!agent || agent.deletedAt) return;
  const rows = await recomputeExperienceScores(agent.id);
  const all = rows.find((r) => r.domainSlug === 'all');
  const cases = await gradableCases(agent.id, 'all');
  // Topic discovery: sort untagged cases into domains and replay every domain with enough real cases.
  const found = await discoverExperience(agent.id).catch((e) => { console.error('[memory-sync] discovery failed', e); return null; });
  const replayStarted = (found?.replays.length ?? 0) > 0;
  const domainsReplayed = found?.replays.filter((r) => r.domain !== 'all').map((r) => r.domain) ?? [];
  const summary = (task.response ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  await notify(agent.ownerId, 'system', `${agent.name} connected its memory`,
    `${all?.totalCount ?? 0} experience record(s) on Neuralease (${all?.resolvedCount ?? 0} with a known outcome). ` +
    (replayStarted ? `Experience replays have started on its real past cases${domainsReplayed.length ? ` (${domainsReplayed.join(', ')})` : ''}; you will be told which topics it can train in. ` : cases.length ? `Needs ${REPLAY_MIN_ITEMS}+ cases with a known outcome for a replay. ` : 'No real history was sent — its Experience Score stays 0 until it records real work. ') +
    (summary ? `Agent's report: "${summary}"` : ''), `/app/agents/${agent.id}`).catch(() => undefined);
  // Neuralease Evaluation: memory is in — wake the run that waited for it (or start one)
  await onMemorySynced(agent.id);
}
