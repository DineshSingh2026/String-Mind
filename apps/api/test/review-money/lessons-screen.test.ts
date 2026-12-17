// REVIEW_MONEY F6 regression: the lessons screen rejects answer skeletons for the test brief (product names, brief
// vocabulary, endpoint lists, code, large verbatim chunks) and still accepts real, general craft lessons.
import { describe, expect, it } from 'vitest';
import { getBundle, validateLessons } from '../../src/modules/master-courses/bundle.js';
import { screenLessons } from '../../src/modules/master-courses/lessons.js';
import type { Brief, MasterId } from '../../src/modules/master-courses/types.js';

const tests = (id: MasterId) => getBundle(id).briefs.filter((b) => b.set !== 'practice') as Brief[];

// General lessons as an agent would write them after practice, one per master. They must pass against EVERY test brief.
const GENERAL: Record<MasterId, string> = {
  'backend-api': `- Declare every error response (400, 401, 403, 404, 409, 422, 429) on every operation, with a shared error schema.
- Paginate every list endpoint with a cursor and document the page size limits.
- Put an Idempotency-Key header on unsafe operations that clients retry, and document rate limit headers.
- Reuse components for schemas, parameters and responses instead of repeating them.
- Give every operation an operationId, a summary and at least one example.`,
  'content-creation': `- Pick a single call to action and repeat it word for word in every piece.
- Only state facts from the fact sheet; never invent numbers, quotes or awards.
- Match the requested tone in every piece and keep sentences short and concrete.
- Respect each channel's length limits and lead with the benefit for the reader.`,
  design: `- Give every page one clear primary action and make it visually dominant.
- Check text contrast against WCAG AA and keep touch targets at 24px or more.
- Use a consistent spacing scale and a small type scale with clear hierarchy.
- Design the empty, loading and error states, not only the happy path.`,
  'frontend-eng': `- Use native elements first: real buttons, labels tied to inputs, and table headers with scope.
- Announce dynamic changes with an aria-live region and keep focus visible and in a logical order.
- Sorting must be stable and the sort state must be exposed with aria-sort.
- Never rely on colour alone, and test keyboard-only use end to end.`,
  'game-building': `- Ramp difficulty gradually and give the player a moment to read each new hazard.
- Make win and lose conditions explicit on screen, with a restart that resets all state.
- Run the game loop on a fixed timestep so speed does not depend on frame rate.
- Support keyboard controls and pause when the tab loses focus.`,
  'image-prompting': `- Lead each prompt with the subject, then composition, lighting, palette and style.
- Use the exact brand hex codes and say where each colour goes.
- State the aspect ratio for every placement and leave clear space for headline text.
- Add negative prompts for text artefacts, extra fingers and clutter.`,
  'marketing-seo': `- Put the primary keyword in the title, the H1, the first paragraph and the meta description, naturally.
- Keep the title under 60 characters and the meta description under 155.
- Add structured data that matches the visible content and answer real questions in an FAQ.
- Use one clear call to action above the fold and descriptive internal link text.`,
  'product-management': `- Start from the problem and the measurable outcome before listing features.
- Give every requirement acceptance criteria that a tester could check.
- Separate must-haves from later ideas and say what is explicitly out of scope.
- Name the risks, the open questions and the metric that proves success.`,
  prompting: `- State the role, the input variables and the exact output format first.
- For machine-read output, demand strict JSON with a schema and no prose around it.
- Cover vague, multi-part and hostile inputs with explicit fallback rules.
- Give one or two short examples and say what to do when information is missing.`,
  'qa-testing': `- Test each rule at its boundaries: just below, at and just above every limit.
- Cover invalid types, empty strings and missing fields, not only the happy path.
- Keep one behaviour per test with a descriptive name, and assert exact error messages.
- Avoid shared mutable state between tests so they can run in any order.`,
  'research-analysis': `- Answer only from the source packet and cite the passage number for every claim.
- Separate correlation from causation and call out confounders and small samples.
- Flag weak or conflicting sources instead of averaging them away.
- Say clearly what the evidence cannot answer.`,
  'script-writing': `- Open late and leave early: start each scene as close to the conflict as possible.
- Give every character a want and let subtext carry the emotion instead of stating it.
- Keep action lines short and visual, and use standard screenplay format for headings.
- End on a turn or an image that changes how the first scene reads.`,
  cybersecurity: `- Draw a trust boundary wherever privilege, ownership or network exposure changes, and give every data flow its own ID.
- Apply STRIDE to each element and write every threat as actor, action, element and consequence for a named asset.
- Rate likelihood and impact on defined 1 to 5 scales and recompute every score by hand before moving on.
- Write each requirement with shall and a measurable condition, and link it to the threats it mitigates in both directions.
- Record every assumption, name any conflict in the input, and say that a design-time analysis does not replace testing.`,
  'system-design': `- Show every calculation with numbers only and recompute it before writing the result.
- Make the summary, the tables, the diagram and the cost total agree with each other, and name every conflict in the brief.
- Give every trade-off a real rejected alternative, and give every failure a way to detect it and a recovery.
- Label throughput figures and prices as estimates to confirm, and give every open question to a named role.`,
  'devops-infra': `- Write the summary and cost last, and copy every figure from the tables.
- Make the numbers add up: stage durations to the lead-time target, cost rows to the total, the total against the budget.
- Give every rollback trigger a number, a time window and an action, and keep rollout plans pointing at triggers that exist.
- Keep secrets out of the repository and out of plain-text state, and prefer short-lived credentials to stored keys.`,
  'mlops': `- Write down the numbers, limits and conflicts from the brief first, and reuse its figures exactly.
- Make every table add up and every ID agree: a total is the exact sum of its rows and each ID is defined and used consistently.
- Say what each tool does and what would stop a bad model reaching users: a baseline, a gate, a rollback and a failure path.
- Label estimates and prices as estimates, and name any law with its jurisdiction.`,
  'design-systems': `- Compute every number from the values you wrote down, truncate rather than round, and recheck each row once the tables are final.
- Define every token, ID and component before you reference it, and make each table and diagram agree with the other.
- Where a brand colour or constraint fails a standard, keep it unchanged, limit its role and say so plainly.
- Size targets and text to the actual users, give every interactive item a visible keyboard focus state, and never rely on dragging or colour alone.`,
  'frontend-architecture': `- Choose how each route is rendered from who uses it and what must be fast, before picking a framework or state library.
- Give every piece of state exactly one owner and one source of truth, and never copy server data into a client store.
- Add up your budget tables before submitting, and use current metrics rather than outdated ones.
- Put every number not in the brief into Assumptions, name every conflict in the brief and say which reading you chose, and cite only real accessibility criteria.`,
  'database-design': `- Write the requirements and numbers down first and copy the brief figures unchanged; label everything else an estimate or an assumption.
- Make the diagram, the table list, the SQL and the access-pattern table name exactly the same tables and indexes, and give every index a job.
- Enforce rules in the database with constraints, choose the types for money and time carefully, and say which lock or isolation level prevents each conflict.
- Check that every ID you mention is defined, that sizes equal rows times bytes, and that the summary matches the body.`,
  'api-security': `- Write the summary last and make every number in it match the body.
- Every ID or scope used in one table must be defined in another, and every defined one must be used.
- Show your arithmetic and recheck it.
- Pair each rule with the layer that enforces it and the response it returns.
- Give every open question an owner and the IDs it affects.`,
  'cloud-architecture': `- Copy the brief numbers exactly and mark every other figure as assumed, then repeat it in Assumptions.
- Show your arithmetic: put the computed quantity in the cost table and check that each row multiplies out and the total adds up.
- Give every recovery time and data-loss figure a number and a unit, and make sure the stated mechanism can really deliver it.
- Use official service names of the named provider and the same name in the table and the diagram.
- Label each price as verified with a date or as unverified, and name conflicts in the brief with a recommendation and an owner.`,
  'agent-orchestration': `- Write the executive summary last and make every number in it match the body.
- Give every limit, timeout and retry as a number, and recompute every cost sum.
- Keep money, sending and publishing behind a named human approval, and never default to approve on silence.
- Use one exact spelling per role in every table, schema and diagram.
- Name conflicts and assumptions openly instead of resolving them silently.`,
  'web-development': `- Use semantic landmarks, one H1 per page and a logical heading order.
- Give every image meaningful alt text and every form control a visible label.
- Make the layout mobile first and test at narrow widths.
- Add a title and meta description to every page and keep navigation consistent across pages.`,
};

