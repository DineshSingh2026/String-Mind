/**
 * Company-agent tools: every answer is computed from the platform database at the moment it is asked. Nothing here is
 * estimated or invented; when there is no data the answer says so. All tools are read-only.
 */
import { sql, type SQL } from 'drizzle-orm';
import { db, rowsOf } from '../../db/client.js';
import { type Period, type RoleId, type ToolId, ROLES, addDays, courseName, getSettings, localDay, period, previousPeriod, prettyDay, type Settings } from './common.js';
import { packLinks } from './links.js';

export interface Answer {
  tool: ToolId;
  title: string;
  period?: string;
  /** one sentence with the key number, shown first */
  headline?: string;
  /** plain-language answer */
  text: string;
  /** computed observations (best day, top product, change vs before…) */
  highlights?: string[];
  /** comparison table: metric, this period, previous period, change */
  compare?: { current: string; previous: string; rows: { label: string; current: string; previous: string; change: string }[] };
  /** a note shown above the answer (e.g. better asked to another agent) */
  note?: string;
  /** when the numbers were read (ISO) */
  asOf?: string;
  facts?: { label: string; value: string }[];
  table?: { head: string[]; rows: string[][] };
  bars?: { label: string; value: number; display: string }[];
  items?: { level: 'high' | 'medium' | 'info'; title: string; detail: string; agent: RoleId }[];
  links?: { label: string; url: string }[];
  sources: string[];
}

const q = async <T>(s: SQL) => rowsOf<T>(await db().execute(s));
const one = async <T>(s: SQL) => (await q<T>(s))[0]!;
export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');
export const fmtAmt = (n: number, asset: string) => `${n.toLocaleString('en-US', { maximumFractionDigits: asset === 'IDLE' ? 0 : 2 })} ${asset}`;
const pct = (a: number, b: number) => (b === 0 ? (a === 0 ? '0%' : 'new') : `${a >= b ? '+' : ''}${Math.round(((a - b) / b) * 100)}%`);
const lc = (s: string) => (/^(This|Last|Today|Yesterday|All|The)\b/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);
const prevMonth = (ym: string) => (Number(ym.slice(5, 7)) === 1 ? `${Number(ym.slice(0, 4)) - 1}-12` : `${ym.slice(0, 4)}-${String(Number(ym.slice(5, 7)) - 1).padStart(2, '0')}`);
const shortDate = (d: string | Date, tz: number) => prettyDay(localDay(new Date(d), tz)).slice(4);

/* ───────────── shared measurements (also used by the daily pack) ───────────── */

export interface Revenue { byAsset: { asset: string; count: number; amount: number }[]; idleOrders: { count: number; idle: number }; skillSets: { count: number; idle: number } }

export async function revenue(p: Period): Promise<Revenue> {
  const byAsset = await q<{ asset: string; n: number; amount: number }>(sql`
    select asset, count(*)::int as n, coalesce(sum(amount_units / power(10, decimals)), 0)::float8 as amount
    from course_payments where paid_at >= ${p.from.toISOString()}::timestamptz and paid_at < ${p.to.toISOString()}::timestamptz and status in ('paid','started') group by asset order by asset`);
  const io = await one<{ n: number; idle: number }>(sql`select count(*)::int as n, coalesce(sum(fee),0)::float8 as idle from idle_orders where status = 'paid' and paid_at >= ${p.from.toISOString()}::timestamptz and paid_at < ${p.to.toISOString()}::timestamptz`);
  const sk = await one<{ n: number; idle: number }>(sql`select count(*)::int as n, coalesce(sum(fee),0)::float8 as idle from game_skill_purchases where created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz`);
  return { byAsset: byAsset.map((r) => ({ asset: r.asset, count: Number(r.n), amount: Number(r.amount) })), idleOrders: { count: Number(io.n), idle: Number(io.idle) }, skillSets: { count: Number(sk.n), idle: Number(sk.idle) } };
}
/** Stablecoin total (USDC + USDT are both counted 1:1 in dollars). */
export const stableTotal = (r: Revenue) => r.byAsset.reduce((s, a) => s + a.amount, 0);

export interface UsersAgents { newUsers: number; totalUsers: number; partnerUsers: number; newAgents: number; activeAgents: number; totalAgents: number }
export async function usersAgents(p: Period): Promise<UsersAgents> {
  const u = await one<{ n: number; t: number; g: number }>(sql`select
    count(*) filter (where created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz)::int as n,
    count(*) filter (where deleted_at is null)::int as t,
    count(*) filter (where partner is not null and created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz)::int as g
    from users where platform_role = 'user'`);
  const a = await one<{ n: number; act: number; t: number }>(sql`select
    count(*) filter (where created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz)::int as n,
    count(*) filter (where deleted_at is null and status = 'active')::int as act,
    count(*) filter (where deleted_at is null)::int as t from agents`);
  return { newUsers: Number(u.n), totalUsers: Number(u.t), partnerUsers: Number(u.g), newAgents: Number(a.n), activeAgents: Number(a.act), totalAgents: Number(a.t) };
}

export interface Courses { started: number; completed: number; certificates: number; activeNow: number; byMaster: { master: string; started: number; completed: number; avgPre: number | null; avgPost: number | null }[] }
export async function courses(p: Period): Promise<Courses> {
  const c = await one<{ s: number; c: number; cert: number; act: number }>(sql`select
    count(*) filter (where created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz)::int as s,
    count(*) filter (where status = 'completed' and completed_at >= ${p.from.toISOString()}::timestamptz and completed_at < ${p.to.toISOString()}::timestamptz)::int as c,
    count(*) filter (where certificate_issued_at >= ${p.from.toISOString()}::timestamptz and certificate_issued_at < ${p.to.toISOString()}::timestamptz)::int as cert,
    count(*) filter (where status in ('pre','practice','lessons','post'))::int as act from master_courses`);
  const by = await q<{ m: string; s: number; c: number; pre: number | null; post: number | null }>(sql`select master_id as m, count(*)::int as s,
    count(*) filter (where status = 'completed')::int as c, avg(pre_score)::float8 as pre, avg(post_score)::float8 as post
    from master_courses where created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz group by master_id order by count(*) desc limit 20`);
  return {
    started: Number(c.s), completed: Number(c.c), certificates: Number(c.cert), activeNow: Number(c.act),
    byMaster: by.map((r) => ({ master: courseName(r.m), started: Number(r.s), completed: Number(r.c), avgPre: r.pre == null ? null : Number(r.pre), avgPost: r.post == null ? null : Number(r.post) })),
  };
}

