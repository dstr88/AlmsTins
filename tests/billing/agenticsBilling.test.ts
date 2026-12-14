import { OWNER_TENANT_ID } from '../../src/lib/owner';
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import { agenticsPriceFor, agenticsPriceMap, isAgenticsBilling, AGENTICS_BILLING_OPEN } from '../../src/lib/agentVault/billing';
import { paidSizeOf } from '../../src/lib/agentVault/subscriptionStore';
import { AGENTICS_PAID_SIZES } from '../../src/lib/agentVault/plans';
import { planMeterText } from '../../src/components/agentics/PlanMeter';

/**
 * Online billing for the Agentics paid sizes (plan file claudeAgenticsStripe-plan.html, owner
 * decisions Dec 9, 2026): 20 wallets for $99 a month or $990 a year, 100 for $299 a month or
 * $2,990 a year; wallets are a paid size's only limit; no promotion codes; testers first. Pinned:
 *   - the pure rules (which price sells what, whose subscription it is, which row is a paid size);
 *   - the Vault's limits read the account's own Agentics row, never the tracker's;
 *   - checkout picks the price from size and interval, refuses a second subscription and anyone
 *     not a tester while the switch is off; the billing page is Agentics' own;
 *   - the webhook writes only agentics_subscriptions, and a tracker or Receivables event never
 *     reaches it.
 *
 * No database, no network, no secrets. Every id, price and address is invented.
 */

const A = 'tenant-a';
const P = { m20: 'price_ag_20_m', y20: 'price_ag_20_y', m100: 'price_ag_100_m', y100: 'price_ag_100_y' };
const ENV = {
  STRIPE_PRICE_AGENTICS_20: P.m20, STRIPE_PRICE_AGENTICS_20_YEARLY: P.y20,
  STRIPE_PRICE_AGENTICS_100: P.m100, STRIPE_PRICE_AGENTICS_100_YEARLY: P.y100,
};

const st = vi.hoisted(() => ({
  sql: [] as Array<{ sql: string; args: unknown[] }>,
  liveTenants: new Set<string>(),
  /** agentics_subscriptions row for the tenant */
  row: null as Record<string, unknown> | null,
  trackerCustomer: null as string | null,
  cache: {} as Record<string, unknown>,
  event: null as unknown,
  retrieved: null as unknown,
  signedIn: { tenantId: 'tenant-a', isDemo: false } as { tenantId: string; isDemo: boolean } | null,
}));

const stripeMock = vi.hoisted(() => ({
  constructEventAsync: vi.fn(async () => st.event),
  retrieve: vi.fn(async () => st.retrieved),
  cancel: vi.fn(async (id: string) => ({ id, status: 'canceled' })),
  createSession: vi.fn(async (_p: Record<string, any>) => ({ url: 'https://checkout.stripe.test/s' })),
  portalSession: vi.fn(async (_p: Record<string, any>) => ({ url: 'https://billing.stripe.test/p' })),
  portalConfig: vi.fn(async (_p: Record<string, any>) => ({ id: 'bpc_agentics' })),
  priceRetrieve: vi.fn(async (id: string) => ({ id, product: 'prod_agentics' })),
}));

vi.mock('@/lib/stripe', () => ({
  stripe: {
    webhooks: { constructEventAsync: stripeMock.constructEventAsync },
    subscriptions: { retrieve: stripeMock.retrieve, cancel: stripeMock.cancel },
    customers: { retrieve: async (id: string) => ({ id }) },
    checkout: { sessions: { create: stripeMock.createSession } },
    billingPortal: { sessions: { create: stripeMock.portalSession }, configurations: { create: stripeMock.portalConfig } },
    prices: { retrieve: stripeMock.priceRetrieve },
  },
  PRICE_TO_PLAN: { price_test_pro: 'pro' },
}));

