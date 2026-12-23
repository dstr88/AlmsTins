/**
 * Fills the line above a wallet's tins (WalletTotalLine.astro) from what the two tins show: the
 * wallet tin's value and each Aave position in the DeFi tin. Run again whenever either one changes.
 */
import { formatUsd } from '@/lib/format';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getVault } from '@/i18n/dashboard/vault';
import { walletTotalWithAave } from '@/lib/vault/walletTotal';

const setText = (root: HTMLElement, selector: string, text: string) => {
	const el = root.querySelector<HTMLElement>(selector);
	if (el) el.textContent = text;
};

export function updateWalletTotal(stackTin: HTMLElement | null): void {
	const line = stackTin?.querySelector<HTMLElement>('[data-wallet-total]');
	if (!stackTin || !line) return;

	const walletUsd = stackTin.querySelector<HTMLElement>('.wallet-summary-tin')?.dataset.walletUsd ?? '';
	const coinsLoading = walletUsd === '' && (stackTin.querySelector<HTMLElement>('.wallet-summary')?.dataset.status ?? 'loading') === 'loading';
	const positions = Array.from(stackTin.querySelectorAll<HTMLElement>('.defi-summary-tin .aave-position')).map((el) => ({
		depositsUsd: Number(el.dataset.depositsUsd),
		debtUsd: Number(el.dataset.debtUsd),
		unpriced: el.dataset.unpriced === 'true',
	}));
	const total = coinsLoading ? null : walletTotalWithAave(walletUsd === '' ? null : Number(walletUsd), positions);
	line.hidden = !total;
	if (!total) return;

	const t = getVault(getClientLang());
	const coins = total.walletUsd !== null ? `${t.inWallet(formatUsd(total.walletUsd))} + ` : '';
	const loan = total.loanUsd > 0 ? ` − ${t.aaveLoan(formatUsd(total.loanUsd))}` : '';
	const notes = [total.walletUsd === null ? t.coinsNotCounted : '', total.incomplete ? t.aaveIncomplete : ''].filter(Boolean).join(' ');
	setText(line, '[data-wallet-total-label]', total.walletUsd === null ? t.aaveTotal : t.totalWithAave);
	setText(line, '[data-wallet-total-value]', formatUsd(total.totalUsd));
	setText(line, '[data-wallet-total-parts]', `${coins}${t.inAave(formatUsd(total.depositsUsd))}${loan}`);
	setText(line, '[data-wallet-total-note]', notes);
	const note = line.querySelector<HTMLElement>('[data-wallet-total-note]');
	if (note) note.hidden = !notes;
}
