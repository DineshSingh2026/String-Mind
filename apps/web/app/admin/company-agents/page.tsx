'use client';
/**
 * Admin → Company Agents (super admin only). Connect the owner's own agent (Medha) with a prompt + one-time code,
 * pick a company agent and ask, the daily PDF pack, alerts and the audit trail. Every number comes from the API.
 */
import { useEffect, useRef, useState } from 'react';
import { Activity, Bot, Copy, Check, Compass, FileText, KeyRound, Link2, Send, ShieldCheck, Siren, ScrollText, Sparkles, Plug, Power, Receipt, RefreshCw, TrendingUp } from 'lucide-react';
import { Alert, Badge, Button, ErrorState, Input, Modal, PillTabs, Skeleton, Table, Td, Textarea, Toggle, fmtDateTime, fmtRelative, useToast } from '@/components/ui';
import { AdminPanel as Panel } from '@/components/admin/lux';
import { AdminHeader } from '@/components/admin/deck';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';

type RoleId = 'medha' | 'accounts' | 'finance' | 'reporting' | 'fraud' | 'health' | 'ceo';
interface Role { id: RoleId; name: string; role: string; sees: string[]; color: string; tools: string[]; suggestions: string[]; enabled: boolean; connected: number }
interface Conn { webhook?: boolean; id: string; role: RoleId; label: string; method: 'prompt' | 'connector'; clientName: string | null; clientModel: string | null; status: string; tokenHint: string | null; codeExpiresAt: string | null; connectedAt: string | null; lastUsedAt: string | null; expiresAt: string | null; createdAt: string }
interface Item { level: 'high' | 'medium' | 'info'; title: string; detail: string; agent: RoleId }
interface Answer { tool: string; title: string; period?: string; text: string; facts?: { label: string; value: string }[]; table?: { head: string[]; rows: string[][] }; bars?: { label: string; value: number; display: string }[]; items?: Item[]; links?: { label: string; url: string }[]; sources: string[]; headline?: string; highlights?: string[]; compare?: { current: string; previous: string; rows: { label: string; current: string; previous: string; change: string }[] }; note?: string; asOf?: string }
interface Check { name: string; expected: string; actual: string; ok: boolean }
interface Pack { day: string; label: string; status: 'approved' | 'held'; headline: string; builtAt: string; deliveredAt: string | null; deliveredTo: string | null; checks: Check[]; numbers: { newUsers: number; activeAgents: number; revenueUsd: number; invoices: number; skillSets: number; coursesStarted: number; coursesFinished: number; fraudOpen: number }; pdfs: { kind: string; label: string; url: string }[] }
interface Settings { enabledRoles: RoleId[]; packEnabled: boolean; packHour: number; tzOffsetMin: number; tzLabel: string; emailTo: string | null; company: { name: string; address: string; taxId: string; email: string }; dbExpiresOn: string | null }
interface Overview {
  settings: Settings; today: string; yesterday: string; yesterdayLabel: string; roles: Role[]; connections: Conn[]; alerts: Item[]; alertsText: string; packs: Pack[];
  questions: { id: string; role: RoleId; channel: string; question: string; tool: string | null; ok: boolean; summary: string; createdAt: string }[];
  endpoints: { api: string; mcp: string; doc: string }; email: { real: boolean; note: string };
  deliveries: { connectionId: string; day: string; status: 'waiting' | 'pushed' | 'fetched' | 'failed'; attempts: number; lastError: string | null; pushedAt: string | null; fetchedAt: string | null }[];
  reports: CustomReport[];
}
interface CustomReport { id: string; title: string; request: string; agent: { id: RoleId; name: string }; createdAt: string; sections: { title: string; period: string | null; summary: string }[]; pdf: string }
type Tab = 'agents' | 'ask' | 'pack' | 'reports' | 'alerts' | 'audit';
/** Which daily report(s) each company agent writes (Medha receives all). */
const DAILY: Record<RoleId, string> = { medha: 'Receives every agent’s report', accounts: 'Invoices', finance: 'Revenue report', reporting: 'Summary, Operations, Statistics', fraud: 'Risk report', health: 'Health report', ceo: 'CEO brief' };
/** One quiet icon per agent; colour is reserved for status. */
const ROLE_ICON: Record<RoleId, typeof Bot> = { medha: Bot, accounts: Receipt, finance: TrendingUp, reporting: FileText, fraud: Siren, health: Activity, ceo: Compass };
const RoleMark = ({ id, small }: { id: RoleId; small?: boolean }) => { const I = ROLE_ICON[id] ?? Bot; return <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-lg bg-ink-800 text-fg-muted ${small ? 'h-8 w-8' : 'h-9 w-9'}`}><I className={small ? 'h-4 w-4' : 'h-[18px] w-[18px]'} /></span>; };
const pick = (on: boolean) => `rounded-lg border px-3 py-1.5 text-[13px] font-medium transition ${on ? 'border-navy bg-navy text-paper' : 'border-line-strong bg-ink-900 text-fg-muted hover:text-fg'}`;
const PATH = '/company-agents/admin/overview';
const pdfUrl = (day: string, kind: string) => `/api/company-agents/admin/packs/${day}/${kind}.pdf`;

export default function CompanyAgentsPage() {
  const { me } = useSession();
  const owner = me?.user.platformRole === 'super_admin';
  const ov = useApi<Overview>(owner ? PATH : null, { refreshInterval: 30000 });
  const [tab, setTab] = useState<Tab>('agents');
  const [askRole, setAskRole] = useState<RoleId>('medha');
  const d = ov.data;
  if (me && !owner) return <div className="space-y-5"><AdminHeader title="Company Agents" /><Alert tone="warning" title="Owner only">Only the super admin (the owner) can open Company Agents.</Alert></div>;
  const openAsk = (r: RoleId) => { setAskRole(r); setTab('ask'); };
  return (
    <div className="space-y-5">
      <AdminHeader eyebrow="Owner · read-only" title="Company Agents" description="Connect your Medha agent to the whole platform, pick an agent and ask anything, and get the daily PDF pack." />
      {!d ? (ov.error ? <ErrorState error={ov.error} what="Company Agents" onRetry={() => void ov.mutate()} /> : <Skeleton className="h-96 w-full rounded-xl" />) : (
        <>
          <PillTabs value={tab} onChange={setTab} items={[
            { value: 'agents', label: 'Agents & connect', icon: <Bot className="h-4 w-4" /> },
            { value: 'ask', label: 'Ask', icon: <Sparkles className="h-4 w-4" /> },
            { value: 'pack', label: 'Daily pack', icon: <FileText className="h-4 w-4" />, count: d.packs.length || undefined },
            { value: 'reports', label: 'Custom reports', icon: <FileText className="h-4 w-4" />, count: d.reports.length || undefined },
            { value: 'alerts', label: 'Alerts', icon: <Siren className="h-4 w-4" />, count: d.alerts.filter((a) => a.level === 'high').length || undefined },
            { value: 'audit', label: 'Audit trail', icon: <ScrollText className="h-4 w-4" /> },
          ]} />
          {tab === 'agents' && <AgentsTab d={d} reload={() => void ov.mutate()} onAsk={openAsk} />}
          {tab === 'ask' && <AskTab d={d} role={askRole} setRole={setAskRole} />}
          {tab === 'pack' && <PackTab d={d} reload={() => void ov.mutate()} />}
          {tab === 'alerts' && <AlertsTab d={d} onAsk={openAsk} />}
          {tab === 'reports' && <ReportsTab d={d} reload={() => void ov.mutate()} />}
          {tab === 'audit' && <AuditTab />}
        </>
      )}
    </div>
  );
}

/* ───────────── Agents & connect ───────────── */

function AgentCard({ r, onToggle, onAsk, busy, medhaOn }: { r: Role; onToggle?: (v: boolean) => void; onAsk: () => void; busy: boolean; medhaOn: boolean }) {
  // Medha connected = every switched-on agent is reachable through it. A role's own key is extra.
  const own = r.id !== 'medha' && r.connected ? ` · ${r.connected} own key${r.connected === 1 ? '' : 's'}` : '';
  const status = !r.enabled ? { text: 'Switched off', dot: 'bg-fg-subtle', tone: 'text-fg-subtle' }
    : r.id === 'medha' ? (medhaOn ? { text: r.connected > 1 ? `Connected (${r.connected} agents)` : 'Connected', dot: 'bg-success', tone: 'text-success' } : { text: 'Not connected yet', dot: 'bg-warning', tone: 'text-fg-muted' })
    : medhaOn ? { text: `Ready via Medha${own}`, dot: 'bg-success', tone: 'text-success' }
    : r.connected ? { text: 'Connected with its own key', dot: 'bg-success', tone: 'text-success' }
    : { text: 'Ready once Medha connects', dot: 'bg-warning', tone: 'text-fg-muted' };
  return (
    <div className="flex flex-col v2-card rounded-xl p-4" style={{ opacity: r.enabled ? 1 : 0.6 }}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <RoleMark id={r.id} />
          <div><p className="font-semibold text-fg">{r.name}{r.id === 'medha' && <span className="ml-1.5 text-[11px] font-normal text-fg-subtle">(you)</span>}</p><p className="text-[12.5px] text-fg-muted">{r.role}</p></div>
        </div>
        {onToggle ? <Toggle checked={r.enabled} onChange={onToggle} disabled={busy} label={`${r.name} agent on`} /> : <Badge tone="success" className="shrink-0 whitespace-nowrap">Always on</Badge>}
      </div>
      <p className="mt-3 text-[12.5px] text-fg-subtle">Sees: {r.sees.join(' · ')}</p>
      <p className="mt-1 text-[12.5px] text-fg-subtle">Daily: {DAILY[r.id]}</p>
      <div className="mt-auto flex items-center justify-between pt-4">
        <span className={`flex items-center gap-1.5 text-[12px] font-medium ${status.tone}`}><span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />{status.text}</span>
        <Button size="sm" variant="outline" onClick={onAsk} disabled={!r.enabled}>Ask</Button>
      </div>
    </div>
  );
}

function AgentsTab({ d, reload, onAsk }: { d: Overview; reload: () => void; onAsk: (r: RoleId) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [connect, setConnect] = useState<{ role: RoleId } | null>(null);
  const toggle = async (id: RoleId, on: boolean) => {
    setBusy(true);
    try {
      const enabledRoles = on ? [...d.settings.enabledRoles, id] : d.settings.enabledRoles.filter((x) => x !== id);
      await api.put('/company-agents/admin/settings', { ...d.settings, enabledRoles });
      toast('success', `${d.roles.find((r) => r.id === id)?.name} agent ${on ? 'on' : 'off'}`); reload();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  const revoke = async (c: Conn) => {
    if (!window.confirm(`Disconnect “${c.label}”? Its key stops working at once.`)) return;
    try { await api.post(`/company-agents/admin/connections/${c.id}/revoke`); toast('success', 'Disconnected'); reload(); } catch (e) { toast('danger', errorMessage(e)); }
  };
  const medhaOn = d.connections.some((c) => c.role === 'medha' && c.status === 'connected');
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 v2-card rounded-xl p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[15px] font-semibold text-fg">{medhaOn ? 'Medha is connected' : 'Connect my Medha Agent'}</p>
          <p className="mt-1 max-w-3xl text-pretty text-[13.5px] text-fg-muted">Copy a short prompt with a one-time code and paste it into your own agent (Grok, ChatGPT, Claude or any agent). It connects to the whole platform, read-only, and can then ask every company agent for you.</p>
        </div>
        <Button variant="primary" icon={<Link2 className="h-4 w-4" />} onClick={() => setConnect({ role: 'medha' })}>{medhaOn ? 'Connect another agent' : 'Connect my Medha Agent'}</Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {d.roles.map((r) => <AgentCard key={r.id} r={r} busy={busy} medhaOn={medhaOn} onAsk={() => onAsk(r.id)} onToggle={r.id === 'medha' ? undefined : (v) => void toggle(r.id, v)} />)}
      </div>

      <Panel title="Connections and keys" subtitle="Every agent connected to the platform. Tokens last 90 days; codes last 24 hours and work once."
        actions={<Button size="sm" variant="secondary" icon={<KeyRound className="h-4 w-4" />} onClick={() => setConnect({ role: 'accounts' })}>Connect a role agent</Button>} padded={false}>
        {!d.connections.length ? <p className="px-5 py-6 text-sm text-fg-subtle">Nothing connected yet.</p> : (
          <div className="overflow-x-auto">
            <Table head={['Name', 'Agent', 'How', 'Client', 'Status', 'Daily reports', 'Last used', 'Expires', '']}>
              {d.connections.map((c) => (
                <tr key={c.id} className="border-t border-line text-sm">
                  <Td className="whitespace-nowrap"><span className="block font-medium text-fg">{c.label}</span>{c.tokenHint && <span className="block text-[12px] text-fg-subtle">Key …{c.tokenHint}</span>}</Td>
                  <Td>{d.roles.find((r) => r.id === c.role)?.name ?? c.role}</Td>
                  <Td className="whitespace-nowrap">{c.method === 'prompt' ? 'Prompt + code' : 'Connector key'}</Td>
                  <Td>{c.clientName ? `${c.clientName}${c.clientModel ? ` · ${c.clientModel}` : ''}` : '-'}</Td>
                  <Td><Badge tone={c.status === 'connected' ? 'success' : c.status === 'pending' ? 'warning' : 'neutral'}>{c.status === 'pending' ? 'Waiting for code' : c.status.charAt(0).toUpperCase() + c.status.slice(1)}</Badge></Td>
                  <Td><DeliveryCell d={d} c={c} /></Td>
                  <Td className="whitespace-nowrap">{c.lastUsedAt ? fmtRelative(c.lastUsedAt) : '-'}</Td>
                  <Td className="whitespace-nowrap">{c.status === 'pending' ? fmtDateTime(c.codeExpiresAt) : fmtDateTime(c.expiresAt)}</Td>
                  <Td className="text-right">{(c.status === 'connected' || c.status === 'pending') && <Button size="sm" variant="ghost" icon={<Power className="h-3.5 w-3.5" />} onClick={() => void revoke(c)}>{c.status === 'pending' ? 'Cancel' : 'Disconnect'}</Button>}</Td>
                </tr>
              ))}
            </Table>
          </div>
        )}
      </Panel>
      <p className="text-[12.5px] text-fg-subtle">API: <span className="font-mono">{d.endpoints.api}</span> · MCP: <span className="font-mono">{d.endpoints.mcp}</span> · Instructions: <a className="font-mono text-navy" href={d.endpoints.doc} target="_blank" rel="noreferrer">connect.md</a></p>
      {connect && <ConnectModal d={d} initialRole={connect.role} onClose={() => { setConnect(null); reload(); }} />}
    </div>
  );
}

function CopyBox({ text, label, mono = true, rows }: { text: string; label: string; mono?: boolean; rows?: number }) {
  const [done, setDone] = useState(false);
  const copy = async () => { await navigator.clipboard.writeText(text).catch(() => undefined); setDone(true); setTimeout(() => setDone(false), 1800); };
  return (
    <div className="rounded-xl border border-line bg-ink-950">
      <div className="flex items-center justify-between border-b border-line/60 px-3 py-2">
        <span className="text-[12px] font-semibold text-fg-muted">{label}</span>
        <Button size="sm" variant={done ? 'secondary' : 'primary'} icon={done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} onClick={() => void copy()}>{done ? 'Copied' : 'Copy'}</Button>
      </div>
      {rows ? <textarea readOnly value={text} rows={rows} className={`w-full resize-none bg-transparent p-3 text-[12.5px] text-fg ${mono ? 'font-mono' : ''}`} />
        : <p className={`break-all p-3 text-[15px] font-bold tracking-wider text-fg ${mono ? 'font-mono' : ''}`}>{text}</p>}
    </div>
  );
}

function ConnectModal({ d, initialRole, onClose }: { d: Overview; initialRole: RoleId; onClose: () => void }) {
  const [role, setRole] = useState<RoleId>(initialRole);
  const [method, setMethod] = useState<'prompt' | 'connector'>('prompt');
  const [label, setLabel] = useState(initialRole === 'medha' ? 'Medha' : '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ id: string; method: string; code?: string; prompt?: string; key?: string; mcpUrl?: string; apiBase?: string; expiresAt: string } | null>(null);
  const [status, setStatus] = useState<string>('pending');
  const enabled = d.roles.filter((r) => r.enabled);
  const roleName = d.roles.find((r) => r.id === role)?.name ?? role;

  // Watch for the agent to claim the code.
  useEffect(() => {
    if (!res || res.method !== 'prompt' || status === 'connected') return;
    const t = setInterval(async () => {
      const o = await api.get<Overview>(PATH).catch(() => null);
      const c = o?.connections.find((x) => x.id === res.id);
      if (c) setStatus(c.status);
    }, 3000);
    return () => clearInterval(t);
  }, [res, status]);

  const create = async () => {
    setBusy(true); setErr(null);
    try { setRes(await api.post('/company-agents/admin/connections', { role, method, label: label.trim() || roleName, password })); setPassword(''); }
    catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={res ? (method === 'prompt' ? `Paste this into your ${roleName} agent` : `${roleName} connector key`) : 'Connect an agent'}
      description={res ? undefined : 'Read-only. You can disconnect it at any time.'}
      footer={res ? <Button variant="primary" onClick={onClose}>Done</Button> : <><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!password} onClick={() => void create()}>{method === 'prompt' ? 'Create prompt + code' : 'Create key'}</Button></>}>
      {!res ? (
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-[12.5px] font-semibold text-fg-muted">Which agent is this?</p>
            <div className="flex flex-wrap gap-2">
              {enabled.map((r) => (
                <button key={r.id} type="button" onClick={() => { setRole(r.id); if (!label || d.roles.some((x) => x.name === label)) setLabel(r.name); }}
                  className={pick(role === r.id)} aria-pressed={role === r.id}>{r.name}</button>
              ))}
            </div>
            <p className="mt-2 text-[12.5px] text-fg-subtle">{role === 'medha' ? 'Medha sees everything and can ask every other agent.' : `${roleName} only sees: ${d.roles.find((r) => r.id === role)?.sees.join(', ')}.`}</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {([['prompt', 'Prompt + code', 'Paste one message into your agent’s chat. It connects itself.', <Sparkles key="s" className="h-4 w-4" />], ['connector', 'Connector key', 'For agents with MCP / custom connectors. Paste a URL and key.', <Plug key="p" className="h-4 w-4" />]] as const).map(([v, t, s, ic]) => (
              <button key={v} type="button" onClick={() => setMethod(v)} className={`rounded-xl border p-3 text-left transition ${method === v ? 'border-navy bg-ink-850' : 'border-line-strong hover:border-ink-600'}`}>
                <p className="flex items-center gap-2 font-semibold text-fg">{ic}{t}{v === 'prompt' && <Badge tone="neutral">Recommended</Badge>}</p><p className="mt-1 text-[12.5px] text-fg-muted">{s}</p>
              </button>
            ))}
          </div>
          <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-fg-muted">Name (for your list)</span><Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Medha on Grok" /></label>
          <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-fg-muted">Your password (to confirm it is you)</span><Input type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && password) void create(); }} /></label>
          {err && <Alert tone="danger">{err}</Alert>}
        </div>
      ) : res.method === 'prompt' ? (
        <div className="space-y-4">
          <ol className="space-y-1 text-sm text-fg-muted">
            <li><b className="text-fg">1.</b> Copy the prompt below.</li>
            <li><b className="text-fg">2.</b> Paste it into your agent’s chat (Grok, ChatGPT, Claude…) and send.</li>
            <li><b className="text-fg">3.</b> Your agent uses the code to connect. This window turns green when it does.</li>
          </ol>
          <CopyBox label="Connection prompt" text={res.prompt!} rows={9} />
          <CopyBox label="One-time code" text={res.code!} />
          <div className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${status === 'connected' ? 'border-success/50 bg-success/10 text-success' : 'border-line text-fg-muted'}`}>
            {status === 'connected' ? <><ShieldCheck className="h-4 w-4" /> Connected. Your agent can now ask the company agents.</> : <><RefreshCw className="h-4 w-4 animate-spin" /> Waiting for your agent to use the code… (expires {fmtDateTime(res.expiresAt)}, works once)</>}
          </div>
          <p className="text-[12.5px] text-fg-subtle">Your agent must be able to reach {d.endpoints.api}. Chat apps in the cloud cannot reach a local computer (localhost), so test those with the live site.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <Alert tone="warning">The key is shown only once. Copy it now.</Alert>
          <CopyBox label="MCP server URL" text={res.mcpUrl!} />
          <CopyBox label="Key (send as: Authorization: Bearer …)" text={res.key!} />
          <CopyBox label="REST API (same key)" text={res.apiBase!} />
        </div>
      )}
    </Modal>
  );
}

