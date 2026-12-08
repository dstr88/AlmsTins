/**
 * GET /api/cron/signature-checkpoint
 *
 * Hourly. Gives every new signature a Bitcoin timestamp of its own.
 *
 * A record's own timestamp covers its content, and anyone can stamp any content. So a person who
 * planned ahead could stamp a false record early and sign it later, with a stolen key or after
 * the signature algorithm was broken. A timestamp over the signature closes that: it shows the
 * signature existed by a Bitcoin block time. The rules are in
 * src/lib/anchoring/signatureCheckpoint.ts; what a reader does with it is in
 * docs/verify-without-almstins.md.
 *
 * 1. Confirm. Asks the calendars about checkpoints Bitcoin has not confirmed yet and stores the
 *    confirmed receipt (about one to two hours after a checkpoint is made).
 * 2. Seal. Reads each product's signatures that no checkpoint covers yet, builds one tree over
 *    all of them and stamps its root: one request to the calendars however many signatures there
 *    are. The first run takes in the signatures already stored. A run with nothing new stamps
 *    nothing.
 *
 * Fail-soft: a product whose tables cannot be read is left for the next run, and a stamp that
 * fails writes nothing, so the same signatures are sealed by a later run. Only a tree root
 * leaves Almstins: no key, no identity, no record. The answer is counts and true/false only.
 * Protected by CRON_SECRET; never touches sessions. Started by the Render clock
 * (src/lib/cron/clockSchedule.ts); .github/workflows/signature-checkpoint.yml runs it by hand.
 */
import type { APIRoute } from 'astro';
import { RECEIVABLES_SIGNATURES } from '@/lib/receivablesRegistry';
import { CAIRN_SIGNATURES } from '@/lib/cairnRegistry';
import { RECORD_PROOF_SIGNATURES } from '@/lib/recordProof/store';
import type { SignatureSource } from '@/lib/anchoring/signatureSource';
import {
  listPendingCheckpoints,
  listUncheckpointed,
  sealCheckpoint,
  setCheckpointAnchor,
  type PendingSignature,
} from '@/lib/anchoring/server/signatureCheckpoints';
import { OpenTimestampsAnchor } from '@/lib/rwaProof/anchorOpenTimestamps';
import type { AnchorReceipt } from '@/lib/rwaProof/types';
import { cronSecretMatches } from '@/lib/agentVault/cronAuth';
import { json } from '@/lib/http';

export const prerender = false;

/** Every product that signs stored records. Each keeps its own list of tables. */
const SOURCES: readonly SignatureSource[] = [RECEIVABLES_SIGNATURES, CAIRN_SIGNATURES, RECORD_PROOF_SIGNATURES];

/** Signatures one checkpoint takes in (each is one row written in the same transaction). More
 *  than this wait for the next run's checkpoint. */
const MAX_SIGNATURES_PER_RUN = 2000;
/** Unconfirmed checkpoints asked about per run. */
const MAX_UPGRADES_PER_RUN = 24;
/** How long the one stamp may take. */
const STAMP_TIMEOUT_MS = 30_000;

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('stamp_timeout')), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export const GET: APIRoute = async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  const provided = request.headers.get('x-cron-secret') ?? new URL(request.url).searchParams.get('secret');
  if (!cronSecretMatches(secret, provided)) return json({ ok: false, error: 'unauthorized' }, 401);

  const started = Date.now();
  const anchor = new OpenTimestampsAnchor();

  // ── 1. Confirm earlier checkpoints ──────────────────────────────────────
  let checked = 0, confirmed = 0, failed = 0;
  try {
    for (const c of await listPendingCheckpoints(MAX_UPGRADES_PER_RUN)) {
      checked++;
      try {
        const upgraded = await anchor.upgrade(JSON.parse(c.anchorJson) as AnchorReceipt);
        // Stored only once Bitcoin has confirmed it; a pending one is asked about again next run.
        if (upgraded?.anchoredAt) {
          await setCheckpointAnchor(c.id, JSON.stringify(upgraded));
          confirmed++;
        }
      } catch {
        failed++; // a calendar or network fault: asked again next run
      }
    }
  } catch {
    return json({ ok: false, error: 'list_failed' }, 500);
  }

  // ── 2. Seal the signatures no checkpoint covers yet ─────────────────────
  const signatures: PendingSignature[] = [];
  let unreadable = 0, sourcesSkipped = 0;
  for (const source of SOURCES) {
    const room = MAX_SIGNATURES_PER_RUN - signatures.length;
    if (room <= 0) break;
    try {
      const found = await listUncheckpointed(source, room);
      signatures.push(...found.signatures);
      unreadable += found.unreadable;
    } catch {
      sourcesSkipped++; // read again next run
    }
  }

  let sealed = 0, stampFailed = 0;
  if (signatures.length > 0) {
    try {
      const res = await sealCheckpoint(signatures, (root) => withTimeout(anchor.stamp(root), STAMP_TIMEOUT_MS));
      if (res.sealed) sealed = 1;
      else if (res.reason === 'stamp_failed') stampFailed = 1;
    } catch {
      return json({ ok: false, error: 'seal_failed', signatures: signatures.length }, 500);
    }
  }

  return json({
    ok: true,
    checked, confirmed, failed,
    signatures: sealed ? signatures.length : 0,
    waiting: sealed ? 0 : signatures.length,
    sealed, stampFailed, unreadable, sourcesSkipped,
    more: signatures.length >= MAX_SIGNATURES_PER_RUN,
    elapsed_ms: Date.now() - started,
  });
};
