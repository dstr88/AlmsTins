import { db } from '@/lib/db';
import { deliverAccountMessage } from '@/lib/accountMessages';
import { insertImportBatch, type ImportTxRow } from '@/lib/importRows';
import { isLang } from '@/lib/i18n/locale';
import { ensureUserLangColumn } from '@/lib/i18n/userLang';
import { getLiquidationAlert, LIQUIDATION_ALERT_TEMPLATE_VERSION } from '@/i18n/emails/liquidationAlert';
import { AAVE_CHAIN_BY_ID, AAVE_CHAIN_IDS, AAVE_POOL_BY_CHAIN_ID } from '@/lib/chains';
import { ALERT_RECIPIENT_SQL } from '@/lib/verifyAlertRecipient';

const AAVE_GRAPHQL_ENDPOINT = 'https://api.v3.aave.com/graphql';
// The Aave V3 markets, from src/lib/chains.ts.
const CHAIN_IDS = AAVE_CHAIN_IDS;
const CHAIN_KEYS = AAVE_CHAIN_BY_ID;
const MARKET_ADDRESSES = AAVE_POOL_BY_CHAIN_ID;

const LIQUIDATION_QUERY = `
  query UserLiquidations($request: UserTransactionHistoryRequest!) {
    userTransactionHistory(request: $request) {
      items {
        __typename
        ... on UserLiquidationCallTransaction {
          txHash
          timestamp
          blockExplorerUrl
          collateral {
            amount { amount { raw value decimals } usd usdPerToken }
            reserve { underlyingToken { symbol address } }
          }
          debtRepaid {
            amount { amount { raw value decimals } usd }
            reserve { underlyingToken { symbol } }
          }
        }
      }
      pageInfo { next }
    }
  }
`;

export type AaveLiquidation = {
	txHash: string;
	timestamp: string;
	blockExplorerUrl: string;
	chain: string;
	collateralSymbol: string;
	collateralAmount: number;
	collateralUsd: number;
	debtSymbol: string;
	debtAmount: number;
	debtUsd: number;
	penaltyUsd: number;
};

function rawToDecimal(value: string, decimals: number): number {
	try {
		const raw = BigInt(value);
		const div = BigInt(10 ** Math.min(decimals, 18));
		const whole = Number(raw / div);
		const frac = Number(raw % div) / Math.pow(10, Math.min(decimals, 18));
		return whole + frac;
	} catch {
		return 0;
	}
}

/**
 * Aave's API gives an amount as a DecimalValue: `raw`, the integer in the token's base units
 * (a BigInt serialised as a string), `decimals`, and `value`, the human figure (a BigDecimal
 * such as "0.0963"). Until Dec 3, 2026 this read `value` alone and handed it to BigInt, which
 * throws on a decimal point, so every seized amount came out as 0.000000 while its dollar value
 * was right. `raw` with `decimals` is exact and wins; a finite `value` is the fallback; anything
 * else is 0, and the sync refuses a zero amount rather than writing it.
 */
export function parseAaveAmount(amount: unknown): number {
	const a = (amount ?? {}) as { raw?: unknown; value?: unknown; decimals?: unknown };
	const decimals = Number(a.decimals);
	const raw = typeof a.raw === 'string' || typeof a.raw === 'number' ? String(a.raw) : '';
	if (/^\d+$/.test(raw) && Number.isFinite(decimals) && decimals >= 0) return rawToDecimal(raw, decimals);
	const value = typeof a.value === 'string' || typeof a.value === 'number' ? Number(a.value) : NaN;
	return Number.isFinite(value) && value >= 0 ? value : 0;
}

/** The import row's row_hash for one liquidation: how the sync and the Vault tell a written one. */
export function liquidationRowHash(event: Pick<AaveLiquidation, 'txHash' | 'chain'>): string {
	return `aave-liq:${event.txHash}:${event.chain}`;
}

/** Which of these liquidations the tenant's records already hold, by row_hash. */
export async function recordedLiquidationRowHashes(
	tenantId: string,
	events: Array<Pick<AaveLiquidation, 'txHash' | 'chain'>>,
): Promise<Set<string>> {
	const hashes = [...new Set(events.map(liquidationRowHash))];
	if (!hashes.length) return new Set();
	const res = await db.execute({
		sql: `SELECT row_hash FROM import_transactions
		      WHERE tenant_id = ? AND row_hash IN (${hashes.map(() => '?').join(', ')})`,
		args: [tenantId, ...hashes],
	});
	return new Set(res.rows.map((r) => String((r as Record<string, unknown>).row_hash)));
}

function toTimestampIso(value: unknown): string {
	if (typeof value === 'number') return new Date(value * 1000).toISOString();
	if (typeof value === 'string') {
		// ISO string already
		if (value.includes('T') || value.includes('-')) return value;
		// Unix timestamp as string
		const n = Number(value);
		if (Number.isFinite(n)) return new Date(n * 1000).toISOString();
	}
	return new Date().toISOString();
}

