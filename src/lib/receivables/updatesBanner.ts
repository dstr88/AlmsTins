/**
 * The desk's "updates to your contracts" banner: what its count says and where clicking it goes.
 * One unseen update opens that contract; several turn on the "Updated only" filter so the
 * financier picks one from the book. Pure, so the wording and the target are pinned by tests.
 */

export type UpdatesTarget = { kind: 'open'; id: string } | { kind: 'filter' };

export interface UpdatesBanner {
	count: number;
	/** The clickable part, e.g. "1 update". */
	linkText: string;
	/** The plain text after the link. */
	rest: string;
	/** Tooltip on the link. */
	title: string;
	target: UpdatesTarget;
}

export function updatesBanner(book: ReadonlyArray<{ id: string; updated?: boolean }>): UpdatesBanner | null {
	const updated = book.filter((v) => v.updated);
	const count = updated.length;
	if (!count) return null;
	const linkText = `${count} update${count > 1 ? 's' : ''}`;
	const rest = ' to your contracts. Bold rows are new since you last looked.';
	if (count === 1) {
		return { count, linkText, rest, title: 'Open this contract', target: { kind: 'open', id: updated[0].id } };
	}
	return { count, linkText, rest, title: 'Show only the updated contracts', target: { kind: 'filter' } };
}
