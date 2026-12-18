/**
 * The rows of page watching: the watched pages (columns of verify_destinations), the account's email
 * switches, and the changes to either, each written with its line in the account's record
 * (src/lib/settingChanges/). Every statement names the tenant, except the job's list of due pages.
 */
import { db } from '@/lib/db';
import { NOT_PAUSED, ensureVerifyTables, type DestinationKind } from '@/lib/verifyRegistry';
import { changeWithRecord, type Actor, type ChangeLine, type Stmt } from '@/lib/settingChanges/server/store';
import { PAGE_WATCH_TABLES } from '../ddl';
import type { OwnValue } from '../compare';
import { ALL_ON, isWatchProblem, WATCH_SWITCHES, type WatchOutcome, type WatchProblem, type WatchState, type WatchSwitch, type WatchSwitches } from '../rules';

/** verify_destinations keeps its times as 'YYYY-MM-DD HH:MM:SS' in UTC. */
export const stamp = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);
export const parseStamp = (s: unknown): number | null => {
	const ms = typeof s === 'string' && s ? Date.parse(`${s.replace(' ', 'T')}Z`) : NaN;
	return Number.isFinite(ms) ? ms : null;
};

let ensured: Promise<void> | null = null;
export function ensurePageWatchTables(): Promise<void> {
	if (!ensured) {
		ensured = (async () => {
			await ensureVerifyTables(); // adds the columns of verify_destinations
			for (const sql of PAGE_WATCH_TABLES) await db.execute({ sql, args: [] });
		})().catch((err) => {
			ensured = null;
			throw err;
		});
	}
	return ensured;
}

export interface Watched extends OwnValue {
	tenantId: string;
	rail: string;
	label: string | null;
	url: string;
	everyMinutes: number;
	status: string | null;
	/** As stored: the check that comes next must still find it, or another one was first. */
	checkedAt: string | null;
	nextAt: string | null;
	state: WatchState;
	/** What was marked on the page and isn't on the owner's list. */
	found: string[];
}

const COLS = `id, tenant_id, kind, rail, value, label, monitor_url, monitor_every_minutes, monitor_status, monitor_checked_at,
  monitor_next_at, monitor_problem, monitor_problem_since, monitor_told, monitor_found`;
/** A page is read while its destination is proven and not paused by a plan that ended. */
const WATCHED = `monitor_url IS NOT NULL AND monitor_every_minutes IS NOT NULL AND proof_status = 'proven' AND ${NOT_PAUSED}`;

function list(json: unknown): string[] {
	if (typeof json !== 'string' || !json) return [];
	try {
		const v = JSON.parse(json);
		return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
	} catch {
		return [];
	}
}

function mapWatched(r: Record<string, unknown>): Watched {
	const text = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v));
	return {
		id: String(r.id), tenantId: String(r.tenant_id), kind: (String(r.kind) === 'qr' ? 'qr' : 'address') as DestinationKind,
		rail: String(r.rail), value: String(r.value), label: text(r.label), url: String(r.monitor_url), everyMinutes: Number(r.monitor_every_minutes),
		status: text(r.monitor_status), checkedAt: text(r.monitor_checked_at), nextAt: text(r.monitor_next_at),
		state: {
			problem: isWatchProblem(r.monitor_problem) ? r.monitor_problem : null,
			sinceMs: parseStamp(r.monitor_problem_since),
			told: list(r.monitor_told).filter(isWatchProblem) as WatchProblem[],
		},
		found: list(r.monitor_found),
	};
}

async function readWatched(where: string, args: (string | number)[]): Promise<Watched[]> {
	await ensurePageWatchTables();
	const res = await db.execute({ sql: `SELECT ${COLS} FROM verify_destinations WHERE ${where}`, args });
	return (res.rows as Record<string, unknown>[]).map(mapWatched);
}

/** The account's watched pages. */
export const listWatched = (tenantId: string): Promise<Watched[]> => readWatched(`tenant_id = ? AND ${WATCHED} ORDER BY id`, [tenantId]);

/** Every account's pages whose turn it is, the longest wait first. For the job only. */
export const listDue = (nowMs: number, limit: number): Promise<Watched[]> =>
	readWatched(`${WATCHED} AND (monitor_next_at IS NULL OR monitor_next_at <= ?) ORDER BY monitor_next_at NULLS FIRST, id LIMIT ?`, [stamp(nowMs), limit]);

/** Everything the account has registered, proven or not: what a mark on its page may hold. */
export async function ownValues(tenantId: string): Promise<OwnValue[]> {
	await ensurePageWatchTables();
	const res = await db.execute({ sql: `SELECT id, kind, value FROM verify_destinations WHERE tenant_id = ?`, args: [tenantId] });
	return (res.rows as Record<string, unknown>[]).map((r) => ({ id: String(r.id), kind: String(r.kind) === 'qr' ? 'qr' : 'address', value: String(r.value) }));
}

