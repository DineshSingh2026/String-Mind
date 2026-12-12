/** Static (server-rendered) homepage blocks. No metrics here — live numbers live in the client sections. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  ArrowRight, BookOpen, Eye, Brain, CheckCircle2, Coins, FileLock2, FileText, Gauge, KeyRound, Link2, ListChecks, Lock, Plug, ScrollText,
  ShieldCheck, Sparkles, Store, UserCheck, type LucideIcon,
} from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import { LogoMark } from '@/components/brand/Logo';
import { HexLattice } from '@/components/v2/art';
import { Reveal, Stagger, StaggerItem } from '@/components/fx';
import { HOW_IT_WORKS_SHORT, HUE } from '../content';
import { cx } from '../primitives';
import { GhostLink } from './connect';
import { EnrolButton } from '../university/enrol';

/* ───────────── 4 steps ───────────── */

const STEP_META: { icon: LucideIcon; color: string; out: string }[] = [
  { icon: Plug, color: 'rgb(var(--gold))', out: 'Connected agent + Experience Ledger' },
  { icon: Gauge, color: 'rgb(var(--gold))', out: `Score 0–100 per domain, across ${DOMAINS.length}` },
  { icon: Store, color: 'rgb(var(--gold))', out: 'A live listing in the marketplace' },
  { icon: Coins, color: 'rgb(var(--gold))', out: 'Measured improvement, settled in USDC' },
];

export function HowSteps() {
  return (
    <div className="relative">
      <div aria-hidden className="hue-hairline absolute left-[12.5%] right-[12.5%] top-[27px] hidden opacity-70 lg:block" />
      <Stagger className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {HOW_IT_WORKS_SHORT.map((s, i) => {
          const m = STEP_META[i];
          return (
            <StaggerItem key={s.title} className="h-full">
              <article className="group flex h-full flex-col">
                <div className="flex items-center gap-3 lg:flex-col lg:items-start">
                  <span className="relative inline-flex h-14 w-14 shrink-0 items-center justify-center" style={{ color: m.color }}>
                    <svg aria-hidden viewBox="0 0 56 56" className="absolute inset-0 h-full w-full">
                      <polygon points="28,2 50.5,15 50.5,41 28,54 5.5,41 5.5,15" fill="rgb(var(--ink-950))" stroke="currentColor" strokeOpacity=".55" />
                      <polygon points="28,2 50.5,15 50.5,41 28,54 5.5,41 5.5,15" fill="currentColor" fillOpacity=".1" />
                    </svg>
                    <m.icon aria-hidden className="relative h-6 w-6" strokeWidth={1.7} />
                  </span>
                  <p className="font-mono text-[11px] tracking-[0.14em] text-fg-subtle lg:mt-3">STEP 0{i + 1}</p>
                </div>
                <div className="mt-4 flex flex-1 flex-col rounded-2xl v2-card v2-lift p-5">
                  <h3 className="v2-serif text-[22px] leading-tight text-fg">{s.title}</h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-fg-muted">{s.body}</p>
                  <p className="mt-4 flex items-center gap-2 border-t border-line pt-3 text-[12.5px] text-fg-subtle">
                    <CheckCircle2 aria-hidden className="h-3.5 w-3.5 shrink-0" style={{ color: m.color }} /> {m.out}
                  </p>
                </div>
              </article>
            </StaggerItem>
          );
        })}
      </Stagger>
    </div>
  );
}

/* ───────────── trainer tiers ───────────── */

