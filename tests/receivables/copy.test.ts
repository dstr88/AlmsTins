import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RESERVED_STATEMENT_PREFIXES, hasReservedPrefix } from '../../src/lib/receivables/attestationClass';
import * as attestCopy from '../../src/lib/receivables/copy/attest';
import * as statusPillCopy from '../../src/lib/receivables/copy/statusPill';
import * as anchorCopy from '../../src/lib/receivables/copy/anchor';
import * as clipboardCopy from '../../src/lib/receivables/copy/clipboard';
import * as claimCopy from '../../src/lib/receivables/copy/claim';
import * as withdrawnCopy from '../../src/lib/receivables/copy/withdrawn';
import * as claimRecheckCopy from '../../src/lib/receivables/copy/claimRecheck';
import * as duplicateCopy from '../../src/lib/receivables/copy/duplicate';
import * as seenBeforeCopy from '../../src/lib/receivables/copy/seenBefore';
import * as agingCopy from '../../src/lib/receivables/copy/aging';
import * as noticesCopy from '../../src/lib/receivables/copy/notices';
import * as planCopy from '../../src/lib/receivables/copy/plan';
import * as confirmRetiredCopy from '../../src/lib/receivables/copy/confirmRetired';
import * as transportDocCopy from '../../src/lib/receivables/copy/transportDoc';
import * as ownerActionsCopy from '../../src/lib/receivables/copy/ownerActions';
import * as publicViewCopy from '../../src/lib/receivables/copy/publicView';
import { BRIGHT_LINE_RULES, brightLineViolations } from '../helpers/brightLineWording';
import { TERMS } from '../../src/lib/verifyTerms';

/**
 * Receivables copy (src/lib/receivables/copy/*) against the shared bright-line helper, plus a
 * canary per rule so a broken pattern cannot pass everything silently. Strings nested in objects
 * and arrays (the per-page copy sets, the diligence methods) are walked and checked too.
 */

const COPY_MODULES: Record<string, Record<string, unknown>> = {
	attest: attestCopy,
	statusPill: statusPillCopy,
	anchor: anchorCopy,
	clipboard: clipboardCopy,
	claim: claimCopy,
	withdrawn: withdrawnCopy,
	duplicate: duplicateCopy,
	claimRecheck: claimRecheckCopy,
	seenBefore: seenBeforeCopy,
	aging: agingCopy,
	notices: noticesCopy,
	plan: planCopy,
	confirmRetired: confirmRetiredCopy,
	ownerActions: ownerActionsCopy,
	publicView: publicViewCopy,
	transportDoc: transportDocCopy,
};

/** Every string in a copy value, with its path. null (a "show nothing" slot) is skipped. */
function* copyStrings(path: string, value: unknown): Generator<[string, string]> {
	if (value === null) return;
	if (typeof value === 'string') { yield [path, value]; return; }
	if (Array.isArray(value)) {
		for (let i = 0; i < value.length; i++) yield* copyStrings(`${path}[${i}]`, value[i]);
		return;
	}
	if (typeof value === 'object') {
		for (const [k, v] of Object.entries(value as Record<string, unknown>)) yield* copyStrings(`${path}.${k}`, v);
	}
}

function stringsOf(mods: readonly string[]): Array<[string, string]> {
	const out: Array<[string, string]> = [];
	for (const mod of mods) {
		for (const [name, value] of Object.entries(COPY_MODULES[mod])) out.push(...copyStrings(`copy/${mod}.${name}`, value));
	}
	return out;
}

const ALL_STRINGS = stringsOf(Object.keys(COPY_MODULES));

