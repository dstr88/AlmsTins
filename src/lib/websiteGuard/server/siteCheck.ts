/**
 * Reading a website for an account's code: the file, the encrypted list, or the DNS record.
 * codeOnSite() only looks. checkAndRecord() also records what it finds, exactly as the dashboard's
 * own check does.
 */
import { verifyDnsTxt, verifyDomainProof, verifyRosterDocument } from '@/lib/verifyProof';
import type { WebsiteClaim } from '../rules';
import { codesOf } from './store';

/** True when the account's code is on the website now, by any method. */
export async function codeOnSite(tenantId: string, website: string): Promise<boolean> {
  for (const { domain, code } of await codesOf(tenantId, website)) {
    if ((await verifyDomainProof(domain, code)).ok) return true;
    if ((await verifyRosterDocument(domain, code)).ok) return true;
    if ((await verifyDnsTxt(domain, code)).ok) return true;
  }
  return false;
}

/** Null when the code was not seen. */
export async function checkAndRecord(tenantId: string, domain: string): Promise<WebsiteClaim | null> {
  const { getChallenge, recordDomainControlProof, recordProofResult, recordRosterProofResult } = await import('@/lib/verifyRegistry');
  const challenge = await getChallenge(tenantId, domain);
  if (!challenge) return null;
  const file = await verifyDomainProof(domain, challenge);
  if (file.ok) return (await recordProofResult(tenantId, domain, file.addresses)).website;
  const roster = await verifyRosterDocument(domain, challenge);
  if (roster.ok) return (await recordRosterProofResult(tenantId, domain, roster.addresses)).website;
  const dns = await verifyDnsTxt(domain, challenge);
  return dns.ok ? recordDomainControlProof(tenantId, domain) : null;
}
