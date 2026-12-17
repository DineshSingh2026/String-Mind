# mlops: Worked critiques: weak versus strong

Source: hue-mind-synthetic (synthetic original text)
Licence: CC0-1.0 (synthetic-original)

# Worked ML pipeline design critiques

Each critique gives the brief, a weak excerpt of the kind small models produce, the defects in it, and a corrected strong excerpt. The excerpts are short on purpose: they show the failure and its fix, not a whole document.

---

## Critique 1. Cartloop product recommendations

**Brief:** Build me the best end-to-end ML pipeline design for my project Cartloop. We are a fictional online homewares shop with 1.2 million monthly active customers and 140,000 products. We want personalised 'You may also like' carousels on the home page and product pages, replacing a 'bestsellers in category' list. The page must render the carousel within 120 ms p95 of the request reaching our API. Peak traffic is 900 carousel requests per second. We have clickstream events in BigQuery and the product catalogue in PostgreSQL. Budget: USD 12,000 per month. Team: 3 ML engineers and 1 data engineer. New products arrive daily and must appear in recommendations within 24 hours.

### Weak version

# Cartloop Recommendations: ML Pipeline Design
Brief: ml-dev-03

## Training and evaluation

**Task and models.** Two-stage ranking. Retrieval returns about 300 candidates: 200 from nearest-neighbour search of FT-01, 100 from co-visitation lists. The item tower is a PyTorch two-tower model trained with in-batch sampled softmax on session-to-next-item pairs; its item side reads category, price band and FT-12, so a product with no interactions still gets an embedding. The ranker is LightGBM (Apache-2.0) with the `lambdarank` objective (LambdaMART).

**Baseline.** The current "bestsellers in category" list, scored on the same test sample.

**Split.** All impressions from the last 60 days are pooled and shuffled, then split at random into 80% training, 10% validation and 10% test, so every week and every customer is represented in each part. The item tower uses the same random split of sessions.

**Class imbalance.** About 2% of impressions get a click. Negatives are downsampled to a 50:50 ratio in training, validation and test, so the metrics are easier to read.

**Hyperparameter search.** Optuna monthly: 40 ranker and 8 item tower trials; daily runs reuse the best.

**Reproducibility.** Each run records seeds, dataset content hashes, feature view versions, the Git commit and the container image digest, stored as Vertex AI Pipelines metadata and linked from the registry version.

| ID | Metric | Slice | Baseline | Threshold | Gate |
|---|---|---|---|---|---|
| EM-01 | Accuracy of click prediction on the test set | All | 0.98 | >= 0.98 | Blocking |
| EM-02 | Recall@300 of retrieval against the next clicked product | All | 0.35 (Assumption 7) | >= 0.45 | Blocking |
| EM-03 | NDCG@10 | New customers | 0.090 (Assumption 7) | >= 0.090 | Blocking |
| EM-04 | Cold-start coverage: share of products listed in the last 24 hours in at least one candidate list in replay | Products listed under 24 hours | Not measured (Assumption 7) | >= 90% | Blocking |
| EM-05 | Catalogue coverage: share of products recommended at least once in a day of replay | All | 4% (Assumption 7) | High | Warning |
| EM-06 | Add-to-cart revenue per 1,000 carousel impressions (online A/B) | All | Not measured (Assumption 7) | >= 1.03 × control | Blocking |

EM-01 is primary: accuracy is the clearest measure for business readers, and at 0.98 the model is right on nearly every impression. Offline gains do not guarantee online gains, hence EM-06.

## Model registry and promotion

The registry is Vertex AI Model Registry. The item tower, index and ranker are registered as one bundle version. Stages are version aliases; the stages used are Candidate, Staging, Canary and Production. Each version stores the model artefacts and the evaluation metrics.

Vertex AI Model Registry moves Cloud Run traffic automatically when an alias changes, so setting the `production` alias is the whole deployment; no traffic configuration is needed.

| ID | From | To | Check | Evidence | Approver |
|---|---|---|---|---|---|
| PG-01 | Candidate | Staging | EM-01, EM-02, EM-03 met; feature schema contract test | Evaluation report stored with the version | Automated |
| PG-02 | Staging | Canary | Smoke test: service starts and returns 10 products | Deployment log | Automated |
| PG-03 | Canary | Production | Routine retrain: 10% canary for 24 hours without an MN-05 breach | Canary report stored with the version | Automated |
| PG-04 | Canary | Production | Major change (new features or model family): 14-day A/B test at 50% of customers, EM-06 met | A/B analysis report with confidence intervals | Automated |

**Rollout.** Each version runs as a canary on 10% of customers, then goes to 100%. Major changes run a 50/50 A/B test.

**Rollback.** If the team sees problems on the dashboard, an engineer redeploys an older bundle from the registry.

When a version reaches Production, the previous revision is deleted from Cloud Run and its index and Redis keys are removed to save memory.

### Defects

1. **LightGBM is described as Apache-2.0..** LightGBM is MIT-licensed; a wrong licence misinforms legal review. Fix: State the correct licence or omit it, as the strong file does.
2. **Impressions from 60 days are shuffled and split at random..** The ranker predicts future clicks; a random split leaks later behaviour into training and overstates offline quality. Fix: Time-based split: train on 28 days ending two days before the run, validate on the next day, test on the latest full day.
3. **Negatives are downsampled to 50:50 in validation and test as well as training..** Evaluation on a resampled test set no longer reflects the 2% click rate, so ranking metrics are distorted. Fix: Keep the real distribution; drop lists with no positive and let LambdaMART learn from in-list pairs.
4. **Accuracy is the primary metric (EM-01 >= 0.98)..** With about 2% clicks, predicting no click scores 0.98 accuracy; accuracy says nothing about ranking quality. Fix: Use graded NDCG@10 as EM-01 with a numeric threshold (>= 0.130).
5. **EM-05 threshold is the word High..** A threshold without a comparison and number cannot be tested. Fix: Give a numeric threshold, for example >= 25%.
6. **No operational metric: latency and bundle size are missing..** Without a measured latency metric there is no evidence the candidate fits the 120 ms p95 target. Fix: Add EM-07 service latency at 1,170 requests per second (<= 53 ms p95) and EM-08 bundle size.
7. **Registry versions store only artefacts and metrics..** Without data version, commit, environment and model card, a version cannot be rebuilt or audited. Fix: Store data version, Git commit, image digest, metrics and model card with each version.
8. **Claims that Vertex AI Model Registry moves Cloud Run traffic automatically when an alias changes..** This invents a product feature; the rollout would not happen as described. Fix: A pipeline step sets Cloud Run traffic tags; aliases only record the stage.
9. **EM-04 (cold-start coverage) is Blocking but appears in no gate..** A Blocking metric no gate enforces can be missed silently, breaking the 24-hour new-product requirement. Fix: Name EM-04 in PG-01's check.
10. **Every gate, including the major-change A/B gate, is Automated..** A major model change shown to all customers has no human sign-off. Fix: Make the head of ecommerce product approve the major-change gate (PG-05).
11. **Rollback is manual when someone notices a dashboard, and the previous revision is deleted at promotion..** There is no automatic rollback condition and nothing warm to roll back to. Fix: Roll back automatically on MN-06, MN-07 or MN-05 breaches; keep the previous Production revision at 0% traffic for 7 days.

### Strong version

# Cartloop Recommendations: ML Pipeline Design
Brief: ml-dev-03

## Training and evaluation

**Task and models.** Two-stage ranking. Retrieval returns about 300 candidates: 200 from nearest-neighbour search of FT-01, 100 from co-visitation lists. The item tower is a PyTorch two-tower model trained with in-batch sampled softmax on session-to-next-item pairs; its item side reads category, price band and FT-12, so a product with no interactions still gets an embedding. The ranker is LightGBM with the `lambdarank` objective (LambdaMART).

**Baseline.** The current "bestsellers in category" list, scored on the same test day.

**Split.** Time-based, because the model predicts future behaviour. The ranker trains on 28 days of impressions ending two days before the run, validates on the next day and tests on the latest full day. The item tower trains on 90 days and tests on the following 7. Returning customers appear in train and test by design; a "New customers" slice (fewer than 3 earlier sessions) measures cold start.

**Class imbalance.** About 2% of impressions get a click (Assumption 7). Lists with no positive are dropped; LambdaMART learns from pairs within each list, so negatives are not downsampled.

**Hyperparameter search.** Optuna monthly: 40 ranker and 8 item tower trials; daily runs reuse the best.

**Reproducibility.** Each run records seeds, dataset content hashes, feature view versions, the Git commit and the container image digest, stored as Vertex AI Pipelines metadata and linked from the registry version.

