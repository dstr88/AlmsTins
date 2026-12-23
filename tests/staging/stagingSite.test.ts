import { describe, it, expect, vi } from 'vitest';

// The plan tables sit beside database code; these tests read only the tables.
vi.mock('@/lib/db', () => ({ db: {} }));
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { siteMode, stripeKeyMode, stripeModeProblem, markStagingHtml, STAGING_BANNER_TEXT } from '@/lib/siteMode';
import { markStagingResponse } from '@/middleware/staging';
import { PLANS } from '@/lib/subscriptions';
import { VERIFY_PLANS } from '@/lib/verifyPlans';
import { AGENTICS_PAID_SIZES } from '@/lib/agentVault/plans';
import { BLOCK_MONTHLY_USD } from '@/lib/receivables/billing';
// @ts-expect-error: a plain .mjs script with no types
import { TEST_PRICES, WEBHOOK_EVENTS, TAX_CODE, isTestKey, setUpTestPrices } from '../../src/scripts/stagingTestPrices.mjs';

/**
 * The test copy of the site (Dec 12, 2026): SITE_MODE=staging runs the same code with Stripe's
 * test keys, so purchases can be tried with test cards. It shows a banner on every page, is never
 * indexed, and each copy refuses the other's kind of Stripe key.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

describe('site mode', () => {
  it('is staging only when SITE_MODE says so; anything else is the live site', () => {
    expect(siteMode({ SITE_MODE: 'staging' })).toBe('staging');
    expect(siteMode({ SITE_MODE: ' Staging ' })).toBe('staging');
    expect(siteMode({})).toBe('live');
    expect(siteMode({ SITE_MODE: 'live' })).toBe('live');
    expect(siteMode({ SITE_MODE: 'stage' })).toBe('live');
  });

  it('reads a Stripe key mode from its prefix', () => {
    expect(stripeKeyMode('sk_live_abc')).toBe('live');
    expect(stripeKeyMode('rk_live_abc')).toBe('live');
    expect(stripeKeyMode('sk_test_abc')).toBe('test');
    expect(stripeKeyMode('rk_test_abc')).toBe('test');
    expect(stripeKeyMode(undefined)).toBeNull();
    expect(stripeKeyMode('pk_test_abc')).toBeNull();
  });

  it('stops billing when the key is the wrong mode for this copy', () => {
    expect(stripeModeProblem({ SITE_MODE: 'staging', STRIPE_SECRET_KEY: 'sk_live_x' })).toMatch(/live Stripe key/);
    expect(stripeModeProblem({ STRIPE_SECRET_KEY: 'sk_test_x' })).toMatch(/test key/);
    expect(stripeModeProblem({ SITE_MODE: 'staging', STRIPE_SECRET_KEY: 'sk_test_x' })).toBeNull();
    expect(stripeModeProblem({ STRIPE_SECRET_KEY: 'sk_live_x' })).toBeNull();
    expect(stripeModeProblem({ SITE_MODE: 'staging' })).toBeNull();
  });

  it('checks the key in the one route every checkout and billing page goes through, before anything else runs', () => {
    const src = read('src/lib/billing/server/route.ts');
    const guard = src.indexOf('stripeModeProblem()');
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(src.indexOf('getAuthSession(request)'));
    expect(guard).toBeLessThan(src.indexOf("import('@/lib/stripe')"));
    expect(src).toContain("error: 'stripe_mode' }, 503");
  });
});

describe('staging marks', () => {
  const page = '<html><head><title>x</title></head><body class="a"><main>hi</main></body></html>';

  it('adds the banner right after <body> and its stylesheet before </head>', () => {
    const out = markStagingHtml(page);
    expect(out).toContain(`<body class="a"><div class="staging-banner" role="status">${STAGING_BANNER_TEXT}</div><main>`);
    expect(out).toContain('<link rel="stylesheet" href="/staging-banner.css" /></head>');
    expect(markStagingHtml('{"ok":true}')).toBe('{"ok":true}');
  });

  it('marks every response noindex, and only HTML gets the banner', async () => {
    const html = await markStagingResponse(new Response(page, { status: 200, headers: { 'content-type': 'text/html', 'content-length': '10' } }));
    expect(html.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(html.headers.get('content-length')).toBeNull();
    expect(await html.text()).toContain(STAGING_BANNER_TEXT);

    const json = await markStagingResponse(new Response('{"a":1}', { status: 201, headers: { 'content-type': 'application/json' } }));
    expect(json.status).toBe(201);
    expect(json.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    expect(await json.text()).toBe('{"a":1}');

    const redirect = await markStagingResponse(new Response(null, { status: 302, headers: { location: '/x' } }));
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get('location')).toBe('/x');
  });

  it('runs first in the middleware chain, so it sees every response', () => {
    expect(read('src/middleware.ts')).toContain('export const onRequest = sequence(stagingMarks, routeRequest);');
    expect(read('public/staging-banner.css')).toContain('.staging-banner');
  });
});

describe('the Stripe test-price script', () => {
  const amount = (env: string) => TEST_PRICES.find((p: { env: string }) => p.env === env)?.usd;

  it('refuses anything but a test key', () => {
    expect(isTestKey('sk_test_1')).toBe(true);
    expect(isTestKey('rk_test_1')).toBe(true);
    expect(isTestKey('sk_live_1')).toBe(false);
    expect(isTestKey('')).toBe(false);
    expect(isTestKey(undefined)).toBe(false);
  });

  it('makes a price for every STRIPE_PRICE_ setting the app reads', () => {
    const names = new Set<string>();
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = path.join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|astro|mjs)$/.test(f)) for (const m of readFileSync(p, 'utf8').matchAll(/STRIPE_PRICE_[A-Z0-9_]+/g)) names.add(m[0]);
      }
    };
    walk(path.join(ROOT, 'src/lib'));
    walk(path.join(ROOT, 'src/pages'));
    const made = new Set(TEST_PRICES.map((p: { env: string }) => p.env));
    expect([...names].filter((n) => !made.has(n))).toEqual([]);
  });

  it('uses the same amounts as the plan tables', () => {
    for (const id of ['starter', 'pro', 'unlimited'] as const) {
      expect(amount(`STRIPE_PRICE_${id.toUpperCase()}_MONTHLY`)).toBe(PLANS[id].monthlyPrice);
      expect(amount(`STRIPE_PRICE_${id.toUpperCase()}_YEARLY`)).toBe(PLANS[id].yearlyPrice);
    }
    expect(amount('STRIPE_PRICE_VERIFY_BUSINESS')).toBe(VERIFY_PLANS.business.monthlyUsd);
    expect(amount('STRIPE_PRICE_VERIFY_BUSINESS_YEARLY')).toBe(VERIFY_PLANS.business.yearlyUsd);
    expect(amount('STRIPE_PRICE_VERIFY_PRO')).toBe(VERIFY_PLANS.pro.monthlyUsd);
    expect(amount('STRIPE_PRICE_VERIFY_PRO_YEARLY')).toBe(VERIFY_PLANS.pro.yearlyUsd);
    expect(amount('STRIPE_PRICE_AGENTICS_20')).toBe(AGENTICS_PAID_SIZES.wallets20.monthlyUsd);
    expect(amount('STRIPE_PRICE_AGENTICS_20_YEARLY')).toBe(AGENTICS_PAID_SIZES.wallets20.yearlyUsd);
    expect(amount('STRIPE_PRICE_AGENTICS_100')).toBe(AGENTICS_PAID_SIZES.wallets100.monthlyUsd);
    expect(amount('STRIPE_PRICE_AGENTICS_100_YEARLY')).toBe(AGENTICS_PAID_SIZES.wallets100.yearlyUsd);
    expect(amount('STRIPE_PRICE_RECEIVABLES_STANDARD')).toBe(BLOCK_MONTHLY_USD);
  });

  // Checkout turns on Managed Payments, which refuses a product with no tax code (Dec 13, 2026).
  type Call = [string, ...unknown[]];
  const fakeStripe = (opts: { pricesExist: boolean; taxCode: string | null }) => {
    const calls: Call[] = [];
    return {
      calls,
      stripe: {
        prices: {
          list: async ({ lookup_keys }: { lookup_keys: string[] }) =>
            ({ data: opts.pricesExist ? [{ id: `price_${lookup_keys[0]}`, product: 'prod_old' }] : [] }),
          create: async (a: { lookup_key: string }) => { calls.push(['prices.create', a]); return { id: `price_${a.lookup_key}` }; },
        },
        products: {
          search: async () => ({ data: [] }),
          create: async (a: { name: string }) => { calls.push(['products.create', a]); return { id: `prod_${a.name}` }; },
          retrieve: async (id: string) => { calls.push(['products.retrieve', id]); return { id, tax_code: opts.taxCode }; },
          update: async (id: string, a: unknown) => { calls.push(['products.update', id, a]); return { id }; },
        },
        webhookEndpoints: { list: async () => ({ data: [] }), create: async () => ({ secret: 'whsec_x' }) },
      },
    };
  };

  it('uses a Stripe product tax code', () => {
    expect(TAX_CODE).toMatch(/^txcd_\d{8}$/);
  });

  it('makes every new product with the tax code', async () => {
    const f = fakeStripe({ pricesExist: false, taxCode: null });
    const lines = await setUpTestPrices(f.stripe);
    const made = f.calls.filter((c) => c[0] === 'products.create').map((c) => c[1] as { tax_code?: string });
    expect(made.length).toBe(new Set(TEST_PRICES.map((p: { product: string }) => p.product)).size);
    expect(made.every((p) => p.tax_code === TAX_CODE)).toBe(true);
    expect(lines.length).toBe(TEST_PRICES.length);
  });

  it('adds the tax code to a product an earlier run made without it, once, and leaves the prices alone', async () => {
    const f = fakeStripe({ pricesExist: true, taxCode: null });
    await setUpTestPrices(f.stripe);
    expect(f.calls.filter((c) => c[0] === 'products.update')).toEqual([['products.update', 'prod_old', { tax_code: TAX_CODE }]]);
    expect(f.calls.some((c) => c[0] === 'prices.create' || c[0] === 'products.create')).toBe(false);
  });

  it('changes nothing when the product already has the tax code', async () => {
    const f = fakeStripe({ pricesExist: true, taxCode: TAX_CODE });
    await setUpTestPrices(f.stripe);
    expect(f.calls.some((c) => c[0] === 'products.update')).toBe(false);
  });

  it('subscribes the webhook to every event the app handles', () => {
    const src = read('src/pages/api/billing/webhook.ts');
    const handled = [...src.matchAll(/case '([a-z_.]+)'/g)].map((m) => m[1]);
    expect([...WEBHOOK_EVENTS].sort()).toEqual([...handled].sort());
  });
});
