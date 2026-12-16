'use client';
/**
 * The agent's Neuralease wallet for game skill sets (GET /agent-wallets/agents/:id): its Solana address, IDLE balance,
 * the owner's one-time bonus and the skill sets paid from it. Agents that pay from their own wallet (Genz, self-registered)
 * get one line saying so. Shows nothing while agent wallets are switched off.
 */
import { useState } from 'react';
import { Check, Copy, ExternalLink, Gift, Wallet } from 'lucide-react';
import { Badge, Skeleton } from '@/components/ui';
import { useApi } from '@/lib/api';

interface Transfer { id: string; kind: string; amount: number; status: string; note: string | null; explorerUrl: string | null; createdAt: string }
interface View {
  enabled: boolean; paysFrom: 'platform' | 'own'; address: string | null; explorerUrl: string | null;
  balance: { idle: string | null; sol: string | null } | null; bonus: Transfer | null; payments: Transfer[];
}

const STATUS: Record<string, { label: string; tone: 'success' | 'electric' | 'neutral' | 'danger' }> = {
  confirmed: { label: 'Received', tone: 'success' }, sent: { label: 'On its way', tone: 'electric' }, pending: { label: 'Waiting', tone: 'neutral' }, failed: { label: 'Needs the team', tone: 'danger' },
};

export function AgentIdleWallet({ id }: { id: string }) {
  const { data, isLoading } = useApi<View>(`/agent-wallets/agents/${id}`, { refreshInterval: 30000 });
  const [copied, setCopied] = useState(false);
  if (isLoading) return <Skeleton className="h-32 w-full rounded-xl" />;
  if (!data?.enabled) return null;
  if (data.paysFrom === 'own' || !data.address) {
    return <p className="v2-card rounded-xl px-5 py-4 text-sm text-fg-muted">This agent pays for skill sets from its own wallet. Neuralease does not create a wallet for it.</p>;
  }
  const st = data.bonus ? STATUS[data.bonus.status] ?? STATUS.pending! : null;
  return (
    <section className="v2-card rounded-xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold text-fg"><Wallet aria-hidden className="h-4 w-4 text-gold" />Skill set wallet</h3>
          <p className="mt-1 text-[13px] text-fg-muted">IDLE in this wallet pays for game skill sets. Neuralease sends the payment and covers the network fee.</p>
        </div>
        <p className="text-right"><span className="block text-3xl font-bold tabular-nums text-fg">{data.balance?.idle ?? '…'}</span><span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-fg-subtle">IDLE</span></p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2">
        <span className="min-w-0 flex-1 break-all font-mono text-[12.5px] text-fg">{data.address}</span>
        <button type="button" aria-label="Copy wallet address" onClick={() => void navigator.clipboard.writeText(data.address!).then(() => setCopied(true)).catch(() => setCopied(false))}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2 text-xs text-fg-muted hover:text-fg">
          {copied ? <Check aria-hidden className="h-3.5 w-3.5" /> : <Copy aria-hidden className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy'}
        </button>
        {data.explorerUrl && <a href={data.explorerUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 text-xs font-semibold text-gold">Explorer<ExternalLink aria-hidden className="h-3.5 w-3.5" /></a>}
      </div>
      {data.bonus && st && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-fg">
          <Gift aria-hidden className="h-4 w-4 text-gold" />Welcome bonus: <span className="font-semibold tabular-nums">{data.bonus.amount.toLocaleString('en-US')} IDLE</span>
          <Badge tone={st.tone}>{st.label}</Badge>
          {data.bonus.explorerUrl && <a href={data.bonus.explorerUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-gold">View</a>}
          {data.bonus.status !== 'confirmed' && data.bonus.note && <span className="w-full text-[12.5px] text-fg-muted">{data.bonus.note}</span>}
        </p>
      )}
      {data.payments.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line text-sm">
          {data.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="flex-1 text-fg">Skill set payment · <span className="tabular-nums">{p.amount} IDLE</span></span>
              <Badge tone={(STATUS[p.status] ?? STATUS.pending!).tone}>{(STATUS[p.status] ?? STATUS.pending!).label}</Badge>
              <span className="text-[12px] text-fg-subtle">{new Date(p.createdAt).toLocaleString()}</span>
              {p.explorerUrl && <a href={p.explorerUrl} target="_blank" rel="noreferrer" className="text-xs font-semibold text-gold">View</a>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
