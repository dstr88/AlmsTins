/** The rows of the look-alike emails (../ddl.ts). Every statement names the tenant, except the job's lists of what to do next. */
import { db } from '@/lib/db';
import { DEMO_TENANT_ID } from '@/lib/demo';
import { changeWithRecord, type Actor, type ChangeArea } from '@/lib/settingChanges/server/store';
import { LOOKALIKE_ALERTS_DDL } from '../ddl';
import type { LookalikeAbout, LookalikeNews, LookalikeScope } from '../rules';

let ensured: Promise<void> | null = null;
export function ensureLookalikeAlerts(): Promise<void> {
	if (!ensured) {
		ensured = (async () => {
			for (const sql of LOOKALIKE_ALERTS_DDL) await db.execute({ sql, args: [] });
		})().catch((err) => {
			ensured = null;
			throw err;
		});
	}
	return ensured;
}

const iso = (ms: number): string => new Date(ms).toISOString();

/** Where each scope's accounts are, and when something was last read for one ('YYYY-MM-DD HH:MM:SS', UTC). */
const SOURCES: Record<LookalikeScope, { accounts: string; lastRead: string }> = {
	book: {
		accounts: `SELECT DISTINCT tenant_id FROM wallets`,
		lastRead: `SELECT MAX(replace(substr(s.last_run_at, 1, 19), 'T', ' ')) FROM wallet_sync_state s WHERE s.tenant_id = a.tenant_id`,
	},
	agents: {
		accounts: `SELECT DISTINCT tenant_id FROM agent_wallets`,
		lastRead: `SELECT MAX(e.created_at) FROM agent_events e WHERE e.tenant_id = a.tenant_id AND e.kind = 'transaction'`,
	},
};

/**
 * Start watching every account that isn't watched yet, from now. The first run does this for all of
 * them, which is what makes everything already stored old. The demo is never watched.
 */
export async function startWatching(scope: LookalikeScope, nowMs: number): Promise<void> {
	await ensureLookalikeAlerts();
	await db.execute({
		sql: `INSERT INTO lookalike_alert_accounts (tenant_id, scope, email_on, since, scanned_at)
		      SELECT t.tenant_id, ?, 1, ?, ? FROM (${SOURCES[scope].accounts}) t WHERE t.tenant_id IS NOT NULL AND t.tenant_id <> ?
		      ON CONFLICT (tenant_id, scope) DO NOTHING`,
		args: [scope, iso(nowMs), iso(nowMs), DEMO_TENANT_ID],
	});
}

export interface AccountToScan { tenantId: string; sinceMs: number; emailOn: boolean }

/** The accounts for which something was read since they were last looked at, the longest wait first. */
export async function accountsToScan(scope: LookalikeScope, limit: number): Promise<AccountToScan[]> {
	const res = await db.execute({
		sql: `SELECT a.tenant_id, a.since, a.email_on FROM lookalike_alert_accounts a
		      WHERE a.scope = ? AND a.tenant_id <> ? AND (${SOURCES[scope].lastRead}) >= replace(substr(a.scanned_at, 1, 19), 'T', ' ')
		      ORDER BY a.scanned_at, a.tenant_id LIMIT ?`,
		args: [scope, DEMO_TENANT_ID, limit],
	});
	return (res.rows as Record<string, unknown>[]).map((r) => ({ tenantId: String(r.tenant_id), sinceMs: Date.parse(String(r.since)), emailOn: Number(r.email_on) !== 0 }));
}

/**
 * Keep what a look found, and when the look began: what was read while it ran is looked at next time.
 * A look-alike already kept stays as it was. With the switch off it is kept as 'off', so turning the
 * switch on later doesn't email old ones. Answers how many were new.
 */
export async function keepFindings(scope: LookalikeScope, tenantId: string, news: readonly LookalikeNews[], emailOn: boolean, startedAtMs: number, nowMs: number): Promise<number> {
	const done = await db.batch([
		...news.map((n) => ({
			sql: `INSERT INTO lookalike_alerts (tenant_id, scope, address, about, state, found_at) VALUES (?, ?, ?, ?, ?, ?)
			      ON CONFLICT (tenant_id, scope, address) DO NOTHING`,
			args: [tenantId, scope, n.address, JSON.stringify(n.about), emailOn ? 'due' : 'off', iso(nowMs)],
		})),
		{ sql: `UPDATE lookalike_alert_accounts SET scanned_at = ? WHERE tenant_id = ? AND scope = ?`, args: [iso(startedAtMs), tenantId, scope] },
	], 'write');
	return done.slice(0, news.length).reduce((sum, r) => sum + r.rowsAffected, 0);
}

export interface DueEmail { tenantId: string; scope: LookalikeScope; about: LookalikeAbout[]; addresses: string[]; foundAtMs: number; triedAtMs: number | null }

