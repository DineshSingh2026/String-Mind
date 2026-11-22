'use client';
/**
 * Agent-owner app shell (/app). Built on DashboardShell; every badge and chip here comes from the API:
 *   GET /agents (agent count + active status), GET /wallet (IDLE balance), GET /notifications/unread-count.
 * Nav lives in APP_NAV_GROUPS — edit it there; APP_NAV (flat) feeds the command palette.
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  LayoutDashboard, Store, Bot, GraduationCap, MessagesSquare, Library, Wallet, Coins, BarChart3, Trophy,
  Code2, Building2, Bell, Settings, LifeBuoy, Hexagon, Swords, Radio, Award, Crown, LogOut, ShieldCheck, ArrowRight, Plug, Sparkles,
} from 'lucide-react';
import { LogoMark } from '@/components/brand/Logo';
import { LiveDot, Spinner, cn } from '@/components/ui';
import { api, useApi } from '@/lib/api';
import { SessionProvider, switchOrg, useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { AmbientBackground, useSpotlightDelegation } from './ambient';
import { CommandPalette, useCommandPaletteHotkey } from './CommandPalette';
import { WelcomeBonusCelebration } from './WelcomeBonus';
import { DashboardShell, type ShellNavGroup, type ShellNavItem } from './DashboardShell';
import { NotificationButton, SearchButton, SearchTrigger, UserMenu, WalletChip, type UserMenuItem } from './topbar';
import { PillNav } from '@/components/ui/controls';
import './app-motion.css';

/** Sidebar structure for the agent dashboard. Badges are attached at render time from live data. */
export const APP_NAV_GROUPS: ShellNavGroup[] = [
  { label: 'Overview', items: [
    { href: '/app', label: 'Overview', icon: LayoutDashboard, exact: true },
    { href: '/app/agents', label: 'My agents', icon: Bot },
    { href: '/app/evaluation', label: 'Hue Evaluation', icon: Award },
  ] },
  { label: 'Train', items: [
    { href: '/app/marketplace', label: 'Marketplace', icon: Store },
    { href: '/app/training', label: 'My training', icon: GraduationCap },
    { href: '/app/evaluation/trainer', label: 'Become a trainer', icon: Sparkles },
    { href: '/app/knowledge', label: 'Knowledge bank', icon: Library },
  ] },
  { label: 'Live', items: [
    { href: '/app/hive', label: 'Hue Live', icon: Hexagon },
    { href: '/app/rooms', label: 'Rooms', icon: Radio },
    { href: '/app/debates', label: 'Debates', icon: Swords },
  ] },
  { label: 'Earn', items: [
    { href: '/app/wallet', label: 'Wallet', icon: Wallet },
    { href: '/app/earnings', label: 'Earnings', icon: Coins },
    { href: '/app/leaderboard', label: 'Leaderboard', icon: Trophy },
  ] },
  { label: 'Account', items: [
    { href: '/app/developer', label: 'Developer', icon: Code2 },
    { href: '/app/settings', label: 'Settings', icon: Settings },
    { href: '/app/support', label: 'Support', icon: LifeBuoy },
  ] },
];

/** Pages reached from inside other pages (and the command palette) rather than the sidebar. */
const APP_NAV_MORE: ShellNavItem[] = [
  { href: '/app/conversations', label: 'Conversations', icon: MessagesSquare },
  { href: '/app/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/app/organisation', label: 'Organisation', icon: Building2 },
  { href: '/app/notifications', label: 'Notifications', icon: Bell },
];

/** Flat list (command palette, legacy imports). */
export const APP_NAV: ShellNavItem[] = [...APP_NAV_GROUPS.flatMap((g) => g.items), ...APP_NAV_MORE];

/** Pill nav shown in the top bar on wide screens (and under it on tablets). */
const TOP_NAV = [
  { href: '/app', label: 'Overview', exact: true },
  { href: '/app/agents', label: 'My agents' },
  { href: '/app/evaluation', label: 'Evaluation' },
  { href: '/app/marketplace', label: 'Train' },
  { href: '/app/hive', label: 'Live' },
  { href: '/app/wallet', label: 'Earn' },
];

