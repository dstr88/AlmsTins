/**
 * The email about a changed setting. It goes out for every change, on or off, and has no switch of
 * its own: whoever gets into an account would turn the alerts off first. Changes saved together are
 * one email. It counts as sent only once a mail server took it; otherwise the job tries again hourly
 * for a week (src/pages/api/cron/watch-pages.ts calls retryChangeEmails).
 */
import { deliverAccountMessage, MESSAGE_KINDS } from '@/lib/accountMessages';
import { resolveAlertRecipient } from '@/lib/verifyAlertRecipient';
import { CHANGE_EMAILS } from './areas';
import { markBatch, unsentBatch, unsentBatches, type Batch } from './store';

const RETRY_AFTER_MS = 60 * 60_000;
const utc = (iso: string): string => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

async function send(b: Batch): Promise<boolean> {
	const email = CHANGE_EMAILS[b.area];
	const { email: to, lang, userId } = await resolveAlertRecipient(b.tenantId);
	if (!email || !to) return false;
	const first = b.lines[0];
	const { subject, text } = email.render({ lines: b.lines, by: first.email, when: utc(first.at), appBase: process.env.AUTH_URL ?? 'https://almstins.com' }, lang);
	const sent = await deliverAccountMessage({
		tenantId: b.tenantId, userId, kind: MESSAGE_KINDS.setting_change, ref: first.batchId, subject, text, lang, templateVersion: email.version, to,
	});
	return sent.status === 'sent';
}

async function sendAll(list: readonly Batch[], nowMs: number): Promise<{ sent: number; failed: number }> {
	const out = { sent: 0, failed: 0 };
	for (const b of list) {
		const ok = await send(b);
		await markBatch(b.tenantId, b.lines[0].batchId, ok, nowMs);
		if (ok) out.sent++; else out.failed++;
	}
	return out;
}

/** Right after a change: its one email. Never throws; what fails here the job tries again. */
export async function emailChange(tenantId: string, batchId: string | null, nowMs: number): Promise<void> {
	if (!batchId) return;
	try {
		await sendAll(await unsentBatch(tenantId, batchId), nowMs);
	} catch (err) {
		console.error('[setting-changes] email not sent', err instanceof Error ? err.name : 'error');
	}
}

/** The job: every change email no mail server has taken yet, in every area. */
export const retryChangeEmails = async (nowMs: number): Promise<{ sent: number; failed: number }> =>
	sendAll(await unsentBatches(nowMs, RETRY_AFTER_MS, 200), nowMs);
