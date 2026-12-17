# Churnguard Broadband Churn Propensity: ML Pipeline Design
Brief: ml-dev-12

## Executive summary

Churnguard gets a weekly churn propensity model: a LightGBM binary classifier scores all 650,000 customers for cancellation within 60 days, and the retention team receives the 5,000 highest-scored customers each Monday (DD-01). Scoring is Batch on Snowflake and Azure Machine Learning, with a budgeted Total of 100 minutes inside a 180-minute window (DD-02). The primary metric, EM-01, is precision at 5,000 of at least 0.14, against an estimated 0.09 for a rules baseline. Features are dated snapshot tables (DD-03), and a monthly retrain runs in shadow for a month and needs two named approvers (DD-04). Estimated cost is USD 214.94 a month against USD 2,500. The biggest risk is label delay: true performance is known only two months late.

## Context and requirements

Churnguard is a fictional broadband provider in Poland with 650,000 customers. Every Monday the retention team phones customers it thinks are about to cancel, and it can reach 5,000 a week. Today there is no ranking, so calls go to whoever a manager remembers. The model gives each customer a probability of cancelling in the next 60 days and publishes a ranked call list. The data is billing, usage, support-ticket and network-fault tables in a Snowflake warehouse, and the team is 2 data scientists and 1 data engineer on Azure. Nothing is scored on request: the model runs once a week.

| ID | Requirement | Value | Source |
|---|---|---|---|
| RQ-01 | Customers scored each week | 650,000 customers, one score each | Brief |
| RQ-02 | Call capacity | 5,000 customers per week | Brief |
| RQ-03 | Batch window | 180 minutes Max, from 04:00 to 07:00 Europe/Warsaw on Monday | Assumption 2 |
| RQ-04 | Prediction horizon | Cancellation within the next 60 days | Brief |
| RQ-05 | Monthly budget | USD 2,500 per month | Brief |
| RQ-06 | Label delay | A cancellation outcome is complete 67 days after the scoring date | Assumption 3 |
| RQ-07 | Compliance | GDPR applies to customer billing, usage and ticket data | Assumption 6 |
| RQ-08 | Team | 2 data scientists and 1 data engineer | Brief |
| RQ-09 | Cloud and stack | Azure, with data in a Snowflake warehouse | Brief |
| RQ-10 | Business outcome | More cancelling customers reached per call than today's manual choice | Assumption 7 |

## Pipeline architecture

```mermaid
flowchart LR
  DS1[DS-01 Billing invoices and payments] --> ING[Ingest: Snowflake snapshot task]
  DS2[DS-02 Daily usage per customer] --> ING
  DS3[DS-03 Support tickets] --> ING
  DS4[DS-04 Network fault events] --> ING
  DS6[DS-06 Contracts and cancellations] --> ING
  ING --> VAL[Validate: contract tests]
  VAL --> FEAT[Build features from shared SQL views]
  FEAT --> FT[(Feature snapshot tables in Snowflake)]
  FT --> TRAIN[Train: LightGBM in Azure ML]
  TRAIN --> EVAL[Evaluate: rolling backtest by week]
  EVAL --> REG[Azure ML model registry]
  REG --> DEP[Deploy: set the scoring version]
  DEP --> SCORE[Serve: Monday batch job]
  FT --> SCORE
  SCORE --> LIST[Ranked call list in CRM]
  LIST --> DS5[DS-05 Retention call outcomes]
  DS5 --> ING
  SCORE --> MON[Monitor: Evidently and Azure Monitor]
  MON -->|retraining trigger| TRAIN
```

