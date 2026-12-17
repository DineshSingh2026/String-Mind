# Tutorly: Infrastructure and Delivery Plan
Brief: do-dev-10

## Executive summary

Tutorly's Django web app and Celery workers run on Google Cloud Run with Cloud SQL, and every release is a `gcloud` command typed on a developer's laptop.

This plan keeps Cloud Run (DC-01), defines all Google Cloud projects in OpenTofu (DC-02), and moves releases to GitHub Actions with short-lived federated credentials (DC-04). Production releases are canary releases by Cloud Run traffic split, 10% for 10 minutes, 50% for 10 minutes, then 100%, with automatic rollback (DC-03). Every pull request gets a preview environment (DC-05).

Targets are deployments at least 4 per week and change lead time under 2 hours, at an estimated USD 3,835 a month at exam-season peak against the USD 4,000 budget.

The main risk is that 6 weeks leave no time to rehearse an 8 times traffic peak (Question 1).

## Context and targets

**Today:**
- A Python (Django) web app and Celery workers run on Google Cloud Run, with a Cloud SQL database.
- Developers deploy from their own laptops with `gcloud` commands, so nobody can say which code is live.
- Traffic is 8 times higher in May and June, the exam season, when a bad release costs the most.
- Code and CI are on GitHub Actions. There are 7 developers and no dedicated operations person.

**Constraints from the brief:** a budget of USD 4,000 a month, 6 weeks to deliver, proper pipelines, preview environments for pull requests and safe releases in exam season.

| ID | Target | Value | Source |
|---|---|---|---|
| T-01 | Web availability | 99.9% monthly, about 43 minutes of downtime | Assumption 1 |
| T-02 | Recovery objectives | RTO 1 hour, RPO 5 minutes for the database | Assumption 2 |
| T-03 | Monthly Google Cloud budget, all environments, at exam-season peak | USD 4,000 or less | Brief |
| T-04 | Access hygiene | No long-lived Google Cloud keys in CI or on laptops; no manual deploys to production | Assumption 3 |
| T-05 | Exam-season capacity | Serve 8 times normal traffic in May and June without manual scaling | Brief |
| T-06 | Delivery capacity | Live in 6 weeks, run by 7 developers without an operations specialist | Brief |
| T-07 | Preview environment | A pull request preview is reachable within 10 minutes | Assumption 4 |

## Environment matrix

Each environment is its own Google Cloud project, so an IAM mistake in one cannot reach another. A fourth project holds the container registry and the infrastructure state.

| ID | Environment | Purpose | Account or project | Region | Scale | Data | Access | Deploys from |
|---|---|---|---|---|---|---|---|---|
| EN-01 | Preview | One short-lived copy of the app per pull request | tutorly-preview | us-central1 | Cloud Run web service at 0 to 2 instances per pull request; one shared db-f1-micro Cloud SQL instance with one database per pull request | Synthetic fixtures loaded by a seed command; no production personal data | All developers through group-based IAM; console write allowed | The pull request branch (S-10) |
| EN-02 | Staging | Release candidate testing before production | tutorly-staging | us-central1 | 2 web instances, 1 worker instance; zonal Cloud SQL with 2 vCPU | Synthetic and masked data only; no production personal data | Developers read-only in the console; changes only through the pipeline | Artifact built from main, promoted by digest (S-05) |
| EN-03 | Production | Live tutoring marketplace | tutorly-prod | us-central1 | Web autoscaling from 3 to 40 instances, workers from 2 to 12; high-availability Cloud SQL with 4 vCPU; Memorystore Standard tier | Live personal data of students, parents and tutors | Pipeline service accounts only; break-glass group of 2 named developers, every use alerted | Artifact promoted from EN-02 by digest after S-07 |
| EN-04 | Shared tooling | Artifact Registry, OpenTofu state, CI identity | tutorly-shared | us-central1 | n/a | Images and state only, no personal data | 1 named owner and the pipeline | Changes through S-11 only |

## Infrastructure as Code

