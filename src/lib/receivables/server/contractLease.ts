/**
 * One account's turn at opening a contract (bug fix, Dec 2026). The plan limit is checked in code
 * (gateNewContract) and the contract is written later (a claim inserted, a project sealed), so
 * without a turn two requests sent together could both pass the check and both write: six seals
 * at once left a Free account holding two open contracts. A request on either desk that may open a
 * contract takes the account's lease first and gives it back after its write, so the next one
 * counts what the first wrote. Other accounts never wait for each other.
 *
 * Why a lease row and not pg_advisory_xact_lock (the Agent Vault's way): that lock lives for one
 * transaction, and db.batch can't run the code between the count and the write. The lease is one
 * row per account: taking it is an UPDATE that succeeds only while the row is free or its last
 * holder's time ran out, which Postgres settles one request at a time. A holder that dies without
 * giving it back only delays the account's next contract until LEASE_MS has passed.
 */
import { randomUUID } from 'crypto';
import { db } from '@/lib/db';

/** How long a taken lease is good for, if its holder never gives it back. */
const LEASE_MS = 30_000;
/** How long a request waits for its turn before answering busy, and how often it asks. */
const WAIT_MS = 8_000;
const POLL_MS = 50;

const ENSURE_LEASES_SQL = `
  CREATE TABLE IF NOT EXISTS receivable_contract_leases (
    tenant_id   TEXT NOT NULL PRIMARY KEY,
    holder      TEXT,
    held_until  TEXT NOT NULL DEFAULT ''
  )
`;

let ensurePromise: Promise<void> | null = null;
function ensureLeaseTable(): Promise<void> {
  if (!ensurePromise) {
    const run = db.execute({ sql: ENSURE_LEASES_SQL, args: [] }).then(() => undefined);
    ensurePromise = run;
    run.catch(() => { if (ensurePromise === run) ensurePromise = null; });
  }
  return ensurePromise;
}

/** ISO timestamps compare correctly as text, and '' (a free lease) sorts before every one. */
const at = (ms: number): string => new Date(ms).toISOString();

export interface ContractLease {
  release(): Promise<void>;
}

/** The account's lease, or null when another request still held it after WAIT_MS. */
export async function acquireContractLease(tenantId: string): Promise<ContractLease | null> {
  await ensureLeaseTable();
  await db.execute({
    sql: `INSERT INTO receivable_contract_leases (tenant_id, holder, held_until) VALUES (?, ?, ?) ON CONFLICT (tenant_id) DO NOTHING`,
    args: [tenantId, null, ''],
  });
  const holder = randomUUID();
  const giveUpAt = Date.now() + WAIT_MS;
  for (;;) {
    const now = Date.now();
    const taken = await db.execute({
      sql: `UPDATE receivable_contract_leases SET holder = ?, held_until = ? WHERE tenant_id = ? AND held_until < ?`,
      args: [holder, at(now + LEASE_MS), tenantId, at(now)],
    });
    if (taken.rowsAffected > 0) {
      return {
        release: async () => {
          // Only this holder's own lease: a lease that ran out and went to another request stays theirs.
          await db.execute({
            sql: `UPDATE receivable_contract_leases SET held_until = ? WHERE tenant_id = ? AND holder = ?`,
            args: ['', tenantId, holder],
          }).catch((e) => console.error('[receivables] contract lease not released:', e));
        },
      };
    }
    if (Date.now() >= giveUpAt) return null;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
