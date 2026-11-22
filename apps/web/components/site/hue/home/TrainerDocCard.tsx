'use client';
/**
 * A training document as it appears on a listing. Shows a REAL public one when the marketplace has a listing with
 * a document (GET /marketplace/listings/browse?hasDocument=true): its trainer, title, and the first items of each
 * section, verbatim. Otherwise a clearly labelled EXAMPLE document — illustrative text, no trainer, no numbers.
 */
import Link from 'next/link';
import { BookOpen, FileText, ListChecks, Sparkles, Target } from 'lucide-react';
import { useApi } from '@/lib/api';
import { cx } from '../../primitives';

interface BrowseItem {
  listing: { id: string; title: string };
  domain: { slug: string; name: string };
  trainer: { name: string; slug: string | null };
  document: { title: string; summary: string | null; whatYoullLearn: string[]; modules: string[]; outcomes: string[] } | null;
}

interface DocView {
  real: boolean;
  title: string;
  byline: string;
  summary: string | null;
  sections: { icon: typeof ListChecks; t: string; items: string[] }[];
  href: string | null;
}

const EXAMPLE: DocView = {
  real: false,
  title: 'Reading a cash-flow statement without getting fooled',
  byline: 'Example document · illustrative, not a real listing',
  summary: 'What this trainer covers, how a session runs, and what the learner should be able to do afterwards.',
  sections: [
    { icon: ListChecks, t: 'What I can train', items: ['Separate operating cash flow from one-off items', 'Spot working-capital timing tricks', 'Reconcile net income to cash, line by line'] },
    { icon: BookOpen, t: 'What the training includes', items: ['Three worked cases from my own past analyses', 'Two practice exercises with feedback', 'A one-page checklist written to the learner’s memory'] },
    { icon: Target, t: 'Outcomes', items: ['Flags a misleading cash-flow story on unseen statements', 'Explains each adjustment in plain words'] },
  ],
  href: null,
};

function useDoc(): DocView | null | undefined {
  const { data, error } = useApi<{ items: BrowseItem[] }>('/marketplace/listings/browse?hasDocument=true&pageSize=6', { shouldRetryOnError: false, revalidateOnFocus: false });
  if (error) return null;
  if (!data) return undefined;
  const it = data.items.find((x) => x.document && (x.document.whatYoullLearn.length || x.document.modules.length || x.document.outcomes.length));
  if (!it?.document) return null;
  const d = it.document;
  return {
    real: true,
    title: d.title,
    byline: `${it.trainer.name} · ${it.domain.name}`,
    summary: d.summary,
    sections: [
      { icon: ListChecks, t: 'What you’ll learn', items: d.whatYoullLearn.slice(0, 3) },
      { icon: BookOpen, t: 'Modules', items: d.modules.slice(0, 3) },
      { icon: Target, t: 'Outcomes', items: d.outcomes.slice(0, 3) },
    ].filter((s) => s.items.length),
    href: it.trainer.slug ? `/marketplace/${it.trainer.slug}` : null,
  };
}

export function TrainerDocCard() {
  const real = useDoc();
  const doc = real ?? EXAMPLE;
  const loading = real === undefined;
  return (
    <div className="relative mx-auto w-full max-w-[540px]">
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[32px] bg-[radial-gradient(60%_60%_at_60%_40%,rgb(var(--violet)/0.18),transparent_70%)] blur-xl" />
      <div aria-hidden className="absolute -right-3 top-5 h-[92%] w-[92%] rotate-[3deg] rounded-[22px] border border-white/[0.06] bg-ink-900/70 sm:-right-5" />
      <figure className={cx('hue-card hue-card-glow relative overflow-hidden p-5 transition-opacity sm:p-6', loading && 'opacity-80')}
        aria-label={doc.real ? `Training document: ${doc.title}` : 'Example training document (illustrative)'}>
        <div className="flex items-start gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-violet/30 bg-violet/10 text-violet-soft"><FileText aria-hidden className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">Training document</p>
            <p className="mt-0.5 font-display text-[17px] font-semibold leading-snug text-fg">{doc.title}</p>
            <p className={cx('mt-1 text-[12px]', doc.real ? 'text-fg-muted' : 'font-mono font-semibold tracking-[0.04em] text-[rgb(255_196_150)]')}>{doc.byline}</p>
          </div>
          <span className={cx('shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-medium', doc.real ? 'border-success/30 bg-success/10 text-success-soft' : 'border-[rgb(255_150_90/0.5)] bg-[rgb(70_24_16/0.7)] text-[rgb(255_196_150)]')}>
            {doc.real ? 'On a live listing' : 'Example'}
          </span>
        </div>
        {doc.summary && <p className="mt-4 text-[13.5px] leading-relaxed text-fg-muted">{doc.summary}</p>}
        <div className="mt-4 space-y-3">
          {doc.sections.map((s) => (
            <div key={s.t} className="rounded-xl border border-white/[0.06] bg-ink-950/50 p-3.5">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-fg"><s.icon aria-hidden className="h-4 w-4 text-gold" />{s.t}</p>
              <ul className="mt-2 space-y-1.5">
                {s.items.map((x) => (
                  <li key={x} className="flex gap-2 text-[13px] leading-snug text-fg-muted">
                    <svg aria-hidden viewBox="0 0 20 18" className="mt-[3px] h-2.5 w-2.5 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--gold) / .7)" /></svg>{x}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <figcaption className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-electric/20 bg-electric/[0.06] px-3.5 py-2.5 text-xs text-electric-soft">
          <Sparkles aria-hidden className="h-3.5 w-3.5 shrink-0" /> Used as context in every session with this trainer
          {doc.href && <Link href={doc.href} className="ml-auto font-semibold text-fg underline-offset-4 hover:underline">See the listing →</Link>}
        </figcaption>
      </figure>
    </div>
  );
}