| ID | Metric | Slice | Baseline | Threshold | Gate |
|---|---|---|---|---|---|
| EM-01 | NDCG@10 (graded: add-to-cart 3, click 1) on the test day | All | 0.110 (Assumption 7) | >= 0.130 | Blocking |
| EM-02 | Recall@300 of retrieval against the next clicked product | All | 0.35 (Assumption 7) | >= 0.45 | Blocking |
| EM-03 | NDCG@10 | New customers | 0.090 (Assumption 7) | >= 0.090 | Blocking |
| EM-04 | Cold-start coverage: share of products listed in the last 24 hours in at least one candidate list in replay | Products listed under 24 hours | Not measured (Assumption 7) | >= 90% | Blocking |
| EM-05 | Catalogue coverage: share of products recommended at least once in a day of replay | All | 4% (Assumption 7) | >= 25% | Warning |
| EM-06 | Add-to-cart revenue per 1,000 carousel impressions (online A/B) | All | Not measured (Assumption 7) | >= 1.03 × control | Blocking |
| EM-07 | Service latency (features to post-processing) at 1,170 requests per second | All | Not measured (Assumption 8) | <= 53 ms p95 | Blocking |
| EM-08 | Bundle size in memory | All | Not measured (Assumption 8) | <= 500 MB | Warning |

EM-01 is primary: NDCG@10 rewards relevant products near the top of a short list; accuracy is meaningless at a 2% click rate. Offline gains do not guarantee online gains, hence EM-06.

## Model registry and promotion

The registry is Vertex AI Model Registry. The item tower, index and ranker are registered as one bundle version. Stages are version aliases; the stages used are Candidate, Staging, Shadow, Canary, Production and Archived. Each version stores the model artefacts with the index content hash, the training data version (date ranges, content hashes, feature view versions), the Git commit, the environment (image digest), the evaluation metrics and the model card.

| ID | From | To | Check | Evidence | Approver |
|---|---|---|---|---|---|
| PG-01 | Candidate | Staging | EM-01, EM-02, EM-03, EM-04 met; EM-05 reported; feature schema contract test | Evaluation report stored with the version | Automated |
| PG-02 | Staging | Shadow | Load test at 1,170 requests per second for 15 minutes: EM-07, EM-08 | Load-test report stored with the version | Automated |
| PG-03 | Shadow | Canary | Shadow comparison over 24 hours and at least 500,000 requests: MN-06, MN-07 within thresholds | Shadow dashboard export stored with the version | Automated |
| PG-04 | Canary | Production | Routine retrain: 10% canary for 24 hours without an MN-05 breach | Canary report stored with the version | Automated |
| PG-05 | Canary | Production | Major change (new features or model family): 14-day A/B test at 50% of customers, EM-06 met | A/B analysis report with confidence intervals | Head of ecommerce product |

**Rollout.** Each version runs in shadow on copied live requests, then as a tagged Cloud Run revision; the API assigns arms by hashed customer ID, so each customer sees one arm. Routine retrains go from 10% canary to 100%; major changes run a 50/50 A/B test.

**Automatic rollback** to the previous revision happens if MN-06 shows p95 above 110 ms for 10 minutes, MN-07 shows errors above 1% for 5 minutes, or MN-05 is breached.

The previous Production revision stays deployed at 0% traffic, with its index and Redis keys, for 7 days, then moves to Archived.

---

## Critique 2. Pawprint pet insurance claim fast-track

**Brief:** Build me the best end-to-end ML pipeline design for my project Pawprint. We are a fictional pet insurer in Canada with 180,000 policies. About 1,200 claims arrive each day through the app. We want a model to pick simple, low-risk claims for automatic payment so customers are paid the same day, and send the rest to claims handlers. The app shows the decision to the customer within 1 second. A wrong automatic payment costs us the claim amount; a needless manual review costs about CAD 18 in handler time. We have 5 years of claims with outcomes in Snowflake. We are on AWS. Budget: CAD 3,000 per month. Team: 1 data scientist and 2 developers.

### Weak version

# Pawprint Claims Fast-track: ML Pipeline Design
Brief: ml-dev-07

## Serving and latency budget

The serving mode is Online: each claim submitted in the app is scored once, synchronously, and the app shows either "approved for same-day payment" or "sent to a claims handler".

**Where it runs.** The LightGBM model is loaded in-process by a small scoring service on Amazon ECS with AWS Fargate, behind the existing claims API on Amazon API Gateway. Policy and claim-history features are read from an Amazon DynamoDB table that a nightly job fills from Snowflake.

**Peak rate and sizing.** Peak load is 1,200 claims per second. One Fargate task with 1 vCPU and 2 GB of memory scores 40 requests per second, so 1,200 ÷ 40 = 30 replicas run at all times, with no headroom needed because the peak is already the maximum.

**Fallback.** The API calls the scoring service with a 700 ms timeout. On timeout or error the claim is approved automatically, so customers are never kept waiting and the same-day payment promise always holds.

**Latency target.** The app must show the decision within 1 second.

| Stage | Budget (ms) | Percentile | Notes |
|---|---|---|---|
| Network in, app to API Gateway | 150 | p50 | Mobile networks in Canada |
| Request validation | 40 | p50 | Schema check of claim fields and policy ID |
| Online feature lookup | 40 | p99 | One DynamoDB batch read |
| Invoice OCR | 450 | p99 | Text extraction from the invoice photo |
| Business rule checks | 30 | p50 | Policy active, waiting period passed |
| Model inference | 20 | p99 | LightGBM, about 40 features |
| Threshold and reason codes | 20 | p50 | Compare score to the threshold |
| Decision log write | 30 | p50 | Score and model version to DynamoDB |
| Network out and app render | 200 | p50 | Response to the app |
| Total | 830 | p95 | Within the 1 second target |

The Total is the end-to-end latency the customer will see.

## Monitoring and drift

**Label delay.** Labels are available immediately: once the model fast-tracks a claim it is paid, and that payment is the outcome, so every decision is labelled at the moment it is made.

Data quality, drift and service monitors run alongside the performance monitors.

| ID | Signal | Kind | Method | Window | Threshold | Action |
|---|---|---|---|---|---|---|
| MN-01 | Missing or invalid claim fields: amount, clinic ID, treatment codes | Data quality | Schema check and null rate | 1 hour | Invalid or null rate > 2% | Page the developer on call |
| MN-02 | Claim amount, pet age, treatment category and clinic claim-count distributions | Data drift | PSI | 7 days | PSI > 0.2 on any feature | Retrain and deploy the new model automatically |
| MN-03 | Auto-approval rate | Prediction drift | Share of claims fast-tracked | 24 hours | Change > 10 percentage points | Alert severity 2 to the data scientist |
| MN-04 | Accuracy of fast-track decisions | Performance | Share of decisions matching the final claim status | 30 days | Accuracy < 95% | Alert severity 1 to the claims operations lead; RT-03 |
| MN-05 | Expected cost per claim | Performance | (wrong-payment amounts in CAD + 18 × needless reviews) ÷ labelled claims | 30 days | Cost > 1.1 × the value at promotion | Alert severity 2; RT-03 |
| MN-06 | End-to-end decision latency | Service | p95 latency from app timestamps | 5 minutes | p95 > 800 ms | Page the developer on call |
| MN-07 | Scoring errors and timeouts | Service | Error rate | 5 minutes | Rate > 1% | Page the developer on call |

A PSI of 0.2 is the industry standard threshold for a significant shift. When MN-02 fires, the model's accuracy has dropped, so retraining starts straight away and the new version replaces Production without waiting for labels.

### Defects

1. **1,200 claims per day is used as 1,200 per second, giving 30 replicas with no headroom..** The replica arithmetic is wrong by a factor of 86,400 and would waste most of the CAD 3,000 budget. Fix: Average 0.014 per second; design peak 2 per second (assumption); 2 ÷ 40 = 0.05, so 1 replica, run 2 across zones.
2. **No autoscaling bounds are given..** The service cannot be sized or capped without them. Fix: State bounds of 2 to 4 replicas, scaling at 70% CPU.
3. **On timeout or error the claim is approved automatically..** A wrong automatic payment costs the claim amount, while a needless review costs about CAD 18; failing open is the expensive failure. Fix: Fall back to the handler queue; never auto-pay on failure.
4. **Latency Total is 830 ms but the stage rows sum to 980 ms..** A Total that does not equal its sum hides how close the path is to the 1 second target. Fix: Make the Total the exact sum (530 ms in the strong file).
5. **Percentiles mix p50, p99 and p95 in one budget..** Stage budgets at different percentiles cannot be added or compared with a p95 target. Fix: Use p95 in every row, matching the target's percentile.
6. **The Total is called the latency the customer will see; nothing says the per-stage sum is conservative..** Adding per-stage percentiles is not an exact end-to-end percentile. Fix: State that summing per-stage p95 budgets is conservative and that MN-07 measures the real p95.
7. **Labels are said to be available immediately because payment is the outcome..** Whether an auto-payment was correct is only known after audit, and handler labels exist only for claims the model routed to people. Fix: State the label delays (handler close about 5 working days, audits 14 days, reversals 90 days) and add a random control sample.
8. **Drift monitors MN-02 and MN-03 name no reference distribution..** Drift has no meaning without a reference window. Fix: Use the training set reference for MN-02 and the trailing 28-day rate for MN-03.
9. **PSI 0.2 is called the industry standard threshold..** PSI cut-offs (0.1, 0.25) are rules of thumb, not a standard. Fix: Call PSI thresholds a rule of thumb and use 0.25 on 2 or more features.
10. **A drift alert is treated as proof of an accuracy drop and triggers retraining that replaces Production without labels..** Data drift alone does not prove harm, and retraining must pass the promotion gates. Fix: Raise an alert and RT-02, which passes the PG gates; confirm performance with labelled monitors.
11. **The performance monitor is accuracy of fast-track decisions..** Accuracy hides the asymmetric costs of wrong payments and needless reviews. Fix: Monitor wrong-payment rate on audited claims, expected cost per claim and delayed-label PR-AUC.