vi.mock('@/lib/db', () => ({
  db: {
    execute: async (stmt: { sql: string; args?: unknown[] }) => {
      const sql = stmt.sql.replace(/\s+/g, ' ').trim();
      const args = stmt.args ?? [];
      st.sql.push({ sql, args });
      if (/^CREATE /.test(sql)) return { rows: [], rowsAffected: 0 };
      if (sql === 'SELECT 1 AS ok FROM tenant_memberships WHERE tenant_id = ? LIMIT 1') {
        return { rows: st.liveTenants.has(String(args[0])) ? [{ ok: 1 }] : [], rowsAffected: 0 };
      }
      if (sql === 'SELECT plan, status, stripe_customer_id, stripe_subscription_id FROM agentics_subscriptions WHERE tenant_id = ? LIMIT 1') {
        return { rows: st.row ? [st.row] : [], rowsAffected: 0 };
      }
      if (sql === 'SELECT stripe_customer_id FROM subscriptions WHERE tenant_id = ? LIMIT 1') {
        return { rows: st.trackerCustomer ? [{ stripe_customer_id: st.trackerCustomer }] : [], rowsAffected: 0 };
      }
      if (sql === 'SELECT stripe_customer_id FROM receivables_subscriptions WHERE tenant_id = ? LIMIT 1') return { rows: [], rowsAffected: 0 };
      if (sql === 'SELECT stripe_customer_id FROM verify_subscriptions WHERE tenant_id = ? LIMIT 1') return { rows: [], rowsAffected: 0 };
      if (sql.startsWith('SELECT au.email FROM tenant_memberships tm')) return { rows: [{ email: 'buyer@example.test' }], rowsAffected: 0 };
      if (sql.startsWith('SELECT value_json, expires_at, updated_at FROM cache')) {
        const v = st.cache[String(args[0])];
        return { rows: v === undefined ? [] : [{ value_json: JSON.stringify(v), expires_at: null, updated_at: null }], rowsAffected: 0 };
      }
      if (sql.startsWith('INSERT INTO cache')) { st.cache[String(args[0])] = JSON.parse(String(args[1])); return { rows: [], rowsAffected: 1 }; }
      if (/^(UPDATE|INSERT) /.test(sql)) return { rows: [], rowsAffected: 1 };
      throw new Error(`unexpected statement: ${sql}`);
    },
  },
}));

vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => st.signedIn }));
vi.mock('@/lib/authSession', () => ({ getAuthSession: async () => ({ user: { id: 'user-a' } }) }));
vi.mock('@/lib/sessionGate', () => ({ isVerifiedUser: async () => true }));
vi.mock('@/lib/i18n/userLang', () => ({ getTenantLang: async () => 'en' }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: async () => ({}) }) } }));

import { getEntitlements, getLoggedChecksPerDay } from '../../src/lib/agentVault/entitlements';
import { agenticsBillingAction, agenticsIntervalsOnSale } from '../../src/lib/billing/server/agentics';
import { POST as webhook } from '../../src/pages/api/billing/webhook';
import { POST as checkout } from '../../src/pages/api/billing/agentics/checkout';
import { POST as portal } from '../../src/pages/api/billing/agentics/portal';

const call = (h: typeof webhook, url: string, init: RequestInit = { method: 'POST' }) =>
  h({ request: new Request(url, init) } as unknown as Parameters<typeof webhook>[0]);

