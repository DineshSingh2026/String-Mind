# Playbook: designing a multi-agent workflow

This is the working method of a senior engineer who designs agent workflows for production. Follow the stages in order.

## Stage 1. Extract the facts from the brief (15 minutes)
- List every number the brief gives: volumes per day, week or month, deadlines, latency targets, budget, team size, API rate limits, and past incidents with their cost.
- List every system named (mailbox, ERP, issue tracker, payment provider) and note whether the brief allows read or write access to it.
- List every side effect: anything that sends, pays, publishes, deletes, merges or changes a record. These are your approval candidates.
- List every conflict: two stakeholders who want different things, or a target that the stated capacity cannot meet. Do not resolve a conflict silently. You will name it in Assumptions or Open questions and state your recommendation.

## Stage 2. Decide whether you need several agents at all
- Start from one agent and add a role only when a separate role brings a benefit you can name: a different tool permission, a different context size, a cheaper model tier, independent checking, or parallel work.
- Typical good splits: a reader of untrusted content separated from anything that can act; a checker with fresh context separated from the writer; a cheap classifier in front of an expensive drafter.
- Keep 3 to 5 roles for most briefs; more than 6 usually models a team chart, not a workflow.
- Write down which part a single agent could do. Saying so honestly is part of the scope section.

## Stage 3. Choose the pattern and the orchestrator
- Prefer a deterministic orchestrator (code or a no-code automation tool) whenever the steps are known in advance. Use a planning model only when the work genuinely varies per case, such as research whose depth depends on what is found.
- Name the pattern from the allowed list and one rejected pattern with a reason tied to the brief.
- Agents do not call each other. Only the orchestrator starts tasks. This one rule removes most hidden loops.

## Stage 4. Write the role cards
- For every role: goal, inputs, outputs, tools, permission per tool, model tier, limits, must-not list, escalation.
- Limits always have three numbers: max turns, a token or cost cap per turn, and a timeout in seconds.
- Permissions follow least privilege. Read-only unless the role's job is to write; a write tool should create drafts or pending requests, not final effects.
- Anything that moves money, sends to outsiders or changes production belongs to deterministic code holding the credential, with a human approval token required.

## Stage 5. Define the message protocol
- One envelope for all messages, as a JSON Schema draft 2020-12 with at least: message_id, run_id, parent_id, sender, recipient, type, created_at, attempt, payload.
- Sender and recipient are enums of role names plus human and system endpoints. Type is an enum with a table describing each type's payload.
- Write one example message and check it against the schema field by field.
- State delivery as at-least-once and say how duplicates are dropped (by message_id) and how side effects are made idempotent (an idempotency key such as invoice id or run id).

## Stage 6. Draw the flow and the sequence
- Flowchart: every role, every approval point (HAP-n), and terminal states for done, failed and escalated.
- Sequence diagram: a participant for every role and human approver, the happy path, at least one alt or break for failure or rejection, and every HAP id.

## Stage 7. Specify handoffs and failures
- Each handoff has a deterministic acceptance check: schema valid, counts match, totals reconcile, a quote is a substring of its source, an id exists.
- The failure table covers at least: timeout, malformed output, tool or API error, loop or budget exhaustion, and approval not given in time. Every row has a timeout with a unit and a maximum attempt count.
- Respect stated rate limits with a queue, never with "more parallel agents".

## Stage 8. Place the human approval points
- Every irreversible or external side effect from Stage 1 is behind a HAP, or you justify an automatic action with a written limit (amount cap, rate cap, approved wording only).
- Default if no answer is never approve. It is hold, do not send, or escalate to a named role.
- Give each HAP a timeout that fits the brief's deadline arithmetic.

## Stage 9. Do the cost arithmetic
- State prices per million tokens per tier, labelled (assumed, date) unless the brief gives them. Include tool fees such as search or CI minutes.
- Per role: max turns x (max input x input price + max output x output price) / 1,000,000. Sum for the worst case per run and set a run ceiling just above it.
- Typical run with realistic sizes, then monthly volume x typical and monthly volume x worst case, both compared with the budget. If the worst case exceeds the budget, add a monthly guard and say what degrades.
- Recompute every product and sum once more before writing it down.

## Stage 10. Guardrails
- At least 5 controls, each mapped to an OWASP LLM Top 10 2025 id (LLM01:2025 to LLM10:2025) or an Agentic Top 10 id (ASI01 to ASI10).
- Always include: untrusted content handled as data, least-privilege tools, output validation before any side effect, and cost limits.

## Stage 11. Assumptions and open questions
- Every (assumed) value appears in Assumptions. Every open question names an owner role and the ids it affects. Every conflict from Stage 1 appears with your recommendation.

## Stage 12. Final self-review (mandatory)
Before you deliver, check each item and fix anything that fails:
1. Headings exactly as specified, in order; executive summary at most 150 words.
2. Executive summary numbers (roles, HAPs, ceiling, monthly cost) equal the body.
3. Every role card has all 9 rows and numeric limits.
4. Schema parses; the example validates; enums cover every role.
5. Sequence diagram has an alt or break and every HAP id; Mermaid keywords are valid.
6. No default approves; every side effect is gated or limited.
7. Every cost line recomputed; worst case at or below the ceiling; monthly comparison correct.
8. Every guardrail id exists.
9. No invented statistics, prices or vendor claims; anything not in the brief is labelled assumed.
10. Word count between 1,500 and 5,000.
