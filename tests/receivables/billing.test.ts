import { OWNER_TENANT_ID } from '../../src/lib/owner';
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import {
  RECEIVABLES_BILLING_OPEN, billingAvailable, billingState, blocksFromQuantity, isReceivablesBilling, parseTesters,
} from '../../src/lib/receivables/billing';

/**
 * Online billing for Receivables Standard (plan file claudeReceivablesBilling-plan.html, Dec 5-6,
 * 2026): one $95 monthly price bought with a quantity, quantity = blocks; blocks added on Stripe's
 * billing page and prorated on the one bill; no promotion codes; behind a switch until Donnie
 * opens it. Pinned here:
 *   - the pure rules (whose subscription it is, who may buy, blocks from the quantity);
 *   - the webhook routes Receivables events to their own handler, which writes only
 *     receivables_subscriptions, and leaves every other event to the tracker;
 *   - checkout and the billing page refuse the demo, the closed switch, a second subscription;
 *     checkout sells only the Receivables price, by quantity, with no promotion code box.
 *
 * No database, no network, no secrets: '@/lib/db' records every statement, '@/lib/stripe' is a
 * stub. Every id, price and address is invented.
 */

const A = 'tenant-a';
const PRICE = 'price_test_receivables';

const st = vi.hoisted(() => ({
  sql: [] as Array<{ sql: string; args: unknown[] }>,
  liveTenants: new Set<string>(),
  /** receivables_subscriptions row for the signed-in tenant */
  row: null as Record<string, unknown> | null,
  trackerCustomer: null as string | null,
  cache: {} as Record<string, unknown>,
  event: null as unknown,
  retrieved: null as unknown,
  signedIn: { tenantId: 'tenant-a', isDemo: false } as { tenantId: string; isDemo: boolean } | null,
  verified: true,
}));

const stripeMock = vi.hoisted(() => ({
  constructEventAsync: vi.fn(async () => st.event),
  retrieve: vi.fn(async () => st.retrieved),
  cancel: vi.fn(async (id: string) => ({ id, status: 'canceled' })),
  createSession: vi.fn(async (_p: Record<string, any>) => ({ url: 'https://checkout.stripe.test/s' })),
  portalSession: vi.fn(async (_p: Record<string, any>) => ({ url: 'https://billing.stripe.test/p' })),
  portalConfig: vi.fn(async (_p: Record<string, any>) => ({ id: 'bpc_test' })),
  priceRetrieve: vi.fn(async () => ({ id: PRICE, product: 'prod_test_receivables' })),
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
      if (/^(CREATE|ALTER) /.test(sql)) return { rows: [], rowsAffected: 0 };
      if (sql === 'SELECT 1 AS ok FROM tenant_memberships WHERE tenant_id = ? LIMIT 1') {
        return { rows: st.liveTenants.has(String(args[0])) ? [{ ok: 1 }] : [], rowsAffected: 0 };
      }
      if (sql.startsWith('SELECT plan, status, stripe_customer_id, stripe_subscription_id FROM receivables_subscriptions')) {
        return { rows: st.row ? [st.row] : [], rowsAffected: 0 };
      }
      if (sql === 'SELECT stripe_customer_id FROM agentics_subscriptions WHERE tenant_id = ? LIMIT 1') return { rows: [], rowsAffected: 0 };
      if (sql === 'SELECT stripe_customer_id FROM verify_subscriptions WHERE tenant_id = ? LIMIT 1') return { rows: [], rowsAffected: 0 };
      if (sql === 'SELECT stripe_customer_id FROM subscriptions WHERE tenant_id = ? LIMIT 1') {
        return { rows: st.trackerCustomer ? [{ stripe_customer_id: st.trackerCustomer }] : [], rowsAffected: 0 };
      }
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
vi.mock('@/lib/sessionGate', () => ({ isVerifiedUser: async () => st.verified }));
vi.mock('@/lib/i18n/userLang', () => ({ getTenantLang: async () => 'en' }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: async () => ({}) }) } }));

import { POST as webhook } from '../../src/pages/api/billing/webhook';
import { POST as checkout } from '../../src/pages/api/verify/receivables/billing/checkout';
import { POST as portal } from '../../src/pages/api/verify/receivables/billing/portal';

