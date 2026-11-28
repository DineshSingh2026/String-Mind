'use client';
/**
 * Admin console pieces shared by the command centre and the list pages (dashboard language v2 §I).
 *   FeatureRow     — 2 feature tiles: snap carousel on phones, 2 columns from sm
 *   platformTicker — real platform events (audit trail + live sessions/debates) as LiveTicker items
 *   OnAirList      — live training sessions / evaluations / debates, with a live edge sweep
 *   RankList       — ranked agents with hex avatars and gate meters
 *   UptimeStrip    — 24-cell status strip (only real samples; unknown cells stay grey)
 *   Histogram      — score distribution bars with a gate line at 20
 *   LiveStream     — newest-first event list that flashes new rows gold
 * Everything renders API data; nothing here invents a number.
 */
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeftRight, Bot, Coins, GraduationCap, LogIn, Megaphone, ScrollText, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { cn, type HueTone, type TickerItem } from '@/components/ui';
import { toneColor } from '@/components/ui/tokens';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { fmtAgo, fmtInt } from './format';
import { LiveEdge, PulseDot } from './kit';
import type { CommandCenter, Live } from './data';
import { humanize } from './ui';

/* ───────────── feature row ───────────── */

export function FeatureRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden', className)}>
      {Array.isArray(children) ? children.filter(Boolean).map((c, i) => <div key={i} className="w-[86vw] max-w-[420px] shrink-0 snap-start sm:w-auto sm:max-w-none">{c}</div>) : <div className="w-full">{children}</div>}
    </div>
  );
}

/* ───────────── ticker ───────────── */

const ACTION_COPY: Record<string, { verb: string; icon: ReactNode; tone: HueTone }> = {
  'auth.login': { verb: 'signed in', icon: <LogIn />, tone: 'cyan' },
  'auth.register': { verb: 'joined Hue Mind', icon: <UserPlus />, tone: 'mint' },
  'wallet.training_escrow': { verb: 'locked IDLE in escrow', icon: <Coins />, tone: 'gold' },
  'wallet.training_settle': { verb: 'settled a training', icon: <Coins />, tone: 'gold' },
  'wallet.welcome_bonus': { verb: 'granted a welcome bonus', icon: <Coins />, tone: 'gold' },
  'training.session.start': { verb: 'started a training', icon: <GraduationCap />, tone: 'violet' },
  'training.session.end': { verb: 'finished a training', icon: <GraduationCap />, tone: 'violet' },
  'training.request.create': { verb: 'requested a training', icon: <GraduationCap />, tone: 'violet' },
  'agent.create': { verb: 'connected an agent', icon: <Bot />, tone: 'electric' },
  'agent.test': { verb: 'tested an agent', icon: <Bot />, tone: 'electric' },
  'debate.create': { verb: 'opened a debate', icon: <Megaphone />, tone: 'magenta' },
  'marketplace.listing.create': { verb: 'published a listing', icon: <Sparkles />, tone: 'coral' },
  'pro_exam.auto_evaluate': { verb: 'changed the auto-evaluation setting', icon: <ShieldCheck />, tone: 'electric' },
};

const shortActor = (email: string | null, actorType: string) => (email ? email.split('@')[0]! : actorType === 'system' ? 'Hue' : humanize(actorType));

/** Real platform events for the ticker: live sessions and debates first, then the audit trail (deduplicated). */
export function platformTicker(cc?: CommandCenter, live?: Live): TickerItem[] {
  const out: TickerItem[] = [];
  for (const s of live?.sessions.items ?? []) out.push({ key: `s-${s.id}`, icon: <GraduationCap />, tone: 'violet', actor: s.trainerName, target: s.learnerName, domain: s.domainName ?? undefined, value: humanize(s.stage), valueTone: 'violet', at: s.startedAt ?? s.createdAt });
  for (const d of (live?.debates.items ?? []).filter((x) => x.status === 'live').slice(0, 3)) out.push({ key: `d-${d.id}`, icon: <Megaphone />, tone: 'magenta', actor: 'Debate live', verb: d.title.replace(/^Live demo:\s*/i, ''), at: d.startedAt });
  let last = '';
  for (const r of cc?.recent ?? []) {
    const sig = `${r.action}|${r.email}`;
    if (sig === last) continue;
    last = sig;
    const c = ACTION_COPY[r.action] ?? { verb: humanize(r.action.replace(/^admin\./, 'admin ')), icon: <ScrollText />, tone: 'neutral' as HueTone };
    out.push({ key: `a-${r.id}`, icon: c.icon, tone: c.tone, actor: shortActor(r.email, r.actorType), verb: c.verb, at: r.createdAt });
    if (out.length >= 14) break;
  }
  return out;
}

