/**
 * How soon the health-factor alert cron looks at a wallet again, from what it just saw.
 *
 * The Render clock calls GET /api/cron/health-alerts every minute (src/lib/cron/clockSchedule.ts).
 * Asking Aave about every wallet every minute would hit its rate limits for no gain, so each alert
 * waits according to how close the wallet is to its own alert line (owner decision, Dec 5, 2026):
 *
 *   - within NEAR_BAND of the line, or already past it: every minute;
 *   - a 'below' alert whose market is at SAFE_ABOVE or higher: every 30 minutes;
 *   - otherwise: every 15 minutes;
 *   - no open position: every 30 minutes;
 *   - Aave's answer could not be read: again in 5 minutes.
 *
 * The distance is taken on the market closest to the line (Aave gives each market its own health
 * factor). The email rule is unchanged: at most one warning per wallet every 4 hours.
 *
 * Pure, so the cron and its tests share it.
 */
import type { AlertDirection, AlertPick } from './healthAlertChain';

export const NEAR_BAND = 0.2;
export const SAFE_ABOVE = 2.0;

export const CADENCE_MINUTES = {
	near: 1,
	normal: 15,
	safe: 30,
	noPositions: 30,
	fetchError: 5,
} as const;

/** The health factor of the market closest to the alert line, or null when there is none. */
export function closestToLine(healthFactors: readonly number[], direction: AlertDirection): number | null {
	if (healthFactors.length === 0) return null;
	return direction === 'above' ? Math.max(...healthFactors) : Math.min(...healthFactors);
}

/** Minutes until this alert is checked again, after a check that saw `pick` (null: Aave's answer could not be read). */
export function nextCheckMinutes(
	pick: AlertPick | null,
	healthFactors: readonly number[],
	threshold: number,
	direction: AlertDirection,
): number {
	if (pick === null) return CADENCE_MINUTES.fetchError;
	if (pick.status === 'no-positions') return CADENCE_MINUTES.noPositions;
	if (pick.status === 'triggered') return CADENCE_MINUTES.near;
	const hf = closestToLine(healthFactors, direction);
	if (hf === null) return CADENCE_MINUTES.noPositions;
	if (Math.abs(hf - threshold) <= NEAR_BAND) return CADENCE_MINUTES.near;
	if (direction === 'below' && hf >= SAFE_ABOVE) return CADENCE_MINUTES.safe;
	return CADENCE_MINUTES.normal;
}

/**
 * How long the "wait" entry lasts in the cache table, in seconds. Half a minute short of the
 * cadence, so the entry has expired by the clock's tick at that minute and not one tick later.
 */
export function waitSeconds(minutes: number): number {
	return Math.max(30, minutes * 60 - 30);
}
