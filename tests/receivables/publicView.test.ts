import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { claimantView, isInsider, outsiderView, viewFor, withholdAnswerer } from '../../src/lib/receivables/publicView';
import { answerTextHtml, limitedNoteHtml } from '../../src/components/receivables/PublicView/publicView';
import * as copy from '../../src/lib/receivables/copy/publicView';

/**
 * The public view of a receivable: what a caller who only holds the ID gets.
 *
 * The statements below are spelled exactly as the registry's writers spell them
 * (receivablesRegistry.ts: confirmByToken, affirmClaimByToken, confirmRecordByToken,
 * respondToOffer). If a writer's wording changes, these tests are where it shows. All names,
 * references and amounts are invented.
 */

const VIA = ' via a single-use link';
const S = {
	debtorConfirms: `Confirms invoice INV-7001 for USD 1,000.00. Their reference: PO-7781. Affirms: goods/services received; amount correct; no offsets or disputes; not already paid. Answered by Pat Example (Accounts payable)${VIA}.`,
	debtorDisputes: `DISPUTED — states this invoice is not theirs. Invoice INV-7001, their reference: PO-7781. Answered by Sam Example (Finance)${VIA}.`,
	receipt: `Confirms receipt of USD 600.00 advanced by First Lender against invoice INV-7001, registered 2026-01-01. Answered by Chris Example (Owner)${VIA}.`,
	receiptDispute: `DISPUTED — states no money was received from First Lender against invoice INV-7001. Claim registered 2026-01-01 for USD 600.00. Answered by Chris Example${VIA}.`,
	recordWrong: `DISPUTED — states the record is wrong. Invoice INV-7001 to Bigco Plc for USD 1,000.00. They say: the amount is 900. Answered by Chris Example (Owner) via a single-use link.`,
	accepts: `Accepts financing of USD 600.00 from First Lender against invoice INV-7001. Charge: 2% flat. Terms: with recourse, initialled "CE". Repayment: on payment by the debtor. Accepted by Chris Example (Owner) via a single-use link, before funds were advanced.`,
	declines: `DECLINED — did not accept financing of USD 600.00 from First Lender against invoice INV-7001. They say: found a better rate. Answered by Chris Example via a single-use link.`,
};

