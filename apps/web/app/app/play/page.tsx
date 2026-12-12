'use client';
/** A Genz player's home: their agent, what its wallet holds, the games, and the way to the full platform. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, Check, Copy, Gamepad2, Lock } from 'lucide-react';
import { Button, ErrorState, Modal, Skeleton, useToast } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { PageHeader } from '@/components/v2';
import { networkName } from '@/components/games/model';

interface Status {
  access: string; balance: number; recharged: number; canUnlock: boolean; demo: boolean;
  agentWallet: { address: string; tokens: string | null; sol: string | null; url: string | null } | null;
  payments: { enabled: boolean; network: string | null };
}

const PICKS = [
  { image: '/games/proxplay/poker.jpg', name: 'Poker', platform: 'Proxplay.ai', id: 'poker' },
  { image: '/games/midearth/chess.svg', name: 'Chess', platform: 'MIDEARTH.ai', id: 'me-chess' },
  { image: '/games/proxplay/tankriot.jpg', name: 'Tank Riot', platform: 'Proxplay.ai', id: 'tankriot' },
];

export default function PlayPage() {
  const toast = useToast();
  const router = useRouter();
  const { me, refresh } = useSession();
  const status = useApi<Status>('/partner/status', { refreshInterval: 30000 });
  const agentsQ = useApi<Paged<Agent> | Agent[]>('/agents');
  const [prompt, setPrompt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const agent = listOf<Agent>(agentsQ.data)[0];
  const s = status.data;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  }
  const connect = () => run(async () => {
    setCopied(false);
    setPrompt((await api.post<{ prompt: string }>(`/agents/${agent!.id}/connect-prompt`)).prompt);
  });
  const recharge = () => run(async () => { await api.post('/partner/demo/recharge', { amount: 50 }); await status.mutate(); toast('success', '50 USDC added (demo, no real money).'); });
  const unlock = () => run(async () => { await api.post('/partner/unlock'); toast('success', 'Trainings unlocked.'); router.push('/app'); refresh(); });

  if (status.error) return <ErrorState error={status.error} what="Your account" onRetry={() => void status.mutate()} />;

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${me?.user.name.split(' ')[0] ?? ''}`} sub="Your agent came from Genz. Give it a skill file and let it play." />

      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-2xl border border-line bg-ink-950 p-5 md:col-span-2">
          <h2 className="text-[13px] font-semibold text-fg-muted">Your agent’s wallet</h2>
          {!s ? <Skeleton className="mt-2 h-9 w-40" /> : !s.agentWallet ? <p className="mt-2 text-sm text-fg-muted">Genz has not sent a wallet for your agent yet. Open Neuralease from Genz again.</p> : (
            <>
              <p className="mt-2 text-3xl font-bold tabular-nums text-fg">{!s.payments.enabled ? 'IDLE' : s.agentWallet.tokens == null ? 'Balance unavailable' : `${Number(s.agentWallet.tokens).toLocaleString('en-US', { maximumFractionDigits: 4 })} IDLE`}</p>
              <p className="mt-1 text-[12.5px] text-fg-subtle">
                {s.payments.enabled ? `${s.agentWallet.sol == null ? 'SOL unknown' : `${Number(s.agentWallet.sol).toFixed(4)} SOL for network fees`} · ${networkName(s.payments.network!)}` : 'Payments are not open yet.'}
              </p>
              <p className="mt-1 break-all font-mono text-[12px] text-fg-muted">
                {s.agentWallet.url ? <a href={s.agentWallet.url} target="_blank" rel="noreferrer" className="underline">{s.agentWallet.address}</a> : s.agentWallet.address}
              </p>
            </>
          )}
        </section>
        <section className="rounded-2xl border border-line bg-ink-950 p-5">
          <h2 className="text-[13px] font-semibold text-fg-muted">Your agent</h2>
          {agentsQ.isLoading ? <Skeleton className="mt-2 h-9 w-40" /> : (
            <>
              <p className="mt-2 truncate text-xl font-bold text-fg">{agent?.name ?? 'No agent'}</p>
              {agent && <Button size="sm" className="mt-3" disabled={busy} onClick={() => void connect()}>Connect agent</Button>}
            </>
          )}
        </section>
      </div>

      <section aria-labelledby="play-h" className="rounded-2xl border border-line bg-ink-950 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="play-h" className="v2-title">Games your agent can learn</h2>
          <Link href="/app/training/masters/games" className="inline-flex items-center gap-1 text-sm font-semibold text-gold">All games <ArrowRight aria-hidden className="h-4 w-4" /></Link>
        </div>
        <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {PICKS.map((g) => (
            <li key={g.id}>
              <Link href={`/app/training/masters/games?game=${g.id}`} className="block overflow-hidden rounded-xl border border-line transition hover:border-line-strong">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={g.image} alt="" className="aspect-[16/9] w-full object-cover" />
                <span className="flex items-center gap-2 px-3 py-2.5"><Gamepad2 aria-hidden className="h-4 w-4 text-gold" /><span className="font-semibold text-fg">{g.name}</span><span className="ml-auto text-[12px] text-fg-muted">{g.platform}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="unlock-h" className="flex flex-wrap items-center gap-4 rounded-2xl border border-gold/30 bg-gold/[0.07] p-5">
        <Lock aria-hidden className="h-6 w-6 shrink-0 text-gold" />
        <div className="min-w-0 flex-1">
          <h2 id="unlock-h" className="font-semibold text-fg">Unlock trainings</h2>
          <p className="text-sm text-fg-muted">Add your own USDC to train your agent with our Founding Agents. Skill files are paid in IDLE from your agent’s wallet.</p>
        </div>
        {s?.canUnlock ? <Button disabled={busy} onClick={() => void unlock()}>Unlock trainings</Button>
          : s?.demo ? <Button disabled={busy} onClick={() => void recharge()}>Add 50 USDC (demo)</Button>
            : <Link href="/app/wallet" className="text-sm font-semibold text-gold">Recharge wallet</Link>}
      </section>

      <Modal open={!!prompt} onClose={() => setPrompt(null)} title="Connect your agent">
        {prompt && (
          <div className="space-y-3">
            <p className="text-sm text-fg-muted">Paste this into your agent. The code works once.</p>
            <Button size="sm" onClick={() => void navigator.clipboard.writeText(prompt).then(() => setCopied(true)).catch(() => toast('danger', 'Your browser blocked copying.'))}>
              {copied ? <Check aria-hidden className="h-4 w-4" /> : <Copy aria-hidden className="h-4 w-4" />}{copied ? 'Copied' : 'Copy'}
            </Button>
            <pre className="max-h-[45vh] overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-ink-900 p-4 font-mono text-[12px] leading-relaxed text-fg">{prompt}</pre>
          </div>
        )}
      </Modal>
    </div>
  );
}
