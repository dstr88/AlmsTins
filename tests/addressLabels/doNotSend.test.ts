import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The "Do not send" mark on a saved address (Dec 4, 2026): the column and its migration mirror,
 * the exact-match lookup the checker uses, the labels API (GET returns the mark, POST keeps it
 * when a save leaves it out, PATCH toggles it for the owner only) and the copy rules. An in-memory
 * stand-in for the database; no network. Every address and label is invented.
 */

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
	tenant: 'tenant-a' as string | null,
	columnReady: true,
	labels: [] as Row[],
	ddl: [] as string[],
	present: false,
}));

vi.mock('@/lib/db', () => ({
	db: {
		execute: async (stmt: { sql: string; args?: unknown[] }) => {
			const sql = stmt.sql.replace(/\s+/g, ' ').trim();
			const a = stmt.args ?? [];
			if (/information_schema\.columns/i.test(sql)) return { rows: state.present ? [{ column_name: 'do_not_send' }] : [] };
			if (/^SELECT id, address, label, source, category, chain, notes, phone_number, created_at(, do_not_send)? FROM address_labels WHERE tenant_id = \? ORDER BY/i.test(sql)) {
				const withMark = /do_not_send/.test(sql);
				return { rows: state.labels.filter((l) => l.tenant_id === a[0]).map((l) => pick(l, withMark)) };
			}
			if (/^SELECT address, label, source FROM address_labels WHERE tenant_id = \?/i.test(sql)) return { rows: state.labels.filter((l) => l.tenant_id === a[0]) };
			if (/^SELECT id FROM address_labels WHERE tenant_id = \? AND lower\(address\) = lower\(\?\)/i.test(sql)) {
				return { rows: state.labels.filter((l) => l.tenant_id === a[0] && String(l.address).toLowerCase() === String(a[1]).toLowerCase() && String(l.phone_number ?? '') === a[2]) };
			}
			if (/^UPDATE address_labels SET address = \?/i.test(sql)) {
				const setsMark = /do_not_send = \?/.test(sql);
				const [address, label, source, category, chain, notes, phone] = a;
				const mark = setsMark ? a[7] : undefined;
				const id = a[a.length - 2], tenant = a[a.length - 1];
				for (const l of state.labels) if (l.id === id && l.tenant_id === tenant) Object.assign(l, { address, label, source, category, chain, notes, phone_number: phone }, setsMark ? { do_not_send: mark } : {});
				return { rows: [] };
			}
			if (/^INSERT INTO address_labels/i.test(sql)) {
				const [id, tenant_id, address, label, source, category, chain, notes, phone_number, mark] = a;
				state.labels.push({ id, tenant_id, address, label, source, category, chain, notes, phone_number, created_at: '2026-12-04T00:00:00Z', do_not_send: /do_not_send/.test(sql) ? mark : 0 });
				return { rows: [] };
			}
			if (/^SELECT id, address, label, source, category, chain, notes, phone_number, created_at(, do_not_send)? FROM address_labels WHERE tenant_id = \? AND address = \?/i.test(sql)) {
				const withMark = /do_not_send/.test(sql);
				return { rows: state.labels.filter((l) => l.tenant_id === a[0] && l.address === a[1]).map((l) => pick(l, withMark)) };
			}
			if (/^UPDATE address_labels SET do_not_send = \?/i.test(sql)) {
				const row = state.labels.find((l) => l.id === a[1] && l.tenant_id === a[2]);
				if (!row) return { rows: [] };
				row.do_not_send = a[0];
				return { rows: [pick(row, true)] };
			}
			throw new Error(`unexpected sql in test: ${sql.slice(0, 90)}`);
		},
		batch: async (stmts: { sql: string }[]) => {
			for (const s of stmts) state.ddl.push(s.sql);
			return [];
		},
	},
}));
vi.mock('@/lib/requireTenantSession', () => ({
	requireTenantSession: async () => (state.tenant ? { tenantId: state.tenant, isDemo: false } : null),
}));
vi.mock('@/lib/quarantine', () => ({ clearQuarantineMark: async () => {}, savedEntriesOf: async () => [] }));
vi.mock('@/lib/addressLabels/server/doNotSendColumn', async (importActual) => {
	const actual = await importActual<typeof import('@/lib/addressLabels/server/doNotSendColumn')>();
	return {
		...actual,
		ensureDoNotSendColumn: async () => {
			if (!state.columnReady) throw new Error('lock timeout');
		},
	};
});

function pick(l: Row, withMark: boolean): Row {
	const { tenant_id: _t, ...rest } = l;
	if (!withMark) delete rest.do_not_send;
	return rest;
}

import { findDoNotSend, isMarkedDoNotSend } from '@/lib/addressLabels/doNotSend';
import { DO_NOT_SEND_DDL } from '@/lib/addressLabels/server/doNotSendColumn';
import { loadAddressBook } from '@/lib/addressLabels/server/addressBook';
import { GET, POST, PATCH } from '@/pages/api/address-labels';
import { getDoNotSend } from '@/i18n/components/doNotSend';

