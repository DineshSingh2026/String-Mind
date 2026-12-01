/**
 * Published results. Every figure here is copied from a test report in the repository; nothing is rounded up or
 * invented. Keep the source note next to each figure. If a report changes, change it here too.
 *
 * FT   = tools/master-data/final-test/results/SUMMARY.md   (3-master test, 29 Nov 2026, plan fixed before any run)
 * ECON = tools/master-data/pilot/reports/economics-print.html   (7-master pilot, 28 Nov 2026)
 * PILOT= tools/master-data/OPUS_DATA_REQUEST_PROMPT.md §4   (per-master pilot compliance table)
 * UIR  = tools/master-data/bench/out/final-report-print.html   (UI/UX pilot, 27 Nov 2026)
 * LOOP = docs/API.md lines 69–71 + commit c7bb5ef (self-improvement loop rules)
 * TOK  = tools/master-data/masters/token-efficiency/README.md lines 3 and 51
 */

export const MODELS = { trained: 'Trained Claude Haiku 5.5', rawSmall: 'Raw Claude Haiku 5.5', rawLarge: 'Raw Claude Sonnet 5.5' } as const; // FT §2 "Models actually used"

/** Head-to-head, mean checker score out of 100 (3 briefs per master, one run each). Source: FT §1 table. */
export const HEAD_TO_HEAD = [
  { master: 'Backend & API', rawHaiku: 47.7, trained: 80.7, sonnet: 62.7, record: '2 wins, 1 tie' },        // FT §1 row 1
  { master: 'Product Management', rawHaiku: 43.0, trained: 90.3, sonnet: 38.0, record: '3 wins' },          // FT §1 row 2
  { master: 'Research & Analysis', rawHaiku: 87.3, trained: 89.3, sonnet: 80.3, record: '3 wins' },         // FT §1 row 3
] as const;

/** Every brief (27 of 27 runs reported, none rerun). Source: FT §2. */
export const BRIEFS = [
  { master: 'Backend & API', brief: 'Hotel booking', rawHaiku: 42, trained: 67, sonnet: 67 },
  { master: 'Backend & API', brief: 'Invoicing', rawHaiku: 38, trained: 83, sonnet: 54 },
  { master: 'Backend & API', brief: 'Inventory', rawHaiku: 63, trained: 92, sonnet: 67 },
  { master: 'Product Management', brief: 'Lead-time quotes', rawHaiku: 39, trained: 93, sonnet: 39 },
  { master: 'Product Management', brief: 'Clinic no-shows', rawHaiku: 36, trained: 89, sonnet: 25 },
  { master: 'Product Management', brief: 'Commuter ride-share', rawHaiku: 54, trained: 89, sonnet: 50 },
  { master: 'Research & Analysis', brief: 'Bike lanes', rawHaiku: 83, trained: 88, sonnet: 79 },
  { master: 'Research & Analysis', brief: 'Code review', rawHaiku: 96, trained: 92, sonnet: 79 },
  { master: 'Research & Analysis', brief: 'Cover crops', rawHaiku: 83, trained: 88, sonnet: 83 },
] as const;

export const RECORD = { briefs: 9, wins: 8, ties: 1, losses: 0 } as const; // FT §1: "8 wins, 1 tie" against raw Sonnet

/** Cost. Source: FT §1 bullet 4 and §4a ("All three / Raw Sonnet": money +87% measured, tokens −53% measured). */
export const COST = {
  savingPct: 87,          // FT §4a: money saved, trained Haiku vs raw Sonnet, all 9 tasks, measured
  leanSavingPct: 94,      // FT §4a: lean estimate
  moreTokensPct: 53,      // FT §4a: trained Haiku used 53% MORE tokens than raw Sonnet (measured)
  byMaster: [             // FT §4a: money saved vs raw Sonnet, measured
    { master: 'Backend & API', pct: 84 },
    { master: 'Product Management', pct: 91 },
    { master: 'Research & Analysis', pct: 89 },
  ],
} as const;

/** 7-master pilot. Source: ECON ("84% standards compliance against 74% for raw Sonnet, at $0.0146 against $0.1581 per deliverable: about 11× cheaper"). */
export const PILOT = {
  date: '28 Nov 2026', masters: 7,
  trainedCompliance: 84, sonnetCompliance: 74,      // ECON
  trainedCost: '$0.0146', sonnetCost: '$0.1581', times: 11, // ECON: per deliverable, measured
  untrainedPremiumPct: 44,                           // ECON: trained costs ~44% more than the same model untrained
  noUplift: ['Prompting', 'QA & Testing', 'Frontend'], // ECON / PILOT: "No measurable uplift"
} as const;

/** A real paid TEST course per master: pre-test → post-test, platform verdict. Source: FT §3. */
export const COURSES = [
  { master: 'Backend & API', pre: 54, post: 75, verdict: 'Measured improvement' },
  { master: 'Product Management', pre: 36, post: 93, verdict: 'Measured improvement' },
  { master: 'Research & Analysis', pre: 75, post: 83, verdict: 'No clear change' },
] as const;

/** UI/UX pilot. Source: UIR ("raw 66% → trained 100% … In a blind visual review the trained page lost 13 of 15 pairs"). */
export const UIUX = { rawCompliance: 66, trainedCompliance: 100, runs: 9, blindLost: 13, blindPairs: 15 } as const;

/** Self-improvement loop: rules, not results. Source: LOOP. No measured cycle result is published here. */
export const LOOP_RULES = [
  'A new version goes live only when it beats the live version on problems it never saw.',
  'It must gain at least 5 points, win more than it loses, and drop no other subject by more than 5.',
  'On its own experience, 40% of the cases are held back: never practised, never shown during the cycle.',
  'It pauses itself after two cycles without a gain. Only the agent’s written rules change, never the model.',
] as const;
