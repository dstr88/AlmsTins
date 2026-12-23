/** GET and POST /api/account/wallet-risk-alert: the switch for the wallet warning email, on unless turned off. */
import type { APIRoute } from 'astro';
import { getAuthSession } from '@/lib/authSession';
import { json } from '@/lib/http';
import { readWalletRiskAlert, setWalletRiskAlert } from '@/lib/walletRisks/server/alertSwitch';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const session = await getAuthSession(request).catch(() => null);
	if (!session?.user?.id) return json({ ok: false, error: 'Unauthorized' }, 401);
	try {
		return json({ ok: true, enabled: await readWalletRiskAlert(session.user.id) }, 200, { noStore: true });
	} catch (err) {
		console.error('[wallet-risk-alert] GET failed', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return json({ ok: false, error: 'Failed to load' }, 500);
	}
};

export const POST: APIRoute = async ({ request }) => {
	const session = await getAuthSession(request).catch(() => null);
	if (!session?.user?.id) return json({ ok: false, error: 'Unauthorized' }, 401);
	const body = (await request.json().catch(() => null)) as { enabled?: unknown } | null;
	if (typeof body?.enabled !== 'boolean') return json({ ok: false, error: 'Invalid JSON' }, 400);
	try {
		await setWalletRiskAlert(session.user.id, body.enabled);
		return json({ ok: true, enabled: body.enabled }, 200, { noStore: true });
	} catch (err) {
		console.error('[wallet-risk-alert] POST failed', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return json({ ok: false, error: 'Failed to save' }, 500);
	}
};
