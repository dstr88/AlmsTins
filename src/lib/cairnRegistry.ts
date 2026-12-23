/**
 * Milestone desk — milestone / disbursement evidence layer.
 *
 * Sibling of receivablesRegistry.ts, same primitives, different nouns: a PROJECT (a financed
 * piece of infrastructure) holds an ordered list of MILESTONES, each tied to a tranche of
 * money. Later phases let an independent inspector attest a milestone (signed + anchored) so a
 * lender can release the next tranche against proof, not a promise.
 *
 * Phase 0 = the spine: create a project, add milestones, sign each manifest, read them back.
 * Phase 1 = the point: a single-use link asks an independent inspector to attest a milestone.
 * The answer is signed, stamped to Bitcoin at write time, and flips the milestone's status —
 * so the lender releases the next tranche against proof, not a promise.
 * No documents or disbursements yet (Phases 2–3).
 *
 * Bright lines (inherited from Almstins): no money movement ever; no attribution; tenant
 * isolation (every query scoped by tenant_id); project id = capability. Design notes live in a gitignored doc.
 *
 * Lazy ensureCairnTables() + app-enforced tenant isolation, mirroring receivablesRegistry.ts.
 */
import { db } from '@/lib/db';
import { gateNewContract, onContractTurn } from '@/lib/receivables/server/entitlements';
import { createHash, randomBytes, randomUUID } from 'crypto';
import {
  canonicalManifestBytes,
  signManifestWithKey,
  getSigningKeyId,
} from '@/lib/recordProof/signing';
import {
  CLOSE_KINDS, isCloseKind, milestoneAgingOf, type CloseKind, type MilestoneAgingState,
} from '@/lib/cairn/aging';
import { receiptAnchoredAt } from '@/lib/anchoring/anchorTable';
import {
  listPending, listUnanchored, readRecordForAnchor, writeRecordAnchor, noteAttempt, clearAttempts,
  type AnchorSource, type PendingAnchor, type UnanchoredRecord,
} from '@/lib/anchoring/server/anchorQueue';
import { stampRecord, type StampAccessor, type StampResult } from '@/lib/anchoring/server/stampRecord';
import { createFixedWindowLimiter, type FixedWindowLimiter } from '@/lib/rateLimit';
import { CAIRN_ANCHOR_KINDS, CAIRN_ANCHOR_SPEC, type CairnAnchorKind } from '@/lib/cairn/anchorSpec';
import type { SignatureSource } from '@/lib/anchoring/signatureSource';
import { CAIRN_SIGNATURE_SOURCE, CAIRN_SIGNATURE_TABLES } from '@/lib/cairn/signatureSpec';

/** Timestamp matching the columns' to_char(now() … 'YYYY-MM-DD HH24:MI:SS') default. */
const nowUtc = (): string => new Date().toISOString().replace('T', ' ').slice(0, 19);

