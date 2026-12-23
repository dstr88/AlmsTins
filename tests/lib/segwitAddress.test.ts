import { describe, it, expect } from 'vitest';
import { encodeSegwitAddress, isUnsafeVerdict, readSegwitAddress, segwitVerdict } from '../../src/lib/segwitAddress';

/**
 * src/lib/segwitAddress.ts decodes bc1…/ltc1… addresses (BIP 173, BIP 350) and says whether they
 * are safe to pay. The case that started it: Dec 2026, a transfer created version 1 outputs with
 * a 20-byte program where Taproot needs 32, which BIP 341 leaves open to anyone, and 23.2 BTC was
 * taken. The vectors below are BIP 350's own, read with this app's verdicts.
 */

describe('BIP 350 valid addresses', () => {
	it.each([
		['BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4', 'ok', 0, 20],
		['tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sl5k7', 'ok', 0, 32],
		['tb1qqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesrxh6hy', 'ok', 0, 32],
		['tb1pqqqqp399et2xygdj5xreqhjjvcmzhxw4aywxecjdzew6hylgvsesf3hn0c', 'ok', 1, 32],
		['bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0', 'ok', 1, 32],
		// Valid by BIP 350, but a version 1 program of 40 bytes is not Taproot: open to anyone.
		['bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y', 'open', 1, 40],
		['BC1SW50QGDZ25J', 'unused-version', 16, 2],
		['bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs', 'unused-version', 2, 16],
	])('%s → %s', (address, verdict, version, length) => {
		const r = readSegwitAddress(address);
		expect(r?.verdict).toBe(verdict);
		expect(r?.version).toBe(version);
		expect(r?.programLength).toBe(length);
	});
});

describe('BIP 350 invalid addresses', () => {
	it.each([
		// bech32 used where bech32m is required, and the reverse
		['bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd', 'broken'],
		['tb1z0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqglt7rf', 'broken'],
		['BC1S0XLXVLHEMJA6C4DQV22UAPCTQUPFHLXM9H8Z3K2E72Q4K9HCZ7VQ54WELL', 'broken'],
		['bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kemeawh', 'broken'],
		['tb1q0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq24jc47', 'broken'],
		// witness version 17
		['BC130XLXVLHEMJA6C4DQV22UAPCTQUPFHLXM9H8Z3K2E72Q4K9HCZ7VQ7ZWS8R', 'broken'],
		// program of 1 byte, 41 bytes, and a version 0 program of 16 bytes
		['bc1pw5dgrnzv', 'broken'],
		['bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7v8n0nx0muaewav253zgeav', 'broken'],
		['BC1QR508D6QEJXTDG4Y5R3ZARVARYV98GJ9P', 'broken'],
		// mixed case
		['tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq47Zagq', 'broken'],
		// padding errors
		['bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7v07qwwzcrf', 'broken'],
		['tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vpggkg4j', 'broken'],
	])('%s → %s', (address, verdict) => {
		expect(segwitVerdict(address)).toBe(verdict);
	});

	it('an unknown prefix (tc1…) is not read as a segwit address', () => {
		expect(readSegwitAddress('tc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq5zuyut')).toBeNull();
	});

	it('a character outside the bech32 alphabet is not read as a segwit address (base58 keys stay safe)', () => {
		expect(readSegwitAddress('bc1p38j9r5y49hruaue7wxjce0updqjuyyx0kh56v8s25huc6995vvpql3jow4')).toBeNull();
	});
});

describe('the Dec 2026 loss: version 1 with a 20-byte program', () => {
	const program = Array.from({ length: 20 }, (_, i) => (i * 37 + 11) & 0xff);
	const address = encodeSegwitAddress('bc', 1, program)!;

	it('passes the checksum and still gets "open"', () => {
		expect(address.startsWith('bc1p')).toBe(true);
		const r = readSegwitAddress(address);
		expect(r).toMatchObject({ verdict: 'open', chain: 'bitcoin', network: 'main', version: 1, programLength: 20 });
		expect(isUnsafeVerdict(r?.verdict)).toBe(true);
	});

	it('the same program under version 0 is an ordinary address', () => {
		expect(segwitVerdict(encodeSegwitAddress('bc', 0, program))).toBe('ok');
	});

	it('Litecoin follows the same rules', () => {
		expect(readSegwitAddress(encodeSegwitAddress('ltc', 1, program))).toMatchObject({ verdict: 'open', chain: 'litecoin' });
		const taproot = Array.from({ length: 32 }, (_, i) => i);
		expect(segwitVerdict(encodeSegwitAddress('ltc', 1, taproot))).toBe('ok');
		expect(readSegwitAddress(encodeSegwitAddress('tltc', 0, program))).toMatchObject({ verdict: 'ok', network: 'test' });
	});
});

