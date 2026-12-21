import type { Lang } from '@/lib/i18n/locale';
import { verifyBusinessHref } from '@/lib/verifyBusinessHref';

/**
 * Where each of the three Verify steps (register, prove, share) links (VerifySteps.tsx).
 *
 * On the Verify dashboard the step on screen jumps to its own form on the same page; the others
 * open the section of the Verify business page that explains them, in the reader's language.
 *   - Register: the address field on the first-run screen; once an address is registered, the
 *     dashboard's list of addresses.
 *   - Prove: the proving guide when it is on screen; otherwise "How a business proves its
 *     addresses" (#prove).
 *   - Share: "What a payer sees" (#payer), which shows the QR badge and the free scanner.
 *
 * On the business page, Register goes back to the Verify dashboard (a signed-out visitor is sent
 * through the Verify sign-in first, by the middleware), and Prove and Share jump within the page.
 */
export type VerifyStep = 'register' | 'prove' | 'share';
export type VerifyStepPlace = 'dashboard' | 'business';
export const DASHBOARD = '/dashboard/verify#vfr-card-value';

export const REGISTER_FIELD = '#vfr-card-value';
export const ADDRESS_LIST = '#vd-sec-address';
export const PROVE_GUIDE = '#vpg-title';

export function verifyStepHref(step: VerifyStep, current: VerifyStep, lang: Lang, place: VerifyStepPlace = 'dashboard'): string {
  if (place === 'business') {
    if (step === 'register') return DASHBOARD;
    return step === 'prove' ? '#prove' : '#payer';
  }
  const business = verifyBusinessHref(lang);
  if (step === 'register') return current === 'register' ? REGISTER_FIELD : ADDRESS_LIST;
  if (step === 'prove') return current === 'prove' ? PROVE_GUIDE : `${business}#prove`;
  return `${business}#payer`;
}
