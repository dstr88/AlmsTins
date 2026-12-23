/**
 * Agentics texts that once said something the product did not do (owner decision, Dec 14, 2026: "The documentation
 * should reflect reality"). Each test holds one of them to what the code does.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as policy from '../../src/i18n/privacyPolicy';
import * as terms from '../../src/i18n/termsOfService';
import * as prices from '../../src/i18n/prices';
import { enOpen, opening } from '../../src/i18n/agentics';
import { AGENTICS_PAID_SIZES } from '../../src/lib/agentVault/plans';

const LANGS = ['en', 'es', 'fr'] as const;
const source = (rel: string) => readFileSync(path.resolve(import.meta.dirname, '../..', rel), 'utf8');

describe('the User Agreement, Part B.9', () => {
  const opener = { en: 'Early access. A Free plan, with paid plans for more capacity.', es: 'Acceso anticipado. Un plan gratuito, con planes de pago para más capacidad.', fr: 'Accès anticipé. Un plan gratuit, avec des plans payants pour plus de capacité.' };
  it.each(LANGS)('%s: opens by saying there is a Free plan and paid plans, not that Agentics is offered free', (lang) => {
    const body = terms[lang].body;
    const b9 = body.slice(body.indexOf('<h2>B.9 '), body.indexOf('<strong>B.9.1 '));
    expect(b9).toContain(opener[lang]);
    expect(b9).not.toMatch(/Currently offered free|Actualmente se ofrece de forma gratuita|Actuellement proposé gratuitement/);
  });
});

describe('the Privacy Policy, Section 5', () => {
  it.each(LANGS)('%s: names the Base node the Agent Vault reads token transfers from', (lang) => {
    const body = policy[lang].body;
    const s5 = body.slice(body.indexOf('<h2>5.'), body.indexOf('<h2>6.'));
    expect(s5).toMatch(/Base[^.]*Coinbase Developer Platform/);
  });
});

describe('the Agentics cards on /prices', () => {
  it.each(LANGS)('%s: give a yearly price, placed from plans.ts', (lang) => {
    expect(prices[lang].agentics.paid.yearly).toContain('{price}');
    expect(source('src/components/prices.astro')).toMatch(/t\.agentics\.paid\.yearly\.replace\('\{price\}'[^\n]*size\.yearlyUsd/);
  });
  it('plans.ts sets the yearly prices the Agreement names', () => {
    expect([AGENTICS_PAID_SIZES.wallets20.yearlyUsd, AGENTICS_PAID_SIZES.wallets100.yearlyUsd]).toEqual([990, 2990]);
  });
});

describe('the Agentics letters', () => {
  it('the opening letter does not say paid plans come later', () => {
    expect(opening.letter.paragraphs.join(' ')).not.toMatch(/Paid plans come later|nothing to buy/);
    expect(opening.letter.paragraphs.join(' ')).toMatch(/Larger plans are sold online: 20 wallets for \$99 a month, or 100 for \$299/);
  });
  it('the welcome letter says alert emails are always on', () => {
    expect(enOpen.letter.why).toMatch(/Alerts are always on/);
  });
});

describe('the API docs FAQ', () => {
  it('names Verify’s Free plan as the free way to prove a destination', () => {
    const docs = source('src/pages/agentics/docs.astro');
    expect(docs).not.toContain('(2 wallets, no card)');
    expect(docs).toContain("prove a destination yourself on Verify's Free plan (two wallet addresses and one payment QR code or link, no card)");
  });
});
