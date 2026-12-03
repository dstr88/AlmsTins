import type { APIRoute } from 'astro';
import {
	fetchAllLiquidationsForWallet,
	LIQUIDATION_MESSAGE_KIND,
	liquidationRowHash,
	NOTICE_RECORD_SINCE,
	NOTIFY_WITHIN_DAYS,
	recordedLiquidationRowHashes,
	type AaveLiquidation,
} from '@/lib/aave/syncAaveLiquidations';
import { MESSAGE_MAX_ATTEMPTS, messagesForRefs, type MessageForRef } from '@/lib/accountMessages';
import { getAuthSession } from '@/lib/authSession';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { EVM_ADDRESS_ANY_PREFIX } from '@/lib/addressFormats';
import { json } from '@/lib/http';

export const prerender = false;

/**
 * The email line under a liquidation on the Vault, for the signed-in account.
 *   sent | failed | mail_unconfigured: a notice row exists (attempts and maxAttempts tell "we try
 *     again tomorrow" from "after 3 tries"; mail_unconfigured shows as "could not be sent");
 *   switch_off: no row, and the signed-in member's liquidation email switch is off;
 *   pending: no row, the switch is on, and the event is within the notice window, so the next
 *     daily check sends it.
 * Null, and no line: the event is older than the notice record (NOTICE_RECORD_SINCE), or no
 * row exists and the notice window has passed. The time is ISO; the browser shows its own zone.
 */
export type LiquidationNotice =
	| { status: 'sent' | 'failed' | 'mail_unconfigured'; attemptedAt: string; attempts: number; maxAttempts: number; sentTo: string }
	| { status: 'switch_off' | 'pending' };

export function noticeForEvent(
	event: Pick<AaveLiquidation, 'txHash' | 'chain' | 'timestamp'>,
	messages: MessageForRef[],
	opts: { userId: string | null; switchOn: boolean | null; now: number },
): LiquidationNotice | null {
	const hash = liquidationRowHash(event);
	const mine = messages.filter((m) => m.refs.includes(hash));
	// The signed-in member's own notice first; else the latest one for the account.
	const row = mine.find((m) => opts.userId && m.userId === opts.userId) ?? mine[0];
	if (row) {
		return { status: row.status, attemptedAt: row.attemptedAt, attempts: row.attempts, maxAttempts: MESSAGE_MAX_ATTEMPTS, sentTo: row.sentTo };
	}
	const at = Date.parse(event.timestamp);
	if (!Number.isFinite(at) || at < Date.parse(NOTICE_RECORD_SINCE)) return null;
	if (opts.switchOn === false) return { status: 'switch_off' };
	if (opts.now - at <= NOTIFY_WITHIN_DAYS * 24 * 60 * 60 * 1000) return { status: 'pending' };
	return null;
}

async function liquidationSwitch(userId: string): Promise<boolean | null> {
	try {
		const res = await db.execute({ sql: 'SELECT liquidation_alert FROM auth_users WHERE id = ?', args: [userId] });
		const row = res.rows[0] as Record<string, unknown> | undefined;
		return row ? Number(row.liquidation_alert) === 1 : null;
	} catch {
		return null;
	}
}

export const GET: APIRoute = async ({ request }) => {
	const url = new URL(request.url);
	const address = url.searchParams.get('address') ?? '';

	if (!address || !EVM_ADDRESS_ANY_PREFIX.test(address)) {
		return json({ ok: false, error: 'Invalid address' }, 400);
	}

	try {
		const liquidations = await fetchAllLiquidationsForWallet(address);
		// `recorded`: whether this account's records already hold the row for the event. The
		// Vault's note under a liquidation used to say "Logged" for every event, read live from
		// Aave before anything was written; now it says so only when the row exists.
		// `notice`: whether the email about it was sent, and to where (noticeForEvent above).
		const session = await requireTenantSession(request).catch(() => null);
		const recorded = session ? await recordedLiquidationRowHashes(session.tenantId, liquidations) : new Set<string>();
		let messages: MessageForRef[] = [];
		let userId: string | null = null;
		let switchOn: boolean | null = null;
		if (session && liquidations.length) {
			messages = await messagesForRefs(session.tenantId, LIQUIDATION_MESSAGE_KIND, liquidations.map(liquidationRowHash));
			const auth = await getAuthSession(request).catch(() => null);
			userId = auth?.user?.id ?? null;
			switchOn = userId ? await liquidationSwitch(userId) : null;
		}
		const now = Date.now();
		return json({
			ok: true,
			liquidations: liquidations.map((liq) => ({
				...liq,
				recorded: recorded.has(liquidationRowHash(liq)),
				...(session ? { notice: noticeForEvent(liq, messages, { userId, switchOn, now }) } : {}),
			})),
		});
	} catch (err) {
		console.error('[aave/liquidations] Error:', err instanceof Error ? err.message : String(err));
		return json({ ok: false, error: 'Unable to load liquidations.' }, 500);
	}
};