const buy = (body: unknown) => call(checkout, 'https://app.test/api/billing/agentics/checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const manage = () => call(portal, 'https://app.test/api/billing/agentics/portal');

const send = (event: unknown) => {
  st.event = event;
  return call(webhook, 'https://app.test/api/billing/webhook', {
    method: 'POST', headers: { 'stripe-signature': 't=1,v1=sig' }, body: JSON.stringify(event),
  });
};

const sub = (o: { price?: string; product?: string; tenant?: string | null; status?: string } = {}) => ({
  id: 'sub_ag', object: 'subscription', status: o.status ?? 'active', customer: 'cus_ag', cancel_at_period_end: false,
  metadata: { ...(o.tenant === null ? {} : { tenant_id: o.tenant ?? A }), ...(o.product ? { product: o.product } : {}) },
  items: { data: [{ price: { id: o.price ?? P.m20 }, quantity: 1, current_period_end: 1767225600 }] },
});

const writes = () => st.sql.filter((c) => /^(UPDATE|INSERT) /.test(c.sql) && !c.sql.startsWith('INSERT INTO cache'));

const log = vi.spyOn(console, 'log').mockImplementation(() => {});
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
const error = vi.spyOn(console, 'error').mockImplementation(() => {});

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubEnv('AUTH_URL', 'https://app.test'); // Stripe's return addresses use the site's own address
  vi.stubEnv('AGENTICS_BILLING_TESTERS', `other, ${A}`);
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'configured-for-tests');
  vi.stubEnv('STRIPE_PRICE_RECEIVABLES_STANDARD', 'price_rcv');
  vi.stubEnv('EMAIL_SERVER', '');
  st.sql = [];
  st.liveTenants = new Set([A]);
  st.row = null;
  st.trackerCustomer = null;
  st.cache = {};
  st.signedIn = { tenantId: A, isDemo: false };
  for (const fn of Object.values(stripeMock)) fn.mockClear();
});
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(() => { for (const s of [log, warn, error]) s.mockRestore(); });

describe('the rules', () => {
  it('sizes and prices as decided: 20 wallets $99 or $990, 100 wallets $299 or $2,990; testers first', () => {
    expect(AGENTICS_PAID_SIZES.wallets20).toMatchObject({ wallets: 20, monthlyUsd: 99, yearlyUsd: 990 });
    expect(AGENTICS_PAID_SIZES.wallets100).toMatchObject({ wallets: 100, monthlyUsd: 299, yearlyUsd: 2990 });
    expect(AGENTICS_BILLING_OPEN).toBe(false);
  });

  it('each set price sells one size and interval; an unset one sells nothing', () => {
    const map = agenticsPriceMap({ ...ENV, STRIPE_PRICE_AGENTICS_100_YEARLY: ' ' });
    expect(map.get(P.m20)).toEqual({ size: 'wallets20', interval: 'monthly' });
    expect(map.get(P.y20)).toEqual({ size: 'wallets20', interval: 'yearly' });
    expect(map.size).toBe(3);
    expect(agenticsPriceFor(ENV, 'wallets100', 'yearly')).toBe(P.y100);
    expect(agenticsPriceFor(ENV, 'wallets50', 'monthly')).toBeUndefined();
    expect(agenticsPriceFor(ENV, 'wallets20', 'weekly')).toBeUndefined();
  });

  it('a tag decides whose subscription it is; with none, an Agentics price does', () => {
    const map = agenticsPriceMap(ENV);
    expect(isAgenticsBilling('price_x', [{ product: 'agentics' }], map)).toBe(true);
    expect(isAgenticsBilling(P.m20, [{ product: 'almstins' }], map)).toBe(false);
    expect(isAgenticsBilling(P.m20, [{}, null], map)).toBe(true);
    expect(isAgenticsBilling('price_test_pro', [{}], map)).toBe(false);
  });

  it('a row is a paid size only under a live status', () => {
    expect(paidSizeOf({ plan: 'wallets100', status: 'active' })).toBe('wallets100');
    expect(paidSizeOf({ plan: 'wallets20', status: 'trialing' })).toBe('wallets20');
    expect(paidSizeOf({ plan: 'wallets20', status: 'past_due' })).toBeNull();
    expect(paidSizeOf({ plan: 'free', status: 'active' })).toBeNull();
    expect(paidSizeOf(null)).toBeNull();
  });
});

