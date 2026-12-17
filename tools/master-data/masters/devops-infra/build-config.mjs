#!/usr/bin/env node
/**
 * Builds masters/devops-infra/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/devops-infra/build-config.mjs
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
const dev = jl(path.join(LIB, 'devops-infra', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'devops-infra', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'devops-infra', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: third parties named in the brief.
const GATES = {
  'do-dev-06': { name: ['Fieldkit'], terms: [['lambda'], ['api gateway'], ['dynamodb'], ['s3', 'photo'], ['console', 'by hand', 'manual'], ['staging'], ['python'], ['github'], ['budget', '300']], deps: ['lambda', 'api gateway', 'dynamodb', 'github', 'weather', 'firebase'] },
  'do-dev-08': { name: ['Datavault'], terms: [['air-gap', 'air gap', 'offline'], ['on-prem', 'own data cent'], ['bank', 'government'], ['signed', 'signing', 'signature'], ['opensearch', 'elasticsearch'], ['postgres'], ['container', 'image'], ['monthly', 'release'], ['sbom', 'provenance']], deps: ['opensearch', 'postgres', 'registry', 'cosign', 'sigstore'] },
  'do-dev-10': { name: ['Tutorly'], terms: [['cloud run'], ['cloud sql'], ['django'], ['celery'], ['exam season', 'may and june', 'peak'], ['preview'], ['laptop', 'gcloud'], ['github actions'], ['canary', 'traffic']], deps: ['cloud run', 'cloud sql', 'github actions', 'celery', 'django'] },
  'do-dev-12': { name: ['Pixelforge'], terms: [['digitalocean', 'droplet'], ['redis'], ['node'], ['launch'], ['roll back', 'rollback'], ['leaderboard'], ['reproducible', 'infrastructure as code', 'opentofu', 'terraform'], ['github'], ['budget', '500']], deps: ['digitalocean', 'redis', 'github', 'droplet'] },
  'do-test-01': { name: ['Cartwheel'], terms: [['ecs'], ['aurora'], ['canary'], ['dinner', 'peak'], ['25 services', 'services'], ['platform'], ['manual'], ['recover', 'rollback'], ['budget', '45,000']], deps: ['ecs', 'aurora', 'aws'] },
  'do-test-02': { name: ['Seabird'], terms: [['app service'], ['php'], ['ftp'], ['mysql'], ['storage account', 'image'], ['site', 'admin'], ['p1v3', 'plan'], ['slot', 'staging'], ['budget', '400']], deps: ['app service', 'mysql', 'storage', 'azure', 'dns'] },
  'do-test-03': { name: ['Hollow Oak'], terms: [['kubernetes'], ['government cloud', 'sovereign', 'gov'], ['security officer'], ['approval'], ['catalogue', 'library'], ['consortium'], ['4 developers', 'four developers', 'team'], ['3 months', 'three months'], ['audit']], deps: ['kubernetes', 'government cloud', 'security officer'] },
  'do-test-04': { name: ['Quarry'], terms: [['dbt'], ['bigquery'], ['cloud run'], ['python'], ['data model', 'models'], ['environment'], ['ci'], ['budget', '3,000'], ['6 weeks', 'six weeks']], deps: ['dbt', 'bigquery', 'cloud run', 'gcp', 'google'] },
  'do-test-05': { name: ['Larkspur'], terms: [['school hour', 'school morning'], ['time zone', 'timezone'], ['rolled back', 'rollback', 'roll back'], ['lead time', '12 days'], ['4 h', 'outage'], ['release', 'deploy'], ['saas'], ['window', 'freeze'], ['3 months', 'three months']], deps: ['time zone', 'timezone'] },
  'do-test-06': { name: ['Tessellate'], terms: [['aws'], ['gcp', 'google cloud'], ['websocket'], ['object storage', 'bucket', 's3'], ['multi-cloud', 'both clouds'], ['redundan', 'failover'], ['platform'], ['40 developers', 'developers'], ['6 months', 'six months']], deps: ['aws', 'gcp', 'google cloud', 'websocket'] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained infrastructure-as-code plan, CI/CD pipeline design and deployment strategy as a single Markdown document for the project described in the brief. It is a plan, not a repository: 1,500 to 5,000 words (every whitespace-separated token counts, tables included), no HTML, no images. Use only facts from the brief; every other fact or number you rely on goes into Assumptions and is labelled as an assumption or estimate. Never write a real or realistic-looking secret anywhere.

Line 1 is "# <Product name>: Infrastructure and Delivery Plan". Line 2 is "Brief: <the brief id>". Then use exactly these "##" headings, in this order, and no other "##" headings ("###" is allowed inside a section): Executive summary; Context and targets; Environment matrix; Infrastructure as Code; CI/CD pipeline; Secrets handling; Deployment strategy; DORA metrics; Supply-chain and compliance controls; Cost; Decisions; Assumptions; Open questions; and, only if you cite sources you really used, References.

Number everything with these two-digit prefixes, starting at 01 with no gaps: T-nn targets, EN-nn environments, M-nn IaC modules, S-nn pipeline stages, SE-nn secrets, R-nn rollout plans, RB-nn rollback triggers, SC-nn supply-chain or compliance controls, DC-nn decisions. Every ID you mention anywhere must be defined in its table or heading. Use Markdown tables with exactly these columns:
- Targets: ID | Target | Value | Source. Environments: ID | Environment | Purpose | Account or project | Region | Scale | Data | Access | Deploys from.
- Modules: ID | Module | Resources | Inputs | Outputs | Used by. Stages: ID | Stage | Trigger | Steps | Gate | Max duration (min) | On failure.
- Secrets: ID | Secret | Store | Consumed by | Rotation | Access. Rollout plans: ID | Service | Strategy | Steps | Rollback trigger | Rollback time (min). Rollback triggers: ID | Signal | Threshold | Window | Action.
- DORA: Metric | Baseline | Target | Measured by. Controls: ID | Control | Stage | Tool | Standard. Cost: Item | Environment | Monthly cost | Basis.

Section content. Executive summary: at most 150 words; names the product, platform and cloud, the rollout strategy, the deployment-frequency and change-lead-time targets written exactly as in the DORA table, at least 3 DC IDs and the biggest risk or open question. Context and targets: short context, then at least 5 targets including availability, recovery (RTO and RPO), a monthly cost budget and any named compliance regime; Value is a number with a unit or a checkable statement; Source is "Brief" or "Assumption N" (N must exist). Environment matrix: at least 3 environments, production in its own account or project, synthetic or masked data outside production (never production personal data), access (who and how) and what each deploys from (a branch, tag or promotion source). Infrastructure as Code: name the tool and why (Terraform has been under the Business Source License since 2023; OpenTofu is the MPL-2.0 fork), remote state with locking, one state per environment and component, how plans are reviewed, drift detection; at most 4 non-Mermaid code blocks of at most 15 lines; at least 6 modules, "Used by" being EN IDs or All. CI/CD pipeline: a Mermaid "flowchart LR" whose node labels start with S IDs ("S-01 Stage name") and match the stage table; at least 7 stages covering build, test, security scanning, artifact publication, non-production deployment, production deployment and post-deployment verification; Gate is one of Automated, Manual approval, Policy, None, and production has a gate that is not None; Max duration is a whole number of minutes; after the table one line exactly "Critical path: S-01, S-02, ... = N min" where N equals the sum of those stages' durations and does not exceed the change lead-time target in minutes; state the branching model, short-lived OIDC credentials instead of stored cloud keys, and that artifacts are built once and promoted unchanged. Secrets handling: at least 5 secrets with a named store, consumer, rotation (a period or an event; Never only with a reason) and access rule, how secrets reach workloads at runtime, how leaks are detected and revoked, and that no secret is in the repository or in plain-text state. Deployment strategy: one rollout plan per deployable service, Strategy one of Canary, Blue-green, Rolling, Recreate, Feature flag; canary percentages increase and end at 100%; Rollback trigger lists existing RB IDs; at least 4 rollback triggers with numeric thresholds, a duration window and an action (at least one automatic rollback); database migrations by expand and contract; how rollback is tested; what happens to in-flight requests. DORA metrics: exactly five rows in this order: Deployment frequency, Change lead time, Change fail rate, Failed deployment recovery time, Deployment rework rate; baselines copied from the brief or "Not measured", numeric targets, a data source for each. Supply-chain and compliance controls: at least 6 controls with S IDs, a tool and a real standard or n/a, including dependency scanning, image scanning, an SBOM, artifact signing or provenance and secret scanning; cite only real SLSA Build levels (L0 to L3), OWASP CICD-SEC-1 to 10 and real NIST SP numbers; if a law or regulated regime is named, give its jurisdiction and say the document is not legal advice. Cost: at least 5 rows ending with a Total row that equals the sum, one currency matching the brief's budget, quantity and unit-price basis, a statement that these are estimates, the pricing month, and a comparison of the Total with the budget. Decisions: at least 3, each a "### DC-nn Title" heading followed by bullets Context (names a T ID), Decision, Rejected (an alternative and why) and Consequences, in that order. Assumptions: at least 3 numbered; name any conflict in the brief and the reading you chose. Open questions: at least 3 numbered, each "N. Role: question ... This affects <IDs>." Cite only real tools, versions, services and standards; never invent a version or feature.`;

const config = {
  id: 'devops-infra',
  name: 'DevOps & Infrastructure Master',
  platformDomain: 'devops-infra',
  packFolder: 'devops-infra',
  output: {
    ext: 'md',
    description: 'an infrastructure-as-code plan, CI/CD pipeline design and deployment strategy in Markdown for the described project',
    instruction: INSTRUCTION,
  },
  checks: {
    module: './checks.mjs',
    taught: [], heldOut: [],
  },
  retrievalBaseQuery: 'infrastructure as code CI/CD pipeline deployment canary blue-green rollback secrets DORA metrics SLSA OWASP CI/CD supply chain environments cost',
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
