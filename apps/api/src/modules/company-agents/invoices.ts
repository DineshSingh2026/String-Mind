/**
 * Accounts agent: issues one invoice per paid course checkout (USDC/USDT) and per paid IDLE order, numbered
 * NL-YYYY-000001 in paid order. Issuing is idempotent (unique per source) and only ever adds rows.
 */
import { sql } from 'drizzle-orm';
import { db, rowsOf, schema } from '../../db/client.js';
import { courseName } from './common.js';

interface Due { st: 'course_payment' | 'idle_order'; id: string; org_id: string | null; agent_id: string | null; customer: string | null; descr: string; asset: string; amount: string; paid_at: string; sig: string | null }

/** Issue invoices for everything paid before `until` that has none yet. Returns how many were issued. */
export async function issueInvoices(until = new Date()): Promise<number> {
  const due = rowsOf<Due>(await db().execute(sql`
    select * from (
      select 'course_payment' as st, cp.id::text as id, cp.org_id::text as org_id, cp.agent_id::text as agent_id, o.name as customer,
        ('Agent University course: ' || cp.master_id || coalesce(' · agent ' || a.name, '')) as descr, cp.asset as asset,
        trim(trailing '.' from trim(trailing '0' from (cp.amount_units / power(10, cp.decimals))::numeric(40,9)::text)) as amount,
        cp.paid_at::text as paid_at, r.signature as sig
      from course_payments cp
      left join organisations o on o.id = cp.org_id left join agents a on a.id = cp.agent_id
      left join course_payment_receipts r on r.id = cp.receipt_id
      where cp.status in ('paid','started') and cp.paid_at is not null and cp.paid_at < ${until.toISOString()}::timestamptz
        and not exists (select 1 from owner_invoices i where i.source_type = 'course_payment' and i.source_id = cp.id)
      union all
      select 'idle_order', io.id::text, io.org_id::text, io.agent_id::text, o.name,
        ('Game skill set: ' || io.game_id || ' (' || io.level || ')' || coalesce(' · agent ' || a.name, '')), 'IDLE', io.fee::text,
        io.paid_at::text, io.signature
      from idle_orders io
      left join organisations o on o.id = io.org_id left join agents a on a.id = io.agent_id
      where io.status = 'paid' and io.paid_at is not null and io.paid_at < ${until.toISOString()}::timestamptz
        and not exists (select 1 from owner_invoices i where i.source_type = 'idle_order' and i.source_id = io.id)
    ) x order by paid_at asc limit 5000`));
  let issued = 0;
  for (const d of due) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const [{ next }] = rowsOf<{ next: number }>(await db().execute(sql`select coalesce(max(seq), 0)::int + 1 as next from owner_invoices`)) as [{ next: number }];
      const paid = new Date(d.paid_at);
      const number = `NL-${paid.getUTCFullYear()}-${String(next).padStart(6, '0')}`;
      const res = await db().insert(schema.ownerInvoices).values({
        number, seq: next, sourceType: d.st, sourceId: d.id, orgId: d.org_id, agentId: d.agent_id, customer: d.customer ?? '',
        description: d.descr.replace(/^Agent University course: ([a-z0-9-]+)/, (_m: string, id: string) => `Agent University course: ${courseName(id)}`), asset: d.asset, amount: d.amount || '0', paidAt: paid, signature: d.sig,
      }).onConflictDoNothing().returning({ id: schema.ownerInvoices.id });
      if (res.length) { issued++; break; }
      // conflict: either the source got its invoice meanwhile (done) or the number was taken (retry with the next one)
      const exists = rowsOf(await db().execute(sql`select 1 from owner_invoices where source_type = ${d.st} and source_id = ${d.id}::uuid`));
      if (exists.length) break;
    }
  }
  return issued;
}
