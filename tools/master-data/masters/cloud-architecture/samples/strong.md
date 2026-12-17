# Greenway Catalogue: Cloud Architecture Design
Brief: ca-dev-11

## Executive summary
Greenway Catalogue will run on Microsoft Azure in Canada Central, with zone-redundant compute and database where the tier allows it. Patrons search through Azure AI Search, while holds and renewals pass through Azure App Service to the library management system, which stays the system of record. The DR strategy is backup and restore into Canada East, with an RTO of 8 hours and an RPO of 1 hour for a Region loss; both are assumed and Q1 asks the library service to confirm them. The estimated cost is CAD 908.51 a month at unverified list prices dated 2026-12-17, which is 82.6% of the CAD 1,100 budget. The biggest risk is thin headroom: doubling searches gives CAD 972.51, and a second search replica would push the total past 90% of the budget.

## Requirements and constraints
| ID | Type | Requirement | Value | Source |
|---|---|---|---|---|
| REQ-01 | Workload | Titles searchable in the public catalogue | 420,000 | brief |
| REQ-02 | Workload | Catalogue searches per month | 250,000 | brief |
| REQ-03 | Workload | Library branches served by the service | 18 | brief |
| REQ-04 | Constraint | Source of truth and refresh interval | Library management system API, read every 15 minutes | brief |
| REQ-05 | Constraint | Provider and region | Microsoft Azure, Canada Central | brief |
| REQ-06 | Availability | Monthly availability | 99.5% | brief |
| REQ-07 | Budget | Cloud spend per month | CAD 1,100 | brief |
| REQ-08 | Team | Builders and operators | 2 developers from council IT | brief |
| REQ-09 | Recovery | Recovery time objective for a Region loss | 8 hours | assumed |
| REQ-10 | Recovery | Recovery point objective for hold and renewal requests | 1 hour | assumed |
| REQ-11 | Compliance | Data residency | All data stays in Canada | assumed |
| REQ-12 | Workload | Hold and renewal requests per month | 20,000 | assumed |
| REQ-13 | Workload | Average search results page including cover images | 1.2 MB | assumed |

The brief names no recovery targets, so REQ-09 and REQ-10 are proposals built from what a catalogue is: the library management system holds the real loans and holds, and the catalogue can be rebuilt from it. The brief also gives no residency rule; a county council is a public body, so REQ-11 keeps everything in Canada until its privacy officer says otherwise (Q4).

Two conflicts shape the design. First, REQ-04 says the catalogue is refreshed every 15 minutes, yet patrons expect a hold to succeed at once. We recommend that a hold or renewal is sent to the library management system immediately, and that only the availability badge on a search result can be up to 15 minutes old. Second, REQ-06 allows about 3.65 hours of downtime a month (730 hours x 0.5%), while REQ-09 accepts 8 hours for a Region loss. A single Region loss would therefore break the monthly figure. We recommend that the availability clause excludes Region-wide provider events, and Q2 asks the council IT manager to decide.

## Architecture diagram
```mermaid
flowchart LR
  P["Patrons and branch staff"] -->|"HTTPS searches, holds, renewals"| FD
  DNS["Azure DNS"] --> FD
  LMS["Library management system on the council network"]
  subgraph CC["Azure Canada Central region"]
    FD["Azure Front Door"]
    subgraph ZR["Zone-redundant tier across availability zones"]
      APP["Azure App Service"]
      SQL[("Azure SQL Database")]
    end
    SRCH["Azure AI Search"]
    FN["Azure Functions"]
    BLOB[("Azure Blob Storage")]
    KV["Azure Key Vault"]
    PL["Azure Private Link"]
    LOG["Azure Monitor Log Analytics"]
  end
  subgraph CE["Azure Canada East recovery region"]
    BAK[("Geo-redundant database backups")]
    IMM[("Immutable weekly exports")]
  end
  FD -->|"pages and API calls"| APP
  FD -->|"cover images"| BLOB
  APP -->|"search queries"| SRCH
  APP -->|"holds and renewals"| LMS
  APP --> SQL
  APP -->|"secrets"| KV
  PL -.->|"private access"| SQL
  PL -.->|"private access"| SRCH
  FN -->|"changes every 15 minutes"| LMS
  FN -->|"index updates"| SRCH
  FN --> SQL
  APP --> LOG
  FN --> LOG
  SQL -->|"geo-redundant backup replication"| BAK
  SQL -->|"weekly export copy"| IMM
```
Legend: solid arrows are request flow or data flow; dotted arrows are private network access; the two arrows into Canada East are backup replication and a weekly export copy, which are used only for recovery. The Zone-redundant tier box shows where the design spreads instances over availability zones; the other services are regional or global services whose resilience is described under Reliability.

