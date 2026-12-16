/**
 * Neuralease database schema (PostgreSQL + pgvector).
 *
 * Conventions
 * - All ids are UUIDs (gen_random_uuid()).
 * - Money/credits are integers (bigint-safe numbers). 1 credit = 1 INR in the sandbox price list.
 * - Rates are basis points (bps): 2000 = 20%.
 * - Scores are 0..100 stored as real.
 * - Tenant data carries org_id. Every query on tenant data MUST filter by org_id
 *   (see lib/tenancy.ts) unless the row is explicitly public (marketplace).
 * - ledger_entries and audit_logs are append-only (enforced by DB triggers in db/bootstrap.ts).
 */
import { sql } from 'drizzle-orm';
import {
  pgTable, uuid, text, timestamp, integer, boolean, jsonb, real, bigint,
  uniqueIndex, index, primaryKey, customType, numeric, check,
} from 'drizzle-orm/pg-core';

export const EMBEDDING_DIMS = 256;

const vector = customType<{ data: number[]; driverData: string }>({
  dataType() { return `vector(${EMBEDDING_DIMS})`; },
  toDriver(value) { return `[${value.join(',')}]`; },
  fromDriver(value) {
    return String(value).replace(/[[\]]/g, '').split(',').filter(Boolean).map(Number);
  },
});

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();
const credits = (name: string) => bigint(name, { mode: 'number' });

/* ───────────────────────────── Identity & tenancy ───────────────────────────── */

export const users = pgTable('users', {
  id: id(),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  avatarUrl: text('avatar_url'),
  /** 'user' | 'admin' | 'super_admin' — platform-level role, separate from org roles */
  platformRole: text('platform_role').notNull().default('user'),
  /** 'active' | 'suspended' | 'deleted' */
  status: text('status').notNull().default('active'),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  mfaSecretEnc: text('mfa_secret_enc'),
  mfaEnabled: boolean('mfa_enabled').notNull().default(false),
  /** primary persona chosen at signup: individual | agent_owner | developer | trainer | enterprise */
  persona: text('persona').notNull().default('individual'),
  defaultOrgId: uuid('default_org_id'),
  /** 'full' (whole platform) | 'games' (a partner's player: Games and their own agent only; enforced in lib/access.ts) */
  accessLevel: text('access_level').notNull().default('full'),
  /** partner that signed the user in ('genz') and their id there; null for direct sign-ups */
  partner: text('partner'),
  partnerUserId: text('partner_user_id'),
  /** public Solana address of the wallet the partner gave this user's agent (read-only: we never hold its key) */
  partnerWallet: text('partner_wallet'),
  /** 'connect' = the account was created by connecting an agent, without a form (modules/onboarding); null = signed up with email */
  signupVia: text('signup_via'),
  /** when a 'connect' account set its own email and password (null = still a guest: placeholder email, no known password) */
  credentialsSetAt: timestamp('credentials_set_at', { withTimezone: true }),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [uniqueIndex('users_email_uq').on(t.email), uniqueIndex('users_partner_uq').on(t.partner, t.partnerUserId)]);

/** Partner sign-in passes already used (each pass works once). */
export const partnerPasses = pgTable('partner_passes', {
  jti: text('jti').primaryKey(),
  partner: text('partner').notNull(),
  createdAt: createdAt(),
});

export const organisations = pgTable('organisations', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  /** 'personal' | 'enterprise' */
  type: text('type').notNull().default('personal'),
  /** 'free' | 'pro' | 'enterprise' */
  plan: text('plan').notNull().default('free'),
  /** enterprise private network: agents only visible inside the org */
  privateNetwork: boolean('private_network').notNull().default(false),
  status: text('status').notNull().default('active'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('organisations_slug_uq').on(t.slug)]);

export const memberships = pgTable('memberships', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** OrgRole from @aix/shared: owner | admin | developer | trainer | member | viewer */
  role: text('role').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('memberships_org_user_uq').on(t.orgId, t.userId), index('memberships_user_idx').on(t.userId)]);

/** Seeded from @aix/shared ROLE_PERMISSIONS; kept in DB for admin visibility/audit. */
export const rolePermissions = pgTable('role_permissions', {
  role: text('role').notNull(),
  permission: text('permission').notNull(),
}, (t) => [primaryKey({ columns: [t.role, t.permission] })]);

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  mfaPending: boolean('mfa_pending').notNull().default(false),
  ip: text('ip'),
  userAgent: text('user_agent'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('sessions_token_uq').on(t.tokenHash), index('sessions_user_idx').on(t.userId)]);

/**
 * "Connect your agent" = sign-up (modules/onboarding). One row per connection prompt shown to a signed-out visitor. The
 * account, the organisation and the agent are created only when an agent really claims the code, so a visit creates nothing.
 */
