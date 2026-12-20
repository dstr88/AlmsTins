/**
 * The record of changes to an agent's approved list: its words and its rules. A line says what
 * changed on the list (an address added, removed or changed, or one our own checks flagged), which
 * sign-in did it, and, for a change of address, how the person confirmed the new one and why.
 *
 * Pure and isomorphic (no database, no clock, no network): the form in the browser and the server
 * read the same options and the same cap from here. Storage is ./listStore.ts.
 */

/** What a line records. A change of address is one line, not a removal and an add. */
export const LIST_CHANGES = ['added', 'removed', 'changed', 'flagged'] as const;
export type ListChange = (typeof LIST_CHANGES)[number];

/**
 * Where a line came from: `list`, someone signed in working on the list (a flag found by a check they
 * started included); `agent_removed`, the address went when its agent was removed; `agent_check`, a
 * flag found when the agent itself asked about the address with its key, so no sign-in is behind it.
 */
export const LIST_SOURCES = ['list', 'agent_removed', 'agent_check'] as const;
export type ListSource = (typeof LIST_SOURCES)[number];

/** How the person says they confirmed a new address. `not_confirmed` is an honest answer and is allowed. */
export const CONFIRMATIONS = ['call', 'in_person', 'payment_or_signature', 'document', 'not_confirmed'] as const;
export type Confirmation = (typeof CONFIRMATIONS)[number];

/** The longest reason a line keeps, in characters. */
export const MAX_REASON_LENGTH = 200;

/** One of the options above, or null for anything else. */
export const confirmationOf = (raw: unknown): Confirmation | null =>
  CONFIRMATIONS.includes(raw as Confirmation) ? (raw as Confirmation) : null;

// Control characters (line breaks and tabs included) and the marks that turn text around, so a reason
// is one line that reads the way it was typed wherever it is shown.
const UNPRINTED = /[\p{Cc}\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/gu;

/**
 * A reason as it is stored: one line, trimmed, or null when nothing was written. A reason with no
 * letter or digit in it ("...") is nothing. `too_long` when it is over the cap: it is never cut.
 */
export function cleanReason(raw: unknown): { ok: true; reason: string | null } | { ok: false; error: 'too_long' } {
  if (typeof raw !== 'string') return { ok: true, reason: null };
  const line = raw.replace(UNPRINTED, ' ').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(line)) return { ok: true, reason: null };
  return [...line].length > MAX_REASON_LENGTH ? { ok: false, error: 'too_long' } : { ok: true, reason: line };
}
