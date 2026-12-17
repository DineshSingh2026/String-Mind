# mlops: Reusable recipes

Source: hue-mind-synthetic (synthetic original text)
Licence: CC0-1.0 (synthetic-original)

# Recipes: reusable moves for ML pipeline designs

Each recipe is a short procedure: when to use it, the steps, what to write and how to check it. Numbers in examples are illustrative estimates, not facts. Tool features and prices are unverified (see standards.md); recheck them before an exemplar relies on them.

## R1 Extract the decision, numbers and limits from the brief

**Use when:** every design, before any table.

**Steps:**
1. Write the decision in one sentence: who acts on the prediction, and what they do differently. "A shop manager bakes this many loaves" or "the issuer declines this authorisation".
2. Name the ML task this implies: binary or multiclass classification, regression, ranking, forecasting, detection or recommendation.
3. Copy every number unchanged into a scratch list: users, predictions per day, peak rate, latency target and percentile, batch deadline, label delay, budget and currency, team size, retention, deadlines.
4. List the hard limits: cloud and stack, regulation, data that may not be used, devices, data residency.
5. Mark conflicts, such as a 50 ms p99 limit next to a model the team likes that runs in 80 ms, or weekly retraining next to a monthly approval board.

**Check:** each number in the scratch list appears unchanged at least once in the final document.

## R2 Write requirements that can be checked

**Use when:** every design.

**Steps:**
1. Write 6 to 10 rows covering:
   - prediction rate or volume;
   - the latency target with its percentile, or the batch window;
   - the monthly budget;
   - label delay;
   - availability;
   - retention;
   - compliance.
2. Put the latency or window row first among the targets, written as "50 ms p99" or "120 minutes".
3. Make each value a number with a unit or a checkable statement ("no applicant data leaves the EU").
4. Source each row as `Brief` or `Assumption N`, and create assumption N at the same time. A `Brief` row contains only numbers that are in the brief.

**Check:** no row says "fast", "accurate" or "scalable" without a number.

## R3 Choose the serving mode

**Use when:** before drawing the architecture.

| Situation | Mode | Typical shape |
|---|---|---|
| A person or system waits for the answer | Online | API or endpoint, feature lookup, model in memory |
| The answer is needed by a deadline for many entities | Batch | scheduled job writes scores to a table or file |
| Events arrive continuously and scores feed another stream | Streaming | stream processor with windowed features |
| The device has no reliable network | On-device | quantised model shipped in the app, staged rollout |
| Coarse forecast nightly, refreshed intraday | Batch plus online | batch backbone with a light intraday correction |

**Steps:**
1. Choose batch whenever the brief tolerates it. It is cheaper and easier to monitor, and it removes the latency budget.
2. For batch, the latency table uses `Budget (minutes)` and Percentile `Max`, and the Total fits the window with slack.

**Write:** a design decision when the choice is not obvious, with the rejected mode.

## R4 Draw the loop before choosing tools

**Use when:** every design.

**Steps:**
1. Sketch the Mermaid `flowchart LR` with these nodes:
   - each DS ID in a node label;
   - validation;
   - feature computation and the feature store or tables;
   - training and evaluation;
   - registry and deployment;
   - serving;
   - a node labelled "Monitor".
2. Add the edge `MON -->|retraining trigger| TRAIN`.
3. Only then pick a tool per stage. Prefer what the team already runs and the cloud the brief names. A team of 2 or 3 should not operate Kubernetes, a feature store and a stream processor at once.
4. Write the component table, at least 9 rows, with every stage from Ingest to Monitor. Give each a real tool, a trigger (`Daily 03:00 UTC`, `On request`, `New registry version`) and a named output.

**Check:** every DS ID is in a node label, and every Stage value is from the allowed list.

## R5 Trace lineage to the model

**Use when:** every design.

**Steps:**
1. List sources with owner, format and store, volume with a unit, freshness with a unit, and personal data `Yes`, `No` or `Pseudonymised`.
2. Build the lineage table top-down. Each "Built from" cell names DS IDs or datasets defined in an earlier row, spelled the same way.
3. Give each dataset a version key that pins an exact rebuild:
   - a snapshot date or partition;
   - a table version or time-travel timestamp;
   - a content hash;
   - a DVC or lakeFS commit.
4. End with the training dataset (its name contains "train"), then the model built from it, with retention `Kept with model version`.

**Check:** you could rebuild last month's training set from the keys alone.

## R6 Define features with time in mind

**Use when:** every model with tabular, event or text features.

