import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Tron network fees are read since Dec 7, 2026 (src/lib/tron/history.ts, trxFeeOf). The FAQ's list of
 * supported chains kept saying they were not; no language may say so again.
 */
const read = (f: string) => readFileSync(f, 'utf8');

const tronItem = (text: string) => text.split('\n').find((line) => /<li>Tron \(TRX\)/.test(line)) ?? '';

describe('the FAQ says Tron network fees are read', () => {
	it('English', () => {
		const item = tronItem(read('src/i18n/faq/en.ts'));
		expect(item).toContain('The network fee each transaction the wallet sent burned is read as a record of its own.');
		expect(item).not.toMatch(/fees[^.]*not read yet/i);
		expect(item).toContain('TRC-10 tokens, TRX sent to the wallet by a smart contract and claimed staking rewards are not read yet');
	});

	it('Spanish', () => {
		const item = tronItem(read('src/i18n/faq/es.ts'));
		expect(item).toContain('se lee como un registro propio.');
		expect(item).not.toMatch(/comisiones[^.]*no se leen/i);
		expect(item).toContain('las recompensas de staking reclamadas todavía no se leen');
	});

	it('French', () => {
		const item = tronItem(read('src/i18n/faq/fr.ts'));
		expect(item).toContain('sont lus comme un enregistrement à part.');
		expect(item).not.toMatch(/frais[^.]*ne sont pas encore lus/i);
		expect(item).toContain('les récompenses de staking réclamées ne sont pas encore lus');
	});
});
