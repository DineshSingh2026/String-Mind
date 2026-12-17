# Tarn Hardening: Secure API Specification
Brief: as-dev-11

## Executive summary
The Tarn repairs API replaces three live versions with one hardened v4. Tenants sign in through Tarn's identity service with the authorization code flow and PKCE. Contractors' systems use client credentials with mutual TLS, so the shared key that leaked last year disappears. Access tokens live 10 minutes. The API has 10 endpoints. The main object rule is that a tenant reaches only repairs for their own tenancy, and a contractor only jobs assigned to them (OA-01 to OA-05). The top limit is 120 requests per minute per user. Versions 1 to 3 are retired on published sunset dates after a 30-day usage census. The biggest residual risk is contractors who cannot move off keys by the deadline (Q1).

## Scope and requirements
| ID | Type | Requirement | Value | Source |
|---|---|---|---|---|
| REQ-01 | Consumer | Tenants raising and tracking repairs and reading rent statements | 26,000 social homes | brief |
| REQ-02 | Consumer | Contractors receiving and updating repair jobs | Contractor systems and staff | brief |
| REQ-03 | Data | Tenant addresses, repair details and rent statements | Personal and financial personal data | brief |
| REQ-04 | Security | A contractor's leaked key was used | One incident last year | brief |
| REQ-05 | Constraint | Legacy estate | 3 versions in production | brief |
| REQ-06 | Constraint | Test environment reachable from the internet; Swagger pages on every server | Both to be closed | brief |
| REQ-07 | Team | Builders | 3 developers | brief |
| REQ-08 | Volume | Backend capacity | 80 requests per second | assumed |
| REQ-09 | Volume | Tenants using the app in a busy hour | 2,000 active tenants | assumed |
| REQ-10 | Compliance | Personal data handling | UK data protection law | assumed |

Out of scope: the rent payment service, the internal housing management system behind the API, and the design of the retirement communications for tenants, which the plan covers only as a list of dates.

## Actors and trust boundaries
| Actor | Authenticates with | Trust level | Can reach |
|---|---|---|---|
| Tenant | OpenID Connect sign-in, user token | untrusted | Own repairs and own rent statements |
| Contractor system | Client credentials with mutual TLS | partly trusted | Jobs assigned to that contractor |
| Contractor engineer | Contractor identity, user token | partly trusted | Assigned jobs for the contractor's company |
| Tarn repairs officer | Staff sign-in with MFA, user token | trusted | Repairs across all homes |
| Anonymous visitor | None | untrusted | Public API status only |

Trust boundaries crossed: internet to gateway, gateway to repairs service, repairs service to the housing management system, and repairs service to the notification provider for outbound messages.

## Token model
| Property | Value |
|---|---|
| Grant or flow | Authorization code with PKCE (S256) for tenants, engineers and officers. Client credentials with mutual TLS for contractor systems. Implicit and password grants are disabled. |
| Token type | JWT access token, typ at+jwt |
| Issuer | Tarn identity service, one pinned issuer value |
| Audience | tarn-repairs-api |
| Lifetime | Access tokens 10 minutes; refresh tokens 12 hours for staff and 14 days for tenants; no refresh tokens for contractor systems |
| Signing algorithm | Allow-list ES256 only; none and every other algorithm are rejected |
| Sender constraint | Certificate-bound tokens (RFC 8705) for contractor systems; DPoP not used for tenants because the app cannot yet hold a key safely |
| Refresh | Rotation on every use, with reuse detection that revokes the whole session family |
| Revocation | Tarn staff disable a user or contractor client in the identity service; refresh tokens stop at once and the API checks the client status every 60 seconds, so access ends within a minute |
| Required claims | iss, sub, aud, exp, iat, jti, client_id, scope, cnf for contractor tokens |
| Validation at the API | Signature, issuer, audience, expiry with 30 seconds of skew, scope per endpoint, and the certificate thumbprint for contractor tokens |

Tenancy, contractor company and staff role are not trusted from the token. The service reads them from Tarn's own records on every request and caches them for at most 60 seconds. Old contractor API keys are not accepted by v4 at all.

## Scopes
| Scope | Grants | Granted to |
|---|---|---|
| repairs:read | Read the caller's own repairs | Tenants |
| repairs:write | Raise and cancel the caller's own repairs | Tenants |
| statements:read | Read the caller's rent statements | Tenants |
| jobs:read | Read jobs assigned to the contractor | Contractor systems and engineers |
| jobs:update | Update status and add notes on assigned jobs | Contractor systems and engineers |
| repairs:triage | Read and reassign any repair | Repairs officers |
| jobs:export | Request a bulk export of closed jobs | Repairs managers |

