'use client';
/**
 * Admin command-centre shell (/admin). Built on DashboardShell. Live status comes from
 * GET /admin/system-health (status, DB latency, job queue); nothing here is simulated.
 * Nav lives in ADMIN_NAV_GROUPS, edit it there.
 */
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { LayoutDashboard, Users, Bot, Plug, FlaskConical, GraduationCap, Crown, ShieldAlert, Landmark, Percent, CreditCard, Siren, Gavel, ScrollText, Lock, Settings, Cog, HeartPulse, LogOut, ShieldX, Search, Sparkles, Scale, LibraryBig, Wallet, Radio, Gauge, Store, FileText, ArrowLeftRight, CircleDollarSign, Gamepad2, Gift, Network, Coins, BrainCircuit } from 'lucide-react';
import { Avatar, Button, Spinner, StatusChip } from '@/components/ui';
import type { HueTone } from '@/components/ui/tokens';
import { LogoMark } from '@/components/brand/Logo';
import { SessionProvider, useSession } from '@/lib/session';
import { api, useApi } from '@/lib/api';
import { useSpotlightDelegation } from './ambient';
import { CommandPalette, useCommandPaletteHotkey, type PaletteContext } from './CommandPalette';
import { DashboardShell, type ShellNavGroup } from './DashboardShell';
import { ClockChip, SearchButton, SearchTrigger, UserMenu } from './topbar';
import './app-motion.css';
import '../admin/admin.css';

