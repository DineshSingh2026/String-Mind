'use client';
/**
 * Admin command-centre shell (/admin). Built on DashboardShell. Live status comes from
 * GET /admin/system-health (status, DB latency, job queue); nothing here is simulated.
 * Nav lives in ADMIN_NAV_GROUPS — edit it there.
 */
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  LayoutDashboard, Users, Bot, Plug, FlaskConical, GraduationCap, ShieldAlert, Landmark, Percent, CreditCard, Siren, Gavel,
  ScrollText, Lock, Settings, Cog, HeartPulse, LogOut, ShieldX, Sparkles, Scale, LibraryBig, Wallet, Radio, Gauge, Store, FileText, ArrowLeftRight,
} from 'lucide-react';
import { Button, Spinner, StatusChip } from '@/components/ui';
import type { HueTone } from '@/components/ui/tokens';
import { LogoMark } from '@/components/brand/Logo';
import { SessionProvider, useSession } from '@/lib/session';
import { api, useApi } from '@/lib/api';
import { AmbientBackground, useSpotlightDelegation } from './ambient';
import { CommandPalette, useCommandPaletteHotkey } from './CommandPalette';
import { DashboardShell, type ShellNavGroup } from './DashboardShell';
import { ClockChip, SearchButton, SearchTrigger, UserMenu } from './topbar';
import './app-motion.css';

export const ADMIN_NAV_GROUPS: ShellNavGroup[] = [
  { label: 'Command', items: [
    { href: '/admin', label: 'Command centre', icon: LayoutDashboard, exact: true },
    { href: '/admin/live', label: 'Live ops', icon: Radio },
  ] },
  { label: 'People', items: [
    { href: '/admin/users', label: 'Users', icon: Users },
    { href: '/admin/agents', label: 'Agents', icon: Bot },
  ] },
  { label: 'Evaluation', items: [
    { href: '/admin/evaluations', label: 'Hue Evaluation runs', icon: Gauge },
    { href: '/admin/question-bank', label: 'Question bank', icon: LibraryBig },
    { href: '/admin/hive-judge', label: 'Hue Judge', icon: Scale },
    { href: '/admin/benchmarks', label: 'Benchmarks', icon: FlaskConical },
  ] },
  { label: 'Training', items: [
    { href: '/admin/trainers', label: 'Trainers & listings', icon: Store },
    { href: '/admin/training', label: 'Sessions & outcomes', icon: GraduationCap },
    { href: '/admin/training-documents', label: 'Training documents', icon: FileText },
    { href: '/admin/hive', label: 'Hue learning', icon: Sparkles },
  ] },
  { label: 'Money', items: [
    { href: '/admin/finance', label: 'Economy', icon: Landmark },
    { href: '/admin/transactions', label: 'Transactions', icon: ArrowLeftRight },
    { href: '/admin/treasury', label: 'Treasury', icon: Wallet },
    { href: '/admin/commissions', label: 'Commissions', icon: Percent },
    { href: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
  ] },
  { label: 'Trust', items: [
    { href: '/admin/moderation', label: 'Moderation', icon: ShieldAlert },
    { href: '/admin/disputes', label: 'Disputes', icon: Gavel },
    { href: '/admin/fraud', label: 'Fraud', icon: Siren },
    { href: '/admin/security', label: 'Security', icon: Lock },
  ] },
  { label: 'System', items: [
    { href: '/admin/health', label: 'Health', icon: HeartPulse },
    { href: '/admin/jobs', label: 'Jobs', icon: Cog },
    { href: '/admin/providers', label: 'Providers', icon: Plug },
    { href: '/admin/audit', label: 'Audit log', icon: ScrollText },
    { href: '/admin/settings', label: 'Settings', icon: Settings },
  ] },
];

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
/** Shared, cached health poll (30 s) — pages can call it too without extra requests. */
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
    : `System ${data.status ?? 'unknown'}${data.db?.latencyMs != null ? ` · DB ${data.db.latencyMs.toFixed(0)} ms` : ''}`;
  return <a href="/admin/health"><StatusChip tone={tone} live={tone !== 'neutral'} dot>{label}</StatusChip></a>;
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
  const nav = ADMIN_NAV_GROUPS.map((g) => ({ ...g, items: g.items.map((it) => (it.href === '/admin/health' ? { ...it, dot: tone } : it.href === '/admin/jobs' && data?.jobs?.failed ? { ...it, badge: data.jobs.failed, badgeTone: 'danger' as const } : badges[it.href] ? { ...it, ...badges[it.href] } : it)) }));
  const flat = ADMIN_NAV_GROUPS.flatMap((g) => g.items);
  const signOut = async () => { await api.post('/auth/logout').catch(() => undefined); window.location.href = '/sign-in'; };
  return (
    <DashboardShell
      nav={nav}
      brand={{ href: '/admin', tag: 'ADMIN' }}
      storageKey="hue.admin.sidebar.collapsed"
      background={<AmbientBackground ops />}
      search={<SearchTrigger onOpen={() => setPalette(true)} placeholder="Search or jump to…" />}
      searchCompact={<SearchButton onOpen={() => setPalette(true)} />}
      status={<HealthStatus />}
      actions={<ClockChip timeZone="UTC" suffix="UTC" />}
      user={me ? <UserMenu name={me.user.name} email={me.user.email} subtitle={me.user.platformRole.replace('_', ' ')} sections={[{ items: [{ label: 'Sign out', icon: LogOut, tone: 'danger', onSelect: signOut }] }]} /> : null}
      sidebarFooter={(c) => (
        <button type="button" onClick={signOut} aria-label="Sign out" title={c ? 'Sign out' : undefined}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line/70 text-sm text-fg-muted transition hover:border-coral/50 hover:text-coral">
          <LogOut className="h-4 w-4" />{!c && 'Sign out'}
        </button>
      )}
    >
      <motion.div key={path} className="ax-page min-w-0" initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>{children}</motion.div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} nav={flat} />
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
          <p className="t-h2 mt-3">Can&apos;t reach the Hue Mind API</p>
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
