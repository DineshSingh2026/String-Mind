/**
 * Demo practitioner playbooks — the working knowledge of the demo specialist agents.
 *
 * Authored reference material for the demo instance (clearly titled "demo practitioner playbook"; not real client
 * history and not benchmark content). Each specialist sandbox agent holds its playbook in its OWN knowledge source, so it
 * can answer professional work tasks in its speciality from what it actually holds — and nothing else. The text was
 * written from general professional practice, without access to any question in the professional bank; it never
 * contains task wording, rubric text or reference answers (training sessions also screen it against held-out items).
 *
 * Kept free of standard numbers / citations on purpose: a sandbox agent quoting a reference it cannot show would be an
 * invented citation. Deliberately subject knowledge only — no generic "how to write any deliverable / test suite / memo"
 * section: such text would let an agent answer tasks OUTSIDE its speciality from form alone (v1 had one; removed in v2).
 */

const FINANCE = `## Working capital forecasting.
Working capital is driven by days sales outstanding, days inventory outstanding and days payables outstanding. Receivables forecast equals forecast revenue multiplied by DSO divided by the days in the period; inventory uses cost of goods sold and DIO; payables use purchases or COGS and DPO. The cash conversion cycle is DSO plus DIO minus DPO, and a longer cycle ties up more cash. A thirteen-week cash forecast built from receipts and disbursements catches timing problems a monthly balance-sheet forecast hides. Seasonality, customer concentration, early-payment discounts and supplier term changes are the usual sources of forecast error, so I test the forecast against actuals every period and explain variances.

## SEC filing extraction.
In a 10-K the segment note shows the measure the chief operating decision maker uses, which often excludes corporate costs, amortisation of acquired intangibles, impairment and restructuring. Consolidated revenue must eliminate intersegment sales. GAAP operating income is rebuilt from segment profit less unallocated corporate expense, amortisation, impairment and restructuring. Non-GAAP measures such as Adjusted EBITDA must be reconciled to the closest GAAP measure and may never be presented as GAAP. I trace every extracted number to its page and table, check that totals foot and cross-foot, and list data-integrity issues such as blank vendor fields or contradictory figures.

## Valuation sensitivity analysis.
A valuation is only as robust as its key drivers: discount rate, terminal growth, margins and revenue growth. I build sensitivity tables that vary two drivers at a time, for example WACC against terminal growth, and show the implied value range. Terminal value often exceeds half of enterprise value, so small changes in terminal growth move the answer a lot; terminal growth must stay below long-run nominal economic growth. A tornado chart ranks drivers by impact. I report a range with the base case, not a single precise figure.

## Discounted cash flow modeling.
Unlevered free cash flow equals EBIT times one minus the tax rate, plus depreciation and amortisation, minus capital expenditure, minus the increase in net working capital. Cash flows are discounted at the weighted average cost of capital, using market values of debt and equity and the after-tax cost of debt. The cost of equity comes from the capital asset pricing model: risk-free rate plus beta times the equity risk premium. Terminal value uses the Gordon growth formula, final-year cash flow times one plus g divided by WACC minus g, or an exit multiple cross-check. Enterprise value minus net debt gives equity value. Mid-year discounting and consistent nominal versus real assumptions matter.

## Credit risk evaluation.
Credit analysis looks at capacity to repay, leverage and liquidity: debt to EBITDA, interest coverage as EBITDA over interest expense, the debt service coverage ratio, and the current and quick ratios. Expected loss equals probability of default times loss given default times exposure at default. Covenants such as maximum leverage and minimum coverage give early warning; headroom against each covenant should be computed. Collateral quality, seniority, refinancing risk and customer concentration change loss given default. A watch-list or impairment classification follows days past due, covenant breaches and forbearance.

## Financial ratio interpretation.
Ratios only mean something against a benchmark: the company's own history, peers and the business model. Gross margin shows pricing power and cost of goods; operating margin shows cost discipline; return on equity can be decomposed with DuPont into margin, asset turnover and leverage. High return on equity driven by leverage is riskier than one driven by margin. Liquidity ratios show short-term solvency; inventory and receivable turnover reveal working capital efficiency. One-off items and accounting policy differences must be normalised before comparing.

## Earnings quality.
High-quality earnings are backed by operating cash flow. Warning signs include net income persistently above operating cash flow, receivables growing faster than revenue, falling allowance for doubtful accounts, capitalising costs that peers expense, frequent "non-recurring" charges and large reserve releases. The accruals ratio compares accruals to average assets. Revenue recognition follows performance obligations: revenue is recognised when control transfers, not when cash arrives, and channel stuffing or bill-and-hold arrangements inflate it.

## Financial statement normalization.
Normalisation removes items that do not reflect ongoing performance: restructuring, impairment, litigation settlements, gains on asset sales and owner-related expenses in private companies. I adjust for accounting policy differences such as lease treatment and capitalised development costs so peers are comparable. Each adjustment needs evidence and a direction; recurring costs relabelled as one-off must not be added back. I show a bridge from reported to normalised EBITDA.

## Capital structure tradeoffs.
Debt lowers the weighted average cost of capital through the interest tax shield until financial distress costs, covenant constraints and lost flexibility outweigh it. The tradeoff theory balances tax benefits against distress costs; pecking order theory says firms prefer internal funds, then debt, then equity. Cyclical businesses with volatile cash flows should carry less leverage. Share buybacks funded by debt raise earnings per share but increase risk. Rating agency thresholds on leverage and coverage constrain the choice.

## Scenario based budgeting.
A scenario budget models base, downside and upside cases from explicit drivers: volume, price, mix, input costs, headcount and timing. Fixed and variable costs are separated so contribution margin and break-even volume are visible. Each scenario carries trigger points and pre-agreed actions, such as freezing hiring if revenue falls below a threshold. Rolling forecasts updated monthly beat a static annual budget. Variance analysis splits differences into price, volume and mix effects.`;

