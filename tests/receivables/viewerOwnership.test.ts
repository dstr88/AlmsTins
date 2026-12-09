import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';

/**
 * viewerOwnership: the tenant guard behind the owner marks on the public check.
 *
 * The registry's real SQL runs against the db fake, so a dropped `AND tenant_id = ?` shows up
 * here as a wrong answer. One receivable recorded by a client's account, with one claim each from
 * two lenders. Each account must learn only what it holds itself. All names are invented.
 */

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
	db: { execute: (s: any) => holder.db.execute(s), batch: (s: any) => holder.db.batch(s) },
}));

let fake: ReceivablesDbFake;
let reg: typeof import('../../src/lib/receivablesRegistry');

const CLIENT = 'tenant-client';
const FIRST = 'tenant-first-lender';
const SECOND = 'tenant-second-lender';
const STRANGER = 'tenant-stranger';
const RID = 'c3'.repeat(32);
const OTHER_RID = 'd4'.repeat(32);
const SEED = '4f3edf983ac636a65a842ce7c78d9aa706d3b113b37e1e0e6a9a1b2c3d4e5f60';

const receivable = (over: Record<string, unknown> = {}) => fake.seed('receivables', {
	id: RID, tenant_id: CLIENT, supplier: 'Acme Supplies Ltd', buyer: 'Bigco Plc', invoice_no: 'INV-7001',
	face: 1000, currency: 'USD', terms: null, due_date: '2026-02-01', acknowledged_at: null,
	rtype: 'invoice', payment_method: null, details_json: null, is_test: true,
	manifest_json: '{}', signature_json: null, digest: 'd'.repeat(64), anchor_json: null,
	settled_at: null, settlement_json: null, settlement_digest: null, deleted_at: null,
	created_at: '2026-01-01 09:00:00', updated_at: null,
	...over,
});
const claim = (id: string, tenant: string, over: Record<string, unknown> = {}) => fake.seed('receivable_claims', {
	id, receivable_id: RID, tenant_id: tenant, financier: 'A Lender',
	amount: 400, currency: 'USD', claim_date: '2026-01-01', status: 'active',
	manifest_json: '{}', signature_json: null, digest: 'e'.repeat(64), anchor_json: null,
	discharged_at: null, affirmed_at: null, affirmed_by: null, created_at: '2026-01-01 10:00:00',
	...over,
});

beforeEach(async () => {
	vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', '');
	vi.stubEnv('ALMSTINS_SIGNING_KEY', SEED);
	vi.stubEnv('ALMSTINS_SIGNING_PUBKEY', '');
	vi.stubEnv('ALMSTINS_SIGNING_RETIRED_PUBKEYS', '');
	vi.resetModules();
	fake = createReceivablesDbFake();
	holder.db = fake;
	reg = await import('../../src/lib/receivablesRegistry');
	await reg.ensureReceivablesTables();
	receivable();
	claim('claim-a', FIRST);
	claim('claim-b', SECOND);
	// The first lender also holds a claim on a different record: it must never count here.
	receivable({ id: OTHER_RID, tenant_id: STRANGER, invoice_no: 'INV-7002' });
	claim('claim-elsewhere', FIRST, { receivable_id: OTHER_RID });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('viewerOwnership', () => {
	it('the account that recorded the receivable holds the receivable and no claim', async () => {
		expect(await reg.viewerOwnership(RID, CLIENT)).toEqual({ receivable: true, claimIds: [], answerIds: [] });
	});

	it('each lender holds its own claim only, and not the receivable', async () => {
		expect(await reg.viewerOwnership(RID, FIRST)).toEqual({ receivable: false, claimIds: ['claim-a'], answerIds: [] });
		expect(await reg.viewerOwnership(RID, SECOND)).toEqual({ receivable: false, claimIds: ['claim-b'], answerIds: [] });
	});

	it('a signed-in stranger holds nothing', async () => {
		expect(await reg.viewerOwnership(RID, STRANGER)).toEqual({ receivable: false, claimIds: [], answerIds: [] });
	});

	it('the answers stored under an account are its own: the ones it asked for, on this record only', async () => {
		const answer = (id: string, tenant: string, over: Record<string, unknown> = {}) => fake.seed('receivable_attestations', {
			id, receivable_id: RID, tenant_id: tenant, role: 'buyer', label: 'Bigco Plc',
			statement: 'Confirms invoice INV-7001. Answered by Pat Example via a single-use link.', attested_at: '2026-01-02',
			manifest_json: '{}', signature_json: null, digest: 'f'.repeat(64), anchor_json: null, source: 'debtor_confirmation',
			created_at: '2026-01-02 10:00:00',
			...over,
		});
		answer('ans-stranger', STRANGER);                       // a lender who asked the debtor and has no claim yet
		answer('ans-first', FIRST);
		answer('ans-elsewhere', STRANGER, { receivable_id: OTHER_RID });
		expect(await reg.viewerOwnership(RID, STRANGER)).toEqual({ receivable: false, claimIds: [], answerIds: ['ans-stranger'] });
		expect(await reg.viewerOwnership(RID, FIRST)).toEqual({ receivable: false, claimIds: ['claim-a'], answerIds: ['ans-first'] });
		expect(await reg.viewerOwnership(RID, SECOND)).toEqual({ receivable: false, claimIds: ['claim-b'], answerIds: [] });
	});

	it('no tenant: nothing, and the database is never asked', async () => {
		const before = fake.log.length;
		for (const t of [null, undefined, '']) expect(await reg.viewerOwnership(RID, t)).toEqual({ receivable: false, claimIds: [] });
		expect(fake.log.length).toBe(before);
	});

	it('every read carries the tenant as a bound argument', async () => {
		const before = fake.log.length;
		await reg.viewerOwnership(RID, FIRST);
		const ran = fake.log.slice(before);
		expect(ran).toHaveLength(3);
		for (const s of ran) {
			expect(s.sql).toMatch(/tenant_id = \?/);
			expect(s.args).toContain(FIRST);
		}
	});

	it('a database error reads as holding nothing, never as an error the lookup would fail on', async () => {
		holder.db = { execute: async () => { throw new Error('connection lost'); }, batch: async () => { throw new Error('connection lost'); } };
		expect(await reg.viewerOwnership(RID, CLIENT)).toEqual({ receivable: false, claimIds: [] });
	});

	it('agrees with the write guards: only the holder can release or settle', async () => {
		const own = await reg.viewerOwnership(RID, SECOND);
		expect(own.claimIds).toEqual(['claim-b']);
		const refused = await reg.dischargeClaim(SECOND, 'claim-a');
		expect(refused.ok).toBe(false);
		const settleRefused = await reg.settleReceivable(SECOND, RID);
		expect(settleRefused.ok).toBe(false);
	});
});
