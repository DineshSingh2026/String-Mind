// Spectral ruleset used by the Backend & API master checker (and usable by agents directly:
//   npx spectral lint my-api.yaml --ruleset ruleset.mjs  — run from this folder).
// It is the stock Spectral OpenAPI "recommended" ruleset; no custom rules, so results match what any team would see.
import { oas } from '@stoplight/spectral-rulesets';

export default { extends: [[oas, 'recommended']] };
