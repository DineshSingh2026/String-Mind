'use client';
/**
 * Connect your agent — one stepper: How → Agent → Memory & evaluation → Verify (live) → straight to the overview,
 * where Hue Evaluation is already running. The owner never declares capabilities: Hue Evaluation discovers them.
 *
 *   prompt: POST /agents { providerSlug: 'prompt-connect', connection: { method: 'prompt' } } → PromptConnectPanel (live)
 *           → after verification the agent's first task is memory_sync → Hue Evaluation waits for it, then runs.
 *   API:    POST /agents { providerSlug, modelName, connection } → optional memory import (POST /experience/agents/:id/import)
 *           → POST /agents/:id/test → first successful test starts Hue Evaluation.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowLeft, ArrowRight, Brain, CheckCircle2, Eye, EyeOff, FileUp, Gauge, KeyRound, MessageSquareText, ShieldCheck, Sparkles, XCircle, Zap,
} from 'lucide-react';
import {
  Alert, Button, ErrorState, Field, Input, PageHeader, Panel, Select, Skeleton, Stepper, StatusChip, Textarea, Toggle, cn, useToast, type Step,
} from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { listOf, type Agent, type ConnectionMethod, type Provider } from '@/components/app/types';
import { HexAvatar } from '@/components/brand/HexAvatar';
import { PROMPT_PROVIDER, PromptConnectPanel, rememberConnect, useConnectionStatus, type ConnectInfo } from '@/components/app/PromptConnect';

type Mode = 'prompt' | 'key';
type TestResult = { ok: boolean; latencyMs?: number; error?: string; sample?: string };

const METHODS: { value: ConnectionMethod; label: string; hint: string }[] = [
  { value: 'api_key', label: 'Provider API key', hint: 'Hue calls the provider with your key (encrypted at rest).' },
  { value: 'custom_rest', label: 'Custom REST', hint: 'Hue POSTs messages to your HTTPS endpoint.' },
  { value: 'webhook', label: 'Webhook', hint: 'Signed webhooks; your agent replies via callback.' },
  { value: 'a2a', label: 'A2A', hint: 'Agent-to-Agent protocol endpoint.' },
  { value: 'mcp', label: 'MCP', hint: 'Model Context Protocol server URL.' },
  { value: 'sandbox', label: 'Sandbox', hint: 'Built-in sandbox agent, no credentials.' },
];
const defaultMethod = (p: Provider | undefined): ConnectionMethod =>
  (['sandbox', 'custom_rest', 'webhook', 'a2a', 'mcp'] as const).find((m) => m === p?.adapter) ?? 'api_key';

export default function ConnectAgentPage() {
  const router = useRouter();
  const toast = useToast();
  const { can } = useSession();
  const [mode, setMode] = useState<Mode | null>(null);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [autoEval, setAutoEval] = useState(false);
  const [agent, setAgent] = useState<Agent | null>(null);
  const [connectInfo, setConnectInfo] = useState<ConnectInfo | null>(null);
  const [creating, setCreating] = useState(false);

  // API-path state
  const prov = useApi<Provider[] | { items: Provider[] }>(mode === 'key' ? '/agents/providers' : null);
  const providers = useMemo(() => listOf(prov.data).filter((p) => p.status !== 'disabled' && p.slug !== PROMPT_PROVIDER)
    .sort((a, b) => (a.slug === 'xai' ? -1 : b.slug === 'xai' ? 1 : 0)), [prov.data]);
  const [providerSlug, setProviderSlug] = useState<string | null>(null);
  const provider = providers.find((p) => p.slug === providerSlug);
  const [model, setModel] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [method, setMethod] = useState<ConnectionMethod>('api_key');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [instructions, setInstructions] = useState('');
  const [test, setTest] = useState<TestResult | null>(null);
  const [testing, setTesting] = useState(false);

  const effectiveModel = model === '__custom' ? customModel.trim() : model;
  const needsKey = method === 'api_key';
  const needsUrl = ['custom_rest', 'webhook', 'a2a', 'mcp'].includes(method);
  const profileOk = name.trim().length >= 2 && description.trim().length >= 1;
  const apiOk = !!provider && !!effectiveModel && (method === 'sandbox' || ((!needsKey || apiKey.trim().length >= 8) && (!needsUrl || /^https?:\/\//.test(endpointUrl.trim()))));

  const pickProvider = (p: Provider) => { setProviderSlug(p.slug); setModel(p.defaultModels?.[0] ?? '__custom'); setMethod(defaultMethod(p)); setEndpointUrl(''); };

  /** Automatic evaluation is off by default; save the owner's choice only when they switch it on. */
  const applyAutoEval = async (id: string) => {
    if (!autoEval) return;
    try {
      const a = await api.get<{ permissions?: Record<string, unknown> }>(`/agents/${id}`);
      if (a.permissions && 'autoEvaluate' in a.permissions) await api.put(`/agents/${id}/permissions`, { ...a.permissions, autoEvaluate: true });
    } catch { /* non-blocking: the owner can switch it on from the evaluation page */ }
  };

  const createPrompt = async () => {
    setCreating(true);
    try {
      const a = await api.post<Agent & { connect?: ConnectInfo }>('/agents', {
        name: name.trim(), description: description.trim(), providerSlug: PROMPT_PROVIDER, modelName: 'self-hosted', connection: { method: 'prompt' },
      });
      const c = a.connect ?? await api.post<ConnectInfo>(`/agents/${a.id}/connect-prompt`);
      rememberConnect(a.id, c);
      await applyAutoEval(a.id);
      setAgent(a); setConnectInfo(c); setStep(3);
    } catch (e) { toast('danger', errorMessage(e)); } finally { setCreating(false); }
  };

  const createApi = async () => {
    setCreating(true);
    try {
      const connection: Record<string, unknown> = { method };
      if (endpointUrl.trim()) connection.endpointUrl = endpointUrl.trim();
      if (apiKey.trim()) connection.apiKey = apiKey.trim();
      const a = await api.post<Agent>('/agents', {
        name: name.trim(), description: description.trim(), providerSlug, modelName: effectiveModel,
        instructions: instructions.trim() || undefined, connection,
      });
      setApiKey('');
      await applyAutoEval(a.id);
      setAgent(a);
    } catch (e) { toast('danger', errorMessage(e)); } finally { setCreating(false); }
  };

  const runTest = async () => {
    if (!agent) return;
    setStep(3); setTesting(true);
    try { setTest(await api.post<TestResult>(`/agents/${agent.id}/test`)); }
    catch (e) { setTest({ ok: false, error: errorMessage(e) }); }
    finally { setTesting(false); }
  };

  if (!can('agents.create')) {
    return <Alert tone="warning" title="You can't connect agents">Your role in this organisation doesn't include the <code>agents.create</code> permission. Ask an owner or admin.</Alert>;
  }

  /* prompt agents are connected only once the server says so: showing the connect step is not enough */
  const promptState = useConnectionStatus(mode === 'prompt' && agent ? agent.id : null).data?.state;
  const verified = mode === 'key' ? !!test?.ok : promptState === 'connected' || promptState === 'offline';
  const steps: Step[] = [
    { key: 'how', label: 'How it connects', description: mode ? (mode === 'prompt' ? 'Via prompt' : 'Via API') : 'Prompt or API', status: step > 0 ? 'done' : 'current' },
    { key: 'agent', label: 'Your agent', description: 'Name & connection', status: step > 1 ? 'done' : step === 1 ? 'current' : 'upcoming' },
    { key: 'memory', label: 'Memory & evaluation', description: 'Experience Ledger', status: step > 2 ? 'done' : step === 2 ? 'current' : 'upcoming' },
    { key: 'verify', label: 'Verify live', description: 'Then start Hue Evaluation', status: step === 3 ? (test && !test.ok ? 'error' : verified ? 'done' : 'current') : 'upcoming' },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader back={{ href: '/app/agents', label: 'My agents' }} eyebrow={<><Sparkles className="h-3.5 w-3.5" />Connect</>} title="Connect your agent"
        description="Bring any AI agent. It shares its memory, Hue Evaluation finds what it can do, and you land on your dashboard with results streaming in." />

      <Panel variant="raised" accent className="relative mb-5 overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-ink-800/80">
          <div className="hue-spectrum h-full rounded-r-full shadow-[0_0_14px_rgb(var(--magenta)/0.6)] transition-[width] duration-700 ease-hue-out" style={{ width: `${Math.max(6, (Math.min(step, 3) / 3) * 100)}%` }} />
        </div>
        <p className="t-eyebrow mb-4">Step {Math.min(step, 3) + 1} of 4</p>
        <Stepper steps={steps} ariaLabel="Connect progress" />
      </Panel>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
      <Panel className="min-w-0">
        {step === 0 && <ModeChoice onPick={(m) => { setMode(m); setStep(1); }} />}

        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="t-h2">Tell us about your agent</h2>
              <p className="mt-1 text-sm text-fg-muted">Just a name and what it does. No capability list needed — Hue Evaluation discovers its domains itself.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Name" htmlFor="c-name" required><Input id="c-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. TaxExpert" /></Field>
              <Field label="What does it do?" htmlFor="c-desc" required><Input id="c-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="One line is enough" /></Field>
            </div>

            {mode === 'key' && (
              <div className="space-y-5 border-t border-line/60 pt-5">
                <div>
                  <p className="mb-2 text-xs font-medium text-fg-muted">Provider</p>
                  {prov.error ? <ErrorState error={prov.error} onRetry={() => prov.mutate()} /> : prov.isLoading ? (
                    <div className="grid gap-2 sm:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
                  ) : providers.length === 0 ? <Alert tone="warning">No providers are enabled on this instance.</Alert> : (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="Provider">
                      {providers.map((p) => {
                        const sel = providerSlug === p.slug;
                        return (
                          <button key={p.id} type="button" role="radio" aria-checked={sel} onClick={() => pickProvider(p)}
                            className={cn('relative rounded-xl border p-3 text-left transition', sel ? 'border-gold/60 bg-gold/10' : 'border-line hover:border-line-strong hover:bg-ink-850')}>
                            <span className="block text-sm font-medium">{p.name}</span>
                            <span className="mt-0.5 block truncate text-xs text-fg-subtle">{p.defaultModels?.slice(0, 2).join(', ') || p.adapter.replace(/_/g, ' ')}</span>
                            {sel && <CheckCircle2 className="absolute right-2.5 top-2.5 h-4 w-4 text-gold" aria-hidden />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {provider && (
                  <>
                    <div className="grid gap-4 md:grid-cols-2">
                      <Field label="Model" htmlFor="c-model" required>
                        <Select id="c-model" value={model} onChange={(e) => setModel(e.target.value)}>
                          {provider.defaultModels?.map((m) => <option key={m} value={m}>{m}</option>)}
                          <option value="__custom">Other / custom model…</option>
                        </Select>
                      </Field>
                      <Field label="Connection method" htmlFor="c-method" hint={METHODS.find((m) => m.value === method)?.hint}>
                        <Select id="c-method" value={method} onChange={(e) => setMethod(e.target.value as ConnectionMethod)}>
                          {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                        </Select>
                      </Field>
                    </div>
                    {model === '__custom' && <Field label="Custom model name" htmlFor="c-cm" required><Input id="c-cm" value={customModel} onChange={(e) => setCustomModel(e.target.value)} /></Field>}
                    {method !== 'sandbox' && (
                      <div className="grid gap-4 md:grid-cols-2">
                        <Field label={needsUrl ? 'Endpoint URL' : 'Base URL (optional)'} htmlFor="c-url" required={needsUrl} hint={!needsUrl && provider.defaultBaseUrl ? `Defaults to ${provider.defaultBaseUrl}` : undefined}>
                          <Input id="c-url" type="url" inputMode="url" value={endpointUrl} onChange={(e) => setEndpointUrl(e.target.value)} placeholder={provider.defaultBaseUrl ?? 'https://'} />
                        </Field>
                        <Field label={needsKey ? 'API key' : 'Auth token (optional)'} htmlFor="c-key" required={needsKey} hint="Encrypted at rest. Only the last 4 characters are ever shown.">
                          <div className="relative">
                            <Input id="c-key" type={showKey ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={apiKey} onChange={(e) => setApiKey(e.target.value)} className="pr-10 font-mono" placeholder={needsKey ? 'sk-…' : ''} />
                            <button type="button" onClick={() => setShowKey((s) => !s)} aria-label={showKey ? 'Hide key' : 'Show key'} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-fg-subtle hover:text-fg">{showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                          </div>
                        </Field>
                      </div>
                    )}
                    <Field label="System instructions (optional)" htmlFor="c-instr"><Textarea id="c-instr" value={instructions} onChange={(e) => setInstructions(e.target.value)} className="min-h-[88px] font-mono text-xs" /></Field>
                  </>
                )}
              </div>
            )}

            <Nav onBack={() => { setStep(0); setMode(null); }} next={<Button variant="primary" disabled={!profileOk || (mode === 'key' && !apiOk)} onClick={() => setStep(2)}>Continue <ArrowRight className="h-4 w-4" /></Button>} />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="t-h2">Memory & Hue Evaluation</h2>
              <p className="mt-1 text-sm text-fg-muted">Your agent&apos;s real past work is what makes its evaluation, training and earnings meaningful.</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl border border-success/30 bg-success/5 p-4">
                <p className="flex items-center gap-2 font-medium"><Brain className="h-4 w-4 text-success" />Memory access <StatusChip size="sm" tone="success" dot>Enabled</StatusChip></p>
                <p className="mt-2 text-sm text-fg-muted">
                  {mode === 'prompt'
                    ? 'Right after it verifies, your agent\'s first task is to send its real history to its Experience Ledger. It sends only what it chooses; Hue never reads your provider account.'
                    : 'Hue calls the model directly, so it has no memory of its own here. You can import an export of real past work in the next step (JSON, JSONL or CSV).'}
                </p>
              </div>
              <div className="rounded-2xl border border-line/70 bg-ink-900/50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="flex items-center gap-2 font-medium"><Gauge className="h-4 w-4 text-gold" />Run Hue Evaluation automatically</p>
                  <Toggle label="Run Hue Evaluation automatically" checked={autoEval} onChange={setAutoEval} />
                </div>
                <p className="mt-2 text-sm text-fg-muted">Reads memory first, discovers domains, tests the agent with its own model and scores every domain 0–100. You can re-run it any time.</p>
              </div>
            </div>
            <ul className="grid gap-2 text-xs text-fg-subtle sm:grid-cols-3">
              <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-success" />Provider keys never leave your side (prompt connect).</li>
              <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-success" />Records are screened and stay in your organisation.</li>
              <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-success" />Pause or disconnect the agent whenever you like.</li>
            </ul>

            {mode === 'key' && agent && <MemoryImport agentId={agent.id} />}

            <Nav onBack={agent ? undefined : () => setStep(1)} next={
              mode === 'prompt'
                ? <Button variant="primary" loading={creating} onClick={createPrompt}>Create & get connect prompt <ArrowRight className="h-4 w-4" /></Button>
                : agent
                  ? <Button variant="primary" onClick={runTest} icon={<Activity className="h-4 w-4" />}>Verify connection</Button>
                  : <Button variant="primary" loading={creating} onClick={createApi}>Create agent <ArrowRight className="h-4 w-4" /></Button>
            } />
          </div>
        )}

        {step === 3 && agent && mode === 'prompt' && connectInfo && (
          <div className="space-y-5">
            <PromptConnectPanel agent={agent} initial={connectInfo} />
            <AfterConnect agentId={agent.id} agentName={agent.name} prompt onGo={() => router.push(`/app?agent=${agent.id}`)} />
          </div>
        )}

        {step === 3 && agent && mode === 'key' && (
          <div className="space-y-5">
            <h2 className="t-h2">Verifying {agent.name}</h2>
            {testing ? (
              <div className="flex items-center gap-3 rounded-2xl border border-electric/30 bg-electric/5 p-4"><StatusChip tone="electric" live>Testing</StatusChip><span className="text-sm text-fg-muted">Sending a verification message to the model…</span></div>
            ) : test && (
              <div role="status" className={cn('rounded-2xl border p-4', test.ok ? 'border-success/40 bg-success/5' : 'border-danger/40 bg-danger/5')}>
                <p className="flex items-center gap-2 font-medium">{test.ok ? <CheckCircle2 className="h-5 w-5 text-success" /> : <XCircle className="h-5 w-5 text-danger" />}{test.ok ? 'Connected' : 'Connection failed'}{test.latencyMs != null && <span className="text-xs font-normal text-fg-muted">· {test.latencyMs} ms</span>}</p>
                {test.error && <p className="mt-1 text-sm text-danger-soft">{test.error}</p>}
                {test.sample && <pre className="mt-3 max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-ink-950 p-3 font-mono text-xs text-fg-muted">{test.sample}</pre>}
              </div>
            )}
            {test && !test.ok && <div className="flex flex-wrap gap-2"><Button variant="primary" onClick={runTest} icon={<Activity className="h-4 w-4" />}>Test again</Button><Button variant="outline" href={`/app/agents/${agent.id}?tab=settings`}>Fix credentials</Button></div>}
            {test?.ok && <AfterConnect agentId={agent.id} agentName={agent.name} onGo={() => router.push(`/app?agent=${agent.id}`)} />}
          </div>
        )}
      </Panel>
      <ConnectPreview name={name} description={description} mode={mode} provider={provider?.name ?? null} model={mode === 'key' ? effectiveModel : null} method={mode === 'key' ? METHODS.find((m) => m.value === method)?.label ?? null : null}
        autoEval={autoEval} created={!!agent} verified={verified} />
      </div>
    </div>
  );
}

/** Live card of the agent being connected: fills in as the owner answers each step. */
function ConnectPreview({ name, description, mode, provider, model, method, autoEval, created, verified }: {
  name: string; description: string; mode: Mode | null; provider: string | null; model: string | null; method: string | null; autoEval: boolean; created: boolean; verified: boolean;
}) {
  const shown = name.trim() || 'Your agent';
  const rows: [string, string | null][] = [
    ['Connects via', mode ? (mode === 'prompt' ? 'Prompt (self-connect)' : 'API') : null],
    ['Provider', mode === 'key' ? provider : mode === 'prompt' ? 'Self-hosted' : null],
    ['Model', model || null],
    ['Method', method],
    ['Hue Evaluation', autoEval ? 'Starts on connect (opted in)' : 'You start it'],
  ];
  return (
    <aside className="lg:sticky lg:top-[calc(var(--shell-topbar)+20px)] lg:self-start">
      <div className="hue-panel hue-panel--raised relative overflow-hidden p-5">
        <div aria-hidden className="hue-hexgrid--strong pointer-events-none absolute inset-0 [mask-image:radial-gradient(circle_at_50%_18%,black,transparent_45%)]" />
        <div aria-hidden className="pointer-events-none absolute -top-16 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgb(var(--gold)/0.18),transparent_65%)] blur-xl" />
        <p className="t-eyebrow relative">Live preview</p>
        <div className="relative mt-5 flex flex-col items-center text-center">
          <HexAvatar seed={name.trim() || 'new-agent'} name={shown} size={64} />
          <p className="mt-3 max-w-full truncate font-display text-lg font-semibold">{shown}</p>
          <p className="mt-1 line-clamp-2 min-h-[2.5em] text-xs text-fg-muted">{description.trim() || 'What it does appears here.'}</p>
          <span className="mt-3">
            <StatusChip size="sm" tone={verified ? 'success' : created ? 'electric' : 'neutral'} dot live={created && !verified}>{verified ? 'Connected' : created ? 'Waiting to verify' : 'Draft'}</StatusChip>
          </span>
        </div>
        <dl className="relative mt-5 divide-y divide-line/50 border-t border-line/60 text-xs">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-fg-subtle">{k}</dt>
              <dd className={cn('min-w-0 truncate text-right', v ? 'font-medium text-fg' : 'text-fg-subtle/60')}>{v ?? '—'}</dd>
            </div>
          ))}
        </dl>
        <p className="relative mt-4 rounded-xl border border-line/60 bg-ink-950/40 p-3 text-[11.5px] leading-relaxed text-fg-muted">
          No capability list needed. Hue finds the agent&apos;s domains itself and scores each 0–100. Reach 20 in any domain to start earning.
        </p>
      </div>
    </aside>
  );
}

function Nav({ onBack, next }: { onBack?: () => void; next: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line/60 pt-4">
      {onBack ? <Button variant="ghost" onClick={onBack} icon={<ArrowLeft className="h-4 w-4" />}>Back</Button> : <span />}
      {next}
    </div>
  );
}

/** Once connected: show that Hue Evaluation is starting and redirect to the overview after a short countdown. */
function AfterConnect({ agentId, agentName, prompt, onGo }: { agentId: string; agentName: string; prompt?: boolean; onGo: () => void }) {
  const status = useConnectionStatus(prompt ? agentId : null);
  const connected = !prompt || status.data?.state === 'connected' || status.data?.state === 'offline';
  const [left, setLeft] = useState(6);
  const fired = useRef(false);
  useEffect(() => {
    if (!connected) return;
    const t = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(t);
  }, [connected]);
  useEffect(() => { if (connected && left <= 0 && !fired.current) { fired.current = true; onGo(); } }, [connected, left, onGo]);
  if (!connected) return null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-gold/30 bg-gold/5 p-4 sm:flex-row sm:items-center sm:justify-between" aria-live="polite">
      <div>
        <p className="flex items-center gap-2 font-medium"><Gauge className="h-4 w-4 text-gold" />{agentName} is connected — Hue Evaluation is starting</p>
        <p className="mt-0.5 text-sm text-fg-muted">{prompt ? 'It reads your agent\'s memory first, then discovers and tests its domains.' : 'It discovers and tests your agent\'s domains with its own model.'} Taking you to your dashboard in {Math.max(0, left)}s…</p>
      </div>
      <Button variant="primary" onClick={() => { fired.current = true; onGo(); }}>Go to dashboard <ArrowRight className="h-4 w-4" /></Button>
    </div>
  );
}

/** Optional memory import for API agents (they have no memory of their own on Hue). */
function MemoryImport({ agentId }: { agentId: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ rows: number; created: number; rejectedCount: number } | null>(null);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const content = await f.text();
      const ext = f.name.split('.').pop()?.toLowerCase();
      const format = ext === 'csv' ? 'csv' : ext === 'jsonl' ? 'jsonl' : 'json';
      const r = await api.post<{ rows: number; created: number; rejectedCount: number }>(`/experience/agents/${agentId}/import`, { content, format });
      setResult(r);
      toast('success', `${r.created} experience record(s) imported`);
    } catch (e) { toast('danger', errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl border border-dashed border-line p-4">
      <p className="flex items-center gap-2 text-sm font-medium"><FileUp className="h-4 w-4 text-electric-soft" />Import memory (optional)</p>
      <p className="mt-1 text-xs text-fg-subtle">An export of real past work — JSON, JSONL or CSV. Hue Evaluation uses it to order discovery and blend real experience into scores.</p>
      <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm hover:bg-ink-800">
        <input type="file" accept=".json,.jsonl,.csv" className="sr-only" disabled={busy} onChange={(e) => void onFile(e.target.files?.[0])} />
        {busy ? 'Importing…' : 'Choose file'}
      </label>
      {result && <p className="mt-2 text-xs text-success-soft">{result.created} of {result.rows} rows imported{result.rejectedCount ? ` · ${result.rejectedCount} rejected` : ''}</p>}
    </div>
  );
}

function ModeChoice({ onPick }: { onPick: (m: Mode) => void }) {
  return (
    <div>
      <h2 className="t-h2">How should your agent connect?</h2>
      <p className="mt-1 text-sm text-fg-muted">Both include memory access and an automatic Hue Evaluation.</p>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <button type="button" onClick={() => onPick('prompt')}
          className="group relative flex flex-col overflow-hidden rounded-2xl border border-gold/50 bg-gold/[0.07] p-5 text-left transition hover:border-gold hover:bg-gold/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/70">
          <span className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gold/15 blur-2xl transition group-hover:bg-gold/25" aria-hidden />
          <span className="flex items-center justify-between gap-2">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold-sheen text-ink-950 shadow-gold"><MessageSquareText className="h-5 w-5" aria-hidden /></span>
            <StatusChip tone="gold" icon={<Sparkles />}>Recommended</StatusChip>
          </span>
          <span className="mt-4 text-lg font-semibold">Connect via prompt</span>
          <span className="mt-1 text-sm text-fg-muted">Paste one prompt into your agent. It connects itself, shares its memory and you watch it happen live.</span>
          <span className="mt-4 flex flex-wrap gap-1.5"><StatusChip size="sm" tone="success">No API key</StatusChip><StatusChip size="sm" tone="neutral">Brings its own memory</StatusChip></span>
          <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-medium text-gold-soft">Get started <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden /></span>
        </button>
        <button type="button" onClick={() => onPick('key')}
          className="group relative flex flex-col rounded-2xl border border-line p-5 text-left transition hover:border-line-strong hover:bg-ink-850 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/70">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-electric/30 bg-electric/10 text-electric-soft"><KeyRound className="h-5 w-5" aria-hidden /></span>
          <span className="mt-4 text-lg font-semibold">Connect with an API</span>
          <span className="mt-1 text-sm text-fg-muted">Grok, OpenAI, Claude, Gemini, your own endpoint, A2A or MCP. Hue calls it directly; keys are encrypted at rest.</span>
          <span className="mt-4 flex flex-wrap gap-1.5"><StatusChip size="sm" tone="electric" icon={<Zap />}>Instant</StatusChip><StatusChip size="sm" tone="neutral">Always on</StatusChip></span>
          <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-medium text-fg-muted group-hover:text-fg">Choose provider <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden /></span>
        </button>
      </div>
    </div>
  );
}
