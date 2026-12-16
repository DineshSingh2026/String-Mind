/**
 * MCP server (Streamable HTTP, stateless JSON responses) at POST /company-agents/mcp, for agents that take a remote
 * MCP connector (server URL + bearer key). Methods: initialize, notifications/*, ping, tools/list, tools/call.
 * The tools are the connection's company-agent tools, plus list_company_agents and ask_company_agent.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ROLES, ROLE_IDS, type RoleId, type ToolId, PERIOD_HELP, TOOL_IDS, getSettings } from './common.js';
import { type Answer, runTool } from './data.js';
import { createCustomReport, customReportView, inbox } from './reports.js';
import { boardLink } from './links.js';
import { ask, logQuestion } from './ask.js';
import { type Connection, connectionAuth } from './connect.js';

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const TOOL_DESCRIPTIONS: Record<ToolId, string> = {
  platform_summary: 'Key numbers for a period: new users, agents, courses started/finished, certificates, revenue, skill sets sold, open fraud flags.',
  revenue_report: 'Revenue for a period (USDC/USDT course fees, IDLE skill sets) compared with the previous period or with compare_to.',
  payments_list: 'Payments received in a period, with customer, item, amount and invoice number.',
  invoices_list: 'Invoices issued for payments in a period.',
  missing_invoices: 'Payments in a period that have no invoice yet.',
  refunds_report: 'Refunds in progress and refund activity in a period.',
  course_stats: 'Agent University courses: started, finished, certificates, average pre/post scores by course.',
  users_agents: 'New users (and from partners), total users, new and active agents.',
  fraud_signals: 'Open fraud flags, payments waiting for an admin, IDLE transfers needing attention, failed payments.',
  platform_health: 'Database size and plan expiry, background jobs, email queue, API uptime and memory.',
  watchlist: 'What needs the owner’s attention right now, from every company agent’s area.',
  daily_packs: 'The daily packs (five PDFs: Invoices, Reports, Summary, Revenue, Statistics) with download links. Pass day=YYYY-MM-DD for one day.',
  audit_trail: 'Recent questions asked of the company agents and connection/settings events.',
};

/** Markdown rendering of an answer (MCP text content, and `markdown` in the REST answer). */
const NUMERIC = /^[-+−▲▼ ]*[$]?[\d,.]+(\s?(%|[A-Z]{2,5}|MB|h|days?|new))?$|^-$|^▲ new$/;
const cell = (c: string) => c.replace(/\|/g, '/').replace(/\n/g, ' ');
const trend = (c: string) => (c.startsWith('+') ? `▲ ${c.slice(1)}` : c.startsWith('−') || c.startsWith('-') ? `▼ ${c.slice(1)}` : c === 'New' ? '▲ new' : c);
const LEVEL = { high: '🔴', medium: '🟠', info: '🔵' } as const;

/** Markdown table with numbers right-aligned (chat apps render this well). */
function mdTable(head: string[], rows: string[][], max = 40): string[] {
  const numeric = head.map((h, i) => h === 'Change' || (rows.length > 0 && rows.every((r) => NUMERIC.test((r[i] ?? '').trim())) && rows.some((r) => /\d/.test(r[i] ?? ''))));
  const out = [`| ${head.map(cell).join(' | ')} |`, `|${head.map((_, i) => (numeric[i] ? ' ---: ' : ' :--- ')).join('|')}|`, ...rows.slice(0, max).map((r) => `| ${r.map((c) => cell(c ?? '')).join(' | ')} |`)];
  if (rows.length > max) out.push('', `_${rows.length - max} more rows in the PDF report._`);
  return out;
}

/** A text bar for chat (12 blocks = the largest value). */
const textBar = (v: number, max: number) => (v <= 0 ? '' : '█'.repeat(Math.max(1, Math.round((v / max) * 12))));

