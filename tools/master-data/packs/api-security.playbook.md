# Playbook: API Security Agent

The order of work for a Secure API Specification. Each stage names the rubric criteria it serves.

## Stage 1: Read the brief and extract requirements
Read the brief twice: first list every consumer (people, apps, partners, devices, inbound callers); then list every number, sensitive data type, compliance rule, legacy system and conflict between stakeholders.

Write the requirements table straight away. Copy brief values exactly, with units, and mark them `brief`. Anything you need that the brief does not give, such as backend capacity in requests per second, gets a sensible value marked `assumed`, and the same value goes into Assumptions. Add an out-of-scope sentence. (Rubric 7, 8, 9.)

Find the conflicts now. A typical conflict is a product owner who wants less friction against a security or fraud lead who wants a control. Each must later appear as a recommendation and an open question. (Rubric 42.)

## Stage 2: Actors and trust boundaries
For each consumer, decide how it authenticates and how far it is trusted. End users and anonymous callers are untrusted. Partner systems and staff are usually partly trusted. Only internal operators with strong authentication are trusted. Name every trust boundary in one sentence, including outbound ones: if the API fetches URLs or calls partners, the fetcher or dispatcher is a boundary of its own. (Rubric 10.)

## Stage 3: Token model
Choose the flow by client type:
- Apps and browsers used by people: authorization code with PKCE (S256). Say that implicit and password grants are disabled.
- Machine-to-machine: client credentials, preferably with private_key_jwt or mutual TLS, not shared secrets.
- Open data or quota identification: API keys, with a stated reason and per-key limits.
- Inbound events from providers: signed webhooks, verified by signature, timestamp and event id.

Fill the eleven rows in order. Keep access tokens short (10 to 15 minutes), allow-list one or two signing algorithms and reject none, and name the audience. List the claims, and say which attributes, such as roles or tenant, are read from your own records rather than trusted from the token. Validation must cover signature, issuer, audience, expiry and scope. Describe refresh rotation and revocation. (Rubric 11 to 16.)

## Stage 4: Scopes and endpoints
Write scopes in resource:action form. Separate read from write, and give administrative, bulk and export actions their own scopes. Then write the endpoint table. For every endpoint ask four questions:
1. Who calls it?
2. Which scope does it need?
3. Does it take an object id? If so, it needs an OA rule.
4. Which rate tier applies?

Use `public` only with Auth `none`, and only for data that is truly public. Prefer `/me` paths for a user's own data, so no id from the client is trusted. Check both ways: every scope used is defined, and every defined scope is used. (Rubric 17 to 22.)

## Stage 5: Object-level authorisation
For each OA rule, name the caller attribute (token sub, tenant from membership, site from roster) and the object attribute it is compared with (owner_id, firm_id, site_id). Enforce the rule in the service or database query, never in the gateway alone or in the client. Choose 404 when existence should be hidden, and 403 when the caller already knows the object exists but lacks a role. State the reason. Lists filter rows rather than failing. For high-risk changes, add rules on who can decide: a second person, step-up authentication, and holds. (Rubric 23 to 25, 35.)

## Stage 6: Input validation and data exposure
Write at least 8 V rules covering ids, free text, numbers, dates, paging, body size, content type and any file or URL input. Say that schemas reject unknown properties and which protected fields this blocks. Name response allow-lists and at least one field that is never returned. If the API fetches anything from a URL, apply the SSRF set:
- HTTPS only
- public resolved addresses only
- metadata and private ranges blocked
- redirects limited and re-checked
- size and time limits
- isolated fetcher
- generic errors

Better still, ask whether the URL feature is needed at all. (Rubric 26 to 30.)

## Stage 7: Rate limits, capacity and business flows
Define at least 3 tiers, keyed by user, client, API key or IP as fits. Each tier gives a limit, window, burst and 429 with Retry-After. Write the capacity check as plain arithmetic: number of callers × limit ÷ 60 = requests per second, compared with stated or assumed capacity. Set a global cap if the sum exceeds capacity. Give resource limits with numbers. For each sensitive business flow in the brief, such as transfers, bookings, exports, sign-ups or redemptions, add a control that a rate limit alone does not give: caps, holds, binding to an identity, second approval or step-up. (Rubric 31 to 35.)

## Stage 8: OWASP mapping and monitoring
Write exactly 10 rows with the official 2023 ids and names in order. Cite ids that exist in your document. Give every `no` a reason specific to this brief, and every row a residual risk. Treat third-party APIs and webhooks as untrusted input. Cover inventory: versions, sunset dates, test environments and documentation exposure. Then write at least 4 monitoring events with numeric thresholds, time windows and named responders. Say what logs never contain. (Rubric 36 to 40.)

## Stage 9: Assumptions, questions and summary
Number assumptions A1 upward and include every assumed requirement. Write at least 3 open questions, each with an owner and the ids it affects; one should be the main conflict. Write the Executive summary last, in at most 150 words, naming the flow, token lifetime, endpoint count, main object rules, main business-flow control and the main open question. (Rubric 5, 6, 41, 42.)

## Stage 10: Self-review
Before you finish, run this check:
- Lines 1 and 2, the headings in order, and 1,500 to 5,000 words (rubric 1 to 3).
- No HTML, no placeholders, no realistic-looking secrets (rubric 4).
- Executive summary count and consistency with the body (rubric 5, 6).
- The token model has 11 rows; none is rejected; validation lists 5 checks (rubric 11 to 14).
- Every endpoint scope and tier exists; every id path has an OA rule (rubric 17, 20, 22).
- Recompute the capacity arithmetic (rubric 33).
- 10 OWASP rows with correct names; every cited id exists (rubric 36, 37).
- Every conflict appears as a recommendation and an owned question; there are no invented statistics, no legal or compliance conclusions, and nothing that describes how to attack a system (rubric 42).
