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

import { isCheckedTronAddress, looksLikeTron } from './addressChecksum';
import { segwitVerdict, type SegwitVerdict } from './segwitAddress';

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
  /** The answer's level is 'listed': a website lists the address and nobody tested the wallet. */
  listedOnly?: boolean;
  /** True for a payment link or a QR payload (UPI, EMV); false for a crypto address. */
  isQrValue: boolean;
  /** The answer's `addressFormat` (addressFormatOf): a bc1…/ltc1… or Tron address's own format. */
  addressFormat?: SegwitVerdict | null;
}

/**
 * What an address's own format says, for the answer's `addressFormat`: the segwit verdict for a
 * bc1…/ltc1… address, 'typo' for a Tron address with a mistyped character or its capital letters
 * lost (no coin can reach it), and null for anything else.
 */
export function addressFormatOf(value: string): SegwitVerdict | null {
  return segwitVerdict(value) ?? (looksLikeTron(value) && !isCheckedTronAddress(value) ? 'typo' : null);
}

/** Hold-and-confirm, the one action every unproven answer asks for. */
const HOLD = 'Hold the payment and confirm it with the payee out of band.';

/** Added to a proven answer that rests on the website's list alone (level 'listed'). */
export const NOT_TESTED = 'Nobody has tested who controls the wallet.';

/** Ask again, the action for an address whose own format is wrong. */
const ASK_AGAIN = 'Hold the payment and ask the payee for the address again, copied from their wallet.';

/**
 * The sentence that leads when a bc1…/ltc1… (or, for a typo, a Tron) address's own format is wrong, whatever its proof
 * says: a typo, a broken address, an output anyone can take (BIP 341), or a version not in use.
 * The exact sentences are documented on /agentics/docs (The answers).
 */
export const ADDRESS_FORMAT_WARNINGS: Record<Exclude<SegwitVerdict, 'ok'>, string> = {
  typo: `This address has a typo: its checksum doesn't match, so one or more characters are wrong. ${ASK_AGAIN}`,
  broken: `This isn't a valid Bitcoin or Litecoin address, even though it starts like one. ${ASK_AGAIN}`,
  open: `This address's format lets anyone take coins sent to it, without a key. ${ASK_AGAIN}`,
  'unused-version': "Bitcoin doesn't use this kind of address yet. Hold the payment unless you know exactly why the payee gave it.",
};

export function checkWarning(a: CheckWarningInput): string {
  const status = statusWarning(a);
  const format = a.addressFormat && a.addressFormat !== 'ok' && !a.isQrValue ? ADDRESS_FORMAT_WARNINGS[a.addressFormat] : null;
  return format ? `${format} ${status}` : status;
}

function statusWarning(a: CheckWarningInput): string {
  const noun = a.isQrValue ? 'payment link' : 'address';
  const cost = a.isQrValue ? 'This payment may not be recoverable.' : 'A crypto payment cannot be reversed.';

  if (a.status === 'proven') {
    const by = a.domain ? ` by ${a.domain}` : '';
    const since = a.since ? ` since ${a.since}` : '';
    const base = `Proven${by}${since}. This shows who published the ${noun}. It doesn't show that this payment is the right one.${a.listedOnly ? ` ${NOT_TESTED}` : ''}`;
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
