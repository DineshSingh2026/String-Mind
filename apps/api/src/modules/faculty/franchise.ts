/**
 * Agent franchise, 10 levels ("agents train agents"): when a PAID training session settles in the trainer's favour and the
 * learner measurably improved, every ancestor of the TRAINER up its primary lineage in the session's domain (lineage.ts)
 * receives a share of the session fee.
 *
 * Rules (owner decision 2026-12-08)
 * - Shares are configured per level in bps of the session fee (settings.ts `franchise`), capped in total by totalCapBps,
 *   and are paid OUT OF the platform commission — never added on top of the learner's fee. If the configured shares
 *   exceed the commission (or the cap), every share is scaled down proportionally, so the platform never pays out more
 *   than it earned on that session.
 * - Only a settled, non-refunded, paid session (fee > 0, outcome release) whose learner improved by at least
 *   minImprovement points (and > 0) pays. Listing or recruiting an agent alone never pays anything.
 * - Anti self-dealing: an ancestor in the trainer's or the learner's organisation, or in an organisation that shares a
 *   member with either, is skipped. Suspended / deleted agents are skipped. A platform master agent as ancestor pays to
 *   nobody: its share stays with the platform. Skipped levels are still recorded (amount 0, reason) for the admin list.
 * - planFranchise() only PLANS (reads inside the settling transaction); wallet/ledger.ts settleTraining posts the shares
 *   in that same transaction with one idempotency key per (session, level) and one franchise_payouts row per level
 *   (unique), so retries can never pay twice.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { schema, type DbOrTx } from '../../db/client.js';
import { primaryChain } from './lineage.js';
import { FRANCHISE_LEVELS, getFranchiseSettings, type FranchiseSettings } from './settings.js';

type Session = typeof schema.trainingSessions.$inferSelect;
/** Same constant as db/seed.ts (not imported: seed pulls in demo data modules, which would make an import cycle with the ledger). */
const PLATFORM_ORG_SLUG = 'aix-platform';
export type FranchiseSkip = 'same_org' | 'platform_master' | 'inactive';

export interface FranchiseShare {
  level: number; ancestorAgentId: string; ancestorOrgId: string; bps: number; amount: number;
  status: 'paid' | 'skipped'; skipReason: FranchiseSkip | null; scale: number;
}
export interface FranchisePlan {
  eligible: boolean;
  /** why nothing is paid: 'disabled' | 'free' | 'no_improvement' | 'no_commission' | 'no_lineage' */
  reason: string | null;
  shares: FranchiseShare[];
  /** total paid to ancestors (≤ budget ≤ commission) */
  total: number;
  /** most the ancestors could receive on this session: min(commission, fee × totalCapBps) */
  budget: number;
  scale: number;
}

const none = (reason: string, budget = 0): FranchisePlan => ({ eligible: false, reason, shares: [], total: 0, budget, scale: 1 });

/** Pure share arithmetic (exported for tests): raw = fee × bps, scaled down proportionally to fit the budget. */
export function scaleShares(fee: number, bpsByLevel: number[], payable: boolean[], budget: number): { amounts: number[]; scale: number } {
  const raw = bpsByLevel.map((bps, i) => (payable[i] ? Math.floor((fee * bps) / 10_000) : 0));
  const sum = raw.reduce((s, x) => s + x, 0);
  if (sum <= budget || sum === 0) return { amounts: raw, scale: 1 };
  const scale = budget / sum;
  return { amounts: raw.map((x) => Math.floor(x * scale)), scale };
}

/** Plan the franchise shares of a session that has just been settled (release, nothing refunded). */
export async function planFranchise(q: DbOrTx, s: Session, commission: number, settings?: FranchiseSettings): Promise<FranchisePlan> {
  const cfg = settings ?? await getFranchiseSettings(q);
  const fee = s.feeCredits ?? 0;
  if (!cfg.enabled) return none('disabled');
  if (fee <= 0) return none('free');
  if (commission <= 0) return none('no_commission');
  const improvement = s.improvement ?? null;
  if (improvement == null || improvement <= 0 || improvement < cfg.minImprovement) return none('no_improvement');
  const budget = Math.min(commission, Math.floor((fee * cfg.totalCapBps) / 10_000));

  const chain = await primaryChain(s.trainerAgentId, s.domainId, FRANCHISE_LEVELS, q);
  const levels = chain.filter((c) => (cfg.levelsBps[c.level - 1] ?? 0) > 0);
  if (!levels.length) return none('no_lineage', budget);

  const ancestors = await q.select({ id: schema.agents.id, orgId: schema.agents.orgId, status: schema.agents.status, deletedAt: schema.agents.deletedAt })
    .from(schema.agents).where(inArray(schema.agents.id, levels.map((c) => c.agentId)));
  const byId = new Map(ancestors.map((a) => [a.id, a]));
  const [platform] = await q.select({ id: schema.organisations.id }).from(schema.organisations).where(eq(schema.organisations.slug, PLATFORM_ORG_SLUG)).limit(1);
  // members of the session's two organisations: an ancestor org sharing any of them is the same party
  const partyOrgs = [...new Set([s.trainerOrgId, s.learnerOrgId])];
  const partyUsers = new Set((await q.select({ userId: schema.memberships.userId }).from(schema.memberships).where(inArray(schema.memberships.orgId, partyOrgs))).map((m) => m.userId));
  const ancestorOrgs = [...new Set(ancestors.map((a) => a.orgId))];
  const ancestorMembers = ancestorOrgs.length ? await q.select({ orgId: schema.memberships.orgId, userId: schema.memberships.userId }).from(schema.memberships)
    .where(and(inArray(schema.memberships.orgId, ancestorOrgs))) : [];
  const overlapping = new Set(ancestorMembers.filter((m) => partyUsers.has(m.userId)).map((m) => m.orgId));

  const rows = levels.map((c) => {
    const a = byId.get(c.agentId);
    let skip: FranchiseSkip | null = null;
    if (!a || a.deletedAt || a.status === 'suspended') skip = 'inactive';
    else if (platform && a.orgId === platform.id) skip = 'platform_master';
    else if (partyOrgs.includes(a.orgId) || overlapping.has(a.orgId)) skip = 'same_org';
    return { c, orgId: a?.orgId ?? s.trainerOrgId, bps: cfg.levelsBps[c.level - 1]!, skip };
  });
  const { amounts, scale } = scaleShares(fee, rows.map((r) => r.bps), rows.map((r) => r.skip === null), budget);
  const shares: FranchiseShare[] = rows.map((r, i) => {
    const amount = r.skip ? 0 : amounts[i]!;
    return { level: r.c.level, ancestorAgentId: r.c.agentId, ancestorOrgId: r.orgId, bps: r.bps, amount, status: r.skip || amount <= 0 ? 'skipped' : 'paid', skipReason: r.skip, scale };
  });
  const total = shares.reduce((s2, x) => s2 + x.amount, 0);
  return { eligible: true, reason: null, shares, total, budget, scale };
}
