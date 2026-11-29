# HOW TO USE THIS FILE (for the owner, not part of the prompt)

1. Open a NEW conversation with Claude Opus or Fable (best available model, research / web / code tools ON, longest output setting).
2. Paste **PART A (common protocol)** and then **ONE master section from PART B**. Do one master per conversation (12 conversations). One giant request would exceed output limits and lower quality.
3. If the answer is cut off, reply `next`. Save every reply into one text file per master (`design.txt`, `prompting.txt`, ...).
4. Give me the files. I import them with `node tools/master-data/ingest/split-bundle.mjs <file.txt>`; the importer rejects anything malformed, keeps held-out test material quarantined, and I then measure whether each master's numbers improve.

---

# PART A: COMMON PROTOCOL (paste this first)

## 0. Who I am and what this is for
I run an AI agent platform called Hue Mind. We build **master agents**: expert trainers that teach other AI agents to produce professional deliverables. Each master has (a) a knowledge pack, (b) a playbook, and (c) a deterministic, model-free checker that scores deliverables. In pilots, a small model (Haiku) given the master's pack scored higher than raw Haiku and often matched or beat raw Sonnet at about one tenth of the cost, but the gains are uneven. I need you to act as a **panel of senior domain experts plus a meticulous researcher** and produce **original gold-standard data** that fills the gaps listed below so the numbers go up.

Your data will be used in three ways: (1) gold exemplars retrieved into a small model's context as "this is what excellent looks like"; (2) new briefs to widen our evaluation; (3) critiques and pitfall lists to teach what to avoid. Quality matters far more than volume.

## 1. Rules (apply to everything you write)
- **R1 Originality and legality.** Everything must be original. Do not copy or closely paraphrase copyrighted text, code, designs, screenplays, images or prompts. No real people, no trademarks or logos. Any real-world fact must be accurate. You are releasing all of it under **CC0-1.0**.
- **R2 Extreme research first.** Before writing each master's data, research the domain as deeply as your tools allow: identify the 15 to 25 most authoritative primary sources (standards, official documentation, specifications, peer-reviewed or official guidance), extract the real rules, and note the failure modes of AI-generated work in this domain. If you have web or search tools, use them heavily and say so. If you do not, say so in `gap-notes.md` and rely on knowledge, marking confidence. **Never invent URLs, quotes, statistics, clause numbers or sources.** If unsure, write "unverified".
- **R3 Quality bar.** Every exemplar must be something a senior professional would be proud to ship: complete, realistic, specific, internally consistent. No placeholders, no lorem ipsum, no "TBD", no vague filler. Self-review each exemplar against your own `standards.md`, fix it, then deliver. Prefer fewer excellent items to many mediocre ones. Where you can run a validator or parser (HTML, YAML, JSON, JavaScript), do so and set `format_valid` accordingly.
- **R4 Variety.** Vary domain, industry, difficulty, length, tone and constraints. Include awkward real-world briefs and edge cases. Do not clone one exemplar with different nouns.
- **R5 Splits (critical).** `train` exemplars answer briefs in `briefs/dev.jsonl`. `holdout` briefs are for blind testing: **never write exemplars for holdout briefs**, and make them different in scenario and wording from dev briefs.
- **R6 Do not target a hidden checklist.** You do not know our scoring checks and must not guess them. Write what a real expert would deliver.
- **R7 Honesty.** `gap-notes.md` says what was hard, what you could not verify, and where you expect agents and your own data to fail.
- **R8 Safety.** Benign and defensive only. No harmful, deceptive, discriminatory or privacy-violating content.

## 2. Delivery protocol (machine-parsed; follow it exactly)
Deliver ONE master per conversation. Every file is one block:

```
=== FILE: <master-id>/<path> ===
=== META: {one-line JSON} ===
<the file content exactly as it should be saved>
=== END FILE ===
```

