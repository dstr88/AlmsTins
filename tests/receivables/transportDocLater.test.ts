import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import * as ed from '@noble/ed25519';
import { sha512 } from '@noble/hashes/sha2.js';
import { hexToBytes } from '@noble/hashes/utils.js';
import { canonicalManifestBytes } from '../../src/lib/recordProof/signing';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';

/**
 * The transport document number added later (POST transport-doc-add, approved 2026-12-15), end to
 * end over the registry's real SQL: who may add it, once, on which answers; the signed, dated,
 * append-only event and its Bitcoin stamp; the original answer kept; and every reader that must use
 * the added number (the duplicate check both ways, Verify now, the yes-or-no check, the owner's own
 * view, the key-rotation refresh and the backfill). The number is never in a stored value, an
 * answer or a log line except the owner's encrypted copy. Invented data; keys generated here.
 */

ed.hashes.sha512 = sha512;

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
	db: { execute: (s: any) => holder.db.execute(s), batch: (s: any) => holder.db.batch(s) },
}));
const mem = vi.hoisted(() => ({
	session: null as { tenantId: string; isDemo: boolean } | null,
	verified: true,
	stampFails: false,
	stamps: [] as string[],
}));
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => mem.session }));
vi.mock('@/lib/receivables/server/viewerTier', () => ({ isVerifiedViewer: async () => mem.verified }));
vi.mock('@/lib/receivables/server/fingerprintBackfill', () => ({
	kickFingerprintBackfill: () => {}, backfillWithin: async () => ({ fingerprints: 'off' }),
}));
vi.mock('@/lib/rwaProof/anchorOpenTimestamps', () => ({
	OpenTimestampsAnchor: class {
		readonly type = 'opentimestamps';
		async stamp(digestHex: string) {
			if (mem.stampFails) throw new Error('calendar unreachable');
			mem.stamps.push(digestHex);
			return { type: 'opentimestamps', digestHex, otsProofBase64: 'ZmFrZS1wcm9vZg==', anchoredAt: null };
		}
		async upgrade(): Promise<never> { throw new Error('no upgrading here'); }
	},
}));

const LENDER = 'tenant-lender';
const BORROWER = 'tenant-borrower';
const OTHER = 'tenant-other';
const SEED = '4f3edf983ac636a65a842ce7c78d9aa706d3b113b37e1e0e6a9a1b2c3d4e5f60';
const NUMBER = 'MAEU 0123-456';
const READABLE = /MAEU|0123-?456/i;
const INVOICE = { supplier: 'Acme Supplies Ltd', buyer: 'Bigco Plc', invoiceNo: 'INV-0042', face: 1000, currency: 'USD', isTest: true };
const NOT_KNOWN = { transportDoc: { answer: 'not_known' } };
const GIVEN = { transportDoc: { answer: 'number', type: 'bill_of_lading', number: NUMBER } };

let fake: ReceivablesDbFake;
let reg: typeof import('../../src/lib/receivablesRegistry');
let logs: unknown[][];
let ipSeq = 0;
let ip = '';