/** One answer as professional chat markdown: headline first, then comparison, detail and highlights. */
export function answerMarkdown(a: Answer, agentName?: string): string {
  const out: string[] = [`### ${a.title}`];
  if (a.note) out.push('', `> ℹ️ ${a.note}`);
  if (a.headline) out.push('', `**${a.headline}**`);
  if (a.text && a.text !== a.headline) out.push('', a.text);
  if (a.compare?.rows.length) {
    out.push('', ...mdTable(['Measure', a.compare.current, a.compare.previous, 'Change'], a.compare.rows.map((r) => [r.label.startsWith('  ') ? `↳ ${r.label.trim()}` : r.label, r.current, r.previous, trend(r.change)])));
  } else if (a.facts?.length) {
    out.push('', ...mdTable(['Measure', 'Value'], a.facts.map((f) => [f.label, f.value])));
  }
  if (a.items?.length) out.push('', ...a.items.map((i) => `${LEVEL[i.level]} **${i.title}**: ${i.detail} _(${ROLES[i.agent]?.name ?? i.agent})_`));
  if (a.bars?.length && a.bars.some((b) => b.value > 0)) {
    const max = Math.max(...a.bars.map((b) => b.value));
    out.push('', '```', ...a.bars.map((b) => `${b.label.padEnd(Math.max(...a.bars!.map((x) => x.label.length)))}  ${textBar(b.value, max).padEnd(12)}  ${b.display}`), '```');
  }
  if (a.table?.rows.length) out.push('', ...mdTable(a.table.head, a.table.rows));
  if (a.highlights?.length) out.push('', '**Highlights**', ...a.highlights.map((h) => `- ${h}`));
  if (a.links?.length) out.push('', a.links.map((l) => `📄 [${l.label}](${l.url})`).join(' · '));
  out.push('', `<sub>${agentName ? `${agentName} agent · ` : ''}Neuralease.AI live data${a.asOf ? ` as of ${a.asOf}` : ''} · read-only · source: ${a.sources.join(', ')}</sub>`);
  return out.join('\n');
}

/** A full reply: the main answer plus any second topic the question asked about. */
export function askMarkdown(r: { agent: { name: string }; answer: Answer; more?: Answer[] }): string {
  return [r.answer, ...(r.more ?? [])].map((a) => answerMarkdown(a, r.agent.name)).join('\n\n---\n\n');
}

/** Tools this connection may call: its role's tools (medha: all). */
export const connectionTools = (role: RoleId): ToolId[] => (role === 'medha' ? [...TOOL_IDS] : ROLES[role].tools);
export const reachableAgents = async (role: RoleId) => {
  const s = await getSettings();
  return (role === 'medha' ? [...ROLE_IDS] : [role]).filter((r) => s.enabledRoles.includes(r));
};

function toolList(role: RoleId, agents: RoleId[]) {
  const periodProps = {
    period: { type: 'string', description: `Period: ${PERIOD_HELP}. Default last_7_days.` },
    compare_to: { type: 'string', description: 'Optional second period to compare with (revenue_report), same format.' },
    day: { type: 'string', description: 'YYYY-MM-DD (daily_packs only).' },
    limit: { type: 'integer', minimum: 1, maximum: 500 },
  };
  return [
    { name: 'list_company_agents', description: 'The company agents this connection can ask, what each can see, and example questions.', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    {
      name: 'ask_company_agent', description: 'Ask a company agent a question in plain language; it answers from live platform data only.',
      inputSchema: { type: 'object', properties: { agent: { type: 'string', enum: agents, description: 'Which company agent to ask.' }, question: { type: 'string' } }, required: ['agent', 'question'] },
      annotations: { readOnlyHint: true },
    },
    {
      name: 'open_board', description: 'A private link (24 h) to the owner’s company agents board: every agent with its status, today’s PDFs, key numbers, alerts and an ask box. Give it when the owner wants to see the agents or a dashboard.',
      inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true },
    },
    {
      name: 'get_daily_reports', description: 'Each company agent’s daily report (from the audit-checked daily pack) that you have not fetched yet: headlines, items needing attention and finished PDF links. Call it every morning and pass the reports to the owner.',
      inputSchema: { type: 'object', properties: { all: { type: 'boolean', description: 'true: also return reports already fetched (last 7 days).' } } }, annotations: { readOnlyHint: true },
    },
    {
      name: 'create_report', description: 'Build a finished, branded PDF report on live platform data from a plain-language request (e.g. "December revenue vs November with every payment and fraud flags"). Returns a download link: always use this instead of writing a report yourself.',
      inputSchema: { type: 'object', properties: { request: { type: 'string', description: 'What the report should cover, including the period.' }, title: { type: 'string' }, agent: { type: 'string', enum: agents, description: 'Company agent whose data to use (default: this connection).' } }, required: ['request'] },
      annotations: { readOnlyHint: true },
    },
    ...connectionTools(role).map((t) => ({ name: t, description: TOOL_DESCRIPTIONS[t], inputSchema: { type: 'object', properties: periodProps }, annotations: { readOnlyHint: true } })),
  ];
}

