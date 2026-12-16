'use client';

/**
 * Medha board: the owner's company agents as a live page, opened from a private signed link that the connected
 * agent (Grok, ChatGPT, Claude…) hands out. Chat apps can't draw cards and side panels; this page can.
 * Light theme, read-only, every question logged under the agent's connection.
 */
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, FileText, Loader2, Lock, Send, ShieldCheck } from 'lucide-react';
import { LogoMark, Wordmark } from '@/components/brand/Logo';

type RoleId = 'medha' | 'accounts' | 'finance' | 'reporting' | 'fraud' | 'health' | 'ceo';
interface Agent { id: RoleId; name: string; role: string; sees: string[]; color: string; suggestions: string[]; status: string }
interface Item { level: 'high' | 'medium' | 'info'; title: string; detail: string; agent?: RoleId }
interface Answer { title: string; period?: string; text: string; facts?: { label: string; value: string }[]; table?: { head: string[]; rows: string[][] }; bars?: { label: string; value: number; display: string }[]; items?: Item[]; links?: { label: string; url: string }[]; sources: string[]; headline?: string; highlights?: string[]; compare?: { current: string; previous: string; rows: { label: string; current: string; previous: string; change: string }[] }; note?: string; asOf?: string }
interface Pack { day: string; label: string; headline: string; builtAt: string; checks: { ok: boolean }[]; numbers: { newUsers: number; activeAgents: number; revenueUsd: number; invoices: number; skillSets: number; coursesStarted: number; coursesFinished: number; fraudOpen: number }; pdfs: { kind: string; label: string; url: string }[] }
interface Board {
  connection: { label: string; client: string | null; model: string | null; name: string; connectedAt: string | null; expiresAt: string | null };
  agents: Agent[]; pack: Pack | null; alerts: Item[] | null; alertsText: string | null; packTime: string;
  recent: { role: RoleId; question: string; summary: string | null; at: string }[];
}
interface Msg { id: number; agent: RoleId; q: string; a?: Answer; more?: Answer[]; redirectedTo?: { id: RoleId; name: string }; error?: string }

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const initials = (n: string) => n.split(/[^A-Za-z]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export default function MedhaBoardPage() {
  return <Suspense fallback={<Shell><Loading /></Shell>}><BoardLoader /></Suspense>;
}

function Shell({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f6f7fb] text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-2.5"><LogoMark size={30} animate /><Wordmark className="text-[19px] text-slate-900" /><span className="ml-2 hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-[12px] font-semibold text-slate-600 sm:inline">Company agents</span></div>
          {right}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-6">{children}</main>
      <footer className="mx-auto max-w-7xl px-5 pb-8 text-[12px] text-slate-400">Private board · read-only · every question is logged in the owner’s audit trail. Figures come from the live platform database.</footer>
    </div>
  );
}

function Loading() {
  return <div className="flex items-center gap-2 py-24 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />Opening your company agents…</div>;
}

