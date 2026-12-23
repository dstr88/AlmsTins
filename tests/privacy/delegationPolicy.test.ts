import { describe, expect, it } from 'vitest';
import * as policy from '@/i18n/privacyPolicy';

/**
 * Privacy Policy v1.15 (Dec 8, 2026), Section 10: the delegation check (PR #203) asks the checker's
 * sources about the contract an address has delegated to, so GoPlus Security receives that contract's
 * address. The policy says so in each language, next to the sentence about approved contracts. Since
 * v1.28 (Dec 17, 2026) Almstins also runs the check on a schedule, so the sentence no longer says "you check".
 */

const SENTENCE = {
	en: "When a wallet or an address that is checked has delegated to a contract (an EIP-7702 delegation), GoPlus Security also receives that contract's address.",
	es: 'Cuando una wallet o una dirección que se verifica ha delegado en un contrato (una delegación EIP-7702), GoPlus Security también recibe la dirección de ese contrato.',
	fr: "Quand un wallet ou une adresse vérifiée a délégué à un contrat (une délégation EIP-7702), GoPlus Security reçoit aussi l'adresse de ce contrat.",
} as const;

const APPROVED = {
	en: 'the contracts that wallet has approved.',
	es: 'los contratos que esa wallet ha aprobado.',
	fr: 'des contrats que ce wallet a approuvés.',
} as const;

describe('Privacy Policy, Section 10: the delegate contract sent to GoPlus', () => {
	for (const lang of ['en', 'es', 'fr'] as const) {
		it(`${lang}: says it once, right after the approved contracts`, () => {
			const body = policy[lang].body;
			expect(body.split(SENTENCE[lang])).toHaveLength(2);
			expect(body).toContain(`${APPROVED[lang]} ${SENTENCE[lang]}`);
		});
	}
});