describe('typos and case', () => {
	const good = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';

	it('one changed character fails the checksum', () => {
		expect(segwitVerdict(good)).toBe('ok');
		for (const i of [5, 20, good.length - 1]) {
			const swapped = good[i] === 'q' ? 'p' : 'q';
			expect(segwitVerdict(good.slice(0, i) + swapped + good.slice(i + 1))).toBe('typo');
		}
	});

	it('uppercase (the QR form) reads the same; surrounding spaces are ignored', () => {
		expect(segwitVerdict(good.toUpperCase())).toBe('ok');
		expect(segwitVerdict(`  ${good}  `)).toBe('ok');
	});

	it('a real Taproot address is ok', () => {
		expect(segwitVerdict('bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0')).toBe('ok');
	});
});

describe('everything else is left alone', () => {
	it.each([
		'1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
		'3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy',
		'0x52908400098527886E0F7030069857D2E4169EE7',
		'7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV',
		'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8',
		'',
		'bc1',
	])('%s → null', (value) => {
		expect(readSegwitAddress(value)).toBeNull();
	});

	it('non-strings are null', () => {
		expect(readSegwitAddress(undefined)).toBeNull();
		expect(readSegwitAddress(42)).toBeNull();
	});
});

describe('the same verdict, used by each surface', () => {
	const v1short = encodeSegwitAddress('bc', 1, Array.from({ length: 20 }, (_, i) => i + 1))!;
	const v2 = 'bc1zw508d6qejxtdg4y5r3zarvaryvaxxpcs';
	const good = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';

	it('adding a wallet refuses typo, broken, open and unused-version, and keeps good ones', async () => {
		const { walletAddressFormatProblem, sanitizeAddress } = await import('../../src/lib/wallets-service');
		const problem = (raw: string) => walletAddressFormatProblem(raw, sanitizeAddress(raw)!);
		expect(problem(good)).toBeNull();
		expect(problem(good.toUpperCase())).toBeNull();
		expect(problem(v1short)).toBe('open');
		expect(problem(v2)).toBe('unused-version');
		expect(problem(good.slice(0, -1) + 'q')).toBe('typo');
		expect(problem('bc1qW508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4')).toBe('broken');
		// sanitizeAddress takes "bc1" + any letters; a character outside bech32 can't decode
		expect(problem('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3tb')).toBe('broken');
		expect(problem('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBeNull();
		expect(problem('0x52908400098527886e0f7030069857d2e4169ee7')).toBeNull();
	});

	it('the refusal and warning words exist for every problem in every language', async () => {
		const { getAddressFormat, registerRefusalText, walletRefusalText } = await import('../../src/i18n/components/addressFormat');
		for (const lang of ['en', 'es', 'fr'] as const) {
			const t = getAddressFormat(lang);
			for (const v of ['typo', 'broken', 'open', 'unused-version'] as const) {
				expect(t.title[v]).toBeTruthy();
				expect(t.body[v]).toBeTruthy();
				expect(walletRefusalText(v, lang)).toBeTruthy();
				expect(`${t.title[v]} ${t.body[v]} ${walletRefusalText(v, lang)}`).not.toMatch(/[—–]/);
			}
			for (const v of ['typo', 'broken', 'open'] as const) {
				expect(registerRefusalText(v, lang)).toContain(t.reason[v]);
			}
		}
		expect(registerRefusalText('typo', 'en')).toBe('This address can’t be registered: it has a typo. Copy it again from your wallet and paste it here.');
	});

	it('the agent check leads with the format sentence, as a hold, and never says safe', async () => {
		const { checkWarning, ADDRESS_FORMAT_WARNINGS } = await import('../../src/lib/verifyCheckWarning');
		const base = { status: 'unknown' as const, reason: null, domain: null, expect: null, since: null, isQrValue: false };
		const plain = checkWarning(base);
		expect(checkWarning({ ...base, addressFormat: 'ok' })).toBe(plain);
		expect(checkWarning({ ...base, addressFormat: null })).toBe(plain);
		for (const v of ['typo', 'broken', 'open', 'unused-version'] as const) {
			const text = checkWarning({ ...base, addressFormat: v });
			expect(text).toBe(`${ADDRESS_FORMAT_WARNINGS[v]} ${plain}`);
			expect(text).toMatch(/Hold the payment/);
			expect(text).not.toMatch(/safe/i);
			expect(text).not.toMatch(/[—–]/);
		}
		// a payment link never carries one
		expect(checkWarning({ ...base, isQrValue: true, addressFormat: 'open' })).toBe(checkWarning({ ...base, isQrValue: true }));
	});
});