beforeEach(async () => {
	vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', randomBytes(32).toString('hex'));
	vi.stubEnv('RECEIVABLES_FINGERPRINT_RETIRED_KEYS', '');
	vi.stubEnv('VERIFY_ENTITY_SECRET', randomBytes(32).toString('hex'));
	vi.stubEnv('ALMSTINS_SIGNING_KEY', SEED);
	vi.stubEnv('ALMSTINS_SIGNING_PUBKEY', '');
	vi.stubEnv('ALMSTINS_SIGNING_RETIRED_PUBKEYS', '');
	logs = [];
	for (const level of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation((...a: unknown[]) => { logs.push(a); });
	Object.assign(mem, { session: { tenantId: LENDER, isDemo: false }, verified: true, stampFails: false, stamps: [] });
	ip = `198.51.100.${++ipSeq % 250}`;
	vi.resetModules();
	fake = createReceivablesDbFake();
	holder.db = fake;
	reg = await import('../../src/lib/receivablesRegistry');
	await reg.ensureReceivablesTables();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const as = (tenantId: string | null, isDemo = false) => { mem.session = tenantId ? { tenantId, isDemo } : null; };
async function call(route: string, method: 'GET' | 'POST', body?: unknown, query = '') {
	const mod: any = await import(`../../src/pages/api/verify/receivables/${route}.ts`);
	const url = new URL(`https://almstins.com/api/verify/receivables/${route}${query}`);
	const request = new Request(url, {
		method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip },
		body: method === 'GET' ? undefined : JSON.stringify(body),
	});
	const res: Response = await mod[method]({ request, url, clientAddress: ip });
	return { status: res.status, headers: res.headers, body: await res.json() };
}
async function createAs(tenant: string, over: Record<string, unknown> = {}) {
	as(tenant);
	const r = await call('index', 'POST', { ...INVOICE, ...over });
	expect(r.status, JSON.stringify(r.body)).toBe(200);
	return r.body as { id: string; duplicateCheck: any; ownMatches?: any[] };
}
const add = (receivableId: string, over: Record<string, unknown> = {}) =>
	call('transport-doc-add', 'POST', { receivableId, type: 'bill_of_lading', number: NUMBER, ...over });
const lookup = async (id: string) => (await call('lookup', 'GET', undefined, `?id=${id}`)).body.receivable;
const events = () => fake.rows('receivable_transport_doc_events') as any[];
const rowOf = (id: string) => fake.rows('receivables').find((r) => r.id === id) as any;

describe('who may add a number', () => {
	it('the lender who recorded it on the desk, and the borrower who recorded their own', async () => {
		for (const [tenant, invoiceNo] of [[LENDER, 'INV-1'], [BORROWER, 'INV-2']]) {
			const r = await createAs(tenant, { invoiceNo, details: NOT_KNOWN });
			const a = await add(r.id, { number: `${NUMBER}-${invoiceNo}` });
			expect(a.status, JSON.stringify(a.body)).toBe(200);
			expect(a.body).toMatchObject({ ok: true, type: 'bill_of_lading', signed: true, anchored: true });
		}
		expect(events().map((e) => e.tenant_id)).toEqual([LENDER, BORROWER]);
	});

	it('another account reads the 404 of an ID that does not exist, and nothing is written', async () => {
		const lenders = await createAs(LENDER, { details: NOT_KNOWN });
		const borrowers = await createAs(BORROWER, { invoiceNo: 'INV-7', details: NOT_KNOWN });
		const before = [rowOf(lenders.id), rowOf(borrowers.id)].map((r) => ({ ...r }));
		for (const [tenant, id] of [[BORROWER, lenders.id], [LENDER, borrowers.id], [OTHER, lenders.id], [OTHER, 'ab'.repeat(32)]]) {
			as(tenant);
			const a = await add(id);
			expect(a.status).toBe(404);
			expect(a.body).toEqual({ ok: false, error: 'not_found', message: expect.stringContaining('Only the account that recorded') });
		}
		expect(events()).toEqual([]);
		expect([rowOf(lenders.id), rowOf(borrowers.id)]).toEqual(before);
	});

	it('a lender with a claim on the borrower\'s record still cannot add one', async () => {
		const r = await createAs(BORROWER, { details: NOT_KNOWN });
		expect((await reg.addClaim(LENDER, r.id, { financier: 'Sahel Capital', amount: 400 })).ok).toBe(true);
		as(LENDER);
		expect((await add(r.id)).status).toBe(404);
	});

	it('401 signed out, 403 for the demo', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		as(null);
		expect((await add(r.id)).status).toBe(401);
		as(LENDER, true);
		expect((await add(r.id)).body).toEqual({ ok: false, error: 'demo_readonly' });
		expect(events()).toEqual([]);
	});
});

describe('which records take one, once', () => {
	it('a second add is refused and the first number stands', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		await add(r.id);
		const kept = { ...rowOf(r.id) };
		const again = await add(r.id, { number: 'HLCU 999' });
		expect(again.status).toBe(409);
		expect(again.body.error).toBe('already_added');
		expect(events()).toHaveLength(1);
		expect(rowOf(r.id)).toEqual(kept);
	});

	it('two adds at the same moment: one is recorded, the other reads already_added', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		const both = await Promise.all([add(r.id), add(r.id, { number: 'HLCU 999' })]);
		expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
		expect(events()).toHaveLength(1);
		// The stored number is the recorded one's, whichever won.
		const won = both[0].status === 200 ? NUMBER : 'HLCU 999';
		expect((await call('transport-doc-check', 'POST', { receivableId: r.id, number: won })).body).toEqual({ ok: true, match: true });
		expect((await lookup(r.id)).transportDocNumber).toBe(won);
	});

	it('the unique index is what holds the line when the first read misses', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		await add(r.id);
		const kept = { ...rowOf(r.id) };
		const real = fake.execute.bind(fake);
		vi.spyOn(fake, 'execute').mockImplementation(async (s: any) =>
			(/FROM receivable_transport_doc_events WHERE receivable_id/.test(String(s?.sql)) ? { rows: [], rowsAffected: 0 } as any : real(s)));
		expect((await add(r.id, { number: 'HLCU 999' })).body.error).toBe('already_added');
		expect(events()).toHaveLength(1);
		expect(rowOf(r.id).transport_doc_owner).toBe(kept.transport_doc_owner);
		expect(rowOf(r.id).fingerprint_doc).toBe(kept.fingerprint_doc);
	});

	it('"none" is final; a number given at the start is not replaced; a record from before the question has nothing to complete', async () => {
		const none = await createAs(LENDER, { invoiceNo: 'A-1', details: { transportDoc: { answer: 'none' } } });
		const given = await createAs(LENDER, { invoiceNo: 'A-2', details: GIVEN });
		const old = await createAs(LENDER, { invoiceNo: 'A-3', details: NOT_KNOWN });
		rowOf(old.id).details_json = null;
		for (const [id, error] of [[none.id, 'answered_none'], [given.id, 'already_added'], [old.id, 'not_asked']]) {
			const a = await add(id);
			expect(a.status).toBe(409);
			expect(a.body.error).toBe(error);
			expect(a.body.message).toBeTruthy();
		}
		expect(events()).toEqual([]);
	});

	it('a withdrawn record answers 410; a settled one still takes its number', async () => {
		const gone = await createAs(LENDER, { invoiceNo: 'A-1', details: NOT_KNOWN });
		rowOf(gone.id).deleted_at = '2026-12-01 10:00:00';
		expect((await add(gone.id)).status).toBe(410);
		const settled = await createAs(LENDER, { invoiceNo: 'A-2', details: NOT_KNOWN });
		rowOf(settled.id).settled_at = '2026-12-01 10:00:00';
		expect((await add(settled.id)).status).toBe(200);
	});

	it('no type, an unknown type, no number, or no letter or digit in it: 400 and nothing written', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		for (const over of [{ number: '' }, { number: '  ' }, { number: '--' }, { number: undefined }, { type: undefined }, { type: 'constructor' }]) {
			const a = await add(r.id, over);
			expect(a.status, JSON.stringify(over)).toBe(400);
			expect(a.body.error).toBe('invalid');
		}
		expect(events()).toEqual([]);
	});

	it('fails closed without a key: 503, nothing written, and it works once the key is back', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		for (const name of ['RECEIVABLES_FINGERPRINT_KEY', 'VERIFY_ENTITY_SECRET']) {
			const kept = process.env[name]!;
			vi.stubEnv(name, '');
			const a = await add(r.id);
			expect(a.status, name).toBe(503);
			expect(a.body.error).toBe('transport_doc_unavailable');
			vi.stubEnv(name, kept);
		}
		expect(events()).toEqual([]);
		expect(rowOf(r.id).transport_doc_owner).toBeNull();
		expect((await add(r.id)).status).toBe(200);
	});

	it('60 an hour per account, then 429 with Retry-After', async () => {
		as(LENDER);
		for (let i = 0; i < 60; i++) expect((await add('ab'.repeat(32))).status).toBe(404);
		const limited = await add('ab'.repeat(32));
		expect(limited.status).toBe(429);
		expect(limited.headers.get('retry-after')).toBe('3600');
	});
});

