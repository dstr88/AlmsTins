import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifySignedRecord } from '../../src/lib/recordProof/signedRecord';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';
import { UNCHECKED_LIKE, isUncheckedManifest, withUnchecked } from '../../src/lib/receivables/uncheckedClaim';
import * as copy from '../../src/lib/receivables/copy/claimRecheck';
import * as notices from '../../src/lib/receivables/copy/notices';
import { CREATE_CLAIM_RECHECKS } from '../../src/lib/receivables/schema';
import { canonicalManifestBytes } from '../../src/lib/recordProof/signing';

/**
 * A claim recorded while the duplicate check could not run: the marker signed into it, the hourly
 * recheck, the lender's one email, and what the lender's desk is told. Over the registry's real
 * SQL (receivablesDbFake), with the mail transport recorded. Invented data throughout.
 */

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
	db: { execute: (s: any) => holder.db.execute(s), batch: (s: any) => holder.db.batch(s) },
}));
const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; subject: string; text: string }>, failNext: 0 }));
vi.mock('@/lib/email', () => ({
	sendMail: async (m: any) => {
		if (mail.failNext > 0) { mail.failNext--; throw new Error('transport down'); }
		mail.sent.push(m);
	},
}));

let fake: ReceivablesDbFake;
let failDml: ((sql: string) => boolean) | null = null;
let reg: typeof import('../../src/lib/receivablesRegistry');
let pass: typeof import('../../src/lib/receivables/server/claimRecheck');

const KEY = randomBytes(32).toString('hex');
const SECRET = randomBytes(32).toString('hex');
const OWNER = 'tenant-owner';
const RIVAL = 'tenant-rival';
const LENDER = 'tenant-lender';
const NOW = new Date('2026-12-22T12:00:00Z');
const OLD = '2026-01-01 00:00:00';
const INVOICE = {
	supplier: 'Acme Supplies Ltd', buyer: 'Bigco Plc', invoiceNo: 'INV-0042', face: 1000, currency: 'USD',
	details: { transportDoc: { answer: 'none' } },
};

const keyOn = () => vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', KEY);
const keyOff = () => vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', '');

async function lenderAccount(tenantId = LENDER, email = 'lender@sahel.test') {
	fake.seed('tenant_memberships', { tenant_id: tenantId, user_id: `user-${tenantId}`, role: 'owner', created_at: OLD });
	fake.seed('auth_users', { id: `user-${tenantId}`, email, alert_email: null, lang: 'en' });
}