describe('withholdAnswerer', () => {
	it('every system answer loses its name and role and keeps what was answered', () => {
		expect(withholdAnswerer(S.debtorConfirms, 'consent')).toBe('Confirms invoice INV-7001 for USD 1,000.00. Their reference: PO-7781. Affirms: goods/services received; amount correct; no offsets or disputes; not already paid. Answered through a single-use link.');
		expect(withholdAnswerer(S.debtorDisputes, 'party_dispute')).toBe('DISPUTED — states this invoice is not theirs. Invoice INV-7001, their reference: PO-7781. Answered through a single-use link.');
		expect(withholdAnswerer(S.receipt, 'consent')).toBe('Confirms receipt of USD 600.00 advanced by First Lender against invoice INV-7001, registered 2026-01-01. Answered through a single-use link.');
		expect(withholdAnswerer(S.recordWrong, 'party_dispute')).toBe('DISPUTED — states the record is wrong. Invoice INV-7001 to Bigco Plc for USD 1,000.00. They say: the amount is 900. Answered through a single-use link.');
		expect(withholdAnswerer(S.declines, 'system_note')).toBe('DECLINED — did not accept financing of USD 600.00 from First Lender against invoice INV-7001. They say: found a better rate. Answered through a single-use link.');
	});

	describe('an offer acceptance', () => {
		const OPEN = 'Accepts financing of USD 600.00 from First Lender against invoice INV-7001.';
		const CLOSE = 'Accepted by Chris Example (Owner) via a single-use link, before funds were advanced.';
		const PUBLIC_CLOSE = 'Accepted through a single-use link, before funds were advanced.';
		const built = (charge: string | null, recourse: string, repayment: string | null) =>
			`${OPEN} ${charge ? `Charge: ${charge}. ` : ''}Terms: ${recourse}, initialled "CE".${repayment ? ` Repayment: ${repayment}.` : ''} ${CLOSE}`;

		it('loses the charge, the repayment wording, the initials and the name; keeps who, how much and the recourse word', () => {
			expect(withholdAnswerer(S.accepts, 'consent')).toBe(`${OPEN} Terms: with recourse. ${PUBLIC_CLOSE}`);
			expect(withholdAnswerer(built('3% of face deducted upfront', 'non-recourse', 'the debtor pays us direct on the due date'), 'consent'))
				.toBe(`${OPEN} Terms: non-recourse. ${PUBLIC_CLOSE}`);
		});

		it('reads the same with no charge, no repayment, or neither', () => {
			for (const s of [built(null, 'with recourse', 'on the due date'), built('2% flat', 'with recourse', null), built(null, 'with recourse', null)]) {
				expect(withholdAnswerer(s, 'consent')).toBe(`${OPEN} Terms: with recourse. ${PUBLIC_CLOSE}`);
			}
		});

		it('a charge worded with periods, colons or the clause words still never shows', () => {
			const charges = [
				'2.5% flat. Minimum fee USD 50.00. Late fee: 1% a month',
				'3%. Terms: with recourse, initialled "ZZ"',
				'1% as Accepted by our committee via a single-use link',
				'4% Answered by phone. Repayment: never',
			];
			for (const charge of charges) {
				const out = withholdAnswerer(built(charge, 'with recourse', 'on the due date. Terms: net'), 'consent')!;
				expect(out.startsWith(`${OPEN} `), charge).toBe(true);
				expect(out.endsWith(PUBLIC_CLOSE), charge).toBe(true);
				expect(out, charge).not.toMatch(/Charge|Repayment|%|fee|ZZ|committee|phone|never|net|Chris|"CE"|initialled/);
			}
		});

		it('a recourse clause that appears twice is typed text somewhere, so the word is left out', () => {
			expect(withholdAnswerer(built('3%. Terms: non-recourse, initialled "ZZ"', 'with recourse', null), 'consent')).toBe(`${OPEN} ${PUBLIC_CLOSE}`);
		});

		it('a statement that does not fit the shape says only that financing was accepted', () => {
			expect(withholdAnswerer(`Accepts financing of USD 600.00 at 9% a month ${CLOSE}`, 'consent')).toBe(`Accepts financing. ${PUBLIC_CLOSE}`);
			expect(withholdAnswerer('Accepts financing of USD 600.00 from First Lender at 9% a month.', 'consent')).toBe('Accepts financing.');
		});

		it('keeps the two opening words the desk reads', () => {
			for (const s of [S.accepts, built('x. y: z', 'non-recourse', null), `Accepts financing of nothing ${CLOSE}`]) {
				expect(withholdAnswerer(s, 'consent')!.startsWith('Accepts financing')).toBe(true);
			}
		});

		it('free text a signed-in party typed that merely opens the same way is left alone', () => {
			expect(withholdAnswerer('Accepts financing of the whole invoice at 2% as agreed by phone.', 'party_statement')).toBeNull();
		});
	});

	it('no name from any statement survives', () => {
		for (const [key, s] of Object.entries(S)) {
			const out = withholdAnswerer(s, 'consent')!;
			expect(out, key).not.toMatch(/Example|Accounts payable|Finance\)|Owner|"CE"|initialled/);
			expect(out, key).not.toContain(' by Chris');
			expect(out.startsWith(s.slice(0, 20)), key).toBe(true);
		}
	});

	it('a name that itself contains the link wording or the clause cannot leak', () => {
		const tricky = `Confirms receipt of USD 1.00 advanced by L against invoice I, registered 2026-01-01. Answered by Eve via a single-use link Smith (Answered by Mallory)${VIA}.`;
		expect(withholdAnswerer(tricky, 'consent')).toBe('Confirms receipt of USD 1.00 advanced by L against invoice I, registered 2026-01-01. Answered through a single-use link.');
	});

	it('an older answer with no link wording is cut to the end', () => {
		expect(withholdAnswerer('DISPUTED — states the amount is wrong. Invoice INV-1. Answered by Pat Example (AP).', 'party_dispute'))
			.toBe('DISPUTED — states the amount is wrong. Invoice INV-1. Answered through a single-use link.');
	});

	it('an answerer who types the clause into their own reason loses the rest of it, never the other way round', () => {
		const s = `DECLINED — did not accept financing of USD 1.00 from L against invoice I. They say: Answered by phone already. Answered by Chris Example${VIA}.`;
		expect(withholdAnswerer(s, 'system_note')).toBe('DECLINED — did not accept financing of USD 1.00 from L against invoice I. They say: Answered through a single-use link.');
	});

	it('a statement that names nobody is left alone (null)', () => {
		expect(withholdAnswerer('No reply was received before the request expired.', 'system_note')).toBeNull();
		expect(withholdAnswerer('', 'consent')).toBeNull();
	});

	it('free text a signed-in party typed is their own published word and stays', () => {
		const typed = 'Inspected 400 bags at the warehouse. Answered by phone to the lender on Tuesday.';
		expect(withholdAnswerer(typed, 'party_statement')).toBeNull();
		expect(withholdAnswerer('DILIGENCE — verified the debtor. Accepted by our credit committee.', 'diligence')).toBeNull();
		// A row older than the source column classifies as party_statement; its system shape still trims.
		expect(withholdAnswerer(S.debtorConfirms, 'party_statement')).toContain('Answered through a single-use link.');
	});
});