## Service selection
| Component | Chosen service | Why | Rejected options | Reason rejected |
|---|---|---|---|---|
| Web application and API | Azure App Service | Runs the council developers' web stack as a managed platform with deployment slots, so two people can release and roll back without managing servers (REQ-08) | Azure Kubernetes Service; virtual machines | A cluster or patched servers need operations skills the 2-person team does not have |
| Catalogue search | Azure AI Search | Full-text search with relevance ranking, typo tolerance and facets over 420,000 titles (REQ-01) without building a search engine | Full-text search inside Azure SQL Database; Elasticsearch on virtual machines | SQL full-text ranking and facets would load the transactional database; self-run Elasticsearch needs patching and upgrades |
| Operational data | Azure SQL Database | Holds sessions, queued hold requests and sync state; a familiar relational engine for council developers, with point-in-time restore | Azure Cosmos DB; Azure Database for PostgreSQL | Cosmos DB suits global scale we do not need; PostgreSQL has no skills advantage here and the council already licenses SQL tooling |
| Catalogue sync | Azure Functions | A timer-triggered function every 15 minutes (REQ-04); billed per run, so idle time costs almost nothing | A continuously running App Service background worker | It would keep a full instance busy for 96 short jobs a day (cost) |
| Edge and caching | Azure Front Door | TLS, caching of cover images, a single public entry point and a way to switch origin during recovery | Azure Application Gateway; serving directly from Azure App Service | Application Gateway has a larger fixed monthly charge for this traffic; direct serving gives no edge cache and no origin switch |
| Cover images | Azure Blob Storage | Cheap object storage for about 420,000 small images, with geo-redundant replication to Canada East | Storing images inside the database | It would inflate database size, backups and restore time |
| Secrets and keys | Azure Key Vault | Holds the library management system credentials and database passwords; access by managed identity | Secrets in App Service settings | Settings are readable by anyone who can edit the app and are not rotated |
| Logs and alerts | Azure Monitor Log Analytics | One place for application logs, sync failures and availability alerts | Self-run logging stack | More servers for the same two people to patch |
| Private connectivity | Azure Private Link | Lets App Service reach the database and search service without public endpoints | Public endpoints with IP allow lists | The allow lists need constant upkeep and leave the services reachable from the internet |
| Domain name | Azure DNS | Domain records managed as code alongside the rest of the stack | The council's existing DNS provider | Changes would need a ticket to another team, which slows a recovery switch |

## Trade-off decisions
### TD-1: Azure AI Search instead of database full-text search
**Options:** (a) Azure AI Search, Basic tier, 1 unit; (b) full-text indexes inside Azure SQL Database.
**Decision:** (a). Patrons expect ranked results, spelling tolerance and filters by branch, format and language. Option (b) would give plain keyword matching and put every search on the same database that serves holds and renewals.
**Cost impact:** Option (a) costs CAD 102.20 a month (11.2% of the total). Option (b) removes that line but needs a larger database, roughly CAD 150 more a month (unverified).
**Reliability impact:** A search outage does not stop holds or renewals, because they go through the library management system. The search index can be rebuilt from that system in about 2 hours.
**Revisit when:** titles pass 1,000,000, or p95 search latency exceeds 800 ms on 5 days in a month.

