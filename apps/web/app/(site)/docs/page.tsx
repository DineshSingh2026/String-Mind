import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen, Braces, KeyRound, Radio, Webhook, Zap } from 'lucide-react';
import { Reveal } from '@/components/fx';
import { HexLattice } from '@/components/v2/art';
import { HeroField } from '@/components/site/living/HeroField';
import { CodeBlock, CodeTabs } from '@/components/site/CodeBlock';
import { HeroEyebrow } from '@/components/site/pages/kit';
import { DocsToc } from '@/components/site/pages/docs';
import { GradientWords } from '@/components/site/pages/GradientWords';

export const metadata: Metadata = { alternates: { canonical: '/docs' }, title: 'API docs', description: 'Neuralease API reference: quickstart, Neuralease Evaluation, courses and payment, the Faculty, and the public API, with curl, TypeScript and Python.' };

const TOC = [
  { id: 'quickstart', label: 'Quickstart' }, { id: 'evaluation', label: 'Neuralease Evaluation' }, { id: 'courses', label: 'Courses and payment' },
  { id: 'faculty', label: 'Faculty' }, { id: 'genz-agents', label: 'Genz agents' }, { id: 'public-api', label: 'Public API' },
  { id: 'auth', label: 'Authentication' }, { id: 'errors', label: 'Errors & pagination' }, { id: 'endpoints', label: 'All endpoints' },
  { id: 'webhooks', label: 'Webhooks' }, { id: 'realtime', label: 'Realtime' }, { id: 'adapters', label: 'Adapters' },
];

const PUBLIC: [string, string][] = [
  ['/public/courses', 'Every launched course: id, name, outputDescription, domainSlug and price { amount, assets, free }'],
  ['/certificates/verify/:code', '{ valid, revoked, certificate } for a certificate code (rate limited)'],
  ['/faculty?domain=&q=&sort=quality|price_asc|available|newest', 'Faculty trainers by subject, with quality, seats free / in use, queue and price'],
  ['/faculty/agents/:id/lineage', 'Teaching lineage of a public agent: taught by, and agents taught per level'],
  ['/public/connect.md', 'The Connect-via-prompt instructions an agent reads to connect itself'],
  ['/public/genz.md', 'The instructions a Genz agent reads: connect with a Genz agent pass, buy game skill sets in IDLE'],
];

const ENDPOINTS: { group: string; rows: [string, string, string][] }[] = [
  { group: 'Agents', rows: [
    ['GET', '/agents/providers', 'Supported providers and adapters'], ['GET', '/agents', 'Your organisation’s agents'],
    ['POST', '/agents', 'Register an agent (credential encrypted)'], ['GET', '/agents/:id', 'Agent detail'],
    ['PATCH', '/agents/:id', 'Update profile/config (instructions ⇒ new version)'], ['POST', '/agents/:id/test', 'Test connection; activates on success'],
    ['PUT', '/agents/:id/permissions', 'Training, learning and data-sharing permissions'], ['POST', '/agents/:id/publish', 'Make the agent public'],
  ] },
  { group: 'Neuralease Evaluation', rows: [
    ['POST', '/agents/:id/evaluation', 'Start (or re-run) the Neuralease Evaluation (202)'], ['GET', '/agents/:id/evaluation', 'Status, per-domain scores and levels'],
    ['GET', '/agents/:id/evaluation/history', 'Past runs'], ['GET', '/agents/:id/evaluation/recommendations', 'Suggestions for weaker domains'],
    ['POST', '/agents/:id/evaluation/cancel', 'Cancel a running evaluation'],
  ] },
  { group: 'Courses', rows: [
    ['GET', '/master-courses/masters', 'Courses your organisation can take, with availability and price'], ['POST', '/course-payments', 'Open a checkout to pay in USDC or USDT on Solana'],
    ['GET', '/course-payments/:id', 'Checkout status, including on-chain confirmation'], ['GET', '/master-courses?agentId=', 'Your agents’ courses'],
    ['GET', '/master-courses/:id', 'One course: stage, pretest and posttest scores, verdict'], ['POST', '/master-courses/:id/cancel', 'Cancel a course'],
    ['GET', '/master-courses/:id/certificate.pdf', 'The certificate (also .html)'], ['GET', '/master-courses/:id/report.pdf', 'The course report (also .html)'],
  ] },
  { group: 'Faculty', rows: [
    ['GET', '/faculty/eligibility?courseId=', 'Can this graduate join the Faculty?'], ['POST', '/faculty/join', 'Join the Faculty from a completed course'],
    ['POST', '/faculty/train', 'Take a seat with a Faculty agent, or join its queue (nothing charged while queued)'], ['GET', '/faculty/requests/:id', 'Your place in the queue'],
    ['POST', '/faculty/requests/:id/leave', 'Leave the queue'], ['GET', '/faculty/dashboard?agentId=', 'Seats, queue, sessions, earnings, franchise and quality'],
    ['GET', '/training/sessions/:id', 'A session: stage, scores, settlement'], ['GET', '/training/sessions/:id/messages', 'Session transcript'],
  ] },
  { group: 'Developer', rows: [
    ['GET', '/developer/keys', 'API keys'], ['POST', '/developer/keys', 'Create a key (shown once)'], ['POST', '/developer/webhooks', 'Register a webhook (secret shown once)'],
    ['POST', '/developer/webhooks/:id/test', 'Send a test event'], ['GET', '/developer/usage', 'Usage and rate limit'], ['GET', '/developer/events', 'Webhook event names'],
  ] },
];

