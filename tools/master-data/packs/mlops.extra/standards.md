# mlops: Standards and frameworks

Source: hue-mind-synthetic (synthetic original text)
Licence: CC0-1.0 (synthetic-original)

# Standards, guidance and reference material for ML pipeline design

Tool licences, the MLflow registry aliases and the OpenLineage and KServe project status were checked against project pages in this build session and are marked "checked". Items marked "unverified" come from prior knowledge and must be rechecked on the publisher's page before an exemplar relies on them. Unmarked items are statistical or engineering practice that does not depend on a product version or a publisher, and the rubric states several of them directly.

## Practice stated by the rubric

- **Metric choice for rare positives:** PR-AUC, or recall at a fixed precision, rather than accuracy. Accuracy rewards predicting the majority class (rubric item 36).
- **ROC-AUC** does not change when the class balance changes, so it can look good while precision on rare positives is poor (rubric item 36).
- **MAPE** is undefined when an actual value is zero. Use MAE, WAPE or weighted MAPE for forecasts with zero sales or demand (rubric item 36).
- **Ranking:** NDCG@k and recall@k (rubric item 36).
- **PSI thresholds:** 0.1 (moderate shift) and 0.25 (major shift) are common rules of thumb, not standards (rubric item 37).
- **Drift and performance:** data drift alone does not prove a performance drop. Concept drift is confirmed only with labels (rubric item 37).
- **Latency budgets:** adding per-stage percentiles gives a conservative budget, not the exact end-to-end percentile (rubric item 38).
- **Splits:** time-based for anything that predicts the future; grouped when one entity (a customer, patient, card or shop) appears many times (rubric item 16).

## Statistical methods named in monitors

- **Population stability index (PSI):** compares binned distributions of a feature or score against a reference window. Bin edges come from the reference, and empty bins need a small floor value to avoid division by zero.
- **Kolmogorov-Smirnov test:** a two-sample test for continuous features. At large sample sizes it flags trivial differences, so pair the p-value with an effect size.
- **Jensen-Shannon distance:** symmetric and bounded, which makes it easier to threshold than KL divergence.
- **Chi-squared test:** for categorical features. Sparse categories need grouping.
- **Calibration:** Brier score, expected calibration error, or a reliability plot by score bucket. Calibrate with Platt scaling or isotonic regression on a held-out split, never on the training rows.
- **Quantile forecasts:** pinball (quantile) loss and interval coverage, for example the share of actuals inside the P10 to P90 band.

## Open-source tools and licences

Licences marked "checked" were confirmed on the project page in this build session; the rest are unverified. Exemplars that state an unverified licence must recheck it first; otherwise, omit the licence.

- **MLflow:** tracking, model registry with versions and aliases; Apache-2.0 (checked). The registry documentation describes aliases such as "champion", used as `models:/MyModel@champion` (checked). The same page still mentions stages such as Staging and Production, with no deprecation notice on that page (checked); prefer aliases in new designs.
- **Feast:** open-source feature store (checked) with offline stores including BigQuery and online stores including Redis, and point-in-time historical retrieval (unverified); Apache-2.0 (checked).
- **Kubeflow Pipelines:** Apache-2.0 (checked).
- **KServe:** model serving on Kubernetes, with canary traffic splitting (unverified); Apache-2.0, a CNCF incubating project (checked).
- **BentoML:** Apache-2.0 (checked).
- **NVIDIA Triton Inference Server:** BSD-3-Clause (checked).
- **Great Expectations:** data validation with expectation suites; Apache-2.0 (checked).
- **Evidently:** drift and data-quality reports, including PSI, KS and Jensen-Shannon methods (unverified); Apache-2.0 (checked).
- **Apache Airflow:** Apache-2.0 (checked).
- **DVC:** data and model versioning tied to Git commits; Apache-2.0 (checked).
- **OpenLineage:** open standard for metadata and lineage collection, an LF AI & Data Foundation graduate project; Apache-2.0 (checked).
- **Ray:** distributed computing for training, tuning and serving; Apache-2.0 (checked).
- **lakeFS:** Git-like versioning over object storage; Apache-2.0 (unverified).
- **LightGBM:** MIT (unverified). It has a `lambdarank` objective for learning to rank and `pred_contrib` for per-feature contributions (unverified).
- **XGBoost:** Apache-2.0 (unverified).
- **FAISS:** MIT (unverified).
- **Optuna:** MIT (unverified).
- **PyTorch:** BSD-3-Clause (unverified).
- **scikit-learn:** BSD-3-Clause (unverified).
- **SHAP:** MIT (unverified).
- **ONNX Runtime:** MIT (unverified).
- **TensorFlow Lite (now LiteRT):** Apache-2.0 (unverified). It supports post-training int8 quantisation for on-device models (unverified).

