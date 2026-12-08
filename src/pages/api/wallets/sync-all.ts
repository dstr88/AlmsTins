import type { APIRoute } from 'astro';
import { syncAllWalletsByChain } from '@/lib/sync/syncWalletByChain';
import { getAllActiveWallets } from '@/lib/wallets';
import { requireTenantSession } from '@/lib/requireTenantSession';

export const prerender = false;

export const POST: APIRoute = async (Astro) => {
	try {
		const session = await requireTenantSession(Astro.request);
		if (!session) return new Response('Unauthorized', { status: 401 });
		const { tenantId } = session;
		// Every wallet with its own chain's sync, within the request's time budget.
		const result = await syncAllWalletsByChain(tenantId, await getAllActiveWallets(tenantId));
		return new Response(JSON.stringify(result), {
			status: 200,
			headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
		});
	} catch (err) {
		console.error('Sync error:', err);
		return new Response(JSON.stringify({ error: 'Sync failed.' }), { status: 500 });
	}
};
