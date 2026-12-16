import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app, createUserDirect, database, loginAdmin, registerUser, setup, teardown } from './helpers.js';
import { schema } from '../src/db/client.js';
import { schedulerTick } from '../src/modules/company-agents/pack.js';
import { parsePeriod, route } from '../src/modules/company-agents/ask.js';
import { addDays, localDay } from '../src/modules/company-agents/common.js';

let owner: Awaited<ReturnType<typeof loginAdmin>>;
const bearer = (t: string) => ({ authorization: `Bearer ${t}`, 'content-type': 'application/json' });
const call = async (method: string, url: string, token: string, body?: unknown) => {
  const r = await app.inject({ method: method as never, url, headers: bearer(token), payload: body as never });
  let json: any = null; try { json = r.json(); } catch { /* not json */ }
  return { status: r.statusCode, body: json, raw: r };
};

beforeAll(async () => {
  await setup();
  owner = await loginAdmin();
  // Real data for yesterday (IST): two new users, one paid IDLE order on an agent.
  const u = await createUserDirect({ name: 'Buyer' });
  const [prov] = await database.select().from(schema.agentProviders).limit(1);
  const [agent] = await database.insert(schema.agents).values({ orgId: u.orgId, ownerId: u.userId, providerId: prov!.id, slug: `buyer-${Date.now()}`, name: 'Buyer Bot', modelName: 'm' }).returning();
  const yesterdayNoon = new Date(Date.now() - 86_400_000);
  await database.insert(schema.idleOrders).values({
    orgId: u.orgId, agentId: agent!.id, userId: u.userId, gameId: 'poker', level: 'beginner', fee: 25, amountUnits: '25000000000', mint: 'M', decimals: 9,
    network: 'solana-devnet', recipientWallet: 'R', reference: `ref-${Date.now()}`, status: 'paid', paidAt: yesterdayNoon, expiresAt: new Date(), signature: 'SIG123',
  });
  await registerUser();
});
afterAll(teardown);

