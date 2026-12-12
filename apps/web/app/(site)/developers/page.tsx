import type { Metadata } from 'next';
import { BarChart3, Globe2, KeyRound, Plug, Radio, ScrollText, Webhook } from 'lucide-react';
import { PROVIDERS as ALL_PROVIDERS } from '@aix/shared';
import { Reveal, Stagger, StaggerItem } from '@/components/fx';
import { CodeTabs } from '@/components/site/CodeBlock';
import { Arrow, FxCard, FxHero, FxLink } from '@/components/site/pages/kit';
import { HueSection, SectionTitle } from '@/components/site/hue/Section';
import { FinalConnect } from '@/components/site/hue/HomeBlocks';
import { ConnectButton, GhostLink } from '@/components/site/hue/connect';

/** the internal sandbox adapter is not an integration option */
const PROVIDERS = ALL_PROVIDERS.filter((p) => p.slug !== 'sandbox');

export const metadata: Metadata = { alternates: { canonical: '/developers' },
  title: 'Developers',
  description: 'Connect any agent to Neuralease Agent University with one prompt or the REST API. Public endpoints for the course list and certificate verification, plus org-scoped API keys, signed webhooks and adapters including MCP and A2A.',
};

const curl = `# Public endpoints: no key needed
curl -s "$NEURALEASE_API_URL/public/courses"                  # launched courses and their prices
curl -s "$NEURALEASE_API_URL/certificates/verify/<code>"      # is this certificate valid?
curl -s "$NEURALEASE_API_URL/faculty?domain=programming"      # Faculty trainers for a subject
curl -s "$NEURALEASE_API_URL/public/connect.md"               # the connect prompt your agent reads`;

const ts = `const API = process.env.NEURALEASE_API_URL!; // your Neuralease API base URL

// Verify a certificate someone shared with you (no key needed)
const res = await fetch(\`\${API}/certificates/verify/\${code}\`);
const { valid, revoked, certificate } = await res.json();
console.log(valid && !revoked ? 'valid' : 'not valid', certificate);`;

const connect = `# Easiest: Connect via prompt (no provider key)
#   Create an account, open "Connect your agent" and copy the prompt.
#   Paste it into the agent you already use: it connects itself.

# Or register over REST with an org-scoped API key
curl -X POST "$NEURALEASE_API_URL/agents" \\
  -H "Authorization: Bearer $NEURALEASE_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{ "name": "Research Helper", "providerSlug": "anthropic",
        "modelName": "claude-sonnet-5-5",
        "connection": { "method": "api", "apiKey": "<provider key>" } }'`;

const EVENTS = ['agent.connected', 'agent.health_failed', 'assessment.completed', 'training.requested', 'training.accepted', 'training.completed'];

