import { OWNER_TENANT_ID } from '../../src/lib/owner';
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import {
  VERIFY_BILLING_OPEN, isVerifyBilling, verifyCouponFor, verifyPriceFor, verifyPriceMap,
} from '../../src/lib/verifyBilling';
import { VERIFY_PLANS } from '../../src/lib/verifyPlans';

/**
 * Online billing for the Verify paid plans (plan file claudeVerifyBilling-plan.html, PR 2):
 * Business $99 a month or $990 a year for 10 destinations, Pro $299 or $2,990 for 50; open to every
 * account since Dec 13, 2026; the founding price as a coupon while STRIPE_COUPON_VERIFY_FOUNDING is set and Stripe
 * still accepts it (after its last day, checkout goes on at full price). Pinned:
 *   - the pure rules (which price sells what, whose subscription it is, the coupon);
 *   - checkout picks the price from plan and interval, refuses a second subscription and anyone
 *     the owner and the demo (open to every other account since Dec 13, 2026); the billing page is Verify's own;
 *   - the webhook writes only verify_subscriptions, then asks the plan-end rule what the change
 *     means (a cancel starts the 14-day notice and its first email; a new plan restores), and a
 *     tracker, Receivables or Agentics event never reaches it.
 *
 * No database, no network, no secrets. Every id, price and address is invented.
 */

const A = 'tenant-a';
const P = { bm: 'price_v_bus_m', by: 'price_v_bus_y', pm: 'price_v_pro_m', py: 'price_v_pro_y' };
const ENV = {
  STRIPE_PRICE_VERIFY_BUSINESS: P.bm, STRIPE_PRICE_VERIFY_BUSINESS_YEARLY: P.by,
  STRIPE_PRICE_VERIFY_PRO: P.pm, STRIPE_PRICE_VERIFY_PRO_YEARLY: P.py,
};

const st = vi.hoisted(() => ({
  sql: [] as Array<{ sql: string; args: unknown[] }>,
  liveTenants: new Set<string>(),
  /** verify_subscriptions row for the tenant */
  row: null as Record<string, unknown> | null,
  cache: {} as Record<string, unknown>,
  event: null as unknown,
  retrieved: null as unknown,
  signedIn: { tenantId: 'tenant-a', isDemo: false } as { tenantId: string; isDemo: boolean } | null,
  outcome: 'fits' as string,
}));

const stripeMock = vi.hoisted(() => ({
  constructEventAsync: vi.fn(async () => st.event),
  retrieve: vi.fn(async () => st.retrieved),
  cancel: vi.fn(async (id: string) => ({ id, status: 'canceled' })),
  createSession: vi.fn(async (_p: Record<string, any>) => ({ url: 'https://checkout.stripe.test/s' })),
  portalSession: vi.fn(async (_p: Record<string, any>) => ({ url: 'https://billing.stripe.test/p' })),
  portalConfig: vi.fn(async (_p: Record<string, any>) => ({ id: 'bpc_verify' })),
  priceRetrieve: vi.fn(async (id: string) => ({ id, product: 'prod_verify' })),
  customerRetrieve: vi.fn(async (id: string): Promise<Record<string, unknown>> => ({ id })),
  couponRetrieve: vi.fn(async (id: string): Promise<Record<string, unknown>> => ({ id, valid: true, redeem_by: null })),
}));

const planEnd = vi.hoisted(() => ({
  reconcileVerifyPlan: vi.fn(async () => st.outcome),
  sendDueVerifyPlanNotice: vi.fn(async () => true),
}));

vi.mock('@/lib/stripe', () => ({
  stripe: {
    webhooks: { constructEventAsync: stripeMock.constructEventAsync },
    subscriptions: { retrieve: stripeMock.retrieve, cancel: stripeMock.cancel },
    customers: { retrieve: stripeMock.customerRetrieve },
    checkout: { sessions: { create: stripeMock.createSession } },
    billingPortal: { sessions: { create: stripeMock.portalSession }, configurations: { create: stripeMock.portalConfig } },
    prices: { retrieve: stripeMock.priceRetrieve },
    coupons: { retrieve: stripeMock.couponRetrieve },
  },
  PRICE_TO_PLAN: { price_test_pro: 'pro' },
}));

