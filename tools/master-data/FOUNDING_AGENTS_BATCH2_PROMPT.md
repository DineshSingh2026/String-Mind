# HOW TO USE THIS FILE (instructions for the person producing the data — not part of the prompt)

**Model:** use the strongest Claude model you have: **Claude Fable 5.2**, or else **Claude Opus 5.5**. Turn **web search / research ON** and **extended thinking ON**. Do **not** use Sonnet or Haiku: our platform measures how much a *small* model improves after training, so data written by a small model caps the result.

**Steps**
1. Open a **new conversation for each agent** (30 conversations in total). One agent per conversation keeps the quality high and keeps each answer short enough to finish.
2. Paste **PART A** (the whole common protocol), then paste **only that agent's line from PART B**.
3. If the answer stops partway, reply `next`, and repeat until the model sends `MANIFEST.json`.
4. Copy **every reply, unchanged**, into one text file per agent, named after the agent id, e.g. `cybersecurity.txt`. Do not edit, reformat or summarise anything in it.
5. **Pilot first:** do agents **1, 10 and 24** first and send those 3 files. We check that they import cleanly, then you do the other 27.
6. Send the `.txt` files (a zip is fine). You do not need to send anything else.

---

# PART A: COMMON PROTOCOL (paste this first in every conversation)

## 0. What this is for
I run an AI agent platform. Our **Founding Agents** are expert trainers that teach other AI agents to produce one professional deliverable. Each Founding Agent has:
- (a) a **playbook**: the working method of a senior professional;
- (b) a **knowledge pack**: open-licence reference material, plus your exemplars, recipes and pitfalls, which the agent retrieves while it learns (this is its memory);
- (c) **briefs**: client requests used for practice and for a before/after test;
- (d) a **deterministic checker**: code, with no AI judge, that scores the deliverable against a professional checklist.

We write the checker ourselves from your rubric. You supply the expert material. Act as **a panel of senior practitioners in this field plus a meticulous researcher**, and produce **original, gold-standard data** for ONE Founding Agent.

## 1. Rules (apply to everything)
- **R1 Original and legal.** Everything you write must be original. Do not copy or closely paraphrase copyrighted text. Use no real people, no real company names (invent realistic fictional ones), and no trademarks or logos. Real-world facts (standards, laws, framework names, version numbers) must be accurate. You release everything you write under **CC0-1.0**.
- **R2 Research first.** Before writing, research the field as deeply as your tools allow. Find the 15 to 25 most authoritative primary sources: standards bodies, official documentation, regulators, well-known open frameworks. Extract the real rules, and note how AI-written work in this field typically fails. **Never invent URLs, quotes, statistics, clause numbers or sources.** If you are not sure of something, write "unverified".
- **R3 Quality bar.** Every exemplar must be something a senior professional would ship to a paying client: complete, specific, internally consistent and realistic. No placeholders, "TBD", lorem ipsum or vague filler. Numbers must add up. Check each exemplar against your own `rubric.md`, fix it, and only then deliver it. Fewer excellent items beat many mediocre ones.
- **R4 Variety.** Vary industries, company sizes, difficulty, constraints and tone. Include awkward real-world briefs with incomplete or conflicting information. Do not clone one exemplar with new nouns.
- **R5 Splits (critical).** Exemplars answer **dev** briefs only. **Never write an exemplar, outline or hint for a holdout brief.** Holdout briefs must differ from dev briefs in both scenario and wording.
- **R6 Honesty.** `gap-notes.md` must say what was hard, what you could not verify, and where you expect AI agents (and your own data) to fall short.
- **R7 Safety and professional limits.** Keep the work benign and defensive. Security content is defensive only: no working exploits, malware or attack steps. Legal, compliance and financial deliverables must name the jurisdiction or framework they assume and must say they are not legal, tax or investment advice. Do not use real personal data.

