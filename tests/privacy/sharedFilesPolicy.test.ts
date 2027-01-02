import { describe, it, expect, vi } from 'vitest';
import * as policy from '../../src/i18n/privacyPolicy';
import { items as faqEn } from '../../src/i18n/faq/en';
import { items as faqEs } from '../../src/i18n/faq/es';
import { items as faqFr } from '../../src/i18n/faq/fr';
import { AVALANCHE_RPC_URLS } from '../../src/lib/balances';
import { DEFAULT_EXPIRY_DAYS, DEFAULT_MAX_DOWNLOADS, MAX_ACTIVE_SHARES, MAX_SIZE_BYTES } from '../../src/lib/fileShares';

vi.mock('@/lib/db', () => ({ db: { execute: vi.fn() } }));

/**
 * Files shared by link (src/lib/fileShares.ts): the policy and the FAQ state the limits the code
 * applies, in every language, and the policy names the public Avalanche servers balances come from.
 */
const bodies = { en: policy.en.body, es: policy.es.body, fr: policy.fr.body };
const faqs = { en: faqEn, es: faqEs, fr: faqFr };
const itemOf = (body: string, label: string) => body.split('<li>').find((li) => li.startsWith(label)) ?? '';

const LANGS = [
	['en', '<strong>Files you share by link:</strong>', '<strong>Blockchain data:</strong>', "without the link's private code"],
	['es', '<strong>Archivos que usted comparte mediante un enlace:</strong>', '<strong>Datos de blockchain:</strong>', 'sin el código privado del enlace'],
	['fr', '<strong>Fichiers que vous partagez par lien :</strong>', '<strong>Données blockchain :</strong>', 'sans le code privé du lien'],
] as const;

describe.each(LANGS)('shared files in the documents, %s', (lang, shared, chain, analytics) => {
	it('the policy states the limits in the code', () => {
		const item = itemOf(bodies[lang], shared);
		expect(item).toMatch(new RegExp(`\\b${DEFAULT_EXPIRY_DAYS} (days|días|jours)`));
		expect(item).toMatch(new RegExp(`\\b${DEFAULT_MAX_DOWNLOADS} (times|veces|fois)`));
	});

	it('the policy says analytics gets the visit without the code', () => {
		expect(bodies[lang]).toContain(analytics);
	});

	it('the policy names both public Avalanche servers', () => {
		const item = itemOf(bodies[lang], chain);
		expect(AVALANCHE_RPC_URLS.map((u) => new URL(u).hostname)).toEqual(['api.avax.network', 'avalanche-c-chain-rpc.publicnode.com']);
		expect(item).toContain('<strong>api.avax.network</strong>');
		expect(item).toContain('<strong>PublicNode</strong>');
	});

	it('the FAQ states the same limits', () => {
		const a = faqs[lang].find((i) => i.id === 'faq-share-file')?.a ?? '';
		expect(a).toMatch(new RegExp(`\\b${DEFAULT_EXPIRY_DAYS} (days|días|jours)`));
		expect(a).toMatch(new RegExp(`\\b${DEFAULT_MAX_DOWNLOADS} (downloads|descargas|téléchargements)`));
		expect(a).toMatch(new RegExp(`\\b${MAX_ACTIVE_SHARES} (working links|enlaces|liens)`));
		expect(a).toMatch(new RegExp(`\\b${MAX_SIZE_BYTES / 1024 / 1024} (MB|Mo)`));
	});
});
