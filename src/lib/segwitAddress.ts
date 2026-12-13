/**
 * Reads a segwit address (bc1…, ltc1… and their test-network forms) the way a wallet would, and
 * says whether it is safe to pay. The shape checks in src/lib/addressFormats.ts only look at the
 * characters; this decodes the address (BIP 173 bech32 and BIP 350 bech32m) and checks what it
 * carries: the checksum, which encoding its version needs, and the length of the program it pays.
 *
 * Why it exists (Donnie, Dec 13, 2026): on Dec 12, 2026 CoinDesk reported a holder losing 23.2 BTC
 * after a transfer created outputs with a 20-byte version 1 program where Taproot needs 32. BIP 341
 * leaves "version 1 outputs with lengths other than 32 bytes" unencumbered, so anyone could spend
 * them without a signature, and a miner did. Such an address passes every shape check.
 *
 * Verdicts:
 *   - 'ok'             a version 0 address of 20 or 32 bytes, or Taproot (version 1, 32 bytes);
 *   - 'typo'           the checksum fails;
 *   - 'broken'         the checksum holds but the address is not valid: the wrong encoding for
 *                      its version, a version above 16, a program outside 2 to 40 bytes, a
 *                      version 0 program that is not 20 or 32 bytes, bad padding, or mixed case;
 *   - 'open'           version 1 with a program that is not 32 bytes: anyone can spend coins
 *                      sent there (BIP 341);
 *   - 'unused-version' versions 2 to 16: valid by BIP 350 and kept sendable for future upgrades,
 *                      but nothing on Bitcoin uses them yet.
 *
 * readSegwitAddress() returns null for anything not shaped like a segwit address (an EVM, base58
 * or Solana address, an unknown prefix, a character outside the bech32 alphabet), so callers can
 * run it on every address and keep their existing handling for everything else.
 *
 * Pure: no database, no network, no Node imports. React islands, API routes and tests share it.
 */

import { BECH32_ADDRESS, BECH32_DATA_CHARS, BECH32_HRPS } from './addressFormats';

export type SegwitVerdict = 'ok' | 'typo' | 'broken' | 'open' | 'unused-version';

export interface SegwitReading {
	verdict: SegwitVerdict;
	chain: 'bitcoin' | 'litecoin';
	network: 'main' | 'test';
	/** The witness version, when the checksum held and the version could be read. */
	version: number | null;
	/** The program length in bytes, when it could be decoded. */
	programLength: number | null;
}

const BECH32_CONST = 1;
const BECH32M_CONST = 0x2bc830a3;
const GENERATORS = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

const HRP_INFO: Record<string, { chain: SegwitReading['chain']; network: SegwitReading['network'] }> = {
	bc: { chain: 'bitcoin', network: 'main' },
	tb: { chain: 'bitcoin', network: 'test' },
	bcrt: { chain: 'bitcoin', network: 'test' },
	ltc: { chain: 'litecoin', network: 'main' },
	tltc: { chain: 'litecoin', network: 'test' },
};
const ALL_HRPS: readonly string[] = [...BECH32_HRPS.mainnet, ...BECH32_HRPS.test];

function polymod(values: readonly number[]): number {
	let chk = 1;
	for (const v of values) {
		const top = chk >>> 25;
		chk = ((chk & 0x1ffffff) << 5) ^ v;
		for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GENERATORS[i];
	}
	return chk >>> 0;
}

function hrpExpand(hrp: string): number[] {
	const out: number[] = [];
	for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) >> 5);
	out.push(0);
	for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) & 31);
	return out;
}

/** Regroup bits (5 to 8 when decoding). Null when the padding is not what BIP 173 allows. */
function convertBits(data: readonly number[], from: number, to: number, pad: boolean): number[] | null {
	let acc = 0;
	let bits = 0;
	const out: number[] = [];
	const maxv = (1 << to) - 1;
	for (const value of data) {
		acc = (acc << from) | value;
		bits += from;
		while (bits >= to) {
			bits -= to;
			out.push((acc >> bits) & maxv);
		}
	}
	if (pad) {
		if (bits > 0) out.push((acc << (to - bits)) & maxv);
	} else if (bits >= from || ((acc << (to - bits)) & maxv)) {
		return null;
	}
	return out;
}

