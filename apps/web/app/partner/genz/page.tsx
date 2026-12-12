'use client';
/**
 * One-click sign-in from Genz: /partner/genz#pass=<signed pass>. The pass is in the fragment so it never reaches
 * a server log; it is posted once and removed from the address bar.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LogoMark } from '@/components/brand/Logo';
import { Spinner } from '@/components/ui';
import { api, errorMessage, setActiveOrg } from '@/lib/api';

export default function GenzEntry() {
  const [error, setError] = useState<string | null>(null);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const pass = new URLSearchParams(window.location.hash.slice(1)).get('pass');
    window.history.replaceState(null, '', window.location.pathname);
    if (!pass) { setError('This link has no sign-in pass. Start again from Genz.'); return; }
    api.post<{ access: string }>('/partner/genz/handoff', { pass })
      .then((r) => { setActiveOrg(null); window.location.replace(r.access === 'games' ? '/app/play' : '/app'); })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-950 p-6 text-center">
      <LogoMark size={48} animate />
      {error ? (
        <>
          <p className="max-w-sm text-fg">{error}</p>
          <Link href="/sign-in" className="text-sm font-semibold text-gold">Sign in</Link>
        </>
      ) : <><Spinner /><p className="text-sm text-fg-muted">Bringing you in from Genz…</p></>}
    </main>
  );
}