**Tool.** OpenTofu with the Google provider, because the team wants an open-source licence without a review (DC-02). Terraform has been under the Business Source License since 2023; OpenTofu is the MPL-2.0 fork, and the same providers work with both.

**State and locking:**
- State lives in a versioned Cloud Storage bucket in EN-04, encrypted with a customer-managed key. The Google Cloud Storage backend locks state during every plan and apply.
- OpenTofu keeps a separate state for each of the network, data and app components of every environment, so a change to the application layer can never plan edits to the database.
- Cloud Run service definitions are managed in OpenTofu only for their shape (scaling limits, service account, secret references). The image digest is passed in by the pipeline, so releases never need an infrastructure apply.

**Review.** A pull request that edits `infra/` triggers `tofu plan` for each state it affects and attaches the result as a comment. Anything that deletes or replaces a resource in EN-03 needs a second approver. Apply steps are pipeline-only: S-10 covers EN-01, S-05 covers EN-02, and S-11 covers EN-03 and EN-04. No one applies from a laptop.

**Drift.** Every night S-12 compares each state with reality and files a GitHub issue for the on-call developer when they differ. IAM blocks hand edits in EN-02 and EN-03; only the alerted break-glass group can bypass that.

```text
infra/
  modules/   baseline, network, cloud-sql, cloud-run-service, redis,
             ci-identity, observability, preview-env, registry-and-state
  live/
    shared/  registry-and-state, ci-identity
    staging/ network, data, app
    prod/    network, data, app
```

| ID | Module | Resources | Inputs | Outputs | Used by |
|---|---|---|---|---|---|
| M-01 | baseline | Project settings, enabled APIs, budget alerts at 50%, 90% and 100% of USD 4,000, audit log sinks | Project ID, billing account, alert contacts | Project number, log sink name | All |
| M-02 | network | VPC, subnet for Direct VPC egress, private services access range for Cloud SQL and Memorystore, Cloud NAT | CIDR ranges, region | Network and subnet names | EN-01, EN-02, EN-03 |
| M-03 | cloud-sql | PostgreSQL instance, backups with point-in-time recovery, private IP, database users with passwords stored in Secret Manager | Tier, high-availability flag, backup retention, disk size | Connection name, secret IDs | EN-01, EN-02, EN-03 |
| M-04 | cloud-run-service | Cloud Run service, service account, scaling limits, secret references, request timeout, load balancer backend | Image digest, CPU, memory, min and max instances, secret IDs | Service name, service URL, backend ID | EN-01, EN-02, EN-03 |
| M-05 | redis | Memorystore for Redis instance used as the Celery broker, AUTH enabled | Tier, memory size, network | Host, port, secret ID | EN-02, EN-03 |
| M-06 | ci-identity | Workload Identity Pool and GitHub provider, one deploy service account per environment, plan-only service account for pull requests | Repository, environment names, allowed roles | Service account emails, provider name | All |
| M-07 | observability | Log-based metrics, alert policies for RB-01 to RB-06, uptime checks, dashboard, notification channel for the on-call phone | Thresholds, service names, contacts | Alert policy IDs, channel ID | EN-02, EN-03 |
| M-08 | preview-env | Per-pull-request Cloud Run service with a tagged name, database on the shared instance, cleanup schedule | Pull request number, image digest, seed set | Preview URL, database name | EN-01 |
| M-09 | registry-and-state | Artifact Registry repository with immutable tags and a cleanup policy, state bucket, customer-managed key | Repository name, retention days | Repository URL, bucket name | EN-04 |

## CI/CD pipeline

**Branching.** Trunk-based: developers work on short branches and merge through reviewed pull requests into `main`. Branch protection needs one approval and a green S-01 first.

**Build once, promote unchanged.** Each merge to `main` builds one container image. The same image is promoted by its digest through EN-02 and EN-03, so production runs exactly what passed staging. Configuration is injected at runtime through environment variables and secret references, not baked into the image.

