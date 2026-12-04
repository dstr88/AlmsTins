/**
 * Running a walk, and its 30-minute cache. The pattern of src/lib/approvals/cache.ts: a walk can
 * take longer than one web request may (Render cuts a request off at about 30 seconds), so it
 * runs as a background job per wallet. A request waits at most REQUEST_BUDGET_MS and answers with
 * the list so far, `complete: false`; the page then polls (`?poll=1`). A finished report is kept
 * in a bounded in-memory Map and in the `cache` table under the account's prefix, so a restart or
 * a poll on another instance still finds it. The suggestions themselves are written to
 * own_address_suggestions as the walk goes (store.ts); the cache only carries the last report.
 */

import { getCache, setCache } from '@/lib/tursoCache';
import type { UtxoChain } from '@/lib/sync/utxoChain';
import { walkOwnAddresses, type WalkDeps } from './walk';
import { liveExplorer } from './explorer';
import { listSuggestions, ownAndExchangeSets, upsertSuggestions } from './store';
import type { OwnAddressReport, OwnAddressSuggestion } from './types';

export const OWN_ADDRESSES_CACHE_TTL_SECONDS = 30 * 60;
export const REQUEST_BUDGET_MS = 20_000;
const FINISHED_JOB_TTL_MS = 5 * 60_000;
const MEM_MAX = 500;

type Job = {
	walletId: string;
	chain: UtxoChain;
	address: string;
	startedAt: number;
	soFar: OwnAddressSuggestion[];
	done: Promise<OwnAddressReport>;
	report: OwnAddressReport | null;
	finishedAt: number | null;
};

const mem = new Map<string, { expiresAt: number; report: OwnAddressReport }>();
const jobs = new Map<string, Job>();
let requestBudgetMs = REQUEST_BUDGET_MS;
let explorer: WalkDeps = liveExplorer;

export function ownAddressesCacheKey(tenantId: string, walletId: string): string {
	return `t:${tenantId}:own-addresses:${walletId}:v1`;
}

function remember(key: string, report: OwnAddressReport, expiresAt: number) {
	mem.delete(key);
	mem.set(key, { expiresAt, report });
	if (mem.size > MEM_MAX) mem.delete(mem.keys().next().value as string);
}

export async function readCachedReport(tenantId: string, walletId: string): Promise<OwnAddressReport | null> {
	const key = ownAddressesCacheKey(tenantId, walletId);
	const hit = mem.get(key);
	if (hit && hit.expiresAt > Date.now()) return hit.report;
	if (hit) mem.delete(key);
	try {
		const stored = await getCache<OwnAddressReport>(key);
		if (stored && stored.ok === true && stored.walletId === walletId && stored.complete === true) {
			remember(key, stored, Date.parse(stored.checkedAt) + OWN_ADDRESSES_CACHE_TTL_SECONDS * 1000);
			return stored;
		}
	} catch (err) {
		console.warn('[own-addresses] cache read failed', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
	}
	return null;
}

function liveJob(key: string): Job | null {
	const job = jobs.get(key);
	if (!job) return null;
	if (job.finishedAt !== null && Date.now() - job.finishedAt > FINISHED_JOB_TTL_MS) {
		jobs.delete(key);
		return null;
	}
	return job;
}

function snapshot(job: Job): OwnAddressReport {
	return job.report ?? {
		ok: true,
		walletId: job.walletId,
		chain: job.chain,
		address: job.address,
		checkedAt: new Date(job.startedAt).toISOString(),
		complete: false,
		suggestions: job.soFar,
		addressesRead: 0,
		callsUsed: 0,
		stoppedAt: null,
		explorerErrors: 0,
	};
}

export function isWalkRunning(tenantId: string, walletId: string): boolean {
	const job = liveJob(ownAddressesCacheKey(tenantId, walletId));
	return Boolean(job && job.report === null);
}

/** The running or just-finished job's report, or null when there is none in this process. */
export async function pollWalk(tenantId: string, walletId: string): Promise<OwnAddressReport | null> {
	const job = liveJob(ownAddressesCacheKey(tenantId, walletId));
	if (job) return snapshot(job);
	return readCachedReport(tenantId, walletId);
}

function startJob(tenantId: string, walletId: string, chain: UtxoChain, address: string): Job {
	const key = ownAddressesCacheKey(tenantId, walletId);
	const running = liveJob(key);
	if (running && running.report === null) return running;
	const job: Job = {
		walletId, chain, address, startedAt: Date.now(), soFar: [],
		done: Promise.resolve(null as unknown as OwnAddressReport),
		report: null, finishedAt: null,
	};
	job.done = (async () => {
		try {
			const [{ own, exchange }, stored] = await Promise.all([ownAndExchangeSets(tenantId), listSuggestions(tenantId, chain)]);
			const dismissed = new Set(stored.filter((s) => s.status === 'dismissed').map((s) => s.address));
			const result = await walkOwnAddresses({
				start: address, chain, own, exchange, dismissed, deps: explorer,
				onProgress: (s) => { job.soFar = s; },
			});
			await upsertSuggestions(tenantId, walletId, result.suggestions).catch((err) =>
				console.warn('[own-addresses] store write failed', err instanceof Error ? err.message.slice(0, 120) : 'unknown'),
			);
			const report: OwnAddressReport = {
				ok: true, walletId, chain, address, checkedAt: new Date().toISOString(), complete: true,
				suggestions: result.suggestions, addressesRead: result.addressesRead, callsUsed: result.callsUsed,
				stoppedAt: result.stoppedAt, explorerErrors: result.explorerErrors,
			};
			job.report = report;
			remember(key, report, Date.now() + OWN_ADDRESSES_CACHE_TTL_SECONDS * 1000);
			await setCache(key, report, OWN_ADDRESSES_CACHE_TTL_SECONDS).catch((err) =>
				console.warn('[own-addresses] cache write failed', err instanceof Error ? err.message.slice(0, 120) : 'unknown'),
			);
			return report;
		} catch (err) {
			console.error('[own-addresses] walk failed', err instanceof Error ? err.message.slice(0, 160) : 'unknown');
			job.report = { ...snapshot(job), complete: true, explorerErrors: 1 };
			return job.report;
		} finally {
			job.finishedAt = Date.now();
		}
	})();
	jobs.set(key, job);
	if (jobs.size > MEM_MAX) jobs.delete(jobs.keys().next().value as string);
	return job;
}

/** Starts (or joins) a walk and answers within the request budget: the finished report, or the list so far. */
export async function startWalk(tenantId: string, walletId: string, chain: UtxoChain, address: string): Promise<OwnAddressReport> {
	const job = startJob(tenantId, walletId, chain, address);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const budget = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), requestBudgetMs); });
	const finished = await Promise.race([job.done, budget]);
	clearTimeout(timer);
	return finished ?? snapshot(job);
}

/** @internal tests */
export function _clearOwnAddressesCache() { mem.clear(); jobs.clear(); }
/** @internal tests */
export function _setRequestBudgetMs(ms: number) { requestBudgetMs = ms; }
/** @internal tests */
export function _setExplorer(deps: WalkDeps) { explorer = deps; }