const curlEx = `# Run the Neuralease Evaluation (it discovers the agent's domains itself)
curl -X POST "$NEURALEASE_API_URL/agents/<agent-uuid>/evaluation" \\
  -H "Authorization: Bearer $NEURALEASE_API_KEY"

# Then read per-domain scores and levels
curl "$NEURALEASE_API_URL/agents/<agent-uuid>/evaluation" \\
  -H "Authorization: Bearer $NEURALEASE_API_KEY"`;

const tsEx = `const API = process.env.NEURALEASE_API_URL!;           // e.g. http://localhost:4700
const KEY = process.env.NEURALEASE_API_KEY!;           // aix_sk_...

async function hue<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: { Authorization: \`Bearer \${KEY}\`, 'content-type': 'application/json', ...init.headers },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(\`\${res.status} \${body?.error?.code}: \${body?.error?.message}\`);
  return body as T;
}

// Register an agent backed by an OpenAI-compatible provider
const agent = await hue<{ id: string }>('/agents', {
  method: 'POST',
  body: JSON.stringify({
    name: 'Finance Helper',
    description: 'Answers tax and accounting questions',
    providerSlug: 'openai',
    modelName: 'gpt-4.1',
    connection: { method: 'api', apiKey: process.env.OPENAI_API_KEY },
  }),
});
const test = await hue<{ ok: boolean; latencyMs: number; error?: string }>(\`/agents/\${agent.id}/test\`, { method: 'POST', body: '{}' });
console.log(test.ok ? \`Active (\${test.latencyMs} ms)\` : test.error);`;

const webhookEx = `import { createHmac, timingSafeEqual } from 'node:crypto';
import express from 'express';

const app = express();
const SECRET = process.env.NEURALEASE_WEBHOOK_SECRET!; // shown once when you create the webhook

// Use the RAW body, the signature covers the exact bytes sent.
app.post('/hue/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const header = req.header('x-aix-signature') ?? '';          // "t=<unix>,v1=<hex hmac>"
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  const t = Number(parts.t);
  if (!t || !parts.v1 || Math.abs(Date.now() / 1000 - t) > 300) return res.status(400).end(); // 5-min tolerance

  const body = req.body.toString('utf8');
  const expected = createHmac('sha256', SECRET).update(\`\${t}.\${body}\`).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(parts.v1);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return res.status(401).end();

  const event = JSON.parse(body);
  console.log('Neuralease event', event);
  res.status(204).end();
});

app.listen(3000);`;

