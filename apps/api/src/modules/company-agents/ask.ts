/**
 * "Pick an agent, ask anything": maps a plain-language question to one of the agent's tools and a period, runs it on
 * live data and logs the question. Connected AI agents (Grok, Claude, ChatGPT…) usually call the tools directly; this
 * router is what answers in the admin panel and on POST /v1/ask, so it never needs an LLM and never makes numbers up.
 */
import { db, schema } from '../../db/client.js';
import { ROLES, type RoleId, type ToolId, ROLE_IDS, getSettings, localDay, roleCan } from './common.js';
import { type Answer, type ToolArgs, runTool } from './data.js';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = new RegExp(`\\b(${MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join('|')})\\b(?:\\s+(\\d{4}))?`, 'g');

/** Month key (month:YYYY-MM) for a month name; a month later than the current one means last year. */
function monthKey(name: string, year: string | undefined, today: string): string {
  const m = MONTHS.findIndex((x) => x.startsWith(name.slice(0, 3))) + 1;
  let y = year ? Number(year) : Number(today.slice(0, 4));
  if (!year && m > Number(today.slice(5, 7))) y -= 1;
  return `month:${y}-${String(m).padStart(2, '0')}`;
}

export function parsePeriod(text: string, today: string): { period?: string; compareTo?: string } {
  const t = text.toLowerCase();
  const dates = [...t.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)].map((m) => m[1]!);
  if (dates.length >= 2) return { period: `${dates[0]}..${dates[1]}` };
  if (dates.length === 1) return { period: dates[0] };
  const months = [...t.matchAll(MONTH_RE)].filter((m) => !(m[1] === 'may' && !/\bmay\s+(\d{4}|vs|and|compared)/.test(t) && !/(in|for|during|of)\s+may\b/.test(t)));
  if (months.length >= 2) return { period: monthKey(months[0]![1]!, months[0]![2], today), compareTo: monthKey(months[1]![1]!, months[1]![2], today) };
  if (months.length === 1) return { period: monthKey(months[0]![1]!, months[0]![2], today) };
  if (/\btoday\b|\bso far\b/.test(t)) return { period: 'today' };
  if (/\byesterday\b|\blast night\b/.test(t)) return { period: 'yesterday' };
  if (/\bthis month\b.*\blast month\b|\bmonth over month\b/.test(t)) return { period: 'this_month', compareTo: 'last_month' };
  if (/\blast month\b|\bprevious month\b/.test(t)) return { period: 'last_month' };
  if (/\bthis month\b|\bmonth to date\b|\bmtd\b/.test(t)) return { period: 'this_month' };
  if (/\blast week\b|\bprevious week\b/.test(t)) return { period: 'last_week' };
  if (/\bthis week\b/.test(t)) return { period: 'this_week' };
  if (/\b30 days\b|\bpast month\b|\blast 4 weeks\b/.test(t)) return { period: 'last_30_days' };
  if (/\b7 days\b|\bpast week\b|\bweekly\b/.test(t)) return { period: 'last_7_days' };
  if (/\ball time\b|\bever\b|\bin total\b|\bso far overall\b/.test(t)) return { period: 'all_time' };
  return {};
}

