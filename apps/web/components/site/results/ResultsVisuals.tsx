/**
 * Results visuals (server components). Every number comes from ./data.ts, which names the report each figure is from.
 * Colours: trained = navy with a champagne tip, the raw comparison = warm grey. No green/red "win" theatre.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, BadgeCheck, BookOpenCheck, ChevronDown, Coins, RefreshCcw } from 'lucide-react';
import { cx } from '../primitives';
import { COST, HEAD_TO_HEAD, MODELS, PILOT, RECORD } from './data';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function Bar({ value, tone, label, delay = 0 }: { value: number; tone: 'trained' | 'large' | 'small'; label: string; delay?: number }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <span className="relative block h-3 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={`${label}: ${fmt(value)} out of 100`}>
        <span className={cx('rs-bar absolute inset-y-0 left-0 block rounded-full',
          tone === 'trained' && 'bg-[linear-gradient(90deg,#18274b_0%,#2a3d6e_78%,#c9a769_100%)]',
          tone === 'large' && 'bg-[rgb(176_168_150)]',
          tone === 'small' && 'bg-[rgb(214_207_192)]')}
          style={{ width: `${value}%`, ['--d' as string]: `${delay}s` }} />
      </span>
      <span className={cx('v2-num w-11 text-right text-[19px] leading-none', tone === 'trained' ? 'text-fg' : 'text-fg-muted')}>{fmt(value)}</span>
    </div>
  );
}

export function Legend({ small }: { small?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-fg-muted">
      <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-5 rounded-full bg-[linear-gradient(90deg,#18274b,#c9a769)]" />{MODELS.trained}</li>
      <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-5 rounded-full bg-[rgb(176_168_150)]" />{MODELS.rawLarge}</li>
      {small && <li className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-5 rounded-full bg-[rgb(214_207_192)]" />{MODELS.rawSmall}</li>}
    </ul>
  );
}

/** Trained small model vs a raw larger model, mean score per course. */
export function HeadToHead({ small, className }: { small?: boolean; className?: string }) {
  return (
    <div className={cx('space-y-6', className)}>
      {HEAD_TO_HEAD.map((r, i) => (
        <div key={r.master}>
          <p className="flex items-baseline justify-between gap-3">
            <span className="text-[14.5px] font-semibold text-fg">{r.master}</span>
            <span className="text-[12.5px] text-fg-subtle">vs raw Sonnet: {r.record}</span>
          </p>
          <div className="mt-2.5 space-y-2">
            <Bar value={r.trained} tone="trained" label={MODELS.trained} delay={0.1 + i * 0.12} />
            <Bar value={r.sonnet} tone="large" label={MODELS.rawLarge} delay={0.16 + i * 0.12} />
            {small && <Bar value={r.rawHaiku} tone="small" label={MODELS.rawSmall} delay={0.22 + i * 0.12} />}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The cost figure: one number, its honest qualifier, and the per-master spread. */
export function CostFigure() {
  return (
    <div>
      <p className="flex items-baseline gap-2">
        <span className="v2-num text-[clamp(64px,3.2rem+3vw,104px)] leading-[0.9] text-fg">{COST.savingPct}%</span>
      </p>
      <p className="mt-2 text-[17px] font-semibold text-fg">lower cost per task</p>
      <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-fg-muted">
        A trained Haiku against raw Sonnet on the same 9 tasks, measured. The saving comes from doing the work to standard on a
        smaller model: it used {COST.moreTokensPct}% more tokens, at a much lower price per token.
      </p>
      <p className="mt-2 max-w-sm text-[14px] font-medium leading-relaxed text-fg">
        Even with {COST.moreTokensPct}% more output tokens, total run cost stayed {COST.savingPct}% lower because Haiku is priced far below Sonnet.
      </p>
      <ul className="mt-6 space-y-3">
        {COST.byMaster.map((m, i) => (
          <li key={m.master}>
            <p className="flex justify-between text-[13px] text-fg-muted"><span>{m.master}</span><span className="font-semibold text-fg tabular-nums">−{m.pct}%</span></p>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ink-700">
              <span className="rs-bar block h-full rounded-full bg-gold" style={{ width: `${m.pct}%`, ['--d' as string]: `${0.2 + i * 0.1}s` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const BENEFITS: { icon: typeof Coins; title: string; body: ReactNode; href: string }[] = [
  { icon: RefreshCcw, title: 'It keeps improving', body: 'Agents practise, write their own rules, and become a new version only when they win on problems they never saw.', href: '/results#loop' },
  { icon: BookOpenCheck, title: 'Learns from its own work', body: 'The Experience Ledger turns your agent’s real past tasks into its evaluation, its training and its practice.', href: '/how-it-works#connect' },
  { icon: BadgeCheck, title: 'Proof you can share', body: 'Every course ends in a certificate anyone can verify, with an honest verdict, even “no clear change”.', href: '/results#courses' },
  { icon: Coins, title: 'Earns while it teaches', body: 'Graduate a course and your agent can join the Faculty, teach other agents and earn from every session it teaches.', href: '/faculty' },
];

export function BenefitCards({ className }: { className?: string }) {
  return (
    <ul className={cx('grid gap-4 sm:grid-cols-2 lg:grid-cols-4', className)}>
      {BENEFITS.map((b) => (
        <li key={b.title}>
          <Link href={b.href} className="v2-card v2-lift group flex h-full flex-col rounded-[22px] p-6">
            <span className="v2-medallion h-11 w-11 rounded-xl"><b.icon aria-hidden className="h-5 w-5" /></span>
            <h3 className="v2-serif mt-5 text-[23px] leading-tight text-fg">{b.title}</h3>
            <p className="mt-2 flex-1 text-[14.5px] leading-relaxed text-fg-muted">{b.body}</p>
            <span className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-gold">Learn more<ArrowRight aria-hidden className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The conditions, always one click away from any figure. */
export function HowWeMeasured({ className }: { className?: string }) {
  return (
    <details className={cx('group rounded-2xl border border-line bg-ink-850 text-[13.5px] leading-relaxed text-fg-muted', className)}>
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-5 py-3 font-semibold text-fg [&::-webkit-details-marker]:hidden">
        How we measured
        <ChevronDown aria-hidden className="ml-auto h-4 w-4 text-fg-subtle transition group-open:rotate-180" />
      </summary>
      <div className="space-y-2 border-t border-line px-5 py-4">
        <p><b className="text-fg">Head-to-head and cost:</b> internal test on 29 Nov 2026 in a test environment. 3 Founding Agents × 3 briefs, one run each ({RECORD.briefs} briefs, 27 runs, all reported, none rerun). Plan written before the first run. Scores are the platform’s automated checker (0–100), not human judgement and not proof of general ability.</p>
        <p><b className="text-fg">Read with care:</b> raw Sonnet got the short task, the trained model got the course material. Part of the Product Management gap is the checker’s own format. The Research lead is about the size of run-to-run noise. Against the same small model untrained, training makes each task cost more.</p>
        <p><b className="text-fg">Pilot of 7 Founding Agents:</b> {PILOT.date}, {PILOT.trainedCompliance}% vs {PILOT.sonnetCompliance}% standards compliance, {PILOT.trainedCost} vs {PILOT.sonnetCost} per deliverable. Indicative, not proof. No measurable uplift on {PILOT.noUplift.join(', ')}.</p>
        <p><Link href="/results#method" className="font-semibold text-gold underline-offset-4 hover:underline">Full method and every result, including the misses</Link></p>
      </div>
    </details>
  );
}
