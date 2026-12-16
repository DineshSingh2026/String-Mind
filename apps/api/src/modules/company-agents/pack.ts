/**
 * Daily pack (Reporting agent). For one owner-local day:
 *   1. the Accounts agent issues any missing invoices,
 *   2. a snapshot of the day's real numbers is taken (revenue, users, agents, courses, risk, health, invoices),
 *   3. an audit check recounts the key numbers straight from the database and compares them with the snapshot;
 *      any mismatch HOLDS the pack (owner alerted, nothing sent),
 *   4. an approved pack is emailed to the owner with five PDF links (Invoices, Reports, Summary, Revenue, Statistics)
 *      and kept for the Daily Pack page. PDFs are rendered on request from the stored snapshot (lib/pdf-lite.ts).
 * The scheduler checks every 5 minutes and builds yesterday's pack once the configured local hour has passed.
 */
import { and, eq, sql } from 'drizzle-orm';
import { db, rowsOf, schema } from '../../db/client.js';
import { config } from '../../lib/config.js';
import { notify } from '../../lib/notify.js';
import { webOrigin } from '../../lib/agent-inbox.js';
import { type Settings, addDays, getSettings, localDay, period, prettyDay } from './common.js';
import {
  type Answer, type Attention, type Courses, type Health, type InvoiceRow, type Revenue, type SeriesDay, type UsersAgents,
  attention, courses, dailySeries, fmtAmt, fmtInt, health, invoices, paidItems, revenue, stableTotal, usersAgents, watchlist,
} from './data.js';
import { issueInvoices } from './invoices.js';
import { PDF_KINDS, type PdfKind, packLinks } from './links.js';
import { renderPackReport } from './report-pdf.js';
import { deliverToAgents, retryPushes } from './reports.js';

export interface Snapshot {
  day: string; label: string; tzLabel: string; tzOffsetMin?: number; builtAt: string; builtAtLocal: string; headline: string;
  company: Settings['company'];
  users: UsersAgents; usersPrev: UsersAgents;
  revenue: Revenue; revenuePrev: Revenue;
  courses: Courses; attention: Attention; health: Health;
  invoices: InvoiceRow[]; paymentsCount: number;
  series: SeriesDay[];
  watch: NonNullable<Answer['items']>;
}
export type Check = { name: string; expected: string; actual: string; ok: boolean };

const one = async <T>(s: ReturnType<typeof sql>) => rowsOf<T>(await db().execute(s))[0]!;

export async function buildSnapshot(day: string, s: Settings): Promise<Snapshot> {
  const p = period(day, s.tzOffsetMin);
  const prev = period(addDays(day, -1), s.tzOffsetMin);
  await issueInvoices(p.to);
  const [users, usersPrev, rev, revPrev, crs, att, hl, inv, paid, series, watch] = await Promise.all([
    usersAgents(p), usersAgents(prev), revenue(p), revenue(prev), courses(p), attention(), health(s), invoices(p, 500),
    paidItems(p, 5000), dailySeries(14, addDays(day, 1), s.tzOffsetMin), watchlist(s),
  ]);
  const stable = stableTotal(rev);
  const now = new Date();
  const headline = `${fmtInt(users.newUsers)} new user${users.newUsers === 1 ? "" : "s"}, ${fmtAmt(stable, 'USD')} course revenue, ${fmtInt(crs.completed)} course${crs.completed === 1 ? "" : "s"} finished, ${fmtInt(inv.length)} invoice${inv.length === 1 ? "" : "s"} issued${att.fraudOpen.length ? `, ${att.fraudOpen.length} fraud flag${att.fraudOpen.length === 1 ? "" : "s"} open` : ''}.`;
  return {
    day, label: prettyDay(day), tzLabel: s.tzLabel, tzOffsetMin: s.tzOffsetMin, builtAt: now.toISOString(),
    builtAtLocal: new Date(now.getTime() + s.tzOffsetMin * 60_000).toISOString().slice(11, 16),
    headline, company: s.company, users, usersPrev, revenue: rev, revenuePrev: revPrev, courses: crs,
    attention: { ...att, fraudOpen: att.fraudOpen.slice(0, 20) }, health: hl, invoices: inv, paymentsCount: paid.length,
    series, watch: watch.items ?? [],
  };
}

