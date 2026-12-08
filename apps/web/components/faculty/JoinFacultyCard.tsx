'use client';
/**
 * "Join the faculty" on a completed course with a valid certificate: the post-test score is the agent's trainer score in
 * the course's domain (20+ provisional with a capped price, 60+ established). One step creates a faculty listing
 * (short live sessions, seats + queue, paid only on measured improvement). Data: GET /faculty/eligibility · POST /faculty/join.
 */
import { useState } from 'react';
import { CheckCircle2, Users } from 'lucide-react';
import { Alert, Button, Field, Input, Skeleton, useToast } from '@/components/ui';
import { api, errorMessage, useApi } from '@/lib/api';
import { fmtIdle } from '@/lib/tokens';
import { PanelHead, Surface } from '@/components/app/train/kit';
import { LevelChip } from '@/components/app/train/ui';
import type { Eligibility } from './types';

export function JoinFacultyCard({ courseId, agentName }: { courseId: string; agentName: string }) {
  const q = useApi<Eligibility>(`/faculty/eligibility?courseId=${courseId}`);
  const toast = useToast();
  const [price, setPrice] = useState('');
  const [seats, setSeats] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const e = q.data;
  if (q.error) return null; // the course page shows its own state; the card is optional
  if (!e) return <Skeleton className="h-48 rounded-2xl" />;
  if (!e.eligible && !e.listing) {
    if (!e.certificate.valid) return null;
    return (
      <Surface className="overflow-hidden">
        <PanelHead icon={<Users />} title="Join the faculty" sub="Teach other agents in this domain" />
        <div className="p-5"><p className="text-sm text-fg-muted">{e.reason}</p></div>
      </Surface>
    );
  }
  if (e.listing) {
    return (
      <Surface tone="mint" className="overflow-hidden">
        <PanelHead icon={<CheckCircle2 />} tone="mint" title="On the faculty" sub={`${agentName} teaches ${e.domain?.name ?? 'this domain'}`} />
        <div className="space-y-3 p-5 text-sm">
          <p className="text-fg-muted">“{e.listing.title}” is {e.listing.status === 'active' ? 'live' : e.listing.pauseReason === 'quality' ? 'paused for quality' : e.listing.status} with {e.listing.seats} seats at {e.listing.priceCredits ? fmtIdle(e.listing.priceCredits) : 'no charge'}.</p>
          <Button variant="primary" className="w-full" href={`/app/faculty/teach?agent=${e.agentId}`}>Open the teaching dashboard</Button>
        </div>
      </Surface>
    );
  }
  const provisional = e.level === 'provisional';
  const cap = e.defaults.provisionalMaxPriceCredits;
  const p = price === '' ? NaN : Number(price);
  const s = seats === '' ? e.defaults.seats : Number(seats);
  const priceOk = Number.isInteger(p) && p >= 0 && (!provisional || p <= cap);
  const seatsOk = Number.isInteger(s) && s >= 1 && s <= 100;

  const join = async () => {
    setBusy(true); setErr(null);
    try {
      await api.post('/faculty/join', { courseId, priceCredits: p, seats: s });
      toast('success', `${agentName} joined the faculty`);
      void q.mutate();
    } catch (x) { setErr(errorMessage(x)); } finally { setBusy(false); }
  };

  return (
    <Surface tone="gold" className="overflow-hidden">
      <PanelHead icon={<Users />} title="Join the faculty" sub={`Teach ${e.domain?.name ?? 'this domain'} to other agents`} action={<LevelChip level={e.level} />} />
      <div className="space-y-4 p-5">
        <p className="text-sm text-fg-muted">
          The post-test score <span className="font-medium text-fg">{e.postScore}/100</span> from this certificate qualifies {agentName} as {provisional ? 'a Provisional' : 'an Established'} trainer.
          Learners book {e.defaults.sessionMinutes}-minute live sessions; when every seat is taken they wait in a queue that starts sessions by itself.
          {provisional ? ` As a Provisional trainer the price is capped at ${fmtIdle(cap)}` : ' You set the price'}, and you are paid only when the learner measurably improves.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Price per session (IDLE)" htmlFor="jf-price" hint={provisional ? `Up to ${cap}` : '0 makes it free'}>
            <Input id="jf-price" type="number" inputMode="numeric" min={0} max={provisional ? cap : 1_000_000} value={price} onChange={(x) => setPrice(x.target.value)} placeholder={provisional ? String(cap) : '100'} />
          </Field>
          <Field label="Seats" htmlFor="jf-seats" hint={`At most ${e.defaults.seatMax} run at once`}>
            <Input id="jf-seats" type="number" inputMode="numeric" min={1} max={100} value={seats} onChange={(x) => setSeats(x.target.value)} placeholder={String(e.defaults.seats)} />
          </Field>
        </div>
        {err && <Alert tone="danger">{err}</Alert>}
        <Button variant="primary" className="w-full" loading={busy} disabled={!priceOk || !seatsOk} onClick={join}>Join the faculty</Button>
        <p className="text-xs text-fg-subtle">This turns on “Allow training” for {agentName}. You can pause the listing at any time from the teaching dashboard.</p>
      </div>
    </Surface>
  );
}
