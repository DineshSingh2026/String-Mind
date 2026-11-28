# Marketing & SEO Master (`marketing-seo`)

Status: built, validated on one weak and one strong sample. Not yet piloted with a model (the orchestrator does that).

Deliverable the agent writes: ONE self-contained HTML landing page (copy plus on-page SEO) for a described product, a primary keyword and an audience. 12 briefs: 3 `test`, 3 `test2`, 6 `practice`. Each brief embeds its facts (with sources) and states the exact keyword, domain and goal.

## Run
```
cd tools/master-data/masters/marketing-seo
npm install                       # playwright-core only; uses Chrome at C:/Program Files/Google/Chrome/Application/chrome.exe
node score-one.mjs page.html      # brief is auto-detected from the page; or: --brief seo-inv
node --test checks.test.mjs
node ../../build-pack.mjs --domain marketing-seo   # from repo root: node tools/master-data/build-pack.mjs --domain marketing-seo
```
`scoreFile(file, { brief })` also takes `{ keyword }`. Without either, the brief is the one whose keyword occurs most in title + h1 + text (env `MARKETING_BRIEF` overrides). If no brief keyword occurs at all, the keyword checks fail, which is the truthful result.

## Checks (23: 14 taught, 9 held-out = 39%)
Taught: title length; title keyword near front; meta description length; keyword in description; exactly one h1 with keyword; heading hierarchy (>=3 h2, no skips); keyword placement (first 120 words, a subheading, closing quarter); one clear CTA above the fold (heuristic, measured in Chrome at 1280x720); image alt; valid JSON-LD (schema.org context, @type, name visible); canonical on the brief's domain; no placeholders or dead links; lang/viewport/charset; 300-1200 words.
Held-out: keyword density (3+ uses, <=1.6 per 100 words); Flesch reading ease >= 50 (computed here); Open Graph set and consistent with canonical; internal links (3+ distinct, no generic anchor text); claims substantiated (heuristic: numeric claims need a source cue or proof element, superlatives need evidence); no invented numbers (every figure above 10 must appear in the brief); benefit-led copy (heuristic: you/your vs we/our); Lighthouse-style SEO audit in headless Chrome (our own re-implementation of the relevant Lighthouse audits, not Lighthouse itself); Lighthouse-style mobile audit at 360px.

Validation: weak sample 9% (2/23), strong sample 100% (23/23); about 2.7 s per file.

## Honest limits
- Taste is subjective and the source data is thin. No licence-clear SEO textbook was available; the pack is PostHog marketing, writing and comparison-page material, Vale write-good rules, Lighthouse audit sources and GrowthBook/PostHog experimentation docs. It teaches clear, honest, evidence-led writing more than keyword tactics.
- The checks do NOT measure persuasiveness, brand voice, originality, design quality, search intent fit, real ranking potential, or whether the copy is true. Nothing here predicts rankings or conversion; that needs real traffic and A/B tests.
- Keyword rules assume an exact-match phrase; good copy that uses natural variants only will fail them by design.
- Claim, benefit-led and CTA checks are word-list and layout heuristics and can be fooled or can reject good copy. "No invented numbers" is strict: it rejects derived figures (for example a total the agent calculated) and numbers written as words are ignored.
- Readability is Flesch reading ease with a vowel-group syllable counter; it is approximate.
- Pages that link external resources are loaded offline, so such resources do not render.
- The strong sample was written by the same author as the checker, so 100% shows the checks can be satisfied, not that they generalise.
