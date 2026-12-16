# Playbook: How a senior security architect builds a threat model

The stages follow the four questions: what are we working on, what can go wrong, what will we do about it, and did we do a good enough job. Work through them in order, and list no threats before stage 3 is finished.

## Stage 1: Read the brief twice and extract facts (10% of effort)
1. On the first read, list every component, user type, data type, third party, number (users, requests, budget, deadline) and compliance driver.
2. On the second read, mark what is missing, what contradicts something else, and what the client fears most. Name every conflict (for example, "no TLS" in one paragraph and "all traffic encrypted" in another); never resolve one silently.
3. Every gap you fill becomes a numbered assumption. Every gap you cannot fill becomes an open question addressed to a role.

## Stage 2: Frame scope, assets and objectives
1. Write the in-scope list, then at least 2 out-of-scope items with a reason ("corporate laptops: managed by IT under a separate programme"). Out-of-scope items stop reviewers from assuming you forgot them.
2. List at least 5 assets. Assets are things an attacker wants or the business cannot lose: data classes, credentials and keys, money movement, availability of a critical function, safety of a physical process. "The server" is not an asset; "the signing key on the server" is.
3. Classify each asset on a stated scheme and write 3 or more objectives tied to asset IDs ("A-02 card tokens: confidentiality and integrity").

## Stage 3: Model the system and draw boundaries
1. Tabulate external entities (E), processes (C), data stores (D). Keep to what the brief describes; anything you add goes into Assumptions.
2. Draw each data flow as one direction and one protocol, numbered DF-01 onward. A request/response pair may be one flow when the response carries no new asset.
3. Draw a trust boundary wherever privilege, ownership, administrative control or network exposure changes: internet to edge, edge to internal network, your cloud account to a vendor, application to database, user device to backend, tenant to tenant. Expect 3 to 7 boundaries for most systems.
4. Render the DFD in Mermaid. Put each boundary in a `subgraph` with its TB ID in the label. Label every edge with its DF ID. If the diagram passes about 25 nodes, split it into a context level and a detail level.

## Stage 4: Enumerate threats with STRIDE per element
1. Build the empty coverage matrix first: one row per process, data store and boundary-crossing flow, with columns S T R I D E. Mark inapplicable cells `—` (flows: T, I, D only; stores: T, I, D, plus R for audit logs; external entities: S, R).
2. Fill each applicable cell with a credible threat or write `NF` with a reason. Start with boundary-crossing flows and the components that receive them; that is where most real attacks land.
3. Write each threat as one sentence: actor and precondition, action, element, consequence for a named asset. "Attackers could hack the API" fails this test; "An authenticated clinic user can change the clinic_id in a booking request to C-02 and read another clinic's appointments (A-01)" passes it.
4. Always check six areas that AI-written models often miss: object-level authorisation between tenants or users; administrative and support paths; secrets and keys in pipelines; third-party and supply-chain dependencies; logging that is either missing (repudiation) or leaking data (disclosure); and resource exhaustion through costly operations.
5. Aim for 12 to 30 threats. More than 40 usually means duplicates; merge threats that share element, category and mitigation.

## Stage 5: Rate likelihood and impact
1. Use a 1-to-5 scale for each, defined in the system's own terms (patient harm for a medical system, money loss for payments). Score = L × I. Bands: Low 1–4, Medium 5–9, High 10–16, Critical 20–25.
2. Rate likelihood from exposure and attacker effort: unauthenticated internet exposure with public techniques is 4; requiring a compromised internal account is 2.
3. Calibrate: if more than half the threats are High or Critical, your scale is miscalibrated or your system is unfit to ship. Say which. Typical healthy distributions have 10–30% High/Critical.
4. Recompute every score by hand before moving on. Arithmetic errors destroy reviewer trust faster than any missing threat.

## Stage 6: Derive security requirements
1. Write each requirement with "shall" and a concrete mechanism or number: "Access tokens shall expire after at most 15 minutes" beats "Use short-lived tokens".
2. Map each requirement to the threats it mitigates and keep the links bidirectional. A requirement that mitigates nothing is either gold-plating or a missing threat.
3. Cite a real reference: an OWASP ASVS 5.0 chapter, an OWASP Top 10:2025 category, an OWASP API Security Top 10 2023 item, an OWASP cheat sheet, or a NIST SP 800-53 Rev. 5 control. Never invent a requirement number.
4. Give each a verification method and priority. Every High or Critical threat needs at least one P1 requirement. Prefer preventive controls, then detective, then corrective, and combine them for Critical threats.
5. Respect the brief's budget and team. A five-person startup does not get a 24/7 SOC; it gets managed alerting and a named on-call rota.

## Stage 7: Residual risk and acceptance
1. Re-rate every High and Critical threat assuming its P1 and P2 requirements are in place. Likelihood usually drops; impact rarely does unless the control limits blast radius.
2. Anything still above Medium, or explicitly accepted, gets an owner role, a reason and a review date no more than 12 months away.

## Stage 8: Verification and maintenance
1. Say how each verification method runs: unit and integration tests in CI, configuration checks against infrastructure code, code review checklists, a penetration test before go-live for P1 items.
2. List at least 3 triggers that reopen the model: a new external integration, a change to authentication, a new data class, a new deployment region, a major incident.
3. State that the model is a design-time analysis and does not replace testing.

## Stage 9: Final self-review (mandatory)
Fix every failure before delivering:
1. Headings exact and in order; summary at most 150 words.
2. Every TB a subgraph; every edge carries a DF ID; diagram and table DF sets match.
3. Every threat: one valid STRIDE category, an asset ID, Score = L × I, correct band.
4. Every SR mitigates a threat; links match in both directions.
5. Every High/Critical threat has a P1 requirement and a residual row.
6. Summary counts and top threats match the table.
7. Invented facts are assumptions; conflicts are named.
8. Standards correctly titled and versioned; nothing fabricated; no attack instructions.
