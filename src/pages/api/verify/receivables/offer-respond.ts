/**
 * POST /api/verify/receivables/offer-respond — the client accepts or declines.
 *
 * DELIBERATELY UNAUTHENTICATED. He is being offered money, not signing up for software,
 * and his signature is worth most here: he accepts because that is how he gets funded.
 * After the money lands he has nothing to gain by signing anything.
 *
 * Body: { token, outcome: 'accept' | 'decline', by, title?, reason?, initials? }
 *
 * `initials` is what he typed against the recourse clause. An accept without them is refused
 * (initials_required), so they must reach respondToOffer: this route once dropped them, and no
 * offer could be accepted.
 */
import type { APIRoute } from 'astro';
import { respondToOffer } from '@/lib/receivablesRegistry';
import { anchorAnswerNow } from '@/lib/receivables/server/anchorNow';
import { json } from '@/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  let body: any = {};
  try { body = await request.json(); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }

  const token = String(body.token ?? '').trim();
  if (!token) return json({ ok: false, error: 'token_required' }, 400);

  const outcome = String(body.outcome ?? '');
  if (outcome !== 'accept' && outcome !== 'decline') return json({ ok: false, error: 'invalid_outcome' }, 400);

  const result = await respondToOffer(token, outcome, {
    by: String(body.by ?? ''),
    title: body.title ? String(body.title) : null,
    reason: body.reason ? String(body.reason) : null,
    initials: body.initials ? String(body.initials) : null,
  });

  if (result.ok) {
    // The answer is saved and signed; stamp it to Bitcoin now, under the tenant that sent the link.
    // A slow or refused stamp does not fail the answer: the anchor cron retries it.
    const { anchored } = await anchorAnswerNow(result.attestationId);
    return json({ ...result, anchored });
  }
  const status =
    result.error === 'not_found' ? 404
    : ['expired', 'offer_expired', 'revoked', 'used', 'wrong_kind', 'withdrawn'].includes(result.error) ? 410
    : 400;
  return json(result, status);
};
