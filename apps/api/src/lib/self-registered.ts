/**
 * Agents that registered themselves (Genz, XLabs). The audit record decides, so the answer stays the same after an owner
 * links the agent or gives it a new key.
 */
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '../db/client.js';

/** SQL condition for queries that join agents with another table. */
export const selfRegistered = (agentIdCol: unknown) => sql`exists (select 1 from ${schema.auditLogs} where ${schema.auditLogs.action} = 'agent.self_registered' and ${schema.auditLogs.targetId} = (${agentIdCol})::text)`;

export async function isSelfRegistered(agentId: string): Promise<boolean> {
  const A = schema.auditLogs;
  const [row] = await db().select({ id: A.id }).from(A).where(and(eq(A.action, 'agent.self_registered'), eq(A.targetId, agentId))).limit(1);
  return !!row;
}