function sha256hex(bytes: Uint8Array | Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function clampStr(s: unknown, max: number): string {
  return String(s ?? '').trim().slice(0, max);
}
const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export type MilestoneStatus = 'pending' | 'claimed' | 'attested' | 'disputed';

export interface Signature {
  keyId: string;
  alg: string;
  signatureHex: string;
  publicKeyHex: string;
}

export interface ProjectInput {
  name: string;
  counterparty: string;
  totalValue: number;
  currency: string;
  description?: string | null;
  isTest?: boolean;
}

export interface MilestoneInput {
  title: string;
  description?: string | null;
  trancheAmount: number;
  targetDate?: string | null;
}

export interface CreateProjectResult {
  ok: boolean;
  id?: string;
  digest?: string;
  signed?: boolean;
  keyId?: string;
  error?: string;
  message?: string;
}

export interface AddMilestoneResult {
  ok: boolean;
  id?: string;
  digest?: string;
  signed?: boolean;
  error?: string;
  message?: string;
}

export interface MilestoneSummary {
  id: string;
  seq: number;
  title: string;
  description: string | null;
  trancheAmount: number;
  targetDate: string | null;
  status: MilestoneStatus;
  createdAt: string;
  /** When the funder recorded the tranche paid (tier T5); null until then. */
  paidAt: string | null;
  paidAmount: number | null;
  /** The derived state (src/lib/cairn/aging.ts), at the moment of the read. */
  aging: MilestoneAgingState;
  /** The last signature on this milestone (an attestation or the payment record), or null. */
  lastSignedAt: string | null;
}

/** The signed close of a project (tier T5, D13 and D14). One per project, ever. */
export interface ClosureSummary {
  id: string;
  kind: CloseKind;
  signerRole: 'funder' | 'contractor' | 'inspector';
  by: string;
  statement: string;
  closedAt: string;
  digest: string;
  signed: boolean;
  anchored: boolean;
  /** The Bitcoin block time once the anchor cron has recorded the confirmation, else null. */
  anchoredAt: string | null;
}

export interface ProjectSummary {
  id: string;
  name: string;
  counterparty: string;
  totalValue: number;
  currency: string;
  isTest: boolean;
  sealedAt: string | null;
  /** Set by a signed close (tier T5). A closed project stays fully readable; closed is not expired. */
  closedAt: string | null;
  closeKind: CloseKind | null;
  createdAt: string;
  updatedAt: string;
  milestoneCount: number;
}

// ── Schema ────────────────────────────────────────────────────────────────
// Parallel tables to receivables (not shared), so the semantics and tenant isolation stay
// clean. The crypto/anchor/document machinery is what gets reused, not the rows.

const ENSURE_PROJECTS_SQL = `
  CREATE TABLE IF NOT EXISTS cairn_projects (
    id             TEXT NOT NULL PRIMARY KEY,
    tenant_id      TEXT NOT NULL,
    name           TEXT NOT NULL,
    counterparty   TEXT NOT NULL,
    total_value    DOUBLE PRECISION NOT NULL,
    currency       TEXT NOT NULL,
    description    TEXT,
    is_test        BOOLEAN NOT NULL DEFAULT FALSE,
    manifest_json  TEXT NOT NULL,
    signature_json TEXT,
    digest         TEXT NOT NULL,
    anchor_json    TEXT,
    updated_at     TEXT,
    created_at     TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
  )
`;
const ENSURE_PROJECTS_TENANT_IDX =
  `CREATE INDEX IF NOT EXISTS cairn_projects_tenant ON cairn_projects (tenant_id)`;

const ENSURE_MILESTONES_SQL = `
  CREATE TABLE IF NOT EXISTS cairn_milestones (
    id             TEXT NOT NULL PRIMARY KEY,
    project_id     TEXT NOT NULL,
    tenant_id      TEXT NOT NULL,
    seq            INTEGER NOT NULL,
    title          TEXT NOT NULL,
    description    TEXT,
    tranche_amount DOUBLE PRECISION NOT NULL,
    target_date    TEXT,
    status         TEXT NOT NULL DEFAULT 'pending',
    manifest_json  TEXT NOT NULL,
    signature_json TEXT,
    digest         TEXT NOT NULL,
    anchor_json    TEXT,
    created_at     TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
  )
`;
const ENSURE_MILESTONES_PROJECT_IDX =
  `CREATE INDEX IF NOT EXISTS cairn_milestones_project ON cairn_milestones (project_id)`;

// Single-use inspector links, mirroring receivable_invites. `attested_by` not `by`
// (reserved word). An invite binds one question — "is THIS milestone reached?" — to one
// unguessable token; forwarding the link does not multiply the answer.
const ENSURE_CAIRN_INVITES_SQL = `
  CREATE TABLE IF NOT EXISTS cairn_invites (
    token          TEXT NOT NULL PRIMARY KEY,
    from_tenant    TEXT NOT NULL,
    project_id     TEXT NOT NULL,
    milestone_id   TEXT NOT NULL,
    role           TEXT NOT NULL DEFAULT 'inspector',
    label          TEXT,
    email          TEXT,
    expires_at     TEXT NOT NULL,
    accepted_at    TEXT,
    accepted_by    TEXT,
    revoked_at     TEXT,
    created_at     TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
  )
`;
const ENSURE_CAIRN_INVITES_FROM_IDX =
  `CREATE INDEX IF NOT EXISTS cairn_invites_from ON cairn_invites (from_tenant)`;

const ENSURE_CAIRN_ATTESTATIONS_SQL = `
  CREATE TABLE IF NOT EXISTS cairn_attestations (
    id             TEXT NOT NULL PRIMARY KEY,
    milestone_id   TEXT NOT NULL,
    project_id     TEXT NOT NULL,
    tenant_id      TEXT NOT NULL,
    role           TEXT NOT NULL,
    attested_by    TEXT NOT NULL,
    attester_title TEXT,
    statement      TEXT NOT NULL,
    attested_at    TEXT NOT NULL,
    manifest_json  TEXT NOT NULL,
    signature_json TEXT,
    digest         TEXT NOT NULL,
    anchor_json    TEXT,
    created_at     TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
  )
`;
const ENSURE_CAIRN_ATTESTATIONS_IDX =
  `CREATE INDEX IF NOT EXISTS cairn_attestations_project ON cairn_attestations (project_id)`;

const ENSURE_CAIRN_ANCHOR_ATTEMPTS_SQL = `
  CREATE TABLE IF NOT EXISTS cairn_anchor_attempts (
    kind            TEXT NOT NULL,
    record_id       TEXT NOT NULL,
    last_attempt_at TEXT NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (kind, record_id)
  )
`;

let ensured = false;
export async function ensureCairnTables(): Promise<void> {
  if (ensured) return;
  await db.execute({ sql: ENSURE_PROJECTS_SQL, args: [] });
  await db.execute({ sql: ENSURE_PROJECTS_TENANT_IDX, args: [] });
  await db.execute({ sql: ENSURE_MILESTONES_SQL, args: [] });
  await db.execute({ sql: ENSURE_MILESTONES_PROJECT_IDX, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_INVITES_SQL, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_INVITES_FROM_IDX, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_ATTESTATIONS_SQL, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_ATTESTATIONS_IDX, args: [] });
  // The inspector's condition report — what they found, word for word, in the signed
  // manifest. Added after the table shipped; idempotent for both fresh and existing DBs.
  await db.execute({ sql: `ALTER TABLE cairn_attestations ADD COLUMN IF NOT EXISTS findings TEXT`, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_DOCS_SQL, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_DOCS_IDX, args: [] });
  // What each file IS: the lender's blank form, the completed report, a site photo of the
  // work itself, or the inspector's drawn signature. Different bankers accept different
  // ceremonies; the desk labels each accordingly.
  await db.execute({ sql: `ALTER TABLE cairn_documents ADD COLUMN IF NOT EXISTS kind TEXT`, args: [] });
  // Where the inspector's device says a site photo was taken. A reported claim, never a
  // verified one (browser geolocation is spoofable) — the signature on the attestation is
  // what makes someone answerable for it. NULL when the inspector declined or had no fix.
  await db.execute({ sql: `ALTER TABLE cairn_documents ADD COLUMN IF NOT EXISTS location_json TEXT`, args: [] });
  // Draft -> sealed lifecycle: a schedule is built freely, then signed in one deliberate
  // act. NULL = still a draft; the timestamp is when the owner put their name to it all.
  await db.execute({ sql: `ALTER TABLE cairn_projects ADD COLUMN IF NOT EXISTS signed_at TEXT`, args: [] });
  // Tier T5: the close. A project ends only by a signed statement (completed, terminated or
  // abandoned); nothing on the work paper ever expires. closed_at and close_kind mirror the latest
  // cairn_closures row for cheap reads; the row is the record.
  await db.execute({ sql: `ALTER TABLE cairn_projects ADD COLUMN IF NOT EXISTS closed_at TEXT`, args: [] });
  await db.execute({ sql: `ALTER TABLE cairn_projects ADD COLUMN IF NOT EXISTS close_kind TEXT`, args: [] });
  // Tier T5: the funder's own signature on a milestone, that its tranche was paid. Orthogonal to
  // status (the inspector's verdict); a milestone may carry both.
  await db.execute({ sql: `ALTER TABLE cairn_milestones ADD COLUMN IF NOT EXISTS paid_at TEXT`, args: [] });
  await db.execute({ sql: `ALTER TABLE cairn_milestones ADD COLUMN IF NOT EXISTS paid_amount DOUBLE PRECISION`, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_CLOSURES_SQL, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_CLOSURES_IDX, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_SHARE_SQL, args: [] });
  await db.execute({ sql: ENSURE_CAIRN_SHARE_IDX, args: [] });
  // A link can be limited to one milestone (an inspector's): NULL means the whole project.
  await db.execute({ sql: `ALTER TABLE cairn_share_links ADD COLUMN IF NOT EXISTS milestone_id TEXT`, args: [] });
  // A link can name its files (a JSON array of document ids): it then opens those files and no
  // others, and a file added later is not on it. NULL means every live file in the link's scope.
  await db.execute({ sql: `ALTER TABLE cairn_share_links ADD COLUMN IF NOT EXISTS document_ids TEXT`, args: [] });
  // The anchor cron's bookkeeping for this desk's timestamps (src/lib/anchoring/server/anchorQueue.ts).
  await db.execute({ sql: ENSURE_CAIRN_ANCHOR_ATTEMPTS_SQL, args: [] });
  ensured = true;
}

// ── Bitcoin timestamps, through the shared time stamper ────────────────────────
//
// The sealed schedule, every milestone answer and the closure are stamped when they are written,
// through the same stamper the receivables records use (src/lib/anchoring/server/stampRecord.ts).
// The anchor cron then confirms each receipt, and stamps any record whose first attempt failed.

/** This desk's records as the shared timestamp component sees them. */
const CAIRN_ANCHORS: AnchorSource<CairnAnchorKind> = {
  kinds: CAIRN_ANCHOR_SPEC,
  order: CAIRN_ANCHOR_KINDS,
  attemptsTable: 'cairn_anchor_attempts',
  ensure: () => ensureCairnTables(),
  ready: () => true, // ensureCairnTables adds every column these kinds use
};

/** This desk's signatures as the hourly signature checkpoint sees them. */
export const CAIRN_SIGNATURES: SignatureSource = {
  source: CAIRN_SIGNATURE_SOURCE,
  tables: CAIRN_SIGNATURE_TABLES,
  ensure: () => ensureCairnTables(),
};

const CAIRN_STAMP_ACCESS: StampAccessor<CairnAnchorKind> = {
  read: (tenantId, kind, id) => readRecordForAnchor(CAIRN_ANCHORS, tenantId, kind, id),
  write: (tenantId, kind, id, anchorJson) => writeRecordAnchor(CAIRN_ANCHORS, tenantId, kind, id, anchorJson),
};

/** Stamps written on this desk: 30 an hour per tenant. One over the budget is left for the cron. */
const cairnStampLimiter = createFixedWindowLimiter({ windowMs: 60 * 60 * 1000, max: 30 });

/** Stamp one of this desk's records now, under its tenant. Never throws; true when stamped. */
async function stampCairnRecord(tenantId: string, kind: CairnAnchorKind, id: string): Promise<boolean> {
  const res = await stampRecord(CAIRN_STAMP_ACCESS, tenantId, kind, id, cairnStampLimiter);
  return res.anchored;
}

/** For the anchor cron: this desk's still-pending receipts. */
export function listCairnPendingAnchors(limit = 100): Promise<PendingAnchor<CairnAnchorKind>[]> {
  return listPending(CAIRN_ANCHORS, limit);
}
/** For the anchor cron: this desk's records with no stamp yet (a draft schedule never). */
export function listCairnUnanchored(limit = 20, perTenant = 10): Promise<UnanchoredRecord<CairnAnchorKind>[]> {
  return listUnanchored(CAIRN_ANCHORS, limit, perTenant);
}
/** For the anchor cron: stamp a record under the cron's per-run budget. */
export function stampCairnForCron(
  tenantId: string, kind: CairnAnchorKind, id: string, limiter: FixedWindowLimiter,
): Promise<StampResult> {
  return stampRecord(CAIRN_STAMP_ACCESS, tenantId, kind, id, limiter);
}
/** For the anchor cron: store a receipt (a confirmed one) on a record. */
export function setCairnRecordAnchor(tenantId: string, kind: CairnAnchorKind, id: string, anchorJson: string): Promise<void> {
  return writeRecordAnchor(CAIRN_ANCHORS, tenantId, kind, id, anchorJson);
}
export function recordCairnAnchorAttempt(kind: CairnAnchorKind, id: string): Promise<void> {
  return noteAttempt(CAIRN_ANCHORS, kind, id);
}
export function clearCairnAnchorAttempts(kind: CairnAnchorKind, id: string): Promise<void> {
  return clearAttempts(CAIRN_ANCHORS, kind, id);
}

// The signed close of a project (tier T5, D13 and D14). `completed` needs two signatures already on
// the record (the inspector's attestation on the final milestone and the funder's record of its
// tranche paid) and is signed by the funder; `terminated` and `abandoned` take one signer, recorded
// as that party's statement. Every close names who signed and in what role. Append-only.
const ENSURE_CAIRN_CLOSURES_SQL = `
  CREATE TABLE IF NOT EXISTS cairn_closures (
    id             TEXT NOT NULL PRIMARY KEY,
    project_id     TEXT NOT NULL,
    tenant_id      TEXT NOT NULL,
    kind           TEXT NOT NULL,
    signer_role    TEXT NOT NULL,
    signed_by      TEXT NOT NULL,
    statement      TEXT NOT NULL,
    manifest_json  TEXT NOT NULL,
    signature_json TEXT,
    digest         TEXT NOT NULL,
    anchor_json    TEXT,
    created_at     TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
  )
`;
const ENSURE_CAIRN_CLOSURES_IDX =
  `CREATE INDEX IF NOT EXISTS cairn_closures_project ON cairn_closures (project_id)`;

// Paperwork on a milestone, in both directions: the lender attaches the report form the
// inspector must use; the inspector uploads the completed form (photo or PDF) from the
// site. Bytes live base64 in Postgres (no object store; Render's disk is ephemeral).
// Every file's sha256 is bound into the attestation manifest at answer time, so a swapped
// form is provable rather than deniable. Purge policy arrives with the Phase 2/3 cron;
// purged_at exists from day one so tombstoning needs no migration.
const ENSURE_CAIRN_DOCS_SQL = `
  CREATE TABLE IF NOT EXISTS cairn_documents (
    id             TEXT NOT NULL PRIMARY KEY,
    milestone_id   TEXT NOT NULL,
    project_id     TEXT NOT NULL,
    tenant_id      TEXT NOT NULL,
    uploaded_by    TEXT NOT NULL DEFAULT 'owner',
    filename       TEXT NOT NULL,
    mime_type      TEXT NOT NULL,
    file_size      INTEGER NOT NULL DEFAULT 0,
    sha256         TEXT NOT NULL,
    data           TEXT,
    uploaded_at    TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')),
    purged_at      TEXT
  )
`;
const ENSURE_CAIRN_DOCS_IDX =
  `CREATE INDEX IF NOT EXISTS cairn_documents_ms ON cairn_documents (milestone_id)`;

// ── Download links: the paperwork, for parties who hold no account ──────────
// The owner mints one labeled link per party. The token is 32 random bytes, shown once, and only
// its SHA-256 is stored, so a leaked table does not leak working links. A link opens the project's
// paperwork read-only, expires (180 days by default, 365 at most), and can be revoked.
const CAIRN_SHARE_DEFAULT_DAYS = 180;
const CAIRN_SHARE_MAX_DAYS = 365;
/** The most files one link may name. */
export const CAIRN_SHARE_MAX_FILES = 50;

const ENSURE_CAIRN_SHARE_SQL = `
  CREATE TABLE IF NOT EXISTS cairn_share_links (
    id            TEXT NOT NULL PRIMARY KEY,
    token_hash    TEXT NOT NULL UNIQUE,
    from_tenant   TEXT NOT NULL,
    project_id    TEXT NOT NULL,
    label         TEXT,
    expires_at    TEXT NOT NULL,
    revoked_at    TEXT,
    last_used_at  TEXT,
    created_at    TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))
  )
`;
const ENSURE_CAIRN_SHARE_IDX =
  `CREATE INDEX IF NOT EXISTS cairn_share_links_project ON cairn_share_links (project_id)`;

// ── Signing ─────────────────────────────────────────────────────────────────
/** Sign a manifest with the Almstins key. The stored key ID and public key are the seed's, the key
 *  that made the signature, never the published-key override (the receivables registry's rule), so a
 *  record signed during a key rotation still verifies. Null when no key is configured: the record is
 *  stored unsigned rather than crashing. */
function sign(manifest: object): { signature: Signature | null; digest: string } {
  const bytes = canonicalManifestBytes(manifest);
  const digest = sha256hex(bytes);
  const sig = signManifestWithKey(bytes);
  if (!sig) return { signature: null, digest };
  return {
    signature: { keyId: sig.keyId, alg: sig.alg, signatureHex: sig.signatureHex, publicKeyHex: sig.publicKeyHex },
    digest,
  };
}

/** Bump a project's last-activity clock. Any change to it or a milestone calls this.
 *  Keyed by id only; non-fatal (sort falls back to created_at). */
async function touchProject(projectId: string): Promise<void> {
  try {
    await db.execute({
      sql: `UPDATE cairn_projects SET updated_at = ? WHERE id = ?`,
      args: [nowUtc(), String(projectId)],
    });
  } catch { /* non-fatal */ }
}

// ── Create ────────────────────────────────────────────────────────────────

export async function createProject(
  tenantId: string,
  input: ProjectInput,
): Promise<CreateProjectResult> {
  await ensureCairnTables();
  const name = clampStr(input.name, 200);
  const counterparty = clampStr(input.counterparty, 200);
  const currency = clampStr(input.currency || 'NGN', 8).toUpperCase() || 'NGN';
  const totalValue = Number(input.totalValue);
  const description = input.description != null ? clampStr(input.description, 2000) || null : null;

  if (!name || !counterparty) {
    return { ok: false, error: 'invalid', message: 'Project name and counterparty are required.' };
  }
  if (!Number.isFinite(totalValue) || totalValue <= 0) {
    return { ok: false, error: 'invalid', message: 'Total value must be a positive number.' };
  }

  const isTest = input.isTest === true;
  const project: Record<string, unknown> = { name, counterparty, totalValue, currency };
  if (description) project.description = description;
  // In the manifest so the flag is covered by the eventual signature — a test record
  // cannot be laundered into a real one at sealing time.
  if (isTest) project.isTest = true;
  // A DRAFT: recorded, unsigned, freely editable. The id is random (still an unguessable
  // capability); signing happens once, deliberately, when the whole schedule is true —
  // sealProject() below. The draft manifest is a placeholder the seal overwrites.
  const manifest = { v: 1, kind: 'cairn_project_draft', project };
  const digest = sha256hex(canonicalManifestBytes(manifest));
  const id = randomUUID();

  await db.execute({
    sql: `INSERT INTO cairn_projects
            (id, tenant_id, name, counterparty, total_value, currency, description, is_test, manifest_json, signature_json, digest)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id, tenantId, name, counterparty, totalValue, currency, description, isTest,
      JSON.stringify(manifest), null, digest,
    ],
  });
  await touchProject(id);
  return { ok: true, id, digest, signed: false, keyId: getSigningKeyId() ?? undefined };
}

export async function addMilestone(
  tenantId: string,
  projectId: string,
  input: MilestoneInput,
): Promise<AddMilestoneResult> {
  await ensureCairnTables();
  const pid = clampStr(projectId, 80);
  const title = clampStr(input.title, 200);
  const description = input.description != null ? clampStr(input.description, 2000) || null : null;
  const trancheAmount = Number(input.trancheAmount);
  const targetDate = isYmd(input.targetDate) ? input.targetDate : null;

  if (!pid) return { ok: false, error: 'invalid', message: 'A project is required.' };
  if (!title) return { ok: false, error: 'invalid', message: 'A milestone title is required.' };
  if (!Number.isFinite(trancheAmount) || trancheAmount < 0) {
    return { ok: false, error: 'invalid', message: 'Tranche amount must be zero or more.' };
  }

  // Owner-scoped, drafts only: a sealed schedule does not grow quietly. (Whether sealed
  // projects can take signed addenda is an open question for the pilot financier.)
  const proj = await db.execute({
    sql: `SELECT id, signed_at FROM cairn_projects WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [pid, tenantId],
  });
  if (!proj.rows.length) return { ok: false, error: 'not_found', message: 'Project not found.' };
  if ((proj.rows[0] as any).signed_at != null) {
    return { ok: false, error: 'locked', message: 'This schedule is signed and sealed. It does not grow quietly.' };
  }

  // The schedule cannot promise more than the project. Enforced here, at edit, and at
  // sealing — the form does the arithmetic so the last tile is never a math problem.
  const totRow = await db.execute({
    sql: `SELECT p.total_value, COALESCE(SUM(m.tranche_amount), 0) AS allocated
            FROM cairn_projects p LEFT JOIN cairn_milestones m ON m.project_id = p.id
           WHERE p.id = ? GROUP BY p.total_value`,
    args: [pid],
  });
  const totalValueP = Number((totRow.rows[0] as any)?.total_value ?? 0);
  const allocated = Number((totRow.rows[0] as any)?.allocated ?? 0);
  if (totalValueP > 0 && allocated + trancheAmount > totalValueP + 0.005) {
    const left = Math.max(0, totalValueP - allocated);
    return { ok: false, error: 'over_allocated', message: `Only ${left.toLocaleString('en-US')} is left to place on this project.` };
  }

  // Next sequence number in this project.
  const seqRow = await db.execute({
    sql: `SELECT COALESCE(MAX(seq), 0) AS max_seq FROM cairn_milestones WHERE project_id = ?`,
    args: [pid],
  });
  const seq = Number((seqRow.rows[0] as any)?.max_seq ?? 0) + 1;

  // A draft row: unsigned, editable in place, random-id. The seal signs it.
  const milestone: Record<string, unknown> = { projectId: pid, seq, title, trancheAmount };
  if (description) milestone.description = description;
  if (targetDate) milestone.targetDate = targetDate;
  const manifest = { v: 1, kind: 'cairn_milestone_draft', milestone };
  const digest = sha256hex(canonicalManifestBytes(manifest));
  const id = randomUUID();

  await db.execute({
    sql: `INSERT INTO cairn_milestones
            (id, project_id, tenant_id, seq, title, description, tranche_amount, target_date, status, manifest_json, signature_json, digest)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    args: [
      id, pid, tenantId, seq, title, description, trancheAmount, targetDate,
      JSON.stringify(manifest), null, digest,
    ],
  });
  await touchProject(pid);
  return { ok: true, id, digest, signed: false };
}

// ── The draft -> sealed lifecycle ─────────────────────────────────────────────
//
// The banker builds the schedule freely: add, edit, remove, leave, come back. Nothing is
// signed while he is still writing what he knows to be true. When all of it is, he signs
// once — sealProject — and the whole schedule locks: every milestone gets its signed
// manifest, and the project's own signed manifest embeds every milestone's digest, so the
// schedule is sealed as one object, not a pile of independently signed pieces. Inspectors
// can only be invited onto a sealed schedule: an attestation must bind to a milestone that
// can no longer shift under the inspector's feet.

async function milestoneDraft(
  tenantId: string, milestoneId: string,
): Promise<{ ok: true; projectId: string } | { ok: false; error: string }> {
  const ms = await db.execute({
    sql: `SELECT m.id, m.project_id, p.signed_at
            FROM cairn_milestones m JOIN cairn_projects p ON p.id = m.project_id
           WHERE m.id = ? AND m.tenant_id = ? LIMIT 1`,
    args: [String(milestoneId || '').trim(), tenantId],
  });
  if (!ms.rows.length) return { ok: false, error: 'not_found' };
  const row = ms.rows[0] as any;
  if (row.signed_at != null) return { ok: false, error: 'locked' };
  return { ok: true, projectId: String(row.project_id) };
}

/** Edit a draft milestone in place. Refused once the schedule is sealed. */
export async function updateMilestone(
  tenantId: string,
  milestoneId: string,
  input: MilestoneInput,
): Promise<AddMilestoneResult> {
  await ensureCairnTables();
  const can = await milestoneDraft(tenantId, milestoneId);
  if (!can.ok) return { ok: false, error: can.error, message: can.error === 'locked'
    ? 'This schedule is signed and sealed; its milestones no longer change.'
    : 'Milestone not found.' };

  const title = clampStr(input.title, 200);
  const description = input.description != null ? clampStr(input.description, 2000) || null : null;
  const trancheAmount = Number(input.trancheAmount);
  const targetDate = isYmd(input.targetDate) ? input.targetDate : null;
  if (!title) return { ok: false, error: 'invalid', message: 'A milestone title is required.' };
  if (!Number.isFinite(trancheAmount) || trancheAmount < 0) {
    return { ok: false, error: 'invalid', message: 'Tranche amount must be zero or more.' };
  }

  // Over-allocation check, with this milestone's own money given back first.
  const totRow = await db.execute({
    sql: `SELECT p.total_value,
                 COALESCE((SELECT SUM(m2.tranche_amount) FROM cairn_milestones m2
                            WHERE m2.project_id = p.id AND m2.id <> ?), 0) AS others
            FROM cairn_projects p WHERE p.id = ? LIMIT 1`,
    args: [String(milestoneId).trim(), can.projectId],
  });
  const totalValueU = Number((totRow.rows[0] as any)?.total_value ?? 0);
  const others = Number((totRow.rows[0] as any)?.others ?? 0);
  if (totalValueU > 0 && others + trancheAmount > totalValueU + 0.005) {
    const left = Math.max(0, totalValueU - others);
    return { ok: false, error: 'over_allocated', message: `Only ${left.toLocaleString('en-US')} is left to place on this project.` };
  }

  await db.execute({
    sql: `UPDATE cairn_milestones
             SET title = ?, description = ?, tranche_amount = ?, target_date = ?
           WHERE id = ? AND tenant_id = ?`,
    args: [title, description, trancheAmount, targetDate, String(milestoneId).trim(), tenantId],
  });
  await touchProject(can.projectId);
  return { ok: true, id: String(milestoneId).trim(), signed: false };
}

/** Remove a draft milestone. Later seats shuffle up so the schedule stays 1..N. */
export async function deleteMilestone(
  tenantId: string, milestoneId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureCairnTables();
  const can = await milestoneDraft(tenantId, milestoneId);
  if (!can.ok) return can;
  const id = String(milestoneId).trim();
  const seqRow = await db.execute({ sql: `SELECT seq FROM cairn_milestones WHERE id = ? LIMIT 1`, args: [id] });
  const seq = Number((seqRow.rows[0] as any)?.seq ?? 0);
  await db.execute({ sql: `DELETE FROM cairn_documents WHERE milestone_id = ? AND tenant_id = ?`, args: [id, tenantId] });
  await db.execute({
    sql: `UPDATE cairn_invites SET revoked_at = ?
           WHERE milestone_id = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
    args: [nowUtc(), id],
  });
  await db.execute({ sql: `DELETE FROM cairn_milestones WHERE id = ? AND project_id = ?`, args: [id, can.projectId] });
  await db.execute({
    sql: `UPDATE cairn_milestones SET seq = seq - 1 WHERE project_id = ? AND seq > ?`,
    args: [can.projectId, seq],
  });
  await touchProject(can.projectId);
  return { ok: true };
}

/**
 * The deliberate act: sign the whole schedule at once. Each milestone gets its signed
 * manifest; the project manifest embeds every milestone digest and is signed over the lot;
 * the project digest is stamped to Bitcoin (non-fatal). After this, the schedule is
 * read-only and inspectors can be invited.
 */
export async function sealProject(
  tenantId: string,
  projectId: string,
): Promise<{ ok: true; digest: string; milestones: number; anchored: boolean } | { ok: false; error: string; message?: string }> {
  await ensureCairnTables();
  // On the account's turn (receivables/server/contractLease.ts): the plan check and the write that
  // makes the project a contract happen with no other seal or claim of this account in between, so
  // two seals sent together can't both pass the limit. The Bitcoin stamp comes after the turn.
  const sealed = await onContractTurn(tenantId, () => sealProjectOnTurn(tenantId, projectId));
  if (!sealed.ok) return sealed;

  // Stamp the sealed schedule's digest to Bitcoin while the moment is fresh (non-fatal; the cron
  // stamps it later if this attempt fails).
  const anchored = await stampCairnRecord(sealed.stampTenant, 'cairn_seal', sealed.projectId);

  await touchProject(sealed.projectId);
  return { ok: true, digest: sealed.digest, milestones: sealed.milestones, anchored };
}

async function sealProjectOnTurn(
  tenantId: string,
  projectId: string,
): Promise<{ ok: true; digest: string; milestones: number; projectId: string; stampTenant: string } | { ok: false; error: string; message?: string }> {
  const pr = await db.execute({
    sql: `SELECT id, name, counterparty, total_value, currency, description, is_test, signed_at
            FROM cairn_projects WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [String(projectId || '').trim(), tenantId],
  });
  if (!pr.rows.length) return { ok: false, error: 'not_found', message: 'Project not found.' };
  const p = pr.rows[0] as any;
  if (p.signed_at != null) return { ok: false, error: 'already_sealed', message: 'This schedule is already signed and sealed.' };

  // Sealing is where a project becomes a contract the account holds (receivables tier T1, D9 and
  // D17): one on Free, twelve a block on Standard, counted with the account's active claims. A draft is not
  // one yet, so building the schedule is never gated, and a test project is neither counted nor
  // limited. Asked before the schedule's own checks, so an account at its limit hears that first.
  const isTestProject = p.is_test === true || p.is_test === 1 || String(p.is_test) === 'true';
  if (!isTestProject) {
    const gate = await gateNewContract(tenantId);
    if (!gate.ok) return { ok: false, error: gate.error, message: gate.message };
  }

  const ms = await db.execute({
    sql: `SELECT id, seq, title, description, tranche_amount, target_date
            FROM cairn_milestones WHERE project_id = ? AND tenant_id = ? ORDER BY seq ASC`,
    args: [String(p.id), tenantId],
  });
  if (!ms.rows.length) return { ok: false, error: 'empty', message: 'Add at least one milestone before sealing.' };

  // A schedule cannot promise more money than the project has. Under-allocation is
  // legitimate (retention, contingency, a phase to be scheduled later); over-allocation is
  // an arithmetic error, and the moment of signing is the last honest place to catch it.
  const allocated = (ms.rows as any[]).reduce((s, r) => s + (Number(r.tranche_amount) || 0), 0);
  if (allocated > Number(p.total_value) + 0.005) {
    return {
      ok: false, error: 'over_allocated',
      message: `The milestones promise ${allocated.toLocaleString('en-US')} against a project total of ${Number(p.total_value).toLocaleString('en-US')}. Fix the tranches before sealing.`,
    };
  }

  // Sign each milestone, collecting digests in schedule order.
  const schedule: Array<Record<string, unknown>> = [];
  for (const r of ms.rows as any[]) {
    const milestone: Record<string, unknown> = {
      projectId: String(p.id), seq: Number(r.seq), title: String(r.title),
      trancheAmount: Number(r.tranche_amount),
    };
    if (r.description != null && String(r.description)) milestone.description = String(r.description);
    if (r.target_date != null && String(r.target_date)) milestone.targetDate = String(r.target_date);
    const manifest = { v: 1, kind: 'cairn_milestone', milestone };
    const { signature, digest } = sign(manifest);
    await db.execute({
      sql: `UPDATE cairn_milestones SET manifest_json = ?, signature_json = ?, digest = ? WHERE id = ?`,
      args: [JSON.stringify(manifest), signature ? JSON.stringify(signature) : null, digest, String(r.id)],
    });
    schedule.push({ seq: Number(r.seq), title: String(r.title), trancheAmount: Number(r.tranche_amount), digest });
  }

  // The project manifest seals the whole schedule: every milestone digest inside it.
  const isTest = p.is_test === true || p.is_test === 1 || String(p.is_test) === 'true';
  const project: Record<string, unknown> = {
    name: String(p.name), counterparty: String(p.counterparty),
    totalValue: Number(p.total_value), currency: String(p.currency),
  };
  if (p.description != null && String(p.description)) project.description = String(p.description);
  if (isTest) project.isTest = true;
  const manifest = { v: 1, kind: 'cairn_project', project, schedule };
  const { signature, digest } = sign(manifest);
  await db.execute({
    sql: `UPDATE cairn_projects SET manifest_json = ?, signature_json = ?, digest = ?, signed_at = ? WHERE id = ?`,
    args: [JSON.stringify(manifest), signature ? JSON.stringify(signature) : null, digest, nowUtc(), String(p.id)],
  });
  return { ok: true, digest, milestones: schedule.length, projectId: String(p.id), stampTenant: String(p.tenant_id ?? tenantId) };
}

// ── Read ──────────────────────────────────────────────────────────────────

/**
 * Does this tenant have at least one project on the milestone desk? Tenant-scoped. Used to
 * decide whether the account menu links to the desk: only accounts already using it see it.
 */
export async function hasProjects(tenantId: string): Promise<boolean> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT 1 FROM cairn_projects WHERE tenant_id = ? LIMIT 1`,
    args: [tenantId],
  });
  return r.rows.length > 0;
}

export async function listProjects(tenantId: string): Promise<ProjectSummary[]> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT p.id, p.name, p.counterparty, p.total_value, p.currency, p.is_test, p.signed_at,
                 p.closed_at, p.close_kind,
                 p.created_at, COALESCE(p.updated_at, p.created_at) AS last_activity,
                 (SELECT COUNT(*) FROM cairn_milestones m WHERE m.project_id = p.id) AS milestone_count
          FROM cairn_projects p
          WHERE p.tenant_id = ?
          ORDER BY COALESCE(p.updated_at, p.created_at) DESC
          LIMIT 200`,
    args: [tenantId],
  });
  return (r.rows as any[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    counterparty: String(row.counterparty),
    totalValue: Number(row.total_value),
    currency: String(row.currency),
    isTest: row.is_test === true || row.is_test === 1 || String(row.is_test) === 'true',
    sealedAt: row.signed_at != null ? String(row.signed_at) : null,
    closedAt: row.closed_at != null ? String(row.closed_at) : null,
    closeKind: isCloseKind(row.close_kind) ? row.close_kind : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.last_activity ?? row.created_at),
    milestoneCount: Number(row.milestone_count ?? 0),
  }));
}

export async function listMilestones(tenantId: string, projectId: string, now: Date = new Date()): Promise<MilestoneSummary[]> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT id, seq, title, description, tranche_amount, target_date, status, created_at, paid_at, paid_amount
          FROM cairn_milestones
          WHERE project_id = ? AND tenant_id = ?
          ORDER BY seq ASC`,
    args: [String(projectId), tenantId],
  });
  // The last signature on each milestone (any attestation, the inspector's or the funder's), for
  // the dated "no update recorded since" line. Read once per project, reduced here.
  const signed = await db.execute({
    sql: `SELECT milestone_id, created_at FROM cairn_attestations WHERE project_id = ? AND tenant_id = ?`,
    args: [String(projectId), tenantId],
  });
  const lastSigned = new Map<string, string>();
  for (const row of signed.rows as any[]) {
    const mid = String(row.milestone_id);
    const at = String(row.created_at);
    const prev = lastSigned.get(mid);
    if (!prev || at > prev) lastSigned.set(mid, at);
  }
  return (r.rows as any[]).map((row) => {
    const targetDate = row.target_date != null ? String(row.target_date) : null;
    const status = String(row.status) as MilestoneStatus;
    const paidAt = row.paid_at != null ? String(row.paid_at) : null;
    return {
      id: String(row.id),
      seq: Number(row.seq),
      title: String(row.title),
      description: row.description != null ? String(row.description) : null,
      trancheAmount: Number(row.tranche_amount),
      targetDate,
      status,
      createdAt: String(row.created_at),
      paidAt,
      paidAmount: row.paid_amount != null ? Number(row.paid_amount) : null,
      aging: milestoneAgingOf({ targetDate, status, paidAt }, now),
      lastSignedAt: lastSigned.get(String(row.id)) ?? null,
    };
  });
}