async function postGraphQL(query: string, variables: Record<string, unknown>, timeoutMs = 15_000) {
	const res = await fetch(AAVE_GRAPHQL_ENDPOINT, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ query, variables }),
		signal: AbortSignal.timeout(timeoutMs),
	});
	if (!res.ok) throw new Error(`GraphQL HTTP ${res.status}`);
	return res.json();
}

async function fetchLiquidationsForChain(
	address: string,
	chainId: number,
	market: string,
): Promise<AaveLiquidation[]> {
	const chain = CHAIN_KEYS[chainId] ?? String(chainId);
	const events: AaveLiquidation[] = [];
	let cursor: string | null = null;

	while (true) {
		const variables: Record<string, unknown> = {
			request: {
				user: address.toLowerCase(),
				chainId,
				market,
				filter: 'LIQUIDATION_CALL',
				pageSize: 'FIFTY',
				orderBy: { date: 'DESC' },
			},
		};
		if (cursor) (variables.request as Record<string, unknown>).cursor = cursor;

		let json: any;
		try {
			json = await postGraphQL(LIQUIDATION_QUERY, variables);
		} catch {
			break;
		}

		const items: any[] = json?.data?.userTransactionHistory?.items ?? [];
		const next: string | null = json?.data?.userTransactionHistory?.pageInfo?.next ?? null;

		for (const item of items) {
			if (item.__typename !== 'UserLiquidationCallTransaction') continue;

			const collateralAmount = parseAaveAmount(item.collateral?.amount?.amount);
			const collateralUsd = Number(item.collateral?.amount?.usd ?? 0);

			const debtAmount = parseAaveAmount(item.debtRepaid?.amount?.amount);
			const debtUsd = Number(item.debtRepaid?.amount?.usd ?? 0);

			events.push({
				txHash: item.txHash,
				timestamp: toTimestampIso(item.timestamp),
				blockExplorerUrl: item.blockExplorerUrl ?? '',
				chain,
				collateralSymbol: item.collateral?.reserve?.underlyingToken?.symbol ?? 'UNKNOWN',
				collateralAmount,
				collateralUsd,
				debtSymbol: item.debtRepaid?.reserve?.underlyingToken?.symbol ?? 'UNKNOWN',
				debtAmount,
				debtUsd,
				penaltyUsd: collateralUsd - debtUsd,
			});
		}

		if (!next || items.length === 0) break;
		cursor = next;
	}

	return events;
}

