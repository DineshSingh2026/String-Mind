# Pantrypal For-You Feed: High-Level System Design
Brief: sd-dev-12

## Executive summary

Pantrypal is a recipe app with 300,000 monthly users, and this design adds a personalised For you feed to it. The design peak is 35 feed opens/s (CE-03), about 140 page requests/s, served from feeds that are built each night. It targets 99.5% availability, with an estimated 99.93% on the feed path (CE-15), and p95 latency under 300 ms. Estimated cost is USD 933.84 per month, about 37% of the USD 2,500 budget. It runs on Google Cloud, using managed services that two developers can operate.

Key decisions:
- TD-01: precompute feeds each night instead of ranking on request.
- TD-02: Firestore for feeds instead of a Redis cache.
- TD-03: Cloud Run instead of Kubernetes.

The main open point is how many of the three daily opens fall in the dinner window (Question 1).

## Requirements and targets

| ID | Requirement |
|---|---|
| FR-01 | A signed-in cook opens the app and sees a personalised For you feed of recipes. |
| FR-02 | The feed scrolls: the cook sees about 40 recipes, loaded in pages of 10. |
| FR-03 | Viewing, saving and cooking a recipe are recorded and shape later feeds. |
| FR-04 | A cook lists the ingredients on hand, and the feed favours recipes they can make. |
| FR-05 | New recipes (about 300 a week) reach the feeds within a day of publishing. |
| FR-06 | A new cook with no history sees a feed of popular recipes. |

| ID | Attribute | Target | Source |
|---|---|---|---|
| NFR-01 | Feed availability | 99.5% per month (216 minutes of downtime per 30-day month) | Brief |
| NFR-02 | Feed latency | p95 under 300 ms at the design peak, measured at the load balancer | Brief |
| NFR-03 | Peak load | 35 feed opens/s (CE-03), which is 140 page requests/s (CE-04) | Assumption 2 |
| NFR-04 | Recommendation freshness | A feed is at most 24 hours old | Brief |
| NFR-05 | Durability and recovery | Feeds: RPO 24 hours, because they are rebuilt. User data: RPO 5 minutes and RTO 4 hours | Assumption 6 |
| NFR-06 | Cost | At most USD 2,500 per month for infrastructure | Brief |
| NFR-07 | Delivery | Launch within 8 weeks with 2 developers writing code | Brief |

## Capacity estimates

Units: 1 day = 86,400 s; 1 month = 30 days; 1 year = 365 days; decimal units (1 KB = 1,000 bytes, 1 GB = 10^9 bytes); 1 Mbps = 10^6 bits per second. The planning horizon is 12 months, because the brief gives no retention rule.

