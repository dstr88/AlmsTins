/**
 * The hourly look for new look-alikes: every account for which something was read since the last look,
 * with the same data the Danger zone and the agent's page use. What is found is stored first and told
 * after, so a run that dies, or a mail server that says no, loses nothing and tells nothing twice.
 */
import { db } from '@/lib/db';
import { accountHistory } from '@/lib/accountHistory';
import type { PoisonTransfer } from '@/lib/addressPoisoning';
import { storedCase } from '@/lib/agentVault/addresses';
import { doubtOf } from '@/lib/agentVault/counterparty';
import { ensureAgentEventsTable } from '@/lib/agentVault/events';
import { ensureAgentVaultTables } from '@/lib/agentVault/store';
import { transfersFromHistory } from '@/lib/poisoningFlags';
import { loadQuarantineMarks } from '@/lib/quarantineMarks';
import { shortenAddress } from '@/lib/addressDisplay';
import { retryDelayMs, tell } from '@/lib/tellOnce';
import { transferDoubt } from '@/lib/transferDoubt';
import { agentNews, bookNews, LOOKALIKE_SCOPES, type LookalikeNews, type LookalikeScope, type Place } from '../rules';
import { sendLookalikeEmail } from './mail';
import { accountsToScan, claimEmail, dueEmails, keepFindings, markEmail, startWatching, type AccountToScan } from './store';