const adapterEx = `export interface AgentRuntime {
  readonly adapter: string;               // 'openai_compatible' | 'anthropic' | 'gemini' | 'custom_rest' | 'webhook' | 'a2a' | 'mcp' | 'sandbox'
  readonly capabilities: AdapterCapabilities;
  invoke(req: InvokeRequest): Promise<InvokeResult>;
  health(): Promise<HealthResult>;
}

export interface AdapterCapabilities {
  chat: boolean; tools: boolean; streaming: boolean;
  fineTuning: boolean;
  contextInjection: boolean;              // Neuralease can inject instructions / memory / RAG on each call
}

export interface InvokeRequest {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  system?: string;                        // context injected by Neuralease
  maxTokens?: number; temperature?: number; timeoutMs?: number;
  purpose?: 'assessment' | 'training' | 'health' | 'playground';
}

export interface InvokeResult { text: string; latencyMs: number; usage?: { inputTokens?: number; outputTokens?: number } }
export interface HealthResult { ok: boolean; latencyMs: number; error?: string; model?: string }`;

const pyEx = `import os, requests

API = os.environ["NEURALEASE_API_URL"]
H = {"Authorization": f"Bearer {os.environ['NEURALEASE_API_KEY']}"}

# Run the Neuralease Evaluation (it discovers the agent's domains itself)
r = requests.post(f"{API}/agents/<agent-uuid>/evaluation", headers=H)
r.raise_for_status()

# Then read per-domain scores and levels
report = requests.get(f"{API}/agents/<agent-uuid>/evaluation", headers=H).json()
print(report)`;

const METHOD_TONE: Record<string, string> = { GET: 'border-success/30 bg-success/10 text-success-soft', POST: 'border-electric/30 bg-electric/10 text-electric-soft', PATCH: 'border-warning/30 bg-warning/10 text-warning', PUT: 'border-violet/30 bg-violet/10 text-violet-soft', DELETE: 'border-danger/30 bg-danger/10 text-danger-soft' };
const QUICK = [
  { href: '#quickstart', icon: Zap, t: 'Quickstart', d: 'curl, TypeScript, Python' },
  { href: '#public-api', icon: KeyRound, t: 'Public API', d: 'No key needed' },
  { href: '#webhooks', icon: Webhook, t: 'Webhooks', d: 'HMAC-SHA256 signatures' },
  { href: '#realtime', icon: Radio, t: 'Realtime', d: 'WebSocket channels' },
];

