#!/usr/bin/env node
/**
 * Builds masters/cybersecurity/master.config.json from the ingested data pack (deterministic; no model).
 *   node tools/master-data/masters/cybersecurity/build-config.mjs
 *
 * Briefs: the 4 dev briefs that have NO gold exemplar become the practice set; 6 of the 9 hidden holdout briefs become the
 * test (3) and test2 (3) sets. Holdout material is read from knowledge-library/_opus/_holdout (never part of any pack).
 * Brief inputs (an embedded spec or permission list) are appended to the brief text, as the master contract requires.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.resolve(HERE, '..', '..', '..', '..', 'knowledge-library', '_opus');
const jl = (f) => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const dev = jl(path.join(LIB, 'cybersecurity', 'briefs', 'dev.jsonl'));
const hold = jl(path.join(LIB, '_holdout', 'cybersecurity', 'briefs', 'holdout.jsonl'));

const exemplarBriefs = new Set(fs.readdirSync(path.join(LIB, 'cybersecurity', 'exemplars')).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
const practice = dev.filter((b) => !exemplarBriefs.has(b.id));
if (practice.length < 3) throw new Error('need at least 3 practice briefs without an exemplar');

const text = (b) => b.text.trim() + (b.inputs ? `\n\nInputs:\n${b.inputs.trim()}` : '');
const brief = (b, set) => ({ id: b.id, set, title: b.title, text: text(b), focus: b.focus });
const briefs = [
  ...hold.slice(0, 3).map((b) => brief(b, 'test')),
  ...hold.slice(3, 6).map((b) => brief(b, 'test2')),
  ...practice.map((b) => brief(b, 'practice')),
];

// Hidden, never copied into the bundle. name: the project name; terms: key topic groups (stem match); deps: third parties named in the brief.
const GATES = {
  'cs-dev-06': { name: ['LeaveLedger'], terms: [['leave'], ['manager', 'approv'], ['hr'], ['sick', 'doctor', 'medical'], ['payroll'], ['shared drive', 'network drive', 'drive'], ['openid', 'oidc', 'sso', 'identity provider'], ['django', 'postgres'], ['vpn']], deps: ['smtp', 'identity provider', 'oidc', 'openid', 'shared drive', 'network drive', 'django'] },
  'cs-dev-08': { name: ['Hearthlink'], terms: [['firmware'], ['lock', 'unlock'], ['zigbee'], ['oauth', 'voice assistant'], ['relay'], ['signing', 'signed'], ['hub'], ['cyber resilience', '=cra'], ['pairing', 'token']], deps: ['voice assistant', 'cdn', 'zigbee', 'build server', 'oauth', 'third-party', 'third party'] },
  'cs-dev-10': { name: ['Loomstead'], terms: [['checkout'], ['paystream', 'payment processor'], ['token'], ['webhook'], ['pci'], ['promo', 'discount'], ['seller'], ['secret key', 'api key'], ['iframe', 'hosted']], deps: ['paystream', 'payment processor', 'webhook'] },
  'cs-dev-12': { name: ['Quarry'], terms: [['warehouse'], ['elt', 'connector'], ['dbt'], ['notebook', 'analyst'], ['pseudonym'], ['agency', 'bucket'], ['gdpr', 'personal data', 'pii'], ['allerg', 'dietary'], ['dashboard']], deps: ['connector', 'agency', 'dbt', 'bucket', 'managed'] },
  'cs-test-01': { name: ['Shelfwise'], terms: [['kiosk'], ['pin'], ['library card', 'card number', 'patron'], ['borrowing', 'history', 'loan'], ['catalogue'], ['librarian', 'staff'], ['branch'], ['contractor'], ['recommend']], deps: ['contractor', 'vendor', 'supplier', 'browser'] },
  'cs-test-02': { name: ['Haulmark'], terms: [['telematics'], ['mqtt', 'broker'], ['immobilis'], ['driver'], ['dispatch'], ['gps', 'location', 'position'], ['apn', 'cellular'], ['usb'], ['tracking link', 'customer']], deps: ['vendor', 'tx-40', 'device supplier', 'supplier', 'portal'] },
  'cs-test-03': { name: ['Pointloop'], terms: [['point', 'loyalty'], ['partner'], ['ledger'], ['convert', 'conversion', 'exchange'], ['double', 'race', 'concurren'], ['api key'], ['settle'], ['fraud'], ['timeout', 'time out']], deps: ['partner'] },
  'cs-test-04': { name: ['Examfold'], terms: [['exam'], ['extension'], ['webcam', 'recording'], ['invigilat'], ['paper', 'leak'], ['student'], ['privacy'], ['flagged', 'proctor'], ['storage', 'bucket']], deps: ['extension', 'cloud storage', 'storage'] },
  'cs-test-05': { name: ['Patchpilot'], terms: [['agent'], ['injection', 'instruction'], ['git', 'repositor', 'pull request'], ['token'], ['shell'], ['=ci', 'secret'], ['ticket'], ['merge', 'approval'], ['egress', 'network']], deps: ['package proxy', 'package', 'dependenc', 'ci'] },
  'cs-test-06': { name: ['Tablenote'], terms: [['qr'], ['table', 'session'], ['kitchen'], ['payment', 'pay'], ['menu', 'price'], ['restaurant'], ['diner'], ['tip'], ['dashboard', 'owner']], deps: ['payment provider', 'payment', 'qr'] },
};
for (const b of briefs) if (!GATES[b.id]) throw new Error(`no gate terms for ${b.id}`);

const INSTRUCTION = `Write ONE complete, self-contained threat model and security requirements document as a single Markdown file for the system described in the brief. It is a design-time document for a development team and a reviewer: no code, no exploit steps, no images and no HTML. Use only facts from the brief; every other fact you rely on goes into Assumptions.

Line 1 is "# <System name>: Threat Model and Security Requirements". Line 2 is "Brief: <the brief id>". Then use exactly these "##" headings, in this order, and no other "##" headings ("###" is allowed inside a section): Executive summary; Scope and security objectives; System description; Trust boundaries; Data-flow diagram; Rating method; STRIDE analysis; Security requirements; Residual risk; Verification and maintenance; Assumptions; Open questions; and, because you will cite standards, References.

Number everything with these prefixes (two digits): A-nn assets, E-nn external entities, C-nn components you build or run, D-nn data stores, DF-nn data flows, TB-nn trust boundaries, T-nn threats, SR-nn security requirements. Use Markdown tables with these columns:
- Assets: ID | Asset | Classification | Why it matters. Entities: ID | Entity | Description | Trust level. Components: ID | Component | Technology | Trust zone | Notes. Data stores: ID | Store | Technology | Data held (asset IDs) | Encryption at rest.
- Trust boundaries: ID | Boundary | Separates | What crosses it (DF IDs).
- Data flows: ID | From | To | Data (asset IDs) | Protocol | Authentication | Crosses.
- Threats: ID | Element | STRIDE | Threat | L | I | Score | Band | Mitigations. Requirements: ID | Requirement | Mitigates | Reference | Verification | Priority (P1, P2 or P3).
- Residual risk: Threat | Inherent score (band) | Residual L | Residual I | Residual score (band) | Rationale, plus an acceptance table: Threat | Owner (role) | Reason | Review date.

Section content. Executive summary: at most 150 words; what was modelled, the number of threats in total and per band, the three highest-scoring threats by ID, and the single most important decision. Scope: in-scope, at least 2 out-of-scope items with a reason, at least 5 classified assets, at least 3 security objectives tied to asset IDs, and any regulatory driver. Trust boundaries: at least 3. Data-flow diagram: a Mermaid flowchart in which every trust boundary is a subgraph labelled with its TB ID and every edge is labelled with its DF ID, then the flow table (at least 8 flows). Rating method: likelihood and impact scales of 5 levels each, defined for this system; Score = Likelihood x Impact; bands Low 1-4, Medium 5-9, High 10-16, Critical 20-25. STRIDE analysis: at least 12 threats, each with exactly one STRIDE category and an affected asset ID, all six categories used; then a STRIDE-per-element matrix (rows for every component, data store and boundary-crossing flow; columns S, T, R, I, D, E; each cell holds threat IDs, "—" where the category does not apply to the element type, or NF with a reason in a note). Security requirements: at least 10, each using "shall" with a concrete mechanism or number, mitigating specific threats (links must agree in both directions), citing a real standard (OWASP ASVS 5.0 chapter, OWASP Top 10:2025, OWASP API Security Top 10 2023, OWASP Top 10 for LLM Applications 2025, an OWASP Cheat Sheet or a NIST SP 800-53 Rev. 5 control), with a verification method and a priority; every High or Critical threat needs a P1 requirement. Residual risk: every High or Critical threat re-rated, and an acceptance entry for anything accepted or still above Medium. Verification and maintenance: how each verification method runs, at least 3 triggers for re-modelling, and a statement that this is a design-time analysis that does not replace security testing. Assumptions and Open questions: at least 3 of each; name any conflict or gap in the brief and the interpretation you chose; address each open question to a role and say which threat or requirement the answer may change. Cite only real standards at their real titles and versions; never invent a requirement number, clause or URL.`;

const config = {
  id: 'cybersecurity',
  name: 'Cybersecurity Master',
  platformDomain: 'cybersecurity',
  packFolder: 'cybersecurity',
  output: {
    ext: 'md',
    description: 'a threat model and security requirements document in Markdown for the described system',
    instruction: INSTRUCTION,
  },
  checks: {
    module: './checks.mjs',
    taught: [], heldOut: [],
  },
  retrievalBaseQuery: 'threat model STRIDE data-flow diagram trust boundary security requirements likelihood impact residual risk OWASP ASVS NIST',
  briefs,
  gates: {
    _doc: 'Fairness gates (apps/scorer/src/gates.mjs). Hidden: never copied into the bundle, a prompt or an API response. "deps" is read only by the checker.',
    nameRequired: true, spread: true, minFraction: 0.6,
    briefs: GATES,
  },
};

// taught / held-out ids come from the checker itself so the two can never drift apart
const { CHECK_IDS } = await import('./checks.mjs');
config.checks.taught = CHECK_IDS.filter((c) => c.group === 'taught').map((c) => c.id);
config.checks.heldOut = CHECK_IDS.filter((c) => c.group === 'held-out').map((c) => c.id);

fs.writeFileSync(path.join(HERE, 'master.config.json'), JSON.stringify(config, null, 2) + '\n');
console.log(`briefs: ${briefs.map((b) => `${b.id}:${b.set}`).join(' ')}`);
console.log(`checks: ${config.checks.taught.length} taught + ${config.checks.heldOut.length} held-out (${Math.round((100 * config.checks.heldOut.length) / (config.checks.taught.length + config.checks.heldOut.length))}% held-out)`);
console.log(`instruction: ${INSTRUCTION.split(/\s+/).length} words`);