const call = (handler: typeof webhook, url: string, init: RequestInit = { method: 'POST' }) =>
  handler({ request: new Request(url, init) } as unknown as Parameters<typeof webhook>[0]);

const send = (event: unknown) => {
  st.event = event;
  return call(webhook, 'https://app.test/api/billing/webhook', {
    method: 'POST', headers: { 'stripe-signature': 't=1,v1=sig' }, body: JSON.stringify(event),
  });
};

const sub = (o: { price?: string; quantity?: number; product?: string; tenant?: string | null; id?: string; status?: string } = {}) => ({
  id: o.id ?? 'sub_r', object: 'subscription', status: o.status ?? 'active', customer: 'cus_r', cancel_at_period_end: false,
  metadata: { ...(o.tenant === null ? {} : { tenant_id: o.tenant ?? A }), ...(o.product ? { product: o.product } : {}) },
  items: { data: [{ price: { id: o.price ?? PRICE }, quantity: o.quantity ?? 1, current_period_end: 1767225600 }] },
});

const writes = () => st.sql.filter((c) => /^(UPDATE|INSERT) /.test(c.sql) && !c.sql.startsWith('INSERT INTO cache'));

const log = vi.spyOn(console, 'log').mockImplementation(() => {});
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
const error = vi.spyOn(console, 'error').mockImplementation(() => {});

beforeEach(() => {
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'configured-for-tests');
  vi.stubEnv('STRIPE_PRICE_RECEIVABLES_STANDARD', PRICE);
  vi.stubEnv('RECEIVABLES_BILLING_TESTERS', `other-tenant, ${A}`);
  vi.stubEnv('EMAIL_SERVER', '');
  vi.stubEnv('AUTH_URL', 'https://app.test'); // Stripe's return addresses use the site's own address
  st.sql = [];
  st.liveTenants = new Set([A]);
  st.row = null;
  st.trackerCustomer = null;
  st.cache = {};
  st.event = null;
  st.retrieved = null;
  st.signedIn = { tenantId: A, isDemo: false };
  st.verified = true;
  for (const fn of Object.values(stripeMock)) fn.mockClear();
});
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(() => { for (const s of [log, warn, error]) s.mockRestore(); });

describe('the rules', () => {
  it('is open to every account (Dec 6, 2026)', () => {
    expect(RECEIVABLES_BILLING_OPEN).toBe(true);
  });

  it('a tag decides whose subscription it is; with none, the Receivables price does', () => {
    expect(isReceivablesBilling('price_x', [{ product: 'receivables' }], PRICE)).toBe(true);
    expect(isReceivablesBilling(PRICE, [{ product: 'almstins' }], PRICE)).toBe(false);
    expect(isReceivablesBilling(PRICE, [{ product: 'receivables' }, { product: 'agentics' }], PRICE)).toBe(false);
    expect(isReceivablesBilling(PRICE, [{}, null], PRICE)).toBe(true);
    expect(isReceivablesBilling('price_test_pro', [{}], PRICE)).toBe(false);
    expect(isReceivablesBilling(PRICE, [{}], undefined)).toBe(false);
    expect(isReceivablesBilling('', [{}], '')).toBe(false);
  });

  it('who may buy: the named testers while the switch is off, never the owner or the demo', () => {
    const testers = parseTesters(' a, b ,,');
    expect([...testers]).toEqual(['a', 'b']);
    const c = { tenantId: 'a', isOwner: false, isDemo: false, open: false, testers };
    expect(billingAvailable(c)).toBe(true);
    expect(billingAvailable({ ...c, tenantId: 'z' })).toBe(false);
    expect(billingAvailable({ ...c, tenantId: 'z', open: true })).toBe(true);
    expect(billingAvailable({ ...c, open: true, isOwner: true })).toBe(false);
    expect(billingAvailable({ ...c, open: true, isDemo: true })).toBe(false);
  });

  it('blocks from the quantity are never below one', () => {
    expect(blocksFromQuantity(3)).toBe(3);
    expect(blocksFromQuantity(0)).toBe(1);
    expect(blocksFromQuantity(undefined)).toBe(1);
    expect(blocksFromQuantity('2.9')).toBe(2);
  });

  it('the billing page is offered only with a subscription to manage', () => {
    expect(billingState(true, null)).toEqual({ available: true, manage: false });
    expect(billingState(true, { stripe_customer_id: 'cus', stripe_subscription_id: 'sub' })).toEqual({ available: true, manage: true });
    expect(billingState(false, { stripe_customer_id: 'cus', stripe_subscription_id: 'sub' })).toEqual({ available: false, manage: false });
  });
});

