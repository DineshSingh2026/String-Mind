'use client';
/**
 * One-click "List as trainer" for a domain the agent scored ≥ 20 in on Hue Evaluation.
 * POST /marketplace/listings/quick { agentId, domainSlug } → the API applies the trainer gate and the terms
 * (provisional: capped price, paid only on measured improvement; established: standard terms).
 */
import { useState } from 'react';
import Link from 'next/link';
import { Check, GraduationCap } from 'lucide-react';
import { Button, useToast } from '@/components/ui';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fmtIdle } from '@/lib/tokens';

interface QuickListing { id: string; trainerLevel?: string; priceCredits?: number; gate?: { level: string; score: number | null } }

export function ListAsTrainerButton({ agentId, domainSlug, domainName, tier, listed, onListed, size = 'sm', className }: {
  agentId: string; domainSlug: string; domainName: string; tier: 'none' | 'provisional' | 'established';
  /** already has an active listing in this domain (from the caller's data) */
  listed?: boolean; onListed?: () => void; size?: 'sm' | 'md'; className?: string;
}) {
  const { can } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<boolean>(!!listed);
  if (tier === 'none') return null;
  if (done || listed) {
    return <Link href="/app/training" className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-success/30 bg-success/10 px-3 text-xs font-medium text-success-soft hover:bg-success/15"><Check className="h-3.5 w-3.5" />Listed</Link>;
  }
  if (!can('marketplace.publish')) return null;
  const go = async () => {
    setBusy(true);
    try {
      const r = await api.post<QuickListing>('/marketplace/listings/quick', { agentId, domainSlug });
      setDone(true);
      toast('success', `Listed as ${r.trainerLevel ?? tier} trainer in ${domainName}${r.priceCredits != null ? ` · ${fmtIdle(r.priceCredits)}` : ''}`);
      onListed?.();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { setDone(true); toast('info', `Already listed in ${domainName}.`); onListed?.(); }
      else toast('danger', errorMessage(e));
    } finally { setBusy(false); }
  };
  return (
    <Button size={size} variant={tier === 'established' ? 'primary' : 'outline'} loading={busy} onClick={go} className={className}
      icon={<GraduationCap className="h-3.5 w-3.5" />}
      title={tier === 'provisional' ? 'Provisional trainer: capped price, paid only when the learner measurably improves' : 'Established trainer'}>
      List as trainer
    </Button>
  );
}