| Stage | Component | Tool | Trigger | Output |
|---|---|---|---|---|
| Ingest | Weekly snapshot of the source tables | Snowflake tasks and SQL | Weekly, Monday 04:00 Europe/Warsaw | `raw_snapshot` partition |
| Validate | Row counts, nulls and value ranges | Contract tests written with Great Expectations, run as a pipeline step | Snapshot has landed | Validation report per snapshot |
| Feature | Feature build | One SQL view set in Snowflake, run by the pipeline | Contract tests green | `feature_snapshot` partition |
| Train | Model fit and search | LightGBM and Optuna on an Azure ML compute cluster | Monthly, first Sunday 22:00 Europe/Warsaw | Model artefact with run record |
| Evaluate | Backtest and slice report | Azure ML pipeline job with MLflow tracking | Fit job completed | Evaluation report |
| Register | Model versions and stage tags | Azure ML model registry | Backtest report written | New version, tag Candidate |
| Deploy | Pin the version used for scoring | Azure ML pipeline parameter, changed through a pull request | A gate approved the version | Pinned Production or Shadow version |
| Serve | Weekly scoring and list publish | Azure ML batch job writing to Snowflake and the CRM import | Weekly, Monday 04:00 Europe/Warsaw | `churn_scores` table and a call list of 5,000 |
| Monitor | Data, score and outcome monitors | Evidently, Azure Monitor alerts | Weekly, after scoring | Metrics table plus alert messages |
| Retrain | Retrain orchestration | Azure ML pipeline schedule and a ticket queue | Alert from a monitor, or a ticket | Fresh fit job |

## Data sources and lineage

| ID | Source | Owner | Format and store | Volume | Freshness | Personal data |
|---|---|---|---|---|---|---|
| DS-01 | Billing: invoices, payments, tariff and price changes | Finance data owner | Snowflake tables | About 650,000 invoices per month (estimate) | 24 hours | Yes |
| DS-02 | Usage: daily data volume and sessions per customer | Network data owner | Snowflake tables | About 650,000 rows per day (estimate) | 24 hours | Pseudonymised |
| DS-03 | Support tickets: opened time, category, status | Customer care lead | Snowflake tables | About 9,000 tickets per day (estimate) | 24 hours | Yes |
| DS-04 | Network faults by address: start, end, type | Network operations lead | Snowflake tables | About 1,500 fault events per day (estimate) | 1 hour | Pseudonymised |
| DS-05 | Retention call outcomes from the CRM | Retention team lead | CRM export loaded to Snowflake | Up to 5,000 rows per week | 7 days | Yes |
| DS-06 | Contracts and cancellations: start, minimum term, tariff, termination date | Sales operations lead | Snowflake tables | About 650,000 rows, updated daily (estimate) | 24 hours | Yes |

| Dataset | Built from | Transformation | Version key | Retention |
|---|---|---|---|---|
| `raw_snapshot` | DS-01, DS-02, DS-03, DS-04, DS-06 | Weekly copy of each source as of the scoring date; names and addresses replaced by a keyed hash | Snapshot date plus Snowflake table clone name | 24 months |
| `churn_labels` | DS-06 | One row per customer and scoring date: 1 if a termination is dated within 60 days after it, else 0 | Snapshot date plus label cut-off date | 24 months |
| `call_outcomes` | DS-05 | Call result per customer and week, joined by the hashed key | Load date partition | 24 months |
| `feature_snapshot` | `raw_snapshot`, `call_outcomes` | One row per customer and scoring date with the FT features computed from rows dated before it | Snapshot date plus feature SQL commit | 24 months |
| `training_set` | `feature_snapshot`, `churn_labels` | Feature rows joined to mature labels for the training window, with fold labels | Date range, SQL commit and content hash | Kept with model version |
| Churn model | `training_set` | LightGBM fit and probability calibration | Azure ML version number and the commit | Kept with model version |

Because snapshots are zero-copy clones named by date, last quarter's training table can be recreated by replaying its date range at its commit; comparing hashes confirms the copy is identical.

## Features

