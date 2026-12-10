/**
 * Small readings of Stripe objects and the database that every product's webhook handler needs.
 */
import type Stripe from 'stripe';
import nodemailer from 'nodemailer';
import { db } from '@/lib/db';

/** The price on a subscription's first item. */
export function firstPriceId(subscription: Stripe.Subscription): string | undefined {
  return subscription.items?.data?.[0]?.price?.id;
}

/**
 * The period end as ISO, or null. From API version 2025-03-31 on, which includes the one
 * src/lib/stripe.ts pins, a subscription no longer carries current_period_end; its items do.
 */
export function periodEndIso(subscription: Stripe.Subscription): string | null {
  const legacy = (subscription as { current_period_end?: unknown }).current_period_end;
  const secs = typeof legacy === 'number' ? legacy : subscription.items?.data?.[0]?.current_period_end;
  return typeof secs === 'number' && Number.isFinite(secs) ? new Date(secs * 1000).toISOString() : null;
}

/** Whether the tenant still has members. Account deletion removes them (src/pages/api/account/delete.ts). */
export async function tenantExists(tenantId: string): Promise<boolean> {
  const res = await db.execute({
    sql: `SELECT 1 AS ok FROM tenant_memberships WHERE tenant_id = ? LIMIT 1`,
    args: [tenantId],
  });
  return res.rows.length > 0;
}

/** A plain-text note to the owner. Never throws: a failed note must not fail the webhook. */
export async function ownerMail(subject: string, lines: string[]): Promise<void> {
  try {
    const server = process.env.EMAIL_SERVER;
    const from = process.env.EMAIL_FROM;
    if (!server || !from) return;
    await nodemailer.createTransport(server).sendMail({
      to: process.env.OWNER_ALERT_EMAIL || 'donnie@almstins.com',
      from,
      subject,
      text: lines.join('\n'),
    });
  } catch (err) {
    console.error('[webhook] owner email failed:', err);
  }
}
