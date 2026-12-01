import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReceivablesDbFake, type ReceivablesDbFake } from '../helpers/receivablesDbFake';
import { debtorRequestPath } from '../../src/lib/receivables/inviteRoute';

/**
 * /verify/confirm was a signed-in one-click "Yes, we owe this" form that POSTed role 'buyer' to
 * the attest endpoint. That role has been refused there since Oct 12, 2026 (403
 * role_requires_token, pinned in attestRoute.test.ts), so the form failed on every press. A
 * debtor's acknowledgment comes only through the single-use link that opens /verify/authenticate.
 *
 * These pins keep the shortcut from coming back: the page is a public explainer with no form and
 * no lookup, nothing links to it, nothing posts a buyer attestation, and a debtor's request link
 * can't be spent as an account invitation.
 */

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

function* sourceFiles(dir: string): Generator<string> {
	for (const name of readdirSync(join(ROOT, dir))) {
		const rel = `${dir}/${name}`;
		if (statSync(join(ROOT, rel)).isDirectory()) yield* sourceFiles(rel);
		else if (/\.(astro|ts|tsx|mjs|js)$/.test(name)) yield rel;
	}
}

describe('the retired /verify/confirm page', () => {
	const page = read('src/pages/verify/confirm.astro');

	it('has no form, no lookup and no session check', () => {
		for (const banned of ['<form', '<input', '<button', 'fetch(', 'requireTenantSession', 'getAuthSession', 'AccountMenu']) {
			expect(page, banned).not.toContain(banned);
		}
	});

	it('never reads or echoes the ?id= from old copied links', () => {
		expect(page).not.toContain('searchParams');
		expect(page).not.toContain('Astro.url');
	});

	it('takes its words from the copy module and keeps its stylesheet separate', () => {
		expect(page).toContain("from '@/lib/receivables/copy/confirmRetired'");
		expect(page).toContain("import '@/styles/confirm-retired.css'");
		expect(page).not.toContain('<style');
	});
});

describe('nothing sends people to the old form', () => {
	it('the account menu no longer lists it', () => {
		const menu = read('src/components/verify/AccountMenu.astro');
		expect(menu).not.toContain('/verify/confirm');
		expect(menu).not.toContain("'confirm'");
	});

	it('the Client Portal no longer copies a debtor link', () => {
		const client = read('src/pages/verify/client.astro');
		expect(client).not.toContain('/verify/confirm');
		expect(client).not.toContain('copy-buyer');
		expect(client).not.toContain('Send them the ID and ask them to confirm');
	});

	it('no page or script posts a buyer attestation to the attest endpoint', () => {
		const offenders: string[] = [];
		for (const dir of ['src/pages', 'src/components', 'src/lib', 'src/scripts']) {
			for (const f of sourceFiles(dir)) {
				const src = read(f);
				const re = /receivables\/attest['"`]/g;
				let m: RegExpExecArray | null;
				while ((m = re.exec(src))) {
					if (/role\s*:\s*['"`]buyer['"`]/.test(src.slice(m.index, m.index + 600))) offenders.push(f);
				}
			}
		}
		expect(offenders).toEqual([]);
	});
});

describe('debtorRequestPath', () => {
	it('sends a debtor request on one receivable to the answer page', () => {
		expect(debtorRequestPath({ ok: true, role: 'buyer', receivableId: 'r1' }, 'a b')).toBe('/verify/authenticate?token=a%20b');
	});

	it('leaves real invitations, unbound buyer invites and bad tokens alone', () => {
		expect(debtorRequestPath({ ok: true, role: 'financier', receivableId: 'r1' }, 't')).toBeNull();
		expect(debtorRequestPath({ ok: true, role: 'borrower', receivableId: 'r1' }, 't')).toBeNull();
		expect(debtorRequestPath({ ok: true, role: 'buyer', receivableId: null }, 't')).toBeNull();
		expect(debtorRequestPath({ ok: false }, 't')).toBeNull();
		expect(debtorRequestPath({ ok: true, role: 'buyer', receivableId: 'r1' }, '')).toBeNull();
	});

	it('runs before the invitation page offers to accept anything', () => {
		const invite = read('src/pages/verify/invite.astro');
		const redirect = invite.indexOf('if (debtorPath) return Astro.redirect(debtorPath');
		expect(redirect).toBeGreaterThan(-1);
		expect(redirect).toBeLessThan(invite.indexOf('requireTenantSession(Astro.request)'));
	});
});

// ── acceptInvite refuses a debtor's request link ──────────────────────────────

const holder = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({
	db: { execute: (s: any) => holder.db.execute(s), batch: (s: any) => holder.db.batch(s) },
}));

const OWNER = 'tenant-owner';
const SIGNED_IN = 'tenant-someone';
const RID = 'c0'.repeat(32);
const FAR = '2099-01-01 00:00:00';
let fake: ReceivablesDbFake;
let reg: typeof import('../../src/lib/receivablesRegistry');

function seedInvite(token: string, over: Record<string, unknown> = {}) {
	return fake.seed('receivable_invites', {
		token, receivable_id: RID, from_tenant: OWNER, role: 'buyer', label: null, email: 'ap@debtor.test',
		expires_at: FAR, accepted_at: null, accepted_by: null, revoked_at: null,
		claim_id: null, offer_id: null, created_at: '2026-09-04 10:00:00',
		...over,
	});
}

describe('acceptInvite and a debtor request link', () => {
	beforeEach(async () => {
		vi.resetModules();
		fake = createReceivablesDbFake();
		holder.db = fake;
		reg = await import('../../src/lib/receivablesRegistry');
	});
	afterEach(() => { vi.restoreAllMocks(); });

	it('refuses it and spends nothing, so the debtor can still answer', async () => {
		fake.seed('receivables', {
			id: RID, tenant_id: OWNER, supplier: 'Acme Supplies Ltd', buyer: 'Bigco Plc', invoice_no: 'INV-0042',
			face: 1000, currency: 'USD', terms: null, due_date: '2026-12-01', acknowledged_at: null,
			rtype: 'invoice', payment_method: null, details_json: null, is_test: false,
			manifest_json: '{}', signature_json: null, digest: 'd'.repeat(64), anchor_json: null,
			settled_at: null, settlement_json: null, settlement_digest: null,
			created_at: '2026-09-01 10:00:00', updated_at: null,
		});
		seedInvite('tok-debtor');
		expect(await reg.acceptInvite('tok-debtor', SIGNED_IN)).toEqual({ ok: false, error: 'not_an_invitation' });
		const row = fake.rows('receivable_invites').find((r) => r.token === 'tok-debtor')!;
		expect(row.accepted_at).toBeNull();
		expect(fake.rows('receivable_access')).toEqual([]);
		expect(await reg.readConfirmRequest('tok-debtor')).toMatchObject({ ok: true });
	});

	it('still accepts a real invitation onto a receivable', async () => {
		seedInvite('tok-financier', { role: 'financier' });
		expect(await reg.acceptInvite('tok-financier', SIGNED_IN)).toEqual({ ok: true, role: 'financier', receivableId: RID });
	});
});
