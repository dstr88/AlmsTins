/**
 * Runs the scheduled wallet checks (which wallets: ../due.ts) and sends the red-warning email.
 *
 * Delegations: one read of the wallet's code per network, and the checker's sources about the
 * contract when there is one. Approvals: the same check the "Check approvals" button runs
 * (src/lib/approvals/cache.ts), which reads the delegation too and stores its own result here.
 *
 * Email (owner decision, Dec 17, 2026): one per red risk, only while the wallet holds funds, to each
 * member who has not turned it off. A risk that goes away and comes back is a new risk. Log lines
 * carry the wallet's id, never its address. Server only; runs with no tenant context.
 */

import { db } from '@/lib/db';
import { APPROVAL_CHAINS } from '@/lib/chains';
import { isEvmAddress } from '@/lib/addressFormats';
import { runApprovalsCheck } from '@/lib/approvals/cache';
import { checkChainDelegation, readAccountCode } from '@/lib/approvals/delegation';
import { describeSpender } from '@/lib/approvals/spenders';
import { deliverAccountMessage, retryFailedMessages, MESSAGE_KINDS } from '@/lib/accountMessages';
import { ALERT_RECIPIENT_SQL } from '@/lib/verifyAlertRecipient';
import { ensureUserLangColumn } from '@/lib/i18n/userLang';
import { isLang } from '@/lib/i18n/locale';
import { getWalletRiskEmail, WALLET_RISK_EMAIL_TEMPLATE_VERSION } from '@/i18n/emails/walletRisk';
import type { Wallet } from '@/lib/wallets';
import { delegationFact, risksToTell, viewOf, EMPTY_RISK_STATE, type RiskState } from '../rules';
import { ensureWalletRiskAlertColumn } from './alertSwitch';
import { loadRiskStates, saveDelegations, saveTold } from './store';
import { fundsByWallet } from './views';

export interface RiskCheckWallet {
	id: string;
	tenantId: string;
	wallet: Pick<Wallet, 'id' | 'address' | 'label'>;
	lastActiveDay: string | null;
}

export const isRiskCheckable = (w: Pick<RiskCheckWallet, 'wallet'>): boolean => isEvmAddress(w.wallet.address);

const PAUSE_MS = 1_000;

export interface RiskCheckCounts {
	approvals: number;
	delegations: number;
	failed: number;
	/** Not started: the run's time was up. */
	waiting: number;
}

async function checkDelegations(w: RiskCheckWallet, before: RiskState, now: () => number): Promise<void> {
	const at = new Date(now()).toISOString();
	const facts = { ...before.delegations };
	await Promise.all(APPROVAL_CHAINS.map(async (chain) => {
		const outcome = await checkChainDelegation(chain, w.wallet.address, { readCode: readAccountCode, spender: describeSpender });
		if (outcome.status === 'read') facts[chain] = delegationFact(outcome.item?.delegate ?? null, at, before.delegations[chain]);
	}));
	await saveDelegations(w.tenantId, w.id, at, facts);
}

/** One wallet at a time, so the shared explorer limits are never hit in a burst. */
export async function runRiskChecks(
	picked: { approvals: readonly RiskCheckWallet[]; delegations: readonly RiskCheckWallet[] },
	states: ReadonlyMap<string, RiskState>,
	opts: { budgetMs: number; now?: () => number; pause?: (ms: number) => Promise<unknown> },
): Promise<RiskCheckCounts> {
	const now = opts.now ?? Date.now;
	const pause = opts.pause ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
	const started = now();
	const counts: RiskCheckCounts = { approvals: 0, delegations: 0, failed: 0, waiting: 0 };
	const work = [
		...picked.delegations.map((w) => ({ w, what: 'delegations' as const })),
		...picked.approvals.map((w) => ({ w, what: 'approvals' as const })),
	];
	for (let i = 0; i < work.length; i++) {
		if (now() - started >= opts.budgetMs) {
			counts.waiting = work.length - i;
			break;
		}
		if (i > 0) await pause(PAUSE_MS);
		const { w, what } = work[i];
		try {
			if (what === 'approvals') await runApprovalsCheck(w.tenantId, w.id, w.wallet.address);
			else await checkDelegations(w, states.get(w.id) ?? EMPTY_RISK_STATE, now);
			counts[what] += 1;
		} catch (err) {
			counts.failed += 1;
			console.error(`[wallet-risks] ${what} failed: wallet ${w.id}:`, err instanceof Error ? err.message.slice(0, 160) : 'unknown');
		}
	}
	return counts;
}

export interface RiskNoticeCounts {
	notified: number;
	notify_failed: number;
	retried: number;
}

/** The hour (UTC) failed emails are tried again: once a day, as the liquidation notice is. */
const RETRY_HOUR_UTC = 6;

async function recipients(tenantId: string): Promise<{ userId: string; email: string; lang: string }[]> {
	const res = await db.execute({
		sql: `SELECT au.id AS user_id, ${ALERT_RECIPIENT_SQL} AS email, au.lang
		        FROM tenant_memberships tm
		        JOIN auth_users au ON au.id = tm.user_id
		       WHERE tm.tenant_id = ? AND au.wallet_risk_alert <> 0`,
		args: [tenantId],
	});
	return (res.rows as Record<string, unknown>[])
		.filter((r) => typeof r.email === 'string' && r.email)
		.map((r) => ({ userId: String(r.user_id), email: String(r.email), lang: String(r.lang ?? 'en') }));
}

/** Sends what is owed for these wallets. With every member's switch off nothing is marked as told. */
export async function sendRiskNotices(wallets: readonly RiskCheckWallet[], now: () => number = Date.now): Promise<RiskNoticeCounts> {
	const counts: RiskNoticeCounts = { notified: 0, notify_failed: 0, retried: 0 };
	await Promise.all([ensureWalletRiskAlertColumn(), ensureUserLangColumn()]);
	if (new Date(now()).getUTCHours() === RETRY_HOUR_UTC) {
		const again = await retryFailedMessages({ kind: MESSAGE_KINDS.wallet_risk, now });
		counts.retried = again.retried;
		counts.notified += again.sent;
		counts.notify_failed += again.failed;
	}

	const [states, funds] = await Promise.all([loadRiskStates(), fundsByWallet()]);
	const appBase = process.env.AUTH_URL ?? 'https://almstins.com';
	for (const w of wallets) {
		const state = states.get(w.id);
		if (!state) continue;
		const view = viewOf(w.wallet, state, funds.get(w.id) ?? null);
		const current = new Set(view.risks.map((r) => r.key));
		const told = state.told.filter((k) => current.has(k));
		const owed = view.hasFunds ? risksToTell(view.risks, told) : [];
		const to = owed.length ? await recipients(w.tenantId) : [];
		for (const person of to) {
			const { subject, text } = getWalletRiskEmail(isLang(person.lang) ? person.lang : 'en').render({ view, risks: owed, appBase });
			const refs = owed.map((r) => `${w.id}:${r.key}`);
			const outcome = await deliverAccountMessage({
				tenantId: w.tenantId, userId: person.userId, kind: MESSAGE_KINDS.wallet_risk, ref: refs[0], refs,
				subject, text, lang: person.lang, templateVersion: WALLET_RISK_EMAIL_TEMPLATE_VERSION, to: person.email, now,
			});
			if (outcome.status === 'sent') counts.notified += 1;
			else counts.notify_failed += 1;
		}
		const next = to.length ? [...told, ...owed.map((r) => r.key)] : told;
		if (next.length !== state.told.length || next.some((k, i) => k !== state.told[i])) await saveTold(w.tenantId, w.id, next);
	}
	return counts;
}
