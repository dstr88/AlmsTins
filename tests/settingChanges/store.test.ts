import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [], rowsAffected: 0 }) } }));

import { SETTING_CHANGES_DDL } from '../../src/lib/settingChanges/ddl';
import { CHANGE_EMAILS } from '../../src/lib/settingChanges/server/areas';
import { TENANT_TABLES } from '../../src/lib/accountDeleteTables';

/** The record of changed settings: one table for every part of Almstins, added to and never edited. */

const read = (p: string) => readFileSync(p, 'utf8');
const squash = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
const SQL = 'src/scripts/sql/20261218_setting_changes.sql';

it('migrations-pg/0093 holds exactly the statements the code runs, in order', () => {
	const file = squash(read('migrations-pg/0093_setting_changes.sql')).split(';').map((x) => x.trim()).filter(Boolean);
	expect(file).toEqual(SETTING_CHANGES_DDL.map(squash));
});

it('only deleting the account removes a line', () => {
	expect(TENANT_TABLES).toContain('setting_changes');
	expect(read('src/scripts/genRlsPolicies.mjs')).toContain("'setting_changes'");
	expect(read('src/lib/settingChanges/server/store.ts')).not.toMatch(/DELETE FROM/);
});

it('the app can change nothing in a line but whether its email went out', () => {
	const updates = [...read('src/lib/settingChanges/server/store.ts').matchAll(/UPDATE setting_changes SET ([^`]*?) WHERE/g)].map((m) => m[1]);
	expect(updates).toEqual(['email_tried_at = ?, emailed_at = ?']);
	expect(read(SQL)).toMatch(/REVOKE UPDATE ON setting_changes FROM almstins_web;/);
	expect(read(SQL)).toMatch(/GRANT UPDATE \(emailed_at, email_tried_at\) ON setting_changes/);
});

describe('the shared parts name no product', () => {
	it.each(['src/lib/settingChanges/server/mail.ts', 'src/lib/settingChanges/ddl.ts', 'src/lib/tellOnce.ts'])('%s', (f) => {
		expect(read(f)).not.toMatch(/from '.*(pageWatching|lookalike|agentVault)/i);
	});

	it('every area in use has its email', () => {
		for (const e of Object.values(CHANGE_EMAILS)) expect(e.version).toMatch(/^[a-z-]+\/\d+$/);
	});
});
