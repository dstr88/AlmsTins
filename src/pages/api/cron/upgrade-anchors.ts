/**
 * GET /api/cron/upgrade-anchors
 *
 * Passes over every product's Bitcoin-timestamped records, hourly. Each product is a CronSource
 * below (receivables, and since Dec 1, 2026 the milestone desk); both are fed through the same
 * shared component (src/lib/anchoring/): the same scans, the same stamper, the same rules. The
 * sources take turns in each pass, so neither can crowd out the other.
 *
 * 1. Upgrade. Pulls Bitcoin confirmations down for every record whose anchor is still
 *    pending, and persists the confirmed receipt — so a claim's timestamp becomes
 *    permanent in our records without anyone opening the page. OpenTimestamps sends no
 *    push; this is the scheduled "ask" that records a confirmation once it lands (~1-2h
 *    after stamping). A still-pending receipt is left untouched and retried next run;
 *    each ask is noted in receivable_anchor_attempts, so a receipt that never confirms
 *    rotates to the back of the queue instead of taking a slot every hour.
 *
 * 2. Stamp. Re-verifications ("Verify now" runs) are not stamped when they are recorded, and a
 *    record of another cron-stamped kind whose stamp failed or was rate limited when it was
 *    recorded has none yet; this pass stamps a batch of them through the shared stamper, which the
 *    next run's upgrade pass confirms. At most MAX_STAMPS_PER_RUN a run and CRON_STAMPS_PER_TENANT per tenant a run,
 *    with the tenants taking turns (listUnanchoredRecords), and no new stamp after
 *    STAMP_BUDGET_MS.
 *
 * 3. Fingerprints (S3). Runs the duplicate check's fingerprint backfill and waits for it up to
 *    BACKFILL_WAIT_MS (less when the run is near RUN_BUDGET_MS), so the workflow log shows when it
 *    is complete after a deploy:
 *    fingerprints is 'complete', 'partial' (some rows failed and are retried next run), 'running'
 *    (still going in the background), 'failed', or 'off' (no RECEIVABLES_FINGERPRINT_KEY). Counts
 *    only, never a key, kid or ID.
 *
 * 4. Claims recorded without the duplicate check. Once the backfill above has brought the check back,
 *    runs it for each claim recorded while it could not run, and emails the lender once about a match
 *    (src/lib/receivables/server/claimRecheck.ts). Counts only.
 *
 * Fail-soft: a calendar hiccup counts as failed and is retried next run; no pass can fail
 * another. Read-only against the chain: only ever handles each record's 32-byte
 * digest receipt — no key, no identity, no movement. Protected by CRON_SECRET; never
 * touches sessions. Called by the GitHub Actions workflow: .github/workflows/upgrade-anchors.yml
 */
import type { APIRoute } from 'astro';
import {
  listPendingAnchors,
  listUnanchoredRecords,
  setRecordAnchor,
  recordAnchorAttempt,
  clearAnchorAttempts,
  type AnchorRecordKind,
} from '@/lib/receivablesRegistry';
import {
  ensureCairnTables,
  listCairnPendingAnchors,
  listCairnUnanchored,
  setCairnRecordAnchor,
  recordCairnAnchorAttempt,
  clearCairnAnchorAttempts,
  stampCairnForCron,
} from '@/lib/cairnRegistry';
import type { CairnAnchorKind } from '@/lib/cairn/anchorSpec';
import { takeTurns } from '@/lib/anchoring/anchorTable';
import type { StampResult } from '@/lib/anchoring/server/stampRecord';
import type { FixedWindowLimiter } from '@/lib/rateLimit';
import { OpenTimestampsAnchor } from '@/lib/rwaProof/anchorOpenTimestamps';
import type { AnchorReceipt } from '@/lib/rwaProof/types';
import { anchorNow, newCronStampLimiter, CRON_STAMPS_PER_TENANT } from '@/lib/receivables/server/anchorNow';
import { backfillWithin } from '@/lib/receivables/server/fingerprintBackfill';
import { runClaimRechecks } from '@/lib/receivables/server/claimRecheck';
import { json } from '@/lib/http';

