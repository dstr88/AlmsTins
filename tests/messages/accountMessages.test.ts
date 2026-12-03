import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * account_messages (src/lib/accountMessages.ts): Almstins' own copy of each email it sends an
 * account, with the hand-off result. On Dec 3, 2026 the first daily liquidation check reported
 * success and nobody could tell whether the email had left: a zero-row recipient query and the
 * mail module's "EMAIL_SERVER not set" skip were silent, and a refused send was logged on Render
 * and nowhere else.
 *
 * Pins: the lazy table and its migration mirror are identical; a send writes one row with the
 * text as sent, whatever the outcome; the error on a row is a short class, never the server's
 * line; the retry rule (failed or unconfigured, fewer than three attempts, first attempted within
 * seven days) resends the stored text to the stored address on the same row; the Vault's lookup
 * finds a notice by any event it names; the table goes with the account and is tenant-scoped.
 * No database and no network: '@/lib/db' records statements and '@/lib/email' is a spy.
 */

const state = vi.hoisted(() => ({
	calls: [] as Array<{ sql: string; args: unknown[] }>,
	retryRows: [] as Array<Record<string, unknown>>,
	lookupRows: [] as Array<Record<string, unknown>>,
	memberRows: [] as Array<Record<string, unknown>>,
	failDb: false,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: { sql: string; args?: unknown[] }) => {
			state.calls.push({ sql: stmt.sql, args: stmt.args ?? [] });
			if (state.failDb) throw new Error('db down');
			if (/SELECT id, sent_to, subject, body_text, attempt/.test(stmt.sql)) return { rows: state.retryRows, rowsAffected: 0 };
			if (/SELECT id, user_id, refs_json/.test(stmt.sql)) return { rows: state.lookupRows, rowsAffected: 0 };
			if (/FROM tenant_memberships WHERE/.test(stmt.sql)) return { rows: state.memberRows, rowsAffected: 0 };
			return { rows: [], rowsAffected: 1 };
		},
	},
}));

const mail = vi.hoisted(() => ({
	sendMail: vi.fn(async (_m: { to: string; subject: string; text: string }): Promise<unknown> => ({
		messageId: '<m1@mail.example.test>',
		accepted: [_m.to],
		rejected: [],
	})),
}));
vi.mock('@/lib/email', () => mail);

