# Script Writing master (`script-writing`)

Deliverable: one original short screenplay in Fountain plain text (`.fountain`). Checked offline by `checks.mjs`, a small dependency-free Fountain parser plus 25 deterministic checks (18 taught, 7 held-out). No model, no network, no npm packages. fountain-js and the Fountain spec in `knowledge-library/script-writing/` were used as reference for the syntax only.

## Run

```
node masters/script-writing/score-one.mjs <script.fountain> [--brief ferry-key]
node --test masters/script-writing/checks.test.mjs
```
From code: `scoreFile(absPath, { brief })` where `brief` is a brief id or a brief object. Without it the brief is identified from the cues and scene headings (needs 3 matching points); if none is found the brief-driven checks fail.

## Status

Built and tested locally. Samples: `samples/strong.fountain` (about 4 pages by the estimate, brief `ferry-key`) and `samples/weak.fountain`. Not piloted with a model, not deployed. 9+ briefs: 3 test, 3 test2, 3 practice (config).

## Checks

Taught: title page; scene headings (INT./EXT. + location + time); cue consistency (no orphans, no name variants, no "Name:" lines); parenthetical form and sparseness; transitions; page count (rendered lines / 55); brief characters, locations, prop, line; action paragraph length; dialogue/action balance; cliche list; stock names; speaking-character count; speaker introduced before first cue; prop continuity.
Held-out (heuristics): question ratio, dialogue length variance, scene want/obstacle markers, concrete ending image, no camera directions, speaker balance, speech length.

## What the checks do NOT measure

Whether the story is good: originality, emotional truth, structure and turning points, voice, humour, whether the subtext really works, whether the required prop genuinely matters to the plot, or whether the work imitates an existing screenplay. The question ratio, scene-goal and ending-image checks are word-list heuristics and can be gamed or can miss good writing. Page count is an estimate from wrapped lines, not a real layout. Fountain features not modelled: dual dialogue, lyrics, centered text, emphasis, scene numbers.
