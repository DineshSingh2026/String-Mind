# Backend & API Master (`backend-api`)

Status: built and validated (checker, pack, 10 briefs). Not yet piloted with a model.

Deliverable: ONE self-contained OpenAPI 3.1 YAML document for a described product.

## Run

```
cd tools/master-data/masters/backend-api
npm install                          # once (Spectral, Ajv, yaml; installed only here)
node score-one.mjs samples/strong.yaml
node --test checks.test.mjs
# build the training pack (from repo root)
node tools/master-data/build-pack.mjs --domain backend-api
```
A scoring run takes about 12 s (mostly loading Spectral). Offline, no model calls.

## The 24 checks (16 taught in the playbook, 8 held-out)

Real tooling: Spectral with the stock OpenAPI `recommended` ruleset (`ruleset.mjs`), and Ajv 2020-12 validating every example against its schema. Everything else is structural analysis of the parsed document.

Taught: structure and `$ref` integrity; Spectral 0 errors; resource naming (plural kebab-case nouns, no verbs, camelCase path params); method/status semantics; Location on 201; RFC 9457 problem+json everywhere; error coverage per operation; pagination on lists; Idempotency-Key on POSTs; versioning; security schemes applied; 429 with Retry-After; examples present and valid; unique camelCase operationIds; descriptions; `$ref` reuse.

Held-out (not named in the playbook): ETag/If-Match concurrency; filter and sort parameters; rate-limit headers on success responses; declared, described tags; one property naming convention; tight schemas (formats, bounds, required, date-time); readOnly server fields; Spectral 0 warnings.

Samples: `samples/weak.yaml` scores 4%, `samples/strong.yaml` 100%.

## What the checks do NOT measure

- Whether the API fits the brief: missing resources, wrong domain model, or silly workflows still pass if the form is right. Nothing checks that brief nouns appear.
- Truth and taste: sensible business rules, good names beyond the heuristics, quality of descriptions (only length/presence).
- Real-world correctness: no mock server or contract tests; examples are only schema-valid, not realistic.
- Heuristics: plural test is "ends in s" with a small allowlist; verb detection is a prefix list; pagination/filter/rate-limit parameter names are matched by regex families; pagination "next member" is a name match.
- Security design depth (scopes, least privilege) and GraphQL/gRPC alternatives are not assessed. Strictness (for example 3 error responses per operation, 429 on every operation) is a house style, not a universal rule.
