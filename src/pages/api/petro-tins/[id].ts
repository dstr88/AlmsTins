/**
 * PATCH  /api/petro-tins/:id   — update tin fields. A card's or loan's balance is saved by month,
 *                                through POST /api/petro-tins/balances
 * DELETE /api/petro-tins/:id   — move a tin, its entries and its saved months to the Deleted list
 */

import type { APIRoute } from 'astro';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { json } from '@/lib/http';
import { monthOf } from '@/lib/petro-tins/months';
import { isDebtKind, refreshEstimate } from '@/lib/petro-tins/server/balances';
import { ensureBalances } from '@/lib/petro-tins/server/balancesTable';
import { removeTin } from '@/lib/petro-tins/server/deleted';

export const prerender = false;

export const PATCH: APIRoute = async ({ request, params }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  const { tenantId } = session;
  const { id } = params;

  let body: any = {};
  try { body = await request.json(); } catch { /* ignore */ }

  const fields: string[] = [];
  const args: any[] = [];

  if (body.name !== undefined)        { fields.push('name = ?');         args.push(String(body.name).trim().slice(0, 100)); }
  if (body.creditLimit !== undefined) { fields.push('credit_limit = ?'); args.push(body.creditLimit); }
  if (body.apr !== undefined)         { fields.push('apr = ?');          args.push(body.apr); }
  if (body.minPayment !== undefined)  { fields.push('min_payment = ?');  args.push(body.minPayment); }
  if (body.goalRevenue !== undefined) { fields.push('goal_revenue = ?'); args.push(body.goalRevenue); }
  if (body.notes !== undefined)       { fields.push('notes = ?');        args.push(body.notes); }
  if (body.sortOrder !== undefined)   { fields.push('sort_order = ?');   args.push(body.sortOrder); }
  if (body.surplusMode !== undefined) { fields.push('surplus_mode = ?'); args.push(body.surplusMode); }
  if (isDebtKind(body.debtKind))      { fields.push('debt_kind = ?');    args.push(body.debtKind); }
  if (typeof body.paysInFull === 'boolean') { fields.push('pays_in_full = ?'); args.push(body.paysInFull ? 1 : 0); }

  if (fields.length === 0) return json({ ok: false, error: 'Nothing to update' }, 400);

  fields.push("updated_at = to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')");
  args.push(tenantId, id);

  await ensureBalances();
  await db.execute({
    sql: `UPDATE petro_tins SET ${fields.join(', ')} WHERE tenant_id = ? AND id = ?`,
    args,
  });
  if (body.apr !== undefined || body.debtKind !== undefined || body.paysInFull !== undefined) await refreshEstimate(tenantId, String(id ?? ''), monthOf());

  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ request, params }) => {
  const session = await requireTenantSession(request);
  if (!session) return json({ ok: false }, 401);
  const { tenantId } = session;
  const { id } = params;

  return json({ ok: true, deleted: await removeTin(tenantId, String(id ?? '')) });
};
