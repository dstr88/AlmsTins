/**
 * GET  /api/wallet-risks: the security warnings for every wallet of the signed-in account, from the
 *      stored checks. The Vault, the wallet cards, the address book and the checker all read this.
 *      It takes no address: the checker compares in the browser, so a check never says who asked.
 * POST /api/wallet-risks { walletId, madeInBrowser: 'yes' | 'no' | null }: the user's answer to "Was
 *      this wallet made on a website or in a browser?". Answers the warnings as they now stand.
 */
import type { APIRoute } from 'astro';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { requireWalletOwnedByTenant } from '@/lib/walletOwnership';
import { json } from '@/lib/http';
import { saveBrowserAnswer } from '@/lib/walletRisks/server/store';
import { loadWalletRisks } from '@/lib/walletRisks/server/views';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request).catch(() => null);
	if (!session) return json({ ok: false, error: 'UNAUTHORIZED' }, 401, { noStore: true });
	try {
		return json({ ok: true, wallets: await loadWalletRisks(session.tenantId) }, 200, { noStore: true });
	} catch (err) {
		console.error('[wallet-risks] GET', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return json({ ok: false, error: 'INTERNAL' }, 500, { noStore: true });
	}
};

export const POST: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request).catch(() => null);
	if (!session) return json({ ok: false, error: 'UNAUTHORIZED' }, 401, { noStore: true });
	if (session.isDemo) return json({ ok: false, error: 'DEMO_READONLY' }, 403, { noStore: true });
	const body = (await request.json().catch(() => null)) as { walletId?: unknown; madeInBrowser?: unknown } | null;
	const walletId = typeof body?.walletId === 'string' ? body.walletId : '';
	const answer = body?.madeInBrowser;
	if (!walletId || (answer !== 'yes' && answer !== 'no' && answer !== null)) return json({ ok: false, error: 'BAD_REQUEST' }, 400, { noStore: true });
	try {
		await requireWalletOwnedByTenant(walletId, session.tenantId);
		await saveBrowserAnswer(session.tenantId, walletId, answer);
		return json({ ok: true, wallets: await loadWalletRisks(session.tenantId) }, 200, { noStore: true });
	} catch (err) {
		if (err instanceof Response) return err;
		console.error('[wallet-risks] POST', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return json({ ok: false, error: 'INTERNAL' }, 500, { noStore: true });
	}
};
