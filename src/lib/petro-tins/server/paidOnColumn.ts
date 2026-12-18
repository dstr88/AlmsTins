/**
 * The petro_tin_entries.paid_on column: the day a bill was checked as paid (YYYY-MM-DD). Every copied
 * bill is dated the 1st, so its own date cannot say when the money left. Empty while a bill is open,
 * and on bills checked before the column existed: the register uses their own date. Server only.
 */
import { db } from '@/lib/db';

let ensured: Promise<void> | null = null;

/** Adds the column when it is missing. Looks first, because ALTER TABLE locks the table even when
 *  there is nothing to add. Once per process, tried again after a failure. */
export function ensurePaidOnColumn(): Promise<void> {
  ensured ??= (async () => {
    const present = await db.execute({
      sql: `SELECT column_name FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = 'petro_tin_entries' AND column_name = 'paid_on'`,
      args: [],
    });
    if (present.rows.length) return;
    await db.batch([
      { sql: "SET LOCAL lock_timeout = '2s'", args: [] },
      { sql: 'ALTER TABLE petro_tin_entries ADD COLUMN IF NOT EXISTS paid_on TEXT', args: [] },
    ], 'write');
  })().catch((err) => {
    ensured = null;
    throw err;
  });
  return ensured;
}
