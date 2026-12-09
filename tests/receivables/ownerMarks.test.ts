import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NO_OWNERSHIP, hasGrayOwnerButton, isYours, markYours } from '../../src/lib/receivables/ownerMarks';
import { ownerButtonHtml, ownerNoteHtml } from '../../src/components/receivables/OwnerButton/ownerButton';
import * as copy from '../../src/lib/receivables/copy/ownerActions';

/**
 * Owner marks and the two owner-only buttons on the public check.
 *
 * Releasing a claim and marking a receivable settled each belong to one account. The page used to
 * draw both buttons live for every visitor and leave the refusal to the server. Now the lookup
 * marks what the caller's own account holds, and the page draws the button live for the owner and
 * gray for everyone else. These tests pin the pure rule, the HTML, and the page's use of them.
 * All names and IDs are invented.
 */

const STATUS = {
	id: 'r1', settled: false,
	claims: [{ id: 'claim-a', status: 'active' }, { id: 'claim-b', status: 'active' }, { id: 'claim-c', status: 'discharged' }],
};

describe('markYours (pure)', () => {
	it('a caller that holds nothing gets the very same object back', () => {
		expect(markYours(STATUS, NO_OWNERSHIP)).toBe(STATUS);
		expect(markYours(STATUS, { receivable: false, claimIds: ['a-claim-on-another-record'] })).toBe(STATUS);
	});

	it('the recorder is marked on the receivable, and the claims are left as they were', () => {
		const out = markYours(STATUS, { receivable: true, claimIds: [] });
		expect(out).toEqual({ ...STATUS, yours: true });
		expect(out.claims).toBe(STATUS.claims);
	});

	it('a lender is marked on its own claims only', () => {
		const out = markYours(STATUS, { receivable: false, claimIds: ['claim-b'] });
		expect(out).not.toHaveProperty('yours');
		expect(out.claims).toEqual([STATUS.claims[0], { ...STATUS.claims[1], yours: true }, STATUS.claims[2]]);
	});

	it('an account that recorded the receivable and holds a claim is marked on both', () => {
		const out = markYours(STATUS, { receivable: true, claimIds: ['claim-a'] }) as any;
		expect(out.yours).toBe(true);
		expect(out.claims.map((c: any) => c.yours ?? null)).toEqual([true, null, null]);
	});

	it('never writes a false mark, and never changes the input', () => {
		const before = JSON.stringify(STATUS);
		const out = markYours(STATUS, { receivable: true, claimIds: ['claim-a'] });
		expect(JSON.stringify(out)).not.toContain('"yours":false');
		expect(JSON.stringify(STATUS)).toBe(before);
	});

	it('a status with no claims list (a shape it does not know) is still safe', () => {
		expect(markYours({ id: 'r1' } as any, { receivable: false, claimIds: ['claim-a'] })).toEqual({ id: 'r1' });
		expect(markYours({ id: 'r1' } as any, { receivable: true, claimIds: ['claim-a'] })).toEqual({ id: 'r1', yours: true });
	});
});

describe('isYours', () => {
	it('only the literal true the server set counts', () => {
		expect(isYours({ yours: true })).toBe(true);
		for (const v of [{ yours: 'true' }, { yours: 1 }, { yours: false }, {}, null, undefined, 'yours', true]) expect(isYours(v)).toBe(false);
	});
});

describe('hasGrayOwnerButton', () => {
	it('a stranger sees gray buttons on any record that is not settled', () => {
		expect(hasGrayOwnerButton(STATUS)).toBe(true);
		expect(hasGrayOwnerButton({ settled: false, claims: [] })).toBe(true);
	});
	it('a settled record shows neither button, so nothing is gray', () => {
		expect(hasGrayOwnerButton({ ...STATUS, settled: true })).toBe(false);
	});
	it('the recorder still sees gray Release buttons on other lenders\' standing claims', () => {
		expect(hasGrayOwnerButton({ ...STATUS, yours: true })).toBe(true);
	});
	it('nothing is gray when the caller holds the receivable and every claim still standing', () => {
		const all = { settled: false, yours: true as const, claims: [{ status: 'active', yours: true as const }, { status: 'discharged' }] };
		expect(hasGrayOwnerButton(all)).toBe(false);
		expect(hasGrayOwnerButton({ settled: false, yours: true as const, claims: [] })).toBe(false);
	});
});

