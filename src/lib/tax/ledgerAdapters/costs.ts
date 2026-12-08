/**
 * costs.ts: what transaction costs do to the lot ledger's events (src/lib/costs/rules.ts). Pure.
 *
 * Both adapters (lifecycle.ts and pipeline.ts) read movements only; the costs are applied here,
 * once, whichever adapter read the rows, so the two engines cannot disagree about a fee:
 *
 *   - money charged on top of a buy is added to the buy's cost; on top of a sale it comes off the
 *     proceeds. A movement the ledger reads as a transfer between wallets is left alone.
 *   - a coin charged on top left the account: a disposal of that coin from the account it was
 *     charged in, at the cost's dollar value (none when it has no price).
 *   - a cost included in the price changes nothing: the movement already holds it.
 */

import { cexWalletKey } from '../../walletKey';
import { coinCostsOut, costWithMoneyCosts, moneyCostUsdByParent, proceedsAfterMoneyCosts, type TransactionCost } from '../../costs/rules';
import type { LedgerEvent } from '../lotLedger';
import type { RefInfo } from './shared';

/** The class a coin cost carries, in the ledger and in the lifecycle events. */
export const COST_CATEGORY = 'transaction_cost';

/** The sourceRef of a coin cost's disposal. */
export const costRef = (costId: string): string => `cost:${costId}`;

export function applyCostsToLedger(
	input: { events: readonly LedgerEvent[]; refs: ReadonlyMap<string, RefInfo> },
	costs: readonly TransactionCost[],
): { events: LedgerEvent[]; refs: Map<string, RefInfo> } {
	const refs = new Map(input.refs);
	if (!costs.length) return { events: [...input.events], refs };

	const money = moneyCostUsdByParent(costs, 'import');
	const events: LedgerEvent[] = input.events.map((e) => {
		if (e.kind === 'acquire') {
			const extra = money.get(e.sourceRef);
			return extra ? { ...e, costUsd: costWithMoneyCosts(e.costUsd, extra) } : e;
		}
		if (e.kind === 'dispose') {
			const extra = money.get(e.sourceRef);
			return extra ? { ...e, proceedsUsd: proceedsAfterMoneyCosts(e.proceedsUsd, extra) } : e;
		}
		return e;
	});

	for (const c of coinCostsOut(costs)) {
		const ref = costRef(c.id);
		const valueUsd = c.usdValue !== null && c.usdValue > 0 ? c.usdValue : null;
		refs.set(ref, {
			sourceType: 'cost', sourceId: c.id, groupId: '', txHash: null, transactionClass: COST_CATEGORY, amount: c.amount, valueUsd,
		});
		events.push({
			kind: 'dispose', id: ref, asset: c.assetSymbol.toUpperCase(), wallet: cexWalletKey(c.source, c.accountId), at: c.timestampUtc,
			qty: c.amount, proceedsUsd: valueUsd, taxable: true, category: COST_CATEGORY, sourceRef: ref,
		});
	}
	return { events, refs };
}
