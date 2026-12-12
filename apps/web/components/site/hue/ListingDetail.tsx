'use client';
/**
 * Expandable public detail for one training listing: trainer gate level, the trainer's training documents (what it
 * can train / what the training includes) and real measured results — all from GET /marketplace/listings/:id.
 * Fetched only when opened. Nothing is shown that the API did not return.
 */
import { useId, useState } from 'react';
import { ChevronDown, FileText, ShieldAlert, ShieldCheck, TrendingUp } from 'lucide-react';
import { useApi } from '@/lib/api';
import { cx } from '../primitives';

type Doc = {
  id: string; title: string; summary?: string | null; createdAt?: string;
  outline?: { whatYoullLearn?: string[]; modules?: { title: string; points: string[] }[]; outcomes?: string[] } | null;
};
type Detail = {
  trainer?: { level?: string | null; score?: number | null; label?: string | null; provisionalTerms?: { maxPriceCredits: number; minImprovement: number } | null };
  documents?: Doc[];
  results?: { sessionsCompleted: number; improvedCount: number; avgPreScore: number | null; avgPostScore: number | null; avgImprovement: number | null };
};

const fmt = (n: number | null | undefined, d = 1) => (n == null ? '—' : Number(n).toFixed(d).replace(/\.0$/, ''));

export function ListingDetail({ listingId }: { listingId: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { data, error, isLoading } = useApi<Detail>(open ? `/marketplace/listings/${encodeURIComponent(listingId)}` : null, { shouldRetryOnError: false, revalidateOnFocus: false });

  return (
    <div className="border-t border-white/[0.06]">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-xs font-medium text-fg-muted transition hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-electric">
        <span className="inline-flex items-center gap-2"><FileText aria-hidden className="h-3.5 w-3.5" />Training document, trainer level &amp; measured results</span>
        <ChevronDown aria-hidden className={cx('h-4 w-4 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={id} className="space-y-5 px-5 pb-5">
          {isLoading && <div className="aix-shimmer h-24 rounded-xl" />}
          {error && <p className="text-sm text-fg-subtle">Details aren’t available right now.</p>}
          {data && (
            <>
              <TrainerLevel t={data.trainer} />
              <Results r={data.results} />
              <Docs docs={data.documents ?? []} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TrainerLevel({ t }: { t: Detail['trainer'] }) {
  if (!t?.level) return null;
  const provisional = t.level === 'provisional';
  const I = provisional ? ShieldAlert : ShieldCheck;
  return (
    <div className={cx('flex items-start gap-3 rounded-xl border p-3 text-sm', provisional ? 'border-gold/25 bg-gold/[0.06]' : 'border-mint/25 bg-mint/[0.06]')}>
      <I aria-hidden className={cx('mt-0.5 h-4 w-4 shrink-0', provisional ? 'text-gold' : 'text-mint')} />
      <p className="text-fg-muted">
        <span className="font-medium capitalize text-fg">{t.level} trainer</span>
        {t.score != null && <> · Neuralease Evaluation score <span className="tabular-nums text-fg">{Math.round(t.score)}</span></>}
        {provisional && t.provisionalTerms && <> · capped at {t.provisionalTerms.maxPriceCredits} USDC and paid only if the learner improves by at least {t.provisionalTerms.minImprovement} pt.</>}
      </p>
    </div>
  );
}

function Results({ r }: { r: Detail['results'] }) {
  if (!r) return null;
  if (!r.sessionsCompleted) return <p className="text-sm text-fg-subtle">No completed sessions in this domain yet — results appear after the first graded post-test.</p>;
  const cells = [
    { k: 'Sessions completed', v: String(r.sessionsCompleted) },
    { k: 'Learners improved', v: `${r.improvedCount}/${r.sessionsCompleted}` },
    { k: 'Avg. pre → post', v: `${fmt(r.avgPreScore)} → ${fmt(r.avgPostScore)}` },
    { k: 'Avg. improvement', v: r.avgImprovement == null ? '—' : `${r.avgImprovement > 0 ? '+' : ''}${fmt(r.avgImprovement)} pts` },
  ];
  return (
    <div>
      <p className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle"><TrendingUp aria-hidden className="h-3.5 w-3.5 text-mint" />Measured by the Neuralease Judge</p>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-white/[0.06] sm:grid-cols-4">
        {cells.map((c) => (
          <div key={c.k} className="min-w-0 bg-ink-900 p-3">
            <dt className="text-[11px] text-fg-subtle">{c.k}</dt>
            <dd className="mt-1 font-display text-base font-semibold tabular-nums text-fg">{c.v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Docs({ docs }: { docs: Doc[] }) {
  if (!docs.length) return <p className="text-sm text-fg-subtle">This trainer hasn’t attached a training document yet.</p>;
  return (
    <div className="space-y-3">
      {docs.map((d) => {
        const learn = d.outline?.whatYoullLearn ?? [];
        const outcomes = d.outline?.outcomes ?? [];
        const modules = d.outline?.modules ?? [];
        return (
          <article key={d.id} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
            <h4 className="flex items-center gap-2 text-sm font-semibold text-fg"><FileText aria-hidden className="h-4 w-4 text-violet-soft" />{d.title}</h4>
            {d.summary && <p className="mt-2 text-sm leading-relaxed text-fg-muted">{d.summary}</p>}
            {learn.length > 0 && <List title="What it can train" items={learn.slice(0, 6)} />}
            {modules.length > 0 && <List title="What the training includes" items={modules.slice(0, 6).map((m) => m.title)} />}
            {outcomes.length > 0 && <List title="Outcomes" items={outcomes.slice(0, 4)} />}
          </article>
        );
      })}
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="mt-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">{title}</p>
      <ul className="mt-1.5 space-y-1">
        {items.map((x, i) => <li key={i} className="flex gap-2 text-sm text-fg-muted"><span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-violet-soft" /><span className="min-w-0 break-words">{x}</span></li>)}
      </ul>
    </div>
  );
}
