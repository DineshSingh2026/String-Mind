# Pilot contract (raw vs trained pilots for the 7 non-design masters, with token and cost accounting)

Read MASTER_CONTRACT.md first; its rules still apply (no git writes, no `apps/`, no `.env`/secrets, never print tokens, no shared-file edits outside your paths, spend tokens sparingly, no model-run pilots yourself, no spawning agents). Everything here lives in `tools/master-data/pilot/`.

## Masters and conditions
Masters: `prompting`, `backend-api`, `qa-testing`, `frontend-eng`, `research-analysis`, `product-management`, `marketing-seo` (each has `masters/<id>/master.config.json` + `checks.mjs`, and a built pack in `knowledge-library/<id>/_pack/` incl. `00-<id>-playbook.md`).
Pilot briefs: the `test` set (3) of each master. Conditions (run names), one run each:
- `raw`           Haiku, task only.
- `trained`       Haiku, task + the master's playbook + retrieved pack passages.
- `raw.sonnet`    Sonnet, task only (identical prompt to `raw`).

## Files and layout
```
pilot/out/<master>/<briefId>/<run>.prompt.md   prompt given to the agent under test
pilot/out/<master>/<briefId>/<run>.<ext>       deliverable the agent writes (ext = config.output.ext)
pilot/out/<master>/results.json                scores (schema below)
pilot/usage-real.json                          real token usage per run (schema below)
pilot/reports/<master>-pilot-report.pdf        per-master report
```
`<run>` is exactly `raw`, `trained` or `raw.sonnet`.

## Prompt rules (all runs share an IDENTICAL task block)
Task block = "# Task" + brief text + "## Deliverable" (the config's `output.instruction`, with the ABSOLUTE output path, forward slashes) + "## Working rules": use only the Read tool (to read this prompt file) and the Write tool; read no other file; reply exactly `DONE`. The `trained` prompt appends "# Your training" (one short sentence), the master's playbook, then "# Reference material (retrieved for this brief)": BM25 passages from the built pack (not the playbook), at most 3 per pack document, about 34K characters in total, each with its source and licence. Reuse the retrieval ideas in `bench/make-prompts.mjs` and `prepost/lib/retrieval.mjs` (read-only for you).

## results.json
```json
{ "master": "backend-api", "scoredAt": "ISO", "briefs": { "<briefId>": { "<run>": { "file": "...", "score": 0-100, "taught": 0-100, "heldOut": 0-100, "passed": n, "total": n, "checks": [ { "id","group","label","pass","detail" } ], "error": null } } } }
```
(`error` is a short string and `score` is null if scoring failed or the file is missing.)

## usage-real.json
```json
{ "generatedAt": "ISO", "priceTable": { ... }, "runs": { "<master>/<briefId>/<run>": {
    "model": "claude-haiku-5-5", "input": n, "output": n, "cacheRead": n, "cacheWrite": n,
    "turns": n, "toolCalls": n, "durationMs": n, "promptChars": n,
    "costMeasuredUsd": n, "costLeanUsd": n } },
  "other": { "<taskId>": { "label": "...", "model": "...", "input": n, "output": n, "cacheRead": n, "cacheWrite": n, "costMeasuredUsd": n } } }
```
- **Measured** = every token the agent harness consumed (includes its system prompt, tool definitions, repeated reads). **Lean (API-direct)** = what a customer calling the API directly would pay for the same job: prompt tokens (promptChars / 4) + the measured OUTPUT tokens, priced at the model's input and output rates, no harness overhead.
- Price table (USD per 1M tokens, list prices cached 2026-11-03; keep it as one editable object): claude-haiku-5-5 in 0.10 / out 0.50; claude-sonnet-5-5 in 2.00 / out 10.00; claude-opus-5-5 in 4.00 / out 20.00. Cache read = 5% of the input price (listed for Sonnet and Opus, assumed for Haiku); cache write = 125% of input (assumption). State these assumptions in the code and in every report.

## Scoring options per master (checkers differ)
`scoreFile(file, opts)`: frontend needs `{briefId}`; QA auto-detects its fixture from the test's imports but accepts a fixture id; research needs the first line `Brief: <id>` (the deliverable instruction must ask for it); marketing detects the brief or accepts `{briefId}`. Read each master's README to get it right.

## Report content rules (report generator)
Plain, honest, decision-oriented. Bottom line first. Never claim superiority unless the numbers show it, and say "single run per cell, indicative". Sections: bottom line; results (compliance by condition, per brief, taught vs held-out); trained Haiku vs raw Sonnet (quality, tokens, measured cost, lean cost, saving); check-by-check; token and cost accounting with assumptions; what the checks do not measure (from the master README); method and limits; appendix with short excerpts of one raw and one trained deliverable.
