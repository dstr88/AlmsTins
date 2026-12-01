/**
 * POST /api/verify/receivables/attest-record — the client confirms his own deal.
 *
 * DELIBERATELY UNAUTHENTICATED, like the other two confirmations. The client has no
 * account in the banker-led flow, and requiring one at the moment he is standing at the
 * desk would mean the step never happens.
 *
 * Body: { token, outcome: 'accurate' | 'wrong', by, title?, correction? }
 */
import type { APIRoute } from 'astro';
import { confirmRecordByToken, readRecordRequest, type RecordOutcome } from '@/lib/receivablesRegistry';
import { anchorAnswerNow } from '@/lib/receivables/server/anchorNow';
import { json } from '@/lib/http';

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const token = url.searchParams.get('t') ?? '';
  if (!token) return json({ ok: false, error: 'token_required' }, 400);
  const result = await readRecordRequest(token);
  return result.ok ? json(result) : json(result, result.error === 'not_found' ? 404 : 410);
};

export const POST: APIRoute = async ({ request }) => {
  let body: any = {};
  try { body = await request.json(); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }

  const token = String(body.token ?? '').trim();
  if (!token) return json({ ok: false, error: 'token_required' }, 400);

  const outcome = String(body.outcome ?? '') as RecordOutcome;
  if (!['accurate', 'wrong'].includes(outcome)) return json({ ok: false, error: 'invalid_outcome' }, 400);

  const result = await confirmRecordByToken(token, outcome, {
    by: String(body.by ?? ''),
    title: body.title ? String(body.title) : null,
    correction: body.correction ? String(body.correction) : null,
  });

  if (result.ok) {
    // The answer is saved and signed; stamp it to Bitcoin now, under the tenant that sent the link.
    // A slow or refused stamp does not fail the answer: the anchor cron retries it.
    const { anchored } = await anchorAnswerNow(result.attestationId);
    return json({ ...result, anchored });
  }
  const status =
    result.error === 'not_found' ? 404
    : ['expired', 'revoked', 'used', 'wrong_kind', 'withdrawn'].includes(result.error) ? 410
    : 400;
  return json(result, status);
};
