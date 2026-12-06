import { describe, it, expect } from 'vitest';
import { updatesBanner } from '../../src/lib/receivables/updatesBanner';

describe('the desk updates banner', () => {
	it('says nothing when no contract has an unseen update', () => {
		expect(updatesBanner([{ id: 'a' }, { id: 'b', updated: false }])).toBeNull();
		expect(updatesBanner([])).toBeNull();
	});

	it('one update: the link opens that contract', () => {
		const b = updatesBanner([{ id: 'a' }, { id: 'b', updated: true }]);
		expect(b).toEqual({
			count: 1, linkText: '1 update',
			rest: ' to your contracts. Bold rows are new since you last looked.',
			title: 'Open this contract', target: { kind: 'open', id: 'b' },
		});
	});

	it('several updates: the link turns on the Updated only filter', () => {
		const b = updatesBanner([{ id: 'a', updated: true }, { id: 'b', updated: true }, { id: 'c', updated: true }]);
		expect(b?.linkText).toBe('3 updates');
		expect(b?.target).toEqual({ kind: 'filter' });
		expect(b?.title).toBe('Show only the updated contracts');
	});
});
