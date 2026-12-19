/**
 * Almstins Verify — domain-anchor decisions (pure: no DB, no I/O).
 *
 * An address destination carries two independent facts:
 *  - CONTROL (proof_method = 'micro_deposit', proven_at, last_tested_at): the owner showed they
 *    control the address with the satoshi test (a self-send). proven_at is the first pass and
 *    never moves; last_tested_at is the newest pass. Guarded globally by the claim-once index.
 *  - DOMAIN ANCHOR (proof_domain, domain_anchored_at): a proven domain's published file or
 *    encrypted list carries the address. Only a claim that still stands under today's rules can
 *    be anchored: one made under the old, unbound self-send rule (legacy_unbound) is refused
 *    until it is re-proven.
 *
 * The public label follows from the two (walletStanding): both is Verified, control alone is
 * Claimed, the domain alone is Listed. A row that only a listing stands behind is still
 * proof_status = 'proven' (it holds the claim-once index, as it always did); its proof_method
 * says which of the two facts it rests on (LISTING_METHODS).
 *
 * Keeping them separate is the point. Losing the anchor (the file changed, or stopped
 * listing the address) must never destroy a control proof that still stands, and a new
 * anchor must never inherit the age of an older control proof (anti build-then-burn:
 * age an address cheaply by self-send, then attach a fresh lookalike domain).
 */

/**
 * What a successful domain proof does to one registered destination:
 *  - 'skip'           — not an address, or the published file doesn't list it.
 *  - 'legacy_unbound' — this account's claim on the wallet rests on the old, unbound
 *                       self-send rule: leave it as it is until a bound re-proof (see below).
 *  - 'flip'           — not proven yet: the listing claims AND anchors it (well_known). It shows
 *                       Listed: nobody has tested the wallet.
 *  - 'anchor'         — proven by another method, no anchor yet: attach this domain, keep the
 *                       control proof (method + proven_at) untouched. A proof_domain with no
 *                       known anchor date (a pre-0035 leftover, see hasAnchor) is not an
 *                       anchor, so it is replaced here like an empty one.
 *  - 'reconfirm'      — already anchored to THIS domain: refresh the positive confirmation.
 *  - 'other_domain'   — already anchored to a DIFFERENT domain: leave it. A domain proof never
 *                       silently moves an address from one proven domain to another.
 */
export type AnchorAction = 'skip' | 'flip' | 'legacy_unbound' | 'anchor' | 'reconfirm' | 'other_domain';

/** The fields that say whether, and since when, an address is anchored to a domain. */
export interface AnchorFields {
  proofMethod: string;
  proofDomain: string | null;
  provenAt: string | null;
  domainAnchoredAt: string | null;
}

export interface AnchorCandidate extends AnchorFields {
  kind: string;
  proofStatus: string;
  /**
   * This account holds the wallet only through a claim made under the old self-send rule
   * (verify_destinations.legacy_unbound), where ANY new outgoing transaction from the address
   * counted, whoever made it. Anyone could register a busy address and wait for its real owner
   * to spend, so the claim may be a squat, not the owner. The caller sets it for:
   *  - a row whose own control proof is such a claim, and
   *  - any other row of the same account for the same wallet (a canonical twin: another
   *    letter case, rail or URI wrapping) that has no bound self-send proof of its own. A
   *    listing is not a control proof, so the twin must not do what the legacy row can't.
   * Every path that writes a new control proof clears the tag (a bound satoshi test, taken
   * in place on the legacy row, or a file flip). Required, so no caller can forget it and
   * anchor a legacy claim by default.
   */
  legacyUnbound: boolean;
}

export function decideAnchor(d: AnchorCandidate, domain: string, listedInFile: boolean): AnchorAction {
  if (d.kind !== 'address' || !listedInFile) return 'skip';
  // A legacy unbound claim is never flipped, anchored or re-confirmed by a listing until it
  // has a bound re-proof: that would turn a possible squat into "Verified" under the
  // squatter's domain, and a listing can't vouch for the claim. Checked first on purpose: a
  // same-account twin may still be unproven (a flip), and a legacy row may still carry a
  // pre-0035 leftover proof_domain. The bound re-proof is the satoshi test, taken again on
  // the legacy row itself (it stays Claimed meanwhile, and its flip clears the tag); then
  // this domain proof anchors it.
  if (d.legacyUnbound) return 'legacy_unbound';
  if (d.proofStatus !== 'proven') return 'flip';
  if (!hasAnchor(d)) return 'anchor';
  return d.proofDomain === domain ? 'reconfirm' : 'other_domain';
}

