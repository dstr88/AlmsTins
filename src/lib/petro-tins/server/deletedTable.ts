/** Creates petro_deleted on first use. The statements are in ../deletedDdl.ts. */
import { db } from '@/lib/db';
import { DELETED_DDL } from '../deletedDdl';

let ready: Promise<void> | null = null;

export function ensureDeletedTable(): Promise<void> {
  ready ??= (async () => {
    for (const sql of DELETED_DDL) await db.execute({ sql, args: [] });
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}