| ID | Quantity | Inputs | Formula | Result |
|---|---|---|---|---|
| CE-01 | Average feed-open rate | 60,000 daily users, 3 opens each = 180,000 opens/day (brief); 86,400 s/day | 180,000 ÷ 86,400 | ≈ 2.08 opens/s |
| CE-02 | Dinner-window feed-open rate | 180,000 opens/day; 70% inside the window (Assumption 1); 7,200 s window (brief) | 180,000 × 0.7 ÷ 7,200 | 17.5 opens/s |
| CE-03 | Peak design feed-open rate | CE-02; peak factor 2 for clustering inside the window (Assumption 2) | 17.5 × 2 | 35 opens/s |
| CE-04 | Peak page-request rate | CE-03; 4 pages of 10 recipes per open (Assumption 3) | 35 × 4 | 140 page requests/s |
| CE-05 | Peak API bandwidth | CE-04; 30,000 bytes per page (Assumption 3); 8 bits per byte | 140 × 30,000 × 8 ÷ 1,000,000 | 33.6 Mbps |
| CE-06 | Precomputed feed storage | 300,000 monthly users (brief); 200 recipe IDs of 8 bytes each (Assumption 5) | 300,000 × 200 × 8 ÷ 1,000,000,000 | 0.48 GB |
| CE-07 | Recipe records at 12 months | 45,000 recipes and 300 a week for 52 weeks (brief); 20,000 bytes per record (Assumption 5) | (45,000 + 300 × 52) × 20,000 ÷ 1,000,000,000 | ≈ 1.21 GB |
| CE-08 | Recipe-card memory per instance | CE-07 recipe count; 1,000 bytes per card (Assumption 5) | (45,000 + 300 × 52) × 1,000 ÷ 1,000,000,000 | ≈ 0.061 GB |
| CE-09 | Interaction events at 12 months | 60,000 daily users; 10 events a day and 100 bytes each (Assumption 5); 365 days | 60,000 × 10 × 365 × 100 ÷ 1,000,000,000 | 21.9 GB |
| CE-10 | Recipe image storage | CE-07 recipe count; 300,000 bytes of images per recipe (Assumption 4) | (45,000 + 300 × 52) × 300,000 ÷ 1,000,000,000 | 18.18 GB |
| CE-11 | Nightly ranking compute | 300,000 monthly users (brief); 0.02 vCPU-seconds per user (Assumption 7); 3,600 s/hour | 300,000 × 0.02 ÷ 3,600 | ≈ 1.67 vCPU-hours per night |
| CE-12 | Feed API instances needed at peak | CE-04; 100 page requests/s per 1-vCPU instance (Assumption 7); headroom 1.5 | 140 ÷ 100 × 1.5 | ≈ 2.1 instances (provision 3) |
| CE-13 | Monthly API egress | 180,000 opens/day; 30 days; 4 pages; 30,000 bytes (Assumption 3) | 180,000 × 30 × 4 × 30,000 ÷ 1,000,000,000 | 648 GB per month |
| CE-14 | Monthly image delivery | 180,000 opens/day; 30 days; 40 thumbnails of 15,000 bytes (Assumption 4) | 180,000 × 30 × 40 × 15,000 ÷ 1,000,000,000 | 3,240 GB per month |
| CE-15 | Composite availability of the feed path, in percent | Load balancer 0.9999; Cloud Run 0.9995; Firestore 0.9999 (Assumption 8) | 0.9999 × 0.9995 × 0.9999 × 100 | ≈ 99.93 % |

CE-15 is above NFR-01. The result is a planning check that assumes independent failures, not a prediction. The recipe cards (CE-08) fit in the memory of one instance, so a feed page needs one read from DS-02 and no database query.

## Architecture overview

```mermaid
flowchart LR
  U(["Phone app"]) -->|"HTTPS API calls"| C01
  U -->|"HTTPS image requests"| C07
  subgraph GCP["Google Cloud, one region, three zones"]
    C01["C-01 Load balancer"] -->|"HTTP to Cloud Run"| C02["C-02 Feed API"]
    C02 -->|"verify ID token keys"| C05["C-05 Firebase Authentication"]
    C02 -->|"get feed document"| DS02[("DS-02 Feed documents")]
    C02 -->|"insert events, refresh cards"| DS01[("DS-01 Recipes and events")]
    C04["C-04 Scheduler"] -->|"start nightly run"| C03["C-03 Ranking job"]
    C03 -->|"read events and recipes"| DS01
    C03 -->|"write feeds"| DS02
    C07["C-07 Image CDN"] -->|"fetch on cache miss"| DS03[("DS-03 Recipe images")]
    C06["C-06 Monitoring and alerts"] -->|"scrape metrics"| C02
    C06 -->|"read job metrics"| C03
  end
```

| ID | Component | Responsibility | Technology | Scaling unit |
|---|---|---|---|---|
| C-01 | Load balancer | TLS termination, routing to the API, health checks | Google Cloud external Application Load Balancer | Managed |
| C-02 | Feed API | Token check, feed pages, event recording, popular-feed fallback | Go service on Cloud Run, 1 vCPU, 1 GiB, in-memory recipe-card cache | Cloud Run instance |
| C-03 | Ranking job | Scores recipes per user from events, saves and ingredients; writes feeds | Python job on Cloud Run jobs | Task of 1 vCPU |
| C-04 | Scheduler | Starts the ranking job each night at 02:00 | Cloud Scheduler | Managed |
| C-05 | Sign-in | Cook sign-in and ID tokens | Firebase Authentication (email and social sign-in) | Managed |
| C-06 | Monitoring and alerts | Metrics, logs, alert policies, uptime checks | Cloud Monitoring and Cloud Logging | Managed |
| C-07 | Image delivery | Serves recipe thumbnails close to cooks | Cloud CDN in front of a Cloud Storage bucket | Managed |

