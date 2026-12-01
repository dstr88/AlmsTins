import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';

/**
 * Answers given by link get a Bitcoin stamp (Dec 1, 2026).
 *
 * Before this, a debtor's confirmation, a client's receipt or offer answer and a record
 * confirmation were signed but never stamped: the answer routes did not stamp, the stamp route
 * needs the owner's session, and the anchor cron skipped attestations. Now:
 *   - the four answer routes stamp the answer right after it is saved (anchorAnswerNow), under
 *     the tenant that sent the link, without putting that tenant in the public response;
 *   - a stamp that is slow or refused does not fail the answer;
 *   - the anchor cron lists unstamped attestations, so it retries those and stamps the answers
 *     recorded before this existed.
 *
 * The registry's real SQL runs against tests/helpers/receivablesDbFake.ts. The OpenTimestamps
 * client is stubbed; no calendar is ever called.
 */

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
	db: { execute: (s: any) => holder.db.execute(s), batch: (s: any) => holder.db.batch(s) },
}));

const ots = vi.hoisted(() => ({ stamps: [] as string[], fail: false, hang: false }));
vi.mock('@/lib/rwaProof/anchorOpenTimestamps', () => ({
	OpenTimestampsAnchor: class {
		readonly type = 'opentimestamps';
		async stamp(digest: string) {
			if (ots.hang) return new Promise(() => { /* never answers */ });
			if (ots.fail) throw new Error('calendar unreachable');
			ots.stamps.push(digest);
			return { type: 'opentimestamps', digest, receipt: 'cGVuZGluZw==', anchoredAt: null };
		}
		async upgrade(receipt: any) { return receipt; }
	},
}));

type Registry = typeof import('../../src/lib/receivablesRegistry');
type AnchorNowModule = typeof import('../../src/lib/receivables/server/anchorNow');
let fake: ReceivablesDbFake;
let reg: Registry;
let an: AnchorNowModule;

const OWNER = 'tenant-owner';
const LENDER = 'tenant-lender';
const RID = 'c0'.repeat(32);
const PENDING = (d: string) => JSON.stringify({ type: 'opentimestamps', digest: d, receipt: 'cA==', anchoredAt: null });

const seedAnswer = (id: string, tenant: string, over: Record<string, unknown> = {}) =>
	fake.seed('receivable_attestations', {
		id, receivable_id: RID, tenant_id: tenant, role: 'buyer', label: 'Bigco Plc',
		statement: 'Confirms invoice INV-0042.', attested_at: '2026-12-01', manifest_json: '{}',
		signature_json: null, digest: id.padEnd(64, 'a'), anchor_json: null,
		created_at: `2026-12-01 10:00:0${id.slice(-1)}`, source: 'debtor_confirmation', ...over,
	});

beforeEach(async () => {
	vi.resetModules();
	ots.stamps = []; ots.fail = false; ots.hang = false;
	fake = createReceivablesDbFake();
	holder.db = fake;
	reg = await import('../../src/lib/receivablesRegistry');
	an = await import('../../src/lib/receivables/server/anchorNow');
	await reg.ensureReceivablesTables();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the anchor cron lists unstamped answers', () => {
	it('returns unstamped attestations with their own tenant, oldest first, and skips stamped ones', async () => {
		seedAnswer('at-1', LENDER);
		seedAnswer('at-2', OWNER, { anchor_json: PENDING('x') });
		seedAnswer('at-3', OWNER);
		expect(await reg.listUnanchoredRecords()).toEqual([
			{ kind: 'attestation', id: 'at-1', tenantId: LENDER },
			{ kind: 'attestation', id: 'at-3', tenantId: OWNER },
		]);
	});
});

describe('getAttestationTenant', () => {
	it('returns the tenant an answer is filed under, or null', async () => {
		seedAnswer('at-1', LENDER);
		expect(await reg.getAttestationTenant('at-1')).toBe(LENDER);
		expect(await reg.getAttestationTenant('nope')).toBeNull();
	});
});