### TD-2: One search unit now, a second one only if needed
**Options:** (a) 1 search unit; (b) 2 units so that queries stay available during a service update.
**Decision:** (a). REQ-06 asks for 99.5%, and a rebuildable index with a plain fallback message meets that more cheaply than doubling the search line. If search is down, the page tells patrons so and links to the library management system's own catalogue.
**Cost impact:** Option (b) would add CAD 102.20 a month (11.2% of the total), raising the estimate to CAD 1,010.71, which is 91.9% of the budget.
**Reliability impact:** With one unit, planned maintenance or a failure can make search unavailable for up to the rebuild time of 2 hours; holds and renewals continue.
**Revisit when:** search is unavailable for more than 3 hours in any month, or monthly availability is measured under 99.5% for 2 months.

### TD-3: Provisioned Azure SQL Database instead of serverless
**Options:** (a) General Purpose, 2 vCores, zone-redundant, always on; (b) General Purpose serverless with auto-pause.
**Decision:** (a). The first request after a quiet night would wait for the database to resume, which is noticeable on a hold request, and (a) is the configuration we expect to be zone-redundant (A5).
**Cost impact:** Option (a) costs CAD 379.60 a month (41.8% of the total). Option (b) could save roughly CAD 150 a month (unverified) if the database sits idle most of the day.
**Reliability impact:** Option (a) survives the loss of one availability zone without data loss. Option (b) adds a resume delay of about a minute after idle periods.
**Revisit when:** average database CPU stays under 10% for 3 months, or a smaller zone-redundant tier is confirmed in Canada Central.

### TD-4: Azure Front Door in front of the application
**Options:** (a) Azure Front Door with a cache for cover images; (b) patrons connect directly to Azure App Service and Azure Blob Storage.
**Decision:** (a). Cover images are the largest share of the 1.2 MB page weight, and caching them at the edge keeps those requests away from the two small application instances. It also gives one place to switch the origin to a rebuilt stack in Canada East.
**Cost impact:** Option (a) costs CAD 81.00 a month, the base fee and transfer together (8.9% of the total). Option (b) saves that amount but sends all image traffic to storage and the application.
**Reliability impact:** An edge cache keeps cover images visible during short origin problems, and the origin switch shortens a Region recovery.
**Revisit when:** transfer passes 600 GB a month, or the council adopts its own content delivery service.

## Reliability and disaster recovery
The DR strategy is backup and restore into Canada East, the paired region of Canada Central. In Canada Central, the App Service plan and the SQL database are configured as zone-redundant across availability zones, so the loss of one zone is absorbed without operator action. Azure AI Search with one unit is not zone-redundant in this design, so it is rebuilt from the library management system instead (TD-2). Azure Front Door, Azure DNS and Azure Key Vault are managed services whose own redundancy we rely on and do not draw.

| Component | Failure scenario | RTO | RPO | Mechanism | Tested by |
|---|---|---|---|---|---|
| Web application | Loss of one availability zone in Canada Central | 10 minutes | 0 minutes | Zone-redundant App Service plan keeps an instance in a healthy zone; Front Door health probes stop sending traffic to the failed one | Quarterly drill that stops one instance and reviews the alerts |
| Operational database | Loss of one availability zone in Canada Central | 15 minutes | 0 minutes | Zone-redundant Azure SQL Database fails over inside the region | Quarterly planned failover in a test copy |
| Catalogue search | Loss of the search service | 2 hours | 0 minutes | Re-create the index and reload all 420,000 titles from the library management system with the sync function | Rebuild drill every 6 months |
| Whole service | Loss of Canada Central | 8 hours | 1 hour | Geo-restore the database from geo-redundant backups into Canada East; redeploy the application from the pipeline; rebuild the search index; point Front Door at the new origin | Restore drill before launch, then every 6 months |
| Catalogue data | Accidental deletion or a faulty sync that overwrites records | 4 hours | 15 minutes | Point-in-time restore to a new database, then re-run the sync for affected records | Monthly restore of the previous day's state into a test database |
| Application | Faulty release | 10 minutes | 0 minutes | Deploy to a staging slot, run smoke tests, swap, and swap back on failure | Every release, plus a quarterly practice rollback |
| Backups | Compromised administrator deletes the database and its backups | 8 hours | 1 hour | Resource locks on the database; weekly exports to an immutable container in a separate subscription owned by another council team | Check every 6 months that a deletion attempt is refused |

