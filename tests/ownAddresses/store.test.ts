import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [] }) } }));
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { OWN_ADDRESS_SUGGESTIONS_DDL } from '@/lib/ownAddresses/store';
import { TENANT_TABLES } from '@/lib/accountDeleteTables';
import { WALK_CAPS, OWN_ADDRESS_AUTO_ADD } from '@/lib/ownAddresses/flags';

/**
 * own_address_suggestions is created lazily at runtime and mirrored in migrations-pg/0083; the two
 * must stay identical. The table holds per-account data, so it is deleted with the account and has
 * a row-level policy. The caps and the no-auto-add flag are the plan's decisions (Dec 4, 2026).
 */

const ROOT = path.resolve(__dirname, '../..');
const squash = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();

describe('own_address_suggestions', () => {
	it('migrations-pg/0083 holds exactly the statements the code runs, in order', () => {
		const file = squash(readFileSync(path.join(ROOT, 'migrations-pg/0083_own_address_suggestions.sql'), 'utf8'))
			.split(';').map((x) => x.trim()).filter(Boolean);
		expect(file).toEqual(OWN_ADDRESS_SUGGESTIONS_DDL.map(squash));
	});

	it('is deleted with the account and has a row-level policy', () => {
		expect(TENANT_TABLES).toContain('own_address_suggestions');
		const rls = readFileSync(path.join(ROOT, 'src/scripts/genRlsPolicies.mjs'), 'utf8');
		expect(rls).toContain("'own_address_suggestions'");
		const sql = path.join(ROOT, 'src/scripts/sql/20261204_own_address_suggestions.sql');
		expect(existsSync(sql)).toBe(true);
		expect(readFileSync(sql, 'utf8')).toMatch(/ENABLE ROW LEVEL SECURITY/i);
	});

	it('keeps the agreed caps and never adds on its own', () => {
		expect(WALK_CAPS).toEqual({ hops: 4, addresses: 60, calls: 150 });
		expect(OWN_ADDRESS_AUTO_ADD).toBe(false);
	});
});
