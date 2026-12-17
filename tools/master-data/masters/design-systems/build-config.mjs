#!/usr/bin/env node
/**
 * Builds masters/design-systems/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/design-systems/build-config.mjs
 *
 * Briefs: the 4 dev briefs that have NO gold exemplar become the practice set; the first 6 hidden holdout briefs become test (3) and test2 (3).
 * Holdout material is read from knowledge-library/_opus/_holdout (never part of any pack). Brief inputs are appended to the brief text.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'design-systems', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'design-systems', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'design-systems', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: third parties named in the brief.
const GATES = {
  'ds-dev-06': { name: ['Sproutly'], terms: [['child', 'kid'], ['read', 'stor'], ['sticker'], ['audio', 'hear', 'speech'], ['parent'], ['gate'], ['andika'], ['tablet', 'ipad'], ['flutter'], ['tap']], deps: ['andika', 'flutter', 'illustrator', 'ipad', 'android'] },
  'ds-dev-08': { name: ['Quillstack'], terms: [['grey', 'gray'], ['blue'], ['codemod'], ['legacy', 'consolidat', 'migrat'], ['permission'], ['share'], ['dark'], ['radii', 'radius'], ['font size', 'type'], ['audit']], deps: ['codemod', 'audit', 'product engineer', 'figma'] },
  'ds-dev-10': { name: ['Nimbus'], terms: [['dark'], ['high-contrast', 'high contrast'], ['semantic'], ['hard-coded', 'hardcoded', 'hex'], ['leave'], ['approval', 'status'], ['react'], ['layer', 'alias'], ['60 component', 'component'], ['theme']], deps: ['react', 'hr', 'design-system engineer'] },
  'ds-dev-12': { name: ['Stitchwork'], terms: [['tailwind'], ['plum'], ['seller'], ['photo'], ['listing', 'list a new item', 'list an item'], ['price', 'postage'], ['buyer'], ['card', 'payment', 'checkout'], ['textile', 'handmade'], ['founder', 'two-person', 'two people']], deps: ['tailwind', 'payment', 'card'] },
  'ds-test-01': { name: ['Kestrel'], terms: [['kiosk'], ['seat'], ['boarding'], ['check-in', 'check in'], ['passenger'], ['navy'], ['coral'], ['dark'], ['large text', 'large-text'], ['print', 'download']], deps: ['kiosk', 'app', 'website', 'print'] },
  'ds-test-02': { name: ['Mapleworks'], terms: [['inspect'], ['glove'], ['sun', 'bright'], ['rain', 'wet'], ['photo'], ['defect'], ['checklist'], ['orange'], ['tablet'], ['android']], deps: ['android', 'tablet', 'camera'] },
  'ds-test-03': { name: ['Lumen'], terms: [['museum', 'gallery', 'galleries'], ['audio'], ['exhibit'], ['dim', 'dark'], ['gold'], ['black'], ['phone', 'mobile'], ['guide'], ['web app', 'web'], ['text']], deps: ['web app', 'audio', 'phone'] },
  'ds-test-04': { name: ['Copperline'], terms: [['claim'], ['upload', 'evidence'], ['broker'], ['densit'], ['copper'], ['portal'], ['car', 'vehicle'], ['back-office', 'back office'], ['insur'], ['table']], deps: ['portal', 'upload'] },
  'ds-test-05': { name: ['Saltmarsh'], terms: [['donat'], ['monthly'], ['volunteer'], ['charity'], ['lora'], ['green'], ['freelance'], ['sign-up', 'sign up'], ['wildlife'], ['gift aid', 'payment', 'card']], deps: ['lora', 'payment', 'freelance'] },
  'ds-test-06': { name: ['Gridiron'], terms: [['tv', 'television'], ['remote', 'arrow key', 'd-pad'], ['dark'], ['live', 'match'], ['green'], ['stream', 'watch'], ['focus'], ['distance', 'metre', 'meter', '3 m'], ['phone', 'web'], ['sport']], deps: ['smart tv', 'remote', 'tv'] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained design-system specification, with its user flow and interaction guidelines, as a single Markdown file of 1,500 to 5,000 words (every whitespace-separated token counts, tables included). It is a specification for designers and developers, not code: no HTML, no images, and at most 3 code blocks other than Mermaid, each at most 15 lines. Use only facts from the brief (copy brand hex values and numbers unchanged); every other number or fact goes into Assumptions or is labelled as an estimate or target.

Line 1 is "# <Product name>: Design System Specification". Line 2 is "Brief: <the brief id>". Then use exactly these "##" headings, in this order, and no other "##" headings ("###" is allowed inside a section): Executive summary; Context and goals; Colour tokens; Contrast; Typography; Spacing, radius and elevation; Component inventory; User flow; Interaction and motion; Accessibility; Token delivery and governance; Design decisions; Assumptions; Open questions; and, only if you cite real sources, References last.

Number things with two-digit IDs that start at 01 and have no gaps: G-nn goals, CR-nn contrast checks, CMP-nn components, F-nn flow steps, IR-nn interaction rules, AX-nn accessibility requirements, DD-nn design decisions. Every ID you mention must be defined. Use Markdown tables with exactly these column headers:
- Goals (at least 5): ID | Goal | Measure | Source. Measure is checkable; Source is "Brief" or "Assumption N" (N must exist).
- Primitive colours (at least 12): Token | Hex | Notes. Names are lowercase and dot-separated (color.teal.700); Hex is #RRGGBB; brief brand colours are copied unchanged and noted "Brand (brief)".
- Semantic colours (at least 12 per theme): Token | Theme | Value | Primitive | Use. Names start with color. and name a role (color.text.primary), never a colour. Value must equal the hex of the Primitive. Give every theme the brief needs (for example Light and Dark, or high contrast) the same token names, covering text, surface, border, focus, action and error and success status roles.
- Contrast (at least 10): ID | Theme | Foreground | Background | Ratio | Requirement | Result. Foreground and Background are semantic token names of that theme. Compute each Ratio from the two hex values with the WCAG 2.2 formula (relative luminance L = 0.2126 R + 0.7152 G + 0.0722 B with each channel c = s/12.92 if s <= 0.04045, else ((s + 0.055)/1.055)^2.4; contrast = (L1 + 0.05)/(L2 + 0.05), L1 the lighter), write it as N.NN:1 TRUNCATED to two decimals, never rounded up. Requirement is exactly one of "4.5:1 text (1.4.3)", "3:1 large text (1.4.3)", "3:1 non-text (1.4.11)"; Result is Pass or Fail from the unrounded ratio. Every Fail row must be followed by a sentence naming its ID and saying the pairing is not allowed or what replaces it. Every semantic token whose name contains .text. must be a Foreground at least once, and each focus token must be checked at 3:1 non-text. Use the large-text threshold only for styles of at least 24 px (or 18.66 px bold).
- Typography (at least 6): Token | Font family | Size (px) | Line height | Weight | Use. Line height is a unitless ratio, Weight is 100 to 900. Name the font stack with a system fallback, say how text scales (rem, Dynamic Type or Android sp) and that text-spacing overrides (1.4.12) do not break components. Keep body text at 16 px unless the brief justifies less.
- Spacing (at least 6, strictly increasing), Radius (at least 3): Token | Value (px) | Use. Elevation (at least 3): Token | Shadow | Use, where Shadow is a CSS box-shadow or none; say how elevation shows in dark themes.
- Components (at least 12): ID | Component | Variants | States | Min target (px) | Tokens | Pattern. States come only from: default, hover, focus-visible, active, pressed, disabled, loading, error, selected, checked, expanded, read-only, empty. Every interactive component lists focus-visible and a Min target of at least 24 (raise it for gloves, touch-first, older or young users); non-interactive ones say n/a. Tokens must exist in your tables. Pattern is a WAI-ARIA Authoring Practices pattern name (Dialog (Modal), Tabs, Combobox, Disclosure, Switch ...) or None.
- User flow: a Mermaid "flowchart TD" whose nodes are labelled "F-01 Step name", at least one error or recovery path drawn, plus the table ID | Step | Components | Success | Error or exit (at least 6 rows, Components are CMP IDs). The diagram's F IDs must equal the table's F IDs.
- Motion tokens (at least 3): Token | Duration (ms) | Easing | Use. Rules (at least 8): ID | Rule | Applies to | WCAG 2.2 SC, where Applies to is CMP IDs, a token or All and SC is a real Level A or AA criterion or n/a. Include reduced motion, focus visibility, feedback timing, error presentation, touch versus pointer behaviour, no flashing more than three times per second (2.3.1) and a pause for anything that moves on its own for more than 5 seconds (2.2.2). Never claim 2.3.3 as AA.
- Accessibility: state the target "WCAG 2.2 Level AA", then at least 8 rows: ID | Requirement | WCAG 2.2 SC | Applies to | Verified by. Cite only real Level A or AA criteria, never 4.1.1, and at least 3 criteria new in 2.2 (2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7, 3.3.8). If the brief names a law, name it with its jurisdiction and say the document is not legal advice.

Section content. Executive summary: at most 150 words; the product, users and platforms; the words "WCAG 2.2 AA"; at least 3 DD IDs with their one-line choice; the biggest risk or open question; write it last and make it agree with the body. Context and goals: users, platforms, brand inputs, team and constraints copied from the brief. Token delivery and governance: the format (for example the Design Tokens Community Group format, Style Dictionary or platform-native exports), the naming layers primitive to semantic to component, semantic versioning, deprecation, contribution and review, and who owns the system; scale it to the team size. Design decisions: at least 3, each a "### DD-nn Title" heading followed by the bullets "- Context:" (naming at least one G ID), "- Decision:", "- Rejected:" (an alternative and why) and "- Consequences:" in that order. Assumptions: a numbered list of at least 3; name any conflict in the brief and the reading you chose. Open questions: a numbered list of at least 3, each "N. Role: question ... This affects <IDs>." Every colour pairing a component uses must pass in the contrast table, or the document names the exception and its replacement. Cite only real standards and tools at their real names; never invent a version, a requirement number or a URL.`;

const config = {
  id: 'design-systems',
  name: 'Design Systems Master',
  platformDomain: 'design-systems',
  packFolder: 'design-systems',
  output: {
    ext: 'md',
    description: 'a threat model and security requirements document in Markdown for the described system',
    instruction: INSTRUCTION,
  },
  checks: {
    module: './checks.mjs',
    taught: [], heldOut: [],
  },
  retrievalBaseQuery: 'design system specification colour tokens WCAG 2.2 contrast ratio typography spacing components user flow interaction motion accessibility design tokens governance',
  briefs,
  gates: {
    _doc: 'Fairness gates (apps/scorer/src/gates.mjs). Hidden: never copied into the bundle, a prompt or an API response. "deps" is read only by the checker.',
    nameRequired: true, spread: true, minFraction: 0.6,
    briefs: GATES,
  },
};

// taught / held-out ids come from the checker itself so the two can never drift apart
const { CHECK_IDS } = await import('./checks.mjs');
config.checks.taught = CHECK_IDS.filter((c) => c.group === 'taught').map((c) => c.id);
config.checks.heldOut = CHECK_IDS.filter((c) => c.group === 'held-out').map((c) => c.id);

fs.writeFileSync(path.join(HERE, 'master.config.json'), JSON.stringify(config, null, 2) + '\n');
console.log(`briefs: ${briefs.map((b) => `${b.id}:${b.set}`).join(' ')}`);
console.log(`checks: ${config.checks.taught.length} taught + ${config.checks.heldOut.length} held-out (${Math.round((100 * config.checks.heldOut.length) / (config.checks.taught.length + config.checks.heldOut.length))}% held-out)`);
console.log(`instruction: ${INSTRUCTION.split(/\s+/).length} words`);
