/**
 * Reports for connected agents.
 *   - Custom reports: a connected agent (Grok, Claude…) or the owner asks for a report in plain words, or by naming
 *     sections. The platform runs the tools on live data, stores the answers and renders a finished, branded PDF, so
 *     the agent only relays a link (it spends no tokens building the report).
 *   - Daily agent reports: every company agent's report from the audit-checked daily pack goes to every connected
 *     agent: pushed to its webhook (signed) when it registered one, and always kept in its inbox until fetched.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db, schema } from '../../db/client.js';
import { config } from '../../lib/config.js';
import { assertSafeOutboundUrl } from '../../lib/net-guard.js';
import { routeAll } from './ask.js';
import { ROLES, ROLE_IDS, type RoleId, type ToolId, TOOL_IDS, addDays, getSettings, localDay, roleCan } from './common.js';
import { type Answer, type ToolArgs, runTool } from './data.js';
import { reportLink, pdfLink, type PdfKind } from './links.js';
import type { PackRow } from './pack.js';
import { KIND_META, type ReportKind, agentLine } from './report-pdf.js';

type Conn = typeof schema.companyAgentConnections.$inferSelect;

/* ───────────── custom reports ───────────── */

export interface Section { tool: ToolId; period?: string; compare_to?: string; limit?: number }

export async function createCustomReport(o: { role: RoleId; request: string; title?: string; sections?: Section[]; connectionId?: string | null; userId?: string | null }) {
  const s = await getSettings();
  const today = localDay(new Date(), s.tzOffsetMin);
  let plan: { tool: ToolId; args: ToolArgs }[];
  let skipped: ToolId[] = [];
  if (o.sections?.length) {
    const ok = o.sections.filter((x) => (TOOL_IDS as readonly string[]).includes(x.tool));
    skipped = ok.filter((x) => !roleCan(o.role, x.tool)).map((x) => x.tool);
    plan = ok.filter((x) => roleCan(o.role, x.tool)).slice(0, 10).map((x) => ({ tool: x.tool, args: { period: x.period, compareTo: x.compare_to, limit: x.limit } }));
  } else {
    const r = routeAll(o.role, o.request, today);
    skipped = r.skipped;
    plan = [...r.tools].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((tool) => ({ tool, args: r.args }));
  }
  if (!plan.length) plan = [{ tool: ROLES[o.role].tools[0]!, args: {} }];
  const answers: Answer[] = [];
  for (const p of plan) answers.push(await runTool(p.tool, { ...p.args, limit: p.args.limit ?? 100 }));
  const title = (o.title?.trim() || titleFor(o.request, answers)).slice(0, 90);
  const [row] = await db().insert(schema.companyReports).values({
    role: o.role, title, request: o.request.slice(0, 1000), answers: answers as unknown as Record<string, unknown>, connectionId: o.connectionId ?? null, userId: o.userId ?? null,
  }).returning();
  return { report: row!, answers, skipped };
}

function titleFor(request: string, answers: Answer[]) {
  const full = /^(\s*(please|can you|could you)\s+)*((make|create|build|generate|prepare|give|send|get|show)\s+(me\s+|us\s+)?(a|an|the)?\s*)?(full|complete)\s+report/i.test(request);
  let t = request.trim()
    .replace(/^(please\s+|can you\s+|could you\s+)*(make|create|build|generate|prepare|give|send|get|show)\s+(me\s+|us\s+)?(a|an|the)?\s*/i, '')
    .replace(/^(full\s+|detailed\s+|complete\s+)?(pdf\s+)?(report|summary|statement|file|pdf|document)\s+(on|about|of|for|covering|with)\s+/i, '')
    .replace(/[?.!]+$/, '');
  if (t.length > 70) t = `${t.slice(0, 70).replace(/\s+\S*$/, '')}…`;
  if (t.length >= 6) return full ? `Full report: ${t}` : t.charAt(0).toUpperCase() + t.slice(1);
  return answers.length === 1 ? answers[0]!.title : 'Platform report';
}

/** Sections read best in this order. */
const ORDER: ToolId[] = ['platform_summary', 'revenue_report', 'payments_list', 'invoices_list', 'missing_invoices', 'refunds_report', 'users_agents', 'course_stats', 'fraud_signals', 'platform_health', 'watchlist', 'daily_packs', 'audit_trail'];

export function customReportView(r: typeof schema.companyReports.$inferSelect) {
  const answers = r.answers as unknown as Answer[];
  return {
    id: r.id, title: r.title, request: r.request, agent: { id: r.role, name: ROLES[r.role as RoleId]?.name ?? r.role }, createdAt: r.createdAt,
    sections: answers.map((a) => ({ title: a.title, period: a.period ?? null, summary: a.headline ?? a.text })),
    pdf: reportLink(r.id),
  };
}