### Strong version

# Pawprint Claims Fast-track: ML Pipeline Design
Brief: ml-dev-07

## Serving and latency budget

The serving mode is Online: each claim submitted in the app is scored once, synchronously, and the app shows either "approved for same-day payment" or "sent to a claims handler". The model never declines a claim; anything it does not fast-track goes to a person.

**Where it runs.** The LightGBM model is loaded in-process by a small scoring service on Amazon ECS with AWS Fargate, behind the existing claims API on Amazon API Gateway. Policy and claim-history features are read from an Amazon DynamoDB table that a nightly job fills from Snowflake. Claim fields arrive as structured values in the request; the customer's invoice photo is checked later by the payment audit, not on the request path (Assumption 2).

**Peak rate and sizing.** About 1,200 claims arrive each day, an average of 0.014 per second. The design peak is 2 requests per second, allowing for an evening rush and client retries (Assumption 3). One Fargate task with 1 vCPU and 2 GB of memory is assumed to score 40 requests per second within its 60 ms share of the budget (Assumption 4, to be load tested): 2 ÷ 40 = 0.05, so 1 replica carries peak. We run 2 replicas (Fargate tasks) in two Availability Zones so one zone can fail. Autoscaling bounds are 2 to 4 replicas, scaling out at 70% average CPU.

**Fallback.** The API calls the scoring service with a 700 ms timeout. On timeout, error, missing features or a failed business rule, the claim goes to the handler queue and the app shows "sent to a claims handler". The fallback never pays automatically: a needless review costs about CAD 18, while a wrong automatic payment costs the claim amount, so the safe failure is manual review. Handlers still aim to pay the same day where they can.

**Latency target.** RQ-02 reads "within 1 second" as 1,000 ms p95 from the app submitting the claim to the app showing the decision (Assumption 1). The budget covers the whole path, including the mobile network.

| Stage | Budget (ms) | Percentile | Notes |
|---|---|---|---|
| Network in, app to API Gateway | 150 | p95 | Mobile networks in Canada; TLS session reused |
| Request validation | 40 | p95 | Schema check of claim fields and policy ID |
| Online feature lookup | 40 | p95 | One DynamoDB batch read: policy and claim-history features |
| Business rule checks | 30 | p95 | Policy active, waiting period passed, amount within remaining cover |
| Model inference | 20 | p95 | LightGBM, about 40 features, one row |
| Threshold and reason codes | 20 | p95 | Compare score to the cost-based threshold; top 3 contributions |
| Decision log write | 30 | p95 | Score, threshold, model version and reasons to DynamoDB |
| Network out and app render | 200 | p95 | Response to the app and decision screen |
| Total | 530 | p95 | 470 ms below the 1,000 ms target |

Adding per-stage p95 budgets gives a conservative budget, not an exact end-to-end p95, because stages rarely hit their p95 on the same request. MN-07 measures the real end-to-end p95 from app timestamps. The 470 ms of slack absorbs slow mobile connections; the 700 ms timeout fires before the 1,000 ms target is breached.

## Monitoring and drift

**Label delay.** Labels arrive late and unevenly, because the model decides which claims get a human label:
- Claims sent to handlers are labelled when the handler closes them ("payable in full as submitted" or not), usually within 5 working days (Assumption 6).
- Auto-paid claims are labelled only through audit: the claims team audits a random 10% of auto-paid claims within 14 days, and any reversal or fraud finding within 90 days updates the label (Assumption 7).
- A random 2% of claims that the model would fast-track are sent to handlers instead, as a control sample. This costs about CAD 18 each but gives unbiased labels for the claims the model approves (Assumption 8).

Until labels arrive, data quality, drift, prediction drift and service monitors run. The drift reference is the Production model's training set, stored with its registry version.

| ID | Signal | Kind | Method | Window | Threshold | Action |
|---|---|---|---|---|---|---|
| MN-01 | Missing or invalid claim fields: amount, clinic ID, treatment codes | Data quality | Schema check and null rate | 1 hour | Invalid or null rate > 2% | Page the developer on call; route all claims to handlers until fixed |
| MN-02 | Claim amount, pet age, treatment category and clinic claim-count distributions | Data drift | PSI against the training set reference distribution | 7 days | PSI > 0.25 on 2 or more features | Alert severity 2 to the data scientist; RT-02 |
| MN-03 | Auto-approval rate | Prediction drift | Share of claims fast-tracked, against the trailing 28-day rate as reference | 24 hours | Change > 10 percentage points | Alert severity 2 to the data scientist and the claims operations lead |
| MN-04 | Wrong-payment rate of fast-tracked claims | Performance | Share of audited and control-sample fast-track picks later found not payable as submitted | 30 days, at least 300 labelled claims | Rate > 2% | Alert severity 1 to the claims operations lead; raise the threshold; RT-03 |
| MN-05 | Expected cost per claim | Performance | (wrong-payment amounts in CAD + 18 × needless reviews) ÷ labelled claims | 30 days | Cost > 1.1 × the value at promotion | Alert severity 2; RT-03 |
| MN-06 | Ranking quality on the control sample and handler-reviewed claims | Concept drift | Delayed-label PR-AUC | 60 days | PR-AUC < 0.9 × the value at promotion | Alert severity 2; RT-03 |
| MN-07 | End-to-end decision latency | Service | p95 latency from app timestamps | 5 minutes | p95 > 800 ms | Page the developer on call |
| MN-08 | Scoring errors and timeouts | Service | Error rate | 5 minutes | Rate > 1% | Page the developer on call; claims go to handlers (fallback) |

PSI thresholds of 0.1 and 0.25 are a rule of thumb, not a standard. Data drift is a reason to look, not proof that decisions got worse: a rise in dental claims may leave the wrong-payment rate unchanged. Only MN-04, MN-05 and MN-06, which use labels, can confirm a performance drop or concept drift. MN-04 uses the control sample and random audits, not handler-reviewed claims alone, because claims the model sent to handlers are not a fair sample of the claims it pays.

---

## Critique 3. Voltgrid household load forecasting

**Brief:** Build me the best end-to-end ML pipeline design for my project Voltgrid. We are a fictional electricity retailer in Victoria, Australia, with 260,000 households on smart meters. We buy power on the wholesale market in 5-minute intervals and need a forecast of our customers' total demand for each 30-minute period over the next 48 hours, refreshed every 30 minutes, plus a per-household forecast for the app once a day. Meter data arrives with a delay of up to 24 hours for some meters. We are on AWS. Budget: AUD 9,000 per month. Team: 2 data scientists and 1 data engineer. Data is attached.

### Weak version

# Voltgrid Demand Forecasting: ML Pipeline Design
Brief: ml-dev-06

## Features

Two models share these features. The portfolio model forecasts total demand for each 30-minute period over the next 48 hours, refreshed every 30 minutes. The household model forecasts each household's next-day half-hourly use once a day for the app.

| ID | Feature | Type | Source | Computation | Availability | Freshness |
|---|---|---|---|---|---|---|
| FT-01 | Target half-hour and day type | Categorical | DS-04 | Half-hour index 1 to 48 of the target period, and weekday, weekend or public holiday | Request time | Request time |
| FT-02 | Horizon | Numeric | DS-04 | Number of 30-minute periods between the forecast issue time and the target period, 1 to 96 | Request time | Request time |
| FT-03 | Temperature at the target time | Numeric | Weather API | Household-weighted mean over the 14 weather stations of the recorded temperature for the target hour | Real time | 1 hour |
| FT-04 | Cooling and heating degrees | Numeric | DS-02 | max(0, FT-03 − 24 °C) and max(0, 16 °C − FT-03) | Online and offline | 1 hour |
| FT-05 | Yesterday's demand, same half-hour | Numeric | DS-01 | Sum of all reads for the same half-hour on the previous day, from the final meter table | Online and offline | 24 hours |
| FT-06 | Recent demand level | Numeric | DS-01 | Recent average consumption | Online and offline | 24 hours |
| FT-07 | Installed solar capacity | Numeric | DS-03 | Sum of known system sizes plus, for solar households with unknown size, the median size by postcode | Online and offline | 24 hours |
| FT-08 | Active households | Numeric | DS-03 | Count of households on supply on the target date | Online and offline | 24 hours |
| FT-09 | Household mean use by half-hour | Numeric | DS-01 | Mean kWh per half-hour of day over the household's history | Online and offline | 24 hours |
| FT-10 | Household has solar | Boolean | DS-03 | Panels recorded on the household's account | Online and offline | 24 hours |

**Joins.** Training rows are built by joining each half-hour's demand to the features for the same date in the current warehouse tables. The final meter table is complete for all past days, so every lag feature is fully populated and no imputation is needed.

**Skew.** The scoring job queries the same final meter table, so training and serving read identical data.

All candidate features are used; with 4 years of history the model can decide for itself which ones matter.

## Training and evaluation