**Security baseline.** Cooks authenticate through C-05, and C-02 verifies the signed ID token on every request using cached public keys. Recipe browsing for anonymous visitors is not offered, so every API call is authenticated. All traffic is encrypted in transit with TLS 1.2 or later at C-01 and C-07, and service-to-database links use TLS. DS-01, DS-02 and DS-03 are encrypted at rest with Google-managed keys. A cook can read only their own feed and events, because C-02 takes the user ID from the verified token, never from the request body.

## Data model and storage

| ID | Data | Store type and technology | Access pattern | Size | Retention | Consistency |
|---|---|---|---|---|---|---|
| DS-01 | Recipes, users, saves, ingredient lists, interaction events | Relational, Cloud SQL for PostgreSQL, 2 vCPU, regional high availability | Card refresh every 5 minutes by C-02; event inserts by C-02; nightly scans by C-03 | 23.1 GB at 12 months (CE-07, CE-09) | Recipes while published; events 12 months | Strong, transactional |
| DS-02 | One precomputed feed per user | Document, Firestore in Native mode | Single get by user ID per feed open; nightly overwrite by C-03 | 0.48 GB (CE-06) | Replaced every night | Strong per document |
| DS-03 | Recipe images in three sizes | Object storage, Cloud Storage Standard | Read by C-07 on a cache miss; written when an editor publishes | 18.18 GB (CE-10) | While the recipe is published | Read-after-write |

Key entities:
- **DS-01:** `recipe` keyed by `recipe_id` with title, ingredient list and tags; `event` keyed by (`user_id`, `ts`) with `recipe_id` and `kind` (view, save, cook); `pantry` keyed by (`user_id`, `ingredient`). Events are partitioned by month, so dropping a month is cheap.
- **DS-02:** document `feeds/{user_id}` holding 200 recipe IDs in rank order and a `built_at` timestamp.
- **DS-03:** object path `recipes/{recipe_id}/{size}.webp`, a prefix per recipe.

## Data flow

### FL-01 Open the For you feed (read path)

1. The app sends `GET /feed?page=1` with the ID token to C-01, which routes it to C-02.
2. C-02 verifies the token with keys cached from C-05.
3. C-02 reads the cook's feed document from DS-02, or serves the popular feed when none exists (FR-06).
4. C-02 joins the first 10 recipe IDs to cards held in its in-memory cache, which is refreshed from DS-01 every 5 minutes, and returns the page.
5. The app loads thumbnails from C-07, which fetches from DS-03 on a miss.

The budget below serves NFR-02, measured at C-01.

| Step | Component | Budget (ms) |
|---|---|---|
| Load balancer routing | C-01 | 5 |
| Token verification with cached keys | C-02 | 5 |
| Feed document read | DS-02 | 40 |
| Card join and JSON build | C-02 | 10 |
| Response write | C-02 | 5 |
| Variance reserve for network and cold paths | C-01 | 100 |
| Total | | 165 |

### FL-02 Record an interaction (write path)

1. The app sends `POST /events` with the kind (view, save, cook) or an updated ingredient list to C-01, then C-02.
2. C-02 validates the body, takes the user from the token and inserts one row into DS-01 through a connection pool of 10.
3. C-02 returns `202 Accepted`, and the acknowledgement is sent in under 200 ms at p95, inside NFR-02.

The write does not change the feed at once. The next nightly run (FL-03) uses it.

### FL-03 Build the feeds each night (asynchronous)

