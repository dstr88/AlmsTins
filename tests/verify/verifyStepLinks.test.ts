import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { verifyStepHref, REGISTER_FIELD, ADDRESS_LIST, PROVE_GUIDE } from '../../src/lib/verifyStepLinks';

/** The three Verify steps on the dashboard are links. Each target must exist where it points. */
describe('where each step links', () => {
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

  it('every target is drawn where it points', () => {
    const read = (f: string) => readFileSync(f, 'utf8');
    expect(read('src/components/verify/FirstRunCard.tsx')).toContain(`id="${REGISTER_FIELD.slice(1)}"`);
    expect(read('src/components/verify/ProveGuide.tsx')).toContain(`id="${PROVE_GUIDE.slice(1)}"`);
    expect(ADDRESS_LIST).toBe('#vd-sec-address');
    expect(read('src/components/verify/VerifyDashboard.tsx')).toContain('id={`vd-sec-${kind}`}');
    const business = read('src/components/verifyBusiness/VerifyBusinessPage.astro');
    expect(business).toContain('<Section id="prove"');
    expect(business).toContain('<Section id="payer"');
  });
});
