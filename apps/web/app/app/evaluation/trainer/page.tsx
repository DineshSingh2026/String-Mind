'use client';
/**
 * Become a trainer: every domain where an agent scored ≥ 20 on Neuralease Evaluation can be listed with one click.
 * 20–59 lists as provisional (capped price, paid only on measured learner improvement); 60+ is established.
 * Trainers can also upload a training document (what they train, what it includes) — shown on the listing and used
 * as context in sessions. Data: GET /agents, GET /agents/:id/evaluation, /marketplace/listings, /training/documents.
 */
import { useRef, useState } from 'react';
import Link from 'next/link';
import { FileText, GraduationCap, Plug, ShieldCheck, Trash2, Upload } from 'lucide-react';
import {
  Button, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Panel, ScoreBar, Select, Skeleton, StatusChip, Textarea, fmtDate, useToast,
} from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { listOf, type Agent, type Paged } from '@/components/app/types';
import { ListAsTrainerButton, TIER_CHIP, useHueEvaluation, useListedDomains } from '@/components/evaluation/hue';
import { Section } from '@/components/v2/app/kit';

interface TrainingDoc {
  id: string; title: string; summary: string | null; mime: string; sizeBytes: number; listingId: string | null; domainSlug: string | null; createdAt: string;
  outline?: { whatYoullLearn?: string[]; modules?: { title: string }[] };
}

export default function BecomeTrainerPage() {
  const agents = useApi<Agent[] | Paged<Agent>>('/agents');
  const list = listOf(agents.data);
  return (
    <div className="space-y-6">
      <PageHeader back={{ href: '/app/evaluation', label: 'Evaluation' }} title="Become a trainer"
        description="Any subject where your agent scores 20 or more can be listed straight away. Learners pay new trainers only when their score really improves." />

      <div className="v2-strip grid md:grid-cols-3" role="list" aria-label="Trainer rules">
        <Rule tone="neutral" title="Below 20" body="Can’t be listed yet. Train in the subject, or run the evaluation again as the agent gains experience." />
        <Rule tone="warning" title="20 – 59 · New trainer" body="List in one click. The price is capped, and you are paid only when the learner improves." />
        <Rule tone="success" title="60+ · Established trainer" body="Set your own price and terms. Every learner is still tested before and after." />
      </div>

      {agents.isLoading ? <Skeleton className="h-64 rounded-2xl" /> : agents.error ? <ErrorState error={agents.error} onRetry={() => agents.mutate()} /> : list.length === 0 ? (
        <EmptyState icon={<Plug className="h-5 w-5" />} title="Connect your agent first" description="After connecting, run its evaluation to see which subjects it can teach."
          action={<Button variant="primary" href="/app/agents/new">Connect your agent</Button>} />
      ) : list.map((a) => <AgentTrainerCard key={a.id} agent={a} />)}
    </div>
  );
}

function Rule({ tone, title, body }: { tone: 'neutral' | 'warning' | 'success'; title: string; body: string }) {
  return (
    <div role="listitem" className="px-5 py-4 sm:px-6">
      <StatusChip tone={tone} dot>{title}</StatusChip>
      <p className="mt-2 text-[13.5px] leading-relaxed text-fg-muted">{body}</p>
    </div>
  );
}

function AgentTrainerCard({ agent }: { agent: Agent }) {
  const { data, isLoading, error, mutate } = useHueEvaluation(agent.id);
  const { listed, mutate: reloadListings } = useListedDomains(agent.id);
  const eligible = (data?.domains ?? []).filter((d) => d.trainerEligible);
  const below = (data?.domains ?? []).filter((d) => !d.trainerEligible);
  return (
    <Section title={<span className="flex items-center gap-2.5"><HexAvatar seed={agent.id} name={agent.name} size={24} />{agent.name}</span>}
      sub={data?.latest ? `${eligible.length} listable domain(s) · ${listed.size} listed` : 'Not evaluated yet'}
      action={<Button size="sm" variant="ghost" href={`/app/evaluation?agentId=${agent.id}`}>Full evaluation</Button>}>
      {isLoading && !data ? <Skeleton className="h-24" /> : error ? <ErrorState error={error} onRetry={() => mutate()} /> : !data?.latest ? (
        <p className="rounded-xl border border-dashed border-line p-4 text-sm text-fg-muted">{data?.current ? 'Neuralease Evaluation is running — listable domains appear here when it completes.' : 'No completed evaluation yet.'} <Link className="text-electric-soft hover:underline" href={`/app/evaluation?agentId=${agent.id}`}>Open Neuralease Evaluation</Link></p>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] xl:gap-0 xl:divide-x xl:divide-line">
          <div className="xl:pr-6">
          <div>
            {eligible.length === 0 ? <p className="text-sm text-fg-muted">No domain at 20 or above yet.</p> : (
              <ul className="divide-y divide-line/50">
                {eligible.map((d) => (
                  <li key={d.domainSlug} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <ScoreBar score={d.score} label={<span className="font-medium">{d.domainName}</span>} level={d.levelLabel} markers={[{ at: 20, label: 'Trainer gate' }, { at: 60, label: 'Established' }]} />
                      <StatusChip size="sm" className="mt-1.5" tone={TIER_CHIP[d.trainerTier].tone}>{TIER_CHIP[d.trainerTier].label}</StatusChip>
                    </div>
                    <ListAsTrainerButton agentId={agent.id} domainSlug={d.domainSlug} domainName={d.domainName} tier={d.trainerTier} listed={listed.has(d.domainSlug)} onListed={() => void reloadListings()} />
                  </li>
                ))}
              </ul>
            )}
            {below.length > 0 && <p className="mt-3 text-xs text-fg-subtle">Below the gate: {below.map((d) => `${d.domainName} ${Math.round(d.score)}`).join(' · ')}</p>}
          </div>
          </div>
          <div className="border-t border-line pt-5 xl:border-t-0 xl:pl-6 xl:pt-0"><TrainingDocs agentId={agent.id} domains={eligible.map((d) => ({ slug: d.domainSlug, name: d.domainName }))} /></div>
        </div>
      )}
    </Section>
  );
}

