import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evmCaseCheck } from '../../src/lib/addressChecksum';
import { readVerifyAddress, verifyAddressFit } from '../../src/lib/verifyAddressFit';
import { encodeSegwitAddress } from '../../src/lib/segwitAddress';
import { VERIFY_ADDRESS_RAILS } from '../../src/lib/chains';
import { wrongNetworkText } from '../../src/i18n/components/addressFormat';

/** Which network an address belongs on. Examples are public: standards' own test values and well-known contracts. */

const EVM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
const ZEROS = Array.from({ length: 20 }, (_, i) => i);
const GOOD: Record<string, [string, readonly string[], boolean]> = {
	'EIP-55': [EVM, ['ethereum', 'polygon', 'avalanche'], true],
	'0x in small letters': [EVM.toLowerCase(), ['ethereum', 'polygon', 'avalanche'], false],
	'Bitcoin 1…': ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', ['bitcoin'], true],
	'3…, Bitcoin or old Litecoin': ['3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', ['bitcoin', 'litecoin'], true],
	'bc1': [encodeSegwitAddress('bc', 0, ZEROS)!, ['bitcoin'], true],
	'BC1 from a QR': [encodeSegwitAddress('bc', 0, ZEROS)!.toUpperCase(), ['bitcoin'], true],
	'ltc1': [encodeSegwitAddress('ltc', 0, ZEROS)!, ['litecoin'], true],
	'Tron': ['TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', ['tron'], true],
	'Solana': ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', ['solana'], false],
};

describe('a whole address', () => {
	it.each(Object.entries(GOOD))('%s fits its own networks and no other', (_name, [address, rails, checked]) => {
		expect(readVerifyAddress(address)).toEqual({ ok: true, rails, checked });
		for (const rail of VERIFY_ADDRESS_RAILS) {
			expect(verifyAddressFit(rail, address)).toEqual(rails.includes(rail) ? { ok: true, checked } : { ok: false, why: 'network', rails });
		}
	});

	it('a typing mistake is caught wherever the address carries a check', () => {
		for (const [name, [address, , checked]] of Object.entries(GOOD)) {
			if (!checked || name.startsWith('BC1')) continue;
			const at = address.length - 3;
			const swapped = address.slice(0, at) + address[at + 1] + address[at] + address.slice(at + 2);
			if (swapped === address) continue;
			expect(readVerifyAddress(swapped), name).toEqual({ ok: false, fault: 'typo' });
		}
	});

	it("EIP-55's own examples pass", () => {
		for (const a of ['0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359', '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB', '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb']) {
			expect(evmCaseCheck(a)).toBe('ok');
		}
	});
});

describe('not an address Verify can take', () => {
	it.each([
		['nothing', ''], ['words', 'hello there'], ['a character missing', EVM.slice(0, -1)], ['a character too many', `${EVM}a`],
		['a link', 'https://pay.example/1'], ['a payment URI', `ethereum:${EVM}`], ['quotes', `"${EVM}"`], ['a transaction hash', `0x${'ab'.repeat(32)}`],
		['a test-network address', encodeSegwitAddress('tb', 0, ZEROS)!], ['Dogecoin', 'DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L'],
	])('%s', (_name, value) => {
		expect(readVerifyAddress(value)).toMatchObject({ ok: false });
	});

	it('a version 1 address anyone can take coins from is refused as that', () => {
		expect(readVerifyAddress(encodeSegwitAddress('bc', 1, ZEROS)!)).toEqual({ ok: false, fault: 'open' });
	});
});

it('the sentence names the network in every language', () => {
	for (const lang of ['en', 'es', 'fr'] as const) {
		expect(wrongNetworkText(['Tron'], lang).match(/Tron/g)).toHaveLength(2);
		expect(wrongNetworkText(['Ethereum', 'Polygon', 'Avalanche'], lang)).toMatch(/Ethereum, Polygon (or|o|ou) Avalanche/);
	}
});

it('can run in the browser: nothing it imports is a Node module', () => {
	for (const f of ['addressChecksum', 'verifyAddressFit', 'segwitAddress', 'chains', 'addressFormats']) {
		expect(readFileSync(`src/lib/${f}.ts`, 'utf8')).not.toMatch(/from '(node:|crypto|fs)/);
	}
});