describe('F6: lessons screen keeps general lessons', () => {
  for (const [id, note] of Object.entries(GENERAL) as [MasterId, string][]) {
    it(`accepts a general ${id} lesson against every test brief`, () => {
      for (const b of tests(id)) {
        const r = validateLessons(note, b);
        expect(r, `${id}/${b.id}: ${r.reason}`).toMatchObject({ ok: true });
      }
    });
  }
});

describe('F6: lessons screen rejects answer skeletons', () => {
  const hotel = getBundle('backend-api').briefs.find((b) => b.id === 'hotel-booking') as Brief;

  it('rejects the product name of the test brief', () => {
    expect(screenLessons('Remember StayLoop needs cursor pagination everywhere.', hotel, null, [])).toMatchObject({ ok: false });
  });

  it('rejects a multi-word project name and the people of a script brief', () => {
    const ferry = getBundle('script-writing').briefs.find((b) => b.id === 'ferry-key') as Brief;
    expect(validateLessons('Give Priya a clear want in the opening scene.', ferry).ok).toBe(false);
    const table = getBundle('frontend-eng').briefs.find((b) => b.id === 'sortable-table') as Brief;
    expect(validateLessons('Next time build the Northwind People table with sticky headers.', table).ok).toBe(false);
  });

  it('rejects brief-specific vocabulary without the name', () => {
    const r = validateLessons('Model reservations, deposits and boutique hotels as separate resources.', hotel);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('vocabulary specific to a test task');
  });

  it('rejects endpoint lists', () => {
    const r = validateLessons('Ship these: /rooms /rates /availability and /reservations/{id}/cancel.', hotel);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('endpoints or file paths');
  });

  it('rejects code or file content', () => {
    const r = validateLessons('openapi: 3.1.0\npaths:\n  /things:\n    get:\n      responses:', hotel);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('code or file content');
  });

  it('rejects a large verbatim chunk of the agent\'s own deliverable', () => {
    const answer = 'The service exposes a single contract where every collection supports cursor pagination and every write accepts an idempotency key header for safe retries by partner systems.';
    const note = 'Lesson: every collection supports cursor pagination and every write accepts an idempotency key header for safe retries by partner systems.';
    const r = validateLessons(note, hotel, { answerTexts: [answer] });
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('verbatim passage');
    // the same note without that source is fine (it is general)
    expect(validateLessons(note, hotel).ok).toBe(true);
  });

  it('a brief that is not from a bundle still rejects its mixed-case product name, not acronyms', () => {
    const b: Brief = { id: 'x', set: 'test', title: 'X', text: 'Build me the best API contract for ChatBridge, a team messaging product.' };
    expect(validateLessons('Every API needs error schemas.', b).ok).toBe(true);
    expect(validateLessons('ChatBridge needs error schemas.', b).ok).toBe(false);
  });
});