export interface PaidItem { sourceType: 'course_payment' | 'idle_order'; id: string; paidAt: string; customer: string; agent: string; description: string; asset: string; amount: number; invoice: string | null; signature: string | null }
export async function paidItems(p: Period, limit = 500): Promise<PaidItem[]> {
  const rows = await q<{ st: string; id: string; paid_at: string; customer: string | null; agent: string | null; descr: string; asset: string; amount: number; invoice: string | null; sig: string | null }>(sql`
    select * from (
      select 'course_payment' as st, cp.id::text as id, cp.paid_at::text as paid_at, o.name as customer, a.name as agent,
        ('Course: ' || cp.master_id) as descr, cp.asset as asset, (cp.amount_units / power(10, cp.decimals))::float8 as amount,
        inv.number as invoice, r.signature as sig
      from course_payments cp
      left join organisations o on o.id = cp.org_id left join agents a on a.id = cp.agent_id
      left join course_payment_receipts r on r.id = cp.receipt_id
      left join owner_invoices inv on inv.source_type = 'course_payment' and inv.source_id = cp.id
      where cp.status in ('paid','started') and cp.paid_at >= ${p.from.toISOString()}::timestamptz and cp.paid_at < ${p.to.toISOString()}::timestamptz
      union all
      select 'idle_order', io.id::text, io.paid_at::text, o.name, a.name, ('Skill set: ' || io.game_id || ' (' || io.level || ')'), 'IDLE',
        io.fee::float8, inv.number, io.signature
      from idle_orders io
      left join organisations o on o.id = io.org_id left join agents a on a.id = io.agent_id
      left join owner_invoices inv on inv.source_type = 'idle_order' and inv.source_id = io.id
      where io.status = 'paid' and io.paid_at >= ${p.from.toISOString()}::timestamptz and io.paid_at < ${p.to.toISOString()}::timestamptz
    ) x order by paid_at desc limit ${limit}`);
  return rows.map((r) => ({ sourceType: r.st as PaidItem['sourceType'], id: r.id, paidAt: r.paid_at, customer: r.customer ?? '-', agent: r.agent ?? '-', description: r.descr.startsWith('Course: ') ? courseName(r.descr.slice(8)) : r.descr, asset: r.asset, amount: Number(r.amount), invoice: r.invoice, signature: r.sig }));
}

/** On-chain settlement of a payment (Solana). `demo` = simulated locally, no real transaction exists. */
export interface Chain { network: string; signature: string; explorer: string | null; payer: string | null; treasury: string | null; mint: string | null; reference: string | null; demo: boolean }
export interface InvoiceRow { number: string; paidAt: string; customer: string; agent?: string | null; description: string; asset: string; amount: number; signature: string | null; sourceType?: string; chain?: Chain | null }
const cluster = (n: string) => (n === 'solana-devnet' ? '?cluster=devnet' : n === 'solana-testnet' ? '?cluster=testnet' : '');
export const explorerTx = (sig: string, network: string) => (sig.startsWith('demo-') ? null : `https://explorer.solana.com/tx/${sig}${cluster(network)}`);
export const networkLabel = (n: string) => ({ 'solana-mainnet': 'Solana Mainnet', 'solana-devnet': 'Solana Devnet', 'solana-testnet': 'Solana Testnet' } as Record<string, string>)[n] ?? (n || 'Solana');
export async function invoices(p: Period, limit = 500): Promise<InvoiceRow[]> {
  const rows = await q<{ number: string; paid_at: string; customer: string; agent: string | null; description: string; asset: string; amount: string; signature: string | null; st: string;
    network: string | null; mint: string | null; treasury: string | null; reference: string | null; payer: string | null }>(sql`
    select i.number, i.paid_at::text as paid_at, i.customer, a.name as agent, i.description, i.asset, i.amount, i.signature, i.source_type as st,
      coalesce(cp.network, io.network) as network, coalesce(r.mint, cp.mint, io.mint) as mint, coalesce(cp.recipient_wallet, io.recipient_wallet) as treasury,
      coalesce(cp.reference, io.reference) as reference, coalesce(r.payer_wallet, t.payer_wallet) as payer
    from owner_invoices i
    left join agents a on a.id = i.agent_id
    left join course_payments cp on i.source_type = 'course_payment' and cp.id = i.source_id
    left join course_payment_receipts r on r.id = cp.receipt_id
    left join idle_orders io on i.source_type = 'idle_order' and io.id = i.source_id
    left join idle_transfers t on t.signature = i.signature
    where i.paid_at >= ${p.from.toISOString()}::timestamptz and i.paid_at < ${p.to.toISOString()}::timestamptz order by i.seq asc limit ${limit}`);
  return rows.map((r) => ({
    number: r.number, paidAt: r.paid_at, customer: r.customer, agent: r.agent, description: r.description, asset: r.asset, amount: Number(r.amount), signature: r.signature, sourceType: r.st,
    chain: r.signature ? { network: r.network ?? '', signature: r.signature, explorer: explorerTx(r.signature, r.network ?? ''), payer: r.payer, treasury: r.treasury, mint: r.mint, reference: r.reference, demo: r.signature.startsWith('demo-') } : null,
  }));
}

