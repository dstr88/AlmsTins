/**
 * Buyer confirmation by link — deliberately unauthenticated.
 *
 * The obligor acts once and gains nothing from an account, so the single-use token is the
 * capability. It carries what a session would: which receivable, sent to which address,
 * answerable once.
 *
 * GET  ?token=…  what the answerer sees before answering
 * POST { token, outcome, ...answers }
 */
import type { APIRoute } from 'astro';
import { readConfirmRequest, confirmByToken, type ConfirmOutcome } from '@/lib/receivablesRegistry';
import { anchorAnswerNow } from '@/lib/receivables/server/anchorNow';
import { json } from '@/lib/http';

export const prerender = false;

const OUTCOMES: ConfirmOutcome[] = ['confirmed', 'not_ours', 'amount_wrong'];

export const GET: APIRoute = async ({ url }) => {
  const token = url.searchParams.get('token') ?? '';
  if (!token) return json({ ok: false, error: 'not_found' }, 400);
  const result = await readConfirmRequest(token);
  return result.ok ? json(result) : json(result, result.error === 'withdrawn' ? 410 : 404);
};

export const POST: APIRoute = async ({ request }) => {
  let body: any = {};
  try { body = await request.json(); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }

  const outcome = body.outcome as ConfirmOutcome;
  if (!OUTCOMES.includes(outcome)) return json({ ok: false, error: 'invalid_outcome' }, 400);

  const result = await confirmByToken(String(body.token ?? ''), outcome, {
    theirReference: String(body.theirReference ?? ''),
    by: String(body.by ?? ''),
    title: body.title ?? null,
    goodsReceived: body.goodsReceived === true,
    amountCorrect: body.amountCorrect === true,
    noOffsets: body.noOffsets === true,
    notAlreadyPaid: body.notAlreadyPaid === true,
  });
  if (!result.ok) return json(result, result.error === 'withdrawn' ? 410 : 400);
  // The answer is saved and signed; stamp it to Bitcoin now, under the tenant that sent the link.
  // A slow or refused stamp does not fail the answer: the anchor cron retries it.
  const { anchored } = await anchorAnswerNow(result.attestationId);
  return json({ ...result, anchored });
};
