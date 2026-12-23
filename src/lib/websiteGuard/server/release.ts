/**
 * What an account loses with a website: every proof on the website and the names under it, its place
 * as an approved platform there, the business name it reserved through it, and its wallets' listing.
 * A wallet that passed the satoshi test goes from Verified to Claimed; its claim is never touched.
 */
import { nameMatchesDomain } from '@/lib/verifyNameMatch';
import { hasNamesUnder, isCoveredBy, websiteNames } from '../rules';
import { marks, rows, type Statement } from './store';

/** `column` is the website or a name under it, and no closer website of the same account covers it. */
function covered(column: string, tenantId: string, website: string): Statement {
  const names = websiteNames(website);
  if (!hasNamesUnder(website)) return { sql: `${column} IN (?, ?)`, args: names };
  return {
    sql: `(${column} IN (?, ?) OR right(${column}, ?) = ?)
          AND NOT EXISTS (SELECT 1 FROM verify_websites k WHERE k.tenant_id = ? AND k.website <> ? AND right(k.website, ?) = ?
                            AND (${column} = k.website OR right(${column}, length(k.website) + 1) = '.' || k.website))`,
    args: [...names, website.length + 1, `.${website}`, tenantId, website, website.length + 1, `.${website}`],
  };
}

/** The business names the account reserved with this website. */
async function reservedNames(tenantId: string, website: string): Promise<string[]> {
  const found = await rows('SELECT name_key, display_name, domain FROM verify_claimed_names WHERE tenant_id = ?', [tenantId]);
  // A name reserved before its website was stored with it is matched the way it was reserved.
  return found
    .filter((n) => (n.domain ? isCoveredBy(String(n.domain), website) : nameMatchesDomain(String(n.display_name ?? ''), website)))
    .map((n) => String(n.name_key));
}

/** The statements that take the website's proofs from the account; each runs only when `only` holds. */
export async function releaseStatements(tenantId: string, website: string, only: Statement, now: string): Promise<Statement[]> {
  const { ensureEntityTables } = await import('@/lib/verifyEntities');
  await ensureEntityTables();
  const domain = covered('domain', tenantId, website);
  const names = await reservedNames(tenantId, website);
  return [
    {
      sql: `UPDATE verify_domain_proofs SET status = 'revoked', proven_at = NULL, updated_at = ?
            WHERE tenant_id = ? AND proven_at IS NOT NULL AND ${domain.sql} AND ${only.sql}`,
      args: [now, tenantId, ...domain.args, ...only.args],
    },
    {
      sql: `UPDATE verified_entities SET proof_status = 'unproven', proven_at = NULL, updated_at = ? WHERE tenant_id = ? AND ${domain.sql} AND ${only.sql}`,
      args: [now, tenantId, ...domain.args, ...only.args],
    },
    {
      sql: `DELETE FROM verified_address_mirror WHERE tenant_id = ?
              AND entity_id IN (SELECT id FROM verified_entities WHERE tenant_id = ? AND proof_status = 'unproven') AND ${only.sql}`,
      args: [tenantId, tenantId, ...only.args],
    },
    ...(names.length ? [{
      sql: `DELETE FROM verify_claimed_names WHERE tenant_id = ? AND name_key IN (${marks(names)}) AND ${only.sql}`,
      args: [tenantId, ...names, ...only.args],
    }] : []),
  ];
}

/** The wallets lose the website's listing: Verified becomes Claimed, Listed becomes unproven. */
export async function releaseWallets(tenantId: string, website: string): Promise<void> {
  const { getProvenAddressDestinations, releaseDomainAnchor } = await import('@/lib/verifyRegistry');
  const held = await rows(`SELECT DISTINCT domain FROM verify_domain_proofs WHERE tenant_id = ? AND proven_at IS NULL`, [tenantId]);
  const domains = new Set([...held.map((r) => String(r.domain)).filter((d) => isCoveredBy(d, website)), ...websiteNames(website)]);
  for (const domain of domains) {
    // One left behind stops showing within six hours: nothing confirms it again.
    await releaseDomainAnchor(tenantId, domain, await getProvenAddressDestinations(tenantId, domain))
      .catch((e) => console.error('[verify] old listing not fully released:', e instanceof Error ? e.name : e));
  }
}