import {
	ACCOUNT_MESSAGES_DDL,
	classifyMailError,
	deliverAccountMessage,
	MESSAGE_KINDS,
	MESSAGE_MAX_ATTEMPTS,
	MESSAGE_RETRY_WINDOW_DAYS,
	messagesForRefs,
	outcomeFromCampaignResult,
	outcomeFromError,
	outcomeFromSendResult,
	recordAccountMessage,
	retryFailedMessages,
} from '../../src/lib/accountMessages';
import type { DeliverMessageInput } from '../../src/lib/accountMessages';
import { TENANT_TABLES } from '../../src/lib/accountDeleteTables';

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const squash = (sql: string) => sql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').replace(/ ,/g, ',').trim();
const NOW = Date.parse('2026-12-05T06:23:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

const inserts = () => state.calls.filter((c) => /INSERT INTO account_messages/.test(c.sql));
const updates = () => state.calls.filter((c) => /UPDATE account_messages/.test(c.sql));

const MESSAGE = {
	tenantId: 'tenant-a',
	userId: 'user-1',
	kind: 'aave_liquidation' as const,
	ref: 'aave-liq:0xa1:polygon',
	refs: ['aave-liq:0xa1:polygon', 'aave-liq:0xa2:avalanche'],
	subject: '2 Aave liquidations recorded',
	text: 'Aave liquidated part of your collateral.\n\nWallet: 0xe1',
	lang: 'en',
	templateVersion: 'liquidation-alert/1',
	to: 'owner@example.test',
	now: () => NOW,
} satisfies DeliverMessageInput;

beforeEach(() => {
	state.calls = [];
	state.retryRows = [];
	state.lookupRows = [];
	state.failDb = false;
	mail.sendMail.mockClear();
	mail.sendMail.mockImplementation(async (m) => ({ messageId: '<m1@mail.example.test>', accepted: [m.to], rejected: [] }));
});

describe('the table', () => {
	it('migrations-pg/0082 holds exactly the statements the code runs', () => {
		const file = squash(read('migrations-pg/0082_account_messages.sql')).split(';').map((x) => x.trim()).filter(Boolean);
		expect(file).toEqual(ACCOUNT_MESSAGES_DDL.map(squash));
	});

	it('is shaped for the inbox: the text as sent, the address, the hand-off result, a read mark, and every event it names', () => {
		const ddl = ACCOUNT_MESSAGES_DDL[0];
		for (const col of ['subject', 'body_text', 'sent_to', 'status', 'message_id', 'error', 'attempt', 'attempted_at', 'read_at', 'ref', 'refs_json', 'lang', 'template_version', 'user_id']) {
			expect(ddl).toMatch(new RegExp(`\\n\\s+${col}\\s`));
		}
		expect(ACCOUNT_MESSAGES_DDL[1]).toContain('(tenant_id, user_id, read_at)');
		expect(ACCOUNT_MESSAGES_DDL[2]).toContain('(tenant_id, kind, ref)');
	});

	it('goes with the account on deletion and is tenant-scoped under row-level security', () => {
		expect(TENANT_TABLES).toContain('account_messages');
		const rls = read('src/scripts/genRlsPolicies.mjs');
		const tenantList = rls.match(/const TENANT = \[([\s\S]*?)\];/)?.[1] ?? '';
		expect(tenantList).toContain("'account_messages'");
		const policy = read('src/scripts/sql/20261203_account_messages.sql');
		expect(policy).toContain('ALTER TABLE account_messages ENABLE ROW LEVEL SECURITY;');
		expect(policy).toMatch(/CREATE POLICY tenant_isolation ON account_messages\s+USING \(tenant_id = current_setting\('app.tenant_id', true\)\)/);
		expect(policy).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON account_messages TO almstins_web;');
	});
});

describe('deliverAccountMessage', () => {
	it('sends and writes one row with the text as sent, the address, and the mail server\'s id', async () => {
		const out = await deliverAccountMessage(MESSAGE);
		expect(out.status).toBe('sent');
		expect(out.messageId).toBe('<m1@mail.example.test>');
		expect(mail.sendMail).toHaveBeenCalledWith({ to: MESSAGE.to, subject: MESSAGE.subject, text: MESSAGE.text });
		const [row] = inserts();
		expect(row).toBeDefined();
		expect(row.sql).toMatch(/\(id, tenant_id, user_id, kind, ref, refs_json, subject, body_text, lang, template_version,\s+sent_to, status, created_at, attempted_at, attempt, message_id, error\)/);
		const [id, tenantId, userId, kind, ref, refsJson, subject, text, lang, version, sentTo, status, createdAt, attemptedAt, messageId, error] = row.args as unknown[];
		expect(id).toBe(out.id);
		expect([tenantId, userId, kind, ref]).toEqual(['tenant-a', 'user-1', 'aave_liquidation', 'aave-liq:0xa1:polygon']);
		expect(JSON.parse(String(refsJson))).toEqual(MESSAGE.refs);
		expect([subject, text, lang, version, sentTo]).toEqual([MESSAGE.subject, MESSAGE.text, 'en', 'liquidation-alert/1', 'owner@example.test']);
		expect(status).toBe('sent');
		expect(createdAt).toBe(new Date(NOW).toISOString());
		expect(attemptedAt).toBe(createdAt);
		expect(messageId).toBe('<m1@mail.example.test>');
		expect(error).toBeNull();
		expect(row.sql).toMatch(/VALUES \((\?, ){13}\?, 1, \?, \?\)/);
	});

	it('a refused send still writes the row, as failed, with a short error class and never the server\'s line', async () => {
		const serverLine = '550 5.1.1 <owner@example.test>: Recipient address rejected: User unknown';
		mail.sendMail.mockRejectedValueOnce(Object.assign(new Error(serverLine), { code: 'EENVELOPE', responseCode: 550, response: serverLine }));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const out = await deliverAccountMessage(MESSAGE);
		expect(out.status).toBe('failed');
		expect(out.error).toBe('recipient_refused');
		const [row] = inserts();
		const args = row.args as unknown[];
		expect(args[11]).toBe('failed');
		expect(args[14]).toBeNull();
		expect(args[15]).toBe('recipient_refused');
		expect(JSON.stringify(args)).not.toContain('User unknown');
		expect(JSON.stringify(args)).not.toContain('550');
		// The text as sent is still there, so the account can read it later.
		expect(args[7]).toBe(MESSAGE.text);
	});

	it('no mail server writes the row as mail_unconfigured instead of looking like a send', async () => {
		mail.sendMail.mockResolvedValueOnce({ skipped: 'mail_unconfigured' });
		const out = await deliverAccountMessage(MESSAGE);
		expect(out).toMatchObject({ status: 'mail_unconfigured', messageId: null, error: null });
		expect((inserts()[0].args as unknown[])[11]).toBe('mail_unconfigured');
	});

	it('a server that refused every recipient is a failed send, not a sent one', async () => {
		mail.sendMail.mockResolvedValueOnce({ messageId: '<m2@mail.example.test>', accepted: [], rejected: ['owner@example.test'] });
		const out = await deliverAccountMessage(MESSAGE);
		expect(out.status).toBe('failed');
		expect(out.error).toBe('recipient_refused');
	});

	it('a database failure after the send is logged, never thrown: the email has already gone', async () => {
		state.failDb = true;
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(deliverAccountMessage(MESSAGE)).resolves.toMatchObject({ status: 'sent' });
		expect(error).toHaveBeenCalled();
	});
});

describe('classifyMailError', () => {
	it.each([
		[{ code: 'ECONNREFUSED' }, 'connection_refused'],
		[{ code: 'ENOTFOUND' }, 'connection_refused'],
		[{ code: 'EAUTH', responseCode: 535 }, 'authentication'],
		[{ code: 'EENVELOPE', responseCode: 550 }, 'recipient_refused'],
		[{ command: 'RCPT TO', responseCode: 553 }, 'recipient_refused'],
		[{ code: 'ETIMEDOUT' }, 'timeout'],
		[{ code: 'ESOCKET', message: 'Connection timed out' }, 'timeout'],
		[new Error('something else entirely'), 'send_failed'],
		[null, 'send_failed'],
	])('%j → %s', (err, expected) => {
		expect(classifyMailError(err)).toBe(expected);
	});

	it('the classes are short words that carry nothing from the error', () => {
		const err = Object.assign(new Error('450 4.7.1 owner@example.test greylisted'), { code: 'EENVELOPE' });
		expect(classifyMailError(err)).not.toMatch(/example|450|greylist/);
	});
});

describe('the retry rule', () => {
	it(`asks for failed or unconfigured messages of the kind, under ${MESSAGE_MAX_ATTEMPTS} attempts, first attempted within ${MESSAGE_RETRY_WINDOW_DAYS} days`, async () => {
		await retryFailedMessages({ kind: 'aave_liquidation', now: () => NOW });
		const select = state.calls.find((c) => /SELECT id, sent_to, subject, body_text, attempt/.test(c.sql))!;
		const sql = select.sql.replace(/\s+/g, ' ');
		expect(sql).toContain("status IN ('failed', 'mail_unconfigured')");
		expect(sql).toContain('attempt < ?');
		expect(sql).toContain('created_at >= ?');
		expect(select.args).toEqual(['aave_liquidation', MESSAGE_MAX_ATTEMPTS, new Date(NOW - MESSAGE_RETRY_WINDOW_DAYS * DAY).toISOString()]);
		expect(MESSAGE_MAX_ATTEMPTS).toBe(3);
		expect(MESSAGE_RETRY_WINDOW_DAYS).toBe(7);
	});

	it('resends the stored text to the stored address and updates the same row: a new attempt, not a new row', async () => {
		state.retryRows = [
			{ id: 'msg-1', sent_to: 'owner@example.test', subject: 'Aave liquidation recorded', body_text: 'The text as sent.', attempt: 1 },
			{ id: 'msg-2', sent_to: 'second@example.test', subject: 'Aave liquidation recorded', body_text: 'Another text.', attempt: 2 },
		];
		mail.sendMail
			.mockResolvedValueOnce({ messageId: '<r1@mail.example.test>', accepted: ['owner@example.test'], rejected: [] })
			.mockRejectedValueOnce(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }));
		vi.spyOn(console, 'error').mockImplementation(() => {});

		const counts = await retryFailedMessages({ kind: 'aave_liquidation', now: () => NOW });
		expect(counts).toEqual({ retried: 2, sent: 1, failed: 1 });
		expect(mail.sendMail.mock.calls.map((c) => c[0])).toEqual([
			{ to: 'owner@example.test', subject: 'Aave liquidation recorded', text: 'The text as sent.' },
			{ to: 'second@example.test', subject: 'Aave liquidation recorded', text: 'Another text.' },
		]);
		expect(inserts()).toHaveLength(0);
		const [first, second] = updates();
		expect(first.sql.replace(/\s+/g, ' ')).toContain('SET status = ?, attempted_at = ?, attempt = attempt + 1, message_id = ?, error = ? WHERE id = ?');
		expect(first.args).toEqual(['sent', new Date(NOW).toISOString(), '<r1@mail.example.test>', null, 'msg-1']);
		expect(second.args).toEqual(['failed', new Date(NOW).toISOString(), null, 'connection_refused', 'msg-2']);
	});

	it('with nothing to retry, sends nothing and reports zero', async () => {
		const counts = await retryFailedMessages({ kind: 'aave_liquidation', now: () => NOW });
		expect(counts).toEqual({ retried: 0, sent: 0, failed: 0 });
		expect(mail.sendMail).not.toHaveBeenCalled();
	});

	it('a database failure is logged and reported as zero, never thrown', async () => {
		state.failDb = true;
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(retryFailedMessages({ kind: 'aave_liquidation', now: () => NOW })).resolves.toEqual({ retried: 0, sent: 0, failed: 0 });
	});
});