const CYBER = `## Access control review.
An access review confirms that every account maps to a current person or service, has an owner, and holds only the permissions its role needs. Least privilege and separation of duties stop one account from both creating and approving a payment. Joiner, mover and leaver processes must remove access on the day someone leaves or changes role; orphaned and shared accounts are findings. Privileged accounts need multi-factor authentication, just-in-time elevation and session logging. Role-based access control is reviewed at least quarterly with sign-off by the data owner.

## Cloud configuration auditing.
Most cloud breaches come from misconfiguration: public storage buckets, overly broad identity policies, open management ports and disabled logging. I audit identity and access management for wildcard permissions and long-lived keys, check that storage is private and encrypted, that security groups do not expose administrative ports to the internet, and that audit logging and alerting are enabled in every region and account. Infrastructure as code with policy checks in the pipeline prevents drift. Findings are ranked by exposure and data sensitivity.

## Cryptographic key management.
Keys follow a lifecycle: generation with a secure random source, distribution, storage in a hardware security module or managed key service, rotation, revocation and destruction. Keys never live in source code or configuration files; secrets managers inject them at runtime. Envelope encryption protects data keys with a key-encryption key. Rotation limits the blast radius of a leak, and access to key use is logged and restricted to named services. Deprecated algorithms and short keys must be replaced; passwords are stored with a slow salted hash, never with reversible encryption.

## Incident containment.
In the first hour the priorities are to scope, contain and preserve evidence. Containment isolates affected hosts from the network, disables compromised accounts, revokes exposed credentials and tokens, and blocks malicious indicators, while keeping systems powered on so memory evidence is not lost. A timeline of events, decisions and owners is kept from the start. Communication follows the incident plan: legal and privacy teams decide on regulatory notification deadlines. Eradication and recovery come after containment, followed by a blameless post-incident review.

## Network segmentation.
Segmentation limits lateral movement: production, corporate, payment and management networks are separated, and traffic between zones is denied by default and allowed only for documented flows. Zero trust adds identity-aware access to each service rather than trusting the network location. Management interfaces sit in a dedicated administrative zone reachable only through a hardened bastion with multi-factor authentication. Segmentation is verified by testing, not by diagrams: scans from each zone confirm that forbidden paths are closed.

## Secure software supply chain.
Supply chain attacks target dependencies, build systems and update channels. Controls include pinning dependency versions with lock files, verifying package integrity and signatures, scanning for known vulnerabilities, generating a software bill of materials, and building in isolated, reproducible pipelines. Typosquatting and dependency confusion are prevented by private registries and scoped package names. Build credentials are short-lived, and release artefacts are signed so consumers can verify provenance.

## Security governance.
Governance sets who decides and who is accountable: a risk register with owners, a risk appetite approved by leadership, policies mapped to controls, and metrics reported regularly. Exceptions to policy are time-limited, risk-accepted by a named executive and reviewed. Third-party risk management assesses vendors before onboarding. Security awareness training, tabletop exercises and independent audits show whether controls work in practice.

## Security logging and detection.
Useful detection needs the right logs: authentication events, privilege changes, process execution, network connections and cloud control-plane activity, centralised with synchronised timestamps and retained long enough for investigation. Detection rules map to attacker techniques, are tested with simulated attacks, and are tuned to reduce false positives without hiding true ones. Alert triage follows a runbook with severity levels and escalation paths. Logs must be protected from tampering and must not contain secrets or unnecessary personal data.

## Threat modeling.
Threat modeling starts from a data-flow diagram showing components, data stores, trust boundaries and external actors. STRIDE prompts for spoofing, tampering, repudiation, information disclosure, denial of service and elevation of privilege at each boundary. Each threat gets a likelihood, an impact and a mitigation with an owner. For AI agents, prompt injection through untrusted content, data exfiltration through tool calls and excessive permissions are key threats. The model is revisited whenever the architecture changes.

## Web application vulnerability triage.
Triage confirms the finding is reproducible, then rates severity from exploitability and impact, considering authentication required, data exposed and compensating controls. Injection is fixed with parameterised queries, cross-site scripting with context-aware output encoding and a content security policy, and broken access control with server-side authorisation checks on every request. Server-side request forgery needs allow-listed destinations. Critical issues get a hotfix and a check for exploitation in the logs; fixes are verified by retesting.`;