beforeEach(async () => {
	vi.stubEnv('AUTH_URL', 'https://alms.test');
	vi.stubEnv('VERIFY_ENTITY_SECRET', SECRET);
	vi.stubEnv('ALMSTINS_SIGNING_KEY', '');
	keyOn();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.resetModules();
	failDml = null;
	mail.sent = [];
	mail.failNext = 0;
	fake = createReceivablesDbFake({ failDml: (sql: string) => !!failDml && failDml(sql) });
	holder.db = fake;
	reg = await import('../../src/lib/receivablesRegistry');
	pass = await import('../../src/lib/receivables/server/claimRecheck');
	await reg.ensureReceivablesTables();
	await fake.execute('CREATE TABLE IF NOT EXISTS tenant_memberships (tenant_id TEXT, user_id TEXT, role TEXT, created_at TEXT)');
	await fake.execute('CREATE TABLE IF NOT EXISTS auth_users (id TEXT NOT NULL PRIMARY KEY, email TEXT, alert_email TEXT, lang TEXT)');
	await lenderAccount();
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

async function record(tenant: string, over: Record<string, unknown> = {}): Promise<string> {
	const r = await reg.createReceivable(tenant, { ...INVOICE, ...over } as any);
	if (!r.ok) throw new Error(JSON.stringify(r));
	return r.id;
}
/** A claim by LENDER, past the missing-confirmation gate, with the check on or off. */
async function claim(rid: string, checkRuns: boolean, tenant = LENDER): Promise<string> {
	fake.seed('receivable_attestations', {
		id: `dil-${rid.slice(0, 8)}-${tenant}`, receivable_id: rid, tenant_id: tenant, role: 'other', label: 'x',
		statement: 'DILIGENCE — accepted', source: 'diligence', attested_at: '2026-12-01', manifest_json: '{}',
		signature_json: null, digest: 'd', anchor_json: null, created_at: OLD,
	});
	if (!checkRuns) keyOff();
	const r = await reg.addClaim(tenant, rid, { financier: 'Sahel Capital', amount: 500, date: '2026-12-20' }, { now: NOW });
	keyOn();
	if (!r.ok) throw new Error(JSON.stringify(r));
	return r.claimId;
}
const claimRow = (id: string) => fake.rows('receivable_claims').find((c) => c.id === id)!;
const recheckRows = () => fake.rows('receivable_claim_rechecks');
const viewOf = async (id: string, tenant = LENDER) => {
	const r = await reg.listOwnClaimStatusEvents(tenant, id);
	return r.ok ? r.recheck : r.error;
};

describe('the marker in the signed claim', () => {
	it('is signed in only when the check could not run; every other claim keeps its bytes', async () => {
		const rid = await record(OWNER);
		const off = JSON.parse(claimRow(await claim(rid, false)).manifest_json);
		expect(off).toEqual({
			v: 1, kind: 'financing_claim', receivableId: rid, financier: 'Sahel Capital', amount: 500, currency: 'USD',
			date: '2026-12-20', duplicateCheck: 'unavailable',
		});
		const other = await record(OWNER, { invoiceNo: 'INV-0777' });
		const on = await claim(other, true, RIVAL);
		expect(claimRow(on).manifest_json).toBe(
			`{"v":1,"kind":"financing_claim","receivableId":"${other}","financier":"Sahel Capital","amount":500,"currency":"USD","date":"2026-12-20"}`,
		);
	});

	it('the digest covers the marker, and the proof file carries it', async () => {
		const id = await claim(await record(OWNER), false);
		const row = claimRow(id);
		const m = JSON.parse(row.manifest_json);
		const hash = (x: object) => createHash('sha256').update(canonicalManifestBytes(x)).digest('hex');
		expect(row.digest).toBe(hash(m));
		const { duplicateCheck: _gone, ...without } = m;
		expect(hash(without)).not.toBe(row.digest);
		const { buildRecordProofFile } = await import('../../src/lib/receivables/server/proofFile');
		const file = buildRecordProofFile('claim', id, { manifestJson: row.manifest_json, signatureJson: null, digest: row.digest, anchorJson: null });
		expect(file?.manifest).toEqual(m);
	});

	it('the downloaded file passes /verify-record and the offline script; removing the marker fails both', async () => {
		vi.stubEnv('ALMSTINS_SIGNING_KEY', '4f3edf983ac636a65a842ce7c78d9aa706d3b113b37e1e0e6a9a1b2c3d4e5f60');
		const id = await claim(await record(OWNER), false);
		const row = claimRow(id);
		const { buildRecordProofFile } = await import('../../src/lib/receivables/server/proofFile');
		const file: any = buildRecordProofFile('claim', id, {
			manifestJson: row.manifest_json, signatureJson: row.signature_json, digest: row.digest, anchorJson: null,
		});
		const { getPublishedKeys, getPublicKeyHex } = await import('../../src/lib/recordProof/signing');
		expect(verifySignedRecord(file, getPublishedKeys())).toMatchObject({ verdict: 'verified', code: 'ok' });
		const dir = mkdtempSync(join(tmpdir(), 'almstins-claim-recheck-'));
		const run = (name: string, f: unknown) => {
			writeFileSync(join(dir, name), JSON.stringify(f));
			return execFileSync('node', ['scripts/verify-record.mjs', join(dir, name), '--pubkey', getPublicKeyHex()!], { encoding: 'utf8', stdio: 'pipe' });
		};
		expect(run('good.json', file)).toContain('VERIFIED');
		const changed = structuredClone(file);
		delete changed.manifest.duplicateCheck;
		expect(verifySignedRecord(changed, getPublishedKeys())).toMatchObject({ verdict: 'tampered' });
		expect(() => run('bad.json', changed)).toThrow();
	});

	it('typed text cannot forge it, and an unreadable manifest is not marked', () => {
		const plain = { financier: 'x","duplicateCheck":"unavailable' };
		expect(withUnchecked(plain, false)).toBe(plain);
		expect(isUncheckedManifest(JSON.stringify(plain))).toBe(false);
		expect(JSON.stringify(plain)).not.toContain(UNCHECKED_LIKE.slice(1, -1));
		expect(JSON.stringify(withUnchecked({ a: 1 }, true))).toContain(UNCHECKED_LIKE.slice(1, -1));
		expect(isUncheckedManifest('not json')).toBe(false);
		expect(isUncheckedManifest(null)).toBe(false);
	});
});

describe('the hourly recheck', () => {
	it('answers no match, sends nothing, and runs once', async () => {
		const id = await claim(await record(OWNER), false);
		expect(await viewOf(id)).toEqual({ state: 'pending', checkedAt: null });
		expect(await pass.runClaimRechecks(NOW)).toEqual({
			rechecked: 1, recheckMatches: 0, recheckWaiting: 0, recheckEmails: 0, recheckUnsent: 0, recheckFailed: false,
		});
		expect(await viewOf(id)).toEqual({ state: 'no_match', checkedAt: '2026-12-22 12:00:00' });
		expect(mail.sent).toEqual([]);
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 0, recheckWaiting: 0 });
	});

	it('emails the lender once about a match, and moves both records in their books', async () => {
		const first = await record(OWNER);
		const second = await record(RIVAL, { invoiceNo: 'INV 42' });
		await claim(first, true, 'tenant-other-lender');
		const id = await claim(second, false);
		for (const r of fake.rows('receivables')) r.updated_at = OLD;
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 1, recheckMatches: 1, recheckEmails: 1 });
		expect(fake.rows('receivables').every((r) => r.updated_at !== OLD)).toBe(true);
		expect(recheckRows()).toEqual([expect.objectContaining({
			claim_id: id, state: 'possible_duplicate', emailed_at: '2026-12-22 12:00:00', template_version: 'claim-recheck/1',
		})]);
		await pass.runClaimRechecks(NOW);
		expect(mail.sent).toHaveLength(1);
		expect(mail.sent[0].to).toBe('lender@sahel.test');
		expect(await viewOf(id)).toEqual({ state: 'possible_duplicate', checkedAt: '2026-12-22 12:00:00' });
	});

	it('the email is the same whether or not the other record is financed, and names nothing about it', async () => {
		const run = async (financed: boolean, invoiceNo: string) => {
			mail.sent = [];
			const first = await record(OWNER, { invoiceNo });
			const second = await record(RIVAL, { invoiceNo: invoiceNo.toLowerCase().replace('-', ' ') });
			if (financed) await claim(first, true, 'tenant-other-lender');
			await claim(second, false);
			await pass.runClaimRechecks(NOW);
			expect(mail.sent).toHaveLength(1);
			const { text, subject } = mail.sent[0];
			expect(text).not.toContain(first);
			expect(text).not.toContain(invoiceNo); // the other record's own spelling
			for (const s of [OWNER, RIVAL, LENDER, 'other-lender', 'Bigco', 'Acme', 'Sahel']) expect(text + subject).not.toContain(s);
			expect(text).not.toMatch(/financed/i);
			return text.replaceAll(second, 'ID').replaceAll(invoiceNo.toLowerCase().replace('-', ' '), 'NO');
		};
		const unfinanced = await run(false, 'INV-0042');
		// Released, so the free plan's one slot is open again for the second pair.
		for (const c of fake.rows('receivable_claims')) c.status = 'discharged';
		expect(await run(true, 'INV-0099')).toBe(unfinanced);
		expect(unfinanced).toContain('https://alms.test/verify/desk?id=ID');
	});

	it('stays waiting, never clear, while the check cannot run', async () => {
		const id = await claim(await record(OWNER), false);
		keyOff();
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 0, recheckWaiting: 1, recheckFailed: false });
		expect(recheckRows()).toEqual([]);
		expect(await viewOf(id)).toEqual({ state: 'pending', checkedAt: null });
	});

	it('stays waiting when the match query fails, and answers on a later run', async () => {
		const id = await claim(await record(OWNER), false);
		failDml = (sql) => /r\.fingerprint_kid = \?/.test(sql);
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 0, recheckWaiting: 1 });
		expect(await viewOf(id)).toMatchObject({ state: 'pending' });
		failDml = null;
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 1, recheckWaiting: 0 });
	});

	it('a no-match whose transport document could not be read is not an answer', async () => {
		const id = await claim(await record(OWNER, { details: { transportDoc: { answer: 'number', type: 'bill_of_lading', number: 'MAEU0123456' } } }), false);
		vi.stubEnv('VERIFY_ENTITY_SECRET', randomBytes(32).toString('hex'));
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 0, recheckWaiting: 1 });
		expect(await viewOf(id)).toMatchObject({ state: 'pending' });
		vi.stubEnv('VERIFY_ENTITY_SECRET', SECRET);
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 1 });
	});

	it('leaves alone a claim recorded with the check, a released one and a settled receivable', async () => {
		const checked = await claim(await record(OWNER), true);
		const released = await claim(await record(OWNER, { invoiceNo: 'A-1' }), false, 'tenant-b');
		claimRow(released).status = 'discharged';
		const settledRid = await record(OWNER, { invoiceNo: 'A-2' });
		const settled = await claim(settledRid, false, 'tenant-c');
		fake.rows('receivables').find((r) => r.id === settledRid)!.settled_at = '2026-12-21 00:00:00';
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 0, recheckWaiting: 0 });
		expect(await viewOf(checked)).toBeUndefined();
		expect(await viewOf(released, 'tenant-b')).toEqual({ state: 'not_run', checkedAt: null });
		expect(await viewOf(settled, 'tenant-c')).toEqual({ state: 'not_run', checkedAt: null });
	});

	it('checks a claim on a record its owner withdrew', async () => {
		const rid = await record(OWNER);
		await claim(rid, false);
		fake.rows('receivables').find((r) => r.id === rid)!.deleted_at = '2026-12-21 00:00:00';
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 1 });
	});
});

