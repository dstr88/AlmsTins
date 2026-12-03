import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * The mail module (src/lib/email.ts) answers with the mail server's result: its message id and
 * which recipients it took or refused. Until Dec 3, 2026 it returned nothing, and its
 * "EMAIL_SERVER not set" branch returned the same nothing, so a job that stored "sent" could
 * not tell a hand-off from a skip. That branch now answers `skipped: 'mail_unconfigured'`.
 * The 24 existing callers ignore the result and keep working. nodemailer is replaced: nothing
 * is sent, and every address is invented.
 */

const transport = vi.hoisted(() => ({
	created: [] as unknown[],
	sendMail: vi.fn(async (_m: Record<string, unknown>): Promise<unknown> => ({
		messageId: '<abc@mail.example.test>',
		accepted: ['one@example.test'],
		rejected: [],
		response: '250 OK',
	})),
}));
vi.mock('nodemailer', () => ({
	default: {
		createTransport: (opts: unknown) => {
			transport.created.push(opts);
			return { sendMail: transport.sendMail };
		},
	},
}));

async function load() {
	vi.resetModules();
	return import('../../src/lib/email');
}

beforeEach(() => {
	transport.created = [];
	transport.sendMail.mockClear();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

describe('sendMail', () => {
	it('returns the message id and the accepted and rejected recipients', async () => {
		vi.stubEnv('EMAIL_SERVER', 'smtp://mail.example.test:587');
		vi.stubEnv('EMAIL_FROM', 'Almstins <no-reply@example.test>');
		const { sendMail } = await load();
		const result = await sendMail({ to: 'one@example.test', subject: 'A subject', text: 'Line one\nLine two' });
		expect(result).toEqual({ messageId: '<abc@mail.example.test>', accepted: ['one@example.test'], rejected: [] });
		expect(transport.created).toEqual(['smtp://mail.example.test:587']);
		expect(transport.sendMail).toHaveBeenCalledWith({
			from: 'Almstins <no-reply@example.test>',
			to: 'one@example.test',
			subject: 'A subject',
			text: 'Line one\nLine two',
			html: 'Line one<br>Line two',
		});
	});

	it('reads recipients the transport gives as address objects, and a missing id as null', async () => {
		vi.stubEnv('EMAIL_SERVER', 'smtp://mail.example.test:587');
		transport.sendMail.mockResolvedValueOnce({ accepted: [{ address: 'one@example.test', name: '' }], rejected: ['two@example.test'] });
		const { sendMail } = await load();
		const result = await sendMail({ to: ['one@example.test', 'two@example.test'], subject: 's', text: 't' });
		expect(result).toEqual({ messageId: null, accepted: ['one@example.test'], rejected: ['two@example.test'] });
		expect(transport.sendMail.mock.calls[0][0].to).toBe('one@example.test, two@example.test');
	});

	it('with no EMAIL_SERVER answers skipped: mail_unconfigured and never builds a transport', async () => {
		vi.stubEnv('EMAIL_SERVER', '');
		const { sendMail } = await load();
		const result = await sendMail({ to: 'one@example.test', subject: 's', text: 't' });
		expect(result).toEqual({ skipped: 'mail_unconfigured' });
		expect(transport.created).toEqual([]);
		expect(transport.sendMail).not.toHaveBeenCalled();
	});

	it('a refused send still throws, so a caller that catches keeps working', async () => {
		vi.stubEnv('EMAIL_SERVER', 'smtp://mail.example.test:587');
		transport.sendMail.mockRejectedValueOnce(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }));
		const { sendMail } = await load();
		await expect(sendMail({ to: 'one@example.test', subject: 's', text: 't' })).rejects.toMatchObject({ code: 'ECONNREFUSED' });
	});
});
