/** The payment mark of a registered destination, or null for one a page can't be compared with. */
import { PAYMENT_MARK_LINK, paymentMark } from '@/lib/paymentMark';

export interface Markable { kind: 'address' | 'qr'; rail: string; value: string; label: string | null }

/** A PIX, UPI or other code is stored as a fingerprint, never as the code itself. */
export const isMarkable = (d: Markable): boolean => d.kind === 'address' || (d.rail === 'url' && /^https?:\/\//i.test(d.value));

export const markOf = (d: Markable): string | null =>
  (isMarkable(d) ? paymentMark(d.kind === 'address' ? d.rail : PAYMENT_MARK_LINK, d.value) : null);
