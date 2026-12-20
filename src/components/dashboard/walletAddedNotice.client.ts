/**
 * After a wallet is added the Vault reloads. This says which wallet was added, above its own tin,
 * and scrolls there: the tin sits below the exchanges and is named by the address's last characters,
 * so without it a saved wallet looked like one that failed.
 */
import { takeAddedWallet } from '@/lib/vault/addedWallet';
import { shortenAddress } from '@/lib/addressDisplay';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getVault } from '@/i18n/dashboard/vault';

export function showAddedWallet(): void {
	let store: Storage;
	try {
		store = window.sessionStorage;
	} catch {
		return;
	}
	const id = takeAddedWallet(store);
	if (!id) return;
	const t = getVault(getClientLang());

	const box = Array.from(document.querySelectorAll<HTMLElement>('.wallet-label-box')).find((el) => el.dataset.walletId === id);
	const tin = box?.closest<HTMLElement>('.vault-stack-tin');
	if (!box || !tin) {
		const message = document.querySelector<HTMLElement>('[data-add-message]');
		if (message) message.textContent = t.walletAddedNotShown;
		return;
	}

	const notice = document.createElement('p');
	notice.className = 'wallet-added';
	notice.setAttribute('role', 'status');
	const name = document.createElement('strong');
	name.className = 'wallet-added__name';
	name.textContent = box.querySelector('[data-wallet-label-text]')?.textContent?.trim() ?? '';
	const address = document.createElement('span');
	address.className = 'wallet-added__address';
	address.textContent = shortenAddress(box.dataset.address);
	const loading = document.createElement('span');
	loading.className = 'wallet-added__loading';
	loading.textContent = t.walletAddedLoading;
	tin.classList.add('vault-stack-tin--added');
	tin.prepend(notice);
	notice.append(`${t.walletAdded} `, name, ' ', address, loading);

	const goThere = () => {
		const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		tin.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
	};
	// The browser puts a reloaded page back where it was; wait until that is done.
	if (document.readyState === 'complete') goThere();
	else window.addEventListener('load', () => setTimeout(goThere, 0), { once: true });
}