/* ───────────── daily agent reports ───────────── */

/** Which daily-pack reports each company agent writes. Medha receives every agent's report. */
export const AGENT_REPORTS: Record<Exclude<RoleId, 'medha'>, ReportKind[]> = {
  accounts: ['invoices'], finance: ['revenue'], reporting: ['summary', 'reports', 'statistics'], fraud: ['risk'], health: ['health'], ceo: ['brief'],
};

export function reportsFor(role: RoleId, pack: PackRow, enabled: RoleId[]) {
  const roles = (role === 'medha' ? ROLE_IDS.filter((r) => r !== 'medha') : [role]).filter((r) => enabled.includes(r)) as Exclude<RoleId, 'medha'>[];
  return roles.map((r) => ({
    agent: { id: r, name: ROLES[r].name },
    reports: AGENT_REPORTS[r].map((k) => ({ kind: k, title: KIND_META[k].title, headline: agentLine(pack.snapshot, k), pdf: pdfLink(pack.day, k as PdfKind) })),
  }));
}

export function dailyMessage(role: RoleId, pack: PackRow, enabled: RoleId[]) {
  const sn = pack.snapshot;
  const groups = reportsFor(role, pack, enabled);
  const markdown = [
    `**Daily reports · ${sn.label}** (checked against the database at ${sn.builtAtLocal} ${sn.tzLabel})`, '', sn.headline, '',
    ...groups.flatMap((g) => g.reports.map((r) => `- **${g.agent.name} · ${r.title}**: ${r.headline} [PDF](${r.pdf})`)),
    '', ...(sn.watch.length ? ['**Needs attention**', ...sn.watch.slice(0, 5).map((w) => `- ${w.level.toUpperCase()}: ${w.title}. ${w.detail}`)] : ['Nothing needs attention.']),
    '', '_PDF links work for 14 days. Read-only data from Neuralease.AI._',
  ].join('\n');
  return { day: pack.day, label: sn.label, status: pack.status, headline: sn.headline, agents: groups, attention: sn.watch, markdown };
}

const sign = (secret: string, body: string) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

async function push(conn: Conn, pack: PackRow, enabled: RoleId[]): Promise<{ ok: boolean; error?: string }> {
  if (!conn.webhookUrl || !conn.webhookSecret) return { ok: false, error: 'no webhook' };
  try {
    await assertSafeOutboundUrl(conn.webhookUrl);
    const body = JSON.stringify({ event: 'daily_reports', sentAt: new Date().toISOString(), connection: { id: conn.id, agent: conn.role }, ...dailyMessage(conn.role as RoleId, pack, enabled) });
    const res = await fetch(conn.webhookUrl, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json', 'user-agent': 'Neuralease-CompanyAgents/1', 'x-neuralease-event': 'daily_reports', 'x-neuralease-signature': sign(conn.webhookSecret, body) },
      body,
    });
    return res.ok ? { ok: true } : { ok: false, error: `HTTP ${res.status}` };
  } catch (e) { return { ok: false, error: (e as Error).message.slice(0, 200) }; }
}

const live = (now = new Date()) => and(eq(schema.companyAgentConnections.status, 'connected'), isNull(schema.companyAgentConnections.revokedAt),
  sql`(${schema.companyAgentConnections.expiresAt} is null or ${schema.companyAgentConnections.expiresAt} > ${now.toISOString()}::timestamptz)`);

/** After an approved pack: queue it for every connected agent and push to those with a webhook. */
export async function deliverToAgents(pack: PackRow) {
  if (pack.status !== 'approved') return { queued: 0, pushed: 0 };
  const s = await getSettings();
  const conns = (await db().select().from(schema.companyAgentConnections).where(live())).filter((c) => s.enabledRoles.includes(c.role as RoleId));
  let pushed = 0;
  for (const c of conns) {
    const [d] = await db().insert(schema.companyAgentDeliveries).values({ connectionId: c.id, day: pack.day })
      .onConflictDoUpdate({ target: [schema.companyAgentDeliveries.connectionId, schema.companyAgentDeliveries.day], set: { status: 'waiting', attempts: 0, lastError: null, pushedAt: null, fetchedAt: null } })
      .returning();
    if (!c.webhookUrl) continue;
    const r = await push(c, pack, s.enabledRoles);
    await db().update(schema.companyAgentDeliveries).set(r.ok ? { status: 'pushed', pushedAt: new Date(), attempts: 1 } : { status: 'failed', lastError: r.error ?? null, attempts: 1 })
      .where(eq(schema.companyAgentDeliveries.id, d!.id));
    if (r.ok) pushed++;
  }
  return { queued: conns.length, pushed };
}