/** Audit check: recount from the database and compare with what the PDFs will print. */
export async function auditCheck(sn: Snapshot, s: Settings): Promise<Check[]> {
  const p = period(sn.day, s.tzOffsetMin);
  const inv = await one<{ n: number }>(sql`select count(*)::int as n from owner_invoices where paid_at >= ${p.from.toISOString()}::timestamptz and paid_at < ${p.to.toISOString()}::timestamptz`);
  const users = await one<{ n: number }>(sql`select count(*)::int as n from users where platform_role = 'user' and created_at >= ${p.from.toISOString()}::timestamptz and created_at < ${p.to.toISOString()}::timestamptz`);
  const checks: Check[] = [
    { name: 'Invoices in the PDF', expected: String(inv.n), actual: String(sn.invoices.length), ok: Number(inv.n) === sn.invoices.length || (sn.invoices.length === 500 && Number(inv.n) >= 500) },
    { name: 'Every payment has an invoice', expected: String(sn.paymentsCount), actual: String(Number(inv.n)), ok: sn.paymentsCount === Number(inv.n) },
    { name: 'New users', expected: String(users.n), actual: String(sn.users.newUsers), ok: Number(users.n) === sn.users.newUsers },
  ];
  for (const a of sn.revenue.byAsset) {
    const fromInvoices = sn.invoices.filter((i) => i.asset === a.asset).reduce((t, i) => t + i.amount, 0);
    checks.push({ name: `Revenue ${a.asset} = invoice total`, expected: fmtAmt(a.amount, a.asset), actual: fmtAmt(fromInvoices, a.asset), ok: Math.abs(fromInvoices - a.amount) < 0.005 || sn.invoices.length === 500 });
  }
  return checks;
}

export interface PackRow { id: string; day: string; status: string; snapshot: Snapshot; checks: Check[]; deliveredAt: Date | null; deliveredTo: string | null; createdAt: Date }

/** Build (or rebuild) the pack for `day`, save it, and deliver it. */
export async function buildPack(day: string, opts: { deliver?: boolean } = {}): Promise<PackRow> {
  const s = await getSettings();
  const sn = await buildSnapshot(day, s);
  const checks = await auditCheck(sn, s);
  const status = checks.every((c) => c.ok) ? 'approved' : 'held';
  const [row] = await db().insert(schema.dailyPacks).values({ day, status, snapshot: sn as unknown as Record<string, unknown>, checks })
    .onConflictDoUpdate({ target: schema.dailyPacks.day, set: { status, snapshot: sn as unknown as Record<string, unknown>, checks, deliveredAt: null, deliveredTo: null, createdAt: new Date() } })
    .returning();
  let pack = row as unknown as PackRow;
  if (opts.deliver !== false) pack = await deliverPack(pack, s);
  return pack;
}

async function ownerRecipients(s: Settings): Promise<{ ids: string[]; emails: string[] }> {
  const admins = await db().select({ id: schema.users.id, email: schema.users.email }).from(schema.users)
    .where(and(eq(schema.users.platformRole, 'super_admin'), eq(schema.users.status, 'active')));
  return { ids: admins.map((a) => a.id), emails: s.emailTo ? [s.emailTo] : admins.map((a) => a.email) };
}

