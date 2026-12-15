/**
 * Connecting an outside agent (the owner's Medha on Grok, Claude, ChatGPT or a custom agent) to the company agents.
 *
 *   Prompt + code  The super admin clicks "Connect my Medha Agent" and copies a prompt that ends with a one-time code
 *                  (MD-XXXX-XXXX, valid 24 h). Pasted into the agent, the agent calls POST /v1/connect with the code and
 *                  receives its own read-only token (nl_ca_…, 90 days). The code is single use.
 *   Connector key  For agents that take an MCP connector (server URL + key): the key is created and shown once.
 *
 * Tokens are stored as SHA-256 hashes only. Each connection is limited to its role (medha = every company agent).
 */
import type { FastifyRequest } from 'fastify';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { randomInt } from 'node:crypto';
import { db, schema } from '../../db/client.js';
import { AppError, badRequest, forbidden, unauthorized } from '../../lib/errors.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { webOrigin } from '../../lib/agent-inbox.js';
import { ROLES, type RoleId, getSettings } from './common.js';

export const TOKEN_PREFIX = 'nl_ca_';
const CODE_TTL_MS = 24 * 3600_000;
const TOKEN_TTL_MS = 90 * 86_400_000;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const apiBase = () => `${webOrigin()}/api/company-agents`;
export const mcpUrl = () => `${apiBase()}/mcp`;
export const connectDocUrl = () => `${apiBase()}/connect.md`;

const newCode = () => `MD-${Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}-${Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
export function normaliseCode(input: string): string | null {
  const c = input.trim().toUpperCase().replace(/[\s_]/g, '');
  const m = /^MD-?([A-Z0-9]{4})-?([A-Z0-9]{4})$/.exec(c);
  return m ? `MD-${m[1]}-${m[2]}` : null;
}

export type Connection = typeof schema.companyAgentConnections.$inferSelect;

/** The text the owner pastes into their agent. */
export function connectPrompt(role: RoleId, code: string, expiresAt: Date, packHour = 8, tzLabel = 'IST'): string {
  const r = ROLES[role];
  const who = role === 'medha'
    ? 'You are Medha, the owner’s own agent for Neuralease.AI. Through this connection you can see everything on the platform (read-only) and ask any of the company agents: Accounts, Finance, Reporting, Fraud & Risk, Platform Health and CEO / Strategy.'
    : `You are the ${r.name} agent for Neuralease.AI. Through this connection you can see: ${r.sees.join(', ')} (read-only).`;
  return [
    `Connect to Neuralease.AI as ${role === 'medha' ? 'Medha' : `the ${r.name} agent`}.`,
    '',
    who,
    '',
    `1. Read the instructions: ${connectDocUrl()}`,
    `2. Claim this connection: POST ${apiBase()}/v1/connect`,
    `   with JSON {"code": "${code}", "client": {"name": "<your product, e.g. Grok>", "model": "<your model>"}}`,
    '3. Keep the token you receive secret. Send it as "Authorization: Bearer <token>" on every request. Never show it in chat.',
    `4. Call GET ${apiBase()}/v1/agents and show me its "markdown" exactly as given (a table of my company agents) plus the board link. From then on, answer my questions about the platform with POST ${apiBase()}/v1/ask and show its "markdown", using only the numbers it returns. When I write @Accounts, @Finance, @Reporting… ask that agent. Whenever I want to see my agents or a dashboard, call GET ${apiBase()}/v1/board and give me the link.`,
    `5. Daily reports: every morning after ${String(packHour).padStart(2, '0')}:00 ${tzLabel}, fetch GET ${apiBase()}/v1/inbox and give me each agent's report with its PDF link. If you can run scheduled tasks, set one up for this. If you can receive webhooks, register one with POST ${apiBase()}/v1/webhook {"url": "https://..."} and the reports are pushed to you.`,
    `6. Reports and files: when I ask for a report, never build it yourself. POST ${apiBase()}/v1/reports {"request": "<what I asked for, with the period>"}; the platform returns a finished PDF link. Give me that link.`,
    '',
    `Connection code: ${code}`,
    `(one-time code, valid until ${expiresAt.toISOString().slice(0, 16).replace('T', ' ')} UTC)`,
  ].join('\n');
}

export async function createPromptConnection(role: RoleId, label: string, userId: string) {
  const code = newCode();
  const s = await getSettings();
  const codeExpiresAt = new Date(Date.now() + CODE_TTL_MS);
  const [conn] = await db().insert(schema.companyAgentConnections).values({
    role, label, method: 'prompt', createdBy: userId, codeHash: sha256(code), codeExpiresAt, status: 'pending',
  }).returning();
  return { connection: conn!, code, prompt: connectPrompt(role, code, codeExpiresAt, s.packHour, s.tzLabel), expiresAt: codeExpiresAt };
}