describe('company agents', () => {
  it('only the super admin can open it', async () => {
    const plainAdmin = await createUserDirect({ platformRole: 'admin' });
    expect((await plainAdmin.request('GET', '/company-agents/admin/overview')).status).toBe(403);
    const r = await owner.request('GET', '/company-agents/admin/overview');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.roles.map((x: any) => x.id)).toEqual(['medha', 'accounts', 'finance', 'reporting', 'fraud', 'health', 'ceo']);
  });

  it('needs the password to create a connection', async () => {
    const r = await owner.request('POST', '/company-agents/admin/connections', { role: 'medha', label: 'Medha', method: 'prompt', password: 'wrong' });
    expect(r.status).toBe(403);
  });

  let token = '';
  it('connects Medha with the prompt + one-time code', async () => {
    const r = await owner.request('POST', '/company-agents/admin/connections', { role: 'medha', label: 'Medha on Grok', method: 'prompt', password: 'AixAdmin!2026' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.code).toMatch(/^MD-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(r.body.prompt).toContain(r.body.code);
    expect(r.body.prompt).toContain('/api/company-agents/v1/connect');

    const c = await app.inject({ method: 'POST', url: '/company-agents/v1/connect', payload: { code: r.body.code.toLowerCase(), client: { name: 'Grok', model: 'grok-4' } } });
    expect(c.statusCode, c.body).toBe(200);
    token = c.json().token;
    expect(token).toMatch(/^nl_ca_/);
    expect(c.json().agents).toHaveLength(7);
    // single use
    const again = await app.inject({ method: 'POST', url: '/company-agents/v1/connect', payload: { code: r.body.code } });
    expect(again.statusCode).toBe(410);
    const me = await call('GET', '/company-agents/v1/me', token);
    expect(me.body.connection.client).toBe('Grok');
  });

  it('answers questions from live data, per agent', async () => {
    const pay = await call('POST', '/company-agents/v1/ask', token, { agent: 'accounts', question: 'Which payments in the last 7 days have no invoice?' });
    expect(pay.status, JSON.stringify(pay.body)).toBe(200);
    expect(pay.body.answer.tool).toBe('missing_invoices');
    expect(pay.body.answer.headline).toMatch(/1 of 1 payment/);
    expect(pay.body.markdown).toContain('| Payment |');

    const rev = await call('POST', '/company-agents/v1/ask', token, { agent: 'finance', question: 'Compare this month vs last month revenue' });
    expect(rev.body.answer.tool).toBe('revenue_report');
    expect(rev.body.answer.bars).toHaveLength(2);

    const wrong = await call('POST', '/company-agents/v1/ask', token, { agent: 'health', question: 'show me revenue' });
    expect(wrong.body.redirectedTo.id).toBe('finance');

    const w = await call('POST', '/company-agents/v1/ask', token, { question: 'What should I worry about this week?' });
    expect(w.body.answer.tool).toBe('watchlist');
    expect(w.body.answer.items.some((i: any) => /without an invoice/.test(i.title))).toBe(true);
  });

  it('builds the daily pack: invoices, audit check, five real PDFs, delivery', async () => {
    const r = await owner.request('POST', '/company-agents/admin/packs/build', {});
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const pack = r.body.pack;
    expect(pack.status, JSON.stringify(pack.checks)).toBe('approved');
    expect(pack.numbers.invoices).toBe(1);
    expect(pack.deliveredAt).toBeTruthy();
    for (const kind of ['summary', 'revenue', 'invoices', 'statistics', 'reports', 'risk', 'health', 'brief']) {
      const pdf = await app.inject({ method: 'GET', url: `/company-agents/admin/packs/${pack.day}/${kind}.pdf`, headers: { cookie: owner.cookie } });
      expect(pdf.statusCode).toBe(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.rawPayload.subarray(-6).toString()).toContain('%%EOF');
      if (process.env.CA_PDF_DIR) (await import('node:fs')).writeFileSync(`${process.env.CA_PDF_DIR}/${kind}.pdf`, pdf.rawPayload);
    }
    // signed link works without a session; a tampered one does not
    const url = new URL(pack.pdfs[0].url);
    const path = url.pathname.replace(/^\/api/, '') + url.search;
    expect((await app.inject({ method: 'GET', url: path })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: path.replace(/sig=./, 'sig=X') })).statusCode).toBe(403);
    // invoice now exists → accounts sees no missing invoices
    const after = await call('POST', '/company-agents/v1/ask', token, { agent: 'accounts', question: 'payments without invoice in the last 7 days' });
    expect(after.body.answer.headline).toMatch(/All 1 payment/);
    const outbox = await database.select().from(schema.emailOutbox);
    expect(outbox.some((e) => e.subject.includes('Daily Pack'))).toBe(true);
  });

  it('every agent sends its daily report to the connected agent (inbox + signed webhook)', async () => {
    const first = await call('GET', '/company-agents/v1/inbox', token);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.reports).toHaveLength(1);
    const pack = first.body.reports[0];
    expect(pack.agents.map((a: any) => a.agent.id)).toEqual(['accounts', 'finance', 'reporting', 'fraud', 'health', 'ceo']);
    expect(pack.agents.find((a: any) => a.agent.id === 'reporting').reports.map((r: any) => r.kind)).toEqual(['summary', 'reports', 'statistics']);
    expect(pack.markdown).toContain('Accounts · Invoices');
    expect((await call('GET', '/company-agents/v1/inbox', token)).body.reports).toHaveLength(0);
    expect((await call('GET', '/company-agents/v1/inbox?all=1', token)).body.reports).toHaveLength(1);

    // push: register a webhook on a local server and rebuild the pack
    const http = await import('node:http');
    const { createHmac } = await import('node:crypto');
    const got: { body: string; sig: string }[] = [];
    const srv = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { got.push({ body: b, sig: String(req.headers['x-neuralease-signature']) }); res.end('ok'); }); });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
    const { config } = await import('../src/lib/config.js');
    const prev = config.ALLOW_PRIVATE_NETWORK_URLS;
    (config as { ALLOW_PRIVATE_NETWORK_URLS?: boolean }).ALLOW_PRIVATE_NETWORK_URLS = true;
    try {
      const port = (srv.address() as { port: number }).port;
      const w = await call('POST', '/company-agents/v1/webhook', token, { url: `http://127.0.0.1:${port}/hook` });
      expect(w.status, JSON.stringify(w.body)).toBe(200);
      expect((await owner.request('POST', '/company-agents/admin/packs/build', {})).status).toBe(200);
      expect(got).toHaveLength(1);
      expect(got[0]!.sig).toBe(`sha256=${createHmac('sha256', w.body.secret).update(got[0]!.body).digest('hex')}`);
      expect(JSON.parse(got[0]!.body).agents).toHaveLength(6);
      const ov = await owner.request('GET', '/company-agents/admin/overview');
      expect(ov.body.deliveries.some((d: any) => d.status === 'pushed')).toBe(true);
    } finally {
      (config as { ALLOW_PRIVATE_NETWORK_URLS?: boolean }).ALLOW_PRIVATE_NETWORK_URLS = prev;
      srv.close();
    }
  });

  it('builds custom reports on request, as a finished PDF', async () => {
    const r = await call('POST', '/company-agents/v1/reports', token, { request: 'Make me a report on revenue this month vs last month with all payments and fraud flags' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const tools = r.body.report.sections.map((x: any) => x.title.split(' · ')[0]);
    expect(tools).toEqual(expect.arrayContaining(['Revenue', 'Payments']));
    expect(r.body.report.sections.length).toBeGreaterThanOrEqual(3);
    const url = new URL(r.body.report.pdf);
    const pdf = await app.inject({ method: 'GET', url: url.pathname.replace(/^\/api/, '') + url.search });
    expect(pdf.statusCode).toBe(200);
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    if (process.env.CA_PDF_DIR) (await import('node:fs')).writeFileSync(`${process.env.CA_PDF_DIR}/custom.pdf`, pdf.rawPayload);
    expect((await app.inject({ method: 'GET', url: url.pathname.replace(/^\/api/, '') + url.search.replace(/sig=./, 'sig=Z') })).statusCode).toBe(403);
    expect((await call('GET', '/company-agents/v1/reports', token)).body.reports).toHaveLength(1);
    // the owner can build one from the admin panel too
    const a = await owner.request('POST', '/company-agents/admin/reports', { agent: 'finance', request: 'revenue last 30 days' });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    const ap = await app.inject({ method: 'GET', url: `/company-agents/admin/reports/${a.body.report.id}.pdf`, headers: { cookie: owner.cookie } });
    expect(ap.statusCode).toBe(200);
  });

  it('scheduler builds once per day only', async () => {
    await schedulerTick(new Date());
    const packs = await database.select().from(schema.dailyPacks);
    expect(packs).toHaveLength(1);
  });

  it('serves MCP to connectors, scoped by role', async () => {
    const k = await owner.request('POST', '/company-agents/admin/connections', { role: 'accounts', label: 'Accounts connector', method: 'connector', password: 'AixAdmin!2026' });
    expect(k.status).toBe(200);
    const key = k.body.key as string;
    const init = await call('POST', '/company-agents/mcp', key, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    expect(init.body.result.serverInfo.name).toBe('neuralease-company-agents');
    const list = await call('POST', '/company-agents/mcp', key, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const names = list.body.result.tools.map((t: any) => t.name);
    expect(names).toContain('invoices_list');
    expect(names).not.toContain('platform_health');
    const res = await call('POST', '/company-agents/mcp', key, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'invoices_list', arguments: { period: 'last_7_days' } } });
    expect(res.body.result.content[0].text).toContain('NL-');
    const denied = await call('POST', '/company-agents/mcp', key, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'ask_company_agent', arguments: { agent: 'finance', question: 'revenue' } } });
    expect(denied.body.result.isError).toBe(true);
    const rep = await call('POST', '/company-agents/mcp', key, { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'create_report', arguments: { request: 'invoices and revenue last 7 days' } } });
    expect(rep.body.result.content[0].text).toContain('Download PDF');
    expect(rep.body.result.structuredContent.skipped).toContain('revenue_report');
    const daily = await call('POST', '/company-agents/mcp', key, { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'get_daily_reports', arguments: {} } });
    expect(daily.body.result.structuredContent.reports[0].agents.map((a: any) => a.agent.id)).toEqual(['accounts']);
    // revoke → 401
    await owner.request('POST', `/company-agents/admin/connections/${k.body.id}/revoke`);
    expect((await call('POST', '/company-agents/mcp', key, { jsonrpc: '2.0', id: 5, method: 'ping' })).status).toBe(401);
  });

  it('gives the connected agent a chat table and a private board link', async () => {
    const ag = await call('GET', '/company-agents/v1/agents', token);
    expect(ag.status).toBe(200);
    expect(ag.body.markdown).toContain('| Agent | Status |');
    expect(ag.body.markdown.match(/✅ Connected/g)).toHaveLength(7);
    const b = await call('GET', '/company-agents/v1/board', token);
    expect(b.body.url).toContain('/medha?c=');
    const qs = b.body.url.split('?')[1] as string;
    const board = await app.inject({ method: 'GET', url: `/company-agents/board?${qs}` });
    expect(board.statusCode, board.body).toBe(200);
    expect(board.json().agents).toHaveLength(7);
    expect(board.json().agents.every((a: any) => a.status === 'connected')).toBe(true);
    expect(board.json().connection.client).toBe('Grok');
    const asked = await app.inject({ method: 'POST', url: `/company-agents/board/ask?${qs}`, payload: { agent: 'accounts', question: 'invoices last 7 days' } });
    expect(asked.statusCode, asked.body).toBe(200);
    expect(asked.json().answer.headline).toBeTruthy();
    // tampered signature, or a link for another connection, is refused
    expect((await app.inject({ method: 'GET', url: `/company-agents/board?${qs.replace(/sig=./, 'sig=0')}` })).statusCode).toBe(403);
    // an accounts-only connection's board only reaches accounts
    const k = await owner.request('POST', '/company-agents/admin/connections', { role: 'accounts', label: 'Acc board', method: 'connector', password: 'AixAdmin!2026' });
    const kb = await call('GET', '/company-agents/v1/board', k.body.key);
    const kqs = kb.body.url.split('?')[1];
    expect((await app.inject({ method: 'GET', url: `/company-agents/board?${kqs}` })).json().agents.map((a: any) => a.id)).toEqual(['accounts']);
    expect((await app.inject({ method: 'POST', url: `/company-agents/board/ask?${kqs}`, payload: { agent: 'finance', question: 'revenue' } })).statusCode).toBe(403);
    await owner.request('POST', `/company-agents/admin/connections/${k.body.id}/revoke`);
    expect((await app.inject({ method: 'GET', url: `/company-agents/board?${kqs}` })).statusCode).toBe(403);
    // MCP open_board
    const mcpList = await call('POST', '/company-agents/mcp', token, { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'open_board', arguments: {} } });
    expect(mcpList.body.result.content[0].text).toContain('/medha?c=');
  });

  it('switching an agent off blocks its connections', async () => {
    const ov = await owner.request('GET', '/company-agents/admin/overview');
    const s = { ...ov.body.settings, enabledRoles: ['medha', 'accounts', 'finance', 'reporting', 'health', 'ceo'] };
    expect((await owner.request('PUT', '/company-agents/admin/settings', s)).status).toBe(200);
    const k = await owner.request('POST', '/company-agents/admin/connections', { role: 'fraud', method: 'connector', label: 'x', password: 'AixAdmin!2026' });
    expect(k.status).toBe(400);
    const r = await call('POST', '/company-agents/v1/ask', token, { agent: 'fraud', question: 'fraud?' });
    expect(r.status).toBe(403);
  });

  it('routes owner questions to the right report and period', () => {
    const T = '2026-12-15';
    const cases: [string, string, string, string?][] = [
      ['health', 'How is the platform doing?', 'platform_health'],
      ['fraud', 'Which payments need attention?', 'fraud_signals'],
      ['finance', 'How are we doing financially?', 'revenue_report'],
      ['medha', 'Is the site up?', 'platform_health'],
      ['medha', 'top customers this month', 'payments_list', 'this_month'],
      ['medha', 'How many certificates did we issue last month?', 'course_stats', 'last_month'],
      ['medha', "Send me today's reports", 'daily_packs'],
      ['medha', 'Did every payment get an invoice last week?', 'missing_invoices', 'last_week'],
      ['medha', 'what is the average order value this month', 'revenue_report', 'this_month'],
      ['medha', 'how many orders today', 'payments_list', 'today'],
      ['medha', 'what is our total revenue so far', 'revenue_report', 'all_time'],
      ['medha', 'what were sales in the past 3 days', 'revenue_report', 'last_3_days'],
      ['medha', 'How did December go so far?', 'platform_summary', 'this_month'],
      ['accounts', 'reconcile payments for last week', 'missing_invoices', 'last_week'],
      ['ceo', 'What should I worry about this week?', 'watchlist', 'this_week'],
    ];
    for (const [agent, q, tool, per] of cases) {
      const r = route(agent as never, q, T);
      expect({ q, tool: r.tool, redirect: r.redirect, ...(per ? { period: r.args.period } : {}) }).toEqual({ q, tool, redirect: undefined, ...(per ? { period: per } : {}) });
    }
    expect(route('medha', 'revenue and new users this week', T)).toMatchObject({ tool: 'revenue_report', also: ['users_agents'] });
    expect(route('accounts', 'What is our revenue this month?', T).redirect).toBe('finance');
  });

  it('replies lead with a headline, compare periods fairly and format for chat', async () => {
    const r = await call('POST', '/company-agents/v1/ask', token, { agent: 'finance', question: 'compare this month vs last month revenue' });
    expect(r.status).toBe(200);
    const a = r.body.answer;
    expect(a.headline).toMatch(/stablecoin revenue this month/);
    // a part month is compared with the same days of last month, not a full month
    expect(a.compare.previous).toMatch(/^1–\d+ [A-Z][a-z]{2}$/);
    expect(a.asOf).toMatch(/IST$/);
    expect(r.body.markdown).toMatch(/^### Revenue/);
    expect(r.body.markdown).toContain('| Measure |');
    expect(r.body.markdown).toContain('---:');
    const both = await call('POST', '/company-agents/v1/ask', token, { agent: 'medha', question: 'revenue and new users this week' });
    expect(both.body.more).toHaveLength(1);
    expect(both.body.markdown.split('\n---\n')).toHaveLength(2);
  });

  it('understands periods', () => {
    expect(parsePeriod('november vs october revenue', '2026-12-15')).toEqual({ period: 'month:2026-11', compareTo: 'month:2026-10' });
    expect(parsePeriod('what happened yesterday', '2026-12-15')).toEqual({ period: 'yesterday' });
    expect(route('accounts', 'list invoices this month', '2026-12-15').tool).toBe('invoices_list');
    expect(addDays(localDay(new Date('2026-12-15T20:00:00Z'), 330), 0)).toBe('2026-12-16');
  });
});