describe('the email', () => {
	const matched = async (over: Record<string, unknown> = {}) => {
		await record(OWNER, over);
		return claim(await record(RIVAL, { invoiceNo: 'INV 42', ...over }), false);
	};

	it('a failed send is tried again next run', async () => {
		await matched();
		mail.failNext = 1;
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ recheckEmails: 0, recheckUnsent: 1 });
		expect(recheckRows()[0].emailed_at ?? null).toBeNull();
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 0, recheckEmails: 1, recheckUnsent: 0 });
	});

	it('a practice record gets its answer and no email', async () => {
		const id = await matched({ isTest: true });
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ recheckMatches: 1, recheckEmails: 0, recheckUnsent: 0 });
		expect(await viewOf(id)).toMatchObject({ state: 'possible_duplicate' });
	});

	it('one email covers every match of one lender', async () => {
		await matched({ isTest: true });
		await matched({ isTest: true, buyer: 'Second Buyer' });
		for (const r of fake.rows('receivables')) r.is_test = true;
		await reg.recheckUncheckedClaims(NOW);
		for (const r of fake.rows('receivables')) r.is_test = false;
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ recheckEmails: 1 });
		expect(mail.sent[0].text.match(/Your claim against/g)).toHaveLength(2);
	});
});

describe('GET /api/cron/upgrade-anchors', () => {
	it('runs the recheck after the backfill and answers with counts only', async () => {
		const id = await claim(await record(OWNER), false);
		vi.stubEnv('CRON_SECRET', 'test-cron-secret');
		const { GET } = await import('../../src/pages/api/cron/upgrade-anchors');
		const res: Response = await (GET as any)({
			request: new Request('https://almstins.com/api/cron/upgrade-anchors', { headers: { 'x-cron-secret': 'test-cron-secret' } }),
		});
		const body = await res.json();
		expect(body).toMatchObject({ ok: true, fingerprints: 'complete', rechecked: 1, recheckMatches: 0, recheckWaiting: 0, recheckFailed: false });
		expect(JSON.stringify(body)).not.toContain(id);
	});
});

