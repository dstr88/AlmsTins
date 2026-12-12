/**
 * GET /api/cron/verify-monitor — Almstins Verify "watchman" (Phase 5).
 *
 * One cron, two re-validation passes (each isolated — a failure in one never blocks
 * the other), using the freshness design: ≤24h max-stale TTL (enforced in the public
 * lookup, not here), detection-driven revocation, fail-safe to *unverified*.
 *
 *  A. Verified Entities — re-pull each proven entity's hosted list, refreshing the
 *     public mirror's `refreshed_at`. Only tenants approved to publish a platform list
 *     (verifyEntityAccess.ts) are refreshed; any other list is never re-pulled. Alert the
 *     owner on a revocation (an address dropped from their list) or on the ok->fail
 *     TRANSITION of their endpoint (the public badge will lapse within the TTL — fail-safe,
 *     never stale-verified). The cross-account guard (verifyMirrorGuard.ts, spec 3g): when a
 *     pull newly marks entries as conflicts, the platform is told how many, and each merchant
 *     whose proof one collides with is told, once per run, with no address in the email.
 *
 *  D. The guard's sweep (spec 3i): a merchant row's platform_listed_at is cleared once no other
 *     account's mirror lists the address, verified or as a conflict.
 *
 *  E. When a plan ends (src/lib/verifyPlanEnd.ts): the 14-day notice, its emails, the pause on
 *     day 14 and the restore on a new plan, for every account with a Verify plan row.
 *
 *  B. Merchant proofs — re-fetch each proven domain's proof, the plain .well-known file or,
 *     when that's absent, the encrypted roster document its DNS TXT record points to (see
 *     verifyProof.ts). On a DEFINITIVE change (challenge/file/document no longer validates,
 *     or a proven address is no longer vouched) the affected destinations lose the domain
 *     anchor and the owner is alerted: a file/roster-proven address lapses; a self-send-proven
 *     one keeps its control proof and drops verified→claimed (releaseDomainAnchor). A listed
 *     address the account holds only through a legacy (unbound) self-send claim is released
 *     too and never re-confirmed (recheckDomainListing).
 *     A transient unreachable on both methods is NOT treated as a swap (no lapse, no alert).
 *
 * Protected by CRON_SECRET (header or ?secret=). Alerts reuse the liquidation-email
 * pattern (alert_email + per-recipient language), and each is recorded in account_messages
 * (kind verify_alert, ref "<alert kind>:<domain>") with the hand-off result; a failed alert is
 * not retried, the record is what is left of it. Owner→world boundary
 * intact: we only ever read what the owner published about their OWN destinations.
 */

import type { APIRoute } from 'astro';
import { deliverAccountMessage, MESSAGE_KINDS } from '@/lib/accountMessages';
import type { Lang } from '@/lib/i18n/locale';
import { ensureUserLangColumn } from '@/lib/i18n/userLang';
import { resolveAlertRecipient } from '@/lib/verifyAlertRecipient';
import { getVerifyAlert, VERIFY_ALERT_TEMPLATE_VERSION, type VerifyAlertKind } from '@/i18n/emails/verifyAlert';
import { listEntitiesForMonitor, monitorEntity } from '@/lib/verifyEntities';
import { ENTITY_NOT_APPROVED } from '@/lib/verifyEntityAccess';
import {
  listProvenDomainsForMonitor, getProvenAddressDestinations,
  releaseDomainAnchor, recheckDomainListing, markDomainProofFailed, markDomainProofRechecked,
  listMonitoredDestinations, recordMonitorResult, provenHoldersOf, clearStalePlatformListed,
} from '@/lib/verifyRegistry';
import { verifyDomainProof, verifyRosterDocument } from '@/lib/verifyProof';
import { checkPublishedSource } from '@/lib/verifyPublishedSource';
import { recordCronSuccess } from '@/lib/cronHeartbeat';
import { runVerifyPlanEndStep, type PlanEndStepCounts } from '@/lib/verifyPlanEnd';
import { json } from '@/lib/http';

export const prerender = false;