vi.mock('@/lib/verifyPlanEnd', () => planEnd);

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
      if (sql === 'SELECT status, stripe_customer_id, stripe_subscription_id FROM verify_subscriptions WHERE tenant_id = ? LIMIT 1') {
        return { rows: st.row ? [st.row] : [], rowsAffected: 0 };
      }
      if (sql === 'SELECT tenant_id FROM verify_subscriptions WHERE stripe_subscription_id = ? LIMIT 1') {
        return { rows: st.row ? [{ tenant_id: A }] : [], rowsAffected: 0 };
      }
      if (/^SELECT stripe_customer_id FROM \w+ WHERE tenant_id = \? LIMIT 1$/.test(sql)) return { rows: [], rowsAffected: 0 };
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

import { verifyBillingAction, verifyIntervalsOnSale } from '../../src/lib/billing/server/verify';
import { resetFoundingCouponForTests } from '../../src/lib/billing/server/foundingCoupon';
import { POST as webhook } from '../../src/pages/api/billing/webhook';
import { POST as checkout } from '../../src/pages/api/verify/billing/checkout';
import { POST as portal } from '../../src/pages/api/verify/billing/portal';

const call = (h: typeof webhook, url: string, init: RequestInit = { method: 'POST' }) =>
  h({ request: new Request(url, init) } as unknown as Parameters<typeof webhook>[0]);

const buy = (body: unknown) => call(checkout, 'https://app.test/api/verify/billing/checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const manage = () => call(portal, 'https://app.test/api/verify/billing/portal');

const send = (event: unknown) => {
  st.event = event;
  return call(webhook, 'https://app.test/api/billing/webhook', {
    method: 'POST', headers: { 'stripe-signature': 't=1,v1=sig' }, body: JSON.stringify(event),
  });
};

const sub = (o: { price?: string; product?: string; tenant?: string | null; status?: string } = {}) => ({
  id: 'sub_v', object: 'subscription', status: o.status ?? 'active', customer: 'cus_v', cancel_at_period_end: false,
  metadata: { ...(o.tenant === null ? {} : { tenant_id: o.tenant ?? A }), ...(o.product ? { product: o.product } : {}) },
  items: { data: [{ price: { id: o.price ?? P.bm }, quantity: 1, current_period_end: 1767225600 }] },
});

const writes = () => st.sql.filter((c) => /^(UPDATE|INSERT) /.test(c.sql) && !c.sql.startsWith('INSERT INTO cache'));

const log = vi.spyOn(console, 'log').mockImplementation(() => {});
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
const error = vi.spyOn(console, 'error').mockImplementation(() => {});

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.stubEnv('AUTH_URL', 'https://app.test'); // Stripe's return addresses use the site's own address
  vi.stubEnv('VERIFY_BILLING_TESTERS', `other, ${A}`);
  vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', '');
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'configured-for-tests');
  vi.stubEnv('STRIPE_PRICE_RECEIVABLES_STANDARD', 'price_rcv');
  vi.stubEnv('STRIPE_PRICE_AGENTICS_20', 'price_ag_20_m');
  vi.stubEnv('EMAIL_SERVER', '');
  st.sql = [];
  st.liveTenants = new Set([A]);
  st.row = null;
  st.cache = {};
  st.outcome = 'fits';
  st.signedIn = { tenantId: A, isDemo: false };
  for (const fn of Object.values(stripeMock)) fn.mockClear();
  for (const fn of Object.values(planEnd)) fn.mockClear();
  resetFoundingCouponForTests();
});
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(() => { for (const s of [log, warn, error]) s.mockRestore(); });