describe('the Vault limits', () => {
  it('a paid size limits only wallets, keeps the daily recorded checks, and reads the Agentics row', async () => {
    st.row = { plan: 'wallets20', status: 'active' };
    expect(await getEntitlements(A)).toEqual({ plan: 'wallets20', label: '20 wallets', limits: { bots: null, addresses: null, wallets: 20 } });
    expect(await getLoggedChecksPerDay(A)).toBe(5000);
    expect(st.sql.some((c) => /\bFROM subscriptions\b/.test(c.sql))).toBe(false);
  });

  it('no row, or a lapsed one, is Free; the owner is unlimited without a read', async () => {
    expect((await getEntitlements(A)).plan).toBe('free');
    st.row = { plan: 'wallets100', status: 'unpaid' };
    expect((await getEntitlements(A)).plan).toBe('free');
    st.sql = [];
    expect((await getEntitlements(OWNER_TENANT_ID)).plan).toBe('unlimited');
    expect(await getLoggedChecksPerDay(OWNER_TENANT_ID)).toBeNull();
    expect(st.sql).toEqual([]);
  });

  it('the meter names the paid size and counts wallets against it', () => {
    expect(planMeterText({ label: '20 wallets', limits: { bots: null, addresses: null, wallets: 20 }, use: { bots: 4, addresses: 1, wallets: 7 } }))
      .toBe('20 wallets plan: 7 of 20 wallets, 4 agents, 1 address');
  });
});

describe('checkout and the billing page', () => {
  it('sells the price for the size and interval asked, tagged Agentics, with no promotion code box', async () => {
    const res = await buy({ size: 'wallets100', interval: 'yearly' });
    expect(res.status).toBe(200);
    const p = stripeMock.createSession.mock.calls[0][0];
    expect(p.line_items).toEqual([{ price: P.y100, quantity: 1 }]);
    expect(p.allow_promotion_codes).toBeUndefined();
    expect(p.metadata).toEqual({ tenant_id: A, product: 'agentics' });
    expect(p.subscription_data).toEqual({ metadata: { tenant_id: A, product: 'agentics' } });
    expect(p.managed_payments).toEqual({ enabled: true });
    expect(p.success_url).toBe('https://app.test/agentics/billing?billing=done');
    expect(p.cancel_url).toBe('https://app.test/agentics/billing?billing=canceled');
  });

  it('reuses the Stripe customer the account already pays the tracker with', async () => {
    st.trackerCustomer = 'cus_tracker';
    await buy({ size: 'wallets20', interval: 'monthly' });
    expect(stripeMock.createSession.mock.calls[0][0].customer).toBe('cus_tracker');
  });

  it('refuses a size or interval that is not sold, and a second subscription', async () => {
    expect((await buy({ size: 'wallets50', interval: 'monthly' })).status).toBe(400);
    expect((await buy({ price: P.m20 })).status).toBe(400);
    st.row = { plan: 'wallets20', status: 'active', stripe_customer_id: 'cus_ag', stripe_subscription_id: 'sub_ag' };
    const res = await buy({ size: 'wallets100', interval: 'monthly' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: 'already_subscribed' });
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });

  it('while the switch is off, only a named tester may buy; never the owner or the demo; nothing without prices', async () => {
    vi.stubEnv('AGENTICS_BILLING_TESTERS', 'someone-else');
    expect((await buy({ size: 'wallets20', interval: 'monthly' })).status).toBe(403);
    expect(await agenticsBillingAction(A, false)).toBeNull();
    vi.stubEnv('AGENTICS_BILLING_TESTERS', `${A},${OWNER_TENANT_ID}`);
    expect(await agenticsBillingAction(OWNER_TENANT_ID, false)).toBeNull();
    expect(await agenticsBillingAction(A, true)).toBeNull();
    expect(await agenticsBillingAction(A, false)).toBe('buy');
    st.row = { plan: 'wallets20', status: 'past_due', stripe_customer_id: 'cus_ag', stripe_subscription_id: 'sub_ag' };
    expect(await agenticsBillingAction(A, false)).toBe('manage');
    for (const k of Object.keys(ENV)) vi.stubEnv(k, '');
    expect(await agenticsBillingAction(A, false)).toBeNull();
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });

  it('offers an interval only when both sizes have a price for it', () => {
    expect(agenticsIntervalsOnSale()).toEqual(['monthly', 'yearly']);
    vi.stubEnv('STRIPE_PRICE_AGENTICS_100_YEARLY', '');
    expect(agenticsIntervalsOnSale()).toEqual(['monthly']);
  });

  it('the billing page is Agentics\' own: move between its four prices, down at period end; it needs a subscription', async () => {
    expect((await manage()).status).toBe(409);
    st.row = { plan: 'wallets20', status: 'active', stripe_customer_id: 'cus_ag', stripe_subscription_id: 'sub_ag' };
    expect(await (await manage()).json()).toEqual({ ok: true, url: 'https://billing.stripe.test/p' });
    const cfg = stripeMock.portalConfig.mock.calls[0][0];
    expect(cfg.features.subscription_update).toEqual({
      enabled: true,
      default_allowed_updates: ['price'],
      products: [{ product: 'prod_agentics', prices: [P.m100, P.y100, P.m20, P.y20] }],
      proration_behavior: 'always_invoice',
      schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }, { type: 'shortening_interval' }] },
    });
    expect(cfg.features.subscription_cancel).toEqual({ enabled: true, mode: 'at_period_end' });
    expect(stripeMock.portalSession.mock.calls[0][0]).toEqual({ customer: 'cus_ag', configuration: 'bpc_agentics', return_url: 'https://app.test/agentics/billing' });
  });
});

