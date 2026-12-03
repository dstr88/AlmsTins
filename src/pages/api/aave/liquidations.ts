import type { APIRoute } from 'astro';
import { fetchAllLiquidationsForWallet, liquidationRowHash, recordedLiquidationRowHashes } from '@/lib/aave/syncAaveLiquidations';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { EVM_ADDRESS_ANY_PREFIX } from '@/lib/addressFormats';
import { json } from '@/lib/http';

export const prerender = false;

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
		const session = await requireTenantSession(request).catch(() => null);
		const recorded = session ? await recordedLiquidationRowHashes(session.tenantId, liquidations) : new Set<string>();
		return json({
			ok: true,
			liquidations: liquidations.map((liq) => ({ ...liq, recorded: recorded.has(liquidationRowHash(liq)) })),
		});
	} catch (err) {
		console.error('[aave/liquidations] Error:', err instanceof Error ? err.message : String(err));
		return json({ ok: false, error: 'Unable to load liquidations.' }, 500);
	}
};
