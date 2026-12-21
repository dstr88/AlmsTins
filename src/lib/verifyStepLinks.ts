import type { Lang } from '@/lib/i18n/locale';
import { verifyBusinessHref } from '@/lib/verifyBusinessHref';

/**
 * Where each of the three Verify steps (register, prove, share) links, on the Verify dashboard
 * (FirstRunSteps.tsx). The step on screen jumps to its own form on the same page; the others open
 * the section of the Verify business page that explains them, in the reader's language.
 *
 *   - Register: the address field on the first-run screen; once an address is registered, the
 *     dashboard's list of addresses.
 *   - Prove: the proving guide when it is on screen; otherwise "How a business proves its
 *     addresses" (#prove).
 *   - Share: "What a payer sees" (#payer), which shows the QR badge and the free scanner.
 */
export type VerifyStep = 'register' | 'prove' | 'share';

export const REGISTER_FIELD = '#vfr-card-value';
export const ADDRESS_LIST = '#vd-sec-address';
export const PROVE_GUIDE = '#vpg-title';

export function verifyStepHref(step: VerifyStep, current: VerifyStep, lang: Lang): string {
  const business = verifyBusinessHref(lang);
  if (step === 'register') return current === 'register' ? REGISTER_FIELD : ADDRESS_LIST;
  if (step === 'prove') return current === 'prove' ? PROVE_GUIDE : `${business}#prove`;
  return `${business}#payer`;
}