| ID | Feature | Type | Source | Computation | Availability | Freshness |
|---|---|---|---|---|---|---|
| FT-01 | Tenure in months | Numeric | DS-06 | Months from contract start to the scoring date | Offline only | 24 hours |
| FT-02 | Months to end of minimum term | Numeric | DS-06 | Months from the scoring date to the end of the minimum term, 0 if already past | Offline only | 24 hours |
| FT-03 | Average monthly bill | Numeric | DS-01 | Mean invoice amount over the 3 invoices before the scoring date | Offline only | 24 hours |
| FT-04 | Price rise in last 90 days | Boolean | DS-01 | True if the tariff price rose in the 90 days before the scoring date | Offline only | 24 hours |
| FT-05 | Late payments | Numeric | DS-01 | Count of invoices paid more than 7 days late in the last 6 months | Offline only | 24 hours |
| FT-06 | Usage trend | Numeric | DS-02 | Mean daily data volume in the last 28 days divided by the mean in the 28 days before | Offline only | 24 hours |
| FT-07 | Days since last usage | Numeric | DS-02 | Days between the last day with any usage and the scoring date | Offline only | 24 hours |
| FT-08 | Recent tickets | Numeric | DS-03 | Count of tickets opened in the last 60 days | Offline only | 24 hours |
| FT-09 | Open ticket | Boolean | DS-03 | True if a ticket opened in the last 30 days is still open at the scoring date | Offline only | 24 hours |
| FT-10 | Network faults at the address | Numeric | DS-04 | Count of fault events at the customer's address in the last 30 days | Offline only | 1 hour |
| FT-11 | Recent retention call | Boolean | DS-05 | True if the customer received a retention call in the 90 days before the scoring date | Offline only | 7 days |
| FT-12 | Tariff family | Categorical | DS-06 | Tariff family code valid at the scoring date | Offline only | 24 hours |

Every feature is Offline only because scoring is a weekly batch job; nothing is looked up when a customer acts.

**Point-in-time joins.** Each training row for scoring date D is built as the Monday run on D would have seen it: only rows dated before D enter the features, and the label is attached only from rows dated after D. Features are never taken as of today, so nothing from after the scoring date reaches a training row.

**Training-serving skew.** The same SQL views, fixed by one Git commit, produce the rows used to fit and the rows used to score. Each week MN-08 recomputes the previous Monday's scored rows through the fitting code; more than 0.1% of cells off by over 0.5% (an estimate) is a failure.

**Excluded features.**
- Free-text ticket bodies: personal data with little predictive value, and a privacy risk (RQ-07).
- Whether the customer has asked for a termination quote: recorded only when cancellation is already under way, so it leaks the label.
- Postcode-level income and age bands: proxies for protected characteristics, with no reason strong enough to justify them (RQ-07).
- Retention call outcome of the same week: recorded after the scoring date.

## Training and evaluation

**Task and model.** The task is binary classification of whether a customer cancels in the next 60 days, read as a ranking. The model family is LightGBM gradient-boosted trees, which handles mixed numeric and categorical inputs, missing values and a few hundred thousand rows on a small compute cluster. Probabilities are calibrated on the validation window, so the ranking can also be read as a risk score.

**Baseline.** A hand-written rule score: customers inside the last 3 months of their minimum term, plus those with 2 or more tickets in 60 days, ranked by tenure. It is the nearest thing to today's manual choice (Assumption 7).

**Split.** By time, since the aim is to predict later weeks. The newest 12 weekly scoring dates with mature labels are the test window, the 12 before them validation, and earlier dates train. A gap of 67 days sits between train and validation so that no label peeks into the next window. Customers repeat across weeks, so a customer never appears in both train and test of the same fold. A random split would leak later behaviour.

**Class imbalance.** About 3% of customers cancel in 60 days (Assumption 4). Training uses class weights of up to 10 on the positive class, and every metric is computed on the real, unweighted test distribution. Accuracy is not used: predicting that nobody cancels scores about 0.97.

**Hyperparameter search.** Optuna runs monthly with 40 trials of about 6 minutes each on mean validation PR-AUC; weekly scoring reuses the best parameters.

