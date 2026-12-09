// GET /api/year-summary/proof-bundle?year=YYYY (or ?id=<record_id>)
// Downloads the self-contained, offline-verifiable proof bundle (manifest +
// signature + the frozen ordered leaves + leaf hashes) for a generated record.
// Same paywall as the PDF. The bundle is rebuilt from the FROZEN snapshot, so it
// re-verifies forever regardless of later live-data changes. Tenant-scoped.
//
// A stored record's bundle also carries `signature_checkpoint` once the hourly signature
// checkpoint covers its signature (src/lib/recordProof/server/signatureDate.ts): the Bitcoin
// timestamp of the signature, which is the only thing that dates a Year Summary. The record is
// read under the signed-in account first; the checkpoint is read only after that, and a fault
// reading it never fails the download. A record made on demand by this request has none yet.
import { canDownloadYearSummaryPdf } from '@/lib/yearSummaryAccess';
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { getActivePlan } from '@/lib/subscriptions';
import { getStoredRecord, getLatestRecordId, getLatestRoot, persistRecordProof } from '@/lib/recordProof/store';
import { buildRecordProof, PROOF_FORMAT, type ProofBundle } from '@/lib/recordProof/buildProof';
import { buildAnnualBreakdown, type AnnualBreakdownSource } from '@/lib/annualBreakdown';
import { getCostBasisMethod } from '@/lib/costBasisMethodSetting';
import { loadBundleIdentifications } from '@/lib/recordProof/identificationsStored';
import { storedRecordSignatureCheckpoint } from '@/lib/recordProof/server/signatureDate';
import { json } from '@/lib/http';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const session = await requireTenantSession(request);
  if (!session) return new Response('Unauthorized', { status: 401 });
  const { tenantId } = session;

  const plan = await getActivePlan(tenantId);
  if (!canDownloadYearSummaryPdf(plan.id, tenantId)) {
    return json({ error: 'The verification bundle comes with the Year Summary PDF, on the Unlimited plan.', planRequired: 'unlimited' }, 403, { pretty: true });
  }

  const url = new URL(request.url);
  let recordId = url.searchParams.get('id');
  const yearParam = url.searchParams.get('year');
  if (!recordId && yearParam) {
    const year = Number(yearParam);
    if (!Number.isFinite(year) || year < 2015 || year > new Date().getFullYear() + 1) {
      return json({ error: 'Invalid year.' }, 400, { pretty: true });
    }
    recordId = await getLatestRecordId(tenantId, year);
    if (!recordId) {
      // Generate on demand so the bundle works even before the PDF is downloaded.
      // Match report.ts: use the tenant's chosen cost-basis method (FIFO default).
      const costMethod = await getCostBasisMethod(tenantId);
      const bd = await buildAnnualBreakdown(tenantId, year, costMethod, undefined, 'auto' as AnnualBreakdownSource);
      const prevRoot = await getLatestRoot(tenantId, year).catch(() => null);
      const fresh = buildRecordProof(tenantId, year, bd, prevRoot, new Date().toISOString(), bd.identifications);
      await persistRecordProof(tenantId, fresh).catch((e) => console.error('[proof-bundle] persist failed', e));
      return json(fresh, 200, { pretty: true, headers: { 'Content-Disposition': `attachment; filename="almstins-${year}-proof.json"` } });
    }
  }
  if (!recordId) return json({ error: 'Provide ?year= or ?id=.' }, 400, { pretty: true });

  const rec = await getStoredRecord(tenantId, recordId);
  if (!rec) return json({ error: 'Record not found.' }, 404, { pretty: true });

  const bundle: ProofBundle = {
    manifest: rec.manifest,
    signature: rec.signatureHex
      ? { alg: 'Ed25519', key_id: rec.manifest.signing_key_id ?? '', signature_hex: rec.signatureHex }
      : null,
    leaves: rec.leaves,
    leaf_hashes: rec.leafHashes,
    proof_format: PROOF_FORMAT,
    ...(await loadBundleIdentifications(tenantId, rec.manifest).then((i) => (i ? { identifications: i } : {}), () => ({}))),
  };
  const checkpoint = await storedRecordSignatureCheckpoint(rec);
  if (checkpoint) bundle.signature_checkpoint = checkpoint;

  return json(bundle, 200, {
    pretty: true,
    headers: { 'Content-Disposition': `attachment; filename="almstins-${rec.manifest.period}-proof.json"` },
  });
};