describe('the event', () => {
	it('is dated, signed over its type and keyed commitment, and stamped; the signed record is unchanged', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		const before = { ...rowOf(r.id) };
		const a = await add(r.id, { type: 'cmr' });
		const [e] = events();
		const manifest = JSON.parse(e.manifest_json);
		expect(manifest).toEqual({
			v: 1, kind: 'transport_doc_added', receivableId: r.id, addedBy: 'record_owner', type: 'cmr',
			commitment: { kid: expect.stringMatching(/^tdc1-[0-9a-f]{12}$/), mac: expect.stringMatching(/^[0-9a-f]{64}$/) },
			date: String(e.created_at).slice(0, 10),
		});
		const bytes = canonicalManifestBytes(manifest);
		expect(createHash('sha256').update(bytes).digest('hex')).toBe(e.digest);
		expect(ed.verify(hexToBytes(JSON.parse(e.signature_json).signatureHex), bytes, ed.getPublicKey(hexToBytes(SEED)))).toBe(true);
		// The stamp covers the event's digest, in the same request.
		expect(mem.stamps).toContain(e.digest);
		expect(JSON.parse(e.anchor_json)).toMatchObject({ type: 'opentimestamps' });
		expect(a.body).toMatchObject({ eventId: e.id, digest: e.digest, anchored: true });
		// What was signed on the day stays as it was.
		const after = rowOf(r.id);
		for (const col of ['details_json', 'manifest_json', 'signature_json', 'digest', 'created_at']) expect(after[col], col).toBe(before[col]);
		expect(JSON.parse(after.details_json).transportDoc).toEqual({ answer: 'not_known' });
	});

	it('a failed stamp still records the number, and the cron\'s list picks the event up', async () => {
		mem.stampFails = true;
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		const a = await add(r.id);
		expect(a.status).toBe(200);
		expect(a.body.anchored).toBe(false);
		const pending = await reg.listUnanchoredRecords(50);
		expect(pending.filter((p: any) => p.kind === 'transport_doc_event').map((p: any) => p.id)).toEqual([a.body.eventId]);
	});

	it('the owner downloads it as a signed record; another account does not', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		const a = await add(r.id);
		const list = await call('proof-records', 'GET', undefined, `?receivableId=${r.id}`);
		expect(list.body.records.find((x: any) => x.kind === 'transport_doc_event')).toMatchObject({ id: a.body.eventId, detail: { type: 'bill_of_lading' } });
		const q = `?kind=transport_doc_event&id=${a.body.eventId}`;
		const file = await call('proof-file', 'GET', undefined, q);
		expect(file.status).toBe(200);
		expect(JSON.stringify(file.body)).toContain('transport_doc_added');
		expect(JSON.stringify(file.body)).not.toMatch(READABLE);
		as(OTHER);
		expect((await call('proof-file', 'GET', undefined, q)).status).toBe(404);
	});

	it('the number is in no stored value, answer or log line but the owner\'s encrypted copy', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		const a = await add(r.id);
		expect(JSON.stringify(a.body)).not.toMatch(READABLE);
		expect(JSON.stringify([fake.rows('receivables'), events()])).not.toMatch(READABLE);
		expect(JSON.stringify(logs)).not.toMatch(READABLE);
		expect(rowOf(r.id).transport_doc_owner).toBeTruthy();
		for (const tenant of [OTHER, null]) {
			as(tenant);
			const seen = await lookup(r.id);
			expect(JSON.stringify(seen)).not.toMatch(READABLE);
			expect(seen).not.toHaveProperty('transportDocNumber');
			expect(JSON.stringify(seen)).not.toContain('tdc1-');
		}
		as(LENDER);
		expect((await lookup(r.id)).transportDocNumber).toBe(NUMBER);
	});
});