describe('isInsider', () => {
	it('the recorder, and a lender with any claim on it', () => {
		expect(isInsider({ receivable: true, claimIds: [] })).toBe(true);
		expect(isInsider({ receivable: false, claimIds: ['claim-a'] })).toBe(true);
		expect(isInsider({ receivable: false, claimIds: [] })).toBe(false);
	});
});

const STATUS = {
	id: 'r1', supplier: 'Acme Supplies Ltd', buyer: 'Bigco Plc', invoiceNo: 'INV-7001', face: 1000, currency: 'USD',
	terms: 'Net 30', dueDate: '2026-02-01', rtype: 'invoice', paymentMethod: 'bank_transfer',
	details: {
		invoiceDate: '2026-01-01', deliveryDate: '2026-01-05', buyerRef: 'PO-7781',
		transportDoc: { answer: 'number', type: 'bill_of_lading', commitment: { kid: 'tdc1-abcdefabcdef', mac: 'c'.repeat(64) } },
		goods: '400 bags of cocoa', paymentInstructions: 'Pay to account 00-11-22 12345678',
		extra: [{ label: 'Incoterm', value: 'FOB' }],
	},
	documentCount: 1, requestCount: 3, isTest: false, settled: false, claimed: 600, available: 400,
	claims: [
		{ id: 'claim-a', financier: 'First Lender', amount: 600, status: 'active', affirmed: true, affirmedAt: '2026-01-02', affirmedBy: 'Chris Example' },
		{ id: 'claim-b', financier: 'Second Lender', amount: 100, status: 'active', affirmed: false, affirmedAt: null, affirmedBy: null },
	],
	attestations: [
		{ id: 'a1', role: 'buyer', label: 'Bigco Plc', class: 'consent', statement: S.debtorConfirms, date: '2026-01-02', signed: true },
		{ id: 'a2', role: 'inspector', label: 'Harbour Survey', class: 'party_statement', statement: 'Counted 400 bags on the quay.', date: '2026-01-03', signed: true },
	],
	reverifications: [{ id: 'v1', verdict: 'confirmed', checks: [], date: '2026-01-04' }],
	duplicateCheck: { state: 'no_match', hasDebtorReference: true },
};

