/**
 * Random Receivable IDs (Dec 2026). A new record's manifest carries a random salt, so its ID (the
 * SHA-256 of the signed manifest) cannot be worked out from the invoice details (B.10.11). The
 * hash without the salt, the old ID, is kept as content_key so the same account recording the same
 * details again still gets its own record back, and a record made before the change (whose ID is
 * that hash) is still found.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
	db: { execute: (s: any) => holder.db.execute(s), batch: (s: any) => holder.db.batch(s) },
}));

type Registry = typeof import('../../src/lib/receivablesRegistry');
let fake: ReceivablesDbFake;
let reg: Registry;

const OWNER = 'tenant-owner';
const OTHER = 'tenant-other';
const INPUT = { supplier: 'Acme Supplies Ltd', buyer: 'Bigco Plc', invoiceNo: 'INV-0042', face: 1000, currency: 'USD', dueDate: '2026-12-01' };
const RECEIVABLE = { ...INPUT, terms: null, acknowledgedAt: null, rtype: null, paymentMethod: null };
const sha = (obj: unknown) => createHash('sha256').update(canonicalize(obj)!, 'utf8').digest('hex');
const CONTENT_KEY = sha({ v: 1, kind: 'receivable', receivable: RECEIVABLE });

beforeEach(async () => {
	vi.resetModules();
	vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', '');
	fake = createReceivablesDbFake();
	holder.db = fake;
	reg = await import('../../src/lib/receivablesRegistry');
});

const create = async (tenant: string) => {
	const r = await reg.createReceivable(tenant, INPUT);
	if (!r.ok) throw new Error(JSON.stringify(r));
	return r;
};

describe('random Receivable IDs', () => {
	it('the ID is the hash of the signed manifest with its salt, never the hash of the details alone', async () => {
		const r = await create(OWNER);
		const row = fake.rows('receivables')[0];
		const manifest = JSON.parse(row.manifest_json);
		expect(manifest.salt).toMatch(/^[0-9a-f]{32}$/);
		expect(r.id).toBe(sha(manifest));
		expect(r.id).not.toBe(CONTENT_KEY);
		expect(row.content_key).toBe(CONTENT_KEY);
	});

	it('the same account recording the same details again gets the same record back', async () => {
		const a = await create(OWNER);
		const b = await create(OWNER);
		expect(b.id).toBe(a.id);
		expect(b.digest).toBe(a.digest);
		expect(fake.rows('receivables')).toHaveLength(1);
	});

	it('another account gets a record of its own, with a different ID', async () => {
		const a = await create(OWNER);
		const b = await create(OTHER);
		expect(b.id).not.toBe(a.id);
		expect(fake.rows('receivables')).toHaveLength(2);
	});

	it('a withdrawn record is restored by its owner\'s repeat', async () => {
		const a = await create(OWNER);
		await reg.deleteReceivable(OWNER, a.id);
		const back = await create(OWNER);
		expect(back).toMatchObject({ id: a.id, restored: true });
	});

	it('a record made before random IDs (ID = content key, no content_key) is still found by its owner', async () => {
		await create(OWNER);
		const row = fake.rows('receivables')[0];
		const { salt: _salt, ...oldManifest } = JSON.parse(row.manifest_json);
		row.id = CONTENT_KEY;
		row.digest = CONTENT_KEY;
		row.manifest_json = JSON.stringify(oldManifest);
		row.content_key = null;
		const again = await create(OWNER);
		expect(again.id).toBe(CONTENT_KEY);
		expect(fake.rows('receivables')).toHaveLength(1);
	});
});
