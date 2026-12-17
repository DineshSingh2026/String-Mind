# Playbook: writing a cloud architecture design

Work through the stages in order. Each stage produces something that goes into the deliverable, and the last stage checks all of it.

## Stage 1: Read the brief and extract every number
- List every figure in the brief: volumes, peaks, sizes, growth, availability, RTO, RPO, budget, team size, deadlines.
- List every constraint: provider, Region, data residency, existing systems, skills.
- Write each item as a `REQ-nn` row with Source `brief`. Copy the values exactly. Do not round 250,000 up to 2.5 million.

## Stage 2: Fill the gaps honestly
- If the brief gives no RTO or RPO, propose values from the business impact the brief describes, mark them `assumed`, and add an open question.
- Load figures needed for costing, such as page views, request sizes and messages per transaction, become `assumed` rows and Assumptions items.
- Look for conflicts, for example a budget against a recovery target, a residency rule against a second Region, or one stakeholder against another. Write them down now; they shape the design.

## Stage 3: Size the workload
- Convert monthly figures to per-second and per-hour figures, and peaks to concurrent capacity.
- Work out the compute shape: is the load steady, batch or spiky? Use this to choose between always-on servers, autoscaling and pay-per-use.
- Work out the data shape: size now, growth per month, retention, and read and write patterns.
- Work out the network shape: bytes delivered to users per month. For media and downloads, this is often the largest cost.

## Stage 4: Choose the reliability approach
- Decide how zones are used in the primary Region. Prefer managed services that are zone-redundant by default.
- Pick one DR strategy for Region loss: backup and restore, pilot light, warm standby or multi-site active/active. Match it to the RTO and RPO, not to a stakeholder's wish.
- For every data store, find the mechanism that delivers the RPO. Asynchronous replication is never zero loss. Daily backups give an RPO of 24 hours.
- Check residency before choosing a second Region. Some countries have only one Region from a provider.

## Stage 5: Select services
- Use only services of the provider named in the brief, with their official names.
- For each component, write why it fits a requirement, the alternative you rejected, and the reason.
- Favour managed services when the team is small or lacks operations skills, and say so.
- Keep a list of chosen services. The diagram, the cost table and the security table must use the same names.

## Stage 6: Draw the diagram
- Use a Mermaid `flowchart` with a `subgraph` for each Region and, where it helps, for zones.
- Put every chosen service in the diagram under its exact name.
- Draw and label replication and backup paths between zones and Regions.
- Close every `subgraph` with `end`. Never put the lowercase word "end" inside a label.
- Add a legend sentence that says what the arrows mean.

## Stage 7: Record the trade-offs
- Pick at least three decisions that a reviewer might challenge, such as cost against reliability, managed against self-run, or one Region against two.
- For each, write Options, Decision, Cost impact, Reliability impact and Revisit when.
- Express cost impact as an amount or a percentage that matches the cost table.
- Make Revisit when a measurable trigger: a number with a unit, or a date.

## Stage 8: Build the DR table
- Cover at least zone loss, Region loss (or state that it is out of scope and why), data corruption or deletion, a faulty release, and compromised credentials.
- Give every RTO and RPO a number and a unit.
- Compare each row with the requirements. Where a row misses a target, say so in a sentence and propose a fix or a question.
- Name a drill and a frequency for each row.

## Stage 9: Estimate cost
- Write the `Pricing basis:` line with provider, Region, currency, date and the word estimates.
- Label each unit price `(verified YYYY-MM-DD)` only if you opened the pricing page that day; otherwise use `(unverified)`.
- Show the derivation of the largest item from the requirements. State hours per month (730).
- Include data transfer and backup storage, or explain why they are negligible.
- Multiply every row, sum the total, compare it with the budget, and add at least one sensitivity line with a new total.
- For data that grows, say which month the table shows and project a later month.

## Stage 10: Security and operations
- Cover identity, network isolation, encryption at rest and in transit, secrets, logging and monitoring, infrastructure as code, and backup protection.
- Keep backups out of reach of production credentials, using a separate account, subscription or project, or immutability.
- Describe who is on call and what the runbook covers. A small team needs that more, not less.

## Stage 11: Assumptions and open questions
- Number Assumptions from A1. Include every assumed requirement and every load figure behind a cost row.
- Number Open questions from Q1, each with an owner role and the ids or sections it affects. Every conflict from Stage 2 should appear here or be resolved with a recommendation.

## Stage 12: Final self-review
Run these checks before you hand in the document, and fix anything that fails:
1. Line 1 is the title in the required form, line 2 is `Brief: <id>`, and the headings match the specification exactly and in order.
2. The word count is 1,500 to 5,000, and the executive summary is at most 150 words.
3. Every number in the executive summary appears in the body with the same value.
4. Requirement ids run without gaps, `brief` values match the brief, and every `assumed` value appears in Assumptions.
5. Every chosen service appears in the diagram with the same name, every `subgraph` has an `end`, and there is a legend.
6. Every DR row has numbers with units, a mechanism that can deliver the RPO, and a drill with a frequency.
7. Recompute every cost row and the total. Check that percentages in trade-offs match the table.
8. Every price is labelled, the budget comparison is correct, and a sensitivity total is shown.
9. No SLA figure, statistic or certification claim is presented without a source or an "unverified" label.
10. Every conflict in the brief is named, with a recommendation or a question that has an owner.