/**
 * The human-readable part of a value shaped like a segwit address (BECH32_ADDRESS, the same test
 * detectChain() uses), in either case; null for anything else. A value with a character outside
 * the bech32 alphabet is not read as a segwit address at all, so a base58 key that happens to
 * start with "bc1" is never called a broken Bitcoin address.
 */
function knownHrp(address: string): string | null {
	const lower = address.toLowerCase();
	if (!BECH32_ADDRESS.test(lower)) return null;
	return ALL_HRPS.find((hrp) => lower.startsWith(`${hrp}1`)) ?? null;
}

/** Read a segwit address. Null when the value does not start like one (see the file comment). */
export function readSegwitAddress(input: unknown): SegwitReading | null {
	if (typeof input !== 'string') return null;
	const address = input.trim();
	const hrp = knownHrp(address);
	if (!hrp) return null;
	const { chain, network } = HRP_INFO[hrp];
	const reading = (verdict: SegwitVerdict, version: number | null = null, programLength: number | null = null): SegwitReading =>
		({ verdict, chain, network, version, programLength });

	// BIP 173: all lowercase or all uppercase (the form inside QR codes); never mixed.
	const lower = address.toLowerCase();
	if (address !== lower && address !== address.toUpperCase()) return reading('broken');
	if (lower.length > 90) return reading('broken');

	const data = [...lower.slice(hrp.length + 1)].map((ch) => BECH32_DATA_CHARS.indexOf(ch));
	// A 6-character checksum and at least the version: anything shorter cannot be an address.
	if (data.length < 7) return reading('broken');

	const check = polymod([...hrpExpand(hrp), ...data]);
	const encoding = check === BECH32_CONST ? 'bech32' : check === BECH32M_CONST ? 'bech32m' : null;
	if (!encoding) return reading('typo');

	const version = data[0];
	if (version > 16) return reading('broken');
	const program = convertBits(data.slice(1, -6), 5, 8, false);
	if (!program) return reading('broken', version);
	const len = program.length;
	if (len < 2 || len > 40) return reading('broken', version, len);
	// BIP 350: version 0 uses bech32, every later version bech32m.
	if ((version === 0) !== (encoding === 'bech32')) return reading('broken', version, len);

	if (version === 0) return reading(len === 20 || len === 32 ? 'ok' : 'broken', version, len);
	if (version === 1) return reading(len === 32 ? 'ok' : 'open', version, len);
	return reading('unused-version', version, len);
}

/** The verdict alone, or null for a value that is not a segwit address. */
export function segwitVerdict(input: unknown): SegwitVerdict | null {
	return readSegwitAddress(input)?.verdict ?? null;
}

/** Verdicts that mean nobody should send to the address. */
export function isUnsafeVerdict(verdict: SegwitVerdict | null | undefined): verdict is 'typo' | 'broken' | 'open' {
	return verdict === 'typo' || verdict === 'broken' || verdict === 'open';
}

/**
 * Encode a segwit address (BIP 350). For tests and fixtures: the app itself never builds
 * addresses for anyone. Null when the version or program is out of range.
 */
export function encodeSegwitAddress(hrp: string, version: number, program: readonly number[], encoding: 'bech32' | 'bech32m' = version === 0 ? 'bech32' : 'bech32m'): string | null {
	if (version < 0 || version > 16) return null;
	const five = convertBits(program, 8, 5, true);
	if (!five) return null;
	const data = [version, ...five];
	const constant = encoding === 'bech32' ? BECH32_CONST : BECH32M_CONST;
	const mod = polymod([...hrpExpand(hrp), ...data, 0, 0, 0, 0, 0, 0]) ^ constant;
	const checksum = Array.from({ length: 6 }, (_, i) => (mod >>> (5 * (5 - i))) & 31);
	return `${hrp}1${[...data, ...checksum].map((v) => BECH32_DATA_CHARS[v]).join('')}`;
}
