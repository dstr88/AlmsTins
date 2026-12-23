/** Sends one account's look-alike email, and answers whether a mail server took it. */
import { deliverAccountMessage, MESSAGE_KINDS } from '@/lib/accountMessages';
import { resolveAlertRecipient } from '@/lib/verifyAlertRecipient';
import {
	AGENT_LOOKALIKE_ALERT_TEMPLATE_VERSION, LOOKALIKE_ALERT_TEMPLATE_VERSION, renderAgentLookalikes, renderBookLookalikes,
} from '@/i18n/emails/lookalikeAlert';
import type { DueEmail } from './store';

export async function sendLookalikeEmail(e: DueEmail): Promise<boolean> {
	const { email, lang, userId } = await resolveAlertRecipient(e.tenantId);
	if (!email) return false;
	const appBase = process.env.AUTH_URL ?? 'https://almstins.com';
	const agents = e.scope === 'agents';
	const { subject, text } = agents ? renderAgentLookalikes(e.about, appBase) : renderBookLookalikes(e.about, appBase, lang);
	const sent = await deliverAccountMessage({
		tenantId: e.tenantId, userId, kind: MESSAGE_KINDS.lookalike_alert, ref: e.scope, subject, text, lang: agents ? 'en' : lang,
		templateVersion: agents ? AGENT_LOOKALIKE_ALERT_TEMPLATE_VERSION : LOOKALIKE_ALERT_TEMPLATE_VERSION, to: email,
	});
	return sent.status === 'sent';
}