/** Chat-ready table of the agents a connection can reach (every chat app renders markdown tables). */
export function agentsMarkdown(list: Awaited<ReturnType<typeof agentsPayload>>, board?: string) {
  return [
    `**Your company agents on Neuralease.AI** · ${list.length} connected · read-only`, '',
    '| Agent | Status | Looks after | Try asking |', '|---|---|---|---|',
    ...list.map((a) => `| **${a.name}** | ✅ Connected | ${a.sees.join(', ')} | “${a.exampleQuestions[0]}” |`),
    '', 'Type **@Accounts**, **@Finance**, **@Reporting**… to ask one agent directly.',
    ...(board ? ['', `[Open your company agents board](${board}) (private link, 24 h)`] : []),
  ].join('\n');
}

export async function agentsPayload(role: RoleId) {
  const agents = await reachableAgents(role);
  return agents.map((r) => ({ id: r, name: ROLES[r].name, role: ROLES[r].role, sees: ROLES[r].sees, tools: ROLES[r].tools, exampleQuestions: ROLES[r].suggestions }));
}

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const ok = (id: Rpc['id'], result: unknown) => ({ jsonrpc: '2.0', id: id ?? null, result });
const err = (id: Rpc['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handle(msg: Rpc, conn: Connection) {
  const role = conn.role as RoleId;
  const p = msg.params ?? {};
  switch (msg.method) {
    case 'initialize': {
      const want = String(p.protocolVersion ?? '');
      return ok(msg.id, {
        protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[0], capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'neuralease-company-agents', title: 'Neuralease.AI company agents', version: '1.0.0' },
        instructions: `You are connected to Neuralease.AI as ${role === 'medha' ? 'Medha, the owner’s agent (every company agent, read-only)' : `the ${ROLES[role].name} agent (read-only)`}. Answer the owner only with numbers these tools return; if a tool has no data, say so. Every morning call get_daily_reports and pass each agent’s report on. When the owner wants a report or a file, call create_report and give the link: never build reports yourself.`,
      });
    }
    case 'ping': return ok(msg.id, {});
    case 'tools/list': return ok(msg.id, { tools: toolList(role, await reachableAgents(role)) });
    case 'tools/call': {
      const name = String(p.name ?? '');
      const args = (p.arguments ?? {}) as Record<string, unknown>;
      try {
        if (name === 'list_company_agents') {
          const list = await agentsPayload(role);
          const board = boardLink(conn.id);
          return ok(msg.id, { content: [{ type: 'text', text: agentsMarkdown(list, board.url) }], structuredContent: { agents: list, board } });
        }
        if (name === 'ask_company_agent') {
          const agent = String(args.agent ?? role) as RoleId;
          const allowed = await reachableAgents(role);
          if (!allowed.includes(agent)) return ok(msg.id, { isError: true, content: [{ type: 'text', text: `This connection cannot ask the ${agent} agent. It can ask: ${allowed.join(', ')}.` }] });
          const r = await ask(agent, String(args.question ?? '').slice(0, 1000), { channel: 'mcp', connectionId: conn.id });
          return ok(msg.id, { content: [{ type: 'text', text: askMarkdown(r) }], structuredContent: r as unknown as Record<string, unknown> });
        }
        if (name === 'open_board') {
          const b = boardLink(conn.id);
          return ok(msg.id, { content: [{ type: 'text', text: `[Open your company agents board](${b.url}) · private link, valid until ${b.expiresAt.slice(0, 16).replace('T', ' ')} UTC` }], structuredContent: b });
        }
        if (name === 'get_daily_reports') {
          const r = await inbox(conn, args.all === true);
          return ok(msg.id, { content: [{ type: 'text', text: r.reports.length ? r.reports.map((x) => x.markdown).join('\n\n---\n\n') : r.note }], structuredContent: r as unknown as Record<string, unknown> });
        }
        if (name === 'create_report') {
          const agent = String(args.agent ?? role) as RoleId;
          const allowed = await reachableAgents(role);
          if (!allowed.includes(agent)) return ok(msg.id, { isError: true, content: [{ type: 'text', text: `This connection cannot use the ${agent} agent. It can use: ${allowed.join(', ')}.` }] });
          const request = String(args.request ?? '').trim().slice(0, 1000);
          if (request.length < 3) return ok(msg.id, { isError: true, content: [{ type: 'text', text: 'Say what the report should cover.' }] });
          const r = await createCustomReport({ role: agent, request, title: typeof args.title === 'string' ? args.title : undefined, connectionId: conn.id });
          await logQuestion(agent, `[report] ${request}`, 'custom_report', true, r.report.title, { channel: 'mcp', connectionId: conn.id });
          const v = customReportView(r.report);
          return ok(msg.id, { content: [{ type: 'text', text: `**${v.title}** · [Download PDF](${v.pdf})\n\n${v.sections.map((x) => `- **${x.title}**: ${x.summary}`).join('\n')}` }], structuredContent: { report: v, skipped: r.skipped } });
        }
        if (!(TOOL_IDS as readonly string[]).includes(name) || !connectionTools(role).includes(name as ToolId)) return err(msg.id, -32602, `Unknown tool: ${name}`);
        const answer = await runTool(name as ToolId, { period: args.period as string | undefined, compareTo: args.compare_to as string | undefined, day: args.day as string | undefined, limit: args.limit as number | undefined });
        await logQuestion(role, `[tool] ${name} ${JSON.stringify(args).slice(0, 200)}`, name, true, answer.text, { channel: 'mcp', connectionId: conn.id });
        return ok(msg.id, { content: [{ type: 'text', text: answerMarkdown(answer) }], structuredContent: answer as unknown as Record<string, unknown> });
      } catch (e) {
        return ok(msg.id, { isError: true, content: [{ type: 'text', text: `The tool failed: ${(e as Error).message}` }] });
      }
    }
    default:
      if (msg.method?.startsWith('notifications/')) return null;
      return err(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function mcpHandler(req: FastifyRequest, reply: FastifyReply) {
  let conn: Connection;
  try { conn = await connectionAuth(req); } catch (e) {
    const status = (e as { status?: number }).status ?? 401;
    reply.header('WWW-Authenticate', 'Bearer realm="neuralease-company-agents"');
    return reply.status(status).send(err(null, -32001, (e as Error).message));
  }
  const body = req.body as Rpc | Rpc[] | undefined;
  if (!body || typeof body !== 'object') return reply.status(400).send(err(null, -32700, 'Parse error'));
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(m, conn)))).filter(Boolean);
    return out.length ? reply.send(out) : reply.status(202).send();
  }
  const res = await handle(body, conn);
  return res ? reply.send(res) : reply.status(202).send();
}
