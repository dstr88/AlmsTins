/** What the dashboard shows of page watching, for one account. */
import { getVerifyEntitlements } from '@/lib/verifyEntitlements';
import { isConfirmed, type WatchProblem, type WatchSwitches } from '../rules';
import { readChanges, type LogLine } from '@/lib/settingChanges/server/store';
import { listWatched, readSwitches, type WatchChange } from './store';

export const LOG_SHOWN = 50;

export interface WatchPageView {
	destinationId: string;
	url: string;
	everyMinutes: number;
	checkedAt: string | null;
	nextAt: string | null;
	problem: WatchProblem | null;
	problemSince: string | null;
	/** False while the problem is waiting for its second read. */
	confirmed: boolean;
	told: boolean;
	found: string[];
}
export type WatchView = { ok: true; open: false } | {
	ok: true; open: true;
	/** Business and Pro: every 15 minutes may be chosen. */
	paid: boolean;
	switches: WatchSwitches;
	pages: WatchPageView[];
	log: LogLine<WatchChange>[];
};

export async function watchView(tenantId: string, nowMs: number = Date.now()): Promise<WatchView> {
	const [plan, switches, watched, log] = await Promise.all([getVerifyEntitlements(tenantId), readSwitches(tenantId), listWatched(tenantId), readChanges<WatchChange>(tenantId, 'verify_watch', LOG_SHOWN)]);
	return {
		ok: true, open: true, paid: plan.plan !== 'free', switches, log,
		pages: watched.map((w) => ({
			destinationId: w.id, url: w.url, everyMinutes: w.everyMinutes, checkedAt: w.checkedAt, nextAt: w.nextAt, problem: w.state.problem,
			problemSince: w.state.sinceMs === null ? null : new Date(w.state.sinceMs).toISOString(),
			confirmed: isConfirmed(w.state, nowMs), told: w.state.problem !== null && w.state.told.includes(w.state.problem), found: w.found,
		})),
	};
}