/** The project's signed close, or null while it is open. */
export async function getClosure(tenantId: string, projectId: string): Promise<ClosureSummary | null> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT id, kind, signer_role, signed_by, statement, created_at, digest, signature_json, anchor_json
            FROM cairn_closures WHERE project_id = ? AND tenant_id = ? ORDER BY created_at DESC LIMIT 1`,
    args: [String(projectId), tenantId],
  });
  const row = r.rows[0] as any;
  if (!row || !isCloseKind(row.kind)) return null;
  const role = String(row.signer_role);
  return {
    id: String(row.id),
    kind: row.kind,
    signerRole: role === 'contractor' ? 'contractor' : role === 'inspector' ? 'inspector' : 'funder',
    by: String(row.signed_by),
    statement: String(row.statement),
    closedAt: String(row.created_at),
    digest: String(row.digest),
    signed: row.signature_json != null,
    anchored: row.anchor_json != null,
    anchoredAt: receiptAnchoredAt(row.anchor_json),
  };
}

/** One project the tenant owns, with its milestones and the attestation trail. Tenant-scoped. */
export async function getProjectForOwner(
  tenantId: string,
  projectId: string,
): Promise<{ project: ProjectSummary; milestones: MilestoneSummary[]; attestations: AttestationSummary[]; documents: CairnDocMeta[]; closure: ClosureSummary | null } | null> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT id, name, counterparty, total_value, currency, is_test, signed_at, closed_at, close_kind, created_at,
                 COALESCE(updated_at, created_at) AS last_activity
          FROM cairn_projects WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [String(projectId), tenantId],
  });
  if (!r.rows.length) return null;
  const row = r.rows[0] as any;
  const milestones = await listMilestones(tenantId, String(row.id));
  const attestations = await listAttestations(tenantId, String(row.id));
  const documents = await listProjectDocuments(tenantId, String(row.id));
  const closure = await getClosure(tenantId, String(row.id));
  return {
    project: {
      id: String(row.id),
      name: String(row.name),
      counterparty: String(row.counterparty),
      totalValue: Number(row.total_value),
      currency: String(row.currency),
      isTest: row.is_test === true || row.is_test === 1 || String(row.is_test) === 'true',
      sealedAt: row.signed_at != null ? String(row.signed_at) : null,
      closedAt: row.closed_at != null ? String(row.closed_at) : null,
      closeKind: isCloseKind(row.close_kind) ? row.close_kind : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.last_activity ?? row.created_at),
      milestoneCount: milestones.length,
    },
    milestones,
    attestations,
    documents,
    closure,
  };
}

// ── Phase 1: the inspector attestation ────────────────────────────────────────
//
// The load-bearing proof of the whole product: an independent party puts their name to
// "this stage of the work is reached" through a single-use link, and the answer is signed
// by Almstins' key, bound to the milestone hash, and stamped to Bitcoin at write time. The
// lender still decides and still moves the money; the milestone desk only makes the fact provable.

/** Two weeks, not the receivables week: an inspector has to reach a site, not a filing cabinet. */
const CAIRN_INVITE_TTL_DAYS = 14;

/** 32 bytes of randomness, url-safe — same reasoning as the record IDs: unguessable. */
function cairnToken(): string {
  return randomBytes(32).toString('base64url');
}

export type AttestOutcome = 'reached' | 'not_reached' | 'disputed';

export interface AttestationSummary {
  id: string;
  milestoneId: string;
  role: string;
  by: string;
  title: string | null;
  statement: string;
  findings: string | null;
  attestedAt: string;
  digest: string;
  anchored: boolean;
  /** The Bitcoin block time once the anchor cron has recorded the confirmation, else null. */
  anchoredAt: string | null;
}

export interface AttestRequestRow {
  token: string;
  milestoneId: string;
  milestoneTitle: string;
  seq: number;
  email: string | null;
  label: string | null;
  createdAt: string;
  expiresAt: string;
  state: 'open' | 'answered' | 'expired' | 'revoked';
  answeredBy: string | null;
}

/** Mint a single-use inspector link for one milestone. Only the project's owner may. */
export async function createInspectorInvite(
  tenantId: string,
  input: { projectId: string; milestoneId: string; email?: string | null; label?: string | null },
): Promise<{ ok: true; token: string; expiresAt: string } | { ok: false; error: string }> {
  await ensureCairnTables();
  const projectId = clampStr(input.projectId, 80);
  const milestoneId = clampStr(input.milestoneId, 80);

  const owns = await db.execute({
    sql: `SELECT m.id, p.signed_at, p.closed_at
            FROM cairn_milestones m JOIN cairn_projects p ON p.id = m.project_id
           WHERE m.id = ? AND m.project_id = ? AND m.tenant_id = ? LIMIT 1`,
    args: [milestoneId, projectId, tenantId],
  });
  if (!owns.rows.length) return { ok: false, error: 'not_found' };
  // Drafts take no inspectors: an attestation must bind to a milestone that can no longer
  // shift under the inspector's feet. Seal the schedule first.
  if ((owns.rows[0] as any).signed_at == null) return { ok: false, error: 'draft' };
  // A closed project takes none either (tier T5): the record is complete as signed.
  if ((owns.rows[0] as any).closed_at != null) return { ok: false, error: 'closed' };

  const token = cairnToken();
  const expiresAt = new Date(Date.now() + CAIRN_INVITE_TTL_DAYS * 86400_000)
    .toISOString().replace('T', ' ').slice(0, 19);
  await db.execute({
    sql: `INSERT INTO cairn_invites (token, from_tenant, project_id, milestone_id, role, label, email, expires_at)
          VALUES (?, ?, ?, ?, 'inspector', ?, ?, ?)`,
    args: [
      token, tenantId, projectId, milestoneId,
      input.label ? clampStr(input.label, 160) : null,
      input.email ? clampStr(input.email, 200) : null,
      expiresAt,
    ],
  });
  return { ok: true, token, expiresAt };
}

export async function revokeCairnInvite(tenantId: string, token: string): Promise<boolean> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `UPDATE cairn_invites SET revoked_at = ?
           WHERE token = ? AND from_tenant = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
    args: [nowUtc(), String(token || '').trim(), tenantId],
  });
  return !!r.rowsAffected;
}