describe('receivables copy keeps to the bright lines', () => {
	for (const [path, value] of ALL_STRINGS) {
		it(path, () => {
			expect(brightLineViolations(value)).toEqual([]);
		});
	}

	it('the walker sees the nested strings', () => {
		const paths = ALL_STRINGS.map(([p]) => p);
		expect(paths).toContain('copy/anchor.ANCHOR_AFTER_WRITE.registry.unreachable');
		expect(paths).toContain('copy/claim.CLAIM_COPY_DESK.sessionEnded.link');
		expect(paths).toContain('copy/claim.DILIGENCE_METHODS[3][1]');
		expect(paths).not.toContain('copy/anchor.ANCHOR_AFTER_WRITE.desk.unreachable');
	});

	it('every copy export is a string, an array or a plain object, down to string or null leaves', () => {
		const isPlain = (v: unknown) => {
			const proto = Object.getPrototypeOf(v);
			return proto === Object.prototype || proto === null;
		};
		const check = (path: string, value: unknown, top: boolean) => {
			if (typeof value === 'string') return;
			if (value === null && !top) return;
			if (Array.isArray(value)) { value.forEach((v, i) => check(`${path}[${i}]`, v, false)); return; }
			expect(typeof value === 'object' && value !== null && isPlain(value), `${path} is ${typeof value}`).toBe(true);
			for (const [k, v] of Object.entries(value as Record<string, unknown>)) check(`${path}.${k}`, v, false);
		};
		for (const [mod, exports] of Object.entries(COPY_MODULES)) {
			for (const [name, value] of Object.entries(exports)) check(`copy/${mod}.${name}`, value, true);
		}
	});

	it('the reserved_prefix message names every reserved word and passes its own check', () => {
		const msg = attestCopy.RESERVED_PREFIX_MESSAGE;
		for (const p of RESERVED_STATEMENT_PREFIXES) expect(msg).toContain(p.split(' ')[0]);
		// The message quotes the words in capitals mid-sentence; it never opens with one.
		expect(hasReservedPrefix(msg)).toBe(false);
	});
});

describe('claim, status pill, withdrawn, duplicate and seen-before copy never refuses, rejects, blocks or denies', () => {
	// Stricter than the shared lending rule: no form of these words at all in the claim flow or
	// the pill. The anchor module is left out on purpose ("pending a block" is a Bitcoin block).
	const CLAIM_BAN = /\b(refus|reject|block|den(y|ied))\w*/i;

	for (const [path, value] of stringsOf(['claim', 'statusPill', 'withdrawn', 'duplicate', 'seenBefore', 'aging', 'notices', 'transportDoc'])) {
		it(path, () => {
			expect(value.match(CLAIM_BAN)?.[0] ?? null).toBeNull();
		});
	}

	for (const canary of [
		'Refused. This would be a duplicate.',
		'The write was rejected before any money moved.',
		'a claim over the unencumbered headroom is blocked',
		'the registry refuses it',
	]) {
		it(`canary: ${canary}`, () => {
			expect(CLAIM_BAN.test(canary)).toBe(true);
		});
	}
});

describe('S2 withdrawn copy', () => {
	for (const [path, value] of stringsOf(['withdrawn'])) {
		it(`${path}: no em dash`, () => {
			expect(value).not.toContain('—');
		});
	}
});

describe('aging copy (A1)', () => {
	it('the lapse wording is about the record, never the loan or the lender\'s rights', () => {
		expect(agingCopy.LAPSED_LINE).toBe('lapsed — record not maintained');
		for (const line of [agingCopy.LAPSED_LINE, agingCopy.LAPSED_NOT_COUNTED, agingCopy.AGING_STATE_LABELS.lapsed]) {
			// "Abandoned" reads as a statement about the lender's legal rights to the debt; the copy
			// speaks only about the record. Nothing adjudicates the loan, the debt or who may collect.
			expect(line).not.toMatch(/abandon/i);
			expect(line).not.toMatch(/\b(loan|debt)\b.*\b(void|forfeit|waiv|expire|lost)/i);
			expect(line).not.toMatch(/\b(void|forfeit|waiv)\w*/i);
		}
	});

	it('the extension frame keeps the reason about the deal, not the debtor', () => {
		expect(agingCopy.EXTENSION_REASON_FRAME).toContain('about the deal, not the debtor');
	});

	it('every aging state has a label', () => {
		expect(Object.keys(agingCopy.AGING_STATE_LABELS).sort()).toEqual(
			['active', 'due_in_grace', 'lapsed', 'no_promised_date', 'past_due_not_updated', 'settled'],
		);
	});
});

