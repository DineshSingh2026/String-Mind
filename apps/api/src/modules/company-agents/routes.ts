/**
 * Company agents (mounted at /company-agents).
 *
 * Super admin (session only, never API keys):
 *   GET  /admin/overview                      agents, connections, alerts, packs, recent questions, settings
 *   POST /admin/connections                   { role, label, method: prompt|connector, password } → prompt + code, or key + MCP URL
 *   POST /admin/connections/:id/revoke
 *   POST /admin/ask                           { role, question } → answer from live data
 *   PUT  /admin/settings
 *   POST /admin/packs/build                   { day?, deliver? } (default: yesterday, deliver)
 *   GET  /admin/packs/:day/:kind.pdf
 *   POST /admin/invoices/issue
 *   GET  /admin/audit
 * Connected agents (Authorization: Bearer nl_ca_…):
 *   POST /v1/connect (no auth: the one-time code) · GET /v1/me · GET /v1/agents · POST /v1/ask · GET /v1/tools
 *   POST /v1/tools/:tool · GET /v1/packs · GET /v1/packs/:day · GET /v1/alerts
 *   GET /v1/inbox (daily agent reports not fetched yet) · POST /v1/webhook { url } (push daily reports)
 *   POST /v1/reports { request, title?, sections? } → finished custom PDF · GET /v1/reports · GET /v1/reports/:id
 *   POST /mcp (MCP Streamable HTTP)
 * Public: GET /connect.md · GET /files/:day/:kind.pdf · GET /files/custom/:id.pdf (signed links)
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, rowsOf, schema } from '../../db/client.js';
import { audit } from '../../lib/audit.js';
import { requireAdmin } from '../../lib/auth.js';
import { config } from '../../lib/config.js';
import { AppError, badRequest, forbidden, notFound } from '../../lib/errors.js';
import { verifyPassword } from '../auth/service.js';
import { PERIOD_HELP, ROLES, ROLE_IDS, type RoleId, SettingsSchema, TOOL_IDS, type ToolId, addDays, getSettings, localDay, prettyDay, saveSettings } from './common.js';
import { runTool, watchlist } from './data.js';
import { ask } from './ask.js';
import { apiBase, claim, connectionAuth, createConnectorKey, createPromptConnection, listConnections, mcpUrl, pruneStalePending, revokeConnection } from './connect.js';
import { agentsMarkdown, agentsPayload, answerMarkdown, askMarkdown, connectionTools, mcpHandler, reachableAgents } from './mcp.js';
import { type PackRow, buildPack, packView, renderPackPdf, startScheduler } from './pack.js';
import { issueInvoices } from './invoices.js';
import { PDF_KINDS, type PdfKind, boardLink, verifyPdfLink } from './links.js';
import { createCustomReport, customReportView, deliveryStatus, inbox, setWebhook } from './reports.js';
import { renderCustomReport } from './report-pdf.js';

const RoleEnum = z.enum(ROLE_IDS);
const DayRe = /^\d{4}-\d{2}-\d{2}$/;

/** Super admin only: the company's owner. */
function requireOwner(req: FastifyRequest) {
  const a = requireAdmin(req);
  if (a.user.platformRole !== 'super_admin') throw forbidden('Company Agents is only for the super admin (the owner).');
  return a;
}

async function packRow(day: string): Promise<PackRow | null> {
  const [row] = await db().select().from(schema.dailyPacks).where(eq(schema.dailyPacks.day, day)).limit(1);
  return (row as unknown as PackRow) ?? null;
}

