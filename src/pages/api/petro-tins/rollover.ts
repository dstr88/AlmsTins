/**
 * POST /api/petro-tins/rollover
 *
 * Seeds next month's recurring entries for a budget tin.
 * Called immediately when all current-month bills are checked off,
 * so the next month's list is ready to go right away.
 * Idempotent — does nothing if next month already has entries.
 */

import type { APIRoute } from 'astro';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { json } from '@/lib/http';
import { monthOf } from '@/lib/petro-tins/months';
import { copyRepeatingEntries } from '@/lib/petro-tins/server/copyMonth';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session || session.isDemo) return json({ ok: false }, 401);
  const { tenantId } = session;

  let body: any = {};
  try { body = await request.json(); } catch { /* ignore */ }

  const tinId = String(body.tinId ?? '').trim();
  if (!tinId) return json({ ok: false, error: 'tinId required' }, 400);

  // Verify tin belongs to this tenant (budget or debt)
  const tinCheck = await db.execute({
    sql: `SELECT id FROM petro_tins WHERE id = ? AND tenant_id = ? AND type IN ('budget', 'debt')`,
    args: [tinId, tenantId],
  });
  if (!tinCheck.rows.length) return json({ ok: false, error: 'Tin not found' }, 404);

  const nextMonth = monthOf(new Date(), 1);

  // Already seeded?
  const existing = await db.execute({
    sql: `SELECT COUNT(*) as cnt FROM petro_tin_entries WHERE tin_id = ? AND tenant_id = ? AND entry_date LIKE ?`,
    args: [tinId, tenantId, `${nextMonth}%`],
  });
  if (Number((existing.rows[0] as any)?.cnt ?? 0) > 0) {
    return json({ ok: true, seeded: 0, message: 'Already seeded' });
  }

  const seeded = await copyRepeatingEntries(tinId, tenantId, monthOf(), nextMonth);
  return json({ ok: true, seeded, nextMonth });
};
