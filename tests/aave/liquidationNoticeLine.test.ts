import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The email line under a liquidation on the Vault, after Dec 3, 2026. GET /api/aave/liquidations
 * adds `notice` per event for the signed-in account, from the account's own copy of the notice
 * (account_messages); AaveHealthSummary turns it into one line under "Logged to your Almstins
 * records". Cases, from the plan: sent (with the address and the time in the reader's zone);
 * failed with a retry pending; failed after every attempt; the switch off; no row and the event
 * older than the record: no line; no row, newer, within the notice window: pending.
 *
 * Copy pins: three languages, no em dash, no tax characterization, "sent" never "delivered". The
 * styles use tokens only. No database and no network.
 */

const state = vi.hoisted(() => ({
	calls: [] as Array<{ sql: string; args: unknown[] }>,
	messages: [] as Array<Record<string, unknown>>,
	recorded: [] as string[],
	switchOn: 1 as number | null,
	session: { tenantId: 'tenant-a' } as { tenantId: string } | null,
	user: 'user-1' as string | null,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: { sql: string; args?: unknown[] }) => {
			state.calls.push({ sql: stmt.sql, args: stmt.args ?? [] });
			if (/SELECT row_hash FROM import_transactions/.test(stmt.sql)) return { rows: state.recorded.map((row_hash) => ({ row_hash })), rowsAffected: 0 };
			if (/FROM account_messages/.test(stmt.sql)) return { rows: state.messages, rowsAffected: 0 };
			if (/SELECT liquidation_alert FROM auth_users/.test(stmt.sql)) return { rows: state.switchOn === null ? [] : [{ liquidation_alert: state.switchOn }], rowsAffected: 0 };
			return { rows: [], rowsAffected: 1 };
		},
	},
}));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => state.session }));
vi.mock('@/lib/authSession', () => ({ getAuthSession: async () => (state.user ? { user: { id: state.user }, tenantId: 'tenant-a' } : null) }));
vi.mock('@/lib/email', () => ({ sendMail: vi.fn() }));

import { GET, noticeForEvent, type LiquidationNotice } from '../../src/pages/api/aave/liquidations';
import { liquidationRowHash, NOTICE_RECORD_SINCE, NOTIFY_WITHIN_DAYS } from '../../src/lib/aave/syncAaveLiquidations';
import { MESSAGE_MAX_ATTEMPTS } from '../../src/lib/accountMessages';
import { liquidationNoticeLine } from '../../src/components/dashboard/AaveHealthSummary';
import { getAaveHealthSummary, en, es, fr } from '../../src/i18n/components/aaveHealthSummary';
import { items as faqEn } from '../../src/i18n/faq/en';
import { items as faqEs } from '../../src/i18n/faq/es';
import { items as faqFr } from '../../src/i18n/faq/fr';

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const WALLET = '0x00000000000000000000000000000000000000e1';
const TX_A = '0x00000000000000000000000000000000000000000000000000000000000000a1';
const TX_B = '0x00000000000000000000000000000000000000000000000000000000000000b2';
const NOW = Date.parse('2026-12-06T06:30:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const HASH_A = liquidationRowHash({ txHash: TX_A, chain: 'polygon' });
const HASH_B = liquidationRowHash({ txHash: TX_B, chain: 'avalanche' });

const item = (txHash: string, timestamp: string) => ({
	__typename: 'UserLiquidationCallTransaction',
	txHash,
	timestamp,
	blockExplorerUrl: `https://explorer.test/tx/${txHash.slice(-2)}`,
	collateral: {
		amount: { amount: { raw: '9630000', value: '0.0963', decimals: 8 }, usd: '8100.00', usdPerToken: '84112.15' },
		reserve: { underlyingToken: { symbol: 'WBTC', address: '0x00000000000000000000000000000000000000c0' } },
	},
	debtRepaid: { amount: { amount: { raw: '6500000000', value: '6500', decimals: 6 }, usd: '6500.00' }, reserve: { underlyingToken: { symbol: 'USDC' } } },
});

function aaveAnswers(byChain: Record<number, ReturnType<typeof item>[]>) {
	vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: { body?: string }) => {
		const asked = JSON.parse(String(init?.body ?? '{}'))?.variables?.request?.chainId as number;
		return new Response(JSON.stringify({ data: { userTransactionHistory: { items: byChain[asked] ?? [], pageInfo: { next: null } } } }), { status: 200 });
	}));
}

