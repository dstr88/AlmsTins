/**
 * What a Vault wallet comes to once its Aave deposits and loans are counted. The wallet tin holds
 * the coins the address holds directly and the DeFi tin holds the Aave side, so neither shows the
 * whole. Pure: src/components/dashboard/walletTotalLine.client.ts reads the tins and draws it.
 */

export interface AavePositionUsd {
	depositsUsd: number;
	debtUsd: number;
	/** True when a deposit or loan in it has no price, so its figures leave something out. */
	unpriced: boolean;
}

export interface WalletTotal {
	/** The coins held directly, or null when they have no value yet. */
	walletUsd: number | null;
	depositsUsd: number;
	loanUsd: number;
	/** Coins plus deposits minus loans. Below zero when more is owed than held. */
	totalUsd: number;
	/** True when an Aave amount has no price: the total leaves it out. */
	incomplete: boolean;
}

const cents = (n: number) => Math.round(n * 100) / 100;
const amount = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/** The wallet's total with Aave, or null when it has nothing in Aave and the wallet tin says it all. */
export function walletTotalWithAave(walletUsd: number | null, positions: AavePositionUsd[]): WalletTotal | null {
	const depositsUsd = cents(positions.reduce((sum, p) => sum + amount(p.depositsUsd), 0));
	const loanUsd = cents(positions.reduce((sum, p) => sum + amount(p.debtUsd), 0));
	const incomplete = positions.some((p) => p.unpriced);
	if (depositsUsd === 0 && loanUsd === 0 && !incomplete) return null;
	// Each part is rounded to the cent it shows as, so the parts on the page add up to the total.
	const coins = walletUsd !== null && Number.isFinite(walletUsd) ? cents(walletUsd) : null;
	return { walletUsd: coins, depositsUsd, loanUsd, totalUsd: cents((coins ?? 0) + depositsUsd - loanUsd), incomplete };
}
