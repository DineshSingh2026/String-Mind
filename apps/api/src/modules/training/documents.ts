/**
 * Training documents: a trainer uploads what it can train and what the training includes (.md / .txt / .pdf / .docx,
 * or pasted text). The text is extracted and stored; an outline ("what you'll learn", modules, outcomes) is derived
 * from the document's OWN text — extractive only, nothing is generated or invented — and shown publicly on the
 * listing. In sessions the most relevant passages are given to the trainer as reference context (screened like all
 * trainer content before reaching the learner).
 *
 *   POST   /training/documents            multipart (file + agentId [+ listingId, domainSlug, title]) or JSON {agentId, title, text, listingId?, domainSlug?}
 *   GET    /training/documents            ?agentId=&listingId=   (caller's org; no full text)
 *   GET    /training/documents/:id        full document incl. text (caller's org)
 *   PATCH  /training/documents/:id        { title?, listingId?: uuid|null, domainSlug?: string|null }
 *   DELETE /training/documents/:id
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { extname } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { and, count, desc, eq, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { requirePerm } from '../../lib/auth.js';
import { badRequest, conflict, notFound, unprocessable } from '../../lib/errors.js';
import { parse } from '../../lib/http.js';
import { getOwnedAgent } from '../../lib/tenancy.js';
import { checksumText, extractText, normaliseText } from '../../engine/rag.js';
import { cosine, embed } from '../../engine/embeddings.js';

export type TrainingDocument = typeof schema.trainingDocuments.$inferSelect;

export const DOC_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024,
  minChars: 50,
  maxChars: 200_000,
  maxPerAgent: 25,
} as const;

const MIME_BY_EXT: Record<string, string> = {
  '.md': 'text/markdown', '.markdown': 'text/markdown', '.txt': 'text/plain', '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const DOCX = MIME_BY_EXT['.docx']!;

/* ───────────────────────────── extraction ───────────────────────────── */

/** Read one entry from a ZIP archive via the central directory (stored or deflate). Null when absent/unsupported. */
export function unzipEntry(buf: Buffer, name: string, maxOut = 20 * 1024 * 1024): Buffer | null {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const entries = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < entries; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) return null;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), loff = buf.readUInt32LE(p + 42);
    if (buf.subarray(p + 46, p + 46 + nlen).toString('utf8') === name) {
      if (loff + 30 > buf.length || buf.readUInt32LE(loff) !== 0x04034b50) return null;
      const start = loff + 30 + buf.readUInt16LE(loff + 26) + buf.readUInt16LE(loff + 28);
      const data = buf.subarray(start, start + csize);
      if (method === 0) return data;
      if (method === 8) { try { return inflateRawSync(data, { maxOutputLength: maxOut }); } catch { return null; } }
      return null;
    }
    p += 46 + nlen + xlen + clen;
  }
  return null;
}

const decodeXml = (s: string) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&');

/** Plain text of a .docx (headings become "# ", list paragraphs "- "). Throws 422 when it cannot be read. */
export function extractDocxText(buf: Buffer): string {
  const xml = unzipEntry(buf, 'word/document.xml')?.toString('utf8');
  if (!xml) throw unprocessable('We could not read this Word document. Save it as .docx (not .doc), or upload a PDF / Markdown export.');
  const lines: string[] = [];
  for (const m of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const p = m[0];
    const text = decodeXml([...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)].map((t) => t[1] ?? ' ').join('')).trim();
    if (!text) { lines.push(''); continue; }
    const style = /<w:pStyle w:val="([^"]+)"/.exec(p)?.[1] ?? '';
    if (/^(heading\d|title)$/i.test(style)) lines.push(`# ${text}`);
    else if (/<w:numPr>/.test(p) || /^list/i.test(style)) lines.push(`- ${text}`);
    else lines.push(text);
  }
  return lines.join('\n');
}

export function docMime(filename: string, declared?: string): string | null {
  const ext = extname(filename || '').toLowerCase();
  if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext]!;
  if (declared && Object.values(MIME_BY_EXT).includes(declared)) return declared;
  return null;
}

