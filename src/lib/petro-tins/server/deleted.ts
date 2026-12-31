/**
 * Deleting in PetroTins takes two steps (Donnie, Dec 18, 2026). The first one moves a thing, with
 * everything that goes with it, out of its tables and into petro_deleted. Only deleteForever()
 * removes it for good.
 *
 * The move is one SQL statement: what the DELETEs return is exactly what is kept, so a row added at
 * the same moment is either kept too or still there, and if the copy can't be saved nothing is
 * deleted. Bringing back puts the same rows into the same tables with their own ids and dates.
 *
 * Every read and write is limited to one account. Server only.
 */
import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db';
import { entryText, personText, receiptText, rowText, sharedCardText, sheetText, tinKind, tinText, type DeletedKind, type DeletedText } from '../deletedText';
import { momentOf } from '../months';
import { ensureBalances } from './balancesTable';
import { ensureDeletedTable } from './deletedTable';

/** The tables a copy may come from and go back to. Names in SQL come only from this list. */
const TABLES = [
  'petro_tins', 'petro_tin_entries', 'petro_tin_balances', 'petro_receipts', 'petro_shared_cc', 'petro_splits', 'petro_splits_people',
  'petro_splits_bills', 'petro_splits_assignments', 'petro_splits_payments', 'petro_splits_carried',
] as const;
type Table = (typeof TABLES)[number];
const isTable = (t: string): t is Table => (TABLES as readonly string[]).includes(t);

interface Part { table: Table; where: string; args: string[] }
interface Parent { table: Table; id: string; name: string }
interface Move extends DeletedText {
  kind: DeletedKind;
  /** The thing itself; `parts` is what goes with it. */
  item: { table: Table; id: string };
  parts: Part[];
  /** What must be there for this to come back to, nearest last. */
  parents: Parent[];
}

export interface DeletedRef { id: string; name: string }

export interface DeletedItem extends DeletedText, DeletedRef {
  kind: DeletedKind;
  deletedAt: string;
  /** Something this belongs to that isn't there, so it has to come back first. */
  needs: string | null;
  /** A register of this kind already on the page: bringing this back makes two. */
  already: string | null;
}

async function move(tenantId: string, m: Move): Promise<DeletedRef | null> {
  await ensureDeletedTable();
  const parts: Part[] = [{ table: m.item.table, where: 'id = ?', args: [m.item.id] }, ...m.parts];
  const id = randomUUID();
  const res = await db.execute({
    sql: `WITH ${parts.map((p, i) => `p${i} AS (DELETE FROM ${p.table} WHERE (${p.where}) AND tenant_id = ? RETURNING *)`).join(',\n')}
          INSERT INTO petro_deleted (id, tenant_id, kind, name, detail, item_table, item_id, parents, deleted_at, kept)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, json_build_array(${parts.map((p, i) => `json_build_object('table', '${p.table}', 'rows', (SELECT COALESCE(json_agg(p${i}), '[]'::json) FROM p${i}))`).join(', ')})::text
          WHERE EXISTS (SELECT 1 FROM p0)`,
    args: [
      ...parts.flatMap((p) => [...p.args, tenantId]),
      id, tenantId, m.kind, m.name, m.detail, m.item.table, m.item.id, JSON.stringify(m.parents), momentOf(),
    ],
  });
  return res.rowsAffected > 0 ? { id, name: m.name } : null;
}

const one = async (sql: string, args: string[]) => (await db.execute({ sql, args })).rows[0] as any | undefined;

