/**
 * GET and POST /api/wallets/[id]/own-addresses: "Find my other addresses" for one Bitcoin or
 * Litecoin wallet (src/lib/ownAddresses; plan of Dec 4, 2026).
 *
 * GET starts a walk, or polls one, or answers from the 30-minute cache. The walk reads only the
 * transactions this wallet (and the addresses it finds) signed, by address, from public explorer
 * data; no wallet connection. Owner only (requireWalletOwnedByTenant); Bitcoin and Litecoin
 * wallets only; 12 fresh walks per account per hour (joining a running walk, polling and a cached
 * answer don't count). The answer is the full report, or the list so far with `complete: false`
 * within about 20 seconds (Render's cutoff), and the page polls with `?poll=1`. `?cached=1` never
 * starts a walk; `?refresh=1` skips the cache. The stored rows (status, dismissed, refused) come
 * with every answer as `stored`, so the page can show what the user already decided.
 *
 * POST { action, address } with action:
 *   - add: adds the address as a wallet (a Vault tin) and an own-wallet label, then syncs it. Goes
 *     through checkWalletLimit like the Vault's Add Asset box: at the plan's tin limit it answers
 *     402 PLAN_LIMIT_REACHED, writes no wallet and no label, and marks the row `limit_refused` so
 *     the Vault shows the notice. Decided Dec 4, 2026: nothing is written at the limit.
 *   - dismiss / undismiss: the suggestion is never shown again, or shown again.
 * Demo is read-only (403). Free on every plan.
 */

import type { APIRoute } from 'astro';
import { db } from '@/lib/db';
import { requireTenantSession } from '@/lib/requireTenantSession';
import { requireWalletOwnedByTenant } from '@/lib/walletOwnership';
import { createFixedWindowLimiter } from '@/lib/rateLimit';
import { json } from '@/lib/http';
import { checkWalletLimit } from '@/lib/subscriptions';
import { ensureBtcWallet, syncUtxoWallet, utxoChainOf } from '@/lib/sync/syncBtcAddress';
import type { UtxoChain } from '@/lib/sync/utxoChain';
import { addressKey } from '@/lib/ownAddresses/rules';
import { shortenAddress } from '@/lib/addressDisplay';
import { OWN_ADDRESS_AUTO_ADD } from '@/lib/ownAddresses/flags';
import { isWalkRunning, pollWalk, readCachedReport, startWalk } from '@/lib/ownAddresses/cache';
import { getSuggestion, listSuggestions, setSuggestionStatus } from '@/lib/ownAddresses/store';

export const prerender = false;

const RATE_LIMIT_MAX = 12;
const limiter = createFixedWindowLimiter({ windowMs: 60 * 60_000, max: RATE_LIMIT_MAX });

async function walletOf(walletId: string, tenantId: string): Promise<{ address: string; chain: UtxoChain } | Response> {
	await requireWalletOwnedByTenant(walletId, tenantId);
	const row = await db.execute({
		sql: 'SELECT address, chains FROM wallets WHERE id = ? AND tenant_id = ? LIMIT 1',
		args: [walletId, tenantId],
	});
	const address = String((row.rows[0] as Record<string, unknown> | undefined)?.address ?? '').trim();
	const chain = utxoChainOf((row.rows[0] as Record<string, unknown> | undefined)?.chains, address);
	if (!address || !chain) {
		return json({ error: 'NOT_UTXO_WALLET', message: 'Find my other addresses works for Bitcoin and Litecoin wallets.' }, 400, { noStore: true });
	}
	return { address, chain };
}

export const GET: APIRoute = async ({ params, request }) => {
	const walletId = String(params.id ?? '');
	if (!walletId) return json({ error: 'WALLET_ID_REQUIRED', message: 'Wallet id is required.' }, 400, { noStore: true });
	try {
		const session = await requireTenantSession(request);
		if (!session) return json({ error: 'UNAUTHORIZED', message: 'Sign in to find your other addresses.' }, 401, { noStore: true });
		const { tenantId } = session;
		const w = await walletOf(walletId, tenantId);
		if (w instanceof Response) return w;
		const url = new URL(request.url);
		const withStored = async (report: Record<string, unknown>) => json({ ...report, stored: await listSuggestions(tenantId, w.chain) }, 200, { noStore: true });

		if (url.searchParams.get('poll') === '1') {
			const report = await pollWalk(tenantId, walletId);
			return report ? withStored({ ...report, cached: false }) : json({ ok: true, status: 'missing' }, 200, { noStore: true });
		}
		const refresh = url.searchParams.get('refresh') === '1';
		if (!refresh) {
			const cached = await readCachedReport(tenantId, walletId);
			if (cached) return withStored({ ...cached, cached: true });
		}
		if (url.searchParams.get('cached') === '1') {
			const running = isWalkRunning(tenantId, walletId) ? await pollWalk(tenantId, walletId) : null;
			return running ? withStored({ ...running, cached: false }) : json({ ok: true, cached: false, stored: await listSuggestions(tenantId, w.chain) }, 200, { noStore: true });
		}
		if (!isWalkRunning(tenantId, walletId) && limiter.hit(`tenant:${tenantId}`)) {
			return json(
				{ error: 'RATE_LIMITED', message: 'Too many searches in the last hour. Try again later.' },
				429,
				{ noStore: true, headers: { 'Retry-After': '600' } },
			);
		}
		const report = await startWalk(tenantId, walletId, w.chain, w.address);
		return withStored({ ...report, cached: false });
	} catch (err) {
		if (err instanceof Response) return err;
		console.error('[own-addresses] error', err instanceof Error ? err.message.slice(0, 200) : 'unknown');
		return json({ error: 'INTERNAL', message: 'The search could not run. Try again in a few minutes.' }, 500, { noStore: true });
	}
};