export const ADMIN_NAV_GROUPS: ShellNavGroup[] = [
  { label: 'Home', icon: LayoutDashboard, items: [
    { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
    { href: '/admin/company-agents', label: 'Company Agents', icon: BrainCircuit, ownerOnly: true },
    { href: '/admin/live', label: 'Live ops', icon: Radio },
  ] },
  { label: 'People', icon: Users, items: [
    { href: '/admin/users', label: 'Users', icon: Users },
    { href: '/admin/agents', label: 'Agents', icon: Bot },
  ] },
  { label: 'Evaluation', icon: Gauge, items: [
    { href: '/admin/evaluations', label: 'Neuralease Evaluation runs', icon: Gauge },
    { href: '/admin/question-bank', label: 'Question bank', icon: LibraryBig },
    { href: '/admin/hive-judge', label: 'Neuralease Judge', icon: Scale },
    { href: '/admin/benchmarks', label: 'Benchmarks', icon: FlaskConical },
  ] },
  { label: 'Training', icon: GraduationCap, items: [
    { href: '/admin/masters', label: 'Platform masters', icon: Crown },
    { href: '/admin/trainers', label: 'Trainers & listings', icon: Store },
    { href: '/admin/faculty', label: 'Faculty & franchise', icon: Network },
    { href: '/admin/training', label: 'Sessions & outcomes', icon: GraduationCap },
    { href: '/admin/training-documents', label: 'Training documents', icon: FileText },
    { href: '/admin/hive', label: 'Neuralease learning', icon: Sparkles },
  ] },
  { label: 'Money', icon: Landmark, items: [
    { href: '/admin/finance', label: 'Economy', icon: Landmark },
    { href: '/admin/transactions', label: 'Transactions', icon: ArrowLeftRight },
    { href: '/admin/treasury', label: 'Treasury', icon: Wallet },
    { href: '/admin/course-payments', label: 'Course payments', icon: CircleDollarSign },
    { href: '/admin/games', label: 'Game skills', icon: Gamepad2 },
    { href: '/admin/genz', label: 'Genz players', icon: Gift },
    { href: '/admin/idle-payments', label: 'Skill set payments', icon: Coins },
    { href: '/admin/skill-purchases', label: 'Purchase history', icon: ScrollText },
    { href: '/admin/agent-wallets', label: 'Agent wallets', icon: Wallet },
    { href: '/admin/commissions', label: 'Commissions', icon: Percent },
    { href: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
  ] },
  { label: 'Trust & safety', icon: ShieldAlert, items: [
    { href: '/admin/moderation', label: 'Moderation', icon: ShieldAlert },
    { href: '/admin/disputes', label: 'Disputes', icon: Gavel },
    { href: '/admin/fraud', label: 'Fraud', icon: Siren },
    { href: '/admin/security', label: 'Security', icon: Lock },
  ] },
  { label: 'System', icon: Cog, items: [
    { href: '/admin/health', label: 'Health', icon: HeartPulse },
    { href: '/admin/jobs', label: 'Jobs', icon: Cog },
    { href: '/admin/providers', label: 'Providers', icon: Plug },
    { href: '/admin/audit', label: 'Audit log', icon: ScrollText },
    { href: '/admin/settings', label: 'Settings', icon: Settings },
  ] },
];

/** Phone bottom tabs (spec J): the five places an operator checks from a phone. Everything else is in the drawer. */
const ADMIN_MOBILE_TABS = [
  { href: '/admin', label: 'Overview', short: 'Home', icon: LayoutDashboard, exact: true },
  { href: '/admin/live', label: 'Live ops', short: 'Live', icon: Radio },
  { href: '/admin/agents', label: 'Agents', icon: Bot },
  { href: '/admin/finance', label: 'Economy', short: 'Money', icon: Landmark },
  { href: '/admin/health', label: 'Health', icon: HeartPulse },
];

/** Admin Ctrl+K context: operator shortcuts (no duplicates of the Go-to pages), inline user/agent hits as you type. */
const ico = 'h-4 w-4';
type Hit = { id: string; name?: string | null; email?: string; status?: string; platformRole?: string; orgName?: string; overallScore?: number | null; health?: string };
async function adminSearch(q: string) {
  const qs = `q=${encodeURIComponent(q)}&page=1&pageSize=5`;
  const [u, a] = await Promise.all([
    api.get<{ items: Hit[] }>(`/admin/users?${qs}`).catch(() => ({ items: [] as Hit[] })),
    api.get<{ items: Hit[] }>(`/admin/agents?${qs}`).catch(() => ({ items: [] as Hit[] })),
  ]);
  return [
    ...u.items.map((x) => ({ id: `u-${x.id}`, group: 'Users', label: x.name || x.email || 'User', hint: [x.email, x.status !== 'active' ? x.status : null, x.platformRole !== 'user' ? x.platformRole?.replace('_', ' ') : null].filter(Boolean).join(' · '),
      icon: <Avatar person name={x.name ?? x.email ?? '?'} size={22} className="rounded-full" />, href: `/admin/users?q=${encodeURIComponent(x.email ?? x.name ?? '')}` })),
    ...a.items.map((x) => ({ id: `g-${x.id}`, group: 'Agents', label: x.name || 'Agent', hint: [x.orgName, x.status !== 'active' ? x.status : x.health, x.overallScore != null ? `score ${Number.isInteger(x.overallScore) ? x.overallScore : x.overallScore.toFixed(1)}` : null].filter(Boolean).join(' · '),
      icon: <Avatar name={x.name ?? '?'} seed={x.id} size={22} className="rounded-md" />, href: `/admin/agents?q=${encodeURIComponent(x.name ?? '')}` })),
  ];
}
const ADMIN_PALETTE: PaletteContext = {
  ownAgents: false,
  marketplace: false,
  footer: <><Search className="h-3 w-3" aria-hidden />Searching users and agents</>,
  remoteSearch: adminSearch,
  actions: [
    { id: 'aa-live', label: 'Watch live ops', href: '/admin/live', icon: <Radio className={ico} />, keywords: 'live sessions now on air debates' },
    { id: 'aa-queue', label: 'Review moderation queue', href: '/admin/moderation', icon: <ShieldAlert className={ico} />, keywords: 'reports listings remove' },
    { id: 'aa-fraud', label: 'Investigate fraud flags', href: '/admin/fraud', icon: <Siren className={ico} />, keywords: 'fraud wash farming' },
    { id: 'aa-ledger', label: 'Reconcile a wallet', href: '/admin/finance', icon: <Landmark className={ico} />, keywords: 'ledger usdc wallet balance economy idle' },
    { id: 'aa-jobs', label: 'Retry failed jobs', href: '/admin/jobs', icon: <Cog className={ico} />, keywords: 'queue background worker' },
  ],
  search: (q) => [
    { id: 'as-users', label: `All users matching “${q}”`, href: `/admin/users?q=${encodeURIComponent(q)}`, icon: <Users className={ico} /> },
    { id: 'as-agents', label: `All agents matching “${q}”`, href: `/admin/agents?q=${encodeURIComponent(q)}`, icon: <Bot className={ico} /> },
  ],
};

/** Live attention counts for nav badges (shares the command-centre poll). */
type AttentionCounts = { attention?: { disputes?: number; fraudFlags?: number; highSeverityFraud?: number; reports?: number; listingsUnderReview?: number; humanReview?: number; reconciliation?: number } };
function attentionBadges(cc: AttentionCounts | undefined): Record<string, { badge: number; badgeTone: HueTone }> {
  const a = cc?.attention; if (!a) return {};
  const out: Record<string, { badge: number; badgeTone: HueTone }> = {};
  const put = (href: string, n: number | undefined, tone: HueTone) => { if (n && n > 0) out[href] = { badge: n, badgeTone: tone }; };
  put('/admin/disputes', a.disputes, 'danger');
  put('/admin/fraud', a.fraudFlags, a.highSeverityFraud ? 'danger' : 'warning');
  put('/admin/moderation', (a.reports ?? 0) + (a.listingsUnderReview ?? 0), 'warning');
  put('/admin/benchmarks', a.humanReview, 'warning');
  put('/admin/finance', a.reconciliation, 'danger');
  return out;
}

export type AdminHealth = { status?: string; db?: { ok?: boolean; latencyMs?: number }; jobs?: { failed?: number; queued?: number; running?: number } };
/** Shared, cached health poll (30 s), pages can call it too without extra requests. */
export function useAdminHealth() { return useApi<AdminHealth>('/admin/system-health', { refreshInterval: 30000 }); }
export function healthTone(h: AdminHealth | undefined, error?: unknown): HueTone {
  if (error) return 'danger';
  if (!h) return 'neutral';
  if (h.status === 'ok' && h.db?.ok !== false) return h.jobs?.failed ? 'warning' : 'success';
  return h.status === 'degraded' ? 'warning' : 'danger';
}

function HealthStatus() {
  const { data, error } = useAdminHealth();
  const tone = healthTone(data, error);
  const failed = data?.jobs?.failed ?? 0;
  const label = error ? 'API unreachable' : !data ? 'Checking…'
    : failed ? `${failed} failed job${failed === 1 ? '' : 's'}`
    : data.status === 'ok' ? 'Operational' : `System ${data.status ?? 'unknown'}`;
  const title = data?.db?.latencyMs != null ? `Database ${data.db.latencyMs.toFixed(0)} ms · open Health` : 'Open Health';
  return <a href="/admin/health" title={title} className="adm-focus rounded-full"><StatusChip tone={tone} live={tone !== 'neutral'} dot>{label}</StatusChip></a>;
}

/** Coral pulsing "N critical" pill (disputes, high-severity fraud, ledger mismatches, failed jobs); amber "N to review" otherwise; hidden when clear. */
function CriticalChip({ cc, failedJobs }: { cc?: AttentionCounts; failedJobs?: number }) {
  const a = cc?.attention; if (!a) return null;
  const critical = (a.disputes ?? 0) + (a.highSeverityFraud ?? 0) + (a.reconciliation ?? 0) + (failedJobs ?? 0);
  const review = (a.reports ?? 0) + (a.listingsUnderReview ?? 0) + (a.humanReview ?? 0) + Math.max(0, (a.fraudFlags ?? 0) - (a.highSeverityFraud ?? 0));
  if (!critical && !review) return null;
  const crit = critical > 0;
  return (
    <a href="/admin#attention" title={crit ? 'Critical items need a decision' : 'Items waiting for review'} className="adm-focus hidden rounded-full sm:inline-flex">
      <StatusChip tone={crit ? 'danger' : 'warning'} live dot>{crit ? `${critical} critical` : `${review} to review`}</StatusChip>
    </a>
  );
}

function AdminFrame({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const path = usePathname() ?? '';
  const reduce = useReducedMotion();
  const [palette, setPalette] = useState(false);
  const setPaletteFn = useCallback((fn: (o: boolean) => boolean) => setPalette(fn), []);
  useCommandPaletteHotkey(setPaletteFn);
  useSpotlightDelegation();
  // Keep the active nav item clear of the sidebar's bottom fade (deep links like Treasury / Audit log / Settings).
  useEffect(() => {
    const t = setTimeout(() => document.querySelector<HTMLElement>("aside[aria-label='Sidebar'] a[aria-current='page']")?.scrollIntoView({ block: 'nearest' }), 150);
    return () => clearTimeout(t);
  }, [path]);
  const { data, error } = useAdminHealth();
  const tone = healthTone(data, error);
  const cc = useApi<AttentionCounts>('/admin/command-center', { refreshInterval: 60000 });
  const badges = attentionBadges(cc.data);
  const live = useApi<{ sessions?: { count?: number }; evaluations?: { count?: number } }>('/admin/live', { refreshInterval: 30000 });
  const onAir = (live.data?.sessions?.count ?? 0) + (live.data?.evaluations?.count ?? 0);
  if (onAir > 0) badges['/admin/live'] = { badge: onAir, badgeTone: 'success' };
  const isOwner = me?.user.platformRole === 'super_admin';
  const nav = ADMIN_NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((it) => isOwner || !it.ownerOnly).map((it) => (it.href === '/admin/health' ? { ...it, dot: tone } : it.href === '/admin/jobs' && data?.jobs?.failed ? { ...it, badge: data.jobs.failed, badgeTone: 'danger' as const } : badges[it.href] ? { ...it, ...badges[it.href] } : it)) }));
  const flat = ADMIN_NAV_GROUPS.flatMap((g) => g.items).filter((it) => isOwner || !it.ownerOnly);
  const signOut = async () => { await api.post('/auth/logout').catch(() => undefined); window.location.href = '/sign-in'; };
  return (
    <DashboardShell
      nav={nav}
      brand={{ href: '/admin', tag: 'ADMIN', full: true }}
      storageKey="hue.admin.sidebar.collapsed"
      mobileTabs={ADMIN_MOBILE_TABS}
      search={<SearchTrigger onOpen={() => setPalette(true)} placeholder="Search or jump to…" />}
      searchCompact={<SearchButton onOpen={() => setPalette(true)} />}
      status={<HealthStatus />}
      actions={<div className="flex items-center gap-2"><CriticalChip cc={cc.data} failedJobs={data?.jobs?.failed} /><div className="hidden sm:block"><ClockChip timeZone="UTC" suffix="UTC" /></div></div>}
      user={me ? <UserMenu name={me.user.name} email={me.user.email} subtitle={me.user.platformRole.replace('_', ' ')} sections={[{ items: [{ label: 'Sign out', icon: LogOut, tone: 'danger', onSelect: signOut }] }]} /> : null}
    >
      <motion.div key={path} className="ax-page adm-scope min-w-0" initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>{children}</motion.div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} nav={flat} context={ADMIN_PALETTE} />
    </DashboardShell>
  );
}

