/**
 * GET /api/cron/check-wallet-risks
 *
 * Hourly. Checks the wallets whose turn it is for the security risks shown on the Addresses page and
 * the Vault: whether a wallet runs a contract's code about once a day, its approvals about once a
 * week (src/lib/walletRisks/due.ts). Then emails each new red risk on a wallet that holds funds
 * (src/lib/walletRisks/server/check.ts). Bitcoin and Litecoin need nothing here: their facts come
 * from the wallet update's own balance read.
 *
 * Started by the Render clock (src/lib/cron/clockSchedule.ts); .github/workflows/check-wallet-risks.yml
 * runs it by hand. The answer is counts and true/false only, and says nothing about how many wallets
 * have a warning. Protected by CRON_SECRET; never touches sessions.
 */
import type { APIRoute } from 'astro';
import { cronSecretMatches } from '@/lib/agentVault/cronAuth';
import { json } from '@/lib/http';
import { loadWallets } from '@/lib/sync/server/walletUpdates';
import { pickRiskChecks } from '@/lib/walletRisks/due';
import { approvalNamesMissing, approvalsUnread, EMPTY_RISK_STATE } from '@/lib/walletRisks/rules';
import { isRiskCheckable, runRiskChecks, sendRiskNotices } from '@/lib/walletRisks/server/check';
import { loadRiskStates } from '@/lib/walletRisks/server/store';

export const prerender = false;

/** Wallets not started after this long wait for the next hour. */
const RUN_BUDGET_MS = 20 * 60_000;

export const GET: APIRoute = async ({ request }) => {
	if (!cronSecretMatches(process.env.CRON_SECRET, request.headers.get('x-cron-secret'))) {
		return json({ ok: false, error: 'unauthorized' }, 401, { noStore: true });
	}

	const startedAt = Date.now();
	const wallets = (await loadWallets()).filter(isRiskCheckable);
	const states = await loadRiskStates();
	const picked = pickRiskChecks(
		wallets.map((w) => {
			const s = states.get(w.id) ?? EMPTY_RISK_STATE;
			return { ...w, delegationsAt: s.delegationsAt, approvalsAt: s.approvalsAt, approvalsUnread: approvalsUnread(s), approvalNamesMissing: approvalNamesMissing(s) };
		}),
		startedAt,
	);
	const counts = await runRiskChecks(picked, states, { budgetMs: RUN_BUDGET_MS });
	const notices = await sendRiskNotices(wallets);

	return json({ ok: true, elapsed_ms: Date.now() - startedAt, wallets: wallets.length, ...counts, ...notices }, 200, { noStore: true });
};