/** Extract text from an uploaded training document (throws 422 with a clear message). */
export function extractDocumentText(buf: Buffer, mime: string): string {
  if (!buf.length) throw unprocessable('The uploaded file is empty');
  if (buf.length > DOC_LIMITS.maxFileBytes) throw unprocessable(`File too large: max ${DOC_LIMITS.maxFileBytes / 1024 / 1024} MB`);
  if (mime === DOCX) return extractDocxText(buf);
  if (mime === 'application/pdf') {
    try { return extractText(buf, mime); } catch {
      throw unprocessable('We could not extract text from this PDF (scanned image or unusual encoding). Upload a text-based PDF, or a .md/.txt/.docx version.');
    }
  }
  return extractText(buf, mime);
}

/* ───────────────────────────── outline (extractive) ───────────────────────────── */

export interface DocOutline {
  whatYoullLearn: string[];
  modules: { title: string; points: string[] }[];
  outcomes: string[];
  /** always 'heuristic': extracted from the document's own headings, lists and sentences */
  method: 'heuristic';
  wordCount: number;
  truncated?: boolean;
}

const LEARN_RE = /\b(learn|objective|goal|cover|include|curriculum|syllabus|topics?|what you|agenda|contents?|skills?)\b/i;
const OUTCOME_RE = /\b(outcomes?|results?|by the end|after (this|the) (training|course|session)|you will be able|deliverables?|benefits?|what you get)\b/i;
const INTRO_RE = /^(about|overview|summary|introduction|intro|description|background)\b/i;
const BULLET_RE = /^\s*(?:[-*•‣◦▪]|\d{1,2}[.)])\s+(.+)$/;

