/**
 * The words of an operator report, in one place, so the Reports page and the signed PDF can never
 * describe the same thing two ways. English only for now: the Agent Vault is owner-only and its
 * surfaces are not translated yet.
 *
 * Almstins verifies, screens, flags and records. These words never say it stops, blocks or holds
 * anything, and they never call an address safe: a clear result means the checks that ran came
 * back without a flag, nothing more.
 */
import type { ReportBucket } from './report';

export const BUCKET_TITLE: Record<ReportBucket, string> = {
  issues: 'Had issues',
  not_confirmed: 'Not confirmed',
  new: 'New',
  no_issues: 'No issues',
};

/** One line under each bucket's title: what puts an address there. */
export const BUCKET_MEANING: Record<ReportBucket, string> = {
  issues: 'Flagged: the registry flagged the address, the sanctions or security screening found something, its proof is on a different domain than the agent expected, or it looks like an address on a list but is not on it.',
  not_confirmed: 'Unknown: the address is not in the registry, or is in it but its checks have not finished. A swapped address shows up here.',
  new: 'First check of a registered, trusted address. Its history baseline started; future checks are compared with it.',
  no_issues: 'Proven, or established: the same address this agent asked about before. Counted here, never listed.',
};

/** Why a check landed where it did, by the reason code the tin recorded. */
const REASON: Record<string, string> = {
  registry_flagged: 'Flagged. The address is flagged in your registry. A person should review it.',
  screening_flagged: 'Flagged. The sanctions or security screening run on this check found something. A person should review it.',
  tether_frozen: "Flagged. Tether has frozen this address: USDT there can't move, and that would include any USDT you send. Tether's contract doesn't say why. A person should review it.",
  domain_mismatch: 'Flagged. Its proof is on a different domain than the agent expected. A person should review it.',
  lookalike_of_listed: 'Flagged. Not on the list, but it looks like an address that is: the same first 4 and last 4 characters. That is the usual shape of address poisoning. A person should review it.',
  not_in_registry: 'Not in your registry. The agent asked about an address that is not on its list.',
  registry_pending: 'In your registry, but its checks have not finished.',
  domain_proof: 'Proven by a domain proof.',
  registered_and_checked_before: 'Registered, and checked before. Established: the same address as before, which is not proof of ownership.',
  registered_first_check: 'First check of a registered address. History baseline started.',
  destination_disputed: 'Disputed. Two Almstins accounts stand behind this address, so nothing vouches for it until one withdraws. A person should confirm the recipient another way.',
  other: 'Reason not recorded.',
};

export function reasonText(code: string): string {
  return REASON[code] ?? REASON.other;
}

/**
 * The word a person reads for each verify-status. The API and the ledger keep the code
 * `consistent-with-history` (agents match on it, and the ledger's CHECK constraint allows only the
 * four codes); on every page, report and email it reads "Established": the address is the same one
 * this agent asked about before. That proves sameness, never ownership, and it is never "proven".
 */
export const VERIFY_STATUS_TITLE: Record<string, string> = {
  proven: 'Proven',
  'consistent-with-history': 'Established',
  flagged: 'Flagged',
  unknown: 'Unknown',
};

/**
 * What a report can and cannot say it saw. The Vault records the checks an agent asks for and every
 * direct transfer of the agent's own wallets, marking whether the other side was on its registry. A
 * check the agent never asks leaves no check record, so an all-clear is about what was recorded,
 * never about everything the agent did.
 */
export const NO_TRANSFERS = 'No transfers';
export const NOTHING_NEEDS_A_PERSON = 'Nothing recorded for this agent needs a person to look at it.';
export const NOT_REGISTERED_NOTE = 'A transfer to or from an address that was never registered is recorded here and marked as not on the list; an outflow to one with no check before it is marked as unmatched.';

/** The report's line for the transfers whose other side was not on the list, and the unmatched among them. */
export function unregisteredLine(unregistered: number, unmatched: number): string {
  const head = `${unregistered.toLocaleString('en-US')} ${unregistered === 1 ? 'transfer' : 'transfers'} to or from addresses not on the list`;
  if (unmatched === 0) return `${head}.`;
  return `${head}; ${unmatched.toLocaleString('en-US')} ${unmatched === 1 ? 'was an outflow' : 'were outflows'} with no check before ${unmatched === 1 ? 'it' : 'them'} (unmatched).`;
}
export const EVERY_TRANSFER_REGISTERED = 'Every transfer in this period had a registered address on the other side.';
