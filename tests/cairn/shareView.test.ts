import { describe, it, expect } from 'vitest';
import { shareCoverage, shareCreateError, shareFilesInScope } from '../../src/lib/cairn/shareView';

/**
 * src/lib/cairn/shareView.ts: which files a new download link can name, and how the desk describes
 * what an existing link covers. Pure. Invented data throughout.
 */

const doc = (id: string, milestoneId: string, purgedAt: string | null = null) => ({ id, milestoneId, purgedAt });

describe('shareFilesInScope', () => {
	const docs = [doc('a1', 'ms-a'), doc('a2', 'ms-a', '2026-10-01 00:00:00'), doc('b', 'ms-b')];

	it('the whole project: every live file', () => {
		expect(shareFilesInScope(docs, null).map((d) => d.id)).toEqual(['a1', 'b']);
	});

	it('one milestone: its live files only', () => {
		expect(shareFilesInScope(docs, 'ms-a').map((d) => d.id)).toEqual(['a1']);
		expect(shareFilesInScope(docs, 'ms-none')).toEqual([]);
	});
});

describe('shareCoverage', () => {
	it('names the scope, and the file count or all files', () => {
		expect(shareCoverage({ milestoneTitle: null, documentCount: null })).toBe('Whole project · all files');
		expect(shareCoverage({ milestoneTitle: 'Roof', documentCount: null })).toBe('One milestone: Roof · all files');
		expect(shareCoverage({ milestoneTitle: null, documentCount: 1 })).toBe('Whole project · 1 file');
		expect(shareCoverage({ milestoneTitle: 'Roof', documentCount: 3 })).toBe('One milestone: Roof · 3 files');
	});
});

describe('shareCreateError', () => {
	it('passes the server’s plain message through, or falls back', () => {
		expect(shareCreateError({ message: 'Choose at least one file for the link.' })).toBe('Choose at least one file for the link.');
		expect(shareCreateError({})).toBe('The link could not be made.');
		expect(shareCreateError(null)).toBe('The link could not be made.');
	});
});