function sendPdf(reply: import('fastify').FastifyReply, pack: PackRow, kind: PdfKind, inline = true) {
  const pdf = renderPackPdf(pack.snapshot, kind, pack.checks);
  return reply.header('content-type', 'application/pdf')
    .header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename="neuralease-${kind}-${pack.day}.pdf"`)
    .header('cache-control', 'private, max-age=300').send(pdf);
}

const SectionSchema = z.object({ tool: z.enum(TOOL_IDS), period: z.string().max(40).optional(), compare_to: z.string().max(40).optional(), limit: z.number().int().min(1).max(500).optional() });
const ReportSchema = z.object({ request: z.string().trim().min(3).max(1000), title: z.string().trim().max(90).optional(), agent: RoleEnum.optional(), sections: z.array(SectionSchema).max(10).optional() });

async function sendCustomPdf(reply: import('fastify').FastifyReply, id: string, inline = true) {
  const [r] = await db().select().from(schema.companyReports).where(eq(schema.companyReports.id, id)).limit(1);
  if (!r) throw notFound('Report');
  const s = await getSettings();
  let requestedBy = 'the owner';
  if (r.connectionId) {
    const [c] = await db().select({ label: schema.companyAgentConnections.label, client: schema.companyAgentConnections.clientName }).from(schema.companyAgentConnections).where(eq(schema.companyAgentConnections.id, r.connectionId)).limit(1);
    if (c) requestedBy = c.client && !c.label.toLowerCase().includes(c.client.toLowerCase()) ? `${c.label} (${c.client})` : c.label;
  }
  const pdf = renderCustomReport({ title: r.title, request: r.request, requestedBy, role: r.role as RoleId, createdAt: r.createdAt.toISOString(), tzOffsetMin: s.tzOffsetMin, tzLabel: s.tzLabel, answers: r.answers as never });
  const name = r.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'report';
  return reply.header('content-type', 'application/pdf').header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename="neuralease-${name}.pdf"`)
    .header('cache-control', 'private, max-age=300').send(pdf);
}

