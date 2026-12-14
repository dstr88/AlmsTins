import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { BILLING_TABLES, hasOpenSubscription } from '../../src/lib/billing/products';
import { portalKey } from '../../src/lib/billing/server/portal';
import { trackerPrices } from '../../src/lib/billing/server/tracker';

/**
 * The shared billing core (src/lib/billing/, Dec 9, 2026, plan file claudeAgenticsStripe-plan.html)
 * and the tracker on it. Receivables' own behaviour is pinned unchanged in
 * tests/receivables/billing.test.ts. Pinned here, for the tracker:
 *   - a second checkout is refused while a subscription Stripe may still bill is open, so a
 *     plan switch can no longer start a second subscription and bill both;
 *   - checkout refuses the demo and an unconfirmed email, keeps the promotion code box, and
 *     reuses a Stripe customer the account already pays Receivables with;
 *   - the billing page uses the tracker's own setup (move between its prices; cheaper or shorter
 *     at period end), not Stripe's default, and needs a subscription;
 *   - the billing page's plan buttons go to Stripe's billing page once subscribed, and nothing
 *     raises a browser alert.
 *
 * No database, no network, no secrets. Every id, price and address is invented.
 */

const A = 'tenant-a';

const st = vi.hoisted(() => ({
  sql: [] as Array<{ sql: string; args: unknown[] }>,
  /** the tracker's subscriptions row */
  row: null as Record<string, unknown> | null,
  rcvCustomer: null as string | null,
  rcvTableMissing: false,
  cache: {} as Record<string, unknown>,
  signedIn: { tenantId: 'tenant-a', isDemo: false } as { tenantId: string; isDemo: boolean } | null,
  verified: true,
}));

const stripeMock = vi.hoisted(() => ({
  createSession: vi.fn(async (_p: Record<string, any>) => ({ url: 'https://checkout.stripe.test/s' })),
  portalSession: vi.fn(async (_p: Record<string, any>) => ({ url: 'https://billing.stripe.test/p' })),
  portalConfig: vi.fn(async (_p: Record<string, any>) => ({ id: 'bpc_tracker' })),
  priceRetrieve: vi.fn(async (id: string) => ({ id, product: id.includes('pro') ? 'prod_pro' : 'prod_starter' })),
}));

vi.mock('@/lib/stripe', () => ({
  stripe: {
    customers: { retrieve: async (id: string) => ({ id }) },
    checkout: { sessions: { create: stripeMock.createSession } },
    billingPortal: { sessions: { create: stripeMock.portalSession }, configurations: { create: stripeMock.portalConfig } },
    prices: { retrieve: stripeMock.priceRetrieve },
  },
  PRICE_TO_PLAN: {
    price_starter_m: 'starter', price_starter_y: 'starter', price_pro_m: 'pro', price_pro_y: 'pro',
    // An unset env var leaves the key "undefined": not a price.
    undefined: 'unlimited',
  },
}));

vi.mock('@/lib/db', () => ({
  db: {
    execute: async (stmt: { sql: string; args?: unknown[] }) => {
      const sql = stmt.sql.replace(/\s+/g, ' ').trim();
      const args = stmt.args ?? [];
      st.sql.push({ sql, args });
      if (sql === 'SELECT status, stripe_customer_id, stripe_subscription_id FROM subscriptions WHERE tenant_id = ? LIMIT 1') {
        return { rows: st.row ? [st.row] : [], rowsAffected: 0 };
      }
      if (sql === 'SELECT stripe_customer_id FROM agentics_subscriptions WHERE tenant_id = ? LIMIT 1') return { rows: [], rowsAffected: 0 };
      if (sql === 'SELECT stripe_customer_id FROM verify_subscriptions WHERE tenant_id = ? LIMIT 1') return { rows: [], rowsAffected: 0 };
      if (sql === 'SELECT stripe_customer_id FROM receivables_subscriptions WHERE tenant_id = ? LIMIT 1') {
        if (st.rcvTableMissing) throw Object.assign(new Error('relation "receivables_subscriptions" does not exist'), { code: '42P01' });
        return { rows: st.rcvCustomer ? [{ stripe_customer_id: st.rcvCustomer }] : [], rowsAffected: 0 };
      }
      if (sql.startsWith('SELECT au.email FROM tenant_memberships tm')) return { rows: [{ email: 'buyer@example.test' }], rowsAffected: 0 };
      if (sql.startsWith('SELECT value_json, expires_at, updated_at FROM cache')) {
        const v = st.cache[String(args[0])];
        return { rows: v === undefined ? [] : [{ value_json: JSON.stringify(v), expires_at: null, updated_at: null }], rowsAffected: 0 };
      }
      if (sql.startsWith('INSERT INTO cache')) { st.cache[String(args[0])] = JSON.parse(String(args[1])); return { rows: [], rowsAffected: 1 }; }
      throw new Error(`unexpected statement: ${sql}`);
    },
  },
}));

vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => st.signedIn }));
vi.mock('@/lib/authSession', () => ({ getAuthSession: async () => ({ user: { id: 'user-a' } }) }));
vi.mock('@/lib/sessionGate', () => ({ isVerifiedUser: async () => st.verified }));

import { POST as checkout } from '../../src/pages/api/billing/checkout';
import { POST as portal } from '../../src/pages/api/billing/portal';

const post = (h: typeof checkout, path: string, body?: unknown) =>
  h({
    request: new Request(`https://app.test${path}`, {
      method: 'POST',
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    }),
  } as unknown as Parameters<typeof checkout>[0]);

const buy = (priceId = 'price_pro_m') => post(checkout, '/api/billing/checkout', { priceId });
const manage = () => post(portal, '/api/billing/portal');

const error = vi.spyOn(console, 'error').mockImplementation(() => {});

beforeEach(() => {
  st.sql = [];
  st.row = null;
  st.rcvCustomer = null;
  st.rcvTableMissing = false;
  st.cache = {};
  st.signedIn = { tenantId: A, isDemo: false };
  st.verified = true;
  for (const fn of Object.values(stripeMock)) fn.mockClear();
  vi.stubEnv('AUTH_URL', 'https://app.test'); // Stripe's return addresses use the site's own address
});
afterAll(() => error.mockRestore());

describe('the shared rules', () => {
  it('lists every product table, the tracker\'s first', () => {
    expect(BILLING_TABLES.map((t) => t.table)).toEqual(['subscriptions', 'receivables_subscriptions', 'agentics_subscriptions', 'verify_subscriptions']);
  });

  it('an open subscription is a named one Stripe may still bill; a free row or a canceled one is not', () => {
    expect(hasOpenSubscription(null)).toBe(false);
    expect(hasOpenSubscription({ status: 'active', stripe_subscription_id: null })).toBe(false);
    expect(hasOpenSubscription({ status: 'canceled', stripe_subscription_id: 'sub' })).toBe(false);
    for (const status of ['active', 'trialing', 'past_due', 'unpaid', 'incomplete']) {
      expect(hasOpenSubscription({ status, stripe_subscription_id: 'sub' })).toBe(true);
    }
  });

  it('the tracker sells only its set prices, never the key an unset env var leaves', () => {
    expect(trackerPrices({ b: 'pro', a: 'starter', undefined: 'pro', '': 'starter' })).toEqual(['a', 'b']);
  });

  it('a billing-page setup is remembered per product and price list', () => {
    expect(portalKey({ key: 'stripe:portal:receivables:v2', prices: ['price_r'] })).toBe('stripe:portal:receivables:v2:price_r');
  });
});

