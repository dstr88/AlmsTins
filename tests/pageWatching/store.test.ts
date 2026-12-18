import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [], rowsAffected: 0 }) } }));

import { PAGE_WATCH_COLUMNS, PAGE_WATCH_TABLES } from '../../src/lib/pageWatching/ddl';
import { PAGE_WATCH_OPEN, maySetWatchedPage } from '../../src/lib/pageWatch';
import { OWNER_TENANT_ID } from '../../src/lib/owner';

/** Where page watching keeps things, and who it is open to. */

const read = (p: string) => readFileSync(p, 'utf8');
const squash = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();

describe('the tables', () => {
	it('migrations-pg/0094 holds exactly the statements the code runs, in order', () => {
		const file = squash(read('migrations-pg/0094_verify_page_watch.sql')).split(';').map((x) => x.trim()).filter(Boolean);
		expect(file).toEqual([...PAGE_WATCH_COLUMNS, ...PAGE_WATCH_TABLES].map(squash));
	});

	it('the switches go with the account and have a row-level policy', () => {
		expect(read('src/lib/verifyAccountDelete.ts')).toContain('DELETE FROM verify_watch_settings WHERE tenant_id = ?');
		expect(read('src/scripts/genRlsPolicies.mjs')).toContain("'verify_watch_settings'");
		expect(read('src/scripts/sql/20261218_verify_page_watch.sql')).toMatch(/ENABLE ROW LEVEL SECURITY/);
	});
});

describe('who it is open to', () => {
	it('one switch, off: only the deployment owner', () => {
		expect(PAGE_WATCH_OPEN).toBe(false);
		expect(maySetWatchedPage('t-other')).toBe(false);
		expect(maySetWatchedPage(null)).toBe(false);
		expect(maySetWatchedPage(OWNER_TENANT_ID)).toBe(true);
		expect(maySetWatchedPage('t-other', true)).toBe(true);
	});

	it('the six-hour check no longer reads pages by guessing', () => {
		expect(read('src/pages/api/cron/verify-monitor.ts')).not.toMatch(/checkPublishedSource|monitor_url|destination_swap/);
	});
});
