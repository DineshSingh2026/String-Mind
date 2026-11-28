# Research & Analysis Master (`research-analysis`)

Status: built, validated on one weak and one strong sample; no model pilot run yet.

## Task
Grounded research. Each brief embeds a research question and a SOURCE PACKET of six numbered passages [S1]..[S6]: two credible sources that conflict, one weak source (blog, brochure, undated, no method), one irrelevant source, plus supporting sources. The agent writes a Markdown brief (Brief line, Question, Method, Findings, Limitations, Conclusion) using only the packet. Truth cannot be checked offline, so the checker measures fidelity to the packet, not correctness of the world.

The passages are authored illustrative evidence (not real studies), so the checker knows the full evidence base. 9 briefs in 9 domains: 3 `test`, 3 `test2`, 3 `practice`. `packets.mjs` is the single source of truth; `node build-config.mjs` regenerates `master.config.json` from it.

## Run
```
node tools/master-data/masters/research-analysis/score-one.mjs <brief.md>
node --test tools/master-data/masters/research-analysis/checks.test.mjs
node tools/master-data/build-pack.mjs --domain research-analysis
```
The brief is identified from the first line `Brief: <id>`; if missing, the checker falls back to passage-overlap detection and fails the `brief-id` check.

## Checks (24; 14 taught, 10 held-out = 42%)
Taught: five sections in order; brief id; 75%+ of claim sentences cited; all ids exist and no author-year/URL inventions; quotes verbatim; numbers/dates in claims appear in the cited passage; conflict acknowledged (both ids + contrast marker in one paragraph); weak source attributed or hedged; irrelevant source not relied on; set-aside sources named in Method/Limitations; substantive Limitations with hedges; 300-800 words; 10-26 words per sentence; question restated.
Held-out: uses a verified quote; 3+ distinct sources in Findings; no stray numbers anywhere; Limitations cite a source; no overclaim words; no single source over 60% of citations; lexical support of claims (heuristic); no claimed outside research; conclusion grounded and hedged; Flesch-Kincaid grade at most 15 (heuristic).

## What the checks do NOT measure
- Truth or real-world correctness beyond the packet (the packet itself is authored).
- Insight, synthesis quality, relevance of what was chosen to report, or whether a conclusion is the best reading of the evidence.
- Whether a cited passage actually supports the claim's meaning: only quotes, numbers and word overlap are checked, so a fluent misreading with matching words can pass, and a correct paraphrase with different vocabulary can lose lexical-support points.
- Sentence-level claim detection, weak-source attribution, hedging and overclaim detection are regex heuristics; false positives and negatives occur.
- Derived numbers (sums, differences) fail by design unless the agent avoids them.

## Pack and data honesty
The data is thinner than for other masters and none of it is a corpus of graded research briefs. The pack (8 documents, 0.93 MB, 365 files) compiles The Turing Way (research practice, ethics, communication, reproducibility; some MyST directive residue like `:::` remains), GPT-Researcher docs (agentic research method, report prompts, benchmarks) and STORM (pre-writing and cited generation). QASPER (`sample.jsonl`) is not compiled because build-pack.mjs only transforms md/html; peS2o failed to fetch (HTTP 501). Most guidance on source evaluation and calibrated writing therefore lives in the authored playbook rather than in retrieved material.

## Validation
Weak sample (`samples/weak.md`): 5/24 (21%). Strong sample (`samples/strong.md`): 24/24 (100%). Single-fault variants of the strong sample (invented id, altered quote, altered number, irrelevant source cited, weak source asserted, conflict dropped) each fail the intended check (see checks.test.mjs). Samples exist only for `bike-lanes`.
