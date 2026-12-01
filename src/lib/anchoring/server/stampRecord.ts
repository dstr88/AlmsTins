/**
 * The shared Bitcoin time stamper: stamp one record's digest with OpenTimestamps and keep the
 * pending receipt on the record. Every product feeds its records through this one function,
 * through an accessor that reads and writes its own tables (an AnchorSource via anchorQueue, or
 * a product's existing tenant-scoped functions). The anchor cron later records the Bitcoin
 * confirmation.
 *
 * Fail-soft by design. The signed record is already saved when this runs; a stamp that is rate
 * limited, slow or refused leaves the record without a timestamp for now, and the result says so
 * ({ anchored: false, anchorError }). It never throws, and it never replaces a receipt a record
 * already carries, since that may be the confirmed one.
 *
 * Only the record's 32-byte digest leaves Almstins: no key, no identity.
 */
import { OpenTimestampsAnchor } from '@/lib/rwaProof/anchorOpenTimestamps';
import type { AnchorReceipt } from '@/lib/rwaProof/types';
import type { FixedWindowLimiter } from '@/lib/rateLimit';

/** How long one stamp may take before it is reported as not anchored. */
export const STAMP_TIMEOUT_MS = 15_000;

export type StampResult =
  | { anchored: true; anchor: AnchorReceipt }
  | { anchored: false; anchorError?: string };

/** How the stamper reaches one product's records: tenant-scoped read and write of a receipt. */
export interface StampAccessor<K extends string> {
  read(tenantId: string, kind: K, id: string): Promise<{ digest: string; anchorJson: string | null } | null>;
  write(tenantId: string, kind: K, id: string, anchorJson: string): Promise<void>;
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('anchor_timeout')), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stamp the record `kind`/`id` owned by `tenantId` and store the pending receipt.
 *
 *   { anchored: true, anchor }                         stamped now (or already carried a receipt)
 *   { anchored: false, anchorError: 'rate_limited' }   over the tenant's budget; nothing sent
 *   { anchored: false, anchorError }                   the calendars failed or timed out
 *   { anchored: false }                                no such record of this tenant's, or nothing to stamp
 */
export async function stampRecord<K extends string>(
  accessor: StampAccessor<K>,
  tenantId: string,
  kind: K,
  id: string,
  limiter: FixedWindowLimiter,
  opts: { timeoutMs?: number } = {},
): Promise<StampResult> {
  if (limiter.hit(`tenant:${tenantId}`)) return { anchored: false, anchorError: 'rate_limited' };
  try {
    const record = await accessor.read(tenantId, kind, id);
    if (!record) return { anchored: false };
    if (record.anchorJson) return { anchored: true, anchor: JSON.parse(record.anchorJson) as AnchorReceipt };
    const receipt = await withTimeout(
      new OpenTimestampsAnchor().stamp(record.digest.toLowerCase()),
      opts.timeoutMs ?? STAMP_TIMEOUT_MS,
    );
    await accessor.write(tenantId, kind, id, JSON.stringify(receipt));
    return { anchored: true, anchor: receipt };
  } catch (err) {
    return { anchored: false, anchorError: String((err as Error)?.message || err) };
  }
}
