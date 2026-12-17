// Per-master scoring facts: scoring class (BUILD_PLAN C3), time limit, and the opts each checker's
// scoreFile(file, opts) expects (BUILD_PLAN WP2 table). Pure data + pure functions; no I/O except
// reading master.config.json for the output extension and the full brief objects.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCORER_ROOT = path.resolve(HERE, '..');
export const REPO_ROOT = path.resolve(SCORER_ROOT, '..', '..');
export const MASTER_DATA = path.join(REPO_ROOT, 'tools', 'master-data');
export const MASTERS_DIR = path.join(MASTER_DATA, 'masters');

/** @type {readonly string[]} */
export const MASTER_IDS = Object.freeze(['design', 'prompting', 'backend-api', 'qa-testing', 'frontend-eng', 'research-analysis', 'product-management', 'marketing-seo', 'game-building', 'script-writing', 'content-creation', 'image-prompting', 'web-development', 'cybersecurity', 'system-design', 'devops-infra', 'mlops', 'design-systems', 'frontend-architecture', 'database-design', 'api-security', 'cloud-architecture', 'agent-orchestration']);

// server-safe: the checker only parses text (backend-api additionally relies on the no-net sandbox for Spectral).
// worker: agent code executes (Chromium runs agent HTML+JS, or node runs the agent's test file).
export const SERVER_SAFE = Object.freeze(['backend-api', 'content-creation', 'image-prompting', 'product-management', 'prompting', 'research-analysis', 'script-writing', 'cybersecurity', 'system-design', 'devops-infra', 'mlops', 'design-systems', 'frontend-architecture', 'database-design', 'api-security', 'cloud-architecture', 'agent-orchestration']);
export const WORKER_ONLY = Object.freeze(['design', 'frontend-eng', 'game-building', 'marketing-seo', 'web-development', 'qa-testing']);
const BROWSER = new Set(['design', 'frontend-eng', 'game-building', 'marketing-seo', 'web-development']);

export const isMasterId = (id) => typeof id === 'string' && MASTER_IDS.includes(id);
/** @returns {'server'|'worker'} */
export const scoringClass = (id) => (SERVER_SAFE.includes(id) ? 'server' : 'worker');
export const usesBrowser = (id) => BROWSER.has(id);
/** The checker child may start processes only when it must: Chromium (browser masters) or node (QA). */
export const needsChildProcess = (id) => BROWSER.has(id) || id === 'qa-testing';
/** Hard wall-clock limit for one scoring (C3): 60 s text masters, 120 s browser masters and QA. */
export const timeoutMs = (id) => (needsChildProcess(id) ? 120_000 : 60_000);

const configCache = new Map();
export function masterConfig(id) {
  if (!isMasterId(id)) throw new Error('unknown master ' + id);
  if (!configCache.has(id)) configCache.set(id, JSON.parse(fs.readFileSync(path.join(MASTERS_DIR, id, 'master.config.json'), 'utf8')));
  return configCache.get(id);
}
export const outputExt = (id) => String(masterConfig(id).output?.ext || 'txt').replace(/[^a-z0-9]/gi, '') || 'txt';

/**
 * The opts object passed to scoreFile. Only plain JSON (it crosses a process boundary).
 * brief: {id, ...} from the bundle. For checkers that need the full brief object, the authoritative object is the
 * one in master.config.json (same id); the bundle copy is used only if the id is not found there.
 */
export function checkerOpts(id, brief) {
  const bid = brief && typeof brief.id === 'string' ? brief.id : null;
  switch (id) {
    case 'frontend-eng':
    case 'web-development':
      return bid ? { briefId: bid } : {};
    case 'marketing-seo':
    case 'content-creation':
      return bid ? { brief: bid } : {};
    case 'script-writing':
    case 'image-prompting': {
      if (!bid) return {};
      const full = (masterConfig(id).briefs || []).find((b) => b.id === bid);
      return { brief: full || brief };
    }
    case 'cybersecurity':
    case 'system-design':
    case 'devops-infra':
    case 'mlops':
    case 'design-systems':
    case 'frontend-architecture':
    case 'database-design':
    case 'api-security':
    case 'cloud-architecture':
    case 'agent-orchestration':
      return bid ? { briefId: bid } : {};
    case 'qa-testing':
      return bid ? { fixture: bid } : {};
    default:
      return {};
  }
}

/** Normalise any checker result to the shared ScoreResult shape (types.ts). Never trusts types blindly. */
export function normalise(raw, ms) {
  const checks = Array.isArray(raw?.checks) ? raw.checks.map((c) => ({
    id: String(c?.id ?? ''),
    group: c?.group === 'held-out' ? 'held-out' : 'taught',
    label: String(c?.label ?? c?.id ?? ''),
    pass: c?.pass === true,
    detail: String(c?.detail ?? '').slice(0, 2000),
  })) : [];
  const pct = (arr) => (arr.length ? Math.round((100 * arr.filter((c) => c.pass).length) / arr.length) : 0);
  const num = (v, fb) => (Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : fb);
  return {
    score: num(raw?.score, pct(checks)),
    taught: num(raw?.taught, pct(checks.filter((c) => c.group === 'taught'))),
    heldOut: num(raw?.heldOut, pct(checks.filter((c) => c.group === 'held-out'))),
    passed: checks.filter((c) => c.pass).length,
    total: checks.length,
    checks,
    ms,
  };
}

/** Who caused an error: 'platform' (the scorer could not do its job) or 'submission' (the agent's content did it). */
export const FAULTS = Object.freeze(['platform', 'submission']);
export const asFault = (f) => (f === 'submission' ? 'submission' : 'platform');

/** An unscored result. fault defaults to 'platform': only evidence about the content makes an error the agent's. */
export function failure(error, ms = 0, fault = 'platform') {
  return { score: 0, taught: 0, heldOut: 0, passed: 0, total: 0, checks: [], error: String(error).slice(0, 500), fault: asFault(fault), ms };
}

/**
 * MASTERS_DISABLED (comma list of further masters to switch off). In production qa-testing is ALWAYS off, whatever
 * MASTERS_DISABLED says, unless QA_ENABLED=true is set explicitly: a test file can read the module under test and
 * detect mutants without testing anything (apps/scorer/SECURITY.md, residual risk "QA mutants"). Likewise
 * game-building is ALWAYS off in production unless GAME_ENABLED=true: the game state and score are reported by the
 * agent's own page and can be forged (SECURITY.md, "Do not back certificates with game-building"). Only the exact
 * value 'true' of the dedicated flag re-enables either one; no MASTERS_DISABLED value (empty, other list) does.
 * Outside production nothing is disabled by default. The API mirrors this rule in master-courses/engine.ts.
 */
export function disabledMasters(env = process.env) {
  const set = new Set(String(env.MASTERS_DISABLED ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  if (env.NODE_ENV === 'production') {
    if (env.QA_ENABLED !== 'true') set.add('qa-testing');
    if (env.GAME_ENABLED !== 'true') set.add('game-building');
  }
  return set;
}