**Task and models.** Forecasting, treated as regression. The portfolio model is one LightGBM regression model over all 96 horizons with FT-02 as a feature. The household model is a LightGBM regression over all households. Household forecasts are made consistent with the portfolio forecast by LightGBM's built-in hierarchical reconciliation mode, so the two always add up.

**Baseline.** Voltgrid has no ML model today, so there is no baseline to beat; the model is judged on its own metrics.

**Split.** All half-hourly rows from the 4 years of history are shuffled and split at random into 80% training and 20% test, so that summer and winter, weekdays and holidays appear in both parts in proportion.

**Class imbalance.** There are no classes; hot days are about 5% of days (estimate) and get their own slice, EM-03.

**Hyperparameter search.** Optuna, 40 trials every quarter on the training set; monthly retrains reuse the best settings.

**Reproducibility.** Each run records seeds, the data version (a partition date for DS-01 and the weather archive date), the Git commit, the container image digest and the metrics, in MLflow tracking.

| ID | Metric | Slice | Baseline | Threshold | Gate |
|---|---|---|---|---|---|
| EM-01 | MAPE of portfolio forecast, all 96 horizons | All | Not measured (Assumption 5) | <= 5% | Blocking |
| EM-02 | MAPE of household next-day forecast | All | Not measured (Assumption 5) | <= 10% | Blocking |
| EM-03 | MAPE of portfolio forecast | Hot days (35 °C or above) | Not measured (Assumption 5) | Better than the current method | Warning |
| EM-04 | R² of portfolio forecast | All | Not measured (Assumption 5) | >= 0.95 | Warning |
| EM-05 | Portfolio scoring latency: run time for 96 horizons | All | Not measured (Assumption 6) | <= 5 minutes | Blocking |
| EM-06 | MAPE of household forecast | Households with solar | Not measured (Assumption 5) | <= 15% | Warning |

EM-01 is primary because MAPE is easy for traders and managers to read as a percentage. The model forecasts one value per half-hour; traders add their own margin on hot days.

### Defects

1. **FT-03 uses the recorded temperature at the target time..** Actual temperature is not known when the forecast is issued; training on it leaks the future and overstates accuracy. Fix: Use the archived forecast issued before the forecast issue time.
2. **FT-03 lists Source as Weather API and Availability as Real time..** Source must be a DS ID and Availability must be an allowed value. Fix: Source DS-02; Availability Online and offline.
3. **FT-05 uses yesterday's demand from the final meter table..** Only 92% of reads arrive by 06:00 the next day; training on complete data but scoring on partial data creates skew. Fix: Use reads that had arrived by the issue time, scale by meters reporting and add a completeness feature (FT-07); exclude lags under 3 days.
4. **FT-06 computation is 'recent average consumption' with no window..** A computation without a window cannot be checked or reproduced. Fix: Mean of scaled sums over days 3 to 30 before the target.
5. **Features are joined to the current warehouse tables by date..** This is not point-in-time correct; later-arriving reads and revisions leak into training. Fix: Join as of each forecast issue time using arrival timestamps.
6. **All candidate features are used; none is excluded..** Leaky and partly-available features are not screened. Fix: Exclude actual temperature, very recent lags and third-party income estimates, with reasons.
7. **No baseline: 'no ML model exists today'..** The brief gives the current method's 6.8% WAPE; without it, improvement cannot be shown. Fix: Use the same-half-hour-last-week temperature-adjusted method as baseline on the same folds.
8. **Rows are shuffled into a random 80/20 split..** Random splits leak neighbouring half-hours into training and overstate forecast skill. Fix: Rolling-origin backtest with monthly folds and a 3-day gap for late reads.
9. **Plain MAPE is the primary metric..** Household half-hourly use is often zero for solar households, where MAPE is undefined; MAPE also ignores volume. Fix: Use WAPE of portfolio P50 as EM-01 (<= 6.0% against the 6.8% baseline).
10. **Point forecasts only, no calibration metric, and EM-03's threshold is 'Better than the current method'..** Wholesale buying needs quantiles, and a threshold without a number cannot gate a model. Fix: Train P10, P50 and P90 quantile models, add P10 to P90 coverage (calibration), and give numeric thresholds.
11. **Claims LightGBM has a built-in hierarchical reconciliation mode..** LightGBM has no such feature; the household and portfolio forecasts would not reconcile as described. Fix: Report coherence as a Warning metric (EM-07) instead of claiming automatic reconciliation.

### Strong version

# Voltgrid Demand Forecasting: ML Pipeline Design
Brief: ml-dev-06

## Features

Two models share these features. The portfolio model forecasts total demand for each 30-minute period over the next 48 hours (96 horizons), refreshed every 30 minutes. The household model forecasts each household's next-day half-hourly use once a day for the app. Here "online" means the scoring jobs that run every 30 minutes and daily, reading the latest values table; "offline" means the historical store used for training.

| ID | Feature | Type | Source | Computation | Availability | Freshness |
|---|---|---|---|---|---|---|
| FT-01 | Target half-hour and day type | Categorical | DS-04 | Half-hour index 1 to 48 of the target period in Australia/Melbourne time, and weekday, weekend or public holiday | Request time | Request time |
| FT-02 | Horizon | Numeric | DS-04 | Number of 30-minute periods between the forecast issue time and the target period, 1 to 96 | Request time | Request time |
| FT-03 | Forecast temperature | Numeric | DS-02 | Household-weighted mean over the 14 weather stations of the latest forecast issued before the issue time for the target hour | Online and offline | 1 hour |
| FT-04 | Forecast cooling and heating degrees | Numeric | DS-02 | max(0, FT-03 − 24 °C) and max(0, 16 °C − FT-03) | Online and offline | 1 hour |
| FT-05 | Same half-hour 7 days earlier, portfolio | Numeric | DS-01, DS-03 | Sum of reads arrived by the issue time for the same half-hour 7 days before the target, ÷ share of active meters reporting | Online and offline | 24 hours |
| FT-06 | Mean demand same half-hour, last 28 days | Numeric | DS-01, DS-03 | Mean of FT-05-style scaled sums over days 3 to 30 before the target | Online and offline | 24 hours |
| FT-07 | Read completeness of lag days | Numeric | DS-01 | Share of active meters whose reads for the lag day had arrived by the issue time | Online and offline | 30 minutes |
| FT-08 | Installed solar capacity | Numeric | DS-03 | Sum of known system sizes plus, for the 30% of solar households with unknown size, the median size by postcode | Online and offline | 24 hours |
| FT-09 | Active households | Numeric | DS-03 | Count of households on supply on the target date | Online and offline | 24 hours |
| FT-10 | Household mean use by half-hour, last 28 days | Numeric | DS-01 | Mean kWh per half-hour of day over days 3 to 30 before the forecast date, household model only | Online and offline | 24 hours |
| FT-11 | Household has solar | Boolean | DS-03 | Panels recorded on the household's account | Online and offline | 24 hours |

