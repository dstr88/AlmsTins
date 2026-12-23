/**
 * GET /api/bookkeeping/transaction-history?groupId=xxx
 *
 * Returns all lifecycle events for a given asset group, ordered oldest-first.
 * Joins wallet_transactions to include from/to addresses and chain,
 * and joins wallets to resolve the user's wallet label.
 * Each event also carries from_poison / to_poison: the address-poisoning flag for that address,
 * or null (src/lib/poisoningFlags.ts), and from_own / to_own: whether it is one of the account's own
 * wallets, which get no "To quarantine" button.
 */

import type { APIRoute } from 'astro';
import { requireTenantSession } from '../../../lib/requireTenantSession';
import { db } from '../../../lib/db';
import { getCache, setCache } from '../../../lib/tursoCache';
import { flagOf, loadPoisoningFlags } from '../../../lib/poisoningFlags';
import { ownWalletKeys } from '../../../lib/quarantine';
import { sameAddressKey } from '../../../lib/addressPoisoning';

const CACHE_TTL = 5 * 60;
const memCache = new Map<string, { data: unknown; expiresAt: number }>();

type DbRow = Record<string, unknown>;

function toStr(v: unknown): string {
  return typeof v === 'string' ? v : String(v ?? '');
}

function toNumOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function toStrOrNull(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

type HistoryEvent = Record<string, unknown> & { from_address?: unknown; to_address?: unknown };

/**
 * Adds from_poison / to_poison (src/lib/poisoningFlags.ts) and from_own / to_own to each event. Done after the cache,
 * not stored in it, so a label the user just saved changes the warnings at once.
 */
async function withPoisonFlags(tenantId: string, events: HistoryEvent[]): Promise<HistoryEvent[]> {
  const addresses = events.flatMap((e) => [e.from_address, e.to_address]).map((a) => (typeof a === 'string' ? a : null));
  const [flags, own] = await Promise.all([loadPoisoningFlags(tenantId, addresses), ownWalletKeys(tenantId).catch(() => null)]);
  // Undefined when the wallets could not be read: the button is then left out, not guessed.
  const isOwn = (address: unknown): boolean | undefined => {
    if (!own) return undefined;
    const key = typeof address === 'string' ? sameAddressKey(address) : null;
    return !!key && own.has(key);
  };
  return events.map((e) => ({
    ...e,
    from_poison: flagOf(flags, typeof e.from_address === 'string' ? e.from_address : null),
    to_poison: flagOf(flags, typeof e.to_address === 'string' ? e.to_address : null),
    from_own: isOwn(e.from_address),
    to_own: isOwn(e.to_address),
  }));
}

export const GET: APIRoute = async ({ request, url }) => {
  try {
    const session = await requireTenantSession(request);
    if (!session) return new Response('Unauthorized', { status: 401 });
    const { tenantId } = session ?? {};
    if (!tenantId) return new Response('Unauthorized', { status: 401 });

    const groupId = new URL(url).searchParams.get('groupId');
    if (!groupId) return new Response('Missing groupId', { status: 400 });

    const memKey   = `tx-history:${tenantId}:${groupId}`;
    const tursoKey = `t:${tenantId}:tx-history:${groupId}:v1`;

    const mem = memCache.get(memKey);
    if (mem && mem.expiresAt > Date.now()) {
      return new Response(JSON.stringify(await withPoisonFlags(tenantId, mem.data as HistoryEvent[])), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    try {
      const cached = await getCache<object[]>(tursoKey);
      if (cached) {
        memCache.set(memKey, { data: cached, expiresAt: Date.now() + CACHE_TTL * 1000 });
        return new Response(JSON.stringify(await withPoisonFlags(tenantId, cached as HistoryEvent[])), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    } catch { /* fall through to live query */ }

    const result = await db.execute({
      sql: `SELECT
               e.id                AS id,
               e.timestamp_utc     AS timestamp_utc,
               e.direction         AS direction,
               e.amount            AS amount,
               e.native_usd        AS native_usd,
               e.tx_hash           AS tx_hash,
               e.transaction_class AS transaction_class,
               e.source_type       AS source_type,
               -- On-chain address fields from the transactions table
               t.from_address      AS from_address,
               t.to_address        AS to_address,
               t.chain             AS chain,
               -- Wallet label: the wallet that synced the row (one row per wallet and movement)
               w.label             AS wallet_label,
               w.address           AS wallet_address,
               -- Resolved labels: personal first, fall back to global
               COALESCE(pal_from.label, gal_from.label) AS from_label,
               COALESCE(pal_to.label,   gal_to.label)   AS to_label
             FROM asset_lifecycle_events e
             LEFT JOIN transactions t
               ON e.source_id = t.id
               AND t.tenant_id = e.tenant_id
               AND e.source_type NOT IN ('import')
             LEFT JOIN wallets w
               ON w.tenant_id = e.tenant_id
               AND w.id = t.wallet_id
             -- Personal label for from_address
             LEFT JOIN address_labels pal_from
               ON pal_from.tenant_id = e.tenant_id
               AND LOWER(pal_from.address) = LOWER(t.from_address)
             -- Global label for from_address
             LEFT JOIN global_address_labels gal_from
               ON LOWER(gal_from.address) = LOWER(t.from_address)
             -- Personal label for to_address
             LEFT JOIN address_labels pal_to
               ON pal_to.tenant_id = e.tenant_id
               AND LOWER(pal_to.address) = LOWER(t.to_address)
             -- Global label for to_address
             LEFT JOIN global_address_labels gal_to
               ON LOWER(gal_to.address) = LOWER(t.to_address)
             WHERE e.tenant_id = ?
               AND e.group_id = ?
             ORDER BY e.timestamp_utc ASC`,
      args: [tenantId, groupId],
    });

    const events = (result.rows as unknown as DbRow[]).map((r) => ({
      id: toStr(r.id),
      timestamp_utc: toStr(r.timestamp_utc),
      direction: typeof r.direction === 'string' ? r.direction : null,
      amount: toNumOrNull(r.amount),
      native_usd: toNumOrNull(r.native_usd),
      tx_hash: typeof r.tx_hash === 'string' ? r.tx_hash : null,
      transaction_class: toStr(r.transaction_class),
      source_type: toStr(r.source_type),
      from_address: toStrOrNull(r.from_address),
      to_address: toStrOrNull(r.to_address),
      chain: toStrOrNull(r.chain),
      wallet_label: toStrOrNull(r.wallet_label),
      wallet_address: toStrOrNull(r.wallet_address),
      from_label: toStrOrNull(r.from_label),
      to_label: toStrOrNull(r.to_label),
    }));

    memCache.set(memKey, { data: events, expiresAt: Date.now() + CACHE_TTL * 1000 });
    void setCache(tursoKey, events, CACHE_TTL);

    return new Response(JSON.stringify(await withPoisonFlags(tenantId, events)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[transaction-history]', err);
    return new Response('Server error', { status: 500 });
  }
};
