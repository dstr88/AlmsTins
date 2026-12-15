import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * GET /api/verify/receivables/lookup: the second financier's public check.
 *
 * Characterization first. These assertions were written and run green against the original
 * route (its own json() helper and its own never-evicting Map limiter) before the route moved
 * onto src/lib/http/publicApi.ts. Every error body, status and the JSON content type must stay
 * exactly as they were; the swap may only ADD headers (no-store, Retry-After, Allow), and must
 * never add CORS. The registry is mocked: this suite is about the route's own contract.
 */

const reg = vi.hoisted(() => ({
	status: vi.fn<(id: string) => Promise<any>>(),
	own: vi.fn<(id: string, tenant: string | null | undefined) => Promise<string | null>>(),
	owns: vi.fn<(id: string, tenant: string | null | undefined) => Promise<{ receivable: boolean; claimIds: string[]; answerIds?: string[] }>>(),
	session: null as null | { tenantId: string; isDemo?: boolean },
}));
vi.mock('@/lib/receivablesRegistry', () => ({
	getReceivableStatus: (id: string) => reg.status(id),
	ownTransportDocNumber: (id: string, tenant: string | null | undefined) => reg.own(id, tenant),
	viewerOwnership: (id: string, tenant: string | null | undefined) => reg.owns(id, tenant),
}));
// The owner's own copy of a transport document number (session read, never required).
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => reg.session }));
// S3: a lookup nudges the fingerprint backfill. Replaced here; this suite pins the route's contract.
const kicks = vi.hoisted(() => ({ n: 0 }));
vi.mock('@/lib/receivables/server/fingerprintBackfill', () => ({
	kickFingerprintBackfill: () => { kicks.n++; },
	backfillWithin: async () => ({ fingerprints: 'off' }),
}));

import { GET, POST } from '../../src/pages/api/verify/receivables/lookup';

const ID = 'ab'.repeat(32);

/** A distinct client per test, so one test's hits never spend another test's budget. */
let ipSeq = 0;
const nextIp = () => `198.51.100.${++ipSeq}`;

const call = async (id: string | null, ip = nextIp()) => {
	const url = new URL('https://almstins.com/api/verify/receivables/lookup');
	if (id !== null) url.searchParams.set('id', id);
	// Production sits behind Render's Cloudflare, which sets cf-connecting-ip and also makes
	// it the socket's clientAddress for the route. Both carry the same client here.
	const request = new Request(url, { headers: { 'cf-connecting-ip': ip } });
	const res: Response = await (GET as any)({ request, url, clientAddress: ip });
	return { res, body: await res.json() };
};

beforeEach(() => {
	reg.status.mockReset().mockResolvedValue(null);
	reg.own.mockReset().mockResolvedValue(null);
	reg.owns.mockReset().mockResolvedValue({ receivable: false, claimIds: [] });
	reg.session = null;
});