export interface CheckResult { outcome: WatchOutcome; state: WatchState; found: string[]; atMs: number; nextAtMs: number }

/** Five values of 200 characters: enough to see what was put there, and no more of somebody's page. */
const foundJson = (found: string[]): string | null => (found.length ? JSON.stringify(found.slice(0, 5).map((v) => v.slice(0, 200))) : null);

/**
 * Store a finished check. Only if the row is still as it was read: the same page, still watched, and
 * no other check stored in between (the job and "Check now" can meet). False means another was first,
 * and then nothing is sent either.
 *
 * A payment link is confirmed by its page, so 'present' moves its last_confirmed_at. An ADDRESS never
 * is: it is Verified only through its domain's own list, and any https page can show an address.
 */
export async function storeCheck(w: Watched, r: CheckResult): Promise<boolean> {
	const at = stamp(r.atMs);
	const res = await db.execute({
		sql: `UPDATE verify_destinations
		      SET monitor_status = ?, monitor_checked_at = ?, monitor_next_at = ?, monitor_problem = ?, monitor_problem_since = ?,
		          monitor_told = ?, monitor_found = ?, updated_at = ?,
		          last_confirmed_at = CASE WHEN kind = 'qr' AND ? = 'present' THEN ? ELSE last_confirmed_at END
		      WHERE id = ? AND tenant_id = ? AND monitor_url = ? AND monitor_every_minutes IS NOT NULL
		        AND COALESCE(monitor_checked_at, '') = ?`,
		args: [
			r.outcome, at, stamp(r.nextAtMs), r.state.problem, r.state.sinceMs === null ? null : stamp(r.state.sinceMs),
			r.state.told.length ? JSON.stringify(r.state.told) : null, foundJson(r.found), at,
			r.outcome, at,
			w.id, w.tenantId, w.url, w.checkedAt ?? '',
		],
	});
	return res.rowsAffected > 0;
}

/** After an email: what the owner has been told now, or when to try again. Only while no later check was stored. */
export async function storeTold(w: Watched, checkedAtMs: number, o: { state: WatchState } | { retryAtMs: number }): Promise<void> {
	const [set, args] = 'state' in o
		? ['monitor_told = ?', [o.state.told.length ? JSON.stringify(o.state.told) : null]]
		: ['monitor_next_at = ?', [stamp(o.retryAtMs)]];
	await db.execute({
		sql: `UPDATE verify_destinations SET ${set} WHERE id = ? AND tenant_id = ? AND monitor_checked_at = ?`,
		args: [...args, w.id, w.tenantId, stamp(checkedAtMs)],
	});
}

// ── The email switches ───────────────────────────────────────────────────────

export async function readSwitches(tenantId: string): Promise<WatchSwitches> {
	await ensurePageWatchTables();
	const res = await db.execute({ sql: `SELECT email_changed, email_missing, email_unreachable FROM verify_watch_settings WHERE tenant_id = ?`, args: [tenantId] });
	const r = res.rows[0] as Record<string, unknown> | undefined;
	if (!r) return { ...ALL_ON };
	return { changed: Number(r.email_changed) !== 0, missing: Number(r.email_missing) !== 0, unreachable: Number(r.email_unreachable) !== 0 };
}

// ── Changes, each with its line in the record ────────────────────────────────

/** What a line is about. A switch's line is 'switch_<which>' with 'on' or 'off'. */
export type WatchChange = `switch_${WatchSwitch}` | 'watch_on' | 'watch_off' | 'page' | 'every';
type Line = ChangeLine<WatchChange>;

async function record(tenantId: string, actor: Actor, change: Stmt[], lines: Line[], nowMs: number): Promise<string | null> {
	await ensurePageWatchTables();
	return changeWithRecord({ tenantId, area: 'verify_watch', actor, change, lines, nowMs });
}

/** Set the account's switches. Writes a line for each one that really changes. */
export async function saveSwitches(tenantId: string, next: Partial<WatchSwitches>, actor: Actor, nowMs: number): Promise<{ switches: WatchSwitches; batchId: string | null }> {
	const before = await readSwitches(tenantId);
	const after: WatchSwitches = { ...before, ...next };
	const onOff = (v: boolean) => (v ? 'on' : 'off');
	const lines = WATCH_SWITCHES.filter((s) => before[s] !== after[s])
		.map((s): Line => ({ change: `switch_${s}`, from: onOff(before[s]), to: onOff(after[s]) }));
	const batchId = await record(tenantId, actor, [{
		sql: `INSERT INTO verify_watch_settings (tenant_id, email_changed, email_missing, email_unreachable, updated_at) VALUES (?, ?, ?, ?, ?)
		      ON CONFLICT (tenant_id) DO UPDATE SET email_changed = excluded.email_changed, email_missing = excluded.email_missing,
		        email_unreachable = excluded.email_unreachable, updated_at = excluded.updated_at`,
		args: [tenantId, after.changed ? 1 : 0, after.missing ? 1 : 0, after.unreachable ? 1 : 0, new Date(nowMs).toISOString()],
	}], lines, nowMs);
	return { switches: after, batchId };
}

