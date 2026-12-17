import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Quarantining with a reason (Donnie, Dec 17, 2026): any address can be quarantined, from the book
 * or a transaction, with a reason and a note that can both be skipped. The entry it had in the
 * address book is kept and comes back on release. An in-memory stand-in for the database; every
 * address and label is invented.
 */

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({ labels: [] as Row[], marks: [] as Row[], wallets: [] as Row[], ddl: [] as string[], detailsFail: false }));

vi.mock('@/lib/db', () => {
	const run = async (stmt: { sql: string; args?: unknown[] }) => {
		const sql = stmt.sql.replace(/\s+/g, ' ').trim();
		const a = stmt.args ?? [];
		const lower = (v: unknown) => String(v).toLowerCase();
		if (/information_schema/.test(sql)) return { rows: /do_not_send/.test(sql) ? [{ column_name: 'do_not_send' }] : [] };
		if (/^(CREATE TABLE|ALTER TABLE|SET LOCAL)/.test(sql)) {
			if (state.detailsFail && /saved_entries/.test(sql)) throw new Error('lock timeout');
			state.ddl.push(stmt.sql);
			return { rows: [] };
		}
		if (/^SELECT address FROM address_labels WHERE id = \? AND tenant_id = \?/.test(sql)) return { rows: state.labels.filter((l) => l.id === a[0] && l.tenant_id === a[1]) };
		if (/^SELECT address FROM wallets WHERE tenant_id = \?/.test(sql)) return { rows: state.wallets.filter((w) => w.tenant_id === a[0]) };
		if (/^SELECT address FROM global_address_labels/.test(sql)) return { rows: [] };
		if (/^SELECT id, label, category, chain, notes, phone_number, do_not_send FROM address_labels WHERE tenant_id = \? AND lower/.test(sql)) {
			return { rows: state.labels.filter((l) => l.tenant_id === a[0] && lower(l.address) === lower(a[1])).sort((x) => (x.id === a[2] ? -1 : 1)) };
		}
		if (/^SELECT id FROM address_labels/.test(sql)) return { rows: state.labels.filter((l) => l.tenant_id === a[0] && lower(l.address) === lower(a[1]) && (l.phone_number ?? '') === a[2]) };
		if (/^SELECT address, label, source FROM address_labels/.test(sql)) return { rows: state.labels.filter((l) => l.tenant_id === a[0]) };
		if (/^SELECT id, address, label, source.* FROM address_labels WHERE tenant_id = \? AND address = \?/.test(sql)) return { rows: state.labels.filter((l) => l.tenant_id === a[0] && l.address === a[1] && (l.phone_number ?? '') === a[2]) };
		if (/^DELETE FROM address_labels WHERE id = \? AND tenant_id = \?/.test(sql)) { state.labels = state.labels.filter((l) => !(l.id === a[0] && l.tenant_id === a[1])); return { rows: [] }; }
		if (/^INSERT INTO address_labels/.test(sql)) {
			const [id, tenant_id, address, label, source, category, chain, notes, phone_number, do_not_send] = a;
			state.labels.push({ id, tenant_id, address, label, source, category, chain, notes, phone_number, do_not_send: do_not_send ?? 0 });
			return { rows: [] };
		}
		if (/^INSERT INTO address_quarantine/.test(sql)) {
			const [tenant_id, address, created_at, reason, note, saved_entries] = a;
			const old = state.marks.find((m) => m.tenant_id === tenant_id && m.address === address);
			if (old) Object.assign(old, { created_at, reason: reason ?? old.reason, note: note ?? old.note, saved_entries: saved_entries ?? old.saved_entries });
			else state.marks.push({ tenant_id, address, created_at, reason, note, saved_entries });
			return { rows: [] };
		}
		if (/^SELECT .* FROM address_quarantine WHERE tenant_id = \? AND address = \?/.test(sql)) return { rows: state.marks.filter((m) => m.tenant_id === a[0] && m.address === a[1]) };
		if (/^SELECT .* FROM address_quarantine WHERE tenant_id = \?/.test(sql)) return { rows: state.marks.filter((m) => m.tenant_id === a[0]) };
		if (/^DELETE FROM address_quarantine/.test(sql)) { state.marks = state.marks.filter((m) => !(m.tenant_id === a[0] && m.address === a[1])); return { rows: [] }; }
		throw new Error(`unexpected sql in test: ${sql.slice(0, 100)}`);
	};
	return { db: { execute: run, batch: async (s: { sql: string; args?: unknown[] }[]) => { for (const q of s) await run(q); return []; } } };
});
vi.mock('@/lib/requireTenantSession', () => ({ requireTenantSession: async () => ({ tenantId: 'tenant-a' }) }));
vi.mock('@/lib/historyRows', () => ({ loadHistoryRows: async () => [], HistoryTooLargeError: class extends Error {} }));