describe('ownerButtonHtml', () => {
	it('the owner gets the live button, carrying the attribute the page binds to', () => {
		expect(ownerButtonHtml('discharge', 'claim-a', { yours: true }))
			.toBe('<button class="btn btn-sm" data-discharge="claim-a" type="button">Release</button>');
		expect(ownerButtonHtml('settle', 'r1', { yours: true }))
			.toBe('<button class="btn btn-sm" data-settle="r1" type="button">Mark settled (buyer paid)</button>');
	});

	it('everyone else gets it gray: disabled, titled with the reason, and with nothing to bind to', () => {
		const release = ownerButtonHtml('discharge', 'claim-a', {});
		expect(release).toBe(`<button class="btn btn-sm rcv-owner-btn--off" type="button" disabled title="${copy.RELEASE_NOT_YOURS}">Release</button>`);
		const settle = ownerButtonHtml('settle', 'r1', { yours: 'true' });
		expect(settle).toBe(`<button class="btn btn-sm rcv-owner-btn--off" type="button" disabled title="${copy.SETTLE_NOT_YOURS}">Mark settled (buyer paid)</button>`);
		for (const html of [release, settle]) expect(html).not.toMatch(/data-|claim-a|r1/);
	});

	it('escapes the ID, and renders nothing for an action it does not know', () => {
		expect(ownerButtonHtml('discharge', '"><img src=x>', { yours: true })).toContain('data-discharge="&quot;&gt;&lt;img src=x&gt;"');
		expect(ownerButtonHtml('withdraw' as any, 'r1', { yours: true })).toBe('');
		expect(ownerButtonHtml('constructor' as any, 'r1', { yours: true })).toBe('');
	});
});

describe('ownerNoteHtml', () => {
	it('one line under a record with a gray button, nothing otherwise', () => {
		expect(ownerNoteHtml(STATUS)).toBe(`<p class="rcv-owner-note">${copy.OWNER_ONLY_NOTE}</p>`);
		expect(ownerNoteHtml({ ...STATUS, settled: true })).toBe('');
		expect(ownerNoteHtml({ settled: false, yours: true, claims: [] })).toBe('');
		expect(ownerNoteHtml(null)).toBe('');
	});
});

describe('the wording', () => {
	it('each gray button says who can use it and what to do if that is the visitor', () => {
		expect(copy.RELEASE_NOT_YOURS).toBe('Only the lender who registered this claim can release it. Sign in if that is you.');
		expect(copy.SETTLE_NOT_YOURS).toBe('Only the account that recorded this receivable can mark it settled. Sign in if that is you.');
		expect(copy.OWNER_ONLY_NOTE).toBe('Gray buttons work only for the account that owns the claim or the receivable.');
	});
});

describe('the public check page draws both buttons through the helper', () => {
	const page = readFileSync(fileURLToPath(new URL('../../src/pages/verify/registry.astro', import.meta.url)), 'utf8');
	it('no hand-written Release or Mark settled button is left in the page', () => {
		expect(page).toContain("ownerButtonHtml('discharge', c.id, c)");
		expect(page).toContain("ownerButtonHtml('settle', rcv.id, rcv)");
		expect(page).toContain('ownerNoteHtml(rcv)');
		expect(page).not.toMatch(/<button[^>]*data-(discharge|settle)=/);
	});
	it('on a narrow screen the amount and the button drop under the claim instead of leaving the page', () => {
		// At 375px the amount and Release sat beside the claim and did not wrap: the button ended
		// 84px outside the claim's box and the page scrolled sideways. One rule, phones only.
		const phone = /@media \(max-width: 560px\) \{([^\n]*)\}\n/.exec(page)?.[1] ?? '';
		expect(phone).toContain('.claim:has(> .claim-right) { flex-wrap: wrap; }');
		expect(phone).toContain('.claim-right { margin-left: auto; flex-wrap: wrap; justify-content: flex-end; }');
		// The desktop row is untouched: its own rules carry no wrap.
		expect(page).toContain('.claim-right { display: flex; align-items: center; gap: .6rem; }');
	});
	it('the page still binds its clicks to the live buttons only', () => {
		expect(page).toContain("out.querySelectorAll('[data-discharge]')");
		expect(page).toContain("out.querySelectorAll('[data-settle]')");
	});
});
