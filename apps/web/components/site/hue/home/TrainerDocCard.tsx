'use client';
/**
 * A training document as it appears on a listing. Shows a REAL public one when the marketplace has a listing with
 * a document (GET /marketplace/listings/browse?hasDocument=true): its trainer, title, and the first items of each
 * section, verbatim. Otherwise a clearly labelled EXAMPLE document — illustrative text, no trainer, no numbers.
 */
import Link from 'next/link';
import { useRef } from 'react';
import { m, useScroll, useSpring, useTransform } from 'framer-motion';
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
  // scroll .2 → .6 fans the document into three stacked pages (−6° / 0° / +6°, lifted 0 / −14 / −28 px)
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const p = useSpring(useTransform(scrollYProgress, [0.2, 0.6], [0, 1], { clamp: true }), { stiffness: 140, damping: 24 });
  const rotA = useTransform(p, [0, 1], [0, -6]);
  const rotB = useTransform(p, [0, 1], [0, 6]);
  const yA = useTransform(p, [0, 1], [0, -14]);
  const yB = useTransform(p, [0, 1], [0, -28]);
  const xA = useTransform(p, [0, 1], [0, -18]);
  const xB = useTransform(p, [0, 1], [0, 22]);
  let n = 0;
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[540px]">
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[32px] bg-[radial-gradient(60%_60%_at_60%_40%,rgb(var(--violet)/0.22),transparent_70%)] blur-xl" />
      <m.div aria-hidden className="absolute inset-0 rounded-[22px] border border-white/[0.07] bg-ink-900/80 shadow-2xl" style={{ rotate: rotA, y: yA, x: xA }} />
      <m.div aria-hidden className="absolute inset-0 rounded-[22px] border border-white/[0.07] bg-ink-850/80 shadow-2xl" style={{ rotate: rotB, y: yB, x: xB }} />
      <figure data-reveal className={cx('doc-card hue-card hue-card-glow relative overflow-hidden p-5 transition-opacity sm:p-6', loading && 'opacity-80')}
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
                {s.items.map((x) => {
                  const k = n++;
                  return (
                    <li key={x} className="flex gap-2 text-[13px] leading-snug text-fg-muted">
                      <svg aria-hidden viewBox="0 0 20 18" className="mt-[3px] h-2.5 w-2.5 shrink-0"><polygon points="5,1 15,1 19.5,9 15,17 5,17 0.5,9" fill="rgb(var(--gold) / .7)" /></svg>
                      <span className={cx('doc-pass relative', k < 4 && 'is-ctx')} style={{ ['--k' as string]: k }}>{x}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <figcaption className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-electric/20 bg-electric/[0.06] px-3.5 py-2.5 text-xs text-electric-soft">
          <span aria-hidden className="doc-glyph relative inline-flex h-5 w-9 shrink-0 items-center">
            <svg viewBox="0 0 36 20" className="h-full w-full"><polygon points="4,2 12,2 16,10 12,18 4,18 0,10" fill="rgb(var(--gold) / .25)" stroke="rgb(var(--gold))" strokeWidth="1.2" /><polygon points="24,2 32,2 36,10 32,18 24,18 20,10" fill="rgb(var(--cyan) / .25)" stroke="rgb(var(--cyan))" strokeWidth="1.2" /></svg>
            <span className="doc-dot absolute left-[8px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-fg" />
          </span>
          <Sparkles aria-hidden className="h-3.5 w-3.5 shrink-0" /> Used as context in every session with this trainer
          {doc.href && <Link href={doc.href} className="ml-auto font-semibold text-fg underline-offset-4 hover:underline">See the listing →</Link>}
        </figcaption>
      </figure>
    </div>
  );
}