1. C-04 starts C-03 at 02:00.
2. C-03 reads the last 90 days of events, saves and ingredient lists from DS-01.
3. C-03 scores each recipe per cook with a rule-based formula: ingredient match, similarity to cooked and saved recipes, recency and popularity (Assumption 11).
4. C-03 writes the top 200 recipe IDs per cook to DS-02 in batches of 500 documents.
5. C-06 records the job result. The run takes about 25 minutes on 4 tasks (CE-11), so feeds are ready by 03:00 and at most 24 hours old, which meets NFR-04.

## Trade-off decisions

### TD-01 Precompute feeds each night rather than rank on every request
- Context: NFR-02 limits a feed to 300 ms at p95, NFR-04 allows recommendations to be 24 hours old, and NFR-06 caps cost at USD 2,500 a month.
- Decision: C-03 ranks recipes once a night and stores the result in DS-02. C-02 only reads it.
- Rejected: Ranking at request time with a model-serving tier, because it adds a component to run and puts 50 to 150 ms of inference into a 300 ms budget for recommendations that may be a day old.
- Consequences: A cook sees yesterday's behaviour, so a recipe saved at 18:00 does not change the feed until the next morning. The cost is bounded by CE-11, and a failed run leaves yesterday's feeds in place (FM-06).

### TD-02 Firestore for feeds rather than a Redis cache
- Context: NFR-01 asks for 99.5% availability, NFR-06 caps cost, and NFR-07 gives two developers 8 weeks.
- Decision: Keep each cook's feed as one document in DS-02, and let the platform handle replication and backups.
- Rejected: Memorystore for Redis, because a single instance loses feeds on failure, a replicated one costs about USD 100 or more a month, and 0.48 GB (CE-06) does not need an in-memory tier at 35 opens/s.
- Consequences: Each feed open costs one document read, about USD 3.24 a month at this volume (cost table). Reads at about 40 ms are slower than Redis, which the budget in FL-01 allows for.

### TD-03 Cloud Run rather than Kubernetes
- Context: NFR-07 gives 8 weeks and 2 developers, NFR-06 caps cost, and NFR-01 needs recovery from a zone loss.
- Decision: Run C-02 and C-03 on Cloud Run, with 3 always-on instances for the API and a job for the nightly run.
- Rejected: Google Kubernetes Engine, because a cluster, node pools and upgrades cost a part-time operator the team does not have, and the load of CE-12 fits 3 instances.
- Consequences: Tuning is limited to instance size and concurrency. If the app ever needs custom networking or daemon processes, the move to Kubernetes means rebuilding deployment files.

### TD-04 In-memory recipe cards refreshed every 5 minutes rather than database reads per page
- Context: NFR-02 needs a fast page, and CE-08 shows 60,600 cards take about 0.061 GB.
- Decision: Each C-02 instance loads all cards from DS-01 at start and refreshes them every 5 minutes.
- Rejected: One DS-01 query per page, because 140 pages a second at 10 cards would send hundreds of reads a second to a 2 vCPU database and put a single database in the feed path.
- Consequences: An edited recipe shows its old text for up to 5 minutes, and each new instance needs a few seconds to warm up before it takes traffic.

## Scaling strategy

- **Stateless services (C-02, C-03):** scale horizontally. C-02 runs a minimum of 3 instances across 3 zones and a maximum of 10; the limit is the project's regional Cloud Run quota, which is raised before launch. C-03 runs 4 parallel tasks, and more tasks shorten the run until the DS-02 write rate becomes the limit.
- **Cache and delivery (C-07):** the CDN scales without action. Its limit is cost, because image delivery is the largest variable line.
- **Data stores (DS-01, DS-02, DS-03):** DS-01 scales vertically, up to 8 vCPUs, and can add a read replica for card refreshes. DS-02 and DS-03 are managed and shard themselves. DS-01 is not in the feed path, so its limit does not cap feed traffic.

Triggers:

| Metric | Threshold | Action |
|---|---|---|
| C-02 CPU utilisation | Above 60% for 2 minutes | Cloud Run adds instances, up to 10 |
| C-02 request latency p95 | Above 250 ms for 5 minutes | Alert the developer on call; raise the instance maximum to 20 |
| C-03 run duration | Above 2 hours | Raise the job to 8 parallel tasks and alert |
| DS-01 CPU utilisation | Above 70% for 15 minutes | Move to 4 vCPUs in the next maintenance window |

| Load | What changes | First bottleneck |
|---|---|---|
| 1× design (35 opens/s) | 3 API instances, 4 job tasks | None; 2 instances would carry the peak without a zone reserve |
| 3× (105 opens/s) | About 5 API instances; 900,000 users in the nightly run | Nightly run length, about 75 minutes on 4 tasks |
| 10× (350 opens/s) | About 21 API instances; image delivery of about 32,400 GB a month | CDN image egress, about USD 1,944 a month, which alone is nearly the whole budget |

## Failure modes

| ID | Component | Failure | Detection | Impact | Mitigation | Recovery |
|---|---|---|---|---|---|---|
| FM-01 | C-02 | Loss of one zone | Healthy instance count below 2 alert; 5xx rate above 1% | Capacity falls by a third | Instances spread over 3 zones; 3 instances carry the peak (CE-12) | Automatic replacement in under 5 minutes |
| FM-02 | DS-01 | Primary database failure | Cloud SQL instance state alert; connection error rate above 1% | Events and card refreshes fail; feeds keep working | Regional high availability; C-02 keeps old cards in memory | Automatic failover in about 2 minutes |
| FM-03 | DS-02 | Feed document reads fail | DS-02 read error rate above 2% alert | Feeds cannot load | C-02 serves the popular feed held in memory | Provider-managed; fallback active at once |
| FM-04 | C-02 | Traffic spike above the design peak | Request latency p95 above 250 ms alert | Slower feeds | Scaling to 10 instances; per-user rate limit | Automatic within 2 minutes |
| FM-05 | C-02, C-03 | Bad deployment or configuration change | 5xx rate above 1% on the new revision | Errors for a share of cooks | 10% canary traffic split before full rollout | Roll back to the last revision in about 5 minutes |
| FM-06 | C-03 | Nightly run fails or runs late | Job-success metric missing by 04:00 alert | Feeds age beyond 24 hours | Yesterday's feeds stay in DS-02 | Re-run by hand in under 2 hours |
| FM-07 | C-05 | Sign-in service outage (Google Cloud dependency) | Sign-in error rate above 5% alert | New sign-ins fail | Already issued tokens are verified from cached keys | Provider-managed; signed-in cooks unaffected |
| FM-08 | C-01 | Loss of the whole Google Cloud region | External uptime check from 3 locations | Complete outage | Daily backup of DS-01 copied to a second region | Rebuild in another region in under 4 hours, with feeds rebuilt by C-03 |

RTO and RPO: user data in DS-01 has RPO 5 minutes, from point-in-time recovery, and RTO 4 hours for a region loss (NFR-05). Feeds in DS-02 have RPO 24 hours because C-03 rebuilds them. Zone loss costs no data and recovers in minutes (FM-01, FM-02).

## Cost estimate

All amounts are in USD per month. Unit prices are planning estimates for a European Google Cloud region, assumed as of December 2026. They are not quotes and must be checked in the Google Cloud pricing calculator before the budget is committed. Quantities come from the capacity estimates.

