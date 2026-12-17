#!/usr/bin/env node
/**
 * Builds masters/cloud-architecture/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/cloud-architecture/build-config.mjs
 *
 * Briefs: the dev briefs that have NO gold exemplar become the practice set; 6 of the 9 hidden holdout briefs become the
 * test (3) and test2 (3) sets (ca-test-07..09 stay unused). Holdout material is read from knowledge-library/_opus/_holdout.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'cloud-architecture', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'cloud-architecture', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'cloud-architecture', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs && b.inputs.trim() ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: third parties/constraints named in the brief.
const GATES = {
  'ca-dev-09': { name: ['Copperline'], terms: [['merchant'], ['payout'], ['chargeback'], ['statement', 'pdf'], ['settlement'], ['pci', 'qsa'], ['private', 'isolat'], ['north europe'], ['processor']], deps: ['processor', 'settlement', 'qsa', 'pci'] },
  'ca-dev-10': { name: ['Solace'], terms: [['listener', 'concurrent'], ['stream', 'audio'], ['cdn', 'cloudfront'], ['egress', 'transfer'], ['128'], ['ca-central-1', 'canada'], ['station'], ['cad'], ['volunteer', 'estimate']], deps: ['cloudfront', 'cdn', 'ca-central-1', 'volunteer'] },
  'ca-dev-11': { name: ['Greenway'], terms: [['catalogue', 'catalog'], ['search'], ['hold'], ['renew', 'loan'], ['branch'], ['library management', 'lms'], ['canada central'], ['15 minutes', 'sync'], ['council']], deps: ['library management', 'council', 'canada central', 'lms'] },
  'ca-dev-12': { name: ['Atlas'], terms: [['sequenc'], ['raw data', 'raw'], ['switzerland', 'zurich', 'europe-west6'], ['batch', 'pipeline'], ['vcpu'], ['metadata'], ['storage class', 'archive', 'coldline'], ['hospital'], ['10 year', 'retention']], deps: ['europe-west6', 'zurich', 'switzerland', 'hospital', 'sequencer'] },
  'ca-test-01': { name: ['Pawstep'], terms: [['walk'], ['gps', 'location', 'tracking'], ['15 second'], ['payout', 'payment'], ['dublin', 'cork', 'ireland'], ['python'], ['eu-west-1'], ['walker'], ['record']], deps: ['payment provider', 'payment', 'eu-west-1', 'python'] },
  'ca-test-02': { name: ['Inkwell'], terms: [['newsletter'], ['school'], ['email'], ['image'], ['australia-southeast1', 'australia'], ['new zealand'], ['parent'], ['bounce', 'deliverab', 'sending'], ['residency', 'stay in']], deps: ['email provider', 'email', 'australia-southeast1', 'sendgrid', 'smtp'] },
  'ca-test-03': { name: ['Steeple'], terms: [['hall'], ['booking', 'calendar'], ['invoice'], ['key'], ['diocese', 'parish', 'church'], ['c#', '.net', 'csharp'], ['uk south'], ['contractor'], ['gbp 250', 'budget']], deps: ['contractor', 'uk south', 'c#', '.net'] },
  'ca-test-04': { name: ['Voltgrid'], terms: [['meter'], ['reading'], ['alarm', 'event'], ['13 month', 'queryable'], ['archive', '7 year'], ['daily export', '06:00'], ['us-east-2', 'texas'], ['rpo', '5 minute'], ['utilit']], deps: ['utilit', 'us-east-2', 'meter', 'export'] },
  'ca-test-05': { name: ['Quillon'], terms: [['quote'], ['broker'], ['800 ms', 'latency'], ['rating table', 'rating'], ['germany west central', 'germany'], ['99.95'], ['insurance', 'van'], ['api'], ['weekly']], deps: ['broker', 'germany west central', 'rating table'] },
  'ca-test-06': { name: ['Lumen'], terms: [['video'], ['transcod'], ['resolution'], ['learner'], ['cdn', 'egress', 'delivery'], ['60 countries', 'countries', 'global'], ['2 hours', 'two hours'], ['course'], ['storage']], deps: ['transcod', 'cdn', 'video'] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained cloud architecture design as a single Markdown file for the project described in the brief, on the cloud provider the brief names (AWS, Microsoft Azure or Google Cloud). It is a design document for a client and a reviewer: no HTML, no images, no links except real sources under References, and none of the words TBD, TODO, lorem, XXX, ??? or "<insert". Use only facts from the brief; every other figure you rely on is marked "assumed" and repeated in Assumptions. The file must have 1,500 to 5,000 words in total, tables and diagram code included.

Line 1 is "# <Project name>: Cloud Architecture Design". Line 2 is "Brief: <the brief id>". Line 3 is blank. Then use exactly these "##" headings, in this order, and no other "##" headings ("###" is allowed inside Trade-off decisions): Executive summary; Requirements and constraints; Architecture diagram; Service selection; Trade-off decisions; Reliability and disaster recovery; Cost estimate; Security and operations; Assumptions; Open questions; and, only if you cite real sources, References last.

Section content. Executive summary: at most 150 words, no table; name the provider, the primary region and zone approach, the DR strategy name, the RTO and RPO, the estimated monthly cost with the pricing date, and the biggest risk or open question; every number must equal the body. Requirements and constraints: a table "| ID | Type | Requirement | Value | Source |" with ids REQ-01, REQ-02 and so on (unique, no gaps), at least 6 rows; Type is one of Workload, Availability, Recovery, Security, Compliance, Budget, Team, Constraint; Source is "brief" or "assumed"; copy brief values exactly and cover every volume, availability target, RTO, RPO, budget, team constraint, mandated provider or region and residency rule the brief gives; when the brief gives no RTO or RPO, propose values marked "assumed" and ask about them in Open questions. Architecture diagram: one Mermaid flowchart (flowchart TB or LR) with a subgraph for each region (and nested subgraphs for availability zones where the design is zonal), every chosen service drawn under the same name as in the Service selection table, replication and backup paths to another zone or region drawn with labelled arrows, every subgraph closed with "end" and the lowercase word "end" never used inside a label; then a legend sentence saying what the arrows mean. Service selection: a table "| Component | Chosen service | Why | Rejected options | Reason rejected |" with at least 6 rows; every chosen service is a real, current service of the named provider written with its official name; every row names a rejected option and a reason tied to a requirement id, cost, team skill or reliability. Trade-off decisions: at least 3, each headed "### TD-n: <title>" with the bold labels **Options:**, **Decision:**, **Cost impact:**, **Reliability impact:**, **Revisit when:** in that order; Cost impact gives a monthly amount or a percentage of the total that agrees with the cost table; Revisit when gives a measurable trigger (a number with a unit, or a date). Reliability and disaster recovery: one sentence naming the DR strategy (backup and restore, pilot light, warm standby or multi-site active/active) matched to the RTO and RPO; a sentence on how availability zones are used (or why not); a table "| Component | Failure scenario | RTO | RPO | Mechanism | Tested by |" with at least 4 rows covering zone failure, region failure (or a stated reason it is out of scope), data corruption or deletion, and a deployment error; every RTO and RPO is a number with a unit; compare each row with the requirements and name any gap with a fix or a question; every mechanism must be able to deliver its RPO (asynchronous replication is never zero loss, daily backups give up to 24 hours); Tested by names a drill and a frequency. Cost estimate: a line starting "Pricing basis:" naming provider, region, currency and a YYYY-MM-DD pricing date and calling the figures estimates; state 730 hours per month and show the derivation of the largest item; a table "| Item | Service | Quantity and unit | Unit price | Monthly cost |" with at least 6 item rows and a Total row, where the quantity cell ends with "= <computed number>", every unit price ends with "(verified YYYY-MM-DD)" only if you read it that day, otherwise "(unverified)", each monthly cost is quantity x unit price to 2 decimals and the Total is the sum of the rows; include data transfer and backup storage or say why they are negligible; compare the total with the budget in one sentence with the correct percentage; add at least one sensitivity line (load growth or failover) with a recalculated total. Security and operations: a table "| Area | Control | Service or tool |" with at least 6 rows covering identity and access, network isolation, encryption at rest, encryption in transit, secrets, logging and monitoring, infrastructure as code, and backup protection (immutability, vault lock or a separate account, subscription or project). Assumptions: at least 3 items numbered A1., A2., including every assumed requirement and every load figure behind a cost row. Open questions: at least 3 items numbered Q1., Q2., each with "(owner: <role>)" and the ids or sections it affects; name every conflict in the brief (for example a budget too small for the availability target) with a recommendation or a question. Never invent SLA percentages, statistics, customer claims or compliance claims from a provider certificate; cite or mark provider figures "unverified".`;

const config = {
  id: 'cloud-architecture',
  name: 'Cloud Architecture Master',
  platformDomain: 'cloud-architecture',
  packFolder: 'cloud-architecture',
  output: {
    ext: 'md',
    description: 'a cloud architecture design in Markdown (diagram, service choices, trade-offs, disaster recovery, dated cost estimate) for the described project',
    instruction: INSTRUCTION,
  },
  checks: { module: './checks.mjs', taught: [], heldOut: [] },
  retrievalBaseQuery: 'cloud architecture design availability zones region disaster recovery RTO RPO warm standby pilot light cost estimate service selection trade-off AWS Azure Google Cloud',
  briefs,
  gates: {
    _doc: 'Fairness gates (apps/scorer/src/gates.mjs). Hidden: never copied into the bundle, a prompt or an API response. "deps" is read only by the checker.',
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
