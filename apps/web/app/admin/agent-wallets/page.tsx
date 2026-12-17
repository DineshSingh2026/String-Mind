'use client';
/**
 * Admin → Agent wallets. There is one platform wallet, the admin wallet: it receives every payment (skill sets and
 * courses, in IDLE, USDC or USDT), sends each owner's bonus (any of the three tokens, set here) and a little SOL to
 * every new agent wallet, and pays every network fee. Agents that owners connect get a Neuralease wallet; Genz and other
 * self-registered agents pay from their own wallet. Backed by /agent-wallets/admin/*.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Alert, Badge, Button, ErrorState, Input, Skeleton, Table, Td, fmtDateTime, useToast } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { networkName, type Asset } from '@/components/games/model';

const TOKENS: Asset[] = ['IDLE', 'USDC', 'USDT'];
type Amounts = Record<Asset, string>;
interface Bal { idle: string | null; usdc?: string | null; usdt?: string | null; sol: string | null; assets?: Record<Asset, string | null> }
interface Transfer {
  id: string; kind: 'bonus' | 'bonus_email' | 'order' | 'test_tokens' | 'course' | 'sol'; kindLabel?: string; asset?: string; amount: number; amountText?: string;
  status: string; note: string | null; explorerUrl: string | null; createdAt: string;
  agentId: string; agentName: string; ownerEmail: string; fromAddress: string; toAddress: string;
}
interface Overview {
  enabled: boolean; switchedOn: boolean; paymentsEnabled: boolean; network: string; mint: string | null;
  adminKeyOnServer?: boolean;
  tokens?: { asset: Asset; mint: string | null; payable: boolean; explorerUrl: string | null }[];
  settings: { bonusEnabled: boolean; bonusAmount: number; bonus?: Amounts; solAmount?: string; connectPercent?: number; connectDailyLimit?: number; connectNetworkLimit?: number };
  adminWallet: { address: string; explorerUrl: string; balance: Bal | null } | null;
  totals: {
    wallets: number; owners?: number; bonusesSent: number; bonusIdle: number; bonusesWaiting: number; solSent?: number; walletPayments: number;
    coursePayments?: number; testTokensSent?: number; failed: number;
    bonusByToken?: Record<string, string>; paidFromWallets?: { skillSets: Record<string, string>; courses: Record<string, string> }; solSentTotal?: string;
  };
  transfers: Transfer[];
}
const link = 'font-medium text-navy underline decoration-line-strong underline-offset-4 hover:decoration-navy';
const TONE: Record<string, 'success' | 'electric' | 'neutral' | 'danger'> = { confirmed: 'success', sent: 'electric', pending: 'neutral', failed: 'danger' };
const LABEL: Record<string, string> = { confirmed: 'Confirmed', sent: 'Sent', pending: 'Waiting', failed: 'Failed' };
const KIND: Record<string, string> = { bonus: 'Owner bonus', bonus_email: 'Verified email bonus', sol: 'SOL for fees', order: 'Skill set payment', course: 'Course payment', test_tokens: 'Test tokens' };

const nonZero = (v: string | null | undefined) => !!v && Number(v) !== 0;
/** "1,000 IDLE · 5 USDC" from { IDLE: '1000', USDC: '5', ... }; '—' when all are zero */
function sumText(m: Record<string, string> | undefined, keys: string[] = [...TOKENS, 'SOL']) {
  const parts = keys.filter((k) => nonZero(m?.[k])).map((k) => `${Number(m![k]).toLocaleString('en-US', { maximumFractionDigits: 9 })} ${k}`);
  return parts.length ? parts.join(' · ') : '—';
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-[12.5px] text-fg-muted">{label}</dt><dd className="mt-0.5 break-words text-[15px] font-semibold tabular-nums text-fg">{value}</dd></div>;
}