describe('the rules', () => {
  it('plans and prices as decided: Business 10 for $99 or $990, Pro 50 for $299 or $2,990; open to every account', () => {
    expect(VERIFY_PLANS.business).toMatchObject({ monthlyUsd: 99, yearlyUsd: 990, limits: { total: 10 } });
    expect(VERIFY_PLANS.pro).toMatchObject({ monthlyUsd: 299, yearlyUsd: 2990, limits: { total: 50 } });
    expect(VERIFY_BILLING_OPEN).toBe(true);
  });

  it('each set price sells one plan and interval; an unset one sells nothing', () => {
    const map = verifyPriceMap({ ...ENV, STRIPE_PRICE_VERIFY_PRO_YEARLY: ' ' });
    expect(map.get(P.bm)).toEqual({ plan: 'business', interval: 'monthly' });
    expect(map.get(P.by)).toEqual({ plan: 'business', interval: 'yearly' });
    expect(map.size).toBe(3);
    expect(verifyPriceFor(ENV, 'pro', 'yearly')).toBe(P.py);
    expect(verifyPriceFor(ENV, 'free', 'monthly')).toBeUndefined();
    expect(verifyPriceFor(ENV, 'business', 'weekly')).toBeUndefined();
  });

  it('a tag decides whose subscription it is; with none, a Verify price does', () => {
    const map = verifyPriceMap(ENV);
    expect(isVerifyBilling('price_x', [{ product: 'verify' }], map)).toBe(true);
    expect(isVerifyBilling(P.bm, [{ product: 'agentics' }], map)).toBe(false);
    expect(isVerifyBilling(P.bm, [{}, null], map)).toBe(true);
    expect(isVerifyBilling('price_test_pro', [{}], map)).toBe(false);
  });

  it('the founding coupon applies only while its setting holds an id', () => {
    expect(verifyCouponFor({})).toBeUndefined();
    expect(verifyCouponFor({ STRIPE_COUPON_VERIFY_FOUNDING: '  ' })).toBeUndefined();
    expect(verifyCouponFor({ STRIPE_COUPON_VERIFY_FOUNDING: ' coupon_f ' })).toBe('coupon_f');
  });
});

