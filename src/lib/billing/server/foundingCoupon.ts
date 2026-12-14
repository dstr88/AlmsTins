/**
 * The founding coupon as Stripe sees it. The coupon's id is set on the server
 * (STRIPE_COUPON_VERIFY_FOUNDING, src/lib/verifyBilling.ts); its last day lives in Stripe. Checkout
 * and the /prices page ask here, so the founding price ends when Stripe says it does, and nothing
 * on the server needs changing that day.
 *
 * Stripe's answer is kept for ten minutes, so /prices does not call Stripe on every view. A coupon
 * whose last day passes inside those ten minutes reads as ended at once: the end date is part of
 * the answer kept. When Stripe cannot be asked, the answer is `unknown` and is kept for one minute.
 */
import type Stripe from 'stripe';
import { foundingCouponState, verifyCouponFor, type FoundingCouponState } from '@/lib/verifyBilling';

const KEEP_MS = 10 * 60 * 1000;
const KEEP_UNKNOWN_MS = 60 * 1000;
const ASK_TIMEOUT_MS = 2500;

let kept: { id: string; state: FoundingCouponState; until: number } | null = null;

/** For tests: forget the kept answer. */
export function resetFoundingCouponForTests(): void {
  kept = null;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer from Stripe in ${ms} ms`)), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

/** A kept answer, checked against the clock: a usable coupon whose end has passed is ended. */
function current(state: FoundingCouponState, nowMs: number): FoundingCouponState {
  if (state.state === 'usable' && state.redeemBy !== null && state.redeemBy * 1000 <= nowMs) return { state: 'ended' };
  return state;
}

/**
 * What Stripe says about the founding coupon, or null when none is set. `stripe` is the client the
 * caller already holds; without one (the /prices page) the shared client is loaded here, since it
 * throws on import when the site has no key.
 */
export async function foundingCoupon(
  stripe?: Pick<Stripe, 'coupons'>, nowMs: number = Date.now(),
): Promise<FoundingCouponState | null> {
  const id = verifyCouponFor(process.env);
  if (!id) return null;
  if (kept && kept.id === id && nowMs < kept.until) return current(kept.state, nowMs);

  let state: FoundingCouponState;
  try {
    const client = stripe ?? (await import('@/lib/stripe')).stripe;
    const coupon = await withTimeout(client.coupons.retrieve(id), ASK_TIMEOUT_MS);
    state = foundingCouponState(coupon, nowMs);
  } catch (err) {
    if ((err as { code?: unknown })?.code === 'resource_missing') {
      state = { state: 'ended' };
    } else {
      console.warn('[founding-coupon] Stripe could not be asked:', err instanceof Error ? err.message : err);
      state = { state: 'unknown' };
    }
  }
  kept = { id, state, until: nowMs + (state.state === 'unknown' ? KEEP_UNKNOWN_MS : KEEP_MS) };
  return state;
}
