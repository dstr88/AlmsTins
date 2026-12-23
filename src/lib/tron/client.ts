/**
 * Reads Tron through TronGrid (https://api.trongrid.io), the public Tron API. Read
 * only: no wallet connection, no signing, only public account data by address.
 *
 * An API key is optional. With TRONGRID_API_KEY set, every call sends it in the TRON-PRO-API-KEY
 * header; without one TronGrid still answers, at a lower rate limit. A call that times out, is rate
 * limited (429, or 403 when the keyless quota runs out) or fails (5xx) is tried again once, then
 * throws TronUnavailableError: callers show "unavailable", never a zero or an empty history.
 *
 * Pure of the database; `fetch` is injectable so tests run on recorded responses.
 */

export const TRONGRID_BASE_URL = 'https://api.trongrid.io';

/** One call gives up after this long. */
export const TRON_CALL_TIMEOUT_MS = 12_000;

/** Pause before the one retry of a rate-limited or failed call. */
const RETRY_PAUSE_MS = 1_500;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** TronGrid could not answer. Never means "zero". */
export class TronUnavailableError extends Error {
	constructor(message: string, readonly status: number | null = null) {
		super(message);
		this.name = 'TronUnavailableError';
	}
}

export interface TronRequestOptions {
	fetchImpl?: FetchLike;
	/** Base URL instead of TronGrid's (tests). */
	baseUrl?: string;
	timeoutMs?: number;
	/** The API key; defaults to TRONGRID_API_KEY from the environment. */
	apiKey?: string | null;
	/** Pause between a failed call and its retry (tests pass 0). */
	retryPauseMs?: number;
}

function apiKeyOf(opts: TronRequestOptions): string {
	if (opts.apiKey !== undefined) return (opts.apiKey ?? '').trim();
	return (process.env.TRONGRID_API_KEY ?? '').trim();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** True for an answer worth one more try: rate limited, out of keyless quota, or a server error. */
function retryable(status: number): boolean {
	return status === 429 || status === 403 || status >= 500;
}

/**
 * GET a TronGrid path (or a full TronGrid URL, as `meta.links.next` gives) and return its JSON.
 * Throws TronUnavailableError when no usable answer comes back, or when the answer says it failed.
 */
export async function tronGet(pathOrUrl: string, opts: TronRequestOptions = {}): Promise<Record<string, unknown>> {
	return tronRequest(pathOrUrl, {}, opts);
}

/**
 * POST a JSON body to a TronGrid path and return its JSON: the same host, key, timeout, single retry
 * and errors as tronGet. Only for TronGrid's read calls that take a body (a contract's read-only
 * function); Almstins never signs or sends a transaction.
 */
export async function tronPost(path: string, body: Record<string, unknown>, opts: TronRequestOptions = {}): Promise<Record<string, unknown>> {
	return tronRequest(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, opts);
}

async function tronRequest(
	pathOrUrl: string,
	init: { method?: string; headers?: Record<string, string>; body?: string },
	opts: TronRequestOptions,
): Promise<Record<string, unknown>> {
	const base = (opts.baseUrl ?? TRONGRID_BASE_URL).replace(/\/+$/, '');
	const url = /^https:\/\//.test(pathOrUrl) ? pathOrUrl : `${base}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
	// Only TronGrid's own host is ever called (a `next` link is followed only on it).
	if (!url.startsWith(`${base}/`)) throw new TronUnavailableError('refused a URL outside TronGrid');
	const doFetch: FetchLike = opts.fetchImpl ?? ((u, init) => fetch(u, init));
	const key = apiKeyOf(opts);
	const headers: Record<string, string> = { accept: 'application/json', ...init.headers };
	if (key) headers['TRON-PRO-API-KEY'] = key;

	let lastStatus: number | null = null;
	let lastError = '';
	for (let attempt = 0; attempt < 2; attempt++) {
		if (attempt > 0) await sleep(opts.retryPauseMs ?? RETRY_PAUSE_MS);
		const ctrl = new AbortController();
		const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? TRON_CALL_TIMEOUT_MS);
		try {
			const res = await doFetch(url, { ...init, headers, signal: ctrl.signal });
			lastStatus = res.status;
			if (!res.ok) {
				lastError = `HTTP ${res.status}`;
				if (retryable(res.status)) continue;
				break;
			}
			const json = (await res.json()) as unknown;
			if (!json || typeof json !== 'object' || Array.isArray(json)) {
				lastError = 'answer was not an object';
				continue;
			}
			const obj = json as Record<string, unknown>;
			if (obj.success === false) {
				lastError = typeof obj.error === 'string' ? obj.error.slice(0, 200) : 'answer said it failed';
				break;
			}
			return obj;
		} catch (err) {
			lastError = err instanceof Error ? err.message : String(err);
		} finally {
			clearTimeout(timer);
		}
	}
	throw new TronUnavailableError(`TronGrid unavailable: ${lastError}`, lastStatus);
}
