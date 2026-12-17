# Quizzly: Database Design
Brief: db-dev-10

## Context and requirements

Quizzly is a fictional live quiz game. Up to 100,000 players join a quiz show at the same time, answer 15 questions, and see a live leaderboard and their rank after each question. Season leaderboards cover each calendar quarter. The team uses PostgreSQL 18, and Redis is available. The busiest moment is the few seconds after a question opens, when almost every player answers at once, followed by the moment the question closes, when every player wants to see the new leaderboard and their own position in it.

| ID | Requirement | Value | Source |
|---|---|---|---|
| RQ-01 | Concurrent players in one show | 100,000 | Brief |
| RQ-02 | Questions per show | 15 | Brief |
| RQ-03 | Answer write rate | 5,000 answers per second | Brief |
| RQ-04 | Leaderboard and rank after each question | Top 100 and the player's own rank shown after each question | Brief |
| RQ-05 | Rank latency | Fast enough that players do not notice | Estimate |
| RQ-06 | Season leaderboard | One calendar quarter, 1 January to 31 March and so on | Brief |
| RQ-07 | Engine and tools | PostgreSQL 18 as the database, Redis available | Brief |
| RQ-08 | Show schedule | 2 shows a day | Industry norm |

## Design decisions

### DD-01 Redis sorted sets for live ranks
- Context: RQ-01, RQ-04 and RQ-05: after each question every player asks for their rank.
- Decision: Each show has a Redis sorted set. The game server applies `ZINCRBY` for each scored answer. `ZREVRANK` gives a player's rank and `ZREVRANGE ... 0 99 WITHSCORES` the top 100.
- Rejected: Ranking in PostgreSQL with a B-tree on `(show_id, score)`, because a B-tree index can only be read in ascending order, so every `ORDER BY score DESC` query must sort all players in memory.
- Consequences: Redis becomes a critical part of the game. Leaderboard reads never touch PostgreSQL during a show, which keeps the database free for other work such as sign-ups and the shop.

### DD-02 Answers stored only in Redis
- Context: Players answer at the same moment, so writes must be very fast.
- Decision: Answers are written to a Redis Stream per show and never copied to PostgreSQL. Redis append-only file persistence guarantees that no acknowledged write is lost, so PostgreSQL is not needed for answers.
- Rejected: Writing answers to PostgreSQL, because PostgreSQL cannot handle thousands of inserts per second.
- Consequences: Answers cannot be joined to players in SQL; reports read the stream.

### DD-03 Tie-breaks by answer time
- Context: RQ-04: many players reach the same points.
- Decision: The sorted-set score is `points * 10000000 - total_answer_ms`, so faster players rank higher among equal points.
- Consequences: Readers decode points from the score.

### DD-04 Season standings in Cassandra
- Context: RQ-06: a season holds many shows and the leaderboard must scale.
- Decision: Run a new Apache Cassandra cluster fed by Apache Kafka. Each show's final scores are published to a Kafka topic and a consumer adds them to a Cassandra counter table per season and player. The season top 100 is read from Cassandra.
- Rejected: Keeping season scores in PostgreSQL, because relational databases do not scale to leaderboards.
- Consequences: The team operates Kafka and Cassandra in addition to PostgreSQL and Redis.

### DD-05 Delete old answers nightly
- Context: RQ-03: answers grow quickly.
- Decision: A nightly job deletes answers older than 13 months.
- Rejected: Keeping answers forever, because storage grows without limit.
- Consequences: The job runs at 03:00, when no show is live, and logs how many answers it removed.
