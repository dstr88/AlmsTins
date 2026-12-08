import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ECB_HISTORY_URL, _resetEcbRates, getEcbRates } from '@/lib/fx/server/ecbDailyRates';
import { ecbHistoryXml } from '../helpers/ecbFixture';

/**
 * Downloading the ECB rate file: one request for everyone, kept in memory, and a failure that is
 * never kept as an answer. The file is a fake; nothing leaves the process.
 */

const XML = ecbHistoryXml();
let fetchMock: ReturnType<typeof vi.fn>;
let respond: () => Promise<Response> | Response;

beforeEach(() => {
	_resetEcbRates();
	respond = () => new Response(XML, { status: 200 });
	fetchMock = vi.fn(async () => respond());
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('the ECB rate file', () => {
	it('asks for the one public file and names nothing else: no currency, date, amount or user', async () => {
		await getEcbRates();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const url = String(fetchMock.mock.calls[0][0]);
		expect(url).toBe(ECB_HISTORY_URL);
		expect(url).toBe('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml');
		expect(new URL(url).search).toBe('');
		const init = fetchMock.mock.calls[0][1] as RequestInit | undefined;
		expect(init?.body).toBeUndefined();
		expect(init?.headers).toBeUndefined();
	});

	it('is downloaded once for callers that arrive together, then served from memory', async () => {
		const [a, b, c] = await Promise.all([getEcbRates(), getEcbRates(), getEcbRates()]);
		expect(a).not.toBeNull();
		expect(b).toBe(a);
		expect(c).toBe(a);
		await getEcbRates();
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('is downloaded again after six hours, so a new day\'s rate is picked up', async () => {
		const now = Date.now();
		await getEcbRates(now);
		await getEcbRates(now + 5 * 60 * 60 * 1000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		await getEcbRates(now + 6 * 60 * 60 * 1000 + 1);
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it.each([
		['an error status', () => new Response('unavailable', { status: 503 })],
		['a page that is not the file', () => new Response('<html>We are experiencing some problems</html>', { status: 200 })],
		['no answer', () => Promise.reject(new Error('network down'))],
	])('%s gives no rates, never throws, and is not asked again for a minute', async (_name, answer) => {
		respond = answer;
		const now = Date.now();
		expect(await getEcbRates(now)).toBeNull();
		expect(await getEcbRates(now + 30_000)).toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(1);

		// A minute later it is asked again, and a good answer is used.
		respond = () => new Response(XML, { status: 200 });
		expect(await getEcbRates(now + 61_000)).not.toBeNull();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});
});
