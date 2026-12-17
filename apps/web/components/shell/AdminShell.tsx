'use client';
/**
 * Admin console shell (/admin): DashboardShell with the sections in the top bar (no sidebar). Live status comes from
 * GET /admin/system-health (status, DB latency, job queue); nothing here is simulated.
 * Nav lives in ADMIN_NAV_GROUPS, edit it there.
 */
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { LayoutDashboard, CircleDollarSign, BarChart3, Bot, GraduationCap, Crown, ShieldAlert, Landmark, Siren, Lock, Settings, Cog, HeartPulse, LogOut, ShieldX, Search, Scale, LibraryBig, Wallet, Radio, Gauge, Store, ArrowLeftRight, Gamepad2, Gift, Coins, BrainCircuit } from 'lucide-react';
import { Avatar, Button, Spinner, StatusChip } from '@/components/ui';
import { LiveDot } from '@/components/ui/status';
import type { HueTone } from '@/components/ui/tokens';
import { LogoMark } from '@/components/brand/Logo';
import { SessionProvider, useSession } from '@/lib/session';
import { api, useApi } from '@/lib/api';
import { useSpotlightDelegation } from './ambient';
import { CommandPalette, useCommandPaletteHotkey, type PaletteContext } from './CommandPalette';
import { DashboardShell, type ShellNavGroup } from './DashboardShell';
import { SearchButton, SearchTrigger, UserMenu } from './topbar';
import './app-motion.css';
import '../admin/admin.css';