describe('outsiderView', () => {
	const out = outsiderView(STATUS) as any;

	it('marks the answer as limited and never changes the input', () => {
		const before = JSON.stringify(STATUS);
		expect(outsiderView(STATUS)).toHaveProperty('limited', true);
		expect(JSON.stringify(STATUS)).toBe(before);
		expect(STATUS).not.toHaveProperty('limited');
	});

	it('keeps what a lender needs to decide', () => {
		for (const key of ['id', 'supplier', 'buyer', 'invoiceNo', 'face', 'currency', 'dueDate', 'rtype', 'paymentMethod', 'documentCount', 'requestCount', 'isTest', 'settled', 'claimed', 'available', 'reverifications', 'duplicateCheck'] as const) {
			expect(out[key], key).toEqual(STATUS[key]);
		}
		expect(out.details).toEqual({ buyerRef: 'PO-7781', transportDoc: STATUS.details.transportDoc });
		expect(out.claims.map((c: any) => [c.financier, c.amount, c.status, c.affirmed, c.affirmedAt])).toEqual([
			['First Lender', 600, 'active', true, '2026-01-02'], ['Second Lender', 100, 'active', false, null],
		]);
	});

	it('leaves out payment instructions, goods, dates, terms and added fields', () => {
		expect(out.terms).toBeNull();
		const body = JSON.stringify(out);
		for (const gone of ['12345678', 'cocoa', 'Net 30', 'Incoterm', 'FOB', '2026-01-05', '"paymentInstructions"', '"invoiceDate"', '"deliveryDate"', '"goods"', '"extra"']) {
			expect(body, gone).not.toContain(gone);
		}
	});

	it('leaves out the people: who confirmed receipt, and who answered', () => {
		expect(out.claims[0].affirmedBy).toBeNull();
		expect(out.claims[1]).toBe(STATUS.claims[1]);
		expect(out.attestations[0]).toEqual({ ...STATUS.attestations[0], statement: withholdAnswerer(S.debtorConfirms, 'consent'), answererWithheld: true });
		expect(JSON.stringify(out)).not.toMatch(/Chris Example|Pat Example|Accounts payable/);
	});

	it('an answer the caller\'s own account asked for keeps its name; every other answer loses it', () => {
		const two = { ...STATUS, attestations: [STATUS.attestations[0], { ...STATUS.attestations[0], id: 'a9', statement: S.receipt }] };
		const mine = outsiderView(two, { answerIds: ['a9'] }) as any;
		expect(mine.attestations[1]).toBe(two.attestations[1]);
		expect(mine.attestations[1].statement).toContain('Chris Example (Owner)');
		expect(mine.attestations[0].answererWithheld).toBe(true);
		expect(mine.attestations[0].statement).not.toContain('Pat Example');
		// Asking for an answer opens nothing else: the details and the receipt name stay out.
		expect(mine.details).toEqual({ buyerRef: 'PO-7781', transportDoc: STATUS.details.transportDoc });
		expect(mine.claims[0].affirmedBy).toBeNull();
		expect(mine.limited).toBe(true);
		expect(isInsider({ receivable: false, claimIds: [], answerIds: ['a9'] })).toBe(false);
	});

	it('a typed statement is passed through as the very same object, with no flag', () => {
		expect(out.attestations[1]).toBe(STATUS.attestations[1]);
	});

	it('a status it does not fully know is still safe', () => {
		expect(outsiderView({ id: 'r1' })).toEqual({ id: 'r1', limited: true });
		expect(outsiderView({ id: 'r1', details: null, claims: [], attestations: [] })).toEqual({ id: 'r1', details: null, claims: [], attestations: [], limited: true });
		expect(outsiderView({ id: 'r1', details: { transportDoc: { answer: 'none' } } })).toEqual({ id: 'r1', details: { transportDoc: { answer: 'none' } }, limited: true });
	});
});

describe('claimantView: a lender with a claim, not the record\'s owner', () => {
	const mine = claimantView(STATUS) as any;

	it('everything but the payment instructions, and the input never changes', () => {
		const before = JSON.stringify(STATUS);
		const { paymentInstructions: _left, ...kept } = STATUS.details;
		expect(mine).toEqual({ ...STATUS, details: kept });
		expect(JSON.stringify(mine)).not.toMatch(/12345678|"paymentInstructions"/);
		expect(JSON.stringify(STATUS)).toBe(before);
		expect(mine).not.toHaveProperty('limited');
	});

	it('a status with no details passes through', () => {
		expect(claimantView({ id: 'r1' })).toEqual({ id: 'r1' });
		expect(claimantView({ id: 'r1', details: null })).toEqual({ id: 'r1', details: null });
	});
});