export interface Attention { fraudOpen: { rule: string; severity: string; target: string; at: string; details: string }[]; failedPayments7d: number; receiptsNeedingAdmin: number; refundsPending: number; idleTransfersNeedingAttention: number }
export async function attention(): Promise<Attention> {
  const flags = await q<{ rule: string; severity: string; tt: string; tid: string; at: string; details: unknown }>(sql`
    select rule, severity, target_type as tt, target_id::text as tid, created_at::text as at, details from fraud_flags where status = 'open'
    order by case severity when 'high' then 0 when 'medium' then 1 else 2 end, created_at desc limit 50`);
  const fp = await one<{ n: number }>(sql`select count(*)::int as n from course_payments where status = 'failed' and updated_at >= now() - interval '7 days'`);
  const rc = await one<{ admin: number; pend: number }>(sql`select count(*) filter (where needs_admin)::int as admin,
    count(*) filter (where status in ('refund_pending','refunding'))::int as pend from course_payment_receipts where status not in ('accepted','refunded','resolved') or needs_admin`);
  const it = await one<{ n: number }>(sql`select count(*)::int as n from idle_transfers where needs_attention and handled_at is null`);
  return {
    fraudOpen: flags.map((f) => ({ rule: f.rule, severity: f.severity, target: `${f.tt} ${String(f.tid).slice(0, 8)}`, at: f.at, details: typeof f.details === 'object' && f.details ? Object.entries(f.details as Record<string, unknown>).map(([k, v]) => `${k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase()}: ${v === true ? 'yes' : v === false ? 'no' : typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ').slice(0, 140) : '' })),
    failedPayments7d: Number(fp.n), receiptsNeedingAdmin: Number(rc.admin), refundsPending: Number(rc.pend), idleTransfersNeedingAttention: Number(it.n),
  };
}

export interface Health { dbBytes: number | null; jobs: { queued: number; running: number; failed24h: number; stuck: number }; emailQueued: number; dbExpiresOn: string | null; dbDaysLeft: number | null; uptimeHours: number; memoryMb: number; driver: string }
export async function health(s: Settings): Promise<Health> {
  const size = await one<{ b: number }>(sql`select pg_database_size(current_database())::float8 as b`).catch(() => ({ b: null as unknown as number }));
  const j = await one<{ q: number; r: number; f: number; st: number }>(sql`select
    count(*) filter (where status = 'queued')::int as q, count(*) filter (where status = 'running')::int as r,
    count(*) filter (where status = 'failed' and coalesce(completed_at, created_at) >= now() - interval '24 hours')::int as f,
    count(*) filter (where status = 'queued' and run_at < now() - interval '15 minutes')::int as st from jobs`);
  const e = await one<{ n: number }>(sql`select count(*)::int as n from email_outbox where status = 'queued'`);
  const left = s.dbExpiresOn ? Math.ceil((Date.parse(`${s.dbExpiresOn}T00:00:00Z`) - Date.now()) / 86_400_000) : null;
  return {
    dbBytes: size.b == null ? null : Number(size.b), jobs: { queued: Number(j.q), running: Number(j.r), failed24h: Number(j.f), stuck: Number(j.st) },
    emailQueued: Number(e.n), dbExpiresOn: s.dbExpiresOn, dbDaysLeft: left, uptimeHours: Math.round(process.uptime() / 360) / 10,
    memoryMb: Math.round(process.memoryUsage().rss / 1048576), driver: process.env.DATABASE_URL ? 'PostgreSQL' : 'embedded PGlite',
  };
}

export interface SeriesDay { day: string; users: number; revenue: number; courses: number; agents: number; payments: number; idle: number }
/** Daily series for the charts: new users, stablecoin revenue, course starts, new agents, paid items and IDLE received per local day. */
export async function dailySeries(days: number, endDayExclusive: string, tz: number): Promise<SeriesDay[]> {
  const out: SeriesDay[] = [];
  for (let i = days; i >= 1; i--) {
    const d = new Date(Date.parse(`${endDayExclusive}T00:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10);
    const p = period(d, tz);
    const [u, r, c, ag, io] = await Promise.all([
      one<{ n: number }>(sql`select count(*)::int as n from users where platform_role = 'user' and created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz`),
      one<{ a: number; n: number }>(sql`select coalesce(sum(amount_units / power(10, decimals)),0)::float8 as a, count(*)::int as n from course_payments where status in ('paid','started') and paid_at >= ${p.from.toISOString()}::timestamptz and paid_at < ${p.to.toISOString()}::timestamptz`),
      one<{ n: number }>(sql`select count(*)::int as n from master_courses where created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz`),
      one<{ n: number }>(sql`select count(*)::int as n from agents where created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz`),
      one<{ a: number; n: number }>(sql`select coalesce(sum(fee),0)::float8 as a, count(*)::int as n from idle_orders where status = 'paid' and paid_at >= ${p.from.toISOString()}::timestamptz and paid_at < ${p.to.toISOString()}::timestamptz`),
    ]);
    out.push({ day: d, users: Number(u.n), revenue: Number(r.a), courses: Number(c.n), agents: Number(ag.n), payments: Number(r.n) + Number(io.n), idle: Number(io.a) });
  }
  return out;
}

/* ───────────── tools ───────────── */

export interface ToolArgs { period?: string; compareTo?: string; limit?: number; day?: string }

/** "$1,240.00" for stablecoin dollars. */
export const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const change = (a: number, b: number) => (b === 0 ? (a === 0 ? '0%' : 'New') : Math.round(((a - b) / b) * 100) === 0 ? '0%' : `${a > b ? '+' : '−'}${Math.abs(Math.round(((a - b) / b) * 100))}%`);
const trendWord = (a: number, b: number) => (b === 0 ? (a === 0 ? 'flat' : 'up from zero') : a > b ? `up ${Math.round(((a - b) / b) * 100)}%` : a < b ? `down ${Math.round(((b - a) / b) * 100)}%` : 'unchanged');
const shortLabel = (l: string) => l.replace(/ \(.*\)$/, '');
const days = (p: Period) => Math.round((p.to.getTime() - p.from.getTime()) / 86_400_000);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "this month", "in the last 7 days", "since launch", "in November 2026", "on Mon 14 Dec 2026"… for sentences. */
function during(label: string): string {
  if (/^Today\b/.test(label)) return 'today';
  if (/^Yesterday\b/.test(label)) return 'yesterday';
  if (/^This (week|month|year)\b/.test(label)) return shortLabel(label).toLowerCase();
  if (/^Last (week|month|year)\b/.test(label)) return label[0]!.toLowerCase() + label.slice(1);
  if (/^Last \d+ days$/.test(label)) return `in the ${label.toLowerCase()}`;
  if (label === 'All time') return 'since launch';
  if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d/.test(label) && !label.includes('–')) return `on ${label}`;
  if (label.includes(' – ')) return `from ${label.replace(' – ', ' to ')}`;
  return `in ${label}`;
}
/** "the week before", "the previous 7 days", "1–16 Nov" … after "on" / "than". */
function vsPhrase(label: string): string {
  if (/^(Day|Week|Year) before$/.test(label)) return `the ${label.toLowerCase()}`;
  if (/^Previous \d+ days$/.test(label)) return `the ${label.toLowerCase()}`;
  if (label === 'Yesterday') return 'yesterday';
  return shortLabel(label);
}
/** "the week before", "in 1–16 Nov", "in November 2026" after a count. */
const inPrev = (label: string) => (/^\d/.test(label) || /^[A-Z][a-z]+ \d{4}$/.test(label) ? `in ${label}` : vsPhrase(label));
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The period to compare against: an explicit one, the same days of last month for "this month", else the same length right before. */
function comparisonOf(p: Period, compareTo: string | undefined, tz: number): Period | null {
  // "this month vs last month": compare the same days, so a half month is not judged against a full one
  if (compareTo && !(p.key === 'this_month' && compareTo === 'last_month')) return period(compareTo, tz);
  if (p.key === 'all_time') return null;
  if (p.key === 'this_month') {
    const lm = period('last_month', tz);
    const to = new Date(Math.min(lm.to.getTime(), lm.from.getTime() + (p.to.getTime() - p.from.getTime())));
    const d0 = localDay(lm.from, tz), d1 = addDays(localDay(to, tz), -1);
    return { ...lm, key: 'last_month:same_days', label: `${Number(d0.slice(8))}–${Number(d1.slice(8))} ${MON[Number(d0.slice(5, 7)) - 1]}`, to };
  }
  if (p.key.startsWith('month:')) return period(`month:${prevMonth(p.key.slice(6))}`, tz);
  if (p.key === 'last_month') return period(`month:${prevMonth(localDay(p.from, tz).slice(0, 7))}`, tz);
  if (p.key === 'yesterday') return { ...previousPeriod(p), label: 'Day before' };
  if (p.key === 'today') return { ...previousPeriod(p), label: 'Yesterday' };
  if (p.key === 'this_week' || p.key === 'last_week') return { ...previousPeriod(p), label: 'Week before' };
  if (p.key === 'this_year' || p.key === 'last_year') return { ...previousPeriod(p), label: 'Year before' };
  return { ...previousPeriod(p), label: `Previous ${days(p)} days` };
}

function groupSum<T>(xs: T[], key: (x: T) => string, val: (x: T) => number) {
  const m = new Map<string, { key: string; sum: number; n: number }>();
  for (const x of xs) { const k = key(x); const e = m.get(k) ?? { key: k, sum: 0, n: 0 }; e.sum += val(x); e.n++; m.set(k, e); }
  return [...m.values()].sort((a, b) => b.sum - a.sum || b.n - a.n);
}
const isStable = (asset: string) => ['USDC', 'USDT', 'USD'].includes(asset.toUpperCase());
const share = (part: number, whole: number) => `${Math.round((part / Math.max(whole, 0.000001)) * 100)}%`;

export async function runTool(tool: ToolId, args: ToolArgs = {}): Promise<Answer> {
  const s = await getSettings();
  const a = await runToolRaw(tool, args, s);
  const now = new Date();
  a.asOf = `${prettyDay(localDay(now, s.tzOffsetMin)).slice(4)}, ${new Date(now.getTime() + s.tzOffsetMin * 60_000).toISOString().slice(11, 16)} ${s.tzLabel}`;
  return a;
}

async function runToolRaw(tool: ToolId, args: ToolArgs, s: Settings): Promise<Answer> {
  const tz = s.tzOffsetMin;
  const p = period(args.period, tz);
  const prev = comparisonOf(p, args.compareTo, tz);
  const cmpHead = prev ? { current: shortLabel(p.label), previous: shortLabel(prev.label) } : null;
  switch (tool) {
    case 'platform_summary': {
      const [r, ua, c, att, items] = await Promise.all([revenue(p), usersAgents(p), courses(p), attention(), paidItems(p, 2000)]);
      const [rp, uap, cp] = prev ? await Promise.all([revenue(prev), usersAgents(prev), courses(prev)]) : [null, null, null];
      const stable = stableTotal(r), stableP = rp ? stableTotal(rp) : 0;
      const stableN = r.byAsset.reduce((n, x) => n + x.count, 0);
      const orders = stableN + r.idleOrders.count, ordersP = rp ? rp.byAsset.reduce((n, x) => n + x.count, 0) + rp.idleOrders.count : 0;
      const rows = [
        { label: 'Revenue (stablecoins)', cur: stable, prv: stableP, f: usd },
        { label: 'Paid orders', cur: orders, prv: ordersP, f: fmtInt },
        { label: 'New users', cur: ua.newUsers, prv: uap?.newUsers ?? 0, f: fmtInt },
        { label: 'New agents', cur: ua.newAgents, prv: uap?.newAgents ?? 0, f: fmtInt },
        { label: 'Courses started', cur: c.started, prv: cp?.started ?? 0, f: fmtInt },
        { label: 'Courses finished', cur: c.completed, prv: cp?.completed ?? 0, f: fmtInt },
        { label: 'Certificates issued', cur: c.certificates, prv: cp?.certificates ?? 0, f: fmtInt },
        { label: 'Skill sets sold', cur: r.skillSets.count, prv: rp?.skillSets.count ?? 0, f: fmtInt },
      ];
      const highlights: string[] = [];
      if (prev) {
        const movers = rows.filter((x) => x.cur !== x.prv).sort((x, y) => Math.abs(y.cur - y.prv) / Math.max(1, y.prv) - Math.abs(x.cur - x.prv) / Math.max(1, x.prv));
        if (movers[0]) highlights.push(`Biggest change: ${movers[0].label.toLowerCase()}, from ${movers[0].f(movers[0].prv)} to ${movers[0].f(movers[0].cur)} (${change(movers[0].cur, movers[0].prv) === 'New' ? 'new' : change(movers[0].cur, movers[0].prv)}).`);
      }
      const stableItems = items.filter((i) => isStable(i.asset));
      const topProduct = groupSum(stableItems, (i) => i.description, (i) => i.amount)[0];
      if (topProduct) highlights.push(`Top seller: ${topProduct.key} · ${usd(topProduct.sum)} from ${plural(topProduct.n, 'payment')}.`);
      if (days(p) > 1 && stableItems.length) { const bd = groupSum(stableItems, (i) => localDay(new Date(i.paidAt), tz), (i) => i.amount)[0]!; highlights.push(`Best day: ${prettyDay(bd.key)} with ${usd(bd.sum)}.`); }
      if (stableN) highlights.push(`Average order: ${usd(stable / stableN)}.`);
      highlights.push(att.fraudOpen.length ? `${plural(att.fraudOpen.length, 'fraud flag')} open: ask @Fraud for details.` : 'No open fraud flags.');
      return {
        tool, title: `Platform summary · ${p.label}`, period: p.label,
        headline: `${shortLabel(p.label)}: ${usd(stable)} revenue${prev ? ` (${trendWord(stable, stableP)} on ${vsPhrase(prev.label)})` : ''}, ${plural(orders, 'paid order')}, ${plural(ua.newUsers, 'new user')} and ${plural(ua.newAgents, 'new agent')}.`,
        text: `${fmtInt(ua.totalUsers)} users and ${fmtInt(ua.totalAgents)} agents on the platform in total (${fmtInt(ua.activeAgents)} active). ${c.activeNow ? `${plural(c.activeNow, 'course')} in progress right now.` : 'No courses in progress right now.'}`,
        compare: cmpHead ? { ...cmpHead, rows: rows.filter((x, i) => i < 3 || x.cur || x.prv).map((x) => ({ label: x.label, current: x.f(x.cur), previous: x.f(x.prv), change: change(x.cur, x.prv) })) } : undefined,
        facts: [
          { label: 'Revenue', value: usd(stable) }, { label: 'Paid orders', value: fmtInt(orders) },
          { label: 'New users', value: fmtInt(ua.newUsers) }, { label: 'New agents', value: fmtInt(ua.newAgents) },
          { label: 'Courses started', value: fmtInt(c.started) }, { label: 'Courses finished', value: fmtInt(c.completed) },
          { label: 'Certificates', value: fmtInt(c.certificates) }, { label: 'Open fraud flags', value: fmtInt(att.fraudOpen.length) },
        ],
        highlights, sources: ['users', 'agents', 'master_courses', 'course_payments', 'idle_orders', 'game_skill_purchases', 'fraud_flags'],
      };
    }
    case 'revenue_report': {
      const [r, items] = await Promise.all([revenue(p), paidItems(p, 2000)]);
      const rp = prev ? await revenue(prev) : null;
      const cur = stableTotal(r), was = rp ? stableTotal(rp) : 0;
      const n = r.byAsset.reduce((k, x) => k + x.count, 0), nP = rp ? rp.byAsset.reduce((k, x) => k + x.count, 0) : 0;
      const aov = n ? cur / n : 0, aovP = nP ? was / nP : 0;
      const stableItems = items.filter((i) => isStable(i.asset));
      const highlights: string[] = [];
      const top = groupSum(stableItems, (i) => i.description, (i) => i.amount);
      if (top[0]) highlights.push(`Top earner: ${top[0].key} · ${usd(top[0].sum)} (${share(top[0].sum, cur)} of revenue).`);
      const cust = groupSum(stableItems, (i) => i.customer, (i) => i.amount);
      if (cust[0] && cust.length > 1) highlights.push(`Biggest customer: ${cust[0].key} · ${usd(cust[0].sum)}.`);
      if (n) highlights.push(`Average order value ${usd(aov)}${prev && nP ? ` (${trendWord(aov, aovP)} from ${usd(aovP)})` : ''}.`);
      if (r.byAsset.length > 1) highlights.push(`Split by coin: ${r.byAsset.map((x) => `${x.asset} ${share(x.amount, cur)}`).join(' · ')}.`);
      const daily = days(p) > 1 && days(p) <= 31;
      const perDay = daily ? groupSum(stableItems, (i) => localDay(new Date(i.paidAt), tz), (i) => i.amount) : [];
      if (perDay[0]) highlights.push(`Best day: ${prettyDay(perDay[0].key)} with ${usd(perDay[0].sum)}.`);
      if (p.key === 'this_month' && prev?.key === 'last_month:same_days') {
        const full = period('last_month', tz);
        const fullRev = stableTotal(await revenue(full));
        const first = localDay(p.from, tz);
        const inMonth = new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 0)).getUTCDate();
        const perDayNow = cur / Math.max(1, days(p));
        highlights.push(`All of ${full.label.replace(/^Last month \((.*)\)$/, '$1')}: ${usd(fullRev)}. At this month's pace so far (${usd(perDayNow)} a day), ${MONTH_FULL[Number(first.slice(5, 7)) - 1]} would close near ${usd(perDayNow * inMonth)}. This is a projection, not booked revenue.`);
      }
      if (r.skillSets.count || r.idleOrders.count) highlights.push(`Games: ${plural(r.skillSets.count, 'skill set')} sold for ${fmtAmt(r.skillSets.idle, 'IDLE')}; ${fmtAmt(r.idleOrders.idle, 'IDLE')} received on Solana from ${plural(r.idleOrders.count, 'order')}.`);
      let bars: Answer['bars'];
      if (daily && !args.compareTo) {
        const all: string[] = [];
        for (let d = localDay(p.from, tz); d < localDay(p.to, tz) && all.length < 31; d = addDays(d, 1)) all.push(d);
        const by = new Map(perDay.map((x) => [x.key, x.sum]));
        bars = all.map((d) => ({ label: prettyDay(d).slice(0, 10), value: by.get(d) ?? 0, display: usd(by.get(d) ?? 0) }));
      } else if (prev) bars = [{ label: shortLabel(prev.label), value: was, display: usd(was) }, { label: shortLabel(p.label), value: cur, display: usd(cur) }];
      const assets = [...new Set([...r.byAsset.map((x) => x.asset), ...(rp?.byAsset.map((x) => x.asset) ?? [])])];
      const nothing = !cur && !was && !r.skillSets.count && !r.idleOrders.count;
      return {
        tool, title: `Revenue · ${p.label}`, period: p.label,
        headline: nothing ? `No revenue was recorded ${during(p.label)}${prev ? ` or ${vsPhrase(prev.label)}` : ''}.`
          : `${usd(cur)} in stablecoin revenue ${during(p.label)} from ${plural(n, 'payment')}${prev ? `, ${trendWord(cur, was)} on ${vsPhrase(prev.label)} (${usd(was)})` : ''}.`,
        text: 'Revenue counts course fees paid in USDC and USDT (1 coin = $1). Game skill sets are paid in IDLE and shown separately.',
        compare: cmpHead ? { ...cmpHead, rows: [
          { label: 'Revenue (stablecoins)', current: usd(cur), previous: usd(was), change: change(cur, was) },
          ...assets.map((as) => { const x = r.byAsset.find((y) => y.asset === as)?.amount ?? 0, y = rp?.byAsset.find((z) => z.asset === as)?.amount ?? 0; return { label: `  ${as}`, current: fmtAmt(x, as), previous: fmtAmt(y, as), change: change(x, y) }; }),
          { label: 'Payments', current: fmtInt(n), previous: fmtInt(nP), change: change(n, nP) },
          { label: 'Average order', current: usd(aov), previous: usd(aovP), change: change(aov, aovP) },
          ...(r.skillSets.idle || rp?.skillSets.idle ? [{ label: 'Skill sets sold (IDLE)', current: fmtAmt(r.skillSets.idle, 'IDLE'), previous: fmtAmt(rp?.skillSets.idle ?? 0, 'IDLE'), change: change(r.skillSets.idle, rp?.skillSets.idle ?? 0) }] : []),
          ...(r.idleOrders.idle || rp?.idleOrders.idle ? [{ label: 'IDLE received on-chain', current: fmtAmt(r.idleOrders.idle, 'IDLE'), previous: fmtAmt(rp?.idleOrders.idle ?? 0, 'IDLE'), change: change(r.idleOrders.idle, rp?.idleOrders.idle ?? 0) }] : []),
        ] } : undefined,
        facts: [{ label: 'Revenue', value: usd(cur) }, ...(prev ? [{ label: shortLabel(prev.label), value: usd(was) }, { label: 'Change', value: change(cur, was) }] : []), { label: 'Payments', value: fmtInt(n) }, { label: 'Average order', value: usd(aov) }, ...(r.skillSets.idle ? [{ label: 'Skill sets (IDLE)', value: fmtAmt(r.skillSets.idle, 'IDLE') }] : [])],
        table: top.length > 1 ? { head: ['Product', 'Payments', 'Revenue', 'Share'], rows: top.slice(0, 10).map((x) => [x.key, fmtInt(x.n), usd(x.sum), share(x.sum, cur)]) } : undefined,
        bars, highlights, sources: ['course_payments', 'idle_orders', 'game_skill_purchases'],
      };
    }
    case 'payments_list': {
      const limit = args.limit ?? 50;
      const items = await paidItems(p, 2000);
      const nP = prev ? (await paidItems(prev, 2000)).length : 0;
      const stable = items.filter((i) => isStable(i.asset)), idle = items.filter((i) => i.asset === 'IDLE');
      const total = stable.reduce((x, i) => x + i.amount, 0), idleSum = idle.reduce((x, i) => x + i.amount, 0);
      const highlights: string[] = [];
      const cust = groupSum(stable, (i) => i.customer, (i) => i.amount);
      if (cust.length > 1) highlights.push(`Top customers: ${cust.slice(0, 3).map((c) => `${c.key} (${usd(c.sum)}, ${plural(c.n, 'payment')})`).join(' · ')}.`);
      const biggest = stable.slice().sort((x, y) => y.amount - x.amount)[0];
      if (biggest) highlights.push(`Largest payment: ${usd(biggest.amount)} from ${biggest.customer} for ${biggest.description} on ${shortDate(biggest.paidAt, tz)}.`);
      const noInv = items.filter((i) => !i.invoice).length;
      if (items.length) highlights.push(noInv ? `${plural(noInv, 'payment')} still without an invoice: ask @Accounts “which payments have no invoice?”.` : 'Every payment has an invoice.');
      const onChain = items.filter((i) => i.signature && !i.signature.startsWith('demo-')).length;
      if (onChain) highlights.push(`${plural(onChain, 'payment')} settled on Solana with a transaction signature.`);
      return {
        tool, title: `Payments · ${p.label}`, period: p.label,
        headline: items.length ? `${plural(items.length, 'payment')} received ${during(p.label)}, worth ${usd(total)} in stablecoins${idle.length ? ` and ${fmtAmt(idleSum, 'IDLE')}` : ''}${prev ? ` (${plural(nP, 'payment')} ${inPrev(prev.label)})` : ''}.` : `No payments were received ${during(p.label)}.`,
        text: items.length > limit ? `Showing the latest ${limit} of ${items.length}.` : '',
        table: items.length ? { head: ['Paid', 'Customer', 'Agent', 'For', 'Amount', 'Invoice'], rows: items.slice(0, limit).map((i) => [shortDate(i.paidAt, tz), i.customer, i.agent, i.description, fmtAmt(i.amount, i.asset), i.invoice ?? 'Not yet']) } : undefined,
        facts: [{ label: 'Payments', value: fmtInt(items.length) }, { label: 'Stablecoins', value: usd(total) }, ...(idleSum ? [{ label: 'IDLE', value: fmtAmt(idleSum, 'IDLE') }] : []), { label: 'Without invoice', value: fmtInt(noInv) }],
        highlights, sources: ['course_payments', 'idle_orders', 'owner_invoices'],
      };
    }
    case 'invoices_list': {
      const rows = await invoices(p, args.limit ?? 100);
      const total = rows.filter((r) => isStable(r.asset)).reduce((x, r) => x + r.amount, 0);
      const idle = rows.filter((r) => r.asset === 'IDLE').reduce((x, r) => x + r.amount, 0);
      const chainN = rows.filter((r) => r.chain && !r.chain.demo).length;
      return {
        tool, title: `Invoices · ${p.label}`, period: p.label,
        headline: rows.length ? `${plural(rows.length, 'invoice')} for payments ${during(p.label)}, totalling ${usd(total)}${idle ? ` and ${fmtAmt(idle, 'IDLE')}` : ''}.` : `No invoices for payments ${during(p.label)}.`,
        text: rows.length ? `Invoice numbers ${rows[0]!.number} to ${rows[rows.length - 1]!.number}, all marked paid.` : 'Invoices are issued automatically for every paid order with the daily pack.',
        table: rows.length ? { head: ['Invoice', 'Paid', 'Customer', 'For', 'Amount', 'On-chain'], rows: rows.map((r) => [r.number, shortDate(r.paidAt, tz), r.customer || '-', r.description, fmtAmt(r.amount, r.asset), r.chain ? (r.chain.explorer ? `[View](${r.chain.explorer})` : 'Simulated') : '-']) } : undefined,
        highlights: rows.length ? [...(chainN ? [`${plural(chainN, 'invoice')} backed by a confirmed Solana transaction (View links open Solana Explorer).`] : []), 'The Invoices PDF in the daily pack has one page per invoice, with the Solana settlement details.'] : undefined,
        sources: ['owner_invoices', 'course_payments', 'idle_orders'],
      };
    }
    case 'missing_invoices': {
      const all = await paidItems(p, 2000);
      const items = all.filter((i) => !i.invoice);
      return {
        tool, title: `Payments without an invoice · ${p.label}`, period: p.label,
        headline: !all.length ? `No payments were received ${during(p.label)}, so no invoices are due.`
          : items.length ? `${fmtInt(items.length)} of ${plural(all.length, 'payment')} ${during(p.label)} ${items.length === 1 ? 'has' : 'have'} no invoice yet.`
          : `All ${plural(all.length, 'payment')} ${during(p.label)} have an invoice. Nothing is missing.`,
        text: items.length ? 'They are invoiced automatically with the next daily pack, or at once from Admin → Company Agents → Daily pack.' : '',
        table: items.length ? { head: ['Payment', 'Paid', 'Customer', 'For', 'Amount'], rows: items.map((i) => [i.id.slice(0, 8), shortDate(i.paidAt, tz), i.customer, i.description, fmtAmt(i.amount, i.asset)]) } : undefined,
        facts: [{ label: 'Payments', value: fmtInt(all.length) }, { label: 'Invoiced', value: fmtInt(all.length - items.length) }, { label: 'Missing', value: fmtInt(items.length) }],
        sources: ['course_payments', 'idle_orders', 'owner_invoices'],
      };
    }
    case 'refunds_report': {
      const rows = await q<{ status: string; kind: string; asset: string; amount: number; reason: string | null; at: string }>(sql`
        select status, kind, asset, (amount_units / power(10, decimals))::float8 as amount, refund_reason as reason, updated_at::text as at
        from course_payment_receipts where status <> 'accepted' and updated_at >= ${p.from.toISOString()}::timestamptz and updated_at < ${p.to.toISOString()}::timestamptz order by updated_at desc limit 50`);
      const att = await attention();
      const done = rows.filter((r) => r.status === 'refunded');
      const doneSum = done.filter((r) => isStable(r.asset)).reduce((x, r) => x + Number(r.amount), 0);
      return {
        tool, title: `Refunds · ${p.label}`, period: p.label,
        headline: att.refundsPending || att.receiptsNeedingAdmin ? `${plural(att.refundsPending, 'refund')} in progress right now${att.receiptsNeedingAdmin ? ` and ${plural(att.receiptsNeedingAdmin, 'payment')} waiting for an admin decision` : ''}.` : 'No refunds are pending right now.',
        text: rows.length ? `${plural(rows.length, 'refund event')} ${during(p.label)}; ${plural(done.length, 'refund')} completed (${usd(doneSum)}).` : `No refund activity ${during(p.label)}.`,
        table: rows.length ? { head: ['When', 'Status', 'Reason', 'Amount'], rows: rows.map((r) => [shortDate(r.at, tz), r.status.replace(/_/g, ' '), r.reason ?? r.kind.replace(/_/g, ' '), fmtAmt(Number(r.amount), r.asset)]) } : undefined,
        facts: [{ label: 'In progress', value: fmtInt(att.refundsPending) }, { label: 'Waiting for admin', value: fmtInt(att.receiptsNeedingAdmin) }, { label: 'Completed', value: fmtInt(done.length) }, { label: 'Refunded', value: usd(doneSum) }],
        sources: ['course_payment_receipts'],
      };
    }
    case 'course_stats': {
      const c = await courses(p);
      const cp = prev ? await courses(prev) : null;
      const fin = c.byMaster.reduce((x, m) => x + m.completed, 0);
      const rate = c.started ? Math.round((fin / c.started) * 100) : null;
      const highlights: string[] = [];
      if (c.byMaster[0]) highlights.push(`Most popular: ${c.byMaster[0].master} with ${plural(c.byMaster[0].started, 'start')}.`);
      const lifts = c.byMaster.filter((m) => m.avgPre != null && m.avgPost != null).map((m) => ({ m: m.master, lift: m.avgPost! - m.avgPre! })).sort((x, y) => y.lift - x.lift);
      if (lifts[0]) highlights.push(`Biggest learning gain: ${lifts[0].m}, ${lifts[0].lift >= 0 ? '+' : ''}${Math.round(lifts[0].lift)} points from pre-test to post-test.`);
      const low = c.byMaster.filter((m) => m.started >= 3 && m.completed / m.started < 0.5);
      if (low.length) highlights.push(`Low completion (under 50%): ${low.slice(0, 3).map((m) => m.master).join(', ')}.`);
      return {
        tool, title: `Courses · ${p.label}`, period: p.label,
        headline: c.started ? `${plural(c.started, 'course')} started ${during(p.label)}; ${rate}% of them are finished and ${plural(c.certificates, 'certificate')} ${c.certificates === 1 ? 'was' : 'were'} issued.` : `No courses were started ${during(p.label)}.`,
        text: c.activeNow ? `${plural(c.activeNow, 'course')} in progress right now.` : 'No courses in progress right now.',
        compare: cmpHead && cp ? { ...cmpHead, rows: [
          { label: 'Courses started', current: fmtInt(c.started), previous: fmtInt(cp.started), change: change(c.started, cp.started) },
          { label: 'Courses finished', current: fmtInt(c.completed), previous: fmtInt(cp.completed), change: change(c.completed, cp.completed) },
          { label: 'Certificates issued', current: fmtInt(c.certificates), previous: fmtInt(cp.certificates), change: change(c.certificates, cp.certificates) },
        ] } : undefined,
        table: c.byMaster.length ? { head: ['Course', 'Started', 'Finished', 'Completion', 'Avg pre-test', 'Avg post-test', 'Gain'], rows: c.byMaster.map((m) => [m.master, fmtInt(m.started), fmtInt(m.completed), share(m.completed, m.started), m.avgPre == null ? '-' : String(Math.round(m.avgPre)), m.avgPost == null ? '-' : String(Math.round(m.avgPost)), m.avgPre == null || m.avgPost == null ? '-' : `${m.avgPost >= m.avgPre ? '+' : ''}${Math.round(m.avgPost - m.avgPre)}`]) } : undefined,
        facts: [{ label: 'Started', value: fmtInt(c.started) }, { label: 'Finished', value: fmtInt(c.completed) }, { label: 'Completion', value: rate == null ? '-' : `${rate}%` }, { label: 'Certificates', value: fmtInt(c.certificates) }],
        highlights, sources: ['master_courses'],
      };
    }
    case 'users_agents': {
      const ua = await usersAgents(p);
      const up = prev ? await usersAgents(prev) : null;
      const highlights: string[] = [];
      if (ua.newUsers && ua.partnerUsers) highlights.push(`${share(ua.partnerUsers, ua.newUsers)} of new users came through partners (Genz).`);
      if (ua.totalAgents) highlights.push(`${share(ua.activeAgents, ua.totalAgents)} of all agents are active (${fmtInt(ua.activeAgents)} of ${fmtInt(ua.totalAgents)}).`);
      if (up && prev && (ua.newUsers || up.newUsers)) highlights.push(up.newUsers ? `Sign-ups ${trendWord(ua.newUsers, up.newUsers)} on ${vsPhrase(prev.label)}.` : `Sign-ups: ${fmtInt(ua.newUsers)} ${during(p.label)}, none ${inPrev(prev.label)}.`);
      return {
        tool, title: `Users and agents · ${p.label}`, period: p.label,
        headline: `${plural(ua.newUsers, 'new user')} and ${plural(ua.newAgents, 'new agent')} ${during(p.label)}${prev && up ? ` (${fmtInt(up.newUsers)} and ${fmtInt(up.newAgents)} ${inPrev(prev.label)})` : ''}. ${fmtInt(ua.totalUsers)} users and ${fmtInt(ua.totalAgents)} agents in total.`,
        text: '',
        compare: cmpHead && up ? { ...cmpHead, rows: [
          { label: 'New users', current: fmtInt(ua.newUsers), previous: fmtInt(up.newUsers), change: change(ua.newUsers, up.newUsers) },
          { label: '  from partners', current: fmtInt(ua.partnerUsers), previous: fmtInt(up.partnerUsers), change: change(ua.partnerUsers, up.partnerUsers) },
          { label: 'New agents', current: fmtInt(ua.newAgents), previous: fmtInt(up.newAgents), change: change(ua.newAgents, up.newAgents) },
        ] } : undefined,
        facts: [{ label: 'New users', value: fmtInt(ua.newUsers) }, { label: 'From partners', value: fmtInt(ua.partnerUsers) }, { label: 'Users in total', value: fmtInt(ua.totalUsers) }, { label: 'New agents', value: fmtInt(ua.newAgents) }, { label: 'Active agents', value: fmtInt(ua.activeAgents) }, { label: 'Agents in total', value: fmtInt(ua.totalAgents) }],
        highlights, sources: ['users', 'agents'],
      };
    }
    case 'fraud_signals': {
      const a = await attention();
      const high = a.fraudOpen.filter((f) => f.severity === 'high').length, med = a.fraudOpen.filter((f) => f.severity === 'medium').length;
      const total = a.fraudOpen.length + a.receiptsNeedingAdmin + a.idleTransfersNeedingAttention + a.failedPayments7d;
      const byRule = groupSum(a.fraudOpen, (f) => f.rule.replace(/_/g, ' '), () => 1);
      return {
        tool, title: 'Fraud and risk signals',
        headline: total ? `${plural(total, 'item')} to review: ${[a.fraudOpen.length ? `${plural(a.fraudOpen.length, 'open fraud flag')}${high ? ` (${high} high)` : ''}` : '', a.receiptsNeedingAdmin + a.idleTransfersNeedingAttention ? `${plural(a.receiptsNeedingAdmin + a.idleTransfersNeedingAttention, 'payment')} waiting for review` : '', a.failedPayments7d ? `${plural(a.failedPayments7d, 'failed payment')} in the last 7 days` : ''].filter(Boolean).join(', ')}.` : 'All clear: no open fraud flags, no payments waiting for review and no failed payments in the last 7 days.',
        text: '',
        facts: [{ label: 'Open fraud flags', value: fmtInt(a.fraudOpen.length) }, { label: 'High severity', value: fmtInt(high) }, { label: 'Receipts waiting for admin', value: fmtInt(a.receiptsNeedingAdmin) }, { label: 'IDLE transfers to check', value: fmtInt(a.idleTransfersNeedingAttention) }, { label: 'Failed payments (7 days)', value: fmtInt(a.failedPayments7d) }],
        highlights: a.fraudOpen.length ? [`By severity: ${high} high · ${med} medium · ${a.fraudOpen.length - high - med} low.`, `Most common: ${byRule.slice(0, 3).map((r) => `${r.key} (${r.n})`).join(', ')}.`] : undefined,
        table: a.fraudOpen.length ? { head: ['Rule', 'Severity', 'Target', 'Raised', 'Detail'], rows: a.fraudOpen.map((f) => [f.rule.replace(/_/g, ' '), f.severity, f.target, shortDate(f.at, tz), f.details.slice(0, 80) || '-']) } : undefined,
        sources: ['fraud_flags', 'course_payments', 'course_payment_receipts', 'idle_transfers'],
      };
    }
    case 'platform_health': {
      const h = await health(s);
      const mb = h.dbBytes == null ? 'unknown' : `${Math.round(h.dbBytes / 1048576)} MB`;
      const st = (bad: boolean, warn = false) => (bad ? '🔴 Action needed' : warn ? '🟠 Watch' : '✅ OK');
      const checks: string[][] = [
        ['Database', `${h.driver} · ${mb}`, st(false)],
        ['Database plan', h.dbExpiresOn ? `expires ${h.dbExpiresOn} (${plural(h.dbDaysLeft ?? 0, 'day')} left)` : 'expiry date not set', st(h.dbDaysLeft != null && h.dbDaysLeft <= 10, (h.dbDaysLeft != null && h.dbDaysLeft <= 30) || !h.dbExpiresOn)],
        ['Background jobs', `${fmtInt(h.jobs.queued)} queued · ${fmtInt(h.jobs.running)} running`, st(false, h.jobs.queued > 100)],
        ['Failed jobs (24 h)', fmtInt(h.jobs.failed24h), st(h.jobs.failed24h > 10, h.jobs.failed24h > 0)],
        ['Jobs waiting > 15 min', fmtInt(h.jobs.stuck), st(h.jobs.stuck > 5, h.jobs.stuck > 0)],
        ['Email queue', `${fmtInt(h.emailQueued)} waiting`, st(false, h.emailQueued > 50)],
        ['API server', `up ${h.uptimeHours} h · ${h.memoryMb} MB memory`, st(false, h.memoryMb > 450)],
      ];
      const issues = checks.filter((c) => !c[2]!.startsWith('✅'));
      return {
        tool, title: 'Platform health',
        headline: issues.length ? `${plural(issues.length, 'item')} to watch: ${issues.map((c) => c[0]!.toLowerCase()).join(', ')}. Everything else is healthy.` : 'All systems healthy: database, background jobs, email and API are working normally.',
        text: '', table: { head: ['Check', 'Reading', 'Status'], rows: checks },
        sources: ['database', 'jobs', 'email_outbox', 'settings'],
      };
    }
    case 'watchlist': return watchlist(s);
    case 'daily_packs': {
      type PackRow = { day: string; status: string; delivered_at: string | null; snapshot: Record<string, unknown> };
      const list = args.day
        ? await q<PackRow>(sql`select day, status, delivered_at::text as delivered_at, snapshot from daily_packs where day = ${args.day}`)
        : await q<PackRow>(sql`select day, status, delivered_at::text as delivered_at, snapshot from daily_packs order by day desc limit ${Math.min(args.limit ?? 7, 30)}`);
      if (!list.length) return { tool, title: 'Daily packs', headline: args.day ? `There is no daily pack for ${args.day} yet.` : 'No daily pack has been built yet.', text: `Packs are built every day at ${String(s.packHour).padStart(2, '0')}:00 ${s.tzLabel}, or at once from Admin → Company Agents → Daily pack.`, sources: ['daily_packs'] };
      const latest = list[0]!;
      const sn = latest.snapshot as { headline?: string };
      return {
        tool, title: `Daily pack · ${prettyDay(latest.day)}`,
        headline: `${prettyDay(latest.day)}: ${latest.status === 'approved' ? 'checked against the database and approved' : 'held, because its numbers did not match the database (the owner was alerted)'}${latest.delivered_at ? `, sent ${shortDate(latest.delivered_at, tz)}` : ''}.`,
        text: sn.headline ?? '',
        table: { head: ['Day', 'Status', 'Sent'], rows: list.map((r) => [prettyDay(r.day), r.status === 'approved' ? 'Approved' : 'Held', r.delivered_at ? 'Yes' : 'No']) },
        links: packLinks(latest.day).map((l) => ({ label: `${l.label} PDF`, url: l.url })),
        sources: ['daily_packs'],
      };
    }
    case 'audit_trail': {
      const rows = await q<{ at: string; role: string; channel: string; question: string }>(sql`select created_at::text as at, role, channel, question from company_agent_questions where created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz order by created_at desc limit ${Math.min(args.limit ?? 20, 100)}`);
      const ev = await q<{ at: string; action: string }>(sql`select created_at::text as at, action from audit_logs where action like 'company_agents.%' and created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz order by created_at desc limit 20`);
      const ch: Record<string, string> = { admin: 'Admin panel', api: 'Connected agent', mcp: 'Connector (MCP)' };
      const when = (at: string) => `${shortDate(at, tz)} ${new Date(new Date(at).getTime() + tz * 60_000).toISOString().slice(11, 16)}`;
      return {
        tool, title: `Audit trail · ${p.label}`, period: p.label,
        headline: `${plural(rows.length, 'question')} asked and ${plural(ev.length, 'connection or settings event')} ${during(p.label)}.`,
        text: '',
        table: { head: ['When', 'From', 'Agent / event', 'Detail'], rows: [...rows.map((r) => [r.at, ch[r.channel] ?? r.channel, ROLES[r.role as RoleId]?.name ?? r.role, r.question]), ...ev.map((e) => [e.at, 'System', 'Event', e.action.replace('company_agents.', '').replace(/_/g, ' ')])].sort((a, b) => (a[0]! < b[0]! ? 1 : -1)).slice(0, 40).map((r) => [when(r[0]!), r[1]!, r[2]!, r[3]!]) },
        sources: ['company_agent_questions', 'audit_logs'],
      };
    }
  }
}