/** Anti-cannon rate limit input: invites this tenant minted in the last hour. */
export async function countRecentCairnInvites(tenantId: string): Promise<number> {
  await ensureCairnTables();
  const since = new Date(Date.now() - 3600_000).toISOString().replace('T', ' ').slice(0, 19);
  const r = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM cairn_invites WHERE from_tenant = ? AND created_at > ?`,
    args: [tenantId, since],
  });
  return Number((r.rows[0] as any)?.n ?? 0);
}

/** The roster for one project: every inspector asked, and where each request stands. */
export async function listAttestRequests(tenantId: string, projectId: string): Promise<AttestRequestRow[]> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT i.token, i.milestone_id, i.email, i.label, i.created_at, i.expires_at,
                 i.accepted_at, i.accepted_by, i.revoked_at, m.title, m.seq
            FROM cairn_invites i
            JOIN cairn_milestones m ON m.id = i.milestone_id
           WHERE i.project_id = ? AND i.from_tenant = ?
           ORDER BY i.created_at DESC
           LIMIT 200`,
    args: [String(projectId), tenantId],
  });
  const now = nowUtc();
  return (r.rows as any[]).map((row) => ({
    token: String(row.token),
    milestoneId: String(row.milestone_id),
    milestoneTitle: String(row.title),
    seq: Number(row.seq),
    email: row.email != null ? String(row.email) : null,
    label: row.label != null ? String(row.label) : null,
    createdAt: String(row.created_at),
    expiresAt: String(row.expires_at),
    state: row.revoked_at ? 'revoked'
      : row.accepted_at ? 'answered'
      : String(row.expires_at) < now ? 'expired'
      : 'open',
    answeredBy: row.accepted_by != null ? String(row.accepted_by) : null,
  }));
}

