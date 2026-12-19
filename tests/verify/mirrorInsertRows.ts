/**
 * Reads the pull's mirror insert the way Postgres would, for the in-memory databases of the Verify
 * tests: one statement carries the entity, the account, the website and the time once, then six
 * values per address, then the entity and the account again for its WHERE EXISTS.
 */
export const MIRROR_INSERT = 'INSERT INTO verified_address_mirror (id, entity_id, tenant_id, address, chain, entity_domain, status, source, refreshed_at, conflict_with, conflict_seen_at)';

export function mirrorInsertRows(sql: string, args: readonly any[]): { guard: { entityId: string; tenantId: string }; rows: Record<string, any>[] } {
  const groups = (sql.match(/\(\?::text(?:, \?::text){5}\)/g) ?? []).length;
  if (!groups || args.length !== 4 + groups * 6 + 2) throw new Error(`the mirror insert has ${groups} rows and ${args.length} values`);
  const [entity_id, tenant_id, entity_domain, refreshed_at] = args;
  const rows = Array.from({ length: groups }, (_, i) => {
    const [id, address, chain, status, conflict_with, conflict_seen_at] = args.slice(4 + i * 6, 10 + i * 6);
    return { id, entity_id, tenant_id, address, chain, entity_domain, status, source: 'api_endpoint', refreshed_at, conflict_with, conflict_seen_at };
  });
  return { guard: { entityId: args[args.length - 2], tenantId: args[args.length - 1] }, rows };
}
