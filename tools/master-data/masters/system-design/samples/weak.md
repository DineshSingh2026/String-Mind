# Tallyboard: High-Level System Design
Brief: sd-dev-10

## Requirements and targets

Functional requirements:
- Players can submit scores.
- Players can see the leaderboard.
- Players can see their rank.
- The system shows the final results.

Non-functional requirements:
- **Performance:** the leaderboard must be fast and responsive.
- **Scalability:** the system must scale to millions of players and handle tournament spikes.
- **Availability:** the system must be highly available with minimal downtime.
- **Reliability:** scores should not be lost.
- **Security:** the system must be secure.
- **Cost:** the system should be cost-effective.

**Data model.** The leaderboard will use Redis sorted sets, where the member is the player ID and the score is the player's best score. Final results will be stored in a SQL database at the end of each tournament so they can be viewed later. Player profiles will be stored in the same database.

**Fairness.** To prevent cheating, the API will validate scores before accepting them, and suspicious scores will be flagged for review by the game team. Tournament end times will be enforced by the server so that late scores are rejected.

## Capacity estimates

During the last minute of the tournament we receive 20,000 scores per second. Over 60 seconds that is 120,000 scores per minute, which is a manageable volume for a modern database.

Each player entry in the leaderboard takes about 1 KB, so 5 million players need 5 MB of memory. This easily fits in a small Redis instance.

Leaderboard reads are 40,000 per second, but most of them can be cached, so the actual load will be much lower.

We estimate that 3 to 5 servers will be sufficient to handle the load, with auto-scaling for peaks.

Storage requirements are minimal because we only store scores.

## Cost estimate

| Item | Cost |
|---|---|
| Redis Enterprise Cloud | $200 |
| Kubernetes cluster (3 nodes) | $3 × 150 = $350 |
| Database | $500 |
| Load balancer | $100 |
| Bandwidth | $50 |
| Monitoring | $100 |
| Total | $1,100 |

The total cost is around $1,100 per month, which is well within the budget. Costs can be further reduced by using reserved instances and spot instances. Azure also offers free credits for startups, which can be used to offset the costs.

Because the system uses managed services and auto-scaling, costs will automatically adjust to traffic, so we will only pay for what we use. Overall, this architecture is both cost-effective and highly scalable, and it will support Tallyboard's growth for many years without significant changes.

To summarise, the system meets all requirements: it is fast, scalable, highly available and cost-effective. Redis sorted sets are the industry-standard solution for leaderboards and are used by many of the largest games in the world, so this design follows proven best practices. The final standings will be accurate because Redis is an in-memory database with atomic operations, so no scores will ever be lost.

We recommend starting with this setup and revisiting it once Tallyboard reaches 10 million players. At that point, sharding the leaderboard across multiple Redis instances may be necessary. We could also consider a multi-region deployment to improve latency for players worldwide and increase availability further.

In addition, a CDN can be placed in front of the leaderboard API to cache responses close to players. This will reduce load on the backend and lower bandwidth costs. Finally, monitoring and alerting should be set up to detect problems early, and regular load tests should be performed before each tournament.

As the game grows, the same architecture can be reused for regional and friends-only leaderboards.
