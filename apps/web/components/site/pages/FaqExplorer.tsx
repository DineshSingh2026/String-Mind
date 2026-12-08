'use client';
/** Searchable, filterable FAQ with animated groups. */
import { useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { Search, X } from 'lucide-react';
import { FAQS, FAQ_GROUPS } from '../content';
import { FaqAccordion } from '../FaqAccordion';
import { cx } from '../primitives';

const GROUPS = FAQ_GROUPS;

export function FaqExplorer() {
  const [q, setQ] = useState('');
  const [g, setG] = useState<string | null>(null);
  const term = q.trim().toLowerCase();
  const filtered = useMemo(() => FAQS.filter((f) => (!g || f.group === g) && (!term || `${f.q} ${f.a}`.toLowerCase().includes(term))), [g, term]);
  const mark = (s: string): ReactNode => {
    if (!term) return s;
    const i = s.toLowerCase().indexOf(term);
    if (i < 0) return s;
    return <>{s.slice(0, i)}<mark className="rounded bg-gold/25 px-0.5 text-fg">{s.slice(i, i + term.length)}</mark>{s.slice(i + term.length)}</>;
  };
  return (
    <div className="mx-auto max-w-3xl">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-subtle" />
        <label htmlFor="faq-q" className="sr-only">Search questions</label>
        <input id="faq-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search — e.g. “refund”, “certificate”, “Faculty”"
          className="h-14 w-full rounded-2xl border border-line bg-ink-900 pl-11 pr-11 text-[15px] text-fg shadow-elev-1 placeholder:text-fg-subtle focus:border-gold" />
        {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-fg-subtle hover:text-fg"><X className="h-4 w-4" /></button>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by topic">
        {[null, ...GROUPS].map((x) => {
          const on = g === x;
          const n = FAQS.filter((f) => !x || f.group === x).length;
          return (
            <button key={x ?? 'all'} type="button" aria-pressed={on} onClick={() => setG(x)}
              className={cx('relative min-h-[40px] rounded-full border px-4 py-2 text-[13px] transition', on ? 'border-transparent text-paper' : 'border-line text-fg-muted hover:border-ink-600 hover:text-fg')}>
              {on && <motion.span layoutId="faq-chip" className="absolute inset-0 rounded-full bg-navy" transition={{ type: 'spring', stiffness: 450, damping: 34 }} />}
              <span className="relative font-medium">{x ?? 'All'} <span className={on ? 'text-paper/70' : 'text-fg-subtle'}>{n}</span></span>
            </button>
          );
        })}
      </div>
      <p className="mt-6 text-sm text-fg-subtle" aria-live="polite">{filtered.length} answer{filtered.length === 1 ? '' : 's'}</p>
      <div className="mt-4 space-y-10">
        <AnimatePresence mode="popLayout">
          {GROUPS.map((grp) => {
            const items = filtered.filter((f) => f.group === grp);
            if (!items.length) return null;
            return (
              <motion.section key={grp} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3 }} aria-labelledby={`faq-${grp}`}>
                <h2 id={`faq-${grp}`} className="mb-4 flex items-center gap-4 text-[28px] leading-tight text-fg">{grp}<span className="v2-gold-line flex-1 opacity-60" /></h2>
                <FaqAccordion key={`${grp}-${term}`} items={items} defaultOpen={term ? 0 : null} highlight={mark} />
              </motion.section>
            );
          })}
        </AnimatePresence>
        {filtered.length === 0 && (
          <div className="rounded-2xl border border-dashed border-line px-6 py-12 text-center">
            <p className="font-medium">No answers match “{q}”</p>
            <p className="mt-1 text-sm text-fg-muted">Try a different word, or <Link href="/contact" className="text-gold underline">ask us directly</Link>.</p>
          </div>
        )}
      </div>
    </div>
  );
}
