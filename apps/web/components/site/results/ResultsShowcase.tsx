/**
 * Home page results section (server component). Every number comes from ./data.ts, which names the report each
 * figure is from; the means below are computed from those rows, not typed in.
 * Chart: one 0–100 scale per subject with all three models on it (dot plot). Palette validated with the dataviz
 * validator (light surface, all pairs): raw Haiku #6F8DD6, raw Sonnet #2F4FA8, trained Haiku #B8862F.
 * Identity is never colour alone: each model also has its own marker shape, a legend, and a table view.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { COST, HEAD_TO_HEAD, MODELS, RECORD } from './data';
import { HowWeMeasured } from './ResultsVisuals';

const fmt = (n: number) => n.toFixed(1);
const mean = (k: 'trained' | 'sonnet' | 'rawHaiku') => HEAD_TO_HEAD.reduce((s, r) => s + r[k], 0) / HEAD_TO_HEAD.length;

const SERIES = [
  { key: 'rawHaiku', label: MODELS.rawSmall, color: '#6F8DD6', shape: 'ring' },
  { key: 'sonnet', label: MODELS.rawLarge, color: '#2F4FA8', shape: 'diamond' },
  { key: 'trained', label: MODELS.trained, color: '#B8862F', shape: 'dot' },
] as const;
type Shape = (typeof SERIES)[number]['shape'];

function Marker({ shape, color, size = 14 }: { shape: Shape; color: string; size?: number }) {
  if (shape === 'ring') return <span aria-hidden className="block rounded-full border-[2.5px] bg-white" style={{ width: size, height: size, borderColor: color }} />;
  if (shape === 'diamond') return <span aria-hidden className="block rotate-45 rounded-[2px] ring-2 ring-white" style={{ width: size - 4, height: size - 4, background: color }} />;
  return <span aria-hidden className="block rounded-full ring-2 ring-white" style={{ width: size + 2, height: size + 2, background: color, boxShadow: `0 0 0 6px ${color}22` }} />;
}

function Kpi({ value, label, note }: { value: ReactNode; label: string; note: string }) {
  return (
    <div className="px-6 py-6 sm:px-8 sm:py-7">
      <p className="v2-num text-[clamp(40px,2rem+1.6vw,56px)] leading-none tracking-[-0.02em] text-fg">{value}</p>
      <p className="mt-3 text-[14.5px] font-semibold text-fg">{label}</p>
      <p className="mt-1 text-[13px] text-fg-subtle">{note}</p>
    </div>
  );
}

const TICKS = [0, 25, 50, 75, 100];

/** Dot plot: one row per subject, the three models on a shared 0–100 scale, gain over raw Sonnet on the right. */
function ScoreChart() {
  return (
    <div>
      <div className="grid grid-cols-[minmax(120px,170px)_minmax(0,1fr)_72px] items-end gap-x-5 pb-2 text-[11.5px] text-fg-subtle max-sm:grid-cols-[minmax(0,1fr)_64px]">
        <span className="max-sm:hidden">Subject</span>
        <div className="relative h-4 max-sm:hidden">
          {TICKS.map((t) => <span key={t} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${t}%` }}>{t}</span>)}
        </div>
        <span className="text-right max-sm:col-start-2">vs Sonnet</span>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {HEAD_TO_HEAD.map((r) => {
          const lo = Math.min(r.sonnet, r.trained), hi = Math.max(r.sonnet, r.trained);
          const gain = r.trained - r.sonnet;
          return (
            <li key={r.master} className="grid grid-cols-[minmax(120px,170px)_minmax(0,1fr)_72px] items-center gap-x-5 py-5 max-sm:grid-cols-[minmax(0,1fr)_64px] max-sm:gap-y-3">
              <div>
                <p className="text-[14.5px] font-semibold text-fg">{r.master}</p>
                <p className="mt-0.5 text-[12px] text-fg-subtle">{r.record} vs Sonnet</p>
              </div>
              <div className="relative h-10 max-sm:col-span-2 max-sm:row-start-2">
                {TICKS.map((t) => <span key={t} aria-hidden className="absolute inset-y-0 w-px bg-line" style={{ left: `${t}%` }} />)}
                <span aria-hidden className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-[#B8862F]/40" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
                {SERIES.map((s) => (
                  <span key={s.key} tabIndex={0} aria-label={`${r.master}, ${s.label}: ${fmt(r[s.key])} out of 100`}
                    className="group absolute top-1/2 z-[1] -translate-x-1/2 -translate-y-1/2 cursor-default rounded-full p-2 outline-none focus-visible:ring-2 focus-visible:ring-[#2F4FA8]"
                    style={{ left: `${r[s.key]}%`, zIndex: s.key === 'trained' ? 3 : 2 }}>
                    <Marker shape={s.shape} color={s.color} />
                    <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-navy px-2.5 py-1.5 text-[12px] font-medium text-paper shadow-lg group-hover:block group-focus-visible:block">
                      {s.label} · <b className="tabular-nums">{fmt(r[s.key])}</b>
                    </span>
                  </span>
                ))}
                {/* the trained score is the one figure labelled on the plot */}
                <span aria-hidden className="v2-num absolute -top-3 -translate-x-1/2 text-[13px] leading-none text-fg" style={{ left: `${r.trained}%` }}>{fmt(r.trained)}</span>
              </div>
              <p className="text-right max-sm:col-start-2 max-sm:row-start-1">
                <span className="v2-num text-[20px] leading-none text-fg">{gain >= 0 ? '+' : '−'}{fmt(Math.abs(gain))}</span>
                <span className="block text-[11px] text-fg-subtle">points</span>
              </p>
            </li>
          );
        })}
      </ul>
      <details className="group mt-4 text-[13px] text-fg-muted">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 font-semibold text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
          View as table<ChevronDown aria-hidden className="h-3.5 w-3.5 transition group-open:rotate-180" />
        </summary>
        <table className="mt-3 w-full text-left tabular-nums">
          <thead className="text-[12px] text-fg-subtle"><tr><th className="py-1.5 font-medium">Subject</th>{SERIES.map((s) => <th key={s.key} className="py-1.5 text-right font-medium">{s.label}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {HEAD_TO_HEAD.map((r) => <tr key={r.master}><td className="py-1.5 text-fg">{r.master}</td>{SERIES.map((s) => <td key={s.key} className="py-1.5 text-right">{fmt(r[s.key])}</td>)}</tr>)}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function CostPanel() {
  return (
    <div className="flex h-full flex-col">
      <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">Cost per task</p>
      <p className="mt-1.5 text-[14px] text-fg-muted">{MODELS.trained} vs {MODELS.rawLarge}</p>
      <ul className="mt-6 space-y-5">
        {COST.byMaster.map((m) => (
          <li key={m.master}>
            <p className="flex items-baseline justify-between text-[13.5px]"><span className="text-fg">{m.master}</span><span className="v2-num text-[18px] leading-none text-fg">−{m.pct}%</span></p>
            <span className="mt-2 block h-2 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={`${m.master}: ${m.pct}% lower cost per task`}>
              <span className="rs-bar block h-full rounded-full bg-[#B8862F]" style={{ width: `${m.pct}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-6 rounded-2xl bg-ink-850 px-4 py-3.5 text-[13px] leading-relaxed text-fg-muted">
        The trained model used {COST.moreTokensPct}% <i>more</i> tokens. The saving comes from doing the work to standard on a model with a much lower price per token.
      </p>
      <dl className="mt-auto grid grid-cols-3 gap-3 border-t border-line pt-5 text-center">
        <div><dt className="text-[11.5px] text-fg-subtle">Briefs</dt><dd className="v2-num mt-1 text-[22px] leading-none text-fg">{RECORD.briefs}</dd></div>
        <div><dt className="text-[11.5px] text-fg-subtle">Runs</dt><dd className="v2-num mt-1 text-[22px] leading-none text-fg">{RECORD.briefs * 3}</dd></div>
        <div><dt className="text-[11.5px] text-fg-subtle">Rerun</dt><dd className="v2-num mt-1 text-[22px] leading-none text-fg">0</dd></div>
      </dl>
    </div>
  );
}

export function ResultsShowcase() {
  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr] lg:items-end">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-gold">Results · internal test, 29 Nov 2026</p>
          <h2 id="results-title" className="v2-serif mt-3 text-[clamp(34px,1.4rem+2.4vw,56px)] leading-[1.05] tracking-[-0.015em] text-fg">
            What training did, <span className="v2-accent">measured.</span>
          </h2>
        </div>
        <div className="lg:pb-2">
          <p className="max-w-md text-[16px] leading-relaxed text-fg-muted">
            Small agents trained here, against a larger model with no training, on the same {RECORD.briefs} briefs. Scored 0–100 by the platform&apos;s automated checker.
          </p>
        </div>
      </div>

      <div className="v2-card mt-10 grid overflow-hidden rounded-[24px] sm:grid-cols-3 sm:divide-x divide-line max-sm:divide-y">
        <Kpi value={<>{RECORD.wins}<span className="text-fg-subtle">/{RECORD.briefs}</span></>} label="briefs won against raw Sonnet" note={`${RECORD.ties} tie · ${RECORD.losses} lost`} />
        <Kpi value={<>{fmt(mean('trained'))} <span className="text-[0.5em] text-fg-subtle">vs {fmt(mean('sonnet'))}</span></>} label="mean score out of 100" note="trained Haiku vs raw Sonnet" />
        <Kpi value={<>−{COST.savingPct}%</>} label="lower cost per task" note="measured at list prices on the day" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.65fr_1fr]">
        <figure className="v2-card rounded-[24px] p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <figcaption>
              <h3 className="text-[17px] font-semibold text-fg">Score by subject</h3>
              <p className="mt-1 text-[13px] text-fg-subtle">Mean of 3 briefs per subject, one run each, out of 100</p>
            </figcaption>
            <ul className="flex flex-wrap gap-x-4 gap-y-2 text-[12.5px] text-fg-muted">
              {SERIES.map((s) => <li key={s.key} className="flex items-center gap-2"><span className="flex h-4 w-4 items-center justify-center"><Marker shape={s.shape} color={s.color} size={12} /></span>{s.label}</li>)}
            </ul>
          </div>
          <div className="mt-7"><ScoreChart /></div>
        </figure>
        <div className="v2-card rounded-[24px] p-6 sm:p-8"><CostPanel /></div>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
        <HowWeMeasured />
        <Link href="/results" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-navy px-6 text-[15px] font-semibold text-paper transition hover:bg-navy-hover">
          See every result<ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}

