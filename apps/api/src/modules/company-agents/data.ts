/**
 * Company-agent tools: every answer is computed from the platform database at the moment it is asked. Nothing here is
 * estimated or invented; when there is no data the answer says so. All tools are read-only.
 */
import { sql, type SQL } from 'drizzle-orm';
import { db, rowsOf } from '../../db/client.js';
import { type Period, type RoleId, type ToolId, ROLES, getSettings, localDay, period, previousPeriod, prettyDay, type Settings } from './common.js';
import { packLinks } from './links.js';

export interface Answer {
  tool: ToolId;
  title: string;
  period?: string;
  /** plain-language answer */
  text: string;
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
    byMaster: by.map((r) => ({ master: r.m, started: Number(r.s), completed: Number(r.c), avgPre: r.pre == null ? null : Number(r.pre), avgPost: r.post == null ? null : Number(r.post) })),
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
  return rows.map((r) => ({ sourceType: r.st as PaidItem['sourceType'], id: r.id, paidAt: r.paid_at, customer: r.customer ?? '-', agent: r.agent ?? '-', description: r.descr, asset: r.asset, amount: Number(r.amount), invoice: r.invoice, signature: r.sig }));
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
    fraudOpen: flags.map((f) => ({ rule: f.rule, severity: f.severity, target: `${f.tt} ${String(f.tid).slice(0, 8)}`, at: f.at, details: typeof f.details === 'object' && f.details ? JSON.stringify(f.details).slice(0, 140) : '' })),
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

export async function runTool(tool: ToolId, args: ToolArgs = {}): Promise<Answer> {
  const s = await getSettings();
  const tz = s.tzOffsetMin;
  const p = period(args.period, tz);
  switch (tool) {
    case 'platform_summary': {
      const [r, ua, c, att] = await Promise.all([revenue(p), usersAgents(p), courses(p), attention()]);
      const stable = stableTotal(r);
      return {
        tool, title: `Platform summary · ${p.label}`, period: p.label,
        text: `${p.label}: ${fmtInt(ua.newUsers)} new users, ${fmtInt(ua.newAgents)} new agents, ${fmtInt(c.started)} courses started and ${fmtInt(c.completed)} finished. Course revenue ${fmtAmt(stable, 'USD')} in stablecoins${r.skillSets.count ? `, plus ${fmtInt(r.skillSets.count)} skill sets sold for ${fmtAmt(r.skillSets.idle, 'IDLE')}` : ''}. ${att.fraudOpen.length ? `${att.fraudOpen.length} fraud flag(s) are open.` : 'No open fraud flags.'}`,
        facts: [
          { label: 'New users', value: fmtInt(ua.newUsers) }, { label: 'Users in total', value: fmtInt(ua.totalUsers) },
          { label: 'New agents', value: fmtInt(ua.newAgents) }, { label: 'Active agents', value: fmtInt(ua.activeAgents) },
          { label: 'Courses started', value: fmtInt(c.started) }, { label: 'Courses finished', value: fmtInt(c.completed) },
          { label: 'Certificates issued', value: fmtInt(c.certificates) },
          ...r.byAsset.map((a) => ({ label: `Revenue ${a.asset}`, value: fmtAmt(a.amount, a.asset) })),
          { label: 'Skill sets sold', value: `${fmtInt(r.skillSets.count)} (${fmtAmt(r.skillSets.idle, 'IDLE')})` },
          { label: 'Open fraud flags', value: fmtInt(att.fraudOpen.length) },
        ],
        sources: ['users', 'agents', 'master_courses', 'course_payments', 'game_skill_purchases', 'fraud_flags'],
      };
    }
    case 'revenue_report': {
      const prev = args.compareTo ? period(args.compareTo, tz)
        : p.key === 'this_month' ? period('last_month', tz)
        : p.key.startsWith('month:') ? period(`month:${prevMonth(p.key.slice(6))}`, tz)
        : { ...previousPeriod(p), label: 'Period before' };
      const [r, rp] = await Promise.all([revenue(p), revenue(prev)]);
      const a = stableTotal(r), b = stableTotal(rp);
      const bars = [
        { label: prev.label.replace(/ \(.*\)$/, ''), value: b, display: fmtAmt(b, 'USD') },
        { label: p.label.replace(/ \(.*\)$/, ''), value: a, display: fmtAmt(a, 'USD') },
      ];
      return {
        tool, title: `Revenue · ${p.label}`, period: p.label,
        text: !a && !b && !r.skillSets.count ? `No revenue was recorded for ${lc(p.label)} or the period before it.`
          : `Course revenue for ${lc(p.label)} was ${fmtAmt(a, 'USD')} in stablecoins (${r.byAsset.map((x) => fmtAmt(x.amount, x.asset)).join(', ') || 'none'}), ${pct(a, b)} against ${lc(prev.label)} (${fmtAmt(b, 'USD')}). Skill-set sales: ${fmtInt(r.skillSets.count)} for ${fmtAmt(r.skillSets.idle, 'IDLE')}; IDLE received on-chain: ${fmtAmt(r.idleOrders.idle, 'IDLE')}.`,
        facts: [
          ...r.byAsset.map((x) => ({ label: `${x.asset} (${x.count} payments)`, value: fmtAmt(x.amount, x.asset) })),
          { label: 'Stablecoins total', value: fmtAmt(a, 'USD') }, { label: prev.label, value: fmtAmt(b, 'USD') }, { label: 'Change', value: pct(a, b) },
          { label: 'Skill sets sold', value: `${fmtInt(r.skillSets.count)} · ${fmtAmt(r.skillSets.idle, 'IDLE')}` },
          { label: 'IDLE paid on-chain', value: `${fmtInt(r.idleOrders.count)} order${r.idleOrders.count === 1 ? '' : 's'} · ${fmtAmt(r.idleOrders.idle, 'IDLE')}` },
        ],
        bars, sources: ['course_payments', 'idle_orders', 'game_skill_purchases'],
      };
    }
    case 'payments_list': {
      const items = await paidItems(p, args.limit ?? 50);
      return {
        tool, title: `Payments · ${p.label}`, period: p.label,
        text: items.length ? `${items.length} paid item(s) in ${lc(p.label)}${items.length >= (args.limit ?? 50) ? ' (latest shown)' : ''}.` : `No payments were received in ${lc(p.label)}.`,
        table: items.length ? { head: ['Paid', 'Customer', 'For', 'Amount', 'Invoice'], rows: items.map((i) => [shortDate(i.paidAt, tz), i.customer, i.description, fmtAmt(i.amount, i.asset), i.invoice ?? 'none yet']) } : undefined,
        sources: ['course_payments', 'idle_orders', 'owner_invoices'],
      };
    }
    case 'invoices_list': {
      const rows = await invoices(p, args.limit ?? 100);
      return {
        tool, title: `Invoices · ${p.label}`, period: p.label,
        text: rows.length ? `${rows.length} invoice(s) issued for payments in ${lc(p.label)}.` : `No invoices for ${lc(p.label)}.`,
        table: rows.length ? { head: ['Invoice', 'Paid', 'Customer', 'For', 'Amount'], rows: rows.map((r) => [r.number, shortDate(r.paidAt, tz), r.customer || '-', r.description, fmtAmt(r.amount, r.asset)]) } : undefined,
        sources: ['owner_invoices'],
      };
    }
    case 'missing_invoices': {
      const items = (await paidItems(p, 1000)).filter((i) => !i.invoice);
      const all = (await paidItems(p, 1000)).length;
      return {
        tool, title: `Payments without an invoice · ${p.label}`, period: p.label,
        text: !all ? `No payments were received in ${lc(p.label)}, so no invoices are due.`
          : items.length ? `${items.length} of ${all} payment(s) in ${lc(p.label)} have no invoice yet. The Accounts agent issues them with the next daily pack, or at once from Admin → Company Agents → Daily pack.`
          : `All ${all} payment(s) in ${lc(p.label)} have an invoice.`,
        table: items.length ? { head: ['Payment', 'Paid', 'Customer', 'For', 'Amount'], rows: items.map((i) => [i.id.slice(0, 8), shortDate(i.paidAt, tz), i.customer, i.description, fmtAmt(i.amount, i.asset)]) } : undefined,
        sources: ['course_payments', 'idle_orders', 'owner_invoices'],
      };
    }
    case 'refunds_report': {
      const rows = await q<{ status: string; kind: string; asset: string; amount: number; reason: string | null; at: string }>(sql`
        select status, kind, asset, (amount_units / power(10, decimals))::float8 as amount, refund_reason as reason, updated_at::text as at
        from course_payment_receipts where status <> 'accepted' and updated_at >= ${p.from.toISOString()}::timestamptz and updated_at < ${p.to.toISOString()}::timestamptz order by updated_at desc limit 50`);
      const att = await attention();
      return {
        tool, title: `Refunds · ${p.label}`, period: p.label,
        text: `${att.refundsPending} refund(s) are waiting right now${att.receiptsNeedingAdmin ? `, ${att.receiptsNeedingAdmin} need an admin` : ''}. ${rows.length ? `${rows.length} refund event(s) in ${lc(p.label)}.` : `No refund activity in ${lc(p.label)}.`}`,
        table: rows.length ? { head: ['When', 'Status', 'Why', 'Amount'], rows: rows.map((r) => [shortDate(r.at, tz), r.status.replace('_', ' '), r.reason ?? r.kind.replace('_', ' '), fmtAmt(Number(r.amount), r.asset)]) } : undefined,
        sources: ['course_payment_receipts'],
      };
    }
    case 'course_stats': {
      const c = await courses(p);
      const rate = c.started ? Math.round((c.byMaster.reduce((s, m) => s + m.completed, 0) / c.started) * 100) : null;
      return {
        tool, title: `Courses · ${p.label}`, period: p.label,
        text: c.started ? `${fmtInt(c.started)} course(s) started in ${lc(p.label)}; ${rate}% of those are finished so far. ${fmtInt(c.certificates)} certificate(s) issued, ${fmtInt(c.activeNow)} course(s) running right now.` : `No courses were started in ${lc(p.label)}. ${fmtInt(c.activeNow)} course(s) are running right now.`,
        table: c.byMaster.length ? { head: ['Course (master)', 'Started', 'Finished', 'Avg pre', 'Avg post'], rows: c.byMaster.map((m) => [m.master, fmtInt(m.started), fmtInt(m.completed), m.avgPre == null ? '-' : String(Math.round(m.avgPre)), m.avgPost == null ? '-' : String(Math.round(m.avgPost))]) } : undefined,
        sources: ['master_courses'],
      };
    }
    case 'users_agents': {
      const ua = await usersAgents(p);
      return {
        tool, title: `Users and agents · ${p.label}`, period: p.label,
        text: `${fmtInt(ua.newUsers)} new user(s) in ${lc(p.label)} (${fmtInt(ua.partnerUsers)} from partners), ${fmtInt(ua.totalUsers)} in total. ${fmtInt(ua.newAgents)} new agent(s); ${fmtInt(ua.activeAgents)} of ${fmtInt(ua.totalAgents)} agents are active.`,
        facts: [{ label: 'New users', value: fmtInt(ua.newUsers) }, { label: 'From partners', value: fmtInt(ua.partnerUsers) }, { label: 'Users in total', value: fmtInt(ua.totalUsers) }, { label: 'New agents', value: fmtInt(ua.newAgents) }, { label: 'Active agents', value: fmtInt(ua.activeAgents) }, { label: 'Agents in total', value: fmtInt(ua.totalAgents) }],
        sources: ['users', 'agents'],
      };
    }
    case 'fraud_signals': {
      const a = await attention();
      const total = a.fraudOpen.length + a.receiptsNeedingAdmin + a.idleTransfersNeedingAttention;
      return {
        tool, title: 'Fraud and risk signals', text: total || a.failedPayments7d
          ? `${a.fraudOpen.length} open fraud flag(s)${a.fraudOpen.filter((f) => f.severity === 'high').length ? ` (${a.fraudOpen.filter((f) => f.severity === 'high').length} high)` : ''}, ${a.receiptsNeedingAdmin} payment receipt(s) waiting for an admin, ${a.idleTransfersNeedingAttention} IDLE transfer(s) needing attention, ${a.failedPayments7d} failed course payment(s) in the last 7 days.`
          : 'Nothing suspicious right now: no open fraud flags, no payments waiting for an admin, no failed payments in the last 7 days.',
        facts: [{ label: 'Open fraud flags', value: fmtInt(a.fraudOpen.length) }, { label: 'Receipts waiting for an admin', value: fmtInt(a.receiptsNeedingAdmin) }, { label: 'IDLE transfers needing attention', value: fmtInt(a.idleTransfersNeedingAttention) }, { label: 'Failed course payments (7 days)', value: fmtInt(a.failedPayments7d) }],
        table: a.fraudOpen.length ? { head: ['Rule', 'Severity', 'Target', 'Raised'], rows: a.fraudOpen.map((f) => [f.rule.replace(/_/g, ' '), f.severity, f.target, shortDate(f.at, tz)]) } : undefined,
        sources: ['fraud_flags', 'course_payments', 'course_payment_receipts', 'idle_transfers'],
      };
    }
    case 'platform_health': {
      const h = await health(s);
      const mb = h.dbBytes == null ? 'unknown' : `${Math.round(h.dbBytes / 1048576)} MB`;
      const worries = [h.jobs.failed24h ? `${h.jobs.failed24h} failed job(s) in 24 h` : '', h.jobs.stuck ? `${h.jobs.stuck} job(s) waiting too long` : '', h.dbDaysLeft != null && h.dbDaysLeft <= 30 ? `the database plan expires in ${h.dbDaysLeft} day(s) (${h.dbExpiresOn})` : ''].filter(Boolean);
      return {
        tool, title: 'Platform health',
        text: `${worries.length ? `Needs attention: ${worries.join('; ')}.` : 'All systems look healthy.'} Database (${h.driver}) is ${mb}; ${h.jobs.queued} job(s) queued, ${h.jobs.running} running; the API has been up ${h.uptimeHours} h using ${h.memoryMb} MB.`,
        facts: [{ label: 'Database', value: `${h.driver} · ${mb}` }, { label: 'Plan expires', value: h.dbExpiresOn ? `${h.dbExpiresOn} (${h.dbDaysLeft} days)` : 'not set' }, { label: 'Jobs queued / running', value: `${h.jobs.queued} / ${h.jobs.running}` }, { label: 'Failed jobs (24 h)', value: fmtInt(h.jobs.failed24h) }, { label: 'Jobs waiting > 15 min', value: fmtInt(h.jobs.stuck) }, { label: 'Emails queued', value: fmtInt(h.emailQueued) }, { label: 'API uptime', value: `${h.uptimeHours} h` }, { label: 'API memory', value: `${h.memoryMb} MB` }],
        sources: ['database', 'jobs', 'email_outbox', 'settings'],
      };
    }
    case 'watchlist': return watchlist(s);
    case 'daily_packs': {
      type PackRow = { day: string; status: string; delivered_at: string | null; snapshot: Record<string, unknown> };
      const list = args.day
        ? await q<PackRow>(sql`select day, status, delivered_at::text as delivered_at, snapshot from daily_packs where day = ${args.day}`)
        : await q<PackRow>(sql`select day, status, delivered_at::text as delivered_at, snapshot from daily_packs order by day desc limit ${Math.min(args.limit ?? 7, 30)}`);
      if (!list.length) return { tool, title: 'Daily packs', text: args.day ? `There is no daily pack for ${args.day} yet.` : 'No daily pack has been built yet. The first one is built after the next send time, or at once from Admin → Company Agents → Daily pack.', sources: ['daily_packs'] };
      const latest = list[0]!;
      const sn = latest.snapshot as { headline?: string };
      return {
        tool, title: `Daily pack · ${prettyDay(latest.day)}`,
        text: `${latest.status === 'approved' ? 'Approved' : 'Held (numbers did not match; the owner was alerted)'}${latest.delivered_at ? `, sent ${shortDate(latest.delivered_at, tz)}` : ''}. ${sn.headline ?? ''}`.trim(),
        table: { head: ['Day', 'Status', 'Sent'], rows: list.map((r) => [prettyDay(r.day), r.status, r.delivered_at ? 'yes' : 'no']) },
        links: packLinks(latest.day).map((l) => ({ label: `${l.label} PDF`, url: l.url })),
        sources: ['daily_packs'],
      };
    }
    case 'audit_trail': {
      const rows = await q<{ at: string; role: string; channel: string; question: string; ok: boolean }>(sql`select created_at::text as at, role, channel, question, ok from company_agent_questions order by created_at desc limit ${Math.min(args.limit ?? 20, 100)}`);
      const ev = await q<{ at: string; action: string }>(sql`select created_at::text as at, action from audit_logs where action like 'company_agents.%' order by created_at desc limit 20`);
      return {
        tool, title: 'Audit trail',
        text: `${rows.length} recent question(s) and ${ev.length} recent connection/settings event(s).`,
        table: { head: ['When', 'Who / what', 'Detail'], rows: [...rows.map((r) => [r.at, `${r.channel} → ${ROLES[r.role as RoleId]?.name ?? r.role}`, r.question]), ...ev.map((e) => [e.at, 'event', e.action.replace('company_agents.', '').replace(/_/g, ' ')])].sort((a, b) => (a[0]! < b[0]! ? 1 : -1)).slice(0, 40).map((r) => [shortDate(r[0]!, tz) + ' ' + new Date(new Date(r[0]!).getTime() + tz * 60_000).toISOString().slice(11, 16), r[1]!, r[2]!]) },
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
  if (att.fraudOpen.length) items.push({ level: high ? 'high' : 'medium', agent: 'fraud', title: `${att.fraudOpen.length} open fraud flag(s)${high ? `, ${high} high` : ''}`, detail: att.fraudOpen.slice(0, 3).map((f) => f.rule.replace(/_/g, ' ')).join(', ') });
  if (att.receiptsNeedingAdmin || att.idleTransfersNeedingAttention) items.push({ level: 'high', agent: 'accounts', title: 'Payments waiting for a person', detail: `${att.receiptsNeedingAdmin} course receipt(s) and ${att.idleTransfersNeedingAttention} IDLE transfer(s) need a refund or release decision.` });
  if (att.refundsPending) items.push({ level: 'medium', agent: 'accounts', title: `${att.refundsPending} refund(s) in progress`, detail: 'Money owed back to customers is still on its way.' });
  const last7 = period('last_7_days', tz);
  const missing = (await paidItems(last7, 1000)).filter((i) => !i.invoice).length;
  if (missing) items.push({ level: 'info', agent: 'accounts', title: `${missing} payment(s) without an invoice (last 7 days)`, detail: 'Issued automatically with the next daily pack.' });
  if (h.dbDaysLeft != null && h.dbDaysLeft <= 30) items.push({ level: h.dbDaysLeft <= 10 ? 'high' : 'medium', agent: 'health', title: `Database plan expires in ${h.dbDaysLeft} day(s)`, detail: `Expiry ${h.dbExpiresOn}. Upgrade or back up before then.` });
  if (h.jobs.failed24h) items.push({ level: 'medium', agent: 'health', title: `${h.jobs.failed24h} background job(s) failed in 24 h`, detail: 'See Admin → Jobs.' });
  if (h.jobs.stuck) items.push({ level: 'medium', agent: 'health', title: `${h.jobs.stuck} job(s) waiting more than 15 minutes`, detail: 'The worker may be stopped or overloaded.' });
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
    text: items.length ? `${items.length} thing(s) to look at: ${items.slice(0, 3).map((i) => i.title).join('; ')}.` : 'Nothing needs your attention right now: no fraud flags, no stuck payments, no failing jobs, and revenue is not falling.',
    items, sources: ['fraud_flags', 'course_payment_receipts', 'idle_transfers', 'owner_invoices', 'jobs', 'course_payments', 'master_courses', 'daily_packs', 'settings'],
  };
}
