/**
 * The labels a wallet address can carry in Almstins Verify, as a person sees them: which ones
 * there are, the mark each one has, and what a public card may show beside it. Pure: no database,
 * no Node APIs, safe in the browser.
 *
 * What earns a label is src/lib/verifyAnchor.ts (walletStanding). The words are
 * src/i18n/verifyLabels.ts. The look is src/components/verify/labels/verifyLabels.css. Payment
 * links and payment codes have no label: their cards are src/lib/verifyPublicCard.ts.
 */
import { publicPublisher, safetyFlagged, type PublicPublisher, type PublicVerifyLookup } from './verifyPublicCard';

export type VerifyLabel = 'verified' | 'claimed' | 'listed' | 'disputed' | 'none';

/** In the order the key lists them. */
export const VERIFY_LABELS: readonly VerifyLabel[] = ['verified', 'claimed', 'listed', 'disputed', 'none'];

/** The mark beside the word, for people who can't tell the colors apart. Never a shield: a label
 *  says who stands behind an address, not that anything protects it. */
export const VERIFY_LABEL_MARKS: Record<VerifyLabel, string> = {
  verified: '✓', claimed: '◑', listed: '≡', disputed: '⇄', none: '–',
};

/** The label for a level from /api/verify/lookup. An answered lookup with no level is No record. */
export function labelForLevel(level: string | null | undefined): VerifyLabel {
  return level === 'verified' || level === 'claimed' || level === 'listed' || level === 'disputed' ? level : 'none';
}

/** What the card for a checked wallet address shows. */
export interface WalletLabelView {
  label: VerifyLabel;
  /** The safety check flagged the address: its warning comes first, and this card after it, in
   *  gray and without its mark. */
  afterSafety: boolean;
  /** Who listed it. Only on Verified and Listed. */
  publisher: PublicPublisher | null;
  /** The website that lists the address now, and since when (null when no date is kept, as for an
   *  address on a platform's published list). Only on Verified and Listed. */
  website: { domain: string; since: string | null } | null;
  /** The oldest and the newest satoshi test passed on the wallet. Only on Verified and Claimed. */
  claimedSince: string | null;
  lastTestedAt: string | null;
}

/**
 * The card for a wallet address, from the lookup's answer and the safety verdict for the same
 * address. Null while there is no answer: an unanswered lookup is never "No record".
 */
export function walletLabelView(
  lookup: PublicVerifyLookup | null | undefined,
  safetyVerdict: string | null | undefined,
): WalletLabelView | null {
  if (!lookup) return null;
  const label = labelForLevel(lookup.level);
  const onWebsite = label === 'verified' || label === 'listed';
  const tested = label === 'verified' || label === 'claimed';
  const domain = onWebsite ? (lookup.provingDomain || lookup.domain || null) : null;
  return {
    label,
    afterSafety: safetyFlagged(safetyVerdict),
    publisher: publicPublisher(lookup),
    // A platform's list keeps no date for each address, only the day the platform proved its
    // domain, so that day is not shown as the address's own.
    website: domain ? { domain, since: lookup.source === 'entity' ? null : (lookup.since || null) } : null,
    claimedSince: tested ? (lookup.claimedSince ?? null) : null,
    lastTestedAt: tested ? (lookup.lastTestedAt ?? null) : null,
  };
}