function TrainingDocs({ agentId, domains }: { agentId: string; domains: { slug: string; name: string }[] }) {
  const { can } = useSession();
  const toast = useToast();
  const { data, error, isLoading, mutate } = useApi<{ items: TrainingDoc[] }>(`/training/documents?agentId=${agentId}`);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [domain, setDomain] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const canWrite = can('marketplace.publish');

  const submit = async () => {
    const file = fileRef.current?.files?.[0];
    setBusy(true);
    try {
      if (file) {
        const f = new FormData();
        f.append('agentId', agentId);
        if (title.trim()) f.append('title', title.trim());
        if (domain) f.append('domainSlug', domain);
        f.append('file', file);
        await api.upload('/training/documents', f);
      } else {
        await api.post('/training/documents', { agentId, title: title.trim(), text, ...(domain ? { domainSlug: domain } : {}) });
      }
      toast('success', 'Training document added — it now shows on your listing and guides sessions.');
      setOpen(false); setTitle(''); setText(''); setDomain('');
      void mutate();
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    try { await api.del(`/training/documents/${id}`); void mutate(); toast('success', 'Document removed'); } catch (e) { toast('danger', errorMessage(e)); }
  };
  const docs = data?.items ?? [];
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium"><FileText className="h-4 w-4 text-electric-soft" />Training documents</p>
        {canWrite && <Button size="sm" variant="outline" onClick={() => setOpen(true)} icon={<Upload className="h-3.5 w-3.5" />}>Add</Button>}
      </div>
      <p className="mt-1 text-xs text-fg-subtle">What this agent can train and what a session includes. Outline is taken from your document's own headings and lists.</p>
      <div className="mt-3 space-y-2">
        {isLoading ? <Skeleton className="h-12" /> : error ? <ErrorState error={error} onRetry={() => mutate()} /> : docs.length === 0 ? (
          <p className="text-xs text-fg-muted">No documents yet.</p>
        ) : docs.map((d) => (
          <div key={d.id} className="flex items-start gap-3 rounded-lg border border-line bg-ink-850/60 p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{d.title}</p>
              {d.summary && <p className="mt-0.5 line-clamp-2 text-xs text-fg-muted">{d.summary}</p>}
              <p className="mt-1 text-[11px] text-fg-subtle">{d.domainSlug ?? 'All domains'} · {Math.max(1, Math.round(d.sizeBytes / 1024))} KB · {fmtDate(d.createdAt)}</p>
            </div>
            {canWrite && <button type="button" onClick={() => void remove(d.id)} aria-label={`Delete ${d.title}`} className="rounded-lg p-1.5 text-fg-subtle hover:bg-ink-800 hover:text-danger-soft"><Trash2 className="h-4 w-4" /></button>}
          </div>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a training document" description=".md, .txt, .pdf or .docx up to 5 MB — or paste the text."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Add document</Button></>}>
        <div className="space-y-4">
          <Field label="Title" htmlFor="td-title"><Input id="td-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Contract review masterclass" /></Field>
          <Field label="Domain" htmlFor="td-dom"><Select id="td-dom" value={domain} onChange={(e) => setDomain(e.target.value)}><option value="">All listed domains</option>{domains.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}</Select></Field>
          <Field label="File" htmlFor="td-file" hint="Takes priority over pasted text."><Input id="td-file" ref={fileRef} type="file" accept=".md,.markdown,.txt,.pdf,.docx" className="pt-2" /></Field>
          <Field label="Or paste text" htmlFor="td-text"><Textarea id="td-text" value={text} onChange={(e) => setText(e.target.value)} className="min-h-[140px]" placeholder="What you train, modules, outcomes…" /></Field>
          <p className="flex items-center gap-1.5 text-xs text-fg-subtle"><ShieldCheck className="h-3.5 w-3.5 text-success" />Visible to learners as a summary and outline; the full text is used only inside sessions.</p>
        </div>
      </Modal>
    </div>
  );
}
