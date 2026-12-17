#!/usr/bin/env node
/**
 * Builds masters/api-security/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/api-security/build-config.mjs
 *
 * Briefs: the 4 dev briefs that have NO gold exemplar become the practice set; 6 of the 9 hidden holdout briefs become the
 * test (3) and test2 (3) sets. Holdout material is read from knowledge-library/_opus/_holdout (never part of any pack).
 * Brief inputs (an embedded spec or permission list) are appended to the brief text, as the master contract requires.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'api-security', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'api-security', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'api-security', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: third parties named in the brief;
// conflict: groups that the Assumptions/Open questions must discuss (brief-specific check); fetchesUrls: the API fetches or calls a URL given by a client.
const GATES = {
  'as-dev-09': { name: ['Ottery'], terms: [['point'], ['transfer'], ['bakery', 'bakeries', 'partner'], ['till', 'redeem', 'redemption'], ['password', 'takeover', 'take over', 'leaked'], ['24-hour', '24 hour', 'hold'], ['marketing', 'frictionless', 'instant'], ['fraud'], ['member', 'coffee', 'drink']], deps: [], conflict: [['hold', '24'], ['marketing', 'instant', 'friction'], ['fraud']], fetchesUrls: false },
  'as-dev-10': { name: ['Mirefield'], terms: [['school'], ['timetable'], ['class list', 'class'], ['pupil', 'child'], ['sen ', 'special category'], ['homework', 'mark'], ['third-party', 'third party', 'app'], ['consent', 'connect', 'approve'], ['payment', 'reading']], deps: ['homework', 'payments', 'reading', 'third-party app', 'third party app', 'apps'], fetchesUrls: false },
  'as-dev-11': { name: ['Tarn'], terms: [['repair'], ['tenant'], ['rent'], ['contractor'], ['key', 'leak'], ['version', 'v1', 'v2'], ['test environment', 'staging', 'non-production'], ['swagger', 'openapi', 'documentation'], ['retire', 'sunset', 'deprecat']], deps: [], fetchesUrls: false },
  'as-dev-12': { name: ['Copse'], terms: [['envelope'], ['pdf', 'document'], ['signer'], ['webhook'], ['sso', 'single sign'], ['link', 'expir'], ['72'], ['enterprise', 'customer'], ['email']], deps: ['webhook', 'sso', 'email', 'customer system'], conflict: [['72'], ['expir'], ['sso', 'enterprise']], fetchesUrls: true },
  'as-test-01': { name: ['Puffin'], terms: [['bike'], ['unlock'], ['trip'], ['payment', 'charge'], ['rider'], ['lock'], ['minute'], ['cardiff'], ['provider']], deps: ['payment'] },
  'as-test-02': { name: ['Meadowlark'], terms: [['ebook'], ['licen'], ['loan', 'lend'], ['librar'], ['member'], ['simultaneous', 'concurrent', 'copies'], ['consortium'], ['supplier'], ['wales', 'welsh']], deps: ['supplier'] },
  'as-test-03': { name: ['Gorse'], terms: [['plot'], ['allotment'], ['waiting list', 'waiting'], ['committee'], ['fee'], ['allocat'], ['society'], ['volunteer'], ['bristol', 'member']], deps: [] },
  'as-test-04': { name: ['Vireo'], terms: [['gp', 'doctor'], ['patient'], ['video'], ['appointment', 'booking'], ['session'], ['prescription'], ['notes'], ['ireland', 'irish'], ['health', 'clinical']], deps: ['video'] },
  'as-test-05': { name: ['Rookery'], terms: [['claim'], ['photo'], ['document'], ['broker'], ['adjuster'], ['upload'], ['insur'], ['portal'], ['status', 'track']], deps: [] },
  'as-test-06': { name: ['Lantern'], terms: [['thermostat'], ['household', 'home'], ['share', 'sharing'], ['family'], ['voice assistant', 'voice'], ['heating'], ['device'], ['link'], ['access']], deps: ['voice assistant', 'voice'] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained secure API specification as a single Markdown file for the API the brief describes. It is a design-time document for a development team and a reviewer: it states controls, rules and limits, never attack instructions or payloads; no code, no images and no HTML. Use only facts from the brief; every other fact you rely on (for example backend capacity) is marked "assumed" and repeated in Assumptions.

Line 1 is "# <Project name>: Secure API Specification". Line 2 is "Brief: <the brief id>". Line 3 is blank. The whole file is 1,500 to 5,000 words, tables included. Never write TBD, TODO, lorem, XXX, ??? or <insert, and never write a real-looking secret; use obviously fictional values such as example-client-01. Then use exactly these "##" headings, in this order, and no other "##" headings: Executive summary; Scope and requirements; Actors and trust boundaries; Token model; Scopes; Endpoint table; Object-level authorisation rules; Input validation and data exposure; Rate limiting and resource limits; OWASP API Security Top 10 (2023) mapping; Logging, monitoring and response; Assumptions; Open questions; and, only if you cite real sources, References as the last heading ("###" is allowed inside a section). Links are allowed only under References.

Use Markdown tables with exactly these columns:
- Requirements: ID | Type | Requirement | Value | Source. Ids REQ-01 upward, no gaps, at least 6 rows. Type is one of Consumer, Data, Volume, Security, Compliance, Constraint, Team. Source is "brief" or "assumed"; copy brief values exactly; every assumed row is repeated in Assumptions. Cover every consumer, data type, volume, compliance rule and constraint in the brief, and add one sentence saying what is out of scope.
- Actors: Actor | Authenticates with | Trust level | Can reach. At least 3 rows. Trust level is untrusted, partly trusted or trusted. Add one sentence naming every trust boundary a request crosses ("internet to gateway", "gateway to service", and any outbound call).
- Token model: Property | Value, with exactly these eleven rows in this order: Grant or flow, Token type, Issuer, Audience, Lifetime, Signing algorithm, Sender constraint, Refresh, Revocation, Required claims, Validation at the API. Lifetimes are numbers with units (access tokens 10 to 15 minutes). Public clients use authorization code with PKCE; state that the implicit and password grants are disabled. The signing algorithm names an allow-list and says none is rejected. Validation names signature, issuer, audience, expiry and scope. Refresh tokens are rotated or sender-constrained, and revocation is described. If some consumers use API keys, mutual TLS or signed webhooks, cover them with the same discipline.
- Scopes: Scope | Grants | Granted to. At least 3 rows, named resource:action (for example refills:read). Separate read from write and give administrative, bulk and export actions their own scopes. Every scope used in the Endpoint table is defined here and every scope defined here is used.
- Endpoint table: ID | Method | Path | Purpose | Auth | Scope | Object rule | Rate tier. Ids E-01 upward, at least 8 rows. Method is an HTTP method in capitals. Auth is one of none, user token, client token, mTLS, API key, signed webhook, or a combination joined with "+". Scope is a defined scope, or public only when Auth is none (and then it is always public). Object rule is an OA-nn id (every endpoint with a path parameter needs one) or n/a. Rate tier is a tier from the rate-limit table.
- Object-level rules: ID | Resource | Rule | Enforced at | Failure response. Ids OA-01 upward, at least 4 rows. Each rule compares a named caller attribute with a named object attribute, is enforced in the service or the data query (not only at the gateway), and gives 404 or 403 with a one-line reason (lists filter rows instead).
- Validation: ID | Applies to | Field or input | Rule | On failure. Ids V-01 upward, at least 8 rows covering identifiers, free text, numeric ranges, dates, pagination parameters, request body size, content type and any URL or file the API accepts.
- Rate limits: Tier | Key | Limit | Window | Burst | On exceed. At least 3 tiers, each with a key, a numeric limit, a window, a numeric burst, and an action such as "429 with Retry-After".
- OWASP mapping: Risk | Applies | Mitigations | Ids | Residual risk. Exactly 10 rows, in order, named API1:2023 Broken Object Level Authorization; API2:2023 Broken Authentication; API3:2023 Broken Object Property Level Authorization; API4:2023 Unrestricted Resource Consumption; API5:2023 Broken Function Level Authorization; API6:2023 Unrestricted Access to Sensitive Business Flows; API7:2023 Server Side Request Forgery; API8:2023 Security Misconfiguration; API9:2023 Improper Inventory Management; API10:2023 Unsafe Consumption of APIs. Applies is yes, partly or no (a no gives a reason that fits the brief). Ids lists E-, OA-, V- ids or tier names that exist in your document.
- Monitoring: Event | Logged fields | Alert threshold | Responder. At least 4 events covering authorisation failures, rate-limit hits, token validation failures and one business-flow anomaly; thresholds are numbers with a time window; say that logs never contain tokens, passwords or full card or health data.

Section content. Executive summary: at most 150 words, no table; the authentication approach, the token type and lifetime, the number of endpoints, the main object-level rule, the top rate limit and the biggest residual risk or open question, each equal to the body. Write it last. Input validation and data exposure: also state that request bodies are validated against a schema that rejects unknown properties and that protected fields (role, price, owner) are set by the server; that responses are built from a per-endpoint field allow-list, naming at least one field that is never returned; and that errors use a consistent problem format (RFC 9457) with no stack traces or internal identifiers. If the API fetches any URL, restrict it by an allow-list, HTTPS only, public addresses only (internal and cloud metadata addresses blocked), redirects limited and re-checked, with size and time limits. Rate limiting: add a capacity check written as arithmetic (callers x limit / 60 = requests per second, compared with stated or assumed backend capacity, with a global cap if the sum is too high); resource limits with numbers and units (maximum page size, body size, request timeout and an expensive-operation limit); and a paragraph starting "Sensitive business flows" that gives each flow in the brief a control beyond a rate limit (caps, holds, binding to an identity, second approval, step-up). OWASP API9 covers versions, sunset dates, non-production environments and documentation exposure; API10 treats third-party APIs and webhooks as untrusted (validate responses, set timeouts, do not follow redirects blindly). Assumptions: at least 3 items numbered A1 upward. Open questions: at least 3 items numbered Q1 upward, each ending in "(owner: <role>; affects <ids or sections>)". Name every conflict in the brief with a recommendation and an owned question. Never invent statistics, never claim legal or regulatory compliance (route such questions to a named owner), and cite only real standards at their real titles and versions.`;

const config = {
  id: 'api-security',
  name: 'API Security Master',
  platformDomain: 'api-security',
  packFolder: 'api-security',
  output: {
    ext: 'md',
    description: 'a secure API specification in Markdown for the described API',
    instruction: INSTRUCTION,
  },
  checks: {
    module: './checks.mjs',
    taught: [], heldOut: [],
  },
  retrievalBaseQuery: 'secure API specification OAuth token scopes object level authorization rate limiting input validation OWASP API Security Top 10 2023',
  briefs,
  gates: {
    _doc: 'Fairness gates (apps/scorer/src/gates.mjs). Hidden: never copied into the bundle, a prompt or an API response. "deps" is read only by the checker.',
    nameRequired: true, spread: true, minFraction: 0.6,
    briefs: GATES,
  },
};

// taught / held-out ids come from the checker itself so the two can never drift apart
const { CHECK_IDS } = await import('./checks.mjs');
config.checks.taught = CHECK_IDS.filter((c) => c.group === 'taught').map((c) => c.id);
config.checks.heldOut = CHECK_IDS.filter((c) => c.group === 'held-out').map((c) => c.id);

fs.writeFileSync(path.join(HERE, 'master.config.json'), JSON.stringify(config, null, 2) + '\n');
console.log(`briefs: ${briefs.map((b) => `${b.id}:${b.set}`).join(' ')}`);
console.log(`checks: ${config.checks.taught.length} taught + ${config.checks.heldOut.length} held-out (${Math.round((100 * config.checks.heldOut.length) / (config.checks.taught.length + config.checks.heldOut.length))}% held-out)`);
console.log(`instruction: ${INSTRUCTION.split(/\s+/).length} words`);