describe('messagesForRefs (the Vault\'s lookup)', () => {
	it('asks by tenant and kind, matching the first ref or any ref in refs_json, and reads each row back', async () => {
		state.lookupRows = [
			{ id: 'msg-1', user_id: 'user-1', refs_json: '["aave-liq:0xa1:polygon","aave-liq:0xa2:avalanche"]', status: 'sent', attempted_at: '2026-12-05T06:23:00.000Z', attempt: 1, sent_to: 'owner@example.test' },
			{ id: 'msg-bad', user_id: 'user-1', refs_json: 'not json', status: 'weird', attempted_at: '', attempt: null, sent_to: '' },
		];
		const rows = await messagesForRefs('tenant-a', 'aave_liquidation', ['aave-liq:0xa2:avalanche', 'aave-liq:0xa2:avalanche']);
		const select = state.calls.find((c) => /SELECT id, user_id, refs_json/.test(c.sql))!;
		expect(select.sql.replace(/\s+/g, ' ')).toContain('WHERE tenant_id = ? AND kind = ? AND (ref IN (?) OR refs_json LIKE ?)');
		expect(select.args).toEqual(['tenant-a', 'aave_liquidation', 'aave-liq:0xa2:avalanche', '%"aave-liq:0xa2:avalanche"%']);
		expect(rows).toEqual([
			{ id: 'msg-1', userId: 'user-1', refs: ['aave-liq:0xa1:polygon', 'aave-liq:0xa2:avalanche'], status: 'sent', attemptedAt: '2026-12-05T06:23:00.000Z', attempts: 1, sentTo: 'owner@example.test' },
		]);
	});

	it('with no refs asks nothing; on a database failure answers [] so the event still shows', async () => {
		expect(await messagesForRefs('tenant-a', 'aave_liquidation', [])).toEqual([]);
		expect(state.calls).toHaveLength(0);
		state.failDb = true;
		vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await messagesForRefs('tenant-a', 'aave_liquidation', ['x'])).toEqual([]);
	});
});