**Cloud access.** GitHub Actions authenticates to Google Cloud with OpenID Connect through Workload Identity Federation (DC-04). Each job impersonates one service account for one environment, with tokens that expire after 1 hour. The production service account trusts only the `production` GitHub environment, which needs the S-07 approval.

```mermaid
flowchart LR
  S01["S-01 Pull request checks"] --> S02["S-02 Build and test"]
  S02 --> S03["S-03 Security scans"]
  S03 --> S04["S-04 Publish and sign"]
  S04 --> S05["S-05 Deploy staging"]
  S05 --> S06["S-06 Staging tests"]
  S06 --> S07["S-07 Production approval"]
  S07 --> S08["S-08 Production canary"]
  S08 --> S09["S-09 Post-deployment verification"]
  S10["S-10 Preview deploy"]
  S11["S-11 Infra apply production"] --> S08
  S12["S-12 Nightly drift and rescans"]
```

| ID | Stage | Trigger | Steps | Gate | Max duration (min) | On failure |
|---|---|---|---|---|---|---|
| S-01 | Pull request checks | Pull request opened or updated | Lint, type check, `tofu fmt` and `tofu plan` for changed infrastructure, dependency review, secret scan | Automated | 8 | Merge blocked |
| S-02 | Build and test | Merge to main | Build the container image, run unit tests and Django system checks against a test database | Automated | 10 | Pipeline stops; author notified |
| S-03 | Security scans | S-02 passed | Scan image and dependencies, scan IaC, rescan secrets; critical findings fail the run | Policy | 8 | Pipeline stops; findings attached |
| S-04 | Publish and sign | S-03 passed | Push the image to Artifact Registry by digest, generate an SBOM, sign the image and attach provenance | Automated | 4 | Pipeline stops |
| S-05 | Deploy staging | S-04 passed | Apply staging infrastructure if its plan changed, run additive migrations as a Cloud Run job, deploy the digest to EN-02 | Automated | 10 | Previous revision keeps 100% of traffic |
| S-06 | Staging tests | S-05 passed | Smoke tests, booking and payment journey tests, a 5-minute load test at twice normal traffic | Automated | 12 | Release candidate rejected |
| S-07 | Production approval | S-06 passed | Any developer except the author approves the GitHub environment `production`; closed during the exam-season freeze windows (Assumption 8) | Manual approval | 15 | Waits; expires after 24 hours |
| S-08 | Production canary | S-07 approved | Verify the image signature, run additive migrations, then the canary traffic split: 10% for 10 minutes, 50% for 10 minutes, 100% | Automated | 25 | Automatic rollback on RB-01 to RB-03 and RB-05 |
| S-09 | Post-deployment verification | S-08 completed | Synthetic booking journey for 10 minutes, compare error rate and latency with the previous hour | Automated | 10 | Traffic returns to the previous revision |
| S-10 | Preview deploy | Pull request labelled `preview` | Deploy the build to EN-01 as a tagged revision with its own database and seed data, comment the URL; deleted when the pull request closes | Automated | 10 | Comment shows the failure; no effect on other stages |
| S-11 | Infra apply production | Merge touching `infra/live/prod` or `infra/live/shared` | Plan output shown in the run, a second reviewer approves it, then `tofu apply` runs | Manual approval | 20 | Apply is skipped; state unchanged |
| S-12 | Nightly drift and rescans | Schedule, 02:00 | `tofu plan` on every state, rescan the deployed image digests for new vulnerabilities | Automated | 30 | Issue opened for the on-call developer |

Critical path: S-01, S-02, S-03, S-04, S-05, S-06, S-07, S-08, S-09 = 102 min

The critical path fits the change lead-time target of under 2 hours, provided an approver answers within 15 minutes in working hours. Approval wait time is measured separately so that it cannot grow unnoticed.

## Secrets handling

Runtime secrets are mounted into Cloud Run as secret references from Secret Manager, so they are read when an instance starts and never written to the image, the repository or the pipeline logs. Each service account can read only the secrets listed for its service.

