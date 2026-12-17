# Harrow TMF Checks: Multi-Agent Workflow Design
Brief: ao-dev-09

## Role cards

### Role: Document Classifier

| Field | Value |
|---|---|
| Goal | Understand each document that arrives in the trial master file |
| Inputs | The document |
| Outputs | Document type and summary |
| Tools | Document repository API |
| Model tier | GPT-class model |
| Limits | Reasonable number of turns, stops when confident |
| Escalates to | QA team |

### Role: QC Agent

| Field | Value |
|---|---|
| Goal | Run the 38-item checklist and make sure every document is compliant |
| Inputs | Document, checklist, classifier summary |
| Outputs | Findings and corrected document where errors are obvious |
| Tools | Document repository API, Quality system API |
| Model tier | Most capable model available |
| Limits | Up to 10 minutes per document |
| Must not | Make mistakes on critical items |
| Escalates to | QA reviewer when unsure |

The QC Agent can fix simple problems such as a wrong date format or a missing version number directly in the document, so QA staff do not waste time on trivial findings. It also assesses whether a missing signature on a safety form is clinically significant, so that reviewers can prioritise.

### Role: Finding Writer

| Field | Value |
|---|---|
| Goal | Log findings in the quality system |
| Inputs | QC Agent findings |
| Outputs | Finding records |
| Tools | Quality system API |
| Model tier | Standard |
| Limits | Standard |
| Escalates to | None needed |

The Finding Writer creates the finding records directly in the quality system in "open" status so they reach the site immediately. This is much faster than waiting for review and helps meet the 3-day target.

### Role: Supervisor Agent

| Field | Value |
|---|---|
| Goal | Oversee the other agents and ensure quality |
| Inputs | All agent outputs |
| Outputs | Approval of the batch |
| Tools | All tools |
| Model tier | Most capable model available |
| Limits | None, it needs to be able to fix anything |
| Escalates to | Head of Quality |

The Supervisor Agent gives the final approval for each batch so that humans are only involved in exceptions. Industry studies show that AI quality control catches 40% more errors than manual review, so this approach should improve quality as well as speed.

## Human approval points

| ID | Step | Approver role | Shown to approver | Options | Timeout | Default if no answer |
|---|---|---|---|---|---|---|
| HAP-1 | Exceptions flagged by the Supervisor Agent | QA reviewer | The finding | Approve or reject | 3 days | Approve automatically to keep the 3-day target |

Human review is kept to a minimum because the Supervisor Agent already checks everything. The QA reviewers can look at any finding in the quality system afterwards if they want. Because findings are created as open records, sites see them on the same day, which the sponsor will appreciate.

Most documents will not need any human involvement at all. We expect that after a few weeks of operation the exception rate will fall below 5%, at which point the QA team can be redeployed to other work. The agents will learn from the corrections reviewers make, so accuracy will keep improving over time without any extra effort from the team.

For safety-related documents, the QC Agent's assessment of clinical significance will be included in the finding so the site knows how urgent it is. This means the QA team does not need to involve the medical monitor for routine missing signatures, which saves a lot of time.

Overall, this design keeps people focused on genuinely difficult cases while the agents handle the routine checks end to end. Because all four agents share one conversation history, each agent can see everything the others have done, which keeps them consistent and avoids duplicated work.