type Row = Record<string, unknown>;
const rowsOf = async (sql: string, args: (string | number)[]): Promise<Row[]> => (await db.execute({ sql, args })).rows as Row[];
/** 'YYYY-MM-DD HH:MM:SS' (UTC) or ISO; a date that can't be read counts as now, so nothing before it is called new. */
const timeOf = (v: unknown, nowMs: number): number => {
	const s = String(v ?? '');
	const ms = Date.parse(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
	return Number.isFinite(ms) ? ms : nowMs;
};

async function lookAtBook(a: AccountToScan, nowMs: number): Promise<LookalikeNews[]> {
	const [rows, book, wallets, marks] = await Promise.all([
		accountHistory(a.tenantId),
		rowsOf('SELECT address, label, source FROM address_labels WHERE tenant_id = ?', [a.tenantId]),
		rowsOf('SELECT id, address, label, created_at FROM wallets WHERE tenant_id = ?', [a.tenantId]),
		loadQuarantineMarks(a.tenantId),
	]);
	// More rows than the whole-history screens read: the Danger zone has nothing to show either.
	if (!rows) return [];
	return bookNews({
		transfers: transfersFromHistory(rows),
		book: book.map((r) => ({ address: String(r.address ?? ''), label: String(r.label ?? ''), source: r.source == null ? null : String(r.source) })),
		handled: [...wallets.map((w) => String(w.address ?? '')), ...marks.map((m) => m.address)],
		wallets: wallets.map((w): Place => ({ key: String(w.id), id: String(w.id), name: String(w.label || '') || shortenAddress(String(w.address ?? '')), addedAtMs: timeOf(w.created_at, nowMs) })),
		sinceMs: a.sinceMs, nowMs,
	});
}

/** The most of an account's recorded transfers one look reads, newest first. */
const MAX_AGENT_TRANSFERS = 20_000;

/** One agent's wallet on one chain, in the ledger and in the list of wallets: lowercase for a 0x address, case kept for any other. */
const agentWalletKey = (tinId: unknown, chain: unknown, address: unknown): string => JSON.stringify([String(tinId), String(chain), storedCase(String(address))]);

/** A recorded transfer as the shared rules read one. One written before doubt was recorded is asked again. */
export function transferFromAgentEvent(r: Row): PoisonTransfer {
	let detail: Record<string, unknown> | null = null;
	try { detail = JSON.parse(String(r.detail_json ?? '')) as Record<string, unknown>; } catch { /* no detail */ }
	const direction = String(r.direction) === 'out' ? 'out' : 'in';
	const doubt = doubtOf(detail) ?? transferDoubt({ chain: String(r.chain ?? ''), symbol: String(r.asset ?? ''), contract: r.asset_contract == null ? null : String(r.asset_contract), direction, signed: null });
	return {
		counterparty: String(r.address ?? ''), direction, amount: Number(r.amount), usd: r.usd_value == null ? null : Number(r.usd_value),
		at: String(r.occurred_at ?? '') || null, wallet: agentWalletKey(r.tin_id, r.chain, r.wallet),
		...(doubt === 'fake' ? { spam: true } : doubt === 'undecided' ? { undecided: true } : {}),
	};
}

async function lookAtAgents(a: AccountToScan, nowMs: number): Promise<LookalikeNews[]> {
	const [events, listed, own, wallets] = await Promise.all([
		rowsOf(`SELECT tin_id, address, chain, wallet, direction, amount, asset, asset_contract, usd_value, detail_json, occurred_at FROM agent_events
		        WHERE tenant_id = ? AND kind = 'transaction' ORDER BY occurred_at DESC, id LIMIT ?`, [a.tenantId, MAX_AGENT_TRANSFERS]),
		rowsOf('SELECT address, trust_status FROM agent_destinations WHERE tenant_id = ? AND deleted_at IS NULL', [a.tenantId]),
		rowsOf('SELECT address FROM agent_wallets WHERE tenant_id = ? UNION SELECT address FROM wallets WHERE tenant_id = ?', [a.tenantId, a.tenantId]),
		rowsOf(`SELECT w.tin_id, w.chain, w.address, w.created_at, t.label FROM agent_wallets w JOIN agent_tins t ON t.id = w.tin_id AND t.tenant_id = w.tenant_id
		        WHERE w.tenant_id = ? AND w.deleted_at IS NULL AND t.deleted_at IS NULL`, [a.tenantId]),
	]);
	return agentNews({
		transfers: events.map(transferFromAgentEvent),
		listed: listed.map((r) => ({ address: String(r.address), flagged: String(r.trust_status) === 'flagged' })),
		handled: own.map((r) => String(r.address)),
		wallets: wallets.map((w): Place => ({ key: agentWalletKey(w.tin_id, w.chain, w.address), id: String(w.tin_id), name: String(w.label ?? ''), addedAtMs: timeOf(w.created_at, nowMs) })),
		sinceMs: a.sinceMs, nowMs,
	});
}

const LOOK: Record<LookalikeScope, (a: AccountToScan, nowMs: number) => Promise<LookalikeNews[]>> = { book: lookAtBook, agents: lookAtAgents };

export interface ScanCounts { accounts: number; found: number; emailed: number; emailFailed: number; waiting: number; errors: number }

export async function runLookalikeAlerts(o: { budgetMs: number; limit?: number }, deps: { now: () => number; send: typeof sendLookalikeEmail } = { now: () => Date.now(), send: sendLookalikeEmail }): Promise<ScanCounts> {
	const startedAt = deps.now();
	const counts: ScanCounts = { accounts: 0, found: 0, emailed: 0, emailFailed: 0, waiting: 0, errors: 0 };
	await ensureAgentVaultTables();
	await ensureAgentEventsTable();
	for (const scope of LOOKALIKE_SCOPES) {
		await startWatching(scope, deps.now());
		for (const a of await accountsToScan(scope, o.limit ?? 200)) {
			if (deps.now() - startedAt > o.budgetMs) { counts.waiting++; continue; }
			try {
				const begun = deps.now();
				const news = await LOOK[scope](a, begun);
				counts.found += await keepFindings(scope, a.tenantId, news, a.emailOn, begun, deps.now());
				counts.accounts++;
			} catch (err) {
				counts.errors++;
				// Never the account or an address: this line is in a shared log.
				console.error('[lookalike-alerts] an account could not be looked at', err instanceof Error ? err.name : 'error');
			}
		}
	}
	for (const e of await dueEmails(deps.now())) {
		const now = deps.now();
		if (e.triedAtMs !== null && now - e.triedAtMs < retryDelayMs(now - e.foundAtMs)) continue;
		if (!(await claimEmail(e, now))) continue;
		const sent = await tell(() => deps.send(e), { told: () => markEmail(e, true, now), tryAgain: () => markEmail(e, false, now) });
		if (sent) counts.emailed++; else counts.emailFailed++;
	}
	return counts;
}
