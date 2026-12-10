/**
 * The plan an account is on and how much of it is used. Owner only (a plain 404 for anyone else);
 * not public. The account comes from the session, never from the request.
 *
 * GET  -> { plan, label, limits: { bots, addresses, wallets }, use: { bots, addresses, wallets } }
 *          `plan` is `free`, a paid size (`wallets20`, `wallets100`) or `unlimited`; a limit of null is
 *          no limit. `use` is what the account holds now: live agents, and live registered addresses
 *          and own wallets over all of them.
 *
 * The limits are enforced where the rows are written, not here: a create that would pass one is
 * refused with 409 `plan_limit`, which names the cap (`bots`, `addresses` or `wallets`), its
 * `limit` and what the account `used`. A removed agent, wallet or address frees its slot.
 *
 * There is nothing to buy through this endpoint: it reads.
 */
import { json, vaultRoute } from '@/lib/agentVault/api';
import { getPlanSummary } from '@/lib/agentVault/entitlements';

export const prerender = false;

export const GET = vaultRoute(async ({ tenantId }) => {
  const plan = await getPlanSummary(tenantId);
  return json({ ok: true, plan: plan.plan, label: plan.label, limits: plan.limits, use: plan.use });
});
