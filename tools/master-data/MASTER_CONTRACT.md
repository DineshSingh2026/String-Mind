# Master build contract

Every platform-owned master (UI/UX, Prompting, Backend, ...) is built to this contract so the pre/post-test harness, the pack builder and the platform loader work on all of them. Read it fully before building anything.

## What a master consists of

```
tools/master-data/
  packs/<id>.json              pack spec (what to compile from knowledge-library/<id>/ into <=25 training documents)
  packs/<id>.playbook.md       the master's authored playbook (becomes document 00 of the pack)
  masters/<id>/
    master.config.json         see schema below
    checks.mjs                 deterministic checker (exports scoreFile)
    score-one.mjs              CLI wrapper: node score-one.mjs <file>  (prints PASS/FAIL per check + measured detail)
    checks.test.mjs            node:test tests incl. a deliberately weak and a strong sample
    samples/weak.<ext>, samples/strong.<ext>
    README.md                  status, how to run, what the checks do NOT measure
knowledge-library/<id>/        already fetched, licence-gated source data (read-only for you). <id> = the master id below
```
Master ids / knowledge folders: `design` (UI/UX), `prompting`, `backend-api`, `qa-testing`, `frontend-eng`, `research-analysis`, `product-management`, `marketing-seo`.

## master.config.json

```json
{
  "id": "backend-api",
  "name": "Backend & API Master",
  "platformDomain": "backend-api",
  "packFolder": "backend-api",
  "output": { "ext": "yaml", "description": "an OpenAPI 3.1 document", "instruction": "Write ONE complete OpenAPI 3.1 YAML document ... (the exact deliverable text shown to agents; say it must be self-contained)" },
  "checks": { "module": "./checks.mjs", "taught": ["ids named in the playbook"], "heldOut": ["ids NOT named in the playbook"] },
  "retrievalBaseQuery": "keywords always added to retrieval",
  "briefs": [ { "id": "unique-slug", "set": "test | test2 | practice", "title": "...", "text": "the brief, written like a real client asking (start with: Build me the best <thing> for my project <Name>. ...)", "focus": "retrieval keywords" } ]
}
```
At least 9 briefs: 3 `test` (pre/post test), 3 `test2` (repeat/confirmation), 3+ `practice` (used during training sessions, never in tests). Different scenarios, similar difficulty. If a brief needs inputs (e.g. a source file to write tests for), embed them inside `text`.

## Checker interface (checks.mjs)

```js
export async function scoreFile(file /* absolute path */) {
  return { score /*0-100 pass %*/, taught /*0-100*/, heldOut /*0-100*/, passed, total,
           checks: [{ id, group: 'taught' | 'held-out', label, pass: boolean, detail: 'measured value' }] };
}
```
Rules: deterministic; NO model calls; NO network (offline, repeatable); <= 30 s per file; at least 12 checks; at least 25% of checks are `held-out` (their requirement is NOT spelled out in the playbook, so they test whether the agent applies standards from the retrieved material). Prefer objective, measurable checks (run a linter / parser / test runner / headless browser) over keyword matching; if a check is a heuristic, say so in its label. Install any dependency ONLY inside `tools/master-data/masters/<id>/` (own package.json). Chrome is at `C:/Program Files/Google/Chrome/Application/chrome.exe`; Node 24 and npm work.
`score-one.mjs` prints `Score: P/T checks pass (N%)` then one `PASS|FAIL  <label>` line per check (FAIL lines add `      measured: <detail>`), exit code 0 only if all pass (see `tools/master-data/bench/score-one.mjs` for the exact style).

## Pack spec + playbook

- `packs/<id>.json` has the exact format of `packs/design.json`; `node tools/master-data/build-pack.mjs --domain <id>` compiles it. Hard limits: <= 25 documents in total (including the playbook), each <= 190K characters. The builder is extractive only (nothing generated) and prepends source, licence and commit to every document.
- Read how the sources are laid out BEFORE writing the spec (guidance lives in specific folders; many files are code or changelogs you should skip). After building, spot-check the output for noise (template tags, JSX, HTML junk, truncated or empty files) and fix the spec/regexes until clean. Report documents, MB and files used.
- `packs/<id>.playbook.md`: 600-1100 words, the working method of a senior professional in this domain, in numbered stages, concrete numbers and rules, ending with a MANDATORY final review stage. It must not enumerate every check; keep the `heldOut` requirements out of it.

## Quality bar

- Validate the checker on a deliberately weak sample and a strong sample you write (target: weak <= 50%, strong >= 85%, so it discriminates). Include them as tests and report both scores.
- Be honest in README.md about what the checks do NOT measure (taste, truth, real-world correctness).
- Everything must run with `node` on this Windows machine.

## Rules (all agents)

- Do NOT run any git write command (no add/commit/push/stash/checkout/reset). Nothing is committed or deployed.
- Do NOT touch `apps/`, `.env` files or any secret; never print tokens. Do NOT edit shared files: `tools/master-data/{fetch.mjs,license.mjs,build-pack.mjs,manifest.json,checks.mjs(bench),score*.mjs(bench)}`. If you need a change there, say so in your final report. Only write inside the paths assigned to you.
- No new data sources: use only what is already in `knowledge-library/<id>/` (licence-gated). If more is needed, say so in your report.
- Spend tokens sparingly: read only what you need (use grep/ls/head, not whole large files), do NOT run model-based pilots or spawn sub-agents; the orchestrator runs the raw-vs-trained pilots afterwards using the harness.
- Final reply (<= 200 words): files created, exact commands to run, validation numbers (weak vs strong sample, pack size), and open issues. Do not paste code.