describe('checkout and the billing page', () => {
  it('sells the price for the plan and interval asked, tagged Verify, with no promotion code box', async () => {
    const res = await buy({ plan: 'pro', interval: 'yearly' });
    expect(res.status).toBe(200);
    const p = stripeMock.createSession.mock.calls[0][0];
    expect(p.line_items).toEqual([{ price: P.py, quantity: 1 }]);
    expect(p.allow_promotion_codes).toBeUndefined();
    expect(p.discounts).toBeUndefined();
    expect(p.metadata).toEqual({ tenant_id: A, product: 'verify' });
    expect(p.subscription_data).toEqual({ metadata: { tenant_id: A, product: 'verify' } });
    expect(p.managed_payments).toEqual({ enabled: true });
    expect(p.success_url).toBe('https://app.test/dashboard/verify/billing?billing=done');
    expect(p.cancel_url).toBe('https://app.test/dashboard/verify/billing?billing=canceled');
  });

  it('applies the founding coupon while it is set', async () => {
    vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', 'coupon_f');
    await buy({ plan: 'business', interval: 'monthly' });
    const p = stripeMock.createSession.mock.calls[0][0];
    expect(p.discounts).toEqual([{ coupon: 'coupon_f' }]);
    expect(p.allow_promotion_codes).toBeUndefined();
  });

  it('leaves out a founding coupon Stripe says has ended, used up or deleted: full price, no error', async () => {
    vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', 'coupon_f');
    const ended = [
      { id: 'coupon_f', valid: false, redeem_by: null },
      { id: 'coupon_f', valid: true, redeem_by: Math.floor(Date.now() / 1000) - 60 },
    ];
    for (const c of ended) {
      resetFoundingCouponForTests();
      stripeMock.couponRetrieve.mockResolvedValueOnce(c);
      expect((await buy({ plan: 'business', interval: 'monthly' })).status).toBe(200);
      expect(stripeMock.createSession.mock.calls.at(-1)![0].discounts).toBeUndefined();
    }
    resetFoundingCouponForTests();
    stripeMock.couponRetrieve.mockRejectedValueOnce(Object.assign(new Error('No such coupon'), { code: 'resource_missing' }));
    expect((await buy({ plan: 'business', interval: 'monthly' })).status).toBe(200);
    expect(stripeMock.createSession.mock.calls.at(-1)![0].discounts).toBeUndefined();
    expect(stripeMock.createSession).toHaveBeenCalledTimes(3);
  });

  it('applies the coupon until its last second, and asks Stripe once in ten minutes', async () => {
    vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', 'coupon_f');
    stripeMock.couponRetrieve.mockResolvedValueOnce({ id: 'coupon_f', valid: true, redeem_by: Math.floor(Date.now() / 1000) + 3600 });
    await buy({ plan: 'business', interval: 'monthly' });
    await buy({ plan: 'pro', interval: 'yearly' });
    expect(stripeMock.couponRetrieve).toHaveBeenCalledTimes(1);
    for (const [p] of stripeMock.createSession.mock.calls) expect(p.discounts).toEqual([{ coupon: 'coupon_f' }]);
  });

  it('when Stripe cannot be asked about the coupon, checkout still tries it', async () => {
    vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', 'coupon_f');
    stripeMock.couponRetrieve.mockRejectedValueOnce(Object.assign(new Error('Stripe is down'), { code: 'api_error' }));
    expect((await buy({ plan: 'business', interval: 'monthly' })).status).toBe(200);
    expect(stripeMock.createSession.mock.calls[0][0].discounts).toEqual([{ coupon: 'coupon_f' }]);
  });

  it('a coupon Stripe refuses at checkout falls back to full price; any other refusal still fails', async () => {
    vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', 'coupon_f');
    stripeMock.createSession.mockRejectedValueOnce(Object.assign(new Error('Coupon expired: coupon_f'), {
      type: 'StripeInvalidRequestError', rawType: 'invalid_request_error', param: 'discounts[0][coupon]',
    }));
    const res = await buy({ plan: 'business', interval: 'monthly' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, url: 'https://checkout.stripe.test/s' });
    expect(stripeMock.createSession).toHaveBeenCalledTimes(2);
    expect(stripeMock.createSession.mock.calls[0][0].discounts).toEqual([{ coupon: 'coupon_f' }]);
    const retry = stripeMock.createSession.mock.calls[1][0];
    expect(retry.discounts).toBeUndefined();
    expect(retry.allow_promotion_codes).toBeUndefined();
    expect(retry.line_items).toEqual([{ price: P.bm, quantity: 1 }]);

    stripeMock.createSession.mockClear();
    stripeMock.createSession.mockRejectedValueOnce(Object.assign(new Error('Invalid price'), {
      type: 'StripeInvalidRequestError', rawType: 'invalid_request_error', param: 'line_items[0][price]',
    }));
    expect((await buy({ plan: 'business', interval: 'monthly' })).status).toBe(502);
    expect(stripeMock.createSession).toHaveBeenCalledTimes(1);
  });

  it('refuses a plan or interval that is not sold, a price from the browser, and a second subscription', async () => {
    expect((await buy({ plan: 'free', interval: 'monthly' })).status).toBe(400);
    expect((await buy({ price: P.bm })).status).toBe(400);
    st.row = { status: 'active', stripe_customer_id: 'cus_v', stripe_subscription_id: 'sub_v' };
    const res = await buy({ plan: 'pro', interval: 'monthly' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: 'already_subscribed' });
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });

  it('reuses the stored Stripe customer while Stripe still has it', async () => {
    st.row = { status: 'canceled', stripe_customer_id: 'cus_v', stripe_subscription_id: null };
    await buy({ plan: 'business', interval: 'monthly' });
    const p = stripeMock.createSession.mock.calls[0][0];
    expect(p.customer).toBe('cus_v');
    expect(p.customer_email).toBeUndefined();
  });

  it('a customer deleted in the Stripe dashboard is treated as none: checkout starts with the owner\'s email', async () => {
    st.row = { status: 'canceled', stripe_customer_id: 'cus_gone', stripe_subscription_id: null };
    stripeMock.customerRetrieve.mockResolvedValueOnce({ id: 'cus_gone', deleted: true });
    expect((await buy({ plan: 'business', interval: 'monthly' })).status).toBe(200);
    let p = stripeMock.createSession.mock.calls[0][0];
    expect(p.customer).toBeUndefined();
    expect(p.customer_email).toBe('buyer@example.test');

    stripeMock.customerRetrieve.mockRejectedValueOnce(Object.assign(new Error('No such customer'), { code: 'resource_missing' }));
    expect((await buy({ plan: 'business', interval: 'monthly' })).status).toBe(200);
    p = stripeMock.createSession.mock.calls[1][0];
    expect(p.customer).toBeUndefined();
    expect(p.customer_email).toBe('buyer@example.test');
  });

  it('any other Stripe error on the customer still fails the checkout', async () => {
    st.row = { status: 'canceled', stripe_customer_id: 'cus_v', stripe_subscription_id: null };
    stripeMock.customerRetrieve.mockRejectedValueOnce(Object.assign(new Error('Stripe is down'), { code: 'api_error' }));
    const res = await buy({ plan: 'business', interval: 'monthly' });
    expect(res.status).toBe(502);
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });

  it('a plan set by hand on /admin, with no subscription, can still buy', async () => {
    st.row = { status: 'active', stripe_customer_id: null, stripe_subscription_id: null };
    expect((await buy({ plan: 'business', interval: 'monthly' })).status).toBe(200);
  });

  it('open to every account, tester or not; never the owner or the demo; nothing without prices', async () => {
    vi.stubEnv('VERIFY_BILLING_TESTERS', 'someone-else');
    expect(await verifyBillingAction(A, false)).toBe('buy');
    vi.stubEnv('VERIFY_BILLING_TESTERS', `${A},${OWNER_TENANT_ID}`);
    expect(await verifyBillingAction(OWNER_TENANT_ID, false)).toBeNull();
    expect(await verifyBillingAction(A, true)).toBeNull();
    expect(await verifyBillingAction(A, false)).toBe('buy');
    st.row = { status: 'past_due', stripe_customer_id: 'cus_v', stripe_subscription_id: 'sub_v' };
    expect(await verifyBillingAction(A, false)).toBe('manage');
    for (const k of Object.keys(ENV)) vi.stubEnv(k, '');
    expect(await verifyBillingAction(A, false)).toBeNull();
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });

  it('offers an interval only when both plans have a price for it', () => {
    expect(verifyIntervalsOnSale()).toEqual(['monthly', 'yearly']);
    vi.stubEnv('STRIPE_PRICE_VERIFY_PRO_YEARLY', '');
    expect(verifyIntervalsOnSale()).toEqual(['monthly']);
  });

  it('the billing page is Verify\'s own: move between its four prices, down at period end; it needs a subscription', async () => {
    expect((await manage()).status).toBe(409);
    st.row = { status: 'active', stripe_customer_id: 'cus_v', stripe_subscription_id: 'sub_v' };
    expect(await (await manage()).json()).toEqual({ ok: true, url: 'https://billing.stripe.test/p' });
    const cfg = stripeMock.portalConfig.mock.calls[0][0];
    expect(cfg.features.subscription_update).toEqual({
      enabled: true,
      default_allowed_updates: ['price'],
      products: [{ product: 'prod_verify', prices: [P.bm, P.by, P.pm, P.py] }],
      proration_behavior: 'always_invoice',
      schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }, { type: 'shortening_interval' }] },
    });
    expect(cfg.features.subscription_cancel).toEqual({ enabled: true, mode: 'at_period_end' });
    expect(stripeMock.portalSession.mock.calls[0][0]).toEqual({ customer: 'cus_v', configuration: 'bpc_verify', return_url: 'https://app.test/dashboard/verify/billing' });
  });
});