describe('lookup: owner marks (who may release a claim or mark the receivable settled)', () => {
	const STATUS = {
		id: ID, supplier: 'Acme Supplies Ltd', settled: false, details: null,
		claims: [{ id: 'claim-a', financier: 'First Lender', status: 'active' }, { id: 'claim-b', financier: 'Second Lender', status: 'active' }],
	};

	it('a signed-out caller gets the public view: no mark, and ownership is never read', async () => {
		reg.status.mockResolvedValue(STATUS);
		const { body } = await call(ID);
		expect(body).toEqual({ ok: true, found: true, receivable: { ...STATUS, limited: true } });
		expect(JSON.stringify(body)).not.toContain('yours');
		expect(reg.owns).not.toHaveBeenCalled();
	});

	it('a signed-in stranger is asked about under their own tenant and gets no mark', async () => {
		reg.session = { tenantId: 'tenant-stranger' };
		reg.status.mockResolvedValue(STATUS);
		const { body } = await call(ID);
		expect(reg.owns).toHaveBeenCalledWith(ID, 'tenant-stranger');
		expect(body).toEqual({ ok: true, found: true, receivable: { ...STATUS, limited: true } });
	});

	it('the account that recorded the receivable gets yours on the receivable, and on no claim', async () => {
		reg.session = { tenantId: 'tenant-client' };
		reg.owns.mockResolvedValue({ receivable: true, claimIds: [] });
		reg.status.mockResolvedValue(STATUS);
		const { body } = await call(ID);
		expect(body.receivable.yours).toBe(true);
		expect(body.receivable.claims).toEqual(STATUS.claims);
	});

	it('a lender gets yours on its own claim only: never on the receivable or on another lender\'s claim', async () => {
		reg.session = { tenantId: 'tenant-first-lender' };
		reg.owns.mockResolvedValue({ receivable: false, claimIds: ['claim-a'] });
		reg.status.mockResolvedValue(STATUS);
		const { body } = await call(ID);
		expect(body.receivable).not.toHaveProperty('yours');
		expect(body.receivable.claims).toEqual([{ ...STATUS.claims[0], yours: true }, STATUS.claims[1]]);
	});

	it('a demo session is read-only on every write route, so it is never marked; it still reads its own records whole', async () => {
		reg.session = { tenantId: 'demo-tenant', isDemo: true };
		reg.owns.mockResolvedValue({ receivable: true, claimIds: ['claim-a', 'claim-b'] });
		reg.status.mockResolvedValue(STATUS);
		const { body } = await call(ID);
		expect(reg.owns).toHaveBeenCalledWith(ID, 'demo-tenant');
		expect(body).toEqual({ ok: true, found: true, receivable: STATUS });
	});

	it('the tenant ID is compared on the server and never sent back', async () => {
		reg.session = { tenantId: 'tenant-first-lender' };
		reg.owns.mockResolvedValue({ receivable: true, claimIds: ['claim-a'] });
		reg.status.mockResolvedValue(STATUS);
		const { body } = await call(ID);
		expect(JSON.stringify(body)).not.toMatch(/tenant/i);
	});

	it('the owner of a record with a transport document number gets both the mark and their own copy', async () => {
		reg.session = { tenantId: 'tenant-client' };
		reg.owns.mockResolvedValue({ receivable: true, claimIds: [] });
		reg.own.mockResolvedValue('MAEU 0123-456');
		reg.status.mockResolvedValue({ ...STATUS, details: { transportDoc: { answer: 'number', type: 'bill_of_lading', commitment: { kid: 'tdc1-abcdefabcdef', mac: 'c'.repeat(64) } } } });
		const { body } = await call(ID);
		expect(body.receivable.yours).toBe(true);
		expect(body.receivable.transportDocNumber).toBe('MAEU 0123-456');
	});
});