Every row meets REQ-09 (8 hours) and REQ-10 (1 hour). The Region row is the one that depends on people: two developers must run the restore runbook, so Q1 and Q2 ask for decisions that make a slow recovery acceptable. The 1-hour figure for geo-restore assumes the provider's geo-redundant backups stay within that window; the published figure was recalled and not checked (unverified), so the first drill must measure it.

## Cost estimate
Pricing basis: Microsoft Azure, region Canada Central, CAD, list prices as recalled for 2026-12-17 and not checked on the Azure pricing pages, so all figures are estimates before tax and before any council or nonprofit discount. Month = 730 hours.

Derivation of the largest item: Azure SQL Database General Purpose with 2 vCores, zone-redundant, billed for all 730 hours because holds can arrive at any time. The load is small, about 20,000 hold and renewal requests a month (A3), so the size is set by the smallest zone-redundant configuration the team can run, not by traffic. Data transfer: 250,000 searches x 1.2 MB = 300 GB a month through Azure Front Door.

| Item | Service | Quantity and unit | Unit price | Monthly cost |
|---|---|---|---|---|
| Web application plan, 2 instances of P1v3 | Azure App Service | 2 x 730 = 1460 instance-hours | CAD 0.19 per instance-hour (unverified) | CAD 277.40 |
| Search service, Basic tier, 1 unit | Azure AI Search | 730 hours | CAD 0.14 per hour (unverified) | CAD 102.20 |
| Database compute, 2 vCores zone-redundant | Azure SQL Database | 730 hours | CAD 0.52 per hour (unverified) | CAD 379.60 |
| Database storage | Azure SQL Database | 32 GB-month | CAD 0.17 per GB-month (unverified) | CAD 5.44 |
| Geo-redundant backup storage | Azure SQL Database | 50 GB-month | CAD 0.24 per GB-month (unverified) | CAD 12.00 |
| Weekly export copies, immutable | Azure Blob Storage | 4 x 8 = 32 GB-month | CAD 0.026 per GB-month (unverified) | CAD 0.83 |
| Cover images | Azure Blob Storage | 420,000 x 0.15 MB = 63 GB-month | CAD 0.026 per GB-month (unverified) | CAD 1.64 |
| Catalogue sync runs | Azure Functions | 2,880 runs x 60 s x 0.5 GB = 86400 GB-seconds | CAD 0.0000225 per GB-second (unverified) | CAD 1.94 |
| Edge profile base fee | Azure Front Door | 1 profile | CAD 48.00 per profile per month (unverified) | CAD 48.00 |
| Data transfer out | Azure Front Door | 250,000 x 1.2 MB = 300 GB | CAD 0.11 per GB (unverified) | CAD 33.00 |
| Secret operations | Azure Key Vault | 100,000 operations = 10 units of 10,000 | CAD 0.031 per 10,000 operations (unverified) | CAD 0.31 |
| Log ingestion | Azure Monitor Log Analytics | 10 GB | CAD 3.10 per GB (unverified) | CAD 31.00 |
| Private endpoints for database and search | Azure Private Link | 2 x 730 = 1460 endpoint-hours | CAD 0.01 per endpoint-hour (unverified) | CAD 14.60 |
| DNS zone | Azure DNS | 1 zone | CAD 0.55 per zone per month (unverified) | CAD 0.55 |
| Total | | | | CAD 908.51 |

