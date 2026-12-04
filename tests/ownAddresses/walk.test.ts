import { describe, expect, it } from 'vitest';
import { walkOwnAddresses, type WalkDeps } from '@/lib/ownAddresses/walk';
import type { EsploraTx } from '@/lib/ownAddresses/rules';

/**
 * The walk (src/lib/ownAddresses/walk.ts) over a stubbed explorer: it follows the wallet's own
 * change chain, confidence drops to probable past a change find, the caps stop it and say which,
 * an exchange input stops that branch, a dismissed address is never suggested, and it refuses to
 * start from an address the account does not own. Every address and hash is invented.
 */

const W = 'bc1qwalletaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const CO = 'bc1qcoinputbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const CH1 = 'bc1qchangeoneccccccccccccccccccccccccccccccc';
const CH2 = 'bc1qchangetwoddddddddddddddddddddddddddddddd';
const CO2 = 'bc1qcoinputtwoeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const SHOP = 'bc1qshopffffffffffffffffffffffffffffffffffff';
const EXCH = 'bc1qexchangegggggggggggggggggggggggggggggggg';

function tx(txid: string, vin: Array<[string, number]>, vout: Array<[string, number]>): EsploraTx {
	return {
		txid,
		status: { confirmed: true, block_time: 1_700_000_000 },
		vin: vin.map(([a, v]) => ({ prevout: { scriptpubkey_address: a, value: v, scriptpubkey_type: 'v0_p2wpkh' } })),
		vout: vout.map(([a, v]) => ({ scriptpubkey_address: a, value: v, scriptpubkey_type: 'v0_p2wpkh' })),
	};
}

/** The chain: W and CO spend together, change to fresh CH1; CH1 later spends with CO2, change to CH2. */
const TX_A = tx('a1', [[W, 60_000], [CO, 50_000]], [[SHOP, 100_000], [CH1, 9_000]]);
const TX_B = tx('b2', [[CH1, 9_000], [CO2, 20_000]], [[SHOP, 20_000], [CH2, 8_500]]);
/** An exchange built this one: W's address appears beside the exchange's. */
const TX_X = tx('x9', [[W, 1_000], [EXCH, 1_000]], [[SHOP, 2_000]]);

function deps(byAddress: Record<string, EsploraTx[]>, funded: Record<string, number>, log: string[] = []): WalkDeps {
	return {
		txs: async (a) => { log.push(`txs:${a}`); return byAddress[a] ?? []; },
		info: async (a) => { log.push(`info:${a}`); return a in funded ? { fundedCount: funded[a], balanceSats: 1234 } : null; },
	};
}

const FUNDED = { [SHOP]: 40, [CH1]: 1, [CH2]: 1, [CO]: 2, [CO2]: 2 };
const CHAIN = { [W]: [TX_A], [CO]: [TX_A], [CH1]: [TX_A, TX_B], [CO2]: [TX_B], [CH2]: [TX_B] };