describe('lookup: the public view (how much of the record a caller gets)', () => {
	const FULL = {
		id: ID, supplier: 'Acme Supplies Ltd', buyer: 'Bigco Plc', invoiceNo: 'INV-7001', terms: 'Net 30', settled: false,
		details: { buyerRef: 'PO-7781', goods: '400 bags of cocoa', paymentInstructions: 'Pay to account 12345678', invoiceDate: '2026-01-01', extra: [{ label: 'Incoterm', value: 'FOB' }] },
		claims: [{ id: 'claim-a', financier: 'First Lender', status: 'active', affirmed: true, affirmedBy: 'Chris Example' }],
		attestations: [{ id: 'a1', role: 'buyer', label: 'Bigco Plc', class: 'consent', statement: 'Confirms invoice INV-7001 for USD 1,000.00. Their reference: PO-7781. Affirms: amount correct. Answered by Pat Example (Accounts payable) via a single-use link.' }],
	};
	const SECRETS = /12345678|cocoa|Net 30|Incoterm|Chris Example|Pat Example|Accounts payable/;

	const expectPublic = (body: any) => {
		expect(body.receivable.limited).toBe(true);
		expect(JSON.stringify(body)).not.toMatch(SECRETS);
		expect(body.receivable.details).toEqual({ buyerRef: 'PO-7781' });
		expect(body.receivable.terms).toBeNull();
		expect(body.receivable.claims[0]).toEqual({ ...FULL.claims[0], affirmedBy: null });
		expect(body.receivable.attestations[0].statement).toBe('Confirms invoice INV-7001 for USD 1,000.00. Their reference: PO-7781. Affirms: amount correct. Answered through a single-use link.');
		expect(body.receivable.attestations[0].answererWithheld).toBe(true);
		// What a lender needs to recognize the invoice stays.
		expect(body.receivable).toMatchObject({ supplier: 'Acme Supplies Ltd', buyer: 'Bigco Plc', invoiceNo: 'INV-7001' });
	};

	it('signed out: the public view', async () => {
		reg.status.mockResolvedValue(FULL);
		expectPublic((await call(ID)).body);
	});

	it('signed in, but neither the recorder nor a lender with a claim: the public view', async () => {
		reg.session = { tenantId: 'tenant-stranger' };
		reg.status.mockResolvedValue(FULL);
		expectPublic((await call(ID)).body);
	});

	it('a signed-in caller whose ownership read failed is treated as a stranger', async () => {
		reg.session = { tenantId: 'tenant-client' };
		reg.owns.mockResolvedValue({ receivable: false, claimIds: [] }); // what viewerOwnership answers on a database error
		reg.status.mockResolvedValue(FULL);
		expectPublic((await call(ID)).body);
	});

	it('a lender who asked for an answer, and has no claim yet, reads who gave that answer and the public view of the rest', async () => {
		reg.session = { tenantId: 'tenant-asking-lender' };
		reg.owns.mockResolvedValue({ receivable: false, claimIds: [], answerIds: ['a1'] });
		reg.status.mockResolvedValue(FULL);
		const { body } = await call(ID);
		expect(body.receivable.attestations[0]).toEqual(FULL.attestations[0]);
		expect(body.receivable.limited).toBe(true);
		expect(body.receivable.details).toEqual({ buyerRef: 'PO-7781' });
		expect(JSON.stringify(body)).not.toMatch(/12345678|cocoa|Net 30|Incoterm|Chris Example/);
	});

	describe('an accepted offer', () => {
		const ACCEPTED = 'Accepts financing of USD 600.00 from First Lender against invoice INV-7001. Charge: 3% of face deducted upfront. Terms: with recourse, initialled "CE". Repayment: the debtor pays us direct on the due date. Accepted by Chris Example (Owner) via a single-use link, before funds were advanced.';
		const WITH_OFFER = { ...FULL, attestations: [{ id: 'acc1', role: 'supplier', label: 'Acme Supplies Ltd', class: 'consent', statement: ACCEPTED }] };
		const PUBLIC = 'Accepts financing of USD 600.00 from First Lender against invoice INV-7001. Terms: with recourse. Accepted through a single-use link, before funds were advanced.';

		it('signed out, and signed in as a stranger: no charge, no repayment wording, no initials, no name', async () => {
			for (const session of [null, { tenantId: 'tenant-stranger' }]) {
				reg.session = session;
				reg.status.mockResolvedValue(WITH_OFFER);
				const { body } = await call(ID);
				expect(body.receivable.attestations[0].statement).toBe(PUBLIC);
				expect(JSON.stringify(body)).not.toMatch(/3% of face|pays us direct|Charge|Repayment|"CE"|Chris Example/);
			}
		});

		it('the lender who made the offer reads it whole, before any claim', async () => {
			reg.session = { tenantId: 'tenant-offering-lender' };
			reg.owns.mockResolvedValue({ receivable: false, claimIds: [], answerIds: ['acc1'] });
			reg.status.mockResolvedValue(WITH_OFFER);
			const { body } = await call(ID);
			expect(body.receivable.attestations[0].statement).toBe(ACCEPTED);
			expect(body.receivable.limited).toBe(true);
		});

		it('the account that recorded the receivable, and a lender with a claim, read it whole', async () => {
			for (const own of [{ receivable: true, claimIds: [] }, { receivable: false, claimIds: ['claim-a'] }]) {
				reg.session = { tenantId: 'tenant-insider' };
				reg.owns.mockResolvedValue(own);
				reg.status.mockResolvedValue(WITH_OFFER);
				const { body } = await call(ID);
				expect(body.receivable.attestations[0].statement).toBe(ACCEPTED);
			}
		});
	});

	it('the account that recorded it gets the whole record', async () => {
		reg.session = { tenantId: 'tenant-client' };
		reg.owns.mockResolvedValue({ receivable: true, claimIds: [] });
		reg.status.mockResolvedValue(FULL);
		const { body } = await call(ID);
		expect(body.receivable).toEqual({ ...FULL, yours: true });
		expect(body.receivable).not.toHaveProperty('limited');
	});

	it('the account that recorded it still gets the payment instructions when it also holds a claim', async () => {
		reg.session = { tenantId: 'tenant-client' };
		reg.owns.mockResolvedValue({ receivable: true, claimIds: ['claim-a'] });
		reg.status.mockResolvedValue(FULL);
		const { body } = await call(ID);
		expect(body.receivable.details.paymentInstructions).toBe('Pay to account 12345678');
	});

	it('a lender with a claim on it gets the whole record except the payment instructions', async () => {
		reg.session = { tenantId: 'tenant-first-lender' };
		reg.owns.mockResolvedValue({ receivable: false, claimIds: ['claim-a'] });
		reg.status.mockResolvedValue(FULL);
		const { body } = await call(ID);
		const { paymentInstructions: _left, ...kept } = FULL.details;
		expect(body.receivable).toEqual({ ...FULL, details: kept, claims: [{ ...FULL.claims[0], yours: true }] });
		expect(body.receivable).not.toHaveProperty('limited');
		expect(JSON.stringify(body)).not.toMatch(/12345678/);
	});

	it('a claim of any size never opens the payment instructions, demo sessions included', async () => {
		for (const session of [{ tenantId: 'tenant-second-lender' }, { tenantId: 'demo-tenant', isDemo: true }]) {
			reg.session = session;
			reg.owns.mockResolvedValue({ receivable: false, claimIds: ['claim-tiny'], answerIds: ['a1'] });
			reg.status.mockResolvedValue({ ...FULL, claims: [...FULL.claims, { id: 'claim-tiny', financier: 'Second Lender', amount: 1, status: 'active' }] });
			const { body } = await call(ID);
			expect(body.receivable.details).not.toHaveProperty('paymentInstructions');
			expect(body.receivable.details.goods).toBe('400 bags of cocoa');
			expect(JSON.stringify(body)).not.toMatch(/12345678/);
		}
	});

	it('nobody but the recorder gets the transport document number, whichever view they get', async () => {
		const withDoc = { ...FULL, details: { ...FULL.details, transportDoc: { answer: 'number', type: 'bill_of_lading', commitment: { kid: 'tdc1-abcdefabcdef', mac: 'c'.repeat(64) } } } };
		reg.status.mockResolvedValue(withDoc);
		const { body } = await call(ID);
		expect(body.receivable).not.toHaveProperty('transportDocNumber');
		expect(body.receivable.details.transportDoc).toEqual(withDoc.details.transportDoc);
		expect(body.receivable.limited).toBe(true);
	});
});