/**
 * The proof methods where a website's own list is all that stands behind the row: the plain
 * .well-known file, and the encrypted list. Neither says anything about who holds the wallet.
 */
export const LISTING_METHODS = ['well_known', 'roster_encrypted'] as const;
/** LISTING_METHODS as a SQL list, for `proof_method IN (…)`. */
export const LISTING_METHODS_SQL = LISTING_METHODS.map((m) => `'${m}'`).join(', ');

/** Does this row rest on a website's list alone (no satoshi test)? */
export function restsOnListing(proofMethod: string): boolean {
  return (LISTING_METHODS as readonly string[]).includes(proofMethod);
}

/**
 * What the watchman does when a proven domain stops vouching for a destination (the file no
 * longer validates, or no longer lists the address):
 *  - 'lapse'    — the listing was all there was (LISTING_METHODS), so nothing is left: a Listed
 *                 address stops showing.
 *  - 'unanchor' — control was proven some other way (self-send) and still stands: only the
 *                 domain anchor is removed (Verified → Claimed). Lapsing it would destroy a
 *                 valid control proof and release the claim-once index to another account.
 */
export type AnchorLossAction = 'lapse' | 'unanchor';

export function decideAnchorLoss(proofMethod: string): AnchorLossAction {
  return restsOnListing(proofMethod) ? 'lapse' : 'unanchor';
}

export interface MerchantAddressRow extends AnchorFields {
  /** When the domain anchor was last positively re-confirmed by a DOMAIN proof: an owner's
   *  successful proof, or the watchman's Pass B. A published-page check (Pass C) never
   *  writes it for an address (recordMonitorResult), since any https page can show one. */
  lastConfirmedAt: string | null;
  /** The newest satoshi test this row passed (verify_destinations.last_tested_at), or null. Only
   *  a pass of the bound test writes it, so a claim made under the old rule never has one. */
  lastTestedAt: string | null;
}

/**
 * When the domain anchor was attached. Rows anchored before domain_anchored_at existed were
 * all proven BY the file (well_known), so their proven_at is the anchor time. Any other
 * method without the column has no known anchor time: null (claim no age) rather than
 * borrowing the control-proof date.
 */
export function anchoredSince(row: AnchorFields): string | null {
  if (row.domainAnchoredAt) return row.domainAnchoredAt;
  return row.proofMethod === 'well_known' ? row.provenAt : null;
}

/**
 * Is the address anchored to its proof_domain? Only with a known anchor date (anchoredSince).
 * A proof_domain without one is a leftover (a self-send re-prove before domain_anchored_at
 * existed kept the lapsed file proof's domain), not an anchor the owner made. The public
 * level (walletStanding), the domain proof (decideAnchor) and the dashboard all
 * use this one rule, so none of them can call a row anchored that another calls unanchored.
 */
export function hasAnchor(row: AnchorFields): boolean {
  return !!row.proofDomain && anchoredSince(row) !== null;
}

/**
 * Hard max-stale TTL for a domain anchor (address or Verified Entity mirror row). A row
 * not positively re-confirmed within this window is NOT trusted as a listing — fail-safe: a
 * Verified address reads Claimed, and a Listed one reads as no record. The Phase-5 monitor cron keeps the confirmation date advancing on
 * every successful re-check; if it stops (endpoint down, cron broken), the badge lapses
 * instead of over-claiming a stale "verified." Under-claim, never over-claim.
 *
 * The ONE window every caller shares: the public lookup (verifyEntities.ts), the domain
 * proof + watchman (verifyRegistry.ts) and the owner's own dashboard (VerifyDashboard.tsx,
 * a client component — this file is pure, no DB or Node API, safe to import there) all read
 * it from here, so none can show "Verified" a moment longer than the others do.
 */
export const MAX_STALE_MS = 6 * 60 * 60 * 1000;

