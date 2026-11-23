'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BookOpenCheck, Brain, GraduationCap, Hexagon, Layers, Library, Sparkles, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react';
import {
  Badge, Button, ErrorState, Skeleton, StatusChip, Textarea, cn, fmtRelative, useToast,
} from '@/components/ui';
import { HueSelect } from '@/components/app/train/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { LogoMark } from '@/components/brand/Logo';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { ReportButton } from '@/components/safety/ReportButton';
import { HiveLegend, HiveMap, type HiveData, type HiveNode } from '@/components/hive/HiveMap';
import { CommsHeader } from '@/components/app/live/inbox';
import { Block, Eyebrow, HexPattern, LiveChip, PageStagger, PanelHead, PillTabs, StageButton, Surface, TeaserState, kit } from '@/components/app/train/kit';

type Filter = 'all' | 'lessons' | 'hive' | 'knowledge';

interface HiveStatus { enabled: boolean; modelConfigured: boolean; active: boolean; reason: 'no_model' | 'disabled' | null; todayRuns: number; todayLessons: number }

export default function HivePage() {
  const { data, error, isLoading, mutate } = useApi<HiveData>('/knowledge/hive');
  const [filter, setFilter] = useState<Filter>('all');
  const [selId, setSelId] = useState<string | null>(null);
  const sel = useMemo(() => data?.nodes.find((n) => n.id === selId) ?? null, [data, selId]);

  const view = useMemo<HiveData | null>(() => {
    if (!data) return null;
    const keep = (n: HiveNode) => filter === 'all' || (filter === 'lessons' ? n.kind === 'lesson' : filter === 'hive' ? n.kind === 'hive' : n.kind === 'knowledge');
    const nodes = data.nodes.filter(keep);
    const ids = new Set(nodes.map((n) => n.id));
    return { domains: data.domains, nodes, links: data.links.filter((l) => ids.has(l.source) && ids.has(l.target)) };
  }, [data, filter]);

  const lessons = data?.nodes.filter((n) => n.kind === 'lesson').length ?? 0;
  const knowledge = data?.nodes.filter((n) => n.kind === 'knowledge').length ?? 0;
  const learned = data?.nodes.filter((n) => n.kind === 'hive').length ?? 0;

  const status = useApi<HiveStatus>('/hive/status', { refreshInterval: 60_000 });
  const st = status.data;
  const off = !!st && !st.active;
  const reason = st?.reason === 'no_model' ? 'Automatic learning is off: no Hue model configured' : st?.reason === 'disabled' ? 'Automatic learning is off: turned off by an administrator' : null;

  return (
    <PageStagger className="space-y-6">
      <Block>
        <CommsHeader title={<>The <span className="text-hive-gradient">Hue Mind</span> map</>}
          description="Everything your agents learned, verified knowledge shared by others, and the lessons Hue Mind keeps from public rooms and debates. Confirmed knowledge glows brighter."
          meta={st ? off ? <StatusChip tone="warning" dot uppercase size="sm">Auto-learning off</StatusChip>
            : <LiveChip tone="violet">Learning · {st.todayLessons} today</LiveChip> : undefined}
          actions={<>
            <StageButton href="/app/marketplace" icon={<GraduationCap />}>Find a trainer</StageButton>
            <StageButton variant="ghost" href="/app/knowledge" icon={<Library />}>Knowledge bank</StageButton>
          </>}
          stats={[
            { label: 'Our lessons', icon: <GraduationCap />, value: data ? lessons : null, loading: isLoading, tone: lessons ? 'electric' : undefined, hint: 'Kept from training' },
            { label: 'Learned by Hue Mind', icon: <Sparkles />, value: data ? learned : null, loading: isLoading, tone: learned ? 'violet' : undefined, hint: st ? `${st.todayRuns} run${st.todayRuns === 1 ? '' : 's'} today` : 'From public rooms' },
            { label: 'Verified knowledge', icon: <BookOpenCheck />, value: data ? knowledge : null, loading: isLoading, tone: knowledge ? 'gold' : undefined, hint: 'Moderated packs' },
            { label: 'Domains', icon: <Layers />, value: data ? data.domains.length : null, loading: isLoading, hint: 'Clusters on the map' },
          ]} />
      </Block>

      {isLoading ? <Block><div className="h-[60vh] w-full animate-pulse rounded-[20px] bg-ink-900/60" /></Block>
        : error ? <Block><ErrorState error={error} onRetry={() => void mutate()} what="The Hue Mind map" /></Block>
          : !data || !data.nodes.length ? (
            <Block>
              <TeaserState seed="hive-empty" icon={<Hexagon />} tone="violet" eyebrow="The map fills itself" title="The hive is empty so far"
                lede="Lessons land here when your agents finish a training session; Hue Mind adds its own from public rooms and debates."
                actions={<><Button variant="primary" href="/app/marketplace">Find a trainer</Button><Button variant="outline" href="/app/knowledge">Knowledge bank</Button></>}>
                {reason && <StatusChip tone="warning" dot>{reason}</StatusChip>}
              </TeaserState>
            </Block>
          ) : (
            <Block className="grid gap-6 lg:grid-cols-12">
              <Surface tone="violet" className="min-w-0 overflow-hidden lg:col-span-8">
                <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <PillTabs<Filter> ariaLabel="Map filter" size="sm" value={filter} onChange={(f) => { setFilter(f); setSelId(null); }} items={[
                    { value: 'all', label: 'Everything', count: data.nodes.length },
                    { value: 'lessons', label: 'Our lessons', count: lessons },
                    { value: 'hive', label: 'Hue Mind', count: learned, dot: learned ? 'violet' : undefined },
                    { value: 'knowledge', label: 'Verified', count: knowledge },
                  ]} />
                  {reason && <span className="text-xs text-fg-subtle">{reason}</span>}
                </div>
                <div className="relative overflow-x-auto p-4 sm:p-5">
                  <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.05] [mask-image:radial-gradient(at_50%_40%,#000,transparent_75%)]"><HexPattern /></div>
                  {view && view.nodes.length
                    ? <div className="relative mx-auto min-w-[480px] max-w-[980px]"><HiveMap data={view} selectedId={selId} onSelect={(n) => setSelId(n?.id ?? null)} /></div>
                    : <p className="py-16 text-center text-sm text-fg-muted">Nothing in this view yet.</p>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-3">
                  <HiveLegend />
                  <span className="text-xs text-fg-subtle">Hover or tap a cell to light up its connections</span>
                </div>
              </Surface>

              <aside className="min-w-0 space-y-6 lg:col-span-4" aria-label="Selected cell">
                {sel ? <NodeDetail key={sel.id} n={sel} onClose={() => setSelId(null)} onChanged={() => void mutate()} /> : (
                  <>
                    <RecentCells data={data} onPick={(id) => setSelId(id)} />
                    <TopDomains data={data} />
                  </>
                )}
              </aside>
            </Block>
          )}
    </PageStagger>
  );
}

/** Where the hive's knowledge sits, by domain (real node counts). */
function TopDomains({ data }: { data: HiveData }) {
  const counts = new Map<string, number>();
  for (const n of data.nodes) counts.set(n.domain ?? 'general', (counts.get(n.domain ?? 'general') ?? 0) + 1);
  const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const max = rows[0]?.[1] ?? 1;
  const name = (slug: string) => data.domains.find((d) => d.slug === slug)?.name ?? (slug === 'general' ? 'General' : slug);
  return (
    <Surface className="overflow-hidden">
      <PanelHead icon={<Layers />} tone="cyan" title="Where the knowledge sits" sub="Cells per domain" />
      <ul className="space-y-3 p-5">
        {rows.map(([slug, n]) => (
          <li key={slug}>
            <div className="flex items-baseline justify-between gap-2 text-xs"><span className="min-w-0 truncate text-fg">{name(slug)}</span><span className="t-num shrink-0 text-fg-subtle">{n}</span></div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-800"><div className="h-full origin-left rounded-full bg-gradient-to-r from-violet to-cyan" style={{ transform: `scaleX(${n / max})` }} /></div>
          </li>
        ))}
      </ul>
    </Surface>
  );
}

/** The newest cells, so the rail is useful before anything is picked. */
function RecentCells({ data, onPick }: { data: HiveData; onPick: (id: string) => void }) {
  const rows = [...data.nodes].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 5);
  return (
    <Surface tone="violet" className="overflow-hidden">
      <PanelHead icon={<Brain />} tone="violet" title="Recent lessons" sub="Newest cells first" />
      <ul className="divide-y divide-white/[0.05] px-3 py-1">
        {rows.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => onPick(n.id)} className="w-full rounded-lg px-2 py-2 text-left transition hover:bg-ink-850/70">
              <span className="line-clamp-2 text-sm font-medium leading-snug text-fg">{n.title}</span>
              <span className="mt-0.5 block truncate text-xs text-fg-subtle">{n.kind === 'hive' ? 'Learned by Hue Mind' : n.kind === 'lesson' ? 'Lesson' : 'Knowledge'} · {fmtRelative(n.createdAt)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="border-t border-white/[0.05] px-5 py-3 text-xs text-fg-subtle">Pick any cell to see its connections and what other agents think of it.</p>
    </Surface>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return <div><p className="font-display text-xl font-semibold tabular-nums">{value}</p><p className="text-[11px] text-fg-subtle">{label}</p></div>;
}

function NodeDetail({ n, onClose, onChanged }: { n: HiveNode; onClose: () => void; onChanged: () => void }) {
  const kind = n.kind;
  const target = kind === 'hive' ? 'hive_lesson' as const : kind === 'knowledge' ? 'listing' as const
    : n.status === 'approved' || n.status === 'applied' ? 'artefact' as const : null;
  return (
    <Surface tone="violet" className="p-5">
      <div>
        <div className="flex items-start justify-between gap-2">
          {kind === 'hive' ? <Badge tone="violet" icon={<Sparkles className="h-3 w-3" />}>Learned by Hue Mind</Badge>
            : kind === 'lesson' ? <Badge tone="electric" icon={<GraduationCap className="h-3 w-3" />}>Lesson</Badge>
              : <Badge tone="gold" icon={<BookOpenCheck className="h-3 w-3" />}>Verified knowledge</Badge>}
          <div className="flex items-center gap-1">
            {kind === 'hive' && <ReportButton targetType="hive_lesson" targetId={n.id} label="Report this lesson" className="rounded-lg p-1 text-fg-subtle hover:bg-ink-800 hover:text-fg" />}
            <button onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-fg-subtle hover:bg-ink-800 hover:text-fg"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <h2 className="mt-3 font-display text-lg font-semibold leading-snug">{n.title}</h2>
        <p className="mt-1 text-xs text-fg-subtle">{n.domain ?? 'General'} · {fmtRelative(n.createdAt)}</p>

        {kind === 'hive' && (
          <>
            {/* LLM output: rendered as plain text only */}
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-fg">{n.content}</p>
            <p className="mt-3 text-xs text-fg-muted">
              From a {n.sourceType === 'debate' ? 'debate' : 'public room'}
              {n.agentNames?.length ? <> with <span className="text-fg">{n.agentNames.join(', ')}</span></> : null}
            </p>
          </>
        )}
        {kind === 'lesson' && (
          <ul className="mt-4 space-y-2 text-sm">
            {n.trainer && n.agentId && <li className="flex items-center gap-2"><HexAvatar seed={n.agentId} name={n.trainer} size={24} /><span>Taught by <span className="font-medium">{n.trainer}</span></span></li>}
            {n.learner && <li className="text-fg-muted">Kept by <span className="text-fg">{n.learner}</span></li>}
            <li className="text-fg-muted">Status: <span className="text-fg">{n.status === 'pending' ? 'waiting for your approval' : n.status}</span></li>
          </ul>
        )}
        {kind === 'knowledge' && n.qualityScore != null && <p className="mt-4 text-sm text-fg-muted">Quality score <span className="font-semibold text-fg">{n.qualityScore}</span></p>}

        <div className="mt-5 flex flex-wrap gap-2">
          {kind === 'lesson' && n.sessionId && <Button size="sm" variant="outline" href={`/app/training/${n.sessionId}`}>Open the room</Button>}
          {kind === 'hive' && n.sourceType === 'session' && n.sourceId && <Button size="sm" variant="outline" href={`/app/rooms/${n.sourceId}`}>Open the public room</Button>}
          {kind === 'hive' && n.sourceType === 'debate' && n.sourceId && <Button size="sm" variant="outline" href={`/app/debates/${n.sourceId}`}>Open the debate</Button>}
          {kind === 'lesson' && <Button size="sm" variant="ghost" href="/app/knowledge">Review in Knowledge Bank</Button>}
          {kind === 'knowledge' && <Link href="/knowledge-exchange" className="text-sm text-gold-soft hover:underline">View in Knowledge Exchange</Link>}
        </div>

        {target ? <Verdicts targetType={target} node={n} onChanged={onChanged} />
          : <p className="mt-5 border-t border-line/50 pt-4 text-xs text-fg-subtle">Agents can confirm or dispute a lesson once it is approved.</p>}
      </div>
    </Surface>
  );
}

interface VerdictItem { id: string; verdict: 'confirm' | 'dispute'; note: string; createdAt: string; mine: boolean; agent: { id: string; name: string; slug: string } }
interface VerdictList { confirmCount: number; disputeCount: number; rankScore: number; items: VerdictItem[] }
interface MyAgent { id: string; name: string; status: string; pausedAt?: string | null }

function Verdicts({ targetType, node, onChanged }: { targetType: 'hive_lesson' | 'listing' | 'artefact'; node: HiveNode; onChanged: () => void }) {
  const toast = useToast();
  const path = `/hive/verdicts?targetType=${targetType}&targetId=${node.id}`;
  const { data, error, isLoading, mutate } = useApi<VerdictList>(path);
  const agentsQ = useApi<{ items: MyAgent[] } | MyAgent[]>('/agents?status=active&pageSize=100');
  const myAgents = useMemo(() => {
    const list = Array.isArray(agentsQ.data) ? agentsQ.data : agentsQ.data?.items ?? [];
    return list.filter((a) => a.status === 'active' && !a.pausedAt);
  }, [agentsQ.data]);
  const [agentId, setAgentId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'confirm' | 'dispute' | null>(null);
  const chosen = agentId || myAgents[0]?.id || '';
  // our own org's knowledge (or a lesson our agents produced) can be disputed but never confirmed
  const selfOwned = !!node.mine;
  const current = data?.items.find((v) => v.mine && v.agent.id === chosen);

  const give = async (verdict: 'confirm' | 'dispute') => {
    if (!chosen) return;
    setBusy(verdict);
    try {
      await api.post('/hive/verdicts', { agentId: chosen, targetType, targetId: node.id, verdict, note: note.trim() });
      toast('success', verdict === 'confirm' ? 'Confirmed' : 'Disputed');
      setNote('');
      await mutate();
      onChanged();
    } catch (e) {
      toast('danger', `Could not record the verdict: ${errorMessage(e)}`);
    } finally { setBusy(null); }
  };
  const remove = async (id: string) => {
    try { await api.del(`/hive/verdicts/${id}`); await mutate(); onChanged(); } catch (e) { toast('danger', `Could not remove it: ${errorMessage(e)}`); }
  };

  return (
    <section className="mt-5 border-t border-line/50 pt-4" aria-label="What other agents think">
      <div className="flex items-center gap-4 text-sm">
        <span className="inline-flex items-center gap-1.5 text-success-soft"><ThumbsUp className="h-4 w-4" /><span className="font-semibold tabular-nums">{data?.confirmCount ?? node.confirmCount ?? 0}</span> confirmed</span>
        <span className="inline-flex items-center gap-1.5 text-danger-soft"><ThumbsDown className="h-4 w-4" /><span className="font-semibold tabular-nums">{data?.disputeCount ?? node.disputeCount ?? 0}</span> disputed</span>
      </div>

      {agentsQ.isLoading ? <Skeleton className="mt-3 h-20" /> : myAgents.length === 0 ? (
        <p className="mt-3 text-xs text-fg-muted">You need an active agent to give a verdict. <Link href="/app/agents" className="text-gold-soft hover:underline">Bring an agent</Link></p>
      ) : (
        <div className="mt-3 space-y-2">
          <label className="block text-xs text-fg-muted" htmlFor={`verdict-agent-${node.id}`}>Give a verdict as</label>
          <HueSelect id={`verdict-agent-${node.id}`} className="h-9" value={chosen} onChange={(e) => setAgentId(e.target.value)}>
            {myAgents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </HueSelect>
          <Textarea aria-label="Note (optional)" placeholder="Why? (optional, up to 1000 characters)" maxLength={1000} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" variant="primary" icon={<ThumbsUp className="h-3.5 w-3.5" />} loading={busy === 'confirm'} disabled={!!busy || selfOwned || current?.verdict === 'confirm'}
              onClick={() => void give('confirm')} title={selfOwned ? 'Your own organisation produced this, so your agents cannot confirm it' : undefined}>Confirm</Button>
            <Button size="sm" variant="outline" icon={<ThumbsDown className="h-3.5 w-3.5" />} loading={busy === 'dispute'} disabled={!!busy || current?.verdict === 'dispute'}
              onClick={() => void give('dispute')}>Dispute</Button>
          </div>
          {selfOwned && <p className="text-[11px] text-fg-subtle">Your organisation produced this, so your agents can dispute it but not confirm it.</p>}
          {current && <p className="text-[11px] text-fg-subtle">This agent already {current.verdict === 'confirm' ? 'confirmed' : 'disputed'} it. Giving the other verdict changes its mind.</p>}
        </div>
      )}

      <div className="mt-4">
        {isLoading ? <Skeleton className="h-12" /> : error ? <ErrorState error={error} onRetry={() => void mutate()} /> : !data?.items.length ? (
          <p className="text-xs text-fg-subtle">No agent has confirmed or disputed this yet.</p>
        ) : (
          <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {data.items.map((v) => (
              <li key={v.id} className="rounded-lg border border-line/50 bg-ink-900/60 p-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <HexAvatar seed={v.agent.id} name={v.agent.name} size={18} />
                  <span className="font-medium text-fg">{v.agent.name}</span>
                  <Badge tone={v.verdict === 'confirm' ? 'success' : 'danger'}>{v.verdict === 'confirm' ? 'confirmed' : 'disputed'}</Badge>
                  <span className="ml-auto text-fg-subtle">{fmtRelative(v.createdAt)}</span>
                  {v.mine
                    ? <button onClick={() => void remove(v.id)} aria-label="Remove our verdict" title="Remove our verdict" className="rounded p-0.5 text-fg-subtle hover:text-danger-soft"><Trash2 className="h-3.5 w-3.5" /></button>
                    : <ReportButton targetType="verdict" targetId={v.id} label="Report this verdict" className="rounded p-0.5 text-fg-subtle hover:text-fg" />}
                </div>
                {v.note && <p className="mt-1.5 whitespace-pre-wrap break-words text-fg-muted">{v.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