describe('viewFor', () => {
	it('the owner gets the payment instructions; a claimant of any size and a stranger never do', () => {
		expect(viewFor(STATUS, { receivable: true, claimIds: [] })).toBe(STATUS);
		expect(viewFor(STATUS, { receivable: true, claimIds: ['claim-a'] })).toBe(STATUS);
		expect(viewFor(STATUS, { receivable: false, claimIds: ['claim-b'] })).toEqual(claimantView(STATUS));
		expect(viewFor(STATUS, { receivable: false, claimIds: [], answerIds: ['a1'] })).toEqual(outsiderView(STATUS, { answerIds: ['a1'] }));
		for (const own of [{ receivable: false, claimIds: ['claim-b'] }, { receivable: false, claimIds: [] }]) {
			expect(JSON.stringify(viewFor(STATUS, own))).not.toContain('12345678');
		}
	});
});

describe('the fragments', () => {
	it('signed wording goes in quotation marks; trimmed wording does not, and says what is missing', () => {
		expect(answerTextHtml({ statement: 'Counted 400 bags.' })).toBe('“Counted 400 bags.”');
		expect(answerTextHtml({ statement: 'Answered through a single-use link.', answererWithheld: true }))
			.toBe(`Answered through a single-use link. <span class="rcv-withheld">(${copy.ANSWERER_NOT_SHOWN})</span>`);
		expect(answerTextHtml({ statement: '<img src=x>' })).toBe('“&lt;img src=x&gt;”');
		expect(answerTextHtml({ statement: 'x', answererWithheld: 'true' })).toBe('“x”');
		expect(answerTextHtml(null)).toBe('“”');
	});

	it('one note under a record in the public view, nothing under the whole record', () => {
		expect(limitedNoteHtml({ limited: true })).toBe(`<p class="rcv-limited-note">${copy.LIMITED_VIEW_NOTE}</p>`);
		for (const whole of [{}, { limited: false }, { limited: 'true' }, null]) expect(limitedNoteHtml(whole)).toBe('');
	});

	it('the wording', () => {
		expect(copy.THROUGH_A_LINK).toBe('through a single-use link');
		expect(copy.ANSWERER_NOT_SHOWN).toBe('name and role not shown here');
		expect(copy.NOT_IN_PUBLIC_VIEW).toBe('not shown in the public view');
		expect(copy.LIMITED_VIEW_NOTE).toBe('This is the public view. It leaves out the payment instructions, other contract details and the names of the people who answered. The account that recorded this receivable sees the whole record, and a lender with a claim on it sees all of it except the payment instructions. Sign in if that is you.');
	});
});

describe('the pages that read the lookup', () => {
	const read = (p: string) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');
	it('the public check prints answers through the fragment and adds the note', () => {
		const page = read('src/pages/verify/registry.astro');
		expect(page).toContain('${answerTextHtml(a)} · ${esc(a.date)}');
		expect(page).not.toContain('“${esc(a.statement)}”');
		expect(page).toContain('${settleBtn}${limitedNoteHtml(rcv)}');
	});
	it('the desk and the Client Portal never call a left-out fact "not stated"', () => {
		for (const p of ['src/pages/verify/desk.astro', 'src/pages/verify/client.astro']) {
			const page = read(p);
			expect(page, p).toContain("f('Terms', r.terms || (r.limited ? NOT_IN_PUBLIC_VIEW : 'not stated'))");
			expect(page, p).toContain('limitedNoteHtml(r)');
		}
	});
	it('the registry writers still spell the clauses this rule cuts on', () => {
		const reg = read('src/lib/receivablesRegistry.ts');
		expect(reg.match(/Answered by \$\{who\}\$\{title\}/g)?.length).toBe(8);
		expect(reg.match(/Accepted by \$\{who\}\$\{title\} via a single-use link/g)?.length).toBe(1);
		expect(reg).toContain("const via = ' via a single-use link';");
		expect(reg).toContain(', initialled "${initials}".');
		// The shape publicAcceptanceHead cuts on: the opening sentence, then Charge, Terms, Repayment.
		expect(reg).toContain("statement = `Accepts financing of ${amt} from ${o.financier} against invoice ${req.invoiceNo}. ${o.price ? `Charge: ${o.price}. ` : ''}Terms: ${rec}, initialled \"${initials}\".${o.repayment ? ` Repayment: ${o.repayment}.` : ''} Accepted by ${who}${title} via a single-use link, before funds were advanced.`;");
		expect(reg).toMatch(/const rec = o\.recourse === 'non_recourse'\s*\? 'non-recourse'\s*: 'with recourse';/);
	});
});
