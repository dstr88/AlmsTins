import { describe, it, expect, beforeAll } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as dash from '../../src/i18n/dashboard/verify';
import { getVerifyPlanNotice } from '../../src/i18n/emails/verifyPlanNotice';
import { PLAN_PAGES } from '../../src/lib/billing/planPages';

/**
 * Verify's words match what Verify does (owner decision, Dec 14, 2026: "The documentation should
 * reflect reality"; at a limit, point to the upgrade link instead of an email address).
 *
 *   - A full list below the largest plan, and the plan-end notice, link to Verify's Billing & Plan
 *     page and name no email address. The largest plan (Pro) still asks to get in touch.
 *   - Watching a pay-to page is not open to owners (the dashboard shows it as coming soon), so no
 *     public page says Almstins re-checks "any page you ask it to watch".
 *   - A payment QR or link is proven only once the account has proven a domain.
 *   - A DNS record proves the domain, never an address.
 *   - /verify-record does not claim the reader needn't trust the site.
 */

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const LOCALES = { en: dash.en, es: dash.es, fr: dash.fr };
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

let View: (p: any) => React.ReactElement;
let PlanNotice: (p: any) => React.ReactElement;
beforeAll(async () => {
  (globalThis as any).React = React;
  View = (await import('../../src/components/verify/VerifyDashboard')).VerifyDashboardView as any;
  PlanNotice = (await import('../../src/components/verify/PlanNotice')).PlanNotice as any;
});

const dest = (id: string, kind: 'address' | 'qr') => ({
  id, kind, rail: kind === 'qr' ? 'stripe' : 'bitcoin', value: `made-up-${id}`, label: null, displayHint: null,
  proofStatus: 'unproven', proofMethod: 'none', proofDomain: null, domainAnchoredAt: null,
  lastConfirmedAt: null, provenAt: null, registeredAt: '2026-12-01 12:00:00',
  monitorUrl: null, monitorStatus: null, monitorCheckedAt: null,
});

function renderFull(planId: string, planName: string, limits: { address: number | null; qr: number | null; total: number | null }, count: number): string {
  const destinations = Array.from({ length: count }, (_, i) => dest(`d-${i}`, i < (limits.address ?? count) ? 'address' : 'qr'));
  return renderToStaticMarkup(React.createElement(View, {
    t: dash.en, isDemo: false, entitiesApproved: false, firstRun: false,
    destinations, limits, planName, planId, loading: false, error: null,
    firstId: null, proveRequest: null, billing: null,
    onChange: () => {}, onRegisteredFirst: () => {}, onStartProof: () => {},
  }));
}

describe('a full list links to the upgrade', () => {
  it('Free at its limits: the upgrade link, no email address', () => {
    const html = renderFull('free', 'Free', { address: 2, qr: 1, total: null }, 3);
    const limits = html.match(/<p class="vd-sec__limit">.*?<\/p>/g) ?? [];
    expect(limits).toHaveLength(2);
    for (const p of limits) {
      expect(p).toContain(`href="${PLAN_PAGES.verify}"`);
      expect(text(p)).toContain(dash.en.upgradeLink);
      expect(text(p)).not.toMatch(/get in touch|@almstins\.com/i);
    }
  });

  it('Business at its total: the upgrade link', () => {
    const html = renderFull('business', 'Business', { address: null, qr: null, total: 10 }, 10);
    expect(html).toContain(`href="${PLAN_PAGES.verify}"`);
    expect(text(html)).toContain('upgrade to a larger plan on Billing & Plan');
  });

  it('Pro, the largest plan: no upgrade link, still asks to get in touch', () => {
    const html = renderFull('pro', 'Pro', { address: null, qr: null, total: 50 }, 50);
    expect(html).not.toContain(`href="${PLAN_PAGES.verify}"`);
    expect(text(html)).toContain('contact us for a larger plan');
  });

  it('every language says where to upgrade and names no email address', () => {
    for (const [lang, t] of Object.entries(LOCALES)) {
      for (const s of [t.limitReached, t.planLimitReached, t.planNoticeRestore]) {
        expect(s, `${lang}: ${s}`).not.toMatch(/@almstins\.com|get in touch|escríbenos|écrivez-nous/i);
        expect(s, `${lang}: ${s}`).toMatch(/Billing & Plan|Facturación y plan|Facturation et plan/);
      }
    }
  });
});

describe('the plan-end notice', () => {
  it('the banner links to the upgrade', () => {
    const html = renderToStaticMarkup(React.createElement(PlanNotice, {
      t: dash.en, notice: { startedOn: '2026-12-01', pauseOn: '2026-12-15', inForce: false },
      planName: 'Free', limits: { address: 2, qr: 1, total: null }, held: 5, upgradeHref: PLAN_PAGES.verify,
    }));
    expect(html).toContain(`href="${PLAN_PAGES.verify}"`);
    expect(text(html)).not.toMatch(/@almstins\.com/);
  });

  it('the email gives the Billing & Plan address in every language, and no email address', () => {
    for (const lang of ['en', 'es', 'fr'] as const) {
      const { text: body } = getVerifyPlanNotice(lang).render({
        day: 0, planName: 'Free', limits: { address: 2, qr: 1, total: null }, held: 5, pauseOn: '2026-12-15', appBase: 'https://almstins.com',
      });
      expect(body, lang).toContain(`https://almstins.com${PLAN_PAGES.verify}`);
      expect(body, lang).not.toMatch(/@almstins\.com/);
    }
  });
});

describe('public pages describe only what is live', () => {
  const PUBLIC = ['src/i18n/verify.ts', 'src/i18n/verifyBusiness.ts', 'src/i18n/learn.ts', 'src/i18n/verifyScan.ts', 'src/i18n/walletChecker.ts'];

  it('no page offers to watch a page for the owner', () => {
    for (const f of PUBLIC) expect(read(f), f).not.toMatch(/page you ask it to watch|página que le pidas vigilar|page que vous lui demandez de surveiller/);
  });

  it('a payment QR is not proven just by registering it', () => {
    const src = read('src/i18n/verify.ts');
    expect(src).not.toMatch(/proven when you register it|demostrado al registrarlo|prouvé dès que vous l’enregistrez/);
    expect(src).toContain('proven once your account has proven a domain');
  });

  it('no page says a DNS record proves an address', () => {
    for (const f of PUBLIC) {
      expect(read(f), f).not.toMatch(/via a DNS record|mediante un registro DNS|via un enregistrement DNS|a file or DNS record on your domain|archivo o registro DNS en tu dominio|fichier ou un enregistrement DNS sur votre domaine/);
    }
  });

  it('/verify-record does not claim the reader need not trust the site', () => {
    const src = read('src/components/recordProof/VerifyRecord.tsx');
    expect(src).not.toMatch(/do not have to trust this site|full offline trust/);
    expect(src).toContain('the offline verifier');
  });
});