const GIVE_UP_MS = 7 * 24 * 60 * 60_000;

/** One email per account and scope: every look-alike not told yet, together. None where the switch is off by now. */
export async function dueEmails(nowMs: number): Promise<DueEmail[]> {
	const res = await db.execute({
		sql: `SELECT l.* FROM lookalike_alerts l JOIN lookalike_alert_accounts a ON a.tenant_id = l.tenant_id AND a.scope = l.scope AND a.email_on = 1
		      WHERE l.state = 'due' AND l.found_at > ? AND l.tenant_id <> ? ORDER BY l.tenant_id, l.scope, l.found_at, l.address`,
		args: [iso(nowMs - GIVE_UP_MS), DEMO_TENANT_ID],
	});
	const out = new Map<string, DueEmail>();
	for (const r of res.rows as Record<string, unknown>[]) {
		const tenantId = String(r.tenant_id);
		const scope = String(r.scope) as LookalikeScope;
		const key = JSON.stringify([tenantId, scope]);
		const tried = r.tried_at ? Date.parse(String(r.tried_at)) : null;
		const e = out.get(key) ?? { tenantId, scope, about: [], addresses: [], foundAtMs: Date.parse(String(r.found_at)), triedAtMs: null };
		e.about.push(JSON.parse(String(r.about)) as LookalikeAbout);
		e.addresses.push(String(r.address));
		if (tried !== null) e.triedAtMs = Math.max(e.triedAtMs ?? 0, tried);
		out.set(key, e);
	}
	return [...out.values()];
}

/** Take an email for sending. False when another run, started by hand beside the clock, took it first. */
export async function claimEmail(e: DueEmail, nowMs: number): Promise<boolean> {
	const marks = e.addresses.map(() => '?').join(', ');
	const before = e.triedAtMs === null ? 'tried_at IS NULL' : '(tried_at IS NULL OR tried_at <= ?)';
	const res = await db.execute({
		sql: `UPDATE lookalike_alerts SET tried_at = ? WHERE tenant_id = ? AND scope = ? AND state = 'due' AND ${before} AND address IN (${marks})`,
		args: [iso(nowMs), e.tenantId, e.scope, ...(e.triedAtMs === null ? [] : [iso(e.triedAtMs)]), ...e.addresses],
	});
	return res.rowsAffected === e.addresses.length;
}

export async function markEmail(e: DueEmail, sent: boolean, nowMs: number): Promise<void> {
	const marks = e.addresses.map(() => '?').join(', ');
	await db.execute({
		sql: `UPDATE lookalike_alerts SET tried_at = ?, state = ?, sent_at = ? WHERE tenant_id = ? AND scope = ? AND state = 'due' AND address IN (${marks})`,
		args: [iso(nowMs), sent ? 'sent' : 'due', sent ? iso(nowMs) : null, e.tenantId, e.scope, ...e.addresses],
	});
}

// ── The switches ─────────────────────────────────────────────────────────────

export const areaOf = (scope: LookalikeScope): ChangeArea => (scope === 'book' ? 'book_lookalikes' : 'agent_lookalikes');

/** On unless it was turned off. */
export async function readSwitch(tenantId: string, scope: LookalikeScope): Promise<boolean> {
	await ensureLookalikeAlerts();
	const res = await db.execute({ sql: `SELECT email_on FROM lookalike_alert_accounts WHERE tenant_id = ? AND scope = ?`, args: [tenantId, scope] });
	return Number((res.rows[0] as Record<string, unknown> | undefined)?.email_on ?? 1) !== 0;
}

/** Set a switch, with its line in the account's record. Null when it was already so. Turning it off also drops what was still to be told. */
export async function saveSwitch(tenantId: string, scope: LookalikeScope, on: boolean, actor: Actor, nowMs: number): Promise<string | null> {
	if ((await readSwitch(tenantId, scope)) === on) return null;
	return changeWithRecord({
		tenantId, area: areaOf(scope), actor, nowMs,
		lines: [{ change: 'switch', from: on ? 'off' : 'on', to: on ? 'on' : 'off' }],
		change: [
			{
				sql: `INSERT INTO lookalike_alert_accounts (tenant_id, scope, email_on, since, scanned_at) VALUES (?, ?, ?, ?, ?)
				      ON CONFLICT (tenant_id, scope) DO UPDATE SET email_on = excluded.email_on`,
				args: [tenantId, scope, on ? 1 : 0, iso(nowMs), iso(nowMs)],
			},
			...(on ? [] : [{ sql: `UPDATE lookalike_alerts SET state = 'off' WHERE tenant_id = ? AND scope = ? AND state = 'due'`, args: [tenantId, scope] }]),
		],
	});
}
