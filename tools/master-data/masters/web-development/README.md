# Web Development master (`web-development`)

Helps agents build a whole multi-page website. The deliverable is one `.site` bundle: `=== PAGE: path ===` ... `=== END PAGE ===` blocks (exact wording in `master.config.json`, `output.instruction`).

Status: checker, samples, tests, briefs, pack spec and playbook are built locally. No model pilots have been run, and nothing is loaded into the platform or deployed.

## Run

```
cd tools/master-data
node masters/web-development/score-one.mjs <file.site> [--brief <id>]
node --test masters/web-development/checks.test.mjs     # several minutes: each scored site takes about 12 s
node build-pack.mjs --domain web-development
node ingest/master-lint.mjs web-development <file.site>
```

Needs local Chrome and the packages already installed in `bench/node_modules` (playwright-core, axe-core). This folder has no `package.json` of its own. `launch()` is imported from `bench/checks.mjs`.

## How it works

`bundle.mjs` parses the bundle, rejects unsafe or duplicate paths, unpacks into a new `os.tmpdir()/hm-webdev-*` folder and serves it on 127.0.0.1. The browser aborts every request to any other address. Only that run's temp folder is removed. Each page is loaded at 1280px, at 360px and with reduced motion, then the contact form is submitted empty, with a bad email and with valid values. The site checks have a 27 s deadline; checks not reached count as failures.

43 checks: 31 taught, 12 held-out (listed in `master.config.json`; labels in `labels.mjs`). The brief is taken from `--brief`, `BRIEF_ID`, the file name, or the project name in the bundle. `samples/strong.site` answers the practice brief `web-repair`.

## What the checks do NOT measure

- Visual design, taste, layout quality at desktop or mid widths, copy quality, or whether the information architecture serves the audience.
- Truth. `facts-used` looks for only three strings per brief. `no-invented-numbers` compares digits only, ignores integers up to 10, 404, 2026 and 2027, and accepts a brief number used with the wrong meaning. Invented words (awards, reviews, guarantees) are not detected. It can wrongly fail a harmless number, such as a time rewritten in 12-hour form or a numbered label above 10.
- Honest form wording: a success message that falsely says "sent" still passes.
- Full accessibility: axe reports only serious and critical violations; no screen-reader testing. Colour contrast in hover, error and open-menu states is not checked.
- Focus visibility: an outline or any box shadow counts, on up to 10 Tab stops per page; its contrast is not measured.
- Skip link: its target is checked, but the link is not activated.
- Performance: byte and DOM limits only; no Lighthouse run or Core Web Vitals.
- `css-tokens` is a text heuristic (named CSS colours are not counted). `no-secrets` and `no-placeholder` are pattern scans. `external-noopener` requires `rel` on every external link.
- `jsonld-valid` passes when there is no JSON-LD, and checks only JSON, context and type, not schema.org properties.
- Forms: only the first contact-like form is tested. Native browser validation bubbles do not count as accessible errors. Multi-step forms are not supported.
- At most 12 HTML pages are examined. WebSocket and WebRTC traffic is not intercepted by request routing, so run untrusted bundles with that in mind.

## Known issues

- One test run had a single scoring that took about 370 s. Three immediate reruns of the same input took 11-12 s, and the cause was not established. Browser start-up and shutdown have since been brought under time limits.
- Pack: `build-pack.mjs` (shared, not edited) reads YAML block-scalar descriptions (`>-` or `|`) as that literal character, so many checklist sections have a stray `>-` line and lose their one-line description. Long files are cut with `[... truncated]`. Checklist rules include some React examples.
- Pack leaves out axe-core (rule files are code and JSON) and uses only Lighthouse prose docs.
