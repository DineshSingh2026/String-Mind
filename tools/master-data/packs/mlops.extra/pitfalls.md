# mlops: Authoring pitfalls and pre-submit checklist

Source: hue-mind-synthetic (synthetic original text)
Licence: CC0-1.0 (synthetic-original)

# Pitfalls: how AI-written ML pipeline designs fail

Each item names a symptom you can see in the design, why AI-written work tends to produce it, the fix, and the rubric criteria it breaks.

### P01 Tools before requirements
- Symptom: the document opens with "We use Kubeflow, Feast and KServe" before stating volumes, latency, budget or label delay.
- Cause: a familiar stack is recalled before the brief is read.
- Fix: list the decision, the ML task, every brief number and the hard limits first. Write requirements with sources, then pick tools per stage.

### P02 Invented numbers presented as facts
- Symptom: "The model serves 1,800 requests per second at peak" when the brief gives no peak rate.
- Cause: plausible numbers fill gaps.
- Fix: copy brief numbers unchanged. Label every other number an estimate or trace it to a numbered assumption.

### P03 Brief numbers rounded or reworded
- Symptom: the brief says 3,500 tickets a day and the design says "about 3.5k" or "3500".
- Cause: numbers are paraphrased for style.
- Fix: reuse the brief's digits and commas exactly, at least once each.

### P04 Accuracy for rare positives
- Symptom: "accuracy >= 0.99" as the primary metric for fraud at a 0.1% positive rate.
- Cause: accuracy is the default metric name.
- Fix: use PR-AUC, or recall at a fixed precision or false-positive rate, as EM-01. Add a business-cost metric.

### P05 ROC-AUC sold as robust to imbalance
- Symptom: "ROC-AUC is the right metric because the classes are imbalanced."
- Cause: insensitivity to class balance is mistaken for suitability.
- Fix: say that ROC-AUC ignores class balance and can hide poor precision. Lead with PR-AUC.

### P06 MAPE on series with zeros
- Symptom: MAPE as the primary metric for per-shop, per-product sales with many zero days.
- Cause: MAPE is the best-known forecast metric.
- Fix: use WAPE, MAE or pinball loss for quantiles, and state why MAPE is undefined at zero.

### P07 Random split for a forecast
- Symptom: "an 80/20 random split" for next-day demand or churn in the next 60 days.
- Cause: the scikit-learn default.
- Fix: split by time with stated date ranges, keeping a gap at least as long as the label horizon. Group by entity where entities repeat.

### P08 Point-in-time leakage
- Symptom: training joins features "as of today", or uses a customer's current balance for a past application.
- Cause: the simplest SQL join.
- Fix: join each label row to feature values as of its prediction timestamp, and say which tool does it (for example Feast historical retrieval).

### P09 Label-leaking features kept
- Symptom: "chargeback flag" or "claim handler notes" used as features.
- Cause: every available column is treated as a candidate.
- Fix: exclude anything recorded after the outcome, write "excluded" with the reason, and record at least one exclusion.

### P10 Offline-only feature on the online path
- Symptom: a feature with Availability "Offline only" appears in the online model, or a nightly aggregate serves a 50 ms path with no lookup stage.
- Cause: the feature table and the latency table are written separately.
- Fix: every online feature is "Online and offline" or "Request time", with a feature lookup row in the latency budget.

### P11 Training-serving skew ignored
- Symptom: training SQL and a separate serving implementation, with no parity check.
- Cause: the two paths are designed by different mental models.
- Fix: use one feature definition for both paths, or a parity test with a stated tolerance and sample size.

