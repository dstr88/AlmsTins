/**
 * Copies a register's repeating entries from one month into another.
 *
 * Each copy's id is worked out from the entry it came from and the month it goes to, so however
 * many requests do this at once (two tabs open on the 1st, for example) an entry is copied once:
 * the second insert finds the id taken and does nothing. The ids used to be random, and requests
 * that arrived together each added the whole list.
 */
import { createHash } from 'node:crypto';
import { db } from '@/lib/db';

export function copiedEntryId(sourceId: string, month: string): string {
  return `copy-${createHash('sha256').update(`${month}:${sourceId}`).digest('hex').slice(0, 32)}`;
}

/** Returns how many entries were added. */
export async function copyRepeatingEntries(tinId: string, tenantId: string, fromMonth: string, toMonth: string): Promise<number> {
  const source = await db.execute({
    sql: `SELECT id, kind, amount, description, url FROM petro_tin_entries
          WHERE tin_id = ? AND tenant_id = ? AND is_default = 1 AND entry_date LIKE ?
          ORDER BY entry_date ASC, created_at ASC`,
    args: [tinId, tenantId, `${fromMonth}%`],
  });
  if (!source.rows.length) return 0;

  const results = await db.batch(
    (source.rows as any[]).map((r) => ({
      sql: `INSERT INTO petro_tin_entries (id, tin_id, tenant_id, entry_date, kind, amount, description, checked, is_default, url)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?)
            ON CONFLICT (id) DO NOTHING`,
      args: [copiedEntryId(String(r.id), toMonth), tinId, tenantId, `${toMonth}-01`, String(r.kind), Number(r.amount), r.description ?? null, r.url ?? null],
    })),
    'write',
  );
  return results.reduce((sum, r) => sum + r.rowsAffected, 0);
}
