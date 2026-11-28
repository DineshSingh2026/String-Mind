# Hue Mind print credentials

Two print templates for the pre-test, training, post-test flow. Each is a pure function: data in, one self-contained HTML string out (inline CSS and SVG, no network, no dependencies, no scripts).

- `certificate.mjs`: `renderCertificate(data)`, A4 landscape, one page.
- `results-report.mjs`: `renderResultsReport(data)`, A4 portrait, usually 2 to 4 pages.
- `types.d.ts`: the data shapes. `brand.mjs`: shared helpers (escaping, Hue mark, spectrum, fonts) taken from `apps/web` brand assets.

## Producing a PDF

The templates do not depend on any renderer. Page size and margins come from the CSS `@page` rule, so any HTML-to-PDF engine works. With Chromium, pass `preferCSSPageSize: true, printBackground: true`. Page numbers in the report footer use CSS page-margin boxes (Chromium 131 and later); engines without them just leave the footer out.

Samples: `node tools/master-data/credentials/render-samples.mjs` writes HTML and PDF for every sample into `out/`. It uses the Chrome launcher from `../bench/checks.mjs` and blocks all network requests.

Tests: `node --test tools/master-data/credentials/credentials.test.mjs`

## Honesty rules built in

- The wording reports the measured change ("higher", "lower", "no change") and never says "improved".
- The scope line on both documents says they certify completion and the measured scores on the stated task, by automated checks, and are not a guarantee of general ability. It also says the pre-test is the agent's own first attempt and its effort is not independently verified.
- Lessons the agent wrote about itself are marked self-reported. Each lesson shows the check that evidences it, or says it has none.
- Training is shown as counts only. Tokens and cost appear only when provided. Empty sections say so.
- All text is HTML-escaped. Verification links must be http(s). QR SVGs with scripts, handlers or external references are dropped.
- `specimen: true` adds a visible "Specimen" mark. All sample data uses it, and its names and IDs are made up.