describe('the webhook', () => {
  it('a Receivables checkout puts the account on Standard with blocks = quantity, and clears the free-plan lock', async () => {
    st.retrieved = sub({ quantity: 3, product: 'receivables' });
    const res = await send({ type: 'checkout.session.completed', data: { object: {
      mode: 'subscription', subscription: 'sub_r', metadata: { tenant_id: A, product: 'receivables' }, amount_total: 28500,
    } } });
    expect(res.status).toBe(200);
    const w = writes();
    expect(w).toHaveLength(1);
    expect(w[0].sql).toMatch(/^INSERT INTO receivables_subscriptions/);
    expect(w[0].sql).toContain('free_locked_at = NULL');
    expect(w[0].args).toEqual([A, 'active', 3, 'cus_r', 'sub_r', PRICE, '2026-01-01T00:00:00.000Z', expect.any(String), expect.any(String)]);
    expect(st.sql.some((c) => /\bsubscriptions\b/.test(c.sql) && !/receivables_subscriptions/.test(c.sql))).toBe(false);
  });

  it('a checkout for a deleted account is canceled and nothing is stored', async () => {
    st.liveTenants = new Set();
    await send({ type: 'checkout.session.completed', data: { object: {
      mode: 'subscription', subscription: 'sub_r', metadata: { tenant_id: A, product: 'receivables' },
    } } });
    expect(stripeMock.cancel).toHaveBeenCalledWith('sub_r', expect.any(Object));
    expect(writes()).toEqual([]);
  });

  it('a checkout whose subscription names another tenant, or another price, changes nothing', async () => {
    st.retrieved = sub({ tenant: 'tenant-b', product: 'receivables' });
    await send({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_r', metadata: { tenant_id: A, product: 'receivables' } } } });
    st.retrieved = sub({ price: 'price_test_pro', product: undefined });
    await send({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_r', metadata: { tenant_id: A, product: 'receivables' } } } });
    expect(writes()).toEqual([]);
  });

  it('a quantity change updates the blocks on the row that names this subscription only', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ quantity: 2, product: 'receivables' }) } });
    const [w] = writes();
    expect(w.sql).toMatch(/^UPDATE receivables_subscriptions SET status = \?, blocks = \?/);
    expect(w.sql).toMatch(/WHERE stripe_subscription_id = \? AND tenant_id = \?$/);
    expect(w.args).toEqual(['active', 2, PRICE, '2026-01-01T00:00:00.000Z', expect.any(String), 'sub_r', A]);
  });

  it('an untagged subscription on the Receivables price is still Receivables', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ quantity: 4, tenant: null }) } });
    const [w] = writes();
    expect(w.sql).toMatch(/^UPDATE receivables_subscriptions/);
    expect(w.sql).toMatch(/WHERE stripe_subscription_id = \?$/);
  });

  it('a subscription tagged for Receivables on any other price changes nothing', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_other', product: 'receivables' }) } });
    await send({ type: 'customer.subscription.deleted', data: { object: sub({ price: 'price_other', product: 'receivables' }) } });
    expect(writes()).toEqual([]);
    expect(st.sql.some((c) => /\bsubscriptions\b/.test(c.sql) && !/receivables_subscriptions/.test(c.sql))).toBe(false);
  });

  it('a cancel puts the account back on Free and deletes nothing', async () => {
    await send({ type: 'customer.subscription.deleted', data: { object: sub({ product: 'receivables', status: 'canceled' }) } });
    const [w] = writes();
    expect(w.sql).toMatch(/^UPDATE receivables_subscriptions SET plan = 'free', status = 'canceled', blocks = NULL/);
    expect(st.sql.some((c) => /^DELETE /.test(c.sql))).toBe(false);
  });

  it('a tracker event never reaches the Receivables handler', async () => {
    await send({ type: 'customer.subscription.updated', data: { object: sub({ price: 'price_test_pro' }) } });
    expect(st.sql.some((c) => /receivables_subscriptions/.test(c.sql))).toBe(false);
    expect(writes()[0]?.sql).toMatch(/^UPDATE subscriptions SET/);
  });
});

