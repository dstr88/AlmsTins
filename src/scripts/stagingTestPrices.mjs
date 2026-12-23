#!/usr/bin/env node
/**
 * Sets up Stripe TEST mode for the test copy of the site (docs/staging-runbook.md): one product
 * per plan, a test price for each Render setting the app reads, and, with --webhook, the webhook
 * that tells the test copy about purchases. Prints the settings to paste into the staging service.
 *
 * Run on your own computer, with your Stripe TEST secret key in the environment only:
 *
 *   STRIPE_TEST_KEY=sk_test_... node src/scripts/stagingTestPrices.mjs --webhook https://<staging address>
 *
 * It refuses any key that is not a test key, so it can never create anything in live mode.
 * Running it again reuses what it made before (found by lookup key); the webhook is made only once.
 * Every product carries TAX_CODE: checkout turns on Stripe Managed Payments, which refuses a product
 * with no tax code. A run also adds the code to products an earlier run made without it.
 *
 * The amounts must match the app's plan tables; tests/staging/stagingSite.test.ts checks them.
 */
import Stripe from 'stripe';

/** Render setting → the test price to make. Amounts in whole US dollars. */
export const TEST_PRICES = [
  // Wallet tracker (src/lib/subscriptions.ts)
  { env: 'STRIPE_PRICE_STARTER_MONTHLY', product: 'Almstins Starter', usd: 7, interval: 'month' },
  { env: 'STRIPE_PRICE_STARTER_YEARLY', product: 'Almstins Starter', usd: 70, interval: 'year' },
  { env: 'STRIPE_PRICE_PRO_MONTHLY', product: 'Almstins Pro', usd: 20, interval: 'month' },
  { env: 'STRIPE_PRICE_PRO_YEARLY', product: 'Almstins Pro', usd: 200, interval: 'year' },
  { env: 'STRIPE_PRICE_UNLIMITED_MONTHLY', product: 'Almstins Unlimited', usd: 39, interval: 'month' },
  { env: 'STRIPE_PRICE_UNLIMITED_YEARLY', product: 'Almstins Unlimited', usd: 400, interval: 'year' },
  // Verify (src/lib/verifyPlans.ts)
  { env: 'STRIPE_PRICE_VERIFY_BUSINESS', product: 'Almstins Verify Business', usd: 99, interval: 'month' },
  { env: 'STRIPE_PRICE_VERIFY_BUSINESS_YEARLY', product: 'Almstins Verify Business', usd: 990, interval: 'year' },
  { env: 'STRIPE_PRICE_VERIFY_PRO', product: 'Almstins Verify Pro', usd: 299, interval: 'month' },
  { env: 'STRIPE_PRICE_VERIFY_PRO_YEARLY', product: 'Almstins Verify Pro', usd: 2990, interval: 'year' },
  // Agentics (src/lib/agentVault/plans.ts)
  { env: 'STRIPE_PRICE_AGENTICS_20', product: 'Almstins Agentics 20 wallets', usd: 99, interval: 'month' },
  { env: 'STRIPE_PRICE_AGENTICS_20_YEARLY', product: 'Almstins Agentics 20 wallets', usd: 990, interval: 'year' },
  { env: 'STRIPE_PRICE_AGENTICS_100', product: 'Almstins Agentics 100 wallets', usd: 299, interval: 'month' },
  { env: 'STRIPE_PRICE_AGENTICS_100_YEARLY', product: 'Almstins Agentics 100 wallets', usd: 2990, interval: 'year' },
  // Receivables, a price per block (src/lib/receivables/billing.ts)
  { env: 'STRIPE_PRICE_RECEIVABLES_STANDARD', product: 'Almstins Receivables Standard', usd: 95, interval: 'month' },
];

/**
 * Stripe's product tax code for every test product: software as a service, business use. Managed
 * Payments (src/lib/billing/server/checkout.ts) refuses checkout for a product without one.
 */
export const TAX_CODE = 'txcd_10103001';

/** The events the app's webhook handles (src/pages/api/billing/webhook.ts). */
export const WEBHOOK_EVENTS = ['checkout.session.completed', 'customer.subscription.updated', 'customer.subscription.deleted'];

export const isTestKey = (key) => /^(sk|rk)_test_/.test(String(key ?? '').trim());

const lookupKey = (env) => `staging_${env.toLowerCase()}`;

const idOf = (ref) => (typeof ref === 'string' ? ref : ref?.id ?? null);

/**
 * Makes (or finds) the test products and prices, gives every product TAX_CODE, and, with a site
 * address, makes the webhook. Answers the Render lines to print.
 */
export async function setUpTestPrices(stripe, site = null) {
  const products = new Map();
  const taxed = new Set();
  const withTaxCode = async (productId) => {
    if (taxed.has(productId)) return;
    const product = await stripe.products.retrieve(productId);
    if (idOf(product.tax_code) !== TAX_CODE) await stripe.products.update(productId, { tax_code: TAX_CODE });
    taxed.add(productId);
  };
  const lines = [];
  for (const p of TEST_PRICES) {
    const existing = await stripe.prices.list({ lookup_keys: [lookupKey(p.env)], limit: 1 });
    let price = existing.data[0];
    if (price) {
      await withTaxCode(idOf(price.product));
    } else {
      let product = products.get(p.product);
      if (!product) {
        const found = await stripe.products.search({ query: `metadata['staging_name']:'${p.product}'` });
        product = found.data[0];
        if (product) await withTaxCode(product.id);
        else {
          product = await stripe.products.create({ name: p.product, tax_code: TAX_CODE, metadata: { staging_name: p.product } });
          taxed.add(product.id);
        }
        products.set(p.product, product);
      }
      price = await stripe.prices.create({
        product: product.id,
        currency: 'usd',
        unit_amount: p.usd * 100,
        recurring: { interval: p.interval },
        lookup_key: lookupKey(p.env),
      });
    }
    lines.push(`${p.env}=${price.id}`);
  }

  if (site) {
    const url = `${site.replace(/\/$/, '')}/api/billing/webhook`;
    const hooks = await stripe.webhookEndpoints.list({ limit: 100 });
    if (hooks.data.some((h) => h.url === url)) {
      console.error(`The webhook for ${url} already exists. Its signing secret is in the Stripe dashboard (test mode).`);
    } else {
      const hook = await stripe.webhookEndpoints.create({ url, enabled_events: WEBHOOK_EVENTS });
      lines.push(`STRIPE_WEBHOOK_SECRET=${hook.secret}`);
    }
  }
  return lines;
}

async function main() {
  const key = process.env.STRIPE_TEST_KEY ?? '';
  if (!isTestKey(key)) {
    console.error('Stopped: STRIPE_TEST_KEY must be a Stripe TEST key (sk_test_... or rk_test_...). Nothing was created.');
    process.exit(1);
  }
  const at = process.argv.indexOf('--webhook');
  const site = at > 0 ? process.argv[at + 1] : null;
  if (at > 0 && !/^https:\/\/[^/]+\/?$/.test(site ?? '')) {
    console.error('Stopped: --webhook takes the test site address, like https://almstins-staging.onrender.com');
    process.exit(1);
  }

  const lines = await setUpTestPrices(new Stripe(key), site);
  console.log('\nPaste these into the staging service\'s Environment settings on Render:\n');
  console.log(lines.join('\n'));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('Stopped:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