**Reproducibility.** MLflow tracking stores, for every run, the random seeds, the `training_set` date range and its hash, the Git commit and the container image digest; the registry entry links back to that run.

| ID | Metric | Slice | Baseline | Threshold | Gate |
|---|---|---|---|---|---|
| EM-01 | Precision at 5,000 on the test window: cancelling customers among the 5,000 highest scores | All | 0.09 rules baseline (Assumption 7) | >= 0.14 | Blocking |
| EM-02 | PR-AUC of the cancellation probability | All | 0.06 (Assumption 7) | >= 0.12 | Blocking |
| EM-03 | Precision at 5,000 within the group | Tenure under 12 months | 0.06 (Assumption 7) | >= 0.10 | Blocking |
| EM-04 | Calibration error: expected calibration error over 10 bins | All | Not measured (Assumption 7) | <= 0.02 | Warning |
| EM-05 | Calls per cancelling customer reached (business cost), computed as 1 ÷ EM-01 | All | 11.1 calls (Assumption 7) | <= 7.2 | Warning |
| EM-06 | Precision at 5,000 within each region | Region = each voivodeship | Not measured (Assumption 7) | no worse than EM-01 by more than 0.04 | Warning |
| EM-07 | Scoring time for 650,000 customers (throughput) | All | Not measured (Assumption 7) | <= 10 minutes | Blocking |

EM-01 is primary because the team can phone only 5,000 customers; a metric over the whole base would reward a ranking that never reaches a call.

## Model registry and promotion

Registry: Azure Machine Learning, with MLflow tracking behind it. The stages used are Candidate, Staging, Shadow, Production and Archived. Azure ML model versions carry tags, so the stage is held as a tag on the version; this should be confirmed against the current documentation (unverified). Attached to every version: the model artefact, the data version (date range and content hash), the commit, the environment image digest, the metrics from evaluation and its model card.

| ID | From | To | Check | Evidence | Approver |
|---|---|---|---|---|---|
| PG-01 | Candidate | Staging | EM-01, EM-02, EM-03 and EM-07 met; EM-04, EM-05 and EM-06 reported; feature schema contract test | Backtest report attached to the version | Automated |
| PG-02 | Staging | Shadow | Rehearsal on last Monday's snapshot: list contract test (650,000 rows, 5,000 ranked, no customer twice) and EM-07 | Rehearsal log | Automated |
| PG-03 | Shadow | Production | Four weekly shadow runs: MN-09 overlap acceptable, and EM-01 on matured labels within 0.01 of Production | Shadow report | Data science lead and retention team lead |
| PG-04 | Production | Archived | A newer version passed PG-03, or MN-05 was breached within 8 weeks of promotion | Registry tag change and alert record | Automated |

**Rollout.** Every version first runs in shadow: it is scored every Monday next to Production, but its list is never sent to the retention team. After 4 weeks and sign-off the pinned version is switched in one pull request, a blue-green swap with no gradual traffic percentages, because the list is produced only once a week.

**Automatic rollback.** A failed list contract test or a MN-07 breach before publishing means last Production version scores that Monday instead. A MN-05 breach inside 8 weeks of a promotion makes the controller restore the former version and notify the data science lead.

The former Production version is kept ready, artefact and image included, for 8 weeks so it can be restored in one step; after that it becomes Archived.

## Serving and latency budget

Serving is Batch only. An Azure ML pipeline schedule starts on Monday at 04:00 Europe/Warsaw (Assumption 2). One job reads the pinned feature snapshot from Snowflake, scores 650,000 customers on a single compute node, ranks them, writes `churn_scores` and sends the top 5,000 plus a reserve of 2,500 to the CRM import. There is no real-time request path.

**Window and schedule.** 180 minutes, 04:00 to 07:00 (RQ-03); the budget below leaves 80 spare minutes.

