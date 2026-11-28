# Content Creation Master (`content-creation`)

Status: built locally, not deployed, no model pilot run yet. Deliverable: ONE Markdown content pack per brief (blog post, LinkedIn post, X thread, newsletter blurb, 60-second video script, meta description, last line `Facts used: F1, F3`). Briefs carry audience, tone, CTA and a numbered fact sheet; claims may use only those facts.

## Run

```
node tools/master-data/masters/content-creation/score-one.mjs <pack.md> [--brief cc-pantry]
node --test tools/master-data/masters/content-creation/checks.test.mjs
node tools/master-data/build-pack.mjs --domain content-creation
```
`scoreFile(file, { brief })` is the harness interface; without a brief id it is identified from the product name in the pack. No dependencies, no network, no model, about 10 ms per file.

## Checks (23: 16 taught, 7 held-out)

Taught: all six headings; LinkedIn 300-3,000 chars; LinkedIn hook 20-210 chars; every X post <= 280 chars (3-10 posts); X numbering k/n consistent; video 140-160 spoken words (text in [square brackets] not counted); meta 140-160 chars; newsletter 40-120 words; blog 350-700 words with title + 2 subheadings; CTA in all six parts; `Facts used` last line with existing ids (>= 2); listed facts actually appear in the text; no number absent from the fact sheet; no hype words (list, unless the fact sheet uses them); wall-of-text limit; product name in all parts plus 2 key terms in 4+ parts.

Held-out (not spelled out in the playbook): Flesch-Kincaid grade ranges per platform; cross-platform repurposing (max 30% shared three-word phrases between any two parts, CTA/product/fact wording ignored); sentence-length variance and mean; inclusive-language lint (small list from alex); weak phrases (<= 2; weasel/filler list from write-good, "So"/"There is" starts); passive voice <= 12% of sentences; hook not a stock cliche.

Validation: weak sample 13%, strong sample 100%, strong-thin sample (2-fact brief) 100%.

## What the checks do NOT measure

Whether the writing is good, persuasive, on brand or in the requested tone; whether the facts are used truthfully in context (only that numbers come from the sheet and listed ids appear); factual claims written as words ("four", "half") rather than digits; hype or bias outside the word lists; whether the parts are really tailored to each platform beyond phrase overlap; true readability for the audience (Flesch-Kincaid is a rough syllable heuristic, and passive/weak-phrase lints are simple patterns, not Vale or alex themselves). Parsing is format-strict: level-2 headings with the exact names, numbered posts separated by blank lines.

## Briefs

10 briefs in `master.config.json`: 3 test (Pantrybook, Fernhill Tutors, Loomcast), 3 test2 (Brightpath, Quillfold, Mendwell), 4 practice (Gridlane, Oakleaf Seeds, Clearbill with a deliberately thin 2-fact sheet, Paperlark). Fact sheets are invented for the exercise.