describe('lookup: the transport document number', () => {
	const COMMIT = { answer: 'number', type: 'bill_of_lading', commitment: { kid: 'tdc1-abcdefabcdef', mac: 'c'.repeat(64) } };
	const withDoc = (transportDoc: unknown) => ({ id: ID, details: { buyerRef: 'PO-1', transportDoc } });

	it('anyone but the owner gets the commitment only, never a transportDocNumber', async () => {
		reg.status.mockResolvedValue(withDoc(COMMIT));
		const { body } = await call(ID);
		expect(body.receivable.details.transportDoc).toEqual(COMMIT);
		expect(body.receivable).not.toHaveProperty('transportDocNumber');
		expect(reg.own).toHaveBeenCalledWith(ID, undefined);
	});

	it('the owner also gets their own copy', async () => {
		reg.session = { tenantId: 'owner-tenant' };
		reg.own.mockResolvedValue('MAEU 0123-456');
		reg.status.mockResolvedValue(withDoc(COMMIT));
		const { body } = await call(ID);
		expect(body.receivable.transportDocNumber).toBe('MAEU 0123-456');
		expect(reg.own).toHaveBeenCalledWith(ID, 'owner-tenant');
	});

	it('"none" and "not known yet" carry no number, so the owner copy is never read', async () => {
		for (const answer of ['none', 'not_known']) {
			reg.status.mockResolvedValue(withDoc({ answer }));
			const { body } = await call(ID);
			expect(body.receivable.details.transportDoc).toEqual({ answer });
		}
		expect(reg.own).not.toHaveBeenCalled();
	});
});

