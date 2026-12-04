/**
 * The one switch of "Find my other addresses" (plan of Dec 4, 2026, decided: suggest only).
 *
 * Off: every found address is a suggestion the user adds with a click. On: an address found by
 * the sure rule (spent together, with every link back to the wallet sure) is added without a
 * click and listed under "Added for you" with an undo; the probable ones stay suggestions.
 * Turning it on is a decision for the owner, after the suggestion list has been watched on real
 * accounts, with a changelog entry and an FAQ sentence. Nothing reads this flag yet except the
 * add path, which refuses to auto-add while it is false.
 */
export const OWN_ADDRESS_AUTO_ADD = false;

/** The walk's caps per run (decided Dec 4, 2026: 4 hops, 60 addresses, 150 explorer calls). */
export const WALK_CAPS = { hops: 4, addresses: 60, calls: 150 } as const;