**Detection and revocation:**
- GitHub secret scanning with push protection guards the repository; gitleaks adds a second scan in S-01 and S-03 (SC-03).
- If a secret leaks, the on-call developer revokes it at the issuer, adds a new version in Secret Manager, deploys a new revision and records the event. Each secret below has a short runbook naming its issuer.

OpenTofu never generates a database password into state in plain text: M-03 creates the user with a random password that is written straight to Secret Manager, and the state bucket is encrypted with a customer-managed key.

| ID | Secret | Store | Consumed by | Rotation | Access |
|---|---|---|---|---|---|
| SE-01 | PostgreSQL application password | Google Secret Manager | Web and worker instances at start-up | Every 90 days, with a rotation job and a calendar reminder | Web and worker service accounts in each environment only |
| SE-02 | Django `SECRET_KEY` for signing sessions | Google Secret Manager | Web instances | Every 180 days, or on staff exit; the previous key stays valid in a fallback list for 7 days | Web service account only |
| SE-03 | Redis AUTH string for the Celery broker | Google Secret Manager | Web and worker instances | Every 180 days | Web and worker service accounts |
| SE-04 | Payment provider API key and webhook secret | Google Secret Manager | Web instances | Every 90 days, or at once if the provider reports a leak | Web service account in EN-03; staging uses the provider's test keys |
| SE-05 | Transactional email provider key | Google Secret Manager | Worker instances | Every 180 days | Worker service account |
| SE-06 | CI access to Google Cloud | GitHub Actions OIDC with Workload Identity Federation (no stored secret) | GitHub Actions jobs | Tokens expire after 1 hour | Trust limited to the repository and the GitHub environment |
| SE-07 | Image signing identity | Sigstore keyless signing, using the GitHub OIDC identity (no stored key) | S-04 signs and S-08 verifies | A fresh short-lived certificate for each signing | Workflows running on `main` only |

## Deployment strategy

| ID | Service | Strategy | Steps | Rollback trigger | Rollback time (min) |
|---|---|---|---|---|---|
| R-01 | Django web service (Cloud Run) | Canary | New revision with no traffic and a tag for smoke tests, 10% for 10 min, 50% for 10 min, 100% | RB-01, RB-02, RB-03, RB-05 | 2 |
| R-02 | Celery workers (Cloud Run) | Rolling | New revision replaces the old one instance by instance; old instances get a stop signal and finish the task they hold | RB-04, RB-05 | 5 |
| R-03 | Risky exam-season features | Feature flag | Deploy with the flag off, enable for staff accounts, then 5% of tutors, then everyone | RB-06 | 1 |

**R-01.** Cloud Run keeps the previous revision, so rollback is a traffic update that points 100% back at it. No image is rebuilt and no instance is restarted. The pipeline watches the alerts of M-07 during every step and shifts traffic back by itself when one fires.

**R-02.** Workers hold tasks, not requests. Tasks are acknowledged only after they finish, so a task interrupted by a stop signal goes back to the queue and runs again. Tasks must be safe to repeat (Assumption 7).

**Rollback triggers.** Alert policies in M-07 raise them.

| ID | Signal | Threshold | Window | Action |
|---|---|---|---|---|
| RB-01 | HTTP 5xx responses from the new revision | Above 1% of requests | 5 minutes | Automatic rollback |
| RB-02 | p95 request latency of the new revision | Above 900 ms | 5 minutes | Automatic rollback |
| RB-03 | Booking success rate (business metric emitted by the app) | Below 99% of attempts | 10 minutes | Automatic rollback and page the on-call developer |
| RB-04 | Age of the oldest waiting Celery task | Above 120 seconds | 10 minutes | Pause the rollout and page the on-call developer |
| RB-05 | Failed instance starts of the new revision | 3 or more | 5 minutes | Automatic rollback |
| RB-06 | Error rate on endpoints behind a feature flag | Above 2% of requests | 10 minutes | Automatic switch-off of the flag and page |