/** A register, card, loan, slush fund or business, with its entries and its saved months. */
export async function removeTin(tenantId: string, tinId: string): Promise<DeletedRef | null> {
  await ensureBalances();
  const t = await one(
    `SELECT name, type, is_slush, balance, (SELECT COUNT(*) FROM petro_tin_entries e WHERE e.tin_id = petro_tins.id AND e.tenant_id = petro_tins.tenant_id) AS entries
     FROM petro_tins WHERE id = ? AND tenant_id = ?`, [tinId, tenantId]);
  if (!t) return null;
  const facts = { type: String(t.type), isSlush: Number(t.is_slush ?? 0) === 1, name: String(t.name), balance: t.balance == null ? null : Number(t.balance), entries: Number(t.entries) };
  return move(tenantId, {
    kind: tinKind(facts), ...tinText(facts), parents: [],
    item: { table: 'petro_tins', id: tinId },
    parts: [
      { table: 'petro_tin_entries', where: 'tin_id = ?', args: [tinId] },
      { table: 'petro_tin_balances', where: 'tin_id = ?', args: [tinId] },
    ],
  });
}

/** One bill, register line, card payment or charge, or slush fund entry. */
export async function removeEntry(tenantId: string, entryId: string): Promise<DeletedRef | null> {
  const e = await one(
    `SELECT e.kind, e.amount, e.description, e.entry_date, e.is_default, e.checked, e.tin_id, t.name, t.type, t.is_slush
     FROM petro_tin_entries e LEFT JOIN petro_tins t ON t.id = e.tin_id AND t.tenant_id = e.tenant_id
     WHERE e.id = ? AND e.tenant_id = ?`, [entryId, tenantId]);
  if (!e) return null;
  const tin = { type: String(e.type ?? 'budget'), isSlush: Number(e.is_slush ?? 0) === 1, name: String(e.name ?? 'PetroTins') };
  return move(tenantId, {
    kind: 'entry',
    ...entryText({
      kind: String(e.kind), amount: Number(e.amount), description: e.description, entryDate: String(e.entry_date),
      isDefault: Number(e.is_default ?? 1) === 1, checked: Number(e.checked ?? 0) === 1,
    }, tin),
    parents: [{ table: 'petro_tins', id: String(e.tin_id), name: tin.name }],
    item: { table: 'petro_tin_entries', id: entryId }, parts: [],
  });
}

/** A shared sheet with everyone and everything on it. */
export async function removeSheet(tenantId: string, sheetId: string): Promise<DeletedRef | null> {
  const s = await one(`SELECT name FROM petro_splits WHERE id = ? AND tenant_id = ?`, [sheetId, tenantId]);
  if (!s) return null;
  const people = (await db.execute({ sql: `SELECT name FROM petro_splits_people WHERE splits_id = ? AND tenant_id = ? ORDER BY sort_order, created_at`, args: [sheetId, tenantId] })).rows as any[];
  const rows = await one(`SELECT COUNT(*) AS n FROM petro_splits_assignments a JOIN petro_splits_bills b ON b.id = a.bill_id AND b.tenant_id = a.tenant_id WHERE b.splits_id = ? AND a.tenant_id = ?`, [sheetId, tenantId]);
  const of = (table: Table): Part => ({ table, where: 'splits_id = ?', args: [sheetId] });
  return move(tenantId, {
    kind: 'sheet', ...sheetText(String(s.name), people.map((p) => String(p.name)), Number(rows?.n ?? 0)), parents: [],
    item: { table: 'petro_splits', id: sheetId },
    parts: [
      of('petro_splits_people'), of('petro_splits_bills'), of('petro_splits_payments'), of('petro_splits_carried'),
      { table: 'petro_splits_assignments', where: 'bill_id IN (SELECT id FROM petro_splits_bills WHERE splits_id = ?)', args: [sheetId] },
    ],
  });
}

/** One person on a sheet, with their rows, deposits and carried balance. */
export async function removePerson(tenantId: string, personId: string): Promise<DeletedRef | null> {
  const p = await one(
    `SELECT p.name, p.splits_id, s.name AS sheet, (SELECT COUNT(*) FROM petro_splits_assignments a WHERE a.person_id = p.id AND a.tenant_id = p.tenant_id) AS rows
     FROM petro_splits_people p LEFT JOIN petro_splits s ON s.id = p.splits_id AND s.tenant_id = p.tenant_id
     WHERE p.id = ? AND p.tenant_id = ?`, [personId, tenantId]);
  if (!p) return null;
  const sheet = String(p.sheet ?? 'a shared sheet');
  const of = (table: Table): Part => ({ table, where: 'person_id = ?', args: [personId] });
  return move(tenantId, {
    kind: 'person', ...personText(String(p.name), sheet, Number(p.rows)),
    parents: [{ table: 'petro_splits', id: String(p.splits_id), name: sheet }],
    item: { table: 'petro_splits_people', id: personId },
    parts: [of('petro_splits_assignments'), of('petro_splits_payments'), of('petro_splits_carried')],
  });
}

