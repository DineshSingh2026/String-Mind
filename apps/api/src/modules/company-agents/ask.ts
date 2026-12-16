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

const currentMonthKey = (today: string) => `month:${today.slice(0, 7)}`;

export function parsePeriod(text: string, today: string): { period?: string; compareTo?: string } {
  const t = text.toLowerCase().replace(/[’']/g, "'");
  const dates = [...t.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)].map((m) => m[1]!);
  if (dates.length >= 2) return { period: `${dates[0]}..${dates[1]}` };
  if (dates.length === 1) return { period: dates[0] };
  const months = [...t.matchAll(MONTH_RE)].filter((m) => !(m[1] === 'may' && !/\bmay\s+(\d{4}|vs|and|compared)/.test(t) && !/(in|for|during|of)\s+may\b/.test(t)));
  // a month name that is the current month reads as "this month" (so the label and the comparison say so)
  const mk = (m: RegExpMatchArray) => { const k = monthKey(m[1]!, m[2], today); return k === currentMonthKey(today) ? 'this_month' : k; };
  if (months.length >= 2) return { period: mk(months[0]!), compareTo: mk(months[1]!) };
  if (months.length === 1) return { period: mk(months[0]!) };
  if (/\btoday\b|\btonight\b|\bthis morning\b/.test(t)) return { period: 'today' };
  if (/\byesterday\b|\blast night\b/.test(t)) return { period: 'yesterday' };
  if (/\b(last|past) 24 ?h(ours?)?\b/.test(t)) return { period: 'last_2_days' };
  if (/\bthis month\b.*\b(last|previous) month\b|\bmonth (over|on) month\b|\bmom\b/.test(t)) return { period: 'this_month', compareTo: 'last_month' };
  const n = /\b(?:last|past|previous)\s+(\d{1,3})\s+(days?|weeks?|months?)\b/.exec(t);
  if (n) { const k = Number(n[1]) * (n[2]!.startsWith('week') ? 7 : n[2]!.startsWith('month') ? 30 : 1); return { period: k === 7 ? 'last_7_days' : k === 30 ? 'last_30_days' : `last_${Math.min(k, 366)}_days` }; }
  if (/\b(last|past) (few|couple of) days\b/.test(t)) return { period: 'last_3_days' };
  if (/\b(last|previous) month\b/.test(t)) return { period: 'last_month' };
  if (/\bthis month\b|\bmonth to date\b|\bmtd\b/.test(t)) return { period: 'this_month' };
  if (/\b(last|previous) week\b/.test(t)) return { period: 'last_week' };
  if (/\bthis week\b|\bweek so far\b/.test(t)) return { period: 'this_week' };
  if (/\bpast month\b|\b4 weeks\b/.test(t)) return { period: 'last_30_days' };
  if (/\bpast week\b|\bweekly\b/.test(t)) return { period: 'last_7_days' };
  if (/\b(last|previous) year\b/.test(t)) return { period: 'last_year' };
  if (/\bthis year\b|\bytd\b|\byear to date\b/.test(t)) return { period: 'this_year' };
  if (/\ball[- ]time\b|\bever\b|\blifetime\b|\bto date\b|\bso far\b|\bsince (launch|the start|we started)\b|\bin total\b|\btotal (revenue|sales|income|users|payments)\b/.test(t)) return { period: 'all_time' };
  return {};
}

/** Keyword evidence per tool: [pattern, weight]. The strongest tool the agent may use answers. */
const KW: Record<ToolId, [RegExp, number][]> = {
  watchlist: [[/\b(worry|worried|focus on|attention|watch ?list|problems?|issues\b|any issue|concerns?|red flags?|priorit(y|ies|ise|ize)|what('s| is) wrong|go(ing)? wrong)\b/, 3]],
  missing_invoices: [[/\b(without|no|missing|unissued|not)\b.{0,30}\binvoices?\b|\binvoices?\b.{0,30}\b(missing|without)\b|\bevery (payment|order).{0,30}\binvoice/, 5], [/\breconcil/, 4]],
  invoices_list: [[/\binvoices?\b|\bbills?\b/, 3]],
  refunds_report: [[/\brefunds?\b|\bmoney back\b|\bchargebacks?\b|\brefunded\b/, 4]],
  fraud_signals: [[/\b(fraud|suspicious|scams?|abuse|farming|fake|bots?|sybil|multi-?account)/, 4], [/\bfailed (payments?|transactions?)\b|\bpayments? (that )?(need|needing|needs) (attention|review)\b/, 4], [/\bflags?\b/, 3], [/\brisks?\b/, 2]],
  daily_packs: [[/\bdaily pack\b|\bpacks?\b|\bpdfs?\b|\b(today|yesterday)'?s? reports?\b|\b(send|show|give) me (the |my |today's |the daily )?reports?\b|\bmorning reports?\b/, 4]],
  revenue_report: [[/\b(revenue|income|sales|sold|earn(ed|ing|ings)?|turnover|profit|financ\w*|forecast|money|made|make|usdc|usdt|stablecoins?|fees?|spen[dt]|aov|gmv)\b/, 3], [/\baverage order\b|\border value\b|\bticket size\b/, 4], [/\b(compare|vs\.?|versus|compared)\b/, 1]],
  payments_list: [[/\b(payments?|paid|transactions?|receipts?|orders?|purchases?|received|buyers?)\b/, 3], [/\b(top|best|biggest|largest) (customers?|buyers?|payers?|spenders?)\b|\bwho paid\b/, 4]],
  course_stats: [[/\b(courses?|certificates?|certified|completion|complete rate|enrol\w*|students?|lessons?|curriculum|masters?|faculty|exam|scores?|training)\b/, 3]],
  users_agents: [[/\b(users?|sign ?-?ups?|signed up|registrations?|registered|players?|people|members?|joined|genz|partners?|accounts? created)\b/, 3], [/\b(active|new|how many|total) agents?\b|\bagents? (joined|created|added|registered)\b/, 4]],
  platform_health: [[/\b(health|healthy|database|db|jobs?|uptime|server|email queue|emails? (stuck|queued)|slow|errors?|crash\w*|outage|downtime|expire\w*|memory|storage|render)\b/, 3], [/\b(site|platform|api|website|app) (is )?(up|down|working|live|ok)\b|\bis (the )?(site|platform|api|website|app) (up|down|working|live|ok)\b/, 4], [/\bplatform doing\b/, 2]],
  audit_trail: [[/\baudit\b|\bwho asked\b|\bquestions asked\b|\blogs?\b|\baccess log\b/, 4]],
  platform_summary: [[/\b(summary|summari[sz]e|overview|status|update|numbers|kpis?|dashboard|growth|grow|business|highlights?|recap|snapshot)\b/, 2], [/\bhow (are|is|did|was) (we|it|things|everything|the business|business|the platform|\w+ (go|going))\b|\bdoing\b|\bhappened\b|\bhow did\b/, 2]],
};

/** Tie-break order when two tools score the same. */
const PRIORITY: ToolId[] = ['missing_invoices', 'watchlist', 'refunds_report', 'fraud_signals', 'daily_packs', 'invoices_list', 'revenue_report', 'payments_list', 'course_stats', 'users_agents', 'platform_health', 'audit_trail', 'platform_summary'];
const HOME: Record<RoleId, ToolId> = { medha: 'platform_summary', accounts: 'payments_list', finance: 'revenue_report', reporting: 'platform_summary', fraud: 'fraud_signals', health: 'platform_health', ceo: 'watchlist' };

function scores(t: string): { tool: ToolId; score: number }[] {
  const out: { tool: ToolId; score: number }[] = [];
  for (const tool of PRIORITY) {
    let sc = 0;
    for (const [re, w] of KW[tool] ?? []) if (re.test(t)) sc += w;
    if (sc) out.push({ tool, score: sc });
  }
  return out.sort((a, b) => b.score - a.score || PRIORITY.indexOf(a.tool) - PRIORITY.indexOf(b.tool));
}

export interface Routed { tool: ToolId; args: ToolArgs; redirect?: RoleId; also?: ToolId[] }

export function route(role: RoleId, question: string, today: string): Routed {
  const t = question.toLowerCase().replace(/[’']/g, "'");
  const per = parsePeriod(t, today);
  const args: ToolArgs = { ...(per.period ? { period: per.period } : {}), ...(per.compareTo ? { compareTo: per.compareTo } : {}) };
  const sc = scores(t);
  const mine = sc.filter((x) => roleCan(role, x.tool));
  const best = sc[0];
  // The agent's own reports win unless another agent's report is clearly the better match.
  if (mine.length && (!best || mine[0]!.score >= best.score - 1)) {
    const tool = mine[0]!.tool;
    // Two topics in one question ("revenue and new users this week"): answer both (Medha / CEO only).
    const joined = /\b(and|plus|also|as well as)\b|[,&]/.test(t);
    const related: Partial<Record<ToolId, ToolId[]>> = { missing_invoices: ['invoices_list', 'payments_list'], invoices_list: ['payments_list'], fraud_signals: ['watchlist'], watchlist: ['fraud_signals', 'platform_summary'], revenue_report: ['payments_list'], payments_list: ['revenue_report'] };
    const also = joined && (role === 'medha' || role === 'ceo')
      ? mine.slice(1).filter((x) => x.score >= 3 && x.tool !== 'platform_summary' && !(related[tool] ?? []).includes(x.tool)).map((x) => x.tool).slice(0, 2)
      : [];
    return { tool, args, ...(also.length ? { also } : {}) };
  }
  if (best && !roleCan(role, best.tool)) {
    const owner = ROLE_IDS.find((r) => r !== 'medha' && r !== 'ceo' && roleCan(r, best.tool)) ?? ROLE_IDS.find((r) => r !== 'medha' && roleCan(r, best.tool));
    return { tool: HOME[role], args, redirect: owner };
  }
  return { tool: HOME[role], args };
}

export interface AskContext { channel: 'admin' | 'api' | 'mcp'; userId?: string | null; connectionId?: string | null }
export interface AskResult { agent: { id: RoleId; name: string }; interpretedAs: string; answer: Answer; more?: Answer[]; redirectedTo?: { id: RoleId; name: string } }

export async function ask(role: RoleId, question: string, ctx: AskContext): Promise<AskResult> {
  const s = await getSettings();
  const r = route(role, question, localDay(new Date(), s.tzOffsetMin));
  let answer = await runTool(r.tool, r.args);
  if (r.redirect) {
    answer = { ...answer, note: `This question is best answered by the ${ROLES[r.redirect].name} agent (it sees ${ROLES[r.redirect].sees.join(', ').toLowerCase()}). Ask @${ROLES[r.redirect].name.split(/[\s&/]/)[0]} for the full answer. Below is what ${ROLES[role].name} can see.` };
  }
  const more = r.also?.length ? await Promise.all(r.also.map((t) => runTool(t, r.args))) : [];
  await logQuestion(role, question, [r.tool, ...(r.also ?? [])].join('+'), !r.redirect, [answer.headline ?? answer.text, ...more.map((m) => m.headline ?? m.text)].join(' | '), ctx);
  return {
    agent: { id: role, name: ROLES[role].name }, interpretedAs: answer.title, answer, ...(more.length ? { more } : {}),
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
  for (const x of scores(t)) if (x.score >= 3 && !wanted.includes(x.tool)) wanted.push(x.tool);
  if (!wanted.length) wanted.push(route(role, request, today).tool);
  const tools = wanted.filter((x) => roleCan(role, x) && x !== 'audit_trail').slice(0, 8);
  return { tools: tools.length ? tools : [ROLES[role].tools[0]!], args, skipped: wanted.filter((x) => !roleCan(role, x)) };
}
