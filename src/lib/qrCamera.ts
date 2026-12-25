/**
 * A live camera QR reader for any page, with no framework: it shows the camera in a <video> and
 * hands over the text of each code it sees. Every frame is read on the device (src/lib/qrScan.ts)
 * and dropped; no picture is kept or sent.
 *
 * WalletChecker, VerifyScan and VerifyDashboard still have their own copy of this loop. Use this
 * one for a new camera.
 */
import { decodeQrFromImageData } from '@/lib/qrScan';

export type CameraProblem = 'unavailable' | 'denied' | 'not-found' | 'failed';

export interface QrCameraHandlers {
	/** The text of a code. The camera keeps going until stop(); the same code is not reported twice in a row. */
	onCode: (text: string) => void;
	onProblem: (problem: CameraProblem) => void;
}

/** Why getUserMedia refused, from the error it throws. */
export function cameraProblem(error: unknown): CameraProblem {
	const name = (error as { name?: string } | null)?.name;
	if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
	if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'not-found';
	return 'failed';
}

/** Opens the camera (the rear one on a phone) into the video. Returns stop(), which turns it off and is safe to call twice. */
export function startQrCamera(video: HTMLVideoElement, { onCode, onProblem }: QrCameraHandlers): () => void {
	let stopped = false;
	let stream: MediaStream | null = null;
	let frame = 0;
	let last = '';
	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d', { willReadFrequently: true });

	const stop = () => {
		stopped = true;
		cancelAnimationFrame(frame);
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
		video.srcObject = null;
	};

	const tick = () => {
		if (stopped) return;
		if (ctx && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
			canvas.width = video.videoWidth;
			canvas.height = video.videoHeight;
			ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
			const text = decodeQrFromImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
			if (text && text !== last) {
				last = text;
				onCode(text);
			}
		}
		if (!stopped) frame = requestAnimationFrame(tick);
	};

	void (async () => {
		if (!navigator.mediaDevices?.getUserMedia) return onProblem('unavailable');
		try {
			const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
			// Closed while the browser was still asking: turn the camera off again at once.
			if (stopped) return opened.getTracks().forEach((track) => track.stop());
			stream = opened;
			video.srcObject = opened;
			await video.play().catch(() => {});
			if (!stopped) frame = requestAnimationFrame(tick);
		} catch (error) {
			if (stopped) return;
			stop();
			onProblem(cameraProblem(error));
		}
	})();

	return stop;
}
