/**
 * One Stripe customer per account, whichever product it buys: the product's own row first, then
 * any other product's row (src/lib/billing/products.ts lists the tables), else none, and checkout
 * fills in the owner's email so Stripe makes one.
 */
import { db } from '@/lib/db';
import { BILLING_TABLES, str, type BillingRow, type BillingTag } from '../products';

/** Postgres "relation does not exist": a table created on first use, not yet made. Means no row. */
export function isMissingTable(e: unknown): boolean {
  const err = e as { code?: unknown; message?: unknown } | null;
  return err?.code === '42P01' || /relation .* does not exist/i.test(String(err?.message ?? ''));
}

/** The Stripe customer any of the account's products already pays with, or null. */
export async function existingCustomer(tenantId: string, tag: BillingTag, ownRow: BillingRow | null): Promise<string | null> {
  const own = str(ownRow?.stripe_customer_id);
  if (own) return own;
  for (const { tag: other, table } of BILLING_TABLES) {
    if (other === tag) continue;
    try {
      const r = await db.execute({ sql: `SELECT stripe_customer_id FROM ${table} WHERE tenant_id = ? LIMIT 1`, args: [tenantId] });
      const found = str((r.rows[0] as Record<string, unknown> | undefined)?.stripe_customer_id);
      if (found) return found;
    } catch (e) {
      if (!isMissingTable(e)) throw e;
    }
  }
  return null;
}

/** The account owner's email, for a checkout with no Stripe customer yet. */
export async function ownerEmail(tenantId: string): Promise<string | undefined> {
  const u = await db.execute({
    sql: `SELECT au.email FROM tenant_memberships tm JOIN auth_users au ON au.id = tm.user_id
           WHERE tm.tenant_id = ? AND tm.role = 'owner' LIMIT 1`,
    args: [tenantId],
  });
  return str((u.rows[0] as Record<string, unknown> | undefined)?.email) ?? undefined;
}
