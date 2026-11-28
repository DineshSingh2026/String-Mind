# Prompting Master (`prompting`)

Status: built, validated on synthetic samples; no model-based pilot run yet.

Deliverable: one Markdown file holding a production system prompt (role, goal, `{{variables}}`, instructions, JSON output schema, constraints, edge cases, few-shot examples, injection defence).

## Run
```
node tools/master-data/masters/prompting/score-one.mjs <prompt.md>
node --test tools/master-data/masters/prompting/checks.test.mjs
node tools/master-data/build-pack.mjs --domain prompting
```
Validation: samples/weak.md scores 5/24 (21%), samples/strong.md 24/24 (100%).

## Checks (24; 16 taught, 8 held-out; all deterministic, no model, no network)
Taught: role, goal, inputs section, output-format section, constraints, edge cases, uncertainty/refusal, example count, examples parse as JSON, examples validate against the JSON Schema (mini validator: type, enum, required, min/max, additionalProperties) or a template, variable consistency, delimiters around every variable, injection-defence statement, length (250-3500 words), concrete limits and enums, contradiction heuristics.
Held-out (not named in the playbook): balanced fences/tags, no leftover placeholders, ALL-CAPS ratio, average sentence length, pre-answer self-check, grounding/no-invention rule, sensitive-data handling, every output field documented.
Checks labelled "(heuristic)" use regexes on prose and can be fooled both ways.

## Briefs and functional tests
10 briefs (3 test, 3 test2, 4 practice) in master.config.json. Each has `functionalTests`: 5 `{variables, expect}` cases (dotted paths such as `findings[0].category`) for a FUTURE model-run stage that fills the variables, runs the prompt and compares key fields. Nothing runs a model today; the expected values were authored by hand and should be reviewed before use.

## What the checks do NOT measure
Whether the prompt actually makes a model behave well, factual or domain correctness of the rules, taste, tone quality, whether the injection defence really holds against attacks, and whether constraints are sensible for the product. A prompt can pass all 24 checks and still perform badly; a good prompt in an unusual style (for example no headings, non-English, non-JSON output) can fail checks. The checker assumes JSON output, English prose and `{{double_brace}}` variables, as the output instruction tells agents.

## Pack
knowledge-library/prompting/_pack: playbook plus 14 extractive documents (Prompt Engineering Guide EN pages, Anthropic and OpenAI cookbook prompt material, DSPy, promptfoo, guidance, promptbase). Not used: fka/prompts.chat and deepset prompt-injection datasets (raw JSONL, noisy under the md transform).