describe('anchorAnswerNow', () => {
	it('stamps the answer under the tenant it is filed under and keeps the receipt on the row', async () => {
		seedAnswer('at-1', LENDER);
		expect(await an.anchorAnswerNow('at-1')).toEqual({ anchored: true });
		expect(ots.stamps).toEqual(['at-1'.padEnd(64, 'a')]);
		const row = fake.rows('receivable_attestations').find((r) => r.id === 'at-1')!;
		expect(JSON.parse(row.anchor_json).digest).toBe('at-1'.padEnd(64, 'a'));
		expect(await reg.listUnanchoredRecords()).toEqual([]);
	});

	it('answers only whether it stamped: no tenant and no receipt', async () => {
		seedAnswer('at-1', LENDER);
		const res = await an.anchorAnswerNow('at-1');
		expect(Object.keys(res)).toEqual(['anchored']);
	});

	it('an unknown answer stamps nothing', async () => {
		expect(await an.anchorAnswerNow('nope')).toEqual({ anchored: false });
		expect(ots.stamps).toEqual([]);
	});

	it('a refused stamp leaves the answer for the cron and never throws', async () => {
		seedAnswer('at-1', LENDER);
		ots.fail = true;
		expect(await an.anchorAnswerNow('at-1')).toEqual({ anchored: false });
		expect(fake.rows('receivable_attestations')[0].anchor_json ?? null).toBeNull();
		expect((await reg.listUnanchoredRecords()).map((r) => r.id)).toEqual(['at-1']);
	});

	it('a calendar that never answers is cut off at the answer timeout', async () => {
		vi.useFakeTimers();
		seedAnswer('at-1', LENDER);
		ots.hang = true;
		const pending = an.anchorAnswerNow('at-1');
		await vi.advanceTimersByTimeAsync(an.ANSWER_STAMP_TIMEOUT_MS + 1);
		expect(await pending).toEqual({ anchored: false });
		expect(an.ANSWER_STAMP_TIMEOUT_MS).toBeLessThan(an.STAMP_TIMEOUT_MS);
	});
});

/**
 * Route wiring. The registry's answer functions and anchorAnswerNow are stubbed here: the tests
 * above cover what they do; these pin that each public route stamps after a saved answer, adds
 * only `anchored` to its response, and stamps nothing when the answer was refused.
 */
describe('the four answer routes stamp after a saved answer', () => {
	const ROUTES = [
		{ file: 'confirm', fn: 'confirmByToken', body: { token: 't', outcome: 'confirmed' } },
		{ file: 'attest-record', fn: 'confirmRecordByToken', body: { token: 't', outcome: 'accurate' } },
		{ file: 'countersign', fn: 'affirmClaimByToken', body: { token: 't', outcome: 'received' } },
		{ file: 'offer-respond', fn: 'respondToOffer', body: { token: 't', outcome: 'accept' } },
	] as const;

	async function loadRoute(file: string, fn: string, result: unknown, anchored = true) {
		vi.resetModules();
		const stamp = vi.fn(async () => ({ anchored }));
		const answer = vi.fn(async () => result);
		vi.doMock('@/lib/receivables/server/anchorNow', () => ({ anchorAnswerNow: stamp }));
		vi.doMock('@/lib/receivablesRegistry', () => ({
			[fn]: answer,
			readConfirmRequest: vi.fn(), readRecordRequest: vi.fn(), readCountersignRequest: vi.fn(),
		}));
		const route = await import(`../../src/pages/api/verify/receivables/${file}.ts`);
		return { route, stamp, answer };
	}
	const post = (route: any, body: unknown) =>
		route.POST({ request: new Request('https://x.test/', { method: 'POST', body: JSON.stringify(body) }) } as any);

	afterEach(() => {
		vi.doUnmock('@/lib/receivables/server/anchorNow');
		vi.doUnmock('@/lib/receivablesRegistry');
	});

	for (const r of ROUTES) {
		it(`${r.file}: stamps the saved answer and adds only "anchored" to the response`, async () => {
			const saved = { ok: true, attestationId: 'at-9', receivableId: RID };
			const { route, stamp } = await loadRoute(r.file, r.fn, saved);
			const res = await post(route, r.body);
			expect(res.status).toBe(200);
			expect(stamp).toHaveBeenCalledWith('at-9');
			expect(await res.json()).toEqual({ ...saved, anchored: true });
		});

		it(`${r.file}: a stamp that did not happen still returns the saved answer`, async () => {
			const saved = { ok: true, attestationId: 'at-9', receivableId: RID };
			const { route } = await loadRoute(r.file, r.fn, saved, false);
			const res = await post(route, r.body);
			expect(res.status).toBe(200);
			expect(await res.json()).toEqual({ ...saved, anchored: false });
		});

		it(`${r.file}: a refused answer stamps nothing`, async () => {
			const { route, stamp } = await loadRoute(r.file, r.fn, { ok: false, error: 'used' });
			const res = await post(route, r.body);
			expect(res.status).toBeGreaterThanOrEqual(400);
			expect(stamp).not.toHaveBeenCalled();
		});
	}
});
