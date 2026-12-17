# Playbook: how a senior frontend architect writes the plan

The plan answers five questions in order: who uses this, on what device and network, and what must be fast; how each route is rendered; what the component structure is; who owns each piece of state; and how the result stays fast, accessible and tested. Do the stages in order. Choosing a state library before you have listed the state is how plans go wrong.

## Stage 1: Read the brief for constraints and numbers
1. Extract users, devices, browsers, network quality, traffic shape, team size and skills, existing stack, hosting, deadline and any regulation.
2. Copy every measured number (field LCP, INP, CLS, bundle sizes, error rates) exactly. These are facts; everything else you add is a target or estimate.
3. Mark conflicts, for example "must support IE11" with "use the latest framework", or "rebuild in 6 weeks" with "migrate 40 screens".

## Stage 2: Set quality targets
1. Write at least 5 QT rows with numbers and sources.
2. Performance: LCP at most 2.5 s, INP at most 200 ms and CLS at most 0.1 at the 75th percentile, segmented by mobile and desktop. Tighten these when the brief gives a reason.
3. Accessibility: WCAG 2.2 Level AA unless the brief requires more.
4. Browser support: a concrete list or a policy, such as "last 2 versions of Chrome, Edge, Firefox and Safari, plus iOS Safari 16 or later".
5. Delivery: the team, the deadline, and the bundle or hosting limit.

## Stage 3: Choose rendering per route, not per app
1. List 4 to 10 route groups.
2. Use this decision rule:
   - public and SEO-relevant, same for everyone: SSG or ISR;
   - personalised and needed for first paint: SSR with streaming;
   - deep, interactive and behind login, where SEO is irrelevant: CSR inside a server-rendered shell;
   - must work offline: an installed app shell with a local store.
3. Pick one framework that supports the chosen modes and the team's skills. Name the real product; do not invent version numbers.

## Stage 4: Draw the component tree
1. Start from the primary route. Typical layers are Layout, Page, Feature, Shared and Primitive.
2. Give every component one responsibility. A component that fetches data, owns three kinds of state and renders a table is three components.
3. Draw the Mermaid tree with CMP IDs and keep the table in step. Aim for 10 to 25 components; collapse primitives into a design-system node if needed.
4. In server-component frameworks, push "use client" boundaries down to the leaves that need interactivity.

## Stage 5: Assign state ownership
1. List every piece of state the primary journeys touch: form fields, filters, selections, session, feature flags, server entities, drafts.
2. Classify each one:
   - **URL:** shareable or back-button-relevant (filters, tabs, pagination, selected item).
   - **Server cache:** owned by the server, so fetch and cache it; never copy it into a global store.
   - **Shared:** genuinely cross-cutting client state (session, theme, cart before checkout, an open command palette).
   - **Local:** everything else, as close to the component that uses it as possible.
3. Write the owner and the single source of truth. Two sources of truth for one fact is a design bug.

## Stage 6: Plan data fetching
1. For each DQ, decide where it runs (server, client or build), its cache key, its stale time and what invalidates it.
2. Kill waterfalls: start parallel requests at the route level, or fetch on the server.
3. For each mutation, choose optimistic updates only when rollback is cheap and failures are rare. Say what is invalidated.
4. Design loading (skeletons sized to the final layout, to protect CLS), empty and error states, plus a retry policy.

## Stage 7: Set and break down the performance budget
1. Split the LCP target into its four phases: TTFB, resource load delay, resource load duration and element render delay. Check that they sum to at most the target.
2. Budget JavaScript for the primary route by chunk (framework, router, page, shared UI, third parties), and check the total.
3. Tie each technique to a PB ID: preloaded LCP image with fetch priority, responsive images, font display strategy, route-level code splitting, deferring third-party scripts, and breaking up long tasks for INP.
4. Enforce the budget: a bundle-size check in CI, lab tests on a throttled mobile profile, and field monitoring with the web-vitals library or an RUM tool.

## Stage 8: Accessibility and testing
1. Write at least 8 AX rows against real WCAG 2.2 A and AA criteria, including the relevant new 2.2 criteria: focus not obscured, dragging movements, target size, consistent help, redundant entry and accessible authentication.
2. Name the WAI-ARIA Authoring Practices pattern for each complex widget.
3. Shape the test portfolio: static analysis, unit, component, integration and end-to-end, plus automated accessibility checks and manual screen-reader passes. Shares must sum to 100%, and every critical journey needs an end-to-end test.

## Stage 9: Record decisions, assumptions and questions
1. Write at least 3 ADs where a competent peer could disagree: framework, rendering mode, state library, server components, micro-frontends, styling approach.
2. Every number not in the brief becomes an assumption. Every conflict gets a chosen reading and a question to an owner.

## Stage 10: Mandatory self-review
1. Re-add the LCP breakdown and JavaScript budget tables, and check that the test shares total 100%.
2. Check that the summary's LCP, INP and CLS values match the PB rows, and that it names three AD IDs that exist.
3. Check that the diagram and the component table hold the same CMP set, and that every ID referenced is defined.
4. Check that every state item has a valid category and owner, and that no fact has two sources of truth.
5. Check every WCAG number against the 2.2 list (no 4.1.1).
6. Check headings, word count and the absence of HTML and placeholders.
