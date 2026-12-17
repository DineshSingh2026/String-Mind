#!/usr/bin/env node
/**
 * Builds masters/frontend-architecture/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/frontend-architecture/build-config.mjs
 *
 * Briefs: the 4 dev briefs that have NO gold exemplar become the practice set; 6 of the 9 hidden holdout briefs become the
 * test (3) and test2 (3) sets. Holdout material is read from knowledge-library/_opus/_holdout (never part of any pack).
 * Brief inputs (embedded numbers) are appended to the brief text, as the master contract requires.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'frontend-architecture', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'frontend-architecture', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'frontend-architecture', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: systems or third parties a genuine data table names.
const GATES = {
  'fa-dev-06': { name: ['Tracklet'], terms: [['truck', 'map'], ['websocket'], ['alert'], ['shipment'], ['dispatcher'], ['filter'], ['leaflet', 'marker', 'cluster'], ['virtualis', 'virtualiz', 'windowing'], ['memory'], ['share', 'link']], deps: ['websocket', 'feed', 'leaflet', 'api'] },
  'fa-dev-08': { name: ['Studio Mosaic'], terms: [['crdt', 'replicated', 'yjs', 'conflict-free'], ['canvas'], ['undo'], ['offline'], ['presence', 'cursor'], ['20,000', '20000', 'spatial'], ['svg'], ['ipad'], ['board'], ['billing', 'sharing']], deps: ['sync', 'websocket', 'rest', 'api', 'billing', 'stripe'] },
  'fa-dev-10': { name: ['Recipebox'], terms: [['wordpress'], ['headless'], ['recipe'], ['pinterest', 'share'], ['photo', 'image'], ['favourite', 'favorite', 'saved'], ['rating', 'rate', 'comment'], ['isr', 'static', 'revalidat'], ['search'], ['hosting', 'budget', 'usd']], deps: ['wordpress', 'headless', 'rest', 'graphql', 'api'] },
  'fa-dev-12': { name: ['Kidsquest'], terms: [['tablet', 'android'], ['offline', 'service worker'], ['audio'], ['swahili'], ['canvas', 'game'], ['teacher', 'class'], ['personal data', 'privacy', 'first name'], ['2 gb', 'memory', 'low-end', 'ram'], ['cache', 'indexeddb', 'precache'], ['kenya', 'tanzania', 'school']], deps: ['api', 'audio', 'indexeddb', 'cache', 'class'] },
  'fa-test-01': { name: ['Bloomcart'], terms: [['shopify', 'storefront'], ['delivery', 'slot'], ['stripe', 'checkout'], ['bouquet', 'product'], ['valentine', 'peak', 'traffic'], ['card message', 'message'], ['phone', 'mobile'], ['cart', 'basket'], ['same-day', 'next-day', 'cut-off', 'cutoff'], ['edinburgh', 'shop']], deps: ['shopify', 'storefront', 'stripe'] },
  'fa-test-02': { name: ['Fleetdesk'], terms: [['graphql'], ['booking'], ['role', 'permission'], ['check-in', 'check-out', 'damage', 'photo'], ['table', 'virtualis', 'pagination'], ['bundle', 'gzip', 'code split', 'lazy'], ['branch'], ['pricing', 'fleet', 'availability'], ['tablet', 'desktop'], ['report']], deps: ['graphql', 'api'] },
  'fa-test-03': { name: ['Tradewind'], terms: [['websocket', 'feed', 'stream'], ['price', 'tick'], ['order'], ['twice', 'duplicate', 'idempot'], ['keyboard', 'shortcut'], ['layout'], ['pop-out', 'monitor', 'window'], ['chart', 'book'], ['watchlist', 'instrument'], ['latency', 'throttl', 'batch', 'frame']], deps: ['websocket', 'feed', 'api'] },
  'fa-test-04': { name: ['Learnloop'], terms: [['video', 'caption'], ['offline', 'download'], ['progress'], ['quiz'], ['screen reader', 'accessib'], ['svelte'], ['certificate'], ['employer', 'report'], ['phone', 'signal', 'mobile'], ['course', 'learner']], deps: ['video', 'api', 'cdn', 'progress'] },
  'fa-test-05': { name: ['Parishnet'], terms: [['tenant'], ['domain'], ['rtl', 'right-to-left', 'arabic', 'hebrew'], ['theme', 'colour', 'color', 'brand'], ['isr', 'revalidat', 'static'], ['cms'], ['donat'], ['language', 'i18n', 'locale'], ['calendar', 'event'], ['newsletter']], deps: ['cms', 'api'] },
  'fa-test-06': { name: ['Petpals'], terms: [['shelter'], ['filter'], ['favourite', 'favorite', 'save'], ['enquiry', 'adoption'], ['photo', 'image'], ['phone', 'mobile'], ['hosting', 'free'], ['volunteer', 'contractor', 'team'], ['login', 'auth', 'account'], ['animal', 'dog', 'cat', 'listing']], deps: ['api', 'cms', 'image', 'shelter'] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained frontend architecture, component structure and state-management plan as a single Markdown file for the product described in the brief. It is a document for a development team, not code: no images and no HTML, at most 3 short code snippets of at most 15 lines each (the Mermaid diagram does not count), 1,500 to 5,000 words, and no placeholders such as TBD or TODO. Use only facts from the brief; every target, number or constraint you add goes into Assumptions.

Line 1 is "# <Product name>: Frontend Architecture Plan". Line 2 is "Brief: <the brief id>". Line 3 is blank. Then use exactly these "##" headings, in this order, and no other "##" headings ("###" is allowed inside a section): Executive summary; Context and quality targets; Rendering strategy; Component tree; State ownership; Data fetching and caching; Performance budget; Accessibility; Testing approach; Architecture decisions; Assumptions; Open questions; and, only if you cite real sources, References (title, version or date, and a real https URL; invent nothing).

Number everything with these prefixes (two digits, starting at 01, no gaps, in order of first definition): QT-nn quality targets, RT-nn routes, CMP-nn components, ST-nn state items, DQ-nn data queries, PB-nn performance budget items, AX-nn accessibility requirements, AD-nn architecture decisions. Use Markdown tables with exactly these columns:
- Quality targets: ID | Attribute | Target | Source. Routes: ID | Route | Rendering | Data | Caching | Auth. Components: ID | Component | Kind | Responsibility | Route.
- State: ID | State | Category | Owner | Source of truth | Lifetime. Data: ID | Data | Source | Fetched on | Cache key | Stale time | Invalidated by.
- Performance budget: ID | Metric | Target | Condition | Measured by. LCP breakdown: Phase | Budget (ms). JavaScript budget: Chunk | Size (KB).
- Accessibility: ID | Requirement | WCAG 2.2 SC | Applies to | Verified by. Testing: Layer | Tool | Scope | Share of tests | Runs.

Section content. Executive summary: at most 150 words; what the product is, who uses it and on which devices and networks, the rendering approach and framework, the LCP, INP and CLS targets (the same values as the PB rows), the three most important decisions by AD ID and the biggest risk. Context and quality targets: a short paragraph on users, devices, network, team and existing stack; a list of every hard constraint in the brief; at least 5 quality targets whose Source is "Brief" or "Assumption N" and that cover performance, accessibility conformance, browser or device support and a delivery constraint. Rendering strategy: at least 4 routes, each with Rendering SSG, ISR, SSR, CSR or Native shell, chosen per route group; a paragraph that justifies each group with QT IDs; the framework as a real product (no invented versions). Component tree: a Mermaid "flowchart TD" whose nodes are CMP01, CMP02 ... and whose labels start with the hyphenated ID, for example CMP01["CMP-01 AppShell"]; a table of at least 10 components with Kind Layout, Page, Feature, Shared or Primitive and Route an RT ID or All; the diagram and the table must hold exactly the same components; for server-component frameworks say which components run on the client. State ownership: at least 8 items; Category exactly Local, Shared, Server cache or URL, all four used; the owner of Local and URL state is a CMP ID, of Shared state a named store plus the CMP ID of its provider, of Server cache state a DQ ID; one source of truth per fact and no server data copied into a client store; then a short numbered rule set for where new state goes. Data fetching and caching: at least 5 DQ rows (Fetched on Server, Client or Build; a cache key; a stale time such as 30 s or Revalidate on demand); at least 2 mutations, each optimistic or pessimistic, with rollback behaviour and the DQ IDs it invalidates; loading, empty and error states with a retry policy; how waterfalls are avoided on the primary route. Performance budget: at least 6 PB rows including LCP at most 2.5 s, INP at most 200 ms and CLS at most 0.1, each at the 75th percentile with a device class or network, and a JavaScript budget in KB; an LCP breakdown table with the four phases Time to First Byte, Resource load delay, Resource load duration and Element render delay and a Total row equal to their sum and at most the LCP target in ms; a JavaScript table by chunk with a Total row equal to the sum and at most the JavaScript PB target; techniques tied to PB IDs (images, code splitting, fonts, third-party scripts); enforcement by a CI check and field data. Label every figure not given in the brief an estimate or target; never use First Input Delay, Time to Interactive or a Lighthouse score as a target and never lazy-load the LCP image. Accessibility: WCAG 2.2 Level AA or stricter; at least 8 AX rows citing only real Level A or AA criteria (never 4.1.1) with at least 3 criteria new in 2.2 (2.4.11, 2.5.7, 2.5.8, 3.2.6, 3.3.7, 3.3.8); Applies to names CMP IDs or All; name the WAI-ARIA Authoring Practices pattern for each complex widget; if a law or procurement standard is named in the brief, name it with its jurisdiction and say the document is not legal advice. Testing approach: at least 4 layers with tool, scope and when it runs; shares as percentages summing to 100 across the layers that count tests and "n/a" for the rest; at least one end-to-end test per critical journey, naming RT IDs. Architecture decisions: at least 3, each as "### AD-nn <title>" followed by exactly four bullets in this order: "- Context:" (naming QT IDs), "- Decision:", "- Rejected:" (at least one named alternative with the reason it lost) and "- Consequences:" (cost or risk and its mitigation). Assumptions and Open questions: at least 3 numbered items each; name every conflict or gap in the brief with the reading you chose; address each open question to a role ("Product owner: ...") and name the IDs the answer could change. Every ID you mention must be defined, and the plan must respect every hard constraint in the brief or list the deviation in Assumptions.`;

const config = {
  id: 'frontend-architecture',
  name: 'Frontend Architecture Master',
  platformDomain: 'frontend-architecture',
  packFolder: 'frontend-architecture',
  output: {
    ext: 'md',
    description: 'a frontend architecture, component structure and state-management plan in Markdown for the described product',
    instruction: INSTRUCTION,
  },
  checks: {
    module: './checks.mjs',
    taught: [], heldOut: [],
  },
  retrievalBaseQuery: 'frontend architecture rendering strategy component tree state management data fetching caching Core Web Vitals LCP INP CLS performance budget WCAG 2.2 accessibility testing',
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
