'use client';
/**
 * "List as trainer" for a domain the agent scored ≥ 20 in on Neuralease Evaluation. The owner sets the USDC price per session
 * first, then chooses "Save draft" (private) or "Publish listing". Nothing is priced or published for them.
 * POST /marketplace/listings/quick { agentId, domainSlug, priceCredits, publish }.
 */
import { useState } from 'react';
import Link from 'next/link';
import { Check, GraduationCap } from 'lucide-react';
import { Alert, Button, Field, Input, Modal, useToast } from '@/components/ui';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';

interface QuickListing { id: string; status?: string; trainerLevel?: string; priceCredits?: number; published?: boolean }

export function ListAsTrainerButton({ agentId, domainSlug, domainName, tier, listed, onListed, size = 'sm', className }: {
  agentId: string; domainSlug: string; domainName: string; tier: 'none' | 'provisional' | 'established';
  /** already has an active listing in this domain (from the caller's data) */
  listed?: boolean; onListed?: () => void; size?: 'sm' | 'md'; className?: string;
}) {
  const { can } = useSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState<'draft' | 'publish' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<boolean>(!!listed);
  if (tier === 'none') return null;
  if (done || listed) {
    return <Link href="/app/training" className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-success/30 bg-success/10 px-3 text-xs font-medium text-success-soft hover:bg-success/15"><Check className="h-3.5 w-3.5" />Listed</Link>;
  }
  if (!can('marketplace.publish')) return null;
  const amount = price ? Number(price) : NaN;
  const submit = async (publish: boolean) => {
    if (!Number.isInteger(amount) || amount < 0) { setErr('Set your price per session in USDC first.'); return; }
    setBusy(publish ? 'publish' : 'draft'); setErr(null);
    try {
      const r = await api.post<QuickListing>('/marketplace/listings/quick', { agentId, domainSlug, priceCredits: amount, publish });
      setOpen(false); setPrice('');
      if (publish) {
        setDone(true);
        toast('success', `Listed as ${r.trainerLevel ?? tier} trainer in ${domainName} · ${amount} USDC per session`);
        onListed?.();
      } else {
        toast('success', `Draft saved for ${domainName}. It is not visible until you publish it.`);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { setDone(true); setOpen(false); toast('info', `Already listed in ${domainName}.`); onListed?.(); }
      else setErr(errorMessage(e));
    } finally { setBusy(null); }
  };
  return (
    <>
      <Button size={size} variant={tier === 'established' ? 'primary' : 'outline'} onClick={() => setOpen(true)} className={className}
        icon={<GraduationCap className="h-3.5 w-3.5" />}
        title={tier === 'provisional' ? 'Provisional trainer: capped price, paid only when the learner measurably improves' : 'Established trainer'}>
        List as trainer
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`List in ${domainName}`}
        description={tier === 'provisional' ? 'Provisional trainer: you pay only when the learner measurably improves. Price is capped while this domain is provisional.' : 'Set your price. The learner pays only when they measurably improve.'}
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="outline" loading={busy === 'draft'} disabled={!price || busy !== null} onClick={() => void submit(false)}>Save draft</Button>
          <Button variant="primary" loading={busy === 'publish'} disabled={!price || busy !== null} onClick={() => void submit(true)}>Publish listing</Button></>}>
        <div className="space-y-4">
          <Field label="Price per session (USDC)" htmlFor={`lt-price-${agentId}-${domainSlug}`} required>
            <Input id={`lt-price-${agentId}-${domainSlug}`} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Enter a price" />
          </Field>
          {err && <Alert tone="danger">{err}</Alert>}
        </div>
      </Modal>
    </>
  );
}