describe('the webhook', () => {
  it('a Verify checkout puts the account on the plan its price sells, in its own table only, then reconciles', async () => {
    st.retrieved = sub({ price: P.py, product: 'verify' });
    st.outcome = 'restored';
    const res = await send({ type: 'checkout.session.completed', data: { object: {
      mode: 'subscription', subscription: 'sub_v', metadata: { tenant_id: A, product: 'verify' }, amount_total: 299000,
    } } });
    expect(res.status).toBe(200);
    const w = writes();
    expect(w).toHaveLength(1);
    expect(w[0].sql).toMatch(/^INSERT INTO verify_subscriptions/);
    expect(w[0].sql).toMatch(/paid_through = NULL/);
    expect(w[0].args).toEqual([A, 'pro', 'active', 'cus_v', 'sub_v', 'stripe', expect.any(String), expect.any(String)]);
    expect(planEnd.reconcileVerifyPlan).toHaveBeenCalledWith(A);
    expect(planEnd.sendDueVerifyPlanNotice).not.toHaveBeenCalled();
    expect(st.sql.some((c) => /\b(subscriptions|receivables_subscriptions|agentics_subscriptions)\b/.test(c.sql) && !/verify_subscriptions/.test(c.sql))).toBe(false);
  });

  it('a checkout for a deleted account is canceled and nothing is stored', async () => {
    st.liveTenants = new Set();
    await send({ type: 'checkout.session.completed', data: { object: {
      mode: 'subscription', subscription: 'sub_v', metadata: { tenant_id: A, product: 'verify' },
    } } });
    expect(stripeMock.cancel).toHaveBeenCalledWith('sub_v', expect.any(Object));
    expect(writes()).toEqual([]);
    expect(planEnd.reconcileVerifyPlan).not.toHaveBeenCalled();
  });

  it('a move from Pro to Business changes the plan on the row that names the subscription, and starts a notice when it no longer fits', async () => {
    st.outcome = 'notice_started';
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: P.bm, product: 'verify' }) } });
    const [w] = writes();
    expect(w.sql).toBe('UPDATE verify_subscriptions SET plan = ?, status = ?, updated_at = ? WHERE stripe_subscription_id = ? AND tenant_id = ?');
    expect(w.args).toEqual(['business', 'active', expect.any(String), 'sub_v', A]);
    expect(planEnd.reconcileVerifyPlan).toHaveBeenCalledWith(A);
    expect(planEnd.sendDueVerifyPlanNotice).toHaveBeenCalledWith(A);
  });

  it('a cancel ends the plan and starts the notice; nothing is deleted', async () => {
    st.outcome = 'notice_started';
    await send({ type: 'customer.subscription.deleted', data: { object: sub({ product: 'verify', status: 'canceled' }) } });
    const [w] = writes();
    expect(w.sql).toMatch(/^UPDATE verify_subscriptions SET status = 'canceled', stripe_subscription_id = NULL/);
    expect(planEnd.reconcileVerifyPlan).toHaveBeenCalledWith(A);
    expect(planEnd.sendDueVerifyPlanNotice).toHaveBeenCalledWith(A);
    expect(st.sql.some((c) => /^DELETE /.test(c.sql))).toBe(false);
  });

  it('an event with no tenant in its metadata finds the account by its subscription', async () => {
    st.row = { status: 'active', stripe_customer_id: 'cus_v', stripe_subscription_id: 'sub_v' };
    await send({ type: 'customer.subscription.deleted', data: { object: sub({ tenant: null, status: 'canceled' }) } });
    expect(planEnd.reconcileVerifyPlan).toHaveBeenCalledWith(A);
  });

  it('a failure in the plan-end check still answers Stripe 200: the row is written, the cron reconciles', async () => {
    planEnd.reconcileVerifyPlan.mockRejectedValueOnce(new Error('database down'));
    const res = await send({ type: 'customer.subscription.updated', data: { object: sub({ product: 'verify' }) } });
    expect(res.status).toBe(200);
    expect(writes()).toHaveLength(1);
  });

  it('a tagged Verify subscription on any other price changes nothing', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_test_pro', product: 'verify' }) } });
    expect(writes()).toEqual([]);
    expect(planEnd.reconcileVerifyPlan).not.toHaveBeenCalled();
  });

  it('tracker, Receivables and Agentics events never reach the Verify table', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_test_pro' }) } });
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_rcv', product: 'receivables' }) } });
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_ag_20_m', product: 'agentics' }) } });
    expect(st.sql.some((c) => /verify_subscriptions/.test(c.sql))).toBe(false);
    expect(planEnd.reconcileVerifyPlan).not.toHaveBeenCalled();
  });
});
