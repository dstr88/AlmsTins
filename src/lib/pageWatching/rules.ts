/**
 * Watching a page that shows a payment address or link: how often it is read, when a problem is
 * sure enough to tell, and that each problem is told once.
 *
 * A page is read on the owner's schedule while all is well. When something is wrong it is read again
 * soon (a minute after a change, 15 minutes after a missing mark), and the owner is told only if
 * the problem is still there. A page that can't be reached is told after 24 hours, since sites go
 * down for maintenance. Each kind of problem is told once, and once more when the page is right
 * again. Turning an email off stops the email only; the page is still read and the dashboard still
 * shows the problem.
 *
 * Pure: no clock, no database. Times are milliseconds; intervals are minutes.
 */
import { retryDelayMs } from '../tellOnce';

/** The address or link is marked on the page, and every mark holds something on the owner's list. */
export type WatchOutcome = 'present' | WatchProblem;
export type WatchProblem =
	/** A mark holds something that isn't on the owner's list. */
	| 'changed'
	/** The address or its mark isn't on the page. */
	| 'missing'
	| 'unreachable'
	/** The page is longer than is read, and the mark wasn't in the part that was. */
	| 'too_large';

export const WATCH_PROBLEMS: readonly WatchProblem[] = ['changed', 'missing', 'unreachable', 'too_large'];
export const isWatchProblem = (v: unknown): v is WatchProblem => (WATCH_PROBLEMS as readonly unknown[]).includes(v);

/** The three emails an owner can turn off. A page too large to read goes with the one it can't reach. */
export type WatchSwitch = 'changed' | 'missing' | 'unreachable';
export const WATCH_SWITCHES: readonly WatchSwitch[] = ['changed', 'missing', 'unreachable'];
export type WatchSwitches = Record<WatchSwitch, boolean>;
export const ALL_ON: WatchSwitches = { changed: true, missing: true, unreachable: true };
export const switchOf = (problem: WatchProblem): WatchSwitch => (problem === 'too_large' ? 'unreachable' : problem);

/**
 * How often a page can be read. "Once a day" is 23 hours: a watched payment link reads Verified
 * only while its page was confirmed in the last 24 (src/lib/verifyAnchor.ts LINK_STALE_MS), and a
 * check every 24 would leave a gap each day.
 */
export const WATCH_EVERY = { quarter: 15, hour: 60, sixHours: 360, day: 23 * 60 } as const;
export const WATCH_EVERY_MINUTES: readonly number[] = Object.values(WATCH_EVERY);
export const WATCH_EVERY_DEFAULT = WATCH_EVERY.hour;
/** Every 15 minutes comes with Business and Pro. */
export const needsPaidPlan = (minutes: number): boolean => minutes < WATCH_EVERY.hour;
export const isWatchEvery = (v: unknown): v is number => typeof v === 'number' && WATCH_EVERY_MINUTES.includes(v);
/** What a page is really read at: a plan that ended keeps the page watched, hourly. */
export const effectiveEvery = (minutes: number, paid: boolean): number => (!paid && needsPaidPlan(minutes) ? WATCH_EVERY.hour : minutes);

const MINUTE = 60_000;
/** How long a problem has to last before it is told. */
export const TELL_AFTER_MINUTES: Record<WatchProblem, number> = { changed: 1, missing: 15, unreachable: 24 * 60, too_large: 24 * 60 };
/** While a problem lasts, the page is read at least this often. */
const FOLLOW_UP_MINUTES = 60;

export interface WatchState {
	problem: WatchProblem | null;
	/** When this problem was first seen, without a break. */
	sinceMs: number | null;
	/** The problems the mail server took an email about since the page was last right. */
	told: readonly WatchProblem[];
}
export const CLEAR: WatchState = { problem: null, sinceMs: null, told: [] };

export type WatchNotice = { kind: 'problem'; problem: WatchProblem } | { kind: 'right_again' };

export interface WatchStep {
	state: WatchState;
	/** The email that is due now, or null. */
	notice: WatchNotice | null;
	nextAtMs: number;
}

/** True once a problem has lasted long enough to be told. */
export function isConfirmed(state: WatchState, nowMs: number): boolean {
	return state.problem !== null && state.sinceMs !== null && nowMs - state.sinceMs >= TELL_AFTER_MINUTES[state.problem] * MINUTE;
}

/** What one finished check means. The caller stores the state, sends the notice, and then records it with toldState(). */
export function afterCheck(before: WatchState, outcome: WatchOutcome, nowMs: number, everyMinutes: number, on: WatchSwitches): WatchStep {
	if (outcome === 'present') {
		const tell = before.told.some((p) => on[switchOf(p)]);
		return {
			state: tell ? { problem: null, sinceMs: null, told: before.told } : CLEAR,
			notice: tell ? { kind: 'right_again' } : null,
			nextAtMs: nowMs + everyMinutes * MINUTE,
		};
	}
	const sinceMs = before.problem === outcome && before.sinceMs !== null ? before.sinceMs : nowMs;
	const state: WatchState = { problem: outcome, sinceMs, told: before.told };
	const confirmed = isConfirmed(state, nowMs);
	const followUp = Math.min(everyMinutes, FOLLOW_UP_MINUTES) * MINUTE;
	return {
		state,
		notice: confirmed && !before.told.includes(outcome) && on[switchOf(outcome)] ? { kind: 'problem', problem: outcome } : null,
		nextAtMs: confirmed ? nowMs + followUp : Math.min(sinceMs + TELL_AFTER_MINUTES[outcome] * MINUTE, nowMs + followUp),
	};
}

/** The state once the mail server took the notice. */
export function toldState(state: WatchState, notice: WatchNotice): WatchState {
	return notice.kind === 'right_again' ? CLEAR : { ...state, told: [...state.told, notice.problem] };
}

/** When to try again after the mail server didn't take the notice. Never later than the next check would be. */
export function retryAtMs(state: WatchState, nowMs: number, nextAtMs: number): number {
	return Math.min(nextAtMs, nowMs + retryDelayMs(state.sinceMs === null ? 0 : nowMs - state.sinceMs));
}