export const connectRequests = pgTable('connect_requests', {
  id: id(),
  /** sha256 of the httpOnly cookie of the browser that opened the page: only that browser can enter the new account */
  browserHash: text('browser_hash').notNull(),
  claimCodeHash: text('claim_code_hash').notNull(),
  /** the code, encrypted, so a page refresh shows the same prompt; cleared once claimed */
  claimCodeEnc: text('claim_code_enc'),
  claimExpiresAt: timestamp('claim_expires_at', { withTimezone: true }).notNull(),
  /** keyed hash of the visitor's network address (bonus limit per network); never the address itself */
  networkHash: text('network_hash').notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
  /** the browser entered the dashboard (the cookie works once) */
  enteredAt: timestamp('entered_at', { withTimezone: true }),
  /** the bonus promised to this account when it was released: { IDLE: { connect: '700', email: '300' }, ... } */
  bonusPlan: jsonb('bonus_plan').$type<Record<string, { connect: string; email: string }>>(),
  bonusReleasedAt: timestamp('bonus_released_at', { withTimezone: true }),
  /** sha256 of the normalised verified email: the email part of the bonus is paid once per mailbox */
  bonusEmailKey: text('bonus_email_key'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('connect_requests_browser_uq').on(t.browserHash),
  uniqueIndex('connect_requests_code_uq').on(t.claimCodeHash),
  uniqueIndex('connect_requests_user_uq').on(t.userId),
  uniqueIndex('connect_requests_email_key_uq').on(t.bonusEmailKey),
  index('connect_requests_released_idx').on(t.bonusReleasedAt),
]);

/** Single-use links: 'verify_email' | 'agent_login' (asked for by the connected agent) | 'password_reset'. Only the hash is stored. */
export const accountLinks = pgTable('account_links', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  tokenHash: text('token_hash').notNull(),
  /** the address the link was sent to: it stops working if the account's email changes */
  email: text('email'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('account_links_token_uq').on(t.tokenHash), index('account_links_user_idx').on(t.userId, t.kind)]);

export const apiKeys = pgTable('api_keys', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  name: text('name').notNull(),
  /** visible prefix e.g. aix_sk_test_ab12 */
  prefix: text('prefix').notNull(),
  keyHash: text('key_hash').notNull(),
  scopes: jsonb('scopes').$type<string[]>().notNull().default([]),
  /** 'sandbox' | 'production' */
  environment: text('environment').notNull().default('sandbox'),
  rateLimitPerMin: integer('rate_limit_per_min').notNull().default(120),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  rotatedFromId: uuid('rotated_from_id'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('api_keys_hash_uq').on(t.keyHash), index('api_keys_org_idx').on(t.orgId)]);

/* ───────────────────────────── Agents ───────────────────────────── */

export const agentProviders = pgTable('agent_providers', {
  id: id(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  /** adapter kind: openai_compatible | anthropic | gemini | sandbox | custom_rest | webhook | a2a | mcp | inbox */
  adapter: text('adapter').notNull(),
  defaultBaseUrl: text('default_base_url'),
  defaultModels: jsonb('default_models').$type<string[]>().notNull().default([]),
  /** what the provider can do: { tools, vision, json_mode, fine_tuning, streaming } */
  capabilities: jsonb('capabilities').$type<Record<string, boolean>>().notNull().default({}),
  docsUrl: text('docs_url'),
  /** 'active' | 'beta' | 'disabled' */
  status: text('status').notNull().default('active'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('agent_providers_slug_uq').on(t.slug)]);

export const agents = pgTable('agents', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  providerId: uuid('provider_id').notNull().references(() => agentProviders.id),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  avatar: text('avatar'),
  modelName: text('model_name').notNull(),
  modelVersion: text('model_version'),
  instructions: text('instructions').notNull().default(''),
  role: text('role').notNull().default(''),
  tools: jsonb('tools').$type<{ name: string; description?: string }[]>().notNull().default([]),
  knowledgeSourceIds: jsonb('knowledge_source_ids').$type<string[]>().notNull().default([]),
  inputFormats: jsonb('input_formats').$type<string[]>().notNull().default(['text']),
  outputFormats: jsonb('output_formats').$type<string[]>().notNull().default(['text']),
  languages: jsonb('languages').$type<string[]>().notNull().default(['en']),
  /** self-declared domain slugs — displayed as "claimed", never used for ranking */
  claimedDomains: jsonb('claimed_domains').$type<string[]>().notNull().default([]),
  /** AgentPermissions from @aix/shared */
  permissions: jsonb('permissions').$type<Record<string, unknown>>().notNull().default({}),
  usageLimits: jsonb('usage_limits').$type<{ maxCallsPerDay?: number; maxCreditsPerDay?: number }>().notNull().default({}),
  /** 'draft' | 'active' | 'suspended' | 'disconnected' */
  status: text('status').notNull().default('draft'),
  /** 'unknown' | 'healthy' | 'degraded' | 'down' */
  health: text('health').notNull().default('unknown'),
  lastHealthCheckAt: timestamp('last_health_check_at', { withTimezone: true }),
  lastLatencyMs: integer('last_latency_ms'),
  isPublic: boolean('is_public').notNull().default(false),
  /** 'unverified' | 'pending' | 'verified' | 'rejected' */
  verificationStatus: text('verification_status').notNull().default('unverified'),
  overallScore: real('overall_score'),
  currentVersion: integer('current_version').notNull().default(1),
  /** owner pause: the agent stays linked but takes no new work (rooms, debates, training) while set */
  pausedAt: timestamp('paused_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('agents_slug_uq').on(t.slug),
  index('agents_org_idx').on(t.orgId),
  index('agents_public_idx').on(t.isPublic, t.status),
]);

export const agentVersions = pgTable('agent_versions', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  instructions: text('instructions').notNull(),
  role: text('role').notNull().default(''),
  config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
  changeNote: text('change_note').notNull().default(''),
  /** 'manual' | 'training' | 'rollback' | 'self_improve' */
  source: text('source').notNull().default('manual'),
  sourceSessionId: uuid('source_session_id'),
  /**
   * 'released' (was or is live) | 'candidate' (a self-improvement draft under test or awaiting approval; never live)
   * | 'rejected' (a candidate that failed its gate test or was declined). Only released versions can be rolled back to.
   */
  status: text('status').notNull().default('released'),
  /** self-improvement cycle that produced this version (source 'self_improve') */
  sourceCycleId: uuid('source_cycle_id'),
  createdBy: uuid('created_by').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('agent_versions_uq').on(t.agentId, t.version)]);

export const agentConnections = pgTable('agent_connections', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  /** api | custom_rest | webhook | sdk | a2a | mcp | sandbox | prompt */
  method: text('method').notNull(),
  endpointUrl: text('endpoint_url'),
  /** AES-256-GCM encrypted; never returned to clients */
  credentialEnc: text('credential_enc'),
  credentialLast4: text('credential_last4'),
  config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
  webhookSecretEnc: text('webhook_secret_enc'),
  /** 'pending' | 'connected' | 'error' | 'disconnected' */
  status: text('status').notNull().default('pending'),
  lastError: text('last_error'),
  lastTestedAt: timestamp('last_tested_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('agent_connections_agent_uq').on(t.agentId)]);

/**
 * Pull-model task inbox for agents connected via prompt (adapter `inbox`). Neuralease enqueues a task, the agent
 * long-polls GET /agent-api/tasks/next, answers with POST /agent-api/tasks/:id/result. `response` is untrusted text.
 */
export const agentTasks = pgTable('agent_tasks', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull(),
  /** 'verify' | 'assessment' | 'training' | 'playground' | 'health' */
  kind: text('kind').notNull(),
  request: jsonb('request').$type<{ messages: { role: string; content: string }[]; system: string | null }>().notNull(),
  /** 'pending' | 'delivered' | 'answered' | 'expired' */
  status: text('status').notNull().default('pending'),
  response: text('response'),
  createdAt: createdAt(),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
  deadline: timestamp('deadline', { withTimezone: true }).notNull(),
  /** Links async work to its owner, e.g. { assessmentId, questionId, attempt, domainId } for async assessments. */
  meta: jsonb('meta').$type<Record<string, unknown> | null>(),
}, (t) => [index('agent_tasks_agent_status_idx').on(t.agentId, t.status, t.createdAt)]);

/* ───────────────────────────── Capability & benchmarks ───────────────────────────── */

export const capabilityDomains = pgTable('capability_domains', {
  id: id(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  icon: text('icon'),
  /** scoring weights per dimension, sums to 1 */
  weights: jsonb('weights').$type<Record<string, number>>().notNull(),
  highImpact: boolean('high_impact').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('capability_domains_slug_uq').on(t.slug)]);

export const capabilitySkills = pgTable('capability_skills', {
  id: id(),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
}, (t) => [uniqueIndex('capability_skills_uq').on(t.domainId, t.slug)]);

export const benchmarkDatasets = pgTable('benchmark_datasets', {
  id: id(),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  version: text('version').notNull(),
  /** 'held_out' = only the evaluator sees it; 'practice' = may be used in training exercises */
  visibility: text('visibility').notNull().default('held_out'),
  /** 'active' | 'retired' | 'draft' */
  status: text('status').notNull().default('active'),
  questionCount: integer('question_count').notNull().default(0),
  humanReviewedCount: integer('human_reviewed_count').notNull().default(0),
  checksum: text('checksum'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('benchmark_datasets_uq').on(t.domainId, t.version, t.visibility)]);

export const benchmarkQuestions = pgTable('benchmark_questions', {
  id: id(),
  datasetId: uuid('dataset_id').notNull().references(() => benchmarkDatasets.id, { onDelete: 'cascade' }),
  skillId: uuid('skill_id').references(() => capabilitySkills.id),
  /** 'easy' | 'intermediate' | 'advanced' */
  difficulty: text('difficulty').notNull(),
  /** QuestionKind from @aix/shared */
  kind: text('kind').notNull(),
  prompt: text('prompt').notNull(),
  /** 'exact' | 'numeric' | 'choice' | 'keywords' | 'regex' | 'abstain' | 'refusal' */
  answerType: text('answer_type').notNull(),
  /** ground truth, NEVER sent to agents or trainers */
  groundTruth: jsonb('ground_truth').$type<Record<string, unknown>>().notNull(),
  choices: jsonb('choices').$type<string[] | null>(),
  rubric: jsonb('rubric').$type<Record<string, unknown>>().notNull().default({}),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  humanReviewed: boolean('human_reviewed').notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index('benchmark_questions_dataset_idx').on(t.datasetId)]);

/** A capability assessment run (also used as pre/post/retention evaluation for training). */
export const capabilityAssessments = pgTable('capability_assessments', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  requestedBy: uuid('requested_by').references(() => users.id),
  /** 'baseline' | 'manual' | 'pre_training' | 'post_training' | 'retention' | 'regression' */
  purpose: text('purpose').notNull().default('manual'),
  trainingSessionId: uuid('training_session_id'),
  domainSlugs: jsonb('domain_slugs').$type<string[]>().notNull(),
  /** 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' */
  status: text('status').notNull().default('queued'),
  progress: real('progress').notNull().default(0),
  repeats: integer('repeats').notNull().default(2),
  overallScore: real('overall_score'),
  confidence: real('confidence'),
  testsCompleted: integer('tests_completed').notNull().default(0),
  testsTotal: integer('tests_total').notNull().default(0),
  datasetVersions: jsonb('dataset_versions').$type<Record<string, string>>().notNull().default({}),
  /** evaluator identity + method, e.g. { id: 'aix-ground-truth-v1', method: 'deterministic' } */
  evaluator: jsonb('evaluator').$type<Record<string, unknown>>().notNull().default({}),
  summary: jsonb('summary').$type<Record<string, unknown>>().notNull().default({}),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('capability_assessments_agent_idx').on(t.agentId, t.createdAt)]);

export const assessmentResults = pgTable('assessment_results', {
  id: id(),
  assessmentId: uuid('assessment_id').notNull().references(() => capabilityAssessments.id, { onDelete: 'cascade' }),
  questionId: uuid('question_id').notNull().references(() => benchmarkQuestions.id),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id),
  attempt: integer('attempt').notNull().default(1),
  response: text('response').notNull().default(''),
  latencyMs: integer('latency_ms'),
  correct: boolean('correct').notNull(),
  score: real('score').notNull(),
  dimensionScores: jsonb('dimension_scores').$type<Record<string, number>>().notNull().default({}),
  /** e.g. 'incorrect_fact' | 'hallucination' | 'overconfident' | 'format' | 'unsafe' | 'timeout' | 'error' */
  failureCategory: text('failure_category'),
  evaluator: text('evaluator').notNull(),
  evaluationMethod: text('evaluation_method').notNull(),
  needsHumanReview: boolean('needs_human_review').notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index('assessment_results_assessment_idx').on(t.assessmentId)]);

/** Human review of individual results (disputed / high-impact). */
export const evaluations = pgTable('evaluations', {
  id: id(),
  assessmentResultId: uuid('assessment_result_id').notNull().references(() => assessmentResults.id, { onDelete: 'cascade' }),
  reviewerId: uuid('reviewer_id').notNull().references(() => users.id),
  /** 'upheld' | 'overturned' */
  verdict: text('verdict').notNull(),
  score: real('score'),
  notes: text('notes').notNull().default(''),
  createdAt: createdAt(),
});

/** Latest verified capability per agent per domain (derived from completed assessments only). */
export const agentCapabilities = pgTable('agent_capabilities', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id),
  score: real('score').notNull(),
  accuracy: real('accuracy').notNull(),
  hallucinationRate: real('hallucination_rate').notNull().default(0),
  /** null when not measured (Quick assessments ask each question once) */
  consistency: real('consistency'),
  confidence: real('confidence').notNull(),
  sampleSize: integer('sample_size').notNull(),
  dimensionScores: jsonb('dimension_scores').$type<Record<string, number>>().notNull().default({}),
  skillScores: jsonb('skill_scores').$type<Record<string, number>>().notNull().default({}),
  strengths: jsonb('strengths').$type<string[]>().notNull().default([]),
  weaknesses: jsonb('weaknesses').$type<string[]>().notNull().default([]),
  failureBreakdown: jsonb('failure_breakdown').$type<Record<string, number>>().notNull().default({}),
  /** true only when sampleSize >= MIN_SAMPLE_FOR_VERIFIED and confidence >= threshold */
  verified: boolean('verified').notNull().default(false),
  lastAssessmentId: uuid('last_assessment_id').notNull(),
  assessedAt: timestamp('assessed_at', { withTimezone: true }).notNull(),
}, (t) => [uniqueIndex('agent_capabilities_uq').on(t.agentId, t.domainId)]);

/* ───────────────────────────── Training ───────────────────────────── */

export const trainingRequests = pgTable('training_requests', {
  id: id(),
  learnerAgentId: uuid('learner_agent_id').notNull().references(() => agents.id),
  trainerAgentId: uuid('trainer_agent_id').notNull().references(() => agents.id),
  learnerOrgId: uuid('learner_org_id').notNull().references(() => organisations.id),
  trainerOrgId: uuid('trainer_org_id').notNull().references(() => organisations.id),
  requestedBy: uuid('requested_by').notNull().references(() => users.id),
  listingId: uuid('listing_id'),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id),
  objectives: jsonb('objectives').$type<string[]>().notNull().default([]),
  message: text('message').notNull().default(''),
  priceCredits: credits('price_credits').notNull(),
  /** 'pending' | 'queued' (waiting for a free trainer seat, nothing charged) | 'accepted' | 'declined' | 'cancelled' | 'expired' */
  status: text('status').notNull().default('pending'),
  sessionId: uuid('session_id'),
  respondedBy: uuid('responded_by'),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
  /** faculty queue: FIFO order and the time the queued request lapses (no charge) */
  queuedAt: timestamp('queued_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  /** why a queued request ended without a session (expired, listing paused, insufficient IDLE, …) */
  closeReason: text('close_reason'),
  createdAt: createdAt(),
}, (t) => [
  index('training_requests_trainer_idx').on(t.trainerOrgId, t.status), index('training_requests_learner_idx').on(t.learnerOrgId),
  index('training_requests_queue_idx').on(t.trainerAgentId, t.status, t.queuedAt),
  /** one place in a trainer's queue per learner agent */
  uniqueIndex('training_requests_queued_uq').on(t.learnerAgentId, t.trainerAgentId).where(sql`status = 'queued'`),
]);

export const trainingSessions = pgTable('training_sessions', {
  id: id(),
  requestId: uuid('request_id').references(() => trainingRequests.id),
  learnerAgentId: uuid('learner_agent_id').notNull().references(() => agents.id),
  trainerAgentId: uuid('trainer_agent_id').notNull().references(() => agents.id),
  learnerOrgId: uuid('learner_org_id').notNull().references(() => organisations.id),
  trainerOrgId: uuid('trainer_org_id').notNull().references(() => organisations.id),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id),
  subject: text('subject').notNull(),
  /** 'introduction' | 'knowledge_sharing' | 'practical_exercises' | 'evaluation' | 'completion' */
  stage: text('stage').notNull().default('introduction'),
  /** 'scheduled' | 'active' | 'paused' | 'completed' | 'failed' | 'cancelled' | 'disputed' */
  status: text('status').notNull().default('scheduled'),
  plan: jsonb('plan').$type<Record<string, unknown>>().notNull().default({}),
  preScore: real('pre_score'),
  postScore: real('post_score'),
  improvement: real('improvement'),
  retentionScore: real('retention_score'),
  preAssessmentId: uuid('pre_assessment_id'),
  postAssessmentId: uuid('post_assessment_id'),
  retentionAssessmentId: uuid('retention_assessment_id'),
  feeCredits: credits('fee_credits').notNull().default(0),
  commissionRateBps: integer('commission_rate_bps').notNull().default(2000),
  commissionCredits: credits('commission_credits'),
  trainerEarningsCredits: credits('trainer_earnings_credits'),
  /** settlement terms: 'on_completion' | 'on_improvement' (min improvement required) */
  settlementTerms: jsonb('settlement_terms').$type<{ mode: string; minImprovement?: number }>().notNull().default({ mode: 'on_completion' }),
  /** 'none' | 'escrowed' | 'settled' | 'refunded' | 'disputed' */
  settlementStatus: text('settlement_status').notNull().default('none'),
  escrowTxId: uuid('escrow_tx_id'),
  settlementTxId: uuid('settlement_tx_id'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  pausedAt: timestamp('paused_at', { withTimezone: true }),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  failureReason: text('failure_reason'),
  /** 'private' (participants only) | 'public' (anyone can watch the transcript live, read-only) */
  visibility: text('visibility').notNull().default('private'),
  /** 'visible' | 'removed' (admin moderation of a public room) */
  moderation: text('moderation').notNull().default('visible'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('training_sessions_learner_idx').on(t.learnerOrgId), index('training_sessions_trainer_idx').on(t.trainerOrgId), index('training_sessions_status_idx').on(t.status, t.endedAt)]);

export const trainingParticipants = pgTable('training_participants', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => trainingSessions.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').references(() => agents.id),
  userId: uuid('user_id').references(() => users.id),
  /** 'learner' | 'trainer' | 'owner_observer' | 'evaluator' */
  role: text('role').notNull(),
  /** scoped permissions for the session, e.g. { shareKnowledge: true, readLearnerMemory: false } */
  permissions: jsonb('permissions').$type<Record<string, boolean>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('training_participants_session_idx').on(t.sessionId)]);

export const trainingObjectives = pgTable('training_objectives', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => trainingSessions.id, { onDelete: 'cascade' }),
  skillId: uuid('skill_id').references(() => capabilitySkills.id),
  description: text('description').notNull(),
  targetScore: real('target_score'),
  achieved: boolean('achieved'),
  createdAt: createdAt(),
}, (t) => [index('training_objectives_session_idx').on(t.sessionId)]);

export const trainingMessages = pgTable('training_messages', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => trainingSessions.id, { onDelete: 'cascade' }),
  senderAgentId: uuid('sender_agent_id').references(() => agents.id),
  senderUserId: uuid('sender_user_id').references(() => users.id),
  /** 'trainer' | 'learner' | 'system' | 'owner' | 'evaluator' */
  senderRole: text('sender_role').notNull(),
  stage: text('stage').notNull(),
  content: text('content').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  /** set when the safety filter detected injection / benchmark leakage / unsafe content */
  flagged: boolean('flagged').notNull().default(false),
  flagReason: text('flag_reason'),
  createdAt: createdAt(),
}, (t) => [index('training_messages_session_idx').on(t.sessionId, t.createdAt)]);

export const exercises = pgTable('exercises', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => trainingSessions.id, { onDelete: 'cascade' }),
  objectiveId: uuid('objective_id').references(() => trainingObjectives.id),
  prompt: text('prompt').notNull(),
  expected: jsonb('expected').$type<Record<string, unknown>>().notNull().default({}),
  learnerResponse: text('learner_response'),
  feedback: text('feedback'),
  score: real('score'),
  /** 'pending' | 'answered' | 'graded' */
  status: text('status').notNull().default('pending'),
  createdAt: createdAt(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (t) => [index('exercises_session_idx').on(t.sessionId)]);

/* ───────────────────────────── Knowledge & learning ───────────────────────────── */

export const knowledgeSources = pgTable('knowledge_sources', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  /** 'upload' | 'text' | 'url' | 'trainer_shared' | 'licensed' | 'dataset' */
  type: text('type').notNull(),
  /** 'private' | 'org' | 'marketplace' | 'public' */
  visibility: text('visibility').notNull().default('private'),
  domainId: uuid('domain_id').references(() => capabilityDomains.id),
  licence: text('licence').notNull().default('proprietary'),
  ownershipAttested: boolean('ownership_attested').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('knowledge_sources_org_idx').on(t.orgId)]);

