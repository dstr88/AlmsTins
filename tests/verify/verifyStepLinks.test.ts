import { describe, it, expect, beforeAll } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { verifyStepHref, REGISTER_FIELD, ADDRESS_LIST, PROVE_GUIDE, DASHBOARD } from '../../src/lib/verifyStepLinks';
import { VerifySteps } from '../../src/components/verify/VerifySteps';
import { getVerifyDashboard } from '../../src/i18n/dashboard/verify';

/**
 * The three Verify steps (register, prove, share) are one component, VerifySteps.tsx, shown on the Verify
 * dashboard and on the Verify business page above "How a business proves its addresses" and "What a payer
 * sees". Every step is a link, and every target must exist where it points.
 */
const read = (f: string) => readFileSync(f, 'utf8');

// The unit config compiles JSX to React.createElement, as the other render tests here assume.
beforeAll(() => {
  (globalThis as any).React = React;
});

describe('where each step links on the dashboard', () => {
  it('on the first-run screen: the field, then the business page in the reader\'s language', () => {
    expect(verifyStepHref('register', 'register', 'en')).toBe('#vfr-card-value');
    expect(verifyStepHref('prove', 'register', 'en')).toBe('/verify/business#prove');
    expect(verifyStepHref('share', 'register', 'es')).toBe('/verify/business/es#payer');
    expect(verifyStepHref('prove', 'register', 'fr')).toBe('/verify/business/fr#prove');
  });

  it('on the proving screen: the address list, the guide on screen, then the business page', () => {
    expect(verifyStepHref('register', 'prove', 'en')).toBe('#vd-sec-address');
    expect(verifyStepHref('prove', 'prove', 'en')).toBe('#vpg-title');
    expect(verifyStepHref('share', 'prove', 'en')).toBe('/verify/business#payer');
  });
});

describe('where each step links on the business page', () => {
  it('Register goes back to the dashboard\'s address field; Prove and Share stay on the page, in every language', () => {
    for (const lang of ['en', 'es', 'fr'] as const) {
      for (const current of ['prove', 'share'] as const) {
        expect(verifyStepHref('register', current, lang, 'business')).toBe('/dashboard/verify#vfr-card-value');
        expect(verifyStepHref('prove', current, lang, 'business')).toBe('#prove');
        expect(verifyStepHref('share', current, lang, 'business')).toBe('#payer');
      }
    }
    expect(DASHBOARD).toBe('/dashboard/verify#vfr-card-value');
  });

  it('draws the section it sits in as the highlighted step, marks nothing done, and says so as a location', () => {
    const html = renderToStaticMarkup(React.createElement(VerifySteps, { t: getVerifyDashboard('es'), current: 'share', place: 'business' }));
    expect(html).toContain('class="vfr-steps vfr-steps--business"');
    expect(html).toContain('vfr-steps__step--current" aria-current="location"><a class="vfr-steps__link" href="#payer"><span class="vfr-steps__num" aria-hidden="true">3<');
    expect(html).not.toContain('vfr-steps__step--done');
    expect(html).not.toContain('✓');
    expect(html).toContain('href="/dashboard/verify#vfr-card-value"');
    expect(html).toContain('href="#prove"');
    expect(html).toContain(getVerifyDashboard('es').firstStepShare);
  });

  it('sits at the top of the two sections, in that order, rendered without a script', () => {
    const page = read('src/components/verifyBusiness/VerifyBusinessPage.astro');
    const prove = page.indexOf('<Section id="prove"');
    const payer = page.indexOf('<Section id="payer"');
    const inProve = page.indexOf('<VerifySteps t={steps} current="prove" place="business" />');
    const inPayer = page.indexOf('<VerifySteps t={steps} current="share" place="business" />');
    expect(prove).toBeGreaterThan(-1);
    expect(inProve).toBeGreaterThan(prove);
    expect(inProve).toBeLessThan(page.indexOf('<ProofSteps'));
    expect(inPayer).toBeGreaterThan(payer);
    expect(inPayer).toBeLessThan(page.indexOf('<ScanResults'));
    expect(page.match(/<VerifySteps /g)).toHaveLength(2);
    expect(page).not.toMatch(/<VerifySteps[^>]*client:/);
  });
});

describe('every target is drawn where it points', () => {
  it('the dashboard anchors and the business page sections exist', () => {
    expect(read('src/components/verify/FirstRunCard.tsx')).toContain(`id="${REGISTER_FIELD.slice(1)}"`);
    expect(read('src/components/verify/ProveGuide.tsx')).toContain(`id="${PROVE_GUIDE.slice(1)}"`);
    expect(ADDRESS_LIST).toBe('#vd-sec-address');
    expect(read('src/components/verify/VerifyDashboard.tsx')).toContain('id={`vd-sec-${kind}`}');
    const business = read('src/components/verifyBusiness/VerifyBusinessPage.astro');
    expect(business).toContain('<Section id="prove"');
    expect(business).toContain('<Section id="payer"');
  });
});

describe('one component with its own stylesheet', () => {
  it('VerifySteps.tsx imports VerifySteps.css and has no style of its own', () => {
    const src = read('src/components/verify/VerifySteps.tsx');
    expect(src).toContain("import './VerifySteps.css';");
    expect(src).not.toMatch(/\bstyle=/);
  });

  it('VerifySteps.css takes every color from the shared tokens, and the first-run sheet no longer holds the steps', () => {
    const css = read('src/components/verify/VerifySteps.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(/);
    expect(css).toMatch(/var\(--accent\)/);
    expect(read('src/components/verify/VerifyFirstRun.css')).not.toContain('.vfr-steps');
  });
});
