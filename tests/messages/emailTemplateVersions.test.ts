import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';

// The kinds live beside the record, which opens the database on import; nothing here reads it.
vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [], rowsAffected: 0 }) } }));

import * as liquidation from '../../src/i18n/emails/liquidationAlert';
import * as health from '../../src/i18n/emails/healthAlert';
import * as price from '../../src/i18n/emails/priceAlert';
import * as promo from '../../src/i18n/emails/promoExpiry';
import * as verify from '../../src/i18n/emails/verifyAlert';
import * as verifyPlanNotice from '../../src/i18n/emails/verifyPlanNotice';
import * as agent from '../../src/i18n/emails/agentReport';
import * as agentics from '../../src/i18n/emails/agenticsWelcome';
import * as subscription from '../../src/i18n/emails/subscriptionWelcome';
import { renderDrip } from '../../src/i18n/emails/dripTemplate';
import * as onboarding from '../../src/i18n/emails/onboarding';
import * as business from '../../src/i18n/emails/business';
import * as lookalike from '@/i18n/emails/lookalikeAlert';
import * as verifyWatch from '@/i18n/emails/verifyWatch';
import * as verifyWebsite from '@/i18n/emails/verifyWebsite';
import * as walletRisk from '@/i18n/emails/walletRisk';
import * as verifyWelcome from '../../src/i18n/emails/verifyWelcome';
import type { LookalikeAbout } from '../../src/lib/lookalikeAlerts/rules';
import { WATCH_PROBLEMS, WATCH_SWITCHES } from '../../src/lib/pageWatching/rules';
import { MESSAGE_KINDS } from '../../src/lib/accountMessages';

/**
 * Every email Almstins sends an account's user on its own is recorded in account_messages with the
 * version of the template it used (src/lib/accountMessages.ts). The version is only worth storing
 * if it moves whenever the wording does, so this pins a hash of each template's rendering, in every
 * language it has, from fixed invented inputs. When one fails, the wording changed: bump that
 * *_TEMPLATE_VERSION constant and update its pin here, in the same change. The sibling for the
 * receivables emails is tests/receivables/emailTemplateVersions.test.ts.
 *
 * The hash covers subject and text, what the record stores; an HTML-only change does not move it.
 * Every address, id and number here is invented.
 */

const APP = 'https://almstins.example';
const LANGS = ['en', 'es', 'fr'] as const;

const hashOf = (parts: ReadonlyArray<{ subject: string; text: string }>) =>
	createHash('sha256').update(JSON.stringify(parts.map((p) => [p.subject, p.text]))).digest('hex').slice(0, 16);

const seen = (over: Partial<LookalikeAbout> = {}): LookalikeAbout => ({ contact: 'Landlord', placeId: 'p1', place: 'Main wallet', arrivedAt: '2026-12-18T14:05:00.000Z', moneySent: false, ...over });
const LOOKALIKE_CASES: LookalikeAbout[][] = [
	[seen()], [seen({ contact: null })], [seen({ moneySent: true })],
	[seen(), seen({ contact: null, placeId: 'p2', place: 'Savings' }), seen({ moneySent: true }), ...Array.from({ length: 9 }, () => seen({ contact: 'Supplier' }))],
];

const CHANGES = ['move', 'release', 'wallet', 'email'] as const;
/** Every email about a website, to each address it goes to. */
const WEBSITE_EMAILS: [verifyWebsite.WebsiteEmailKind, 'main' | 'second' | 'asker', string][] = [
	['invite', 'second', ''],
	...(['main', 'second'] as const).flatMap((to): [verifyWebsite.WebsiteEmailKind, 'main' | 'second', string][] => [
		['confirm', to, 'move'], ['confirm', to, 'release'],
		...CHANGES.flatMap((c) => (['started', 'week', 'done', 'canceled'] as const).map((k): [verifyWebsite.WebsiteEmailKind, 'main' | 'second', string] => [k, to, c])),
		['tried', to, ''], ['code_missing', to, ''],
	]),
	['canceled', 'asker', 'move'], ['second_stopped', 'main', ''], ['moved_here', 'main', ''],
];

