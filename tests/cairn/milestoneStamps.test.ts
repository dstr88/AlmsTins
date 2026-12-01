import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';

/**
 * One time stamper for both products (Dec 1, 2026).
 *
 * The receivables records and the milestone desk's records (the sealed schedule, the inspector's
 * and funder's milestone rows, the closure) are fed through the same shared component
 * (src/lib/anchoring/): the same scans, the same stamper and the same cron loop. Before this the
 * milestone desk stamped on its own and nothing retried a failed stamp or recorded a Bitcoin
 * confirmation for it. Pinned here:
 *   - a draft schedule (no signed_at) is never stamped; a sealed one is;
 *   - the cron sets up the milestone tables itself, confirms pending milestone receipts and stamps
 *     the missing ones, and the two products take turns in each pass;
 *   - each product's own listings only ever return its own records;
 *   - sealing a schedule stamps it through the shared stamper;
 *   - the milestone desk shows the block date once confirmed.
 *
 * The registries' real SQL runs against tests/helpers/receivablesDbFake.ts. The OpenTimestamps
 * client is stubbed; no calendar is ever called. Invented data throughout.
 */

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
	db: { execute: (s: any) => holder.db.execute(s), batch: (s: any) => holder.db.batch(s) },
}));
vi.mock('@/lib/owner', () => ({
	OWNER_TENANT_ID: 'tenant-owner',
	isOwner: (t: unknown) => String(t ?? '').toLowerCase() === 'tenant-owner',
}));

const ots = vi.hoisted(() => ({ stamps: [] as string[], confirm: new Set<string>() }));
vi.mock('@/lib/rwaProof/anchorOpenTimestamps', () => ({
	OpenTimestampsAnchor: class {
		readonly type = 'opentimestamps';
		async stamp(digest: string) {
			ots.stamps.push(digest);
			return { type: 'opentimestamps', digest, receipt: 'cGVuZGluZw==', anchoredAt: null };
		}
		async upgrade(receipt: any) {
			return ots.confirm.has(receipt.digest) ? { ...receipt, anchoredAt: '2026-12-01T19:30:00.000Z' } : receipt;
		}
	},
}));

let fake: ReceivablesDbFake;
let reg: typeof import('../../src/lib/receivablesRegistry');
let cairn: typeof import('../../src/lib/cairnRegistry');

const FUNDER = 'tenant-funder';
const SEED = '4f3edf983ac636a65a842ce7c78d9aa706d3b113b37e1e0e6a9a1b2c3d4e5f60';
const PENDING = (d: string) => JSON.stringify({ type: 'opentimestamps', digest: d, receipt: 'cA==', anchoredAt: null });
const hex = (c: string) => c.repeat(64);

function seedProject(id: string, over: Record<string, unknown> = {}) {
	return fake.seed('cairn_projects', {
		id, tenant_id: FUNDER, name: 'Ring road, section 2', counterparty: 'Works Ltd', total_value: 900_000,
		currency: 'NGN', description: null, is_test: false, manifest_json: '{}', signature_json: null,
		digest: hex(id.slice(-1)), anchor_json: null, updated_at: null, created_at: '2026-11-20 09:00:00',
		signed_at: null, closed_at: null, close_kind: null, ...over,
	});
}
function seedCairnAttestation(id: string, projectId: string, over: Record<string, unknown> = {}) {
	return fake.seed('cairn_attestations', {
		id, milestone_id: 'ms-1', project_id: projectId, tenant_id: FUNDER, role: 'inspector',
		attested_by: 'A. Inspector', attester_title: 'Site engineer', statement: 'Milestone reached.',
		findings: null, attested_at: '2026-11-25', manifest_json: '{}', signature_json: null,
		digest: hex(id.slice(-1)), anchor_json: null, created_at: '2026-11-25 10:00:00', ...over,
	});
}
function seedClosure(id: string, projectId: string, over: Record<string, unknown> = {}) {
	return fake.seed('cairn_closures', {
		id, project_id: projectId, tenant_id: FUNDER, kind: 'completed', signer_role: 'funder',
		signed_by: 'F. Funder', statement: 'Completed.', manifest_json: '{}', signature_json: null,
		digest: hex(id.slice(-1)), anchor_json: null, created_at: '2026-11-28 10:00:00', ...over,
	});
}
function seedRun(id: string, tenant = FUNDER, over: Record<string, unknown> = {}) {
	return fake.seed('receivable_reverifications', {
		id, receivable_id: 'r1'.padEnd(64, '0'), tenant_id: tenant, verdict: 'confirmed', checks_json: '[]',
		manifest_json: '{}', signature_json: null, digest: id.padEnd(64, '0'), anchor_json: null,
		created_at: '2026-10-01 00:00:00', ...over,
	});
}

