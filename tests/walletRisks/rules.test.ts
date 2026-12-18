import { describe, expect, it } from 'vitest';
import {
	approvalNamesMissing, approvalsFromReport, approvalsUnread, asksBrowserQuestion, delegationFact, delegationsFromReport, EMPTY_RISK_STATE, keyVisible,
	risksOf, risksToTell, TO_CANCEL_CAP, unfinishedChains, viewOf, type RiskState,
} from '@/lib/walletRisks/rules';
import { pickRiskChecks, type RiskCheckTimes } from '@/lib/walletRisks/due';
import type { ApprovalSpender, ApprovalsReport, StandingApproval } from '@/lib/approvals/types';
import type { ApprovalChain } from '@/lib/chains';

/** Security warnings on the user's own wallets (plan of Dec 17, 2026): what is red, what is amber, and what a failed read may not clear. */

const EVM = `0x${'a1'.repeat(20)}`;
const BAD = `0x${'bb'.repeat(20)}`;
const FINE = `0x${'cc'.repeat(20)}`;
const BTC = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
const OLD_BTC = '1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
const TAPROOT = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr';
const T1 = '2026-12-17T10:00:00.000Z';
const T2 = '2026-12-18T10:00:00.000Z';

const spender = (address: string, hits: string[] | null, complete = true): ApprovalSpender => ({
	address, name: null, nameSource: null, lastActiveAt: null, lastActiveRead: true, checker: hits && { hits, complete, goplus: true },
});
const approval = (chain: ApprovalChain, s: ApprovalSpender, group: StandingApproval['group'], token = 'USDC'): StandingApproval => ({
	id: `${chain}:${token}:${s.address}`, chain, chainId: 1, kind: 'token', token: { address: '0xt', symbol: token, name: null, decimals: 6 }, tokenId: null, spender: s,
	amountRaw: '1', amountText: '1', unlimited: false, expiresAt: null, givenAt: null, givenTx: null, group, reasons: [], links: { revoke: '', checker: null },
});
const report = (at: string, approvals: StandingApproval[], over: Partial<Record<ApprovalChain, Partial<ApprovalsReport['chains'][number]>>> = {}): ApprovalsReport => ({
	ok: true, walletId: 'w', checkedAt: at, complete: true,
	chains: (['ethereum', 'polygon', 'avalanche', 'arbitrum'] as const).map((chain) => ({ chain, status: 'read', revoke: '', checker: null, delegation: 'read', ...over[chain] })),
	approvals, delegations: [], counts: { total: 0, revokeFirst: 0, stillARisk: 0, unknown: 0 },
});
const state = (over: Partial<RiskState>): RiskState => ({ ...EMPTY_RISK_STATE, ...over });

describe('red warnings', () => {
	it('a delegation to a flagged contract', () => {
		const s = state({ delegationsAt: T1, delegations: { polygon: delegationFact(spender(BAD, ['phishing']), T1, undefined) } });
		expect(risksOf(EVM, s)).toEqual([{ key: `delegation:polygon:${BAD}`, level: 'red', code: 'delegation', chain: 'polygon', contract: BAD, name: null }]);
	});

	it('an unflagged delegation is no warning here (the Approvals section lists it)', () => {
		const s = state({ delegations: { polygon: delegationFact(spender(FINE, []), T1, undefined) } });
		expect(risksOf(EVM, s)).toEqual([]);
	});

	it('an approval for a flagged contract, one warning per contract with its tokens', () => {
		const approvals = approvalsFromReport(report(T1, [
			approval('ethereum', spender(BAD, ['stealingAttack']), 'revoke_first', 'USDC'),
			approval('ethereum', spender(BAD, ['stealingAttack']), 'revoke_first', 'DAI'),
			approval('ethereum', spender(FINE, []), 'revoke_first', 'WETH'),
		]), {});
		const risks = risksOf(EVM, state({ approvals, approvalsAt: T1 }));
		expect(risks.map((r) => r.level)).toEqual(['red', 'amber']);
		expect(risks[0]).toMatchObject({ code: 'approval', contract: BAD, tokens: ['USDC', 'DAI'] });
		expect(risks[1]).toMatchObject({ code: 'revoke_first', count: 1, chains: ['ethereum'] });
	});

	it('an old browser wallet, only after the user says yes', () => {
		expect(risksOf(OLD_BTC, state({ browser: 'yes' })).map((r) => r.key)).toEqual(['browser']);
		expect(risksOf(OLD_BTC, state({ browser: 'no' }))).toEqual([]);
		expect(risksOf(OLD_BTC, state({}))).toEqual([]);
		expect(risksOf(EVM, state({ browser: 'yes' }))).toEqual([]);
	});
});

