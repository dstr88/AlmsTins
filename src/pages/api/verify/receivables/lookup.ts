/**
 * GET /api/verify/receivables/lookup?id=<receivable-hash>
 *
 * PUBLIC, login-free — the second financier's check. Given a receivable ID (the
 * SHA-256 capability handed to them), return the receivable's financing status and
 * every claim standing against it, so they can see an existing claim BEFORE lending.
 *
 * Returns ONLY self-chosen financier labels, amounts, and dates — never tenant_id, the
 * managing account, or any legal identity (the no-attribution boundary, same as
 * /api/verify/lookup). Read-only; the queried ID is never written anywhere. Per-IP
 * rate-limited, independent of other Verify budgets.
 *
 * Headers and limits come from src/lib/http/publicApi.ts: JSON, no-store, no CORS. The limit
 * is 30 lookups a minute per client, bucketed by clientIpKey (the trusted client address, an
 * IPv6 address by its /64) in a bounded limiter. The error bodies are pinned by
 * tests/receivables/lookupRoute.test.ts and must not change.
 *
 * The receivable carries duplicateCheck (S3): whether another record at Almstins matches it, as
 * { state, hasDebtorReference } only, never the key that matched, whether the match is financed, a
 * count or another record's ID. Those go only to a verified account, on the signed-in routes (owner
 * decision 9), and any account gets a record ID back from its own create, so this open lookup
 * must not answer more than an account that is not verified gets. A lookup also nudges the
 * fingerprint backfill (throttled, and nothing without a key), so the check comes on soon after a
 * deploy.
 *
 * A record never holds its transport document number readable: its details carry a keyed
 * commitment. The record's owner (the caller's session, read here and never required) also gets
 * transportDocNumber, their own private copy. Nobody else ever gets the number; another lender
 * checks one they hold with POST /api/verify/receivables/transport-doc-check (yes or no). A number
 * the owner added after recording "not known yet" reads the same way: every caller gets
 * transportDocAdded (its type and date), and the owner their own copy.
 *
 * Owner marks: a signed-in caller also gets `yours: true` on the receivable when their account
 * recorded it, and on each claim their account registered (src/lib/receivables/ownerMarks.ts).
 * The page uses them to show Release and Mark settled live for the owner and gray for everyone
 * else. The registry decides with tenant-scoped reads; no tenant ID, and nothing about any other
 * account, is returned. A caller with no session, and a demo session (read-only on every write
 * route), gets the answer with no mark at all; a demo session still reads its own demo records whole.
 *
 * The public view: the same tenant-scoped read decides how much of the record a caller gets. The
 * account that recorded the receivable gets all of it. A lender with a claim on it gets all of it
 * except the payment instructions, which only the owner sees. Any other
 * caller, signed in or not, gets the public view (src/lib/receivables/publicView.ts): no payment
 * instructions, goods, dates, terms or added contract fields, and no name, role or initials of a
 * person who answered, except on an answer the caller's own account asked for. That answer carries
 * `limited: true`. Nothing stored changes.
 */
import type { APIRoute } from 'astro';
import { getReceivableStatus, ownTransportDocNumber, viewerOwnership } from '@/lib/receivablesRegistry';
import { markYours, NO_OWNERSHIP } from '@/lib/receivables/ownerMarks';
import { isInsider, viewFor } from '@/lib/receivables/publicView';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { transportDocHasNumber } from '@/lib/receivables/transportDoc';
import { kickFingerprintBackfill } from '@/lib/receivables/server/fingerprintBackfill';
import { createFixedWindowLimiter } from '@/lib/rateLimit';
import { admitByIp, methodNotAllowed, publicJson } from '@/lib/http/publicApi';

export const prerender = false;

const WINDOW_MS = 60_000;
const limiter = createFixedWindowLimiter({ windowMs: WINDOW_MS, max: 30 });

const isHex64 = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-fA-F]{64}$/.test(s);

export const GET: APIRoute = async ({ request, url }) => {
  const raw = url.searchParams.get('id');
  if (!isHex64(raw)) return publicJson({ ok: false, error: 'A valid receivable ID (64 hex chars) is required.' }, 400);

  const limited = admitByIp(limiter, request, {
    body: { ok: false, error: 'Too many requests.' },
    retryAfterSeconds: WINDOW_MS / 1000,
  });
  if (limited) return limited;
  kickFingerprintBackfill();

  try {
    const status = await getReceivableStatus(raw.toLowerCase());
    if (!status) return publicJson({ ok: true, found: false, receivable: null });
    const session = await requireTenantSession(request).catch(() => null);
    const own = session?.tenantId ? await viewerOwnership(status.id, session.tenantId) : NO_OWNERSHIP;
    // The whole record goes to the account that recorded it; a lender with a claim on it gets all
    // of it but the payment instructions. Everyone else holding the ID gets the public view
    // (src/lib/receivables/publicView.ts). A demo session reads its own demo records the same
    // way, and is never marked: it cannot write.
    const view = viewFor(status, own);
    const receivable = !isInsider(own) || session?.isDemo ? view : markYours(view, own);
    if (transportDocHasNumber(status.details, status.transportDocAdded)) {
      const own = await ownTransportDocNumber(status.id, session?.tenantId);
      if (own) return publicJson({ ok: true, found: true, receivable: { ...receivable, transportDocNumber: own } });
    }
    return publicJson({ ok: true, found: true, receivable });
  } catch (err) {
    console.error('[receivables-lookup] error:', err instanceof Error ? err.message : err);
    return publicJson({ ok: false, error: 'lookup_failed' }, 500);
  }
};

// Read-only endpoint.
export const POST: APIRoute = () => methodNotAllowed({ ok: false, error: 'Method not allowed' }, 'GET');
