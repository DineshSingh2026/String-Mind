/**
 * Demo practitioner playbooks → each demo specialist's OWN knowledge source (db/demo-playbooks.ts).
 *
 * Ingested through the normal knowledge pipeline (createDocument: checksum, chunking, local embeddings), so the agent
 * retrieves from it exactly like from any document its owner uploads. Idempotent: a playbook whose text is unchanged
 * is skipped; a changed one (PLAYBOOK_VERSION bump) replaces the previous version.
 */
import { and, eq, inArray, isNull, like, or } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { DEMO_PLAYBOOKS } from '../../db/demo-playbooks.js';
import { checksumText, createDocument, deleteDocument, normaliseText } from '../../engine/rag.js';

export async function ensureDemoPlaybooks(): Promise<{ slug: string; documentId: string | null; status: 'created' | 'unchanged' | 'no_agent' | 'no_source' }[]> {
  const agents = await db().select().from(schema.agents).where(and(inArray(schema.agents.slug, DEMO_PLAYBOOKS.map((p) => p.slug)), isNull(schema.agents.deletedAt)));
  const out: Awaited<ReturnType<typeof ensureDemoPlaybooks>> = [];
  for (const p of DEMO_PLAYBOOKS) {
    const agent = agents.find((a) => a.slug === p.slug);
    if (!agent) { out.push({ slug: p.slug, documentId: null, status: 'no_agent' }); continue; }
    const [source] = await db().select().from(schema.knowledgeSources).where(and(eq(schema.knowledgeSources.orgId, agent.orgId),
      or(eq(schema.knowledgeSources.agentId, agent.id), agent.knowledgeSourceIds.length ? inArray(schema.knowledgeSources.id, agent.knowledgeSourceIds) : eq(schema.knowledgeSources.agentId, agent.id)))).limit(1);
    if (!source) { out.push({ slug: p.slug, documentId: null, status: 'no_source' }); continue; }
    const checksum = checksumText(normaliseText(p.text));
    const existing = await db().select().from(schema.knowledgeDocuments)
      .where(and(eq(schema.knowledgeDocuments.sourceId, source.id), like(schema.knowledgeDocuments.title, `${p.title.split(' — ')[0]} — demo practitioner playbook%`)));
    const same = existing.find((d) => d.checksum === checksum && d.status === 'ready');
    if (same) { out.push({ slug: p.slug, documentId: same.id, status: 'unchanged' }); continue; }
    for (const d of existing) await deleteDocument(d);
    const doc = await createDocument({ source, title: p.title, mimeType: 'text/markdown', raw: Buffer.from(p.text, 'utf8'), text: p.text });
    out.push({ slug: p.slug, documentId: doc.id, status: 'created' });
  }
  return out;
}