/** A payment link's own window: its published page is read on the schedule its owner chose (src/lib/pageWatching). */
export const LINK_STALE_MS = 24 * 60 * 60 * 1000;

/** Same 'YYYY-MM-DD HH:MM:SS' column format as nowUtc(), so a lexical >= compare is
 *  also chronological. */
export const staleCutoffUtc = (windowMs: number = MAX_STALE_MS): string =>
  new Date(Date.now() - windowMs).toISOString().replace('T', ' ').slice(0, 19);

/** The three labels one account's rows can earn a wallet. Disputed takes two accounts (verifyEntities.ts). */
export type WalletLevel = 'verified' | 'claimed' | 'listed';

/** What one account's rows for one wallet add up to: the label, and the dates behind it. */
export interface WalletStanding {
  /** Null: nothing stands behind the wallet now (say, a listing nobody could re-confirm). */
  level: WalletLevel | null;
  /** The oldest passed satoshi test the account still holds on the wallet. Null for a wallet
   *  nobody tested, and for a claim made under the old rule, which dates nothing. */
  claimedSince: string | null;
  /** The newest passed satoshi test on the wallet. */
  lastTestedAt: string | null;
  /** The domain whose own list carries the wallet now, and since when: the anchor's own date,
   *  never the wallet's older test date. Both null unless the level is 'verified' or 'listed'. */
  domain: string | null;
  listedSince: string | null;
}

/** Is the row anchored to a domain that re-confirmed it inside the max-stale window? */
export function listedNow(row: MerchantAddressRow, staleCutoff: string): boolean {
  if (!hasAnchor(row)) return false;
  const confirmedAt = row.lastConfirmedAt ?? anchoredSince(row);
  return confirmedAt !== null && confirmedAt >= staleCutoff;
}

/** Has this row passed the satoshi test under today's (bound) rule? */
export function hasPassedTest(row: MerchantAddressRow): boolean {
  return row.lastTestedAt !== null && !restsOnListing(row.proofMethod);
}

/**
 * The one rule for a wallet's label and dates: the public lookup, the owner's dashboard and the
 * admin table all ask here, so none can show a label the others do not. `rows` are ONE account's
 * PROVEN rows for one wallet (the same address on several networks, or in another letter case):
 * the test on one network and the website's listing on another are two facts about one wallet.
 *
 *   website lists it + test passed  → 'verified'
 *   test passed                     → 'claimed'
 *   website lists it                → 'listed'
 *   neither                         → null
 *
 * A listing counts only while it is fresh (listedNow; `staleCutoff` is the same
 * 'YYYY-MM-DD HH:MM:SS' format, so a lexical compare is chronological). No label drops because a
 * test is old. A claim that rests on anything but a listing and has no passed test is one made
 * under the old, unbound rule: it reads Claimed, as it always has, with no date, and a listing
 * never lifts it, since the account may not be the owner (decideAnchor).
 * Under-claim, never over-claim.
 */
export function walletStanding(rows: readonly MerchantAddressRow[], staleCutoff: string): WalletStanding {
  const none: WalletStanding = { level: null, claimedSince: null, lastTestedAt: null, domain: null, listedSince: null };
  const tested = rows.filter(hasPassedTest);
  if (!tested.length && rows.some((r) => !restsOnListing(r.proofMethod))) return { ...none, level: 'claimed' };

  const listing = rows
    .filter((r) => listedNow(r, staleCutoff))
    .map((r) => ({ domain: r.proofDomain as string, since: anchoredSince(r) as string }))
    .sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : a.domain < b.domain ? -1 : a.domain > b.domain ? 1 : 0))[0];
  const stamps = (pick: (r: MerchantAddressRow) => string | null): string[] =>
    tested.map(pick).filter((v): v is string => !!v).sort();
  const listed = { domain: listing?.domain ?? null, listedSince: listing?.since ?? null };
  if (!tested.length) return listing ? { ...none, level: 'listed', ...listed } : none;
  return {
    level: listing ? 'verified' : 'claimed',
    claimedSince: stamps((r) => r.provenAt)[0] ?? null,
    lastTestedAt: stamps((r) => r.lastTestedAt).at(-1) ?? null,
    ...listed,
  };
}
