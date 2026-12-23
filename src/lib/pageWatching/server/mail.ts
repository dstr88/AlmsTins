/**
 * The email about a watched page. It answers whether the mail server took it, and the caller counts
 * the problem as told only then. It goes to the account's alert address, like every Verify alert
 * (src/lib/verifyAlertRecipient.ts).
 */
import { deliverAccountMessage, MESSAGE_KINDS } from '@/lib/accountMessages';
import { resolveAlertRecipient } from '@/lib/verifyAlertRecipient';
import { renderWatchAlert, VERIFY_WATCH_ALERT_TEMPLATE_VERSION } from '@/i18n/emails/verifyWatch';
import type { WatchNotice } from '../rules';
import type { Watched } from './store';

export async function sendWatchAlert(w: Watched, notice: WatchNotice): Promise<boolean> {
	const { email, lang, userId } = await resolveAlertRecipient(w.tenantId);
	if (!email) return false;
	const { subject, text } = renderWatchAlert({ notice, name: w.label ?? w.value, url: w.url, appBase: process.env.AUTH_URL ?? 'https://almstins.com' }, lang);
	const sent = await deliverAccountMessage({
		tenantId: w.tenantId, userId, kind: MESSAGE_KINDS.verify_watch_alert, ref: `${w.id}:${notice.kind === 'problem' ? notice.problem : notice.kind}`,
		subject, text, lang, templateVersion: VERIFY_WATCH_ALERT_TEMPLATE_VERSION, to: email,
	});
	return sent.status === 'sent';
}