/** What the inspector sees before answering. Token-gated; no account, no identity leaked. */
export async function readAttestRequest(token: string): Promise<
  | { ok: true; projectName: string; counterparty: string; currency: string;
      milestoneId: string; projectId: string; seq: number; milestoneTitle: string;
      milestoneDescription: string | null; trancheAmount: number; targetDate: string | null;
      status: MilestoneStatus; sentTo: string | null; isTest: boolean; documents: CairnDocMeta[] }
  | { ok: false; error: 'not_found' | 'expired' | 'revoked' | 'used' }
> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT i.milestone_id, i.project_id, i.email, i.expires_at, i.accepted_at, i.revoked_at,
                 m.seq, m.title, m.description, m.tranche_amount, m.target_date, m.status,
                 p.name, p.counterparty, p.currency, p.is_test
            FROM cairn_invites i
            JOIN cairn_milestones m ON m.id = i.milestone_id
            JOIN cairn_projects p ON p.id = i.project_id
           WHERE i.token = ? LIMIT 1`,
    args: [String(token || '').trim()],
  });
  if (!r.rows.length) return { ok: false, error: 'not_found' };
  const row = r.rows[0] as any;
  if (row.revoked_at) return { ok: false, error: 'revoked' };
  if (row.accepted_at) return { ok: false, error: 'used' };
  if (String(row.expires_at) < nowUtc()) return { ok: false, error: 'expired' };
  return {
    ok: true,
    projectName: String(row.name),
    counterparty: String(row.counterparty),
    currency: String(row.currency),
    milestoneId: String(row.milestone_id),
    projectId: String(row.project_id),
    seq: Number(row.seq),
    milestoneTitle: String(row.title),
    milestoneDescription: row.description != null ? String(row.description) : null,
    trancheAmount: Number(row.tranche_amount),
    targetDate: row.target_date != null ? String(row.target_date) : null,
    status: String(row.status) as MilestoneStatus,
    sentTo: row.email != null ? String(row.email) : null,
    isTest: row.is_test === true || row.is_test === 1 || String(row.is_test) === 'true',
    documents: (await listMilestoneDocuments(String(row.milestone_id))).filter((d) => !d.purgedAt),
  };
}

/**
 * The inspector answers. Claims the token atomically (a forwarded link cannot answer
 * twice), records a signed attestation under the tenant that asked, stamps its digest to
 * Bitcoin (non-fatal), and flips the milestone's status: reached -> attested,
 * disputed -> disputed, not_reached -> stays pending with the finding on the record.
 */
export async function attestByToken(
  token: string,
  outcome: AttestOutcome,
  answers: { by: string; title?: string | null; note?: string | null; findings?: string | null },
): Promise<{ ok: true; attestationId: string; milestoneId: string } | { ok: false; error: string }> {
  await ensureCairnTables();
  const req = await readAttestRequest(token);
  if (!req.ok) return { ok: false, error: req.error };

  const by = clampStr(answers.by, 100);
  if (!by) return { ok: false, error: 'name_required' };
  const roleTitle = answers.title ? clampStr(answers.title, 60) : null;
  const note = answers.note ? clampStr(answers.note, 600) : null;
  // The condition report: what the inspector found, in their words, at whatever length the
  // site deserves. It travels inside the signed manifest, so the description is as
  // un-backdatable and un-editable as the verdict itself.
  const findings = answers.findings ? clampStr(answers.findings, 4000) : null;
  if (outcome === 'disputed' && !note) return { ok: false, error: 'note_required' };

  const sender = await db.execute({
    sql: `SELECT from_tenant FROM cairn_invites WHERE token = ? LIMIT 1`,
    args: [String(token).trim()],
  });
  const fromTenant = String((sender.rows[0] as any)?.from_tenant ?? '');

  // Claim the token first; two people opening the same link race here and one wins.
  const claimed = await db.execute({
    sql: `UPDATE cairn_invites SET accepted_at = ?, accepted_by = ?
           WHERE token = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
    args: [nowUtc(), by, String(token).trim()],
  });
  if (!claimed.rowsAffected) return { ok: false, error: 'used' };

  const date = nowUtc().slice(0, 10);
  const titled = roleTitle ? ` (${roleTitle})` : '';
  const via = ' via a single-use link';
  const stage = `milestone ${req.seq}, "${req.milestoneTitle}"`;
  const found = findings ? ' Findings on record.' : '';
  const statement =
    outcome === 'reached'
      ? `REACHED. Attests ${stage} is reached${note ? `. Note: ${note}` : ''}.${found} Answered by ${by}${titled}${via}.`
    : outcome === 'not_reached'
      ? `NOT_REACHED. Attests ${stage} is not yet reached${note ? `. Note: ${note}` : ''}.${found} Answered by ${by}${titled}${via}.`
      : `DISPUTED — ${note}. ${stage[0].toUpperCase()}${stage.slice(1)}.${found} Answered by ${by}${titled}${via}.`;

  const manifest: Record<string, unknown> = {
    v: 1, kind: 'cairn_attestation',
    milestoneId: req.milestoneId, projectId: req.projectId,
    role: 'inspector', by, statement, date,
  };
  if (roleTitle) manifest.title = roleTitle;
  if (findings) manifest.findings = findings;
  // Bind the exact paperwork on the milestone at answer time — the lender's form and the
  // inspector's own uploaded, signed copy alike. Swap any file afterward and its digest no
  // longer matches this signed manifest. Omitted entirely when absent so earlier
  // attestations' manifests stay byte-identical.
  const boundDocs = (await listMilestoneDocuments(req.milestoneId)).filter((d) => !d.purgedAt);
  if (boundDocs.length) {
    manifest.docs = boundDocs
      // Device-reported capture location rides with its photo's digest — a claim the
      // signature makes answerable, not a verified fact. Omitted when absent so docs
      // without one serialize exactly as they always have.
      .map((d) => (d.location
        ? { sha256: d.sha256, filename: d.filename, location: d.location }
        : { sha256: d.sha256, filename: d.filename }))
      .sort((a, b) => (a.sha256 < b.sha256 ? -1 : a.sha256 > b.sha256 ? 1 : 0));
  }
  const { signature, digest } = sign(manifest);
  const attestationId = randomUUID();
  await db.execute({
    sql: `INSERT INTO cairn_attestations
            (id, milestone_id, project_id, tenant_id, role, attested_by, attester_title, statement, findings, attested_at, manifest_json, signature_json, digest)
          VALUES (?, ?, ?, ?, 'inspector', ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      attestationId, req.milestoneId, req.projectId, fromTenant, by, roleTitle, statement, findings, date,
      JSON.stringify(manifest), signature ? JSON.stringify(signature) : null, digest,
    ],
  });

  if (outcome !== 'not_reached') {
    await db.execute({
      sql: `UPDATE cairn_milestones SET status = ? WHERE id = ? AND project_id = ?`,
      args: [outcome === 'reached' ? 'attested' : 'disputed', req.milestoneId, req.projectId],
    });
  }
  await touchProject(req.projectId);

  // Stamp the answer to Bitcoin now, while the moment is fresh. Non-fatal: the signed record stands
  // on its own, and the anchor cron stamps it later if this attempt fails.
  await stampCairnRecord(fromTenant, 'cairn_attestation', attestationId);

  return { ok: true, attestationId, milestoneId: req.milestoneId };
}

/** The dated trail for one project the tenant owns. */
export async function listAttestations(tenantId: string, projectId: string): Promise<AttestationSummary[]> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT id, milestone_id, role, attested_by, attester_title, statement, findings, attested_at, digest, anchor_json
            FROM cairn_attestations
           WHERE project_id = ? AND tenant_id = ?
           ORDER BY created_at ASC
           LIMIT 500`,
    args: [String(projectId), tenantId],
  });
  return (r.rows as any[]).map((row) => ({
    id: String(row.id),
    milestoneId: String(row.milestone_id),
    role: String(row.role),
    by: String(row.attested_by),
    title: row.attester_title != null ? String(row.attester_title) : null,
    statement: String(row.statement),
    findings: row.findings != null ? String(row.findings) : null,
    attestedAt: String(row.attested_at),
    digest: String(row.digest),
    anchored: row.anchor_json != null,
    anchoredAt: receiptAnchoredAt(row.anchor_json),
  }));
}

