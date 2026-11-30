/**
 * The `warning` sentence on every 200 answer from GET /api/verify/check.
 *
 * A payment agent reads the check's codes as a tool output. A code alone ("unknown") names no
 * hazard, and a note that names none does little to change what an agent does next. This sentence
 * names the hazard, what it costs and what to do instead, built only from fields the answer already
 * carries: no new data, no lookup, no judgement beyond the status itself.
 *
 * Rules held by tests/verify/checkWarning.test.ts and tests/verify/agentDocs.test.ts:
 *   - the word "safe" never appears; a proven answer says what the proof shows and what it doesn't;
 *   - Verify warns and flags and never tells an agent not to pay: every action is a hold;
 *   - a crypto address "cannot be reversed"; a payment link or QR payload (UPI, EMV) "may not be
 *     recoverable", since card and UPI payments can sometimes be pulled back.
 * The exact sentences are documented on /agentics/docs (The answers); change both together.
 */

export type CheckStatus = 'proven' | 'mismatch' | 'unanchored' | 'unknown';

export interface CheckWarningInput {
  status: CheckStatus;
  /** 'disputed' when two accounts stand behind the destination, else null. */
  reason: 'disputed' | null;
  /** The domain that anchors the destination now (the answer's `domain`), or null. */
  domain: string | null;
  /** The caller's normalized `expect`, or null when none was passed. */
  expect: string | null;
  /** The answer's `since` (YYYY-MM-DD), or null. */
  since: string | null;
  /** True for a payment link or a QR payload (UPI, EMV); false for a crypto address. */
  isQrValue: boolean;
}

/** Hold-and-confirm, the one action every unproven answer asks for. */
const HOLD = 'Hold the payment and confirm it with the payee out of band.';

export function checkWarning(a: CheckWarningInput): string {
  const noun = a.isQrValue ? 'payment link' : 'address';
  const cost = a.isQrValue ? 'This payment may not be recoverable.' : 'A crypto payment cannot be reversed.';

  if (a.status === 'proven') {
    const by = a.domain ? ` by ${a.domain}` : '';
    const since = a.since ? ` since ${a.since}` : '';
    const base = `Proven${by}${since}. This shows who published the ${noun}. It doesn't show that this payment is the right one.`;
    return a.expect ? base : `${base} Check that this is the business you mean to pay.`;
  }

  if (a.status === 'mismatch') {
    const expect = a.expect ?? 'the business you expect';
    const who = a.domain ? `proven by ${a.domain}, not by ${expect}` : `not proven by ${expect}`;
    const lowerCost = cost.charAt(0).toLowerCase() + cost.slice(1, -1);
    return `This ${noun} is ${who}. Money sent here goes to a different business than the one you expect, and ${lowerCost}. `
      + `Hold the payment and confirm the ${noun} with ${expect} through a contact you already trust.`;
  }

  if (a.status === 'unanchored') {
    return `A proof is on record for this ${noun}, but no website vouches for it now. A swapped or outdated ${noun} would look the same. ${cost} ${HOLD}`;
  }

  if (a.reason === 'disputed') {
    return `Two accounts claim this ${noun}, so nobody vouches for it until one withdraws. ${cost} ${HOLD}`;
  }

  return `No business has proven this ${noun}, so nothing here shows who receives a payment sent to it. ${cost} ${HOLD}`;
}