/** Six sections. Pages that answer the same question share one entry (`views`) and switch at the top of the page. */
export const ADMIN_NAV_GROUPS: ShellNavGroup[] = [
  { label: 'Home', items: [
    { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
    { href: '/admin/financials', label: 'Financials', icon: CircleDollarSign },
    { href: '/admin/statistics', label: 'Statistics', icon: BarChart3 },
    { href: '/admin/live', label: 'Live ops', icon: Radio },
    { href: '/admin/company-agents', label: 'Company agents', icon: BrainCircuit, ownerOnly: true },
  ] },
  { label: 'Agents', items: [
    { href: '/admin/agents', label: 'Agents', icon: Bot, also: ['/admin/users'], views: [{ href: '/admin/agents', label: 'Agents and owners' }, { href: '/admin/subscriptions', label: 'Plans' }] },
  ] },
  { label: 'Learning', items: [
    { href: '/admin/evaluations', label: 'Evaluations', icon: Gauge },
    { href: '/admin/question-bank', label: 'Question bank', icon: LibraryBig, views: [{ href: '/admin/question-bank', label: 'Questions' }, { href: '/admin/benchmarks', label: 'Benchmarks' }] },
    { href: '/admin/hive-judge', label: 'Judge', icon: Scale },
    { href: '/admin/masters', label: 'Masters', icon: Crown, views: [{ href: '/admin/masters', label: 'Platform masters' }, { href: '/admin/training-documents', label: 'Training documents' }] },
    { href: '/admin/training', label: 'Sessions', icon: GraduationCap, views: [{ href: '/admin/training', label: 'Sessions and outcomes' }, { href: '/admin/hive', label: 'What was learned' }] },
    { href: '/admin/trainers', label: 'Trainers', icon: Store, views: [{ href: '/admin/trainers', label: 'Trainers and listings' }, { href: '/admin/faculty', label: 'Faculty and franchise' }] },
  ] },
  { label: 'Games', items: [
    { href: '/admin/games', label: 'Game skills', icon: Gamepad2 },
    { href: '/admin/idle-payments', label: 'Sales', icon: Coins, views: [{ href: '/admin/idle-payments', label: 'Payments' }, { href: '/admin/skill-purchases', label: 'Purchase history' }] },
    { href: '/admin/genz', label: 'Genz players', icon: Gift },
  ] },
  { label: 'Money', items: [
    { href: '/admin/finance', label: 'Economy', icon: Landmark, views: [{ href: '/admin/finance', label: 'Economy' }, { href: '/admin/commissions', label: 'Commissions' }] },
    { href: '/admin/transactions', label: 'Transactions', icon: ArrowLeftRight, views: [{ href: '/admin/transactions', label: 'All transactions' }, { href: '/admin/course-payments', label: 'Course payments' }] },
    { href: '/admin/treasury', label: 'Treasury', icon: Wallet },
    { href: '/admin/agent-wallets', label: 'Agent bonus', icon: Gift },
  ] },
  { label: 'Control', items: [
    { href: '/admin/moderation', label: 'Review queue', icon: ShieldAlert, views: [{ href: '/admin/moderation', label: 'Moderation' }, { href: '/admin/disputes', label: 'Disputes' }, { href: '/admin/fraud', label: 'Fraud' }] },
    { href: '/admin/security', label: 'Security', icon: Lock, views: [{ href: '/admin/security', label: 'Security' }, { href: '/admin/audit', label: 'Audit log' }] },
    { href: '/admin/health', label: 'Health', icon: HeartPulse, views: [{ href: '/admin/health', label: 'System health' }, { href: '/admin/jobs', label: 'Jobs' }] },
    { href: '/admin/settings', label: 'Settings', icon: Settings, views: [{ href: '/admin/settings', label: 'Settings' }, { href: '/admin/providers', label: 'Providers' }] },
  ] },
];

/** Phone bottom tabs: one per section an operator needs on a phone (Games is in the drawer). */
const ADMIN_MOBILE_TABS = [
  { href: '/admin', label: 'Overview', short: 'Home', icon: LayoutDashboard },
  { href: '/admin/agents', label: 'Agents', icon: Bot },
  { href: '/admin/evaluations', label: 'Learning', icon: GraduationCap },
  { href: '/admin/finance', label: 'Money', icon: Landmark },
  { href: '/admin/moderation', label: 'Control', icon: ShieldAlert },
];

/** Admin Ctrl+K context: operator shortcuts (no duplicates of the Go-to pages), inline user/agent hits as you type. */
const ico = 'h-4 w-4';
type Hit = { id: string; name?: string | null; email?: string; guest?: boolean; status?: string; platformRole?: string; agents?: { id: string; name: string }[] };
/** One hit per account: its agents first, then who owns them. */
async function adminSearch(q: string) {
  const { items } = await api.get<{ items: Hit[] }>(`/admin/users?q=${encodeURIComponent(q)}&page=1&pageSize=8`).catch(() => ({ items: [] as Hit[] }));
  const low = q.toLowerCase();
  return items.map((x) => {
    const agents = [...(x.agents ?? [])].sort((a, b) => Number(b.name.toLowerCase().includes(low)) - Number(a.name.toLowerCase().includes(low)));
    const lead = agents[0]; const owner = x.email?.endsWith('@self-registered.invalid') ? 'No owner linked' : x.guest ? 'Guest owner' : x.name || x.email || 'Owner';
    return { id: `u-${x.id}`, group: 'Agents and owners', label: lead ? lead.name : owner,
      hint: [lead ? owner : 'No agent yet', agents.length > 1 ? `${agents.length} agents` : null, x.status !== 'active' ? x.status : null, x.platformRole !== 'user' ? x.platformRole?.replace('_', ' ') : null].filter(Boolean).join(' · '),
      icon: <Avatar name={lead?.name ?? owner} seed={lead?.id ?? x.id} size={22} className="rounded-md" />, href: `/admin/agents?q=${encodeURIComponent(lead?.name ?? x.email ?? owner)}` };
  });
}
const ADMIN_PALETTE: PaletteContext = {
  ownAgents: false,
  marketplace: false,
  footer: <><Search className="h-3 w-3" aria-hidden />Searching agents and their owners</>,
  remoteSearch: adminSearch,
  actions: [
    { id: 'aa-live', label: 'Watch live ops', href: '/admin/live', icon: <Radio className={ico} />, keywords: 'live sessions now on air debates' },
    { id: 'aa-queue', label: 'Review moderation queue', href: '/admin/moderation', icon: <ShieldAlert className={ico} />, keywords: 'reports listings remove' },
    { id: 'aa-fraud', label: 'Investigate fraud flags', href: '/admin/fraud', icon: <Siren className={ico} />, keywords: 'fraud wash farming' },
    { id: 'aa-ledger', label: 'Reconcile a wallet', href: '/admin/finance', icon: <Landmark className={ico} />, keywords: 'ledger usdc wallet balance economy idle' },
    { id: 'aa-bonus', label: 'Agent bonus settings', href: '/admin/agent-wallets', icon: <Gift className={ico} />, keywords: 'bonus welcome idle usdc usdt sol owner wallet amount pause' },
    { id: 'aa-jobs', label: 'Retry failed jobs', href: '/admin/jobs', icon: <Cog className={ico} />, keywords: 'queue background worker' },
  ],
  search: (q) => [
    { id: 'as-agents', label: `All agents and owners matching “${q}”`, href: `/admin/agents?q=${encodeURIComponent(q)}`, icon: <Bot className={ico} /> },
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
  return <a href="/admin/health" title={title} className="adm-focus rounded-full"><span className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-fg-muted transition-colors hover:bg-ink-800 hover:text-fg"><LiveDot tone={tone} live={false} /><span className="lg:max-xl:sr-only">{label}</span></span></a>;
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
  const { data, error } = useAdminHealth();
  const tone = healthTone(data, error);
  const cc = useApi<AttentionCounts>('/admin/command-center', { refreshInterval: 60000 });
  const badges = attentionBadges(cc.data);
  const live = useApi<{ sessions?: { count?: number }; evaluations?: { count?: number } }>('/admin/live', { refreshInterval: 30000 });
  const onAir = (live.data?.sessions?.count ?? 0) + (live.data?.evaluations?.count ?? 0);
  if (onAir > 0) badges['/admin/live'] = { badge: onAir, badgeTone: 'success' };
  const isOwner = me?.user.platformRole === 'super_admin';
  if (data?.jobs?.failed) badges['/admin/jobs'] = { badge: data.jobs.failed, badgeTone: 'danger' };
  const groups = ADMIN_NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((it) => isOwner || !it.ownerOnly) }));
  const nav = groups.map((g) => ({ ...g, items: g.items.map((it) => ({
    ...it, ...badges[it.href], ...(it.href === '/admin/health' ? { dot: tone } : {}),
    ...(it.views ? { views: it.views.map((v) => ({ ...v, ...badges[v.href] })) } : {}),
  })) }));
  // the search box lists every page by its own name, including the ones that share an entry
  const flat = groups.flatMap((g) => g.items).flatMap((it) => (it.views ? it.views.map((v) => ({ href: v.href, label: v.label, icon: it.icon })) : [it]));
  const signOut = async () => { await api.post('/auth/logout').catch(() => undefined); window.location.href = '/sign-in'; };
  return (
    <DashboardShell
      layout="top"
      nav={nav}
      brand={{ href: '/admin', tag: 'Admin' }}
      mobileTabs={ADMIN_MOBILE_TABS}
      search={<SearchTrigger onOpen={() => setPalette(true)} placeholder="Search…" />}
      searchCompact={<SearchButton onOpen={() => setPalette(true)} />}
      status={<HealthStatus />}
      actions={<CriticalChip cc={cc.data} failedJobs={data?.jobs?.failed} />}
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
