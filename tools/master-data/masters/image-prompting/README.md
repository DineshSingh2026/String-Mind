# Image Prompting Master (`image-prompting`)

Status: built locally, not piloted, not deployed. TEXT ONLY: the deliverable is one JSON prompt pack; no image is generated or judged anywhere.

## Run
```
node tools/master-data/masters/image-prompting/score-one.mjs <pack.json> [briefId]   # briefId defaults to the pack's brief_id
node --test tools/master-data/masters/image-prompting/checks.test.mjs
node tools/master-data/build-pack.mjs --domain image-prompting
```
Programmatic: `scoreFile(file, { brief })` where `brief` is an entry of `master.config.json` (its `palette` is the reference for hex checks).

## Checks (23: 17 taught, 6 held-out = 26%)
Taught: schema, 4-8 images, unique ids, dimensions (multiples of 64, ratio within 6%), subject / setting / lighting / composition / medium-lens (keyword heuristics), palette hex drawn from the brief, negative prompt present, alt text 80-150 chars, usage + safety notes, shared style tokens (2+ per prompt), no positive/negative contradiction, no living-artist / real-person / trademark (small blocklists), model_hints ranges and flagged as unverified.
Held-out: no keyword soup, prompt length window, distinct purposes, palette balance, text-in-image caution, brand.avoid reflected in negatives.

## Sample scores
strong.json 100% (after the hints fix), weak.json 0% (both against brief `ledgerleaf-fintech`).

## Honest limits
- The source corpus is thin: only Diffusers and InvokeAI docs were licence-accepted (generative-models rejected for no licence text, DiffusionDB errored HTTP 500, Stable-Diffusion-Prompts licence unknown). Neither covers brand prompt sets, so the pack is mainly the authored playbook plus two authored extraDocs (`packs/image-prompting.extra/`), which are practitioner guidance, not extracted or verified data.
- Model-specific advice (steps, cfg, samplers, native sizes, whether a negative prompt is honoured) is UNVERIFIED; no model was run. The checker only checks that hints are in sane ranges.
- The checks do NOT measure whether a prompt produces a good image, whether a model obeys hex codes, taste, brand fit, or whether alt text is accurate to the picture. Subject, setting, lighting, composition and medium checks are keyword heuristics (they can be gamed and can miss unusual wording). Blocklists are small and cannot catch every artist, person or trademark.
- Each brief carries `palette`, `audience` and `placement` fields; the checker uses `palette`.
