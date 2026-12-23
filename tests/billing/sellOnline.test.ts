import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { en, es, fr } from '../../src/i18n/prices';
import * as terms from '../../src/i18n/termsOfService';
import { VERIFY_BILLING_OPEN } from '../../src/lib/verifyBilling';
import { AGENTICS_BILLING_OPEN } from '../../src/lib/agentVault/billing';

/**
 * Verify Business and Pro and the Agentics paid sizes are sold online to every account since
 * Dec 13, 2026 (owner decision after the staging billing tests), with Verify's founding price as a
 * Stripe coupon. Pinned: both switches are on; /prices sends a buyer to each product's Billing &
 * Plan page and no longer says these plans are sold by email; the founding line shows only while
 * Stripe says the coupon can be used, with its last day; the User Agreement (v1.22) says they are bought online, in every language.
 */
const read = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');
const BY_EMAIL = /by email|por correo|par e-mail/i;

describe('Verify and Agentics are sold online', () => {
  it('both switches are on', () => {
    expect(VERIFY_BILLING_OPEN).toBe(true);
    expect(AGENTICS_BILLING_OPEN).toBe(true);
  });

  it.each([en, es, fr])('$lang: /prices says the paid plans are bought online, and keeps the email label only for the fallback button', (t) => {
    for (const part of [t.verify, t.agentics]) {
      expect(part.tag).not.toMatch(BY_EMAIL);
      expect(part.paid.items.join(' ')).not.toMatch(BY_EMAIL);
      expect(part.paid.items.at(-1)).toMatch(/Stripe/);
      expect(part.paid.cta).not.toMatch(BY_EMAIL);
      expect(part.paid.ask).toMatch(BY_EMAIL);
    }
    expect(t.verify.paid.founding).toMatch(/12/);
    expect(t.verify.paid.foundingUntil.startsWith(t.verify.paid.founding)).toBe(true);
    expect(t.verify.paid.foundingUntil).toContain('{date}');
  });

  it('the /prices buttons open each Billing & Plan page, and the founding line waits for the coupon', () => {
    const src = read('src/components/prices.astro');
    expect(src).not.toMatch(/mailto:hello@almstins\.com\?subject=Almstins%20(—|Agentics)/);
    expect(src).toContain('href={PLAN_PAGES.verify}>{t.verify.paid.cta}');
    expect(src).toContain('href={PLAN_PAGES.agentics}>{t.agentics.paid.cta}');
    expect(src).toContain('foundingLine(t.verify.paid, await foundingCoupon(),');
  });

  it.each(['en', 'es', 'fr'] as const)('%s: the User Agreement no longer arranges these plans by email', (lang) => {
    const body = terms[lang].body;
    const clause = (id: string) => body.slice(body.indexOf(`<strong>${id} `), body.indexOf('<br/>', body.indexOf(`<strong>${id} `)));
    for (const id of ['B.5.4', 'B.9.11']) {
      expect(clause(id), id).toMatch(/Stripe/);
      expect(clause(id), id).not.toMatch(/arranged by email|sold by email|por correo electrónico y se facturan|se venden por correo|souscrits par e-mail|vendus par e-mail/i);
    }
  });
});
