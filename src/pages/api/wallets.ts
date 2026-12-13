import type { APIRoute } from 'astro';
import { db } from '../../lib/db';
import { parseWalletChains, sanitizeAddress, transformWalletRow, walletAddressFormatProblem } from '../../lib/wallets-service';
import { walletRefusalText } from '@/i18n/components/addressFormat';
import { deriveDefaultLabel } from '../../lib/wallets';
import { requireTenantSession } from '../../lib/requireTenantSession';
import { checkWalletLimit } from '../../lib/subscriptions';
import { DEMO_TENANT_ID, DEMO_WALLET_CONFIGS, isDemoWalletAddress } from '../../lib/demo';
import { DEFAULT_WALLET_CHAINS, normalizeChain } from '@/lib/chains';
import { isTronAddress, normalizeXprAccountName } from '@/lib/addressFormats';
import { normalizeTronAddress } from '@/lib/tron/address';
import { xprAccountStatus } from '@/lib/xpr/account';
import { XprUnavailableError } from '@/lib/xpr/client';
import { getLang } from '@/lib/i18n/locale';
import { getAccountErrors } from '@/i18n/apiErrors/account';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
	try {
		const session = await requireTenantSession(request);
		if (!session) return new Response('Unauthorized', { status: 401 });
		const { tenantId } = session;
		const result = await db.execute({
			sql: 'SELECT id, address, label, chains, is_default, wallet_type, created_at FROM wallets WHERE tenant_id = ? ORDER BY created_at DESC',
			args: [tenantId],
		});
		const wallets = result.rows.map(transformWalletRow);
		return new Response(JSON.stringify(wallets), {
			status: 200,
			headers: { 'Content-Type': 'application/json' },
		});
	} catch (error) {
		console.error('Failed to load wallets', error);
		return new Response(JSON.stringify({ error: true, message: 'Unable to fetch wallets' }), { status: 500 });
	}
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const session = await requireTenantSession(request);
		if (!session) return new Response('Unauthorized', { status: 401 });
		const { tenantId, isDemo } = session;
		const body = await request.json();

		// New custom wallets (entries added by hand) are no longer offered: the Vault's Add Asset box
		// has no Custom tab. Custom wallets made before then keep working and can still be deleted.
		if (body?.walletType === 'custom') {
			const t = getAccountErrors(getLang(request));
			return new Response(
				JSON.stringify({ error: true, code: 'CUSTOM_WALLETS_CLOSED', message: t.customWalletClosed }),
				{ status: 400, headers: { 'Content-Type': 'application/json' } },
			);
		}

		// ── Demo limit: 3 wallets max ─────────────────────────────────────
		if (isDemo) {
			const countResult = await db.execute({
				sql: `SELECT COUNT(*) as cnt FROM wallets WHERE tenant_id = ?`,
				args: [tenantId],
			});
			const current = Number((countResult.rows[0] as Record<string, unknown>)?.cnt ?? 0);
			if (current >= 3) {
				return new Response(
					JSON.stringify({
						error: true,
						code: 'DEMO_LIMIT_REACHED',
						message: 'Demo is limited to 3 wallets. Sign up free to add more.',
					}),
					{ status: 402, headers: { 'Content-Type': 'application/json' } },
				);
			}
		}

		// ── Plan limit check ──────────────────────────────────────────────
		const limitCheck = await checkWalletLimit(tenantId);
		if (!limitCheck.allowed) {
			return new Response(
				JSON.stringify({
					error: true,
					code: 'PLAN_LIMIT_REACHED',
					message: limitCheck.message,
					current: limitCheck.current,
					limit: limitCheck.limit,
					plan: limitCheck.plan.id,
				}),
				{ status: 402, headers: { 'Content-Type': 'application/json' } },
			);
		}

		// Demo shortcut: keys "1", "2", "3" seed pre-configured mock wallets without
		// going through address validation (which would correctly reject bare numbers).
		if (tenantId === DEMO_TENANT_ID) {
			const rawKey = String(body.address ?? '').trim();
			const demoKey = isDemoWalletAddress(rawKey) ? rawKey : (rawKey.match(/^([123])/)?.[1] ?? null);
			const demoConfig = demoKey ? DEMO_WALLET_CONFIGS[demoKey] : null;
			if (demoConfig) {
				const demoAddress = demoKey; // store as "1"/"2"/"3"
				const dupCheck = await db.execute({
					sql: `SELECT id FROM wallets WHERE tenant_id = ? AND address = ? LIMIT 1`,
					args: [tenantId, demoAddress],
				});
				if (dupCheck.rows?.length) {
					return new Response(JSON.stringify({
						error: true,
						code: 'DUPLICATE_ADDRESS',
						message: 'That demo wallet is already tracked.',
						existingWalletId: String(dupCheck.rows[0].id ?? ''),
					}), { status: 409, headers: { 'Content-Type': 'application/json' } });
				}
				const inserted = await db.execute({
					sql: `INSERT INTO wallets (tenant_id, address, label, chains, is_default, wallet_type)
					      VALUES (?, ?, ?, ?, 0, 'onchain')
					      RETURNING id, address, label, chains, is_default, created_at, wallet_type`,
					args: [tenantId, demoAddress, demoConfig.label, JSON.stringify(demoConfig.chains)],
				});
				const walletId = String(inserted.rows[0]?.id ?? '');
				if (walletId) {
					const totals = demoConfig.tokens.reduce((s, t) => s + t.valueUsd, 0);
					await db.execute({
						sql: `INSERT INTO wallet_snapshots
						      (tenant_id, wallet_id, chain, totals_usd, collateral_usd, debt_usd,
						       collateral_apy_pct, borrow_apy_pct, net_rate_pct, payload_json, captured_at)
						      VALUES (?, ?, ?, ?, 0, 0, NULL, NULL, 0, ?, to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'))`,
						args: [tenantId, walletId, demoConfig.chain, totals, JSON.stringify(demoConfig.tokens)],
					}).catch(() => {});
				}
				const wallet = transformWalletRow(inserted.rows[0]);
				return new Response(JSON.stringify(wallet), {
					status: 201,
					headers: { 'Content-Type': 'application/json' },
				});
			}
		}

		// XPR Network: an account NAME, which has no shape that tells it from other input, so it is added
		// only with an explicit chain choice, and the name must exist on the chain.
		const requestedChains = parseWalletChains(body.chains ?? DEFAULT_WALLET_CHAINS);
		if (requestedChains.some((c) => normalizeChain(c) === 'xpr')) {
			if (requestedChains.some((c) => normalizeChain(c) !== 'xpr')) {
				return responseWithError('An XPR Network account is added on its own, not together with other chains.', 400);
			}
			const name = normalizeXprAccountName(body.address);
			if (!name) {
				return responseWithError('An XPR Network account name uses a-z, 1-5 and dots, up to 12 characters (for example "youraccount").', 400);
			}
			let status: Awaited<ReturnType<typeof xprAccountStatus>>;
			try {
				status = await xprAccountStatus(name);
			} catch (err) {
				if (err instanceof XprUnavailableError) {
					return responseWithError('XPR Network could not be reached to check that account. Try again in a minute.', 503);
				}
				throw err;
			}
			if (status !== 'exists') {
				return responseWithError('No XPR Network account has that name.', 400);
			}
			const xprDup = await db.execute({
				sql: `SELECT id FROM wallets WHERE tenant_id = ? AND address = ? LIMIT 1`,
				args: [tenantId, name],
			});
			if (xprDup.rows?.length) {
				return new Response(JSON.stringify({
					error: true,
					code: 'DUPLICATE_ADDRESS',
					message: 'That address is already being tracked.',
					existingWalletId: String(xprDup.rows[0].id ?? ''),
				}), { status: 409, headers: { 'Content-Type': 'application/json' } });
			}
			const xprLabel = typeof body.label === 'string' && body.label.trim().length ? body.label.trim() : name;
			const xprInserted = await db.execute({
				sql: `INSERT INTO wallets (tenant_id, address, label, chains, is_default, wallet_type)
				      VALUES (?, ?, ?, ?, ?, 'onchain')
				      RETURNING id, address, label, chains, is_default, created_at, wallet_type`,
				args: [tenantId, name, xprLabel, JSON.stringify(['xpr']), body.isDefault === true ? 1 : 0],
			});
			return new Response(JSON.stringify(transformWalletRow(xprInserted.rows[0])), {
				status: 201,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		// Tron: T and 33 base58 characters, which would otherwise pass as Solana. It is stored as a Tron
		// wallet on its own, whatever chains the form sent, once its checksum proves it is a real address.
		if (isTronAddress(body.address) || requestedChains.some((c) => normalizeChain(c) === 'tron')) {
			const tronAddress = normalizeTronAddress(body.address);
			if (!tronAddress) {
				return responseWithError('That is not a valid Tron address. A Tron address starts with T and has 34 characters; check it for a typo.', 400);
			}
			const tronDup = await db.execute({
				sql: `SELECT id FROM wallets WHERE tenant_id = ? AND address = ? LIMIT 1`,
				args: [tenantId, tronAddress],
			});
			if (tronDup.rows?.length) {
				return new Response(JSON.stringify({
					error: true,
					code: 'DUPLICATE_ADDRESS',
					message: 'That address is already being tracked.',
					existingWalletId: String(tronDup.rows[0].id ?? ''),
				}), { status: 409, headers: { 'Content-Type': 'application/json' } });
			}
			const tronLabel = typeof body.label === 'string' && body.label.trim().length ? body.label.trim() : deriveDefaultLabel(tronAddress);
			const tronInserted = await db.execute({
				sql: `INSERT INTO wallets (tenant_id, address, label, chains, is_default, wallet_type)
				      VALUES (?, ?, ?, ?, ?, 'onchain')
				      RETURNING id, address, label, chains, is_default, created_at, wallet_type`,
				args: [tenantId, tronAddress, tronLabel, JSON.stringify(['tron']), body.isDefault === true ? 1 : 0],
			});
			return new Response(JSON.stringify(transformWalletRow(tronInserted.rows[0])), {
				status: 201,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		// Standard on-chain wallet (EVM, Sui, or Bitcoin — address validation handles all)
		const address = sanitizeAddress(body.address);
		if (!address) {
			return responseWithError('A valid wallet address is required (0x… for EVM/Sui, bc1q… / bc1p… / 1… / 3… for Bitcoin, ltc1q… for Litecoin, base58 for Solana, T… for Tron).', 400);
		}
		// A bc1…/ltc1… address must decode: no typo, nothing broken, no output anyone can spend,
		// no version not in use yet (src/lib/segwitAddress.ts). The add forms print `message`.
		const formatProblem = walletAddressFormatProblem(body.address, address);
		if (formatProblem) {
			return new Response(JSON.stringify({ error: true, code: 'ADDRESS_FORMAT', verdict: formatProblem, message: walletRefusalText(formatProblem, getLang(request)) }), {
				status: 400,
				headers: { 'Content-Type': 'application/json' },
			});
		}

		// Pre-check for duplicate before INSERT to give a clear, actionable message.
		const dupCheck = await db.execute({
			sql: `SELECT id FROM wallets WHERE tenant_id = ? AND address = ? LIMIT 1`,
			args: [tenantId, address],
		});
		if (dupCheck.rows?.length) {
			return new Response(JSON.stringify({
				error: true,
				code: 'DUPLICATE_ADDRESS',
				message: 'That address is already being tracked.',
				existingWalletId: String(dupCheck.rows[0].id ?? ''),
			}), { status: 409, headers: { 'Content-Type': 'application/json' } });
		}

		const label =
			typeof body.label === 'string' && body.label.trim().length ? body.label.trim() : deriveDefaultLabel(address);
		const chains = requestedChains;
		const isDefault = body.isDefault === true ? 1 : 0;

		const inserted = await db.execute({
			sql: `INSERT INTO wallets (tenant_id, address, label, chains, is_default, wallet_type)
			      VALUES (?, ?, ?, ?, ?, 'onchain')
			      RETURNING id, address, label, chains, is_default, created_at, wallet_type`,
			args: [tenantId, address, label, JSON.stringify(chains), isDefault],
		});

		const wallet = transformWalletRow(inserted.rows[0]);
		return new Response(JSON.stringify(wallet), {
			status: 201,
			headers: { 'Content-Type': 'application/json' },
		});
	} catch (error) {
		console.error('Failed to create wallet', error);
		const msg = error instanceof Error ? error.message : String(error);
		if (msg.includes('UNIQUE') || msg.includes('unique')) {
			return responseWithError('That address is already being tracked. Edit the existing wallet instead.', 409);
		}
		return responseWithError('Unable to save wallet. Please try again.', 500);
	}
};

function responseWithError(message: string, status = 400) {
	return new Response(JSON.stringify({ error: true, message }), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});
}
