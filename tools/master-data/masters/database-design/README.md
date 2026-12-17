# Database Design Master (id `database-design`)

Teaches an agent to write ONE Markdown **database design document** (schema DDL, indexing strategy, access patterns, transactions, migrations, retention, security) for a described product. Built from the owner's data pack (Claude Opus 5.5, 2026-12-16), in the same way as the `cybersecurity` master. Status: built and measured locally; not deployed.

## Files
| File | What |
|---|---|
| `checks.mjs` | Deterministic checker: 64 checks (42 taught, 22 held-out = 34%). No model, no network, well under 1 s per file. Exports `runChecks`, `scoreFile`, `CHECK_IDS`; `opts.briefId` (or `opts.briefText`) enables the brief-specific checks |
| `score-one.mjs` | `node score-one.mjs <file.md> [brief-id]` prints PASS/FAIL with the measured value |
| `checks.test.mjs` | 22 tests: strong 100%, weak at most 30%, all 8 exemplars 100%, 18 injected defects each caught by the intended check, odd input (empty, huge, CRLF) |
| `samples/strong.md` | Full answer to practice brief `db-dev-06` (Recipebox), original; 100% |
| `samples/weak.md` | The pack's weak critique for `db-dev-10` (a stub); 17% |
| `build-extras.mjs`, `build-config.mjs` | Rebuild pack inputs and `master.config.json` (generated) |

Rebuild: `node masters/database-design/build-extras.mjs && node build-pack.mjs --domain database-design && node masters/database-design/build-config.mjs` (from `tools/master-data`).

## Data
- Practice briefs: dev briefs without an exemplar (`db-dev-06, 08, 10, 12`). Test = `db-test-01..03`, test2 = `db-test-04..06` (hidden holdout, only in the config). `db-test-07..09` unused.
- Exemplars (8): `db-dev-01, 02, 03, 04, 05, 07, 09, 11`; all score 100% with their own brief id.
- Pack: playbook, recipes, pitfalls (the "Rubric:" lines removed), critiques, standards. No open-source documents are fetched (`docs: []`).
- No change was made to the supplied data or exemplars. Checks were loosened where exemplars legitimately differed (for example TX mechanisms such as triggers, "Backups" retention rows, `char(n)` types).

## What the checks measure
Structure (frame, headings, exact table headers, word count, code-block limits, no HTML/placeholders), ID hygiene both directions, requirements and sources, ER entities versus DDL tables versus Tables section, size arithmetic (15%), a heuristic SQL parser over the DDL (primary keys, money/time/text types, natural keys, ON DELETE, cascading FK indexes, no roles/CONCURRENTLY/non-shipped extensions, btree_gist, partial UNIQUE, version features), access-pattern index names against the DDL and the reverse, normalisation kinds, isolation vocabulary, migration and retention content, role table, security topics, decision format, assumptions and open questions, and brief-specific tests (project name, engine version, brief numbers used unchanged, tenant RLS).

## What the checks do NOT measure
- The DDL is **never executed**: the parser is a heuristic, so a document can pass with SQL PostgreSQL would reject.
- Whether the schema is the right one, index column order is optimal, or rows-touched estimates are true (only plausibility is tested).
- Whether locking, isolation, licence and law claims are correct beyond a short list of known-false phrases.
- Whether estimates are reasonable, taste, clarity, prose quality.
- Brief checks need `opts.briefId` (config lookup); without it they report "not measured" and pass. Off-topic work is guarded only by the scorer's on-brief gate.
