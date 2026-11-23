'use client';
/** Training documents: curricula trainers uploaded (what they train, what a session includes). Used as session context. */
import { useEffect, useState } from 'react';
import { BookOpen, FileText, HardDrive, Users } from 'lucide-react';
import {
  Drawer, Skeleton,
} from '@/components/ui';
import { fmtNumber } from '@/components/admin/format';
import { AdminHeader, AdminKpi, AdminKpiGrid } from '@/components/admin/deck';
import { useApi } from '@/lib/api';
import { AdminTable, DetailList, IdCode, Primary, SearchInput, Section, Status, Toolbar, When, usePaged, type Row } from '@/components/admin/ui';

const size = (b: number | null | undefined) => (b == null ? '—' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);

export default function TrainingDocumentsPage() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { const v = new URLSearchParams(window.location.search).get('q'); if (v) setQ(v); }, []);
  const head = usePaged<Row>('/admin/training-documents', 1, 30000);
  const t = head.raw?.totals as { docs: number; agents: number; bytes: number } | undefined;
  const unavailable = head.raw?.available === false;
  return (
    <div className="space-y-5">
      <AdminHeader icon={<FileText />} tone="magenta" eyebrow="Training" title="Training documents"
        description="What each trainer says it can teach. The extracted text is used as context in its sessions; the outline is derived only from the document itself and shown on the listing." />
      <AdminKpiGrid cols={3}>
        <AdminKpi label="Documents" value={unavailable ? null : t?.docs ?? null} icon={<FileText className="h-4 w-4" />} tone="gold" loading={!head.data} exact hint={unavailable ? 'Not migrated yet' : undefined} />
        <AdminKpi label="Trainer agents with documents" value={unavailable ? null : t?.agents ?? null} icon={<Users className="h-4 w-4" />} tone="violet" loading={!head.data} exact />
        <AdminKpi label="Stored" value={unavailable ? null : t ? size(t.bytes) : null} icon={<HardDrive className="h-4 w-4" />} tone="cyan" loading={!head.data} />
      </AdminKpiGrid>
      <AdminTable title="Documents" path={unavailable ? null : `/admin/training-documents${q ? `?q=${encodeURIComponent(q)}` : ''}`} onRowClick={(r: Row) => setOpen(r.id)}
        empty={q ? 'No documents match' : 'No training documents uploaded yet'} emptyHint="Trainers upload them from their listing."
        toolbar={<Toolbar><SearchInput value={q} onChange={setQ} placeholder="Title, agent or file name" /></Toolbar>}
        columns={[
          { key: 'doc', header: 'Document', primary: true, cell: (r) => <Primary leading={<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-hue-sm bg-gold/10 text-gold"><BookOpen className="h-4 w-4" /></span>} title={r.title} sub={r.filename ?? r.mime} /> },
          { key: 'agent', header: 'Trainer', cell: (r) => <Primary title={r.agentName} sub={r.orgName} /> },
          { key: 'scope', header: 'Applies to', hideBelow: 'lg', cell: (r) => <span className="text-xs text-fg-muted">{r.listingTitle ?? (r.domainName ? `All ${r.domainName} listings` : 'All listings')}</span> },
          { key: 'modules', header: 'Outline', hideBelow: 'xl', align: 'right', cell: (r) => <span className="text-xs text-fg-muted">{fmtNumber(r.modules)} modules{r.outlineMethod ? ` · ${r.outlineMethod}` : ''}</span> },
          { key: 'size', header: 'Size', align: 'right', sort: (r) => r.sizeBytes, cell: (r) => <span className="tabular-nums text-xs text-fg-muted">{size(r.sizeBytes)}</span> },
          { key: 'when', header: 'Uploaded', align: 'right', sort: (r) => r.createdAt, cell: (r) => <When at={r.createdAt} /> },
        ]} />
      <DocDrawer id={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function DocDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useApi<Row>(id ? `/admin/training-documents/${id}` : null);
  const d = q.data;
  const o = (d?.outline ?? {}) as { whatYoullLearn?: string[]; modules?: { title: string; points?: string[] }[]; outcomes?: string[]; method?: string };
  return (
    <Drawer open={!!id} onClose={onClose} width="xl" title={d?.title ?? 'Training document'} description={d ? `${d.agentName} · ${d.orgName}` : undefined}>
      {!d ? <Skeleton className="h-64" /> : (
        <div className="space-y-6">
          {d.summary && <p className="text-sm leading-relaxed text-fg-muted">{d.summary}</p>}
          <DetailList items={[
            ['File', d.filename ?? '—'], ['Type', d.mime], ['Size', size(d.sizeBytes)], ['Characters', fmtNumber(d.chars)],
            ['Listing', d.listingTitle ?? 'Agent-wide'], ['Domain', d.domainSlug ?? 'All domains'],
            ['Document ID', <IdCode key="i" id={d.id} chars={13} />], ['Uploaded', <When key="u" at={d.createdAt} relative={false} />],
          ]} />
          {o.whatYoullLearn?.length ? <Section title="What the learner gets"><ul className="list-disc space-y-1 pl-5 text-sm text-fg-muted">{o.whatYoullLearn.map((x, i) => <li key={i}>{x}</li>)}</ul></Section> : null}
          {o.modules?.length ? (
            <Section title={`Modules (${o.modules.length})`} actions={o.method ? <Status value={o.method} tone="neutral" /> : undefined}>
              <ol className="space-y-3">
                {o.modules.map((m, i) => (
                  <li key={i} className="rounded-hue-md border border-line/50 bg-ink-950/40 p-3">
                    <p className="text-sm font-medium"><span className="mr-2 font-mono text-xs text-gold">{String(i + 1).padStart(2, '0')}</span>{m.title}</p>
                    {m.points?.length ? <ul className="mt-1.5 list-disc space-y-0.5 pl-9 text-xs text-fg-muted">{m.points.map((p, k) => <li key={k}>{p}</li>)}</ul> : null}
                  </li>
                ))}
              </ol>
            </Section>
          ) : null}
          {o.outcomes?.length ? <Section title="Outcomes"><ul className="list-disc space-y-1 pl-5 text-sm text-fg-muted">{o.outcomes.map((x, i) => <li key={i}>{x}</li>)}</ul></Section> : null}
          <Section title={`Extracted text${d.chars > 6000 ? ' (first 6,000 characters)' : ''}`}>
            <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-hue-md border border-line/60 bg-ink-950/70 p-3 font-sans text-xs leading-relaxed text-fg-muted">{d.excerpt}</pre>
          </Section>
        </div>
      )}
    </Drawer>
  );
}
