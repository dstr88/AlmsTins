/** Creates petro_tin_balances and its two columns on petro_tins on first use (../balancesDdl.ts). */
import { db } from '@/lib/db';
import { BALANCES_DDL, DEBT_COLUMNS_DDL } from '../balancesDdl';

let ready: Promise<void> | null = null;

/** Needs petro_tins to be there. Looks for the columns first, because ALTER TABLE locks the table even
 *  when there is nothing to add. Once per process, tried again after a failure. */
export function ensureBalances(): Promise<void> {
  ready ??= (async () => {
    for (const sql of BALANCES_DDL) await db.execute({ sql, args: [] });
    const present = await db.execute({
      sql: `SELECT column_name FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = 'petro_tins' AND column_name IN ('debt_kind', 'pays_in_full')`,
      args: [],
    });
    if (present.rows.length === DEBT_COLUMNS_DDL.length) return;
    await db.batch([
      { sql: "SET LOCAL lock_timeout = '2s'", args: [] },
      ...DEBT_COLUMNS_DDL.map((sql) => ({ sql, args: [] })),
    ], 'write');
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}