describe('fails safe without its table', () => {
	it('the pass never throws, and the desk never reads no match', async () => {
		const id = await claim(await record(OWNER), false);
		failDml = (sql) => sql.includes('receivable_claim_rechecks');
		expect(await pass.runClaimRechecks(NOW)).toMatchObject({ rechecked: 0, recheckEmails: 0, recheckFailed: true });
		expect(await viewOf(id)).toEqual({ state: 'not_run', checkedAt: null });
	});
});

describe('who can read it', () => {
	it('only the claim\'s own lender: another account gets not_found, and the public status never says it', async () => {
		const rid = await record(OWNER);
		const id = await claim(rid, false);
		expect(await viewOf(id, OWNER)).toBe('not_found');
		await pass.runClaimRechecks(NOW);
		const status = await reg.getReceivableStatus(rid, NOW);
		expect(JSON.stringify(status!.claims)).not.toMatch(/recheck|duplicateCheck|unavailable/i);
	});
});

describe('pins', () => {
	it('the reference migration matches the runtime table', () => {
		const norm = (s: string) => s.replace(/^\s*--.*$/gm, '').replace(/;/g, '').replace(/\s+/g, ' ').trim();
		const file = readFileSync(new URL('../../migrations-pg/0099_receivable_claim_rechecks.sql', import.meta.url), 'utf8');
		expect(norm(file)).toBe(norm(CREATE_CLAIM_RECHECKS));
	});

	it('the template version moves with the email wording', () => {
		const words = [
			copy.RECHECK_SUBJECT, copy.RECHECK_EMAIL_MATCH, copy.RECHECK_EMAIL_OPEN,
			notices.NOTICE_LENDER_DEAL, notices.NOTICE_FACTS_DATED, notices.NOTICE_FACTS_UNDATED, notices.NOTICE_FOOTER,
		];
		expect({ [copy.RECHECK_TEMPLATE_VERSION]: createHash('sha256').update(JSON.stringify(words)).digest('hex').slice(0, 16) })
			.toEqual({ 'claim-recheck/1': '4b9f6b586f30c30c' });
	});
});