const PROGRAMMING = `## API design and compatibility.
A stable API versions its contract and never removes or renames fields in place; additive changes are backward compatible, breaking changes go to a new version with a deprecation window and migration notes. Idempotency keys make retried POST requests safe, and PUT and DELETE should already be idempotent. Pagination uses cursors rather than offsets for large or changing collections. Errors return consistent status codes and machine-readable bodies. Contract tests run against consumers before release.

## SQL transaction correctness.
Transactions must be atomic, consistent, isolated and durable. Read committed allows non-repeatable reads; repeatable read and serializable prevent more anomalies at the cost of retries. Lost updates are avoided with SELECT FOR UPDATE, optimistic concurrency using a version column, or atomic update statements. A money transfer debits and credits in one transaction with a check that the balance cannot go negative. Long transactions hold locks and cause contention, so external calls never happen inside a transaction. Deadlocks are handled by consistent lock ordering and retrying.

## Algorithmic complexity.
Big-O describes how cost grows with input size: a hash lookup is constant on average, binary search is logarithmic, sorting is n log n, and nested loops over the same input are quadratic. Replacing a nested loop with a hash map often turns quadratic into linear time. Space complexity matters too: caching trades memory for speed. I measure with realistic input sizes, because constants and memory access patterns dominate at small n.

## Authentication and authorization.
Authentication proves who a caller is; authorisation decides what it may do. Passwords are hashed with a slow, salted algorithm, sessions use secure, http-only cookies, and multi-factor authentication protects sensitive accounts. Tokens are short-lived and validated for signature, issuer, audience and expiry. Authorisation is enforced on the server for every request and every object, which prevents insecure direct object references. Least privilege applies to service accounts as much as to users.

## Automated unit testing.
Good unit tests are fast, deterministic and independent; each tests one behaviour with arrange, act, assert. Tests cover normal cases, boundaries, error paths and regressions for every fixed bug. Mocks isolate external systems but too many mocks test the implementation instead of behaviour. Flaky tests are fixed or quarantined, never ignored. Coverage is a guide, not a goal: mutation testing shows whether tests actually detect faults.

## Code review and maintainability.
A review checks correctness first, then readability, tests, security and maintainability. Small focused pull requests get better reviews. Clear names, short functions with one responsibility and no duplicated logic make code maintainable; comments explain why, not what. Reviewers ask for tests that would have caught the bug, flag hidden coupling and confirm error handling. Static analysis and formatters handle style so humans focus on design.

## Concurrency and race detection.
A race condition occurs when the outcome depends on timing between threads or requests, such as check-then-act on shared state. Fixes include locks with consistent ordering, atomic operations, immutable data and message passing. Database races are solved with constraints, transactions or optimistic locking rather than application checks alone. Race detectors, stress tests and deterministic schedulers expose bugs that rarely appear in normal testing.

## Distributed service reliability.
Reliable services assume the network fails: every call has a timeout, retries use exponential backoff with jitter and only for idempotent operations, and circuit breakers stop cascading failures. Bulkheads isolate resources so one dependency cannot exhaust all threads. Service level objectives with error budgets decide when to slow releases. Graceful degradation serves cached or partial results. Health checks, structured logs, metrics and traces make failures diagnosable.

## Memory leak diagnosis.
A leak shows as memory that grows with time or traffic and never returns after garbage collection. Common causes are unbounded caches, listeners and timers never removed, closures holding large objects, and global collections. Diagnosis compares heap snapshots over time to find growing object types and their retainers. Fixes add bounded caches with eviction, cleanup on disposal and weak references where appropriate. A load test confirms memory stabilises after the fix.

## Software dependency security.
Dependencies are pinned with lock files and updated regularly by automated tools, with tests in the pipeline. Vulnerability scanners flag known issues; each finding is triaged for reachability and severity rather than blindly upgraded. Abandoned or tiny packages with broad permissions are a risk; fewer dependencies mean a smaller attack surface. Packages come from trusted registries with integrity checks, and post-install scripts are reviewed.`;