export interface WatchTarget extends OwnValue { label: string | null; rail: string; proven: boolean; paused: boolean; url: string | null; everyMinutes: number | null }

/** One of the account's destinations, watched or not. */
export async function readTarget(tenantId: string, id: string): Promise<WatchTarget | null> {
	await ensurePageWatchTables();
	const res = await db.execute({
		sql: `SELECT id, kind, rail, value, label, proof_status, paused_at, monitor_url, monitor_every_minutes FROM verify_destinations WHERE id = ? AND tenant_id = ?`,
		args: [id, tenantId],
	});
	const r = res.rows[0] as Record<string, unknown> | undefined;
	if (!r) return null;
	const every = r.monitor_every_minutes === null || r.monitor_every_minutes === undefined ? null : Number(r.monitor_every_minutes);
	return {
		id: String(r.id), kind: String(r.kind) === 'qr' ? 'qr' : 'address', rail: String(r.rail), value: String(r.value), label: r.label ? String(r.label) : null,
		proven: String(r.proof_status) === 'proven', paused: r.paused_at !== null && r.paused_at !== undefined,
		url: r.monitor_url && every !== null ? String(r.monitor_url) : null, everyMinutes: every,
	};
}

const subjectOf = (t: Pick<WatchTarget, 'label' | 'value'>): string => t.label ?? t.value;

/**
 * Start watching a page, or change it, or only how often. `confirmedAtMs` is the read that just found
 * the mark there, and is null when only the schedule changes: then the last check stays as it was.
 */
export async function saveWatch(tenantId: string, t: WatchTarget, next: { url: string; everyMinutes: number }, confirmedAtMs: number | null, actor: Actor, nowMs: number): Promise<string | null> {
	const about = { itemId: t.id, subject: subjectOf(t) };
	const lines: Line[] = [];
	if (!t.url) lines.push({ ...about, change: 'watch_on', to: next.url });
	else if (t.url !== next.url) lines.push({ ...about, change: 'page', from: t.url, to: next.url });
	if (t.url && t.everyMinutes !== next.everyMinutes) lines.push({ ...about, change: 'every', from: String(t.everyMinutes), to: String(next.everyMinutes) });
	const nextAt = stamp(nowMs + next.everyMinutes * 60_000);
	const set: Stmt = confirmedAtMs === null
		? {
			sql: `UPDATE verify_destinations SET monitor_every_minutes = ?, monitor_next_at = LEAST(COALESCE(monitor_next_at, ?), ?), updated_at = ?
			      WHERE id = ? AND tenant_id = ? AND monitor_url = ?`,
			args: [next.everyMinutes, nextAt, nextAt, stamp(nowMs), t.id, tenantId, next.url],
		}
		: {
			sql: `UPDATE verify_destinations
			      SET monitor_url = ?, monitor_every_minutes = ?, monitor_status = 'present', monitor_checked_at = ?, monitor_next_at = ?,
			          monitor_problem = NULL, monitor_problem_since = NULL, monitor_told = NULL, monitor_found = NULL, updated_at = ?,
			          last_confirmed_at = CASE WHEN kind = 'qr' THEN ? ELSE last_confirmed_at END
			      WHERE id = ? AND tenant_id = ?`,
			args: [next.url, next.everyMinutes, stamp(confirmedAtMs), nextAt, stamp(nowMs), stamp(confirmedAtMs), t.id, tenantId],
		};
	return record(tenantId, actor, [set], lines, nowMs);
}

/** The line a destination leaves when its watching ends. Null when it wasn't watched. */
export const watchOffLine = (t: WatchTarget): Line | null => (t.url ? { change: 'watch_off', itemId: t.id, subject: subjectOf(t), from: t.url } : null);

/** Stop watching. Also clears a page saved before page watching existed, which leaves no line. */
export async function stopWatch(tenantId: string, t: WatchTarget, actor: Actor, nowMs: number): Promise<string | null> {
	const clear: Stmt = {
		sql: `UPDATE verify_destinations
		      SET monitor_url = NULL, monitor_every_minutes = NULL, monitor_status = NULL, monitor_checked_at = NULL, monitor_next_at = NULL,
		          monitor_problem = NULL, monitor_problem_since = NULL, monitor_told = NULL, monitor_found = NULL, updated_at = ?
		      WHERE id = ? AND tenant_id = ?`,
		args: [stamp(nowMs), t.id, tenantId],
	};
	const line = watchOffLine(t);
	if (line) return record(tenantId, actor, [clear], [line], nowMs);
	await db.execute(clear);
	return null;
}

/** Record lines for a change made elsewhere (a watched destination that was removed). */
export const logChanges = (tenantId: string, actor: Actor, lines: Line[], nowMs: number): Promise<string | null> => record(tenantId, actor, [], lines, nowMs);