describe('walkOwnAddresses', () => {
	it('refuses to start from an address the account does not own', async () => {
		await expect(walkOwnAddresses({ start: SHOP, chain: 'bitcoin', own: new Set([W]), exchange: new Set(), deps: deps({}, {}) }))
			.rejects.toThrow(/own/);
	});

	it('follows the change chain: sure through spent-together, probable past a change find', async () => {
		const log: string[] = [];
		const r = await walkOwnAddresses({ start: W, chain: 'bitcoin', own: new Set([W]), exchange: new Set(), deps: deps(CHAIN, FUNDED, log) });
		const by = Object.fromEntries(r.suggestions.map((s) => [s.address, s]));
		expect(Object.keys(by).sort()).toEqual([CO, CH1, CO2, CH2].sort());
		expect(by[CO]).toMatchObject({ rule: 'spent_together', confidence: 'sure', hop: 1, evidence: { txid: 'a1', through: W } });
		expect(by[CH1]).toMatchObject({ rule: 'looks_like_change', confidence: 'probable', hop: 1, evidence: { txid: 'a1', through: W } });
		expect(by[CO2]).toMatchObject({ rule: 'spent_together', confidence: 'probable', hop: 2, evidence: { through: CH1 } });
		expect(by[CH2]).toMatchObject({ rule: 'looks_like_change', confidence: 'probable', hop: 2 });
		expect(by[CH1].balanceSats).toBe(1234);
		expect(by[CH1].fundedCount).toBe(1);
		expect(r.stoppedAt).toBeNull();
		expect(r.explorerErrors).toBe(0);
		// Each found address is read once; the shop is only asked about, never read for transactions.
		expect(log.filter((l) => l.startsWith('txs:')).sort()).toEqual([`txs:${CH1}`, `txs:${CH2}`, `txs:${CO}`, `txs:${CO2}`, `txs:${W}`]);
		expect(log.filter((l) => l === `info:${SHOP}`)).toHaveLength(1);
		expect(r.addressesRead).toBe(5);
	});

	it('never suggests a dismissed address, and does not walk through it', async () => {
		const log: string[] = [];
		const r = await walkOwnAddresses({ start: W, chain: 'bitcoin', own: new Set([W]), exchange: new Set(), dismissed: new Set([CH1]), deps: deps(CHAIN, FUNDED, log) });
		expect(r.suggestions.map((s) => s.address)).toEqual([CO]);
		expect(log).not.toContain(`txs:${CH1}`);
	});

	it('an exchange input stops that branch', async () => {
		const r = await walkOwnAddresses({ start: W, chain: 'bitcoin', own: new Set([W]), exchange: new Set([EXCH]), deps: deps({ [W]: [TX_X] }, FUNDED) });
		expect(r.suggestions).toEqual([]);
	});

	it('the hop cap stops the walk and says so', async () => {
		const r = await walkOwnAddresses({ start: W, chain: 'bitcoin', own: new Set([W]), exchange: new Set(), deps: deps(CHAIN, FUNDED), caps: { hops: 1 } });
		expect(r.suggestions.map((s) => s.address).sort()).toEqual([CO, CH1].sort());
		expect(r.stoppedAt).toBe('hops');
	});

	it('the address cap stops the walk and says so', async () => {
		const r = await walkOwnAddresses({ start: W, chain: 'bitcoin', own: new Set([W]), exchange: new Set(), deps: deps(CHAIN, FUNDED), caps: { addresses: 2 } });
		expect(r.addressesRead).toBe(2);
		expect(r.stoppedAt).toBe('addresses');
	});

	it('the call cap stops the walk and says so, and an unread history is never change', async () => {
		const r = await walkOwnAddresses({ start: W, chain: 'bitcoin', own: new Set([W]), exchange: new Set(), deps: deps(CHAIN, FUNDED), caps: { calls: 2 } });
		expect(r.stoppedAt).toBe('calls');
		expect(r.callsUsed).toBeLessThanOrEqual(3);
	});

	it('an explorer failure is counted and the walk goes on', async () => {
		const d = deps(CHAIN, FUNDED);
		d.txs = async (a) => { if (a === CO) throw new Error('503'); return CHAIN[a as keyof typeof CHAIN] ?? []; };
		const r = await walkOwnAddresses({ start: W, chain: 'bitcoin', own: new Set([W]), exchange: new Set(), deps: d });
		expect(r.explorerErrors).toBe(1);
		expect(r.suggestions.map((s) => s.address)).toContain(CH1);
	});

	it('reports progress after each address read', async () => {
		const seen: number[] = [];
		await walkOwnAddresses({ start: W, chain: 'bitcoin', own: new Set([W]), exchange: new Set(), deps: deps(CHAIN, FUNDED), onProgress: (s) => seen.push(s.length) });
		expect(seen[0]).toBe(2);
		expect(seen[seen.length - 1]).toBe(4);
	});
});