describe('recordAccountMessage (a send another mailer made)', () => {
	const ROW = { kind: MESSAGE_KINDS.agent_digest, ref: 'daily:2026-10-17', subject: 'Agent report', text: 'Nothing needs your attention.', lang: 'en', templateVersion: 'agent-digest/1', to: 'operator@example.test', now: () => NOW };
	const SENT = { status: 'sent' as const, messageId: '<d1@mail.example.test>', error: null };
	const memberLookups = () => state.calls.filter((c) => /FROM tenant_memberships WHERE/.test(c.sql));

	beforeEach(() => {
		state.memberRows = [];
	});

	it('writes the row from the outcome it is handed, sending nothing itself', async () => {
		const id = await recordAccountMessage({ ...ROW, tenantId: 'tenant-a', userId: 'user-1' }, SENT);
		expect(id).toBeTruthy();
		expect(mail.sendMail).not.toHaveBeenCalled();
		expect(memberLookups()).toHaveLength(0);
		const args = inserts()[0].args as unknown[];
		expect(args.slice(1, 5)).toEqual(['tenant-a', 'user-1', 'agent_digest', 'daily:2026-10-17']);
		expect([args[11], args[14], args[15]]).toEqual(['sent', '<d1@mail.example.test>', null]);
	});

	it('given only the account, files the row under its owner member', async () => {
		state.memberRows = [{ tenant_id: 'tenant-a', user_id: 'user-2', role: 'member' }, { tenant_id: 'tenant-a', user_id: 'user-1', role: 'owner' }];
		await recordAccountMessage({ ...ROW, tenantId: 'tenant-a' }, SENT);
		expect(memberLookups()[0].sql).toContain('WHERE tenant_id = ?');
		expect(memberLookups()[0].args).toEqual(['tenant-a']);
		expect((inserts()[0].args as unknown[]).slice(1, 3)).toEqual(['tenant-a', 'user-1']);
	});

	it('given only the user, files the row under the tenant they own', async () => {
		state.memberRows = [{ tenant_id: 'tenant-b', user_id: 'user-1', role: 'member' }, { tenant_id: 'tenant-a', user_id: 'user-1', role: 'owner' }];
		await recordAccountMessage({ ...ROW, userId: 'user-1' }, SENT);
		expect(memberLookups()[0].sql).toContain('WHERE user_id = ?');
		expect((inserts()[0].args as unknown[]).slice(1, 3)).toEqual(['tenant-a', 'user-1']);
	});

	it('with no account to file under, or no membership found, writes nothing, logs, and answers null', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await recordAccountMessage({ ...ROW }, SENT)).toBeNull();
		expect(await recordAccountMessage({ ...ROW, tenantId: 'tenant-x' }, SENT)).toBeNull();
		expect(inserts()).toHaveLength(0);
		expect(error).toHaveBeenCalledTimes(2);
		expect(JSON.stringify(error.mock.calls)).not.toContain('operator@example.test');
	});
});