**Database migrations: expand and contract.** Migrations run by S-05 and S-08 are additive only: new tables, nullable columns and indexes built concurrently. Old and new revisions both run against the expanded schema, so rolling back the app never needs a schema rollback. Dropping a column or table, the contract step, waits for a later release once no live revision reads it; the pull request must name the release that stopped using it.

**In-flight requests.** Cloud Run sends new requests to the new revision only according to the traffic split. Requests already running on the old revision finish, up to the 60-second request timeout, before an instance is stopped. A rollback shifts traffic the same way, so no request is cut off.

**Testing rollback:**
- Each staging deployment is followed by a scripted rollback, run weekly, to prove the traffic switch and the alert policies work.
- Two weeks before May, a game day in staging uses a deliberately broken revision and a replayed traffic peak.

## DORA metrics

| Metric | Baseline | Target | Measured by |
|---|---|---|---|
| Deployment frequency | Not measured (laptop deploys are not recorded) | at least 4 per week | Successful S-08 runs in GitHub Actions |
| Change lead time | Not measured | under 2 hours | Time from commit to S-09 completion, from GitHub Actions run data |
| Change fail rate | Not measured | under 10% | Releases followed by a rollback or hotfix, from deployment history and the incident log |
| Failed deployment recovery time | Not measured | under 15 minutes | First rollback alert to restored service, from Cloud Monitoring incident history |
| Deployment rework rate | Not measured | under 5% | Unplanned deployments caused by production incidents, labelled in the incident log |

A scheduled workflow writes these five figures every week to a dashboard that the team reviews in its retrospective.

## Supply-chain and compliance controls

The brief names no law or regulated regime. These controls cover the supply chain of the web app and the workers.

| ID | Control | Stage | Tool | Standard |
|---|---|---|---|---|
| SC-01 | Dependency vulnerability and licence checks on each pull request, with Python packages audited | S-01, S-03 | GitHub dependency review, Dependabot, pip-audit | CICD-SEC-3 Dependency Chain Abuse |
| SC-02 | Container image and OS package scan; critical findings fail the run | S-03, S-12 | Trivy | NIST SP 800-218 (SSDF) |
| SC-03 | Secret scanning at push time and again inside the pipeline | S-01, S-03 | GitHub secret scanning, gitleaks | CICD-SEC-6 Insufficient Credential Hygiene |
| SC-04 | A software bill of materials (SPDX) published beside each image | S-04 | Syft | NIST SP 800-204D |
| SC-05 | Image signing and build provenance on GitHub-hosted runners | S-04 | Sigstore cosign, GitHub artifact attestations | SLSA Build L2 (target) |
| SC-06 | Signature check before any production traffic; Artifact Registry tags cannot be overwritten | S-08 | cosign verify | CICD-SEC-9 Improper Artifact Integrity Validation |
| SC-07 | Protected main branch, mandatory review and code owners over `.github/workflows` and `infra/` | S-01 | GitHub rulesets | CICD-SEC-1 Insufficient Flow Control Mechanisms; CICD-SEC-4 Poisoned Pipeline Execution |
| SC-08 | IaC misconfiguration scan (public buckets, open firewall rules, unencrypted storage) | S-01, S-11 | Checkov | CICD-SEC-7 Insecure System Configuration |
| SC-09 | One deploy service account per environment with minimum roles; production usable only from the approved environment | S-08, S-11 | M-06 and Google Cloud IAM | CICD-SEC-2 Inadequate Identity and Access Management |
| SC-10 | Third-party GitHub Actions pinned to a commit hash and limited to an allowed list | S-01 | GitHub Actions settings, Dependabot | CICD-SEC-8 Ungoverned Usage of 3rd Party Services |

## Cost

These are monthly planning estimates in US dollars, from Google Cloud public list prices for us-central1 as understood in December 2026. They are for the exam-season peak month, so the rest of the year costs less. Confirm them with the Google Cloud Pricing Calculator before ordering. GitHub Actions minutes are on the existing GitHub plan and are not part of this budget.