describe('the old-wallet question', () => {
	it('is asked on Bitcoin and Litecoin wallets first used before 2016', () => {
		expect(asksBrowserQuestion(OLD_BTC, '2015-12-31T23:00:00.000Z')).toBe(true);
		expect(asksBrowserQuestion(OLD_BTC, '2016-01-01T00:00:00.000Z')).toBe(false);
		expect(asksBrowserQuestion(OLD_BTC, null)).toBe(false);
		expect(asksBrowserQuestion(EVM, '2015-08-01T00:00:00.000Z')).toBe(false);
	});

	it('stays open until it is answered, and an answer is kept', () => {
		const w = { id: 'w', address: OLD_BTC, label: null };
		expect(viewOf(w, state({ firstUsedAt: '2013-01-01T00:00:00.000Z' }), null).browser).toBe('ask');
		expect(viewOf(w, state({ firstUsedAt: '2013-01-01T00:00:00.000Z', browser: 'no' }), null).browser).toBe('no');
		expect(viewOf(w, state({ firstUsedAt: '2020-01-01T00:00:00.000Z' }), null).browser).toBeNull();
	});
});

describe('a visible public key', () => {
	const key = (spent: boolean, balanceSats: number) => ({ at: T1, spent, balanceSats });
	it('is amber when coins were spent from the address and some are still there', () => {
		expect(keyVisible(BTC, key(true, 5000))).toBe(true);
		expect(keyVisible(BTC, key(true, 0))).toBe(false);
		expect(keyVisible(BTC, key(false, 5000))).toBe(false);
		expect(keyVisible(TAPROOT, key(false, 5000))).toBe(true);
		expect(keyVisible(BTC, null)).toBe(false);
		expect(risksOf(BTC, state({ key: key(true, 5000) }))).toEqual([{ key: 'key_visible', level: 'amber', code: 'key_visible' }]);
	});
});

describe('a read that failed never clears a warning', () => {
	const flagged = approvalsFromReport(report(T1, [approval('polygon', spender(BAD, ['phishing']), 'revoke_first')]), {});

	it('a network that could not be read keeps what was known, and is said to be unfinished', () => {
		const next = approvalsFromReport(report(T2, [], { polygon: { status: 'unavailable' } }), flagged);
		expect(next.polygon?.flagged).toHaveLength(1);
		const s = state({ approvals: next, approvalsAt: T2 });
		expect(unfinishedChains(s)).toEqual(['polygon']);
		expect(approvalsUnread(s)).toBe(true);
	});

	it('a contract the sources could not answer about stays flagged', () => {
		const next = approvalsFromReport(report(T2, [approval('polygon', spender(BAD, [], false), 'still_a_risk')]), flagged);
		expect(next.polygon?.flagged).toHaveLength(1);
		expect(next.polygon?.complete).toBe(false);
	});

	it('a canceled approval goes away on a full read', () => {
		expect(approvalsFromReport(report(T2, []), flagged).polygon?.flagged).toEqual([]);
	});

	it('a part-read network never counts as canceled', () => {
		expect(approvalsFromReport(report(T2, [], { polygon: { status: 'partial' } }), flagged).polygon?.flagged).toHaveLength(1);
	});

	it('a delegation keeps its flag when the sources do not answer, and loses it when it is cleared', () => {
		const before = delegationFact(spender(BAD, ['phishing']), T1, undefined);
		expect(delegationFact(spender(BAD, [], false), T2, before)).toMatchObject({ flagged: true, checked: false });
		expect(delegationFact(spender(BAD, null), T2, before)).toMatchObject({ flagged: true, checked: false });
		expect(delegationFact(spender(FINE, null), T2, before)).toMatchObject({ flagged: false, checked: false });
		expect(delegationFact(null, T2, before)).toMatchObject({ contract: null, flagged: false });
		const kept = delegationsFromReport(report(T2, [], { polygon: { delegation: 'unread' } }), { polygon: before });
		expect(kept.polygon).toEqual(before);
		expect(kept.ethereum).toMatchObject({ at: T2, contract: null });
	});
});

describe('funds and emails', () => {
	const w = { id: 'w', address: EVM, label: 'Main' };
	it('dust and unknown balances do not count as funds, an unpriced Bitcoin balance does', () => {
		expect(viewOf(w, EMPTY_RISK_STATE, 0.4).hasFunds).toBe(false);
		expect(viewOf(w, EMPTY_RISK_STATE, null).hasFunds).toBe(false);
		expect(viewOf(w, EMPTY_RISK_STATE, 12).hasFunds).toBe(true);
		expect(viewOf({ ...w, address: BTC }, state({ key: { at: T1, spent: false, balanceSats: 9 } }), 0).hasFunds).toBe(true);
	});

	it('one email per red risk: not for amber, not twice, not for the answer the user just gave', () => {
		const s = state({ browser: 'yes', key: { at: T1, spent: true, balanceSats: 9 }, delegations: { polygon: delegationFact(spender(BAD, ['phishing']), T1, undefined) } });
		const risks = risksOf(BTC, s);
		expect(risks).toHaveLength(3);
		expect(risksToTell(risks, []).map((r) => r.key)).toEqual([`delegation:polygon:${BAD}`]);
		expect(risksToTell(risks, [`delegation:polygon:${BAD}`])).toEqual([]);
	});
});

