import type { ReactNode } from 'react';
import Link from 'next/link';

export type LegalSection = { id: string; title: string; body: ReactNode };

/** Plain, readable layout for the Terms and Privacy pages. */
export function LegalPage({ title, updated, intro, sections }: { title: string; updated: string; intro: ReactNode; sections: LegalSection[] }) {
  return (
    <section className="s-sec-sm">
      <div className="container-x max-w-[820px]">
        <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-gold">Legal</p>
        <h1 className="v2-serif mt-3 text-[clamp(34px,3vw+1rem,52px)] leading-tight text-fg">{title}</h1>
        <p className="mt-2 text-[13.5px] text-fg-subtle">Last updated {updated}</p>
        <div className="mt-6 text-[15.5px] leading-relaxed text-fg-muted">{intro}</div>
        <nav aria-label="On this page" className="mt-8 rounded-[18px] border border-line bg-ink-950 p-5">
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-fg-subtle">On this page</p>
          <ol className="mt-2 grid gap-x-6 gap-y-1 text-[14px] sm:grid-cols-2">
            {sections.map((s, i) => <li key={s.id}><a href={`#${s.id}`} className="text-fg-muted underline-offset-2 hover:text-fg hover:underline">{i + 1}. {s.title}</a></li>)}
          </ol>
        </nav>
        <div className="mt-10 space-y-9">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-28">
              <h2 className="text-[20px] font-semibold text-fg">{i + 1}. {s.title}</h2>
              <div className="mt-2 space-y-3 text-[15px] leading-relaxed text-fg-muted">{s.body}</div>
            </section>
          ))}
        </div>
        <p className="mt-12 border-t border-line pt-6 text-[13.5px] text-fg-subtle">
          Questions about this page? <Link href="/contact" className="font-semibold text-fg underline-offset-2 hover:underline">Contact us</Link>. See also <Link href="/terms" className="underline-offset-2 hover:underline">Terms</Link>, <Link href="/privacy" className="underline-offset-2 hover:underline">Privacy</Link> and <Link href="/security" className="underline-offset-2 hover:underline">Security</Link>.
        </p>
      </div>
    </section>
  );
}
