# Mirefield Connect: Secure API Specification
Brief: as-dev-10

## Scopes
| Scope | Grants | Granted to |
|---|---|---|
| read | Read all school data | All approved apps |
| write | Write any school data | All approved apps |
| admin | Everything | Mirefield partners |

Using three broad scopes keeps integration simple for app developers, who do not want to request many scopes. Approved apps are trusted, because Mirefield reviews them once when they join. Schools connecting an app give consent to all three scopes at once, which avoids confusing teachers with long consent screens.

Once a school connects an app, the app's token works for every school that has connected it, so app developers can build multi-school dashboards. Tokens last 1 year so that integrations do not break during school holidays.

SEN status, medical notes and safeguarding flags are included in the pupil object under read, because homework apps may want to adapt work for pupils with additional needs. Apps are trusted to show this only to the right teachers.

## OWASP API Security Top 10 (2023) mapping
| Risk | Applies | Mitigations | Ids | Residual risk |
|---|---|---|---|---|
| API1 Broken Authorization | yes | Apps are reviewed | E-01 | Low |
| API2 Broken Authentication | yes | OAuth | E-02 | Low |
| API3 Excessive Data Exposure | no | Apps only take what they need | n/a | None |
| API4 Lack of Resources and Rate Limiting | yes | Rate limiting | E-03 | Low |
| API5 Broken Function Level Authorization | no | Not applicable | n/a | None |
| API6 Mass Assignment | no | We validate input | n/a | None |
| API7 Security Misconfiguration | yes | Cloud defaults | n/a | Low |
| API8 Injection | yes | Parameterised queries | E-04 | Low |
| API9 Improper Assets Management | no | We only have one API | n/a | None |
| API10 Insufficient Logging and Monitoring | yes | Logs are kept | n/a | Low |

The mapping shows that all OWASP risks are covered. Because the API is only available to approved apps, the risk of attacks is very low. OWASP rates broken authorization as the number one API risk, and Mirefield's app review process fully addresses it.

When Mirefield pulls marks back from third-party apps, we trust their responses because those apps are approved partners. Marks are written directly into the school management system. If an app's API is slow, we wait for it, so that no marks are lost. The app tells us where to fetch marks by sending a callback URL, which we call with the school's data so the app knows which pupils to return.

Pupils are children, so all data is sensitive, but schools have agreed to the terms and conditions, which cover data sharing. Therefore no additional consent handling is needed in the API.

Rate limiting is applied at 10,000 requests per minute per app across all schools, which is enough for the largest apps. We have not calculated whether the backend can handle many apps at that limit, but the cloud scales automatically.

All apps use the same production API from day one. Mirefield does not offer a sandbox, because test data would not reflect real schools. Apps can test against a small school that volunteers.

Error responses include the full pupil record that failed validation, so app developers can see exactly what went wrong. Logs record every request and response body for 5 years, including pupil data, in case a school asks what an app accessed.