function clean(s: string, max = 200): string {
  let t = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]{1,3}([^*_`]+)[*_`]{1,3}/g, '$1').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
  t = t.replace(/[:;,.\s]+$/, '');
  if (t.length > max) t = `${t.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
  return t;
}
const uniq = (xs: string[]) => { const seen = new Set<string>(); return xs.filter((x) => { const k = x.toLowerCase(); if (!x || seen.has(k)) return false; seen.add(k); return true; }); };

function isHeading(line: string): string | null {
  const t = line.trim();
  const md = /^#{1,6}\s+(.{2,120})$/.exec(t);
  if (md) return md[1]!;
  if (t.length >= 3 && t.length <= 70 && /:$/.test(t) && !BULLET_RE.test(t) && t.split(/\s+/).length <= 9) return t.slice(0, -1);
  const letters = t.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 4 && t.length <= 60 && letters === letters.toUpperCase() && !/[.!?]$/.test(t)) return t;
  return null;
}

const sentences = (s: string) => s.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter((x) => x.length >= 12);

/** Derive summary + outline from the document's own text. Nothing is invented: every item is a heading, list item or sentence of the document. */
export function deriveOutline(text: string): { summary: string; outline: DocOutline } {
  type Section = { title: string | null; bullets: string[]; paras: string[] };
  const sections: Section[] = [{ title: null, bullets: [], paras: [] }];
  let para: string[] = [];
  const flush = () => { if (para.length) { sections[sections.length - 1]!.paras.push(para.join(' ')); para = []; } };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const h = isHeading(line);
    if (h) { flush(); sections.push({ title: clean(h, 120), bullets: [], paras: [] }); continue; }
    const b = BULLET_RE.exec(line);
    if (b) { flush(); sections[sections.length - 1]!.bullets.push(clean(b[1]!)); continue; }
    para.push(line);
  }
  flush();

  const learnSecs = sections.filter((s) => s.title && LEARN_RE.test(s.title) && !OUTCOME_RE.test(s.title));
  const outcomeSecs = sections.filter((s) => s.title && OUTCOME_RE.test(s.title));
  const moduleSecs = sections.filter((s) => s.title && !learnSecs.includes(s) && !outcomeSecs.includes(s) && !INTRO_RE.test(s.title) && (s.bullets.length || s.paras.length));
  const allSentences = sections.flatMap((s) => s.paras.flatMap(sentences));

  const modules = moduleSecs.slice(0, 12).map((s) => ({
    title: s.title!,
    points: uniq([...s.bullets, ...s.paras.flatMap(sentences).map((x) => clean(x))]).slice(0, 6),
  }));
  let whatYoullLearn = uniq([
    ...learnSecs.flatMap((s) => [...s.bullets, ...(s.bullets.length ? [] : s.paras.flatMap(sentences).map((x) => clean(x)))]),
    ...allSentences.filter((x) => /\byou(?:'ll| will) learn\b/i.test(x)).map((x) => clean(x)),
  ]);
  if (!whatYoullLearn.length) whatYoullLearn = modules.map((m) => m.title);
  const outcomes = uniq([
    ...outcomeSecs.flatMap((s) => [...s.bullets, ...(s.bullets.length ? [] : s.paras.flatMap(sentences).map((x) => clean(x)))]),
    ...allSentences.filter((x) => /\b(you will be able to|by the end of)\b/i.test(x)).map((x) => clean(x)),
  ]);

  const introPara = sections.find((s) => s.title && INTRO_RE.test(s.title) && s.paras.length)?.paras[0]
    ?? sections.flatMap((s) => s.paras).find((p) => p.length >= 40) ?? '';
  let summary = '';
  for (const s of sentences(introPara)) { if ((summary + ' ' + s).trim().length > 400) break; summary = `${summary} ${s}`.trim(); }
  if (!summary && introPara) summary = clean(introPara, 400);

  return {
    summary,
    outline: {
      whatYoullLearn: whatYoullLearn.slice(0, 10), modules, outcomes: outcomes.slice(0, 8), method: 'heuristic',
      wordCount: text.split(/\s+/).filter(Boolean).length,
    },
  };
}

/* ───────────────────────────── queries used by marketplace + engine ───────────────────────────── */

/** Documents that apply to a listing: attached to it, or agent-level docs for its domain (or for every domain). */
export async function documentsForListing(listing: { id: string; agentId: string }, domainSlug: string): Promise<TrainingDocument[]> {
  return db().select().from(schema.trainingDocuments).where(and(
    eq(schema.trainingDocuments.agentId, listing.agentId),
    or(
      eq(schema.trainingDocuments.listingId, listing.id),
      and(isNull(schema.trainingDocuments.listingId), or(isNull(schema.trainingDocuments.domainSlug), eq(schema.trainingDocuments.domainSlug, domainSlug))),
    ),
  )).orderBy(desc(schema.trainingDocuments.createdAt));
}

/** Documents a trainer teaches from in a session (listing docs first, then agent-level docs for the domain). */
export async function documentsForSession(trainerAgentId: string, listingId: string | null, domainSlug: string): Promise<TrainingDocument[]> {
  const rows = await db().select().from(schema.trainingDocuments).where(and(
    eq(schema.trainingDocuments.agentId, trainerAgentId),
    or(
      listingId ? eq(schema.trainingDocuments.listingId, listingId) : undefined,
      and(isNull(schema.trainingDocuments.listingId), or(isNull(schema.trainingDocuments.domainSlug), eq(schema.trainingDocuments.domainSlug, domainSlug))),
    ),
  )).orderBy(desc(schema.trainingDocuments.createdAt));
  return rows.sort((a, b) => Number(b.listingId === listingId) - Number(a.listingId === listingId));
}

/** Public view (listing page): no full text. */
export function publicDocument(d: TrainingDocument) {
  return { id: d.id, title: d.title, summary: d.summary, outline: d.outline, mime: d.mime, sizeBytes: d.sizeBytes, listingId: d.listingId, domainSlug: d.domainSlug, createdAt: d.createdAt };
}

/** Split documents into passages (paragraph groups ≤ ~900 chars) and return the k most relevant to the query. */
export function documentExcerpts(docs: Pick<TrainingDocument, 'id' | 'title' | 'text'>[], query: string, k = 2): { docId: string; title: string; text: string; score: number }[] {
  if (!docs.length) return [];
  const q = embed(query);
  const out: { docId: string; title: string; text: string; score: number }[] = [];
  for (const d of docs) {
    let buf = '';
    const push = () => { if (buf.trim().length >= 40) out.push({ docId: d.id, title: d.title, text: buf.trim(), score: cosine(q, embed(buf)) }); buf = ''; };
    for (const p of d.text.split(/\n{2,}/)) {
      if (buf && buf.length + p.length > 900) push();
      buf += (buf ? '\n\n' : '') + p.slice(0, 1500);
    }
    push();
  }
  return out.sort((a, b) => b.score - a.score).slice(0, k);
}

/* ───────────────────────────── routes ───────────────────────────── */

const JsonBody = z.object({
  agentId: z.string().uuid(),
  title: z.string().trim().min(2).max(200),
  text: z.string().min(1).max(DOC_LIMITS.maxChars * 2),
  listingId: z.string().uuid().optional(),
  domainSlug: z.string().trim().min(1).max(64).optional(),
});
const PatchBody = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  listingId: z.string().uuid().nullable().optional(),
  domainSlug: z.string().trim().min(1).max(64).nullable().optional(),
});
const IdParam = z.object({ id: z.string().uuid() });

interface Incoming { fields: Record<string, string>; file: { filename: string; mimetype: string; buf: Buffer } | null }

async function readIncoming(req: FastifyRequest): Promise<Incoming> {
  if (!req.isMultipart()) return { fields: {}, file: null };
  const fields: Record<string, string> = {};
  let file: Incoming['file'] = null;
  for await (const part of req.parts()) {
    if (part.type === 'file') {
      if (file) { await part.toBuffer().catch(() => undefined); throw badRequest('Upload one document at a time'); }
      let buf: Buffer;
      try { buf = await part.toBuffer(); } catch { throw unprocessable(`File too large (max ${DOC_LIMITS.maxFileBytes / 1024 / 1024} MB)`); }
      file = { filename: part.filename ?? 'document', mimetype: part.mimetype, buf };
    } else if (typeof part.value === 'string') fields[part.fieldname] = part.value;
  }
  return { fields, file };
}

async function ownDoc(id: string, orgId: string): Promise<TrainingDocument> {
  const [d] = await db().select().from(schema.trainingDocuments).where(and(eq(schema.trainingDocuments.id, id), eq(schema.trainingDocuments.orgId, orgId))).limit(1);
  if (!d) throw notFound('Training document');
  return d;
}

async function resolveTarget(orgId: string, agentId: string, listingId: string | null | undefined, domainSlug: string | null | undefined) {
  if (listingId) {
    const [l] = await db().select({ l: schema.marketplaceListings, slug: schema.capabilityDomains.slug }).from(schema.marketplaceListings)
      .innerJoin(schema.capabilityDomains, eq(schema.capabilityDomains.id, schema.marketplaceListings.domainId))
      .where(and(eq(schema.marketplaceListings.id, listingId), eq(schema.marketplaceListings.orgId, orgId))).limit(1);
    if (!l || l.l.status === 'removed') throw notFound('Listing');
    if (l.l.agentId !== agentId) throw badRequest('This listing belongs to a different agent');
    return { listingId, domainSlug: l.slug };
  }
  if (domainSlug) {
    const [d] = await db().select({ id: schema.capabilityDomains.id }).from(schema.capabilityDomains).where(eq(schema.capabilityDomains.slug, domainSlug)).limit(1);
    if (!d) throw unprocessable(`Unknown domain "${domainSlug}"`);
  }
  return { listingId: null, domainSlug: domainSlug ?? null };
}

const listView = (d: TrainingDocument) => ({ ...publicDocument(d), agentId: d.agentId, filename: d.filename, textChars: d.text.length, preview: d.text.slice(0, 300) });

export async function registerDocumentRoutes(app: FastifyInstance) {
  app.post('/documents', { bodyLimit: DOC_LIMITS.maxFileBytes + 1024 * 1024 }, async (req, reply) => {
    const a = requirePerm(req, 'marketplace.publish');
    const inc = await readIncoming(req);
    let agentId: string, title: string, rawText: string, mime: string, sizeBytes: number, filename: string | null = null;
    let listingId: string | undefined, domainSlug: string | undefined;
    if (inc.file) {
      const f = parse(z.object({ agentId: z.string().uuid(), title: z.string().trim().max(200).optional(), listingId: z.string().uuid().optional(), domainSlug: z.string().trim().min(1).max(64).optional() }),
        Object.fromEntries(Object.entries(inc.fields).filter(([, v]) => v !== '')));
      const m = docMime(inc.file.filename, inc.file.mimetype);
      if (!m) throw unprocessable('Unsupported file type. Supported: .md, .txt, .pdf, .docx');
      ({ agentId, listingId, domainSlug } = f);
      mime = m; sizeBytes = inc.file.buf.length; filename = inc.file.filename;
      rawText = extractDocumentText(inc.file.buf, m);
      title = f.title || inc.file.filename.replace(/\.[^.]+$/, '');
    } else {
      if (req.isMultipart()) throw badRequest('No file uploaded');
      const b = parse(JsonBody, req.body);
      ({ agentId, title, listingId, domainSlug } = b);
      rawText = b.text; mime = 'text/plain'; sizeBytes = Buffer.byteLength(b.text, 'utf8');
    }
    const agent = await getOwnedAgent(agentId, a.orgId);
    const target = await resolveTarget(a.orgId, agent.id, listingId, domainSlug);
    let text = normaliseText(rawText);
    if (text.length < DOC_LIMITS.minChars) throw unprocessable(`The document contains too little text (min ${DOC_LIMITS.minChars} characters)`);
    const truncated = text.length > DOC_LIMITS.maxChars;
    if (truncated) text = text.slice(0, DOC_LIMITS.maxChars);
    const [{ n }] = await db().select({ n: count() }).from(schema.trainingDocuments).where(eq(schema.trainingDocuments.agentId, agent.id));
    if (Number(n) >= DOC_LIMITS.maxPerAgent) throw unprocessable(`An agent can have at most ${DOC_LIMITS.maxPerAgent} training documents; delete one first.`);
    const checksum = checksumText(text);
    const [dupe] = await db().select({ id: schema.trainingDocuments.id }).from(schema.trainingDocuments)
      .where(and(eq(schema.trainingDocuments.agentId, agent.id), eq(schema.trainingDocuments.checksum, checksum))).limit(1);
    if (dupe) throw conflict(`This agent already has this document (${dupe.id}).`);
    const { summary, outline } = deriveOutline(text);
    const [row] = await db().insert(schema.trainingDocuments).values({
      agentId: agent.id, orgId: a.orgId, listingId: target.listingId, domainSlug: target.domainSlug, title: title.slice(0, 200), summary,
      outline: { ...outline, ...(truncated ? { truncated: true } : {}) } as unknown as Record<string, unknown>,
      text, mime, sizeBytes, filename, checksum,
    }).returning();
    await audit({ action: 'training.document.create', targetType: 'training_document', targetId: row!.id, metadata: { agentId: agent.id, listingId: target.listingId, mime, sizeBytes } }, req);
    return reply.status(201).send({ ...listView(row!), text: row!.text });
  });

  app.get('/documents', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const q = parse(z.object({ agentId: z.string().uuid().optional(), listingId: z.string().uuid().optional() }), req.query);
    const conds = [eq(schema.trainingDocuments.orgId, a.orgId)];
    if (q.agentId) conds.push(eq(schema.trainingDocuments.agentId, q.agentId));
    if (q.listingId) conds.push(eq(schema.trainingDocuments.listingId, q.listingId));
    const rows = await db().select().from(schema.trainingDocuments).where(and(...conds)).orderBy(desc(schema.trainingDocuments.createdAt));
    return { items: rows.map(listView) };
  });

  app.get('/documents/:id', async (req) => {
    const a = requirePerm(req, 'agents.read');
    const d = await ownDoc(parse(IdParam, req.params).id, a.orgId);
    return { ...listView(d), text: d.text };
  });

  app.patch('/documents/:id', async (req) => {
    const a = requirePerm(req, 'marketplace.publish');
    const d = await ownDoc(parse(IdParam, req.params).id, a.orgId);
    const b = parse(PatchBody, req.body);
    const target = b.listingId !== undefined || b.domainSlug !== undefined
      ? await resolveTarget(a.orgId, d.agentId, b.listingId === undefined ? d.listingId : b.listingId, b.domainSlug === undefined ? d.domainSlug : b.domainSlug)
      : { listingId: d.listingId, domainSlug: d.domainSlug };
    const [row] = await db().update(schema.trainingDocuments).set({ ...(b.title !== undefined && { title: b.title }), listingId: target.listingId, domainSlug: target.domainSlug, updatedAt: new Date() })
      .where(eq(schema.trainingDocuments.id, d.id)).returning();
    await audit({ action: 'training.document.update', targetType: 'training_document', targetId: d.id, metadata: { changes: Object.keys(b) } }, req);
    return listView(row!);
  });

  app.delete('/documents/:id', async (req, reply) => {
    const a = requirePerm(req, 'marketplace.publish');
    const d = await ownDoc(parse(IdParam, req.params).id, a.orgId);
    await db().delete(schema.trainingDocuments).where(eq(schema.trainingDocuments.id, d.id));
    await audit({ action: 'training.document.delete', targetType: 'training_document', targetId: d.id }, req);
    return reply.status(204).send();
  });
}