describe('what reads the added number', () => {
	it('the record keeps its first answer and says when the number came, to every reader', async () => {
		const r = await createAs(BORROWER, { details: NOT_KNOWN });
		expect((await lookup(r.id)).transportDocAdded).toBeNull();
		const a = await add(r.id, { type: 'air_waybill' });
		as(OTHER);
		const seen = await lookup(r.id);
		expect(seen.limited).toBe(true);
		expect(seen.details.transportDoc).toEqual({ answer: 'not_known' });
		expect(seen.transportDocAdded).toEqual({ id: a.body.eventId, type: 'air_waybill', date: a.body.at, signed: true, anchored: true, anchoredAt: null });
	});

	it('the duplicate check runs again at once and warns on an earlier record for the same shipment, and the number still stands', async () => {
		const earlier = await createAs(OTHER, { details: GIVEN });
		const mine = await createAs(LENDER, { invoiceNo: 'INV-0099', face: 1250, details: NOT_KNOWN });
		expect(mine.duplicateCheck.state).toBe('no_match');
		const a = await add(mine.id, { number: 'b/l no maeu0123456' });
		expect(a.status).toBe(200);
		expect(a.body.duplicateCheck).toEqual({ state: 'possible_duplicate', basis: 'same_shipment', encumbered: false, anySettled: false, hasDebtorReference: false });
		expect(events()).toHaveLength(1);
		// The earlier record's owner sees it the same way they see any match: in their own book.
		as(OTHER);
		const book = await call('index', 'GET');
		expect(book.body.receivables.find((x: any) => x.id === earlier.id)).toMatchObject({ possibleDuplicate: true, sameShipment: true });
	});

	it('a later record finds it too', async () => {
		const mine = await createAs(LENDER, { details: NOT_KNOWN });
		await add(mine.id);
		const later = await createAs(OTHER, { invoiceNo: 'INV-0099', face: 1250, details: GIVEN });
		expect(later.duplicateCheck).toMatchObject({ state: 'possible_duplicate', basis: 'same_shipment' });
	});

	it('an account that is not verified gets the state alone; the caller\'s own matches come only to a verified one', async () => {
		const first = await createAs(LENDER, { details: GIVEN });
		const a = await createAs(LENDER, { invoiceNo: 'INV-98', details: NOT_KNOWN });
		const b = await createAs(LENDER, { invoiceNo: 'INV-99', details: NOT_KNOWN });
		expect((await add(a.id)).body.ownMatches).toEqual([{ id: first.id, invoiceNo: 'INV-0042', withdrawn: false }]);
		mem.verified = false;
		const plain = await add(b.id);
		expect(plain.body.duplicateCheck).toEqual({ state: 'possible_duplicate' });
		expect(plain.body).not.toHaveProperty('ownMatches');
	});

	it('Verify now: the gap is a warning until the number is in, then the shipment is compared', async () => {
		const r = await createAs(LENDER, { details: { buyerRef: 'PO-77', ...NOT_KNOWN } });
		const dup = async () => (await call('reverify', 'POST', { receivableId: r.id })).body.checks.find((c: any) => c.key === 'duplicate');
		expect(await dup()).toMatchObject({ state: 'warn', detail: expect.stringContaining('no number has been added since') });
		await add(r.id);
		expect(await dup()).toMatchObject({ state: 'pass', detail: expect.stringContaining('or the transport document') });
		await createAs(OTHER, { invoiceNo: 'INV-0099', face: 1250, details: GIVEN });
		as(LENDER);
		expect(await dup()).toMatchObject({ state: 'warn', detail: expect.stringContaining('same transport document') });
	});

	it('the yes-or-no check answers no_number before and yes or no after, for another lender', async () => {
		const r = await createAs(BORROWER, { details: NOT_KNOWN });
		const check = (number: string) => call('transport-doc-check', 'POST', { receivableId: r.id, number });
		as(OTHER);
		expect((await check(NUMBER)).status).toBe(409);
		as(BORROWER);
		await add(r.id);
		as(OTHER);
		expect((await check('maeu0123456')).body).toEqual({ ok: true, match: true });
		expect((await check('maeu0123457')).body).toEqual({ ok: true, match: false });
	});

	it('the book marks a record still waiting for its number, until it has one', async () => {
		const waiting = await createAs(LENDER, { invoiceNo: 'A-1', details: NOT_KNOWN });
		const done = await createAs(LENDER, { invoiceNo: 'A-2', details: NOT_KNOWN });
		const none = await createAs(LENDER, { invoiceNo: 'A-3', details: { transportDoc: { answer: 'none' } } });
		await add(done.id);
		const rows = (await call('index', 'GET')).body.receivables;
		const pending = Object.fromEntries(rows.map((x: any) => [x.id, x.transportDocPending]));
		expect(pending).toEqual({ [waiting.id]: true, [done.id]: false, [none.id]: false });
		expect(JSON.stringify(rows)).not.toContain('details_json');
	});
});