// ── The funder's signatures (tier T5): the tranche paid, and the close ──────────

export type TrancheResult =
  | { ok: true; attestationId: string; milestoneId: string; digest: string; signed: boolean; anchored: boolean; paidAt: string }
  | { ok: false; error: 'not_found' | 'draft' | 'closed' | 'not_attested' | 'already_paid' | 'name_required' | 'invalid'; message: string };

/**
 * The funder records that a milestone's tranche was paid: the third signature a milestone can
 * carry, after the inspector's attestation (required first: the funder releases against proof) and
 * beside any dispute. A signed, dated attestation row in the funder's own role, and paid_at on the
 * milestone. No money moves here; this records that the funder says it did. One per milestone, ever.
 */
export async function acknowledgeTranche(
  tenantId: string,
  milestoneId: string,
  input: { by: string; amount?: number | null; date?: string | null; note?: string | null },
  now: Date = new Date(),
): Promise<TrancheResult> {
  await ensureCairnTables();
  const by = clampStr(input.by, 100);
  if (!by) return { ok: false, error: 'name_required', message: 'Your name, as the funder, is required on the signed record.' };
  const r = await db.execute({
    sql: `SELECT m.id, m.project_id, m.seq, m.title, m.status, m.tranche_amount, m.paid_at, p.signed_at, p.closed_at, p.currency
            FROM cairn_milestones m JOIN cairn_projects p ON p.id = m.project_id
           WHERE m.id = ? AND m.tenant_id = ? LIMIT 1`,
    args: [clampStr(milestoneId, 80), tenantId],
  });
  if (!r.rows.length) return { ok: false, error: 'not_found', message: 'Milestone not found.' };
  const m = r.rows[0] as any;
  if (m.signed_at == null) return { ok: false, error: 'draft', message: 'Seal the schedule before recording a payment.' };
  if (m.closed_at != null) return { ok: false, error: 'closed', message: 'This project is closed; its record is complete as signed.' };
  if (m.paid_at != null) return { ok: false, error: 'already_paid', message: 'This tranche is already recorded as paid.' };
  if (String(m.status) !== 'attested') {
    return { ok: false, error: 'not_attested', message: 'Record the payment once an inspector has attested the milestone reached.' };
  }
  const amount = input.amount == null || input.amount === undefined ? Number(m.tranche_amount) : Number(input.amount);
  if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: 'invalid', message: 'The amount must be zero or more.' };
  const date = isYmd(input.date) ? input.date! : now.toISOString().slice(0, 10);
  const note = input.note ? clampStr(input.note, 600) : null;
  const paidAt = now.toISOString().replace('T', ' ').slice(0, 19);

  const stage = `milestone ${Number(m.seq)}, "${String(m.title)}"`;
  const statement = `PAID. The funder records the tranche for ${stage} as paid on ${date} (${amount} ${String(m.currency)})${note ? `. Note: ${note}` : ''}. Recorded by ${by} from the project account.`;
  const manifest: Record<string, unknown> = {
    v: 1, kind: 'cairn_tranche_paid', milestoneId: String(m.id), projectId: String(m.project_id),
    role: 'funder', by, amount, currency: String(m.currency), date, statement,
  };
  if (note) manifest.note = note;
  const { signature, digest } = sign(manifest);
  const attestationId = randomUUID();
  await db.execute({
    sql: `INSERT INTO cairn_attestations
            (id, milestone_id, project_id, tenant_id, role, attested_by, attester_title, statement, findings, attested_at, manifest_json, signature_json, digest)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      attestationId, String(m.id), String(m.project_id), tenantId, 'funder', by, null, statement, null, date,
      JSON.stringify(manifest), signature ? JSON.stringify(signature) : null, digest,
    ],
  });
  await db.execute({
    sql: `UPDATE cairn_milestones SET paid_at = ?, paid_amount = ? WHERE id = ? AND tenant_id = ?`,
    args: [paidAt, amount, String(m.id), tenantId],
  });
  await touchProject(String(m.project_id));
  const anchored = await stampCairnRecord(tenantId, 'cairn_attestation', attestationId);
  return { ok: true, attestationId, milestoneId: String(m.id), digest, signed: !!signature, anchored, paidAt };
}

export type CloseResult =
  | { ok: true; closureId: string; kind: CloseKind; digest: string; signed: boolean; anchored: boolean; closedAt: string }
  | { ok: false; error: 'not_found' | 'draft' | 'already_closed' | 'invalid_kind' | 'name_required' | 'final_milestone_unattested' | 'final_tranche_unpaid' | 'empty'; message: string };

/**
 * Close a project by signature (D13, D14). Nothing on the work paper expires: a project ends only
 * when a party says so, signed and dated, and a closed project stays fully readable with every gap
 * it ever had. `completed` is the funder's close and needs two signatures already on the record:
 * the inspector's attestation on the final milestone and the funder's record of its tranche paid
 * (the contractor is the one party with a reason to say done when it is not, so its word alone never
 * closes a project as complete). `terminated` and `abandoned` take one signer and are recorded as
 * that party's statement; here the signer is the funder, from the project account. Every close
 * names who signed and in what role. Open inspector links die with the close.
 */
export async function closeProject(
  tenantId: string,
  projectId: string,
  input: { kind: string; by: string; note?: string | null },
  now: Date = new Date(),
): Promise<CloseResult> {
  await ensureCairnTables();
  if (!isCloseKind(input.kind)) return { ok: false, error: 'invalid_kind', message: `A close is one of: ${CLOSE_KINDS.join(', ')}.` };
  const by = clampStr(input.by, 100);
  if (!by) return { ok: false, error: 'name_required', message: 'Your name, as the funder, is required on the signed close.' };
  const pr = await db.execute({
    sql: `SELECT id, name, counterparty, signed_at, closed_at FROM cairn_projects WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [clampStr(projectId, 80), tenantId],
  });
  if (!pr.rows.length) return { ok: false, error: 'not_found', message: 'Project not found.' };
  const p = pr.rows[0] as any;
  if (p.signed_at == null) return { ok: false, error: 'draft', message: 'A draft is not closed; it is edited or removed.' };
  if (p.closed_at != null) return { ok: false, error: 'already_closed', message: 'This project is already closed.' };

  const ms = await db.execute({
    sql: `SELECT id, seq, title, status, paid_at FROM cairn_milestones WHERE project_id = ? AND tenant_id = ? ORDER BY seq ASC`,
    args: [String(p.id), tenantId],
  });
  if (!ms.rows.length) return { ok: false, error: 'empty', message: 'A sealed schedule has milestones; none were found.' };
  const last = ms.rows[ms.rows.length - 1] as any;
  if (input.kind === 'completed') {
    if (String(last.status) !== 'attested') {
      return { ok: false, error: 'final_milestone_unattested', message: `Completed needs the inspector's attestation on the final milestone (${Number(last.seq)}, "${String(last.title)}").` };
    }
    if (last.paid_at == null) {
      return { ok: false, error: 'final_tranche_unpaid', message: `Completed needs the final tranche recorded as paid (milestone ${Number(last.seq)}, "${String(last.title)}").` };
    }
  }
  const note = input.note ? clampStr(input.note, 600) : null;
  const closedAt = now.toISOString().replace('T', ' ').slice(0, 19);
  const date = closedAt.slice(0, 10);
  const statement =
    input.kind === 'completed'
      ? `COMPLETED. The funder closes "${String(p.name)}" as completed: the final milestone is attested reached and its tranche recorded paid${note ? `. Note: ${note}` : ''}. Signed by ${by}, funder, on ${date}.`
    : input.kind === 'terminated'
      ? `TERMINATED${note ? ` — ${note}` : ''}. The funder closes "${String(p.name)}" as terminated. This is the funder's statement; the other party may dispute it. Signed by ${by}, funder, on ${date}.`
      : `ABANDONED${note ? ` — ${note}` : ''}. The funder closes "${String(p.name)}" as abandoned. This is the funder's statement; the other party may dispute it. Signed by ${by}, funder, on ${date}.`;
  const manifest: Record<string, unknown> = {
    v: 1, kind: 'cairn_closure', projectId: String(p.id), closeKind: input.kind, signerRole: 'funder', by, date, statement,
    milestones: (ms.rows as any[]).map((m) => ({ id: String(m.id), seq: Number(m.seq), status: String(m.status), paid: m.paid_at != null })),
  };
  if (note) manifest.note = note;
  const { signature, digest } = sign(manifest);
  const closureId = randomUUID();
  await db.execute({
    sql: `INSERT INTO cairn_closures
            (id, project_id, tenant_id, kind, signer_role, signed_by, statement, manifest_json, signature_json, digest, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      closureId, String(p.id), tenantId, input.kind, 'funder', by, statement,
      JSON.stringify(manifest), signature ? JSON.stringify(signature) : null, digest, closedAt,
    ],
  });
  await db.execute({
    sql: `UPDATE cairn_projects SET closed_at = ?, close_kind = ? WHERE id = ? AND tenant_id = ?`,
    args: [closedAt, input.kind, String(p.id), tenantId],
  });
  // Open links die with the close: a late answer cannot land on a record that is complete as signed.
  await db.execute({
    sql: `UPDATE cairn_invites SET revoked_at = ? WHERE project_id = ? AND accepted_at IS NULL AND revoked_at IS NULL`,
    args: [closedAt, String(p.id)],
  });
  await touchProject(String(p.id));
  const anchored = await stampCairnRecord(tenantId, 'cairn_closure', closureId);
  return { ok: true, closureId, kind: input.kind, digest, signed: !!signature, anchored, closedAt };
}

// ── Milestone paperwork (both directions) ─────────────────────────────────────

export const CAIRN_DOC_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB, same as the other registries
export const CAIRN_DOC_ALLOWED_TYPES = [
  'application/pdf',
  'image/png', 'image/jpeg', 'image/gif', 'image/webp',
];

export type CairnDocKind = 'form' | 'report' | 'photo' | 'signature';

/** Device-reported capture location. A claim the inspector signs, not a verified fact. */
export interface CairnDocLocation {
  lat: number;
  lon: number;
  accuracyM: number | null;
  capturedAt: string;
}

export interface CairnDocMeta {
  id: string;
  milestoneId: string;
  uploadedBy: 'owner' | 'inspector';
  kind: CairnDocKind;
  filename: string;
  mimeType: string;
  fileSize: number;
  sha256: string;
  uploadedAt: string;
  purgedAt: string | null;
  location: CairnDocLocation | null;
}

function cleanDocLocation(loc: unknown): CairnDocLocation | null {
  if (!loc || typeof loc !== 'object') return null;
  const l = loc as Record<string, unknown>;
  const lat = Number(l.lat), lon = Number(l.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const acc = Number(l.accuracyM);
  return {
    lat: Math.round(lat * 1e6) / 1e6,
    lon: Math.round(lon * 1e6) / 1e6,
    accuracyM: Number.isFinite(acc) && acc >= 0 ? Math.round(acc) : null,
    capturedAt: nowUtc(),
  };
}

function cairnDocRow(r: any): CairnDocMeta {
  return {
    id: String(r.id),
    milestoneId: String(r.milestone_id),
    uploadedBy: String(r.uploaded_by) === 'inspector' ? 'inspector' : 'owner',
    kind: (['form', 'report', 'photo', 'signature'].includes(String(r.kind))
      ? String(r.kind) : String(r.uploaded_by) === 'inspector' ? 'report' : 'form') as CairnDocKind,
    filename: String(r.filename),
    mimeType: String(r.mime_type),
    fileSize: Number(r.file_size || 0),
    sha256: String(r.sha256),
    uploadedAt: String(r.uploaded_at),
    purgedAt: r.purged_at != null ? String(r.purged_at) : null,
    location: (() => {
      if (r.location_json == null) return null;
      try { return JSON.parse(String(r.location_json)) as CairnDocLocation; } catch { return null; }
    })(),
  };
}

function checkDocInput(mimeType: string, bytes: Buffer): string | null {
  const mime = String(mimeType || '').toLowerCase().split(';')[0].trim();
  if (!CAIRN_DOC_ALLOWED_TYPES.includes(mime)) return 'unsupported_type';
  if (!bytes?.length) return 'empty';
  if (bytes.length > CAIRN_DOC_MAX_SIZE_BYTES) return 'too_large';
  return null;
}

async function insertCairnDoc(
  milestoneId: string, projectId: string, tenantId: string,
  uploadedBy: 'owner' | 'inspector',
  input: { filename: string; mimeType: string; bytes: Buffer; kind?: CairnDocKind; location?: unknown },
): Promise<CairnDocMeta> {
  const mime = String(input.mimeType || '').toLowerCase().split(';')[0].trim();
  const filename = clampStr(input.filename, 200) || 'document';
  const sha256 = createHash('sha256').update(input.bytes).digest('hex');
  const kind: CairnDocKind = uploadedBy === 'owner' ? 'form'
    : (['report', 'photo', 'signature'].includes(String(input.kind)) ? input.kind! : 'report');
  // Location travels only with the inspector's own uploads — the owner attaches forms
  // from a desk, and a desk's location is noise, not evidence.
  const location = uploadedBy === 'inspector' ? cleanDocLocation(input.location) : null;
  const id = randomUUID();
  await db.execute({
    sql: `INSERT INTO cairn_documents
            (id, milestone_id, project_id, tenant_id, uploaded_by, kind, filename, mime_type, file_size, sha256, data, location_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [id, milestoneId, projectId, tenantId, uploadedBy, kind, filename, mime,
           input.bytes.length, sha256, input.bytes.toString('base64'),
           location ? JSON.stringify(location) : null],
  });
  const r = await db.execute({
    sql: `SELECT id, milestone_id, uploaded_by, kind, filename, mime_type, file_size, sha256, uploaded_at, purged_at, location_json
            FROM cairn_documents WHERE id = ? LIMIT 1`,
    args: [id],
  });
  return cairnDocRow(r.rows[0]);
}