describe('aging copy (A2: the lender UI)', () => {
	it('every aging state has a hover line, and the lapsed one is the not-counted line (revival included)', () => {
		expect(Object.keys(agingCopy.AGING_STATE_TITLES).sort()).toEqual(
			['active', 'due_in_grace', 'lapsed', 'no_promised_date', 'past_due_not_updated', 'settled'],
		);
		expect(agingCopy.AGING_STATE_TITLES.lapsed).toBe(agingCopy.LAPSED_NOT_COUNTED);
		expect(agingCopy.AGING_STATE_TITLES.lapsed).toContain('counts it again');
	});

	it('the three one-click updates are named as the plan wrote them', () => {
		expect(agingCopy.ACTION_SETTLED).toBe('Settled');
		expect(agingCopy.ACTION_EXTEND).toBe('Extend');
		expect(agingCopy.ACTION_UNPAID).toBe('Unpaid');
	});

	it('the unpaid panel keeps the flag as the signal and the reasons off the public status', () => {
		expect(agingCopy.UNPAID_BODY).toContain('The flag is the signal');
		expect(agingCopy.UNPAID_BODY).toContain('off the public status');
	});

	it('the demo line mirrors the registry page\'s existing wording', () => {
		expect(agingCopy.STATUS_DEMO).toBe('Demo accounts are read-only for this action.');
	});

	it('the client keep-the-ID block says what holding the ID means', () => {
		expect(agingCopy.CLIENT_ID_HEADING).toBe('Your receivable ID');
		expect(agingCopy.CLIENT_ID_KEEP).toMatch(/^Keep this ID\./);
		expect(agingCopy.CLIENT_ID_KEEP).toContain('Anyone holding the ID can look the record up');
	});
});

describe('aging copy (A3: relying-party surfaces)', () => {
	const A3_LINES = [
		agingCopy.FRESHNESS_DETAIL_PAST_DUE, agingCopy.FRESHNESS_DETAIL_PAST_DUE_UNDATED,
		agingCopy.FRESHNESS_DETAIL_LAPSED, agingCopy.FRESHNESS_DETAIL_NO_DATE,
		agingCopy.FRESHNESS_NOT_UPDATED_FOR, agingCopy.FRESHNESS_NOT_UPDATED_SINCE,
		agingCopy.LAPSED_PUBLIC_LINE, seenBeforeCopy.SEEN_BEFORE_STALE_PREFIX,
	];

	it('the freshness story is actor-voiced: the lender by role and duration, never a name or a default', () => {
		for (const line of [
			agingCopy.FRESHNESS_DETAIL_PAST_DUE, agingCopy.FRESHNESS_DETAIL_PAST_DUE_UNDATED,
			agingCopy.FRESHNESS_NOT_UPDATED_FOR, agingCopy.FRESHNESS_NOT_UPDATED_SINCE,
			seenBeforeCopy.SEEN_BEFORE_STALE_PREFIX,
		]) {
			expect(line).toMatch(/not (been )?updated by its (lender|financier)/);
		}
		for (const line of A3_LINES) {
			// Never an accusation of default, delinquency or the debt's standing — the words are
			// about the record. "abandoned" reads as a statement about the lender's rights (D7).
			expect(line).not.toMatch(/\b(default\w*|delinquen\w*|abandon\w*|bad debt|write.?off|insolven\w*)\b/i);
		}
	});

	it('the verify-now check is named and its lines read as the plan wrote them', () => {
		expect(agingCopy.FRESHNESS_CHECK_LABEL).toBe('Record freshness');
		expect(agingCopy.FRESHNESS_DETAIL_PAST_DUE).toContain('{day}');
		expect(agingCopy.FRESHNESS_DETAIL_PAST_DUE).toContain('Revalidate before relying on it.');
		expect(agingCopy.FRESHNESS_NOT_UPDATED_FOR).toContain('{duration}');
		expect(agingCopy.FRESHNESS_NOT_UPDATED_SINCE).toContain('{day}');
		expect(agingCopy.FRESHNESS_DETAIL_GRACE).toContain('still counts in full');
	});

	it('a lapsed claim shown to an ID-holder reads as the lapse line, with the revival in the same breath', () => {
		for (const line of [agingCopy.LAPSED_PUBLIC_LINE, agingCopy.FRESHNESS_DETAIL_LAPSED]) {
			expect(line).toContain(agingCopy.LAPSED_LINE);
			expect(line).toContain('no longer counted');
			expect(line).toContain('counts it again');
		}
	});

	it('the seen-before story line opens on the record and carries no em dash', () => {
		expect(seenBeforeCopy.SEEN_BEFORE_STALE_PREFIX).toMatch(/^Recorded as financed; past its promised date/);
		expect(seenBeforeCopy.SEEN_BEFORE_STALE_PREFIX.endsWith('since ')).toBe(true);
	});

	it('no reputation, score or tally wording anywhere in the aging module', () => {
		for (const [path, value] of stringsOf(['aging'])) {
			expect(value.match(/\b(score\w*|reputation|rating\w*|track record|N others|other records like)\b/i)?.[0] ?? null, path).toBeNull();
		}
	});
});

