/**
 * Agent Vault destinations: the trusted-destination registry of a tin. Owner only; not public.
 * Addresses go in the body, never in the URL.
 *
 * GET    ?tinId=                      -> the tin's live destinations, each with its pill and readout
 * POST   {tinId, text, chain?, trust?} -> Add + Trust. `text` is a pasted list, one destination per
 *          line ("0x..." or "0x..., label", CSV pastes fine); `chain` is the default for lines
 *          that name none (ethereum if omitted). A T address is always Tron whatever `chain` says, and
 *          a 0x address never is; a mistyped T address is rejected (`bad_tron_address`), and an address
 *          that cannot be on the chain named for it is too (`wrong_chain`). On Tron there is no scam
 *          screening to run, so a pass there carries `notRun`. Each address is stored, then checked once (OFAC
 *          sanctions, security screening, the Verify registry), and ends up trusted, flagged or
 *          pending. `trust: false` adds without checking. Answers
 *          "N added, M flagged": every line is in destinations, skipped or rejected.
 *          An address the account's plan has no place left for is skipped with the reason
 *          `over_limit` and stores nothing; a paste of which not one address fits is refused as a
 *          whole, 409 `plan_limit` (cap `addresses`, with `limit` and `used`), and that refusal also
 *          carries `skipped` and `rejected`, the same lists an accepted paste carries, so every line
 *          is accounted for (an address already registered is reported as that, not as over the
 *          limit). The limit is for all the account's agents together. Removing an address frees its
 *          place.
 *          Checking is paid for in addresses: an account on a plan with a cap on addresses may have
 *          30 addresses checked in a minute, for adds and re-checks together (429 `rate_limited`
 *          when a request would pass that, with nothing stored and nothing asked). `trust: false`
 *          adds without checking and costs none. An address this account had checked in the last
 *          five minutes (a complete answer, kept for this account only), or that the public checker
 *          checked in that time, is answered from the newer of the two instead of being screened
 *          again; the time on its readout is the time it was screened.
 *          `reason` (optional, one line, 200 characters at most) goes in the record of list changes
 *          for every address the request adds.
 * PATCH  {id, address, confirmedBy, reason} -> put a new address in the place of a registered one, in one
 *          step. The chain and the label stay (a Tron address is changed for a Tron address, or refused
 *          with 400 `invalid_tron_address`). `confirmedBy` is how the person confirmed the new address:
 *          call, in_person, payment_or_signature, document or not_confirmed. Both it and `reason` are
 *          required (400 `confirmation_required`, `reason_required`). The new address is checked first,
 *          from the same budget as an add, and goes on the list as an added one would: trusted, pending
 *          or flagged. It takes no new place, so it works on a full plan. Refused with nothing written:
 *          the address it already has (400 `same_address`), one this agent already has (409
 *          `already_registered`). Answers the new `destination` and the id it `replaced`.
 * DELETE ?id=  {reason?}                -> remove from the watched set; the row stays as history.
 *          Removing it forgets what was remembered of the account's screenings, so adding the
 *          address back is a new screening (that is how a flagged address is checked again).
 *
 * Every change here writes a line in the record of list changes, in the same transaction, with the
 * sign-in that made it. Lines are only ever added; GET /api/agentics/events shows them.
 *
 * "Pass" means the address cleared the checks we ran. It never means the address is safe.
 * "Trusted" is the owner's own designation. Re-check or complete a check: POST /api/agentics/destinations/trust.
 */
import { failure, json, readJsonBody, vaultRoute } from '@/lib/agentVault/api';
import { addDestinations, changeDestination, listTinDestinations, removeDestination } from '@/lib/agentVault/vault';
import { actorOf } from '@/lib/settingChanges/server/actor';

export const prerender = false;

export const GET = vaultRoute(async ({ tenantId, url }) => {
  const r = await listTinDestinations(tenantId, url.searchParams.get('tinId'));
  return r.ok ? json({ ok: true, destinations: r.destinations }) : failure(r);
});

export const POST = vaultRoute(async ({ tenantId, request }) => {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  const { tinId, text, chain, trust, reason } = parsed.body;
  const r = await addDestinations(tenantId, { tinId, text, chain, trust, reason }, undefined, await actorOf(request));
  // 201 only when something was created; a paste whose every line was skipped or rejected is a 200.
  return r.ok ? json(r, r.summary.added > 0 ? 201 : 200) : failure(r);
});

export const PATCH = vaultRoute(async ({ tenantId, request }) => {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  const { id, address, confirmedBy, reason } = parsed.body;
  const r = await changeDestination(tenantId, { id, address, confirmedBy, reason }, undefined, await actorOf(request));
  return r.ok ? json(r) : failure(r);
});

export const DELETE = vaultRoute(async ({ tenantId, request, url }) => {
  const parsed = await readJsonBody(request, { optional: true });
  if (!parsed.ok) return parsed.response;
  const r = await removeDestination(tenantId, url.searchParams.get('id'), { reason: parsed.body.reason }, await actorOf(request));
  return r.ok ? json({ ok: true }) : failure(r);
});