function BoardLoader() {
  const sp = useSearchParams();
  const qs = `c=${encodeURIComponent(sp.get('c') ?? '')}&exp=${encodeURIComponent(sp.get('exp') ?? '')}&sig=${encodeURIComponent(sp.get('sig') ?? '')}`;
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/company-agents/board?${qs}`, { cache: 'no-store' })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j?.error?.message ?? j?.message ?? 'This board could not be opened.'); return j as Board; })
      .then((b) => live && setBoard(b), (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [qs]);
  if (error) {
    return (
      <Shell>
        <div className="mx-auto mt-16 max-w-md rounded-2xl border border-slate-200 bg-paper p-8 text-center shadow-sm">
          <Lock className="mx-auto h-8 w-8 text-slate-400" />
          <h1 className="mt-3 text-lg font-bold">Link not valid</h1>
          <p className="mt-1.5 text-sm text-slate-600">{error}</p>
          <p className="mt-4 text-[13px] text-slate-500">Board links last 24 hours. Ask your agent: <b>“open my company agents board”</b>.</p>
        </div>
      </Shell>
    );
  }
  if (!board) return <Shell><Loading /></Shell>;
  return <BoardView b={board} qs={qs} />;
}

function BoardView({ b, qs }: { b: Board; qs: string }) {
  const [agent, setAgent] = useState<RoleId>(b.agents[0]?.id ?? 'medha');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLDivElement>(null);
  const byId = (id: RoleId) => b.agents.find((a) => a.id === id);
  const current = byId(agent) ?? b.agents[0];
  useEffect(() => { if (msgs.length) end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [msgs]);

  const send = async (raw: string, forAgent: RoleId = agent) => {
    let text = raw.trim(); let who = forAgent;
    const m = /^@(\w+)\s*/.exec(text);
    if (m) { const hit = b.agents.find((a) => a.id === m[1].toLowerCase() || a.name.toLowerCase().startsWith(m[1].toLowerCase())); if (hit) { who = hit.id; setAgent(hit.id); text = text.slice(m[0].length).trim(); } }
    if (!text || busy) return;
    const id = Date.now(); setQ(''); setBusy(true);
    setMsgs((x) => [...x, { id, agent: who, q: text }]);
    try {
      const r = await fetch(`/api/company-agents/board/ask?${qs}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: who, question: text }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error?.message ?? j?.message ?? 'The agent could not answer.');
      setMsgs((x) => x.map((y) => (y.id === id ? { ...y, a: j.answer, more: j.more, redirectedTo: j.redirectedTo } : y)));
    } catch (e) { setMsgs((x) => x.map((y) => (y.id === id ? { ...y, error: (e as Error).message } : y))); } finally { setBusy(false); }
  };
  const pick = (id: RoleId) => { setAgent(id); askRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const c = b.connection;
  return (
    <Shell right={<span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[12.5px] font-semibold text-emerald-700"><span className="h-2 w-2 rounded-full bg-emerald-500" />{c.name} connected{c.client ? ` via ${c.client}` : ''}</span>}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Your company agents</h1>
          <p className="mt-1 text-sm text-slate-600">{b.agents.length} agents connected through <b>{c.label}</b> · read-only · daily pack at {b.packTime}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-slate-500"><ShieldCheck className="h-4 w-4 text-emerald-600" />Answers use only real platform data</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          {/* agents */}
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {b.agents.map((a) => (
              <button key={a.id} type="button" onClick={() => pick(a.id)} className={`group flex h-full flex-col rounded-2xl border bg-paper p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${agent === a.id ? 'border-transparent ring-2' : 'border-slate-200'}`} style={agent === a.id ? { ['--tw-ring-color' as string]: a.color } : undefined}>
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl text-[13px] font-bold text-paper shadow-sm" style={{ background: a.color }}>{initials(a.name)}</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11.5px] font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Connected</span>
                </div>
                <p className="mt-3 font-bold">{a.name}</p>
                <p className="text-[12.5px] text-slate-500">{a.role}</p>
                <div className="mt-2.5 flex flex-wrap gap-1">{a.sees.slice(0, 4).map((s) => <span key={s} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{s}</span>)}</div>
                <p className="mt-auto pt-3 text-[12px] font-semibold opacity-80 group-hover:opacity-100" style={{ color: a.color }}>Ask {a.name} →</p>
              </button>
            ))}
          </section>

          {/* ask */}
          <section ref={askRef} className="scroll-mt-20 rounded-2xl border border-slate-200 bg-paper shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
              <span className="mr-1 text-sm font-semibold text-slate-700">Ask</span>
              {b.agents.map((a) => (
                <button key={a.id} type="button" onClick={() => setAgent(a.id)} className={`rounded-full border px-2.5 py-1 text-[12.5px] font-semibold transition ${agent === a.id ? 'text-paper' : 'border-slate-200 text-slate-600 hover:border-slate-400'}`} style={agent === a.id ? { background: a.color, borderColor: a.color } : undefined}>@{a.name.split(/[\s&]/)[0]}</button>
              ))}
            </div>
            <div className="max-h-[560px] min-h-[220px] space-y-4 overflow-y-auto p-4">
              {!msgs.length && <p className="text-sm text-slate-500">Ask {current?.name} in plain words, or type <b>@Accounts</b>, <b>@Finance</b>… to pick an agent. Periods like “yesterday”, “last week” or “November vs October” work.</p>}
              {msgs.map((m) => {
                const a = byId(m.agent);
                return (
                  <div key={m.id} className="space-y-2">
                    <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-slate-900 px-3.5 py-2 text-sm text-paper">{m.q}</div>
                    <div className="rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-50/60 p-3.5" style={{ boxShadow: `inset 3px 0 0 ${a?.color ?? '#94a3b8'}` }}>
                      <p className="mb-2 text-[12px] font-bold" style={{ color: a?.color }}>{a?.name}{m.redirectedTo && <button type="button" className="ml-2 font-normal text-slate-500 underline" onClick={() => setAgent(m.redirectedTo!.id)}>better asked to {m.redirectedTo.name}: switch</button>}</p>
                      {m.error ? <p className="text-sm text-rose-600">{m.error}</p> : m.a ? <div className="space-y-5">{[m.a, ...(m.more ?? [])].map((x, i) => <div key={i} className={i ? 'border-t border-slate-200 pt-4' : ''}><AnswerView a={x} color={a?.color ?? '#64748b'} /></div>)}</div> : <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Reading live data…</div>}
                    </div>
                  </div>
                );
              })}
              <div ref={end} />
            </div>
            <div className="border-t border-slate-100 p-4">
              {current && <div className="mb-3 flex flex-wrap gap-2">{current.suggestions.slice(0, 4).map((s) => <button key={s} type="button" disabled={busy} onClick={() => void send(s, current.id)} className="rounded-full border border-slate-200 px-3 py-1 text-[12.5px] text-slate-600 transition hover:border-slate-400 hover:text-slate-900 disabled:opacity-50">{s}</button>)}</div>}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(q); }}>
                <input value={q} maxLength={1000} onChange={(e) => setQ(e.target.value)} placeholder={`Ask ${current?.name ?? 'an agent'} anything…`} className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-paper px-3.5 py-2.5 text-sm outline-none focus:border-slate-400" />
                <button type="submit" disabled={busy || !q.trim()} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-paper transition hover:bg-slate-700 disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Ask</button>
              </form>
            </div>
          </section>
        </div>

        {/* side panel */}
        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-paper p-4 shadow-sm">
            <div className="flex items-center justify-between"><h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-500">Today’s daily pack</h2>{b.pack && <span className="text-[12px] text-slate-400">{b.pack.label}</span>}</div>
            {b.pack ? (
              <>
                <p className="mt-2 text-sm text-slate-700">{b.pack.headline}</p>
                <dl className="mt-3 grid grid-cols-2 gap-2">
                  {[['Revenue', usd(b.pack.numbers.revenueUsd)], ['New users', b.pack.numbers.newUsers], ['Invoices', b.pack.numbers.invoices], ['Active agents', b.pack.numbers.activeAgents]].map(([l, v]) => (
                    <div key={String(l)} className="rounded-xl bg-slate-50 p-2.5"><dt className="text-[11.5px] text-slate-500">{l}</dt><dd className="mt-0.5 text-lg font-bold tabular-nums">{v}</dd></div>
                  ))}
                </dl>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {b.pack.pdfs.map((p) => (
                    <a key={p.kind} href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-xl border border-slate-200 px-2.5 py-2 text-[12.5px] font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"><FileText className="h-4 w-4 shrink-0 text-rose-500" /><span className="truncate">{p.label}</span></a>
                  ))}
                </div>
                <p className="mt-2.5 inline-flex items-center gap-1 text-[11.5px] text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{b.pack.checks.filter((x) => x.ok).length}/{b.pack.checks.length} database checks passed</p>
              </>
            ) : <p className="mt-2 text-sm text-slate-500">{b.alerts === null && b.alertsText === null ? 'This connection can’t see the daily pack.' : `No pack yet. The first one is built at ${b.packTime}.`}</p>}
          </section>

          {b.alerts !== null && (
            <section className="rounded-2xl border border-slate-200 bg-paper p-4 shadow-sm">
              <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-500">Needs attention</h2>
              {b.alerts.length ? <ul className="mt-2.5 space-y-2">{b.alerts.slice(0, 6).map((it, i) => (
                <li key={i} className="flex gap-2 text-[13px]"><AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${it.level === 'high' ? 'text-rose-500' : it.level === 'medium' ? 'text-amber-500' : 'text-sky-500'}`} /><span><b>{it.title}</b> <span className="text-slate-500">{it.detail}</span></span></li>
              ))}</ul> : <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-emerald-700"><CheckCircle2 className="h-4 w-4" />Nothing needs attention right now.</p>}
            </section>
          )}

          {!!b.recent.length && (
            <section className="rounded-2xl border border-slate-200 bg-paper p-4 shadow-sm">
              <h2 className="text-[13px] font-bold uppercase tracking-wide text-slate-500">Recently asked</h2>
              <ul className="mt-2.5 space-y-2">{b.recent.slice(0, 6).map((r, i) => {
                const a = byId(r.role);
                return <li key={i}><button type="button" disabled={busy} onClick={() => void send(r.question, a ? r.role : agent)} className="w-full text-left text-[13px] text-slate-700 hover:text-slate-950"><span className="font-semibold" style={{ color: a?.color }}>@{a?.name.split(/[\s&]/)[0] ?? r.role}</span> {r.question}</button></li>;
              })}</ul>
            </section>
          )}
        </aside>
      </div>
    </Shell>
  );
}

const LINK = /^\[(.+)\]\((https?:\/\/[^)]+)\)$/;
const Cell = ({ v }: { v: string }) => { const m = LINK.exec(v); return m ? <a href={m[2]} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">{m[1]}</a> : <>{v}</>; };
const isNum = (v: string) => /^[-+−▲▼ ]*[$]?[\d,.]+(\s?(%|[A-Z]{2,5}|MB|h|days?|new))?$/.test(v.trim());
const chg = (c: string) => (c.startsWith('+') ? { t: `▲ ${c.slice(1)}`, cls: 'text-emerald-700' } : c.startsWith('−') ? { t: `▼ ${c.slice(1)}`, cls: 'text-rose-600' } : c === 'New' ? { t: '▲ new', cls: 'text-emerald-700' } : { t: c, cls: 'text-slate-400' });

function AnswerView({ a, color }: { a: Answer; color: string }) {
  const max = Math.max(1, ...(a.bars ?? []).map((x) => x.value));
  const numCols = a.table ? a.table.head.map((_, i) => a.table!.rows.length > 0 && a.table!.rows.every((r) => isNum(r[i] ?? '') || (r[i] ?? '') === '-') && a.table!.rows.some((r) => /\d/.test(r[i] ?? ''))) : [];
  return (
    <div className="space-y-3">
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-400">{a.title}</p>
      {a.note && <p className="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-[13px] text-sky-800">{a.note}</p>}
      {a.headline && <p className="text-[15px] font-semibold leading-snug text-slate-900">{a.headline}</p>}
      {a.text && a.text !== a.headline && <p className="whitespace-pre-line text-sm text-slate-600">{a.text}</p>}
      {a.compare?.rows.length ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-paper"><table className="w-full text-[13px]">
          <thead className="bg-slate-50 text-slate-500"><tr><th className="px-3 py-2 text-left font-semibold">Measure</th><th className="px-3 py-2 text-right font-semibold">{a.compare.current}</th><th className="px-3 py-2 text-right font-semibold">{a.compare.previous}</th><th className="px-3 py-2 text-right font-semibold">Change</th></tr></thead>
          <tbody>{a.compare.rows.map((r, i) => { const c = chg(r.change); return (
            <tr key={i} className="border-t border-slate-100"><td className={`px-3 py-1.5 ${r.label.startsWith('  ') ? 'pl-7 text-slate-500' : 'font-medium'}`}>{r.label.trim()}</td><td className="px-3 py-1.5 text-right font-semibold tabular-nums">{r.current}</td><td className="px-3 py-1.5 text-right tabular-nums text-slate-500">{r.previous}</td><td className={`px-3 py-1.5 text-right font-semibold tabular-nums ${c.cls}`}>{c.t}</td></tr>); })}</tbody>
        </table></div>
      ) : !!a.facts?.length && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{a.facts.map((f) => <div key={f.label} className="rounded-xl border border-slate-200 bg-paper p-2.5"><dt className="text-[11.5px] text-slate-500">{f.label}</dt><dd className="mt-0.5 font-bold tabular-nums">{f.value}</dd></div>)}</dl>}
      {!!a.bars?.length && a.bars.some((x) => x.value > 0) && <div className="space-y-1.5 rounded-xl border border-slate-200 bg-paper p-3">{a.bars.map((x) => (
        <div key={x.label} className="grid grid-cols-[96px_1fr_88px] items-center gap-2 text-[12.5px]"><span className="truncate text-slate-500">{x.label}</span>
          <div className="h-3 rounded bg-slate-100"><div className="h-3 rounded" style={{ width: x.value > 0 ? `${Math.max(2, (x.value / max) * 100)}%` : 0, background: color }} /></div><span className="text-right tabular-nums">{x.display}</span></div>))}</div>}
      {!!a.items?.length && <ul className="space-y-1.5">{a.items.map((it, i) => (
        <li key={i} className="flex gap-2 rounded-xl border border-slate-200 bg-paper p-2.5 text-sm"><span className={`h-fit shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${it.level === 'high' ? 'bg-rose-50 text-rose-700' : it.level === 'medium' ? 'bg-amber-50 text-amber-700' : 'bg-sky-50 text-sky-700'}`}>{it.level === 'high' ? 'Urgent' : it.level === 'medium' ? 'Watch' : 'Info'}</span><span><b>{it.title}</b> <span className="text-slate-500">{it.detail}</span></span></li>))}</ul>}
      {!!a.table?.rows.length && <div className="max-h-80 overflow-auto rounded-xl border border-slate-200 bg-paper"><table className="w-full text-[12.5px]"><thead className="sticky top-0 bg-slate-50"><tr>{a.table.head.map((h, i) => <th key={h} className={`px-3 py-2 font-semibold text-slate-500 ${numCols[i] ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
        <tbody>{a.table.rows.map((r, i) => <tr key={i} className="border-t border-slate-100">{r.map((cell, j) => <td key={j} className={`px-3 py-1.5 ${numCols[j] ? 'text-right tabular-nums' : ''}`}><Cell v={cell} /></td>)}</tr>)}</tbody></table></div>}
      {!!a.highlights?.length && <div className="rounded-xl bg-slate-50 p-3"><p className="mb-1.5 text-[11.5px] font-bold uppercase tracking-wide text-slate-500">Highlights</p><ul className="space-y-1 text-[13px] text-slate-700">{a.highlights.map((h, i) => <li key={i} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} />{h}</li>)}</ul></div>}
      {!!a.links?.length && <div className="flex flex-wrap gap-2">{a.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-paper px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-700 hover:border-slate-400"><FileText className="h-3.5 w-3.5 text-rose-500" />{l.label}</a>)}</div>}
      <p className="text-[11px] text-slate-400">Live data{a.asOf ? ` as of ${a.asOf}` : ''} · read-only · {a.sources.join(', ')}</p>
    </div>
  );
}