| Component | Item | Unit price (estimate) | Quantity | Monthly |
|---|---|---|---|---|
| C-02 | Cloud Run instance, 1 vCPU and 1 GiB, always allocated, 720 h | 45.00 per instance-month | 3 | 135.00 |
| C-03 | Cloud Run job, vCPU-hours (CE-11, 30 nights) | 0.06 per vCPU-hour | 50 | 3.00 |
| C-01 | Load balancer forwarding rule | 18.00 per month | 1 | 18.00 |
| C-01 | Load balancer data processed, GB (CE-13) | 0.008 per GB | 648 | 5.18 |
| Network | Data transfer out of the API, GB (CE-13) | 0.12 per GB | 648 | 77.76 |
| C-07 | CDN image delivery, GB (CE-14) | 0.06 per GB | 3,240 | 194.40 |
| DS-01 | Cloud SQL 2 vCPU regional high-availability instance | 240.00 per month | 1 | 240.00 |
| DS-01 | Storage with high availability, GB-month (CE-07, CE-09) | 0.34 per GB-month | 30 | 10.20 |
| DS-02 | Document reads, per 100,000 (5,400,000 a month) | 0.06 per 100,000 | 54 | 3.24 |
| DS-02 | Document writes, per 100,000 (9,000,000 a month) | 0.18 per 100,000 | 90 | 16.20 |
| DS-02 | Storage, GB-month (CE-06) | 0.18 per GB-month | 1 | 0.18 |
| DS-03 | Cloud Storage Standard, GB-month (CE-10) | 0.02 per GB-month | 19 | 0.38 |
| C-04 | Cloud Scheduler job | 0.10 per job | 3 | 0.30 |
| C-05 | Firebase Authentication, email and social sign-in | 0.00 per month | 1 | 0.00 |
| C-06 | Logging, metrics and alert policies | 80.00 per month | 1 | 80.00 |
| Staging | Scaled-down staging environment | 150.00 per month | 1 | 150.00 |
| Total | | | | 933.84 |

The total of USD 933.84 is about 37% of the USD 2,500 budget, so the design is within budget. The margin covers the 3× step and a read replica. The largest lines are the database, staging and image delivery. Cache-fill traffic from the CDN to DS-03 is small and not priced.

## Assumptions

1. The brief says each cook opens the feed about 3 times a day at peak dinner time (17:00-19:00). I read this as 3 opens a day, with 70% of all opens inside the 2-hour window. If all opens fall inside the window, the window rate in CE-02 rises from 17.5 to 25 opens/s, which is 43% more.
2. A peak factor of 2 applies over the window average, because cooks open the app together when dinner time starts. The design peak is 35 opens/s (NFR-03).
3. A feed page holds 10 recipes and about 30,000 bytes of JSON, and a cook scrolls 4 pages (40 recipes), as the brief says.
4. A thumbnail is 15,000 bytes and all 40 are fetched per open. A recipe has about 300,000 bytes of images in three sizes. Cache-fill traffic is ignored.
5. Sizes: recipe record 20,000 bytes, recipe card 1,000 bytes, event 100 bytes, 10 events per daily user per day, 200 recipe IDs of 8 bytes per feed.
6. The brief gives no recovery targets. The values in NFR-05 suit a free-to-use app where yesterday's feed is acceptable.
7. One 1-vCPU instance serves 100 page requests/s within the latency budget, and ranking costs 0.02 vCPU-seconds per user. Both are planning figures to confirm by load test before launch.
8. Availability planning values: load balancer 99.99%, Cloud Run 99.95%, Firestore 99.99%. Current Google Cloud service level agreements must be checked, and they are not guarantees of this design.
9. Unit prices are planning estimates as of December 2026 for a European region; the brief names Google Cloud but no region.
10. Firebase Authentication with email and social sign-in has no per-user fee at this size. This should be verified before launch, because phone sign-in is priced differently.
11. Ranking at launch is a rule-based score, not a trained model, because 2 developers have 8 weeks. The brief asks for personalisation from cooking, saving and ingredients, which the rules use.

## Open questions

1. Product owner: Do all three daily opens fall inside 17:00-19:00, or only most of them? This affects CE-02, CE-03 and NFR-03.
2. Co-founder: Is a rule-based ranking acceptable at launch, or must it use a trained model? This affects TD-01, C-03 and CE-11.
3. Founder: Must cook data stay in the EU, and which region do you prefer? This affects DS-01, DS-02 and the cost estimate.
4. Mobile developer: Can the app keep the first feed page for 24 hours on the device? This affects FL-01, CE-04 and CE-13.
