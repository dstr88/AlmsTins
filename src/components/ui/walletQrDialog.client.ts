/**
 * Opens the camera window (WalletQrDialog.astro) and answers with the public address in the wallet
 * QR code it reads, or null when the user closes it. A code that is not an address is explained in
 * the window and never handed on (src/lib/walletQr.ts). The camera is off as soon as it closes.
 */
import { openDialog, wireDialog } from '@/lib/nativeDialog';
import { decodeQrFromImageFile } from '@/lib/qrScan';
import { startQrCamera } from '@/lib/qrCamera';
import { readWalletQr } from '@/lib/walletQr';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getWalletQrDialog } from '@/i18n/components/walletQrDialog';

export function scanWalletQr(opener: HTMLElement): Promise<string | null> {
	const dialog = document.querySelector<HTMLDialogElement>('[data-wallet-qr]');
	if (!dialog || dialog.open) return Promise.resolve(null);
	const part = <T extends HTMLElement>(name: string) => dialog.querySelector<T>(`[data-wallet-qr-${name}]`)!;
	const video = part<HTMLVideoElement>('video');
	const message = part('message');
	const file = part<HTMLInputElement>('file');
	const t = getWalletQrDialog(getClientLang());

	return new Promise((resolve) => {
		let address: string | null = null;
		const listeners = new AbortController();
		const { signal } = listeners;

		const read = (text: string) => {
			if (!dialog.open) return;
			const code = readWalletQr(text);
			if (!code.ok) {
				message.textContent = t.code[code.problem];
				return;
			}
			address = code.address;
			dialog.close();
		};

		message.textContent = '';
		file.value = '';
		video.classList.remove('is-off');
		wireDialog(dialog);
		openDialog(dialog, opener);

		const stop = startQrCamera(video, {
			onCode: read,
			onProblem: (problem) => {
				video.classList.add('is-off');
				message.textContent = t.camera[problem];
			},
		});

		part('cancel').addEventListener('click', () => dialog.close(), { signal });
		part('upload').addEventListener('click', () => file.click(), { signal });
		file.addEventListener('change', async () => {
			const picture = file.files?.[0];
			file.value = ''; // so the same picture can be chosen again
			if (!picture) return;
			const text = await decodeQrFromImageFile(picture).catch(() => null);
			if (signal.aborted) return;
			if (text) read(text);
			else message.textContent = t.noCode;
		}, { signal });

		dialog.addEventListener('close', () => {
			stop();
			listeners.abort();
			resolve(address);
		}, { signal, once: true });
	});
}
