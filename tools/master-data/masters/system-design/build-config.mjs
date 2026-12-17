#!/usr/bin/env node
/**
 * Builds masters/system-design/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/system-design/build-config.mjs
 *
 * Briefs: the dev briefs that have NO gold exemplar become the practice set; 6 of the hidden holdout briefs become the
 * test (3) and test2 (3) sets. Holdout material is read from knowledge-library/_opus/_holdout (never part of any pack).
 * Brief inputs (embedded facts) are appended to the brief text, as the master contract requires.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'system-design', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'system-design', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'system-design', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: external dependencies named in the brief
// (each a group of alternatives); currency: the budget currency; constraints / conflict: groups of alternatives read only by the checker.
const GATES = {
  'sd-dev-06': { name: ['Basketly'], terms: [['flash', 'sunday drop'], ['stock', 'oversell', 'inventory'], ['reserv'], ['paylane'], ['blik'], ['checkout'], ['connection', 'pool'], ['poland', 'eu-central', 'frankfurt'], ['10 minutes', 'expire', 'release']], deps: [['paylane', 'payment provider']], currency: 'EUR', constraints: [['aws'], ['eu-central-1']], conflict: [] },
  'sd-dev-08': { name: ['Murmur'], terms: [['websocket', 'connection'], ['fan-out', 'fanout', 'fan out'], ['presence'], ['order', 'sequence'], ['history', 'search'], ['north america', 'multi-region', 'region'], ['channel'], ['frankfurt'], ['500 ms']], deps: [], currency: 'USD', constraints: [['frankfurt']], conflict: [] },
  'sd-dev-10': { name: ['Tallyboard'], terms: [['leaderboard'], ['rank'], ['redis', 'sorted set'], ['tournament'], ['score'], ['final', 'exact'], ['top 100'], ['azure', 'uk south'], ['burst', 'last 60', 'spike']], deps: [], currency: 'GBP', constraints: [['azure'], ['uk south']], conflict: [] },
  'sd-dev-12': { name: ['Pantrypal'], terms: [['feed'], ['recommend', 'rank'], ['ingredient'], ['dinner', '17:00'], ['300 ms'], ['google cloud', 'gcp'], ['launch', '8 weeks'], ['recipe'], ['precomput', 'cache', 'batch']], deps: [['google cloud', 'gcp', 'cloud run', 'cloud sql', 'region']], currency: 'USD', constraints: [['google cloud', 'gcp']], conflict: [['dinner', 'window']] },
  'sd-test-01': { name: ['Quillpost'], terms: [['newsletter'], ['subscriber'], ['email'], ['paid', 'paywall', 'paying'], ['stripe'], ['publish', 'post'], ['180,000', 'fan-out', 'fanout', 'largest'], ['cdn', 'cache', 'web page'], ['20 minutes']], deps: [['stripe'], ['email delivery', 'email service', 'email provider', 'ses', 'sendgrid', 'mailgun', 'postmark']], currency: 'USD', constraints: [['aws']], conflict: [] },
  'sd-test-02': { name: ['Ferrygate'], terms: [['ticket'], ['vehicle', 'lane'], ['passenger'], ['hold', '15 minutes'], ['agent', 'allocation'], ['kiosk', 'offline'], ['overbook'], ['sailing', 'vessel'], ['port']], deps: [], currency: 'EUR', constraints: [['eu']], conflict: [['overbook']] },
  'sd-test-03': { name: ['Pulsepay'], terms: [['transfer'], ['wallet'], ['fraud'], ['atomic', 'debit', 'credit'], ['balance'], ['telecom', 'partner', 'top-up'], ['uganda', 'kenya', 'in-country'], ['7 years', 'seven years'], ['idempot', 'duplicate']], deps: [['telecom', 'partner', 'top-up']], currency: 'USD', constraints: [['uganda', 'in-country', 'kenya']], conflict: [['region', 'in-country', 'residency']] },
  'sd-test-04': { name: ['Snapform'], terms: [['form', 'survey'], ['response'], ['burst', 'spike'], ['upload', 'file'], ['csv', 'export'], ['eu', 'residency'], ['chart', 'live result'], ['qr'], ['queue', 'buffer']], deps: [], currency: 'USD', constraints: [['eu']], conflict: [] },
  'sd-test-05': { name: ['Harbor Logs'], terms: [['log'], ['kubernetes'], ['search', 'index'], ['retention', '7 years', 'audit'], ['tamper'], ['ingest'], ['backpressure', 'never slow', 'drop', 'buffer'], ['14 days', 'hot'], ['tier', 'compress', 'object storage', 's3']], deps: [], currency: 'USD', constraints: [['aws'], ['kubernetes']], conflict: [] },
  'sd-test-06': { name: ['Clinicq'], terms: [['reminder'], ['sms'], ['email'], ['appointment'], ['time zone', 'timezone', 'daylight'], ['cancel', 'reply'], ['australia'], ['duplicate', 'idempot', 'twice'], ['clinic']], deps: [['sms']], currency: 'AUD', constraints: [['australia']], conflict: [] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained high-level system design document as a single Markdown file for the system described in the brief. It is a design-time document for a development team and a budget owner: no code, no images, no HTML and no placeholders such as TBD or TODO. It must be between 1,500 and 5,000 words. Use only facts from the brief; every other number you rely on goes into Assumptions.

Line 1 is "# <System name>: High-Level System Design". Line 2 is "Brief: <the brief id>". Line 3 is blank. Then use exactly these "##" headings, in this order, and no other "##" headings ("###" is allowed inside a section): Executive summary; Requirements and targets; Capacity estimates; Architecture overview; Data model and storage; Data flow; Trade-off decisions; Scaling strategy; Failure modes; Cost estimate; Assumptions; Open questions; and, only if you cite real sources, References last.

Number everything with two-digit IDs that start at 01, have no gaps and appear in order of first definition: FR-nn functional requirements, NFR-nn non-functional targets, CE-nn capacity estimates, C-nn components, DS-nn data stores, FL-nn data flows, TD-nn trade-off decisions, FM-nn failure modes. Every ID you mention must be defined. Assumptions and Open questions are numbered lists (1., 2., ...); refer to them as "Assumption 3" or "Question 2".

Section content and tables (use exactly these column headers):
- Executive summary: at most 150 words. One sentence on what the system does and for whom; the design peak load (the same value as a CE result), the availability target (the same as the NFR) and the estimated monthly cost (the same as the cost-table total), compared with the budget; the three most important decisions by TD ID; the biggest risk or conflict.
- Requirements and targets: table "ID | Requirement" with at least 5 FR rows; table "ID | Attribute | Target | Source" with at least 5 NFR rows covering availability (a percentage), latency with a percentile (p95 or p99), peak load or throughput, durability or RPO, and the monthly cost budget. Source is "Brief" or "Assumption N".
- Capacity estimates: state the unit conventions first (86,400 s per day, 30-day month, decimal units, Mbps). Table "ID | Quantity | Inputs | Formula | Result" with at least 6 CE rows. The Formula holds only numbers, thousands separators, the operators × ÷ + − and parentheses; the Result starts with a number (optionally after ≈) and a unit and equals the formula within 1%. Inputs name each number and its origin (the brief, an Assumption N or an earlier CE). Required: average and peak rate with the peak factor, storage at the end of the planning horizon (with replication), peak bandwidth, a node or instance count from an assumed per-node throughput, and composite availability of the critical path (series multiply; N replicas give 1 − (1 − a)^N, written as plain arithmetic).
- Architecture overview: a Mermaid flowchart with every component as a node: ids C01, C02 (no hyphens), labels starting with the hyphenated ID such as C01["C-01 API gateway"]; data stores as cylinders DS01[("DS-01 Orders DB")]; every edge labelled; subgraphs for zones or regions. Table "ID | Component | Responsibility | Technology | Scaling unit" with at least 6 rows; every table row is drawn and every drawn node is in the table. One paragraph stating how clients authenticate and that data is encrypted in transit and at rest (or why not).
- Data model and storage: table "ID | Data | Store type and technology | Access pattern | Size | Retention | Consistency" with at least 2 rows; Size cites a CE ID. List the key entities and the partition or shard key of each store.
- Data flow: at least 2 flows as "### FL-nn <name>", one write or ingest path and one read or query path, with numbered steps naming C and DS IDs. A flow with a latency target has a table "Step | Component | Budget (ms)" whose last row is "Total" equal to the sum and no greater than the NFR latency target named in the text; an asynchronous flow states its freshness or delivery target with a number.
- Trade-off decisions: at least 3, each "### TD-nn <title>" with exactly these bullets in order: "- Context:" (naming NFR IDs), "- Decision:", "- Rejected:" (a named alternative and the reason it lost), "- Consequences:". Choose decisions where a competent peer might choose otherwise.
- Scaling strategy: for each component class (stateless services, caches, queues, data stores) the scaling method and its limit; at least 3 triggers, each with a metric, a threshold and an action; a table "Load | What changes | First bottleneck" with rows for the design load, an intermediate step and 10 times the design load (or the brief's stated growth if larger).
- Failure modes: table "ID | Component | Failure | Detection | Impact | Mitigation | Recovery" with at least 6 rows covering loss of a zone or node, failure of the primary data store, overload or a traffic spike, a bad deployment or configuration change, and every external dependency named in the brief. Detection names a metric, health check or alert. State RTO and RPO with values, consistent with the NFRs.
- Cost estimate: use the brief's budget currency. Table "Component | Item | Unit price (estimate) | Quantity | Monthly" where Unit price starts with a number, Monthly equals unit price × quantity within 1%, quantities come from the CE table, and the last row is "Total | | | | <sum>". Do not forget data transfer, logging and monitoring, and a non-production environment. Compare the total with the budget; if it is over, say so in the executive summary and ask for a decision in an open question. State that unit prices are planning estimates, not quotes, with a pricing date, to be checked in the provider's pricing calculator.
- Assumptions: at least 3. Every number not in the brief, every per-node throughput (labelled as a figure to confirm by load test) and every conflict or gap in the brief, with the reading you chose and why. Respect every hard constraint in the brief (cloud, region, team size, deadline, compliance) or list the deviation here.
- Open questions: at least 3; each addressed to a role ("Product owner: ...") and naming the IDs the answer could change.
Cite only real products, services and references at their real names and versions; never invent a product, feature, price list or URL.`;

const config = {
  id: 'system-design',
  name: 'System Design Master',
  platformDomain: 'system-design',
  packFolder: 'system-design',
  output: {
    ext: 'md',
    description: 'a high-level system design document in Markdown with capacity estimates, trade-offs, failure modes and a costed architecture',
    instruction: INSTRUCTION,
  },
  checks: { module: './checks.mjs', taught: [], heldOut: [] },
  retrievalBaseQuery: 'system design capacity estimation peak load latency budget availability trade-off decision scaling failure modes cost estimate architecture diagram',
  briefs,
  gates: {
    _doc: 'Fairness gates (apps/scorer/src/gates.mjs). Hidden: never copied into the bundle, a prompt or an API response. deps, currency, constraints and conflict are read only by the checker.',
    nameRequired: true, spread: true, minFraction: 0.6,
    briefs: GATES,
  },
};

const { CHECK_IDS } = await import('./checks.mjs');
config.checks.taught = CHECK_IDS.filter((c) => c.group === 'taught').map((c) => c.id);
config.checks.heldOut = CHECK_IDS.filter((c) => c.group === 'held-out').map((c) => c.id);

fs.writeFileSync(path.join(HERE, 'master.config.json'), JSON.stringify(config, null, 2) + '\n');
console.log(`briefs: ${briefs.map((b) => `${b.id}:${b.set}`).join(' ')}`);
console.log(`checks: ${config.checks.taught.length} taught + ${config.checks.heldOut.length} held-out (${Math.round((100 * config.checks.heldOut.length) / (config.checks.taught.length + config.checks.heldOut.length))}% held-out)`);
console.log(`instruction: ${INSTRUCTION.split(/\s+/).length} words`);
