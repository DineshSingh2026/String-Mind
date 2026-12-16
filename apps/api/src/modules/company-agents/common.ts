/**
 * Company agents: shared definitions.
 *   ROLES     the owner's agent (Medha) and the company agents, each with the tools (data areas) it may use.
 *   settings  stored in system_settings['company_agents.settings'].
 *   periods   date ranges in the owner's time zone ("yesterday", "last_7_days", "month:2026-11", "2026-12-01..2026-12-07").
 */
import { eq } from 'drizzle-orm';
import { listMasters } from '../master-courses/bundle.js';
import { z } from 'zod';
import { db, schema } from '../../db/client.js';

export const ROLE_IDS = ['medha', 'accounts', 'finance', 'reporting', 'fraud', 'health', 'ceo'] as const;
export type RoleId = (typeof ROLE_IDS)[number];

export const TOOL_IDS = [
  'platform_summary', 'revenue_report', 'payments_list', 'invoices_list', 'missing_invoices', 'refunds_report',
  'course_stats', 'users_agents', 'fraud_signals', 'platform_health', 'watchlist', 'daily_packs', 'audit_trail',
] as const;
export type ToolId = (typeof TOOL_IDS)[number];

export interface RoleDef { id: RoleId; name: string; role: string; sees: string[]; tools: ToolId[]; color: string; suggestions: string[] }

export const ROLES: Record<RoleId, RoleDef> = {
  medha: {
    id: 'medha', name: 'Medha', role: 'The owner’s agent: sees everything, read-only', sees: ['Everything, read-only'], color: '#9b6bff',
    tools: [...TOOL_IDS],
    suggestions: ['What should I worry about this week?', 'Give me yesterday’s summary', 'Compare this month vs last month revenue', 'Show today’s daily pack'],
  },
  accounts: {
    id: 'accounts', name: 'Accounts', role: 'Invoices, payments and refunds', sees: ['Payments', 'Invoices', 'Refunds'], color: '#3ee07a',
    tools: ['payments_list', 'invoices_list', 'missing_invoices', 'refunds_report'],
    suggestions: ['Which payments last week have no invoice?', 'List yesterday’s invoices', 'Show payments this month', 'Any refunds pending?'],
  },
  finance: {
    id: 'finance', name: 'Finance', role: 'Revenue, trends and comparisons', sees: ['Revenue', 'Course fees', 'Skill-set sales'], color: '#2ed3e6',
    tools: ['revenue_report', 'refunds_report'],
    suggestions: ['Compare this month vs last month revenue', 'Revenue last 7 days', 'Revenue yesterday', 'Revenue last month'],
  },
  reporting: {
    id: 'reporting', name: 'Reporting', role: 'Builds and sends the daily PDFs', sees: ['Daily summaries', 'PDF reports'], color: '#ff4fa3',
    tools: ['daily_packs', 'platform_summary', 'course_stats', 'users_agents'],
    suggestions: ['Show today’s daily pack', 'Summary for last 7 days', 'Course statistics this month', 'New users this week'],
  },
  fraud: {
    id: 'fraud', name: 'Fraud & Risk', role: 'Fraud flags, failed payments, money needing attention', sees: ['Fraud flags', 'Failed payments', 'Payments needing attention'], color: '#ff5a7a',
    tools: ['fraud_signals'],
    suggestions: ['Any fraud signals?', 'Show open fraud flags', 'Which payments need attention?'],
  },
  health: {
    id: 'health', name: 'Platform Health', role: 'Database, background jobs, email queue', sees: ['Database size', 'Failed jobs', 'Email queue'], color: '#ffb547',
    tools: ['platform_health'],
    suggestions: ['How is the platform doing?', 'Any failed jobs?', 'How big is the database?'],
  },
  ceo: {
    id: 'ceo', name: 'CEO / Strategy', role: 'One view across all agents', sees: ['Summaries from every agent'], color: '#6b7bff',
    tools: ['watchlist', 'platform_summary', 'revenue_report', 'course_stats', 'users_agents', 'daily_packs'],
    suggestions: ['What should I worry about this week?', 'Summary for this month', 'How are courses doing?', 'Revenue last 7 days'],
  },
};

export const roleCan = (role: RoleId, tool: ToolId) => ROLES[role].tools.includes(tool);

/* ───────────── settings ───────────── */

export const SETTINGS_KEY = 'company_agents.settings';

export const SettingsSchema = z.object({
  /** company agents switched on (medha is always on) */
  enabledRoles: z.array(z.enum(ROLE_IDS)).default(['medha', 'accounts', 'finance', 'reporting', 'fraud', 'health', 'ceo']),
  packEnabled: z.boolean().default(true),
  /** local hour (0-23) the daily pack is sent */
  packHour: z.number().int().min(0).max(23).default(8),
  /** owner time zone as minutes east of UTC (IST = 330) */
  tzOffsetMin: z.number().int().min(-720).max(840).default(330),
  tzLabel: z.string().max(20).default('IST'),
  /** where the pack is emailed (default: every super admin) */
  emailTo: z.string().email().nullable().default(null),
  /** company details printed on invoices */
  company: z.object({
    name: z.string().max(120).default('Neuralease.AI'),
    address: z.string().max(300).default(''),
    taxId: z.string().max(60).default(''),
    email: z.string().max(120).default(''),
  }).default({}),
  /** date the database plan expires (YYYY-MM-DD), for the Platform Health alert; null = no plan expiry */
  dbExpiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
});
export type Settings = z.infer<typeof SettingsSchema>;

