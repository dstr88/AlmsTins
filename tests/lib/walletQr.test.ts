import { describe, expect, it } from 'vitest';
import { readWalletQr } from '../../src/lib/walletQr';

/**
 * What a scanned code may put in the Add wallet field: one public address and nothing else.
 * Addresses are invented or public contracts; the keys and phrases are made-up shapes, not real ones.
 */

const EVM = `0x${'aB12'.repeat(10)}`;
const TOKEN = `0x${'9f'.repeat(20)}`;
const SEGWIT = `bc1q${'w7'.repeat(19)}`;
const LTC_SEGWIT = `ltc1q${'w7'.repeat(19)}`;
const BTC_LEGACY = `1${'ex4mp'.repeat(6)}abc`;
const LTC_LEGACY = `L${'Ex4mp'.repeat(6)}abc`;
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const SOLANA = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const SUI = `0x${'c3'.repeat(32)}`;

const address = (payload: string) => {
	const read = readWalletQr(payload);
	return read.ok ? read.address : read.problem;
};

describe('a wallet address', () => {
	it.each([
		['EVM', EVM, EVM],
		['EVM with 0X', EVM.replace('0x', '0X'), EVM],
		['Bitcoin segwit', SEGWIT, SEGWIT],
		['Bitcoin segwit in capitals', SEGWIT.toUpperCase(), SEGWIT],
		['older Bitcoin', BTC_LEGACY, BTC_LEGACY],
		['Litecoin segwit', LTC_SEGWIT, LTC_SEGWIT],
		['older Litecoin', LTC_LEGACY, LTC_LEGACY],
		['Tron', TRON, TRON],
		['Solana', SOLANA, SOLANA],
		['spaces around it', `  ${SOLANA}\n`, SOLANA],
	])('%s', (_name, payload, expected) => expect(address(payload)).toBe(expected));
});

describe('a payment link', () => {
	it.each([
		['bitcoin with an amount', `bitcoin:${SEGWIT}?amount=0.01&label=Rent`, SEGWIT],
		['bitcoin in capitals', `BITCOIN:${SEGWIT.toUpperCase()}?amount=1`, SEGWIT],
		['bitcoin that also carries a Lightning invoice', `bitcoin:${SEGWIT}?lightning=lnbc1abc`, SEGWIT],
		['litecoin', `litecoin:${LTC_LEGACY}`, LTC_LEGACY],
		['solana', `solana:${SOLANA}?amount=1&spl-token=${TRON}`, SOLANA],
		['tron', `tron:${TRON}`, TRON],
		['sui, where the prefix settles it', `sui:${SUI}`, SUI],
		['ethereum with a network', `ethereum:${EVM}@137?value=1e18`, EVM],
		['ethereum with pay-', `ethereum:pay-${EVM}@1`, EVM],
	])('%s', (_name, payload, expected) => expect(address(payload)).toBe(expected));

	it("a token payment gives the wallet, never the token's own address", () => {
		expect(address(`ethereum:${TOKEN}@1/transfer?address=${EVM}&uint256=1000000`)).toBe(EVM);
		expect(address(`ethereum:${TOKEN}@1/transfer?uint256=1000000`)).toBe('unsupported');
		expect(address(`ethereum:${TOKEN}@1/approve?address=${EVM}`)).toBe('unsupported');
	});

	it('an address of another network than the prefix says is refused', () => {
		expect(address(`bitcoin:${LTC_SEGWIT}`)).toBe('unsupported');
		expect(address(`litecoin:3${BTC_LEGACY.slice(1)}`)).toBe('unsupported');
		expect(address(`bitcoincash:${BTC_LEGACY}`)).toBe('unsupported');
		expect(address(`constructor:${EVM}`)).toBe('unsupported');
	});
});

describe('a recovery phrase or a private key is never handed back', () => {
	it.each([
		['12 words', Array(12).fill('sample').join(' ')],
		['24 words on separate lines', Array(24).fill('sample').join('\n')],
		['12 words with accents', Array(12).fill('ábaco').join(' ')],
		['SeedQR digits', '0123'.repeat(12)],
		['64 hex digits', 'c3'.repeat(32)],
		['a Bitcoin key', `K${'x'.repeat(51)}`],
		['a password-protected Bitcoin key', `6P${'x'.repeat(56)}`],
		['a Solana key', 'x'.repeat(88)],
		['a Solana key file', JSON.stringify(Array(64).fill(7))],
		['an extended private key', `xprv${'x'.repeat(107)}`],
		['a Sui key', `suiprivkey1${'q'.repeat(59)}`],
		['a key behind a prefix', `ethereum:${'c3'.repeat(32)}`],
	])('%s', (_name, payload) => expect(readWalletQr(payload)).toEqual({ ok: false, problem: 'secret' }));

	it('0x and 64 hex digits could be a key, so it is not handed back either', () => {
		expect(readWalletQr(SUI)).toEqual({ ok: false, problem: 'maybe-secret' });
	});
});

describe('anything else says what it is', () => {
	it.each([
		['a Lightning invoice', `lnbc50u1${'p'.repeat(60)}`, 'lightning'],
		['a Lightning link', `LIGHTNING:LNBC50U1${'P'.repeat(60)}`, 'lightning'],
		['bitcoin: with only a Lightning invoice', 'bitcoin:?lightning=lnbc1abc', 'lightning'],
		['a website', `https://example.com/pay/${EVM}`, 'website'],
		['a website without https', 'www.example.com', 'website'],
		['a solana link to a website', 'solana:https://example.com/pay', 'unsupported'],
		['a test network', `tb1q${'w7'.repeat(19)}`, 'unsupported'],
		['a WalletConnect code', 'wc:abc123@2?relay-protocol=irn', 'unsupported'],
		['a name', 'vitalik.eth', 'unsupported'],
		['nothing', '', 'unsupported'],
	])('%s', (_name, payload, problem) => expect(readWalletQr(payload)).toEqual({ ok: false, problem }));
});
