/**
 * The milestone desk's records that carry a Bitcoin timestamp, as the shared timestamp component
 * (src/lib/anchoring/) sees them. Each is stamped when it is written, through the shared stamper,
 * and the anchor cron confirms it later, or stamps it if that first attempt failed.
 *
 * Pure and import-free apart from the shared type. Table and column names are constants here,
 * never taken from a request.
 */
import type { AnchorTable } from '@/lib/anchoring/anchorTable';

export const CAIRN_ANCHOR_SPEC = {
  // The sealed schedule. writtenAt is signed_at, which a draft does not have, so a draft (whose
  // digest changes with every edit) is never stamped. signed_at is added by ensureCairnTables.
  cairn_seal: { table: 'cairn_projects', digestColumn: 'digest', anchorColumn: 'anchor_json', writtenAtColumn: 'signed_at', cronStamps: true },
  // An inspector's answer on a milestone, or the funder's tranche-paid row.
  cairn_attestation: { table: 'cairn_attestations', digestColumn: 'digest', anchorColumn: 'anchor_json', writtenAtColumn: 'created_at', cronStamps: true },
  // The signed statement that ends a project.
  cairn_closure: { table: 'cairn_closures', digestColumn: 'digest', anchorColumn: 'anchor_json', writtenAtColumn: 'created_at', cronStamps: true },
} as const satisfies Record<string, AnchorTable>;

export type CairnAnchorKind = keyof typeof CAIRN_ANCHOR_SPEC;

/** Every kind, in the order the cron's scans take turns in. */
export const CAIRN_ANCHOR_KINDS = Object.keys(CAIRN_ANCHOR_SPEC) as CairnAnchorKind[];