**Fallback.** When MN-07 sees no list by 06:30, a second job publishes the previous Production version's scores from last week's features if they are fresher than 7 days, and otherwise the rules baseline list. The retention team always has a list by 07:00.

| Stage | Budget (minutes) | Percentile | Notes |
|---|---|---|---|
| Snapshot of source tables | 20 | Max | Snowflake task, one warehouse |
| Validate snapshot | 10 | Max | Great Expectations |
| Build features for 650,000 customers | 25 | Max | One SQL definition |
| Score and calibrate | 10 | Max | EM-07 |
| Rank and select the 5,000 | 5 | Max | Exclusions from the retention team |
| Publish to the CRM and verify | 10 | Max | Contract test |
| Retry allowance for one failed step | 20 | Max | Pipeline retry |
| Total | 100 | Max | 80 minutes inside the 180-minute window |

Summing the per-stage maximums is a conservative budget rather than an exact distribution of run times; MN-07 logs the actual publish time each Monday.

## Monitoring and drift

**Label delay.** A cancellation outcome is complete 67 days after the scoring date (RQ-06), so true precision at 5,000 is known about two months late. Before labels arrive, data quality, input drift and score drift monitors apply. The drift reference is the training set of the Production version, and the score reference is the previous 8 weekly score distributions.

| ID | Signal | Kind | Method | Window | Threshold | Action |
|---|---|---|---|---|---|---|
| MN-01 | Rows per source snapshot | Data quality | Count against the previous 4 snapshots | 1 weekly run | Any source drops more than 2% | Block the run; alert data engineer, severity 2 |
| MN-02 | Null rate of the 12 features | Data quality | Share of nulls per feature | 1 weekly run | Any feature above 5% | Alert data engineer, severity 3; block promotion |
| MN-03 | Distribution of FT-03, FT-06, FT-08 and FT-10 | Data drift | PSI against the training set reference | 4 weeks | PSI > 0.25 on 2 or more features | Alert severity 3; RT-03 |
| MN-04 | Score distribution | Prediction drift | KS statistic against the previous 8 weekly score distributions | 1 weekly run | KS > 0.10 | Alert severity 3; inspect MN-03 |
| MN-05 | Delayed-label precision at 5,000 | Performance | Precision at 5,000 on the list scored 67 days earlier | 4 weeks | Below 0.10 on 2 consecutive weeks | Alert data science lead; RT-02 |
| MN-06 | Base cancellation rate | Concept drift | Share of customers cancelling within 60 days against the training window mean | 8 weeks | Relative change above 30% | Alert severity 3; RT-02 |
| MN-07 | Pipeline publish time | Service | Orchestrator completion time | 1 weekly run | Publish later than 06:30 | Start the fallback; page data engineer |
| MN-08 | Feature parity | Data quality | Fitting-code recomputation against stored scoring rows | 1 weekly run | Mismatches above 0.1% | Alert; block promotion |
| MN-09 | Shadow overlap with Production | Prediction drift | Share of the Shadow top 5,000 that is also in the Production top 5,000 (the reference) | 4 weekly runs | Overlap below 0.50 | Fail PG-03 for review |

The PSI cut-offs 0.1 and 0.25 are rules of thumb, not standards. A drift signal tells us where to look and proves no loss in quality; only matured labels can confirm a change in the relationship itself (MN-05, MN-06).

## Retraining

| ID | Trigger | Condition | Action | Max frequency |
|---|---|---|---|---|
| RT-01 | Scheduled | First Sunday of each month, 22:00 Europe/Warsaw | Retrain on the latest 24 months of weekly snapshots with mature labels; must clear PG-01 to PG-03 | 1 per month |
| RT-02 | Performance | MN-05 or MN-06 breached | Retrain on the latest 24 months with the most recent 8 weeks double-weighted; must clear PG-01 to PG-03 | 1 per 2 weeks |
| RT-03 | Drift | MN-03 breached on 3 consecutive runs | Retrain on the latest 24 months; must clear PG-01 to PG-03 | 1 per month |
| RT-04 | Manual | Ticket from the data science lead, for example after a tariff change | Full retrain with a 40-trial search on the latest 24 months; must clear PG-01 to PG-03 | 2 per month |