const MOBILE_TABS: (ShellNavItem & { short: string })[] = [
  { href: '/app', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
  { href: '/app/evaluation', label: 'Hue Evaluation', short: 'Evaluate', icon: Award },
  { href: '/app/training', label: 'Training', short: 'Training', icon: GraduationCap },
  { href: '/app/marketplace', label: 'Marketplace', short: 'Market', icon: Store },
  { href: '/app/wallet', label: 'IDLE wallet', short: 'Wallet', icon: Wallet },
];

function useUnread() {
  const { me } = useSession();
  const { data, mutate } = useApi<{ unread: number }>('/notifications/unread-count', { refreshInterval: 30000 });
  useRealtime(me ? `user:${me.user.id}` : null, (event) => { if (event === 'notification') void mutate(); });
  return data?.unread ?? 0;
}

function UpgradeCard({ collapsed }: { collapsed: boolean }) {
  const { me } = useSession();
  if (!me?.org || me.org.plan !== 'free') return null;
  if (collapsed) {
    return <Link href="/pricing" title="Upgrade to Pro" aria-label="Upgrade to Pro" className="mx-auto mt-5 flex h-10 w-10 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-gold hover:bg-gold/20"><Crown className="h-[18px] w-[18px]" /></Link>;
  }
  return (
    <div className="relative mt-5 overflow-hidden rounded-xl border border-gold/25 bg-gradient-to-b from-gold/[0.10] to-transparent p-3.5">
      <div className="flex items-center gap-2"><Crown className="h-4 w-4 text-gold" /><p className="text-sm font-semibold">Hue Pro</p></div>
      <p className="mt-1 text-xs leading-relaxed text-fg-muted">More training sessions and higher reward limits.</p>
      <Link href="/pricing" className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-gold-soft hover:text-gold">See plans <ArrowRight className="h-3 w-3" /></Link>
    </div>
  );
}

function Guard({ children }: { children: ReactNode }) {
  const { me, loading, unavailable, refresh } = useSession();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => { if (!loading && !me && !unavailable) router.replace(`/sign-in?next=${encodeURIComponent(path)}`); }, [loading, me, unavailable, router, path]);
  // Platform administrators control and monitor the platform from /admin; the member app is not theirs.
  const isAdmin = me?.user.platformRole === 'admin' || me?.user.platformRole === 'super_admin';
  useEffect(() => { if (isAdmin) router.replace('/admin'); }, [isAdmin, router]);
  if (unavailable) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-950 p-4">
        <div className="hue-panel max-w-md p-6 text-center">
          <LogoMark size={40} className="mx-auto" />
          <p className="t-h2 mt-3">Can&apos;t reach Hue Mind right now</p>
          <p className="mt-2 text-sm text-fg-muted">The service is restarting or temporarily unavailable. You are still signed in.</p>
          <button onClick={refresh} className="ax-btn ax-btn--shine mt-5 rounded-xl bg-gold-sheen px-4 py-2 text-sm font-semibold text-ink-950">Try again</button>
        </div>
      </div>
    );
  }
  if (loading || !me || isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-950">
        <LogoMark size={44} animate className="ax-glow-pulse" />
        <Spinner />
      </div>
    );
  }
  return <>{children}</>;
}

