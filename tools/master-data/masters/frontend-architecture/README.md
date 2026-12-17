# Frontend Architecture Master (id `frontend-architecture`)

Teaches an agent to write ONE Markdown **frontend architecture, component structure and state-management plan** for a described product (per-route rendering, component tree, state ownership, caching, performance budget, WCAG 2.2, tests, decisions). Built from the owner's data pack `knowledge-library/_opus/frontend-architecture` (Claude Opus 5.5, 2026-12-16). Status: built and measured locally; not deployed.

## Files
| File | What |
|---|---|
| `checks.mjs` | Deterministic checker: 54 checks (39 taught, 15 held-out = 28%). No model, no network, well under 1 s per file |
| `score-one.mjs` | `node score-one.mjs <plan.md> [brief-id]` prints PASS/FAIL with the measured value |
| `checks.test.mjs` | 20 tests: strong sample 100%, weak sample at most 30%, all 8 exemplars 100%, 16 injected defects, odd input (empty, huge, CRLF) |
| `samples/strong.md` | Full plan for practice brief `fa-dev-08` (word overlap with every exemplar under 5%) |
| `samples/weak.md` | The pack's weak critique for `fa-dev-12` (19%) |
| `build-config.mjs`, `build-extras.mjs` | Rebuild `master.config.json` and the pack inputs |

Rebuild: `node masters/frontend-architecture/build-extras.mjs && node build-pack.mjs --domain frontend-architecture && node masters/frontend-architecture/build-config.mjs && node --test masters/frontend-architecture/checks.test.mjs` (from `tools/master-data`).

## Data
- Practice briefs: dev briefs without an exemplar (`fa-dev-06, 08, 10, 12`). Test = `fa-test-01..03`, test2 = `fa-test-04..06`; `fa-test-07..09` unused. Holdout text lives only in `_holdout` and `master.config.json`.
- Pack: playbook, recipes, pitfalls (with "Rubric:" lines removed), critiques, standards. No open-source documents are fetched (`docs: []`).
- No change was made to the supplied data (exemplars unchanged). Several checks were loosened to fit legitimate exemplar variety (no-JS Express plan, hash-only mutation lists, CSR routes reading build-time catalogues, Shared state that holds a cookie-derived value).

## Not measured
- Whether the rendering, state or library choices are wise, or whether a WCAG criterion fits its requirement; WCAG numbers are checked against the real 2.2 A/AA list only.
- Whether performance numbers are realistic, or whether brief numbers were copied unchanged (the on-brief gate guards topic only).
- Mermaid is checked by pattern, not rendered. Mutation, loading/error states, technique and enforcement checks are wording heuristics.
- Whether named products and versions are real; references are checked for form, never fetched.
- Taste, clarity, prose quality. `dependency-used` needs the brief id; without it reports "not measured" and passes.