/** Retry failed webhook pushes (up to 5 attempts, packs from the last 3 days). */
export async function retryPushes() {
  const s = await getSettings();
  const since = addDays(localDay(new Date(), s.tzOffsetMin), -3);
  const rows = await db().select({ d: schema.companyAgentDeliveries, c: schema.companyAgentConnections }).from(schema.companyAgentDeliveries)
    .innerJoin(schema.companyAgentConnections, eq(schema.companyAgentConnections.id, schema.companyAgentDeliveries.connectionId))
    .where(and(eq(schema.companyAgentDeliveries.status, 'failed'), lt(schema.companyAgentDeliveries.attempts, 5), gte(schema.companyAgentDeliveries.day, since), live()));
  for (const { d, c } of rows) {
    const [pack] = await db().select().from(schema.dailyPacks).where(eq(schema.dailyPacks.day, d.day)).limit(1);
    if (!pack || pack.status !== 'approved') continue;
    const r = await push(c, pack as unknown as PackRow, s.enabledRoles);
    await db().update(schema.companyAgentDeliveries).set(r.ok ? { status: 'pushed', pushedAt: new Date(), attempts: d.attempts + 1, lastError: null } : { attempts: d.attempts + 1, lastError: r.error ?? null })
      .where(eq(schema.companyAgentDeliveries.id, d.id));
  }
}

/**
 * The connected agent's inbox: daily reports not fetched yet (last 7 days; at least the latest approved pack, even if
 * it was built before the agent connected). Fetching marks them fetched; `all` returns fetched ones again too.
 */
export async function inbox(conn: Conn, all = false) {
  const s = await getSettings();
  const since = addDays(localDay(new Date(), s.tzOffsetMin), -7);
  const packs = (await db().select().from(schema.dailyPacks).where(and(eq(schema.dailyPacks.status, 'approved'), gte(schema.dailyPacks.day, since))).orderBy(desc(schema.dailyPacks.day))) as unknown as PackRow[];
  if (!packs.length) return { reports: [], note: 'No daily reports yet. The first pack is built after the daily send time.' };
  // make sure the newest pack is in this agent's deliveries (it may have connected after the pack was sent)
  await db().insert(schema.companyAgentDeliveries).values({ connectionId: conn.id, day: packs[0]!.day }).onConflictDoNothing();
  const dels = await db().select().from(schema.companyAgentDeliveries).where(and(eq(schema.companyAgentDeliveries.connectionId, conn.id), inArray(schema.companyAgentDeliveries.day, packs.map((p) => p.day))));
  const open = new Set(dels.filter((d) => all || d.status !== 'fetched').map((d) => d.day));
  const out = packs.filter((p) => open.has(p.day)).map((p) => dailyMessage(conn.role as RoleId, p, s.enabledRoles));
  if (out.length) {
    await db().update(schema.companyAgentDeliveries).set({ status: 'fetched', fetchedAt: new Date() })
      .where(and(eq(schema.companyAgentDeliveries.connectionId, conn.id), inArray(schema.companyAgentDeliveries.day, out.map((o) => o.day))));
  }
  return { reports: out, note: out.length ? `${out.length} daily report pack(s).` : 'Nothing new since your last fetch. Use ?all=1 to see the last 7 days again.' };
}

/** Register (or clear) the agent's webhook. Returns the signing secret once. */
export async function setWebhook(conn: Conn, url: string | null) {
  if (!url) { await db().update(schema.companyAgentConnections).set({ webhookUrl: null, webhookSecret: null }).where(eq(schema.companyAgentConnections.id, conn.id)); return { webhook: null }; }
  const u = new URL(url);
  if (config.NODE_ENV === 'production' && u.protocol !== 'https:') throw new Error('The webhook must use https.');
  await assertSafeOutboundUrl(url);
  const secret = `whsec_${randomBytes(24).toString('base64url')}`;
  await db().update(schema.companyAgentConnections).set({ webhookUrl: url, webhookSecret: secret }).where(eq(schema.companyAgentConnections.id, conn.id));
  return { webhook: url, secret, signature: 'Header x-neuralease-signature = "sha256=" + hex HMAC-SHA256(secret, raw body).' };
}

/** Delivery status per connection for the admin page. */
export async function deliveryStatus() {
  const rows = await db().select().from(schema.companyAgentDeliveries).orderBy(desc(schema.companyAgentDeliveries.createdAt)).limit(300);
  return rows.map((d) => ({ connectionId: d.connectionId, day: d.day, status: d.status, attempts: d.attempts, lastError: d.lastError, pushedAt: d.pushedAt, fetchedAt: d.fetchedAt }));
}