export async function fetchAllLiquidationsForWallet(address: string): Promise<AaveLiquidation[]> {
	const settled = await Promise.allSettled(
		CHAIN_IDS.map((chainId) => {
			const market = MARKET_ADDRESSES[chainId];
			if (!market) return Promise.resolve([]);
			return fetchLiquidationsForChain(address, chainId, market);
		}),
	);

	const events: AaveLiquidation[] = [];
	for (const result of settled) {
		if (result.status === 'fulfilled') events.push(...result.value);
	}

	return events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

/** Email only about newly written liquidations this many days old or less; older ones are written silently. */
export const NOTIFY_WITHIN_DAYS = 7;

/** The account_messages kind of the liquidation notice. */
export const LIQUIDATION_MESSAGE_KIND = 'aave_liquidation';
/** The version rows are recorded under; it lives with the wording (src/i18n/emails/liquidationAlert.ts) and moves with it. */
export const LIQUIDATION_NOTICE_TEMPLATE_VERSION = LIQUIDATION_ALERT_TEMPLATE_VERSION;
/**
 * From when a liquidation notice has a row in account_messages. An event before this was emailed
 * (or not) with no record, so the Vault shows no email line for it rather than guessing; the
 * owner's two Dec 3, 2026 notices are the case this exists for.
 */
export const NOTICE_RECORD_SINCE = '2026-12-04T00:00:00.000Z';

export type LiquidationSyncOptions = {
	notifyWithinDays?: number;
	now?: () => number;
};

export type LiquidationSyncResult = {
	/** New liquidation rows written to the records. */
	written: number;
	/** Notice emails the mail server took. */
	notified: number;
	/** Notice emails that failed or found no mail server; each has a row the next daily check retries. */
	notifyFailed: number;
};

/**
 * Writes a wallet's liquidations to the tenant's records and sends the notice.
 *
 * The notice names only what is new: the records are read first, so an event already there is
 * neither written nor announced. Of the new events, only those of the last `notifyWithinDays`
 * days are emailed; the first daily check on an account finds every liquidation it ever had, and
 * those older ones are written silently. Who gets it: every member with the liquidation switch
 * on, at the alert email if set, else the sign-in email (ALERT_RECIPIENT_SQL). Until Dec 3, 2026
 * this required an alert email, so an account that never typed one got silence.
 */
export async function syncLiquidationsToImportTransactions(
	tenantId: string,
	address: string,
	opts: LiquidationSyncOptions = {},
): Promise<number> {
	return (await syncLiquidations(tenantId, address, opts)).written;
}

/** The same sync, with the notice's outcome: what the daily check reports as numbers. */
export async function syncLiquidations(
	tenantId: string,
	address: string,
	opts: LiquidationSyncOptions = {},
): Promise<LiquidationSyncResult> {
	const none: LiquidationSyncResult = { written: 0, notified: 0, notifyFailed: 0 };
	const events = await fetchAllLiquidationsForWallet(address);
	if (!events.length) return none;

	const writable: AaveLiquidation[] = [];
	for (const event of events) {
		// A liquidation with no collateral amount is a parse failure, not an event: both
		// bookkeeping engines skip a zero-quantity row, so writing it would hide the seizure.
		if (!(event.collateralAmount > 0) || !Number.isFinite(event.collateralAmount)) {
			console.warn('[syncLiquidations] refused a liquidation with no collateral amount', {
				chain: event.chain,
				txHash: event.txHash,
				collateralUsd: event.collateralUsd,
			});
			continue;
		}
		writable.push(event);
	}
	if (!writable.length) return none;

	const known = await recordedLiquidationRowHashes(tenantId, writable);
	const fresh = writable.filter((event) => !known.has(liquidationRowHash(event)));
	if (!fresh.length) return none;

	// One import per chain: each chain's rows carry their own source and batch id.
	const byChain = new Map<string, ImportTxRow[]>();
	for (const event of fresh) {
		const rowHash = liquidationRowHash(event);

		const description =
			`Aave liquidation on ${event.chain} — ` +
			`${event.collateralAmount.toFixed(6)} ${event.collateralSymbol} seized to repay ${event.debtSymbol} loan`;
		const notes =
			`Debt cleared: $${event.debtUsd.toFixed(2)} · ` +
			`Liquidation penalty: $${event.penaltyUsd.toFixed(2)}`;

		const rows = byChain.get(event.chain) ?? byChain.set(event.chain, []).get(event.chain)!;
		rows.push({
			timestampUtc: event.timestamp,
			direction: 'out',
			assetSymbol: event.collateralSymbol,
			amount: event.collateralAmount,
			nativeUsd: event.collateralUsd,
			kind: 'crypto_transfer',
			rowHash,
			txHash: event.txHash,
			description,
			notes,
			category: 'liquidation',
		});
	}

	let imported = 0;
	for (const [chain, rows] of byChain) {
		const result = await insertImportBatch({
			tenantId,
			accountId: null,
			source: `aave_${chain}`,
			batchId: `aave-liq-${tenantId.slice(0, 8)}-${chain}`,
			rows,
		});
		imported += result.insertedNormalized;
	}

	let notified = 0;
	let notifyFailed = 0;
	if (imported > 0) {
		const days = opts.notifyWithinDays ?? NOTIFY_WITHIN_DAYS;
		const cutoff = (opts.now ?? Date.now)() - days * 24 * 60 * 60 * 1000;
		const recent = fresh.filter((event) => Date.parse(event.timestamp) >= cutoff);
		if (recent.length) {
			const outcome = await sendLiquidationNotice(tenantId, address, recent, opts.now);
			notified = outcome.notified;
			notifyFailed = outcome.notifyFailed;
		}
	}

	return { written: imported, notified, notifyFailed };
}

/**
 * One email per member with the liquidation switch on, and one account_messages row per email:
 * the subject and text as sent, the address, `sent` with the message id, or `failed` or
 * `mail_unconfigured` for the next daily check to retry. Zero members with the switch on means
 * nothing is stored and nothing is sent; the Vault's line for that case reads from the switch.
 * Until Dec 3, 2026 a skipped or refused send looked the same as a sent one from outside.
 */
async function sendLiquidationNotice(
	tenantId: string,
	address: string,
	events: AaveLiquidation[],
	now?: () => number,
): Promise<{ notified: number; notifyFailed: number }> {
	let notified = 0;
	let notifyFailed = 0;
	try {
		await ensureUserLangColumn();
		const alertRes = await db.execute({
			sql: `SELECT au.id AS user_id, ${ALERT_RECIPIENT_SQL} AS alert_email, au.lang
			      FROM tenant_memberships tm
			      JOIN auth_users au ON au.id = tm.user_id
			      WHERE tm.tenant_id = ?
			        AND au.liquidation_alert = 1`,
			args: [tenantId],
		});
		const appBase = process.env.AUTH_URL ?? 'https://almstins.com';
		const refs = events.map(liquidationRowHash);
		for (const row of alertRes.rows) {
			const r = row as Record<string, unknown>;
			const toEmail = typeof r.alert_email === 'string' ? r.alert_email : null;
			if (!toEmail) continue;
			const lang = typeof r.lang === 'string' && isLang(r.lang) ? r.lang : 'en';
			const { subject, text } = getLiquidationAlert(lang).render({ address, events, appBase });
			const outcome = await deliverAccountMessage({
				tenantId,
				userId: String(r.user_id ?? ''),
				kind: LIQUIDATION_MESSAGE_KIND,
				ref: refs[0] ?? null,
				refs,
				subject,
				text,
				lang,
				templateVersion: LIQUIDATION_NOTICE_TEMPLATE_VERSION,
				to: toEmail,
				now,
			});
			if (outcome.status === 'sent') notified += 1;
			else notifyFailed += 1;
		}
	} catch (err) {
		console.error('[syncLiquidations] alert query failed', err);
	}
	return { notified, notifyFailed };
}