const renders: Record<string, () => Array<{ subject: string; text: string }>> = {
	[liquidation.LIQUIDATION_ALERT_TEMPLATE_VERSION]: () =>
		LANGS.map((lang) =>
			liquidation.getLiquidationAlert(lang).render({
				address: '0x' + 'ab'.repeat(20),
				events: [
					{ timestamp: '2026-11-05T12:00:00.000Z', chain: 'polygon', collateralAmount: 0.25, collateralSymbol: 'WETH', collateralUsd: 812.5, debtSymbol: 'USDC', debtUsd: 400, penaltyUsd: 40.62, blockExplorerUrl: 'https://polygonscan.example/tx/0x11' },
				],
				appBase: APP,
			}),
		),
	[health.HEALTH_ALERT_TEMPLATE_VERSION]: () =>
		LANGS.map((lang) =>
			health.getHealthAlert(lang).render({ label: 'Main', address: '0x' + 'ab'.repeat(20), chainLabel: 'Polygon', hfFormatted: '1.43', direction: 'below', threshold: 1.5, appBase: APP }),
		),
	[price.PRICE_ALERT_TEMPLATE_VERSION]: () =>
		LANGS.map((lang) => price.getPriceAlertEmail(lang).render({ symbol: 'ETH', fmtPrice: '$2,100.00', fmtThreshold: '$2,000.00', direction: 'above', appBase: APP })),
	[promo.PROMO_EXPIRY_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => [
			promo.getPromoExpiry(lang).render({ days: 30, expiryDisplay: 'June 30, 2026', urgency: '⏳', billingUrl: `${APP}/dashboard/billing`, dashboardUrl: `${APP}/dashboard` }),
			promo.getPromoExpiry(lang).render({ days: 7, expiryDisplay: 'June 30, 2026', urgency: '🚨', billingUrl: `${APP}/dashboard/billing`, dashboardUrl: `${APP}/dashboard` }),
		]),
	[verify.VERIFY_ALERT_TEMPLATE_VERSION]: () => {
		const kinds: verify.VerifyAlertKind[] = ['revoked', 'unreachable', 'proof_changed', 'list_conflict', 'listed_by_platform'];
		return LANGS.flatMap((lang) => kinds.map((kind) => verify.getVerifyAlert(lang).render({ kind, domain: 'shop.example', items: ['bc1qexample', '0x' + 'cd'.repeat(20)], appBase: APP })));
	},
	[agent.AGENT_DIGEST_TEMPLATE_VERSION]: () => [
		agent.getAgentReportEmail('en').digest({ kind: 'day', from: '2026-10-17', to: '2026-10-17', agents: 2, issues: 1, notConfirmed: 1, new: 3, clearChecks: 12, limited: 0, appBase: APP }),
		agent.getAgentReportEmail('en').digest({ kind: 'week', from: '2026-10-11', to: '2026-10-17', agents: 2, issues: 0, notConfirmed: 0, new: 0, clearChecks: 40, limited: 1, appBase: APP }),
		agent.getAgentReportEmail('en').digest({ kind: 'day', from: '2026-10-17', to: '2026-10-17', agents: 1, issues: 0, notConfirmed: 0, new: 0, clearChecks: 0, limited: 0, appBase: APP }),
	],
	[agent.AGENT_ALERT_TEMPLATE_VERSION]: () => {
		const kinds: agent.AlertEmailKind[] = ['mismatch', 'flagged', 'screening', 'frozen', 'lookalike', 'not_on_list', 'pending', 'unanchored', 'unknown', 'disputed', 'established', 'unmatched'];
		return [
			...kinds.map((kind) => agent.getAgentReportEmail('en').alert({ appBase: APP, kind, tinId: 'tin-1' })),
			agent.getAgentReportEmail('en').alert({ appBase: APP, kind: 'unmatched', tinId: 'tin-1', payments: 3, sinceLast: true, lookalike: true }),
		];
	},
	[agentics.AGENTICS_WELCOME_TEMPLATE_VERSION]: () => [agentics.renderAgenticsWelcomeFor(APP, false), agentics.renderAgenticsWelcomeFor(APP, true)],
	[agentics.AGENTICS_OPENING_TEMPLATE_VERSION]: () => [agentics.renderAgenticsOpening(APP)],
	[subscription.SUBSCRIPTION_WELCOME_TEMPLATE_VERSION]: () =>
		LANGS.map((lang) => subscription.getSubscriptionWelcome(lang).render({ planLabel: 'Pro ($20/mo)', dashboardUrl: `${APP}/dashboard`, appUrl: APP })),
	[onboarding.ONBOARDING_DRIP_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => onboarding.onboardingLocales[lang].emails.map((_, i) => renderDrip(onboarding.onboardingLocales[lang], i + 1, APP, `${APP}/api/email/unsubscribe?token=t`))),
	[business.BUSINESS_DRIP_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => business.businessLocales[lang].emails.map((_, i) => renderDrip(business.businessLocales[lang], i + 1, APP, `${APP}/api/email/unsubscribe?token=t`))),
	[walletRisk.WALLET_RISK_EMAIL_TEMPLATE_VERSION]: () =>
		LANGS.map((lang) => walletRisk.getWalletRiskEmail(lang).render({
			view: { walletId: 'w1', address: '0xabc', label: 'Main', risks: [], browser: null, checkedAt: null, unfinished: [], fundsUsd: 1234.5, hasFunds: true },
			risks: [
				{ key: 'd', level: 'red', code: 'delegation', chain: 'polygon', contract: '0xdef', name: null },
				{ key: 'a', level: 'red', code: 'approval', chain: 'ethereum', contract: '0xdef', name: null, tokens: ['USDC'] },
			],
			appBase: APP,
		})),
	[lookalike.LOOKALIKE_ALERT_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => LOOKALIKE_CASES.map((about) => lookalike.renderBookLookalikes(about, APP, lang))),
	[lookalike.AGENT_LOOKALIKE_ALERT_TEMPLATE_VERSION]: () => LOOKALIKE_CASES.map((about) => lookalike.renderAgentLookalikes(about, APP)),
	[lookalike.LOOKALIKE_CHANGE_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => (['book', 'agents'] as const).flatMap((scope) => ['on', 'off'].map((to) =>
			lookalike.renderLookalikeChange(scope, { lines: [{ to }], by: to === 'on' ? null : 'owner@shop.example', when: '2026-12-18 14:05 UTC', appBase: APP }, lang)))),
	[verifyWatch.VERIFY_WATCH_ALERT_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => [
			...WATCH_PROBLEMS.map((problem) => verifyWatch.renderWatchAlert({ notice: { kind: 'problem', problem }, name: 'Front counter', url: 'https://shop.example/pay', appBase: APP }, lang)),
			verifyWatch.renderWatchAlert({ notice: { kind: 'right_again' }, name: 'Front counter', url: 'https://shop.example/pay', appBase: APP }, lang),
		]),
	[verifyWatch.VERIFY_WATCH_CHANGE_TEMPLATE_VERSION]: () =>
		LANGS.map((lang) => verifyWatch.renderWatchChange({
			lines: [
				...WATCH_SWITCHES.flatMap((s) => [{ change: `switch_${s}` as const, subject: null, from: 'on', to: 'off' }, { change: `switch_${s}` as const, subject: null, from: 'off', to: 'on' }]),
				{ change: 'watch_on', subject: 'Front counter', from: null, to: 'https://shop.example/pay' },
				{ change: 'page', subject: 'Front counter', from: 'https://shop.example/pay', to: 'https://shop.example/new' },
				{ change: 'every', subject: 'Front counter', from: '15', to: '1380' },
				{ change: 'watch_off', subject: 'Front counter', from: 'https://shop.example/new', to: null },
			],
			by: 'owner@shop.example', when: '2026-12-18 14:05 UTC', appBase: APP,
		}, lang)),
	[verifyWebsite.VERIFY_WEBSITE_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => [
			...WEBSITE_EMAILS.map(([kind, recipient, about]) => verifyWebsite.renderWebsiteEmail({
				kind, recipient, about, website: 'shop.example', appBase: APP, endsAt: '2027-01-02T12:00:00Z',
				link: kind === 'invite' || kind === 'confirm' ? `${APP}/verify/website?t=x` : null,
				stop: recipient === 'second' ? `${APP}/verify/website?s=x` : null,
			}, lang)),
		]),
	[verifyPlanNotice.VERIFY_PLAN_NOTICE_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => [0, 7, 13].flatMap((day) => [
			verifyPlanNotice.getVerifyPlanNotice(lang).render({ day, planName: 'Free', limits: { address: 2, qr: 1, total: null }, held: 7, pauseOn: '2026-12-15', appBase: APP }),
			verifyPlanNotice.getVerifyPlanNotice(lang).render({ day, planName: 'Business', limits: { address: null, qr: null, total: 10 }, held: 12, pauseOn: '2026-12-15', appBase: APP }),
		])),
	[verifyWelcome.VERIFY_WELCOME_DRIP_TEMPLATE_VERSION]: () =>
		LANGS.flatMap((lang) => verifyWelcome.verifyWelcomeLocales[lang].emails.map((_, i) => renderDrip(verifyWelcome.verifyWelcomeLocales[lang], i + 1, APP, `${APP}/api/email/unsubscribe?token=t`))),
};

