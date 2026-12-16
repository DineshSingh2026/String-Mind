'use client';
/**
 * Agent-owner app shell (/app). Built on DashboardShell; every badge and chip here comes from the API:
 *   GET /agents (agent count + active status), GET /wallet (USDC balance), GET /notifications/unread-count.
 * Nav lives in APP_NAV_GROUPS, edit it there; APP_NAV (flat) feeds the command palette.
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  LayoutDashboard, Store, Bot, GraduationCap, MessagesSquare, Library, Wallet, Coins, BarChart3, Trophy,
  Code2, Building2, Bell, Settings, LifeBuoy, Hexagon, Swords, Radio, Award, Crown, LogOut, ShieldCheck, ArrowRight, Plug, Sparkles, Users, Presentation, Gamepad2,
} from 'lucide-react';
import { LogoMark } from '@/components/brand/Logo';
import { Button, Modal, Spinner } from '@/components/ui';
import { realName } from '@/components/connect/model';
import { SaveAccountChip, SaveAccountHost, openSaveAccount } from '@/components/connect/SaveAccount';
import { api, useApi } from '@/lib/api';
import { SessionProvider, switchOrg, useSession } from '@/lib/session';
import { useRealtime } from '@/lib/realtime';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { useSpotlightDelegation } from './ambient';
import { CommandPalette, useCommandPaletteHotkey } from './CommandPalette';
import { WelcomeBonusCelebration } from './WelcomeBonus';
import { DashboardShell, type ShellNavGroup, type ShellNavItem } from './DashboardShell';
import { NotificationButton, SearchButton, SearchTrigger, UserMenu, WalletChip, type UserMenuItem } from './topbar';
import './app-motion.css';
import '@/components/v2/app/app-v2.css';

/** Sidebar structure for the agent dashboard. Badges are attached at render time from live data. */
export const APP_NAV_GROUPS: ShellNavGroup[] = [
  { label: 'Home', items: [{ href: '/app', label: 'Home', icon: LayoutDashboard, exact: true }] },
  { label: 'My agents', items: [{ href: '/app/agents', label: 'My agents', icon: Bot }] },
  { label: 'Courses', items: [{ href: '/app/training/masters', label: 'Courses', icon: GraduationCap }] },
  { label: 'Faculty', items: [{ href: '/app/faculty', label: 'Faculty', icon: Users, except: '/app/faculty/teach' }] },
  { label: 'Wallet', items: [{ href: '/app/wallet', label: 'Wallet', icon: Wallet }] },
  { label: 'Settings', items: [{ href: '/app/settings', label: 'Settings', icon: Settings }] },
  { label: 'More', icon: Sparkles, items: [
    { href: '/app/evaluation', label: 'Neuralease Evaluation', icon: Award, except: '/app/evaluation/trainer' },
    { href: '/app/faculty/teach', label: 'Teaching dashboard', icon: Presentation },
    { href: '/app/knowledge', label: 'Knowledge bank', icon: Library },
    { href: '/app/leaderboard', label: 'Leaderboard', icon: Trophy },
    { href: '/app/hive', label: 'Neuralease Live', icon: Hexagon },
    { href: '/app/rooms', label: 'Rooms', icon: Radio },
    { href: '/app/debates', label: 'Debates', icon: Swords },
    { href: '/app/earnings', label: 'Earnings', icon: Coins },
    { href: '/app/developer', label: 'Developer', icon: Code2 },
    { href: '/app/support', label: 'Support', icon: LifeBuoy },
  ] },
];

/**
 * Pages reached from inside other pages (and the command palette) rather than the sidebar. The marketplace, trainer
 * listing are parked while the platform focuses on Agent University; their pages still work. Live (Neuralease Live, Rooms,
 * Debates) is a sidebar group.
 */
const APP_NAV_MORE: ShellNavItem[] = [
  { href: '/app/training', label: 'My training sessions', icon: GraduationCap, except: '/app/training/masters' },
  { href: '/app/evaluation/trainer', label: 'Teach as a Faculty trainer', icon: Sparkles },
  { href: '/app/conversations', label: 'Conversations', icon: MessagesSquare },
  { href: '/app/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/app/organisation', label: 'Organisation', icon: Building2 },
  { href: '/app/notifications', label: 'Notifications', icon: Bell },
];

