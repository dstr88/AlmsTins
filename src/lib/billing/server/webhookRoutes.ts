/**
 * The products whose Stripe events the one webhook (src/pages/api/billing/webhook.ts) hands to
 * their own handler before the tracker's handlers run. Each decides from the event alone whether
 * it is its own, and its handler writes only its own table. A new product adds one line here.
 */
import type Stripe from 'stripe';
import { handleReceivablesEvent, isReceivablesEvent } from '@/lib/receivables/server/billing';
import { handleAgenticsEvent, isAgenticsEvent } from './agentics';
import { handleVerifyEvent, isVerifyEvent } from './verify';

export interface ProductEvents {
  tag: string;
  owns: (event: Stripe.Event) => boolean;
  /** Throws on a failure Stripe should retry. */
  handle: (stripe: Stripe, event: Stripe.Event) => Promise<void>;
}

export const OTHER_PRODUCT_EVENTS: readonly ProductEvents[] = [
  { tag: 'receivables', owns: isReceivablesEvent, handle: handleReceivablesEvent },
  { tag: 'agentics', owns: isAgenticsEvent, handle: handleAgenticsEvent },
  { tag: 'verify', owns: isVerifyEvent, handle: handleVerifyEvent },
];