describe('checkout and the billing page', () => {
  const post = (h: typeof checkout, path: string) => call(h, `https://app.test${path}`);

  it('checkout sells the Receivables price by quantity, tagged, with no promotion code box', async () => {
    const res = await post(checkout, '/api/verify/receivables/billing/checkout');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, url: 'https://checkout.stripe.test/s' });
    const p = stripeMock.createSession.mock.calls[0][0];
    expect(p.mode).toBe('subscription');
    expect(p.line_items).toEqual([{ price: PRICE, quantity: 1, adjustable_quantity: { enabled: true, minimum: 1, maximum: 99 } }]);
    expect(p.allow_promotion_codes).toBeUndefined();
    expect(p.metadata).toEqual({ tenant_id: A, product: 'receivables' });
    expect(p.subscription_data).toEqual({ metadata: { tenant_id: A, product: 'receivables' } });
    expect(p.managed_payments).toEqual({ enabled: true });
    expect(p.customer_email).toBe('buyer@example.test');
    expect(p.success_url).toBe('https://app.test/receivables/billing?billing=done');
  });

  it('reuses the Stripe customer the account already pays the tracker with', async () => {
    st.trackerCustomer = 'cus_tracker';
    await post(checkout, '/api/verify/receivables/billing/checkout');
    const p = stripeMock.createSession.mock.calls[0][0];
    expect(p.customer).toBe('cus_tracker');
    expect(p.customer_email).toBeUndefined();
  });

  it('a second checkout is refused while a subscription is open: more blocks are a quantity change', async () => {
    st.row = { plan: 'standard', status: 'active', stripe_customer_id: 'cus_r', stripe_subscription_id: 'sub_r' };
    const res = await post(checkout, '/api/verify/receivables/billing/checkout');
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: 'already_subscribed' });
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });

  it('refuses the demo, the owner (no limit, never buys), an unverified email, and a missing price', async () => {
    st.signedIn = { tenantId: A, isDemo: true };
    expect((await post(checkout, '/api/verify/receivables/billing/checkout')).status).toBe(403);
    st.signedIn = { tenantId: OWNER_TENANT_ID, isDemo: false };
    expect((await post(checkout, '/api/verify/receivables/billing/checkout')).status).toBe(403);
    st.signedIn = { tenantId: A, isDemo: false };
    st.verified = false;
    expect((await post(checkout, '/api/verify/receivables/billing/checkout')).status).toBe(403);
    st.verified = true;
    vi.stubEnv('STRIPE_PRICE_RECEIVABLES_STANDARD', '');
    expect((await post(portal, '/api/verify/receivables/billing/portal')).status).toBe(403);
    expect(stripeMock.createSession).not.toHaveBeenCalled();
  });

  it('the billing page needs a subscription, allows only the quantity of the one price, prorated at once, and is set up once', async () => {
    expect((await post(portal, '/api/verify/receivables/billing/portal')).status).toBe(409);

    st.row = { plan: 'standard', status: 'active', stripe_customer_id: 'cus_r', stripe_subscription_id: 'sub_r' };
    const res = await post(portal, '/api/verify/receivables/billing/portal');
    expect(await res.json()).toEqual({ ok: true, url: 'https://billing.stripe.test/p' });
    const cfg = stripeMock.portalConfig.mock.calls[0][0];
    expect(cfg.features.subscription_update).toEqual({
      enabled: true, default_allowed_updates: ['quantity'],
      products: [{ product: 'prod_test_receivables', prices: [PRICE] }], proration_behavior: 'always_invoice',
      // A removed block stays until the end of the paid month: no credit is ever created.
      schedule_at_period_end: { conditions: [{ type: 'decreasing_item_amount' }] },
    });
    expect(st.cache).toHaveProperty(`stripe:portal:receivables:v2:${PRICE}`);
    expect(cfg.features.subscription_cancel).toEqual({ enabled: true, mode: 'at_period_end' });
    expect(stripeMock.portalSession.mock.calls[0][0]).toEqual({ customer: 'cus_r', configuration: 'bpc_test', return_url: 'https://app.test/receivables/billing' });

    await post(portal, '/api/verify/receivables/billing/portal');
    expect(stripeMock.portalConfig).toHaveBeenCalledTimes(1);
  });
});