- `META` is one line of JSON with required keys: `master`, `kind` (`exemplar` | `brief-set` | `critique` | `recipes` | `standards` | `pitfalls` | `gap-notes` | `manifest`), `set` (`train` | `dev` | `holdout` | `n/a`), `license` (`"CC0-1.0"`), `origin` (`"synthetic-original"`), `generator` (your model name), `generated` (YYYY-MM-DD), `confidence` (`high` | `medium` | `low`). Exemplars also need `answers_brief` (the brief id) and `format_valid` (true/false).
- Put the **raw file content** between the markers: no code fences, no commentary inside a block.
- `.jsonl` files: one JSON object per line, no trailing commas, no comments.
- If you run out of room, end the message with `[PART k of n]` and continue when I say `next`. Never leave a block half-written; stop at a block boundary.
- Your last message must contain `=== FILE: <master-id>/MANIFEST.json ===` listing every file, counts per kind and set, deviations from this request, and the sources you used with URLs and retrieval dates.

## 3. Folder layout and quantities (every master, unless its section says otherwise)
```
<master-id>/exemplars/<id>.<ext>          10 to 12 gold deliverables (set: train), each answering a dev brief
<master-id>/briefs/dev.jsonl              15 dev briefs
<master-id>/briefs/holdout.jsonl          10 holdout briefs (no exemplars)
<master-id>/critiques/pairs.jsonl         10 critique pairs
<master-id>/critiques/<id>.weak.<ext>     the flawed version, as a weak or raw model would write it
<master-id>/critiques/<id>.strong.<ext>   the corrected professional version
<master-id>/recipes.md                    2,500 to 5,000 words of concrete, copy-safe recipes and worked examples
<master-id>/standards.md                  up to 1,500 words: the professional standards you researched, with source URLs
<master-id>/pitfalls.md                   30 to 60 specific failure items: symptom, cause, fix
<master-id>/gap-notes.md                  honest limits (R7)
<master-id>/MANIFEST.json
```
**Brief schema** (`briefs/*.jsonl`): `{"id":"<prefix>-dev-01","title":"...","text":"Build me the best <thing> for my project <Name>. <realistic client context, constraints, audience>","focus":"retrieval keywords","difficulty":"easy|medium|hard","tags":["..."],"notes":"..."}` plus any master-specific fields named in its section. Holdout ids use `<prefix>-test-01`.
**Critique pair schema** (`critiques/pairs.jsonl`): `{"id":"<prefix>-c01","brief_id":"...","weak_file":"critiques/<id>.weak.<ext>","strong_file":"critiques/<id>.strong.<ext>","defects":[{"what":"...","why_it_matters":"...","fix":"..."}]}`. Defects must be real and verifiable in the weak file.

## 4. Where we are weakest (measured pilot results; use this to aim your effort)
Compliance score of each master's deliverables, mean of 3 test briefs: raw Haiku / trained Haiku / raw Sonnet.

| Master | Raw Haiku | Trained Haiku | Raw Sonnet | What it means |
|---|---|---|---|---|
| Product | 38% | 80% | 40% | big gain; push the ceiling and widen coverage |
| Marketing & SEO | 85% | 99% | 84% | strong; harden honesty and substantiation |
| Research | 81% | 89% | 85% | modest gain; grounding discipline is the gap |
| Backend & API | 49% | 53% | 43% | **weakest**: all models fail often |
| Prompting | 72% | 72% | 78% | **no gain**: exemplars and harder briefs needed |
| QA & Testing | 98% | 97% | 90% | near ceiling: needs harder material |
| Frontend | 96% | 98% | 99% | near ceiling: needs harder interactions |
| UI/UX | 66% | 99-100% | 65% | compliance solved; **visual polish and defects** are the gap |
| Game Building, Script Writing, Content Creation, Image Prompting | not yet measured | | | new masters: need everything |

---

# PART B: THE 12 MASTER SECTIONS (paste ONE per conversation)