describe('aging-notice copy (A4 / D8)', () => {
	const ALL_NOTICE_STRINGS = stringsOf(['notices']);

	it('subjects are generic: no identifiers, no placeholders, no figures', () => {
		for (const s of [noticesCopy.NOTICE_SUBJECT_LENDER, noticesCopy.NOTICE_SUBJECT_CLIENT]) {
			expect(s).not.toMatch(/[{}\d]/);
			expect(s).not.toMatch(/INV/);
		}
	});

	it('no template has a slot for a party name — the identifier block is figures and dates only', () => {
		for (const [path, value] of ALL_NOTICE_STRINGS) {
			expect(value.match(/\{(buyer|debtor|supplier|name|label|financier|client|lender)\}/i)?.[0] ?? null, path).toBeNull();
		}
	});

	it('every deal line carries the identifier block the client recognizes a claim by', () => {
		// Lender lines name the deal through {deal} (built from invoice/facts/recorded); client
		// lines spell the same block out in full.
		for (const line of [
			noticesCopy.NOTICE_LENDER_DAY9, noticesCopy.NOTICE_LENDER_DAY15, noticesCopy.NOTICE_LENDER_DAY20,
			noticesCopy.NOTICE_LENDER_LAPSE_WARN, noticesCopy.NOTICE_LENDER_LAPSED,
		]) expect(line).toContain('{deal}');
		expect(noticesCopy.NOTICE_LENDER_DEAL).toContain('{invoice}');
		expect(noticesCopy.NOTICE_LENDER_DEAL).toContain('{recorded}');
		for (const line of [noticesCopy.NOTICE_CLIENT_DAY15, noticesCopy.NOTICE_CLIENT_DAY20, noticesCopy.NOTICE_CLIENT_LAPSED]) {
			for (const slot of ['{recorded}', '{invoice}', '{facts}']) expect(line).toContain(slot);
		}
		expect(noticesCopy.NOTICE_FACTS_DATED).toBe('{amount}, payment promised {promised}');
	});

	it('day 20 is the last payment-date reminder, never the last word: the lapse notices still follow', () => {
		for (const line of [noticesCopy.NOTICE_LENDER_DAY20, noticesCopy.NOTICE_CLIENT_DAY20]) {
			expect(line).toContain('last reminder about its payment date');
			expect(line).not.toContain('last reminder about this claim');
			expect(line).toContain('you will hear again');
		}
		expect(noticesCopy.NOTICE_LENDER_DAY15).not.toContain('last reminder');
		for (const line of [noticesCopy.NOTICE_CLIENT_DAY15, noticesCopy.NOTICE_CLIENT_DAY20]) {
			expect(line).toMatch(/not been updated by its lender/);
		}
	});

	it('the lapse wording is the record\'s, with revival in the same breath — never a judgment word', () => {
		for (const line of [noticesCopy.NOTICE_LENDER_LAPSED, noticesCopy.NOTICE_CLIENT_LAPSED]) {
			expect(line).toContain(agingCopy.LAPSED_LINE);
			expect(line).toContain('no longer counted');
		}
		expect(noticesCopy.NOTICE_LENDER_LAPSED).toContain('counts it again');
		expect(noticesCopy.NOTICE_LENDER_LAPSE_WARN).toContain('lapses on {lapse}');
		for (const [path, value] of ALL_NOTICE_STRINGS) {
			expect(value.match(/\b(default\w*|delinquen\w*|abandon\w*|bad debt|write.?off|insolven\w*|overdue account|collect\w*)\b/i)?.[0] ?? null, path).toBeNull();
		}
	});

	it('no reputation, score or tally wording in the notice module either', () => {
		for (const [path, value] of ALL_NOTICE_STRINGS) {
			expect(value.match(/\b(score\w*|reputation|rating\w*|track record|credit bureau)\b/i)?.[0] ?? null, path).toBeNull();
		}
	});
});

