/**
 * GET /api/cron/health-alerts
 *
 * Checks Aave health factors for every user who has an alert preference
 * and an alert email set.  Sends an email when the health factor crosses
 * their configured threshold, rate-limited to once every 4 hours per wallet.
 *
 * Each warning is recorded in account_messages (kind aave_health, ref the preference id) with the
 * hand-off result: sent, failed, or mail_unconfigured. A failed warning is not retried here; the
 * next run fires it again when the threshold still holds. No mail server stamps the rate limit as
 * a send did before, so an unconfigured deployment writes one row per 4 hours, not one per run.
 *
 * Protected by CRON_SECRET header — never exposes user sessions.
 * Called every minute by the Render clock (src/lib/cron/clockSchedule.ts); the GitHub workflow
 * .github/workflows/health-alerts.yml stays for a run by hand. Each alert is checked only when its
 * wait has run out: every minute near the alert line, every 15 or 30 minutes further away
 * (src/lib/aave/healthCheckCadence.ts). The wait is a row in the `cache` table, so a deploy or a
 * missed tick only makes a check early, never late.
 */

import type { APIRoute } from 'astro';
import { db } from '@/lib/db';
import { deliverAccountMessage, MESSAGE_KINDS } from '@/lib/accountMessages';
import { isLang } from '@/lib/i18n/locale';
import { ensureUserLangColumn } from '@/lib/i18n/userLang';
import { getHealthAlert, HEALTH_ALERT_TEMPLATE_VERSION } from '@/i18n/emails/healthAlert';
import { json } from '@/lib/http';
import { ALERT_RECIPIENT_SQL } from '@/lib/verifyAlertRecipient';
import { chainHealths, pickAlertChain, type AlertDirection, type AlertPick, type ChainHealth } from '@/lib/aave/healthAlertChain';
import { nextCheckMinutes, waitSeconds } from '@/lib/aave/healthCheckCadence';
import { getCache, setCache } from '@/lib/tursoCache';
import { computeAccountHealth } from '@/lib/aave/accountHealth';

export const prerender = false;

const RATE_LIMIT_HOURS = 4;
const AAVE_HEALTH_BASE  = process.env.AUTH_URL ?? 'https://almstins.com';
const WAIT_KEY = (prefId: string) => `aave:health:wait:${prefId}`;

/** Records when this alert is next due. A cache failure only means the next tick checks it early. */
async function scheduleNext(prefId: string, pick: AlertPick | null, healths: ChainHealth[], threshold: number, direction: string) {
	const minutes = nextCheckMinutes(pick, healths.map((h) => h.healthFactor), threshold, direction === 'above' ? 'above' : 'below');
	await setCache(WAIT_KEY(prefId), { minutes }, waitSeconds(minutes)).catch(() => undefined);
}

