/**
 * agentics_subscriptions: the Agentics plan an account is on, in a table of Agentics' own. Never
 * the tracker's `subscriptions` row: a tracker plan unlocks nothing in the Vault and an Agentics
 * plan unlocks nothing in the tracker.
 *
 * No row, or plan 'free', is the Free plan. The webhook writes the row when a checkout completes
 * and keeps it in step with the Stripe subscription (src/lib/billing/server/agentics.ts). Created
 * on first use; the row-level policy and foreign key are applied by hand
 * (src/scripts/sql/20261210_agentics_subscriptions.sql).
 */
import { db } from '@/lib/db';
import type { AgenticsPaidSizeId } from './plans';

export const CREATE_AGENTICS_SUBSCRIPTIONS = `
  CREATE TABLE IF NOT EXISTS agentics_subscriptions (
    tenant_id               TEXT NOT NULL PRIMARY KEY,
    plan                    TEXT NOT NULL DEFAULT 'free',
    status                  TEXT NOT NULL DEFAULT 'active',
    stripe_customer_id      TEXT,
    stripe_subscription_id  TEXT,
    stripe_price_id         TEXT,
    current_period_end      TEXT,
    cancel_at_period_end    INTEGER NOT NULL DEFAULT 0,
    created_at              TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')),
    updated_at              TEXT
  )
`;

let ensurePromise: Promise<void> | null = null;

/** Creates the table once per process; a failed attempt is tried again on the next call. */
export function ensureAgenticsSubscriptions(): Promise<void> {
  if (!ensurePromise) {
    const run = db.execute({ sql: CREATE_AGENTICS_SUBSCRIPTIONS, args: [] }).then(() => undefined);
    ensurePromise = run;
    run.catch(() => { if (ensurePromise === run) ensurePromise = null; });
  }
  return ensurePromise;
}

export interface AgenticsRow {
  plan?: unknown;
  status?: unknown;
  stripe_customer_id?: unknown;
  stripe_subscription_id?: unknown;
}

export async function readAgenticsRow(tenantId: string): Promise<AgenticsRow | null> {
  await ensureAgenticsSubscriptions();
  const r = await db.execute({
    sql: `SELECT plan, status, stripe_customer_id, stripe_subscription_id FROM agentics_subscriptions WHERE tenant_id = ? LIMIT 1`,
    args: [tenantId],
  });
  return (r.rows[0] as AgenticsRow | undefined) ?? null;
}

/** Stripe statuses under which a paid size holds. Past due or unpaid falls back to Free. */
const LIVE_STATUSES = new Set(['active', 'trialing']);

/** The paid size a row holds now, or null for Free. */
export function paidSizeOf(row: AgenticsRow | null): AgenticsPaidSizeId | null {
  if (!row || !LIVE_STATUSES.has(String(row.status ?? ''))) return null;
  return row.plan === 'wallets20' || row.plan === 'wallets100' ? row.plan : null;
}