/** Owners who sign up by connecting an agent get the bonus in two parts, with limits against people making many accounts. */
function ConnectSplit({ settings, busy, onSave }: { settings: Overview['settings']; busy: boolean; onSave: (patch: Record<string, number>, done: string) => Promise<void> }) {
  const saved = { connectPercent: settings.connectPercent ?? 70, connectDailyLimit: settings.connectDailyLimit ?? 200, connectNetworkLimit: settings.connectNetworkLimit ?? 3 };
  const [f, setF] = useState<Record<keyof typeof saved, string>>({ connectPercent: String(saved.connectPercent), connectDailyLimit: String(saved.connectDailyLimit), connectNetworkLimit: String(saved.connectNetworkLimit) });
  const keys = Object.keys(saved) as (keyof typeof saved)[];
  const valid = keys.every((k) => /^\d+$/.test(f[k])) && Number(f.connectPercent) <= 100;
  const changed = keys.some((k) => Number(f[k]) !== saved[k]);
  const idle = Number(settings.bonus?.IDLE ?? settings.bonusAmount), pct = Math.min(100, Number(f.connectPercent) || 0);
  const first = Math.floor((idle * pct) / 100);
  const fields: [keyof typeof saved, string][] = [['connectPercent', '% sent on connecting'], ['connectDailyLimit', 'New accounts paid per day'], ['connectNetworkLimit', 'Per network, per day']];
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void onSave(Object.fromEntries(keys.map((k) => [k, Number(f[k])])), 'Saved. It applies to accounts that have not had their bonus yet.'); }}>
      {fields.map(([k, label]) => (
        <label key={k} className="block"><span className="block text-[13px] font-medium text-fg-muted">{label}</span>
          <Input inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.trim() })} className="mt-1 w-44 tabular-nums" /></label>
      ))}
      <Button type="submit" disabled={busy || !valid || !changed}>Save</Button>
      {idle > 0 && <p className="w-full text-[12.5px] text-fg-muted">{first.toLocaleString('en-US')} IDLE when the agent connects, {(idle - first).toLocaleString('en-US')} IDLE when the owner verifies an email. Accounts over a daily limit get their bonus on a later day.</p>}
    </form>
  );
}