describe('S3 duplicate copy', () => {
	// The registry is a voluntary record: "on record at Almstins" and "recorded as financed", never a
	// claim that an invoice is free of other financing.
	const FREE_OF = /\b(unencumbered|clear of|free of|not financed elsewhere|no other financ)/i;
	for (const [path, value] of stringsOf(['duplicate', 'seenBefore'])) {
		it(`${path}: no em dash, never says free of financing`, () => {
			expect(value).not.toContain('—');
			expect(value.match(FREE_OF)?.[0] ?? null).toBeNull();
		});
	}

	it('the Verify now row reads as planned, and the old collision answer is gone', () => {
		expect(duplicateCopy.DUPLICATE_CHECK_LABEL).toBe('Duplicate check');
		expect(duplicateCopy.DUPLICATE_DETAIL_FINANCED).toContain('recorded as financed');
		// IDs carry a random part (Dec 2026): identical details from another account get a record of their own.
		expect(duplicateCopy).not.toHaveProperty('ID_COLLISION_MESSAGE');
	});

	it('the wording for an account that is not verified says nothing about financing or which details matched', () => {
		// Owner decision 9: whether a match is financed, and its basis, go only to a verified account.
		for (const line of [duplicateCopy.DUPLICATE_DETAIL_ANY_MATCH, duplicateCopy.POSSIBLE_MATCH_MESSAGE]) {
			expect(line).toMatch(/^Another record at Almstins shares details with this one\. It may be the same invoice, or another invoice for the same order or shipment\./);
			expect(line).not.toMatch(/financ|installment|reference|invoice number|transport/i);
		}
	});

	it('no line shown without the detail says the invoice itself matches', () => {
		// A match on the shipment alone reaches these lines too (an opened record, the public lookup,
		// an account that is not verified), and there the invoice does not match: only the shipment does.
		const STATE_ONLY = [
			duplicateCopy.DUPLICATE_DETAIL_ANY_MATCH, duplicateCopy.POSSIBLE_MATCH_MESSAGE,
			duplicateCopy.CLIENT_MATCH, duplicateCopy.CLIENT_RECORD_MATCH,
			duplicateCopy.CLAIM_NOTICE_POSSIBLE_DUPLICATE, duplicateCopy.TAG_POSSIBLE_DUPLICATE_TITLE,
		];
		for (const line of STATE_ONLY) {
			expect(line).toMatch(/^Another record at Almstins shares details with this one\./);
			expect(line).not.toMatch(/matches this invoice/i);
		}
	});
});