export const GET: APIRoute = async ({ request }) => {
	// ── Auth ────────────────────────────────────────────────────────────────
	const secret   = process.env.CRON_SECRET;
	const provided =
		request.headers.get('x-cron-secret') ??
		new URL(request.url).searchParams.get('secret');

	if (!secret || provided !== secret) {
		console.warn('[cron/health-alerts] Unauthorized attempt');
		return json({ error: 'Unauthorized' }, 401, { pretty: true });
	}

	const startedAt = Date.now();
	console.log('[cron/health-alerts] Starting health factor check');

	// ── Load all actionable preferences ────────────────────────────────────
	// Join with auth_users for the address and lang, join with wallets to get address.
	// Only rows where:
	//   - alert is enabled
	//   - wallet_id is set (wallet-level alerts only for now)
	// The address is the alert email if set, else the sign-in email (ALERT_RECIPIENT_SQL, the
	// rule the rest of the app uses). Until Dec 3, 2026 this required an alert email to be set,
	// so an account that never typed one was never warned.
	//   - the user is still a member of the wallet's tenant (the email carries the
	//     wallet's address, label and health factor; a user removed from the
	//     tenant, or a preference saved for another tenant's wallet, gets nothing)
	await ensureUserLangColumn();
	const rows = await db.execute(`
		SELECT
			ap.id            AS pref_id,
			ap.user_id,
			ap.wallet_id,
			ap.threshold,
			ap.direction,
			ap.last_alerted_at,
			${ALERT_RECIPIENT_SQL} AS alert_email,
			au.lang          AS lang,
			w.address        AS wallet_address,
			w.label          AS wallet_label,
			w.tenant_id      AS tenant_id
		FROM alert_preferences ap
		JOIN auth_users  au ON au.id = ap.user_id
		JOIN wallets      w ON w.id  = ap.wallet_id
		WHERE ap.enabled    = 1
		  AND ap.wallet_id  IS NOT NULL
		  AND EXISTS (
		        SELECT 1 FROM tenant_memberships tm
		        WHERE tm.tenant_id = w.tenant_id AND tm.user_id = ap.user_id
		      )
	`);

	const prefs = rows.rows as unknown as Array<Record<string, unknown> & { lang: unknown }>;

	// Counts only, across all accounts, so the log can say why an alert someone set is not in the
	// list above (switched off, saved without a wallet, wallet gone, or no longer a member).
	const counts = await db.execute(`
		SELECT
			COUNT(*) AS total,
			COUNT(*) FILTER (WHERE p.enabled = 1) AS enabled,
			COUNT(*) FILTER (WHERE p.enabled = 1 AND p.wallet_id IS NULL) AS no_wallet,
			COUNT(*) FILTER (WHERE p.enabled = 1 AND p.wallet_id IS NOT NULL
				AND NOT EXISTS (SELECT 1 FROM wallets w WHERE w.id = p.wallet_id)) AS wallet_gone,
			COUNT(*) FILTER (WHERE p.enabled = 1 AND EXISTS (SELECT 1 FROM wallets w WHERE w.id = p.wallet_id)
				AND NOT EXISTS (
					SELECT 1 FROM wallets w JOIN tenant_memberships tm ON tm.tenant_id = w.tenant_id
					WHERE w.id = p.wallet_id AND tm.user_id = p.user_id
				)) AS not_member
		FROM alert_preferences p
	`).catch(() => ({ rows: [] as unknown[] }));
	const c = (counts.rows[0] ?? {}) as Record<string, unknown>;
	const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
	const saved = {
		saved_total: n(c.total),
		saved_enabled: n(c.enabled),
		saved_no_wallet: n(c.no_wallet),
		saved_wallet_gone: n(c.wallet_gone),
		saved_not_member: n(c.not_member),
	};
	console.log(`[cron/health-alerts] Checking ${prefs.length} active alert(s) ${JSON.stringify(saved)}`);
	let notDue = 0;

	const results: Array<{ walletId: string; status: string; hf?: number }> = [];

	for (const pref of prefs) {
		const prefId      = String(pref.pref_id);
		const walletId    = String(pref.wallet_id);
		const address     = String(pref.wallet_address ?? '');
		const label       = String(pref.wallet_label ?? address.slice(0, 8));
		const alertEmail  = String(pref.alert_email);
		const threshold   = Number(pref.threshold);
		const direction   = String(pref.direction);  // 'below' | 'above'
		const lastAlerted = pref.last_alerted_at ? new Date(String(pref.last_alerted_at)) : null;

		// ── Rate-limit check ─────────────────────────────────────────────────
		if (lastAlerted) {
			const hoursSinceLast = (Date.now() - lastAlerted.getTime()) / 3_600_000;
			if (hoursSinceLast < RATE_LIMIT_HOURS) {
				console.log(`[cron/health-alerts] Skipping ${label} — alerted ${hoursSinceLast.toFixed(1)}h ago`);
				results.push({ walletId, status: 'rate-limited' });
				continue;
			}
		}

		// ── Not due yet: its last check set a wait (near the line, none) ───────
		const waiting = await getCache(WAIT_KEY(prefId)).catch(() => null);
		if (waiting) {
			notDue += 1;
			continue;
		}

		// ── Fetch every market's health factor ────────────────────────────────
		// Asked of Aave directly, as GET /api/aave/health does, never through that address: it needs a
		// signed-in session, so until Dec 6, 2026 this cron's own call got HTTP 401 and no health
		// alert was ever checked.
		let healths: ChainHealth[];
		try {
			const data = await computeAccountHealth(address) as { chains?: Record<string, { healthFactor?: unknown; label?: unknown; error?: unknown }> };
			healths = chainHealths(data.chains);
			const marketErrors = Object.values(data.chains ?? {}).filter((m) => m && m.error).length;
			// Every market with a position failed to answer: not the same as having no position.
			if (healths.length === 0 && marketErrors > 0) throw new Error(`${marketErrors} market(s) did not answer`);
		} catch (err) {
			console.error(`[cron/health-alerts] Failed to fetch HF for ${label}: ${err instanceof Error ? err.message : 'error'}`);
			results.push({ walletId, status: 'fetch-error' });
			await scheduleNext(prefId, null, [], threshold, direction);
			continue;
		}

		// ── Threshold check, on every market (each Aave market has its own health factor) ──
		// Any other stored direction never triggers, as before.
		const pick = pickAlertChain(healths, threshold, direction as AlertDirection);
		await scheduleNext(prefId, pick, healths, threshold, direction);

		if (pick.status === 'no-positions') {
			console.log(`[cron/health-alerts] No active positions for ${label}`);
			results.push({ walletId, status: 'no-positions' });
			continue;
		}

		console.log(
			`[cron/health-alerts] ${label} HF=${healths.map((h) => `${h.chain}:${h.healthFactor.toFixed(2)}`).join(',')}`
			+ ` threshold=${direction} ${threshold} triggered=${pick.status === 'triggered' ? pick.chain.chain : 'no'}`,
		);

		if (pick.status === 'ok') {
			results.push({ walletId, status: 'ok', hf: pick.lowest.healthFactor });
			continue;
		}

		// ── Send alert email, about the market most past the threshold ────────
		const hf = pick.chain.healthFactor;
		const hfFormatted = hf.toFixed(2);
		const chainLabel  = pick.chain.label;  // "Polygon", "Ethereum Lido"
		const lang        = typeof pref.lang === 'string' && isLang(pref.lang) ? pref.lang : 'en';
		const { subject, text } = getHealthAlert(lang).render({
			label,
			address,
			chainLabel,
			hfFormatted,
			direction,
			threshold,
			appBase: AAVE_HEALTH_BASE,
		});

		const outcome = await deliverAccountMessage({
			tenantId: String(pref.tenant_id ?? ''),
			userId: String(pref.user_id ?? ''),
			kind: MESSAGE_KINDS.aave_health,
			ref: prefId,
			subject,
			text,
			lang,
			templateVersion: HEALTH_ALERT_TEMPLATE_VERSION,
			to: alertEmail,
		});

		if (outcome.status === 'failed') {
			console.error(`[cron/health-alerts] Email send failed for ${label} (${outcome.error})`);
			results.push({ walletId, status: 'email-error', hf });
		} else {
			// ── Record send time (a skip for no mail server counts too, as it did before) ──
			await db.execute({
				sql: `UPDATE alert_preferences SET last_alerted_at = to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') WHERE id = ?`,
				args: [prefId],
			});

			console.log(`[cron/health-alerts] Alert ${outcome.status} to ${alertEmail} for ${label} (HF=${hfFormatted})`);
			results.push({ walletId, status: outcome.status === 'sent' ? 'alerted' : 'mail-unconfigured', hf });
		}

		// Small pause between wallets to avoid hammering the Aave API
		await new Promise((r) => setTimeout(r, 500));
	}

	const elapsed  = Date.now() - startedAt;
	const alerted  = results.filter((r) => r.status === 'alerted').length;
	const skipped  = results.filter((r) => r.status === 'rate-limited' || r.status === 'ok' || r.status === 'no-positions').length;
	const errored  = results.filter((r) => r.status.includes('error')).length;

	console.log(`[cron/health-alerts] Done in ${elapsed}ms — alerted: ${alerted}, skipped: ${skipped}, errors: ${errored}`);

	return json({ ok: true, elapsed_ms: elapsed, checked: results.length, not_due: notDue, alerted, skipped, errored, ...saved, results }, 200, { pretty: true });
};