/** The lender attaches the report form the inspector is asked to use. Owner only. */
export async function addMilestoneDocument(
  tenantId: string,
  milestoneId: string,
  input: { filename: string; mimeType: string; bytes: Buffer },
): Promise<{ ok: true; doc: CairnDocMeta } | { ok: false; error: string }> {
  await ensureCairnTables();
  const ms = await db.execute({
    sql: `SELECT id, project_id FROM cairn_milestones WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [String(milestoneId || '').trim(), tenantId],
  });
  if (!ms.rows.length) return { ok: false, error: 'not_found' };
  const bad = checkDocInput(input.mimeType, input.bytes);
  if (bad) return { ok: false, error: bad };
  const doc = await insertCairnDoc(
    String((ms.rows[0] as any).id), String((ms.rows[0] as any).project_id), tenantId, 'owner', input);
  return { ok: true, doc };
}

/**
 * The inspector uploads the completed, signed form from the site — phone photo or PDF —
 * through the same single-use token, while it is still open. Answering closes uploads
 * along with everything else, which is the right order: the paperwork goes on file first,
 * then the answer seals it (every file's sha256 lands in the signed manifest).
 */
export async function addCairnDocumentByToken(
  token: string,
  input: { filename: string; mimeType: string; bytes: Buffer; kind?: CairnDocKind; location?: unknown },
): Promise<{ ok: true; doc: CairnDocMeta } | { ok: false; error: string }> {
  await ensureCairnTables();
  const req = await readAttestRequest(token);
  if (!req.ok) return { ok: false, error: req.error };
  const bad = checkDocInput(input.mimeType, input.bytes);
  if (bad) return { ok: false, error: bad };
  const sender = await db.execute({
    sql: `SELECT from_tenant FROM cairn_invites WHERE token = ? LIMIT 1`,
    args: [String(token).trim()],
  });
  const doc = await insertCairnDoc(
    req.milestoneId, req.projectId, String((sender.rows[0] as any)?.from_tenant ?? ''), 'inspector', input);
  return { ok: true, doc };
}

/** Metadata for every document on one milestone, tombstones included. */
export async function listMilestoneDocuments(milestoneId: string): Promise<CairnDocMeta[]> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT id, milestone_id, uploaded_by, kind, filename, mime_type, file_size, sha256, uploaded_at, purged_at, location_json
            FROM cairn_documents WHERE milestone_id = ? ORDER BY uploaded_at ASC`,
    args: [String(milestoneId || '').trim()],
  });
  return r.rows.map(cairnDocRow);
}

/** All paperwork on a project the tenant owns — the desk's per-milestone file lists. */
export async function listProjectDocuments(tenantId: string, projectId: string): Promise<CairnDocMeta[]> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT id, milestone_id, uploaded_by, kind, filename, mime_type, file_size, sha256, uploaded_at, purged_at, location_json
            FROM cairn_documents WHERE project_id = ? AND tenant_id = ? ORDER BY uploaded_at ASC`,
    args: [String(projectId || '').trim(), tenantId],
  });
  return r.rows.map(cairnDocRow);
}

/** The bytes, owner-scoped. Null once purged — a tombstone has no document to give. */
export async function readCairnDocument(
  tenantId: string,
  documentId: string,
): Promise<{ meta: CairnDocMeta; data: Buffer } | null> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT id, milestone_id, uploaded_by, kind, filename, mime_type, file_size, sha256, uploaded_at, purged_at, location_json, data
            FROM cairn_documents WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [String(documentId || '').trim(), tenantId],
  });
  if (!r.rows.length) return null;
  const row = r.rows[0] as any;
  if (row.data == null) return null;
  return { meta: cairnDocRow(row), data: Buffer.from(String(row.data), 'base64') };
}

/**
 * The bytes, by token — the inspector saving or printing the form. Deliberately NOT
 * readAttestRequest: answering spends the right to answer, not the right to read the
 * paperwork you just put your name against. Revoked and expired still close it.
 */
export async function readCairnDocumentByToken(
  token: string,
  documentId: string,
): Promise<{ meta: CairnDocMeta; data: Buffer } | null> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT milestone_id, expires_at, revoked_at FROM cairn_invites WHERE token = ? LIMIT 1`,
    args: [String(token || '').trim()],
  });
  if (!r.rows.length) return null;
  const row = r.rows[0] as any;
  if (row.revoked_at) return null;
  if (String(row.expires_at) < nowUtc()) return null;
  const d = await db.execute({
    sql: `SELECT id, milestone_id, uploaded_by, kind, filename, mime_type, file_size, sha256, uploaded_at, purged_at, location_json, data
            FROM cairn_documents WHERE id = ? AND milestone_id = ? LIMIT 1`,
    args: [String(documentId || '').trim(), String(row.milestone_id)],
  });
  if (!d.rows.length) return null;
  const doc = d.rows[0] as any;
  if (doc.data == null) return null;
  return { meta: cairnDocRow(doc), data: Buffer.from(String(doc.data), 'base64') };
}

/** An open, emailable request this tenant created — what the send endpoint describes. */
export async function getSendableCairnRequest(tenantId: string, token: string): Promise<
  | { token: string; sentTo: string; projectName: string; counterparty: string;
      milestoneTitle: string; seq: number; targetDate: string | null; expiresAt: string; isTest: boolean }
  | null
> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `SELECT i.token, i.email, i.expires_at, i.accepted_at, i.revoked_at,
                 m.title, m.seq, m.target_date, p.name, p.counterparty, p.is_test
            FROM cairn_invites i
            JOIN cairn_milestones m ON m.id = i.milestone_id
            JOIN cairn_projects p ON p.id = i.project_id
           WHERE i.token = ? AND i.from_tenant = ? LIMIT 1`,
    args: [String(token || '').trim(), tenantId],
  });
  if (!r.rows.length) return null;
  const row = r.rows[0] as any;
  if (row.revoked_at || row.accepted_at) return null;
  if (String(row.expires_at) < nowUtc()) return null;
  if (!row.email) return null;
  return {
    token: String(row.token),
    sentTo: String(row.email),
    projectName: String(row.name),
    counterparty: String(row.counterparty),
    milestoneTitle: String(row.title),
    seq: Number(row.seq),
    targetDate: row.target_date != null ? String(row.target_date) : null,
    expiresAt: String(row.expires_at),
    isTest: row.is_test === true || row.is_test === 1 || String(row.is_test) === 'true',
  };
}