/** One row on a sheet, with its deposits. */
export async function removeSheetRow(tenantId: string, billId: string): Promise<DeletedRef | null> {
  const b = await one(
    `SELECT b.name, b.amount, b.splits_id, s.name AS sheet FROM petro_splits_bills b
     LEFT JOIN petro_splits s ON s.id = b.splits_id AND s.tenant_id = b.tenant_id WHERE b.id = ? AND b.tenant_id = ?`, [billId, tenantId]);
  if (!b) return null;
  const on = (await db.execute({
    sql: `SELECT p.id, p.name, a.value FROM petro_splits_assignments a JOIN petro_splits_people p ON p.id = a.person_id AND p.tenant_id = a.tenant_id WHERE a.bill_id = ? AND a.tenant_id = ?`,
    args: [billId, tenantId],
  })).rows as any[];
  const sheet = String(b.sheet ?? 'a shared sheet');
  return move(tenantId, {
    kind: 'row', ...rowText(String(b.name), Number(on.length === 1 ? on[0].value : b.amount), sheet, on.length === 1 ? String(on[0].name) : null),
    parents: [
      { table: 'petro_splits', id: String(b.splits_id), name: sheet },
      ...on.map((p): Parent => ({ table: 'petro_splits_people', id: String(p.id), name: String(p.name) })),
    ],
    item: { table: 'petro_splits_bills', id: billId },
    parts: [
      { table: 'petro_splits_assignments', where: 'bill_id = ?', args: [billId] },
      { table: 'petro_splits_payments', where: 'bill_id = ?', args: [billId] },
    ],
  });
}

