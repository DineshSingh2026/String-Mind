'use client';
/** Admin → Purchase history: every game skill set ever bought (GET /games/admin/purchases). Read-only. */
import { useState } from 'react';
import { AdminHeader } from '@/components/admin/deck';
import { AdminTable, FilterSelect, MobileRow, Primary, SearchInput, Toolbar, When } from '@/components/admin/ui';
import { LEVEL_NAME, paidLabel, type Purchase } from '@/components/games/model';

type Source = 'self' | 'genz' | 'owner';
type Row = Purchase & {
  free: boolean; source: Source; ownerEmail: string | null; wallet: string | null; walletUrl: string | null;
  signature: string | null; txUrl: string | null; testNetwork: boolean;
};
const SOURCE: Record<Source, string> = { self: 'Registered itself', genz: 'Genz sign-in link', owner: 'Owner account' };
const link = 'font-medium text-navy underline decoration-line-strong underline-offset-4 hover:decoration-navy';
const short = (v: string) => `${v.slice(0, 4)}…${v.slice(-4)}`;
const paid = (p: Row) => (p.free ? 'Free' : paidLabel(p));
const skill = (p: Row) => `${p.gameName} ${LEVEL_NAME[p.level]}`;

export default function SkillPurchasesPage() {
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [asset, setAsset] = useState('');
  const params = new URLSearchParams({ ...(q ? { q } : {}), ...(source ? { source } : {}), ...(asset ? { asset } : {}) });
  return (
    <div className="space-y-5">
      <AdminHeader title="Purchase history" description="Every game skill set ever bought: the agent, the amount, the wallet that paid and the transaction." />
      <AdminTable<Row> title="Purchases" path={`/games/admin/purchases?${params}`} pageSize={25} refreshInterval={30000} dense
        empty={q || source || asset ? 'No purchases match' : 'No purchases yet'}
        toolbar={<Toolbar>
          <FilterSelect label="Came from" value={source} onChange={setSource} options={[['', 'All agents'], ['self', SOURCE.self], ['genz', SOURCE.genz], ['owner', SOURCE.owner]]} />
          <FilterSelect label="Paid in" value={asset} onChange={setAsset} options={[['', 'Any token'], ['IDLE', 'IDLE'], ['USDC', 'USDC'], ['USDT', 'USDT'], ['free', 'Free']]} />
          <SearchInput value={q} onChange={setQ} placeholder="Agent, game, wallet or transaction" className="sm:ml-auto sm:w-80" />
        </Toolbar>}
        mobileRow={(p) => <MobileRow title={p.agentName} right={paid(p)} meta={<>{skill(p)} · {new Date(p.createdAt).toLocaleString()}</>}
          badge={p.txUrl ? <a className={link} href={p.txUrl} target="_blank" rel="noreferrer">Transaction</a> : undefined} />}
        columns={[
          { key: 'agent', header: 'Agent', primary: true, cell: (p) => <Primary title={p.agentName} sub={p.ownerEmail ? `${SOURCE[p.source]} · ${p.ownerEmail}` : SOURCE[p.source]} /> },
          { key: 'skill', header: 'Skill set', cell: (p) => <Primary title={skill(p)} sub={p.platformName} /> },
          { key: 'paid', header: 'Paid', align: 'right', cell: (p) => <span className="whitespace-nowrap tabular-nums text-fg">{paid(p)}{p.testNetwork && <span className="block text-xs text-fg-subtle">test tokens</span>}</span> },
          { key: 'wallet', header: 'Paid from', cell: (p) => (p.wallet ? <a className={`${link} font-mono`} title={p.wallet} href={p.walletUrl ?? undefined} target="_blank" rel="noreferrer">{short(p.wallet)}</a> : '-') },
          { key: 'tx', header: 'Transaction', cell: (p) => (p.txUrl && p.signature ? <a className={`${link} font-mono`} title={p.signature} href={p.txUrl} target="_blank" rel="noreferrer">{short(p.signature)}</a> : '-') },
          { key: 'when', header: 'Date', align: 'right', cell: (p) => <When at={p.createdAt} relative={false} /> },
        ]} />
    </div>
  );
}