/** One product's timestamped records, as this cron drives them. */
interface CronSource {
  /** Set up the product's tables first, if it has its own. A failure skips the source this run. */
  ensure?(): Promise<void>;
  listPending(limit: number): Promise<Array<{ kind: string; id: string; tenantId: string; anchorJson: string }>>;
  listUnanchored(limit: number, perTenant: number): Promise<Array<{ kind: string; id: string; tenantId: string }>>;
  setAnchor(tenantId: string, kind: string, id: string, anchorJson: string): Promise<void>;
  stamp(tenantId: string, kind: string, id: string, limiter: FixedWindowLimiter): Promise<StampResult>;
  noteAttempt(kind: string, id: string): Promise<void>;
  clearAttempts(kind: string, id: string): Promise<void>;
  /** True for the source whose listing failure fails the run (the original behaviour). */
  required?: boolean;
}

const RECEIVABLES: CronSource = {
  required: true,
  listPending: (limit) => listPendingAnchors(limit),
  listUnanchored: (limit, perTenant) => listUnanchoredRecords(limit, perTenant),
  setAnchor: (t, k, id, a) => setRecordAnchor(t, k as AnchorRecordKind, id, a),
  stamp: (t, k, id, limiter) => anchorNow(t, k as AnchorRecordKind, id, limiter),
  noteAttempt: (k, id) => recordAnchorAttempt(k as AnchorRecordKind, id),
  clearAttempts: (k, id) => clearAnchorAttempts(k as AnchorRecordKind, id),
};

const MILESTONE_DESK: CronSource = {
  ensure: () => ensureCairnTables(),
  listPending: (limit) => listCairnPendingAnchors(limit),
  listUnanchored: (limit, perTenant) => listCairnUnanchored(limit, perTenant),
  setAnchor: (t, k, id, a) => setCairnRecordAnchor(t, k as CairnAnchorKind, id, a),
  stamp: (t, k, id, limiter) => stampCairnForCron(t, k as CairnAnchorKind, id, limiter),
  noteAttempt: (k, id) => recordCairnAnchorAttempt(k as CairnAnchorKind, id),
  clearAttempts: (k, id) => clearCairnAnchorAttempts(k as CairnAnchorKind, id),
};

const SOURCES: readonly CronSource[] = [RECEIVABLES, MILESTONE_DESK];

export const prerender = false;

const MAX_PER_RUN = 50;
/** Records stamped per run. Each is one request to the public calendars. */
const MAX_STAMPS_PER_RUN = 20;
/** No new stamp starts after this much of the run has passed (the workflow allows 600 s). */
const STAMP_BUDGET_MS = 300_000;
/** How long the run waits for the fingerprint backfill before reporting it as still running. */
const BACKFILL_WAIT_MS = 60_000;
/** How long the run spends on claims recorded without the duplicate check; the rest wait an hour. */
const RECHECK_BUDGET_MS = 30_000;
/** The wait is cut so the whole run answers inside the workflow's 600 s, with room to spare. */
const RUN_BUDGET_MS = 540_000;