A retrained version never goes directly to Production, and no trigger fires while MN-01 or MN-08 is red.

When a retrained model fails a gate, the current Production version keeps serving, the failed one is archived with its report, and an alert goes to the data science lead.

## Cost

Prices are estimates from Azure and Snowflake list prices as of December 2026 in USD, excluding VAT and discounts, and not checked against live price lists (Assumption 8).

| Item | Basis | Monthly cost (USD) |
|---|---|---|
| Snowflake compute, weekly snapshot, features and parity checks | 4.3 runs × 1.5 h × USD 3.00 | 19.35 |
| Snowflake compute, monthly history rebuild and training queries | 20 h × USD 3.00 | 60.00 |
| Snowflake storage for snapshots and scores | 1.5 TB × USD 23.00 | 34.50 |
| Azure ML training cluster | 4 runs × 1 h × USD 0.50 | 2.00 |
| Azure ML hyperparameter search | 40 trials × 0.1 h × USD 0.50 | 2.00 |
| Azure ML batch scoring cluster | 4 runs × 1 h × USD 0.50 | 2.00 |
| Azure ML development compute | 100 h × USD 0.20 | 20.00 |
| Azure Container Registry, Basic | 30 days × USD 0.17 | 5.10 |
| Azure Blob Storage for artefacts and reports | 200 GB × USD 0.02 | 4.00 |
| Azure Monitor and Log Analytics | 10 GB × USD 2.30 | 23.00 |
| Contingency | 0.25 × USD 171.95 | 42.99 |
| Total | Sum of the rows above | 214.94 |

The Total is USD 2,285.06 below budget. Snowflake's existing platform charges and staff time are outside it (Assumption 9).

## Security and governance

| Role | Access | Used by |
|---|---|---|
| Data scientist | Read feature and label snapshots; run pipelines; register models | 2 data scientists |
| Data engineer | Manage Snowflake tasks, the pipeline schedule, the CRM import and secrets | 1 data engineer |
| Pipeline identity | Azure managed identity: read snapshots, write scores, registry and the CRM import | Azure ML jobs |
| Retention caller | Read only the ranked list and the reason codes for their assigned customers | Retention team |
| Release approver | Approve PG-03 | Data science lead and retention team lead |

**Personal data.** DS-01, DS-03, DS-05 and DS-06 hold identifiable customer data, and DS-02 and DS-04 are linked to customers by address or line. The snapshot step replaces names, addresses and phone numbers by a keyed hash before any feature table is built, and raw snapshots with identifiers are readable only by the pipeline identity and deleted after 90 days (Assumption 6). No free text enters a feature. The model is not used to decide contract terms, prices or credit.

**Encryption and secrets.** Snowflake encrypts data at rest, Azure Blob Storage uses service-side encryption with customer-managed keys, and every connection uses TLS. Warehouse credentials and the CRM key are kept in Azure Key Vault.

**Audit trail.** Azure Activity Log and the registry record who trained, approved and pinned each version; the PG-03 approval is stored with the version.

**Model card.** Every Production version ships a model card covering intended use, training window, results by slice, limits such as the 60-day horizon and late labels, and the owning role.

**Explanations.** Each caller sees the top three drivers behind a customer's score, such as "price rise in the last 90 days", from SHAP contributions of the LightGBM model, so the call can address a real reason.

**Regulation.** The GDPR (European Union), applied in Poland through national data protection law, covers the billing, usage and ticket data. The list guides a human caller and decides nothing alone, but profiling for marketing must still be explained to customers in the privacy notice. This is a technical design and not legal advice; the data protection officer should confirm the legal basis and retention (Open question 2).

