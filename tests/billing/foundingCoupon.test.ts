import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';

vi.mock('../../src/lib/db', () => ({ db: { execute: async () => ({ rows: [] }) } }));
import {
  FOUNDING_ZONE, checkoutUsesCoupon, foundingCouponState, foundingLastMoment, foundingLine,
} from '../../src/lib/verifyBilling';
import { foundingCoupon, resetFoundingCouponForTests } from '../../src/lib/billing/server/foundingCoupon';
import { isCouponRefusal } from '../../src/lib/billing/server/checkout';
import { formatDate } from '../../src/lib/format';
import { en, es, fr } from '../../src/i18n/prices';

/**
 * The founding price ends when Stripe says its coupon ends (owner decision Dec 14, 2026: the live
 * coupon stops on January 31). Pinned: what counts as ended; that checkout leaves out only a coupon
 * Stripe has said is ended; the /prices line and its last day in each language; that Stripe is
 * asked once in ten minutes and the end still takes effect on the second; that a Stripe outage
 * hides the line; and which Stripe refusals count as the coupon's.
 *
 * No network, no secrets. Every id is invented.
 */

const NOW = Date.UTC(2026, 11, 14, 15, 0, 0);
// Midnight at the start of Feb 1, 2027 in Chicago (UTC-6): the coupon's first moment of not working.
const FEB1_CHICAGO = Date.UTC(2027, 1, 1, 6, 0, 0) / 1000;

const coupons = { retrieve: vi.fn(async (_id: string): Promise<{ valid: boolean; redeem_by: number | null }> => ({ valid: true, redeem_by: FEB1_CHICAGO })) };
const stripe = { coupons } as unknown as Parameters<typeof foundingCoupon>[0];
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

beforeEach(() => {
  resetFoundingCouponForTests();
  coupons.retrieve.mockClear();
  vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', 'coupon_f');
});
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(() => { warn.mockRestore(); });

describe('the rules', () => {
  it('a coupon is ended when Stripe marks it invalid or its end has come', () => {
    expect(foundingCouponState({ valid: true, redeem_by: null }, NOW)).toEqual({ state: 'usable', redeemBy: null });
    expect(foundingCouponState({ valid: true, redeem_by: FEB1_CHICAGO }, NOW)).toEqual({ state: 'usable', redeemBy: FEB1_CHICAGO });
    expect(foundingCouponState({ valid: false, redeem_by: FEB1_CHICAGO }, NOW)).toEqual({ state: 'ended' });
    expect(foundingCouponState({ valid: true, redeem_by: FEB1_CHICAGO }, FEB1_CHICAGO * 1000)).toEqual({ state: 'ended' });
    expect(foundingCouponState({ valid: true, redeem_by: FEB1_CHICAGO }, FEB1_CHICAGO * 1000 - 1)).toMatchObject({ state: 'usable' });
  });

  it('checkout leaves out only a coupon Stripe has said is ended', () => {
    expect(checkoutUsesCoupon({ state: 'usable', redeemBy: null })).toBe(true);
    expect(checkoutUsesCoupon({ state: 'unknown' })).toBe(true);
    expect(checkoutUsesCoupon({ state: 'ended' })).toBe(false);
  });

  it('the last day is the day holding the second before the end, in the owner\'s zone', () => {
    const day = (lang: 'en' | 'es' | 'fr', at: number) =>
      formatDate(foundingLastMoment(at), lang, { style: 'long', timeZone: FOUNDING_ZONE });
    expect(FOUNDING_ZONE).toBe('America/Chicago');
    expect(day('en', FEB1_CHICAGO)).toBe('January 31, 2027');
    expect(day('es', FEB1_CHICAGO)).toBe('31 de enero de 2027');
    expect(day('fr', FEB1_CHICAGO)).toBe('31 janvier 2027');
    // An end set at 11:59 PM on Jan 31 in Chicago reads the same day.
    expect(day('en', Date.UTC(2027, 1, 1, 5, 59, 0) / 1000)).toBe('January 31, 2027');
  });

  it.each([en, es, fr])('$lang: the /prices line names the last day, or shows nothing once it has passed', (t) => {
    const fmt = () => 'DAY';
    expect(foundingLine(t.verify.paid, { state: 'usable', redeemBy: FEB1_CHICAGO }, fmt))
      .toBe(t.verify.paid.foundingUntil.replace('{date}', 'DAY'));
    expect(foundingLine(t.verify.paid, { state: 'usable', redeemBy: null }, fmt)).toBe(t.verify.paid.founding);
    expect(foundingLine(t.verify.paid, { state: 'ended' }, fmt)).toBeNull();
    expect(foundingLine(t.verify.paid, { state: 'unknown' }, fmt)).toBeNull();
    expect(foundingLine(t.verify.paid, null, fmt)).toBeNull();
  });
});

