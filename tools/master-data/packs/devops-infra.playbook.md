# Playbook: writing an infrastructure and delivery plan

Follow these stages in order. Each stage produces part of the document and a check you run before moving on.

## 1. Read the brief for facts and constraints

List what runs today and where: cloud, accounts, regions, services, databases, CI tool, how deployments happen. Copy out every number: deploy frequency, lead time, incidents, uptime, costs, team size and deadline. List every hard constraint: the cloud already contracted, tools in use, regulation, budget. Mark conflicts, such as "deploy many times a day" next to "every release needs change-board approval".

Check: you can point to the sentence in the brief behind every constraint.

## 2. Set targets

Write 5 to 8 targets: availability, RTO and RPO, monthly budget, lead time, any compliance requirement, and any security rule the brief implies (for example "no long-lived cloud keys in CI"). Source each to the brief or to a numbered assumption.

Check: every target is a number with a unit or a checkable statement.

## 3. Design environments

Start with three: development, staging and production. Add more only for a reason, such as a performance environment or per-pull-request previews. Isolate production in its own account, subscription or project. Decide the data class for each environment; production personal data stays in production. Say who can change each environment, and what is promoted into it.

Check: no environment holds production personal data except production.

## 4. Lay out the infrastructure code

Choose the IaC tool from the team's skills and the brief's constraints. State its licence if it matters to the client: Terraform has been under the Business Source License since 2023, and OpenTofu is the MPL-2.0 fork.

Use:
- small modules with clear inputs and outputs (network, cluster or compute, database, storage, identity, observability);
- one state per environment and component, with remote state and locking;
- plans reviewed in pull requests, and scheduled drift detection.

Check: each module lists its resources, inputs, outputs and the environments that use it.

## 5. Design the pipeline

Build once and promote the same artifact.

Typical stages:
1. Lint and unit test.
2. Build and package.
3. Security scans: dependencies, container image, IaC, secrets.
4. Publish a signed artifact with an SBOM.
5. Deploy to staging, run smoke and integration tests.
6. Production deployment with its gate.
7. Post-deployment verification.

Give each stage a trigger, a gate, a maximum duration and an on-failure action. Authenticate to the cloud with short-lived OIDC credentials.

Check: write the critical path, add the stage durations, and compare the total with the lead-time target.

## 6. Handle secrets

List every secret: database credentials, third-party API keys, signing keys, webhook secrets and the CI cloud access, if any remains. For each, name the store, consumer, rotation and access rule. Deliver secrets at runtime from the secrets manager, not as baked-in environment files. Scan commits for secrets, and have a revocation runbook.

Check: no secret lives in the repository or in plain text in IaC state.

## 7. Choose the rollout and the rollback

Choose a strategy per service:
- **canary** for stateless services with good metrics;
- **blue-green** where an instant switch matters and capacity allows;
- **rolling** for low-risk internal services;
- **feature flags** to separate deployment from release.

Define rollback triggers with numeric thresholds and windows. Use expand-and-contract for schema changes, so that the old version still works after a migration.

Check: canary percentages increase to 100%; each trigger has a number, a window and an action.

## 8. DORA targets

Use the five current DORA metrics:
1. Deployment frequency.
2. Change lead time.
3. Change fail rate.
4. Failed deployment recovery time.
5. Deployment rework rate.

Copy baselines from the brief, or write "Not measured". Set targets that the pipeline design can actually achieve, and name where each measurement comes from.

Check: the lead-time target is consistent with the critical path.

## 9. Controls and cost

Map controls to stages and standards:
- SLSA build levels;
- OWASP Top 10 CI/CD Security Risks;
- NIST SP 800-218 and SP 800-204D;
- the brief's compliance regime.

Estimate monthly cost with quantities and labelled prices, and give the pricing month. Add the rows and compare the total with the budget.

Check: the Total equals the sum of the rows.

## 10. Decisions and self-review

Record 3 to 5 decisions with a rejected alternative each, tied to a target. Then run through the rubric:
- IDs have no gaps, and every mentioned ID exists;
- the summary matches the body and is at most 150 words;
- the arithmetic is correct.

Finish with assumptions and open questions, so they catch everything the earlier stages guessed.