const APP_BASE = process.env.AUTH_URL ?? 'https://almstins.com';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const GET: APIRoute = async ({ request }) => {
  // ── Auth ────────────────────────────────────────────────────────────────────
  const secret = process.env.CRON_SECRET;
  const provided =
    request.headers.get('x-cron-secret') ?? new URL(request.url).searchParams.get('secret');
  if (!secret || provided !== secret) {
    console.warn('[cron/verify-monitor] Unauthorized attempt');
    return json({ error: 'Unauthorized' }, 401, { pretty: true });
  }

  const startedAt = Date.now();
  await ensureUserLangColumn();

  // Resolve a tenant's alert email + language once per run (entities/domains can share
  // one). SD1 fallback logic lives in verifyAlertRecipient.ts; this just caches it per run.
  const ownerCache = new Map<string, { email: string | null; lang: Lang; userId: string | null }>();
  async function getOwner(tenantId: string): Promise<{ email: string | null; lang: Lang; userId: string | null }> {
    const hit = ownerCache.get(tenantId);
    if (hit) return hit;
    const out = await resolveAlertRecipient(tenantId);
    ownerCache.set(tenantId, out);
    return out;
  }

  /** Sends and records one alert; true when the mail server took it. */
  async function alert(tenantId: string, kind: VerifyAlertKind, domain: string, items: string[]): Promise<boolean> {
    const { email, lang, userId } = await getOwner(tenantId);
    if (!email) return false;
    const { subject, text } = getVerifyAlert(lang).render({ kind, domain, items, appBase: APP_BASE });
    const outcome = await deliverAccountMessage({
      tenantId, userId, kind: MESSAGE_KINDS.verify_alert, ref: `${kind}:${domain}`,
      subject, text, lang, templateVersion: VERIFY_ALERT_TEMPLATE_VERSION, to: email,
    });
    if (outcome.status !== 'sent') console.error('[cron/verify-monitor] email not sent', { status: outcome.status, error: outcome.error });
    return outcome.status === 'sent';
  }

  // ── Pass A: Verified Entity mirror re-validation ──────────────────────────────
  const entity = { checked: 0, revokedAlerts: 0, unreachableAlerts: 0, conflictAlerts: 0, listedAlerts: 0, errors: 0 };
  // Merchants told this run that a platform list carries one of their proofs: once per run each,
  // whatever the number of lists or addresses.
  const merchantsTold = new Set<string>();
  try {
    const targets = await listEntitiesForMonitor();
    for (const t of targets) {
      entity.checked++;
      try {
        const r = await monitorEntity(t.tenantId, t.id);
        if (!r.pull.ok) {
          // Alert only on the ok->fail transition — a persistent failure won't re-spam.
          // A tenant that is not approved to publish is skipped, not reported as unreachable
          // (listEntitiesForMonitor already leaves them out; this is the backstop).
          if (r.pull.code !== ENTITY_NOT_APPROVED && t.lastPullStatus === 'ok'
              && (await alert(t.tenantId, 'unreachable', t.domain, []))) {
            entity.unreachableAlerts++;
          }
        } else {
          if (r.removed.length && (await alert(t.tenantId, 'revoked', t.domain, r.removed))) entity.revokedAlerts++;
          if (r.conflicts.added.length) {
            // The platform: the count, and the dashboard shows which (its own list, nothing private).
            if (await alert(t.tenantId, 'list_conflict', t.domain, r.conflicts.added)) entity.conflictAlerts++;
            // Each merchant whose proof an entry collides with: no address, no platform in the email.
            for (const address of r.conflicts.added) {
              for (const holder of await provenHoldersOf(address)) {
                if (holder === t.tenantId || merchantsTold.has(holder)) continue;
                merchantsTold.add(holder);
                if (await alert(holder, 'listed_by_platform', '', [])) entity.listedAlerts++;
              }
            }
          }
        }
      } catch (err) {
        entity.errors++;
        console.error(`[cron/verify-monitor] entity ${t.id} failed`, err);
      }
      await sleep(500);
    }
  } catch (err) {
    console.error('[cron/verify-monitor] entity pass failed', err);
  }

  // ── Pass B: Merchant .well-known proof re-validation ──────────────────────────
  const merchant = { checked: 0, proofChangedAlerts: 0, addressDroppedAlerts: 0, errors: 0 };
  try {
    const domains = await listProvenDomainsForMonitor();
    for (const d of domains) {
      merchant.checked++;
      try {
        const proven = await getProvenAddressDestinations(d.tenantId, d.domain);
        const res = await verifyDomainProof(d.domain, d.challenge);

        // Three-way outcome: still valid (a listed-addresses array), definitively changed
        // (release), or transient (leave alone). A plain-file domain settles this from `res`
        // alone. A roster domain has no file at all, so `res` always comes back 'unreachable'
        // for them — not an error, just the normal shape of not using this method — and the
        // roster document (if a DNS pointer exists) decides it instead.
        let listedAddresses: string[] | null = null;
        let definitiveFail = false;
        if (res.ok) {
          listedAddresses = res.addresses;
        } else if (res.code === 'challenge_mismatch' || res.code === 'malformed') {
          definitiveFail = true;
        } else {
          const roster = await verifyRosterDocument(d.domain, d.challenge);
          if (roster.ok) {
            listedAddresses = roster.addresses.map((e) => e.address);
          } else if (roster.code === 'challenge_mismatch' || roster.code === 'malformed' || roster.code === 'decrypt_failed') {
            definitiveFail = true;
          }
          // else: neither method answered anything definitive — stays transient below.
        }

        if (definitiveFail) {
          // Definitive: the published proof changed. Release its addresses + alert once.
          await releaseDomainAnchor(d.tenantId, d.domain, proven);
          await markDomainProofFailed(d.tenantId, d.domain);
          if (proven.length && (await alert(d.tenantId, 'proof_changed', d.domain, proven.map((p) => p.value)))) {
            merchant.proofChangedAlerts++;
          }
        } else if (listedAddresses) {
          // Proof still holds — settle each anchored address against the list (matched on
          // addressKey, as the owner's proof matched them). Dropped ones are released and alerted
          // on. Listed ones are positively re-confirmed (advancing last_confirmed_at keeps their
          // badge 'verified'), except a listing that leans only on a legacy self-send claim,
          // which is released instead. Addresses NOT confirmed this run keep their old timestamp
          // and lapse 'verified'→'claimed' via the max-stale TTL.
          const { missing } = await recheckDomainListing(d.tenantId, d.domain, proven, listedAddresses);
          if (missing.length && (await alert(d.tenantId, 'revoked', d.domain, missing.map((m) => m.value)))) {
            merchant.addressDroppedAlerts++;
          }
          await markDomainProofRechecked(d.tenantId, d.domain);
        } else {
          // Transient (unreachable / invalid_domain on both methods) — don't treat as a swap.
          await markDomainProofRechecked(d.tenantId, d.domain);
        }
      } catch (err) {
        merchant.errors++;
        console.error(`[cron/verify-monitor] domain ${d.domain} failed`, err);
      }
      await sleep(500);
    }
  } catch (err) {
    console.error('[cron/verify-monitor] domain pass failed', err);
  }

  // ── Pass C: Published-source swap monitor ─────────────────────────────────────
  // For each destination the owner attached a public page to, re-fetch that page and
  // check the registered value is still the one shown. A definitive 'swapped' (the
  // value is gone and a conflicting same-kind value is present) alerts the owner. An
  // ambiguous 'missing' / transient 'unreachable' is recorded but never alerted. A
  // 'present' keeps a payment link's badge fresh, never an address's: an address stays
  // 'verified' only while Pass B finds it in its domain's file (recordMonitorResult).
  const watch = { checked: 0, swapAlerts: 0, errors: 0 };
  try {
    const targets = await listMonitoredDestinations();
    for (const t of targets) {
      watch.checked++;
      try {
        const r = await checkPublishedSource(t.kind, t.rail, t.value, t.monitorUrl);
        await recordMonitorResult(t.tenantId, t.id, r.outcome);
        if (r.outcome === 'swapped') {
          const label = t.label || t.value;
          if (await alert(t.tenantId, 'destination_swap', label, [t.value, ...r.found])) {
            watch.swapAlerts++;
          }
        }
      } catch (err) {
        watch.errors++;
        console.error(`[cron/verify-monitor] monitor ${t.id} failed`, err);
      }
      await sleep(500);
    }
  } catch (err) {
    console.error('[cron/verify-monitor] watch pass failed', err);
  }

  // ── Pass D: the guard's sweep ─────────────────────────────────────────────────
  // A merchant row keeps "Listed by a platform" only while some other account's mirror still
  // lists the address. A withdrawn listing or a deleted platform clears it here (spec 3i).
  const sweep = { listedCleared: 0, errors: 0 };
  try {
    sweep.listedCleared = await clearStalePlatformListed();
  } catch (err) {
    sweep.errors++;
    console.error('[cron/verify-monitor] platform_listed_at sweep failed', err);
  }

  // ── Pass E: when a plan ends ──────────────────────────────────────────────────
  // Every account with a Verify plan row is compared with its plan today (src/lib/verifyPlanEnd.ts):
  // a passed paid_through date starts the 14-day notice, the notice emails go out on day 0, 7 and
  // 13, and on day 14 the destinations over the limits are paused. A new plan restores them.
  let planEnd: PlanEndStepCounts | { errors: number } = { errors: 0 };
  try {
    planEnd = await runVerifyPlanEndStep();
  } catch (err) {
    planEnd = { errors: 1 };
    console.error('[cron/verify-monitor] plan-end step failed', err);
  }

  // Heartbeat: this run completed. A separate, frequently-running cron (refresh-threat-lists)
  // alerts the owner if this heartbeat goes stale — the dead-man's-switch for a silently-stopped
  // watchman. (Users stay safe regardless: badges fail closed to unverified via the max-stale TTL.)
  await recordCronSuccess('verify-monitor');

  const elapsed_ms = Date.now() - startedAt;
  console.log(`[cron/verify-monitor] done in ${elapsed_ms}ms — entity:`, entity, 'merchant:', merchant, 'watch:', watch, 'sweep:', sweep, 'planEnd:', planEnd);
  return json({ ok: true, elapsed_ms, entity, merchant, watch, sweep, planEnd }, 200, { pretty: true });
};
