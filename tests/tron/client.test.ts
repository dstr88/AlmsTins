import { describe, expect, it } from 'vitest';
import { tronGet, TronUnavailableError } from '@/lib/tron/client';

/**
 * TronGrid calls: the API key goes in TRON-PRO-API-KEY when there is one, and only then; a rate
 * limit or server error is tried once more; a refusal (4xx) is not; no URL outside TronGrid is ever
 * fetched; an answer that says it failed throws.
 */

function recorder(answers: Array<{ status: number; body?: unknown } | Error>) {
	const calls: Array<{ url: string; headers: Record<string, string> }> = [];
	const fetchImpl = async (url: string, init?: RequestInit) => {
		calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
		const next = answers.shift() ?? { status: 200, body: { data: [], success: true } };
		if (next instanceof Error) throw next;
		return new Response(JSON.stringify(next.body ?? {}), { status: next.status });
	};
	return { calls, fetchImpl };
}

describe('tronGet', () => {
	it('sends the API key header only when a key is set', async () => {
		const withKey = recorder([{ status: 200, body: { success: true } }]);
		await tronGet('/v1/accounts/x', { fetchImpl: withKey.fetchImpl, apiKey: 'invented-key' });
		expect(withKey.calls[0].headers['TRON-PRO-API-KEY']).toBe('invented-key');

		const noKey = recorder([{ status: 200, body: { success: true } }]);
		await tronGet('/v1/accounts/x', { fetchImpl: noKey.fetchImpl, apiKey: null });
		expect(noKey.calls[0].headers['TRON-PRO-API-KEY']).toBeUndefined();
	});

	it('tries a rate-limited call once more', async () => {
		const r = recorder([{ status: 429 }, { status: 200, body: { success: true, data: [1] } }]);
		const json = await tronGet('/v1/x', { fetchImpl: r.fetchImpl, apiKey: null, retryPauseMs: 0 });
		expect(json.data).toEqual([1]);
		expect(r.calls).toHaveLength(2);
	});

	it('gives up after two failures with TronUnavailableError', async () => {
		const r = recorder([{ status: 503 }, new Error('socket hang up')]);
		await expect(tronGet('/v1/x', { fetchImpl: r.fetchImpl, apiKey: null, retryPauseMs: 0 })).rejects.toBeInstanceOf(TronUnavailableError);
		expect(r.calls).toHaveLength(2);
	});

	it('does not retry a refusal such as 400', async () => {
		const r = recorder([{ status: 400 }]);
		await expect(tronGet('/v1/x', { fetchImpl: r.fetchImpl, apiKey: null, retryPauseMs: 0 })).rejects.toBeInstanceOf(TronUnavailableError);
		expect(r.calls).toHaveLength(1);
	});

	it('throws when the answer says it failed', async () => {
		const r = recorder([{ status: 200, body: { success: false, error: 'bad address' } }]);
		await expect(tronGet('/v1/x', { fetchImpl: r.fetchImpl, apiKey: null })).rejects.toThrow(/bad address/);
	});

	it('never fetches a URL outside TronGrid', async () => {
		const r = recorder([]);
		await expect(tronGet('https://example.invalid/v1/x', { fetchImpl: r.fetchImpl, apiKey: null })).rejects.toBeInstanceOf(TronUnavailableError);
		await expect(tronGet('https://api.trongrid.io.example.invalid/v1/x', { fetchImpl: r.fetchImpl, apiKey: null })).rejects.toBeInstanceOf(TronUnavailableError);
		expect(r.calls).toHaveLength(0);
	});
});