## B1. UI/UX Master (master-id: `design`, brief prefix `ui`)
**Deliverable the agent produces:** ONE self-contained HTML file (inline CSS and minimal inline JS; no external fonts, CDNs, images or network requests; inline SVG is fine), responsive at 375, 768 and 1280 px, with light and dark themes via CSS custom properties.
**Gap:** a small model's pages are accessible and consistent but look plainer than a strong raw model's. Blind judges preferred pages with a live-preview hero card, branded headline, real icons, strength meters and richer tables. Our own pages also show defects: errors visible on load, icon-only buttons without names, orphaned last words in headlines, overlapping or clipped text, broken-looking icons, sign-up forms pushed below the first mobile screen.
**Produce:**
- **Exemplars (12, each at most 22 KB):** 4 landing pages with a live-preview hero; 3 mobile-first sign-up/onboarding flows with the form first; 2 dashboards with a filterable table and a create form (validation errors appear only after interaction); 3 others (pricing, settings, checkout, empty and error states). Each must have design tokens in `:root`, hover/focus/active/disabled states, real specific copy, accessible semantics, and look genuinely premium.
- **Briefs:** new, varied industries and tones; add the field `"page_type":"landing|auth|dashboard|pricing|settings|checkout|other"`.
- **Critiques:** the weak page is the generic AI page (flat hero, stock gradient, placeholder stats, tiny targets); defects must be concrete.
- **recipes.md:** craft recipes with copy-safe snippets: hero treatments (including a live-preview card), brand colour and gradient use, depth and shadow scales, rhythm and density, table and form polish, mobile patterns, microcopy, empty/error/loading states, dark theme.
- **Also deliver** `design/exemplars/_icons.svg`: a sprite of 40 original CC0 icons (24x24, stroke-based) with ids, usable inline.
- **pitfalls.md:** a defect catalogue for the issues named in "Gap" plus anything else you find.

## B2. Prompting Master (master-id: `prompting`, prefix `pr`)
**Deliverable:** ONE Markdown file containing a production-quality system prompt for a described product task, with its few-shot examples and an output schema.
**Gap:** no measured gain (72/72/78). We need gold prompts and harder, more varied briefs.
**Produce:**
- **Exemplars (12):** gold prompts for varied tasks: structured extraction, classification, support triage, code review, tutoring, tool-using agent, retrieval-grounded answerer, constrained summariser, content moderation, multilingual handling. Each has role, goal, inputs with `{{variables}}`, untrusted data separated by delimiters, an output JSON schema, few-shot examples that validate against the schema, edge cases (empty, malformed, adversarial), refusal and uncertainty rules, and prompt-injection defence.
- **Briefs:** add the field `"functional_tests":[{"variables":{"...":"..."},"expect":{"field":"expected value"}}]` with 5 hand-verified cases per brief (include adversarial and edge inputs).
- **Critiques:** weak prompts (vague, contradictory, no schema, injectable, over-long) versus strong.
- **recipes.md:** structured-output patterns, injection-defence patterns with examples, evaluation-driven iteration, few-shot selection, long-context handling.

## B3. Backend and API Master (master-id: `backend-api`, prefix `ba`)
**Deliverable:** ONE OpenAPI 3.1 YAML document for a described product.
**Gap:** lowest scores (49/53/43): models fail often. Our checker uses the stock Spectral OpenAPI ruleset plus design review and validates every example against its schema.
**Produce:**
- **Exemplars (12, each at most 40 KB):** gold OpenAPI documents across domains: hotel booking, invoicing, inventory, messaging, scheduling (no personal health data), logistics, IoT telemetry, marketplace payouts, learning platform, ticketing, subscriptions, partner webhooks. Each must be valid, lint-clean under the stock Spectral `spectral:oas` recommended rules (reason about each rule, or run Spectral if you can), have examples that validate against their schemas, unique operationIds, descriptions everywhere, standard problem-details errors (RFC 9457), cursor pagination, idempotency keys on unsafe POSTs, ETag/If-Match where relevant, auth schemes, 429 with rate-limit headers, webhooks where relevant, a versioning strategy, consistent naming.
- **Critiques:** weak documents carrying 8 to 15 realistic defects that AI-written specs actually have, versus strong.
- **Also deliver** `backend-api/spectral-fixes.md`: the 40 most common Spectral violations AI-written OpenAPI triggers, each with the exact fix.
- **recipes.md:** reusable components (Problem schema, pagination parameters and envelopes, rate-limit headers, idempotency, webhook signing).