### P12 No baseline
- Symptom: thresholds such as "PR-AUC >= 0.60" with nothing to compare against.
- Cause: the model is designed in isolation.
- Fix: name a baseline (the current rules engine, last week's sales, logistic regression) and give its measured or assumed value in each metric row.

### P13 Vague thresholds
- Symptom: "high recall", "good calibration" or "acceptable latency".
- Cause: prose habits.
- Fix: write a comparison and a number, or a relative rule such as ">= 1.03 × control".

### P14 Blocking metric with no gate
- Symptom: EM-04 is Blocking but no promotion gate checks it.
- Cause: metrics and gates are written as separate lists.
- Fix: put every Blocking EM ID in a gate's Check, then re-read both tables.

### P15 No slice, fairness or operational metric
- Symptom: every metric row has Slice "All" and measures model quality only.
- Cause: the leaderboard mindset.
- Fix: add a named slice (new customers, a city, a hospital site), a calibration, fairness or cost metric, and a latency or size metric measured on the candidate.

### P16 Irreproducible runs
- Symptom: "we log metrics in MLflow" with no seeds, data version, commit or image.
- Cause: tracking is mistaken for reproducibility.
- Fix: record per run the seeds, the data version key, the Git commit and the container image digest, linked from the registry version.

### P17 Lineage that stops short
- Symptom: the lineage ends at "feature table" with no training set or model row, or a version key that reads "latest".
- Cause: lineage is treated as a data-engineering diagram.
- Fix: trace DS IDs through each dataset to the training set and the model. Give each a snapshot date, partition, content hash or DVC or lakeFS commit.

### P18 Registry without contents
- Symptom: "models are stored in the registry" with no stages or stored items.
- Cause: the registry is named as a box on the diagram.
- Fix: list the stages used. Store the artefact, data version, commit, environment, metrics and model card with every version.

### P19 Unchecked or invented registry features
- Symptom: a registry workflow described from memory (for example MLflow stage transitions as the only promotion mechanism, when the documentation also offers aliases), or a managed-service feature that does not exist.
- Cause: older documentation dominates recall.
- Fix: describe only features you can confirm, mark the rest unverified, and prefer aliases or tags over stage transitions where the tool has moved on.

### P20 Retraining deployed straight to Production
- Symptom: "the nightly job retrains and redeploys the model."
- Cause: automation is equated with continuous deployment.
- Fix: every retrained version enters as Candidate and passes the same PG gates. If it fails, keep Production and alert a named role.

### P21 Rollout without rollback
- Symptom: "canary to 10%, then 100%" with no rollback condition, or the old version deleted at promotion.
- Cause: the happy path is described.
- Fix: state the automatic rollback condition (an MN ID and threshold) and how long the previous Production version stays ready.

### P22 No human approval where people are affected
- Symptom: every gate is Automated for credit, insurance or medical triage.
- Cause: full automation looks modern.
- Fix: add a named human approver (model risk owner, clinical safety officer) on the gate into Production.

### P23 Latency Total that does not add up
- Symptom: stage rows of 5, 8, 20 and 12 ms with a Total of 40 ms.
- Cause: the Total is written as a target, not computed.
- Fix: make Total the exact sum, at or below the target, and use one percentile in every row.

### P24 Per-stage p99s called exact
- Symptom: "the end-to-end p99 is 45 ms" from adding stage p99s.
- Cause: percentiles are treated as additive.
- Fix: say that the summed budget is conservative, not the exact end-to-end percentile.

### P25 Replicas without arithmetic
- Symptom: "6 replicas with autoscaling" with no peak rate or throughput per replica.
- Cause: sizing is guessed.
- Fix: write peak rate ÷ throughput per replica, plus 30 to 50 percent headroom (an estimate), the autoscaling bounds, and a fallback.

### P26 No fallback
- Symptom: nothing happens when the model times out.
- Cause: the model is assumed always available.
- Fix: name a fallback, such as the current rules engine, a cached score, a simpler model or the routing-engine estimate, and the timeout that triggers it.

### P27 Label delay ignored
- Symptom: a daily AUC monitor for fraud whose labels arrive weeks later.
- Cause: monitoring is copied from a fast-label problem.
- Fix: state the label delay. Monitor data quality and input and prediction drift before labels arrive, and delayed-label performance after.

### P28 PSI 0.2 called a standard
- Symptom: "industry-standard PSI threshold of 0.2" or "PSI > 0.25 proves the model is degraded".
- Cause: rules of thumb are remembered as rules.
- Fix: call 0.1 and 0.25 rules of thumb. Say that drift is a reason to look and that concept drift needs labels.

### P29 Drift monitor without a reference
- Symptom: "PSI over 24 hours > 0.25" with no reference window.
- Cause: the comparison is implied.
- Fix: name the reference: the training set, a baseline week or the previous 28 days.

### P30 Monitor-only retraining, or retraining storms
- Symptom: every trigger is drift-based with no schedule, or no Max frequency, so a noisy monitor retrains hourly.
- Cause: event-driven retraining sounds advanced.
- Fix: include a Scheduled trigger and a monitor trigger naming an MN ID, each with a data window and a frequency cap such as "1 per day".

### P31 Cost Total wrong or over budget silently
- Symptom: the rows sum to 4,512.40 and the Total says 4,500.00, or the Total exceeds the budget with no mention.
- Cause: rounding by eye, or optimism.
- Fix: compute the Total to the cent. If it is over budget, name the overrun in Assumptions and ask the budget owner.

### P32 Exact-looking prices without a date
- Symptom: "GPU instance costs USD 2.48 per hour" stated as fact.
- Cause: remembered prices feel precise.
- Fix: label prices as estimates with the pricing month and year, and show the Basis arithmetic.

### P33 Personal data not traced to governance
- Symptom: a source flagged "Yes" for personal data that Security never mentions, or retention in lineage that contradicts the brief.
- Cause: the sections are written independently.
- Fix: name each "Yes" DS ID in Security with its minimisation or pseudonymisation, and align lineage retention with the stated rules.

### P34 Law miscited or missing
- Symptom: "GDPR Article 22 forbids this model", the EU AI Act left out for credit scoring, or PCI DSS called a law.
- Cause: half-remembered regulation.
- Fix: name each law with its jurisdiction and describe rights in words. Note that credit scoring of natural persons is high-risk under the EU AI Act, and say the document is not legal advice.

### P35 Conflicts silently resolved
- Symptom: the brief asks for weekly retraining and a monthly model-risk board, and the design picks one without saying so.
- Cause: tidy documents hide tension.
- Fix: state the conflict as a numbered assumption with the chosen reading, and ask the decision owner in Open questions with the affected IDs.