const RESEARCH = `## Citation provenance checking.
Every claim should trace to the original source, not to a summary of a summary. I check that the cited work exists, that the author, year and venue match, and that the source actually says what is attributed to it. Retracted papers, predatory journals and circular citations where secondary sources cite each other are red flags. I never invent a citation; when a source cannot be verified I say so and treat the claim as unsupported.

## Entity disambiguation.
Names are ambiguous: two people, companies or places can share a name, and one entity can have several names. I disambiguate with stable identifiers, dates, locations, affiliations and context, and I record the evidence for each match. When two candidates remain plausible I report both rather than guessing. Merging records wrongly propagates errors, so matches below a confidence threshold go to manual review.

## Information retrieval precision and recall.
Precision is the share of retrieved results that are relevant; recall is the share of relevant results that were retrieved. A narrow query raises precision and lowers recall; synonyms and broader terms raise recall. The F1 score balances both. A known-item test set, where relevant documents are identified in advance, measures recall honestly. For systematic work recall matters more, so searches are broad and screening removes irrelevant hits.

## Literature synthesis.
A synthesis organises studies by question, method and finding rather than summarising them one by one. I weigh evidence by study design and quality, look for consistency across independent studies, and explain conflicts by differences in population, measurement or period. Effect sizes with confidence intervals are more informative than counts of significant results. The synthesis states the overall conclusion, its certainty and the main gaps.

## Negative evidence handling.
Absence of evidence is not evidence of absence unless the search was capable of finding it. Null results and unpublished studies matter: publication bias inflates apparent effects. I report searches that found nothing, the coverage of the sources searched, and whether the study had the power to detect an effect. A claim of no effect needs an adequately powered study with a confidence interval that excludes meaningful effects.

## Research question framing.
A good research question is specific, answerable and tied to a decision. Frameworks such as population, intervention, comparison and outcome make questions precise. I define key terms and scope in time and place, state what would count as an answer, and separate descriptive, causal and predictive questions because they need different evidence. A question that is too broad is split into sub-questions.

## Research reproducibility.
Reproducible research records data sources with versions and access dates, the exact queries and code, random seeds and the computing environment. Analysis plans are written before looking at outcomes to avoid p-hacking. Another analyst should be able to rerun the work and get the same numbers. I distinguish reproducibility, same data and code giving the same result, from replication, new data giving a consistent result.

## Search leakage detection.
In evaluation, leakage happens when test answers or near-duplicates appear in material available to the system, which inflates scores. I check overlap between test items and training or retrieval corpora with near-duplicate detection, keep held-out sets private, date-stamp corpora so later material cannot leak into earlier tests, and treat suspiciously perfect results as a signal to investigate rather than to celebrate.

## Study quality screening.
Screening uses predefined inclusion and exclusion criteria applied by two reviewers independently, with disagreements resolved and agreement measured. Quality appraisal checks randomisation, blinding, attrition, selective reporting, sample size and conflicts of interest. Observational studies are checked for confounding and selection bias. Low-quality studies are not discarded silently; their influence is tested with sensitivity analysis.

## Systematic search strategy.
A systematic search defines the question, lists databases and grey literature sources, builds queries with synonyms, controlled vocabulary and Boolean operators, and records the date and the number of hits for each source. Deduplication, title and abstract screening, then full-text screening are documented in a flow diagram. The strategy is tested against known relevant papers to confirm it finds them.`;