/** Ordered keyword rules: the first rule the agent may use wins. */
const RULES: [RegExp, ToolId][] = [
  [/\b(worry|attention|watch ?list|problems?|issues?|concerns?|what.*(wrong|focus)|risks? this)\b/, 'watchlist'],
  [/\b(without|no|missing|unissued)\b.*\binvoices?\b|\binvoices?\b.*\b(missing|without)\b/, 'missing_invoices'],
  [/\binvoices?\b/, 'invoices_list'],
  [/\brefunds?\b|\bmoney back\b/, 'refunds_report'],
  [/\b(fraud|suspicious|flags?|abuse|farming|scam|risk|failed payments?|attention payments?)\b/, 'fraud_signals'],
  [/\b(daily pack|pack|pdfs?|reports? (today|yesterday)|today'?s report)\b/, 'daily_packs'],
  [/\b(revenue|income|sales|earn(ed|ings)?|turnover|money|fees?|usdc|usdt|compare|vs\.?|versus)\b/, 'revenue_report'],
  [/\b(payments?|paid|transactions?|receipts?)\b/, 'payments_list'],
  [/\b(courses?|certificates?|completion|enrol(l?ment)?s?|students?|lessons?)\b/, 'course_stats'],
  [/\b(users?|sign ?ups?|signed up|registrations?|players?|customers?|agents? (joined|created|added)|new agents?|how many agents)\b/, 'users_agents'],
  [/\b(health|database|db|jobs?|uptime|server|email queue|down|slow|memory|errors?)\b/, 'platform_health'],
  [/\b(audit|who asked|questions asked|log)\b/, 'audit_trail'],
  [/\b(summary|overview|how (are|is) (we|it|the platform|things)|status|update|numbers|kpis?|dashboard)\b/, 'platform_summary'],
];

export interface Routed { tool: ToolId; args: ToolArgs; redirect?: RoleId }

export function route(role: RoleId, question: string, today: string): Routed {
  const t = question.toLowerCase();
  const per = parsePeriod(t, today);
  const args: ToolArgs = { ...(per.period ? { period: per.period } : {}), ...(per.compareTo ? { compareTo: per.compareTo } : {}) };
  for (const [re, tool] of RULES) {
    if (!re.test(t)) continue;
    if (roleCan(role, tool)) return { tool, args };
    // Asked the wrong agent: answer with what this agent can do and point at the agent that has the data.
    const owner = ROLE_IDS.find((r) => r !== 'medha' && roleCan(r, tool));
    return { tool: ROLES[role].tools[0]!, args, redirect: owner };
  }
  const fallback: Record<RoleId, ToolId> = { medha: 'platform_summary', accounts: 'payments_list', finance: 'revenue_report', reporting: 'daily_packs', fraud: 'fraud_signals', health: 'platform_health', ceo: 'watchlist' };
  return { tool: fallback[role], args };
}

export interface AskContext { channel: 'admin' | 'api' | 'mcp'; userId?: string | null; connectionId?: string | null }
export interface AskResult { agent: { id: RoleId; name: string }; interpretedAs: string; answer: Answer; redirectedTo?: { id: RoleId; name: string } }

export async function ask(role: RoleId, question: string, ctx: AskContext): Promise<AskResult> {
  const s = await getSettings();
  const r = route(role, question, localDay(new Date(), s.tzOffsetMin));
  let answer = await runTool(r.tool, r.args);
  if (r.redirect) {
    answer = { ...answer, text: `That question is for the ${ROLES[r.redirect].name} agent, which can see ${ROLES[r.redirect].sees.join(', ').toLowerCase()}. ${ROLES[role].name} can see ${ROLES[role].sees.join(', ').toLowerCase()}, so here is what it has instead: ${answer.text}` };
  }
  await logQuestion(role, question, r.tool, !r.redirect, answer.text, ctx);
  return {
    agent: { id: role, name: ROLES[role].name }, interpretedAs: answer.title, answer,
    ...(r.redirect ? { redirectedTo: { id: r.redirect, name: ROLES[r.redirect].name } } : {}),
  };
}

export async function logQuestion(role: RoleId, question: string, tool: string | null, ok: boolean, summary: string, ctx: AskContext) {
  await db().insert(schema.companyAgentQuestions).values({
    role, channel: ctx.channel, question: question.slice(0, 1000), tool, ok, summary: summary.slice(0, 500),
    userId: ctx.userId ?? null, connectionId: ctx.connectionId ?? null,
  }).catch(() => undefined);
}

const FULL = /\b(full|complete|everything|all (the )?(numbers|data|areas)|whole platform|overall|board|investor|monthly report|weekly report|business review)\b/;
const FULL_SET: ToolId[] = ['platform_summary', 'revenue_report', 'payments_list', 'invoices_list', 'users_agents', 'course_stats', 'fraud_signals', 'platform_health'];

/** Every topic a report request mentions (in rule order), limited to what `role` may see. */
export function routeAll(role: RoleId, request: string, today: string): { tools: ToolId[]; args: ToolArgs; skipped: ToolId[] } {
  const t = request.toLowerCase();
  const per = parsePeriod(t, today);
  const args: ToolArgs = { ...(per.period ? { period: per.period } : {}), ...(per.compareTo ? { compareTo: per.compareTo } : {}) };
  const wanted: ToolId[] = FULL.test(t) ? [...FULL_SET] : [];
  for (const [re, tool] of RULES) if (re.test(t) && !wanted.includes(tool)) wanted.push(tool);
  if (!wanted.length) wanted.push(route(role, request, today).tool);
  const tools = wanted.filter((x) => roleCan(role, x) && x !== 'audit_trail').slice(0, 8);
  return { tools: tools.length ? tools : [ROLES[role].tools[0]!], args, skipped: wanted.filter((x) => !roleCan(role, x)) };
}