export async function getSettings(): Promise<Settings> {
  const [row] = await db().select().from(schema.systemSettings).where(eq(schema.systemSettings.key, SETTINGS_KEY)).limit(1);
  const parsed = SettingsSchema.safeParse(row?.value ?? {});
  const s = parsed.success ? parsed.data : SettingsSchema.parse({});
  if (!s.enabledRoles.includes('medha')) s.enabledRoles.unshift('medha');
  return s;
}

export async function saveSettings(s: Settings, userId: string) {
  await db().insert(schema.systemSettings).values({ key: SETTINGS_KEY, value: s, updatedBy: userId })
    .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value: s, updatedBy: userId, updatedAt: new Date() } });
}

/* ───────────── course names ───────────── */

let courseNames: Map<string, string> | null = null;
/** Public course name for a master id ("prompting" → "Prompting Founding Agent"); the id itself if unknown. */
export function courseName(id: string): string {
  if (!courseNames) {
    courseNames = new Map();
    try { for (const m of listMasters()) courseNames.set(m.id, m.name); } catch { /* bundles not available: show ids */ }
  }
  return courseNames.get(id) ?? id;
}

/* ───────────── periods (owner-local days) ───────────── */

export interface Period { from: Date; to: Date; label: string; key: string }

const DAY = 86_400_000;
/** YYYY-MM-DD of an instant in the owner's time zone. */
export const localDay = (d: Date, tz: number) => new Date(d.getTime() + tz * 60_000).toISOString().slice(0, 10);
/** Start (UTC instant) of a local YYYY-MM-DD. */
export const dayStart = (day: string, tz: number) => new Date(Date.parse(`${day}T00:00:00Z`) - tz * 60_000);
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const prettyDay = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]!.slice(0, 3)} ${d.getUTCFullYear()}`;
};
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/** Parse a period key. Unknown → last 7 days. */
export function period(key: string | undefined, tz: number, now = new Date()): Period {
  const today = localDay(now, tz);
  const range = (a: string, bExclusive: string, label: string, k: string): Period => ({ from: dayStart(a, tz), to: dayStart(bExclusive, tz), label, key: k });
  const k = (key ?? 'last_7_days').trim().toLowerCase();
  const m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(k);
  if (m) return range(m[1]!, addDays(m[2]!, 1), `${prettyDay(m[1]!)} – ${prettyDay(m[2]!)}`, k);
  if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return range(k, addDays(k, 1), prettyDay(k), k);
  const nd = /^last_(\d{1,3})_days$/.exec(k);
  if (nd) { const n = Math.min(366, Math.max(1, Number(nd[1]))); return range(addDays(today, 1 - n), addDays(today, 1), n === 1 ? `Today (${prettyDay(today)})` : `Last ${n} days`, k); }
  const mm = /^month:(\d{4}-\d{2})$/.exec(k);
  if (mm) { const ym = mm[1]!; const next = Number(ym.slice(5, 7)) === 12 ? `${Number(ym.slice(0, 4)) + 1}-01` : `${ym.slice(0, 4)}-${String(Number(ym.slice(5, 7)) + 1).padStart(2, '0')}`; return range(`${ym}-01`, `${next}-01`, monthLabel(ym), k); }
  const ym = today.slice(0, 7);
  const prevYm = Number(ym.slice(5, 7)) === 1 ? `${Number(ym.slice(0, 4)) - 1}-12` : `${ym.slice(0, 4)}-${String(Number(ym.slice(5, 7)) - 1).padStart(2, '0')}`;
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  switch (k) {
    case 'today': return range(today, addDays(today, 1), `Today (${prettyDay(today)})`, k);
    case 'yesterday': return range(addDays(today, -1), today, `Yesterday (${prettyDay(addDays(today, -1))})`, k);
    case 'this_week': return range(addDays(today, -dow), addDays(today, 1), 'This week', k);
    case 'last_week': return range(addDays(today, -dow - 7), addDays(today, -dow), 'Last week', k);
    case 'this_month': return range(`${ym}-01`, addDays(today, 1), `This month (${monthLabel(ym)})`, k);
    case 'last_month': return { ...period(`month:${prevYm}`, tz, now), label: `Last month (${monthLabel(prevYm)})`, key: k };
    case 'last_30_days': return range(addDays(today, -29), addDays(today, 1), 'Last 30 days', k);
    case 'this_year': return range(`${today.slice(0, 4)}-01-01`, addDays(today, 1), `This year (${today.slice(0, 4)})`, k);
    case 'last_year': { const y = Number(today.slice(0, 4)) - 1; return range(`${y}-01-01`, `${y + 1}-01-01`, `Last year (${y})`, k); }
    case 'all_time': return { from: new Date(0), to: new Date(now.getTime() + DAY), label: 'All time', key: k };
    default: return range(addDays(today, -6), addDays(today, 1), 'Last 7 days', 'last_7_days');
  }
}

/** The period right before `p`, same length (for comparisons). */
export function previousPeriod(p: Period): Period {
  const len = p.to.getTime() - p.from.getTime();
  return { from: new Date(p.from.getTime() - len), to: p.from, label: 'previous period', key: `${p.key}:prev` };
}

export const PERIOD_HELP = 'today | yesterday | this_week | last_week | last_7_days | last_30_days | last_N_days | this_month | last_month | this_year | last_year | month:YYYY-MM | YYYY-MM-DD | YYYY-MM-DD..YYYY-MM-DD | all_time';