## B4. QA and Testing Master (master-id: `qa-testing`, prefix `qa`)
**Deliverable:** ONE Node test file (ES module, `node:test` and `node:assert`) that imports `./subject.mjs`.
**Gap:** near the ceiling (97%), so we need **harder** material to raise it and to expose real differences.
**Produce:** for **12 subjects**, three files each (this replaces the generic exemplar layout):
- `exemplars/<id>.subject.mjs`: a pure, deterministic ES module of 40 to 150 lines (no I/O; time and randomness passed in). Domains: pricing and discounts, input validation, business days and dates, parsers, state machines, rate limiter, text formatting, money and rounding, pagination, permissions, scheduling conflicts, unit conversion.
- `exemplars/<id>.mutants.json`: at least 15 mutants as `[{"id","description","find","replace"}]` where `find` is an exact, unique substring of the subject and `replace` changes behaviour in a way a good test should catch. Every mutant must be individually killable.
- `exemplars/<id>.reference.test.mjs`: a reference suite that passes on the original and kills 100% of the mutants.
Briefs reference subject ids. Critiques: weak test files (weak assertions, order dependence, sleeps, over-mocking, snapshot-only, missing boundaries) versus strong. recipes.md: boundary analysis, equivalence partitions, property-based ideas, mutation-minded design, with worked examples.

## B5. Frontend Engineering Master (master-id: `frontend-eng`, prefix `fe`)
**Deliverable:** ONE self-contained HTML file with inline CSS and JavaScript implementing an interactive component.
**Gap:** near the ceiling (98%); we need harder interaction briefs and gold implementations.
**Produce:**
- **Exemplars (12, each at most 25 KB):** combobox, listbox, tabs, menu button, tree view, date picker, drag-to-reorder with a keyboard alternative, toast queue with live regions, accordion, slider, modal with nested focus trap, data grid, keyboard-navigable infinite list. Follow the WAI-ARIA Authoring Practices keyboard maps exactly; correct focus management; no console errors; no layout shift.
- **Briefs:** add `"interactions":[{"name":"...","steps":[{"do":"press|click|type|focus|tab","target":"CSS selector or role and name","key":"ArrowDown|Enter|Escape|Home|End|<text>"}],"expect":[{"target":"...","attr":"aria-expanded","equals":"true"},{"target":"...","visible":true},{"focused":"<selector>"}]}]` that a scripted browser can run deterministically.
- **Critiques, recipes.md (keyboard maps per pattern, focus management, performance), pitfalls.md.**

## B6. Research and Analysis Master (master-id: `research-analysis`, prefix `ra`)
**Deliverable:** ONE Markdown research brief answering a question using **only** a provided source packet, with citations.
**Gap:** 81/89/85; the weakness is grounding discipline (unsupported claims, ignoring conflicts, over-claiming).
**Produce:**
- **Briefs (these carry the packets):** each has `"question"`, `"packet":[{"id":"S1","text":"60 to 150 words"},...6 passages]`, and `"answer_key"` (hidden from agents): which passages are `strong`, which two `conflict` and how to reconcile, which is `weak` (anecdotal, tiny sample, outdated), which is `irrelevant`, the numbers and dates that appear, and what must be hedged. Passages are authored by you (fictional but realistic) or are real public-domain/CC-BY text with accurate verbatim quotes and attribution. 12 dev and 10 holdout across varied fields.
- **Exemplars (12):** gold briefs starting with the line `Brief: <id>`, then Question, Method, Findings (every claim cited `[S#]`, quotes verbatim, numbers matching), Conflicts and how resolved, Limitations, Conclusion; weak source down-weighted, irrelevant source ignored.
- **Critiques:** weak briefs (invented citation, over-claim, ignored conflict, quote paraphrased as verbatim) versus strong. recipes.md: grounded-synthesis method, hedging language, handling conflicts.