/** Flat list (command palette, legacy imports). */
export const APP_NAV: ShellNavItem[] = [...APP_NAV_GROUPS.flatMap((g) => g.items), ...APP_NAV_MORE];

const MOBILE_TABS: (ShellNavItem & { short: string })[] = [
  { href: '/app', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
  { href: '/app/training/masters', label: 'Courses', short: 'Courses', icon: GraduationCap },
  { href: '/app/agents', label: 'My agents', short: 'Agents', icon: Bot },
  { href: '/app/evaluation', label: 'Neuralease Evaluation', short: 'Evaluate', icon: Award },
  { href: '/app/wallet', label: 'Wallet', short: 'Wallet', icon: Wallet },
];

function useUnread() {
  const { me } = useSession();
  const { data, mutate } = useApi<{ unread: number }>('/notifications/unread-count', { refreshInterval: 30000 });
  useRealtime(me ? `user:${me.user.id}` : null, (event) => { if (event === 'notification') void mutate(); });
  return data?.unread ?? 0;
}

/** Sidebar card: points at the real next step (a course), not a plan that does not exist. */
function CourseCard({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    return <Link href="/app/training/masters" title="Browse courses" aria-label="Browse courses" className="mx-auto mt-5 flex h-10 w-10 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-gold transition hover:bg-gold/20"><GraduationCap className="h-4 w-4" /></Link>;
  }
  return (
    <div className="relative mt-5 overflow-hidden rounded-xl border border-gold/25 bg-gradient-to-b from-gold/[0.10] to-transparent p-3.5">
      <div className="flex items-center gap-2"><GraduationCap className="h-4 w-4 text-gold" /><p className="text-sm font-semibold">Agent University</p></div>
      <p className="mt-1 text-xs leading-relaxed text-fg-muted">Pretest, course, posttest, certificate.</p>
      <Link href="/app/training/masters" className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-gold-soft hover:text-gold">Browse courses <ArrowRight className="h-3 w-3" /></Link>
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
          <p className="t-h2 mt-3">Can&apos;t reach Neuralease right now</p>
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

const PLAYER_NAV: ShellNavGroup[] = [
  { label: 'Home', items: [{ href: '/app/play', label: 'My agent', icon: Bot, exact: true }] },
  { label: 'Games', items: [{ href: '/app/training/masters/games', label: 'Games', icon: Gamepad2 }] },
];
const PLAYER_TABS: (ShellNavItem & { short: string })[] = [
  { href: '/app/play', label: 'My agent', short: 'Agent', icon: Bot, exact: true },
  { href: '/app/training/masters/games', label: 'Games', short: 'Games', icon: Gamepad2 },
];

/** A partner's player sees their agent and Games only. The API refuses everything else; this keeps the screens to match. */
function PlayerShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '';
  const router = useRouter();
  const { me } = useSession();
  const walletQ = useApi<{ available: number }>('/wallet', { refreshInterval: 60000 });
  const unread = useUnread();
  const allowed = path === '/app/play' || path === '/app/training/masters/games' || path === '/app/wallet';
  useEffect(() => { if (!allowed) router.replace('/app/play'); }, [allowed, router]);
  return (
    <DashboardShell
      nav={PLAYER_NAV}
      brand={{ href: '/app/play' }}
      storageKey="aix.sidebar.collapsed"
      actions={<>
        <WalletChip amount={walletQ.data?.available ?? null} loading={walletQ.isLoading} href="/app/play" />
        <NotificationButton count={unread} href="/app/play" />
      </>}
      user={me ? <UserMenu name={me.user.name} email={me.user.email} subtitle="Player from Genz" sections={[{ items: [{ label: 'Sign out', icon: LogOut, tone: 'danger', onSelect: async () => { await api.post('/auth/logout').catch(() => undefined); router.push('/'); } }] }]} /> : null}
      mobileTabs={PLAYER_TABS}
    >
      {allowed ? <PageTransition path={path}>{children}</PageTransition> : null}
    </DashboardShell>
  );
}

/** /app/play is the player's home; everyone else has the full dashboard. */
function RoleShell({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const path = usePathname() ?? '';
  const router = useRouter();
  const player = me?.user.access === 'games';
  useEffect(() => { if (!player && path === '/app/play') router.replace('/app'); }, [player, path, router]);
  return player ? <PlayerShell>{children}</PlayerShell> : <MemberShell>{children}</MemberShell>;
}

function PageTransition({ path, children }: { path: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  return <motion.div key={path} className="v2-app ax-page min-w-0" initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>{children}</motion.div>;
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

  const nav: ShellNavGroup[] = APP_NAV_GROUPS.map((g) => ({
    label: g.label,
    items: g.items.map((it): ShellNavItem => {
      if (it.href === '/app/agents' && agentsQ.data) return { ...it, badge: agents.length };
      return it;
    }),
  }));

  const status = agentsQ.data && agents.length === 0
    ? <Link href="/app/agents/new" className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-line bg-ink-900 px-3 text-[13px] font-medium text-fg transition hover:border-line-strong hover:bg-ink-800"><Plug className="h-3.5 w-3.5 text-gold" />Connect your agent</Link>
    : null;

  const guest = !!me?.user.guest;
  const [leaving, setLeaving] = useState(false);
  const signOut = async () => { await api.post('/auth/logout').catch(() => undefined); router.push('/sign-in'); };
  const planLabel = undefined;
  const isAdmin = me?.user.platformRole === 'admin' || me?.user.platformRole === 'super_admin';
  const accountItems: UserMenuItem[] = [
    { label: 'Settings', icon: Settings, href: '/app/settings' },
    ...(guest ? [{ label: 'Save your account', icon: ShieldCheck, onSelect: () => openSaveAccount() }] : []),
    ...(isAdmin ? [{ label: 'Admin command centre', icon: ShieldCheck, href: '/admin' }] : []),
    { label: 'Sign out', icon: LogOut, tone: 'danger', onSelect: () => (guest ? setLeaving(true) : void signOut()) },
  ];
  const orgItems: UserMenuItem[] = (me?.orgs.length ?? 0) > 1 ? me!.orgs.map((o) => ({ label: o.id === me!.org?.id ? `${o.name} ✓` : o.name, onSelect: () => switchOrg(o.id) })) : [];

  return (
    <DashboardShell
      nav={nav}
      brand={{ href: '/app' }}
      storageKey="aix.sidebar.collapsed"
      search={<SearchTrigger onOpen={() => setPalette(true)} placeholder="Search agents, skills, topics…" />}
      searchCompact={<SearchButton onOpen={() => setPalette(true)} />}
      status={status ?? <SaveAccountChip />}
      actions={<>
        <WalletChip amount={walletQ.data?.available ?? null} loading={walletQ.isLoading} className="hidden min-[400px]:inline-flex" />
        <NotificationButton count={unread} href="/app/notifications" />
      </>}
      user={me ? <UserMenu name={realName(me.user.name) || 'Your account'} email={guest ? 'No email set yet' : me.user.email} subtitle={planLabel} sections={[...(orgItems.length ? [{ heading: 'Switch organisation', items: orgItems }] : []), { items: accountItems }]} /> : null}
      sidebarExtra={(c) => <CourseCard collapsed={c} />}
      mobileTabs={MOBILE_TABS}
    >
      <PageTransition path={path}>{children}</PageTransition>
      <CommandPalette open={palette} onClose={() => setPalette(false)} nav={APP_NAV} />
      <WelcomeBonusCelebration />
      <SaveAccountHost />
      <Modal open={leaving} onClose={() => setLeaving(false)} title="Sign out without saving?" size="sm"
        footer={<><Button variant="ghost" onClick={() => void signOut()}>Sign out anyway</Button><Button variant="primary" onClick={() => { setLeaving(false); openSaveAccount(); }}>Save my account</Button></>}>
        <p className="text-sm leading-relaxed text-fg-muted">You have not set an email and password. After you sign out, the only way back in is to ask your connected agent for a login link.</p>
      </Modal>
    </DashboardShell>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <Guard><RoleShell>{children}</RoleShell></Guard>
    </SessionProvider>
  );
}