describe('lookup: error bodies are pinned', () => {
	it('400 with the exact message when the ID is missing', async () => {
		const { res, body } = await call(null);
		expect(res.status).toBe(400);
		expect(body).toEqual({ ok: false, error: 'A valid receivable ID (64 hex chars) is required.' });
		expect(reg.status).not.toHaveBeenCalled();
	});

	it('400 with the exact message when the ID is not 64 hex characters', async () => {
		for (const bad of ['abc', 'g'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), ` ${ID}`]) {
			const { res, body } = await call(bad);
			expect(res.status).toBe(400);
			expect(body).toEqual({ ok: false, error: 'A valid receivable ID (64 hex chars) is required.' });
		}
		expect(reg.status).not.toHaveBeenCalled();
	});

	it('429 with the exact message once a client passes 30 lookups a minute', async () => {
		const ip = nextIp();
		for (let i = 0; i < 30; i++) {
			const { res } = await call(ID, ip);
			expect(res.status).toBe(200);
		}
		const { res, body } = await call(ID, ip);
		expect(res.status).toBe(429);
		expect(body).toEqual({ ok: false, error: 'Too many requests.' });
	});

	it('a second client keeps its own budget', async () => {
		const ip = nextIp();
		for (let i = 0; i < 31; i++) await call(ID, ip);
		const { res } = await call(ID, nextIp());
		expect(res.status).toBe(200);
	});

	it('500 lookup_failed when the registry throws, and never echoes the error', async () => {
		reg.status.mockRejectedValue(new Error('connection refused at 10.0.0.5'));
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { res, body } = await call(ID);
		spy.mockRestore();
		expect(res.status).toBe(500);
		expect(body).toEqual({ ok: false, error: 'lookup_failed' });
	});

	it('POST answers 405 with the exact message', async () => {
		const res: Response = await (POST as any)({ request: new Request('https://almstins.com/api/verify/receivables/lookup', { method: 'POST' }) });
		expect(res.status).toBe(405);
		expect(await res.json()).toEqual({ ok: false, error: 'Method not allowed' });
		expect(res.headers.get('content-type')).toBe('application/json');
		expect(res.headers.get('access-control-allow-origin')).toBeNull();
	});
});

describe('lookup: answers', () => {
	it('found: false for an unknown ID, queried lowercase', async () => {
		const { res, body } = await call(ID.toUpperCase());
		expect(res.status).toBe(200);
		expect(body).toEqual({ ok: true, found: false, receivable: null });
		expect(reg.status).toHaveBeenCalledWith(ID);
	});

	// A caller with no session gets the public view: the registry's status with `limited: true`
	// added and the left-out fields trimmed (the public-view suite above). A status that carries
	// none of those fields comes back otherwise unchanged.
	it('found: true carries the registry status, marked as the public view', async () => {
		const receivable = { id: ID, supplier: 'Acme', claims: [], attestations: [] };
		reg.status.mockResolvedValue(receivable);
		const { res, body } = await call(ID);
		expect(res.status).toBe(200);
		expect(body).toEqual({ ok: true, found: true, receivable: { ...receivable, limited: true } });
	});

	it('found: true carries it whole for the account that recorded it', async () => {
		const receivable = { id: ID, supplier: 'Acme', claims: [], attestations: [] };
		reg.session = { tenantId: 'owner-tenant' };
		reg.owns.mockResolvedValue({ receivable: true, claimIds: [] });
		reg.status.mockResolvedValue(receivable);
		const { body } = await call(ID);
		expect(body).toEqual({ ok: true, found: true, receivable: { ...receivable, yours: true } });
	});

	// S2: the withdrawn keys are the registry's; the route passes them through as they come.
	// The end-to-end shape is pinned in lookupWithdrawn.test.ts.
	it('found: true passes a withdrawn record through, additive keys included', async () => {
		const receivable = { id: ID, supplier: 'Acme', claims: [{ id: 'c1' }], attestations: [], lifecycle: 'financed', withdrawn: true, withdrawnAt: '2026-10-12 09:30:00' };
		reg.status.mockResolvedValue(receivable);
		const { res, body } = await call(ID);
		expect(res.status).toBe(200);
		expect(body).toEqual({ ok: true, found: true, receivable: { ...receivable, limited: true } });
	});
});