const sentRow = (overrides: Record<string, unknown> = {}) => ({
	id: 'msg-1', user_id: 'user-1', refs_json: JSON.stringify([HASH_A, HASH_B]), status: 'sent',
	attempted_at: '2026-12-05T06:23:11.000Z', attempt: 1, sent_to: 'owner@example.test', ...overrides,
});

async function get() {
	const res = await GET({ request: new Request(`https://app.test/api/aave/liquidations?address=${WALLET}`) } as never);
	return { status: res.status, body: await res.json() };
}

beforeEach(() => {
	state.calls = [];
	state.messages = [];
	state.recorded = [];
	state.switchOn = 1;
	state.session = { tenantId: 'tenant-a' };
	state.user = 'user-1';
	vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('noticeForEvent', () => {
	const event = (timestamp: string, txHash = TX_A, chain = 'polygon') => ({ txHash, chain, timestamp });
	const msg = (overrides: Record<string, unknown> = {}) => ({
		id: 'msg-1', userId: 'user-1', refs: [HASH_A, HASH_B], status: 'sent' as const, attemptedAt: '2026-12-05T06:23:11.000Z', attempts: 1, sentTo: 'owner@example.test', ...overrides,
	});
	const opts = { userId: 'user-1', switchOn: true, now: NOW };

	it('a row names the event, by any ref it carries: status, time, attempts and the address', () => {
		const n = noticeForEvent(event('2026-12-05T05:12:00.000Z', TX_B, 'avalanche'), [msg()], opts);
		expect(n).toEqual({ status: 'sent', attemptedAt: '2026-12-05T06:23:11.000Z', attempts: 1, maxAttempts: MESSAGE_MAX_ATTEMPTS, sentTo: 'owner@example.test' });
	});

	it('prefers the signed-in member\'s own notice when several members got one', () => {
		const rows = [msg({ id: 'other', userId: 'user-2', sentTo: 'second@example.test' }), msg()];
		expect(noticeForEvent(event('2026-12-05T05:12:00.000Z'), rows, opts)).toMatchObject({ sentTo: 'owner@example.test' });
		expect(noticeForEvent(event('2026-12-05T05:12:00.000Z'), rows, { ...opts, userId: null })).toMatchObject({ sentTo: 'second@example.test' });
	});

	it('a failed row keeps its attempts so the line can say whether a retry is still coming', () => {
		expect(noticeForEvent(event('2026-12-05T05:12:00.000Z'), [msg({ status: 'failed', attempts: 2 })], opts)).toMatchObject({ status: 'failed', attempts: 2, maxAttempts: 3 });
		expect(noticeForEvent(event('2026-12-05T05:12:00.000Z'), [msg({ status: 'mail_unconfigured' })], opts)).toMatchObject({ status: 'mail_unconfigured' });
	});

	it(`no row and an event older than the record (${NOTICE_RECORD_SINCE}) means no line, whatever the switch`, () => {
		expect(noticeForEvent(event('2026-12-03T05:12:00.000Z'), [], opts)).toBeNull();
		expect(noticeForEvent(event('2026-12-03T05:12:00.000Z'), [], { ...opts, switchOn: false })).toBeNull();
	});

	it('no row and the switch off reads from the switch', () => {
		expect(noticeForEvent(event('2026-12-05T05:12:00.000Z'), [], { ...opts, switchOn: false })).toEqual({ status: 'switch_off' });
	});

	it(`no row, the switch on and the event within ${NOTIFY_WITHIN_DAYS} days is pending; past the window, no line`, () => {
		expect(noticeForEvent(event(new Date(NOW - DAY).toISOString()), [], opts)).toEqual({ status: 'pending' });
		expect(noticeForEvent(event(new Date(NOW - DAY).toISOString()), [], { ...opts, switchOn: null })).toEqual({ status: 'pending' });
		expect(noticeForEvent(event(new Date(NOW - (NOTIFY_WITHIN_DAYS + 1) * DAY).toISOString()), [], opts)).toBeNull();
	});
});

describe('GET /api/aave/liquidations', () => {
	it('adds notice per event for the signed-in account, from the account_messages rows that name it', async () => {
		aaveAnswers({ 137: [item(TX_A, '2026-12-05T05:12:00.000Z')], 43114: [item(TX_B, '2026-12-05T05:14:00.000Z')] });
		state.recorded = [HASH_A, HASH_B];
		state.messages = [sentRow()];
		const { status, body } = await get();
		expect(status).toBe(200);
		expect(body.liquidations).toHaveLength(2);
		for (const liq of body.liquidations) {
			expect(liq.recorded).toBe(true);
			expect(liq.notice).toEqual({ status: 'sent', attemptedAt: '2026-12-05T06:23:11.000Z', attempts: 1, maxAttempts: 3, sentTo: 'owner@example.test' });
		}
		const lookup = state.calls.find((c) => /FROM account_messages/.test(c.sql))!;
		expect(lookup.args.slice(0, 2)).toEqual(['tenant-a', 'aave_liquidation']);
		expect(lookup.args).toContain(HASH_A);
		expect(lookup.args).toContain(HASH_B);
		const sw = state.calls.find((c) => /SELECT liquidation_alert FROM auth_users/.test(c.sql))!;
		expect(sw.args).toEqual(['user-1']);
	});

	it('with no row: switch_off from the member\'s switch, else pending within the window, and no line for an older event', async () => {
		aaveAnswers({ 137: [item(TX_A, new Date(NOW - DAY).toISOString()), item(TX_B, '2026-12-02T05:12:00.000Z')] });
		state.switchOn = 0;
		let { body } = await get();
		expect(body.liquidations.map((l: { txHash: string; notice: LiquidationNotice | null }) => [l.txHash, l.notice])).toEqual([
			[TX_A, { status: 'switch_off' }],
			[TX_B, null],
		]);
		state.switchOn = 1;
		({ body } = await get());
		expect(body.liquidations[0].notice).toEqual({ status: 'pending' });
		expect(body.liquidations[1].notice).toBeNull();
	});

	it('signed out: no notice field, no lookup, and the events still answer', async () => {
		aaveAnswers({ 137: [item(TX_A, '2026-12-05T05:12:00.000Z')] });
		state.session = null;
		state.user = null;
		const { status, body } = await get();
		expect(status).toBe(200);
		expect(body.liquidations[0]).not.toHaveProperty('notice');
		expect(state.calls.some((c) => /FROM account_messages/.test(c.sql))).toBe(false);
	});

	it('the time is ISO: the browser shows the zone', async () => {
		aaveAnswers({ 137: [item(TX_A, '2026-12-05T05:12:00.000Z')] });
		state.messages = [sentRow()];
		const { body } = await get();
		expect(body.liquidations[0].notice.attemptedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
	});
});

describe('the line on the Vault (AaveHealthSummary)', () => {
	const t = getAaveHealthSummary('en');
	const sent: LiquidationNotice = { status: 'sent', attemptedAt: '2026-12-03T20:46:00.000Z', attempts: 1, maxAttempts: 3, sentTo: 'owner@example.test' };

	it('sent: the address and the time in the reader\'s zone, with its name, and the word is sent', () => {
		const chicago = liquidationNoticeLine(sent, t, 'en');
		expect(chicago).toMatchObject({ tone: 'sent' });
		// The zone is the runtime's own; whatever it is, the time ends in a zone name.
		expect(chicago!.text).toMatch(/^Email sent to owner@example\.test on Dec 3, 2026, \d{1,2}:\d{2} [AP]M [A-Z][A-Z0-9+\-:]*\.$/);
	});

	it('failed with attempts left: we try again; after every attempt: check the address', () => {
		expect(liquidationNoticeLine({ ...sent, status: 'failed', attempts: 1 }, t, 'en')).toEqual({ text: 'The email to owner@example.test could not be sent. We try again tomorrow.', tone: 'failed' });
		expect(liquidationNoticeLine({ ...sent, status: 'mail_unconfigured', attempts: 2 }, t, 'en')).toMatchObject({ tone: 'failed', text: expect.stringContaining('could not be sent') });
		expect(liquidationNoticeLine({ ...sent, status: 'failed', attempts: 3 }, t, 'en')).toEqual({ text: 'The email could not be sent after 3 tries. Check the address under Account.', tone: 'failed' });
	});

	it('the switch off, pending, and no line at all', () => {
		expect(liquidationNoticeLine({ status: 'switch_off' }, t, 'en')).toEqual({ text: 'No email was sent: the liquidation email switch was off.', tone: 'muted' });
		expect(liquidationNoticeLine({ status: 'pending' }, t, 'en')).toEqual({ text: 'Email pending: the next daily check sends it.', tone: 'muted' });
		expect(liquidationNoticeLine(null, t, 'en')).toBeNull();
		expect(liquidationNoticeLine(undefined, t, 'en')).toBeNull();
	});

	it('renders the line under the logged note, with a tone class, and the styles use tokens only', () => {
		const tsx = read('src/components/dashboard/AaveHealthSummary.tsx');
		expect(tsx).toContain('className={`aave-liq-notice aave-liq-notice-${notice.tone}`}');
		expect(tsx.indexOf('aave-liq-logged aave-liq-pending')).toBeLessThan(tsx.indexOf('aave-liq-notice aave-liq-notice-'));
		expect(tsx).toContain('formatDateTime(notice.attemptedAt, lang, { zoneName: true })');
		const css = read('src/pages/dashboard/vault.css');
		const block = css.slice(css.indexOf('.defi-summary-tin .aave-liq-notice {'), css.indexOf('/* Under the Aave switches'));
		expect(block).toMatch(/color: var\(--text-secondary\)/);
		expect(block).toMatch(/\.aave-liq-notice-failed \{[^}]*color: var\(--loss\)/);
		expect(block).toMatch(/\.aave-liq-notice-muted \{[^}]*color: var\(--text-muted\)/);
		expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
	});
});

describe('the copy', () => {
	const TAX_WORDS = /tax|disposal|dispos|capital (gain|loss)|treated as|impuesto|gravable|imponible|fiscal|impôt|imposable|cession|plus-value|moins-value/i;
	const DELIVERED = /deliver|entreg|livr|remis/i;
	const render = (l: typeof en) => [
		l.emailSent('owner@example.test', 'Dec 3, 2026, 3:46 PM EST'),
		l.emailFailedRetry('owner@example.test'),
		l.emailFailedFinal(3),
		l.emailSwitchOff,
		l.emailPending,
	];

	it.each([['en', en], ['es', es], ['fr', fr]] as const)('%s: five lines, no em dash, no tax wording, "sent" never "delivered"', (_lang, l) => {
		const lines = render(l);
		expect(lines).toHaveLength(5);
		for (const line of lines) {
			expect(line).not.toContain('—');
			expect(line).not.toMatch(TAX_WORDS);
			expect(line).not.toMatch(DELIVERED);
			expect(line.length).toBeGreaterThan(20);
		}
		expect(lines[0]).toContain('owner@example.test');
		expect(lines[0]).toContain('Dec 3, 2026, 3:46 PM EST');
		expect(lines[1]).toContain('owner@example.test');
		expect(lines[2]).toContain('3');
	});

	it.each([['en', faqEn, 'Under the liquidation on the Vault you can see when the email was sent and to which address, and if it could not be sent, we try again the next day.'],
		['es', faqEs, 'Bajo la liquidación en el Vault puedes ver cuándo se envió el correo y a qué dirección, y si no se pudo enviar, lo intentamos de nuevo al día siguiente.'],
		['fr', faqFr, 'Sous la liquidation dans le Vault, vous voyez quand l\'e-mail a été envoyé et à quelle adresse, et s\'il n\'a pas pu être envoyé, nous réessayons le jour suivant.'],
	] as const)('%s: the FAQ entry on liquidations says where the sent line is and that a failed send is tried again', (_lang, faq, sentence) => {
		const entry = faq.map((i) => i.a).join('\n').replace(/\s+/g, ' ');
		expect(entry).toContain(sentence);
		const liquidated = entry.slice(entry.indexOf(sentence) - 900, entry.indexOf(sentence) + sentence.length);
		expect(liquidated).not.toMatch(DELIVERED);
		expect(sentence).not.toContain('—');
	});

	it('the changelog says plainly what was silent, in one dated entry with no em dash', () => {
		const page = read('src/pages/changelog.astro');
		const start = page.indexOf('Almstins now keeps its own copy of each liquidation notice it emails you');
		expect(start).toBeGreaterThan(-1);
		const article = page.slice(page.lastIndexOf('<article', start), page.indexOf('</article>', start));
		expect(article).toContain('<time class="entry-date">December 3, 2026</time>');
		expect(article).toContain('Until now a notice that failed to send left no trace');
		expect(article).toContain('tried again by the next daily check, up to three times within seven days');
		expect(article).toContain('"Sent" means the mail server took the email; it cannot say the email reached your inbox.');
		expect(article).toContain('Notices emailed before this change have no copy');
		const text = article.replace(/<[^>]+>/g, ' ');
		expect(text).not.toContain('—');
		expect(text).not.toMatch(TAX_WORDS);
		expect(text).not.toMatch(/delivered/i);
	});
});