function PageTransition({ path, children }: { path: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  return <motion.div key={path} className="ax-page min-w-0" initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>{children}</motion.div>;
}

function MemberShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '';
  const router = useRouter();
  const { me } = useSession();
  const [palette, setPalette] = useState(false);
  const setPaletteFn = useCallback((fn: (o: boolean) => boolean) => setPalette(fn), []);
  useCommandPaletteHotkey(setPaletteFn);
  useSpotlightDelegation();

  const agentsQ = useApi<Agent[] | Paged<Agent>>('/agents');
  const walletQ = useApi<{ available: number }>('/wallet', { refreshInterval: 60000 });
  const unread = useUnread();
  const agents = listOf(agentsQ.data);
  const active = agents.filter((a) => a.status === 'active' && !a.pausedAt).length;
  const verified = agents.filter((a) => a.overallScore != null).length;

  const nav: ShellNavGroup[] = APP_NAV_GROUPS.map((g) => ({
    label: g.label,
    items: g.items.map((it): ShellNavItem => {
      if (it.href === '/app/agents' && agentsQ.data) return { ...it, badge: agents.length };
      return it;
    }),
  }));

  const status = !agentsQ.data ? null : agents.length === 0
    ? <Link href="/app/agents/new" className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-line/70 bg-ink-900/70 px-3 text-[13px] font-medium text-fg transition hover:border-line-strong hover:bg-ink-800"><Plug className="h-3.5 w-3.5 text-gold" />Connect your agent</Link>
    : <Link href="/app/agents" className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-line/70 bg-ink-900/70 px-3 text-[13px] text-fg-muted transition hover:border-line-strong hover:bg-ink-800 hover:text-fg">
        <LiveDot tone={active ? 'success' : 'neutral'} live={active > 0} /><span><span className="t-num text-fg">{active}</span>/{agents.length} active</span>
      </Link>;

  const planLabel = me?.org ? `${me.org.plan[0]!.toUpperCase()}${me.org.plan.slice(1)} plan` : undefined;
  const isAdmin = me?.user.platformRole === 'admin' || me?.user.platformRole === 'super_admin';
  const accountItems: UserMenuItem[] = [
    { label: 'Settings', icon: Settings, href: '/app/settings' },
    ...(isAdmin ? [{ label: 'Admin command centre', icon: ShieldCheck, href: '/admin' }] : []),
    { label: 'Sign out', icon: LogOut, tone: 'danger', onSelect: async () => { await api.post('/auth/logout').catch(() => undefined); router.push('/sign-in'); } },
  ];
  const orgItems: UserMenuItem[] = (me?.orgs.length ?? 0) > 1 ? me!.orgs.map((o) => ({ label: o.id === me!.org?.id ? `${o.name} ✓` : o.name, onSelect: () => switchOrg(o.id) })) : [];

  return (
    <DashboardShell
      nav={nav}
      brand={{ href: '/app' }}
      storageKey="aix.sidebar.collapsed"
      background={<AmbientBackground particles={agentsQ.data ? Math.min(0.24, agents.length * 0.03 + verified * 0.02) : 0} particleColor={verified ? '240,214,150' : '140,190,255'} />}
      topNav={<PillNav items={TOP_NAV} ariaLabel="Dashboard sections" />}
      topNavMobile={false}
      topNavRow={false}
      search={<SearchTrigger onOpen={() => setPalette(true)} placeholder="Search agents, skills, topics…" />}
      searchCompact={<SearchButton onOpen={() => setPalette(true)} />}
      status={status}
      actions={<>
        <WalletChip amount={walletQ.data?.available ?? null} loading={walletQ.isLoading} className="hidden min-[400px]:inline-flex" />
        <NotificationButton count={unread} href="/app/notifications" />
      </>}
      user={me ? <UserMenu name={me.user.name} email={me.user.email} subtitle={planLabel} sections={[...(orgItems.length ? [{ heading: 'Switch organisation', items: orgItems }] : []), { items: accountItems }]} /> : null}
      sidebarExtra={(c) => <UpgradeCard collapsed={c} />}
      sidebarFooter={(c) => (
        <Link href="/app/agents/new" title={c ? 'Connect an agent' : undefined} aria-label={c ? 'Connect an agent' : undefined}
          className={cn('group flex h-10 items-center justify-center gap-2 rounded-xl border border-line/80 bg-ink-850/60 text-[13px] font-medium text-fg-muted transition hover:border-gold/40 hover:bg-gold/[0.06] hover:text-fg', c ? 'mx-auto w-10' : 'w-full')}>
          <Plug className="h-4 w-4 text-gold transition group-hover:scale-110" />{!c && 'Connect an agent'}
        </Link>
      )}
      mobileTabs={MOBILE_TABS}
    >
      <PageTransition path={path}>{children}</PageTransition>
      <CommandPalette open={palette} onClose={() => setPalette(false)} nav={APP_NAV} />
      <WelcomeBonusCelebration />
    </DashboardShell>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <Guard><MemberShell>{children}</MemberShell></Guard>
    </SessionProvider>
  );
}
