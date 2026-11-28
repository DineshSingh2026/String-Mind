# Product Management master (`product-management`)

Status: built, validated on samples, not yet piloted with a model. Nothing committed or deployed.

Deliverable: one self-contained Markdown PRD for a described product opportunity.

## Run

```
node tools/master-data/masters/product-management/score-one.mjs <prd.md>
node --test tools/master-data/masters/product-management/checks.test.mjs
node tools/master-data/build-pack.mjs --domain product-management
```

## What is checked (28 checks, 16 taught, 12 held-out)

The Markdown is parsed into headings, sections, tables and list items. Requirements are found by ID (R1.. as headings, list items or table rows) and each requirement's block is examined separately.

Taught (named in the playbook): document structure; problem in its own section before the solution and free of IDs; at least 2 named segments; goals; non-goals; unique requirement IDs; Given/When/Then per requirement block; metrics with numeric baseline, target and time window; goal-to-requirement traceability by ID; risks with mitigations; assumptions; dependencies; open questions; rollout stages plus rollback; privacy and accessibility sections; no unquantified fast/easy/simple/intuitive/quickly.

Held-out (not in the playbook): priority on each requirement; numeric NFR thresholds; every goal has a metric; failure-path scenarios; concrete values in criteria; risk likelihood/impact ratings; numeric rollback trigger; accessibility cites standard and level (WCAG 2.2 AA); privacy retention; wider vague-adjective list; owners on open questions; problem evidenced with numbers.

Heuristics (labelled as such): negative-path, quantified NFR, vague wording, privacy-concrete, problem-quantified.

## Validation

Weak sample (`samples/weak.md`): 0/28 (0%). Strong sample (`samples/strong.md`): 28/28 (100%). The 10 tests also mutate the strong sample (drop Given/When/Then, duplicate IDs, vague words, missing baseline column, drop non-goals/rollback, orphan goal, fenced/commented fake sections) and check each is caught. The weak sample is deliberately bad; real model output will sit in between, so treat the weak/strong gap as proof the checker is not blind, not as a calibrated scale.

## What the checks do NOT measure

- Whether the problem is real, the market exists or the opportunity is worth pursuing (market judgment).
- Prioritisation quality: a P0 tag is detected, whether it is the right P0 is not.
- Whether metrics, baselines and targets are sensible or achievable. Only their presence and numeric form are verified; invented numbers are indistinguishable from brief-supplied ones (the brief embeds the facts, a reviewer must check fidelity).
- Whether acceptance criteria are correct, complete or truly testable by a tester; only the Given/When/Then shape, concrete values and edge words are detected.
- Whether risks are the important ones, mitigations workable, or the legal/privacy statements correct.
- Writing quality, clarity, tone, or fit for the audience. A document can satisfy every check and still be hollow; a good document in unusual layout (e.g. requirements only in prose, or ID scheme other than R/FR/NFR) can fail structural checks.
- Vague-word checks are sentence-level and English-only; "simple" in legitimate technical use is flagged unless a number is in the same sentence.

## Source data caveat

The knowledge library is process-oriented and thinner than for other masters. It has government product-delivery guides (18F product guide, methods, agile, de-risking, accessibility), BMAD planning docs, GitHub spec-kit spec/plan/task templates, opensource.guide and a near-empty GDS Way (only a README: the repo's content is site scaffolding). There are almost no worked PRD examples with acceptance criteria and metrics. The BMAD PRD templates appear in the pack as section skeletons only, because the builder strips HTML comments where the guidance lives. The playbook therefore carries the PRD structure. Some raw HTML card markup (about 0.1% of lines, in the de-risking and accessibility documents) remains; a pack-builder HTML-in-markdown stripper would remove it but the builder is a shared file.

## Pack

15 documents (playbook + 14 sources), 1.41 MB, 353 source files. All under 190K characters.