beforeEach(async () => {
	vi.resetModules();
	vi.stubEnv('ALMSTINS_SIGNING_KEY', SEED);
	vi.stubEnv('ALMSTINS_SIGNING_PUBKEY', '');
	vi.stubEnv('ALMSTINS_SIGNING_RETIRED_PUBKEYS', '');
	vi.stubEnv('CRON_SECRET', 'test-cron-secret');
	vi.stubEnv('RECEIVABLES_FINGERPRINT_KEY', '');
	ots.stamps = []; ots.confirm = new Set();
	fake = createReceivablesDbFake();
	holder.db = fake;
	reg = await import('../../src/lib/receivablesRegistry');
	cairn = await import('../../src/lib/cairnRegistry');
	await reg.ensureReceivablesTables();
	await cairn.ensureCairnTables();
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('the milestone desk listings', () => {
	it('a sealed schedule is listed for stamping, a draft never', async () => {
		seedProject('p-1'); // a draft: no signed_at
		seedProject('p-2', { signed_at: '2026-11-21 09:00:00' });
		expect(await cairn.listCairnUnanchored()).toEqual([{ kind: 'cairn_seal', id: 'p-2', tenantId: FUNDER }]);
	});

	it('lists unstamped answers and closures, and pending receipts for confirmation', async () => {
		seedProject('p-2', { signed_at: '2026-11-21 09:00:00', anchor_json: PENDING(hex('2')) });
		seedCairnAttestation('ca-3', 'p-2');
		seedClosure('cc-4', 'p-2');
		expect((await cairn.listCairnUnanchored()).map((r) => [r.kind, r.id]).sort()).toEqual([
			['cairn_attestation', 'ca-3'], ['cairn_closure', 'cc-4'],
		]);
		expect((await cairn.listCairnPendingAnchors()).map((r) => [r.kind, r.id])).toEqual([['cairn_seal', 'p-2']]);
	});

	it('each product lists only its own records', async () => {
		seedProject('p-2', { signed_at: '2026-11-21 09:00:00' });
		seedRun('rv-1');
		expect((await reg.listUnanchoredRecords()).map((r) => r.kind)).toEqual(['reverification']);
		expect((await cairn.listCairnUnanchored()).map((r) => r.kind)).toEqual(['cairn_seal']);
	});
});

describe('GET /api/cron/upgrade-anchors feeds both products through one loop', () => {
	async function cron() {
		const { GET } = await import('../../src/pages/api/cron/upgrade-anchors');
		const res: Response = await (GET as any)({
			request: new Request('https://almstins.com/api/cron/upgrade-anchors', { headers: { 'x-cron-secret': 'test-cron-secret' } }),
		});
		return res.json();
	}

	it('confirms a pending milestone receipt and stamps the missing ones, beside the receivables', async () => {
		seedProject('p-2', { signed_at: '2026-11-21 09:00:00', anchor_json: PENDING(hex('2')) });
		seedCairnAttestation('ca-3', 'p-2');
		seedRun('rv-1');
		ots.confirm.add(hex('2'));

		const body = await cron();
		expect(body).toMatchObject({ ok: true, checked: 1, confirmed: 1, stamped: 2, failed: 0, stampFailed: 0 });
		expect(JSON.parse(fake.rows('cairn_projects')[0].anchor_json).anchoredAt).toBe('2026-12-01T19:30:00.000Z');
		expect(fake.rows('cairn_attestations')[0].anchor_json).not.toBeNull();
		expect(fake.rows('receivable_reverifications')[0].anchor_json).not.toBeNull();
	});

	it('the two products take turns, so neither crowds out the other', async () => {
		for (let i = 0; i < 15; i++) seedRun(`rv-${String(i).padStart(2, '0')}`, `tenant-r${i}`);
		for (let i = 0; i < 15; i++) seedProject(`p-${String(i).padStart(2, '0')}`, { tenant_id: `tenant-c${i}`, signed_at: '2026-11-21 09:00:00', digest: hex(String.fromCharCode(97 + i)) });
		const body = await cron();
		expect(body.stamped).toBe(20);
		expect(fake.rows('receivable_reverifications').filter((r) => r.anchor_json).length).toBe(10);
		expect(fake.rows('cairn_projects').filter((r) => r.anchor_json).length).toBe(10);
	});
});

describe('write-time stamps go through the shared stamper', () => {
	it('sealing a schedule stamps it', async () => {
		const created = await cairn.createProject(FUNDER, { name: 'Ring road', counterparty: 'Works Ltd', totalValue: 1_000_000, currency: 'NGN' });
		expect(created.ok).toBe(true);
		fake.seed('cairn_milestones', {
			id: 'ms-1', project_id: created.id!, tenant_id: FUNDER, seq: 1, title: 'Stage 1', description: null,
			tranche_amount: 300_000, target_date: '2026-12-15', status: 'pending', manifest_json: '{}',
			signature_json: null, digest: hex('0'), anchor_json: null, created_at: '2026-11-20 10:00:00', paid_at: null, paid_amount: null,
		});
		const sealed = await cairn.sealProject(FUNDER, created.id!);
		expect(sealed).toMatchObject({ ok: true, anchored: true });
		const row = fake.rows('cairn_projects').find((r) => r.id === created.id)!;
		expect(JSON.parse(row.anchor_json).digest).toBe(String(row.digest).toLowerCase());
	});
});

describe('the milestone desk shows the block date', () => {
	it('the trail carries anchoredAt once confirmed', async () => {
		seedProject('p-2', { signed_at: '2026-11-21 09:00:00' });
		seedCairnAttestation('ca-3', 'p-2', { anchor_json: JSON.stringify({ type: 'opentimestamps', digest: hex('3'), receipt: 'cA==', anchoredAt: '2026-12-01T19:30:00.000Z' }) });
		seedCairnAttestation('ca-4', 'p-2', { anchor_json: PENDING(hex('4')), created_at: '2026-11-26 10:00:00' });
		const trail = await cairn.listAttestations(FUNDER, 'p-2');
		expect(trail.map((a) => [a.id, a.anchored, a.anchoredAt])).toEqual([
			['ca-3', true, '2026-12-01T19:30:00.000Z'], ['ca-4', true, null],
		]);
	});

	it('cairnStampNote says pending or the block date, and nothing without a stamp', async () => {
		const { cairnStampNote } = await import('../../src/lib/cairn/stampView');
		expect(cairnStampNote({ anchored: true, anchoredAt: '2026-12-01T19:30:00.000Z' })).toBe(' · Bitcoin block date 2026-12-01');
		expect(cairnStampNote({ anchored: true, anchoredAt: null })).toBe(' · stamped to Bitcoin, pending a block');
		expect(cairnStampNote({ anchored: false, anchoredAt: null })).toBe('');
	});
});

describe('the shared component helpers', () => {
	it('receiptAnchoredAt and takeTurns', async () => {
		const { receiptAnchoredAt, takeTurns } = await import('../../src/lib/anchoring/anchorTable');
		expect(receiptAnchoredAt(PENDING('x'))).toBeNull();
		expect(receiptAnchoredAt('not json')).toBeNull();
		expect(receiptAnchoredAt(null)).toBeNull();
		expect(receiptAnchoredAt(JSON.stringify({ anchoredAt: '2026-12-01T00:00:00Z' }))).toBe('2026-12-01T00:00:00Z');
		expect(takeTurns<string>([['1', '2', '3'], ['a']], 3)).toEqual(['1', 'a', '2']);
	});
});