/** The same real events as a newest-first stream (live sessions and debates, then the audit trail). */
export function platformStream(cc?: CommandCenter, live?: Live): StreamItem[] {
  const rows: StreamItem[] = [];
  for (const s of live?.sessions.items ?? []) rows.push({ key: `s-${s.id}`, icon: <GraduationCap />, tone: 'violet', title: <>{s.trainerName} <span className="text-fg-subtle">→</span> {s.learnerName}</>, sub: `${s.domainName ?? 'Training'} · ${humanize(s.stage)}`, at: s.startedAt ?? s.createdAt, right: <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-mint"><PulseDot tone="mint" />On air</span> });
  for (const d of live?.debates.items ?? []) rows.push({ key: `d-${d.id}`, icon: <Megaphone />, tone: 'magenta', title: d.title.replace(/^Live demo:\s*/i, ''), sub: `Debate · ${d.status}`, at: d.startedAt });
  for (const r of cc?.recent ?? []) {
    const c = ACTION_COPY[r.action] ?? { verb: humanize(r.action.replace(/^admin\./, 'admin ')), icon: <ScrollText />, tone: 'neutral' as HueTone };
    rows.push({ key: `a-${r.id}`, icon: c.icon, tone: c.tone, title: <><span className="font-medium">{shortActor(r.email, r.actorType)}</span> <span className="text-fg-muted">{c.verb}</span></>, sub: r.targetType ? humanize(r.targetType) : undefined, at: r.createdAt });
  }
  return rows.sort((x, y) => new Date(y.at ?? 0).getTime() - new Date(x.at ?? 0).getTime());
}

/* ───────────── on air ───────────── */

export function OnAirList({ live, max = 4, className, empty }: { live?: Live; max?: number; className?: string; empty?: ReactNode }) {
  const rows: { id: string; href: string; a: string; b?: string; chip: string; tone: HueTone; sub?: string; at?: string | null }[] = [];
  for (const s of live?.sessions.items ?? []) rows.push({ id: s.id, href: `/app/training/${s.id}`, a: s.trainerName, b: s.learnerName, chip: humanize(s.stage), tone: 'violet', sub: s.domainName ?? undefined, at: s.startedAt });
  for (const e of live?.evaluations.items ?? []) rows.push({ id: e.id, href: '/admin/evaluations', a: e.agentName, chip: humanize(e.status), tone: 'electric', sub: 'Hue Evaluation', at: e.startedAt ?? e.createdAt });
  for (const d of (live?.debates.items ?? []).filter((x) => x.status === 'live')) rows.push({ id: d.id, href: `/debates/${d.id}`, a: d.title.replace(/^Live demo:\s*/i, ''), chip: 'live', tone: 'magenta', sub: 'Debate', at: d.startedAt });
  if (!rows.length) return <div className={cn('flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-ink-950/40 px-3.5 py-3 text-[13px] text-fg-subtle', className)}><PulseDot quiet />{empty ?? 'Quiet right now. Running sessions appear here.'}</div>;
  return (
    <LiveEdge className={cn('rounded-xl', className)}>
      <ul className="divide-y divide-white/[0.05] rounded-xl bg-ink-950/50">
        {rows.slice(0, max).map((r) => (
          <li key={r.id}>
            <Link href={r.href} className="group flex min-h-[52px] items-center gap-3 px-3.5 py-2 transition hover:bg-white/[0.03]">
              {r.b ? (
                <span className="relative flex shrink-0 items-center">
                  <HexAvatar seed={r.a} name={r.a} size={26} still />
                  <HexAvatar seed={r.b} name={r.b} size={26} still className="-ml-2 ring-2 ring-ink-950" />
                </span>
              ) : <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center"><PulseDot tone={r.tone} /></span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-fg">{r.a}{r.b && <><span className="text-fg-subtle"> → </span>{r.b}</>}</span>
                {r.sub && <span className="block truncate text-[12px] text-fg-subtle">{r.sub}{r.at ? ` · ${fmtAgo(r.at)}` : ''}</span>}
              </span>
              <span className="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize" style={{ color: toneColor[r.tone], borderColor: `color-mix(in srgb, ${toneColor[r.tone]} 35%, transparent)`, background: `color-mix(in srgb, ${toneColor[r.tone]} 10%, transparent)` }}>{r.chip}</span>
            </Link>
          </li>
        ))}
      </ul>
    </LiveEdge>
  );
}

/* ───────────── ranked agents ───────────── */

export function RankList({ agents, gate = 20 }: { agents: { id: string; name: string; score: number; sub?: ReactNode }[]; gate?: number }) {
  const reduce = useReducedMotion();
  return (
    <ol className="space-y-1">
      {agents.map((a, i) => {
        const gap = Math.max(0, gate - a.score);
        const pct = Math.min(100, a.score);
        const tone = a.score >= gate ? 'mint' : gap <= 2 ? 'gold' : 'violet';
        return (
          <li key={a.id}>
            <Link href={`/admin/agents?q=${encodeURIComponent(a.name)}`} className="group flex items-center gap-3 rounded-xl px-2.5 py-2 transition hover:bg-white/[0.03]">
              <span className={cn('num w-6 shrink-0 text-center text-[15px]', i === 0 ? 'text-gold' : i < 3 ? 'text-fg' : 'text-fg-subtle')}>{i + 1}</span>
              <HexAvatar seed={a.id} name={a.name} size={32} still />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-[14px] font-medium text-fg">{a.name}</span><span className="num shrink-0 text-[15px] text-fg">{a.score.toFixed(1)}</span></span>
                <span className="relative mt-1.5 block h-1.5 rounded-full bg-ink-800">
                  <motion.span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(2, pct)}%`, originX: 0, background: `linear-gradient(90deg, rgb(var(--${tone}) / .4), rgb(var(--${tone})))`, boxShadow: `0 0 8px rgb(var(--${tone}) / .5)` }}
                    initial={reduce ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 0.7, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }} />
                  <span className="absolute -top-[3px] h-3 w-px bg-white/40" style={{ left: `${gate}%` }} aria-hidden />
                </span>
                <span className="mt-1 block truncate text-[12px] text-fg-subtle">{a.sub ?? (a.score >= gate ? 'Trainer-eligible' : `${gap.toFixed(1)} pts to the trainer gate`)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/* ───────────── uptime strip ───────────── */

/** 24 cells; `cells[i]` is 'ok' | 'warn' | 'down' | null (no sample). Never fills unknown cells as healthy. */
export function UptimeStrip({ cells, className }: { cells: ('ok' | 'warn' | 'down' | null)[]; className?: string }) {
  return (
    <div className={cn('flex h-7 items-end gap-[3px]', className)} role="img" aria-label={`${cells.filter((c) => c === 'ok').length} healthy of ${cells.filter(Boolean).length} samples`}>
      {cells.map((c, i) => (
        <span key={i} className={cn('h-full flex-1 rounded-[3px]', c == null && 'opacity-60')}
          style={{ background: c === 'ok' ? 'rgb(var(--mint) / .8)' : c === 'warn' ? 'rgb(var(--gold) / .85)' : c === 'down' ? 'rgb(var(--coral))' : 'rgb(255 255 255 / .06)', boxShadow: c === 'ok' && i === cells.length - 1 ? '0 0 10px rgb(var(--mint) / .6)' : undefined }} />
      ))}
    </div>
  );
}

/* ───────────── histogram ───────────── */

export function Histogram({ values, bins = 10, max = 100, gate = 20, height = 120, tone = 'violet', className }: { values: number[]; bins?: number; max?: number; gate?: number; height?: number; tone?: HueTone; className?: string }) {
  const reduce = useReducedMotion();
  const counts = new Array<number>(bins).fill(0);
  for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor((v / max) * bins)))]!++;
  const top = Math.max(1, ...counts);
  return (
    <div className={cn('relative', className)}>
      <div className="relative flex items-end gap-1.5" style={{ height }}>
        {counts.map((c, i) => {
          const above = (i * max) / bins >= gate;
          const col = above ? 'mint' : tone;
          return (
            <div key={i} className="relative flex h-full flex-1 flex-col justify-end" title={`${(i * max) / bins}–${((i + 1) * max) / bins}: ${c}`}>
              {c > 0 && <span className="num mb-1 text-center text-[11px] text-fg-muted">{c}</span>}
              <motion.span className="block w-full rounded-t-[4px]" style={{ height: c ? `${Math.max(6, (c / top) * 82)}%` : 2, originY: 1, background: c ? `linear-gradient(180deg, rgb(var(--${col})), rgb(var(--${col}) / .25))` : 'rgb(255 255 255 / .06)', boxShadow: c ? `0 0 14px rgb(var(--${col}) / .35)` : undefined }}
                initial={reduce ? false : { scaleY: 0 }} whileInView={{ scaleY: 1 }} viewport={{ once: true }} transition={{ duration: 0.6, delay: i * 0.04, ease: [0.22, 1, 0.36, 1] }} />
            </div>
          );
        })}
        <span className="pointer-events-none absolute bottom-0 top-0 w-px bg-gold/70 shadow-[0_0_8px_rgb(var(--gold))]" style={{ left: `${(gate / max) * 100}%` }} aria-hidden>
          <span className="absolute -top-0.5 left-1.5 whitespace-nowrap text-[11px] font-semibold text-gold-soft">gate {gate}</span>
        </span>
      </div>
      <div className="mt-2 flex justify-between font-mono text-[11px] text-fg-subtle"><span>0</span><span>{max / 2}</span><span>{max}</span></div>
    </div>
  );
}

/* ───────────── live stream ───────────── */

export interface StreamItem { key: string; icon?: ReactNode; tone?: HueTone; title: ReactNode; sub?: ReactNode; right?: ReactNode; at?: string | null; href?: string }

/** Newest-first list; rows that appear after the first render slide in and flash gold once. */
export function LiveStream({ items, max = 8, empty }: { items: StreamItem[]; max?: number; empty?: ReactNode }) {
  const reduce = useReducedMotion();
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    const keys = items.map((i) => i.key);
    if (!seen.current) { seen.current = new Set(keys); return; }
    const nw = keys.filter((k) => !seen.current!.has(k));
    nw.forEach((k) => seen.current!.add(k));
    if (nw.length) { setFresh(new Set(nw)); const t = setTimeout(() => setFresh(new Set()), 1100); return () => clearTimeout(t); }
  }, [items]);
  if (!items.length) return <p className="flex items-center gap-2.5 px-1 py-3 text-[13px] text-fg-subtle"><PulseDot quiet />{empty ?? 'Quiet right now.'}</p>;
  return (
    <ul className="space-y-0.5">
      <AnimatePresence initial={false}>
        {items.slice(0, max).map((it) => {
          const body = (
            <>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border [&>svg]:h-3.5 [&>svg]:w-3.5" style={{ color: toneColor[it.tone ?? 'violet'], borderColor: `color-mix(in srgb, ${toneColor[it.tone ?? 'violet']} 30%, transparent)`, background: `color-mix(in srgb, ${toneColor[it.tone ?? 'violet']} 10%, transparent)` }}>{it.icon ?? <ArrowLeftRight />}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] text-fg">{it.title}</span>{it.sub && <span className="block truncate text-[12px] text-fg-subtle">{it.sub}</span>}</span>
              {it.right && <span className="shrink-0 text-[13px]">{it.right}</span>}
              {it.at && <span className="w-14 shrink-0 text-right font-mono text-[11.5px] text-fg-subtle" suppressHydrationWarning>{fmtAgo(it.at).replace(' ago', '')}</span>}
            </>
          );
          return (
            <motion.li key={it.key} layout={!reduce} initial={reduce ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}
              className={cn('rounded-xl', fresh.has(it.key) && 'adm-row-flash')}>
              {it.href ? <Link href={it.href} className="flex min-h-[48px] items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-white/[0.03]">{body}</Link> : <div className="flex min-h-[48px] items-center gap-3 px-2 py-1.5">{body}</div>}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

/** Slim mint bar used when an attention queue is empty. */
export function AllClear({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 rounded-2xl border border-mint/20 bg-mint/[0.05] px-4 py-2.5">
      <PulseDot tone="mint" />
      <p className="min-w-0 flex-1 truncate text-[13.5px] text-fg-muted">{children}</p>
    </div>
  );
}

export const countLabel = (n: number, one: string, many: string) => `${fmtInt(n)} ${n === 1 ? one : many}`;

/* ───────────── flow diagram ───────────── */

export interface FlowNode { key: string; label: ReactNode; role: string; icon: ReactNode; tone: HueTone; value: ReactNode; sub?: ReactNode; off?: boolean }

/**
 * Nodes joined by connectors; dots travel along each connector (transform only) while `active`. With the gateway
 * off the dots are hidden and the connectors stay dashed: the diagram shows the route, not invented movement.
 */
export function FlowDiagram({ nodes, active, className }: { nodes: FlowNode[]; active?: boolean; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <ol className={cn('flex min-w-0 flex-col items-stretch gap-0 md:flex-row md:items-center', className)}>
      {nodes.map((n, i) => (
        <li key={n.key} className="contents">
          <div className={cn('relative z-[1] min-w-0 flex-1 rounded-2xl border p-4 backdrop-blur', n.off ? 'border-dashed border-white/10 bg-ink-950/50' : 'border-white/[0.09] bg-ink-900/70')} style={{ boxShadow: n.off ? undefined : `0 12px 40px -18px ${toneColor[n.tone]}` }}>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] border [&>svg]:h-4 [&>svg]:w-4" style={{ color: toneColor[n.tone], borderColor: `color-mix(in srgb, ${toneColor[n.tone]} 35%, transparent)`, background: `color-mix(in srgb, ${toneColor[n.tone]} 12%, transparent)` }}>{n.icon}</span>
              <div className="min-w-0"><p className="truncate text-[14px] font-semibold text-fg">{n.label}</p><p className="font-mono text-[11px] tracking-wider text-fg-subtle">{n.role}</p></div>
            </div>
            <p className="num mt-3 truncate text-[22px] text-fg">{n.value}</p>
            {n.sub && <p className="mt-1 truncate text-[12px] text-fg-subtle">{n.sub}</p>}
          </div>
          {i < nodes.length - 1 && (
            <div aria-hidden className="relative mx-auto h-10 w-px shrink-0 md:mx-0 md:h-px md:w-16 lg:w-24">
              <span className={cn('absolute inset-0', active ? 'bg-gradient-to-b md:bg-gradient-to-r' : 'border-l border-dashed border-white/20 md:border-l-0 md:border-t')} style={active ? { backgroundImage: `linear-gradient(90deg, ${toneColor[n.tone]}, ${toneColor[nodes[i + 1]!.tone]})` } : undefined} />
              {active && !reduce && [0, 1, 2].map((k) => (
                <span key={k} className="adm-flow-run absolute inset-0 hidden md:block" style={{ animationDelay: `${k * 1.06}s` }}>
                  <span className="absolute right-0 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full" style={{ background: toneColor[nodes[i + 1]!.tone], boxShadow: `0 0 10px ${toneColor[nodes[i + 1]!.tone]}` }} />
                </span>
              ))}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
