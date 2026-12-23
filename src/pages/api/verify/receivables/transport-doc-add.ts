/**
 * POST /api/verify/receivables/transport-doc-add — add the transport document number to a record
 * that was recorded as "not known yet" (authenticated). Body: { receivableId, type, number }, type
 * one of bill_of_lading | air_waybill | cmr | other.
 *
 * Only the account that recorded the receivable can add it, once: the lender on a record made on
 * the desk, the client on a record made on the Client Portal. Anyone else gets 404, the same answer
 * as for an ID that does not exist. The number is written as a dated, signed event holding its type
 * and keyed commitment; the original signed answer stays. The number travels in the body, is never
 * logged, and is never in the answer.
 *
 * Reruns the duplicate check at once. The answer carries duplicateCheck in the caller's own tier, as
 * a create's does: everything plus ownMatches for a verified account, { state } for any other. A
 * match is a warning; the number is recorded either way. Stamps the event's digest into Bitcoin in
 * the same request (anchorNow, kind 'transport_doc_event'), adding { anchored, anchor | anchorError? }.
 *
 * 400 invalid, 404 not_found, 409 already_added | answered_none | not_asked, 410 withdrawn,
 * 503 transport_doc_unavailable (the number cannot be kept as a keyed hash right now; nothing is
 * written), 429 rate_limited: 60 an hour per account and 120 per client address.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { addTransportDocLater } from '@/lib/receivablesRegistry';
import { tieredDuplicateAnswer } from '@/lib/receivables/duplicateCheck';
import { anchorNow, evidenceStampLimiter } from '@/lib/receivables/server/anchorNow';
import { isVerifiedViewer } from '@/lib/receivables/server/viewerTier';
import { createFixedWindowLimiter, clientIpKey } from '@/lib/rateLimit';
import { admitByKey } from '@/lib/http/publicApi';
import { json } from '@/lib/http';

export const prerender = false;

const HOUR_MS = 3_600_000;
const tenantLimiter = createFixedWindowLimiter({ windowMs: HOUR_MS, max: 60 });
const ipLimiter = createFixedWindowLimiter({ windowMs: HOUR_MS, max: 120 });
const RATE_LIMITED = { body: { ok: false, error: 'rate_limited' }, retryAfterSeconds: HOUR_MS / 1000 };
const STATUS = {
  invalid: 400, not_found: 404, already_added: 409, answered_none: 409, not_asked: 409, withdrawn: 410, transport_doc_unavailable: 503,
} as const;

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false, error: 'unauthenticated' }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);
  const limited = admitByKey(tenantLimiter, `tenant:${session.tenantId}`, RATE_LIMITED)
    ?? admitByKey(ipLimiter, clientIpKey(request), RATE_LIMITED);
  if (limited) return limited;

  let body: any = {};
  try { body = await request.json(); } catch { /* ignore */ }

  const receivableId = typeof body?.receivableId === 'string' ? body.receivableId.trim().toLowerCase() : '';
  const result = await addTransportDocLater(session.tenantId, receivableId, { type: body?.type, number: body?.number });
  if (!result.ok) return json(result, STATUS[result.error]);
  const anchor = await anchorNow(session.tenantId, 'transport_doc_event', result.eventId, evidenceStampLimiter);
  return json({ ...tieredDuplicateAnswer(result, await isVerifiedViewer(request)), ...anchor });
};