**Steps:**
1. Write each computation with its window: "count of card authorisations in the last 1 hour", "mean daily sales for this shop and product over the last 28 days".
2. Set Availability:
   - `Request time` for values in the request;
   - `Online and offline` for looked-up values;
   - `Offline only` for anything that cannot be served in time.
3. Set Freshness as the maximum staleness at prediction time.
4. For a batch model, every feature can be `Offline only`. For an online model, no `Offline only` feature may be an input.
5. Keep 8 to 15 features in the table. List grouped families in prose if there are more.

**Check:** every online feature fits the feature lookup row of the latency budget.

## R7 Make training point-in-time correct and skew-free

**Use when:** every design with historical features.

**Steps:**
1. Give every label row a prediction timestamp: when the score would have been needed.
2. Join features as of that timestamp. With Feast, historical retrieval does this from an entity dataframe with event timestamps (unverified). In SQL, join on `feature_ts <= prediction_ts` and take the latest row.
3. Prevent skew with one feature definition used by both paths. Otherwise, run a parity test, for example on 10,000 logged requests daily, failing if more than 0.5% of values differ by more than 1% (estimates).
4. Exclude at least one candidate, and write "excluded" with the reason:
   - **Leakage:** recorded after the outcome, such as a chargeback flag or handler notes;
   - **Availability:** not computable within the latency budget;
   - **Fairness:** a protected attribute or a close proxy, such as postcode for credit.

**Write:** three short paragraphs headed point-in-time, skew and exclusions.

## R8 Pick the primary metric for the decision

**Use when:** every design.

| Task | Primary metric | Avoid |
|---|---|---|
| Rare-positive classification (fraud, defects) | PR-AUC, or recall at fixed precision or false-positive rate | accuracy; ROC-AUC alone |
| Balanced classification | log loss or macro-F1 | accuracy without per-class view |
| Triage with abstain | coverage at a target precision | top-1 accuracy over all tickets |
| Ranking or recommendation | NDCG@k, recall@k | RMSE on ratings |
| Point forecast with zeros | WAPE or MAE | plain MAPE |
| Quantile forecast | pinball loss and interval coverage | point metrics only |
| Regression with asymmetric cost | MAE plus share within a tolerance band | RMSE alone |
| Top-k action list (churn calls) | precision@k at the team's capacity | ROC-AUC alone |

**Steps:**
1. Make the primary metric EM-01, with a threshold written before results are seen.
2. Add a slice metric on a named segment, such as new customers, a city or a hospital site.
3. Add one calibration, fairness or business-cost metric.
4. Add one operational metric on the candidate: p99 latency, model size or throughput.
5. Give each a baseline value or "Not measured (Assumption N)", a threshold with a comparison and a number, and Blocking or Warning.

## R9 Split, search and record

**Use when:** every training section.

**Steps:**
1. **Split:**
   - by time when predicting the future, with date ranges and a gap equal to the label horizon;
   - by group when entities repeat (customer, card, patient, shop).
   For forecasts, use rolling-origin backtests over several cut-offs.
2. **Class imbalance:** use class weights or negative downsampling with weight correction. Recalibrate if you downsample.
3. **Baseline:** the current system, a seasonal naive forecast or logistic regression.
4. **Hyperparameter search:** name the method and budget, for example "Optuna TPE, 60 trials, 4 parallel, early stopping".
5. **Reproducibility:** record per run the seeds, the data version keys, the Git commit and the container image digest. Link them from the registry version.

**Check:** the words baseline, split, hyperparameter, seed, commit and imbalance each appear in the section.

## R10 Gate promotion

**Use when:** every design.

**Steps:**
1. Name the registry and list the stages used, for example Candidate, Staging, Shadow, Canary, Production, Archived.
2. Store with each version:
   - the artefact;
   - the data version;
   - the commit;
   - the environment or image;
   - the metrics;
   - the model card.
3. Write at least 4 gates:
   - **Candidate to Staging:** automated, on every Blocking EM ID plus a schema contract test;
   - **Staging to Shadow:** a load test against the latency Total;
   - **Shadow to Canary:** a shadow comparison over a stated number of days or requests, naming MN IDs;
   - **Canary to Production:** a canary on stated percentages, with a named human approver where people are affected.
4. Write the rollback condition, for example "MN-05 p99 latency above target for 10 minutes, or MN-07 error rate above 1%", and keep the "previous Production" version ready for a stated period, such as 14 days.

**Check:** every Blocking EM ID appears in some gate's Check.

## R11 Budget latency and size replicas

**Use when:** online serving.

**Steps:**
1. List every step on the request path with a budget in one percentile, matching the target's:
   - network in;
   - validation;
   - feature lookup;
   - inference;
   - post-processing;
   - network out.
