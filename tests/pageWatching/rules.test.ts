import { describe, expect, it } from 'vitest';
import {
	afterCheck, ALL_ON, CLEAR, effectiveEvery, isConfirmed, isWatchEvery, needsPaidPlan, retryAtMs, toldState, WATCH_EVERY, WATCH_EVERY_MINUTES,
	type WatchNotice, type WatchOutcome, type WatchState, type WatchSwitches,
} from '../../src/lib/pageWatching/rules';
import { LINK_STALE_MS } from '../../src/lib/verifyAnchor';

/** When a watched page's owner is told, followed through time. */

const MIN = 60_000;
const T0 = Date.parse('2026-12-18T12:00:00Z');

/** Runs a page through time, checking whenever it is due, and lists every email with its minute. */
function follow(page: (minute: number) => WatchOutcome, o: { minutes: number; every?: number; on?: WatchSwitches; mail?: (minute: number) => boolean }) {
	let state: WatchState = CLEAR;
	const emails: [minute: number, what: string][] = [];
	const checks: number[] = [];
	let at = 0;
	while (at <= o.minutes) {
		checks.push(at);
		const now = T0 + at * MIN;
		const step = afterCheck(state, page(at), now, o.every ?? 60, o.on ?? ALL_ON);
		state = step.state;
		let next = step.nextAtMs;
		if (step.notice) {
			const sent = o.mail?.(at) ?? true;
			const what = (n: WatchNotice) => (n.kind === 'problem' ? n.problem : n.kind);
			emails.push([at, sent ? what(step.notice) : `${what(step.notice)} (not taken)`]);
			if (sent) state = toldState(state, step.notice); else next = retryAtMs(state, now, next);
		}
		expect(next).toBeGreaterThan(now);
		at = Math.ceil((next - T0) / MIN);
	}
	return { emails, checks, state };
}

describe('when all is well', () => {
	it('the page is read on the owner’s schedule and nothing is sent', () => {
		for (const every of WATCH_EVERY_MINUTES) {
			const r = follow(() => 'present', { minutes: 3 * 1380, every });
			expect(r.emails).toEqual([]);
			expect(r.checks[1]).toBe(every);
		}
	});
});

describe('a changed address', () => {
	it('is read again one minute later and told once, however long it lasts', () => {
		const r = follow((m) => (m < 60 ? 'present' : 'changed'), { minutes: 5000 });
		expect(r.emails).toEqual([[61, 'changed']]);
	});

	it('an owner on once a day doesn’t wait a day for the second read', () => {
		expect(follow(() => 'changed', { minutes: 3000, every: WATCH_EVERY.day }).emails).toEqual([[1, 'changed']]);
	});

	it('that is gone at the second read sends nothing', () => {
		expect(follow((m) => (m === 0 ? 'changed' : 'present'), { minutes: 500 }).emails).toEqual([]);
	});

	it('when it is right again, one more email; a second swap is a new problem', () => {
		const r = follow((m) => (m < 100 ? 'changed' : m < 400 ? 'present' : m < 600 ? 'changed' : 'present'), { minutes: 1500 });
		expect(r.emails.map((e) => e[1])).toEqual(['changed', 'right_again', 'changed', 'right_again']);
	});
});

describe('a missing mark and an unreachable page', () => {
	it('missing is told after 15 minutes', () => {
		expect(follow(() => 'missing', { minutes: 5000 }).emails).toEqual([[15, 'missing']]);
		expect(follow((m) => (m < 15 ? 'missing' : 'present'), { minutes: 500 }).emails).toEqual([]);
	});

	it('unreachable, or too long to read, is told after 24 hours', () => {
		for (const p of ['unreachable', 'too_large'] as const) {
			expect(follow(() => p, { minutes: 5000 }).emails).toEqual([[1440, p]]);
			expect(follow((m) => (m < 1400 ? p : 'present'), { minutes: 3000 }).emails).toEqual([]);
		}
	});

	it('a page that goes from missing to changed is told both, once each, and one "right again"', () => {
		const r = follow((m) => (m < 200 ? 'missing' : m < 400 ? 'changed' : m < 600 ? 'missing' : 'present'), { minutes: 1500 });
		expect(r.emails.map((e) => e[1])).toEqual(['missing', 'changed', 'right_again']);
	});
});

describe('an email the mail server didn’t take', () => {
	it('is tried again within minutes, and counts as told only once it is taken', () => {
		const r = follow(() => 'changed', { minutes: 3000, mail: (m) => m >= 12 });
		expect(r.emails).toEqual([[1, 'changed (not taken)'], [6, 'changed (not taken)'], [11, 'changed (not taken)'], [16, 'changed']]);
	});

	it('"right again" is tried again too', () => {
		const r = follow((m) => (m < 50 ? 'changed' : 'present'), { minutes: 3000, mail: (m) => m < 50 || m > 70 });
		expect(r.emails.map((e) => e[1]).filter((e) => !e.includes('not taken'))).toEqual(['changed', 'right_again']);
		expect(r.state).toEqual(CLEAR);
	});

	it('a long mail outage is tried hourly, not every few minutes', () => {
		expect(follow(() => 'changed', { minutes: 24 * 60, mail: () => false }).emails.length).toBeLessThan(60);
	});
});

describe('a switch that is off', () => {
	const off = (s: keyof WatchSwitches): WatchSwitches => ({ ...ALL_ON, [s]: false });

	it('stops that email and its "right again", and nothing else', () => {
		expect(follow((m) => (m < 500 ? 'changed' : 'present'), { minutes: 2000, on: off('changed') }).emails).toEqual([]);
		expect(follow((m) => (m < 500 ? 'missing' : 'present'), { minutes: 2000, on: off('changed') }).emails.map((e) => e[1])).toEqual(['missing', 'right_again']);
		expect(follow(() => 'too_large', { minutes: 3000, on: off('unreachable') }).emails).toEqual([]);
	});

	it('doesn’t stop the checks or hide the problem, and turning it on tells a problem that is still there', () => {
		const quiet = follow(() => 'changed', { minutes: 300, on: off('changed') });
		expect(quiet.checks.length).toBeGreaterThan(4);
		expect(quiet.state.problem).toBe('changed');
		expect(isConfirmed(quiet.state, T0 + 300 * MIN)).toBe(true);
		expect(afterCheck(quiet.state, 'changed', T0 + 301 * MIN, 60, ALL_ON).notice).toEqual({ kind: 'problem', problem: 'changed' });
	});
});

describe('how often', () => {
	it('every 15 minutes is for a paid plan, and a plan that ended goes back to hourly', () => {
		expect(WATCH_EVERY_MINUTES.filter(needsPaidPlan)).toEqual([15]);
		expect(effectiveEvery(15, true)).toBe(15);
		expect(effectiveEvery(15, false)).toBe(60);
		expect(effectiveEvery(360, false)).toBe(360);
	});

	it('only the four choices are accepted', () => {
		for (const v of [0, 1, 30, 1440, '60', null, NaN, -15]) expect(isWatchEvery(v)).toBe(false);
	});

	it('"once a day" confirms a payment link before its 24 hours are up', () => {
		expect(WATCH_EVERY.day * MIN).toBeLessThan(LINK_STALE_MS);
	});
});