| Item | Environment | Monthly cost | Basis |
|---|---|---|---|
| Cloud Run web service | EN-03 | USD 1,490 | Average 24 instances of 2 vCPU and 4 GiB, 730 hours at about USD 0.085 per instance-hour |
| Cloud Run Celery workers | EN-03 | USD 500 | Average 8 instances of the same size, 730 hours at about USD 0.085 |
| Cloud SQL for PostgreSQL, high availability | EN-03 | USD 830 | 4 vCPU and 16 GB, about USD 800 for compute, 200 GB SSD at about USD 0.15 per GB |
| Memorystore for Redis | EN-03 | USD 270 | Standard tier, 5 GB, 730 hours at about USD 0.37 per hour |
| Load balancer and network egress | EN-03 | USD 180 | 1.2 TB egress at about USD 0.12 per GB (USD 144), 1 external load balancer at about USD 36 |
| Staging environment | EN-02 | USD 190 | Zonal Cloud SQL with 2 vCPU about USD 130; 2 small Cloud Run instances about USD 60 |
| Preview environments | EN-01 | USD 125 | 1 db-f1-micro instance about USD 45; about 40 previews a month at about USD 2 each |
| Artifact Registry, Secret Manager, KMS | EN-04 | USD 40 | 150 GB of images at about USD 0.10 per GB, 7 secrets with versions, 2 keys |
| Cloud Logging, Monitoring and uptime checks | All | USD 150 | About 300 GB of logs above the free allowance at about USD 0.50 per GB |
| Backups and storage | EN-03 | USD 60 | 400 GB of database backups at about USD 0.08 per GB, 1 TB of uploads at about USD 0.026 per GB |
| Total | All | USD 3,835 | Sum of the rows above |

The estimated USD 3,835 a month at peak is within the USD 4,000 budget (T-03), leaving about USD 165. That is thin, so the budget alerts in M-01 warn at 90%, and DC-01 keeps the web service at instance-based billing only for the workers and the minimum web instances.

If a peak month exceeds the budget, the first saving is lowering the web service's maximum from 40 to 30 instances, which trades some peak headroom for about USD 300.

## Decisions

### DC-01 Stay on Cloud Run rather than move to GKE
- Context: T-06 gives 7 developers with no operations person 6 weeks. T-05 needs 8 times traffic in exam season, and the web app already runs on Cloud Run.
- Decision: Keep the web service and the Celery workers on Cloud Run, with autoscaling limits set in OpenTofu and a minimum of 3 web instances in production.
- Rejected: (a) Google Kubernetes Engine. It offers more control, but cluster upgrades, node pools and ingress would fall on a team with no operations capacity, and the cluster would eat budget before any traffic arrives. (b) Moving to Compute Engine instance groups. It would add servers to patch and slower scaling at the start of each exam rush.
- Consequences: The team stays within Cloud Run limits, such as the request timeout and the instance ceiling. Scaling to 8 times traffic is configuration, and moving to GKE later is possible because the image does not change.

### DC-02 OpenTofu for infrastructure as code
- Context: T-06 asks for a tool that seven developers can read and review, and T-04 requires every change to flow through a pipeline.
- Decision: Use OpenTofu with the Google provider, remote state in Cloud Storage with locking, and state encryption with a customer-managed key.
- Rejected: (a) Terraform. Its language is the same, but it has been under the Business Source License since 2023, so the team would need a licence review first (Question 3). (b) Google Cloud Deployment Manager. It ties the plan to one cloud and reads worse in pull requests than a plain plan.
- Consequences: Provider features arrive together for both tools. Terraform examples usually work unchanged, but differences must be checked.

### DC-03 Canary releases with automatic rollback, and a freeze window in peak weeks
- Context: T-01 allows about 43 minutes of downtime a month, and T-05 says exam season is when a bad release costs most.
- Decision: Production releases use a Cloud Run traffic split of 10% for 10 minutes, 50% for 10 minutes, then 100%, rolled back automatically on RB-01 to RB-03 and RB-05. In May and June, S-07 blocks releases during the daily peak windows.
- Rejected: (a) Shifting 100% of traffic at once. Rollback is instant, but every student meets a bad release before an alert can react. (b) A full code freeze for both months. It is safest, but it would also block urgent fixes and break the 4-per-week target.
- Consequences: Each release takes 20 minutes longer. The booking success metric behind RB-03 must be built in the first sprint.