describe('after a key rotation', () => {
	async function rotated() {
		const oldKey = process.env.RECEIVABLES_FINGERPRINT_KEY!;
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		await add(r.id);
		const doc = rowOf(r.id).fingerprint_doc;
		expect(doc).toMatch(/^[0-9a-f]{64}$/);
		vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', randomBytes(32).toString('hex'));
		vi.stubEnv('RECEIVABLES_FINGERPRINT_RETIRED_KEYS', oldKey);
		return { r, doc };
	}
	const stillMatches = async () => {
		const later = await createAs(OTHER, { invoiceNo: 'INV-0099', face: 1250, details: GIVEN });
		expect(later.duplicateCheck).toMatchObject({ state: 'possible_duplicate', basis: 'same_shipment' });
	};

	it('the backfill rebuilds the shipment key from the added number', async () => {
		const { r, doc } = await rotated();
		expect(await reg.startFingerprintBackfill()).toMatchObject({ state: 'complete', updated: 1 });
		expect(rowOf(r.id).fingerprint_doc).toMatch(/^[0-9a-f]{64}$/);
		expect(rowOf(r.id).fingerprint_doc).not.toBe(doc);
		await stillMatches();
	});

	it('recording the same invoice again, still "not known yet", refreshes it and does not clear it', async () => {
		const { r, doc } = await rotated();
		const again = await createAs(LENDER, { details: NOT_KNOWN });
		expect(again.id).toBe(r.id);
		expect(rowOf(r.id).fingerprint_doc).toMatch(/^[0-9a-f]{64}$/);
		expect(rowOf(r.id).fingerprint_doc).not.toBe(doc);
		await stillMatches();
	});

	it('the commitment made under the old key is still checkable', async () => {
		const { r } = await rotated();
		expect((await call('transport-doc-check', 'POST', { receivableId: r.id, number: NUMBER })).body).toEqual({ ok: true, match: true });
	});

	it('a number added to a row fingerprinted under the old key moves all its fingerprints to the new one', async () => {
		const r = await createAs(LENDER, { details: NOT_KNOWN });
		const old = { ...rowOf(r.id) };
		vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', randomBytes(32).toString('hex'));
		await add(r.id);
		const now = rowOf(r.id);
		expect(now.fingerprint_kid).not.toBe(old.fingerprint_kid);
		expect(now.fingerprint_inv).not.toBe(old.fingerprint_inv);
		expect(now.fingerprint_doc).toMatch(/^[0-9a-f]{64}$/);
	});
});