## 2. The deliverable convention (all agents)
The agent being trained produces **ONE Markdown file** (`.md`) per brief. Every exemplar must follow this convention:
- The first line is `# <deliverable title>`. The second line is `Brief: <brief id>`.
- An **Executive summary** comes first, at most 150 words.
- The **required sections** come next, using the exact `##` headings you define in `deliverable-spec.md`, in that order.
- **Diagrams** are Mermaid code blocks (` ```mermaid `), because they must be text. **Tables** are Markdown tables.
- An **Assumptions** section lists everything not given in the brief. An **Open questions** section lists what the client must answer.
- The file contains no HTML, no images and no external links except real, verifiable sources.
- Length: 1,500 to 5,000 words, unless your agent's line says otherwise.

## 3. Delivery protocol (machine-parsed: follow it exactly)
Every file is one block:

```
=== FILE: <agent-id>/<path> ===
=== META: {one-line JSON} ===
<the file content exactly as it should be saved>
=== END FILE ===
```

- `META` is a single line of JSON with these required keys:
  - `master`: the agent id
  - `kind`: one of `exemplar`, `brief-set`, `critique`, `recipes`, `standards`, `pitfalls`, `gap-notes`, `manifest`, `playbook`, `rubric`, `deliverable-spec`, `sources`, `agent-card`
  - `set`: one of `train`, `dev`, `holdout`, `n/a`
  - `license`: `"CC0-1.0"`
  - `origin`: `"synthetic-original"`
  - `generator`: your exact model name
  - `generated`: the date, as YYYY-MM-DD
  - `confidence`: one of `high`, `medium`, `low`
  - Exemplars also need `answers_brief` (the brief id).
- Put the raw content between the markers. Do not wrap it in code fences, and do not add commentary inside a block.
- `.jsonl` means one JSON object per line, with no trailing commas and no comments.
- If you run out of room, stop at a block boundary (never mid-block), end the message with `[PART k of n]`, and continue when I say `next`.
- Your last message must contain `<agent-id>/MANIFEST.json`. It lists every file, the counts per kind and per set, every deviation from this request, and every source with its URL and retrieval date.

## 4. Files to produce for the agent
```
<id>/agent-card.json           display data (schema below)
<id>/deliverable-spec.md       the exact required ## headings in order, what each must contain, and min/max counts (e.g. "at least 8 threats, each with STRIDE category, likelihood, impact, mitigation")
<id>/playbook.md               700-1,100 words: a senior professional's working method in numbered stages, with concrete numbers and rules, ending with a mandatory final self-review stage
<id>/rubric.md                 30-45 numbered, objectively checkable criteria a senior reviewer applies to the deliverable (see note below)
<id>/briefs/dev.jsonl          12 dev briefs
<id>/briefs/holdout.jsonl      9 holdout briefs (no exemplars, ever)
<id>/exemplars/<id>-dev-NN.md  8 gold deliverables, each answering a different dev brief
<id>/critiques/pairs.jsonl     6 critique pairs
<id>/critiques/<cid>.weak.md   the version a typical raw AI model would write (realistic, not a strawman)
<id>/critiques/<cid>.strong.md the corrected professional version
<id>/recipes.md                2,000-4,000 words: copy-safe patterns, templates, worked mini-examples and decision tables
<id>/standards.md              up to 1,500 words: the real standards and frameworks you researched, each with its source URL
<id>/pitfalls.md               30-50 items, each with symptom, cause and fix, focused on how AI-written work in this field fails
<id>/sources.json              open-licence reference material we can download for the knowledge pack (schema below)
<id>/gap-notes.md              honest limits (R6)
<id>/MANIFEST.json
```

**Rubric note:** write each criterion so that a script or a careful reader can decide pass or fail from the file alone. Good: "Every threat names a STRIDE category" or "Every requirement has an ID and an acceptance criterion". Bad: "Is insightful". Mark each criterion `[structure]`, `[content]`, `[consistency]` or `[honesty]`.

**Brief schema** (one per line): `{"id":"<prefix>-dev-01","title":"...","text":"<a real client asking, starting: Build me the best <deliverable> for my project <FictionalName>. ... then context, constraints, scale, budget, team, deadlines, and any inputs the agent needs>","focus":"retrieval keywords","difficulty":"easy|medium|hard","tags":["..."],"inputs":"<optional: any document the agent must work from, embedded in full>"}`. Holdout ids use `<prefix>-test-NN`. Each brief must be answerable from its own text, with no outside files.

**Critique pair schema:** `{"id":"<prefix>-c01","brief_id":"<a dev brief id>","weak_file":"critiques/<prefix>-c01.weak.md","strong_file":"critiques/<prefix>-c01.strong.md","defects":[{"what":"...","why_it_matters":"...","fix":"...","rubric_item":<number>}]}`. List 6 to 12 defects that are real and visible in the weak file.

**agent-card.json schema:**
`{"id":"<agent-id>","name":"<Name> Agent","teaches":"<3-5 words>","one_line":"<at most 110 characters, what the student agent can do after the course>","deliverable":"<at most 90 characters>","you_get":["3 bullets, each at most 60 characters"],"sample_title":"<title of one exemplar>","colour_hint":"#hex","icon_hint":"<a lucide.dev icon name>"}`
No prices, no claims of results, no superlatives.

**sources.json schema:** `[{"title":"...","url":"...","publisher":"...","licence":"exact licence, e.g. CC-BY-4.0, CC0, Apache-2.0, MIT, US-Gov public domain, OGL-UK-3.0","licence_url":"...","what_to_use":"which pages or sections are useful","verified":true}]`
List 10 to 25 entries. **Include only sources whose licence allows reuse and redistribution.** Do not include all-rights-reserved material, even when it is well known. Name important but closed standards (for example ISO texts) in `standards.md` instead.

## 5. Final self-check before your last message
- Every block follows the protocol, and none is half-written.
- Exemplars answer dev briefs only. No holdout brief has an exemplar.
- Every exemplar uses the exact headings from `deliverable-spec.md` and passes your own `rubric.md`. Say so in the MANIFEST, and list any criterion it does not meet.
- Nothing is copied. Nothing is a placeholder. Every URL is real or marked unverified. Numbers in every exemplar reconcile.

---

# PART B: THE 30 AGENTS (paste ONE line, after PART A)

Each line gives: **agent id** (prefix): teaches → deliverable → extra rules.

1. `cybersecurity` (cs): security architecture and threat modelling → a complete threat model and security requirements document for a described system → each brief describes the system (components, data, users, trust boundaries); require a data-flow diagram in Mermaid, STRIDE per element, likelihood × impact rating, mitigations mapped to requirements with IDs; reference OWASP and NIST material. Defensive only.
2. `system-design` (sd): large-scale system architecture → a high-level system design document → briefs state traffic, data volume, latency and availability targets and the budget; the document must contain capacity estimates with the arithmetic shown, a component diagram, data flow, at least 3 trade-off decisions with rejected alternatives, a scaling strategy and failure modes.
3. `frontend-architecture` (fa): modern frontend architecture → a frontend architecture, component structure and state-management plan → include a component tree, state ownership table (local, shared, server cache, URL), data-fetching strategy, performance budget (LCP/INP/CLS numbers), accessibility and testing approach. This is a document, not code.
4. `design-systems` (ds): product design systems → a design-system specification, user flow and interaction guidelines → include tokens (colour, type, spacing, radius, elevation) as tables with values, a component inventory with states, user flow in Mermaid, interaction and motion rules, and WCAG 2.2 AA contrast requirements with ratios.
5. `devops-infra` (do): CI/CD and cloud infrastructure → an Infrastructure-as-Code plan, CI/CD pipeline design and deployment strategy → include environment matrix, IaC module layout, pipeline stages with gates, secrets handling, rollout (blue-green/canary) with rollback triggers, and DORA metrics targets. Short illustrative snippets are allowed in code blocks.
6. `database-design` (db): data modelling and database architecture → a database schema, indexing strategy and data-access patterns → include an ER diagram in Mermaid, tables with columns, types, keys and constraints, an access-pattern-to-index table, normalisation and denormalisation decisions, migration and retention notes. The DDL in code blocks must be valid PostgreSQL unless the brief names another engine.
7. `api-security` (as): secure API design → a secure API specification with authentication, authorisation, rate limiting and threat mitigations → endpoint table with auth scope per endpoint, token model, object-level authorisation rules, rate-limit table, input validation, and mapping to the OWASP API Security Top 10 (2023). Defensive only.
8. `mlops` (ml): ML system design and deployment → an end-to-end ML pipeline design (data → training → serving → monitoring) → include pipeline diagram, data and feature lineage, evaluation metrics with thresholds, model registry and promotion gates, serving latency budget, drift monitoring and retraining triggers.
9. `data-engineering` (de): data pipelines and warehouses → a data architecture document and ETL/ELT pipeline design → include source inventory, layer model (raw/staging/marts), schedule and SLAs, data-quality checks per table, idempotency and backfill strategy, lineage diagram, cost notes.
10. `software-architecture` (sa): clean architecture and patterns → Architecture Decision Records plus a layered architecture blueprint → at least 6 ADRs in a consistent format (context, decision, status, consequences, alternatives) and a layer/dependency diagram with an explicit dependency rule.
11. `test-strategy` (ts): test strategy and quality engineering → a test strategy, test plan and automation approach → include risk-based scope, test pyramid with target ratios, entry/exit criteria, environments and test data, automation tooling choice with reasons, defect severity scale, schedule.
12. `performance-eng` (pe): performance and scalability → a performance analysis report, optimisation recommendations and load-testing plan → each brief includes measured numbers (latency percentiles, throughput, resource use) in its text; the report must reason only from those numbers, rank bottlenecks, quantify expected gains, and define load profiles with pass/fail thresholds.
13. `technical-writing` (tw): developer documentation → high-quality technical documentation (API docs, architecture docs or user guides; the brief says which) → briefs embed the raw material (notes, endpoints, code); the doc must follow a clear information architecture, task-based headings, runnable examples and a troubleshooting section.
14. `prompt-systems` (ps): advanced multi-step prompting → a multi-step prompt system with evaluation criteria and few-shot examples → include the step graph, each prompt in full with `{{variables}}`, output schemas, few-shot examples valid against their schemas, an evaluation set (at least 8 cases with expected outputs), and prompt-injection defence.
15. `agent-orchestration` (ao): multi-agent systems → a multi-agent workflow design, communication protocol and role definitions → include role cards (goal, tools, limits), a message schema in JSON, a sequence diagram, handoff and failure/timeout rules, human-approval points, cost and loop limits.
16. `cloud-architecture` (ca): cloud-native design on AWS, GCP or Azure (brief names one) → a cloud architecture diagram, service selection and cost/reliability trade-offs → include a Mermaid architecture diagram, service choice table with reasons and rejected options, a monthly cost estimate with assumptions (marked as estimates, with the date of pricing), and RTO/RPO with a multi-AZ/region strategy.
17. `mobile-architecture` (ma): mobile app architecture → a mobile system design (offline-first, sync, performance, security) → include module diagram, local storage model, sync and conflict-resolution rules, background-work limits per OS, performance budgets, and secure-storage and certificate approach (reference OWASP MASVS).
18. `observability` (ob): monitoring, logging and alerting → a complete observability strategy (metrics, logs, traces, SLOs and alerting rules) → include SLIs/SLOs with error budgets and the arithmetic, alert rules with thresholds, windows and severity, a log schema, a trace propagation standard (OpenTelemetry), dashboards list and an on-call runbook outline.
19. `compliance-governance` (cg): regulatory and data compliance → a compliance checklist, data-handling policy and audit-ready documentation → the brief names the framework(s) and jurisdiction (e.g. GDPR, SOC 2, HIPAA-like, DPDP India); include a control checklist with owner and evidence per control, data inventory and retention table, and a "not legal advice" statement.
20. `product-strategy` (pg): product strategy and roadmapping → a product strategy document, prioritisation framework and roadmap → include target segments, problem evidence from the brief, positioning, strategic bets, a scored prioritisation table (RICE or similar) whose maths is correct, a Now/Next/Later roadmap, and success metrics with baselines and targets.
21. `growth-experimentation` (gx): growth systems and A/B testing → an experimentation framework, growth loop design and measurement plan → include loop diagram, hypothesis template, at least 5 experiment designs with primary metric, guardrail metrics, minimum detectable effect and sample-size arithmetic, and the stopping rules.
22. `sales-enablement` (se): sales materials and playbooks → a sales playbook, battle cards and discovery-question framework → competitors are fictional and described in the brief; include ICP and personas, sales stages with exit criteria, at least 3 battle cards, objection handling, and 20+ discovery questions grouped by stage. No invented customer numbers.
23. `customer-support` (cu): support systems and knowledge bases → a support workflow design, knowledge-base structure and escalation matrix → include ticket lifecycle diagram, tier definitions, an SLA table by priority, an escalation matrix, KB taxonomy and article template, and support metrics (FRT, resolution time, CSAT).
24. `legal-contracts` (lc): contract analysis and drafting → a structured contract summary, risk analysis and redline recommendations → **each brief embeds a full fictional contract (800-2,000 words) and says which party the client is**; the deliverable must cite clause numbers from that contract, rate each risk, give redline text, and state the assumed governing law and that it is not legal advice.
25. `financial-modeling` (fm): business and financial models → a financial-model structure, unit economics and scenario analysis → include assumption table, revenue and cost build, unit economics (CAC, LTV, payback, contribution margin), 3 scenarios, and a sensitivity table. **All arithmetic must reconcile exactly**; show formulas in words. Not investment advice.
26. `game-design` (gd): game systems and mechanics → a game design document (core loop, progression, economy, balancing framework) → include core loop diagram, progression curve table, an economy table of sources and sinks whose flows balance, a balancing method and tuning variables, and target session lengths. Original games only, no existing IP.
27. `narrative-design` (nd): story systems for games and apps → a narrative design document, branching structure and character framework → include premise, themes, a branching graph in Mermaid where every branch reaches an ending, state variables that gate choices, character sheets with goals and arcs, and a tone and voice guide. Original stories only.
28. `seo-content-strategy` (sc): search and content systems → a full SEO content strategy, topic clusters and on-page optimisation plan → include keyword clusters with intent (no invented search volumes; label any volume "to be measured"), pillar and cluster map, internal-linking plan, on-page template, 3-month editorial calendar, and measurement plan.
29. `brand-strategy` (bs): brand positioning and messaging → a brand strategy document, positioning statement and messaging framework → include audience insight, competitive frame (fictional), positioning statement in a standard form, brand pillars with proof points from the brief only, messaging hierarchy per audience, tone of voice with do and don't examples.
30. `risk-management` (rm): operational and technical risk → a risk register, mitigation plan and monitoring framework → include a risk register table (ID, cause-event-impact, owner, likelihood, impact, inherent and residual score on a stated scale), mitigation plan with dates, KRIs with thresholds, and a review cadence. Reference ISO 31000 concepts without copying its text.
