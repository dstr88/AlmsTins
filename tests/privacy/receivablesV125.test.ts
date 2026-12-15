/**
 * User Agreement and Privacy Policy v1.25 (Dec 15, 2026): Part B.10 and Section 3.1 say what the
 * Receivables code does. B.10.9: a claim lapses at the later of its two 180-day clocks
 * (src/lib/receivables/aging.ts lapseAtMs), and Milestone Desk inspector links expire after 14 days
 * (cairnRegistry.ts CAIRN_INVITE_TTL_DAYS). B.10.11 and 3.1: a new Receivable ID has a random part
 * (receivables/server/idSalt.ts), and only the account that recorded a receivable sees its payment
 * instructions (receivables/publicView.ts claimantView).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as policy from '../../src/i18n/privacyPolicy';
import * as terms from '../../src/i18n/termsOfService';

const source = (rel: string) => readFileSync(path.resolve(__dirname, '../..', rel), 'utf8');

describe('v1.25: B.10.9 says when a claim lapses as the code decides it', () => {
	it('the later of the two clocks, in every language, and never "whichever comes first"', () => {
		expect(terms.en.body).toContain('whichever comes later');
		expect(terms.es.body).toContain('lo que ocurra más tarde');
		expect(terms.fr.body).toContain('selon la dernière échéance');
		expect(terms.en.body).not.toContain('whichever comes first');
		expect(terms.es.body).not.toContain('lo que ocurra primero');
		expect(terms.fr.body).not.toContain('selon la première échéance');
		expect(source('src/lib/receivables/aging.ts')).toContain('Math.max(bySilence, promisedMs + LAPSE_AFTER_DAYS * DAY_MS)');
	});

	it('Milestone Desk inspector links expire after 14 days, as the code sets', () => {
		expect(terms.en.body).toContain('Its inspector links expire 14 days after they are issued');
		expect(terms.es.body).toContain('Sus enlaces para inspectores vencen 14 días después de emitirse');
		expect(terms.fr.body).toContain("Ses liens d'inspecteur expirent 14 jours après leur émission");
		expect(terms.en.body).not.toContain('Nothing on the Milestone Desk lapses or expires on its own');
		expect(source('src/lib/cairnRegistry.ts')).toContain('const CAIRN_INVITE_TTL_DAYS = 14;');
	});
});

describe('v1.25: random IDs and payment instructions for the owner only', () => {
	it('B.10.11 no longer says every ID cannot be guessed', () => {
		expect(terms.en.body).not.toContain('A Receivable ID cannot be guessed');
		expect(terms.en.body).toContain('has a random part, so it cannot be worked out from the invoice details');
	});

	it('Section 3.1 says a new ID cannot be worked out, and an older one can', () => {
		expect(policy.en.body).not.toContain("The ID is computed from the record's details, so anyone who knows those details exactly can compute it too.");
		expect(policy.en.body).toContain("An ID made from December 15, 2026 includes a random part, so it can't be worked out from the record's details.");
		expect(policy.es.body).toContain('incluye una parte aleatoria');
		expect(policy.fr.body).toContain('comporte une partie aléatoire');
	});

	it('only the account that recorded a receivable sees its payment instructions, in both documents and languages', () => {
		expect(policy.en.body).toContain('except the payment instructions, which only the account that recorded the receivable sees');
		expect(policy.es.body).toContain('salvo las instrucciones de pago, que solo ve la cuenta que registró la cuenta por cobrar');
		expect(policy.fr.body).toContain('sauf les instructions de paiement, que seul le compte qui a enregistré la créance voit');
		expect(terms.en.body).toContain('except the payment instructions, which only the account that recorded it sees');
		expect(source('src/lib/receivables/publicView.ts')).toContain("const OWNER_ONLY_DETAILS = ['paymentInstructions']");
	});
});

describe('v1.25: B.10.10(e) covers both kinds of Milestone Desk file link', () => {
	it('a link opens the files of what it covers, and only the files it names when it names some', () => {
		expect(terms.en.body).toContain('opens only the files of the project or milestone it covers, and, where it names files, only those.');
		expect(terms.es.body).toContain('abre únicamente los archivos del proyecto o del hito que cubre y, si nombra archivos, solo esos.');
		expect(terms.fr.body).toContain("n'ouvre que les fichiers du projet ou du jalon qu'il couvre et, s'il désigne des fichiers, que ceux-là.");
		expect(source('src/lib/cairn/shareView.ts')).toContain('export function shareFilesInScope');
	});
});