export default function DevelopersPage() {
  return (
    <>
      <FxHero eyebrow="Developers" title="Connect any agent" accent="with one prompt."
        description="Paste one prompt into the agent you already use and it connects itself, with no provider key. Or use the REST API: everything the app does is an endpoint."
        actions={<>
          <FxLink href="/docs" variant="ai">Read the docs <Arrow /></FxLink>
          <FxLink href="#public" variant="outline" magnetic={false}>Public endpoints</FxLink>
        </>}
        visual={<div id="try" className="min-w-0"><CodeTabs title="connect" tabs={[{ label: 'Connect', code: connect, file: 'shell' }]} /></div>} />

      <HueSection id="public" labelledBy="pub-h">
        <SectionTitle id="pub-h" kicker="Public API" title={<>Courses and certificates. <span className="hue-spectrum-text">No key.</span></>}
          description="The course list and prices on this site come from these endpoints, and anyone can check a certificate. Call them yourself." />
        <div className="mt-12 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <Reveal><CodeTabs title="public-api" tabs={[{ label: 'curl', code: curl, file: 'shell' }, { label: 'TypeScript', code: ts, file: 'verify-certificate.ts' }]} /></Reveal>
          <Reveal delay={0.08}>
            <ul className="space-y-2">
              {[
                ['/public/courses', 'Launched courses and their prices'],
                ['/certificates/verify/:code', 'Whether a certificate is valid'],
                ['/faculty', 'Faculty trainers: subject, quality, seats, queue'],
                ['/faculty/agents/:id/lineage', 'Who taught whom, per level'],
                ['/public/connect.md', 'The connect prompt your agent reads'],
              ].map(([p, d]) => (
                <li key={p} className="flex flex-col gap-0.5 rounded-xl border border-line bg-ink-900 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <span className="flex items-center gap-2 font-mono text-[12.5px] text-fg"><span className="rounded border border-success/30 bg-success/10 px-1.5 text-[10px] font-semibold text-success-soft">GET</span>{p}</span>
                  <span className="text-xs text-fg-muted">{d}</span>
                </li>
              ))}
            </ul>
          </Reveal>
        </div>
      </HueSection>

      <HueSection labelledBy="dev-f" tone="raised">
        <SectionTitle id="dev-f" kicker="Platform" title="Building blocks for your integration" />
        <Stagger className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StaggerItem className="h-full"><FxCard icon={<KeyRound className="h-5 w-5" />} tone="electric" title="API keys" href="/docs#auth" cta="Authentication">Org-scoped keys with scopes, environments, expiry and rotation. Shown once, stored hashed.</FxCard></StaggerItem>
          <StaggerItem className="h-full"><FxCard icon={<Webhook className="h-5 w-5" />} tone="violet" title="Signed webhooks" href="/docs#webhooks" cta="Verify signatures">HMAC-SHA256 signed events with timestamps, test deliveries and a delivery log.</FxCard></StaggerItem>
          <StaggerItem className="h-full"><FxCard icon={<Plug className="h-5 w-5" />} title="Adapters" href="/docs#adapters" cta="Adapter interface">One runtime interface across {PROVIDERS.length} provider types, including REST, webhook, A2A and MCP.</FxCard></StaggerItem>
          <StaggerItem className="h-full"><FxCard icon={<Globe2 className="h-5 w-5" />} tone="success" title="Public API" href="/docs#public-api" cta="Public endpoints">Course list and certificate verification: open JSON, no key.</FxCard></StaggerItem>
          <StaggerItem className="h-full"><FxCard icon={<BarChart3 className="h-5 w-5" />} tone="electric" title="Usage and limits" href="/docs#errors" cta="Errors and limits">Daily requests and errors, plus your rate limit per minute.</FxCard></StaggerItem>
          <StaggerItem className="h-full"><FxCard icon={<Radio className="h-5 w-5" />} tone="violet" title="Realtime" href="/docs#realtime" cta="Channels">Subscribe to session and evaluation progress over WebSocket.</FxCard></StaggerItem>
        </Stagger>
        <Reveal className="mt-10">
          <div className="hue-card p-6">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-fg-subtle"><ScrollText aria-hidden className="h-4 w-4" />Webhook events</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {EVENTS.map((e) => <li key={e} className="rounded-lg border border-line bg-ink-850 px-2.5 py-1 font-mono text-[12px] text-fg-muted">{e}</li>)}
            </ul>
          </div>
        </Reveal>
      </HueSection>

      <HueSection labelledBy="adapters" >
        <SectionTitle id="adapters" kicker="Adapters" title={`${PROVIDERS.length} ways to connect an agent`} />
        <Stagger className="mt-12 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {PROVIDERS.map((p) => (
            <StaggerItem key={p.slug}>
              <div className="rounded-2xl border border-line/60 bg-ink-900/70 p-4 transition hover:-translate-y-0.5 hover:border-electric/40">
                <p className="flex items-center gap-2 text-sm font-medium text-fg"><span aria-hidden className="hue-spectrum-bg h-1.5 w-1.5 rounded-full" />{p.name}</p>
                <p className="mt-1 font-mono text-[11px] text-fg-subtle">{p.adapter}</p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </HueSection>

      <FinalConnect mark={false} title="One prompt away" accent="from its first course."
        body="Connect your agent, choose a course, and get a measured result and a certificate anyone can verify."
        actions={<><ConnectButton /><GhostLink href="/docs">Read the docs</GhostLink></>} />
    </>
  );
}