describe('asking Stripe', () => {
  it('nothing is asked when no coupon is set', async () => {
    vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', ' ');
    expect(await foundingCoupon(stripe, NOW)).toBeNull();
    expect(coupons.retrieve).not.toHaveBeenCalled();
  });

  it('asks once in ten minutes, and the end takes effect on the second without asking again', async () => {
    expect(await foundingCoupon(stripe, NOW)).toEqual({ state: 'usable', redeemBy: FEB1_CHICAGO });
    expect(await foundingCoupon(stripe, NOW + 9 * 60 * 1000)).toMatchObject({ state: 'usable' });
    expect(coupons.retrieve).toHaveBeenCalledTimes(1);
    expect(coupons.retrieve).toHaveBeenCalledWith('coupon_f');
    await foundingCoupon(stripe, NOW + 10 * 60 * 1000);
    expect(coupons.retrieve).toHaveBeenCalledTimes(2);

    // Asked a minute before the end; read again a second after it, inside the ten minutes.
    resetFoundingCouponForTests();
    coupons.retrieve.mockClear();
    const end = FEB1_CHICAGO * 1000;
    expect(await foundingCoupon(stripe, end - 60_000)).toMatchObject({ state: 'usable' });
    expect(await foundingCoupon(stripe, end + 1000)).toEqual({ state: 'ended' });
    expect(coupons.retrieve).toHaveBeenCalledTimes(1);
  });

  it('a new coupon id is asked about at once', async () => {
    await foundingCoupon(stripe, NOW);
    vi.stubEnv('STRIPE_COUPON_VERIFY_FOUNDING', 'coupon_g');
    await foundingCoupon(stripe, NOW + 1000);
    expect(coupons.retrieve).toHaveBeenLastCalledWith('coupon_g');
  });

  it('a deleted coupon is ended; an outage is unknown, and Stripe is asked again after a minute', async () => {
    coupons.retrieve.mockRejectedValueOnce(Object.assign(new Error('No such coupon'), { code: 'resource_missing' }));
    expect(await foundingCoupon(stripe, NOW)).toEqual({ state: 'ended' });

    resetFoundingCouponForTests();
    coupons.retrieve.mockRejectedValueOnce(Object.assign(new Error('Stripe is down'), { code: 'api_error' }));
    expect(await foundingCoupon(stripe, NOW)).toEqual({ state: 'unknown' });
    expect(await foundingCoupon(stripe, NOW + 30_000)).toEqual({ state: 'unknown' });
    expect(await foundingCoupon(stripe, NOW + 61_000)).toMatchObject({ state: 'usable' });
  });

  it('a Stripe that does not answer in time is unknown', async () => {
    vi.useFakeTimers();
    try {
      coupons.retrieve.mockImplementationOnce(() => new Promise(() => {}));
      const asked = foundingCoupon(stripe, NOW);
      await vi.advanceTimersByTimeAsync(3000);
      expect(await asked).toEqual({ state: 'unknown' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('which checkout refusals are the coupon\'s', () => {
  const invalid = (o: Record<string, unknown>) => Object.assign(new Error(String(o.message ?? 'refused')), { type: 'StripeInvalidRequestError', rawType: 'invalid_request_error', ...o });

  it('a refusal naming the discount or the coupon', () => {
    expect(isCouponRefusal(invalid({ param: 'discounts[0][coupon]', message: 'No such coupon: coupon_f' }))).toBe(true);
    expect(isCouponRefusal(invalid({ param: undefined, message: 'This coupon has expired.' }))).toBe(true);
  });

  it('never another refusal, an outage, or nothing', () => {
    expect(isCouponRefusal(invalid({ param: 'line_items[0][price]', message: 'No such price' }))).toBe(false);
    expect(isCouponRefusal(Object.assign(new Error('coupon service down'), { type: 'StripeAPIError' }))).toBe(false);
    expect(isCouponRefusal(null)).toBe(false);
  });
});