### DC-04 Short-lived credentials only: Workload Identity Federation for CI
- Context: T-04 forbids long-lived keys, and today developers use their own credentials from laptops.
- Decision: GitHub Actions impersonates per-environment service accounts through Workload Identity Federation, and images are signed with keyless signing. Humans use group-based IAM with 2-step verification.
- Rejected: Service account JSON keys stored as GitHub secrets. They are quick to set up, but they never expire, they are copied between repositories and they are a common leak path.
- Consequences: Trust conditions must be written carefully, limited to the repository and the environment. A wrong condition becomes the main risk, so SC-09 and SC-08 check it.

### DC-05 Preview environments on a shared database instance
- Context: T-07 wants a preview within 10 minutes, and T-03 caps the monthly spend.
- Decision: Each labelled pull request gets a tagged Cloud Run service scaled to zero and its own database on one shared small Cloud SQL instance, filled with synthetic seed data and deleted when the pull request closes.
- Rejected: (a) One full Cloud SQL instance per pull request. It isolates best, but 40 instances would cost more than the whole preview budget. (b) A single shared staging for every branch. It is free, but branches overwrite each other's data and reviewers cannot trust what they see.
- Consequences: Previews share one instance, so a heavy test in one can slow another. Cleanup must run on close and on a nightly schedule.

## Assumptions

1. 99.9% monthly availability (T-01) is our proposal for a marketplace that students use during exams.
2. RTO 1 hour and RPO 5 minutes (T-02) are our proposal. Cloud SQL point-in-time recovery keeps transaction logs, and a restore plus redeploy fits in an hour.
3. "No long-lived keys and no manual production deploys" (T-04) is our reading of the brief's wish for proper pipelines.
4. A 10-minute preview time (T-07) is our estimate; it must be measured on the first real pull request.
5. The region is us-central1, because the brief names none. If most users are elsewhere, the region changes and prices change with it.
6. Celery uses Redis as its broker. The brief does not name a broker, so a managed Memorystore instance is our reading.
7. Celery tasks can be repeated safely (idempotent) or will be made so, because a stopped worker returns its task to the queue.
8. Daily peak windows in May and June are assumed to be 16:00 to 21:00 local time; the real windows come from traffic data.
9. All prices are planning estimates taken from public list prices as understood in December 2026; none is a quote.
10. The brief asks for frequent proper releases and also for safety in exam season. We read this as one pipeline with small canary releases and a time-boxed freeze (DC-03), not as two release modes.

## Open questions

1. Head of product: Which dates and hours in May and June are the real peak windows, and may urgent fixes ship during them? This affects T-05, S-07 and DC-03.
2. Payments owner: Does the payment provider offer a sandbox that staging and previews can call with test keys? This affects SE-04, EN-01 and EN-02.
3. CTO: Should we adopt OpenTofu, or would you rather keep Terraform once its Business Source License has been reviewed? This affects DC-02 and M-01 to M-09.
4. Support lead: Who holds the on-call phone for RB-03 and RB-04 pages, and during which hours? This affects RB-03, RB-04 and T-01.

## References

- DORA's software delivery performance metrics, dora.dev: https://dora.dev/guides/dora-metrics-four-keys/
- OWASP Top 10 CI/CD Security Risks: https://owasp.org/www-project-top-10-ci-cd-security-risks/
- SLSA specification v1.2, Build track: https://slsa.dev/spec/v1.2/build-track-basics
- NIST SP 800-218, Secure Software Development Framework (SSDF) Version 1.1 (February 2022): https://csrc.nist.gov/pubs/sp/800/218/final
- NIST SP 800-204D, Strategies for the Integration of Software Supply Chain Security in DevSecOps CI/CD Pipelines (February 2024): https://csrc.nist.gov/pubs/sp/800/204/d/final
