import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tronAddressParameter } from '@/lib/tron/address';
import { tronPost, TronUnavailableError } from '@/lib/tron/client';
import { resetReadFailureLog } from '@/lib/activityReadLog';
import { FROZEN_TTL_MS, NOT_FROZEN_TTL_MS, _resetTetherFreeze, parseTetherFreeze, readTetherFreeze } from '@/lib/tron/tetherFreeze';
import { ALICE, BOB, HEX_ALICE, HEX_BOB } from './fixtures';

/**
 * Tether's freeze list, read from its own contract: three answers (frozen, not frozen, unread), and
 * nothing short of a whole, well-formed true or false is ever either of the first two. The reply shape
 * is TronGrid's own (recorded Dec 19, 2026), with invented addresses.
 */

const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const param = (hex: string) => hex.slice(2).padStart(64, '0');
const TRUE = '1'.padStart(64, '0');
const FALSE = '0'.repeat(64);

/** TronGrid's answer to a read-only contract call. */
function reply(value: string, parameter = param(HEX_ALICE)): Record<string, unknown> {
	return {
		result: { result: true },
		energy_used: 915,
		constant_result: [value],
		transaction: {
			ret: [{}],
			raw_data: { contract: [{ parameter: { value: { owner_address: USDT, contract_address: USDT, data: `e47d6060${parameter}` } }, type: 'TriggerSmartContract' }] },
		},
	};
}

function recorder(...answers: Array<{ status?: number; body: unknown } | Error>) {
	const calls: Array<{ url: string; init: RequestInit }> = [];
	const fetchImpl = async (url: string, init?: RequestInit) => {
		calls.push({ url, init: init ?? {} });
		const next = answers.length > 1 ? answers.shift()! : answers[0];
		if (next instanceof Error) throw next;
		return new Response(typeof next.body === 'string' ? next.body : JSON.stringify(next.body), { status: next.status ?? 200 });
	};
	return { calls, opts: { fetchImpl, apiKey: null, retryPauseMs: 0 } };
}

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	_resetTetherFreeze();
	resetReadFailureLog();
	warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('the address as a contract argument', () => {
	it('is the 20-byte account id, padded to 32 bytes', () => {
		expect(tronAddressParameter(ALICE)).toBe(param(HEX_ALICE));
		expect(tronAddressParameter(USDT)).toBe('000000000000000000000000a614f803b6fd780986a42c78ec9c7f77e6ded13c');
	});

	it('is null for a mistyped address or anything else', () => {
		expect(tronAddressParameter('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u')).toBeNull();
		expect(tronAddressParameter('0x2222222222222222222222222222222222222222')).toBeNull();
		expect(tronAddressParameter(null)).toBeNull();
	});
});

describe('parseTetherFreeze', () => {
	const p = param(HEX_ALICE);

	it('a whole true is frozen, a whole false is not frozen', () => {
		expect(parseTetherFreeze(reply(TRUE), p)).toBe('frozen');
		expect(parseTetherFreeze(reply(FALSE), p)).toBe('not_frozen');
	});

	it.each<[string, unknown]>([
		['an empty value (a reverted call)', { ...reply(''), constant_result: [''] }],
		['a short zero', reply('0')],
		['a short one', reply('01')],
		['a number that is not 0 or 1', reply('2'.padStart(64, '0'))],
		['a set high byte', reply(`1${'0'.repeat(63)}`)],
		['two values', { ...reply(FALSE), constant_result: [FALSE, FALSE] }],
		['a longer value', reply(FALSE + FALSE)],
		['no value', { ...reply(FALSE), constant_result: [] }],
		['a value that is not text', { ...reply(FALSE), constant_result: [0] }],
		['no constant_result', { result: { result: true } }],
		['no result', { constant_result: [FALSE] }],
		['a call that did not succeed', { ...reply(FALSE), result: { result: false } }],
		['an error beside a value', { ...reply(FALSE), result: { result: true, message: 'REVERT opcode executed' } }],
		['an error code', { result: { code: 'OTHER_ERROR', message: 'exception decoding Hex string' } }],
		['the rate-limit answer', { Error: 'the key exceeds the frequency limit and is suspended for 5 s' }],
		['an answer about another address', reply(FALSE, param(HEX_BOB))],
		['null', null],
		['a list', [FALSE]],
		['text', 'false'],
	])('%s is unread, never an answer', (_label, body) => {
		expect(parseTetherFreeze(body, p)).toBe('unread');
	});

	it('an answer that repeats no call still reads', () => {
		expect(parseTetherFreeze({ result: { result: true }, constant_result: [TRUE] }, p)).toBe('frozen');
	});
});