## Managed cloud services

Feature claims below are unverified. Describe them in general terms and avoid quoting limits, quotas or version numbers.

- **Google Cloud:**
  - Vertex AI Pipelines, Model Registry (versions and aliases), custom training jobs, endpoints, and Vertex AI Feature Store (unverified);
  - Cloud Run, with revision tags, traffic splitting, minimum and maximum instances and Direct VPC egress (unverified);
  - BigQuery, Memorystore for Redis, Pub/Sub, Dataflow, and Datastream replicating PostgreSQL to BigQuery (unverified).
- **AWS:**
  - Amazon SageMaker: Pipelines, Model Registry with model package groups and approval status, real-time and batch transform endpoints, Model Monitor, and Clarify for bias and explanations (unverified);
  - Amazon Managed Workflows for Apache Airflow, AWS Step Functions, Amazon Kinesis, Amazon EKS and AWS Lambda (unverified).
- **Azure:**
  - Azure Machine Learning: pipelines, registries, managed online endpoints with traffic splitting between deployments, and batch endpoints (unverified);
  - Azure Kubernetes Service, Azure Functions and Azure Key Vault (unverified).
- **Snowflake:** Snowpark, and an ML model registry (unverified).
- **Databricks:** managed MLflow and Unity Catalog (unverified).

## Prices

No price was checked in this session. Every price in an exemplar is a list-price estimate, labelled with the pricing month and year (for example "as of December 2026"). The figures used in ml-dev-03 are all unverified:
- Cloud Run: about USD 0.32 per hour for 4 vCPU and 8 GiB;
- BigQuery on-demand queries: USD 6.25 per TiB;
- BigQuery storage: about USD 0.02 per GB-month;
- Memorystore for Redis: about USD 0.07 per GB-hour;
- Datastream: about USD 2 per GB.

Round prices, show the arithmetic, and make Total the exact sum of the rows.

## Law and regulation named in briefs

The texts were not re-read in this session (unverified). Exemplars:
- name each law with its jurisdiction;
- describe rights in words, without article numbers;
- state that the document is not legal advice.

The laws and standards that briefs name:
- **GDPR (European Union):** covers profiling, the right to object to profiling, and rights around solely automated decisions with legal or similarly significant effects (unverified).
- **UK GDPR and the Data Protection Act 2018 (United Kingdom)** (unverified).
- **PECR (United Kingdom) and the ePrivacy Directive (European Union):** cookies and tracking (unverified).
- **EU AI Act (European Union):** lists creditworthiness assessment of natural persons as high-risk (stated in rubric item 40). High-risk systems carry duties on data governance, technical documentation, logging, human oversight, accuracy and robustness (unverified). Medical-device software may fall under it through the EU Medical Device Regulation (unverified).
- **PIPEDA (Canada)** (unverified).
- **HIPAA (United States)** (unverified).
- **Australian Privacy Act 1988 (Australia)** (unverified).
- **LGPD (Brazil)** (unverified).
- **Mexico's federal data protection law:** its current name and status are unverified.
- **Kenya Data Protection Act 2019 and Tanzania's Personal Data Protection Act 2022** (unverified).
- **Poland:** applies the GDPR (unverified).
- **PCI DSS:** an industry standard from the PCI Security Standards Council, not a law (unverified).

## Practice without a formal standard

These are practices, not standards. Present them as choices, not requirements:
- model cards;
- shadow and canary rollouts;
- feature stores;
- champion-challenger comparison;
- 30 to 50 percent replica headroom;
- holding the previous Production version warm.