export const POST: APIRoute = async ({ params, request }) => {
	const walletId = String(params.id ?? '');
	if (!walletId) return json({ error: 'WALLET_ID_REQUIRED', message: 'Wallet id is required.' }, 400, { noStore: true });
	try {
		const session = await requireTenantSession(request);
		if (!session) return json({ error: 'UNAUTHORIZED', message: 'Sign in first.' }, 401, { noStore: true });
		const { tenantId, isDemo } = session;
		if (isDemo) return json({ error: 'DEMO_READONLY', message: 'The demo account can look but not add.' }, 403, { noStore: true });
		const w = await walletOf(walletId, tenantId);
		if (w instanceof Response) return w;

		const body = await request.json().catch(() => ({}));
		const action = String(body?.action ?? '');
		const address = typeof body?.address === 'string' ? addressKey(body.address.replace(/\s+/g, '')) : '';
		if (!address) return json({ error: 'ADDRESS_REQUIRED', message: 'Address is required.' }, 400, { noStore: true });
		// An address found from any wallet of the account may be acted on from any of its wallets.
		const row = await getSuggestion(tenantId, w.chain, address);
		if (!row) return json({ error: 'NOT_SUGGESTED', message: 'That address was not suggested for this account.' }, 404, { noStore: true });

		if (action === 'dismiss') {
			await setSuggestionStatus(tenantId, w.chain, address, 'dismissed');
			return json({ ok: true, status: 'dismissed' }, 200, { noStore: true });
		}
		if (action === 'undismiss') {
			if (row.status === 'added') return json({ ok: true, status: 'added' }, 200, { noStore: true });
			await setSuggestionStatus(tenantId, w.chain, address, 'suggested');
			return json({ ok: true, status: 'suggested' }, 200, { noStore: true });
		}
		if (action !== 'add') return json({ error: 'BAD_ACTION', message: 'Unknown action.' }, 400, { noStore: true });
		if (row.status === 'added') return json({ ok: true, status: 'added' }, 200, { noStore: true });

		// The same check as the Vault's Add Asset box. At the limit nothing is written: no wallet, no label.
		const limit = await checkWalletLimit(tenantId);
		if (!limit.allowed) {
			await setSuggestionStatus(tenantId, w.chain, address, 'limit_refused');
			return json({
				error: true, code: 'PLAN_LIMIT_REACHED', message: limit.message,
				current: limit.current, limit: limit.limit, plan: limit.plan.id, planLabel: limit.plan.label,
			}, 402, { noStore: true });
		}

		const newWalletId = await ensureBtcWallet(tenantId, address, w.chain);
		await db.execute({
			sql: `INSERT INTO address_labels (id, tenant_id, address, label, source, category, chain)
			      VALUES (?, ?, ?, ?, 'found', 'own_wallet', ?)
			      ON CONFLICT DO NOTHING`,
			args: [crypto.randomUUID(), tenantId, address, `Found from ${shortenAddress(w.address)}`, w.chain],
		});
		await setSuggestionStatus(tenantId, w.chain, address, 'added');
		// The new wallet's history, then transfer matching and autoclassify (inside syncUtxoWallet).
		void syncUtxoWallet(tenantId, newWalletId, address, w.chain).catch((err) =>
			console.warn('[own-addresses] sync after add failed', err instanceof Error ? err.message.slice(0, 120) : 'unknown'),
		);
		return json({ ok: true, status: 'added', walletId: newWalletId, autoAdd: OWN_ADDRESS_AUTO_ADD }, 200, { noStore: true });
	} catch (err) {
		if (err instanceof Response) return err;
		console.error('[own-addresses] post error', err instanceof Error ? err.message.slice(0, 200) : 'unknown');
		return json({ error: 'INTERNAL', message: 'That could not be saved. Try again in a few minutes.' }, 500, { noStore: true });
	}
};