export default function AdminAgentWalletsPage() {
  const toast = useToast();
  const ov = useApi<Overview>('/agent-wallets/admin/overview', { refreshInterval: 20000 });
  const d = ov.data;
  const [bonus, setBonus] = useState<Amounts | null>(null);
  const [solAmount, setSolAmount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saved: Amounts | null = d ? (d.settings.bonus ?? { IDLE: String(d.settings.bonusAmount), USDC: '0', USDT: '0' }) : null;
  useEffect(() => { if (saved && !bonus) setBonus(saved); if (d && solAmount === null) setSolAmount(d.settings.solAmount ?? '0.01'); }, [d, saved, bonus, solAmount]);

  async function save(patch: Record<string, unknown>, done: string) {
    setBusy(true);
    try { await api.put('/agent-wallets/admin/settings', patch); toast('success', done); await ov.mutate(); }
    catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(false); }
  }
  async function retry(id: string) {
    setBusy(true);
    try { await api.post(`/agent-wallets/admin/transfers/${id}/retry`); toast('success', 'Sent again.'); await ov.mutate(); }
    catch (e) { toast('danger', errorMessage(e)); }
    finally { setBusy(false); }
  }

  const payable = (a: Asset) => d?.tokens?.find((t) => t.asset === a)?.payable ?? a === 'IDLE';
  const changed = !!bonus && !!saved && (TOKENS.some((a) => Number(bonus[a] || 0) !== Number(saved[a])) || Number(solAmount) !== Number(d?.settings.solAmount ?? '0.01'));
  const bal = d?.adminWallet?.balance;
  const balOf = (a: Asset) => bal?.assets?.[a] ?? (a === 'IDLE' ? bal?.idle : a === 'USDC' ? bal?.usdc : bal?.usdt) ?? null;
  const t = d?.totals;

  return (
    <div className="space-y-5">
      <AdminHeader title="Agent bonus and wallets" description="Set the owner bonus here (Owner bonus box, below). One wallet runs everything: the admin wallet receives every payment and sends each owner's bonus and a little SOL to every new agent wallet. Agents from Genz and other self-registered agents pay from their own wallet." />
      {!d ? (ov.error ? <ErrorState error={ov.error} what="agent wallets" onRetry={() => void ov.mutate()} /> : <Skeleton className="h-96 w-full rounded-xl" />) : (
        <>
          <Panel title={d.enabled ? `On · ${networkName(d.network)}` : 'Off'}>
            {!d.enabled && (
              <p className="mb-3 text-sm text-fg-muted">
                {!d.paymentsEnabled ? 'On-chain payments are off, so agent wallets are off too. ' : ''}
                {!d.switchedOn ? 'Set AGENT_WALLETS_ENABLED=true on the API to switch agent wallets on. ' : ''}
                Until then no wallets are made and no bonus is sent.
              </p>
            )}
            {d.adminKeyOnServer === false && d.switchedOn && (
              <Alert tone="warning" title="The admin wallet key is not on the server">Set IDLE_PAYMENT_WALLET_KEY on the API. Until then no bonus, SOL or refund can be sent.</Alert>
            )}
            {d.adminWallet ? (
              <div className="min-w-0">
                <p className="font-semibold text-fg">Admin wallet (main)</p>
                <p className="mt-0.5 text-[12.5px] text-fg-muted">Receives every payment, sends every bonus and pays every network fee. Keep each bonus token and some SOL in it.</p>
                <a className={`${link} mt-2 block break-all font-mono text-[12.5px]`} href={d.adminWallet.explorerUrl} target="_blank" rel="noreferrer">{d.adminWallet.address}</a>
                <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
                  {TOKENS.map((a) => <Stat key={a} label={a} value={payable(a) ? (balOf(a) ?? '…') : <span className="font-normal text-fg-subtle">not set up</span>} />)}
                  <Stat label="SOL" value={bal?.sol ?? '…'} />
                </dl>
                {!bal && <p className="mt-2 text-[12.5px] text-fg-subtle">Balances show when payments are on.</p>}
              </div>
            ) : <p className="text-sm text-fg-muted">No admin wallet is set (IDLE_PAYMENT_WALLET).</p>}
            <p className="mt-3 text-[12.5px] text-fg-muted">Payments from Genz and other agents&apos; own wallets are listed in <Link className={link} href="/admin/idle-payments">Skill set payments</Link> and <Link className={link} href="/admin/course-payments">Course payments</Link>.</p>
          </Panel>

          <Panel title="Owner bonus">
            <p className="text-[13px] text-fg-muted">Sent once per owner, when they connect their first agent. Give any of the tokens; 0 means none of that token. The SOL goes to every new agent wallet so it can pay its own network fees.</p>
            {bonus && (
              <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => {
                e.preventDefault();
                void save({ bonus: Object.fromEntries(TOKENS.map((a) => [a, bonus[a] || '0'])), solAmount: solAmount || '0' }, 'Bonus saved. It applies to owners who have not had their bonus yet.');
              }}>
                {TOKENS.map((a) => (
                  <label key={a} className="block">
                    <span className="block text-[13px] font-medium text-fg-muted">{a} per owner{!payable(a) && ' (not set up)'}</span>
                    <Input inputMode="decimal" value={bonus[a]} onChange={(e) => setBonus({ ...bonus, [a]: e.target.value.trim() })} className="mt-1 w-32 tabular-nums" disabled={!payable(a) && !nonZero(bonus[a])} />
                  </label>
                ))}
                <label className="block">
                  <span className="block text-[13px] font-medium text-fg-muted">SOL per agent wallet</span>
                  <Input inputMode="decimal" value={solAmount ?? ''} onChange={(e) => setSolAmount(e.target.value.trim())} className="mt-1 w-32 tabular-nums" />
                </label>
                <Button type="submit" disabled={busy || !changed}>Save</Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => void save({ bonusEnabled: !d.settings.bonusEnabled }, d.settings.bonusEnabled ? 'Bonus paused.' : 'Bonus switched on.')}>
                  {d.settings.bonusEnabled ? 'Pause the bonus' : 'Switch the bonus on'}
                </Button>
                <Badge tone={d.settings.bonusEnabled ? 'success' : 'neutral'}>{d.settings.bonusEnabled ? 'Bonus on' : 'Bonus paused'}</Badge>
              </form>
            )}
            {t && (
              <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5 text-sm sm:grid-cols-3 lg:grid-cols-4">
                <Stat label="Agent wallets" value={t.wallets} />
                <Stat label="Owners paid a bonus" value={t.owners ?? t.bonusesSent} />
                <Stat label="Bonus given" value={t.bonusByToken ? sumText(t.bonusByToken, TOKENS) : `${t.bonusIdle.toLocaleString('en-US')} IDLE`} />
                <Stat label="Waiting to send" value={t.bonusesWaiting} />
                <Stat label="SOL sent to agent wallets" value={t.solSentTotal != null ? `${t.solSentTotal} SOL (${t.solSent ?? 0})` : '—'} />
                <Stat label="Skill sets paid from wallets" value={<>{t.walletPayments}<span className="block text-[12px] font-normal text-fg-muted">{sumText(t.paidFromWallets?.skillSets, TOKENS)}</span></>} />
                <Stat label="Courses paid from wallets" value={<>{t.coursePayments ?? 0}<span className="block text-[12px] font-normal text-fg-muted">{sumText(t.paidFromWallets?.courses, TOKENS)}</span></>} />
                <Stat label="Failed" value={t.failed} />
                {t.testTokensSent ? <Stat label="Test tokens sent" value={t.testTokensSent} /> : null}
              </dl>
            )}
          </Panel>

          <Panel title="Bonus for owners who start by connecting an agent">
            <p className="mb-3 text-[13px] text-fg-muted">This is how every new owner joins, and the bonus above is sent to them in two parts. Owners who signed up with an email before this get it all at once.</p>
            <ConnectSplit settings={d.settings} busy={busy} onSave={save} />
          </Panel>

          <Panel title="Latest transfers" padded={false}>
            {!d.transfers.length ? <p className="px-5 py-6 text-sm text-fg-subtle">Nothing sent yet.</p> : (
              <div className="overflow-x-auto">
                <Table head={['What', 'Agent', 'Owner', 'Amount', 'Status', 'When', '']}>
                  {d.transfers.map((x) => (
                    <tr key={x.id} className="border-t border-line text-sm align-top">
                      <Td>{x.kindLabel ?? KIND[x.kind] ?? x.kind}</Td>
                      <Td>{x.agentName}</Td>
                      <Td>{x.ownerEmail}</Td>
                      <Td className="tabular-nums">{x.amountText ?? x.amount.toLocaleString('en-US')} {x.asset ?? 'IDLE'}</Td>
                      <Td><Badge tone={TONE[x.status] ?? 'neutral'}>{LABEL[x.status] ?? x.status}</Badge>{x.note && x.status !== 'confirmed' && <span className="mt-1 block max-w-xs text-[12px] text-fg-muted">{x.note}</span>}</Td>
                      <Td className="whitespace-nowrap">{fmtDateTime(x.createdAt)}</Td>
                      <Td>
                        {x.explorerUrl && <a className={link} href={x.explorerUrl} target="_blank" rel="noreferrer">View</a>}
                        {x.status === 'failed' && <Button size="sm" variant="secondary" className="ml-2" disabled={busy} onClick={() => void retry(x.id)}>Try again</Button>}
                      </Td>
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
