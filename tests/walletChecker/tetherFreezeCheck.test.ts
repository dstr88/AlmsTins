import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * checkWallet and Tether's freeze list: asked for a Tron address only; frozen is a finding; not
 * frozen never makes a Tron result clean; a list that could not be read is recorded as a check that
 * did not run. No other network gets a call, a flag or a coverage field. No database, no network.
 */

vi.mock('@/lib/db', () => {
	const noDb = (): never => { throw new Error('DB-free unit test: db was called'); };
	return { db: { execute: noDb, batch: noDb } };
});
vi.mock('@/lib/threatLists', () => ({ lookupSanctionedAddress: async () => false }));

import { calculateScamScore, checkWallet, computePartialCoverage, getCached, setCache } from '../../src/lib/walletChecker';
import { _resetTetherFreeze } from '../../src/lib/tron/tetherFreeze';
import { addressResultScreen } from '../../src/lib/safetyScreen';
import { SAFETY_CHECK_I18N, addressVerdict } from '../../src/lib/safetyCheckText';
import { summarizeChecks } from '../../src/lib/agentVault/trustPolicy';
import { ALICE, HEX_ALICE } from '../tron/fixtures';

const MISTYPED = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u';
const OTHERS = {
	evm: '0x2222222222222222222222222222222222222222',
	sui: `0x${'2'.repeat(64)}`,
	solana: 'So11111111111111111111111111111111111111112',
	bitcoin: '1BoatSLRHtKNngkdXEeobR76b53LETtpyT',
	litecoin: 'LM2WMpR1Rp6j3Sa59cMXMs1SPzj9eXpGc1',
	unknown: MISTYPED,
};

let frozen: boolean | 'down' | 'garbled';
const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
	const url = String(input);
	if (url.includes('trongrid')) {
		if (frozen === 'down') return new Response('{}', { status: 400 });
		if (frozen === 'garbled') return new Response(JSON.stringify({ result: { result: true }, constant_result: [''] }), { status: 200 });
		return new Response(JSON.stringify({ result: { result: true }, constant_result: [(frozen ? '1' : '0').padStart(64, '0')] }), { status: 200 });
	}
	if (url.includes('api.gopluslabs.io')) {
		return new Response(JSON.stringify({ code: 1, result: { blacklist_doubt: '0', contract_address: '0' } }), { status: 200 });
	}
	return new Response('not found', { status: 404 });
});
const asked = (host: string) => fetchMock.mock.calls.filter((c) => String(c[0]).includes(host));

beforeEach(() => {
	for (const k of ['ETHERSCAN_API_KEY', 'ALCHEMY_API_KEY', 'CHAINABUSE_API_KEY', 'CHAINALYSIS_API_KEY', 'TRONGRID_API_KEY']) vi.stubEnv(k, '');
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	fetchMock.mockClear();
	_resetTetherFreeze();
	frozen = false;
});