export default async function routes(app: FastifyInstance) {
  /* ───────────── public ───────────── */

  app.get('/files/custom/:file', { config: { public: true } }, async (req, reply) => {
    const id = (req.params as { file: string }).file.replace(/\.pdf$/, '');
    const { exp, sig } = req.query as { exp?: string; sig?: string };
    if (!z.string().uuid().safeParse(id).success || !verifyPdfLink('custom', id, Number(exp), String(sig ?? ''))) throw new AppError(403, 'forbidden', 'This link is not valid or has expired. Ask for the report again.');
    return sendCustomPdf(reply, id);
  });

  app.get('/connect.md', { config: { public: true } }, async (_req, reply) => reply.header('content-type', 'text/markdown; charset=utf-8').send(connectDoc()));

  app.get('/files/:day/:file', { config: { public: true } }, async (req, reply) => {
    const { day, file } = req.params as { day: string; file: string };
    const { exp, sig } = req.query as { exp?: string; sig?: string };
    const kind = file.replace(/\.pdf$/, '') as PdfKind;
    if (!DayRe.test(day) || !PDF_KINDS.includes(kind) || !verifyPdfLink(day, kind, Number(exp), String(sig ?? ''))) throw new AppError(403, 'forbidden', 'This link is not valid or has expired. Ask for a fresh link.');
    const pack = await packRow(day);
    if (!pack) throw notFound('Daily pack');
    return sendPdf(reply, pack, kind);
  });

  /* ───────────── private board (signed link from the connected agent) ───────────── */

  async function boardConn(q: { c?: string; exp?: string; sig?: string }) {
    const id = String(q.c ?? '');
    if (!z.string().uuid().safeParse(id).success || !verifyPdfLink('board', id, Number(q.exp), String(q.sig ?? ''))) throw new AppError(403, 'forbidden', 'This board link is not valid or has expired. Ask your agent for a fresh link.');
    const [c] = await db().select().from(schema.companyAgentConnections).where(eq(schema.companyAgentConnections.id, id)).limit(1);
    if (!c || c.status !== 'connected' || c.revokedAt || (c.expiresAt && c.expiresAt < new Date())) throw new AppError(403, 'forbidden', 'This agent was disconnected. Connect it again from Admin → Company Agents.');
    return c;
  }

  app.get('/board', { config: { public: true } }, async (req) => {
    const c = await boardConn(req.query as Record<string, string>);
    const role = c.role as RoleId;
    const s = await getSettings();
    const agents = (await reachableAgents(role)).map((r) => ({ id: r, name: ROLES[r].name, role: ROLES[r].role, sees: ROLES[r].sees, color: ROLES[r].color, suggestions: ROLES[r].suggestions, status: 'connected' }));
    const [pack] = await db().select().from(schema.dailyPacks).where(eq(schema.dailyPacks.status, 'approved')).orderBy(desc(schema.dailyPacks.day)).limit(1);
    const canSee = (t: ToolId) => connectionTools(role).includes(t);
    const w = canSee('watchlist') ? await watchlist(s) : null;
    const questions = await db().select().from(schema.companyAgentQuestions).where(eq(schema.companyAgentQuestions.connectionId, c.id)).orderBy(desc(schema.companyAgentQuestions.createdAt)).limit(8);
    return {
      connection: { label: c.label, client: c.clientName, model: c.clientModel, role, name: ROLES[role].name, connectedAt: c.connectedAt, expiresAt: c.expiresAt },
      agents, pack: pack && canSee('daily_packs') ? packView(pack as unknown as PackRow) : null,
      alerts: w?.items ?? null, alertsText: w?.text ?? null, packTime: `${String(s.packHour).padStart(2, '0')}:00 ${s.tzLabel}`,
      recent: questions.map((q) => ({ role: q.role, question: q.question, summary: q.summary, at: q.createdAt })),
    };
  });

  app.post('/board/ask', { config: { public: true, rateLimit: { max: config.isTest ? 1000 : 30, timeWindow: '1 minute' } } }, async (req) => {
    const c = await boardConn(req.query as Record<string, string>);
    const body = z.object({ agent: RoleEnum, question: z.string().trim().min(1).max(1000) }).parse(req.body);
    const allowed = await reachableAgents(c.role as RoleId);
    if (!allowed.includes(body.agent)) throw forbidden(`This board can ask: ${allowed.join(', ')}.`);
    const r = await ask(body.agent, body.question, { channel: 'api', connectionId: c.id });
    return { ...r, markdown: askMarkdown(r) };
  });

  /* ───────────── connected agents ───────────── */

  app.post('/v1/connect', { config: { public: true, rateLimit: { max: config.isTest ? 1000 : 10, timeWindow: '1 minute', keyGenerator: (r: FastifyRequest) => `ca-connect:${r.ip}` } } }, async (req) => {
    const body = z.object({ code: z.string().max(40), client: z.object({ name: z.string().max(80).optional(), model: z.string().max(80).optional() }).default({}) }).parse(req.body);
    const { token, connection } = await claim(body.code, body.client);
    await audit({ action: 'company_agents.connected', targetType: 'company_agent_connection', targetId: connection.id, actorType: 'agent', metadata: { role: connection.role, client: connection.clientName } }, req);
    const role = connection.role as RoleId;
    return {
      token, tokenType: 'Bearer', expiresAt: connection.expiresAt, connectedAs: { id: role, name: ROLES[role].name },
      note: 'Store the token secretly; it is shown only once. Read-only access.',
      endpoints: { me: `${apiBase()}/v1/me`, agents: `${apiBase()}/v1/agents`, ask: `${apiBase()}/v1/ask`, reports: `${apiBase()}/v1/reports`, inbox: `${apiBase()}/v1/inbox`, webhook: `${apiBase()}/v1/webhook`, tools: `${apiBase()}/v1/tools`, packs: `${apiBase()}/v1/packs`, alerts: `${apiBase()}/v1/alerts`, mcp: mcpUrl() },
      daily: `Every day after ${String((await getSettings()).packHour).padStart(2, '0')}:00 ${(await getSettings()).tzLabel}, each company agent's report is waiting at GET ${apiBase()}/v1/inbox (or POST ${apiBase()}/v1/webhook to get it pushed).`,
      customReports: `Need a report? POST ${apiBase()}/v1/reports {"request": "..."}: the platform builds the finished PDF and returns a link. Do not build reports yourself.`,
      agents: await agentsPayload(role),
      board: boardLink(connection.id),
      markdown: agentsMarkdown(await agentsPayload(role), boardLink(connection.id).url),
      show: 'Show the owner `markdown` (a table of the company agents) and the board link.',
    };
  });

  app.get('/v1/me', async (req) => {
    const c = await connectionAuth(req);
    return { connection: { id: c.id, label: c.label, role: c.role, name: ROLES[c.role as RoleId].name, client: c.clientName, model: c.clientModel, connectedAt: c.connectedAt, expiresAt: c.expiresAt }, readOnly: true };
  });

  app.get('/v1/agents', async (req) => {
    const c = await connectionAuth(req);
    const agents = await agentsPayload(c.role as RoleId), board = boardLink(c.id);
    return { connectedAs: c.role, agents, board, markdown: agentsMarkdown(agents, board.url) };
  });

  app.post('/v1/ask', async (req) => {
    const c = await connectionAuth(req);
    const body = z.object({ agent: RoleEnum.optional(), question: z.string().min(1).max(1000) }).parse(req.body);
    const agent = body.agent ?? (c.role as RoleId);
    const allowed = await reachableAgents(c.role as RoleId);
    if (!allowed.includes(agent)) throw forbidden(`This connection can ask: ${allowed.join(', ')}.`);
    const r = await ask(agent, body.question, { channel: 'api', connectionId: c.id });
    return { ...r, markdown: askMarkdown(r) };
  });

  app.get('/v1/tools', async (req) => {
    const c = await connectionAuth(req);
    return { tools: connectionTools(c.role as RoleId), periods: PERIOD_HELP, call: `POST ${apiBase()}/v1/tools/{tool} with {"period": "...", "compare_to": "...", "day": "...", "limit": n}` };
  });

  app.post('/v1/tools/:tool', async (req) => {
    const c = await connectionAuth(req);
    const tool = (req.params as { tool: string }).tool as ToolId;
    if (!(TOOL_IDS as readonly string[]).includes(tool) || !connectionTools(c.role as RoleId).includes(tool)) throw forbidden(`Tool not available to this connection. Available: ${connectionTools(c.role as RoleId).join(', ')}`);
    const a = z.object({ period: z.string().max(40).optional(), compare_to: z.string().max(40).optional(), day: z.string().regex(DayRe).optional(), limit: z.number().int().min(1).max(500).optional() }).parse(req.body ?? {});
    const answer = await runTool(tool, { period: a.period, compareTo: a.compare_to, day: a.day, limit: a.limit });
    await import('./ask.js').then((m) => m.logQuestion(c.role as RoleId, `[tool] ${tool} ${JSON.stringify(a).slice(0, 200)}`, tool, true, answer.text, { channel: 'api', connectionId: c.id }));
    return { answer, markdown: answerMarkdown(answer) };
  });

  app.get('/v1/packs', async (req) => {
    const c = await connectionAuth(req);
    if (!connectionTools(c.role as RoleId).includes('daily_packs')) throw forbidden('Daily packs are for Medha, Reporting and CEO / Strategy.');
    const rows = await db().select().from(schema.dailyPacks).orderBy(desc(schema.dailyPacks.day)).limit(14);
    return { packs: rows.map((r) => packView(r as unknown as PackRow)) };
  });

  app.get('/v1/packs/:day', async (req) => {
    const c = await connectionAuth(req);
    if (!connectionTools(c.role as RoleId).includes('daily_packs')) throw forbidden('Daily packs are for Medha, Reporting and CEO / Strategy.');
    const day = (req.params as { day: string }).day;
    if (!DayRe.test(day)) throw badRequest('day must be YYYY-MM-DD');
    const p = await packRow(day);
    if (!p) throw notFound('Daily pack for that day');
    return { pack: packView(p) };
  });

  app.get('/v1/alerts', async (req) => {
    const c = await connectionAuth(req);
    if (!connectionTools(c.role as RoleId).includes('watchlist')) throw forbidden('Alerts are for Medha and CEO / Strategy.');
    const w = await watchlist();
    return { alerts: w.items ?? [], summary: w.text };
  });

  app.get('/v1/board', async (req) => {
    const c = await connectionAuth(req);
    const b = boardLink(c.id);
    return { ...b, markdown: `[Open your company agents board](${b.url}) · private link, valid 24 hours` };
  });

  app.get('/v1/inbox', async (req) => {
    const c = await connectionAuth(req);
    const all = (req.query as { all?: string }).all === '1';
    return inbox(c, all);
  });

  app.post('/v1/webhook', async (req) => {
    const c = await connectionAuth(req);
    const body = z.object({ url: z.string().url().max(500).nullable() }).parse(req.body ?? {});
    try {
      const r = await setWebhook(c, body.url);
      await audit({ action: 'company_agents.webhook_set', targetType: 'company_agent_connection', targetId: c.id, actorType: 'agent', metadata: { url: body.url } }, req);
      return { ...r, note: r.webhook ? 'Daily reports will be POSTed here after each pack. They stay in GET /v1/inbox too.' : 'Webhook removed. Use GET /v1/inbox.' };
    } catch (e) { throw badRequest(`Webhook rejected: ${(e as Error).message}`); }
  });

  app.post('/v1/reports', { config: { rateLimit: { max: config.isTest ? 1000 : 20, timeWindow: '1 minute', keyGenerator: (r: FastifyRequest) => `ca-report:${r.headers.authorization ?? r.ip}` } } }, async (req) => {
    const c = await connectionAuth(req);
    const body = ReportSchema.parse(req.body);
    const agent = body.agent ?? (c.role as RoleId);
    const allowed = await reachableAgents(c.role as RoleId);
    if (!allowed.includes(agent)) throw forbidden(`This connection can use: ${allowed.join(', ')}.`);
    const r = await createCustomReport({ role: agent, request: body.request, title: body.title, sections: body.sections, connectionId: c.id });
    await import('./ask.js').then((m) => m.logQuestion(agent, `[report] ${body.request}`, 'custom_report', true, `${r.report.title} · ${r.answers.length} section(s)`, { channel: 'api', connectionId: c.id }));
    const v = customReportView(r.report);
    return { report: v, skipped: r.skipped, markdown: `**${v.title}** · ${v.sections.length} section(s) · [Download PDF](${v.pdf})\n\n${v.sections.map((x) => `- **${x.title}**: ${x.summary}`).join('\n')}${r.skipped.length ? `\n\n_Not included (outside ${ROLES[agent].name}'s access): ${r.skipped.join(', ')}_` : ''}` };
  });

  app.get('/v1/reports', async (req) => {
    const c = await connectionAuth(req);
    const rows = await db().select().from(schema.companyReports).where(eq(schema.companyReports.connectionId, c.id)).orderBy(desc(schema.companyReports.createdAt)).limit(30);
    return { reports: rows.map(customReportView) };
  });

  app.get('/v1/reports/:id', async (req) => {
    const c = await connectionAuth(req);
    const id = z.string().uuid().parse((req.params as { id: string }).id);
    const [r] = await db().select().from(schema.companyReports).where(eq(schema.companyReports.id, id)).limit(1);
    if (!r || r.connectionId !== c.id) throw notFound('Report');
    return { report: customReportView(r) };
  });

  app.post('/mcp', mcpHandler);
  app.get('/mcp', async (_req, reply) => reply.status(405).header('allow', 'POST').send({ error: { code: 'method_not_allowed', message: 'This MCP server answers POST requests (JSON responses, no SSE stream).' } }));

  /* ───────────── super admin ───────────── */

  app.register(async (adm) => {
    adm.addHook('preHandler', async (req) => { requireOwner(req); });

    adm.get('/overview', async () => {
      const s = await getSettings();
      const [connections, packs, questions, watch] = await Promise.all([
        listConnections(),
        db().select().from(schema.dailyPacks).orderBy(desc(schema.dailyPacks.day)).limit(30),
        db().select().from(schema.companyAgentQuestions).orderBy(desc(schema.companyAgentQuestions.createdAt)).limit(30),
        watchlist(s),
      ]);
      const today = localDay(new Date(), s.tzOffsetMin);
      return {
        settings: s, today, yesterday: addDays(today, -1), yesterdayLabel: prettyDay(addDays(today, -1)),
        roles: ROLE_IDS.map((r) => ({ ...ROLES[r], enabled: s.enabledRoles.includes(r), connected: connections.filter((c) => c.role === r && c.status === 'connected').length })),
        connections, alerts: watch.items ?? [], alertsText: watch.text,
        packs: packs.map((p) => packView(p as unknown as PackRow)),
        questions: questions.map((q) => ({ id: q.id, role: q.role, channel: q.channel, question: q.question, tool: q.tool, ok: q.ok, summary: q.summary, createdAt: q.createdAt })),
        endpoints: { api: apiBase(), mcp: mcpUrl(), doc: `${apiBase()}/connect.md` },
        deliveries: await deliveryStatus(),
        reports: (await db().select().from(schema.companyReports).orderBy(desc(schema.companyReports.createdAt)).limit(20)).map(customReportView),
        email: { real: !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM), note: process.env.RESEND_API_KEY && process.env.MAIL_FROM ? 'Emails are sent with the five PDFs attached.' : 'No mail service is configured (RESEND_API_KEY + MAIL_FROM), so pack emails are kept in the email outbox and shown here and in notifications.' },
      };
    });

    adm.post('/connections', async (req) => {
      const a = requireOwner(req);
      const body = z.object({ role: RoleEnum.default('medha'), label: z.string().trim().min(1).max(80).default('Medha'), method: z.enum(['prompt', 'connector']).default('prompt'), password: z.string().min(1).max(200) }).parse(req.body);
      const [u] = await db().select({ hash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, a.user.id)).limit(1);
      if (!(await verifyPassword(body.password, u?.hash))) throw new AppError(403, 'wrong_password', 'That password is not right. Enter the password you sign in with.');
      const s = await getSettings();
      if (!s.enabledRoles.includes(body.role)) throw badRequest(`Switch the ${ROLES[body.role].name} agent on first.`);
      await pruneStalePending();
      if (body.method === 'prompt') {
        const r = await createPromptConnection(body.role, body.label, a.user.id);
        await audit({ action: 'company_agents.prompt_created', targetType: 'company_agent_connection', targetId: r.connection.id, actorType: 'admin', metadata: { role: body.role, label: body.label } }, req);
        return { id: r.connection.id, method: 'prompt', code: r.code, prompt: r.prompt, expiresAt: r.expiresAt };
      }
      const r = await createConnectorKey(body.role, body.label, a.user.id);
      await audit({ action: 'company_agents.key_created', targetType: 'company_agent_connection', targetId: r.connection.id, actorType: 'admin', metadata: { role: body.role, label: body.label } }, req);
      return { id: r.connection.id, method: 'connector', key: r.token, mcpUrl: r.mcpUrl, apiBase: r.apiBase, expiresAt: r.connection.expiresAt };
    });

    adm.post('/connections/:id/revoke', async (req) => {
      const id = z.string().uuid().parse((req.params as { id: string }).id);
      const row = await revokeConnection(id);
      if (!row) throw notFound('Connection');
      await audit({ action: 'company_agents.revoked', targetType: 'company_agent_connection', targetId: id, actorType: 'admin', metadata: { role: row.role, label: row.label } }, req);
      return { ok: true };
    });

    adm.post('/ask', async (req) => {
      const a = requireOwner(req);
      const body = z.object({ role: RoleEnum, question: z.string().trim().min(1).max(1000) }).parse(req.body);
      const s = await getSettings();
      if (!s.enabledRoles.includes(body.role)) throw badRequest(`The ${ROLES[body.role].name} agent is switched off.`);
      return ask(body.role, body.question, { channel: 'admin', userId: a.user.id });
    });

    adm.put('/settings', async (req) => {
      const a = requireOwner(req);
      const next = SettingsSchema.parse(req.body);
      if (!next.enabledRoles.includes('medha')) next.enabledRoles.unshift('medha');
      await saveSettings(next, a.user.id);
      await audit({ action: 'company_agents.settings_changed', targetType: 'settings', targetId: 'company_agents', actorType: 'admin', metadata: { enabledRoles: next.enabledRoles, packHour: next.packHour, packEnabled: next.packEnabled } }, req);
      return { settings: await getSettings() };
    });

    adm.post('/packs/build', async (req) => {
      const body = z.object({ day: z.string().regex(DayRe).optional(), deliver: z.boolean().default(true) }).parse(req.body ?? {});
      const s = await getSettings();
      const today = localDay(new Date(), s.tzOffsetMin);
      const day = body.day ?? addDays(today, -1);
      if (day >= today) throw badRequest('A pack can only be built for a day that has ended (yesterday or earlier).');
      const pack = await buildPack(day, { deliver: body.deliver });
      await audit({ action: 'company_agents.pack_built', targetType: 'daily_pack', targetId: day, actorType: 'admin', metadata: { status: pack.status, delivered: !!pack.deliveredAt } }, req);
      return { pack: packView(pack) };
    });

    adm.get('/packs/:day/:file', async (req, reply) => {
      const { day, file } = req.params as { day: string; file: string };
      const kind = file.replace(/\.pdf$/, '') as PdfKind;
      if (!DayRe.test(day) || !PDF_KINDS.includes(kind)) throw notFound('PDF');
      const pack = await packRow(day);
      if (!pack) throw notFound('Daily pack');
      return sendPdf(reply, pack, kind, (req.query as { download?: string }).download !== '1');
    });

    adm.post('/reports', async (req) => {
      const a = requireOwner(req);
      const body = ReportSchema.extend({ agent: RoleEnum.default('medha') }).parse(req.body);
      const s = await getSettings();
      if (!s.enabledRoles.includes(body.agent)) throw badRequest(`The ${ROLES[body.agent].name} agent is switched off.`);
      const r = await createCustomReport({ role: body.agent, request: body.request, title: body.title, sections: body.sections, userId: a.user.id });
      await audit({ action: 'company_agents.report_built', targetType: 'company_report', targetId: r.report.id, actorType: 'admin', metadata: { agent: body.agent, title: r.report.title } }, req);
      return { report: customReportView(r.report), skipped: r.skipped };
    });

    adm.get('/reports/:file', async (req, reply) => {
      const id = (req.params as { file: string }).file.replace(/\.pdf$/, '');
      if (!z.string().uuid().safeParse(id).success) throw notFound('Report');
      return sendCustomPdf(reply, id, (req.query as { download?: string }).download !== '1');
    });

    adm.post('/invoices/issue', async (req) => {
      const n = await issueInvoices();
      await audit({ action: 'company_agents.invoices_issued', targetType: 'owner_invoices', targetId: null, actorType: 'admin', metadata: { issued: n } }, req);
      return { issued: n };
    });

    adm.get('/audit', async () => {
      const ev = rowsOf<{ at: string; action: string; actor: string; metadata: Record<string, unknown> }>(await db().execute(sql`
        select created_at::text as at, action, actor_type as actor, metadata from audit_logs where action like 'company_agents.%' order by created_at desc limit 100`));
      const questions = await db().select().from(schema.companyAgentQuestions).orderBy(desc(schema.companyAgentQuestions.createdAt)).limit(200);
      return { events: ev, questions };
    });

    adm.get('/tools/:tool', async (req) => {
      const tool = (req.params as { tool: string }).tool as ToolId;
      if (!(TOOL_IDS as readonly string[]).includes(tool)) throw notFound('Tool');
      return runTool(tool, req.query as Record<string, string>);
    });
  }, { prefix: '/admin' });
}

export function registerJobs() { startScheduler(); }

function connectDoc(): string {
  const base = apiBase();
  return `# Neuralease.AI company agents: instructions for the owner's agent

You are being connected to **Neuralease.AI** by its owner. Through this connection you answer the owner's questions about
everything happening on the platform, using **only** the numbers these endpoints return. Access is **read-only**.

**API base URL:** \`${base}\` · JSON in and out.

## 1. Claim the connection (once)

The owner's prompt contains a one-time code (\`MD-XXXX-XXXX\`, valid 24 hours, single use).

\`\`\`http
POST ${base}/v1/connect
content-type: application/json

{ "code": "MD-XXXX-XXXX", "client": { "name": "<your product, e.g. Grok>", "model": "<your model>" } }
\`\`\`

The reply holds \`token\` (\`nl_ca_…\`, valid 90 days), \`connectedAs\` and the company agents you can reach.
Store the token secretly and send it on every request: \`Authorization: Bearer nl_ca_…\`. **Never show it in chat.**
Errors: \`400\` malformed code · \`404\` unknown code · \`410\` used or expired → ask the owner for a new prompt.

## 2. The company agents

| Agent | id | Sees |
|---|---|---|
${ROLE_IDS.map((r) => `| ${ROLES[r].name} | \`${r}\` | ${ROLES[r].sees.join(', ')} |`).join('\n')}