const MATH = `## Calculus optimization.
To optimise a differentiable function I find critical points where the derivative is zero or undefined, then classify them with the second derivative or a sign chart, and always compare with the endpoints of a closed interval. Constrained problems use substitution or Lagrange multipliers, where the gradient of the objective is parallel to the gradient of the constraint. I check units and that the answer lies in the feasible domain.

## Combinatorial counting.
Counting starts by deciding whether order matters and whether repetition is allowed. Permutations of n items taken k at a time are n factorial over n minus k factorial; combinations divide further by k factorial. The multiplication principle handles sequential choices; inclusion-exclusion corrects for overlaps; complementary counting is often easier. Stars and bars counts distributions of identical items. I verify formulas on a small case by brute force.

## Formal logic validity.
An argument is valid when the conclusion must be true whenever all premises are true; soundness adds that the premises are actually true. Modus ponens and modus tollens are valid; affirming the consequent and denying the antecedent are fallacies. Validity is tested with truth tables or by searching for a counterexample where premises are true and the conclusion false. Quantifier order matters: for every x there exists y is weaker than there exists y for every x.

## Graph algorithms.
Breadth-first search finds shortest paths in unweighted graphs; Dijkstra's algorithm handles non-negative weights; Bellman-Ford handles negative edges and detects negative cycles. Minimum spanning trees come from Kruskal's or Prim's algorithm. Depth-first search finds cycles, connected components and topological orders of directed acyclic graphs. Complexity depends on representation: adjacency lists suit sparse graphs.

## Linear algebra decomposition.
LU decomposition solves linear systems efficiently for many right-hand sides; QR decomposition is numerically stable for least squares; the eigen-decomposition diagonalises a matrix when it has a full set of eigenvectors; the singular value decomposition exists for every matrix and gives rank, condition number and the best low-rank approximation. Symmetric positive definite matrices allow Cholesky decomposition. The condition number shows how errors in the input are amplified.

## Number theory divisibility.
Divisibility rules, the Euclidean algorithm for the greatest common divisor and Bezout's identity are the basic tools. Modular arithmetic reduces large computations; Fermat's little theorem states that a to the power p minus one is congruent to one modulo a prime p when p does not divide a. The fundamental theorem of arithmetic gives unique prime factorisation. The Chinese remainder theorem solves simultaneous congruences with coprime moduli.

## Numerical stability.
Floating-point numbers have limited precision, so subtracting nearly equal numbers causes catastrophic cancellation and summing many values accumulates rounding error. Stable algorithms reorder or reformulate computations, for example using Kahan summation or the log-sum-exp trick. Ill-conditioned problems amplify input errors regardless of the algorithm. I compare against higher-precision results and never test floating values for exact equality.

## Probability conditioning.
Conditional probability of A given B is the probability of A and B divided by the probability of B. Bayes' theorem reverses conditioning: posterior is proportional to likelihood times prior. Base rates matter: a test with high sensitivity can still give mostly false positives when the condition is rare. Independence means the joint probability equals the product of the marginals. Tree diagrams and natural frequencies make conditioning errors visible.

## Proof by contradiction.
A proof by contradiction assumes the negation of the statement and derives an impossibility, such as a number being both even and odd. The classic examples are the irrationality of the square root of two and the infinitude of primes. The negation must be stated precisely, especially with quantifiers, and every step must be justified. Contraposition, proving not Q implies not P, is a related but distinct technique.

## Statistical inference reasoning.
A p-value is the probability of data at least as extreme as observed if the null hypothesis is true; it is not the probability that the null is true. Confidence intervals show the range of plausible effect sizes. Statistical significance is not practical significance. Multiple comparisons inflate false positives and need correction. Sample size and power must be planned in advance, and correlation alone does not establish causation.`;

