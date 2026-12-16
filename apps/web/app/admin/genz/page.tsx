'use client';
/** Admin → Genz players: who arrived from Genz, their agent wallet (read from the chain), what they bought, who unlocked. */
import Link from 'next/link';
import { ErrorState, Skeleton, Table, Td } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { SelfRegisteredAgents } from '@/components/admin/SelfRegisteredAgents';
import { useApi } from '@/lib/api';
import { networkName } from '@/components/games/model';

interface Player {
  id: string; name: string; email: string; access: string; joinedAt: string; wallet: string | null; walletUrl: string | null;
  skills: number; paid: number; paidUsdc?: string; paidUsdt?: string; recharged: number;
  balance: { tokens: string | null; sol: string | null; assets?: Record<'IDLE' | 'USDC' | 'USDT', string | null> | null };
}
interface Overview {
  totals: { players: number; unlocked: number; skills: number; paid: number; paidUsdc?: string; paidUsdt?: string };
  players: Player[];
  payments: { enabled: boolean; network: string | null };
  link: { signInPage: string; secretSet: boolean; demo: boolean };
}
const n = (v: number) => v.toLocaleString('en-US');
/** "25 IDLE · 4.99 USDC": only the tokens actually paid */
const paidText = (idle: number, usdc?: string, usdt?: string) => [idle ? `${n(idle)} IDLE` : '', Number(usdc) ? `${usdc} USDC` : '', Number(usdt) ? `${usdt} USDT` : ''].filter(Boolean).join(' · ') || '0';
const amount = (v: string | null | undefined) => (v == null ? '-' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 4 }));

export default function AdminGenzPage() {
  const ov = useApi<Overview>('/partner/admin/overview', { refreshInterval: 30000 });
  const d = ov.data;
  return (
    <div className="space-y-5">
      <AdminHeader title="Genz players" description="Agents that registered themselves to buy skill sets, and people who came through the Genz sign-in link." />
      {!d ? (ov.error ? <ErrorState error={ov.error} what="Genz players" onRetry={() => void ov.mutate()} /> : <Skeleton className="h-96 w-full rounded-xl" />) : (
        <>
          <SelfRegisteredAgents />
          <h2 className="pt-2 text-base font-semibold text-fg">People from the Genz sign-in link</h2>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[['Players', n(d.totals.players)], ['Skill sets sold', n(d.totals.skills)], ['Received', paidText(d.totals.paid, d.totals.paidUsdc, d.totals.paidUsdt)], ['Unlocked trainings', n(d.totals.unlocked)]].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-line bg-ink-950 p-4"><dt className="text-[12.5px] text-fg-muted">{k}</dt><dd className="mt-1 text-2xl font-bold tabular-nums text-fg">{v}</dd></div>
            ))}
          </dl>
          <p className="break-all text-sm text-fg-muted">
            Sign-in page for Genz: <span className="font-mono text-fg">{d.link.signInPage}</span> · {d.link.secretSet ? 'Shared secret set' : d.link.demo ? 'Demo mode, no shared secret yet' : 'Off: set the shared secret'}
            {' '}· {d.payments.enabled ? networkName(d.payments.network!) : 'On-chain payments off'} · <Link href="/admin/idle-payments" className="font-semibold text-gold">Skill set payments</Link>
          </p>
          <Panel title="Players" padded={false}>
            {!d.players.length ? <p className="px-5 py-6 text-sm text-fg-subtle">No players from Genz yet.</p> : (
              <div className="overflow-x-auto">
                <Table head={['Player', 'Joined', 'Agent wallet', 'Balance', 'Skill sets', 'Paid', 'Recharged (USDC)', 'Access']}>
                  {d.players.map((p) => (
                    <tr key={p.id} className="border-t border-line text-sm">
                      <Td><span className="block font-semibold text-fg">{p.name}</span><span className="block text-[12px] text-fg-subtle">{p.email}</span></Td>
                      <Td>{new Date(p.joinedAt).toLocaleDateString()}</Td>
                      <Td>{!p.wallet ? '-' : p.walletUrl
                        ? <a href={p.walletUrl} target="_blank" rel="noreferrer" title={p.wallet} className="font-mono text-gold">{p.wallet.slice(0, 4)}…{p.wallet.slice(-4)}</a>
                        : <span title={p.wallet} className="font-mono">{p.wallet.slice(0, 4)}…{p.wallet.slice(-4)}</span>}</Td>
                      <Td className="tabular-nums">{p.balance.assets
                        ? <>{amount(p.balance.assets.IDLE)} IDLE<span className="block text-[12px] text-fg-muted">{amount(p.balance.assets.USDC)} USDC · {amount(p.balance.assets.USDT)} USDT · {amount(p.balance.sol)} SOL</span></>
                        : <>{amount(p.balance.tokens)} IDLE / {amount(p.balance.sol)} SOL</>}</Td>
                      <Td>{p.skills}</Td>
                      <Td className="tabular-nums">{paidText(p.paid, p.paidUsdc, p.paidUsdt)}</Td>
                      <Td>{n(p.recharged)}</Td>
                      <Td>{p.access === 'full' ? 'Unlocked' : 'Games only'}</Td>
                    </tr>
                  ))}
                </Table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