describe('account message template versions move with their wording', () => {
	it('every version is "<name>/<n>" and names a distinct template', () => {
		const versions = Object.keys(renders);
		for (const v of versions) expect(v).toMatch(/^[a-z][a-z-]*\/\d+$/);
		expect(new Set(versions.map((v) => v.split('/')[0])).size).toBe(versions.length);
	});

	it('every kind a row can carry has a template version here, except the ones whose template lives in the receivables pins', () => {
		// The receivables kinds are not recorded in account_messages (their own notice log), so every kind maps to a version here.
		expect(Object.keys(MESSAGE_KINDS).sort()).toEqual([
			'aave_health', 'aave_liquidation', 'agent_alert', 'agent_digest', 'agentics_opening', 'agentics_welcome',
			'campaign_drip', 'lookalike_alert', 'price_alert', 'promo_expiry', 'setting_change', 'subscription_welcome', 'verify_alert', 'verify_plan_notice',
			'verify_watch_alert', 'verify_website',
			'wallet_risk',
		]);
	});

	it('pins each version to its rendering in every language', () => {
		const pins = Object.fromEntries(Object.entries(renders).map(([version, render]) => [version, hashOf(render())]));
		expect(pins).toEqual({
			'liquidation-alert/1': '839f08589a36578a',
			'health-alert/1': '7172e0d6e34031c4',
			'price-alert/1': '5e3bb9aa4e012e9f',
			'promo-expiry/1': '08a290ce7486e9b9',
			'verify-alert/4': 'edcdaf507f2b3b56',
			'agent-lookalike-alert/1': '7abe81dd78e15a6e',
			'lookalike-alert/1': '3012acdec66ff9ef',
			'lookalike-change/1': 'bfde5a364df9380e',
			'verify-watch-alert/1': 'e60a389d3a8bd9be',
			'verify-watch-change/1': '55830abc50c23ea4',
			'verify-website/1': '1ff54646ef4c313d',
			'verify-plan-notice/2': '7baf217618c4138b',
			'agent-digest/1': 'ea3ca0e74ba4941f',
			'agent-alert/2': '0fd494318e28c810',
			'agentics-welcome/4': '6959cfa0972f8532',
			'agentics-opening/3': 'b9de3437f4b3fca8',
			'subscription-welcome/1': 'acab76c760930814',
			'drip-onboarding/1': '2b441a942080bdc6',
			'drip-business/1': '758f4bf0b2bbfd35',
			'drip-verify-welcome/2': 'be5f250dca102ef4',
			'wallet-risk/1': 'e8cbf6ebe20bffaf',
		});
	});
});