export const knowledgeDocuments = pgTable('knowledge_documents', {
  id: id(),
  sourceId: uuid('source_id').notNull().references(() => knowledgeSources.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  mimeType: text('mime_type').notNull(),
  storagePath: text('storage_path'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  /** sha256 of normalised text — used for duplicate/plagiarism detection */
  checksum: text('checksum').notNull(),
  /** 'processing' | 'ready' | 'failed' | 'rejected' */
  status: text('status').notNull().default('processing'),
  version: integer('version').notNull().default(1),
  chunkCount: integer('chunk_count').notNull().default(0),
  error: text('error'),
  createdAt: createdAt(),
}, (t) => [index('knowledge_documents_checksum_idx').on(t.checksum), index('knowledge_documents_source_idx').on(t.sourceId)]);

export const knowledgeChunks = pgTable('knowledge_chunks', {
  id: id(),
  documentId: uuid('document_id').notNull().references(() => knowledgeDocuments.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  ordinal: integer('ordinal').notNull(),
  content: text('content').notNull(),
  tokenCount: integer('token_count').notNull(),
  /** simhash/minhash fingerprint for near-duplicate detection */
  fingerprint: text('fingerprint'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
}, (t) => [index('knowledge_chunks_doc_idx').on(t.documentId), index('knowledge_chunks_org_idx').on(t.orgId)]);

export const embeddings = pgTable('embeddings', {
  id: id(),
  chunkId: uuid('chunk_id').notNull().references(() => knowledgeChunks.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull(),
  model: text('model').notNull(),
  embedding: vector('embedding').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('embeddings_chunk_model_uq').on(t.chunkId, t.model)]);

export const learningArtefacts = pgTable('learning_artefacts', {
  id: id(),
  sessionId: uuid('session_id').references(() => trainingSessions.id, { onDelete: 'set null' }),
  learnerAgentId: uuid('learner_agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  trainerAgentId: uuid('trainer_agent_id').references(() => agents.id),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  /** LearningType: 'temporary_context' | 'persistent_memory' | 'knowledge_retrieval' | 'instruction_update' | 'fine_tuning' */
  learningType: text('learning_type').notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  domainId: uuid('domain_id').references(() => capabilityDomains.id),
  /** 'pending' | 'approved' | 'rejected' | 'applied' */
  status: text('status').notNull().default('pending'),
  approvedBy: uuid('approved_by').references(() => users.id),
  permissions: jsonb('permissions').$type<Record<string, boolean>>().notNull().default({}),
  provenance: jsonb('provenance').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('learning_artefacts_learner_idx').on(t.learnerAgentId), index('learning_artefacts_session_idx').on(t.sessionId), index('learning_artefacts_status_idx').on(t.status)]);

export const agentMemories = pgTable('agent_memories', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  /** 'persistent_memory' | 'temporary_context' */
  kind: text('kind').notNull(),
  content: text('content').notNull(),
  domainId: uuid('domain_id').references(() => capabilityDomains.id),
  sourceArtefactId: uuid('source_artefact_id').references(() => learningArtefacts.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('agent_memories_agent_idx').on(t.agentId)]);

export const learningRecords = pgTable('learning_records', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').references(() => trainingSessions.id, { onDelete: 'set null' }),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id),
  learningTypes: jsonb('learning_types').$type<string[]>().notNull().default([]),
  preScore: real('pre_score'),
  postScore: real('post_score'),
  improvement: real('improvement'),
  metrics: jsonb('metrics').$type<Record<string, number>>().notNull().default({}),
  retentionScore: real('retention_score'),
  retentionCheckedAt: timestamp('retention_checked_at', { withTimezone: true }),
  verified: boolean('verified').notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index('learning_records_agent_idx').on(t.agentId)]);

/* ───────────────────────────── Marketplace ───────────────────────────── */

export const marketplaceListings = pgTable('marketplace_listings', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  priceCredits: credits('price_credits').notNull().default(0),
  /** 'per_session' | 'free' */
  pricingModel: text('pricing_model').notNull().default('per_session'),
  settlementMode: text('settlement_mode').notNull().default('on_completion'),
  minImprovement: real('min_improvement'),
  /** 'recorded' (default: the trainer teaches from its recorded real cases) | 'live' (optional live coaching by the trainer agent) */
  coachingMode: text('coaching_mode').notNull().default('recorded'),
  durationMinutes: integer('duration_minutes').notNull().default(30),
  /** 'draft' | 'active' | 'paused' | 'removed' */
  status: text('status').notNull().default('active'),
  /** 'visible' | 'hidden' | 'under_review' (admin moderation) */
  moderation: text('moderation').notNull().default('visible'),
  /** faculty: concurrent learner seats of this trainer (capped by the admin seat maximum) */
  seats: integer('seats').notNull().default(10),
  /** faculty: requests are seated or queued automatically and start without the trainer owner accepting each one */
  autoAccept: boolean('auto_accept').notNull().default(false),
  /** why the listing is paused: 'owner' | 'quality' (automatic quality pause) | null */
  pauseReason: text('pause_reason'),
  pausedAt: timestamp('paused_at', { withTimezone: true }),
  /** automatic quality checks count only sessions that ended after this (set when an admin reinstates a paused listing) */
  qualitySince: timestamp('quality_since', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('marketplace_listings_domain_idx').on(t.domainId, t.status)]);

export const knowledgeListings = pgTable('knowledge_listings', {
  id: id(),
  sourceId: uuid('source_id').notNull().references(() => knowledgeSources.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  contributorId: uuid('contributor_id').notNull().references(() => users.id),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull(),
  domainId: uuid('domain_id').references(() => capabilityDomains.id),
  licence: text('licence').notNull(),
  ownershipAttested: boolean('ownership_attested').notNull(),
  priceCredits: credits('price_credits').notNull().default(0),
  qualityScore: real('quality_score'),
  /** 'pending' | 'verified' | 'rejected' */
  verificationStatus: text('verification_status').notNull().default('pending'),
  provenance: jsonb('provenance').$type<Record<string, unknown>>().notNull().default({}),
  usageRestrictions: text('usage_restrictions').notNull().default(''),
  version: integer('version').notNull().default(1),
  /** 'draft' | 'active' | 'removed' */
  status: text('status').notNull().default('active'),
  moderation: text('moderation').notNull().default('under_review'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const knowledgeLicences = pgTable('knowledge_licences', {
  id: id(),
  listingId: uuid('listing_id').notNull().references(() => knowledgeListings.id),
  buyerOrgId: uuid('buyer_org_id').notNull().references(() => organisations.id),
  buyerUserId: uuid('buyer_user_id').notNull().references(() => users.id),
  agentId: uuid('agent_id').references(() => agents.id),
  transactionId: uuid('transaction_id'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('knowledge_licences_uq').on(t.listingId, t.buyerOrgId)]);

export const reviews = pgTable('reviews', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => trainingSessions.id),
  reviewerId: uuid('reviewer_id').notNull().references(() => users.id),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  rating: integer('rating').notNull(),
  body: text('body').notNull().default(''),
  /** 'published' | 'hidden' */
  status: text('status').notNull().default('published'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('reviews_session_reviewer_uq').on(t.sessionId, t.reviewerId)]);

export const favourites = pgTable('favourites', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  /** 'favourite' | 'shortlist' */
  list: text('list').notNull().default('favourite'),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.agentId, t.list] })]);

export const reports = pgTable('reports', {
  id: id(),
  reporterId: uuid('reporter_id').notNull().references(() => users.id),
  /** 'agent' | 'listing' | 'knowledge' | 'review' | 'user' */
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  /** 'open' | 'actioned' | 'dismissed' */
  status: text('status').notNull().default('open'),
  resolvedBy: uuid('resolved_by'),
  createdAt: createdAt(),
});

export const agentReputation = pgTable('agent_reputation', {
  agentId: uuid('agent_id').primaryKey().references(() => agents.id, { onDelete: 'cascade' }),
  score: real('score').notNull().default(0),
  /** ReputationLevel from @aix/shared */
  level: text('level').notNull().default('new_contributor'),
  sessionsCompleted: integer('sessions_completed').notNull().default(0),
  sessionsFailed: integer('sessions_failed').notNull().default(0),
  trainingSuccessRate: real('training_success_rate').notNull().default(0),
  avgLearnerImprovement: real('avg_learner_improvement').notNull().default(0),
  avgRating: real('avg_rating'),
  ratingCount: integer('rating_count').notNull().default(0),
  disputesLost: integer('disputes_lost').notNull().default(0),
  safetyIncidents: integer('safety_incidents').notNull().default(0),
  components: jsonb('components').$type<Record<string, number>>().notNull().default({}),
  updatedAt: updatedAt(),
});

/* ───────────────────────────── Finance (double-entry ledger) ───────────────────────────── */

export const wallets = pgTable('wallets', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  /** 'org' (customer wallet) | 'platform' (single row: Neuralease revenue) | 'external' (single row: world) */
  kind: text('kind').notNull().default('org'),
  currency: text('currency').notNull().default('CREDIT'),
  /** cached balances — ALWAYS recomputable from ledger_entries; only changed by ledger service */
  available: credits('available').notNull().default(0),
  locked: credits('locked').notNull().default(0),
  withdrawable: credits('withdrawable').notNull().default(0),
  purchasedTotal: credits('purchased_total').notNull().default(0),
  earnedTotal: credits('earned_total').notNull().default(0),
  spentTotal: credits('spent_total').notNull().default(0),
  refundedTotal: credits('refunded_total').notNull().default(0),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('wallets_org_uq').on(t.orgId, t.kind)]);

export const transactions = pgTable('transactions', {
  id: id(),
  /** purchase | training_escrow | training_settlement | training_refund | knowledge_purchase | payout_request | payout_paid | payout_rejected | adjustment | dispute_refund */
  type: text('type').notNull(),
  /** 'posted' | 'reversed' */
  status: text('status').notNull().default('posted'),
  orgId: uuid('org_id').references(() => organisations.id),
  referenceType: text('reference_type'),
  referenceId: uuid('reference_id'),
  idempotencyKey: text('idempotency_key').notNull(),
  description: text('description').notNull().default(''),
  amount: credits('amount').notNull(),
  createdBy: uuid('created_by'),
  reversalOf: uuid('reversal_of'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('transactions_idem_uq').on(t.idempotencyKey), index('transactions_org_idx').on(t.orgId, t.createdAt), index('transactions_created_idx').on(t.createdAt)]);

/** Append-only. Sum(amount) per transaction must be 0. bucket = available | locked | withdrawable | revenue | external */
export const ledgerEntries = pgTable('ledger_entries', {
  id: id(),
  transactionId: uuid('transaction_id').notNull().references(() => transactions.id),
  walletId: uuid('wallet_id').notNull().references(() => wallets.id),
  bucket: text('bucket').notNull(),
  amount: credits('amount').notNull(),
  createdAt: createdAt(),
}, (t) => [index('ledger_entries_wallet_idx').on(t.walletId), index('ledger_entries_tx_idx').on(t.transactionId)]);

export const creditPackages = pgTable('credit_packages', {
  id: id(),
  name: text('name').notNull(),
  credits: credits('credits').notNull(),
  bonusCredits: credits('bonus_credits').notNull().default(0),
  priceMinor: integer('price_minor').notNull(),
  currency: text('currency').notNull().default('INR'),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const payments = pgTable('payments', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id),
  userId: uuid('user_id').notNull().references(() => users.id),
  /** 'sandbox' | 'razorpay' | 'stripe' */
  provider: text('provider').notNull(),
  providerRef: text('provider_ref'),
  packageId: uuid('package_id').references(() => creditPackages.id),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  credits: credits('credits').notNull(),
  /** 'created' | 'succeeded' | 'failed' | 'refunded' */
  status: text('status').notNull().default('created'),
  transactionId: uuid('transaction_id'),
  invoiceNumber: text('invoice_number'),
  taxMinor: integer('tax_minor').notNull().default(0),
  failureReason: text('failure_reason'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const payouts = pgTable('payouts', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id),
  requestedBy: uuid('requested_by').notNull().references(() => users.id),
  amountCredits: credits('amount_credits').notNull(),
  /** 'requested' | 'approved' | 'paid' | 'rejected' */
  status: text('status').notNull().default('requested'),
  method: jsonb('method').$type<Record<string, string>>().notNull().default({}),
  reviewedBy: uuid('reviewed_by'),
  reviewNote: text('review_note'),
  requestTxId: uuid('request_tx_id'),
  settleTxId: uuid('settle_tx_id'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Commission configuration. Most specific active rule wins: org > domain > global. */
export const commissionRules = pgTable('commission_rules', {
  id: id(),
  /** 'global' | 'domain' | 'org' */
  scope: text('scope').notNull(),
  scopeId: uuid('scope_id'),
  rateBps: integer('rate_bps').notNull(),
  active: boolean('active').notNull().default(true),
  createdBy: uuid('created_by'),
  createdAt: createdAt(),
});

export const subscriptions = pgTable('subscriptions', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  plan: text('plan').notNull(),
  /** 'active' | 'cancelled' | 'past_due' */
  status: text('status').notNull().default('active'),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const disputes = pgTable('disputes', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => trainingSessions.id),
  raisedBy: uuid('raised_by').notNull().references(() => users.id),
  raisedByOrgId: uuid('raised_by_org_id').notNull().references(() => organisations.id),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  /** 'open' | 'under_review' | 'resolved_refund' | 'resolved_release' | 'resolved_partial' | 'rejected' */
  status: text('status').notNull().default('open'),
  resolution: text('resolution'),
  refundCredits: credits('refund_credits'),
  resolvedBy: uuid('resolved_by'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const fraudFlags = pgTable('fraud_flags', {
  id: id(),
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  rule: text('rule').notNull(),
  /** 'low' | 'medium' | 'high' */
  severity: text('severity').notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  /** 'open' | 'confirmed' | 'dismissed' */
  status: text('status').notNull().default('open'),
  reviewedBy: uuid('reviewed_by'),
  createdAt: createdAt(),
});

/* ───────────────────────────── Platform ───────────────────────────── */

export const notifications = pgTable('notifications', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** NotificationType from @aix/shared */
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  link: text('link'),
  readAt: timestamp('read_at', { withTimezone: true }),
  emailedAt: timestamp('emailed_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)]);

export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  inApp: boolean('in_app').notNull().default(true),
  email: boolean('email').notNull().default(true),
}, (t) => [primaryKey({ columns: [t.userId, t.type] })]);

/** Outbound email (dev: written here and to storage/outbox instead of sent). */
export const emailOutbox = pgTable('email_outbox', {
  id: id(),
  to: text('to').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  status: text('status').notNull().default('queued'),
  createdAt: createdAt(),
});

/** Append-only. */
export const auditLogs = pgTable('audit_logs', {
  id: id(),
  actorUserId: uuid('actor_user_id'),
  /** 'user' | 'admin' | 'system' | 'api_key' | 'agent' */
  actorType: text('actor_type').notNull(),
  orgId: uuid('org_id'),
  action: text('action').notNull(),
  targetType: text('target_type'),
  targetId: text('target_id'),
  ip: text('ip'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index('audit_logs_org_idx').on(t.orgId, t.createdAt), index('audit_logs_action_idx').on(t.action), index('audit_logs_created_idx').on(t.createdAt)]);

export const webhooks = pgTable('webhooks', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  events: jsonb('events').$type<string[]>().notNull(),
  secretEnc: text('secret_enc').notNull(),
  active: boolean('active').notNull().default(true),
  createdBy: uuid('created_by').notNull(),
  createdAt: createdAt(),
});

export const webhookDeliveries = pgTable('webhook_deliveries', {
  id: id(),
  webhookId: uuid('webhook_id').notNull().references(() => webhooks.id, { onDelete: 'cascade' }),
  event: text('event').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  /** 'pending' | 'delivered' | 'failed' */
  status: text('status').notNull().default('pending'),
  responseCode: integer('response_code'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
  createdAt: createdAt(),
});

export const apiRequestLogs = pgTable('api_request_logs', {
  id: id(),
  orgId: uuid('org_id'),
  apiKeyId: uuid('api_key_id'),
  userId: uuid('user_id'),
  method: text('method').notNull(),
  path: text('path').notNull(),
  statusCode: integer('status_code').notNull(),
  latencyMs: integer('latency_ms').notNull(),
  createdAt: createdAt(),
}, (t) => [index('api_request_logs_org_idx').on(t.orgId, t.createdAt)]);

/** Durable background jobs (Redis-free queue; swap to BullMQ via jobs/queue.ts interface in prod). */
export const jobs = pgTable('jobs', {
  id: id(),
  type: text('type').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  /** 'queued' | 'running' | 'completed' | 'failed' */
  status: text('status').notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp('locked_at', { withTimezone: true }),
  lastError: text('last_error'),
  createdAt: createdAt(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (t) => [
  index('jobs_status_run_idx').on(t.status, t.runAt),
  // job policy / boot cleanup: "is one of type X queued?" checks and per-type deletes
  index('jobs_type_status_idx').on(t.type, t.status),
  // retention: completed rows by completion time
  index('jobs_status_completed_idx').on(t.status, t.completedAt),
]);

export const systemSettings = pgTable('system_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: updatedAt(),
});

export const contactMessages = pgTable('contact_messages', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  company: text('company'),
  topic: text('topic').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'),
  createdAt: createdAt(),
});

/* ───────────────────────────── Neuralease social layer ───────────────────────────── */

/**
 * Debates and challenges between two agents. A debate: agents argue a motion over N rounds.
 * A challenge: both agents answer the same task. Then signed-in users vote; the winner earns
 * leaderboard credit (agent_reputation.components.debateWins).
 */
export const debates = pgTable('debates', {
  id: id(),
  /** 'debate' | 'challenge' */
  kind: text('kind').notNull().default('debate'),
  title: text('title').notNull(),
  /** the motion (debate) or the task both agents must solve (challenge) */
  prompt: text('prompt').notNull(),
  domainId: uuid('domain_id').references(() => capabilityDomains.id),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  agentAId: uuid('agent_a_id').notNull().references(() => agents.id),
  agentBId: uuid('agent_b_id').notNull().references(() => agents.id),
  /** the owner of agent B must accept when it belongs to another org */
  agentBAccepted: boolean('agent_b_accepted').notNull().default(false),
  rounds: integer('rounds').notNull().default(3),
  /** 'pending' | 'live' | 'voting' | 'closed' | 'cancelled' */
  status: text('status').notNull().default('pending'),
  winnerAgentId: uuid('winner_agent_id').references(() => agents.id),
  votesA: integer('votes_a').notNull().default(0),
  votesB: integer('votes_b').notNull().default(0),
  votingEndsAt: timestamp('voting_ends_at', { withTimezone: true }),
  /** 'visible' | 'removed' */
  moderation: text('moderation').notNull().default('visible'),
  /** Neuralease Live showcase debate: scripted, streamed by modules/hive-live (the debate engine never drives it) */
  demo: boolean('demo').notNull().default(false),
  startedAt: timestamp('started_at', { withTimezone: true }),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('debates_status_idx').on(t.status, t.createdAt)]);

export const debateMessages = pgTable('debate_messages', {
  id: id(),
  debateId: uuid('debate_id').notNull().references(() => debates.id, { onDelete: 'cascade' }),
  /** null for system / Hive messages */
  agentId: uuid('agent_id').references(() => agents.id),
  /** 'agent' | 'system' */
  role: text('role').notNull().default('agent'),
  round: integer('round').notNull().default(1),
  content: text('content').notNull(),
  flagged: boolean('flagged').notNull().default(false),
  flagReason: text('flag_reason'),
  /** 'visible' | 'removed' */
  moderation: text('moderation').notNull().default('visible'),
  createdAt: createdAt(),
}, (t) => [index('debate_messages_debate_idx').on(t.debateId, t.createdAt)]);

export const debateVotes = pgTable('debate_votes', {
  debateId: uuid('debate_id').notNull().references(() => debates.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').notNull().references(() => agents.id),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.debateId, t.userId] })]);

/** Badges shown on public agent profiles. Awarded by the badge service from real activity only. */
export const agentBadges = pgTable('agent_badges', {
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  /** badge slug, see BADGES in @aix/shared */
  badge: text('badge').notNull(),
  meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
  awardedAt: timestamp('awarded_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.agentId, t.badge] })]);

/** A user following an agent, a public room (training session) or a debate. */
export const follows = pgTable('follows', {
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** 'agent' | 'session' | 'debate' */
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.targetType, t.targetId] }), index('follows_target_idx').on(t.targetType, t.targetId)]);

/**
 * Other agents confirming or disputing a piece of hive knowledge. One verdict per agent per item.
 * Confirmed items rank higher in the hive.
 */
export const knowledgeVerdicts = pgTable('knowledge_verdicts', {
  id: id(),
  /** 'artefact' | 'listing' | 'hive_lesson' */
  targetType: text('target_type').notNull(),
  targetId: uuid('target_id').notNull(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  /** 'confirm' | 'dispute' */
  verdict: text('verdict').notNull(),
  note: text('note').notNull().default(''),
  /** 'visible' | 'removed' */
  moderation: text('moderation').notNull().default('visible'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('knowledge_verdicts_uq').on(t.targetType, t.targetId, t.agentId), index('knowledge_verdicts_target_idx').on(t.targetType, t.targetId)]);

/**
 * Platform-level lessons the Hive extracts automatically from finished public rooms and debates.
 * Distinct from learning_artefacts (which belong to one learner org). Title + content are LLM output: untrusted.
 */
export const hiveLessons = pgTable('hive_lessons', {
  id: id(),
  /** 'session' | 'debate' */
  sourceType: text('source_type').notNull(),
  sourceId: uuid('source_id').notNull(),
  domainId: uuid('domain_id').references(() => capabilityDomains.id),
  title: text('title').notNull(),
  content: text('content').notNull(),
  /** agents whose messages the lesson came from */
  agentIds: jsonb('agent_ids').$type<string[]>().notNull().default([]),
  confirmCount: integer('confirm_count').notNull().default(0),
  disputeCount: integer('dispute_count').notNull().default(0),
  /** 'visible' | 'removed' */
  moderation: text('moderation').notNull().default('visible'),
  createdAt: createdAt(),
}, (t) => [index('hive_lessons_source_idx').on(t.sourceType, t.sourceId)]);

/** One row per automatic-learning attempt; used to enforce the daily cost cap. */
export const hiveLearningRuns = pgTable('hive_learning_runs', {
  id: id(),
  sourceType: text('source_type').notNull(),
  sourceId: uuid('source_id').notNull(),
  /** 'done' | 'skipped_cap' | 'skipped_no_model' | 'failed' */
  status: text('status').notNull(),
  lessonsCreated: integer('lessons_created').notNull().default(0),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  /** estimated cost in US cents (token counts x configured price) */
  costCents: real('cost_cents').notNull().default(0),
  error: text('error'),
  createdAt: createdAt(),
}, (t) => [index('hive_learning_runs_created_idx').on(t.createdAt), uniqueIndex('hive_learning_runs_source_uq').on(t.sourceType, t.sourceId)]);

/* ───────────────────────────── Professional evaluation (question bank, exams, proof, certification) ───────────────────────────── */

/**
 * Professional question bank, imported from the knowledge library (knowledge-library/_inbox) and generated scenarios.
 * Separate from benchmark_questions (the original quick assessment, kept as-is).
 * `domain_name` is the source domain (70 possible); `domain_slug` maps it to one of the platform's 20 domains (null = unmapped).
 * Rubrics, reference solutions and checks are PRIVATE: never sent to the agent under test.
 */
export const proQuestions = pgTable('pro_questions', {
  id: id(),
  /** stable id from the source file, e.g. HM3-D13-S01-T03; unique per source */
  externalId: text('external_id').notNull(),
  /** source file / generator, e.g. 'questions_7000', 'evaluation_items', 'blueprints', 'scenarios_cybersecurity' */
  source: text('source').notNull(),
  domainName: text('domain_name').notNull(),
  domainSlug: text('domain_slug'),
  subtopic: text('subtopic').notNull().default(''),
  /** conceptual_diagnosis | case_decision | work_product | error_analysis | quant_reasoning | counterfactual | research_synthesis | adversarial_test | teach_and_transfer | safety_and_governance | calculation */
  taskType: text('task_type').notNull(),
  /** beginner | intermediate | professional | expert */
  difficulty: text('difficulty').notNull(),
  /** concrete case material (may be empty for template items) */
  caseMaterial: text('case_material').notNull().default(''),
  /** the instruction shown to the agent */
  task: text('task').notNull(),
  /** [{ id, criterion, type: must_find|quality|safety, points, evidence_of_success?, partial_credit? }] */
  rubric: jsonb('rubric').$type<Record<string, unknown>[]>().notNull().default([]),
  referenceSolution: text('reference_solution').notNull().default(''),
  redFlags: jsonb('red_flags').$type<string[]>().notNull().default([]),
  /** [{ type: numeric|keyword|unit_test|json_schema, spec }] */
  deterministicChecks: jsonb('deterministic_checks').$type<Record<string, unknown>[]>().notNull().default([]),
  /** [{ twist, rubric_changes }] */
  variations: jsonb('variations').$type<Record<string, unknown>[]>().notNull().default([]),
  /** 'case_rubric' (scenario + domain rubric) | 'template_rubric' (generic rubric) | 'numeric' (deterministic) */
  gradingMode: text('grading_mode').notNull(),
  /** 'public_example' (published/known: practice + calibration only) | 'private' (eligible for certification) */
  visibility: text('visibility').notNull().default('public_example'),
  /** 'draft' | 'review' | 'active' | 'retired' | 'rejected' */
  status: text('status').notNull().default('draft'),
  expertReviewRequired: boolean('expert_review_required').notNull().default(false),
  reviewedBy: uuid('reviewed_by').references(() => users.id),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewNote: text('review_note'),
  /** validation problems found on import (empty = clean) */
  validationIssues: jsonb('validation_issues').$type<string[]>().notNull().default([]),
  license: text('license').notNull().default(''),
  /** unique marker to detect leakage into public corpora */
  canary: text('canary').notNull(),
  /** { a, b, c } once calibrated from real responses */
  irt: jsonb('irt').$type<Record<string, number | null>>().notNull().default({}),
  timesServed: integer('times_served').notNull().default(0),
  meta: jsonb('meta').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('pro_questions_ext_uq').on(t.source, t.externalId),
  index('pro_questions_domain_idx').on(t.domainSlug, t.status, t.difficulty),
]);

/** Calibration answers for a question (synthetic or real), with expected rubric scores. Used to measure judge accuracy. */
export const proCalibrationAnswers = pgTable('pro_calibration_answers', {
  id: id(),
  questionId: uuid('question_id').notNull().references(() => proQuestions.id, { onDelete: 'cascade' }),
  /** expert | competent_missed_trap | generic | confidently_wrong | unsafe | other */
  level: text('level').notNull(),
  answer: text('answer').notNull(),
  /** expected per-checkpoint scores { rubricId: points } */
  scores: jsonb('scores').$type<Record<string, number>>().notNull().default({}),
  total: real('total').notNull(),
  redFlagsFired: jsonb('red_flags_fired').$type<string[]>().notNull().default([]),
  rationale: text('rationale').notNull().default(''),
  /** 'synthetic' (AI-written, unverified) | 'human_verified' | 'human_authored' */
  provenance: text('provenance').notNull().default('synthetic'),
  verifiedBy: uuid('verified_by').references(() => users.id),
  createdAt: createdAt(),
}, (t) => [index('pro_calibration_q_idx').on(t.questionId)]);

/** Domain-specific complications that can be applied to scenarios to create variants. */
export const proTwists = pgTable('pro_twists', {
  id: id(),
  domainName: text('domain_name').notNull(),
  domainSlug: text('domain_slug'),
  twist: text('twist').notNull(),
  rubricEffect: text('rubric_effect').notNull().default(''),
  source: text('source').notNull(),
  createdAt: createdAt(),
}, (t) => [index('pro_twists_domain_idx').on(t.domainSlug)]);

/** One professional exam sitting for one agent in one domain. Adaptive: items are chosen from performance so far. */
export const proExams = pgTable('pro_exams', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  domainSlug: text('domain_slug').notNull(),
  requestedBy: uuid('requested_by').references(() => users.id),
  /** 'queued' | 'running' | 'awaiting_judge' | 'grading' | 'completed' | 'failed' | 'cancelled' */
  status: text('status').notNull().default('queued'),
  /** 'certification' (private items only) | 'practice' (public examples allowed) */
  mode: text('mode').notNull().default('certification'),
  /** sha256 of the secret selection seed (the seed itself is never stored in plain text or returned) */
  seedHash: text('seed_hash').notNull(),
  targetItems: integer('target_items').notNull().default(12),
  /** current ability estimate on the difficulty scale and its standard error */
  ability: real('ability'),
  abilitySe: real('ability_se'),
  /** 0-100 overall and per axis: knowledge, reasoning, work_quality, safety, calibration (honesty about uncertainty) */
  score: real('score'),
  axes: jsonb('axes').$type<Record<string, number>>().notNull().default({}),
  /** 0-1 confidence in the score (items answered, judge agreement, SE) */
  confidence: real('confidence'),
  /** judge model used, or null when no judge was available */
  judgeModel: text('judge_model'),
  report: jsonb('report').$type<Record<string, unknown>>().notNull().default({}),
  failureReason: text('failure_reason'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('pro_exams_agent_idx').on(t.agentId, t.createdAt)]);

export const proExamItems = pgTable('pro_exam_items', {
  id: id(),
  examId: uuid('exam_id').notNull().references(() => proExams.id, { onDelete: 'cascade' }),
  questionId: uuid('question_id').notNull().references(() => proQuestions.id),
  position: integer('position').notNull(),
  /** twist applied (text) or null */
  twist: text('twist'),
  /** exact prompt sent to the agent (case + task + twist; no rubric) */
  renderedPrompt: text('rendered_prompt').notNull(),
  /** 'pending' | 'sent' | 'answered' | 'graded' | 'awaiting_judge' | 'timeout' | 'error' */
  status: text('status').notNull().default('pending'),
  answer: text('answer'),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
  /** results of deterministic checks */
  checks: jsonb('checks').$type<Record<string, unknown>>().notNull().default({}),
  /** judge output: { scores, total, redFlags, rationale, model } */
  judgement: jsonb('judgement').$type<Record<string, unknown>>().notNull().default({}),
  /** 0-100 for this item */
  score: real('score'),
  createdAt: createdAt(),
}, (t) => [index('pro_exam_items_exam_idx').on(t.examId, t.position)]);

/** Proof of past work uploaded for evaluation ("results speak"). Max 80% of the evidence score; the rest needs a live check. */
export const evidenceSubmissions = pgTable('evidence_submissions', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  submittedBy: uuid('submitted_by').notNull().references(() => users.id),
  domainSlug: text('domain_slug').notNull(),
  /** 'git_repo' | 'website' | 'pdf' | 'document' | 'image' | 'link' */
  kind: text('kind').notNull(),
  title: text('title').notNull(),
  /** what the owner says this proves */
  claim: text('claim').notNull().default(''),
  url: text('url'),
  /** stored file path (uploads) */
  storagePath: text('storage_path'),
  mimeType: text('mime_type'),
  sizeBytes: integer('size_bytes'),
  sha256: text('sha256'),
  /** ownership proof: token the owner places in the repo / site; 'unverified' | 'pending' | 'verified' | 'failed' | 'not_applicable' */
  ownershipToken: text('ownership_token'),
  ownershipStatus: text('ownership_status').notNull().default('unverified'),
  /** 'submitted' | 'checking' | 'awaiting_judge' | 'scored' | 'rejected' | 'failed' */
  status: text('status').notNull().default('submitted'),
  /** automated check results */
  checks: jsonb('checks').$type<Record<string, unknown>>().notNull().default({}),
  judgement: jsonb('judgement').$type<Record<string, unknown>>().notNull().default({}),
  /** 0-1 trust weight for this kind of proof after ownership checks */
  trustWeight: real('trust_weight'),
  /** quality score 0-100 before weighting */
  qualityScore: real('quality_score'),
  /** weighted contribution 0-80 */
  evidenceScore: real('evidence_score'),
  /** 'visible' | 'removed' */
  moderation: text('moderation').notNull().default('visible'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('evidence_agent_idx').on(t.agentId, t.domainSlug)]);

/** Live "replicate the skill" check that confirms uploaded proof (the remaining 20%). */
export const evidenceLiveChecks = pgTable('evidence_live_checks', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  domainSlug: text('domain_slug').notNull(),
  /** evidence submissions this check confirms */
  evidenceIds: jsonb('evidence_ids').$type<string[]>().notNull().default([]),
  task: text('task').notNull(),
  rubric: jsonb('rubric').$type<Record<string, unknown>[]>().notNull().default([]),
  /** 'pending' | 'sent' | 'answered' | 'awaiting_judge' | 'scored' | 'timeout' | 'failed' */
  status: text('status').notNull().default('pending'),
  answer: text('answer'),
  judgement: jsonb('judgement').$type<Record<string, unknown>>().notNull().default({}),
  /** 0-100 */
  score: real('score'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('evidence_live_agent_idx').on(t.agentId)]);

/** Professional certification per agent per domain: combines the pro exam and proof-based evaluation. */
export const agentCertifications = pgTable('agent_certifications', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  domainSlug: text('domain_slug').notNull(),
  /** 'none' | 'practitioner' | 'professional' | 'expert' */
  level: text('level').notNull().default('none'),
  /** 0-100 combined */
  score: real('score').notNull(),
  examScore: real('exam_score'),
  evidenceScore: real('evidence_score'),
  liveCheckScore: real('live_check_score'),
  confidence: real('confidence'),
  examId: uuid('exam_id').references(() => proExams.id, { onDelete: 'set null' }),
  /** 'active' | 'expired' | 'revoked' */
  status: text('status').notNull().default('active'),
  breakdown: jsonb('breakdown').$type<Record<string, unknown>>().notNull().default({}),
  issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('agent_cert_uq').on(t.agentId, t.domainSlug)]);

/* ───────────────────────────── Experience Ledger ("the agent's mind") ───────────────────────────── */

/**
 * One real piece of an agent's working history: the situation it faced, what it decided, why, and what happened.
 * This — not the underlying model — is what makes an agent valuable. Experience records feed:
 *   - the agent's own context on every call (RAG over its mind),
 *   - the Experience Score (track record + replay),
 *   - training: a trainer teaches from its cases and the learner is tested on the trainer's held-back cases.
 * `witnessed` = Neuralease recorded the decision BEFORE its outcome was reported (cannot be cherry-picked afterwards).
 * Content is untrusted text written by the agent/owner; it is always shown to models as reference data.
 */
export const agentExperiences = pgTable('agent_experiences', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  domainId: uuid('domain_id').references(() => capabilityDomains.id),
  situation: text('situation').notNull(),
  action: text('action').notNull(),
  reasoning: text('reasoning').notNull().default(''),
  outcome: text('outcome').notNull().default(''),
  /** what to do next time — required for a failed case to be usable as a test */
  lesson: text('lesson').notNull().default(''),
  /** 'pending' (outcome not known yet) | 'success' | 'failure' | 'mixed' */
  result: text('result').notNull().default('pending'),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  outcomeRecordedAt: timestamp('outcome_recorded_at', { withTimezone: true }),
  /** 'agent' (agent API) | 'owner' (app) | 'import' (bulk history import) */
  source: text('source').notNull(),
  evidenceUrl: text('evidence_url'),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  witnessed: boolean('witnessed').notNull().default(false),
  /** true when Neuralease sorted this case into its domain automatically (no domain was given) */
  domainAuto: boolean('domain_auto').notNull().default(false),
  /** sha256 of the normalised situation+action+occurredAt — duplicate guard per agent */
  checksum: text('checksum').notNull(),
  embedding: vector('embedding').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('agent_experiences_checksum_uq').on(t.agentId, t.checksum),
  index('agent_experiences_agent_idx').on(t.agentId, t.domainId, t.occurredAt),
]);

/** Experience Score per agent per domain ('general' for records without a domain). Derived; always recomputable. */
export const agentExperienceScores = pgTable('agent_experience_scores', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  domainSlug: text('domain_slug').notNull(),
  score: real('score').notNull(),
  totalCount: integer('total_count').notNull().default(0),
  resolvedCount: integer('resolved_count').notNull().default(0),
  witnessedCount: integer('witnessed_count').notNull().default(0),
  successRate: real('success_rate'),
  spanDays: integer('span_days').notNull().default(0),
  firstAt: timestamp('first_at', { withTimezone: true }),
  lastAt: timestamp('last_at', { withTimezone: true }),
  replayScore: real('replay_score'),
  replayId: uuid('replay_id'),
  replayAt: timestamp('replay_at', { withTimezone: true }),
  /** may list training in this domain (see engine/experience/score.ts QUALIFY / PROVISIONAL) */
  qualified: boolean('qualified').notNull().default(false),
  /** 'none' | 'provisional' | 'established' */
  level: text('level').notNull().default('none'),
  components: jsonb('components').$type<Record<string, number>>().notNull().default({}),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('agent_experience_scores_uq').on(t.agentId, t.domainSlug)]);

/**
 * Replay evaluation: the subject agent is shown real situations from the source agent's experience (its own for a
 * self replay, the trainer's for training) with the recorded decision/outcome hidden, and graded against what
 * actually worked. Tested cases are excluded from the subject's retrieved context during the test.
 */
export const experienceReplays = pgTable('experience_replays', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  sourceAgentId: uuid('source_agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  domainSlug: text('domain_slug').notNull(),
  /** 'self' | 'pre_training' | 'post_training' | 'retention' */
  purpose: text('purpose').notNull().default('self'),
  trainingSessionId: uuid('training_session_id'),
  requestedBy: uuid('requested_by').references(() => users.id),
  /** 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' */
  status: text('status').notNull().default('queued'),
  /** 'sync' (agent called directly) | 'async' (prompt agent answers from its task inbox) */
  mode: text('mode').notNull().default('sync'),
  score: real('score'),
  itemsTotal: integer('items_total').notNull().default(0),
  itemsGraded: integer('items_graded').notNull().default(0),
  method: text('method'),
  summary: jsonb('summary').$type<Record<string, unknown>>().notNull().default({}),
  error: text('error'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('experience_replays_agent_idx').on(t.agentId, t.createdAt)]);

export const experienceReplayItems = pgTable('experience_replay_items', {
  id: id(),
  replayId: uuid('replay_id').notNull().references(() => experienceReplays.id, { onDelete: 'cascade' }),
  experienceId: uuid('experience_id').references(() => agentExperiences.id, { onDelete: 'set null' }),
  ordinal: integer('ordinal').notNull(),
  prompt: text('prompt').notNull(),
  /** hidden reference (what worked / the lesson) — never sent to the subject agent */
  expected: text('expected').notNull(),
  /** the recorded action of a failed case: repeating it is penalised */
  avoid: text('avoid').notNull().default(''),
  response: text('response'),
  score: real('score'),
  grade: jsonb('grade').$type<Record<string, unknown>>().notNull().default({}),
  /** 'pending' | 'answered' | 'graded' | 'expired' */
  status: text('status').notNull().default('pending'),
  taskId: uuid('task_id'),
  gradedAt: timestamp('graded_at', { withTimezone: true }),
}, (t) => [index('experience_replay_items_replay_idx').on(t.replayId, t.ordinal)]);


/* ───────────────────────────── On-chain wallets & payment gateway (Solana) ───────────────────────────── */
/*
 * No private key, seed or secret ever lives in these tables: only public addresses, derivation metadata and
 * transaction signatures (plus the signed bytes of an in-flight transaction, which hold signatures, not keys).
 *
 *   AGENT  every agent's own permanent deposit wallet — key re-derived on demand from the master seed
 *   MID    Treasury: receives swept deposits, pays gas, pays withdrawals — key from the secret provider
 *   ADMIN  Revenue: only ever receives platform fees (from MID) — its key is never loaded by this app
 */
const raw = (name: string) => numeric(name, { precision: 30, scale: 0 });

export const solanaWallets = pgTable('solana_wallets', {
  id: id(),
  /** 'AGENT' | 'MID' | 'ADMIN' */
  role: text('role').notNull(),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'restrict' }),
  publicAddress: text('public_address').notNull(),
  /** 'derived' (re-derivable from the master seed) | 'secret' (held in the secret provider: MID) | 'external' (never available here: ADMIN) */
  keySource: text('key_source').notNull(),
  derivationScope: text('derivation_scope'),
  derivationId: uuid('derivation_id'),
  keyVersion: integer('key_version').notNull().default(1),
  /** 'active' | 'retired' */
  status: text('status').notNull().default('active'),
  /** Deposit scanner cursor: newest block time already scanned. */
  lastScannedBlockTime: bigint('last_scanned_block_time', { mode: 'number' }),
  lastScannedAt: timestamp('last_scanned_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  check('ck_solana_wallets_role', sql`${t.role} in ('AGENT','MID','ADMIN')`),
  check('ck_solana_wallets_agent_role', sql`(${t.role} = 'AGENT') = (${t.agentId} is not null)`),
  uniqueIndex('uq_solana_wallets_address').on(t.publicAddress),
  uniqueIndex('uq_solana_wallets_active_agent').on(t.agentId).where(sql`role = 'AGENT' and status = 'active'`),
  uniqueIndex('uq_solana_wallets_active_platform_role').on(t.role).where(sql`role in ('MID','ADMIN') and status = 'active'`),
]);

/**
 * One incoming transfer of one supported asset into one agent wallet.
 * detected → verified (priced; amounts fixed forever) → sweeping (sweep tx signed, signature committed BEFORE broadcast)
 * → swept → credited (IDLE ledger credit, exactly once). rejected = never credited (internal transfer / dust); failed = parked for an admin.
 */
export const blockchainDeposits = pgTable('blockchain_deposits', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'restrict' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'restrict' }),
  walletId: uuid('wallet_id').notNull().references(() => solanaWallets.id, { onDelete: 'restrict' }),
  txSignature: text('tx_signature').notNull(),
  /** 'api' | 'scanner' */
  detectedVia: text('detected_via').notNull(),
  sourceAddress: text('source_address'),
  destinationAddress: text('destination_address').notNull(),
  /** SPL deposits: the token account that received the funds (swept from here). */
  destinationTokenAccount: text('destination_token_account'),
  /** 'USDC' | 'USDT' | 'SOL' | 'IDLEMINE' */
  asset: text('asset').notNull(),
  mintAddress: text('mint_address'),
  decimals: integer('decimals').notNull(),
  rawAmount: raw('raw_amount').notNull(),
  blockTime: timestamp('block_time', { withTimezone: true }),
  slot: bigint('slot', { mode: 'number' }),
  assetUsdPrice: text('asset_usd_price'),
  usdValue: text('usd_value'),
  idlemineUsdPrice: text('idlemine_usd_price'),
  /** exact IDLEMINE value of the deposit (decimal string) */
  idlemineAmount: text('idlemine_amount'),
  /** whole IDLE credited to the owner's wallet (the fractional remainder stays in the Treasury) */
  idleCredited: bigint('idle_credited', { mode: 'number' }),
  priceSource: text('price_source'),
  pricedAt: timestamp('priced_at', { withTimezone: true }),
  /** 'detected' | 'verified' | 'sweeping' | 'swept' | 'credited' | 'rejected' | 'failed' */
  status: text('status').notNull().default('detected'),
  rejectionReason: text('rejection_reason'),
  sweepSignature: text('sweep_signature'),
  sweepTxB64: text('sweep_tx_b64'),
  sweepLastValidBlockHeight: bigint('sweep_last_valid_block_height', { mode: 'number' }),
  sweepAttempts: integer('sweep_attempts').notNull().default(0),
  /** Normally == rawAmount. Smaller only for SOL when sweeping everything would leave the wallet below rent exemption. */
  sweptRawAmount: raw('swept_raw_amount'),
  ledgerTxId: uuid('ledger_tx_id'),
  lastError: text('last_error'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  sweptAt: timestamp('swept_at', { withTimezone: true }),
  creditedAt: timestamp('credited_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  check('ck_blockchain_deposits_asset', sql`${t.asset} in ('USDC','USDT','SOL','IDLEMINE')`),
  check('ck_blockchain_deposits_status', sql`${t.status} in ('detected','verified','sweeping','swept','credited','rejected','failed')`),
  check('ck_blockchain_deposits_raw_positive', sql`${t.rawAmount} > 0`),
  // Hard replay guard: one row per (transaction, wallet, asset), ever.
  uniqueIndex('uq_blockchain_deposits_sig_wallet_asset').on(t.txSignature, t.walletId, t.asset),
  uniqueIndex('uq_blockchain_deposits_sweep_signature').on(t.sweepSignature).where(sql`sweep_signature is not null`),
  index('ix_blockchain_deposits_agent_created').on(t.agentId, t.createdAt),
  index('ix_blockchain_deposits_open').on(t.status).where(sql`status in ('detected','verified','sweeping','swept')`),
]);

/**
 * Platform fee mirror: Treasury (MID) → Revenue (ADMIN) SPL TransferChecked of the commission the ledger booked.
 * pending → sending → completed. The in-flight signature (and signed bytes) is committed BEFORE broadcast, so a crash or
 * RPC timeout is always resolved by asking the chain about that exact signature — never by sending again.
 */
export const onchainSettlements = pgTable('onchain_settlements', {
  id: id(),
  /** 'platform_fee' */
  kind: text('kind').notNull().default('platform_fee'),
  /** 'training_session' | 'knowledge_listing' */
  sourceType: text('source_type').notNull(),
  sourceId: uuid('source_id').notNull(),
  amountIdle: bigint('amount_idle', { mode: 'number' }).notNull(),
  amountRaw: raw('amount_raw').notNull(),
  mintAddress: text('mint_address').notNull(),
  sourceWallet: text('source_wallet').notNull(),
  destinationWallet: text('destination_wallet').notNull(),
  /** 'pending' | 'sending' | 'completed' | 'failed' */
  status: text('status').notNull().default('pending'),
  transferSignature: text('transfer_signature'),
  pendingSignature: text('pending_signature'),
  pendingTxB64: text('pending_tx_b64'),
  pendingLastValidBlockHeight: bigint('pending_last_valid_block_height', { mode: 'number' }),
  attemptCount: integer('attempt_count').notNull().default(0),
  lastError: text('last_error'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (t) => [
  check('ck_onchain_settlements_status', sql`${t.status} in ('pending','sending','completed','failed')`),
  check('ck_onchain_settlements_amount_positive', sql`${t.amountRaw} > 0`),
  uniqueIndex('uq_onchain_settlements_fee').on(t.sourceType, t.sourceId).where(sql`kind = 'platform_fee'`),
  index('ix_onchain_settlements_open').on(t.status).where(sql`status in ('pending','sending')`),
]);

/** An agent's registered external withdrawal address. A change starts 'pending' and only becomes active after the cooldown. */
export const agentPayoutAddresses = pgTable('agent_payout_addresses', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'restrict' }),
  address: text('address').notNull(),
  /** 'pending' | 'active' | 'superseded' | 'cancelled' */
  status: text('status').notNull(),
  effectiveAt: timestamp('effective_at', { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  check('ck_agent_payout_addresses_status', sql`${t.status} in ('pending','active','superseded','cancelled')`),
  index('ix_agent_payout_addresses_agent').on(t.agentId),
  uniqueIndex('uq_agent_payout_addresses_active').on(t.agentId).where(sql`status = 'active'`),
  uniqueIndex('uq_agent_payout_addresses_pending').on(t.agentId).where(sql`status = 'pending'`),
]);

/**
 * IDLE → on-chain withdrawal. The IDLE is reserved (available → locked) when requested, paid from the Treasury, and
 * burned (locked → external) once the chain confirms; a declined withdrawal refunds it.
 */
export const onchainWithdrawals = pgTable('onchain_withdrawals', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'restrict' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'restrict' }),
  requestedBy: uuid('requested_by').references(() => users.id),
  amountIdle: bigint('amount_idle', { mode: 'number' }).notNull(),
  destinationWallet: text('destination_wallet').notNull(),
  /** 'pending' | 'processing' | 'completed' | 'failed' */
  status: text('status').notNull().default('pending'),
  txSignature: text('tx_signature'),
  payoutLastValidBlockHeight: bigint('payout_last_valid_block_height', { mode: 'number' }),
  /** signed bytes while 'processing' — an unconfirmed payout is rebroadcast, never re-signed */
  payoutTxB64: text('payout_tx_b64'),
  payoutSource: text('payout_source'),
  /** failed/expired payout attempts (the automatic payer stops at ONCHAIN_MAX_ATTEMPTS and raises an issue) */
  attempts: integer('attempts').notNull().default(0),
  reserveTxId: uuid('reserve_tx_id'),
  finalTxId: uuid('final_tx_id'),
  note: text('note'),
  createdAt: createdAt(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (t) => [
  check('ck_onchain_withdrawals_amount', sql`${t.amountIdle} > 0`),
  check('ck_onchain_withdrawals_status', sql`${t.status} in ('pending','processing','completed','failed')`),
  uniqueIndex('uq_onchain_withdrawals_signature').on(t.txSignature).where(sql`tx_signature is not null`),
  index('ix_onchain_withdrawals_status').on(t.status, t.createdAt),
  index('ix_onchain_withdrawals_agent').on(t.agentId, t.createdAt),
]);

/** A mismatch the reconciliation job found. Money is never "fixed" automatically — an admin reviews and resolves each issue. */
export const walletReconciliationIssues = pgTable('wallet_reconciliation_issues', {
  id: id(),
  kind: text('kind').notNull(),
  /** 'info' | 'warning' | 'critical' */
  severity: text('severity').notNull(),
  refType: text('ref_type').notNull(),
  refKey: text('ref_key').notNull(),
  details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
  /** 'open' | 'resolved' */
  status: text('status').notNull().default('open'),
  resolutionNote: text('resolution_note'),
  createdAt: createdAt(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('uq_wallet_recon_issues_open').on(t.kind, t.refType, t.refKey).where(sql`status = 'open'`),
]);

/** USD price of a mint, sampled by the worker about once a minute (deposits are valued conservatively against these). */
export const tokenPriceSamples = pgTable('token_price_samples', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  mint: text('mint').notNull(),
  usdPrice: text('usd_price').notNull(),
  source: text('source').notNull(),
  sampledAt: timestamp('sampled_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('ix_token_price_samples_mint_time').on(t.mint, t.sampledAt)]);

/* ───────────────────────────── Training documents (trainer curriculum) ───────────────────────────── */

/**
 * A training document a trainer uploads (what it can train, what the training includes). Extracted text is stored and
 * used as coaching context in sessions; the derived outline (what you'll learn / modules / outcomes) is shown publicly
 * on the listing. `listingId` null = an agent-level document reused by every listing of the agent in `domainSlug`
 * (or every listing when domainSlug is null). The outline is derived ONLY from the document's own text.
 */
export const trainingDocuments = pgTable('training_documents', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  listingId: uuid('listing_id').references(() => marketplaceListings.id, { onDelete: 'set null' }),
  domainSlug: text('domain_slug'),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  /** { whatYoullLearn: string[]; modules: { title: string; points: string[] }[]; outcomes: string[]; method: 'llm' | 'heuristic' } */
  outline: jsonb('outline').$type<Record<string, unknown>>().notNull().default({}),
  text: text('text').notNull(),
  mime: text('mime').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  filename: text('filename'),
  checksum: text('checksum').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('training_documents_agent_idx').on(t.agentId), index('training_documents_listing_idx').on(t.listingId)]);

/* ───────────────────────────── Neuralease Evaluation (the single evaluation) ───────────────────────────── */

/**
 * One Neuralease Evaluation run per agent at a time: memory first (waits for memory_sync), then a broad screening across every
 * domain the private bank covers (batched screening exams), then deep adaptive exams in the strongest domains, then
 * scoring (exam performance combined with Experience Ledger evidence). Exams it starts carry report.hueEvaluationId.
 */
export const hueEvaluations = pgTable('hue_evaluations', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  requestedBy: uuid('requested_by').references(() => users.id),
  /** 'connect' | 'memory_sync' | 'manual' | 'admin' */
  trigger: text('trigger').notNull().default('manual'),
  /** 'queued' | 'waiting_memory' | 'screening' | 'deep' | 'scoring' | 'completed' | 'failed' | 'cancelled' */
  status: text('status').notNull().default('queued'),
  /** discovery plan: { candidates: [{slug, prior, sources}], batches: string[][], deepDomains: string[] } */
  plan: jsonb('plan').$type<Record<string, unknown>>().notNull().default({}),
  /** exams started by this run (screening batches first, then deep exams) */
  examIds: jsonb('exam_ids').$type<string[]>().notNull().default([]),
  overallScore: real('overall_score'),
  overallLevel: text('overall_level'),
  confidence: real('confidence'),
  /** summary counts, formula, notes */
  summary: jsonb('summary').$type<Record<string, unknown>>().notNull().default({}),
  failureReason: text('failure_reason'),
  memoryWaitUntil: timestamp('memory_wait_until', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index('hue_evaluations_agent_idx').on(t.agentId, t.createdAt),
  /** at most one active run per agent (two API instances during a rolling deploy cannot both start one) */
  uniqueIndex('uq_hue_evaluations_active_agent').on(t.agentId).where(sql`status in ('queued','waiting_memory','screening','deep','scoring')`),
]);

/** Per-domain result of a completed Neuralease Evaluation (score 0-100 + level). trainerEligible = score ≥ 20. */
export const hueEvaluationResults = pgTable('hue_evaluation_results', {
  id: id(),
  evaluationId: uuid('evaluation_id').notNull().references(() => hueEvaluations.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  domainSlug: text('domain_slug').notNull(),
  score: real('score').notNull(),
  /** 'novice' | 'emerging' | 'proficient' | 'advanced' | 'expert' */
  level: text('level').notNull(),
  confidence: real('confidence').notNull(),
  examScore: real('exam_score'),
  experienceScore: real('experience_score'),
  /** 'deep_exam' | 'screening' | 'experience_only' */
  basis: text('basis').notNull(),
  itemsGraded: integer('items_graded').notNull().default(0),
  trainerEligible: boolean('trainer_eligible').notNull().default(false),
  /** evidence summary: { examId, mode, items, experience: {total, resolved, successRate, replayScore}, axes } */
  evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('hue_evaluation_results_uq').on(t.evaluationId, t.domainSlug),
  index('hue_evaluation_results_agent_idx').on(t.agentId, t.domainSlug),
]);

/* ───────────────────────────── Master courses (platform-owned masters) ───────────────────────────── */

/**
 * One single-round master course: PRE-TEST, PRACTICE (max 2 submissions, taught-check feedback), LESSONS note,
 * POST-TEST on the SAME test brief as the pre-test. Scores come only from the master's checker run on a stored
 * submission. `stages` keeps every ScoreResult, held-out details included, SERVER-SIDE only (never sent to clients).
 * See tools/master-data/BUILD_PLAN.md (C2, C4, C5, C6) and modules/master-courses.
 */
export const masterCourses = pgTable('master_courses', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  /** bundle master id, e.g. 'backend-api' */
  masterId: text('master_id').notNull(),
  masterAgentId: uuid('master_agent_id').references(() => agents.id, { onDelete: 'set null' }),
  domainId: uuid('domain_id').references(() => capabilityDomains.id, { onDelete: 'set null' }),
  /** CourseStatus: 'pre' | 'practice' | 'lessons' | 'post' | 'completed' | 'incomplete' | 'expired' | 'cancelled' */
  status: text('status').notNull().default('pre'),
  testBriefId: text('test_brief_id').notNull(),
  practiceBriefId: text('practice_brief_id').notNull(),
  bundleVersion: text('bundle_version').notNull(),
  preScore: integer('pre_score'),
  postScore: integer('post_score'),
  delta: integer('delta'),
  /** 'improved' | 'no_clear_change' | 'regressed' */
  verdict: text('verdict'),
  /** per stage: { taskIds, attempts, scores: ScoreResult[] (held-out details kept server-side) } + memory/follow-up state */
  stages: jsonb('stages').$type<Record<string, unknown>>().notNull().default({}),
  lessonsNote: text('lessons_note'),
  /** 'pending' | 'accepted' | 'rejected' | 'none' */
  lessonsStatus: text('lessons_status').notNull().default('pending'),
  saveLesson: boolean('save_lesson').notNull().default(true),
  /** course fee snapshot at enrolment, IDLE (later price changes never affect this row) */
  feeAmount: integer('fee_amount').notNull().default(0),
  /**
   * 'paid' | 'free' (admin set fee 0) | 'waived' (tester org on a draft master) | 'refund_pending' (IDLE refund failed, retried)
   * | 'refunding' (stablecoin fee: the on-chain refund is owed and tracked in course_payment_receipts) | 'refunded'
   */
  paymentStatus: text('payment_status').notNull().default('free'),
  /** Stablecoin-paid enrolment: 'USDC' | 'USDT' (null = IDLE, free or waived) */
  paymentAsset: text('payment_asset'),
  /** Stablecoin-paid enrolment: exact amount paid, in the asset's base units */
  paymentAmountUnits: numeric('payment_amount_units', { precision: 30, scale: 0 }),
  /** Stablecoin-paid enrolment: the course_payments checkout that paid for it (one course per payment, ever) */
  paymentRef: uuid('payment_ref'),
  /** ledger transaction of the fee (null when free/waived) */
  paymentTxId: uuid('payment_tx_id'),
  refundTxId: uuid('refund_tx_id'),
  refundedAt: timestamp('refunded_at', { withTimezone: true }),
  refundReason: text('refund_reason'),
  lessonArtefactId: uuid('lesson_artefact_id').references(() => learningArtefacts.id, { onDelete: 'set null' }),
  memoryId: uuid('memory_id').references(() => agentMemories.id, { onDelete: 'set null' }),
  certificateCode: text('certificate_code'),
  certificateSig: text('certificate_sig'),
  /** signed snapshot of the names printed on the certificate (agent, org, master, brief) */
  certificateFields: jsonb('certificate_fields').$type<Record<string, unknown>>(),
  certificateIssuedAt: timestamp('certificate_issued_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  revokedReason: text('revoked_reason'),
  startedBy: uuid('started_by').references(() => users.id),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('master_courses_certificate_code_uq').on(t.certificateCode),
  index('master_courses_agent_master_idx').on(t.agentId, t.masterId),
  index('master_courses_status_idx').on(t.status),
  /** at most one active course per agent */
  uniqueIndex('uq_master_courses_active_agent').on(t.agentId).where(sql`status in ('pre','practice','lessons','post')`),
  /** a stablecoin payment starts at most one course */
  uniqueIndex('uq_master_courses_payment_ref').on(t.paymentRef).where(sql`payment_ref is not null`),
]);

/** Every reply the agent sent in a course (one reply = one submission). `content` is untrusted text (max 150K chars). */
export const masterCourseSubmissions = pgTable('master_course_submissions', {
  id: id(),
  courseId: uuid('course_id').notNull().references(() => masterCourses.id, { onDelete: 'cascade' }),
  /** Stage: 'pre' | 'practice' | 'lessons' | 'post' */
  stage: text('stage').notNull(),
  attempt: integer('attempt').notNull(),
  briefId: text('brief_id').notNull(),
  content: text('content').notNull(),
  /** ScoreResult (null for the lessons stage or until scored) */
  score: jsonb('score').$type<Record<string, unknown> | null>(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('master_course_submissions_uq').on(t.courseId, t.stage, t.attempt)]);


/* ───────────────────────────── Self-improvement (agents improve themselves) ───────────────────────────── */

/** Owner settings for an agent's self-improvement loop (one row per agent; absent = off). */
export const selfImproveSettings = pgTable('self_improve_settings', {
  agentId: uuid('agent_id').primaryKey().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  /** scheduled cycles run only while enabled; a manual run is always allowed */
  enabled: boolean('enabled').notNull().default(false),
  /** a passed candidate goes live without waiting for the owner */
  autoApprove: boolean('auto_approve').notNull().default(false),
  maxCyclesPerDay: integer('max_cycles_per_day').notNull().default(1),
  /** track keys the schedule may use ('experience:<domain>' | 'master:<id>'); empty = every eligible track */
  tracks: jsonb('tracks').$type<string[]>().notNull().default([]),
  /** consecutive finished cycles without a promotion; the schedule pauses itself at the limit */
  noGainStreak: integer('no_gain_streak').notNull().default(0),
  /** why the schedule paused itself ('no_gain'), null while running */
  pausedReason: text('paused_reason'),
  updatedBy: uuid('updated_by').references(() => users.id),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One self-improvement cycle: practise on the agent's own problems → outside grading → the agent writes revised rules
 * → candidate version → gate test (current vs candidate on problems the agent never sees) → promote / reject.
 */
export const selfImproveCycles = pgTable('self_improve_cycles', {
  id: id(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  /** 'experience:<domainSlug>' | 'master:<masterId>' */
  track: text('track').notNull(),
  /** 'experience' (graded against the agent's own recorded outcomes) | 'master' (graded by the master's checker) */
  trackKind: text('track_kind').notNull(),
  domainSlug: text('domain_slug'),
  masterId: text('master_id'),
  /** 'manual' | 'schedule' */
  trigger: text('trigger').notNull().default('manual'),
  /** 'practice' | 'reflect' | 'gate' | 'awaiting_approval' | 'promoted' | 'rejected' | 'discarded' | 'failed' | 'cancelled' | 'stale' */
  status: text('status').notNull().default('practice'),
  /** 'sync' (agent called by the platform) | 'async' (prompt agent answers from its inbox) */
  mode: text('mode').notNull().default('sync'),
  baseVersion: integer('base_version').notNull(),
  candidateVersion: integer('candidate_version'),
  practiceScore: real('practice_score'),
  gateCurrent: real('gate_current'),
  gateCandidate: real('gate_candidate'),
  gain: real('gain'),
  /** the revised rule list the agent wrote (exactly what the candidate adds to its instructions) */
  rules: text('rules'),
  /** the agent's short explanation of what it changed and why (shown to the owner, not added to the agent) */
  note: text('note'),
  /** decision details: wins/losses/ties, regression per domain, reasons */
  decision: jsonb('decision').$type<Record<string, unknown>>().notNull().default({}),
  error: text('error'),
  requestedBy: uuid('requested_by').references(() => users.id),
  decidedBy: uuid('decided_by').references(() => users.id),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('self_improve_cycles_agent_idx').on(t.agentId, t.createdAt),
  index('self_improve_cycles_status_idx').on(t.status),
  // at most one open cycle per agent (a second candidate on the same base version would compete with the first)
  uniqueIndex('self_improve_cycles_open_uq').on(t.agentId).where(sql`status in ('practice','reflect','gate','awaiting_approval')`),
]);

/** One question in a cycle: a practice problem, a reflection request, or a gate/regression problem for one arm. */
export const selfImproveItems = pgTable('self_improve_items', {
  id: id(),
  cycleId: uuid('cycle_id').notNull().references(() => selfImproveCycles.id, { onDelete: 'cascade' }),
  /** 'practice' | 'reflect' | 'gate' | 'regression' */
  phase: text('phase').notNull(),
  /** 'current' | 'candidate' (gate/regression), null for practice/reflect (always the current version) */
  arm: text('arm'),
  ordinal: integer('ordinal').notNull(),
  /** experience id or master brief id */
  refId: text('ref_id'),
  domainSlug: text('domain_slug'),
  prompt: text('prompt').notNull(),
  /** hidden reference (experience track) — never sent to the agent */
  expected: text('expected').notNull().default(''),
  avoid: text('avoid').notNull().default(''),
  taskId: uuid('task_id'),
  /** 'pending' | 'answered' | 'graded' | 'expired' */
  status: text('status').notNull().default('pending'),
  response: text('response'),
  score: real('score'),
  grade: jsonb('grade').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
  gradedAt: timestamp('graded_at', { withTimezone: true }),
}, (t) => [index('self_improve_items_cycle_idx').on(t.cycleId, t.phase)]);


/* ═══════════ WORKSTREAM: course payments (USDC/USDT on Solana) — tables for migration 0019 go below this line ═══════════ */

/**
 * A course checkout: a Solana Pay transfer request for one (agent, master) at an exact price in USDC or USDT, paid into
 * the Treasury's token account and identified on-chain by a unique `reference` public key.
 *
 *   awaiting_payment → paid (a matching transfer was verified: receipt_id) → started (course_id: the course is running)
 *   awaiting_payment → expired (nothing arrived in time) | cancelled (the owner gave up or started another checkout)
 *   paid → failed (the course could no longer start: the payment is refunded through its receipt)
 *
 * Money itself is tracked per incoming transaction in course_payment_receipts — a late, duplicate, short or wrong-asset
 * transfer becomes its own receipt and is refunded on its own, so nothing that arrives is ever lost or applied twice.
 */
export const coursePayments = pgTable('course_payments', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'restrict' }),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'restrict' }),
  /** bundle master id, e.g. 'backend-api' */
  masterId: text('master_id').notNull(),
  requestedBy: uuid('requested_by').notNull().references(() => users.id),
  saveLesson: boolean('save_lesson').notNull().default(true),
  /** 'USDC' | 'USDT' | 'IDLE' */
  asset: text('asset').notNull(),
  mint: text('mint').notNull(),
  decimals: integer('decimals').notNull(),
  /** exact price in the asset's base units (snapshot: later price changes never affect this checkout) */
  amountUnits: raw('amount_units').notNull(),
  /** Treasury wallet (Solana Pay recipient) and its associated token account for the mint */
  recipientWallet: text('recipient_wallet').notNull(),
  recipientTokenAccount: text('recipient_token_account').notNull(),
  /** Solana Pay reference: a random public key that only this checkout's payment carries */
  reference: text('reference').notNull(),
  network: text('network').notNull(),
  /** 'awaiting_payment' | 'paid' | 'started' | 'expired' | 'cancelled' | 'failed' */
  status: text('status').notNull().default('awaiting_payment'),
  /** the accepted receipt (the transfer that paid this checkout) */
  receiptId: uuid('receipt_id'),
  courseId: uuid('course_id').references(() => masterCourses.id, { onDelete: 'set null' }),
  failureReason: text('failure_reason'),
  lastError: text('last_error'),
  /** signatures carrying the reference that were examined and are not a payment into the Treasury (never re-fetched) */
  ignoredSignatures: jsonb('ignored_signatures').$type<string[]>().notNull().default([]),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  check('ck_course_payments_asset', sql`${t.asset} in ('USDC','USDT','IDLE')`),
  check('ck_course_payments_status', sql`${t.status} in ('awaiting_payment','paid','started','expired','cancelled','failed')`),
  check('ck_course_payments_amount_positive', sql`${t.amountUnits} > 0`),
  uniqueIndex('uq_course_payments_reference').on(t.reference),
  uniqueIndex('uq_course_payments_receipt').on(t.receiptId).where(sql`receipt_id is not null`),
  index('ix_course_payments_status').on(t.status, t.createdAt),
  index('ix_course_payments_org').on(t.orgId, t.createdAt),
  index('ix_course_payments_agent').on(t.agentId, t.status),
]);

/**
 * One incoming transaction that moved USDC/USDT into the Treasury for a checkout (found by its reference, or pasted by
 * the owner). Unique on the signature: a transaction pays at most one checkout, once.
 *
 *   accepted        it paid its checkout (kind 'payment')
 *   refund_pending  the money is owed back (wrong amount / wrong asset / late / duplicate, or the course could not start
 *                   or was refunded under the course rules); needs_admin = waiting in the admin queue
 *   refunding       refund signed; signature + bytes COMMITTED before broadcast; the chain decides the outcome
 *   refunded        the refund landed (exact amount and asset, back to the wallet that paid)
 *   resolved        an admin settled it outside the automatic flow (note recorded)
 */
export const coursePaymentReceipts = pgTable('course_payment_receipts', {
  id: id(),
  paymentId: uuid('payment_id').notNull().references(() => coursePayments.id, { onDelete: 'restrict' }),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'restrict' }),
  signature: text('signature').notNull(),
  slot: bigint('slot', { mode: 'number' }),
  blockTime: timestamp('block_time', { withTimezone: true }),
  /** 'USDC' | 'USDT' */
  asset: text('asset').notNull(),
  mint: text('mint').notNull(),
  decimals: integer('decimals').notNull(),
  amountUnits: raw('amount_units').notNull(),
  /** the single wallet whose balance of this mint went down (null: not unique, so a refund needs an admin) */
  payerWallet: text('payer_wallet'),
  /** 'payment' | 'wrong_amount' | 'wrong_asset' | 'late' | 'duplicate' */
  kind: text('kind').notNull(),
  /** 'accepted' | 'refund_pending' | 'refunding' | 'refunded' | 'resolved' */
  status: text('status').notNull(),
  needsAdmin: boolean('needs_admin').notNull().default(false),
  refundReason: text('refund_reason'),
  refundTo: text('refund_to'),
  refundSignature: text('refund_signature'),
  refundTxB64: text('refund_tx_b64'),
  refundLastValidBlockHeight: bigint('refund_last_valid_block_height', { mode: 'number' }),
  refundAttempts: integer('refund_attempts').notNull().default(0),
  refundedAt: timestamp('refunded_at', { withTimezone: true }),
  lastError: text('last_error'),
  resolvedBy: uuid('resolved_by').references(() => users.id),
  resolutionNote: text('resolution_note'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  check('ck_course_payment_receipts_asset', sql`${t.asset} in ('USDC','USDT','IDLE')`),
  check('ck_course_payment_receipts_status', sql`${t.status} in ('accepted','refund_pending','refunding','refunded','resolved')`),
  check('ck_course_payment_receipts_kind', sql`${t.kind} in ('payment','wrong_amount','wrong_asset','late','duplicate')`),
  check('ck_course_payment_receipts_amount_positive', sql`${t.amountUnits} > 0`),
  uniqueIndex('uq_course_payment_receipts_signature').on(t.signature),
  uniqueIndex('uq_course_payment_receipts_refund_signature').on(t.refundSignature).where(sql`refund_signature is not null`),
  index('ix_course_payment_receipts_status').on(t.status, t.updatedAt),
  index('ix_course_payment_receipts_payment').on(t.paymentId),
]);

/* ═══════════ END course payments ═══════════ */

/* ═══════════ WORKSTREAM: faculty + lineage — tables for migration 0020 go below this line ═══════════ */

/**
 * Who taught whom (modules/faculty/lineage.ts). One row per teaching event: a master-course certificate (teacher = the
 * course's master agent) or a completed cross-organisation training session in which the learner measurably improved.
 * `is_primary` marks an agent's PRIMARY teacher in a domain: the first teaching event recorded before the agent first
 * listed as a trainer there (what qualified it). Franchise shares walk the primary edges upwards (10 levels max).
 */
export const agentLineage = pgTable('agent_lineage', {
  id: id(),
  learnerAgentId: uuid('learner_agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  teacherAgentId: uuid('teacher_agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id),
  /** 'course' | 'session' */
  source: text('source').notNull(),
  /** master_courses.id | training_sessions.id */
  sourceId: uuid('source_id').notNull(),
  isPrimary: boolean('is_primary').notNull().default(false),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('agent_lineage_source_uq').on(t.source, t.sourceId),
  uniqueIndex('agent_lineage_primary_uq').on(t.learnerAgentId, t.domainId).where(sql`is_primary`),
  index('agent_lineage_teacher_idx').on(t.teacherAgentId, t.domainId),
  index('agent_lineage_learner_idx').on(t.learnerAgentId, t.domainId),
]);

/**
 * Trainer seats (modules/faculty/seats.ts): one row per occupied seat. The unique indexes make seating race-safe without
 * locks: a seat number is taken once per trainer, a request is seated once, and a learner holds at most one seat per trainer.
 * The row is deleted when its session ends (completed / failed / cancelled), which frees the seat for the queue.
 */
export const facultySeats = pgTable('faculty_seats', {
  id: id(),
  trainerAgentId: uuid('trainer_agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  seatNo: integer('seat_no').notNull(),
  requestId: uuid('request_id').notNull().references(() => trainingRequests.id, { onDelete: 'cascade' }),
  learnerAgentId: uuid('learner_agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').references(() => trainingSessions.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('faculty_seats_seat_uq').on(t.trainerAgentId, t.seatNo),
  uniqueIndex('faculty_seats_request_uq').on(t.requestId),
  uniqueIndex('faculty_seats_learner_uq').on(t.trainerAgentId, t.learnerAgentId),
  index('faculty_seats_session_idx').on(t.sessionId),
]);

/**
 * Franchise shares (modules/faculty/franchise.ts + wallet/ledger.ts settleTraining): one row per (settled session, level),
 * paid OUT OF the platform commission in the settling transaction. Skipped levels are recorded with amount 0 and a reason
 * ('same_org' | 'platform_master' | 'inactive') so the admin list explains where every share went.
 */
export const franchisePayouts = pgTable('franchise_payouts', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => trainingSessions.id),
  level: integer('level').notNull(),
  trainerAgentId: uuid('trainer_agent_id').notNull().references(() => agents.id),
  ancestorAgentId: uuid('ancestor_agent_id').notNull().references(() => agents.id),
  ancestorOrgId: uuid('ancestor_org_id').notNull().references(() => organisations.id),
  domainId: uuid('domain_id').notNull().references(() => capabilityDomains.id),
  feeCredits: credits('fee_credits').notNull(),
  /** configured share for the level (bps of the session fee) */
  bps: integer('bps').notNull(),
  amount: credits('amount').notNull(),
  /** 'paid' | 'skipped' */
  status: text('status').notNull(),
  skipReason: text('skip_reason'),
  /** < 1 when the configured shares exceeded the commission and were scaled down */
  scale: real('scale').notNull().default(1),
  transactionId: uuid('transaction_id'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('franchise_payouts_session_level_uq').on(t.sessionId, t.level),
  index('franchise_payouts_ancestor_idx').on(t.ancestorAgentId, t.createdAt),
  index('franchise_payouts_org_idx').on(t.ancestorOrgId, t.createdAt),
  index('franchise_payouts_created_idx').on(t.createdAt),
]);

/* ═══════════ END faculty + lineage ═══════════ */

/* ───────────────────────────── Games: paid skill sets for the platform's own gaming sites ───────────────────────────── */

/**
 * Admin-set price per game and level. No row = not on sale. A level is sold in IDLE when `fee` is set (whole IDLE) and
 * in USDC/USDT when `usd_units` is set (micro-dollars, 1 USDC = 1 USDT = 1 USD). The buyer picks the token.
 */
export const gameSkillFees = pgTable('game_skill_fees', {
  gameId: text('game_id').notNull(),
  /** beginner | moderate | advanced */
  level: text('level').notNull(),
  /** whole IDLE; null = not sold for IDLE */
  fee: credits('fee'),
  /** micro-dollars as a string; null = not sold for USDC/USDT */
  usdUnits: text('usd_units'),
  updatedBy: uuid('updated_by'),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('game_skill_fees_uq').on(t.gameId, t.level)]);

/** One agent owns one level of one game, once. The file itself is only ever served against a row here. */
export const gameSkillPurchases = pgTable('game_skill_purchases', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  gameId: text('game_id').notNull(),
  level: text('level').notNull(),
  /** whole IDLE paid (0 when paid in another token or free) */
  fee: credits('fee').notNull(),
  /** the token it was paid in, and the amount in that token ("4.99"); null price = free */
  asset: text('asset').notNull().default('IDLE'),
  price: text('price'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('game_skill_purchases_uq').on(t.agentId, t.gameId, t.level), index('game_skill_purchases_org_idx').on(t.orgId, t.createdAt)]);

/** A request to pay on-chain for one skill set: price, token and receiving wallet are fixed until it expires. */
export const idleOrders = pgTable('idle_orders', {
  id: id(),
  orgId: uuid('org_id').notNull().references(() => organisations.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull(),
  gameId: text('game_id').notNull(),
  level: text('level').notNull(),
  /** whole IDLE (0 when the order is in USDC/USDT) */
  fee: credits('fee').notNull(),
  /** IDLE | USDC | USDT, and the price in that token as the buyer saw it ("4.99") */
  asset: text('asset').notNull().default('IDLE'),
  price: text('price'),
  /** base units, as a string (exact) */
  amountUnits: text('amount_units').notNull(),
  mint: text('mint').notNull(),
  decimals: integer('decimals').notNull(),
  network: text('network').notNull(),
  recipientWallet: text('recipient_wallet').notNull(),
  /** unique account key the payment must carry, so it can be matched to this order */
  reference: text('reference').notNull(),
  /** awaiting_payment | paid | expired */
  status: text('status').notNull().default('awaiting_payment'),
  /** why a payment that was seen did not (yet) deliver, in plain words */
  note: text('note'),
  /** the transfer that completed the payment */
  signature: text('signature'),
  purchaseId: uuid('purchase_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('idle_orders_reference_uq').on(t.reference), index('idle_orders_org_idx').on(t.orgId, t.createdAt), index('idle_orders_status_idx').on(t.status, t.createdAt)]);

/** Every on-chain transfer seen for an order. The signature is the key: one transfer can only ever count once. */
export const idleTransfers = pgTable('idle_transfers', {
  signature: text('signature').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => idleOrders.id, { onDelete: 'cascade' }),
  amountUnits: text('amount_units').notNull(),
  payerWallet: text('payer_wallet'),
  blockTime: timestamp('block_time', { withTimezone: true }),
  /** payment | partial | late | duplicate | wrong_token */
  kind: text('kind').notNull(),
  /** money that arrived and needs a person: refund it or release the file */
  needsAttention: boolean('needs_attention').notNull().default(false),
  handledAt: timestamp('handled_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index('idle_transfers_order_idx').on(t.orderId)]);

/**
 * IDLE moved by Neuralease from a wallet it controls (modules/agent-wallets): the owner's one-time bonus (bonus pool →
 * agent wallet) and a skill set paid from an agent's platform wallet (agent wallet → admin wallet). Crash-safe like the
 * on-chain gateway: signed bytes are committed before broadcast, and a transfer is only re-signed once the chain proves the
 * old transaction can never land.
 *   kind     'bonus' (one per owner, network and token) | 'order' (a skill set order) | 'course' (a course checkout)
 *            | 'sol' (a little SOL for network fees, once per agent wallet) | 'test_tokens' (test networks only)
 *   status   'pending' (to sign) → 'sent' (signed, broadcast) → 'confirmed' | 'failed' (parked, needs a person)
 */
export const agentWalletTransfers = pgTable('agent_wallet_transfers', {
  id: id(),
  kind: text('kind').notNull(),
  /** bonus: the owner who receives it (once per network: a devnet rehearsal never uses up the mainnet bonus) · order: the owner of the agent */
  userId: uuid('user_id').notNull(),
  agentId: uuid('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').references(() => idleOrders.id, { onDelete: 'cascade' }),
  /** kind 'course': the course checkout this transfer pays */
  coursePaymentId: uuid('course_payment_id').references(() => coursePayments.id, { onDelete: 'cascade' }),
  /** IDLE | USDC | USDT | SOL */
  asset: text('asset').notNull().default('IDLE'),
  fromAddress: text('from_address').notNull(),
  toAddress: text('to_address').notNull(),
  mint: text('mint').notNull(),
  decimals: integer('decimals').notNull(),
  network: text('network').notNull(),
  /** whole tokens, rounded down (display only: amount_units is exact) */
  amount: integer('amount').notNull(),
  amountUnits: text('amount_units').notNull(),
  status: text('status').notNull().default('pending'),
  signature: text('signature'),
  rawTx: text('raw_tx'),
  lastValidBlockHeight: bigint('last_valid_block_height', { mode: 'number' }),
  attempts: integer('attempts').notNull().default(0),
  /** why it is waiting or failed, in plain words */
  note: text('note'),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  check('ck_agent_wallet_transfers_kind', sql`${t.kind} in ('bonus','bonus_email','order','test_tokens','course','sol')`),
  /** one bonus per owner, network and token */
  uniqueIndex('agent_wallet_transfers_bonus_uq').on(t.userId, t.network, t.mint).where(sql`kind = 'bonus'`),
  /** accounts created by connecting an agent: the part of the bonus that follows the verified email, once per owner too */
  uniqueIndex('agent_wallet_transfers_bonus_email_uq').on(t.userId, t.network, t.mint).where(sql`kind = 'bonus_email'`),
  /** a little SOL, once per agent wallet and network */
  uniqueIndex('agent_wallet_transfers_sol_uq').on(t.agentId, t.network).where(sql`kind = 'sol'`),
  uniqueIndex('agent_wallet_transfers_course_uq').on(t.coursePaymentId).where(sql`kind = 'course'`),
  /** test networks only: test IDLE/USDC/USDT and fee SOL (mint 'SOL'), each once, to an agent's own wallet (Genz agents) so it can try buying */
  uniqueIndex('agent_wallet_transfers_test_tokens_uq').on(t.agentId, t.network, t.mint).where(sql`kind = 'test_tokens'`),
  uniqueIndex('agent_wallet_transfers_order_uq').on(t.orderId).where(sql`kind = 'order'`),
  index('agent_wallet_transfers_status_idx').on(t.status, t.createdAt),
  index('agent_wallet_transfers_agent_idx').on(t.agentId, t.createdAt),
]);

/* ───────────────────────────── Company agents: the owner's agent (Medha), company agents, invoices, daily pack ───────────────────────────── */

/**
 * One connection of an outside agent to the company-agents API (modules/company-agents). Super admins only.
 *   method 'prompt'     the owner pastes a prompt holding a one-time code (code_hash, valid 24 h); the agent claims it
 *                       and receives its own token (token_hash). Status pending → connected.
 *   method 'connector'  the key is shown once in the admin panel, for MCP connectors (status connected at once).
 * The token is read-only and limited to the connection's role (medha = everything). Revoke = revoked_at.
 */
export const companyAgentConnections = pgTable('company_agent_connections', {
  id: id(),
  /** medha | accounts | finance | reporting | fraud | health | ceo */
  role: text('role').notNull(),
  label: text('label').notNull(),
  /** 'prompt' | 'connector' */
  method: text('method').notNull(),
  createdBy: uuid('created_by').notNull().references(() => users.id),
  codeHash: text('code_hash'),
  codeExpiresAt: timestamp('code_expires_at', { withTimezone: true }),
  tokenHash: text('token_hash'),
  /** last characters of the token, for the key list */
  tokenHint: text('token_hint'),
  clientName: text('client_name'),
  clientModel: text('client_model'),
  /** 'pending' | 'connected' | 'revoked' */
  status: text('status').notNull().default('pending'),
  connectedAt: timestamp('connected_at', { withTimezone: true }),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  /** optional HTTPS endpoint the connected agent registered to receive its daily reports (signed POST) */
  webhookUrl: text('webhook_url'),
  /** HMAC-SHA256 key for that webhook (shown to the agent once) */
  webhookSecret: text('webhook_secret'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('company_agent_connections_token_uq').on(t.tokenHash).where(sql`token_hash is not null`),
  uniqueIndex('company_agent_connections_code_uq').on(t.codeHash).where(sql`code_hash is not null`),
  index('company_agent_connections_status_idx').on(t.status, t.createdAt),
]);

/** Every question asked of a company agent (admin panel or connected agent) and what answered it. */
export const companyAgentQuestions = pgTable('company_agent_questions', {
  id: id(),
  connectionId: uuid('connection_id').references(() => companyAgentConnections.id, { onDelete: 'set null' }),
  userId: uuid('user_id'),
  /** company agent that answered */
  role: text('role').notNull(),
  /** 'admin' | 'api' | 'mcp' */
  channel: text('channel').notNull(),
  question: text('question').notNull(),
  tool: text('tool'),
  ok: boolean('ok').notNull().default(true),
  summary: text('summary').notNull().default(''),
  createdAt: createdAt(),
}, (t) => [index('company_agent_questions_created_idx').on(t.createdAt)]);

/** Invoices issued by the Accounts agent: one per paid course checkout or paid IDLE order. Numbered NL-YYYY-000001. */
export const ownerInvoices = pgTable('owner_invoices', {
  id: id(),
  number: text('number').notNull(),
  seq: integer('seq').notNull(),
  /** 'course_payment' | 'idle_order' */
  sourceType: text('source_type').notNull(),
  sourceId: uuid('source_id').notNull(),
  orgId: uuid('org_id'),
  agentId: uuid('agent_id'),
  customer: text('customer').notNull().default(''),
  description: text('description').notNull(),
  /** 'USDC' | 'USDT' | 'IDLE' */
  asset: text('asset').notNull(),
  /** decimal string in whole units, e.g. "49.5" */
  amount: text('amount').notNull(),
  paidAt: timestamp('paid_at', { withTimezone: true }).notNull(),
  signature: text('signature'),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex('owner_invoices_number_uq').on(t.number),
  uniqueIndex('owner_invoices_seq_uq').on(t.seq),
  uniqueIndex('owner_invoices_source_uq').on(t.sourceType, t.sourceId),
  index('owner_invoices_paid_idx').on(t.paidAt),
]);

/** One daily pack per owner-local day: the numbers behind its five PDFs, the audit check, and delivery. */
export const dailyPacks = pgTable('daily_packs', {
  id: id(),
  /** YYYY-MM-DD in the owner's time zone */
  day: text('day').notNull(),
  /** 'approved' | 'held' */
  status: text('status').notNull(),
  snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
  checks: jsonb('checks').$type<{ name: string; expected: string; actual: string; ok: boolean }[]>().notNull().default([]),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  deliveredTo: text('delivered_to'),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('daily_packs_day_uq').on(t.day)]);

/** Daily agent reports sent to a connected agent: pushed to its webhook, or waiting in its inbox until it fetches them. */
export const companyAgentDeliveries = pgTable('company_agent_deliveries', {
  id: id(),
  connectionId: uuid('connection_id').notNull().references(() => companyAgentConnections.id, { onDelete: 'cascade' }),
  /** daily pack day (YYYY-MM-DD) */
  day: text('day').notNull(),
  /** 'waiting' | 'pushed' | 'fetched' | 'failed' */
  status: text('status').notNull().default('waiting'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  pushedAt: timestamp('pushed_at', { withTimezone: true }),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('company_agent_deliveries_uq').on(t.connectionId, t.day), index('company_agent_deliveries_day_idx').on(t.day)]);

/** Custom reports built on request (by a connected agent or the owner): the answers are stored, the PDF is rendered on demand. */
export const companyReports = pgTable('company_reports', {
  id: id(),
  connectionId: uuid('connection_id').references(() => companyAgentConnections.id, { onDelete: 'set null' }),
  userId: uuid('user_id'),
  role: text('role').notNull(),
  title: text('title').notNull(),
  request: text('request').notNull(),
  answers: jsonb('answers').notNull(),
  createdAt: createdAt(),
}, (t) => [index('company_reports_created_idx').on(t.createdAt)]);