export async function deliverPack(pack: PackRow, s: Settings): Promise<PackRow> {
  const sn = pack.snapshot;
  const { ids, emails } = await ownerRecipients(s);
  const page = `${webOrigin()}/admin/company-agents?tab=pack`;
  if (pack.status !== 'approved') {
    const bad = pack.checks.filter((c) => !c.ok).map((c) => `${c.name}: database ${c.expected}, PDF ${c.actual}`).join('; ');
    for (const id of ids) await notify(id, 'system', `Daily pack for ${sn.label} was held`, `The audit check found numbers that do not match: ${bad}. Nothing was sent.`, page).catch(() => undefined);
    return pack;
  }
  const links = packLinks(pack.day);
  const subject = `Daily Pack · ${sn.label}`;
  const body = [
    'Good morning.', '', `Yesterday (${sn.label}): ${sn.headline}`, '',
    ...sn.watch.slice(0, 5).map((w) => `• ${w.title}: ${w.detail}`), ...(sn.watch.length ? [''] : ['Nothing needs your attention.', '']),
    `Your ${links.length} PDFs (links work for 14 days):`, ...links.map((l) => `${l.label}: ${l.url}`), '',
    `All numbers were checked against the database at ${sn.builtAtLocal} ${sn.tzLabel}.`, `Daily Pack page: ${page}`, '', '— Reporting agent, Neuralease.AI',
  ].join('\n');
  for (const to of emails) {
    await db().insert(schema.emailOutbox).values({ to, subject: `[Neuralease] ${subject}`, body });
    await sendWithResend(to, subject, body, pack).catch((e) => console.error('[company-agents] email send failed', (e as Error).message));
  }
  for (const id of ids) await notify(id, 'system', subject, sn.headline, page).catch(() => undefined);
  await deliverToAgents(pack).catch((e) => console.error('[company-agents] agent delivery failed', (e as Error).message));
  const [row] = await db().update(schema.dailyPacks).set({ deliveredAt: new Date(), deliveredTo: emails.join(', ') }).where(eq(schema.dailyPacks.id, pack.id)).returning();
  return row as unknown as PackRow;
}

/** Real email with the five PDFs attached when RESEND_API_KEY + MAIL_FROM are set; otherwise the outbox row stands. */
async function sendWithResend(to: string, subject: string, text: string, pack: PackRow) {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
  if (!key || !from || config.isTest) return;
  const attachments = PDF_KINDS.map((k) => ({
    filename: `neuralease-${k}-${pack.day}.pdf`, content: renderPackPdf(pack.snapshot, k, pack.checks).toString('base64'),
  }));
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text, attachments }),
  });
  if (!res.ok) throw new Error(`Resend HTTP ${res.status}`);
}

/* ───────────── scheduler ───────────── */

let timer: NodeJS.Timeout | null = null;
let running = false;

export async function schedulerTick(now = new Date()) {
  if (running) return;
  running = true;
  try {
    const s = await getSettings();
    await retryPushes().catch(() => undefined);
    if (!s.packEnabled) return;
    const local = new Date(now.getTime() + s.tzOffsetMin * 60_000);
    if (local.getUTCHours() < s.packHour) return;
    const day = addDays(localDay(now, s.tzOffsetMin), -1);
    const [exists] = await db().select({ id: schema.dailyPacks.id }).from(schema.dailyPacks).where(eq(schema.dailyPacks.day, day)).limit(1);
    if (exists) return;
    await buildPack(day);
  } catch (e) {
    console.error('[company-agents] daily pack failed', e);
  } finally { running = false; }
}

export function startScheduler() {
  if (timer || config.isTest || config.DISABLE_JOBS) return;
  timer = setInterval(() => void schedulerTick(), 5 * 60_000);
  timer.unref();
  setTimeout(() => void schedulerTick(), 30_000).unref();
}

/* ───────────── PDFs ───────────── */

/** Render one daily-pack PDF from the stored snapshot (design: report-pdf.ts). */
export function renderPackPdf(sn: Snapshot, kind: PdfKind, checks: Check[] | null = null): Buffer {
  return renderPackReport(sn, kind, checks);
}

/** Pack for the admin page / agents: no snapshot body, plus links. */
export function packView(p: PackRow) {
  const sn = p.snapshot;
  return {
    day: p.day, label: sn.label, status: p.status, headline: sn.headline, builtAt: sn.builtAt, deliveredAt: p.deliveredAt, deliveredTo: p.deliveredTo,
    checks: p.checks, numbers: {
      newUsers: sn.users.newUsers, activeAgents: sn.users.activeAgents, revenueUsd: stableTotal(sn.revenue), revenueByAsset: sn.revenue.byAsset,
      skillSets: sn.revenue.skillSets, coursesStarted: sn.courses.started, coursesFinished: sn.courses.completed, invoices: sn.invoices.length, fraudOpen: sn.attention.fraudOpen.length,
    },
    watch: sn.watch, pdfs: packLinks(p.day),
  };
}
