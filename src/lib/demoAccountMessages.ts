/**
 * demoAccountMessages.ts: the Messages sample the demo tenant reads. The demo has no signed-in
 * member and no rows in account_messages, so GET /api/messages serves these instead, rendered
 * from the real email templates with invented figures and an invented wallet. Every value here is
 * made up (the address is the RFC 2606 example domain). Nothing is written; the demo cannot mark
 * a message read (src/lib/messagesInbox.ts).
 *
 * Rows are shaped like account_messages rows (snake_case) so the inbox module maps them the way
 * it maps database rows.
 */
import type { Lang } from '@/lib/i18n/locale';
import { getLiquidationAlert } from '@/i18n/emails/liquidationAlert';
import { getHealthAlert } from '@/i18n/emails/healthAlert';
import { getPriceAlertEmail } from '@/i18n/emails/priceAlert';

export const DEMO_MESSAGE_SENT_TO = 'demo@example.com';
const DEMO_WALLET = '0x5c0f3a9b2e1d4c7f8a6b5e4d3c2b1a0f9e8d7c6b';
const APP_BASE = 'https://almstins.com';

export type DemoAccountMessageRow = {
	id: string;
	tenant_id: string;
	user_id: string;
	kind: string;
	ref: string | null;
	subject: string;
	body_text: string;
	lang: string;
	template_version: string;
	sent_to: string;
	status: 'sent' | 'failed' | 'mail_unconfigured';
	created_at: string;
	attempted_at: string;
	attempt: number;
	message_id: string | null;
	error: string | null;
	read_at: string | null;
}

const base = (lang: Lang) => ({
	tenant_id: 'demo',
	user_id: 'demo',
	ref: null,
	lang,
	sent_to: DEMO_MESSAGE_SENT_TO,
	attempt: 1,
	error: null,
});

/** Newest first. Three kinds, one of them a send the mail server refused, one still unread. */
export function demoAccountMessages(lang: Lang = 'en'): DemoAccountMessageRow[] {
	const liquidation = getLiquidationAlert(lang).render({
		address: DEMO_WALLET,
		appBase: APP_BASE,
		events: [
			{
				timestamp: '2026-11-18T09:12:00.000Z',
				chain: 'ethereum',
				collateralAmount: 0.4125,
				collateralSymbol: 'WETH',
				collateralUsd: 1278.75,
				debtSymbol: 'USDC',
				debtUsd: 1215.0,
				penaltyUsd: 63.75,
			},
		],
	});
	const health = getHealthAlert(lang).render({
		label: 'DeFi Wallet',
		address: DEMO_WALLET,
		chainLabel: 'Ethereum',
		hfFormatted: '1.27',
		direction: 'below',
		threshold: 1.3,
		appBase: APP_BASE,
	});
	const price = getPriceAlertEmail(lang).render({
		symbol: 'ETH',
		fmtPrice: '$3,142.18',
		fmtThreshold: '$3,100.00',
		direction: 'above',
		appBase: APP_BASE,
	});
	return [
		{
			...base(lang),
			id: 'demo-msg-0003',
			kind: 'aave_liquidation',
			subject: liquidation.subject,
			body_text: liquidation.text,
			template_version: 'liquidation-alert/1',
			status: 'sent',
			created_at: '2026-11-18T13:05:21.000Z',
			attempted_at: '2026-11-18T13:05:21.000Z',
			message_id: '<demo-0003@example.com>',
			read_at: null,
		},
		{
			...base(lang),
			id: 'demo-msg-0002',
			kind: 'aave_health',
			subject: health.subject,
			body_text: health.text,
			template_version: 'health-alert/1',
			status: 'failed',
			created_at: '2026-11-16T07:30:04.000Z',
			attempted_at: '2026-11-16T07:30:04.000Z',
			message_id: null,
			error: 'recipient_refused',
			read_at: '2026-11-16T15:41:00.000Z',
		},
		{
			...base(lang),
			id: 'demo-msg-0001',
			kind: 'price_alert',
			subject: price.subject,
			body_text: price.text,
			template_version: 'price-alert/1',
			status: 'sent',
			created_at: '2026-11-09T18:20:47.000Z',
			attempted_at: '2026-11-09T18:20:47.000Z',
			message_id: '<demo-0001@example.com>',
			read_at: '2026-11-09T19:02:13.000Z',
		},
	];
}