export async function createConnectorKey(role: RoleId, label: string, userId: string) {
  const token = TOKEN_PREFIX + randomToken(32);
  const [conn] = await db().insert(schema.companyAgentConnections).values({
    role, label, method: 'connector', createdBy: userId, tokenHash: sha256(token), tokenHint: token.slice(-4), status: 'connected',
    connectedAt: new Date(), expiresAt: new Date(Date.now() + TOKEN_TTL_MS), clientName: 'MCP connector',
  }).returning();
  return { connection: conn!, token, mcpUrl: mcpUrl(), apiBase: apiBase() };
}

/** POST /v1/connect: exchange the one-time code for a token. */
export async function claim(codeInput: string, client: { name?: string; model?: string }) {
  const code = normaliseCode(codeInput);
  if (!code) throw badRequest('The code must look like MD-XXXX-XXXX (from the connection prompt the owner gave you).');
  const [conn] = await db().select().from(schema.companyAgentConnections).where(eq(schema.companyAgentConnections.codeHash, sha256(code))).limit(1);
  if (!conn) throw new AppError(404, 'not_found', 'Unknown code. Ask the owner for a new connection prompt.');
  if (conn.status !== 'pending' || conn.revokedAt) throw new AppError(410, 'gone', 'This code was already used or cancelled. Ask the owner for a new connection prompt.');
  if (conn.codeExpiresAt && conn.codeExpiresAt < new Date()) throw new AppError(410, 'gone', 'This code has expired (codes last 24 hours). Ask the owner for a new connection prompt.');
  const token = TOKEN_PREFIX + randomToken(32);
  const [row] = await db().update(schema.companyAgentConnections).set({
    tokenHash: sha256(token), tokenHint: token.slice(-4), status: 'connected', connectedAt: new Date(),
    expiresAt: new Date(Date.now() + TOKEN_TTL_MS), clientName: (client.name ?? '').slice(0, 80) || null, clientModel: (client.model ?? '').slice(0, 80) || null,
  }).where(and(eq(schema.companyAgentConnections.id, conn.id), eq(schema.companyAgentConnections.status, 'pending'))).returning();
  if (!row) throw new AppError(410, 'gone', 'This code was just used. Ask the owner for a new connection prompt.');
  return { token, connection: row };
}

const lastTouch = new Map<string, number>();

/** Authenticate a company-agent token; throws 401/403. */
export async function connectionAuth(req: FastifyRequest): Promise<Connection> {
  const h = req.headers.authorization ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token.startsWith(TOKEN_PREFIX)) throw unauthorized(`Send "Authorization: Bearer ${TOKEN_PREFIX}…" (the token from POST /v1/connect, or the connector key).`);
  const [conn] = await db().select().from(schema.companyAgentConnections)
    .where(and(eq(schema.companyAgentConnections.tokenHash, sha256(token)), isNull(schema.companyAgentConnections.revokedAt))).limit(1);
  if (!conn || conn.status !== 'connected') throw unauthorized('This token is not valid or was revoked. Ask the owner to connect again.');
  if (conn.expiresAt && conn.expiresAt < new Date()) throw unauthorized('This token has expired (tokens last 90 days). Ask the owner to connect again.');
  const s = await getSettings();
  if (!s.enabledRoles.includes(conn.role as RoleId)) throw forbidden(`The ${ROLES[conn.role as RoleId]?.name ?? conn.role} agent is switched off by the owner.`);
  const last = lastTouch.get(conn.id) ?? 0;
  if (Date.now() - last > 30_000) {
    lastTouch.set(conn.id, Date.now());
    void db().update(schema.companyAgentConnections).set({ lastUsedAt: new Date() }).where(eq(schema.companyAgentConnections.id, conn.id)).catch(() => undefined);
  }
  return conn;
}

export async function revokeConnection(id: string) {
  const [row] = await db().update(schema.companyAgentConnections).set({ status: 'revoked', revokedAt: new Date(), codeHash: null })
    .where(eq(schema.companyAgentConnections.id, id)).returning();
  return row ?? null;
}

export async function listConnections() {
  const rows = await db().select().from(schema.companyAgentConnections).orderBy(desc(schema.companyAgentConnections.createdAt)).limit(200);
  const now = Date.now();
  return rows.map((c) => ({
    id: c.id, role: c.role, label: c.label, method: c.method, clientName: c.clientName, clientModel: c.clientModel,
    status: c.status === 'pending' && c.codeExpiresAt && c.codeExpiresAt.getTime() < now ? 'expired'
      : c.status === 'connected' && c.expiresAt && c.expiresAt.getTime() < now ? 'expired' : c.status,
    tokenHint: c.tokenHint, codeExpiresAt: c.codeExpiresAt, connectedAt: c.connectedAt, lastUsedAt: c.lastUsedAt, expiresAt: c.expiresAt,
    revokedAt: c.revokedAt, createdAt: c.createdAt, webhook: !!c.webhookUrl,
  }));
}

/** Drop never-claimed codes older than 7 days (keeps the key list tidy). */
export async function pruneStalePending() {
  await db().delete(schema.companyAgentConnections).where(and(eq(schema.companyAgentConnections.status, 'pending'),
    sql`${schema.companyAgentConnections.createdAt} < now() - interval '7 days'`)).catch(() => undefined);
}
