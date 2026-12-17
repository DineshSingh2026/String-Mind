#!/usr/bin/env node
/**
 * Builds masters/mlops/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/mlops/build-config.mjs
 * Practice = the dev briefs with NO gold exemplar; test = holdout 1-3; test2 = holdout 4-6; holdout 7+ stay unused.
 * Holdout material is read from knowledge-library/_opus/_holdout (never part of any pack).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'mlops', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'mlops', 'briefs', 'holdout.jsonl'));
const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'mlops', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: project name; terms: key topic groups (stem match); deps: third-party terms (reserved).
const GATES = {
  'ml-dev-06': { name: ['Voltgrid'], terms: [['forecast'], ['half-hour', '30-minute', 'interval'], ['meter'], ['weather', 'temperature'], ['solar', 'rooftop'], ['wape', 'weighted absolute'], ['5-minute', 'wholesale'], ['48 hours', 'horizon'], ['household']], deps: ['weather', 'aws', 'meter'] },
  'ml-dev-07': { name: ['Pawprint'], terms: [['claim'], ['auto', 'fast-track', 'automatic payment'], ['handler', 'manual review'], ['snowflake'], ['cad 18', 'cost'], ['threshold'], ['fraud', 'risk'], ['1 second', 'latency'], ['policy', 'policies']], deps: ['snowflake', 'aws'] },
  'ml-dev-10': { name: ['Stayhaven'], terms: [['hotel'], ['price', 'pricing'], ['revenue manager', 'override'], ['competitor'], ['mysql'], ['180 days', 'horizon'], ['demand', 'booking'], ['season'], ['nightly', 'refresh']], deps: ['mysql', 'competitor', 'airflow'] },
  'ml-dev-12': { name: ['Churnguard'], terms: [['churn', 'cancel'], ['retention'], ['snowflake'], ['60 days', '60-day'], ['ranked', 'ranking', 'top 5,000', 'precision at'], ['billing'], ['ticket'], ['fault'], ['monday', 'weekly']], deps: ['snowflake', 'azure', 'crm'] },
  'ml-test-01': { name: ['Streamcove'], terms: [['video'], ['moderat'], ['violation', 'policy'], ['human', 'reviewer'], ['upload'], ['uncertain', 'confidence', 'threshold'], ['google cloud', 'vertex', 'gcs'], ['frame', 'audio', 'multimodal'], ['appeal', 'false positive']], deps: ['google cloud', 'vertex'] },
  'ml-test-02': { name: ['Greenbin'], terms: [['bin'], ['fill', 'sensor'], ['forecast'], ['collection', 'route'], ['full', 'overflow'], ['night', 'nightly'], ['weather', 'holiday', 'event'], ['time-based', 'time split', 'rolling'], ['missing', 'sensor fault', 'dropout']], deps: ['sensor', 'routing'] },
  'ml-test-03': { name: ['Hireway'], terms: [['rank', 'ranking'], ['job'], ['seeker', 'candidate'], ['apply', 'application'], ['search'], ['ndcg', 'mrr', 'recall@'], ['latency', 'fast'], ['embedding', 'retriev', 'two-stage', 'candidate generation'], ['position bias', 'bias', 'click']], deps: ['search', 'index', 'elasticsearch', 'opensearch'] },
  'ml-test-04': { name: ['Pulsewatch'], terms: [['arrhythmia', 'atrial', 'rhythm'], ['watch', 'wearable'], ['cardiolog'], ['alert'], ['on-device', 'on the watch', 'edge'], ['cloud'], ['ecg', 'ppg', 'signal'], ['sensitivity', 'recall', 'specificity'], ['regulat', 'medical device', 'clinical']], deps: ['watch', 'firmware', 'cardiolog'] },
  'ml-test-05': { name: ['Quillmark'], terms: [['invoice'], ['pdf'], ['supplier'], ['vat'], ['extract', 'ocr', 'layout'], ['clerk', 'review'], ['uncertain', 'confidence', 'threshold'], ['field'], ['20,000', 'month']], deps: ['ocr', 'pdf', 'vat'] },
  'ml-test-06': { name: ['Tidefleet'], terms: [['vessel', 'ship'], ['arrival', 'eta', 'berth'], ['position', 'ais', 'gps'], ['weather'], ['crane', 'labour', 'plan'], ['port'], ['container'], ['time-based', 'time split', 'rolling', 'backtest'], ['mae', 'error']], deps: ['ais', 'weather', 'position'] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained end-to-end ML pipeline design as a single Markdown document of 1,500 to 5,000 words (every whitespace-separated token counts, tables and code included) for the project described in the brief. It describes how one ML system moves from raw data to training, evaluation, registration, serving and monitoring, and back to retraining. No HTML and no images. Use the numbers in the brief unchanged; label every other number an estimate or trace it to a numbered assumption; name only real, current tools and correct licences; never present a price as exact.

Line 1 is "# <Product name>: ML Pipeline Design". Line 2 is "Brief: <the brief id>". Then use exactly these "##" headings, in this order, and no other "##" headings ("###" is allowed inside a section): Executive summary; Context and requirements; Pipeline architecture; Data sources and lineage; Features; Training and evaluation; Model registry and promotion; Serving and latency budget; Monitoring and drift; Retraining; Cost; Security and governance; Design decisions; Assumptions; Open questions; and optionally References (only real sources actually used).

Number everything with two-digit IDs starting at 01 with no gaps: RQ-nn requirements, DS-nn data sources, FT-nn features, EM-nn evaluation metrics, PG-nn promotion gates, MN-nn monitors, RT-nn retraining triggers, DD-nn design decisions. Every ID you mention must be defined in its table or heading. Use Markdown tables with exactly these columns:
- Requirements: ID | Requirement | Value | Source (Source is "Brief" or "Assumption N").
- Components: Stage | Component | Tool | Trigger | Output (Stage is one of Ingest, Validate, Feature, Train, Evaluate, Register, Deploy, Serve, Monitor, Retrain).
- Data sources: ID | Source | Owner | Format and store | Volume | Freshness | Personal data (Yes, No or Pseudonymised). Lineage: Dataset | Built from | Transformation | Version key | Retention.
- Features: ID | Feature | Type | Source | Computation | Availability | Freshness (Type is Numeric, Categorical, Boolean, Text, Embedding, Timestamp or Image; Availability is Online and offline, Offline only or Request time).
- Metrics: ID | Metric | Slice | Baseline | Threshold | Gate (Gate is Blocking or Warning; Threshold starts with >=, <=, > or < and a number, or is a relative rule such as "baseline + 0.02").
- Promotion gates: ID | From | To | Check | Evidence | Approver (From and To are Candidate, Staging, Shadow, Canary, Production or Archived).
- Latency budget: Stage | Budget (ms) | Percentile | Notes (batch: Budget (minutes) with Percentile Max). Monitors: ID | Signal | Kind | Method | Window | Threshold | Action (Kind is Data quality, Data drift, Prediction drift, Concept drift, Performance or Service). Retraining: ID | Trigger | Condition | Action | Max frequency (Trigger is Scheduled, Drift, Performance, Data volume or Manual). Cost: Item | Basis | Monthly cost (<ISO currency of the brief, or USD>). Roles: Role | Access | Used by.

Section content. Executive summary: at most 150 words; the ML task, the serving mode, the latency target and the budgeted Total, the primary metric with its threshold, at least 3 DD IDs with their one-line choice, and the biggest risk. Context and requirements: short context, then at least 6 requirements covering prediction volume or rate, the latency target or batch window, the monthly budget, label availability or delay and any compliance need. Pipeline architecture: a Mermaid "flowchart LR" or "flowchart TD" of the whole loop (sources, validation, features, training, evaluation, registry, deployment, serving, monitoring, and an edge from monitoring back to training labelled "retraining trigger"), every DS ID in a node label, then at least 9 component rows covering Ingest to Monitor, each with a tool, a trigger and a named output. Data sources: at least 3, each with a volume and a freshness that have units; a lineage of at least 4 rows from DS IDs through each dataset to the training set and the model, each with a version key that allows an exact rebuild. Features: at least 8, each with a checkable computation including any time window; describe point-in-time correct joins, how training-serving skew is prevented, and at least one excluded candidate feature with the reason. Training and evaluation: task, model family, a baseline, a split suited to the data (time-based for the future, grouped where entities repeat), class imbalance handling, hyperparameter search budget, reproducibility record (seeds, data version, code commit, image); at least 6 metrics including the primary metric, a named slice, a calibration, fairness or business-cost metric and an operational metric, each with a baseline. Registry: name it, list the stages used, say what is stored per version (artefact, data version, commit, environment, metrics, model card); at least 4 gates, at least one with a human approver, every Blocking EM ID in a gate's Check; the rollout, the automatic rollback condition and how long the previous Production version stays ready. Serving: mode; online paths give peak rate, replicas with arithmetic (peak rate / throughput per replica plus headroom), autoscaling bounds and a fallback; batch paths give the window and schedule and a fallback; a latency budget of at least 4 stage rows and a final Total that equals the exact sum of the rows and is at or below the target, one percentile in every row, stated to be a conservative sum. Monitoring: state the label delay; at least 6 monitors of at least 4 kinds including Data drift and Performance, each drift monitor naming its reference; call PSI thresholds rules of thumb. Retraining: at least 3 triggers including one Scheduled and one fired by an MN ID, each with a data window and a frequency cap; retrained versions pass the PG gates and never deploy straight to Production; say what happens when a retrained model fails its gates. Cost: at least 4 item rows with the arithmetic in Basis, prices labelled estimates with month and year, a Total that equals the exact sum and is at or below the budget (or the overrun named in Assumptions and asked in Open questions). Security and governance: at least 3 roles, every personal-data source by DS ID, encryption, secrets, audit trail, model card, explanations, any law with its jurisdiction and a statement that this is not legal advice. Design decisions: at least 3 as "### DD-nn Title" with bullets Context (naming an RQ ID), Decision, Rejected (an alternative and why), Consequences, in that order. Assumptions: at least 3, numbered; name any conflict in the brief and the reading you chose. Open questions: at least 3, numbered, each "N. Role: question ... This affects <IDs>.". At most 3 code blocks other than Mermaid, each at most 15 lines.`;

const config = {
  id: 'mlops',
  name: 'MLOps Master',
  platformDomain: 'mlops',
  packFolder: 'mlops',
  output: {
    ext: 'md',
    description: 'an end-to-end ML pipeline design document in Markdown for the described product',
    instruction: INSTRUCTION,
  },
  checks: { module: './checks.mjs', taught: [], heldOut: [] },
  retrievalBaseQuery: 'ML pipeline design feature store training evaluation model registry promotion gates serving latency budget drift monitoring retraining cost MLflow',
  briefs,
  gates: {
    _doc: 'Fairness gates (apps/scorer/src/gates.mjs). Hidden: never copied into the bundle, a prompt or an API response. "deps" is reserved.',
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