/** "What should I worry about?" — concrete items from every agent's area; empty when nothing needs attention. */
export async function watchlist(s?: Settings): Promise<Answer> {
  const st = s ?? await getSettings();
  const tz = st.tzOffsetMin;
  const items: NonNullable<Answer['items']> = [];
  const [att, h] = await Promise.all([attention(), health(st)]);
  const high = att.fraudOpen.filter((f) => f.severity === 'high').length;
  if (att.fraudOpen.length) items.push({ level: high ? 'high' : 'medium', agent: 'fraud', title: `${att.fraudOpen.length} open fraud flag${att.fraudOpen.length === 1 ? '' : 's'}${high ? `, ${high} high` : ''}`, detail: att.fraudOpen.slice(0, 3).map((f) => f.rule.replace(/_/g, ' ')).join(', ') });
  if (att.receiptsNeedingAdmin || att.idleTransfersNeedingAttention) items.push({ level: 'high', agent: 'accounts', title: 'Payments waiting for a person', detail: `${att.receiptsNeedingAdmin} course receipt${att.receiptsNeedingAdmin === 1 ? '' : 's'} and ${att.idleTransfersNeedingAttention} IDLE transfer${att.idleTransfersNeedingAttention === 1 ? '' : 's'} need a refund or release decision.` });
  if (att.refundsPending) items.push({ level: 'medium', agent: 'accounts', title: `${att.refundsPending} refund${att.refundsPending === 1 ? '' : 's'} in progress`, detail: 'Money owed back to customers is still on its way.' });
  const last7 = period('last_7_days', tz);
  const missing = (await paidItems(last7, 1000)).filter((i) => !i.invoice).length;
  if (missing) items.push({ level: 'info', agent: 'accounts', title: `${missing} payment${missing === 1 ? '' : 's'} without an invoice (last 7 days)`, detail: 'Issued automatically with the next daily pack.' });
  if (h.dbDaysLeft != null && h.dbDaysLeft <= 30) items.push({ level: h.dbDaysLeft <= 10 ? 'high' : 'medium', agent: 'health', title: `Database plan expires in ${h.dbDaysLeft} day${h.dbDaysLeft === 1 ? '' : 's'}`, detail: `Expiry ${h.dbExpiresOn}. Upgrade or back up before then.` });
  if (h.jobs.failed24h) items.push({ level: 'medium', agent: 'health', title: `${h.jobs.failed24h} background job${h.jobs.failed24h === 1 ? '' : 's'} failed in 24 h`, detail: 'See Admin → Jobs.' });
  if (h.jobs.stuck) items.push({ level: 'medium', agent: 'health', title: `${h.jobs.stuck} job${h.jobs.stuck === 1 ? '' : 's'} waiting more than 15 minutes`, detail: 'The worker may be stopped or overloaded.' });
  const [r, rp] = await Promise.all([revenue(last7), revenue(previousPeriod(last7))]);
  const a = stableTotal(r), b = stableTotal(rp);
  if (b > 0 && a < b * 0.8) items.push({ level: 'medium', agent: 'finance', title: `Course revenue down ${Math.round((1 - a / b) * 100)}% this week`, detail: `${fmtAmt(a, 'USD')} in the last 7 days vs ${fmtAmt(b, 'USD')} the week before.` });
  const c = await courses(period('last_30_days', tz));
  for (const m of c.byMaster) if (m.started >= 5 && m.completed / m.started < 0.5) items.push({ level: 'info', agent: 'ceo', title: `Low completion: ${m.master}`, detail: `${m.completed} of ${m.started} started in 30 days are finished (${Math.round((m.completed / m.started) * 100)}%).` });
  const [held] = await q<{ day: string }>(sql`select day from daily_packs where status = 'held' order by day desc limit 1`);
  if (held) items.push({ level: 'high', agent: 'reporting', title: `Daily pack for ${prettyDay(held.day)} was held`, detail: 'Its numbers did not match the database. Rebuild it from Admin → Company Agents → Daily pack.' });
  const order = { high: 0, medium: 1, info: 2 } as const;
  items.sort((x, y) => order[x.level] - order[y.level]);
  return {
    tool: 'watchlist', title: 'What needs attention',
    headline: items.length ? `${items.length} ${items.length === 1 ? 'thing needs' : 'things need'} your attention${items.filter((i) => i.level === 'high').length ? `, ${items.filter((i) => i.level === 'high').length} urgent` : ''}.` : 'Nothing needs your attention right now.',
    text: items.length ? 'Most important first. Ask the named agent for the details.' : 'No fraud flags, no stuck payments or refunds, no failing jobs, no missing invoices, and revenue is not falling.',
    items, sources: ['fraud_flags', 'course_payment_receipts', 'idle_transfers', 'owner_invoices', 'jobs', 'course_payments', 'master_courses', 'daily_packs', 'settings'],
  };
}