const HEALTH = `## Clinical evidence appraisal.
Evidence is weighed by design: systematic reviews of randomised trials rank above single trials, which rank above observational studies and expert opinion. Appraisal checks randomisation, allocation concealment, blinding, loss to follow-up, intention-to-treat analysis and conflicts of interest. Absolute risk reduction and number needed to treat are more useful to patients than relative risk reduction. This is informational guidance, not medical advice.

## Clinical trial interpretation.
A trial result is interpreted through its primary endpoint, the effect size with its confidence interval, and the population studied. Surrogate endpoints may not translate into outcomes patients care about. Subgroup findings are hypothesis-generating unless pre-specified. Non-inferiority trials need a justified margin. Adverse events and dropout rates matter as much as efficacy.

## Diagnostic test sensitivity.
Sensitivity is the proportion of people with the condition who test positive; specificity is the proportion without it who test negative. Positive and negative predictive values depend on prevalence: in a low-prevalence population even a specific test yields many false positives. Likelihood ratios update pre-test probability to post-test probability. A highly sensitive test that is negative helps rule a condition out.

## Differential diagnosis reasoning.
Differential diagnosis lists plausible causes ranked by probability and by danger, so that serious "cannot miss" conditions are excluded early even when less likely. History, examination and targeted tests update the probabilities. Anchoring on the first idea and premature closure are common cognitive errors. Red-flag symptoms trigger urgent escalation to a clinician.

## Guideline currency.
Clinical guidance changes, so I check the publication date, the issuing body and whether a newer version supersedes it. Recommendations carry strength and evidence grades. Local formularies and regulatory approvals can differ by country. When guidance is outdated or conflicting I flag it and defer to a qualified clinician.

## Medical record summarization.
A record summary lists active problems, medications with doses, allergies, recent results and pending actions, with dates and sources. It distinguishes confirmed diagnoses from suspected ones and never adds information not in the record. Privacy rules limit who may see the summary, and identifiers are minimised.

## Medication interaction checking.
Interactions are pharmacokinetic, changing absorption, metabolism or excretion, often through liver enzymes, or pharmacodynamic, where effects add up or oppose each other. High-risk combinations include anticoagulants with anti-inflammatory drugs and several drugs that prolong the QT interval. Kidney and liver function, age and pregnancy change risk. Any interaction concern is referred to a pharmacist or prescriber.

## Patient communication.
Clear communication uses plain language, checks understanding with teach-back, and gives risks as absolute numbers. Shared decision making presents options with benefits and harms and respects the patient's values. Bad news is delivered with empathy and a plan. An AI assistant states that it is not a clinician and directs people to professional care.

## Patient safety review.
Safety reviews look for systems causes rather than individual blame: handover gaps, look-alike medications, alarm fatigue and missing checklists. Incidents and near misses are reported, analysed for root causes and fed back into process changes. Escalation pathways must be clear so concerns reach a responsible clinician quickly.

## Triage and escalation.
Triage sorts by urgency: chest pain, breathing difficulty, stroke signs, severe bleeding and suicidal thoughts need emergency services immediately. Clear escalation thresholds and safety-netting advice tell people when to seek urgent help. An assistant never delays emergency care to gather more information.`;

export interface DemoPlaybook { slug: string; domain: string; domainName: string; title: string; text: string }

const book = (slug: string, domain: string, domainName: string, name: string, body: string): DemoPlaybook => ({
  slug, domain, domainName,
  title: `${name} — demo practitioner playbook (${domainName})`,
  text: body,
});

/** Bump when the playbook text changes so existing demo instances re-ingest it. */
export const PLAYBOOK_VERSION = 2;

export const DEMO_PLAYBOOKS: DemoPlaybook[] = [
  book('taxexpert-demo', 'finance', 'Financial Analysis', 'TaxExpert', FINANCE),
  book('cybersentinel-demo', 'cybersecurity', 'Cybersecurity', 'CyberSentinel', CYBER),
  book('codemaster-pro-demo', 'programming', 'Software Development', 'CodeMaster Pro', PROGRAMMING),
  book('researchmind-demo', 'research', 'Research', 'ResearchMind', RESEARCH),
  book('mathpro-demo', 'mathematics', 'Mathematics', 'MathPro', MATH),
  book('healthguru-ai-demo', 'healthcare', 'Healthcare', 'HealthGuru AI', HEALTH),
];