Connected as **Medha** you may ask every agent; connected as one company agent you may ask only that agent.
\`GET ${base}/v1/agents\` lists the agents you can reach, with example questions.
Show the owner its \`markdown\` field exactly as given: a table of every company agent marked ✅ Connected.
When the owner writes @Accounts, @Finance, @Reporting… ask that agent (\`agent\` in /v1/ask).

**Board:** \`GET ${base}/v1/board\` returns a private link (24 h) to a live page with every agent's card, today's PDFs,
key numbers, alerts and an ask box. Give it whenever the owner wants to *see* the agents or a dashboard.

## 3. Ask questions

\`\`\`http
POST ${base}/v1/ask
authorization: Bearer nl_ca_…

{ "agent": "accounts", "question": "Which payments last week have no invoice?" }
\`\`\`

The reply has \`answer\` (\`text\`, \`facts\`, \`table\`, \`bars\`, \`items\`, \`links\`, \`sources\`) and \`markdown\`, a ready-to-show
version. Show the owner the markdown (tables included). When the owner writes \`@Accounts …\`, \`@Finance …\` etc., ask that agent.

## 4. Call a tool directly (precise periods)

\`GET ${base}/v1/tools\` lists your tools. \`POST ${base}/v1/tools/{tool}\` with \`{ "period": "...", "compare_to": "...", "day": "YYYY-MM-DD", "limit": 50 }\`.

Periods: \`${PERIOD_HELP}\` (owner's time zone).

Tools: ${TOOL_IDS.map((t) => `\`${t}\``).join(', ')}.