describe('tracker checkout', () => {
  it('refuses a second checkout while a subscription is open: a plan switch goes through Stripe\'s billing page', async () => {
    st.row = { status: 'active', stripe_customer_id: 'cus_a', stripe_subscription_id: 'sub_starter' };
    const res = await buy();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: 'already_subscribed' });
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });

  it('a canceled subscription buys again, on the same customer', async () => {
    st.row = { status: 'canceled', stripe_customer_id: 'cus_a', stripe_subscription_id: null };
    expect((await buy()).status).toBe(200);
    const p = stripeMock.createSession.mock.calls[0][0];
    expect(p.customer).toBe('cus_a');
    expect(p.customer_email).toBeUndefined();
  });

  it('keeps the promotion code box and lands back on the billing page', async () => {
    await buy('price_starter_y');
    const p = stripeMock.createSession.mock.calls[0][0];
    expect(p.allow_promotion_codes).toBe(true);
    expect(p.line_items).toEqual([{ price: 'price_starter_y', quantity: 1 }]);
    expect(p.success_url).toBe('https://app.test/dashboard/billing?success=1');
    expect(p.cancel_url).toBe('https://app.test/dashboard/billing?cancelled=1');
  });

  it('reuses the Stripe customer the account already pays Receivables with', async () => {
    st.rcvCustomer = 'cus_receivables';
    await buy();
    expect(stripeMock.createSession.mock.calls[0][0].customer).toBe('cus_receivables');
  });

  it('an account that never opened Receivables (no table yet) still buys, with its email', async () => {
    st.rcvTableMissing = true;
    expect((await buy()).status).toBe(200);
    expect(stripeMock.createSession.mock.calls[0][0].customer_email).toBe('buyer@example.test');
  });

  it('refuses the demo and an unconfirmed email', async () => {
    st.signedIn = { tenantId: A, isDemo: true };
    expect((await buy()).status).toBe(403);
    st.signedIn = { tenantId: A, isDemo: false };
    st.verified = false;
    expect((await buy()).status).toBe(403);
    expect(await (await buy()).json()).toEqual({ ok: false, error: 'email_unverified' });
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });
});

describe('the tracker\'s billing page', () => {
  it('needs a subscription', async () => {
    const res = await manage();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: 'no_subscription' });
    expect(stripeMock.portalSession).not.toHaveBeenCalled();
  });

  it('uses the tracker\'s own setup: move between its prices, cheaper or shorter at period end; set up once', async () => {
    st.row = { status: 'active', stripe_customer_id: 'cus_a', stripe_subscription_id: 'sub_a' };
    const res = await manage();
    expect(await res.json()).toEqual({ ok: true, url: 'https://billing.stripe.test/p' });
    const cfg = stripeMock.portalConfig.mock.calls[0][0];
    expect(cfg.features.subscription_update).toEqual({
      enabled: true,
      default_allowed_updates: ['price'],
      products: [
        { product: 'prod_pro', prices: ['price_pro_m', 'price_pro_y'] },
        { product: 'prod_starter', prices: ['price_starter_m', 'price_starter_y'] },
      ],
      proration_behavior: 'always_invoice',
      schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }, { type: 'shortening_interval' }] },
    });
    expect(cfg.features.subscription_cancel).toEqual({ enabled: true, mode: 'at_period_end' });
    expect(stripeMock.portalSession.mock.calls[0][0]).toEqual({
      customer: 'cus_a', configuration: 'bpc_tracker', return_url: 'https://app.test/dashboard/billing',
    });

    await manage();
    expect(stripeMock.portalConfig).toHaveBeenCalledTimes(1);
  });
});

describe('the billing pages in the browser', () => {
  const page = readFileSync('src/pages/dashboard/billing.astro', 'utf8');

  it('sends a subscribed account\'s plan buttons to Stripe\'s billing page, not a second checkout', () => {
    expect(page).toContain("const planAction = hasOpenSubscription(sub) ? 'portal' : 'checkout';");
    expect(page).toMatch(/trackerPlanCards\(\{ currentId: currentPlan\.id, action: planAction,/);
    // The cards and the shared page's script do the rest (tests/billing/planPage.test.ts).
    expect(readFileSync('src/components/billing/PlanPage/planPage.client.ts', 'utf8')).toContain("if (btn.dataset.planAction === 'portal')");
  });

  it('every billing button uses the shared helper and none raises an alert', () => {
    for (const f of ['src/components/billing/PlanPage/planPage.client.ts', 'src/components/receivables/PlanLine/planLine.client.ts']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toContain("from '@/lib/billing/goToStripe'");
      expect(src, f).not.toMatch(/\balert\(/);
    }
  });
});
