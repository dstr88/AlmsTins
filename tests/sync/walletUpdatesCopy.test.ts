import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { getWalletsUpdating } from '@/i18n/dashboard/walletsUpdating';
import { ACTIVE_DAYS } from '@/lib/sync/dueWallets';

/** The documents, the pages and the job say the same thing about automatic updates. */
const read = (p: string) => readFileSync(p, 'utf8');

describe('automatic wallet updates: documents and pages', () => {
	it('the FAQ gives the same 30 days in every language', () => {
		expect(ACTIVE_DAYS).toBe(30);
		expect(read('src/i18n/faq/en.ts')).toContain("in the last 30 days, it reads the new transactions");
		expect(read('src/i18n/faq/es.ts')).toContain('en los últimos 30 días, lee las transacciones nuevas');
		expect(read('src/i18n/faq/fr.ts')).toContain('au cours des 30 derniers jours, il lit les nouvelles transactions');
	});
	it('the line is on the three pages the FAQ names, and never says every wallet was read', () => {
		for (const page of ['vault', 'wallets', 'bookkeeping']) expect(read(`src/pages/dashboard/${page}.astro`), page).toContain('<WalletsUpdating client:only="react" />');
		for (const lang of ['en', 'es', 'fr'] as const) {
			const t = getWalletsUpdating(lang);
			expect(t.updating).toContain('{done}');
			expect(t.updating).toContain('{total}');
			for (const s of Object.values(t)) expect(s).not.toMatch(/—/);
			// One wallet may not have been read, so the end never claims that they all were.
			expect(t.finished).not.toMatch(/\b(all|every|todas|tous|toutes)\b|up to date|al día|sont à jour/i);
		}
	});
	it('the five weekly jobs are gone, so none can skip a wallet by its balance again', () => {
		for (const job of ['sync-wallets', 'sync-btc', 'sync-solana', 'sync-tron', 'sync-xpr']) {
			expect(existsSync(`src/pages/api/cron/${job}.ts`), job).toBe(false);
			expect(existsSync(`.github/workflows/${job}.yml`), job).toBe(false);
		}
		expect(read('src/lib/sync/server/walletUpdates.ts')).not.toMatch(/wallet_snapshots|captured_at/);
	});
});