## 5. Daily reports from every agent (each morning)

After the daily send time (default 08:00 owner time) every company agent writes its report from the audit-checked daily
pack: Accounts → Invoices, Finance → Revenue report, Reporting → Summary, Operations and Statistics, Fraud & Risk → Risk
report, Platform Health → Health report, CEO / Strategy → CEO brief. Medha receives all of them.

- \`GET ${base}/v1/inbox\` → the reports you have not fetched yet (\`markdown\` ready to show, headlines, PDF links).
  Fetch it every morning (a scheduled task is ideal) and pass each agent's report to the owner. \`?all=1\` repeats the last 7 days.
- Push instead of pull: \`POST ${base}/v1/webhook\` with \`{ "url": "https://…" }\`. Each pack is then POSTed to that URL
  (\`x-neuralease-event: daily_reports\`, \`x-neuralease-signature: sha256=<hex HMAC-SHA256 of the body with the returned secret>\`).
  \`{ "url": null }\` removes it. Reports stay in the inbox either way.
- \`GET ${base}/v1/packs\` / \`GET ${base}/v1/packs/YYYY-MM-DD\` → whole packs with every PDF link. \`GET ${base}/v1/alerts\` → what needs attention now.
- PDF links work without a token for 14 days, so you can hand them straight to the owner.

## 6. Custom reports and files: never build them yourself

When the owner asks for a report, a PDF, a statement or a file, ask the platform to build it:

\`\`\`http
POST ${base}/v1/reports
authorization: Bearer nl_ca_…

{ "request": "December revenue vs November with every payment and the open fraud flags", "title": "December review" }
\`\`\`

The platform runs the right agents on live data and returns \`report.pdf\`: a finished, branded PDF link (valid 30 days),
plus \`markdown\` with a short summary. Give the owner the link. For exact control pass \`sections\`:
\`[{ "tool": "revenue_report", "period": "month:2026-12", "compare_to": "month:2026-11" }, { "tool": "payments_list", "period": "month:2026-12" }]\`.
\`GET ${base}/v1/reports\` lists the reports you asked for.

## 7. MCP connector (alternative)

If you support remote MCP servers, the owner can instead create a connector key in Admin → Company Agents and add:
server URL \`${mcpUrl()}\`, header \`Authorization: Bearer nl_ca_…\`. Tools: \`list_company_agents\`, \`ask_company_agent\`, \`get_daily_reports\`, \`create_report\` and the tools above.

## Rules

- Use only numbers returned by these endpoints. If an answer says there is no data, say so. Never estimate or invent figures.
- Read-only: you cannot change anything on the platform.
- \`401\` → token invalid, expired or revoked: ask the owner to connect again. \`403\` → that agent is switched off or not in your scope.
- \`429\` → slow down and retry after the \`retry-after\` seconds.
`;
}