export async function removeSharedCard(tenantId: string, id: string): Promise<DeletedRef | null> {
  const c = await one(`SELECT description, amount FROM petro_shared_cc WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  return c ? move(tenantId, { kind: 'shared_card', ...sharedCardText(String(c.description ?? ''), Number(c.amount)), parents: [], item: { table: 'petro_shared_cc', id }, parts: [] }) : null;
}

/** A receipt and its photo. */
export async function removeReceipt(tenantId: string, id: string): Promise<DeletedRef | null> {
  const r = await one(`SELECT description, amount, receipt_date, (data IS NOT NULL) AS photo FROM petro_receipts WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  return r ? move(tenantId, { kind: 'receipt', ...receiptText(r.description, Number(r.amount), String(r.receipt_date), r.photo === true), parents: [], item: { table: 'petro_receipts', id }, parts: [] }) : null;
}

const readParents = (json: unknown): Parent[] => (JSON.parse(String(json)) as Parent[]).filter((p) => isTable(p.table));

/** The ids among these that exist in this account, as "table:id". */
async function present(tenantId: string, wanted: readonly { table: Table; id: string }[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (const table of new Set(wanted.map((w) => w.table))) {
    const ids = [...new Set(wanted.filter((w) => w.table === table).map((w) => w.id))];
    const res = await db.execute({ sql: `SELECT id FROM ${table} WHERE tenant_id = ? AND id IN (${ids.map(() => '?').join(', ')})`, args: [tenantId, ...ids] });
    for (const r of res.rows as any[]) found.add(`${table}:${String(r.id)}`);
  }
  return found;
}

const missingParent = (parents: readonly Parent[], found: ReadonlySet<string>) => parents.find((p) => !found.has(`${p.table}:${p.id}`)) ?? null;

/** Everything deleted and not deleted forever, newest first. The copies themselves stay on the server. */
export async function listDeleted(tenantId: string): Promise<DeletedItem[]> {
  await ensureDeletedTable();
  const rows = (await db.execute({
    sql: `SELECT id, kind, name, detail, parents, deleted_at FROM petro_deleted WHERE tenant_id = ? ORDER BY deleted_at DESC, id`,
    args: [tenantId],
  })).rows as any[];
  if (!rows.length) return [];
  const parents = rows.map((r) => readParents(r.parents));
  const found = await present(tenantId, parents.flat());
  const register = rows.some((r) => r.kind === 'register')
    ? await one(`SELECT name FROM petro_tins WHERE tenant_id = ? AND type = 'budget' AND COALESCE(is_slush, 0) = 0 ORDER BY sort_order, created_at LIMIT 1`, [tenantId])
    : undefined;
  return rows.map((r, i) => ({
    id: String(r.id), kind: r.kind as DeletedKind, name: String(r.name), detail: String(r.detail), deletedAt: String(r.deleted_at),
    needs: missingParent(parents[i], found)?.name ?? null,
    already: r.kind === 'register' && register ? String(register.name) : null,
  }));
}

export type BringBack = { ok: true } | { ok: false; error: 'not_found' | 'already_there' } | { ok: false; error: 'needs'; name: string };

/** The kept rows, checked: known tables only, and every row this account's own. */
function readKept(json: unknown, tenantId: string): { table: Table; rows: Record<string, unknown>[] }[] {
  const kept = JSON.parse(String(json)) as { table: string; rows: Record<string, unknown>[] }[];
  for (const part of kept) {
    if (!isTable(part.table) || part.rows.some((r) => r.tenant_id !== tenantId)) throw new Error('a kept copy does not belong to this account');
  }
  return kept as { table: Table; rows: Record<string, unknown>[] }[];
}

/** Puts a deleted thing back where it was. All of it or none of it. */
export async function bringBack(tenantId: string, id: string): Promise<BringBack> {
  await ensureDeletedTable();
  const row = await one(`SELECT item_table, item_id, parents, kept FROM petro_deleted WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  if (!row || !isTable(String(row.item_table))) return { ok: false, error: 'not_found' };
  const item = { table: String(row.item_table) as Table, id: String(row.item_id) };
  const parents = readParents(row.parents);
  const found = await present(tenantId, [item, ...parents]);
  const missing = missingParent(parents, found);
  if (missing) return { ok: false, error: 'needs', name: missing.name };
  if (found.has(`${item.table}:${item.id}`)) return { ok: false, error: 'already_there' };

  await ensureBalances();
  const kept = readKept(row.kept, tenantId).filter((p) => p.rows.length);
  const columns = (await db.execute({
    sql: `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name IN (${TABLES.map(() => '?').join(', ')})`,
    args: [...TABLES],
  })).rows as any[];
  const has = new Set(columns.map((c) => `${c.table_name}.${c.column_name}`));
  try {
    await db.batch([
      ...kept.map(({ table, rows }) => {
        // A column added since the copy takes its default; one that is gone is left out.
        const names = Object.keys(rows[0]).filter((c) => has.has(`${table}.${c}`)).map((c) => `"${c}"`).join(', ');
        return { sql: `INSERT INTO ${table} (${names}) SELECT ${names} FROM json_populate_recordset(NULL::${table}, ?::json)`, args: [JSON.stringify(rows)] };
      }),
      { sql: `DELETE FROM petro_deleted WHERE id = ? AND tenant_id = ?`, args: [id, tenantId] },
    ], 'write');
  } catch (err) {
    // Brought back by another tab at the same moment: the rows are there, and this one changed nothing.
    if ((err as { code?: string })?.code === '23505') return { ok: false, error: 'already_there' };
    throw err;
  }
  return { ok: true };
}

/** The second step. The only thing that removes a copy, besides deleting the whole account. */
export async function deleteForever(tenantId: string, id: string): Promise<boolean> {
  await ensureDeletedTable();
  return (await db.execute({ sql: `DELETE FROM petro_deleted WHERE id = ? AND tenant_id = ?`, args: [id, tenantId] })).rowsAffected > 0;
}
