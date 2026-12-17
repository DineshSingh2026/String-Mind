#!/usr/bin/env node
/**
 * Builds masters/agent-orchestration/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/agent-orchestration/build-config.mjs
 *
 * Briefs: the dev briefs that have NO gold exemplar become the practice set; 6 of the 9 hidden holdout briefs become the
 * test (3) and test2 (3) sets. Holdout material is read from knowledge-library/_opus/_holdout (never part of any pack).
 * Brief inputs (an embedded notes or runbook block) are appended to the brief text, as the master contract requires.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'agent-orchestration', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'agent-orchestration', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'agent-orchestration', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs && b.inputs.trim() ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: systems named in the brief.
const GATES = {
  'ao-dev-09': { name: ['Harrow'], terms: [['trial master file', 'tmf'], ['checklist', '38'], ['signature'], ['quality'], ['finding'], ['page', 'citation', 'cite'], ['clinical', 'safety'], ['repository', 'document'], ['reviewer']], deps: ['repository', 'quality system'] },
  'ao-dev-10': { name: ['Saffron'], terms: [['alert'], ['chat archive', 'chat'], ['market data'], ['spoofing', 'layering'], ['insider'], ['analyst'], ['head of compliance', 'compliance'], ['regulator'], ['rationale', 'audit']], deps: ['chat archive', 'market data', 'surveillance system'] },
  'ao-dev-11': { name: ['Pinecrest'], terms: [['transcript'], ['minutes'], ['secretary'], ['action'], ['reminder'], ['owner'], ['due date', 'due'], ['google'], ['automation tool'], ['template', 'resident']], deps: ['google', 'automation tool'] },
  'ao-dev-12': { name: ['Atlas'], terms: [['alert'], ['runbook', 'rb-'], ['kubectl', 'kubernetes'], ['prometheus'], ['loki'], ['on-call', 'night'], ['rollback', 'roll back', 'scale', 'restart'], ['replica'], ['certificate'], ['approval', 'human']], deps: ['kubectl', 'prometheus', 'loki', 'issue tracker', 'on-call'] },
  'ao-test-01': { name: ['Wayfarer'], terms: [['itinerary'], ['hotel'], ['rail'], ['partner'], ['form', 'request'], ['book'], ['pay'], ['budget', 'spend'], ['check', 'approv']], deps: ['rail', 'partner', 'hotel'] },
  'ao-test-02': { name: ['Kelvin'], terms: [['admission'], ['prospectus'], ['polic'], ['entry requirement', 'deadline', 'fee'], ['batch'], ['staff'], ['individual application', 'application'], ['email', 'enquir'], ['15 minutes', '15 min']], deps: ['prospectus', 'policy'] },
  'ao-test-03': { name: ['Signal Path'], terms: [['show notes'], ['chapter'], ['timestamp'], ['clip'], ['newsletter'], ['host'], ['transcript'], ['recording tool'], ['podcast']], deps: ['recording tool', 'podcast host', 'transcript'] },
  'ao-test-04': { name: ['Corrin'], terms: [['tender'], ['compliance matrix'], ['library'], ['cv'], ['word limit'], ['bid manager'], ['deadline'], ['question'], ['source']], deps: ['library', 'cv'] },
  'ao-test-05': { name: ['Harbourview'], terms: [['listing'], ['portal'], ['price guide'], ['misleading'], ['photo'], ['tenant'], ['checklist'], ['office manager'], ['publish']], deps: ['portal', 'checklist'] },
  'ao-test-06': { name: ['Tamsin'], terms: [['supplier'], ['tax'], ['bank'], ['insurance'], ['code of conduct'], ['fraud'], ['erp'], ['expir'], ['chase', 'missing']], deps: ['erp', 'bank', 'email'] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained design for a multi-agent workflow, its message protocol and its role definitions, as a single Markdown file for the project described in the brief. It is a design document for a small engineering team and a reviewer: no application code, no images and no HTML. Use only facts from the brief; every value you assume goes into Assumptions. The file must have 1,500 to 5,000 words, and must not contain TBD, TODO, lorem, XXX, ??? or <insert.

Line 1 is "# <Project name>: Multi-Agent Workflow Design". Line 2 is "Brief: <the brief id>". Line 3 is blank. Then use exactly these "##" headings, in this order, and no other "##" headings ("###" is allowed inside a section): Executive summary; Scope and success criteria; Workflow overview; Role cards; Message protocol; Sequence diagram; Handoff rules; Failure and timeout handling; Human approval points; Cost and loop limits; Security and guardrails; Assumptions; Open questions; and, only if you cite real sources, References last (real https URLs only; no other links anywhere).

Executive summary: at most 150 words, no table; name the orchestration pattern, the number of agent roles, the number of human approval points, the run-level cost ceiling and the biggest open risk. Every number must equal the body. Scope and success criteria: one paragraph (at most 120 words) with the job, who triggers it, what is out of scope and why one agent alone is not enough (or which part one agent could do); then a table "ID | Success criterion | Target | Measured by" with ids SC-1, SC-2, ... (at least 4 rows), a number in every target, and each target labelled (brief) or (assumed). Workflow overview: name one pattern from sequential pipeline, orchestrator-workers, router, parallel fan-out/fan-in, evaluator-optimizer, hierarchical (or a stated combination) with a reason tied to the brief, and one rejected pattern with a reason; a Mermaid flowchart that shows every role by its exact name, every human approval point (node text starting HAP-1, HAP-2, ...) and terminal states such as Done, Failed and Escalated; and a numbered list of at least 4 steps. Prefer a deterministic orchestrator (code or an automation tool) over a planning model when the steps are known; agents never call each other.

Role cards: 3 to 8 roles, each headed "### Role: <RoleName>" (one exact spelling, used identically in every table, schema and diagram; the orchestrator is a role card only if it is a model; humans are not role cards), followed by a two-column table "Field | Value" with exactly these rows in this order: Goal, Inputs, Outputs, Tools, Permissions, Model tier, Limits, Must not, Escalates to. Tools lists named tools or none; Permissions says read or write for every tool (or none); Limits must contain max turns, max input and output tokens (or a cost cap) and a timeout in seconds as numbers; Must not names at least one forbidden action. Anything that pays, sends to outsiders, deletes, publishes or changes production belongs to deterministic code holding the credential. Every system the brief names appears in some role's Tools row or is stated as out of scope or held only by the deterministic orchestrator.

Message protocol: a \`\`\`json block holding a JSON Schema with "$schema": "https://json-schema.org/draft/2020-12/schema", required message_id, run_id, parent_id, sender, recipient, type, created_at, attempt and payload; sender and recipient are enums that list every role (plus human and system endpoints); type is an enum equal to the set of types in a table "Type | Sent by | Sent to | Payload must contain" (at least 4 types); a second \`\`\`json block with one example message that is valid against the schema field by field; and a sentence stating at-least-once or at-most-once delivery and how duplicates are detected (for example by message_id). Sequence diagram: a Mermaid sequenceDiagram with a participant or actor for every role and every human approver, the happy path, at least one alt, opt or break block for a failure or rejection, and every HAP id. Handoff rules: a table "ID | From | To | Trigger | Contract | Acceptance check" with ids H-1, H-2, ... (at least 3), each acceptance check a deterministic test (schema valid, field present, count or total equal, substring found), never a judgement word. Failure and timeout handling: a table "ID | Failure | Detection | Timeout | Retry policy | Fallback | End state" with ids F-1, F-2, ... (at least 5) covering model or tool timeout, malformed output, tool or API error, loop or budget exhaustion and approval not given in time; every timeout a number with a unit, every retry policy a maximum attempt count (backoff with its numbers), and one sentence that retries reuse the same message_id or an idempotency key so side effects are not repeated. Human approval points: a table "ID | Step | Approver role | Shown to approver | Options | Timeout | Default if no answer" with ids HAP-1, ... (at least 1); every irreversible or external side effect named in the brief (payment, sending, deleting, publishing, merging, changing production) is behind an approval point or explicitly justified as automatic with a stated limit; the default is never to approve (use hold, do not send, or escalate to a named role).

Cost and loop limits: state model prices per million tokens for each tier labelled (assumed, <date>) unless the brief gives them; a table "Role | Max turns | Max input tokens | Max output tokens | Max cost per run" with a row for every role; show the arithmetic for each role's worst case, the total worst case per run (which must not exceed the run-level ceiling you state, with a wall-clock ceiling), and a typical run; where the brief gives a volume and a monthly budget, compute monthly typical and worst-case cost and compare each with the budget correctly (add a monthly spend guard if the worst case is over); and a loop rule giving the maximum iterations of every revise or retry loop and what happens when it is reached. Recompute every product and sum. Security and guardrails: a table "ID | Threat | Control | Reference" with ids G-1, ... (at least 5), each Reference an existing OWASP Top 10 for LLM Applications 2025 id (LLM01:2025 to LLM10:2025) or OWASP Top 10 for Agentic Applications id (ASI01 to ASI10); include untrusted content treated as data, least-privilege tools and output validation before any side effect. Assumptions: at least 3 items A1., A2., ..., including every (assumed) value. Open questions: at least 3 items Q1., Q2., ..., each with (owner: <role>) and the section or id it affects; name every conflict or gap in the brief and the resolution you chose. Never invent statistics, prices or vendor claims: anything not in the brief is labelled assumed.`;

const config = {
  id: 'agent-orchestration',
  name: 'Agent Orchestration Master',
  platformDomain: 'agent-orchestration',
  packFolder: 'agent-orchestration',
  output: {
    ext: 'md',
    description: 'a multi-agent workflow design (roles, message protocol, approvals, failure handling, cost limits) in Markdown for the described project',
    instruction: INSTRUCTION,
  },
  checks: { module: './checks.mjs', taught: [], heldOut: [] },
  retrievalBaseQuery: 'multi-agent workflow orchestrator pattern role cards message protocol JSON schema handoff failure timeout human approval cost limits OWASP LLM guardrails',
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
