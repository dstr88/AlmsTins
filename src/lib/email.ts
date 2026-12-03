/**
 * email.ts
 *
 * Thin wrapper around nodemailer using the same EMAIL_SERVER / EMAIL_FROM
 * env vars that Auth.js magic-link uses.  Fire-and-forget where possible.
 */

import nodemailer from 'nodemailer';

const EMAIL_SERVER = process.env.EMAIL_SERVER ?? '';
const EMAIL_FROM   = process.env.EMAIL_FROM   ?? 'Almstins <no-reply@almstins.com>';

let _transport: ReturnType<typeof nodemailer.createTransport> | null = null;

function getTransport() {
  if (!_transport) {
    _transport = nodemailer.createTransport(EMAIL_SERVER as any);
  }
  return _transport;
}

/**
 * What a send came back with. The mail server's answer (its message id, which recipients it took
 * and which it refused), or `skipped` when no mail server is configured. Until Dec 3, 2026 both
 * returned nothing, so a job that stored "sent" could not tell a hand-off from a skip; the first
 * liquidation notice left no trace of which it was. Callers that only fire and forget may still
 * ignore the result.
 */
export type SendMailResult =
	| { messageId: string | null; accepted: string[]; rejected: string[] }
	| { skipped: 'mail_unconfigured' };

const addresses = (list: unknown): string[] =>
	Array.isArray(list)
		? list.map((a) => (typeof a === 'string' ? a : typeof a === 'object' && a && 'address' in a ? String((a as { address: unknown }).address) : '')).filter(Boolean)
		: [];

export async function sendMail({
  to,
  subject,
  text,
  html,
  replyTo,
}: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  /** Where a reply goes. Mail sent on a user's behalf should reach the user, not no-reply. */
  replyTo?: string | null;
}): Promise<SendMailResult> {
  if (!EMAIL_SERVER) {
    console.warn('[email] EMAIL_SERVER not set — skipping send');
    return { skipped: 'mail_unconfigured' };
  }
  const transport = getTransport();
  const info = await transport.sendMail({
    from: EMAIL_FROM,
    to: Array.isArray(to) ? to.join(', ') : to,
    ...(replyTo ? { replyTo } : {}),
    subject,
    text,
    html: html ?? text.replace(/\n/g, '<br>'),
  });
  const answer = (info ?? {}) as { messageId?: unknown; accepted?: unknown; rejected?: unknown };
  return {
    messageId: typeof answer.messageId === 'string' && answer.messageId ? answer.messageId : null,
    accepted: addresses(answer.accepted),
    rejected: addresses(answer.rejected),
  };
}