describe('the webhook', () => {
  it('an Agentics checkout puts the account on the size its price sells, in its own table only', async () => {
    st.retrieved = sub({ price: P.y100, product: 'agentics' });
    const res = await send({ type: 'checkout.session.completed', data: { object: {
      mode: 'subscription', subscription: 'sub_ag', metadata: { tenant_id: A, product: 'agentics' }, amount_total: 299000,
    } } });
    expect(res.status).toBe(200);
    const w = writes();
    expect(w).toHaveLength(1);
    expect(w[0].sql).toMatch(/^INSERT INTO agentics_subscriptions/);
    expect(w[0].args).toEqual([A, 'wallets100', 'active', 'cus_ag', 'sub_ag', P.y100, '2026-01-01T00:00:00.000Z', 0, expect.any(String), expect.any(String)]);
    expect(st.sql.some((c) => /\b(subscriptions|receivables_subscriptions)\b/.test(c.sql) && !/agentics_subscriptions/.test(c.sql))).toBe(false);
  });

  it('a checkout for a deleted account is canceled and nothing is stored', async () => {
    st.liveTenants = new Set();
    await send({ type: 'checkout.session.completed', data: { object: {
      mode: 'subscription', subscription: 'sub_ag', metadata: { tenant_id: A, product: 'agentics' },
    } } });
    expect(stripeMock.cancel).toHaveBeenCalledWith('sub_ag', expect.any(Object));
    expect(writes()).toEqual([]);
  });

  it('a move to 100 wallets on the billing page changes the size on the row that names the subscription', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: P.m100, product: 'agentics' }) } });
    const [w] = writes();
    expect(w.sql).toMatch(/^UPDATE agentics_subscriptions SET plan = \?, status = \?/);
    expect(w.sql).toMatch(/WHERE stripe_subscription_id = \? AND tenant_id = \?$/);
    expect(w.args).toEqual(['wallets100', 'active', P.m100, '2026-01-01T00:00:00.000Z', 0, expect.any(String), 'sub_ag', A]);
  });

  it('a cancel puts the account back on Free and deletes nothing', async () => {
    await send({ type: 'customer.subscription.deleted', data: { object: sub({ product: 'agentics', status: 'canceled' }) } });
    const [w] = writes();
    expect(w.sql).toMatch(/^UPDATE agentics_subscriptions SET plan = 'free', status = 'canceled'/);
    expect(st.sql.some((c) => /^DELETE /.test(c.sql))).toBe(false);
  });

  it('a tagged Agentics subscription on any other price changes nothing', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_test_pro', product: 'agentics' }) } });
    expect(writes()).toEqual([]);
  });

  it('tracker and Receivables events never reach the Agentics table', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_test_pro' }) } });
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_rcv', product: 'receivables' }) } });
    expect(st.sql.some((c) => /agentics_subscriptions/.test(c.sql))).toBe(false);
  });
});