// ── Download links (tier: milestone desk) ────────────────────────────────────

export interface ShareLinkSummary {
  id: string;
  label: string | null;
  /** The one milestone this link is limited to, or null for the whole project. */
  milestoneId: string | null;
  milestoneTitle: string | null;
  /** How many files the link names, or null when it opens every live file in its scope. */
  documentCount: number | null;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  state: 'active' | 'expired' | 'revoked';
}

/** The files a link names, from the stored JSON. Null: no names, every live file in scope. A
 *  stored value that does not read as a list of ids opens nothing, rather than everything. */
function shareDocIds(raw: unknown): string[] | null {
  if (raw == null) return null;
  try {
    const list = JSON.parse(String(raw));
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

type ShareCreateError =
  | { ok: false; error: 'not_found' | 'milestone_not_found' }
  | { ok: false; error: 'invalid_documents' | 'document_not_found'; message: string };

/** Mint a download link for one party. The token comes back once; only its hash is kept. */
export async function createShareLink(
  tenantId: string,
  input: {
    projectId: string; label?: string | null; days?: unknown; milestoneId?: string | null;
    /** Name the files the link opens. Left out (or null): every live file in its scope. */
    documentIds?: unknown;
  },
): Promise<{ ok: true; id: string; token: string; expiresAt: string } | ShareCreateError> {
  await ensureCairnTables();
  const projectId = clampStr(input.projectId, 80);
  const owns = await db.execute({
    sql: `SELECT id FROM cairn_projects WHERE id = ? AND tenant_id = ? LIMIT 1`,
    args: [projectId, tenantId],
  });
  if (!owns.rows.length) return { ok: false, error: 'not_found' };

  const milestoneId = input.milestoneId ? clampStr(input.milestoneId, 80) : null;
  if (milestoneId) {
    const inProject = await db.execute({
      sql: `SELECT id FROM cairn_milestones WHERE id = ? AND project_id = ? AND tenant_id = ? LIMIT 1`,
      args: [milestoneId, projectId, tenantId],
    });
    if (!inProject.rows.length) return { ok: false, error: 'milestone_not_found' };
  }

  // Named files: each one live, on this project and, for a milestone link, on that milestone.
  let documentIds: string[] | null = null;
  if (input.documentIds != null) {
    if (!Array.isArray(input.documentIds) || input.documentIds.some((d) => typeof d !== 'string' || !d.trim())) {
      return { ok: false, error: 'invalid_documents', message: 'The files must be given as a list of file ids.' };
    }
    documentIds = [...new Set(input.documentIds.map((d) => clampStr(d, 80)))];
    if (!documentIds.length) {
      return { ok: false, error: 'invalid_documents', message: 'Choose at least one file for the link.' };
    }
    if (documentIds.length > CAIRN_SHARE_MAX_FILES) {
      return {
        ok: false, error: 'invalid_documents',
        message: `A link can name at most ${CAIRN_SHARE_MAX_FILES} files.`,
      };
    }
    const found = await db.execute({
      sql: `SELECT id FROM cairn_documents
             WHERE project_id = ? AND tenant_id = ? AND purged_at IS NULL${milestoneId ? ' AND milestone_id = ?' : ''}
               AND id IN (${documentIds.map(() => '?').join(', ')})`,
      args: [projectId, tenantId, ...(milestoneId ? [milestoneId] : []), ...documentIds],
    });
    const live = new Set(found.rows.map((x: any) => String(x.id)));
    if (documentIds.some((d) => !live.has(d))) {
      return {
        ok: false, error: 'document_not_found',
        message: milestoneId
          ? 'One or more of the files is not on this milestone, or has been removed.'
          : 'One or more of the files is not on this project, or has been removed.',
      };
    }
  }

  const asked = Math.floor(Number(input.days ?? CAIRN_SHARE_DEFAULT_DAYS));
  const days = Number.isFinite(asked)
    ? Math.min(CAIRN_SHARE_MAX_DAYS, Math.max(1, asked))
    : CAIRN_SHARE_DEFAULT_DAYS;
  const token = cairnToken();
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + days * 86400_000)
    .toISOString().replace('T', ' ').slice(0, 19);
  await db.execute({
    sql: `INSERT INTO cairn_share_links (id, token_hash, from_tenant, project_id, milestone_id, document_ids, label, expires_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id, sha256hex(Buffer.from(token, 'utf8')), tenantId, projectId, milestoneId,
      documentIds ? JSON.stringify(documentIds) : null,
      input.label ? clampStr(input.label, 160) : null,
      expiresAt,
    ],
  });
  return { ok: true, id, token, expiresAt };
}

/** The owner's links on one project, with their state. Tokens are never returned here. */
export async function listShareLinks(tenantId: string, projectId: string): Promise<ShareLinkSummary[]> {
  await ensureCairnTables();
  const now = nowUtc();
  const pid = String(projectId || '').trim();
  const titles = await db.execute({
    sql: `SELECT id, title FROM cairn_milestones WHERE project_id = ? AND tenant_id = ?`,
    args: [pid, tenantId],
  });
  const titleOf = new Map<string, string>(titles.rows.map((x: any) => [String(x.id), String(x.title)]));
  const r = await db.execute({
    sql: `SELECT id, label, milestone_id, document_ids, created_at, expires_at, revoked_at, last_used_at
            FROM cairn_share_links WHERE project_id = ? AND from_tenant = ? ORDER BY created_at DESC`,
    args: [pid, tenantId],
  });
  return r.rows.map((x: any) => {
    const milestoneId = x.milestone_id != null ? String(x.milestone_id) : null;
    return {
      id: String(x.id),
      label: x.label != null ? String(x.label) : null,
      milestoneId,
      milestoneTitle: milestoneId ? (titleOf.get(milestoneId) ?? null) : null,
      documentCount: shareDocIds(x.document_ids)?.length ?? null,
      createdAt: String(x.created_at),
      expiresAt: String(x.expires_at),
      lastUsedAt: x.last_used_at != null ? String(x.last_used_at) : null,
      state: x.revoked_at != null ? 'revoked' : String(x.expires_at) <= now ? 'expired' : 'active',
    };
  });
}

/** Withdraw one link. Only the account that minted it may. */
export async function revokeShareLink(tenantId: string, id: string): Promise<boolean> {
  await ensureCairnTables();
  const r = await db.execute({
    sql: `UPDATE cairn_share_links SET revoked_at = ?
           WHERE id = ? AND from_tenant = ? AND revoked_at IS NULL`,
    args: [nowUtc(), String(id || '').trim(), tenantId],
  });
  return !!r.rowsAffected;
}

/**
 * The project a download link opens, the one milestone it is limited to (null for the whole
 * project) and the files it names (null for every live file in that scope), or null when the token
 * is unknown, revoked or past its expiry. Records the time the link was last used.
 */
export async function readShareLink(
  token: string,
): Promise<{
  tenantId: string; projectId: string; label: string | null; milestoneId: string | null; documentIds: string[] | null;
} | null> {
  await ensureCairnTables();
  const presented = String(token || '').trim();
  if (!presented) return null;
  const r = await db.execute({
    sql: `SELECT id, from_tenant, project_id, milestone_id, document_ids, label, expires_at, revoked_at
            FROM cairn_share_links WHERE token_hash = ? LIMIT 1`,
    args: [sha256hex(Buffer.from(presented, 'utf8'))],
  });
  if (!r.rows.length) return null;
  const row = r.rows[0] as any;
  if (row.revoked_at != null || String(row.expires_at) <= nowUtc()) return null;
  await db.execute({
    sql: `UPDATE cairn_share_links SET last_used_at = ? WHERE id = ?`,
    args: [nowUtc(), String(row.id)],
  });
  return {
    tenantId: String(row.from_tenant),
    projectId: String(row.project_id),
    label: row.label != null ? String(row.label) : null,
    milestoneId: row.milestone_id != null ? String(row.milestone_id) : null,
    documentIds: shareDocIds(row.document_ids),
  };
}

/**
 * The live paperwork a download link can list: every file on the project, or only the files of
 * the milestone the link is limited to. A link that names its files lists only those (a file added
 * later is not among them). Purged files are not listed.
 */
export async function listShareDocuments(
  tenantId: string,
  projectId: string,
  milestoneId: string | null = null,
  documentIds: string[] | null = null,
): Promise<CairnDocMeta[]> {
  await ensureCairnTables();
  if (documentIds != null && !documentIds.length) return [];
  const scoped = milestoneId != null;
  const named = documentIds != null;
  const r = await db.execute({
    sql: `SELECT id, milestone_id, uploaded_by, kind, filename, mime_type, file_size, sha256, uploaded_at, purged_at, location_json
            FROM cairn_documents WHERE project_id = ? AND tenant_id = ? AND purged_at IS NULL${scoped ? ' AND milestone_id = ?' : ''}${
              named ? ` AND id IN (${documentIds.map(() => '?').join(', ')})` : ''}
            ORDER BY uploaded_at ASC`,
    args: [
      String(projectId || '').trim(), tenantId,
      ...(scoped ? [String(milestoneId)] : []),
      ...(named ? documentIds : []),
    ],
  });
  return r.rows.map(cairnDocRow);
}

/**
 * One file, read through a download link. Scoped to the link's project and, when the link is
 * limited, to its milestone, as well as its tenant. A link that names its files reads only those.
 */
export async function readShareDocument(
  tenantId: string,
  projectId: string,
  documentId: string,
  milestoneId: string | null = null,
  documentIds: string[] | null = null,
): Promise<{ meta: CairnDocMeta; data: Buffer } | null> {
  await ensureCairnTables();
  if (documentIds != null && !documentIds.includes(String(documentId || '').trim())) return null;
  const scoped = milestoneId != null;
  const r = await db.execute({
    sql: `SELECT id, milestone_id, uploaded_by, kind, filename, mime_type, file_size, sha256, uploaded_at, purged_at, location_json, data
            FROM cairn_documents WHERE id = ? AND tenant_id = ? AND project_id = ? AND purged_at IS NULL${scoped ? ' AND milestone_id = ?' : ''}
            LIMIT 1`,
    args: scoped
      ? [String(documentId || '').trim(), tenantId, String(projectId || '').trim(), String(milestoneId)]
      : [String(documentId || '').trim(), tenantId, String(projectId || '').trim()],
  });
  if (!r.rows.length) return null;
  const row = r.rows[0] as any;
  if (row.data == null) return null;
  return { meta: cairnDocRow(row), data: Buffer.from(String(row.data), 'base64') };
}