import { POST as quarantine } from '@/pages/api/address-quarantine';
import { POST as saveLabel } from '@/pages/api/address-labels';
import { QUARANTINE_NOTE_MAX, QUARANTINE_REASONS, parseSavedEntries, readNote, readReason } from '@/lib/quarantineReasons';
import { QUARANTINE_DETAIL_DDL, QUARANTINE_TABLE_DDL } from '@/lib/quarantineMarks';
import { getQuarantine } from '@/i18n/components/quarantine';

const SHOP = `0x${'a1'.repeat(20)}`;
const STRANGER = `0x${'b2'.repeat(20)}`;
const MINE = `0x${'c3'.repeat(20)}`;

async function post(handler: unknown, body: unknown) {
	const request = new Request('http://localhost/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
	const res = await (handler as (c: { request: Request }) => Promise<Response>)({ request });
	return { status: res.status, body: (await res.json()) as Record<string, any> };
}

const entry = (o: Row = {}): Row => ({ id: 'l1', tenant_id: 'tenant-a', address: SHOP, label: 'Corner shop', source: 'user', category: 'exchange', chain: 'ethereum', notes: 'Pays on Fridays', phone_number: null, do_not_send: 1, ...o });

beforeEach(() => {
	state.labels = [entry()];
	state.marks = [];
	state.wallets = [{ tenant_id: 'tenant-a', address: MINE }];
	state.detailsFail = false;
});

describe('quarantining with a reason', () => {
	// First on purpose: the columns are remembered as ready once they have been added.
	it('leaves the address book as it was when there is nowhere to keep the name', async () => {
		state.detailsFail = true;
		expect((await post(quarantine, { labelId: 'l1' })).status).toBe(500);
		expect(state.labels).toHaveLength(1);
		expect(state.marks).toHaveLength(0);
	});

	it('shows the reason, note, date and what the address was called', async () => {
		const { status, body } = await post(quarantine, { labelId: 'l1', reason: 'unexpected', note: '  a token I never bought ' });
		expect(status).toBe(200);
		expect(state.labels).toHaveLength(0);
		expect(body.quarantine).toHaveLength(1);
		expect(body.quarantine[0]).toMatchObject({
			address: SHOP, byUser: true, reason: 'unexpected', note: 'a token I never bought',
			saved: { label: 'Corner shop', notes: 'Pays on Fridays', doNotSend: true },
		});
		expect(body.quarantine[0].quarantinedAt).toMatch(/^\d{4}-/);
	});

	it('can be skipped, and an unknown reason is stored as none', async () => {
		const { body } = await post(quarantine, { address: STRANGER, reason: 'something else', note: '   ' });
		expect(state.marks[0]).toMatchObject({ address: STRANGER, reason: null, note: null, saved_entries: null });
		expect(body.quarantine[0]).not.toHaveProperty('reason');
		expect(body.quarantine[0]).not.toHaveProperty('saved');
	});

	it('takes an address from a transaction, and moves its address book entry with it', async () => {
		expect((await post(quarantine, { address: SHOP.toUpperCase().replace('0X', '0x') })).status).toBe(200);
		expect(state.labels).toHaveLength(0);
		expect(parseSavedEntries(state.marks[0].saved_entries)[0].label).toBe('Corner shop');
	});

	it("refuses the account's own wallet, an exchange account id, and anything that is not an address", async () => {
		expect(await post(quarantine, { address: MINE })).toMatchObject({ status: 409, body: { error: 'own_wallet' } });
		state.labels = [entry({ address: 'cex:coinbase:abc123' })];
		expect(await post(quarantine, { labelId: 'l1' })).toMatchObject({ status: 400, body: { error: 'not_an_address' } });
		expect((await post(quarantine, { address: '<b>1hello</b>' })).status).toBe(400);
		expect((await post(quarantine, { address: 'hello' })).status).toBe(400);
		expect(state.labels).toHaveLength(1);
		expect(state.marks).toHaveLength(0);
	});

	it("never touches another account's entry for the same address", async () => {
		state.labels.push(entry({ id: 'l9', tenant_id: 'tenant-b' }));
		await post(quarantine, { address: SHOP });
		expect(state.labels.map((l) => l.id)).toEqual(['l9']);
		expect((await post(quarantine, { labelId: 'l9' })).status).toBe(404);
	});

	it('keeps the first reason and name when the same address is quarantined again', async () => {
		await post(quarantine, { labelId: 'l1', reason: 'scam', note: 'first' });
		await post(quarantine, { address: SHOP });
		expect(state.marks).toHaveLength(1);
		expect(state.marks[0]).toMatchObject({ reason: 'scam', note: 'first' });
		expect(parseSavedEntries(state.marks[0].saved_entries)).toHaveLength(1);
	});
});

describe('releasing brings the entry back', () => {
	it('with its notes, category, network and "Do not send" mark, under the name typed', async () => {
		await post(quarantine, { labelId: 'l1', reason: 'other' });
		const { status, body } = await post(saveLabel, { address: SHOP, label: 'Corner shop, new owner', fromQuarantine: true });
		expect(status).toBe(201);
		expect(body).toMatchObject({ label: 'Corner shop, new owner', category: 'exchange', chain: 'ethereum', notes: 'Pays on Fridays', do_not_send: true, source: 'user-override' });
		expect(state.marks).toHaveLength(0);
	});

	it('with every entry it had, when it was saved under two phone numbers', async () => {
		state.labels.push(entry({ id: 'l2', label: 'Shop, second line', phone_number: '555-0100', notes: null, do_not_send: 0 }));
		await post(quarantine, { labelId: 'l1' });
		expect(state.labels).toHaveLength(0);
		await post(saveLabel, { address: SHOP, label: 'Corner shop', fromQuarantine: true });
		expect(state.labels.map((l) => [l.label, l.phone_number, l.do_not_send])).toEqual([['Corner shop', null, 1], ['Shop, second line', '555-0100', 0]]);
	});

	it('as a plain counterparty when it was never in the book', async () => {
		await post(quarantine, { address: STRANGER });
		const { body } = await post(saveLabel, { address: STRANGER, label: 'Airdrop', fromQuarantine: true });
		expect(body).toMatchObject({ label: 'Airdrop', category: 'counterparty', notes: null, do_not_send: false });
	});
});

describe('the pieces', () => {
	it('reads a reason, a note and stored entries without guessing', () => {
		expect(readReason('scam')).toBe('scam');
		expect(readReason('SCAM')).toBeNull();
		expect(readNote(7)).toBeNull();
		expect(readNote('x'.repeat(900))).toHaveLength(QUARANTINE_NOTE_MAX);
		for (const bad of [null, '', '{', '{}', '[null,{"label":""}]']) expect(parseSavedEntries(bad)).toEqual([]);
	});

	it('migrations-pg/0091 holds the same statements as the code', () => {
		const flat = (s: string) => s.replace(/--.*$/gm, '').replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();
		const file = flat(readFileSync(join(process.cwd(), 'migrations-pg/0091_address_quarantine_reason.sql'), 'utf8'));
		expect(file).toBe(`${flat(QUARANTINE_TABLE_DDL)}; ${flat(QUARANTINE_DETAIL_DDL)};`);
	});

	it('has its words in every language, with no em dash, and names the mark as the address book does', () => {
		for (const lang of ['en', 'es', 'fr'] as const) {
			const t = getQuarantine(lang);
			const reasons = QUARANTINE_REASONS.map((r) => t.reasons[r]);
			expect(new Set(reasons).size).toBe(QUARANTINE_REASONS.length);
			for (const s of [...reasons, t.promptTitle, t.promptOptional, t.promptKept, t.noteLabel, t.move, t.ownWallet, t.notAnAddress, t.reasonGiven(reasons[0]), t.wasSavedAs('X'), t.comesBack({ notes: true, mark: true }), t.comesBack({ notes: false, mark: true }), t.comesBack({ notes: true, mark: false })]) {
				expect(s.length).toBeGreaterThan(0);
				expect(s).not.toMatch(/—/);
				expect(s.toLowerCase()).not.toMatch(/\bsafe\b|\bblocked\b|\bprotected\b/);
			}
		}
	});
});