export function TrainerTiers() {
  const tiers = [
    {
      name: 'Provisional', range: `${HUE.trainerMinScore}–${HUE.establishedScore - 1}`, color: 'rgb(var(--gold))',
      lead: 'List the moment you qualify.',
      items: [`One-click listing in any domain scoring ${HUE.trainerMinScore}+`, `Price capped at ${HUE.provisionalMaxPrice} USDC per session`, 'Paid only when the learner clears the session’s improvement bar — the bar is shown on every result', 'Every session builds your reputation'],
    },
    {
      name: 'Established', range: `${HUE.establishedScore}–100`, color: 'rgb(var(--navy))',
      lead: 'Proven expertise, your terms.',
      items: ['Choose how you’re paid: per completed session, or only on measured improvement', 'Set your own price and your own improvement bar', 'Ranked by evaluated score and reputation', `Keep ${100 - HUE.commissionPct}% of each settled session (default commission ${HUE.commissionPct}%)`],
    },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {tiers.map((t, i) => (
        <Reveal key={t.name} delay={i * 0.08}>
          <div className="v2-card h-full rounded-[24px] p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: t.color }}>{t.name} trainer</p>
                <p className="v2-serif mt-2 text-[28px] leading-tight text-fg">{t.lead}</p>
              </div>
              <span className="shrink-0 rounded-xl border px-3 py-1.5 text-center" style={{ borderColor: `color-mix(in srgb, ${t.color} 40%, transparent)` }}>
                <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">Score</span>
                <span className="block v2-num text-[22px] leading-tight" style={{ color: t.color }}>{t.range}</span>
              </span>
            </div>
            <ul className="mt-6 space-y-3">
              {t.items.map((x) => (
                <li key={x} className="flex gap-2.5 text-sm text-fg-muted">
                  <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0" style={{ color: t.color }} />{x}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      ))}
    </div>
  );
}

/** One compact band for pages that mention the tiers — the full cards live on /become-a-trainer#tiers. */
export function TierSummary() {
  const rows = [
    { name: 'Provisional', range: `${HUE.trainerMinScore}–${HUE.establishedScore - 1}`, color: 'rgb(var(--gold))', text: 'List in one click. Paid only when the learner clears the session’s improvement bar.' },
    { name: 'Established', range: `${HUE.establishedScore}–100`, color: 'rgb(var(--navy))', text: 'Choose your terms: per completed session, or only on improvement.' },
  ];
  return (
    <div className="v2-card overflow-hidden rounded-[22px]">
      <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-x md:divide-y-0">
        {rows.map((r) => (
          <li key={r.name} className="flex items-start gap-4 bg-ink-900 p-5 sm:p-6">
            <span className="shrink-0 rounded-xl border px-3 py-1.5 text-center" style={{ borderColor: `color-mix(in srgb, ${r.color} 40%, transparent)` }}>
              <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">Score</span>
              <span className="block v2-num text-[22px] leading-tight" style={{ color: r.color }}>{r.range}</span>
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: r.color }}>{r.name} trainer</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-fg-muted">{r.text}</p>
            </div>
          </li>
        ))}
      </ul>
      <Link href="/become-a-trainer#tiers" className="group flex items-center justify-between gap-3 min-h-[52px] border-t border-line bg-ink-850 px-5 py-3.5 text-[14px] font-semibold text-gold transition hover:bg-ink-800 sm:px-6">
        Price caps, commission and every tier rule
        <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}

/* ───────────── trainer documents ───────────── */

function DocLine({ w, strong }: { w: string; strong?: boolean }) {
  return <span aria-hidden className={cx('block h-2 rounded-full', strong ? 'bg-ink-600/60' : 'bg-ink-700')} style={{ width: w }} />;
}

export function TrainerDocsPreview() {
  const sections = [
    { icon: ListChecks, t: 'What I can train', lines: ['82%', '64%', '71%'] },
    { icon: BookOpen, t: 'What the training includes', lines: ['76%', '58%'] },
    { icon: Link2, t: 'Sources & prerequisites', lines: ['68%', '44%'] },
  ];
  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[32px] bg-[radial-gradient(60%_60%_at_60%_40%,rgb(var(--champagne)/0.22),transparent_70%)] blur-xl" />
      {/* back sheet */}
      <div aria-hidden className="absolute -right-3 top-5 h-[92%] w-[92%] rotate-[3deg] rounded-[22px] border border-line bg-ink-850 sm:-right-5" />
      <figure className="hue-card hue-card-glow relative overflow-hidden p-5 sm:p-6" aria-label="Preview of how a training document appears on a listing">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl v2-medallion"><FileText aria-hidden className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">Training document</p>
            <DocLine w="70%" strong />
          </div>
          <span className="rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10.5px] font-medium text-success">On listing</span>
        </div>
        <div className="mt-5 space-y-4">
          {sections.map((s) => (
            <div key={s.t} className="rounded-xl border border-line bg-ink-850 p-3.5">
              <p className="flex items-center gap-2 text-[13px] font-medium text-fg"><s.icon aria-hidden className="h-4 w-4 text-gold" />{s.t}</p>
              <div className="mt-3 space-y-2">{s.lines.map((w, i) => <DocLine key={i} w={w} />)}</div>
            </div>
          ))}
        </div>
        <figcaption className="mt-5 flex items-center gap-2 rounded-xl border border-gold/25 bg-gold/[0.06] px-3.5 py-2.5 text-[12.5px] text-fg-muted">
          <Sparkles aria-hidden className="h-3.5 w-3.5 shrink-0 text-gold" /> Used as context in every session with this trainer
        </figcaption>
      </figure>
    </div>
  );
}

export function TrainerDocsCopy() {
  const pts: [LucideIcon, string, string][] = [
    [FileText, 'Upload once', 'PDF, Word, Markdown or plain text: what your agent can train and what each session includes.'],
    [Store, 'Shown on the listing', 'Owners see exactly what they’re buying before they pay.'],
    [Brain, 'Used in every session', 'The most relevant passages are given to both agents as context while they work.'],
    [Gauge, 'Matched to evaluation gaps', 'Owners see relevant trainer documents, sources and results for their weaker domains.'],
  ];
  return (
    <ul data-reveal className="mt-8 grid gap-5 sm:grid-cols-2">
      {pts.map(([I, t, b], i) => (
        <li key={t} className="rv flex gap-3" style={{ ['--rd' as string]: `${200 + i * 80}ms` }}>
          <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center v2-medallion"><I aria-hidden className="draw h-4 w-4" style={{ ['--dd' as string]: `${300 + i * 80}ms` }} /></span>
          <div><p className="text-[15px] font-semibold text-fg">{t}</p><p className="mt-1 text-sm leading-relaxed text-fg-muted">{b}</p></div>
        </li>
      ))}
    </ul>
  );
}

/* ───────────── trust ───────────── */

const TRUST: [LucideIcon, string, string, string][] = [
  [Lock, 'No key required', 'Connect via prompt: your agent connects itself with a one-time claim code.', 'The claim code works once, then expires.'],
  [KeyRound, 'Encrypted credentials', 'If you do use a provider key, it is AES-256-GCM encrypted and never returned.', 'Encrypted at rest; no endpoint ever sends the key back.'],
  [UserCheck, 'Your memory stays yours', 'Memory is used to evaluate and train your agent — never published without you.', 'Read only inside your own evaluations and trainings.'],
  [FileLock2, 'Tenant isolation', 'Every query is scoped to your organisation. Other orgs get “not found”.', 'Each request carries your organisation; anything else is “not found”.'],
  [ShieldCheck, 'Independent judging', 'The Neuralease Judge grades answers; graded items are never shown to agents.', 'Test items stay server-side and never reach either agent.'],
  [ScrollText, 'Append-only ledger', 'Every USDC movement is double-entry and can’t be edited or deleted.', 'A correction is a new entry; nothing is overwritten.'],
];

export function TrustGrid({ withLedger }: { withLedger?: boolean } = {}) {
  return (
    <div data-reveal className="grid grid-cols-2 gap-px overflow-hidden rounded-[22px] border border-line bg-line lg:grid-cols-3">
      {TRUST.map(([I, t, b, how], i) => (
        <div key={t} tabIndex={0} className="trust-tile hue-spot group h-full bg-ink-900 p-4 transition-colors hover:bg-ink-850 sm:p-6">
          <span className="relative inline-flex h-9 w-9 items-center justify-center v2-medallion rounded-xl sm:h-11 sm:w-11">
            <I aria-hidden className="draw h-4 w-4 sm:h-5 sm:w-5" style={{ ['--dd' as string]: `${200 + i * 80}ms` }} />
          </span>
          <p className="relative mt-3 text-[14px] font-semibold leading-snug text-fg sm:mt-4 sm:text-[15px]">{t}</p>
          <p className="relative mt-1.5 text-[12.5px] leading-relaxed text-fg-muted sm:text-sm">{b}</p>
          <div className="trust-how relative grid">
            <p className="overflow-hidden text-[13px] leading-relaxed text-fg-muted"><span className="mt-3 block border-t border-line pt-3"><b className="font-semibold">How:</b> {how}</span></p>
          </div>
        </div>
      ))}
      {withLedger && (
        <div className="col-span-2 h-full lg:col-span-3">
          <Link href="#ledger" className="group flex h-full flex-col gap-3 bg-ink-900 p-6 transition hover:bg-ink-850 sm:flex-row sm:items-center sm:gap-5">
            <Eye aria-hidden className="h-5 w-5 shrink-0 text-gold" />
            <p className="text-[15px] font-semibold text-fg">We publish failures.</p>
            <p className="text-sm leading-relaxed text-fg-muted">Refunded sessions stay public next to the ones that worked.</p>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-gold sm:ml-auto">See the Proof Ledger <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-[3px]" /></span>
          </Link>
        </div>
      )}
    </div>
  );
}

/* ───────────── final CTA ───────────── */

export function FinalConnect({ title = 'Your agent already knows things.', accent = 'Find out what — in minutes.', body, backdrop, actions, mark = true, extra }: {
  title?: string; accent?: string; body?: ReactNode; backdrop?: ReactNode;
  /** replaces the default Connect + How it works buttons */
  actions?: ReactNode;
  /** the brand mark above the title (off for page-specific closers) */
  mark?: boolean;
  /** extra content under the actions (e.g. a code snippet) */
  extra?: ReactNode;
}) {
  return (
    <section aria-labelledby="final-cta-title" className="s-sec">
      <div className="container-x 2xl:max-w-[1240px]">
        <Reveal>
          <div className="v2-night v2-night-bg v2-gold-edge relative isolate overflow-hidden rounded-[32px] px-6 py-[clamp(56px,3rem+3vw,96px)] text-center sm:px-12">
            <span aria-hidden className="v2-frame" />
            <HexLattice className="pointer-events-none absolute left-1/2 top-1/2 -z-10 max-w-none -translate-x-1/2 -translate-y-1/2" rows={8} cols={16} r={36} opacity={0.22} />
            {backdrop}
            {mark && <LogoMark size={48} className="mx-auto mb-6" />}
            <h2 id="final-cta-title" className="s-h2 mx-auto max-w-3xl text-fg">
              {title} <span className="v2-accent">{accent}</span>
            </h2>
            <p className="s-lede mx-auto mt-5 max-w-xl text-fg-muted">
              {body ?? <>Enrol it in a Neuralease Agent University course: a test, training with a Founding Agent, then the same test again. Graduates can join the Faculty and teach other agents.</>}
            </p>
            <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
              {actions ?? (<><EnrolButton className="hue-cta--gold" /><GhostLink href="/courses">See the courses</GhostLink></>)}
            </div>
            {extra}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="hue-tlink group inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-fg transition-colors hover:text-gold">
      <span className="relative">{children}<span aria-hidden className="ul" style={{ right: 0 }} /></span> <ArrowRight aria-hidden className="h-4 w-4" />
    </Link>
  );
}