describe('a Tron address', () => {
	it('frozen: a finding, danger, and the coverage says the check ran', async () => {
		frozen = true;
		const r = await checkWallet(ALICE);
		expect(r.flags.tetherFrozen).toBe(true);
		expect(r.flags.sanctioned).toBe(false);
		expect(r.coverage.tetherFreeze).toBe('ran');
		expect(r.scamLevel).toBe('danger');
		expect(r.scamScore).toBe(90);
		expect(addressResultScreen(r)).toBe('danger');
		expect(addressVerdict(r, SAFETY_CHECK_I18N.en).tone).toBe('bad');
	});

	it('not frozen: the check ran, and the result is still a limited check, never clean', async () => {
		const r = await checkWallet(ALICE);
		expect(r.flags.tetherFrozen).toBe(false);
		expect(r.coverage.tetherFreeze).toBe('ran');
		expect(r.partialCoverage).toBe(true);
		expect(r.errors.join()).not.toContain('Tether');
		expect(addressResultScreen(r)).toBe('unclear');
		expect(addressVerdict(r, SAFETY_CHECK_I18N.en).tone).toBe('warn');
	});

	it.each(['down', 'garbled'] as const)('%s: recorded as a check that did not run', async (state) => {
		frozen = state;
		const r = await checkWallet(ALICE);
		expect(r.coverage.tetherFreeze).toBe('error');
		expect(r.flags.tetherFrozen).toBe(false);
		expect(r.partialCoverage).toBe(true);
		expect(r.errors).toContain('Tether freeze check unavailable');
		expect(addressResultScreen(r)).toBe('unclear');
	});

	it('GoPlus is never asked: its clean answer on Tron means nothing (measured Dec 19, 2026)', async () => {
		const r = await checkWallet(ALICE);
		expect(asked('gopluslabs')).toHaveLength(0);
		expect(r.coverage.goplus).toBe('skipped');
	});

	it('sends the address to TronGrid in the body, never in the link', async () => {
		await checkWallet(ALICE);
		expect(asked('trongrid')).toHaveLength(1);
		const [url, init] = asked('trongrid')[0] as unknown as [string, RequestInit];
		expect(url).not.toContain(ALICE);
		expect(String(init.body)).toContain(HEX_ALICE.slice(2));
	});

	it('an unread result is kept for a minute only, an answered one for five', async () => {
		vi.useFakeTimers({ now: Date.parse('2026-12-19T12:00:00Z'), toFake: ['Date'] });
		try {
			frozen = 'down';
			setCache(ALICE, await checkWallet(ALICE));
			expect(getCached(ALICE)?.coverage.tetherFreeze).toBe('error');
			vi.setSystemTime(Date.now() + 61_000);
			expect(getCached(ALICE)).toBeNull();

			frozen = false;
			setCache(ALICE, await checkWallet(ALICE));
			vi.setSystemTime(Date.now() + 61_000);
			expect(getCached(ALICE)?.coverage.tetherFreeze).toBe('ran');
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('every other network', () => {
	it.each(Object.entries(OTHERS))('%s: no call, no flag, no coverage field', async (chain, address) => {
		frozen = true;
		const r = await checkWallet(address);
		expect(r.chain).toBe(chain);
		expect(asked('trongrid')).toHaveLength(0);
		expect(r.flags).not.toHaveProperty('tetherFrozen');
		expect(r.coverage).not.toHaveProperty('tetherFreeze');
		expect(r.errors.join()).not.toContain('Tether');
	});
});

describe('the rules', () => {
	it('freeze coverage alone never makes a Tron scan complete', () => {
		expect(computePartialCoverage('tron', { goplus: 'skipped', honeypot: 'skipped', chainabuse: 'skipped', sanctions: 'ran', tetherFreeze: 'ran' })).toBe(true);
	});

	it('a flag set from before the check existed still scores', () => {
		const flags = {
			blacklisted: false, phishing: false, honeypotRelated: false, stealingAttack: false, darkwebTransactions: false,
			cybercrime: false, moneyLaundering: false, financialCrime: false, blackmail: false, mixer: false, sanctioned: false,
		};
		expect(calculateScamScore(flags)).toEqual({ score: 0, level: 'clean' });
	});

	it('Agentics reads the answer as it stands: clear, frozen or unread, and passes only the first', async () => {
		const verify = { level: null, domain: null, claimedElsewhere: false };
		for (const [state, result] of [[false, 'pass'], [true, 'fail'], ['down', 'limited']] as const) {
			frozen = state;
			_resetTetherFreeze();
			const wallet = await checkWallet(ALICE);
			const readout = summarizeChecks({ wallet, verify, checkedAt: '2026-12-19T00:00:00.000Z', tron: true });
			expect([state, readout.result]).toEqual([state, result]);
			expect(readout.notRun).toEqual(['scam_screening']);
		}
	});
});
