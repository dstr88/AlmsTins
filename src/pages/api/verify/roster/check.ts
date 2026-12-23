/**
 * POST /api/verify/roster/check
 *
 * Domain-scoped counterpart to /api/verify/destinations/:id/prove's roster branch —
 * not anchored to one existing destination, since the roster can carry addresses the account
 * doesn't have yet. Those come back as newAddresses and are added only when the owner sends them
 * again in `accept` (see recordRosterProofResult). Body: { domain, accept? }.
 *
 * Returns { ok, outcome, flipped, newAddresses, notAdded }, outcome one of:
 *   proven | address_not_listed | challenge_mismatch | unreachable | malformed
 *   | invalid_domain | no_pointer | not_configured | website_taken | website_setup | website_unknown
 * address_not_listed here means the domain check itself succeeded but nothing in the
 * roster matched an existing or newly-created destination (an empty roster) — distinct
 * from a hard failure code.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { getChallenge, recordRosterProofResult } from '@/lib/verifyRegistry';
import { normalizeProofDomain, verifyRosterDocument } from '@/lib/verifyProof';
import { websiteOutcome } from '@/lib/websiteGuard/rules';
import { json } from '@/lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  if (session.isDemo) return json({ ok: false, error: 'demo_readonly' }, 403);

  let body: any = {};
  try { body = await request.json(); } catch { /* ignore */ }

  const domain = normalizeProofDomain(String(body.domain ?? ''));
  if (!domain) return json({ ok: true, outcome: 'invalid_domain' });

  const accept = Array.isArray(body.accept) ? body.accept.filter((a: unknown): a is string => typeof a === 'string').slice(0, 20_000) : [];
  const challenge = await getChallenge(session.tenantId, domain);
  if (!challenge) return json({ ok: true, outcome: 'invalid_domain' });

  const result = await verifyRosterDocument(domain, challenge);
  if (!result.ok) return json({ ok: true, outcome: result.code });

  const r = await recordRosterProofResult(session.tenantId, domain, result.addresses, accept);
  const outcome = websiteOutcome(r.website) ?? (r.flipped.length ? 'proven' : 'address_not_listed');
  return json({ ok: true, outcome, flipped: r.flipped.length, newAddresses: r.newAddresses ?? [], notAdded: r.notAdded ?? [] });
};