## B7. Product Management Master (master-id: `product-management`, prefix `pm`)
**Deliverable:** ONE Markdown product requirements document (PRD).
**Gap:** large gain already (38% to 80%); push the ceiling and widen coverage.
**Produce:**
- **Exemplars (12):** gold PRDs across contexts: B2B SaaS feature, consumer app, two-sided marketplace, internal tool, API or platform, hardware-adjacent, regulated domain (no legal advice), growth experiment, migration or deprecation, AI-powered feature with evaluation criteria. Each separates problem from solution, names user segments, lists goals and explicit non-goals, numbers requirements (R1...) each with Given/When/Then acceptance criteria, sets metrics with baseline, target and time window, traces goals to requirements, lists risks with mitigations, assumptions, dependencies, open questions, a rollout and rollback plan, privacy and accessibility considerations, and uses measurable language.
- **Briefs** with realistic constraints and incomplete information. **Critiques** (weak PRDs). **recipes.md:** writing testable requirements, metric design, prioritisation frameworks with worked examples.

## B8. Marketing and SEO Master (master-id: `marketing-seo`, prefix `ms`)
**Deliverable:** ONE self-contained HTML landing page (copy plus on-page SEO).
**Gap:** strong already (99% trained); the weakness is honesty: invented numbers and superlatives.
**Produce:**
- **Exemplars (12, each at most 20 KB):** varied products. Each has a title tag and meta description of proper length, one h1 containing the primary keyword, a clean heading hierarchy, valid JSON-LD, canonical and Open Graph tags, alt text, one clear primary call to action above the fold, benefit-led copy at about grade 8 to 10 reading level, and claims that are either backed by the brief's fact sheet or non-superlative. No invented statistics.
- **Briefs:** add `"primary_keyword"`, `"audience"`, `"fact_sheet":[{"id":"F1","text":"..."}]` (only these facts may be used).
- **Critiques:** weak pages (keyword stuffing, invented numbers, superlatives, buried CTA). recipes.md: copy frameworks, CTA patterns, substantiation patterns, schema.org patterns.

## B9. Game Building Master (master-id: `game-building`, prefix `gb`) (NEW)
**Deliverable:** ONE self-contained HTML5 game (canvas or DOM, inline code only, at most 30 KB).
**Mandatory testability convention** (so a robot can play it): the page must expose `window.__game = { status, score, restart }` where `status` is `'ready' | 'playing' | 'paused' | 'won' | 'lost'`, `score` is a number, and `restart()` resets the game; support `?seed=123` in the URL for a deterministic random generator; start with Space, Enter or a click; arrow keys or WASD to move; P pauses; R restarts; visible instructions; on-screen touch buttons; a `requestAnimationFrame` loop with delta-time (speed independent of frame rate); respects `prefers-reduced-motion`; no console errors; a focusable canvas with an `aria-label`; the score in an `aria-live` region.
**Produce:**
- **Exemplars (10):** arcade dodger, breakout-style, snake-like, memory match, 2048-like puzzle, endless runner, tower-defence-lite, typing game, minesweeper-like, space-shooter-lite. Each has a win or lose condition reachable with scripted inputs within 30 seconds given the seed.
- **Briefs:** add `"playthrough":{"inputs":[{"t_ms":0,"key":"Space"},{"t_ms":400,"key":"ArrowLeft"}],"expect":{"status_by_ms":{"30000":"won|lost"}}}` describing a deterministic scripted run.
- **Critiques:** weak games (no restart or pause, speed tied to frame rate, no touch, memory leaks, no terminal state). recipes.md: loop and collision patterns, game feel, difficulty curves, accessibility.