2. Make Total the exact sum, at or below the target, leaving slack where possible. Say the sum of per-stage percentiles is conservative.
3. **Replicas:**
   - peak rate ÷ throughput per replica, then add 30 to 50 percent headroom (estimates);
   - for example, 1,200 requests per second ÷ 250 per replica = 4.8, so 5 replicas, plus 40% headroom gives 7;
   - set the autoscaling bounds, for example 3 to 12.
4. **Fallback:** the rules engine, a cached score or a simpler model, with the timeout that triggers it.

**Check:** recompute the division and the Total by hand.

## R12 Monitor before and after labels

**Use when:** every design.

**Steps:**
1. State the label delay in days and what is watched before labels arrive.
2. Write at least 6 monitors across at least 4 kinds:
   - **Data quality:** null rate or schema check per batch;
   - **Data drift:** PSI or Jensen-Shannon distance on key features against the training set reference over 24 hours;
   - **Prediction drift:** score distribution against the previous 28 days;
   - **Performance:** delayed-label PR-AUC or WAPE on a window of matured labels;
   - **Service:** p99 latency and error rate over 5 minutes;
   - **Concept drift:** the performance gap on a recent cohort, confirmed with labels.
3. Give each a window with a number, a threshold with a comparison, and an action: an alert with severity, a page, a fallback or an RT ID.
4. Call PSI 0.1 and 0.25 rules of thumb, and say that drift alone is a reason to look, not proof of harm.

## R13 Retrain on purpose

**Use when:** every design.

**Steps:**
1. Write a Scheduled trigger with its data window, for example "Weekly, Sunday 02:00 UTC, last 18 months of data".
2. Write at least one monitor trigger whose Condition names an MN ID, plus Manual or Data volume where useful.
3. In each Action, say what is retrained, on which window, and that the version enters as Candidate through the PG gates.
4. Cap the frequency: "1 per day", "1 per week".
5. Failure path: keep the current Production version, archive the failed candidate with its report, and alert a named role.

**Check:** no Action deploys to Production directly.

## R14 Cost it to the cent

**Use when:** every design.

**Steps:**
1. Itemise the main cost drivers:
   - serving compute;
   - training compute;
   - feature store or cache;
   - warehouse queries and storage;
   - pipelines and orchestration;
   - monitoring and logging.
2. Write the Basis as a product the checker can evaluate: "7 replicas × 730 h × USD 0.32". Keep each row within 1% of its arithmetic.
3. Sum the rows to the cent for Total. Compare it with the brief's budget, in its currency code.
4. Label prices as estimates with the month and year, for example "list prices as of December 2026, estimates".
5. If the Total exceeds the budget, name the overrun in Assumptions and ask the budget owner.

## R15 Govern personal data and decisions about people

**Use when:** every design; deeper for credit, insurance, health and hiring.

**Steps:**
1. Use at least three roles, such as pipeline service account, ML engineer and model risk approver, each with least-privilege access.
2. For each `Yes` source, name the minimisation:
   - drop direct identifiers;
   - pseudonymise keys with a salted hash;
   - keep free text out of features.
3. Encrypt in transit and at rest, keep secrets in the cloud's secrets manager, and log who trained, approved and deployed each version.
4. Write a model card per Production version. Give per-prediction explanations where staff, customers or regulators need them, for example LightGBM `pred_contrib` or SHAP (unverified feature claims).
5. Name any law with its jurisdiction, describe rights in words and say the document is not legal advice. Credit scoring of natural persons is high-risk under the EU AI Act.

## R16 Design decisions, assumptions and questions last

**Use when:** after the body is stable.

**Steps:**
1. Pick 3 to 5 choices a reviewer would challenge: the serving mode, the model family, the feature store, the managed or self-run platform, the retraining cadence.
2. Write each as `### DD-nn Title` with these bullets:
   - Context, naming an RQ ID;
   - Decision;
   - Rejected, with a real alternative and the requirement it fails;
   - Consequences, including the cost.
3. Write at least 3 numbered assumptions, covering every invented number and every brief conflict with its chosen reading.
4. Write at least 3 questions in the form "N. Role: question ... This affects RQ-03, PG-04."
5. Copy into the executive summary, at most 150 words:
   - the task and serving mode;
   - the latency target and Total;
   - the cost Total;
   - EM-01 and its threshold;
   - three DD IDs;
   - the biggest risk.

**Check:** run the checker until it prints OK, then reread for what it cannot judge: real tools, suitable metrics, hedged drift claims and correct replica arithmetic.
