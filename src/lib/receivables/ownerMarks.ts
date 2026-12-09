/**
 * Owner marks: what the public lookup tells a signed-in caller about their OWN part in a record.
 *
 * Two actions on a record belong to one account each: the account that recorded a receivable
 * marks it settled, and the lender that registered a claim releases it. The server enforces both
 * with `AND tenant_id = ?` on the write. These marks let the page show the same thing: a live
 * button for the owner, a gray one for everyone else.
 *
 * The guard is the tenant ID, and it never leaves the server. The registry answers "is this
 * record, and which of its claims, held under this tenant" with tenant-scoped reads
 * (viewerOwnership in src/lib/receivablesRegistry.ts), and the lookup turns that into `yours:
 * true` on the receivable and on each of the caller's own claims. A caller learns only what their
 * own account holds. Nobody else's claim is ever marked, no account is named, and a signed-out
 * caller gets the answer byte for byte as it was before.
 *
 * Pure and import-free: the lookup route and the page's button helper both read it.
 */

/** What one tenant holds on one record. */
export interface ViewerOwnership {
	/** The caller's account recorded the receivable. */
	receivable: boolean;
	/** The claims on it that the caller's account registered. */
	claimIds: readonly string[];
	/** The answers and statements on it stored under the caller's account: the ones it asked for
	 *  through a request link, and the ones it typed. Read by the public view, never marked. */
	answerIds?: readonly string[];
}

/** No session, a demo session, or a failed read: the caller is treated as a stranger. */
export const NO_OWNERSHIP: ViewerOwnership = Object.freeze({ receivable: false, claimIds: Object.freeze([]) as readonly string[] });

/** The mark itself. Present and true, or absent: never false, so a stranger's answer has no key. */
export interface OwnerMark { yours?: true }

interface MarkableStatus { claims?: ReadonlyArray<{ id: string }> }

/**
 * The status with `yours: true` on what the caller's account holds. When it holds nothing the
 * SAME object comes back, untouched, so the public answer cannot drift for anyone else.
 */
export function markYours<T extends MarkableStatus>(status: T, own: ViewerOwnership): T {
	const mine = new Set(own.claimIds.map(String));
	const claims = status.claims ?? [];
	const anyClaim = claims.some((c) => mine.has(String(c.id)));
	if (!own.receivable && !anyClaim) return status;
	return {
		...status,
		...(own.receivable ? { yours: true as const } : {}),
		...(anyClaim ? { claims: claims.map((c) => (mine.has(String(c.id)) ? { ...c, yours: true as const } : c)) } : {}),
	};
}

/** Strict on purpose: only the literal `true` the server set counts, never a truthy string. */
export const isYours = (x: unknown): boolean => !!x && typeof x === 'object' && (x as OwnerMark).yours === true;

interface NoteStatus extends OwnerMark { settled?: boolean; claims?: ReadonlyArray<OwnerMark & { status?: string }> }

/**
 * Whether the record shows at least one gray button to this caller. A settled record shows
 * neither button, so it has none; otherwise the settle button is gray unless the receivable is
 * the caller's, and each claim still standing has a release button that is gray unless the claim is.
 */
export function hasGrayOwnerButton(rcv: NoteStatus): boolean {
	if (rcv.settled) return false;
	if (!isYours(rcv)) return true;
	return (rcv.claims ?? []).some((c) => c.status !== 'discharged' && !isYours(c));
}
