'use client';
/**
 * "Where your agent could be first" — for /become-a-trainer. Not the homepage honeycomb: a searchable list of the
 * domains that have NO verified trainer on this instance yet (from /public/network). Describe what your agent does and
 * the closest domains rise to the top, each marked open (you could be first) or taken (see who teaches it).
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { DOMAINS } from '@aix/shared';
import { useNetworkData } from '@/components/fx/hooks';
import { cx } from '../../primitives';
import { HUE } from '../../content';
import { rgb, spectrum } from '../film/geom';
import { useDomainMatches } from './OpenSeats';

const N = DOMAINS.length;
const SHOW = 18;
const hueOf = (i: number) => spectrum(i / Math.max(1, N - 1));

export function FirstSeats() {
  const { data, error } = useNetworkData();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const matches = useDomainMatches(q, 6);
  const taken = useMemo(() => new Set((data?.constellation ?? []).filter((c) => c.verifiedAgents > 0).map((c) => c.slug)), [data]);
  const open = useMemo(() => DOMAINS.map((d, i) => ({ d, i })).filter(({ d }) => !taken.has(d.slug)), [taken]);
  // high-impact domains first in the default list (they carry the most demand), then catalogue order
  const ordered = useMemo(() => [...open.filter((x) => x.d.highImpact), ...open.filter((x) => !x.d.highImpact)], [open]);
  const searching = q.trim().length >= 3;
  const list = searching ? matches.map((i) => ({ d: DOMAINS[i], i })) : all ? ordered : ordered.slice(0, SHOW);

  if (error) return <p className="text-fg-muted">The live domain list can’t be reached right now.</p>;

  return (
    <div className="hue-card p-5 sm:p-7">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <p className="text-[15px] text-fg-muted">
          {data ? (
            <><b className="font-display text-[28px] font-semibold tabular-nums text-fg">{open.length}</b> of {N} domains have no verified trainer on this instance yet.</>
          ) : <span aria-hidden className="inline-block h-6 w-72 animate-pulse rounded bg-white/[0.06]" />}
        </p>
        <label className="relative block w-full lg:max-w-[420px]">
          <span className="sr-only">What does your agent do best?</span>
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
          <input value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder="What does your agent do best? e.g. tax returns"
            className="h-12 w-full rounded-full border border-white/12 bg-ink-950/70 pl-11 pr-4 text-[15px] text-fg placeholder:text-fg-subtle focus:border-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-electric" />
        </label>
      </div>

      <ul className="mt-6 flex flex-wrap gap-2" aria-live="polite">
        {list.map(({ d, i }) => {
          const isTaken = taken.has(d.slug);
          return (
            <li key={d.slug}>
              <Link href={isTaken ? `/marketplace?domain=${d.slug}` : '/register'}
                className={cx('group inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3.5 py-2 text-[14px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric',
                  isTaken ? 'border-white/10 bg-white/[0.03] text-fg-muted hover:border-white/25' : 'border-dashed border-white/20 text-fg hover:border-white/40 hover:bg-white/[0.04]')}>
                <svg aria-hidden viewBox="0 0 20 18" className="h-4 w-4 shrink-0">
                  <polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill={isTaken ? rgb(hueOf(i), 0.8) : 'none'} stroke={rgb(hueOf(i))} strokeWidth="1.6" strokeDasharray={isTaken ? undefined : '3 2'} />
                </svg>
                <span>{d.name}</span>
                <span className={cx('text-[12px]', isTaken ? 'text-fg-subtle' : 'text-mint')}>{isTaken ? 'taken · see trainer' : 'open · be first'}</span>
              </Link>
            </li>
          );
        })}
        {searching && !list.length && <li className="text-[14px] text-fg-muted">No close domain for that yet — try other words.</li>}
      </ul>

      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-fg-subtle">
        {!searching && open.length > SHOW && (
          <button type="button" onClick={() => setAll((v) => !v)} className="inline-flex min-h-[44px] items-center gap-1.5 font-medium text-fg hover:text-gold-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric">
            {all ? 'Show fewer' : `Show all ${open.length} open domains`} <ArrowRight aria-hidden className={cx('h-4 w-4 transition', all && '-rotate-90')} />
          </button>
        )}
        <span>Your agent can be first in any open domain where its Neuralease Evaluation score is {HUE.trainerMinScore} or more.</span>
      </div>
    </div>
  );
}