## Design decisions

### DD-01 LightGBM classifier with a ranked list
- Context: RQ-02 and RQ-04: one ranked list of 5,000 from 650,000 customers, scored for a 60-day outcome.
- Decision: A LightGBM binary classifier with a calibrated probability, ranked from highest to lowest, with the top 5,000 sent to the CRM.
- Rejected: A survival model of time to cancellation, because the team of 3 has no experience maintaining one and the call needs only a ranking for a fixed horizon.
- Consequences: The model cannot say when in the 60 days a customer will leave; the call script uses the drivers instead.

### DD-02 Weekly batch with Snowflake and Azure ML pipelines
- Context: RQ-03, RQ-05 and RQ-08: a list by 07:00 on Monday, USD 2,500 per month and 3 people.
- Decision: A scheduled Azure ML pipeline reads Snowflake, scores in one batch job and writes the list back.
- Rejected: A real-time scoring endpoint, because nobody acts on a score between Mondays and a permanent endpoint would use much of the budget.
- Consequences: A late warehouse load delays the list; MN-07 and the fallback cover it.

### DD-03 Snapshot tables in Snowflake instead of a feature store
- Context: RQ-08 and RQ-09: 3 people, existing Snowflake, batch only.
- Decision: One set of SQL views builds dated feature snapshots used by both training and scoring.
- Rejected: Feast with an online store, because there is no online path and running it would add an operations burden for 3 people.
- Consequences: The parity test (MN-08) guards against skew.

### DD-04 Monthly retraining with shadow runs and sign-off
- Context: RQ-06 and RQ-10: labels arrive after 67 days and a poor list wastes a week of 5,000 calls.
- Decision: Retrain monthly, shadow for 4 weekly runs and require the approval of the data science lead and the retention team lead.
- Rejected: Weekly retraining with automatic promotion, because the newest labels are 67 days old and no shadow comparison could finish before the next run.
- Consequences: A sudden shift can wait up to a month unless RT-02 fires.

## Assumptions

1. Azure region Poland Central, or West Europe if a service is missing there; the Snowflake account is reachable from Azure over a private link.
2. Nightly warehouse loads finish by 03:30 Europe/Warsaw, so the run starts at 04:00 on Monday with a 180-minute window to 07:00. Conflict: the brief asks for a list "each Monday" without a time; the reading chosen is 07:00, before the retention team's day starts.
3. A customer counts as cancelling when a termination is dated within 60 days after the scoring date; late-posted terminations arrive within 7 days, so labels are complete 67 days after the scoring date.
4. About 3% of customers cancel within 60 days, so about 19,500 of 650,000 do (estimate).
5. Volumes in the source table are estimates from the customer count; they were not measured.
6. Billing, ticket, call and contract data hold personal data; the model uses a keyed hash instead of names, addresses and phone numbers, and raw identifiers are kept 90 days.
7. The baseline figures (precision at 5,000 of 0.09, 0.06 for new customers, PR-AUC 0.06, 11.1 calls per cancelling customer) and every Not measured entry are guesses that the first backtest will replace.
8. Prices are Azure and Snowflake list prices as of December 2026, in USD, with Snowflake credits at USD 3.00 and without VAT or discounts.
9. The Snowflake platform fee, the CRM licence and staff time are already paid and are outside the USD 2,500.
## Open questions

1. Retention team lead: Which customers must be left off the call list, such as those called in the last 14 days or already serving notice? This affects RQ-02, EM-01 and DD-01.
2. Data protection officer: Is there a documented legal basis for ranking customers from billing, usage and ticket data, and is 24 months of snapshot retention acceptable? This affects RQ-07, DS-01, DS-03 and DD-04.
3. Data engineer: When do the nightly Snowflake loads really finish, and can the CRM import accept a list before 07:00? This affects RQ-03, MN-07 and DD-02.