describe('the approvals to cancel, one by one (Dec 17, 2026)', () => {
	const named = { ...spender(FINE, []), name: 'Uniswap Permit2' };
	const unlimited = { ...approval('polygon', named, 'revoke_first'), unlimited: true, amountText: null, givenAt: '2024-03-12T08:00:00Z' };
	const collection: StandingApproval = { ...approval('ethereum', spender(FINE, []), 'revoke_first', 'APE'), kind: 'nft_all', token: { address: '0xt', symbol: 'BAYC', name: 'Bored Apes', decimals: null }, reasons: [{ code: 'inactive', months: 16 }] };

	it('keeps who holds each one, what it can take and why, and leaves out the red and the merely risky', () => {
		const facts = approvalsFromReport(report(T1, [
			unlimited, collection,
			approval('polygon', spender(BAD, ['phishing']), 'revoke_first', 'DAI'),
			approval('polygon', spender(FINE, []), 'still_a_risk', 'WETH'),
		]), {});
		expect(facts.polygon?.toCancel).toEqual([{
			id: unlimited.id, kind: 'token', token: 'USDC', tokenId: null, contract: FINE, name: 'Uniswap Permit2', all: true, amount: null, inactiveMonths: null, givenAt: '2024-03-12T08:00:00Z',
		}]);
		expect(facts.ethereum?.toCancel).toEqual([expect.objectContaining({ kind: 'nft_all', token: 'Bored Apes', all: true, inactiveMonths: 16 })]);
		const [amber] = risksOf(EVM, state({ approvals: facts, approvalsAt: T1 })).filter((r) => r.level === 'amber');
		expect(amber).toMatchObject({ code: 'revoke_first', count: 2 });
		expect(amber.code === 'revoke_first' && amber.items?.map((i) => [i.chain, i.name])).toEqual([['ethereum', null], ['polygon', 'Uniswap Permit2']]);
	});

	it('keeps at most the cap per network, and the count in full', () => {
		const many = Array.from({ length: TO_CANCEL_CAP + 7 }, (_, n) => approval('polygon', spender(FINE, []), 'revoke_first', `T${n}`));
		const facts = approvalsFromReport(report(T1, many), {});
		expect(facts.polygon?.revokeFirst).toBe(TO_CANCEL_CAP + 7);
		expect(facts.polygon?.toCancel).toHaveLength(TO_CANCEL_CAP);
	});

	it('a check stored before the list existed has no names: the warning says so, and the wallet is checked again', () => {
		const old = state({ approvals: { polygon: { at: T1, complete: true, flagged: [], revokeFirst: 3 } }, approvalsAt: T1 });
		expect(risksOf(EVM, old)).toEqual([expect.objectContaining({ code: 'revoke_first', count: 3, items: null })]);
		expect(approvalNamesMissing(old)).toBe(true);
		expect(approvalNamesMissing(state({ approvals: approvalsFromReport(report(T2, [unlimited]), {}) }))).toBe(false);
		expect(approvalNamesMissing(state({ approvals: { polygon: { at: T1, complete: true, flagged: [], revokeFirst: 0 } } }))).toBe(false);
	});
});

describe('which wallets are checked this hour', () => {
	const NOW = Date.parse('2026-12-17T12:00:00Z');
	const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
	const w = (id: string, d: number | null, a: number | null, active = '2026-12-16', approvalsUnread = false): RiskCheckTimes => ({
		id, delegationsAt: d === null ? null : ago(d), approvalsAt: a === null ? null : ago(a), lastActiveDay: active, approvalsUnread,
	});
	const ids = (p: ReturnType<typeof pickRiskChecks>) => ({ approvals: p.approvals.map((x) => x.id), delegations: p.delegations.map((x) => x.id) });

	it('delegations about daily, approvals about weekly, and never both for one wallet', () => {
		expect(ids(pickRiskChecks([w('new', null, null), w('day', 1, 2), w('fresh', 0.2, 2), w('week', 1, 7)], NOW))).toEqual({ approvals: ['new'], delegations: ['day', 'week'] });
	});

	it('an account not used in 30 days: both weekly', () => {
		expect(ids(pickRiskChecks([w('idle', 2, 2, '2026-10-01'), w('idle-due', 7, 2, '2026-10-01')], NOW))).toEqual({ approvals: [], delegations: ['idle-due'] });
	});

	it('an approvals check a network did not answer is tried again after a day', () => {
		expect(ids(pickRiskChecks([w('x', 0.1, 1.2, '2026-12-16', true), w('y', 0.1, 1.2)], NOW)).approvals).toEqual(['x']);
	});

	it('a warning that cannot name its approvals is checked again after six hours, ahead of the rest', () => {
		const missing = (id: string, a: number) => ({ ...w(id, 0.1, a), approvalNamesMissing: true });
		expect(ids(pickRiskChecks([w('week', 0.1, 8), missing('old', 0.3)], NOW)).approvals).toEqual(['old']);
		expect(ids(pickRiskChecks([missing('recent', 0.2)], NOW)).approvals).toEqual([]);
	});

	it('a few at a time, longest wait first', () => {
		const many = Array.from({ length: 20 }, (_, i) => w(`w${String(i).padStart(2, '0')}`, 1 + i, 1));
		expect(ids(pickRiskChecks(many, NOW)).delegations).toEqual(['w19', 'w18', 'w17']);
	});
});
