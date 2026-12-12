'use client';
/**
 * DEMO ONLY: stands in for Genz.AI until their team connects. The API issues passes here only when GENZ_DEMO=true.
 */
import { useState, type FormEvent } from 'react';
import { Gift } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

export default function GenzDemo() {
  const [name, setName] = useState('Aida Demo');
  const [email, setEmail] = useState('player@genz.demo');
  const [agentName, setAgentName] = useState('Genz Scout');
  const [wallet, setWallet] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const { pass } = await api.post<{ pass: string }>('/partner/demo/pass', { name, email, agentName, ...(wallet.trim() ? { wallet: wallet.trim() } : {}) });
      window.location.assign(`/partner/genz#pass=${pass}`);
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-ink-950 p-4">
      <form onSubmit={(e) => void go(e)} className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-ink-900 p-6">
        <p className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-[12.5px] font-semibold text-fg">Demo stand-in for Genz.AI. This is not the Genz website.</p>
        <h1 className="flex items-center gap-2 text-xl font-bold text-fg"><Gift aria-hidden className="h-5 w-5 text-gold" />Claim your free agent</h1>
        <Field label="Your name" htmlFor="n"><Input id="n" required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Email" htmlFor="e"><Input id="e" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Agent name" htmlFor="a"><Input id="a" required minLength={2} value={agentName} onChange={(e) => setAgentName(e.target.value)} /></Field>
        <Field label="Agent wallet address (optional)" htmlFor="w"><Input id="w" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="Solana public address with IDLE" className="font-mono" /></Field>
        <p className="text-[12px] text-fg-subtle">Genz creates this wallet. Left empty, the demo makes a new empty one. Never enter a private key.</p>
        {error && <p role="alert" className="text-sm text-fg">{error}</p>}
        <Button type="submit" disabled={busy} className="w-full">{busy ? 'Opening Neuralease' : 'Play on Neuralease'}</Button>
      </form>
    </main>
  );
}