## Endpoint table
| ID | Method | Path | Purpose | Auth | Scope | Object rule | Rate tier |
|---|---|---|---|---|---|---|---|
| E-01 | GET | /v4/me/repairs | List the tenant's repairs | user token | repairs:read | OA-01 | tenant |
| E-02 | POST | /v4/me/repairs | Raise a repair | user token | repairs:write | OA-01 | repair-create |
| E-03 | GET | /v4/repairs/{repairId} | Read one repair | user token | repairs:read | OA-01 | tenant |
| E-04 | DELETE | /v4/repairs/{repairId} | Cancel a repair | user token | repairs:write | OA-01 | repair-create |
| E-05 | GET | /v4/me/statements | List the tenant's rent statements | user token | statements:read | OA-02 | tenant |
| E-06 | GET | /v4/jobs | List jobs assigned to the contractor | client token | jobs:read | OA-03 | contractor |
| E-07 | PATCH | /v4/jobs/{jobId} | Update job status | client token | jobs:update | OA-03 | contractor |
| E-08 | POST | /v4/jobs/{jobId}/notes | Add a note to a job | client token | jobs:update | OA-03 | contractor |
| E-09 | POST | /v4/repairs/{repairId}/reassign | Reassign a repair to another contractor | user token | repairs:triage | OA-04 | staff |
| E-10 | POST | /v4/job-exports | Start an export of closed jobs | user token | jobs:export | OA-05 | export |

## Object-level authorisation rules
| ID | Resource | Rule | Enforced at | Failure response |
|---|---|---|---|---|
| OA-01 | Repair | repair.tenancy_id must equal the tenancy the service finds for the token sub in Tarn's tenancy records | Repairs service database query | 404, so a tenant cannot learn that another household's repair exists |
| OA-02 | Rent statement | statement.tenancy_id equals the caller's tenancy; lists are filtered by tenancy in the query | Database query | 404 for a foreign id; lists simply filter rows |
| OA-03 | Job | job.contractor_id must equal the contractor_id mapped to the token client_id or engineer's company in Tarn's records | Service and database query | 404, because contractors must not enumerate other firms' jobs |
| OA-04 | Reassignment | The caller holds the officer role in the staff directory, and the target contractor is approved for the repair's trade | Service | 403, because officers already know the endpoint exists |
| OA-05 | Export | export.requested_by equals the token sub for status and download, and the requester holds the manager role | Service and database query | 404 for another user's export; 403 without the manager role, since managers know the feature |

## Input validation and data exposure
| ID | Applies to | Field or input | Rule | On failure |
|---|---|---|---|---|
| V-01 | All path ids | repairId, jobId | UUID format | 400 |
| V-02 | E-02 | description | Plain text, 10 to 1,000 characters, control characters removed | 422 |
| V-03 | E-02 | category | Enum from the published repair categories | 422 |
| V-04 | E-02 | preferred_date | ISO 8601 date, today to 60 days ahead | 422 |
| V-05 | E-01, E-06 | page_size and cursor | page_size 1 to 50, default 20; opaque cursor | 400 |
| V-06 | E-07 | status | Enum of allowed transitions from the current state | 409 |
| V-07 | E-08 | note | Plain text up to 500 characters | 422 |
| V-08 | All write endpoints | Body | Maximum 16 KB; application/json only | 413 or 415 |
| V-09 | E-10 | closed_from and closed_to | ISO 8601 dates, span at most 92 days | 422 |
| V-10 | E-02 | photo_url | Not accepted; photos are not part of v4 | 422 |

Request bodies are validated against a schema that rejects unknown properties, so a client cannot set tenancy_id, contractor_id, status or cost; the server sets those fields. Responses are built from a field allow-list per endpoint: contractors never receive tenant contact details beyond the access instructions for a booked visit, and rent balances are never returned by any repairs endpoint. Errors use RFC 9457 problem details with no stack traces or internal identifiers.

## Rate limiting and resource limits
| Tier | Key | Limit | Window | Burst | On exceed |
|---|---|---|---|---|---|
| tenant | Token sub | 120 requests | 1 minute | 20 | 429 with Retry-After |
| repair-create | Token sub | 10 requests | 1 day | 3 | 429 with Retry-After |
| contractor | Client id | 300 requests | 1 minute | 50 | 429 with Retry-After |
| staff | Token sub | 200 requests | 1 minute | 40 | 429 with Retry-After |
| export | Token sub | 2 jobs | 1 day | 1 | 429 with Retry-After |
| global | All traffic | 80 requests | 1 second | 20 | 503 with Retry-After |

Capacity check: in the busy hour 2,000 tenants (REQ-09) at the full tenant limit would send 2,000 x 120 / 60 = 4000 requests per second, far above the assumed backend capacity of 80 requests per second (REQ-08). Real use is much lower, but the global cap of 80 requests per second protects the service, and per-user limits stop one caller from using it all.