/* ───────────── Ask ───────────── */

interface Msg { id: number; role: RoleId; q: string; a?: Answer; more?: Answer[]; redirectedTo?: { id: RoleId; name: string }; error?: string }

const LINK_MD = /^\[(.+)\]\((https?:\/\/[^)]+)\)$/;
const CellV = ({ v }: { v: string }) => { const m = LINK_MD.exec(v); return m ? <a href={m[2]} target="_blank" rel="noreferrer" className="font-semibold text-navy underline">{m[1]}</a> : <>{v}</>; };
const isNumV = (v: string) => /^[-+−▲▼ ]*[$]?[\d,.]+(\s?(%|[A-Z]{2,5}|MB|h|days?|new))?$/.test(v.trim());
const chgV = (c: string) => (c.startsWith('+') ? { t: `▲ ${c.slice(1)}`, cls: 'text-success' } : c.startsWith('−') ? { t: `▼ ${c.slice(1)}`, cls: 'text-danger' } : c === 'New' ? { t: '▲ new', cls: 'text-success' } : { t: c, cls: 'text-fg-subtle' });

function AnswerView({ a }: { a: Answer }) {
  const max = Math.max(1, ...(a.bars ?? []).map((b) => b.value));
  const numCols = a.table ? a.table.head.map((_, i) => a.table!.rows.length > 0 && a.table!.rows.every((r) => isNumV(r[i] ?? '') || (r[i] ?? '') === '-') && a.table!.rows.some((r) => /\d/.test(r[i] ?? ''))) : [];
  return (
    <div className="space-y-3">
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-fg-subtle">{a.title}</p>
      {a.note && <p className="rounded-lg border border-line bg-ink-900 px-3 py-2 text-[13px] text-fg-muted">{a.note}</p>}
      {a.headline && <p className="text-[15px] font-semibold leading-snug text-fg">{a.headline}</p>}
      {a.text && a.text !== a.headline && <p className="whitespace-pre-line text-sm text-fg-muted">{a.text}</p>}
      {a.compare?.rows.length ? (
        <div className="overflow-hidden rounded-lg border border-line"><table className="w-full text-[13px]">
          <thead className="bg-ink-900 text-fg-muted"><tr><th className="px-3 py-2 text-left font-semibold">Measure</th><th className="px-3 py-2 text-right font-semibold">{a.compare.current}</th><th className="px-3 py-2 text-right font-semibold">{a.compare.previous}</th><th className="px-3 py-2 text-right font-semibold">Change</th></tr></thead>
          <tbody>{a.compare.rows.map((r, i) => { const c = chgV(r.change); return (
            <tr key={i} className="border-t border-line"><td className={`px-3 py-1.5 ${r.label.startsWith('  ') ? 'pl-7 text-fg-muted' : 'font-medium text-fg'}`}>{r.label.trim()}</td><td className="px-3 py-1.5 text-right font-semibold tabular-nums text-fg">{r.current}</td><td className="px-3 py-1.5 text-right tabular-nums text-fg-muted">{r.previous}</td><td className={`px-3 py-1.5 text-right font-semibold tabular-nums ${c.cls}`}>{c.t}</td></tr>); })}</tbody>
        </table></div>
      ) : !!a.facts?.length && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{a.facts.map((f) => <div key={f.label} className="rounded-lg border border-line bg-ink-900 p-2.5"><dt className="text-[11.5px] text-fg-muted">{f.label}</dt><dd className="mt-0.5 font-bold tabular-nums text-fg">{f.value}</dd></div>)}</dl>}
      {!!a.bars?.length && a.bars.some((b) => b.value > 0) && <div className="space-y-1.5">{a.bars.map((b) => (
        <div key={b.label} className="grid grid-cols-[110px_1fr_auto] items-center gap-2 text-[12.5px]"><span className="truncate text-fg-muted">{b.label}</span>
          <div className="h-3 rounded bg-ink-800"><div className="h-3 rounded bg-navy" style={{ width: b.value > 0 ? `${Math.max(2, (b.value / max) * 100)}%` : 0 }} /></div><span className="tabular-nums text-fg">{b.display}</span></div>))}</div>}
      {!!a.items?.length && <ul className="space-y-1.5">{a.items.map((it, i) => (
        <li key={i} className="flex gap-2 rounded-lg border border-line bg-ink-900 p-2.5 text-sm"><Badge tone={it.level === 'high' ? 'danger' : it.level === 'medium' ? 'warning' : 'neutral'}>{it.level === 'high' ? 'Urgent' : it.level === 'medium' ? 'Watch' : 'Info'}</Badge><span><b className="text-fg">{it.title}</b> <span className="text-fg-muted">{it.detail}</span></span></li>))}</ul>}
      {!!a.table?.rows.length && <div className="max-h-80 overflow-auto rounded-lg border border-line"><table className="w-full text-[12.5px]"><thead className="sticky top-0 bg-ink-900"><tr>{a.table.head.map((h, i) => <th key={h} className={`px-3 py-2 font-semibold text-fg-muted ${numCols[i] ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
        <tbody>{a.table.rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className={`px-3 py-1.5 text-fg ${numCols[j] ? 'text-right tabular-nums' : ''}`}><CellV v={c} /></td>)}</tr>)}</tbody></table></div>}
      {!!a.highlights?.length && <div className="rounded-lg bg-ink-900 p-3"><p className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wide text-fg-muted">Highlights</p><ul className="space-y-1 text-[13px] text-fg">{a.highlights.map((h, i) => <li key={i} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-fg-subtle" />{h}</li>)}</ul></div>}
      {!!a.links?.length && <div className="flex flex-wrap gap-2">{a.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[12.5px] font-semibold text-navy hover:border-ink-600"><FileText className="h-3.5 w-3.5" />{l.label}</a>)}</div>}
      <p className="text-[11px] text-fg-subtle">Live data{a.asOf ? ` as of ${a.asOf}` : ''} · {a.sources.join(', ')} · logged in the audit trail</p>
    </div>
  );
}

function AskTab({ d, role, setRole }: { d: Overview; role: RoleId; setRole: (r: RoleId) => void }) {
  const [q, setQ] = useState('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const r = d.roles.find((x) => x.id === role)!;
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [msgs]);
  const send = async (text: string) => {
    const question = text.trim(); if (!question || busy) return;
    const id = Date.now(); setQ(''); setBusy(true);
    setMsgs((m) => [...m, { id, role, q: question }]);
    try {
      const res = await api.post<{ answer: Answer; more?: Answer[]; redirectedTo?: { id: RoleId; name: string } }>('/company-agents/admin/ask', { role, question });
      setMsgs((m) => m.map((x) => (x.id === id ? { ...x, a: res.answer, more: res.more, redirectedTo: res.redirectedTo } : x)));
    } catch (e) { setMsgs((m) => m.map((x) => (x.id === id ? { ...x, error: errorMessage(e) } : x))); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
      <div className="space-y-2">
        <p className="text-[12.5px] font-semibold text-fg-muted">Pick an agent</p>
        {d.roles.filter((x) => x.enabled).map((x) => (
          <button key={x.id} type="button" onClick={() => setRole(x.id)} className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${role === x.id ? 'border-navy bg-ink-900' : 'border-line bg-ink-900 hover:border-line-strong'}`} aria-pressed={role === x.id}>
            <RoleMark id={x.id} small />
            <span><span className="block text-sm font-semibold text-fg">{x.name}</span><span className="block text-[11.5px] text-fg-muted">{x.role}</span></span>
          </button>
        ))}
      </div>
      <Panel title={`Ask ${r.name}`} subtitle={`Sees: ${r.sees.join(' · ')}`}>
        <div className="min-h-[300px] space-y-4">
          {!msgs.length && <p className="text-sm text-fg-subtle">Ask in plain words: periods like “yesterday”, “last week”, “this month”, “November vs October” work. Try one of these:</p>}
          {msgs.map((m) => (
            <div key={m.id} className="space-y-2">
              <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-ink-800 px-3.5 py-2 text-sm text-fg">{m.q}</div>
              <div className="rounded-2xl rounded-bl-sm border border-line bg-ink-950 p-3.5">
                <p className="mb-2 text-[12.5px] font-semibold text-fg">{d.roles.find((x) => x.id === m.role)?.name}{m.redirectedTo && <span className="ml-2 font-normal text-fg-muted">→ better asked to {m.redirectedTo.name} <button type="button" className="text-navy underline" onClick={() => { setRole(m.redirectedTo!.id); void 0; }}>switch</button></span>}</p>
                {m.error ? <p className="text-sm text-danger-soft">{m.error}</p> : m.a ? <><div className="space-y-5">{[m.a, ...(m.more ?? [])].map((x, i) => <div key={i} className={i ? 'border-t border-line pt-4' : ''}><AnswerView a={x} /></div>)}</div><MakePdf role={m.role} request={m.q} /></> : <Skeleton className="h-16 w-full" />}
              </div>
            </div>
          ))}
          <div ref={end} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">{r.suggestions.map((s) => <button key={s} type="button" disabled={busy} onClick={() => void send(s)} className="rounded-lg border border-line-strong bg-ink-900 px-3 py-1.5 text-[12.5px] text-fg-muted transition hover:border-ink-600 hover:text-fg">{s}</button>)}</div>
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(q); }}>
          <Input value={q} maxLength={1000} onChange={(e) => setQ(e.target.value)} placeholder={`Ask ${r.name} anything…`} className="flex-1" />
          <Button type="submit" variant="primary" loading={busy} disabled={!q.trim()} icon={<Send className="h-4 w-4" />}>Ask</Button>
        </form>
      </Panel>
    </div>
  );
}

