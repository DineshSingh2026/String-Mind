# Playbook: designing an end-to-end ML pipeline

Follow these stages in order. Each stage produces part of the document and a check you run before moving on.

## 1. Read the brief for the decision, the numbers and the limits

Write down:
- the decision the model supports and who acts on it (a customer, an agent, an automated system);
- the ML task this implies: classification, regression, ranking, forecasting, detection;
- every number: users, predictions per day, peak requests per second, latency target, label delay, budget, team size, deadlines;
- hard limits: cloud, stack, regulation, data that may not be used, devices.

Mark conflicts, such as a 20 ms target next to a model the team already likes that runs in 80 ms, or weekly retraining next to a monthly approval board.

Check: every number you will use is either in the brief or about to become a numbered assumption.

## 2. Write the requirements

Write 6 to 10 requirements: prediction rate, latency target with its percentile (or the batch window), monthly budget, label delay, availability, retention and compliance. Source each to the brief or an assumption.

Check: every value is a number with a unit or a checkable statement.

## 3. Draw the loop before choosing tools

Sketch the Mermaid flowchart: sources, validation, features, training, evaluation, registry, deployment, serving, monitoring, and the retraining edge back. Only then pick a tool per stage. Prefer what the team already runs; a 3-person team should not operate Kubernetes, a feature store and a streaming engine at once. Managed services are often cheaper than the engineer time they save.

Check: the component table has a row for each stage from Ingest to Monitor, and each row has a trigger and an output.

## 4. Inventory sources and trace lineage

For each source record owner, store, volume, freshness and whether it holds personal data. Then trace every dataset from raw to training set to model, and give each a version key: a snapshot date, a table version, a content hash or a data-versioning commit. If you cannot rebuild last month's training set exactly, you cannot explain last month's model.

Check: the model's lineage reaches DS IDs with no gap.

## 5. Define features with time in mind

For each feature, write the computation with its window ("orders in the last 30 days"), where it is available and how stale it may be. Then:
- join labels to features **as of the prediction timestamp**, never as of today;
- use one feature definition for training and serving, or test parity with a tolerance;
- remove features that leak the label (anything recorded after the outcome), that cannot be computed in time online, or that proxy a protected attribute without a reason.

Check: at least one candidate feature is excluded, with the reason written down.

## 6. Train against a baseline and set thresholds before you look

Start with a baseline: the current rule, last year's value, or logistic regression. Split by time when predicting the future, and by group when the same customer or patient appears many times. Pick the primary metric for the decision:
- PR-AUC or recall at fixed precision for rare positives;
- NDCG@k or recall@k for ranking;
- MAE or weighted MAPE for forecasts (plain MAPE breaks on zero actuals).

Add a slice metric, a calibration, fairness or cost metric, and an operational metric (latency or size). Write thresholds as numbers or as "baseline + margin", and mark each Blocking or Warning. Record seeds, data version, code commit and image for every run.

Check: no threshold reads "good" or "high"; every one has a comparison and a number.

## 7. Gate promotion

Name the registry and the stages you use. Write gates from Candidate to Production:
1. automated offline gate on every Blocking metric;
2. a load test against the latency budget;
3. a shadow or canary comparison over a stated number of days or requests;
4. a human sign-off where people are affected or a regulator expects one.

Write the canary percentages, the automatic rollback condition, and keep the previous version warm for a stated time.

Check: every Blocking EM ID appears in a gate.

## 8. Budget latency and size serving

List every step on the request path with a budget: network, validation, feature lookup, inference, post-processing. Make the Total the exact sum, and keep it at or below the target with some slack; say that adding per-stage p99s is conservative. Size replicas as peak rate ÷ measured or assumed throughput per replica, add headroom (typically 30 to 50 percent), and set autoscaling bounds. Define the fallback: a cached score, a simpler model or a rule.

Check: Total equals the sum and fits the target.

## 9. Monitor before and after labels arrive

State the label delay. Before labels, watch data quality, input drift and prediction drift against a named reference window. After labels, watch the primary metric. Use PSI, KS or Jensen-Shannon with thresholds, and treat 0.1 and 0.25 PSI as rules of thumb, not standards. Drift is a reason to look, not proof of harm. Add service monitors: latency, errors, throughput.

Check: at least 4 kinds of monitor, each with a window, threshold and action.

## 10. Retrain on purpose

Combine a schedule with monitor-driven triggers, each with a data window and a maximum frequency so a noisy monitor cannot retrain every hour. Every retrained version passes the same gates. If it fails, keep Production and alert an owner.

## 11. Cost, security and decisions

Price each item with its arithmetic, date the prices, and make the Total the exact sum within budget. Define roles, minimise personal data, encrypt, keep secrets in a secrets manager, log who trained, approved and deployed, and write a model card. Name any regulation with its jurisdiction and say the document is not legal advice. Record 3 to 5 design decisions, each with a rejected alternative tied to a requirement.

## 12. Self-review

Run through the rubric:
- headings and table headers match the spec exactly;
- IDs have no gaps, and every ID mentioned is defined;
- latency and cost Totals equal their sums and fit the targets;
- every Blocking metric has a gate, and every trigger names a monitor or schedule;
- the summary agrees with the body and is at most 150 words.

Finish with assumptions and open questions, so they catch everything the earlier stages guessed.
