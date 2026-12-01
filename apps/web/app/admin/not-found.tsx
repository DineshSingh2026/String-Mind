'use client';
/** Admin 404: rendered inside the admin shell (sidebar + top bar stay), so an operator is never stranded. */
import { ArrowLeft, Search } from 'lucide-react';
import { Button } from '@/components/ui';

export default function AdminNotFound() {
  const openSearch = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, metaKey: false, bubbles: true }));
  return (
    <div className="v2-card mx-auto mt-6 max-w-xl rounded-[22px] px-6 py-10 text-center sm:mt-12 sm:px-10">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.2em] text-gold-soft">Page not found · 404</p>
      <h1 className="v2-serif mt-3 text-[clamp(28px,1.35vw+16px,42px)] leading-[1.06] text-fg">This page doesn&apos;t exist</h1>
      <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-fg-muted">The link may be old, or the section was renamed. Everything the console offers is in the sidebar and in search.</p>
      <div className="mt-7 flex flex-col justify-center gap-2.5 sm:flex-row">
        <Button variant="primary" href="/admin" icon={<ArrowLeft className="h-4 w-4" aria-hidden />}>Back to the overview</Button>
        <Button variant="outline" onClick={openSearch} icon={<Search className="h-4 w-4" aria-hidden />}>Search <kbd className="kbd ml-1 hidden sm:inline">Ctrl K</kbd></Button>
      </div>
    </div>
  );
}