The estimate of CAD 908.51 is 82.6% of the CAD 1,100 budget, leaving CAD 191.49 of headroom. The brief gives no cost for the library management system or for staff time, and neither is included.

Sensitivity: if searches double to 500,000 a month, data transfer and log ingestion double their growth (+CAD 33.00 and +CAD 31.00), giving CAD 972.51, or 88.4% of the budget. If a second search unit is added (TD-2 option b), the total is CAD 1,010.71 (91.9%). Both stay under the budget, but only the first leaves a margin for a price change.

## Security and operations
| Area | Control | Service or tool |
|---|---|---|
| Identity and access | Staff and administrators sign in with individual council accounts and multi-factor authentication; time-limited admin roles; the application uses managed identities, not shared passwords | Microsoft Entra ID |
| Network isolation | Database and search service reachable only through private endpoints; public access disabled; only the edge is internet-facing | Azure Private Link and Azure Virtual Network |
| Encryption at rest | Service-managed encryption on database, search index and storage; the council may move to customer-managed keys later | Azure Key Vault |
| Encryption in transit | TLS 1.2 or higher on every connection, including the call to the library management system | Azure Front Door |
| Secrets | Library management system credentials and database passwords held in the vault and rotated every 90 days | Azure Key Vault |
| Logging and monitoring | Alerts on failed syncs (no successful run for 45 minutes), error rate above 2% for 5 minutes, and search latency above 800 ms | Azure Monitor Log Analytics |
| Infrastructure as code | Every resource in both regions defined in Bicep and deployed through a pipeline with one reviewer | Bicep with a pipeline |
| Backup protection | Resource locks on the database; weekly exports to an immutable container in a separate subscription, so production credentials cannot delete the only copy | Azure Blob Storage immutability |

Operations: two developers cannot cover every hour, so we propose a business-hours rota with a named second person for the Region runbook and alerts that go to both. A one-page runbook covers the restore steps in the DR table. This design is input to the council's own privacy and security review; it is not legal advice.

## Assumptions
A1. The proposed recovery targets are an RTO of 8 hours and an RPO of 1 hour for a Region loss (REQ-09 and REQ-10), to be confirmed by the library service.
A2. All data, including backups and exports, must stay in Canada, and Canada East is acceptable as the recovery region (REQ-11).
A3. Patrons and staff generate about 20,000 hold and renewal requests a month (REQ-12), which are forwarded to the library management system.
A4. An average search results page weighs 1.2 MB including cover images (REQ-13), and each cover image is about 0.15 MB.
A5. Zone redundancy is available for the chosen App Service plan and SQL Database tier in Canada Central; this was recalled and must be checked before the design is approved.
A6. The operational database stays under 32 GB, with about 50 GB of backups, and each weekly export is about 8 GB.
A7. The library management system offers an API that can return changes since a timestamp and accept holds and renewals, and the council network allows the connection from Azure.
A8. Unit prices are recalled list prices for 2026-12-17 and must be confirmed in the Azure pricing calculator before the budget is approved.

## Open questions
Q1. Is it acceptable that holds placed during a Region loss may be delayed by up to 8 hours and that up to 1 hour of queued requests may need to be re-entered? (owner: Greenway director of library services; affects REQ-09, REQ-10 and the Region row of the DR table)
Q2. Should the 99.5% monthly availability exclude Region-wide provider events? (owner: council IT manager; affects REQ-06, TD-2 and the Region row of the DR table)
Q3. Does the library management system vendor allow calls every 15 minutes from Azure and provide a changes-since feed? (owner: library systems administrator; affects REQ-04, A7 and the sync row of the cost table)
Q4. Is residency in Canada enough, or must data stay in Ontario? (owner: council privacy officer; affects REQ-11 and the choice of Canada East as the recovery region)

## References
- Microsoft, "What are availability zones?": https://learn.microsoft.com/en-us/azure/reliability/availability-zones-overview