const LTC = 'ltc1qinventedpayoutwallet0000000000000000xyz';
const LTC_OTHER = 'ltc1qinventeddepositaddress00000000000000abc';
const BASE58 = 'MBxWnvJdPkSsTzeQaHuxRtFk6CbYm9cZpA'; // invented, base58 alphabet only

function call(handler: unknown, method: string, body?: unknown) {
	const request = new Request('http://localhost/api/address-labels', {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return (handler as (ctx: { request: Request }) => Promise<Response>)({ request });
}

beforeEach(() => {
	state.tenant = 'tenant-a';
	state.columnReady = true;
	state.ddl = [];
	state.present = false;
	state.labels = [
		{ id: 'l1', tenant_id: 'tenant-a', address: LTC, label: 'Invented payout wallet', source: 'user', category: 'exchange', chain: 'litecoin', notes: null, phone_number: null, created_at: '2026-12-01T00:00:00Z', do_not_send: 1 },
		{ id: 'l2', tenant_id: 'tenant-a', address: LTC_OTHER, label: 'Invented deposit', source: 'user', category: 'exchange', chain: 'litecoin', notes: null, phone_number: null, created_at: '2026-12-02T00:00:00Z', do_not_send: 0 },
		{ id: 'l3', tenant_id: 'tenant-b', address: BASE58, label: 'Someone else', source: 'user', category: 'counterparty', chain: null, notes: null, phone_number: null, created_at: '2026-12-03T00:00:00Z', do_not_send: 0 },
	];
});

describe('the do_not_send column', () => {
	it('migration 0084 holds the same statement the server runs', () => {
		const sql = readFileSync(join(process.cwd(), 'migrations-pg/0084_address_label_do_not_send.sql'), 'utf8');
		const statements = sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
		expect(statements).toEqual([DO_NOT_SEND_DDL]);
	});

	it('the real ensure looks first, then alters under a lock timeout, once', async () => {
		const real = await vi.importActual<typeof import('@/lib/addressLabels/server/doNotSendColumn')>('@/lib/addressLabels/server/doNotSendColumn');
		await real.ensureDoNotSendColumn();
		await real.ensureDoNotSendColumn();
		expect(state.ddl).toEqual(["SET LOCAL lock_timeout = '2s'", DO_NOT_SEND_DDL]);
	});
});

describe('isMarkedDoNotSend and findDoNotSend', () => {
	it('reads the stored forms of true and nothing else', () => {
		for (const v of [true, 1, '1', 't']) expect(isMarkedDoNotSend(v)).toBe(true);
		for (const v of [false, 0, '0', 'f', null, undefined, 'true ', 2]) expect(isMarkedDoNotSend(v)).toBe(false);
	});

	const book = [
		{ address: LTC, label: 'Marked', doNotSend: true },
		{ address: LTC_OTHER, label: 'Not marked', doNotSend: false },
		{ address: BASE58, label: 'Marked base58', doNotSend: true },
	];

	it('finds a marked address, ignoring case for bech32', () => {
		expect(findDoNotSend(LTC, book)?.label).toBe('Marked');
		expect(findDoNotSend(LTC.toUpperCase(), book)?.label).toBe('Marked');
		expect(findDoNotSend(`  ${LTC}  `.trim(), book)?.label).toBe('Marked');
	});

	it('ignores an unmarked entry, a look-alike, and base58 in another case', () => {
		expect(findDoNotSend(LTC_OTHER, book)).toBeNull();
		expect(findDoNotSend(LTC.slice(0, -1) + 'q', book)).toBeNull();
		expect(findDoNotSend(BASE58, book)?.label).toBe('Marked base58');
		expect(findDoNotSend(BASE58.toLowerCase(), book)).toBeNull();
		expect(findDoNotSend('', book)).toBeNull();
	});
});

describe('/api/address-labels and the mark', () => {
	it('GET returns the mark as a boolean, for this account only', async () => {
		const res = await call(GET, 'GET');
		const rows = await res.json();
		expect(rows.map((r: Row) => [r.id, r.do_not_send])).toEqual([['l1', true], ['l2', false]]);
	});

	it('GET still answers, unmarked, when the column cannot be added', async () => {
		state.columnReady = false;
		const rows = await (await call(GET, 'GET')).json();
		expect(rows.map((r: Row) => r.do_not_send)).toEqual([false, false]);
	});

	it('POST with doNotSend saves the mark on a new address', async () => {
		const res = await call(POST, 'POST', { address: 'ltc1qinventednewaddress000000000000000000zzz', label: 'New', category: 'exchange', doNotSend: true });
		expect(res.status).toBe(201);
		expect((await res.json()).do_not_send).toBe(true);
	});

	it('POST without doNotSend keeps an existing mark; doNotSend false takes it off', async () => {
		const kept = await (await call(POST, 'POST', { address: LTC, label: 'Renamed', category: 'exchange', confirmLookalike: true })).json();
		expect(kept.label).toBe('Renamed');
		expect(kept.do_not_send).toBe(true);
		expect(kept.category).toBe('exchange');
		const cleared = await (await call(POST, 'POST', { address: LTC, label: 'Renamed', category: 'exchange', doNotSend: false, confirmLookalike: true })).json();
		expect(cleared.do_not_send).toBe(false);
	});

	it('PATCH marks and unmarks, keeping the category', async () => {
		const on = await call(PATCH, 'PATCH', { id: 'l2', doNotSend: true });
		expect(on.status).toBe(200);
		const row = await on.json();
		expect(row.do_not_send).toBe(true);
		expect(row.category).toBe('exchange');
		const off = await (await call(PATCH, 'PATCH', { id: 'l2', doNotSend: false })).json();
		expect(off.do_not_send).toBe(false);
	});

	it('PATCH refuses a bad body, another account’s row, a signed-out caller and a missing column', async () => {
		expect((await call(PATCH, 'PATCH', { id: 'l2' })).status).toBe(400);
		expect((await call(PATCH, 'PATCH', { doNotSend: true })).status).toBe(400);
		expect((await call(PATCH, 'PATCH', { id: 'l2', doNotSend: 'yes' })).status).toBe(400);
		expect((await call(PATCH, 'PATCH', { id: 'l3', doNotSend: true })).status).toBe(404);
		expect(state.labels.find((l) => l.id === 'l3')?.do_not_send).toBe(0);
		state.columnReady = false;
		expect((await call(PATCH, 'PATCH', { id: 'l2', doNotSend: true })).status).toBe(503);
		state.tenant = null;
		expect((await call(PATCH, 'PATCH', { id: 'l2', doNotSend: true })).status).toBe(401);
	});
});

/**
 * The Addresses page drew the list from a query of its own that never read the mark, so the red
 * border was gone after a reload and the details window showed the QR code again (found Dec 17,
 * 2026). The page and GET now share loadAddressBook.
 */
describe('the mark after a page reload', () => {
	it('a mark set with the button is in the list the page loads next', async () => {
		await call(PATCH, 'PATCH', { id: 'l2', doNotSend: true });
		expect((await loadAddressBook('tenant-a')).map((r) => [r.id, r.do_not_send])).toEqual([['l1', true], ['l2', true]]);
	});

	it('keeps the fields the badges read, and only this account\u2019s rows', async () => {
		const rows = await loadAddressBook('tenant-a');
		expect(rows).toHaveLength(2);
		expect(rows[0]).toMatchObject({ address: LTC, label: 'Invented payout wallet', source: 'user', category: 'exchange', chain: 'litecoin', notes: null, phone_number: null });
	});

	it('still lists the book, unmarked, when the column cannot be added', async () => {
		state.columnReady = false;
		expect((await loadAddressBook('tenant-a')).map((r) => r.do_not_send)).toEqual([false, false]);
	});

	it('the Addresses page has no address book query of its own', () => {
		const page = readFileSync(join(process.cwd(), 'src/pages/dashboard/wallets.astro'), 'utf8');
		// Read with the page's other reads, at the same time (the slow-page fix, Dec 17, 2026).
		expect(page).toMatch(/addressLabels[^\]]*\] = await Promise\.all\(\[[\s\S]*loadAddressBook\(tenantId\)/);
		expect(page).toMatch(/<AddressLabels client:load labels=\{addressLabels\}/);
		expect(page).not.toMatch(/address_labels/);
	});
});

describe('Do not send copy', () => {
	const langs = ['en', 'es', 'fr'] as const;
	const all = langs.map((l) => {
		const t = getDoNotSend(l);
		return Object.values(t).map((v) => (typeof v === 'function' ? (v as (s: string) => string)('Invented label') : v)).join('\n');
	});

	it('every language has every string', () => {
		const keys = Object.keys(getDoNotSend('en')).sort();
		for (const l of langs) expect(Object.keys(getDoNotSend(l)).sort()).toEqual(keys);
	});

	it('has no em dash and never claims safety or blocking', () => {
		for (const text of all) {
			expect(text).not.toMatch(/[—–]/);
			expect(text).not.toMatch(/\bsafe|\bsegur|\bsûr|\bprotect|\bproteg|\bprotèg|\bblock|\bbloque|\bverified|\bverificad|\bvérifié/i);
		}
	});

	it('says plainly that Almstins never sends money', () => {
		expect(getDoNotSend('en').bannerBody).toMatch(/never sends money/);
		expect(getDoNotSend('es').bannerBody).toMatch(/nunca envía dinero/);
		expect(getDoNotSend('fr').bannerBody).toMatch(/n’envoie jamais d’argent/);
	});
});