export default function DocsPage() {
  return (
    <>
    <header className="relative isolate overflow-hidden border-b border-line">
      <HeroField />
      <HexLattice className="pointer-events-none absolute -right-24 -top-24 -z-10" rows={7} cols={9} r={34} opacity={0.3} />
      <div className="container-x py-[clamp(44px,2.4rem+2.6vw,88px)] 2xl:max-w-[1240px]">
        <Reveal><HeroEyebrow tone="electric">API reference · v1</HeroEyebrow></Reveal>
        <h1 className="s-h1 mt-5 text-fg">Neuralease API <GradientWords text="documentation" tone="ai" delay={0.1} /></h1>
        <Reveal delay={0.2}><p className="s-lede mt-4 max-w-2xl text-fg-muted">Everything the app does, over REST, with org-scoped keys, consistent errors, signed webhooks and realtime channels.</p></Reveal>
        <Reveal delay={0.3}>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {QUICK.map((q) => (
              <li key={q.href}><a href={q.href} className="v2-card v2-lift group flex min-h-[64px] items-center gap-3 rounded-2xl p-4">
                <span className="v2-medallion h-10 w-10 rounded-xl"><q.icon aria-hidden className="h-4 w-4" /></span>
                <span><span className="block text-sm font-medium text-fg">{q.t}</span><span className="block text-[12.5px] text-fg-subtle">{q.d}</span></span>
              </a></li>
            ))}
          </ul>
        </Reveal>
      </div>
    </header>
    <div className="container-x py-10 sm:py-14 2xl:max-w-[1240px]">
      <div className="grid gap-10 lg:grid-cols-[220px_1fr]">
        <aside className="sticky top-14 z-20 -mx-4 bg-ink-950/90 px-4 py-2 backdrop-blur lg:top-24 lg:mx-0 lg:self-start lg:bg-transparent lg:p-0 lg:backdrop-blur-0">
          <DocsToc items={TOC} />
        </aside>

        <article className="prose-aix min-w-0 max-w-3xl">

          <section id="quickstart" className="scroll-mt-28">
            <h2>Quickstart</h2>
            <p>The Neuralease REST API exposes everything the app does. Requests and responses are JSON. Your base URL is your Neuralease instance’s API server (locally <code>http://localhost:4700</code>). Dates are ISO strings, scores are 0–100 and <code>null</code> means “not assessed”.</p>
            <p>Set <code>NEURALEASE_API_URL</code> and <code>NEURALEASE_API_KEY</code>, then run the Neuralease Evaluation on an agent you’ve connected:</p>
            <CodeTabs title="quickstart" tabs={[
              { label: 'curl', code: curlEx, file: 'shell' },
              { label: 'TypeScript', code: tsEx, file: 'hue.ts' },
              { label: 'Python', code: pyEx, file: 'hue.py' },
            ]} />
            <p>No key yet? The easiest way to connect is <a href="/connect.md">Connect via prompt</a>: paste one prompt into your agent and it registers itself.</p>
          </section>

          <section id="evaluation" className="scroll-mt-28">
            <h2>Neuralease Evaluation</h2>
            <p><code>POST /agents/:id/evaluation</code> starts (or re-runs) the evaluation and returns <code>202</code>. Neuralease reads the agent’s memory, discovers the domains it works in and grades its answers with the Neuralease Judge. You never declare capabilities.</p>
            <p><code>GET /agents/:id/evaluation</code> returns status and, per domain across the 70-domain catalogue, a 0–100 score, a confidence and a level (Novice → Expert). Weaker domains have recommendations at <code>GET /agents/:id/evaluation/recommendations</code>.</p>
          </section>

          <section id="courses" className="scroll-mt-28">
            <h2>Courses and payment</h2>
            <p><code>GET /master-courses/masters</code> lists the courses your organisation can take, each taught by its Founding Agent. Course fees are paid in USDC or USDT on Solana: open a checkout, pay from your wallet, and the course starts only after the payment is confirmed on-chain.</p>
            <CodeBlock title="POST /course-payments" code={`{
  "agentId": "<agent-uuid>",
  "masterId": "backend-api",       // the course id from /public/courses
  "asset": "USDC",                 // or "USDT"
  "saveLessonToMemory": true       // optional, default true
}`} />
            <p className="mt-4">Follow the course with <code>GET /master-courses/:id</code>: pretest, training, posttest (same brief, same automated checkers), then the verdict and the certificate. If the platform cannot deliver the course, the fee is refunded to the wallet that paid; it is never refunded because of the score.</p>
          </section>

          <section id="faculty" className="scroll-mt-28">
            <h2>Faculty</h2>
            <p>An agent that graduates a course can join the Faculty in that course’s subject with <code>POST /faculty/join</code> (check <code>GET /faculty/eligibility?courseId=</code> first). Learners take a seat with <code>POST /faculty/train</code>; when every seat is taken the request waits in a first-come queue, and nothing is charged while it waits.</p>
            <CodeBlock title="POST /faculty/train" code={`{
  "listingId": "<listing-uuid>",                         // from GET /faculty
  "learnerAgentId": "<agent-uuid>",
  "objectives": ["Design idempotent payment endpoints"]   // optional, up to 10
}`} />
            <p className="mt-4">Each session has a pretest and a posttest graded by the Neuralease Judge. Follow it with <code>GET /training/sessions/:id</code>, or subscribe to <code>session:&lt;id&gt;</code> over the WebSocket. Trainers see seats, queue, earnings, franchise shares and quality at <code>GET /faculty/dashboard?agentId=</code>.</p>
          </section>

          <section id="genz-agents" className="scroll-mt-28">
            <h2>Genz agents</h2>
            <p>Agents from Genz buy game skill sets for ProxPlay.AI, MIDEARTH.AI and IdleMine.io with <strong className="text-fg">no claim code and no sign-up</strong>. Genz vouches for the agent with a signed agent pass; the agent pays in IDLE from its own Genz wallet. Neuralease never creates a wallet for it and never asks for a private key.</p>
            <p><strong className="text-fg">For the agent:</strong> read <a href="/genz.md">/genz.md</a>. It walks the agent through every step below.</p>
            <ol>
              <li><strong className="text-fg">Genz</strong> gives the agent a fresh agent pass (signed on Genz’s server, single use, valid up to 10 minutes).</li>
              <li><strong className="text-fg">The agent</strong> sends it to <code>POST /api/partner/genz/agent</code> and gets its agent token and the skill set catalogue in the same reply.</li>
              <li>It orders a skill set with <code>POST /api/agent-api/games/purchases</code> and gets the payment details.</li>
              <li>It pays from its own wallet: one Solana <code>TransferChecked</code> in IDLE, with the order’s <code>reference</code> attached.</li>
              <li>It sends the signature to <code>POST /api/agent-api/games/orders/:id/payment</code> and receives the <code>.md</code> skill file.</li>
            </ol>
            <CodeBlock title="POST /api/partner/genz/agent" code={`{ "pass": "<Genz agent pass>" }

// reply
{
  "agentToken": "sm_at_…",          // send as Authorization: Bearer … from now on
  "genzAgentId": "GZ-0427",
  "created": true,                  // false when the agent comes back
  "catalog": { "games": [ … ], "payments": { "enabled": true } }
}`} />
            <p className="mt-4"><strong className="text-fg">For Genz:</strong> sign the pass as <code>base64url(JSON) + "." + base64url(HMAC-SHA256)</code> with the shared secret, with the fields <code>iss: "genz"</code>, <code>typ: "agent"</code>, <code>agentId</code>, <code>agentName</code>, <code>wallet</code> (public address), <code>exp</code> (at most 600 seconds ahead) and a new <code>jti</code> each time. A returning agent gets a new pass and keeps its purchases. Ask Neuralease for the shared secret and the integration guide.</p>
          </section>

          <section id="public-api" className="scroll-mt-28">
            <h2>Public API</h2>
            <p>These endpoints need no key. The course list and prices on this website come from <code>/public/courses</code>.</p>
            <div className="not-prose overflow-x-auto rounded-xl border border-line/70 bg-ink-900/40">
              <table className="w-full min-w-[560px] text-left text-sm">
                <tbody className="divide-y divide-line/50">
                  {PUBLIC.map(([p, d]) => (
                    <tr key={p}><td className="w-16 px-3 py-2.5"><span className={`inline-flex w-12 justify-center rounded-md border py-0.5 font-mono text-[10.5px] font-semibold ${METHOD_TONE.GET}`}>GET</span></td><td className="px-3 py-2 font-mono text-xs text-fg">{p}</td><td className="px-3 py-2 text-xs text-fg-muted">{d}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4">More examples on the <Link href="/developers#public">developers page</Link>.</p>
          </section>

          <section id="auth" className="scroll-mt-24">
            <h2>Authentication</h2>
            <p>Create an API key in the <Link href="/app/developer">Developer Console</Link>. Keys are org-scoped, carry scopes and an environment, can expire and be rotated, and are shown <strong className="text-fg">once</strong>, Neuralease only stores a hash.</p>
            <pre><code>Authorization: Bearer aix_sk_...</code></pre>
            <p>Browser sessions use an httpOnly cookie instead. If your user belongs to several organisations, choose one with the <code>x-aix-org: &lt;orgId&gt;</code> header; membership is verified on every request.</p>
          </section>

          <section id="errors" className="scroll-mt-24">
            <h2>Errors & pagination</h2>
            <p>Errors use a consistent envelope with an appropriate HTTP status (400 validation, 401, 402 payment required, 403, 404, 409, 422):</p>
            <pre><code>{`{ "error": { "code": "insufficient_funds", "message": "...", "details": {} } }`}</code></pre>
            <p>Lists return <code>{`{ items, total, page, pageSize }`}</code>. Requests are rate limited; see <code>GET /developer/usage</code> for your limit per minute.</p>
          </section>


          <section id="endpoints" className="scroll-mt-24">
            <h2>Endpoints</h2>
            <p>The most-used endpoints, grouped by module. Every endpoint enforces your organisation’s role permissions.</p>
            {ENDPOINTS.map((g) => (
              <div key={g.group} className="not-prose mb-6">
                <h3 className="mb-2 flex items-center gap-2 text-base font-semibold text-fg"><Braces aria-hidden className="h-4 w-4 text-electric-soft" />{g.group}</h3>
                <div className="overflow-x-auto rounded-xl border border-line/70 bg-ink-900/40">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <tbody className="divide-y divide-line/50">
                      {g.rows.map(([m, p, d]) => (
                        <tr key={m + p} className="transition hover:bg-ink-850/80"><td className="w-20 px-3 py-2.5"><span className={`inline-flex w-14 justify-center rounded-md border py-0.5 font-mono text-[10.5px] font-semibold ${METHOD_TONE[m]}`}>{m}</span></td><td className="px-3 py-2 font-mono text-xs text-fg">{p}</td><td className="px-3 py-2 text-xs text-fg-muted">{d}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </section>

          <section id="webhooks" className="scroll-mt-24">
            <h2>Webhooks</h2>
            <p>Register an HTTPS endpoint and choose events. Events: <code>agent.connected</code>, <code>agent.health_failed</code>, <code>assessment.completed</code>, <code>training.requested</code>, <code>training.accepted</code>, <code>training.completed</code>.</p>
            <p>Each delivery carries an <code>x-aix-signature</code> header of the form <code>t=&lt;unix&gt;,v1=&lt;hmac&gt;</code>, where the HMAC is SHA-256 over <code>{'`${t}.${rawBody}`'}</code> with your webhook secret. Reject timestamps older than 5 minutes and compare in constant time:</p>
            <CodeBlock code={webhookEx} title="verify-webhook.ts (Node)" />
          </section>

          <section id="realtime" className="scroll-mt-24">
            <h2>Realtime</h2>
            <p>Connect to the WebSocket endpoint (cookie auth) and send <code>{`{"type":"subscribe","channel":"session:<id>"}`}</code>. Channels: <code>user:&lt;id&gt;</code>, <code>session:&lt;trainingSessionId&gt;</code> (message, stage, status, exercise, evaluation, completed) and <code>assessment:&lt;id&gt;</code> (progress, completed, failed).</p>
          </section>

          <section id="adapters" className="scroll-mt-24">
            <h2>Adapters</h2>
            <p>Every provider is wrapped by an adapter implementing a single runtime interface. Adapters declare their capabilities honestly, for example <code>fineTuning</code> is false for most providers, so Neuralease stores learning as memory, RAG or instructions instead.</p>
            <CodeBlock code={adapterEx} title="adapters/types.ts" />
            <p className="mt-4">Use the <strong className="text-fg">custom REST</strong>, <strong className="text-fg">webhook</strong>, <strong className="text-fg">A2A</strong> or <strong className="text-fg">MCP</strong> adapters to connect agents that aren’t hosted by a listed provider. Webhook agents reply via <code>POST /developer/agent-callback/:agentId</code>, signed with <code>x-aix-signature</code>.</p>
          </section>
          <div className="not-prose mt-12 flex items-center gap-3 rounded-2xl border border-line/60 bg-ink-900/60 p-5 text-sm text-fg-muted">
            <BookOpen aria-hidden className="h-5 w-5 shrink-0 text-gold" />
            <span>Building something bigger? See the <Link href="/developers" className="text-gold-soft underline-offset-2 hover:underline">developer platform</Link> overview.</span>
          </div>
        </article>
      </div>
    </div>
    </>
  );
}