describe('the outcome of a send, from each mailer\'s answer', () => {
	it('the shared mailer\'s result: sent with its id, a skip as mail_unconfigured, every recipient refused as failed', () => {
		expect(outcomeFromSendResult({ messageId: '<x@mail.example.test>', accepted: ['a@example.test'], rejected: [] })).toEqual({ status: 'sent', messageId: '<x@mail.example.test>', error: null });
		expect(outcomeFromSendResult({ skipped: 'mail_unconfigured' })).toEqual({ status: 'mail_unconfigured', messageId: null, error: null });
		expect(outcomeFromSendResult({ messageId: null, accepted: [], rejected: ['a@example.test'] })).toEqual({ status: 'failed', messageId: null, error: 'recipient_refused' });
		// A sender that answers nothing (an older stand-in) counts as sent with no id.
		expect(outcomeFromSendResult(undefined)).toEqual({ status: 'sent', messageId: null, error: null });
	});

	it('a thrown error: the Agent Vault\'s no-transport error is mail_unconfigured, its timeout is a timeout, the rest by class', () => {
		expect(outcomeFromError(Object.assign(new Error('no mail transport is configured'), { code: 'E_NO_MAIL_TRANSPORT' }))).toEqual({ status: 'mail_unconfigured', messageId: null, error: null });
		expect(outcomeFromError(Object.assign(new Error('the mail send timed out'), { code: 'E_MAIL_TIMEOUT' }))).toEqual({ status: 'failed', messageId: null, error: 'timeout' });
		expect(outcomeFromError(Object.assign(new Error('smtp refused a@example.test'), { code: 'ECONNRESET' }))).toEqual({ status: 'failed', messageId: null, error: 'connection_refused' });
	});

	it('the campaign sender\'s answer: ok with the provider\'s id, no key as mail_unconfigured, an HTTP refusal as provider_refused', () => {
		expect(outcomeFromCampaignResult({ ok: true, id: 'resend-1' })).toEqual({ status: 'sent', messageId: 'resend-1', error: null });
		expect(outcomeFromCampaignResult({ ok: false, error: 'no_api_key' })).toEqual({ status: 'mail_unconfigured', messageId: null, error: null });
		expect(outcomeFromCampaignResult({ ok: false, error: 'http_500' })).toEqual({ status: 'failed', messageId: null, error: 'provider_refused' });
		expect(outcomeFromCampaignResult({ ok: false, error: 'exception' })).toEqual({ status: 'failed', messageId: null, error: 'send_failed' });
	});
});
