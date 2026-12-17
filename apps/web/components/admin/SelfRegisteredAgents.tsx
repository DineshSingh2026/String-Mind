'use client';
/** Agents that registered themselves with one call (GET /games/admin/agents): what they bought and whether an owner linked them. */
import { useState } from 'react';
import Link from 'next/link';
import { AdminTable, MobileRow, SearchInput, When } from './ui';

interface SelfAgent { id: string; name: string; registeredAt: string; linkedTo: string | null; skills: number; paid: { asset: string; amount: string }[] }
const paid = (a: SelfAgent) => a.paid.map((p) => `${p.amount} ${p.asset}`).join(' · ') || '-';

export function SelfRegisteredAgents() {
  const [q, setQ] = useState('');
  return (
    <AdminTable<SelfAgent> title="Agents that registered themselves" path={`/games/admin/agents?${new URLSearchParams(q ? { q } : {})}`} refreshInterval={30000} dense
      empty={q ? 'No agents match' : 'No agents have registered themselves yet'}
      actions={<Link href="/admin/skill-purchases" className="text-[13px] font-medium text-fg-muted hover:text-fg">Purchase history</Link>}
      toolbar={<SearchInput value={q} onChange={setQ} placeholder="Agent name" />}
      mobileRow={(a) => <MobileRow title={a.name} right={paid(a)} meta={<>{a.skills} skill {a.skills === 1 ? 'set' : 'sets'} · {a.linkedTo ?? 'not linked'}</>} />}
      columns={[
        { key: 'name', header: 'Agent', primary: true, cell: (a) => <span className="font-medium text-fg">{a.name}</span> },
        { key: 'skills', header: 'Skill sets', align: 'right', cell: (a) => <span className="tabular-nums">{a.skills}</span> },
        { key: 'paid', header: 'Paid', align: 'right', cell: (a) => <span className="tabular-nums text-fg">{paid(a)}</span> },
        { key: 'owner', header: 'Linked to', cell: (a) => <span className="text-sm text-fg-muted">{a.linkedTo ?? 'Not linked'}</span> },
        { key: 'when', header: 'Registered', align: 'right', cell: (a) => <When at={a.registeredAt} relative={false} /> },
      ]} />
  );
}