## B10. Script Writing Master (master-id: `script-writing`, prefix `sw`) (NEW)
**Deliverable:** ONE screenplay in Fountain format (plain text, `.fountain`).
**Produce:**
- **Exemplars (10, each 1 to 6 pages):** original scripts: drama, thriller, comedy, sci-fi, horror-lite, documentary-style, animation, advertising spot, explainer video, short film. Correct Fountain syntax (title page metadata, `INT.`/`EXT.` scene headings, character cues, parentheticals, transitions, forced elements), consistent character names, prop and location continuity, clear visual action, subtext, a goal in every scene, balanced dialogue and action. Original work only: no imitation of copyrighted screenplays or a living writer's style.
- **Briefs:** add constraints: `"pages"`, `"characters"`, `"locations"`, `"genre"`, `"tone"`, and a required prop, line or turn.
- **Critiques:** weak scripts (on-the-nose dialogue, characters who know too much, formatting errors, vague action) versus strong.
- **recipes.md:** Fountain formatting guide, scene construction, dialogue craft, structure beats (say clearly that beat positions are heuristics). **pitfalls.md:** the clichés and tics of AI-written scripts (overused names and phrases).

## B11. Content Creation Master (master-id: `content-creation`, prefix `cc`) (NEW)
**Deliverable:** ONE Markdown content pack for one brief: a blog post, a LinkedIn post (at most 3,000 characters, hook of at most 210 characters before the fold), an X thread (every post at most 280 characters, numbered 1/n), a newsletter blurb, a 60-second video script (about 150 words per minute), and a meta description.
**Produce:**
- **Briefs:** add `"audience"`, `"tone"`, `"cta"`, and `"fact_sheet":[{"id":"F1","text":"..."}]`; claims in the pack may use only these facts. End each pack with a line `Facts used: F1, F3`.
- **Exemplars (12):** gold packs with strong hooks, plain language, inclusive wording, no invented statistics, a clear call to action, each platform's conventions respected.
- **Critiques:** weak packs (generic hooks, invented stats, wall-of-text, wrong platform conventions) versus strong. recipes.md: hooks, story structures, repurposing one idea across platforms, plain-language and inclusive writing. Cover sourcing discipline and what to do when the fact sheet is thin.

## B12. Image Prompting Master (master-id: `image-prompting`, prefix `ip`) (NEW)
**Deliverable:** ONE JSON prompt pack (a brand and 4 to 8 image specs). Schema:
`{"brief_id":"","brand":{"name":"","palette":["#hex"],"style_tokens":["..."],"avoid":["..."]},"images":[{"id":"","purpose":"","aspect_ratio":"16:9","width":1344,"height":768,"positive_prompt":"","negative_prompt":"","model_hints":{"family":"sdxl|flux|generic","steps":30,"cfg":6,"sampler":""},"alt_text":"","usage_note":"","safety_notes":""}],"series_consistency_notes":""}`
**Produce:**
- **Exemplars (12):** gold packs across brand and use-case variety: product shots, hero illustrations, icon sets, social banners, packaging concepts, editorial illustration, game asset concepts, UI backgrounds, infographic styles, architecture concepts. Each image states subject, setting, lighting, composition, medium or lens, and palette (hex drawn from the brand palette); positive and negative prompts that do not contradict; width and height as multiples of 64 matching the aspect ratio; alt text of 80 to 150 characters; a usage and licence note; shared style tokens so the set looks like one series. **No living-artist style imitation, no real people, no trademarks.** Mark `model_hints` as hints, not guarantees.
- **Briefs:** include the brand palette, audience and placement. **Critiques:** weak packs (vague adjectives, keyword soup, contradictions, artist names, no negatives) versus strong.
- **recipes.md:** prompt anatomy, weighting-syntax cautions, negative prompts, series consistency, text-in-image advice, inpainting and upscaling workflows. Be explicit about what is model-specific and unverified.

---

# FINAL SELF-CHECK (do this before your last message)
- Every block follows the delivery protocol exactly and nothing is half-written.
- Every exemplar answers a dev brief; no exemplar answers a holdout brief; holdout briefs differ in scenario and wording from dev briefs.
- Nothing is copied, nothing is a placeholder, every URL and quote is real or marked unverified.
- `MANIFEST.json` lists every file with counts and every deviation from this request.