describe('copy placeholders', () => {
	const ALLOWED = new Set([
		'available', 'requested', 'claimed', 'code', 'message', 'detail', 'financier', 'signed', 'day', 'duration',
		// A4 notice templates: the deal-identifier block and its links. Figures and dates only —
		// there is deliberately NO party-name placeholder (D8's misdelivery rule).
		'amount', 'days', 'deal', 'facts', 'invoice', 'lapse', 'promised', 'recorded', 'touched', 'url',
		// Tier T1: the plan line's figures and the lock's two dates. Figures, dates and the plan's
		// name only; still no party-name placeholder anywhere.
		'used', 'limit', 'plan', 'dates',
		// Transport document added later: the day the number was added.
		'added',
	]);

	for (const [path, value] of ALL_STRINGS) {
		const names = [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
		if (!names.length) continue;
		it(path, () => {
			expect(names.filter((n) => !ALLOWED.has(n))).toEqual([]);
		});
	}

	it('the known placeholders are where the flow fills them', () => {
		expect(withdrawnCopy.WITHDRAWN_LEAD_DATED).toContain('{day}');
		expect(withdrawnCopy.WITHDRAWN_WRITE_MESSAGE).toContain('{day}');
		expect(claimCopy.HEADROOM_BODY).toContain('{available}');
		expect(claimCopy.HEADROOM_BODY).toContain('{requested}');
		expect(claimCopy.HEADROOM_BODY).toContain('{claimed}');
		expect(anchorCopy.ANCHOR_PILL_CONFIRMED).toContain('{day}');
	});
});

describe('brightLineWording canaries', () => {
	const canaries: Array<[string, string]> = [
		['never stops a payment', 'Do not pay this invoice.'],
		['never stops a payment', 'This blocks the payment.'],
		['active voice', 'Almstins blocks duplicate claims.'],
		['lending', 'The registry rejects the claim.'],
		['collateral', 'Recording it gives you a lien on the invoice.'],
		['collateral', 'Your interest is perfected once recorded.'],
		['collateral', 'The first claim takes priority.'],
		['collateral', 'You are first in line.'],
		['collateral', 'This is a registered security interest.'],
		['American English', 'We recognise the record.'],
		['American English', 'Receivables tokenisation.'],
		['American English', 'Paid by cheque in two instalments.'],
		['American English', 'The colour of the pill.'],
	];
	for (const [rule, text] of canaries) {
		it(`${rule}: ${text}`, () => {
			expect(brightLineViolations(text).some((v) => v.startsWith(`${rule}:`))).toBe(true);
		});
	}

	it('every rule has a canary', () => {
		const ruled = new Set(BRIGHT_LINE_RULES.map((r) => r.rule));
		for (const rule of ruled) expect(canaries.some(([r]) => r === rule), rule).toBe(true);
		// And every pattern catches at least one canary.
		for (const { rule, pattern } of BRIGHT_LINE_RULES) {
			expect(canaries.some(([, t]) => pattern.test(t)), `${rule} ${pattern}`).toBe(true);
		}
	});

	it('leaves the approved phrasing alone', () => {
		for (const t of [
			'On record at Almstins.',
			'Recorded as financed.',
			'It creates no security interest and has no legal effect.',
			'The color of the pill. Your record. Four claims in an hour.',
		]) expect(brightLineViolations(t), t).toEqual([]);
	});
});

// S1: the desk now offers "Record it anyway", so no page may still describe an over-headroom
// claim as refused. These are the exact phrasings that were on the pages before S1.
describe('no page still says an over-headroom claim is refused', () => {
	const PAGES = [
		'src/pages/verify/faq.astro', 'src/pages/verify/guide.astro', 'src/pages/verify/runsheet.astro',
		'src/lib/verifyTerms.ts', 'src/pages/verify/desk.astro', 'src/pages/verify/registry.astro',
	];
	const OLD = /refused, not warned about|headroom is refused|second advance is refused|My claim was refused|won't let two claims|The write was rejected/i;
	it.each(PAGES)('%s', (p) => {
		const src = readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');
		expect(src).not.toMatch(OLD);
	});
});

describe('S4 duplicate UI copy', () => {
	// Almstins warns, never blocks, and never accuses anyone: "possible duplicate", not a verdict.
	const S4_BAN = /\b(fraud\w*|block\w*|accus\w*|scam\w*|fake|forg(ed|ery))\b/i;
	for (const [path, value] of stringsOf(['duplicate', 'seenBefore'])) {
		it(`${path}: no accusation, no "blocked"`, () => {
			expect(value.match(S4_BAN)?.[0] ?? null).toBeNull();
		});
	}

	it('the live warning reads as Addendum A committed', () => {
		expect(duplicateCopy.PRECHECK_FINANCED).toBe('This invoice may already be financed. Check with the debtor before you advance.');
		expect(duplicateCopy.PRECHECK_PROCEED).toBe('You can still record it. The decision is yours.');
		expect(duplicateCopy.DUPLICATE_FLAG_TITLE).toBe('Possible duplicate.');
		expect(duplicateCopy.TAG_POSSIBLE_DUPLICATE).toBe('possible duplicate');
	});

	it('the Client Portal lines never give a lender\'s advice or the financed detail', () => {
		for (const line of [duplicateCopy.CLIENT_MATCH, duplicateCopy.CLIENT_RECORD_MATCH]) expect(line).not.toMatch(/financed|before you advance/i);
	});

	it('the book tag and the claim notice say only that another record shares details', () => {
		for (const line of [duplicateCopy.TAG_POSSIBLE_DUPLICATE_TITLE, duplicateCopy.CLAIM_NOTICE_POSSIBLE_DUPLICATE]) {
			expect(line).toBe('Another record at Almstins shares details with this one.');
		}
	});
});

describe('S5 seen-before copy', () => {
	it('the sign-in, unavailable and not-found lines read as the spec committed', () => {
		expect(seenBeforeCopy.SEEN_BEFORE_SIGN_IN).toBe('Sign in to check whether an invoice is on record at Almstins.');
		expect(seenBeforeCopy.SEEN_BEFORE_UNAVAILABLE).toBe('The check could not run just now. Try again in a minute. This is not an answer about the invoice.');
		expect(seenBeforeCopy.SEEN_BEFORE_NOT_FOUND_MEANING).toBe('No exact record of this invoice is on record at Almstins. That is not a clean bill: it covers only records kept at Almstins with the same supplier, debtor, invoice number, amount and currency.');
	});

	it('"not found" is never a clean bill, and "unavailable" never reads as an answer', () => {
		expect(seenBeforeCopy.SEEN_BEFORE_NOT_FOUND_MEANING).toContain('That is not a clean bill');
		expect(seenBeforeCopy.SEEN_BEFORE_UNAVAILABLE).not.toMatch(/not found|no record|no match|nothing (is )?on record/i);
	});

	it('the demo line offers the free sign-up', () => {
		expect(seenBeforeCopy.SEEN_BEFORE_DEMO).toMatch(/demo account/i);
		expect(seenBeforeCopy.SEEN_BEFORE_DEMO).toMatch(/sign up free/i);
	});
});

describe('glossary (verifyTerms) keeps to the bright lines', () => {
	for (const t of TERMS) {
		it(t.term, () => {
			expect(brightLineViolations(`${t.term} ${t.def}`)).toEqual([]);
		});
	}

	it('S4 adds "Debtor reference" after Debtor and "Possible duplicate" after Headroom, with no em dash', () => {
		const terms = TERMS.map((t) => t.term);
		expect(terms.indexOf('Debtor reference')).toBe(terms.indexOf('Debtor') + 1);
		expect(terms.indexOf('Possible duplicate')).toBe(terms.indexOf('Headroom, or available') + 1);
		for (const key of ['debtor-reference', 'possible-duplicate']) {
			const t = TERMS.find((x) => x.key === key)!;
			expect(t.def).not.toContain('—');
			// "Fingerprint" already means a SHA-256 of a document or record in this glossary.
			expect(t.def).not.toMatch(/fingerprint/i);
		}
		expect(TERMS.find((x) => x.key === 'possible-duplicate')!.def).toMatch(/^A warning, not a finding/);
	});
});

// S3 made the duplicate check real, so no page may still say nothing matches two records.
describe('no page still says duplicates go undetected', () => {
	const PAGES = ['src/pages/verify/desk.astro', 'src/pages/verify/guide.astro', 'src/pages/verify/runsheet.astro', 'src/pages/verify/faq.astro', 'src/lib/verifyTerms.ts'];
	const OLD = /Nothing (yet )?(detects|matches) two records|nothing keys off it|near-duplicate|Change any field and you get|only thing we could ever key duplicate detection/i;
	it.each(PAGES)('%s', (p) => {
		const src = readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');
		expect(src).not.toMatch(OLD);
	});
});

// S4 review: the limits named on the desk, in the guide and in the run sheet must be every gap the
// keys leave (fingerprintNormalize.test.ts pins the keys), not just amount and records elsewhere.
describe('the duplicate check\'s stated limits match its keys', () => {
	const read = (p: string) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8');
	// The live pages state the three keys (the shipment key has no amount), in plain words ("buyer").
	const SOURCES: Array<[string, string]> = [
		['NOT_PROVEN_DUPLICATE_DETAIL', duplicateCopy.NOT_PROVEN_DUPLICATE_DETAIL],
		['guide', read('src/pages/verify/guide.astro')],
		['run sheet', read('src/pages/verify/runsheet.astro')],
	];
	it.each(SOURCES)('%s names the buyer-name, reference and shipment gaps', (_name, text) => {
		expect(text).toContain('A different amount or currency does not match, except on the transport document.');
		expect(text).toContain('A buyer named differently does not match at all.');
		expect(text).toMatch(/\ba client named differently, or a different invoice number, matches only through the same buyer reference/i);
		expect(text).not.toContain('A record with a different amount, or one kept outside Almstins, is not compared.');
		expect(text).not.toContain('or a debtor named differently, does not match');
	});

	// The changelog keeps what the site said on each day: the S4 day still names the two-key gaps.
	it('the changelog\'s S4 entry still names the two-key gaps it stated then', () => {
		const text = read('src/pages/verify/changelog.astro');
		expect(text).toContain('or a debtor named differently, does not match');
		expect(text).toMatch(/\ba client named differently, or a different invoice number, matches only through the same debtor reference/i);
	});

	it('the glossary says when a claim asks about a match, so it never promises a signature that is not made', () => {
		const def = TERMS.find((x) => x.key === 'possible-duplicate')!.def;
		expect(def).toContain('on the buyer, your client and the invoice number');
		expect(def).toContain('If registering a claim asks you about the match and you go ahead, that choice is signed into your claim.');
		expect(def).toContain('For a verified account it asks when the match is recorded as financed, and on every same-shipment match.');
		expect(def).toContain('Same shipment seen before');
		expect(def).not.toContain('If you register a claim anyway');
	});
});

describe('the S4 changelog day', () => {
	const src = readFileSync(fileURLToPath(new URL('../../src/pages/verify/changelog.astro', import.meta.url)), 'utf8');
	// S4 ships on the same day as S2 and S3: its entries open the 2026-10-12 day, above S2's.
	const start = src.indexOf("date: '2026-10-12'");
	const day = src.slice(start, src.indexOf('Deleting a receivable now withdraws it'));

	it('opens the 2026-10-12 day with the S4 entries, above S2 and S3', () => {
		expect(start).toBeGreaterThan(0);
		// The S4 live possible-duplicate entry is the first of the 2026-10-12 day. A newer day
		// (e.g. the S6 "Seen before?" entry) may sit above the whole 2026-10-12 block.
		expect(day).toContain('possible duplicate');
		const s4 = day.indexOf('A live "possible duplicate" warning');
		expect(s4).toBeGreaterThan(0);
		expect(s4).toBeLessThan(day.indexOf('The debtor’s own reference is on all three forms'));
	});

	it('keeps to the bright lines, with no em dash and no accusation', () => {
		expect(day).not.toContain('—');
		expect(brightLineViolations(day)).toEqual([]);
		expect(day).not.toMatch(/\b(fraud\w*|blocked|accus\w*)\b/i);
	});
});

// The transport document question became required with PR #135 (Nov 27, 2026), but the desk and the
// guide went on saying only four fields were. A line that counts what is required names it too.
describe('the desk and the guide name everything the intake requires', () => {
	const read = (p: string) => readFileSync(fileURLToPath(new URL(`../../${p}`, import.meta.url)), 'utf8').replace(/\s+/g, ' ');
	const desk = read('src/pages/verify/desk.astro');
	const guide = read('src/pages/verify/guide.astro');

	it('the desk card names the transport document question beside its four marked fields', () => {
		expect(desk).toContain('Only the four marked fields and the transport document question are required');
		expect(desk.match(/<span class="req">required<\/span>/g)).toHaveLength(4);
		expect(transportDocCopy.TRANSPORT_DOC_HINT).toMatch(/^Required\./);
	});

	it('the guide names it in the New client section and in the numbered flow', () => {
		expect(guide).toContain('face value and an answer to the transport document question are required');
		expect(guide).toContain('Four required fields and the transport document question');
	});

	it('neither page still calls the New client card "New deal"', () => {
		for (const page of [desk, guide]) expect(page).not.toContain('New deal');
		expect(desk).toContain('<h2>New client</h2>');
	});

	it('the number placeholder points at the transport document, not the invoice', () => {
		expect(transportDocCopy.TRANSPORT_DOC_NUMBER_PLACEHOLDER).toBe('The number printed on the document');
	});
});
