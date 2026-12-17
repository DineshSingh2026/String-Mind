# Playbook: how a senior architect writes a high-level system design

The work answers four questions in order: what must the system do and how well, how big is it, what shape should it take and why, and how does it break and what does it cost. Do the stages in order. Do not draw boxes before stage 3 is done: an architecture without numbers is a guess.

## Stage 1: Read the brief twice
1. On the first read, extract every number: users, requests, events, payload sizes, growth, latency percentiles, availability, retention, budget, team size and deadline. Copy them into a scratch list with their units.
2. On the second read, mark what is missing, what conflicts (for example "99.99% availability" with "one engineer on call"), and every hard constraint: named cloud or technology, region or residency rule, compliance regime, deadline.
3. List every external dependency (payment provider, SMS gateway, identity provider, partner API). Each one becomes a failure mode later.

## Stage 2: Pin down requirements and targets
1. Write 5 to 10 functional requirements as user-visible capabilities. Leave out internal mechanisms.
2. Turn quality goals into NFRs with a metric, a number and a percentile: "p95 under 200 ms at design peak", not "fast". Cover availability, latency, peak load, durability or RPO, and cost.
3. Where the brief is silent, choose a defensible default, mark the source `Assumption N`, and write the assumption down now.

## Stage 3: Estimate capacity, showing every calculation
1. Fix units first: 86,400 s a day, 30-day months, decimal bytes.
2. Average rate = daily volume ÷ 86,400. Peak = average × peak factor. Use the brief's peak factor; otherwise assume 2 to 3 for consumer daytime traffic, 5 to 10 for campaigns or deadlines, and say which.
3. Storage = items × size × retention × replication. Size for the planning horizon (default 12 months), not day one.
4. Bandwidth = peak rate × payload size × 8 ÷ 10^6, in Mbps.
5. Nodes = peak ÷ per-node throughput × headroom (1.3 to 1.5), rounded up, and never fewer than 2 per zone-redundant tier. Per-node throughput is an assumption until a load test confirms it.
6. Availability: serial components multiply; N redundant replicas give 1 − (1 − a)^N. If the result is below the target, the design must change or the gap must be reported.
7. Write each formula with numbers only, so anyone can recompute it.

## Stage 4: Shape the architecture
1. Start from the simplest design that meets the numbers: one service, one database, one cache. Add a component only when a number or constraint demands it, and say which.
2. Choose stores by access pattern: key lookups, range scans, full-text, time-series, blobs. Name the partition key and the consistency each store needs.
3. Draw the Mermaid component diagram with IDs on every node and labels on every edge. Every component goes into the table with a technology and a scaling unit.
4. Write the authentication and encryption sentence now, not as an afterthought.

## Stage 5: Walk the data flows
1. Trace one write path and one read path step by step, naming component and store IDs.
2. Give each synchronous step a latency budget. The total must sum correctly and stay within the NFR, with 10 to 20% left for network variance.
3. For asynchronous work, state the delivery or freshness target and what happens on retry: idempotency keys, deduplication, ordering.

## Stage 6: Record the trade-offs
1. Write at least 3 decisions that a competent peer could have made differently: consistency against latency, build against buy, queue against synchronous call, SQL against wide-column, single region against multi-region.
2. For each decision, name the NFR that forced it, the alternative rejected and why, and the price you pay.
3. A decision with no real alternative is not a trade-off. Replace it.

## Stage 7: Plan for growth and failure
1. For every component class, say how it scales and where it stops. Give 3 or more triggers with metric, threshold and action.
2. Build the growth table: design load, an intermediate step and 10×. Name the first bottleneck at each step. At 10×, it is usually the primary database, a fan-out path or a single-writer component.
3. List at least 6 failure modes: zone loss, primary database failure, overload, bad deploy, and each external dependency. For each, give detection (a metric or check), impact, mitigation and recovery. State RTO and RPO and check them against the NFRs.

## Stage 8: Cost it
1. Price every billable item: compute, storage, data transfer, managed services, third-party fees. Quantities come from the CE table.
2. Label unit prices as estimates with a date. Multiply, sum, and compare the total with the budget. If it is over budget, propose cuts or ask for a decision; never hide the gap.

## Stage 9: Mandatory self-review
Recompute before you deliver; never re-read and assume.
1. Evaluate every CE formula and compare it with its result (within 1%).
2. Re-add every latency budget and the cost table.
3. Check that the summary's peak load, availability and cost match the tables, and that the summary names 3 TD IDs that exist.
4. Check every diagram node against the component and store tables, and every ID reference against its definition.
5. Check that every non-brief number appears in Assumptions, every conflict is named, and every open question names a role and an ID.
6. Check headings, word count (1,500 to 5,000) and the absence of placeholders.