function Guarded({ children }: { children: ReactNode }) {
  const { me, loading, unavailable, refresh } = useSession();
  const path = usePathname() ?? '/admin';
  const router = useRouter();
  useEffect(() => { if (!loading && !me && !unavailable) router.replace(`/sign-in?next=${encodeURIComponent(path)}`); }, [loading, me, unavailable, router, path]);
  if (unavailable) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 p-4">
        <div className="hue-panel max-w-md p-6 text-center">
          <LogoMark size={40} className="mx-auto" />
          <p className="t-h2 mt-3">Can&apos;t reach the Neuralease API</p>
          <p className="mt-2 text-sm text-fg-muted">The service is restarting or temporarily unavailable.</p>
          <Button variant="primary" className="mt-5" onClick={refresh}>Try again</Button>
        </div>
      </div>
    );
  }
  if (loading || !me) return <div className="flex min-h-screen items-center justify-center bg-ink-950"><Spinner /></div>;
  if (me.user.platformRole !== 'admin' && me.user.platformRole !== 'super_admin') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 p-6">
        <div className="hue-panel max-w-md p-8 text-center">
          <ShieldX className="mx-auto h-10 w-10 text-danger-soft" />
          <p className="mt-3 font-mono text-xs text-fg-subtle">403 · FORBIDDEN</p>
          <h1 className="t-h2 mt-1">Administrator access required</h1>
          <p className="mt-2 text-sm text-fg-muted">Your account ({me.user.email}) does not have a platform admin role. This attempt may be recorded in the audit log.</p>
          <Button className="mt-6" variant="primary" href="/app">Go to your dashboard</Button>
        </div>
      </div>
    );
  }
  return <AdminFrame>{children}</AdminFrame>;
}

/** Drop-in admin layout: `export default function AdminLayout({ children }) { return <AdminShell>{children}</AdminShell>; }` */
export function AdminShell({ children }: { children: ReactNode }) {
  return <SessionProvider><Guarded>{children}</Guarded></SessionProvider>;
}