export const GET: APIRoute = async ({ request }) => {
  // ── Auth ────────────────────────────────────────────────────────────────
  const secret = process.env.CRON_SECRET;
  const provided =
    request.headers.get('x-cron-secret') ??
    new URL(request.url).searchParams.get('secret');
  if (!secret || provided !== secret) return json({ ok: false, error: 'unauthorized' }, 401);

  const started = Date.now();

  // Sources with their own tables set them up first; one that cannot is skipped this run.
  const live: CronSource[] = [];
  for (const src of SOURCES) {
    try { if (src.ensure) await src.ensure(); live.push(src); } catch { /* scanned next run */ }
  }

  // ── 1. Upgrade pending receipts ─────────────────────────────────────────
  // Each source lists up to a full run; the sources then take turns filling it.
  type Tagged<T> = T & { src: CronSource };
  const pendingLists: Tagged<{ kind: string; id: string; tenantId: string; anchorJson: string }>[][] = [];
  for (const src of live) {
    try {
      pendingLists.push((await src.listPending(MAX_PER_RUN)).map((p) => ({ ...p, src })));
    } catch (err) {
      if (src.required) return json({ ok: false, error: 'list_failed', detail: String((err as Error)?.message || err) }, 500);
    }
  }
  const pending = takeTurns(pendingLists, MAX_PER_RUN);

  const anchor = new OpenTimestampsAnchor();
  let checked = 0, confirmed = 0, failed = 0;

  for (const p of pending) {
    checked++;
    try {
      const receipt = JSON.parse(p.anchorJson) as AnchorReceipt;
      const upgraded = await anchor.upgrade(receipt);
      // Only persist when Bitcoin has actually confirmed it — a still-pending
      // receipt is left as-is and asked again next run.
      if (upgraded && (upgraded as { anchoredAt?: string }).anchoredAt) {
        await p.src.setAnchor(p.tenantId, p.kind, p.id, JSON.stringify(upgraded));
        await p.src.clearAttempts(p.kind, p.id);
        confirmed++;
      } else {
        await p.src.noteAttempt(p.kind, p.id);
      }
    } catch {
      failed++; // transient calendar/network issue — retried next run
      await p.src.noteAttempt(p.kind, p.id);
    }
  }

  // ── 2. Stamp a batch of unstamped records ───────────────────────────────
  let stamped = 0, stampFailed = 0, stampLimited = 0;
  let stampError: string | undefined;
  const stampLists: Tagged<{ kind: string; id: string; tenantId: string }>[][] = [];
  for (const src of live) {
    try {
      stampLists.push((await src.listUnanchored(MAX_STAMPS_PER_RUN, CRON_STAMPS_PER_TENANT)).map((r) => ({ ...r, src })));
    } catch {
      if (src.required) stampError = 'list_failed';
    }
  }
  const limiter = newCronStampLimiter(); // this run's per-tenant budget, shared by every source
  for (const r of takeTurns(stampLists, MAX_STAMPS_PER_RUN)) {
    if (Date.now() - started > STAMP_BUDGET_MS) break;
    const res = await r.src.stamp(r.tenantId, r.kind, r.id, limiter);
    if (res.anchored) {
      stamped++;
      await r.src.clearAttempts(r.kind, r.id);
    } else if (res.anchorError === 'rate_limited') {
      // Over this run's budget for the tenant (the listing already caps each tenant, so this is
      // a backstop). Nothing was sent, so nothing is noted; the record waits for a later run.
      stampLimited++;
    } else {
      // The calendars failed or timed out: noted, so the record rotates behind the ones not yet
      // tried instead of taking the first slot every run.
      stampFailed++;
      await r.src.noteAttempt(r.kind, r.id);
    }
  }

  // ── 3. Fingerprint backfill ─────────────────────────────────────────────
  // A run that is still going when the wait ends keeps going in the background.
  const wait = Math.max(0, Math.min(BACKFILL_WAIT_MS, RUN_BUDGET_MS - (Date.now() - started)));
  const fingerprints = await backfillWithin(wait);

  // ── 4. Claims recorded without the duplicate check ──────────────────────
  const rechecks = await runClaimRechecks(new Date(), RECHECK_BUDGET_MS);

  return json({
    ok: true, checked, confirmed, failed, pending: pending.length,
    stamped, stampFailed, stampLimited, ...(stampError ? { stampError } : {}),
    ...fingerprints,
    ...rechecks,
    elapsed_ms: Date.now() - started,
  });
};