describe('readTetherFreeze', () => {
	it('asks Tether’s contract, and only that, with a read-only call', async () => {
		const r = recorder({ body: reply(TRUE) });
		expect(await readTetherFreeze(ALICE, r.opts)).toBe('frozen');
		expect(r.calls).toHaveLength(1);
		expect(r.calls[0].url).toBe('https://api.trongrid.io/wallet/triggerconstantcontract');
		expect(r.calls[0].init.method).toBe('POST');
		expect(JSON.parse(String(r.calls[0].init.body))).toEqual({
			owner_address: USDT, contract_address: USDT, function_selector: 'isBlackListed(address)', parameter: param(HEX_ALICE), visible: true,
		});
	});

	it('never asks about a mistyped address: unread, no call', async () => {
		const r = recorder({ body: reply(FALSE) });
		expect(await readTetherFreeze('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u', r.opts)).toBe('unread');
		expect(await readTetherFreeze('0x2222222222222222222222222222222222222222', r.opts)).toBe('unread');
		expect(r.calls).toHaveLength(0);
	});

	it('a failed call is tried once more, then unread', async () => {
		const down = recorder({ status: 503, body: {} });
		expect(await readTetherFreeze(ALICE, down.opts)).toBe('unread');
		expect(down.calls).toHaveLength(2);

		const back = recorder({ status: 429, body: {} }, { body: reply(FALSE) });
		expect(await readTetherFreeze(BOB, { ...back.opts })).toBe('unread'); // the recorded reply is about ALICE
		expect(await readTetherFreeze(ALICE, recorder(new Error('socket hang up'), { body: reply(FALSE) }).opts)).toBe('not_frozen');
	});

	it('a failed read is never remembered: the next question asks again', async () => {
		expect(await readTetherFreeze(ALICE, recorder({ status: 503, body: {} }).opts)).toBe('unread');
		const r = recorder({ body: reply(TRUE) });
		expect(await readTetherFreeze(ALICE, r.opts)).toBe('frozen');
		expect(r.calls).toHaveLength(1);
	});

	it('an answer is reused for a while: a minute for not frozen, longer for frozen', async () => {
		vi.useFakeTimers({ now: Date.parse('2026-12-19T12:00:00Z'), toFake: ['Date'] });
		const r = recorder({ body: reply(FALSE) }, { body: reply(TRUE) });
		expect(await readTetherFreeze(ALICE, r.opts)).toBe('not_frozen');
		vi.setSystemTime(Date.now() + NOT_FROZEN_TTL_MS - 1);
		expect(await readTetherFreeze(ALICE, r.opts)).toBe('not_frozen');
		expect(r.calls).toHaveLength(1);

		vi.setSystemTime(Date.now() + 1);
		expect(await readTetherFreeze(ALICE, r.opts)).toBe('frozen');
		vi.setSystemTime(Date.now() + FROZEN_TTL_MS - 1);
		expect(await readTetherFreeze(ALICE, r.opts)).toBe('frozen');
		expect(r.calls).toHaveLength(2);
		vi.setSystemTime(Date.now() + 1);
		await readTetherFreeze(ALICE, r.opts);
		expect(r.calls).toHaveLength(3);
	});

	it('the same question asked twice at once is one call', async () => {
		const r = recorder({ body: reply(FALSE) });
		expect(await Promise.all([readTetherFreeze(ALICE, r.opts), readTetherFreeze(ALICE, r.opts)])).toEqual(['not_frozen', 'not_frozen']);
		expect(r.calls).toHaveLength(1);
	});

	it('logs why a read failed, and never the address', async () => {
		await readTetherFreeze(ALICE, recorder({ status: 400, body: {} }).opts);
		await readTetherFreeze(BOB, recorder({ body: { success: false, error: `bad ${BOB} ${HEX_BOB} ${param(HEX_BOB)}` } }).opts);
		await readTetherFreeze(ALICE, recorder({ body: { Error: `about ${ALICE}` } }).opts);
		const lines = warn.mock.calls.map((c: unknown[]) => String(c[0]));
		expect(lines.length).toBeGreaterThan(0);
		expect(lines[0]).toContain('HTTP 400');
		for (const line of lines) {
			for (const secret of [ALICE, BOB, HEX_ALICE.slice(2), HEX_BOB.slice(2)]) expect(line).not.toContain(secret);
		}
	});
});

describe('tronPost', () => {
	it('sends the key header, and refuses a URL outside TronGrid', async () => {
		const r = recorder({ body: { ok: 1 } });
		await tronPost('/wallet/x', { a: 1 }, { ...r.opts, apiKey: 'invented-key' });
		expect(r.calls[0].init.headers).toMatchObject({ 'TRON-PRO-API-KEY': 'invented-key', 'content-type': 'application/json' });
		await expect(tronPost('https://example.invalid/x', {}, r.opts)).rejects.toBeInstanceOf(TronUnavailableError);
		expect(r.calls).toHaveLength(1);
	});
});
