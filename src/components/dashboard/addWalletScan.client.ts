/**
 * The camera button beside the address field of the Vault's Add Asset tin. A scan only fills the
 * field, as a paste would: the tin's own script then picks the network, and nothing is saved until
 * the user presses Add Wallet.
 */
import { getAddAssetTin } from '@/i18n/components/addAssetTin';
import { getClientLang } from '@/lib/i18n/clientLang';

export function wireAddWalletScan(): void {
	const button = document.querySelector<HTMLButtonElement>('[data-add-scan]');
	const input = document.querySelector<HTMLInputElement>('[data-add-address]');
	const message = document.querySelector<HTMLElement>('[data-add-message]');
	if (!button || !input) return;

	button.addEventListener('click', async () => {
		// Loaded on the first press: the Vault doesn't carry the QR reader until someone scans.
		const { scanWalletQr } = await import('@/components/ui/walletQrDialog.client');
		const address = await scanWalletQr(button);
		if (!address) return;
		input.value = address;
		input.dispatchEvent(new Event('input', { bubbles: true }));
		if (message) {
			message.classList.remove('add-tin__error-msg', 'add-tin__limit-msg');
			message.classList.add('add-tin__scan-msg');
			// The field shows only the start of a long address, so the whole one is written out to compare.
			const whole = document.createElement('span');
			whole.className = 'add-tin__scan-address';
			whole.textContent = address;
			message.replaceChildren(getAddAssetTin(getClientLang()).scanFilled, whole);
		}
	});
}
