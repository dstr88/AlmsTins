/**
 * How the milestone desk offers and describes download links. A link covers the whole project or
 * one milestone, and may name its files: then it opens those files only, and a file added later is
 * not on it. Pure.
 */

/** The file fields the desk needs here (a subset of CairnDocMeta). */
export interface ShareDoc {
	id: string;
	milestoneId: string;
	purgedAt: string | null;
}

/** The link fields the desk needs here (a subset of ShareLinkSummary). */
export interface ShareLinkView {
	milestoneTitle: string | null;
	documentCount: number | null;
}

/** The live files a new link could name: the whole project's, or one milestone's. */
export function shareFilesInScope<T extends ShareDoc>(docs: T[], milestoneId: string | null): T[] {
	return docs.filter((d) => !d.purgedAt && (milestoneId == null || d.milestoneId === milestoneId));
}

/** What a link covers, for the owner's list: "Whole project · 3 files", "One milestone: Roof · all files". */
export function shareCoverage(link: ShareLinkView): string {
	const scope = link.milestoneTitle ? `One milestone: ${link.milestoneTitle}` : 'Whole project';
	const files = link.documentCount == null
		? 'all files'
		: `${link.documentCount} file${link.documentCount === 1 ? '' : 's'}`;
	return `${scope} · ${files}`;
}

/** The note when a link could not be made: the server's plain message, or a general one. */
export function shareCreateError(res: { message?: unknown } | null | undefined): string {
	const m = res?.message;
	return typeof m === 'string' && m.trim() ? m : 'The link could not be made.';
}