describe('lookup: headers', () => {
	it('every answer is JSON and carries no CORS header', async () => {
		const answers: Response[] = [];
		answers.push((await call(null)).res);
		answers.push((await call(ID)).res);
		reg.status.mockRejectedValue(new Error('x'));
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		answers.push((await call(ID)).res);
		spy.mockRestore();
		for (const res of answers) {
			expect(res.headers.get('content-type')).toBe('application/json');
			expect(res.headers.get('access-control-allow-origin')).toBeNull();
		}
	});
});

/**
 * Added with the swap to publicApi.ts. Everything above is unchanged from the characterization;
 * these pin what the swap added: headers only (no-store, Retry-After, Allow), and the limiter
 * bucket, which now follows the trusted client address (clientIpKey) instead of the socket.
 */
describe('lookup: after the publicApi swap (additive only)', () => {
	it('every answer is no-store', async () => {
		expect((await call(null)).res.headers.get('cache-control')).toBe('no-store');
		expect((await call(ID)).res.headers.get('cache-control')).toBe('no-store');
		const res: Response = await (POST as any)({ request: new Request('https://almstins.com/x', { method: 'POST' }) });
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(res.headers.get('allow')).toBe('GET');
	});

	it('429 says when to come back', async () => {
		const ip = nextIp();
		for (let i = 0; i < 30; i++) await call(ID, ip);
		const { res } = await call(ID, ip);
		expect(res.status).toBe(429);
		expect(res.headers.get('retry-after')).toBe('60');
		expect(res.headers.get('access-control-allow-origin')).toBeNull();
	});

	it('the bucket is the client Cloudflare names, not the socket address', async () => {
		const url = new URL('https://almstins.com/api/verify/receivables/lookup');
		url.searchParams.set('id', ID);
		const hit = async (clientIp: string) => {
			const request = new Request(url, { headers: { 'cf-connecting-ip': clientIp } });
			return ((await (GET as any)({ request, url, clientAddress: '10.0.0.1' })) as Response).status;
		};
		const a = nextIp();
		for (let i = 0; i < 30; i++) expect(await hit(a)).toBe(200);
		expect(await hit(a)).toBe(429);
		// Same proxy socket, a different real client: its own budget.
		expect(await hit(nextIp())).toBe(200);
	});

	it('an IPv6 client is bucketed by its /64', async () => {
		const prefix = `2001:db8:${(++ipSeq).toString(16)}:1`;
		for (let i = 0; i < 30; i++) expect((await call(ID, `${prefix}::${(i + 1).toString(16)}`)).res.status).toBe(200);
		expect((await call(ID, `${prefix}::ffff`)).res.status).toBe(429);
	});
});

describe('lookup: the fingerprint backfill nudge (S3)', () => {
	it('fires on an admitted lookup, never on a 400 or a 429', async () => {
		kicks.n = 0;
		await call(null);
		await call('abc');
		expect(kicks.n).toBe(0);
		const ip = nextIp();
		for (let i = 0; i < 30; i++) await call(ID, ip);
		expect(kicks.n).toBe(30);
		const { res } = await call(ID, ip);
		expect(res.status).toBe(429);
		expect(kicks.n).toBe(30);
	});
});