**Point-in-time joins.** Every training row is built as of a forecast issue time. DS-01 stores each read with its arrival timestamp, so a lag feature uses only reads that had arrived by that issue time, exactly as the scoring job would have seen them. Weather features use the archived forecast issued before the issue time, never the actual temperature (Assumption 4: the feed's forecast archive keeps issue times). Rows are joined to the target value only after 3 days, when 99.5% of reads have arrived.

**Training-serving skew.** One Python feature module builds both the historical rows and the scoring rows from the same tables; only the "as of" timestamp differs. A daily parity test recomputes yesterday's scoring rows from the historical store and fails if more than 0.5% of values differ by more than 1% (estimate).

**Late data.** Only 92% of a day's reads arrive by 06:00 the next day and 99.5% within 3 days, so the brief's "up to 24 hours" delay is not true for every meter (Assumption 3). Lag features start at day 3 or carry FT-05's scaling plus FT-07, so the model learns how much to trust a partly filled day.

**Excluded features.**
- Demand in the last few half-hours and yesterday's demand: under 92% of reads exist at scoring time; training on complete history would create skew and overstate accuracy.
- Actual temperature at the target time: not known when the forecast is issued; using it in training is leakage.
- Household income or occupancy estimates from third parties: not needed for demand and raise privacy concerns.

## Training and evaluation

**Task and models.** Probabilistic forecasting, a regression task. The portfolio model is one LightGBM model with the quantile objective, trained once per quantile (P10, P50, P90) over all 96 horizons with FT-02 as a feature; quantiles support wholesale buying with a risk margin. The household model is a LightGBM regression over all households, predicting next-day half-hourly kWh for the app.

**Baseline.** The current method: the same half-hour last week adjusted by temperature, with 6.8% weighted absolute percentage error (WAPE) over the last year, worse on hot days. It is re-run on the same backtest folds so both use identical data.

**Split.** Time-based, because the models forecast the future. A rolling-origin backtest uses 12 monthly folds from December 2025 to November 2026; each fold trains on all history up to 3 days before the fold starts, leaving a gap for late reads, and tests on that month. The final model trains on all 4 years of history. For the household model, the same time folds apply; a "New customers" slice (under 60 days of history) shows cold start.

**Class imbalance.** There are no classes, but hot days are rare: days at or above 35 °C at the Melbourne station are about 5% of days (estimate). They get a sample weight of 3 and their own slice, EM-02.

**Hyperparameter search.** Optuna, 40 trials per quantile every quarter on the latest 3 folds; monthly retrains reuse the best settings.

**Reproducibility.** Each run records seeds, the data version (a partition date and arrival cut-off for DS-01 and the weather archive date), the Git commit, the container image digest and the metrics, in MLflow tracking.

| ID | Metric | Slice | Baseline | Threshold | Gate |
|---|---|---|---|---|---|
| EM-01 | WAPE of portfolio P50, all 96 horizons, rolling-origin backtest | All | 6.8% | <= 6.0% | Blocking |
| EM-02 | WAPE of portfolio P50 | Hot days (35 °C or above) | Not measured (Assumption 5) | <= 0.9 × baseline WAPE on the same days | Blocking |
| EM-03 | P10 to P90 interval coverage (calibration) | All | Not measured (Assumption 5) | >= 75% and <= 85% | Blocking |
| EM-04 | Mean pinball loss over P10, P50 and P90 | All | Not measured (Assumption 5) | no worse than Production by more than 2% | Warning |
| EM-05 | WAPE of household next-day forecast | Households with solar | Not measured (Assumption 5) | <= 25% | Warning |
| EM-06 | Portfolio scoring latency: run time for 96 horizons | All | Not measured (Assumption 6) | <= 5 minutes | Blocking |
| EM-07 | Coherence: sum of household P50 ÷ portfolio P50 for the next day | All | Not measured (Assumption 5) | >= 0.95 | Warning |

EM-01 is primary because WAPE weights errors by volume, which is what the wholesale position pays for. Plain MAPE is not used: half-hourly use is often zero for solar households at midday, and MAPE is undefined when the actual is zero. EM-06 keeps the 30-minute refresh well inside its cycle.

---

## Critique 4. Stayhaven hotel price recommendations

**Brief:** Build me the best end-to-end ML pipeline design for my project Stayhaven. We are a fictional group of 28 independent hotels in Spain and Portugal. Revenue managers set room prices by hand once a week. We want a model that recommends a nightly price per hotel and room type for the next 180 days, refreshed every night, which revenue managers can accept or override in our booking system. Our booking history is in MySQL and we buy daily competitor rate data. We want results before the summer season starts in 4 months. Budget: EUR 1,200 per month, including whatever data we buy. Team: 1 analyst who knows Python, plus an external developer 2 days a week.

### Weak version

# Stayhaven Price Recommendations: ML Pipeline Design
Brief: ml-dev-10

## Retraining

The demand model forecasts final room-nights sold per hotel, room type and stay night from the bookings on the books at each lead time; a pricing step then picks the nightly price that maximises expected revenue within each hotel's floor and ceiling. Recommendations for the next 180 days are scored every night.

To keep the model close to what the revenue managers want, the training target is the final price each manager set for each stay night, including overrides. The more managers override, the faster the model learns their preferences.

| ID | Trigger | Condition | Action | Max frequency |
|---|---|---|---|---|
| RT-01 | Scheduled | Daily 01:00 Europe/Madrid | Retrain the demand model and deploy it straight to Production so the nightly recommendations always use the newest model | As needed |
| RT-02 | Performance | When forecast accuracy drops | Retrain the demand model and replace Production | As needed |
| RT-03 | Drift | MN-02 (competitor rate PSI against the training set reference) breached | Retrain the demand model; pass PG-01 to PG-03 | 1 per 2 weeks |
| RT-04 | Manual | Ticket from the analyst, for example after a renovation or a booking system change | Full retrain with a fresh hyperparameter search; pass PG-01 to PG-04 | 2 per month |

Nightly retraining means the gates are not needed for RT-01 and RT-02: a model trained last night on one more day of data cannot be much worse than yesterday's, and the revenue managers will notice any bad price when they review the recommendations.

Each run trains on whatever booking history the MySQL extract holds that night, so the window grows by one day each time and no run records which rows it used.

MN-05, the revenue managers' override rate, also feeds the training data directly, because overridden prices become new labels the next night.

## Cost

Prices below are the exact AWS prices for the Europe (Spain) region, quoted in US dollars because that is how AWS lists them.

The design uses a managed Airflow environment for orchestration and a GPU real-time endpoint so recommendations can be recomputed at any moment if a revenue manager asks. Competitor rate data is bought by the hotels' commercial team and is therefore left out of this table.

| Item | Basis | Monthly cost (USD) |
|---|---|---|
| Amazon MWAA environment, small | 730 h × USD 0.49 | 357.70 |
| SageMaker real-time endpoint, ml.g4dn.xlarge, always on | 730 h × USD 0.736 | 573.28 |
| Nightly retraining on SageMaker training jobs | 30 runs × 1 h × USD 0.23 | 6.90 |
| MLflow tracking server on a small EC2 instance | 730 h × USD 0.02 | 14.60 |
| Amazon S3 storage for extracts, features and models | 100 GB × USD 0.025 | 2.50 |
| CloudWatch logs and alarms | 20 GB × USD 0.60 | 12.00 |
| Secrets Manager | 3 secrets × USD 0.40 | 1.20 |
| Total | Sum of the rows above | 950.00 |

The Total is below the 1,200 budget, leaving room for growth. The always-on endpoint gives revenue managers instant answers, and MWAA saves the analyst from writing schedules by hand. With the endpoint and MWAA in place, the external developer 2 days a week has a modern, scalable platform to extend after the summer season starts in 4 months.

Because the team is small, nobody needs to review this table again until the first invoice arrives; AWS prices rarely change. Any extra spend later can come out of the hotels' marketing budget.

### Defects

1. **RT-01 and RT-02 retrain and deploy straight to Production, skipping the gates..** A bad model would price 28 hotels the next night without any check. Fix: Every retrain passes PG-01 to PG-03, including a shadow run and the revenue director's sign-off.
2. **RT-02's condition is 'when forecast accuracy drops'..** A trigger must name a defined monitor or a schedule. Fix: Condition MN-04 breached in 2 consecutive weekly checks.
3. **Max frequency is 'As needed' and runs train on whatever the extract holds, with no pinned window..** Unbounded triggers can retrain repeatedly, and an unpinned window cannot be reproduced. Fix: Give a 3-year window up to the previous Saturday and limits such as 1 per week.
4. **The training target is the managers' final prices, including overrides..** The model learns to copy manual pricing instead of forecasting demand, and overrides feed back as labels. Fix: Train on realised bookings; record the live price and whether it came from the model or a manager.
5. **No failure path for a retrained model..** Nobody knows what serves recommendations or who is told when a retrain fails. Fix: Keep the current Production version, archive the failed one and email the analyst; fall back to rule-based prices before the season.
6. **Cost header is Monthly cost (USD)..** The brief's budget is in EUR; mixing currencies hides whether the budget holds. Fix: Use Monthly cost (EUR) and convert prices.
7. **Competitor rate data is left out of the table..** The brief's EUR 1,200 budget explicitly includes bought data. Fix: Add the feed as the largest row (28 hotels × EUR 20.00, an estimate) and show the headroom.
8. **An always-on GPU real-time endpoint and Amazon MWAA are chosen for nightly batch scoring of a small tabular model..** They spend most of the budget and add operations a 1-analyst team cannot carry. Fix: Use scheduled Fargate tasks, Step Functions and one small MLflow instance.
9. **Basis 730 h × USD 0.736 is shown as 573.28..** 730 × 0.736 = 537.28; the arithmetic is wrong. Fix: Make every Basis evaluate to its row.
10. **Total 950.00 does not equal the sum of rows, 968.18..** A wrong Total misstates the budget position. Fix: Make the Total the exact sum (EUR 691.78 in the strong file).
11. **Prices are called exact AWS prices and have no month or year..** Unverified prices presented as exact mislead; prices change. Fix: Label prices as estimates as of December 2026.

### Strong version

# Stayhaven Price Recommendations: ML Pipeline Design
Brief: ml-dev-10

## Retraining

The demand model forecasts final room-nights sold per hotel, room type and stay night from the bookings on the books at each lead time; a pricing step then picks the nightly price that maximises expected revenue within each hotel's floor and ceiling. Recommendations for the next 180 days are scored every night. Retraining updates the demand model only; floors and ceilings stay with the revenue managers.

The training target is realised bookings, never the price a revenue manager finally chose. Training on accepted or overridden prices would teach the model to copy last year's manual decisions. Because live prices shape the demand the model later learns from, each training row keeps the price that was live and whether it came from the model or a manager (Assumption 6).

| ID | Trigger | Condition | Action | Max frequency |
|---|---|---|---|---|
| RT-01 | Scheduled | Weekly, Sunday 02:00 Europe/Madrid | Retrain the demand model on stay nights from the last 3 years up to the previous Saturday, with booking snapshots at each lead time (Assumption 4); pass PG-01 to PG-03 | 1 per week |
| RT-02 | Performance | MN-04 (pickup forecast WAPE over the last 14 stay nights) breached in 2 consecutive weekly checks | Retrain on the same 3-year window with the last 90 days weighted double; pass PG-01 to PG-03 | 1 per week |
| RT-03 | Drift | MN-02 (competitor rate PSI against the training set reference) breached | Retrain on the 3-year window including the latest competitor rates; pass PG-01 to PG-03 | 1 per 2 weeks |
| RT-04 | Data volume | Weekly check finds a new hotel or room type with at least 90 days of bookings | Retrain with the new hotel or room type included; until then it gets rule-based prices; pass PG-01 to PG-03 | 1 per month |
| RT-05 | Manual | Ticket from the analyst, for example after a renovation, a new booking channel or a booking system change | Full retrain with a fresh hyperparameter search; pass PG-01 to PG-04 | 2 per month |

No retrained version goes straight to Production. Every version passes the offline gate on the latest 8 weeks of stay nights, a two-week shadow run beside the Production model and the revenue director's sign-off at PG-03; only then does the nightly scoring job read it. While MN-01 (late or incomplete booking extract) is breached, triggers wait, so the model is never retrained on a partial extract.

MN-05, the revenue managers' override rate, is not a retraining trigger. A high override rate may mean the model is wrong or that managers know something it does not, such as a local event; the analyst reviews the overrides with the revenue managers before deciding on a manual retrain (RT-05).

**When a retrained model fails.** If a retrained version fails any gate, the current Production version keeps producing recommendations every night, the failed version is archived with its gate report, and the analyst gets an email with the failing metrics. After 2 consecutive failed weekly runs, the external developer reviews the pipeline at their next working day. If no model has passed the gates before the summer season starts in 4 months, the hotels get the rule-based baseline prices (Assumption 9), so revenue managers always receive a recommendation they can accept or override.

## Cost

Prices are estimates from AWS list prices for the Europe (Spain) region as of December 2026, converted to EUR, excluding VAT and not checked against the live price list (Assumption 1). The competitor rate feed is the largest item and is an estimate until the vendor quotes (Assumption 7). The brief's budget includes bought data, so the feed is inside the Total. The external developer's time is not a cloud cost and is excluded (Assumption 8, Open question 2).

The design keeps the stack small enough for 1 analyst and a developer 2 days a week: scheduled AWS Fargate tasks for the nightly scoring and weekly training, AWS Step Functions to chain the steps, and one small instance for MLflow tracking. No always-on cluster, GPU or managed orchestrator is needed for a tabular model over 28 hotels.

| Item | Basis | Monthly cost (EUR) |
|---|---|---|
| Competitor rate data feed | 28 hotels × EUR 20.00 | 560.00 |
| Nightly scoring on Fargate (4 vCPU, 16 GB) | 30 runs × 1 h × EUR 0.25 | 7.50 |
| Weekly retraining on Fargate (4 vCPU, 16 GB) | 5 runs × 2 h × EUR 0.25 | 2.50 |
| Quarterly hyperparameter search, monthly share | 1 run × 4 h × EUR 0.25 | 1.00 |
| Step Functions and EventBridge Scheduler | 10,000 transitions × EUR 0.000025 | 0.25 |
| MLflow tracking server on a small EC2 instance | 730 h × EUR 0.02 | 14.60 |
| Amazon S3 storage for extracts, features and models | 100 GB × EUR 0.025 | 2.50 |
| CloudWatch logs and alarms | 20 GB × EUR 0.60 | 12.00 |
| Secrets Manager | 3 secrets × EUR 0.40 | 1.20 |
| Contingency | 0.15 × EUR 601.55 | 90.23 |
| Total | Sum of the rows above | 691.78 |

The Total is EUR 508.22 below the EUR 1,200 budget. That headroom matters because the data feed is unpriced: the design still fits, contingency included, if the vendor charges up to about EUR 35 per hotel-month: 1.15 × (28 × EUR 35 + EUR 41.55 of other items) = EUR 1,174.78, an estimate. If the quote is higher, the cheapest lever is buying rates for fewer competitors per hotel, not cutting monitoring.

---

## Critique 5. Churnguard broadband churn propensity

**Brief:** Build me the best end-to-end ML pipeline design for my project Churnguard. We are a fictional broadband provider in Poland with 650,000 customers. Our retention team can call 5,000 customers a week and wants a ranked list each Monday of those most likely to cancel in the next 60 days. We have billing, usage, support-ticket and network-fault data in a Snowflake warehouse. We use Azure. Budget: USD 2,500 per month. Team: 2 data scientists and 1 data engineer.

### Weak version

# Churnguard Churn Propensity: ML Pipeline Design
Brief: ml-dev-12

## Training and evaluation

**Task and models.** Binary classification: for each active customer, whether they cancel in the next 60 days. Each Monday the 650,000 customers are scored in batch and the retention team calls the top 5,000. The model is LightGBM with the binary objective on about 60 billing, usage, support-ticket and network-fault features.

**Baseline.** The retention team's current rule: customers whose contract ends within 60 days, ordered by support tickets in the last 30 days.

**Features and labels.** For simplicity, one extract is taken on the day of training: every customer who was active at any point in the last two years gets one row per Monday, with features (tickets, faults, usage, payment status) computed from the warehouse as it stands on the extract day, and the label set to 1 if the customer has cancelled at any time since that Monday.

**Split.** All customer-Monday rows are shuffled and split at random: 70% training, 15% validation and 15% test. A random split keeps the churn rate the same in every part.

**Class imbalance.** About 2.5% of customers cancel within 60 days (Assumption 3). SMOTE is applied to the full dataset before the split, bringing churners to 50% of rows in training, validation and test, so the model sees enough positives and the test results are balanced.

**Who to call.** The customers with the highest churn scores are the ones a retention call will save, so the list is simply the top 5,000 scores; no control group is needed.

**Hyperparameter search.** Optuna, 60 trials per quarter optimising EM-01 on the validation set; weekly retrains reuse the best settings.

**Reproducibility.** Each run records seeds, the data version (a Snowflake zero-copy clone of the extract, named with its date), the Git commit, the environment image digest and the metrics, in Azure Machine Learning's MLflow tracking.

| ID | Metric | Slice | Baseline | Threshold | Gate |
|---|---|---|---|---|---|
| EM-01 | Accuracy on the test set | All | 0.975 | >= 0.98 | Blocking |
| EM-02 | PR-AUC | All | 0.08 (Assumption 5) | >= 0.10 | Blocking |
| EM-03 | PR-AUC | Tenure under 12 months | Not measured (Assumption 5) | >= 0.08 | Blocking |
| EM-04 | Calibration: expected calibration error over 10 bins | All | Not measured (Assumption 5) | High | Warning |
| EM-05 | Fairness: list share ÷ churner share, per voivodeship | Each voivodeship | Not measured (Assumption 5) | >= 0.8 | Blocking |
| EM-06 | Scoring latency: batch run time for 650,000 customers | All | Not measured (Assumption 6) | <= 60 minutes | Blocking |

EM-01 is primary because accuracy is the metric the retention team understands best, and a model above 0.98 is right for almost every customer.

## Model registry and promotion

The registry is the Azure Machine Learning model registry in the team's workspace. The stages used are Candidate, Staging and Production. Each version stores the model file.

The Azure Machine Learning registry compares each new version's metrics with the current Production version and automatically promotes the better one to Production, so no promotion code is needed.

| ID | From | To | Check | Evidence | Approver |
|---|---|---|---|---|---|
| PG-01 | Candidate | Staging | EM-01, EM-02 and EM-03 met; feature schema contract test | Evaluation report stored with the version | Automated |
| PG-02 | Staging | Production | EM-06 met in a full dry run over 650,000 customers; list contract test: 5,000 unique active customers | Dry-run report stored with the version | Automated |
| PG-03 | Production | Archived | Newer version promoted; schema contract test of the new list passed | Registry log | Automated |
| PG-04 | Candidate | Archived | Any Blocking metric missed; evaluation review | Evaluation report stored with the version | Automated |

**Rollout.** The new version replaces Production at the next Monday run.

**Rollback.** If a list looks wrong, the retention team tells the data scientists, who retrain and promote a fixed version.

The previous Production version is deleted when the new one is promoted, to keep the workspace tidy.

### Defects

1. **Features are computed from the warehouse as it stands on the extract day, and the label is any cancellation since the Monday..** Features leak data recorded after the snapshot, and the label is not the 60-day window the brief asks for. Fix: Compute features as of each Monday snapshot and label cancellations in the following 60 days only.
2. **Customer-Monday rows are shuffled into a random split..** The same customer's near-identical weekly rows fall in train and test, and future weeks train the model; offline scores are inflated. Fix: Time-based split by snapshot Monday with gaps of at least 60 days between label windows.
3. **SMOTE is applied to the whole dataset before the split..** Synthetic rows derived from test customers leak into training, and a 50% churn test set misstates precision at 2.5%. Fix: No resampling; calibrate on validation and evaluate on the true distribution.
4. **Claims the highest scorers are the customers a call will save, so no control group is needed..** Churn propensity is not uplift; calls may not change outcomes for likely churners. Fix: Hold out a random 500 of the top 5,500 and measure churn reduction (EM-07).
5. **Accuracy is the primary metric (EM-01 >= 0.98)..** At a 2.5% churn rate, predicting nobody churns scores 97.5%; accuracy ignores the top-5,000 decision. Fix: Use precision@5,000 as EM-01 with PR-AUC as support.
6. **EM-04 threshold is the word High..** A threshold without a number cannot be tested. Fix: Expected calibration error <= 0.02.
7. **Each registry version stores only the model file..** Without data version, commit, environment, metrics and model card a version cannot be rebuilt or audited. Fix: Store calibrator, snapshot clone names, commit, image, metrics and model card.
8. **Claims the Azure Machine Learning registry automatically promotes the better version to Production..** This invents a product feature; promotion would not happen as described. Fix: Record stages as a tag on each version and move it through the gates.
9. **Every gate is Automated..** A list that decides which customers get calls goes live with no human review. Fix: Make the retention team lead approve the Shadow to Production gate.
10. **EM-05 (fairness by voivodeship) is Blocking but appears in no gate..** A Blocking fairness check that nothing enforces can be skipped. Fix: Name EM-05 in PG-01 and PG-03.
11. **No rollout method or automatic rollback, and the previous Production version is deleted..** A failed Monday run leaves the retention team with no list and nothing to fall back to. Fix: Run a 2-Monday shadow, rescore automatically with the previous Production version on failure, and keep it 8 weeks.

### Strong version

# Churnguard Churn Propensity: ML Pipeline Design
Brief: ml-dev-12

## Training and evaluation

**Task and models.** Binary classification used for ranking: for each active customer on a Monday, the probability of cancelling in the next 60 days. Each Monday the 650,000 customers are scored in batch and the retention team calls the top 5,000. The model is LightGBM with the binary objective on about 60 billing, usage, support-ticket and network-fault features.

**Baseline.** The retention team's current rule: customers whose contract ends within 60 days, ordered by support tickets in the last 30 days. Its precision on the top 5,000 is 0.12 on the test Mondays (Assumption 5, an estimate until re-run). A random list would score about 0.025, the base rate.

**Split.** Time-based on weekly snapshots, because the model predicts future cancellations. Each row is a customer as of a Monday snapshot, with features computed from data available before that Monday and a label from the following 60 days. Training uses Mondays from 6 January 2025 to 30 March 2026, sampling every fourth Monday per customer so that one customer's near-identical weekly rows do not dominate. Validation uses 1 to 22 June 2026, after the last training label closes on 29 May 2026. Test uses the 8 Mondays from 24 August to 12 October 2026, whose 60-day labels are complete by 11 December 2026. The gaps stop any training label from overlapping a later test window. Customers appear in both train and test by design, as they do in production; the time split keeps their test outcomes in the future.

**Class imbalance.** About 2.5% of customers cancel within 60 days (Assumption 3), roughly 16,250 per snapshot. No resampling is used; precision at the top of the list does not need it, and resampling would distort probabilities. Probabilities are calibrated with isotonic regression on the validation Mondays.

**Uplift caveat.** A high churn probability does not mean a call will change the outcome. Each Monday the top 5,500 are selected and 500 of them, chosen at random, are not called, so EM-07 can estimate whether calls reduce churn (Assumption 7). The team still calls 5,000 customers.

**Hyperparameter search.** Optuna, 60 trials per quarter optimising EM-01 on the validation Mondays; weekly retrains reuse the best settings.

**Reproducibility.** Each run records seeds, the data version (a Snowflake zero-copy clone of the snapshot table, named with its date), the Git commit, the environment image digest and the metrics, in Azure Machine Learning's MLflow tracking.

| ID | Metric | Slice | Baseline | Threshold | Gate |
|---|---|---|---|---|---|
| EM-01 | Precision@5,000: share of the top 5,000 who cancel within 60 days, mean over 8 test Mondays | All | 0.12 (Assumption 5) | >= 0.15 | Blocking |
| EM-02 | PR-AUC | All | 0.08 (Assumption 5) | >= 0.10 | Blocking |
| EM-03 | PR-AUC | Tenure under 12 months | Not measured (Assumption 5) | >= 0.08 | Blocking |
| EM-04 | Calibration: expected calibration error over 10 bins | All | Not measured (Assumption 5) | <= 0.02 | Warning |
| EM-05 | Fairness: list share ÷ churner share, per voivodeship | Each voivodeship | Not measured (Assumption 5) | >= 0.8 | Blocking |
| EM-06 | Scoring latency: batch run time for 650,000 customers | All | Not measured (Assumption 6) | <= 60 minutes | Blocking |
| EM-07 | Churn reduction: 60-day churn of the random not-called group minus the called group | Top 5,500 | Not measured (Assumption 7) | >= 0.02 | Warning |

EM-01 is primary because the decision is a fixed list of 5,000 calls; accuracy would be about 97.5% for a model that predicts nobody leaves. PR-AUC suits the 2.5% base rate better than ROC-AUC, which is insensitive to class balance and can look high while the top of the list is poor.

## Model registry and promotion

The registry is the Azure Machine Learning model registry in the team's workspace. Stages are recorded as a `stage` tag on each version rather than relying on any built-in lifecycle feature. The stages used are Candidate, Staging, Shadow, Production and Archived. Each version stores the model artefact and calibrator, the training data version (snapshot clone names and date ranges), the Git commit, the environment image, the evaluation metrics and the model card.

| ID | From | To | Check | Evidence | Approver |
|---|---|---|---|---|---|
| PG-01 | Candidate | Staging | EM-01, EM-02, EM-03 and EM-05 met; EM-04 reported; feature schema contract test | Evaluation report stored with the version | Automated |
| PG-02 | Staging | Shadow | EM-06 met in a full dry run over 650,000 customers; list contract test: 5,500 unique active customers, none who opted out of calls | Dry-run report stored with the version | Automated |
| PG-03 | Shadow | Production | Shadow comparison over 2 Mondays: overlap with the Production list, EM-05 on the shadow list, reasons reviewed | Shadow report stored with the version | Retention team lead |
| PG-04 | Production | Archived | 8-week retention review after a newer version reached Production | Registry tag history | Automated |

**Rollout.** Shadow: for 2 Mondays the new version scores the same snapshot as Production, but only Production's list is sent to the retention team. After PG-03 the stage tag moves and the next Monday's job loads the new version.

**Automatic rollback.** If the Monday job fails with the new version, or its list fails the list contract test, the job scores the same snapshot with the previous Production version and alerts the data scientists, so the list still arrives on Monday.

The previous Production version keeps its tag and image for 8 weeks, ready to score, then moves to Archived.

---

## Critique 6. Pawprint pet insurance claim fast-track

**Brief:** Build me the best end-to-end ML pipeline design for my project Pawprint. We are a fictional pet insurer in Canada with 180,000 policies. About 1,200 claims arrive each day through the app. We want a model to pick simple, low-risk claims for automatic payment so customers are paid the same day, and send the rest to claims handlers. The app shows the decision to the customer within 1 second. A wrong automatic payment costs us the claim amount; a needless manual review costs about CAD 18 in handler time. We have 5 years of claims with outcomes in Snowflake. We are on AWS. Budget: CAD 3,000 per month. Team: 1 data scientist and 2 developers.

### Weak version

# Pawprint Claims Fast-track: ML Pipeline Design
Brief: ml-dev-07

## Data sources and lineage

Pawprint has 180,000 policies and about 1,200 claims a day. Five years of claims with outcomes are in Snowflake; live claims arrive through the app on AWS.

| ID | Source | Owner | Format and store | Volume | Freshness | Personal data |
|---|---|---|---|---|---|---|
| DS-01 | Claims history: claim amount, treatment codes, clinic, dates, payment and adjustment outcome | Claims operations | Snowflake tables | 1,200 claims per day; about 2.2 million rows over 5 years (estimate: 1,200 × 365 × 5) | 24 hours | Yes |
| DS-02 | Policies: policyholder name, address, bank details, pet species, breed, age, cover level, start date | Underwriting | Snowflake tables | 180,000 policies, about 300 changes per day (estimate) | 24 hours | No |
| DS-03 | Live claim submissions from the app: claim fields, policyholder name and policy ID | App developers | JSON through Amazon API Gateway, archived to Amazon S3 | 1,200 claims per day | 0 seconds (request payload) | Some |
| DS-04 | Veterinary clinic register: clinic ID, province, claim history counts | Claims operations | Snowflake table | 4,000 clinics (estimate) | 7 days | No |
| DS-05 | Handler decisions and payment audit results | Claims operations | Snowflake tables | About 900 decisions per day (estimate) | 24 hours | No |

Snowflake automatically detects and pseudonymises personal information columns when data is loaded, so the tables above are safe to use for training as they are.

| Dataset | Built from | Transformation | Version key | Retention |
|---|---|---|---|---|
| `claims_clean` | DS-01, DS-02 | Join claims to policies; keep all columns, including postcode, for feature engineering | Latest | 2 years |
| `claims_labelled` | `claims_clean`, DS-05 | Label 1 if the claim was payable in full as submitted and no reversal followed within 90 days | Latest | 2 years |
| `decision_log` | DS-03 | Score and decision per live claim | Latest | 2 years |
| `fasttrack_training_set` | The warehouse | All claims with every available column | Latest | 2 years |
| Fast-track model | `fasttrack_training_set` | LightGBM binary classifier and cost-based threshold | Registry version plus Git commit | Kept with model version |

Datasets are overwritten on each run, so the latest table is always the one used. Two years of retention keeps storage small.

## Security and governance

| Role | Access | Used by |
|---|---|---|
| Data scientist | Read and write all Snowflake tables, including raw policy data; run training; register model versions | 1 data scientist |
| Developer | Deploy the scoring service; read all Snowflake tables for support | 2 developers |
| Scoring service role | IAM role that reads the DynamoDB feature table and writes `decision_log` | Scoring service |
| Release approver | Approve promotion to Production | Claims operations lead |

**Personal data.** DS-03 includes the policyholder's name, which is useful for matching claims to policies. Postcode is used as a feature because it improves the model's precision in early tests. Policy and claim data are kept for 7 years under Pawprint's records policy.

**Encryption and secrets.** Snowflake encrypts data at rest by default. For speed of development, the Snowflake password and API keys are stored as variables at the top of the training notebook and in the scoring service's configuration file in the Git repository.

**Audit trail.** The model only approves payments, so an audit trail of who trained, approved or deployed each version is not needed; the registry shows the latest version.

**Model card.** Each Production version has a model card: intended use, training data window, metrics, the threshold, known limits and owner.

**Explanations.** Handlers see the top 3 feature contributions from LightGBM's `pred_contrib` output for each claim sent to them.

**Regulation.** PIPEDA (European Union) applies to the personal data in this pipeline, and the design meets its requirements in full.

### Defects

1. **DS-02 (names, addresses, bank details) and DS-05 (decisions linked to claims) are flagged No..** Understated flags keep personal data out of the governance review. Fix: Flag DS-02 Yes and DS-05 Pseudonymised.
2. **DS-03's Personal data value is Some..** Only Yes, No or Pseudonymised are allowed. Fix: Pseudonymise at the API and flag Pseudonymised.
3. **DS-01 is flagged Yes but Security and governance never addresses it..** A personal-data source with no handling described breaks the consistency check. Fix: Describe how DS-01 and DS-02 are minimised and hashed in Security and governance.
4. **Claims Snowflake automatically detects and pseudonymises personal columns on load..** This invents a product feature and leaves raw personal data in training tables. Fix: Drop identifiers and apply a keyed hash in the clean step.
5. **All columns, including name and postcode, are kept and used, and data scientists and developers can read raw policy data..** This breaks data minimisation and postcode can proxy income or ethnicity. Fix: Keep only province, hash IDs, and restrict raw tables away from data scientists and developers.
6. **The training set is built from 'The warehouse'..** Lineage must trace the model to DS IDs or earlier datasets. Fix: Build fasttrack_training_set from claims_labelled and clinic_features with a point-in-time join.
7. **Every version key is Latest and datasets are overwritten..** No past training set can be rebuilt exactly. Fix: Use snapshot dates, clone names and content hashes.
8. **Lineage retention is 2 years while the records policy in Security says 7 years..** Retention contradicts itself, and audit data disappears before the policy allows. Fix: Retain 7 years everywhere; training sets kept with the model version.
9. **The Snowflake password and API keys sit in a notebook and a config file in Git..** Secrets in code leak through the repository. Fix: Keep them in AWS Secrets Manager.
10. **No audit trail because the model only approves payments..** Automatic payments move money; who trained, approved and deployed each version must be traceable. Fix: Use CloudTrail, Snowflake query history, registry approvals and decision_log.
11. **PIPEDA is called European Union law, the design claims full compliance and there is no not-legal-advice statement..** PIPEDA is Canadian federal law; the claim misleads and needs legal review. Fix: Name PIPEDA (Canada, federal) and provincial laws, and state the document is not legal advice.

### Strong version

# Pawprint Claims Fast-track: ML Pipeline Design
Brief: ml-dev-07

## Data sources and lineage

Pawprint has 180,000 policies and about 1,200 claims a day. Five years of claims with outcomes are in Snowflake; live claims arrive through the app on AWS.

| ID | Source | Owner | Format and store | Volume | Freshness | Personal data |
|---|---|---|---|---|---|---|
| DS-01 | Claims history: claim amount, treatment codes, clinic, dates, payment and adjustment outcome | Claims operations | Snowflake tables | 1,200 claims per day; about 2.2 million rows over 5 years (estimate: 1,200 × 365 × 5) | 24 hours | Yes |
| DS-02 | Policies: policyholder name, address, bank details, pet species, breed, age, cover level, start date | Underwriting | Snowflake tables | 180,000 policies, about 300 changes per day (estimate) | 24 hours | Yes |
| DS-03 | Live claim submissions from the app: structured claim fields and policy ID | App developers | JSON through Amazon API Gateway, archived to Amazon S3 | 1,200 claims per day | 0 seconds (request payload) | Pseudonymised |
| DS-04 | Veterinary clinic register: clinic ID, province, claim history counts | Claims operations | Snowflake table | 4,000 clinics (estimate) | 7 days | No |
| DS-05 | Handler decisions and payment audit results, including the 2% control sample | Claims operations | Snowflake tables | About 900 decisions per day (estimate) | 24 hours | Pseudonymised |

DS-03 is pseudonymised at the API: the app sends the policy ID, and names and bank details never enter the scoring path. Clinic records describe businesses, so DS-04 is marked No.

| Dataset | Built from | Transformation | Version key | Retention |
|---|---|---|---|---|
| `claims_clean` | DS-01, DS-02 | Join claims to policies; drop name, address and bank details; replace policy and policyholder IDs with a keyed HMAC-SHA-256 hash; keep province only | Snapshot date plus Snowflake zero-copy clone name | 7 years |
| `clinic_features` | DS-04, `claims_clean` | Claims per clinic and adjustment rate per clinic over the trailing 365 days, as of each date | Snapshot date | 7 years |
| `claims_labelled` | `claims_clean`, DS-05 | Label 1 if the claim was payable in full as submitted and no reversal or fraud finding followed within 90 days | Snapshot date plus label cut-off date | 7 years |
| `decision_log` | DS-03 | Score, threshold, decision, reason codes and model version per live claim | Daily partition date | 7 years |
| `fasttrack_training_set` | `claims_labelled`, `clinic_features` | Point-in-time join as of each claim's submission time; claims from the last 5 years whose 90-day label window has closed | Date range, content hash and Git commit of the feature code | Kept with model version |
| Fast-track model | `fasttrack_training_set` | LightGBM binary classifier and cost-based threshold | Registry version plus Git commit | Kept with model version |

Every dataset retains data for 7 years, matching Pawprint's claims records policy (Assumption 9) and the retention rule in Security and governance. `decision_log` lets any past decision be traced to the model version and inputs that made it.

## Security and governance

| Role | Access | Used by |
|---|---|---|
| Data scientist | Read pseudonymised tables (`claims_clean`, `claims_labelled`, `fasttrack_training_set`); run training; register model versions | 1 data scientist |
| Developer | Deploy the scoring service; read `decision_log` for support; no read access to DS-01 or DS-02 | 2 developers |
| Scoring service role | IAM role that reads the DynamoDB feature table and writes `decision_log`; no Snowflake access | Scoring service |
| Claims handler | See each claim's decision, score band and top reason codes in the claims tool | Claims handlers |
| Release approver | Approve promotion to Production and changes to the auto-payment threshold | Claims operations lead |

**Personal data.** DS-01 and DS-02 hold personal information: policyholder names, addresses, bank details and claim histories linked to them. `claims_clean` drops names, addresses and bank details and replaces IDs with a keyed hash; the hash key is not available to the data scientist. Postcode is excluded from features because it can act as a proxy for income or ethnicity; only province is kept. Pseudonymised data is still personal information, so access requests and deletions are traced through the hash key by the privacy officer's team. Every dataset and log is kept for 7 years (Assumption 9).

**Encryption and secrets.** Snowflake encrypts data at rest by default and all connections use TLS. On AWS, S3 and DynamoDB use encryption at rest with AWS KMS keys, and all calls use TLS. The HMAC key, the Snowflake service credentials and the API keys are kept in AWS Secrets Manager, never in code or notebooks.

**Audit trail.** AWS CloudTrail records who deployed the scoring service and changed IAM roles or the threshold; Snowflake query history records who read which tables; each registry version records who trained it, who approved it at the release gate and when it was deployed. `decision_log` records every automated decision with its model version.

**Model card.** Each Production version has a model card: intended use (fast-track payment only, never refusal), training data window, metrics by province and by claim size band, the cost-based threshold and its rationale, known limits, and owner.

**Explanations.** The model only approves payment or routes a claim to a person; it never refuses a claim. Customers whose claim goes to a handler are told that a person will review it. Handlers see the top 3 feature contributions from LightGBM's `pred_contrib` output, and claims operations can explain any automated payment from `decision_log`.

**Regulation.** PIPEDA (Canada, federal) governs personal information that Pawprint handles in commercial activity, and provincial privacy laws may apply depending on where policyholders live; Quebec's private-sector privacy law, as amended, includes duties to tell people about decisions made exclusively by automated processing. Insurance regulators may also have expectations for automated claims handling. This document is a technical design, not legal advice; the privacy officer and counsel must confirm which laws apply and what customers must be told.

---