Resource limits: page size 50; body 16 KB; request timeout 10 seconds; an export covers at most 92 days and 20,000 rows and runs as an asynchronous job that times out after 10 minutes.

Sensitive business flows: repair creation is capped at 10 a day per tenancy and a duplicate open repair for the same category and home is refused with a 409, so a script cannot flood contractors with jobs. Reassignment needs an officer and is written to an audit record. Exports need the manager role and a download link that works once for 15 minutes.

## OWASP API Security Top 10 (2023) mapping
| Risk | Applies | Mitigations | Ids | Residual risk |
|---|---|---|---|---|
| API1:2023 Broken Object Level Authorization | yes | Tenancy and contractor conditions in every query, read from Tarn records | OA-01, OA-02, OA-03, OA-05 | New endpoints may skip the shared query helper; cross-tenant tests are required |
| API2:2023 Broken Authentication | yes | PKCE, certificate-bound contractor tokens, short lifetimes, no static keys | E-06, E-07 | Tenant accounts can still be phished |
| API3:2023 Broken Object Property Level Authorization | yes | Unknown properties rejected; server-set fields; response allow-lists | V-08, E-07 | Free-text notes may contain personal data |
| API4:2023 Unrestricted Resource Consumption | yes | Tiers, global cap, page and export limits | contractor, export, V-05 | Contractor bursts during storms |
| API5:2023 Broken Function Level Authorization | yes | Separate triage and export scopes plus role checks | E-09, E-10, OA-04 | Staff roles assigned too widely |
| API6:2023 Unrestricted Access to Sensitive Business Flows | yes | Daily repair cap, duplicate refusal, single-use export links | E-02, repair-create | A tenant can still file ten genuine repairs a day |
| API7:2023 Server Side Request Forgery | no | The API never fetches a client-supplied URL; photo links were removed from v4 | n/a | None identified |
| API8:2023 Security Misconfiguration | yes | TLS 1.2 or higher, no CORS for contractors, debug output off, one configuration baseline | V-08 | Drift between environments; configuration is kept in code |
| API9:2023 Improper Inventory Management | yes | 30-day usage census of v1 to v3, sunset dates and Sunset headers, internet test environment closed and replaced by synthetic data behind sign-in, Swagger pages moved behind staff sign-in | E-01, E-06 | Unknown callers found only after retirement; census review each week |
| API10:2023 Unsafe Consumption of APIs | partly | The notification provider's responses are validated with a 5-second timeout and no redirects are followed; the housing system is internal and its replies are schema-checked | E-02, E-09 | A provider outage delays notices; the app also shows status |

## Logging, monitoring and response
| Event | Logged fields | Alert threshold | Responder |
|---|---|---|---|
| Object authorisation failure | Time, sub or client id, endpoint, requested id | More than 10 in 10 minutes for one caller | Security on-call developer |
| Rate-limit hit | Time, key, tier, endpoint | More than 100 in 5 minutes across all callers | Platform developer on duty |
| Token validation failure | Time, client id, reason, certificate thumbprint | More than 50 in 5 minutes | Security on-call developer |
| Call to a retired version | Time, client id or IP range, version | 1 or more per day after the sunset date | API product owner |
| Repair creation burst | Time, tenancy id, count | More than 8 in 1 day for one tenancy | Repairs team lead |

Logs never contain tokens, client secrets, passwords or rent balances.

## Assumptions
A1. Backend capacity is 80 requests per second (REQ-08).
A2. About 2,000 tenants are active in a busy hour (REQ-09).
A3. UK data protection law applies to tenant data (REQ-10); this specification is not legal advice.
A4. Every contractor can obtain a client certificate within 90 days.
A5. The brief names three production versions, which are called v1 to v3 here.

## Open questions
Q1. Which contractors cannot adopt certificates by the retirement date, and may they have a short extension? (owner: head of repairs; affects E-06, the token model and API9:2023)
Q2. What sunset dates will the board accept for v1, v2 and v3? (owner: director of housing; affects API9:2023 and A5)
Q3. Should tenants' repair photos return in a later version, and if so who approves the fetching design? (owner: product owner; affects V-10 and API7:2023)
Q4. Is 12 hours the right refresh lifetime for officers? (owner: information security lead; affects the token model)

## References
- OWASP API Security Top 10 2023: https://owasp.org/API-Security/editions/2023/en/0x11-t10/
- RFC 8705, OAuth 2.0 Mutual-TLS Client Authentication and Certificate-Bound Access Tokens: https://www.rfc-editor.org/rfc/rfc8705
- RFC 9457, Problem Details for HTTP APIs: https://www.rfc-editor.org/rfc/rfc9457