/* ───────────── Daily pack ───────────── */

function PackTab({ d, reload }: { d: Overview; reload: () => void }) {
  const toast = useToast();
  const [s, setS] = useState<Settings>(d.settings);
  const [saving, setSaving] = useState(false);
  const [building, setBuilding] = useState(false);
  const [open, setOpen] = useState<string | null>(d.packs[0]?.day ?? null);
  const save = async () => {
    setSaving(true);
    try { await api.put('/company-agents/admin/settings', { ...s, emailTo: s.emailTo?.trim() || null, dbExpiresOn: s.dbExpiresOn || null }); toast('success', 'Daily pack settings saved'); reload(); }
    catch (e) { toast('danger', errorMessage(e)); } finally { setSaving(false); }
  };
  const build = async () => {
    setBuilding(true);
    try {
      const r = await api.post<{ pack: Pack }>('/company-agents/admin/packs/build', { deliver: true });
      toast(r.pack.status === 'approved' ? 'success' : 'danger', r.pack.status === 'approved' ? `Pack for ${r.pack.label} built and sent` : `Pack for ${r.pack.label} is held: numbers did not match`);
      setOpen(r.pack.day); reload();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBuilding(false); }
  };
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const pack = d.packs.find((p) => p.day === open) ?? null;
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 v2-card rounded-xl p-5 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-[15px] font-semibold text-fg">Every agent’s report, every morning</p><p className="text-sm text-fg-muted">8 PDFs: Summary · Revenue · Invoices · Statistics · Operations · Risk · Health · CEO brief. Built from yesterday’s data, checked against the database, emailed to you and sent to your connected agents at {String(d.settings.packHour).padStart(2, '0')}:00 {d.settings.tzLabel}.</p></div>
          <Button variant="primary" className="shrink-0" loading={building} icon={<FileText className="h-4 w-4" />} onClick={() => void build()}>Build & send yesterday’s pack</Button>
        </div>
        {!d.email.real && <Alert tone="info">{d.email.note}</Alert>}
        <Panel title="Pack archive" padded={false}>
          {!d.packs.length ? <p className="px-5 py-6 text-sm text-fg-subtle">No packs yet. The first one is built automatically after {String(d.settings.packHour).padStart(2, '0')}:00 {d.settings.tzLabel}, or press “Build & send” above.</p> : (
            <div className="divide-y divide-line">
              {d.packs.map((p) => (
                <div key={p.day}>
                  <button type="button" onClick={() => setOpen(open === p.day ? null : p.day)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-ink-900">
                    <span><span className="font-semibold text-fg">{p.label}</span><span className="ml-3 text-[12.5px] text-fg-muted">{p.headline}</span></span>
                    <Badge tone={p.status === 'approved' ? 'success' : 'danger'}>{p.status === 'approved' ? (p.deliveredAt ? 'Sent' : 'Approved') : 'Held'}</Badge>
                  </button>
                  {open === p.day && pack && (
                    <div className="space-y-4 bg-ink-950 px-5 py-4">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {[['Revenue (USD)', `$${pack.numbers.revenueUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}`], ['Invoices', pack.numbers.invoices], ['New users', pack.numbers.newUsers], ['Active agents', pack.numbers.activeAgents]].map(([k, v]) => (
                          <div key={k as string} className="rounded-lg border border-line p-2.5"><p className="text-[11.5px] text-fg-muted">{k}</p><p className="font-bold tabular-nums text-fg">{v}</p></div>))}
                      </div>
                      <div className="flex flex-wrap gap-2">{pack.pdfs.map((f) => <a key={f.kind} href={pdfUrl(pack.day, f.kind)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-fg hover:border-ink-600"><FileText className="h-4 w-4 text-fg-subtle" />{f.label}</a>)}</div>
                      <div>
                        <p className="mb-1.5 text-[12.5px] font-semibold text-fg-muted">Audit check (database vs PDF)</p>
                        <ul className="space-y-1 text-[12.5px]">{pack.checks.map((c) => <li key={c.name} className="flex items-center gap-2"><span className={c.ok ? 'text-success' : 'text-danger-soft'}>{c.ok ? '✓' : '✗'}</span><span className="text-fg">{c.name}</span><span className="text-fg-subtle">{c.expected}{c.ok ? '' : ` ≠ ${c.actual}`}</span></li>)}</ul>
                      </div>
                      <PackDeliveries d={d} day={pack.day} />
                      <p className="text-[12px] text-fg-subtle">Built {fmtDateTime(pack.builtAt)}{pack.deliveredAt ? ` · emailed ${fmtDateTime(pack.deliveredAt)} to ${pack.deliveredTo}` : ''}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <Panel title="Settings">
        <div className="space-y-3">
          <div className="flex items-center justify-between"><span className="text-sm text-fg">Send the daily pack</span><Toggle checked={s.packEnabled} onChange={(v) => setS({ ...s, packEnabled: v })} label="Send the daily pack" /></div>
          <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-fg-muted">Send at ({s.tzLabel})</span>
            <select value={s.packHour} onChange={(e) => setS({ ...s, packHour: Number(e.target.value) })} className="w-full rounded-lg border border-line bg-ink-950 px-3 py-2 text-sm text-fg">{hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>
          <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-fg-muted">Email to (blank = every super admin)</span><Input type="email" value={s.emailTo ?? ''} onChange={(e) => setS({ ...s, emailTo: e.target.value })} placeholder="owner@company.com" /></label>
          <p className="pt-2 text-[12.5px] font-semibold text-fg-muted">Company details on invoices</p>
          <Input value={s.company.name} onChange={(e) => setS({ ...s, company: { ...s.company, name: e.target.value } })} placeholder="Company name" />
          <Textarea rows={2} value={s.company.address} onChange={(e) => setS({ ...s, company: { ...s.company, address: e.target.value } })} placeholder="Address" />
          <div className="grid grid-cols-2 gap-2"><Input value={s.company.taxId} onChange={(e) => setS({ ...s, company: { ...s.company, taxId: e.target.value } })} placeholder="GST / tax number" /><Input value={s.company.email} onChange={(e) => setS({ ...s, company: { ...s.company, email: e.target.value } })} placeholder="Billing email" /></div>
          <label className="block"><span className="mb-1 block text-[12.5px] font-semibold text-fg-muted">Database plan expires on (for the Health alert)</span><Input type="date" value={s.dbExpiresOn ?? ''} onChange={(e) => setS({ ...s, dbExpiresOn: e.target.value || null })} /></label>
          <Button variant="primary" className="w-full" loading={saving} onClick={() => void save()}>Save settings</Button>
        </div>
      </Panel>
    </div>
  );
}

/* ───────────── Alerts & audit ───────────── */

function AlertsTab({ d, onAsk }: { d: Overview; onAsk: (r: RoleId) => void }) {
  return (
    <Panel title="What needs attention" subtitle={d.alertsText}>
      {!d.alerts.length ? <p className="text-sm text-fg-subtle">Nothing needs attention right now.</p> : (
        <ul className="space-y-2">{d.alerts.map((a, i) => (
          <li key={i} className="flex flex-col gap-2 rounded-xl border border-line bg-ink-950 p-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex gap-2.5"><Badge tone={a.level === 'high' ? 'danger' : a.level === 'medium' ? 'warning' : 'neutral'}>{a.level}</Badge><span><b className="text-fg">{a.title}</b><span className="block text-[12.5px] text-fg-muted">{a.detail}</span></span></span>
            <Button size="sm" variant="ghost" onClick={() => onAsk(a.agent)}>Ask {d.roles.find((r) => r.id === a.agent)?.name}</Button>
          </li>))}</ul>
      )}
      <p className="mt-4 text-[12px] text-fg-subtle">Actions such as approving a refund come in Phase 2. Agents are read-only today.</p>
    </Panel>
  );
}

function AuditTab() {
  const a = useApi<{ events: { at: string; action: string; actor: string; metadata: Record<string, unknown> }[]; questions: { id: string; role: string; channel: string; question: string; tool: string | null; ok: boolean; summary: string; createdAt: string }[] }>('/company-agents/admin/audit', { refreshInterval: 30000 });
  if (!a.data) return a.error ? <ErrorState error={a.error} what="Audit trail" /> : <Skeleton className="h-64 w-full rounded-xl" />;
  return (
    <div className="space-y-5">
      <Panel title="Questions asked" subtitle="Every question from the admin panel and from connected agents." padded={false}>
        {!a.data.questions.length ? <p className="px-5 py-6 text-sm text-fg-subtle">No questions yet.</p> : (
          <div className="overflow-x-auto"><Table head={['When', 'Agent', 'From', 'Question', 'Answer']}>
            {a.data.questions.map((q) => (
              <tr key={q.id} className="border-t border-line align-top text-sm">
                <Td className="whitespace-nowrap">{fmtDateTime(q.createdAt)}</Td><Td>{q.role}</Td><Td>{q.channel === 'admin' ? 'Admin panel' : q.channel === 'mcp' ? 'Connector' : 'Prompt API'}</Td>
                <Td className="max-w-xs">{q.question}</Td><Td className="max-w-md text-fg-muted">{q.summary}</Td>
              </tr>))}
          </Table></div>
        )}
      </Panel>
      <Panel title="Connections, settings and packs" padded={false}>
        {!a.data.events.length ? <p className="px-5 py-6 text-sm text-fg-subtle">Nothing yet.</p> : (
          <div className="overflow-x-auto"><Table head={['When', 'What', 'By', 'Details']}>
            {a.data.events.map((e, i) => (
              <tr key={i} className="border-t border-line text-sm"><Td className="whitespace-nowrap">{fmtDateTime(e.at)}</Td><Td>{e.action.replace('company_agents.', '').replace(/_/g, ' ')}</Td><Td>{e.actor}</Td>
                <Td className="font-mono text-[11.5px] text-fg-muted">{Object.entries(e.metadata ?? {}).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(',') : String(v)}`).join(' · ')}</Td></tr>))}
          </Table></div>
        )}
      </Panel>
    </div>
  );
}

/* ───────────── delivery + custom reports ───────────── */

const DEL_LABEL = { waiting: 'In inbox, not fetched yet', pushed: 'Pushed to webhook', fetched: 'Fetched by agent', failed: 'Push failed, in inbox' } as const;
const DEL_TONE = { waiting: 'warning', pushed: 'success', fetched: 'success', failed: 'danger' } as const;

function DeliveryCell({ d, c }: { d: Overview; c: Conn }) {
  if (c.status !== 'connected') return <span className="text-fg-subtle">-</span>;
  const last = d.deliveries.find((x) => x.connectionId === c.id);
  return (
    <span className="block text-[12.5px]">
      <span className="block text-fg">{c.webhook ? 'Webhook push + inbox' : 'Inbox (agent fetches)'}</span>
      {last ? <span className="text-fg-muted">{last.day}: {DEL_LABEL[last.status]}</span> : <span className="text-fg-subtle">Starts with the next pack</span>}
    </span>
  );
}

function PackDeliveries({ d, day }: { d: Overview; day: string }) {
  const rows = d.deliveries.filter((x) => x.day === day);
  return (
    <div>
      <p className="mb-1.5 text-[12.5px] font-semibold text-fg-muted">Sent to your connected agents</p>
      {!rows.length ? <p className="text-[12.5px] text-fg-subtle">No agent was connected when this pack was sent. A newly connected agent still gets the latest pack from its inbox.</p> : (
        <ul className="space-y-1 text-[12.5px]">{rows.map((r) => {
          const c = d.connections.find((x) => x.id === r.connectionId);
          return <li key={r.connectionId} className="flex flex-wrap items-center gap-2"><Badge tone={DEL_TONE[r.status]}>{DEL_LABEL[r.status]}</Badge><span className="text-fg">{c?.label ?? 'Agent'}</span>
            <span className="text-fg-subtle">{r.fetchedAt ? `fetched ${fmtDateTime(r.fetchedAt)}` : r.pushedAt ? `pushed ${fmtDateTime(r.pushedAt)}` : r.lastError ?? ''}</span></li>;
        })}</ul>
      )}
    </div>
  );
}

function MakePdf({ role, request }: { role: RoleId; request: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const make = async () => {
    setBusy(true);
    try { const r = await api.post<{ report: CustomReport }>('/company-agents/admin/reports', { agent: role, request }); setUrl(`/api/company-agents/admin/reports/${r.report.id}.pdf`); }
    catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div className="mt-3 border-t border-line/60 pt-3">
      {url ? <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-[12.5px] font-semibold text-navy"><FileText className="h-3.5 w-3.5" />Open the PDF report</a>
        : <Button size="sm" variant="secondary" loading={busy} icon={<FileText className="h-3.5 w-3.5" />} onClick={() => void make()}>Make this a PDF report</Button>}
    </div>
  );
}

function ReportsTab({ d, reload }: { d: Overview; reload: () => void }) {
  const toast = useToast();
  const [role, setRole] = useState<RoleId>('medha');
  const [req, setReq] = useState('');
  const [busy, setBusy] = useState(false);
  const build = async () => {
    if (req.trim().length < 3) return;
    setBusy(true);
    try {
      const r = await api.post<{ report: CustomReport; skipped: string[] }>('/company-agents/admin/reports', { agent: role, request: req.trim() });
      toast('success', `“${r.report.title}” is ready`); setReq(''); reload();
      window.open(`/api/company-agents/admin/reports/${r.report.id}.pdf`, '_blank');
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  const examples = ['Full report for this month vs last month', 'December revenue vs November with every payment', 'Invoices and payments last 7 days', 'Fraud flags and failed payments this week', 'Users, agents and courses last 30 days'];
  return (
    <div className="space-y-5">
      <Panel title="Ask for any report" subtitle="Describe it in plain words, with the period. The agents build a finished, branded PDF from live data. Your connected agent (e.g. Grok) can ask for reports the same way, without spending its own tokens on building them.">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">{d.roles.filter((r) => r.enabled).map((r) => (
            <button key={r.id} type="button" onClick={() => setRole(r.id)} className={pick(role === r.id)} aria-pressed={role === r.id}>{r.name}</button>
          ))}</div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void build(); }}>
            <Input value={req} maxLength={1000} onChange={(e) => setReq(e.target.value)} placeholder="e.g. Revenue this month vs last month with all payments and fraud flags" className="flex-1" />
            <Button type="submit" variant="primary" loading={busy} disabled={req.trim().length < 3} icon={<FileText className="h-4 w-4" />}>Build PDF</Button>
          </form>
          <div className="flex flex-wrap gap-2">{examples.map((x) => <button key={x} type="button" onClick={() => setReq(x)} className="rounded-lg border border-line-strong bg-ink-900 px-3 py-1.5 text-[12.5px] text-fg-muted transition hover:border-ink-600 hover:text-fg">{x}</button>)}</div>
        </div>
      </Panel>
      <Panel title="Reports built" subtitle="By you and by your connected agents. Links for agents work for 30 days." padded={false}>
        {!d.reports.length ? <p className="px-5 py-6 text-sm text-fg-subtle">No custom reports yet.</p> : (
          <div className="overflow-x-auto"><Table head={['Report', 'Agent', 'Sections', 'Built', '']}>
            {d.reports.map((r) => (
              <tr key={r.id} className="border-t border-line align-top text-sm">
                <Td><span className="block font-semibold text-fg">{r.title}</span><span className="block max-w-md text-[12px] text-fg-subtle">“{r.request}”</span></Td>
                <Td>{r.agent.name}</Td>
                <Td className="text-[12.5px] text-fg-muted">{r.sections.map((x) => x.title.split(' · ')[0]).join(', ')}</Td>
                <Td className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</Td>
                <Td><a href={`/api/company-agents/admin/reports/${r.id}.pdf`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-navy"><FileText className="h-4 w-4" />PDF</a></Td>
              </tr>))}
          </Table></div>
        )}
      </Panel>
    </div>
  );
}
