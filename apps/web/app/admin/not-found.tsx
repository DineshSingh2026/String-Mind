'use client';
/** Admin 404: rendered inside the admin shell (sidebar + top bar stay), so an operator is never stranded. */
import { ArrowLeft, Search } from 'lucide-react';
import { Button } from '@/components/ui';
import { AdminEmpty } from '@/components/admin/ui';

export default function AdminNotFound() {
  const openSearch = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, metaKey: false, bubbles: true }));
  return (
    <div className="hue-panel mx-auto mt-6 max-w-xl px-6 py-4 text-center sm:mt-12">
      <h1 className="sr-only">Page not found</h1>
      <p className="mt-6 font-mono text-[11px] tracking-[0.2em] text-fg-subtle">404 · NOT FOUND</p>
      <AdminEmpty className="!pt-6 !pb-4" title={<span className="text-lg">This page doesn&apos;t exist</span>}
        description="The link may be old, or the console section was renamed. Everything the console offers is in the sidebar and in search." />
      <div className="mb-6 flex flex-col justify-center gap-2 sm:flex-row">
        <Button variant="primary" href="/admin" icon={<ArrowLeft className="h-4 w-4" aria-hidden />}>Back to Command centre</Button>
        <Button variant="outline" onClick={openSearch} icon={<Search className="h-4 w-4" aria-hidden />}>Search <kbd className="kbd ml-1 hidden sm:inline">Ctrl K</kbd></Button>
      </div>
    </div>
  );
}
