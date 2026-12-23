/**
 * Reading watched pages: the job's run over everything that is due, the read when a page is saved,
 * and "Check now". One read serves every destination the account watches on that page.
 *
 * A check is stored first and told second, and only by whoever stored it, so two checks that meet
 * send one email. Something counts as told only once the mail server took the email; otherwise the
 * page comes round again within minutes and the email is tried again.
 */
import { getVerifyEntitlements } from '@/lib/verifyEntitlements';
import { tell } from '@/lib/tellOnce';
import { safeFetchPublicPage } from '@/lib/verifyProof';
import { comparePage, readPage, type OwnValue } from '../compare';
import { afterCheck, effectiveEvery, retryAtMs, toldState, type WatchOutcome } from '../rules';
import { sendWatchAlert } from './mail';
import { listDue, listWatched, ownValues, readSwitches, storeCheck, storeTold, type Watched } from './store';

/** Two megabytes: a large shop page with room to spare. */
export const PAGE_MAX_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;

/** Everything known from one read: what went wrong, or what the page marks. */
export type PageRead =
	| { ok: true; html: string; truncated: boolean }
	| { ok: false; reason: 'invalid_url' | 'unreachable' | 'redirects' };

export async function fetchPage(url: string): Promise<PageRead> {
	const res = await safeFetchPublicPage(url, { maxBytes: PAGE_MAX_BYTES, maxRedirects: MAX_REDIRECTS });
	return res.ok ? { ok: true, html: res.text, truncated: res.truncated } : { ok: false, reason: res.code };
}

/** What a read means for one watched destination. */
export function outcomeOf(read: PageRead, watched: OwnValue, own: readonly OwnValue[], watchedIds: readonly string[]): { outcome: WatchOutcome; found: string[] } {
	if (!read.ok) return { outcome: 'unreachable', found: [] };
	const c = comparePage(readPage(read.html), watched, own, watchedIds);
	if (c.outcome === 'changed') return { outcome: 'changed', found: c.foreign };
	return { outcome: c.outcome === 'missing' && read.truncated ? 'too_large' : c.outcome, found: [] };
}

export interface CheckDeps {
	fetch: (url: string) => Promise<PageRead>;
	send: typeof sendWatchAlert;
	now: () => number;
}
const LIVE: CheckDeps = { fetch: fetchPage, send: sendWatchAlert, now: () => Date.now() };

export interface CheckCounts { checked: number; changed: number; missing: number; unreachable: number; tooLarge: number; emailed: number; emailFailed: number }
export const noCounts = (): CheckCounts => ({ checked: 0, changed: 0, missing: 0, unreachable: 0, tooLarge: 0, emailed: 0, emailFailed: 0 });

/** Check one account's destinations that share a page. */
async function checkPage(tenantId: string, due: readonly Watched[], watchedHere: readonly string[], counts: CheckCounts, deps: CheckDeps): Promise<void> {
	const [read, own, on, plan] = await Promise.all([deps.fetch(due[0].url), ownValues(tenantId), readSwitches(tenantId), getVerifyEntitlements(tenantId)]);
	for (const w of due) {
		const { outcome, found } = outcomeOf(read, w, own, watchedHere);
		const now = deps.now();
		const step = afterCheck(w.state, outcome, now, effectiveEvery(w.everyMinutes, plan.plan !== 'free'), on);
		if (!(await storeCheck(w, { outcome, state: step.state, found, atMs: now, nextAtMs: step.nextAtMs }))) continue;
		counts.checked++;
		if (outcome === 'changed') counts.changed++;
		else if (outcome === 'missing') counts.missing++;
		else if (outcome === 'unreachable') counts.unreachable++;
		else if (outcome === 'too_large') counts.tooLarge++;
		if (!step.notice) continue;
		const { notice } = step;
		const sent = await tell(() => deps.send(w, notice), {
			told: () => storeTold(w, now, { state: toldState(step.state, notice) }),
			tryAgain: () => storeTold(w, now, { retryAtMs: retryAtMs(step.state, now, step.nextAtMs) }),
		});
		if (sent) counts.emailed++; else counts.emailFailed++;
	}
}

const AT_ONCE = 5;

/**
 * Every page whose turn it is. Pages not started within the budget keep their turn, and a page whose
 * check fails keeps it too, so the next run picks them up.
 */
export async function checkDuePages(o: { budgetMs: number; limit?: number }, deps: CheckDeps = LIVE): Promise<CheckCounts & { due: number; left: number; errors: number }> {
	const startedAt = Date.now();
	const due = await listDue(deps.now(), o.limit ?? 200);
	const counts = noCounts();
	const groups = [...Map.groupBy(due, (w) => JSON.stringify([w.tenantId, w.url])).values()];
	let errors = 0;
	let left = 0;
	const next = groups.values();
	await Promise.all(Array.from({ length: AT_ONCE }, async () => {
		for (const group of next) {
			if (Date.now() - startedAt > o.budgetMs) { left += group.length; continue; }
			const { tenantId, url } = group[0];
			try {
				const here = (await listWatched(tenantId)).filter((w) => w.url === url).map((w) => w.id);
				await checkPage(tenantId, group, here, counts, deps);
			} catch (err) {
				errors++;
				// Never the page or the account: this line is in a shared log.
				console.error('[page-watch] a page could not be checked', err instanceof Error ? err.name : 'error');
			}
		}
	}));
	return { due: due.length, ...counts, left, errors };
}

/** "Check now": the same check as the job's, for one destination. False when it isn't being watched. */
export async function checkNow(tenantId: string, id: string, deps: CheckDeps = LIVE): Promise<boolean> {
	const watched = await listWatched(tenantId);
	const w = watched.find((x) => x.id === id);
	if (!w) return false;
	await checkPage(tenantId, [w], watched.filter((x) => x.url === w.url).map((x) => x.id), noCounts(), deps);
	return true;
}

export type SaveRefusal =
	| 'invalid_url' | 'unreachable' | 'redirects' | 'too_large'
	/** The page was read and has no mark with anything in it. */
	| 'no_mark'
	/** It has marks, and this address or link isn't in one. */
	| 'not_this_one'
	/** It marks something that isn't on the owner's list. */
	| 'foreign';

/** Read a page before watching it: only a page that is right today is watched, or the first check would be an alarm. */
export async function readBeforeSaving(tenantId: string, target: OwnValue, url: string, deps: Pick<CheckDeps, 'fetch'> = LIVE): Promise<{ ok: true } | { ok: false; reason: SaveRefusal; found: string[] }> {
	const [read, own] = await Promise.all([deps.fetch(url), ownValues(tenantId)]);
	if (!read.ok) return { ok: false, reason: read.reason, found: [] };
	const page = readPage(read.html);
	const c = comparePage(page, target, own);
	if (c.foreign.length) return { ok: false, reason: 'foreign', found: c.foreign.slice(0, 5).map((v) => v.slice(0, 200)) };
	if (c.marked) return { ok: true };
	return { ok: false, reason: read.truncated ? 'too_large' : page.values.size === 0 ? 'no_mark' : 'not_this_one', found: [] };
}
