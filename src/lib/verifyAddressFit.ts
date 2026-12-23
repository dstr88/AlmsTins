/**
 * Almstins Verify: does this address belong on the network it is being registered under?
 *
 * Until December 2026 the save checked Tron and bc1…/ltc1… addresses and took anything else: a
 * Tron address filed as Ethereum, a 0x address with a character missing, plain words. Such an entry
 * can never pass the satoshi test, but it holds one of the plan's places and looks set up.
 *
 * The rule is here once, for the save itself (verifyRegistry.ts createDestination) and for the form
 * that says it before saving. It never changes an address; it only says yes or why not.
 *
 * Pure: no database, no network, no Node imports.
 */
import { BASE58_CHAR, EVM_ADDRESS, SOLANA_ADDRESS } from './addressFormats';
import { base58CheckVersion, base58Decode, evmCaseCheck } from './addressChecksum';
import { CHAINS, VERIFY_ADDRESS_RAILS, VERIFY_EVM_RAILS, VERIFY_P2SH_RAILS } from './chains';
import { isUnsafeVerdict, readSegwitAddress } from './segwitAddress';

export type VerifyRail = (typeof VERIFY_ADDRESS_RAILS)[number];

/** What is wrong with an address on its own, whatever the network: the words are addressFormat.ts's. */
export type AddressFault = 'typo' | 'broken' | 'open';

export type AddressReading =
	/** A whole address. `rails` lists every network it fits; `checked` is false when it carries no check against a typing mistake. */
	| { ok: true; rails: readonly VerifyRail[]; checked: boolean }
	| { ok: false; fault: AddressFault };

export type AddressFit =
	| { ok: true; checked: boolean }
	| { ok: false; why: 'format'; fault: AddressFault }
	| { ok: false; why: 'network'; rails: readonly VerifyRail[] };

const EVM_RAILS: readonly VerifyRail[] = VERIFY_ADDRESS_RAILS.filter((r) => VERIFY_EVM_RAILS.has(r));

/** base58check version byte to the networks that use it. 0x05 ("3…") is Bitcoin's and, in its older form, Litecoin's. */
const BASE58_RAILS: Readonly<Record<number, readonly VerifyRail[]>> = {
	0x00: ['bitcoin'],
	0x05: VERIFY_P2SH_RAILS,
	0x30: ['litecoin'],
	0x32: ['litecoin'],
	0x41: ['tron'],
};

/** Looks like a base58check address of one of those networks: its first letter and about its length. */
const BASE58CHECK_SHAPE = new RegExp(`^[13LMT]${BASE58_CHAR}{25,34}$`);

/** Read an address as it stands: which Verify networks it fits, or what is wrong with it. */
export function readVerifyAddress(value: string): AddressReading {
	const address = String(value ?? '').trim();

	if (EVM_ADDRESS.test(address)) {
		const letters = evmCaseCheck(address);
		return letters === 'typo' ? { ok: false, fault: 'typo' } : { ok: true, rails: EVM_RAILS, checked: letters === 'ok' };
	}

	const segwit = readSegwitAddress(address);
	if (segwit) {
		if (isUnsafeVerdict(segwit.verdict)) return { ok: false, fault: segwit.verdict };
		// A test-network address (tb1, tltc1) holds no real coins, and Verify reads main networks only.
		return segwit.network === 'main' ? { ok: true, rails: [segwit.chain], checked: true } : { ok: false, fault: 'broken' };
	}

	const bytes = address.length <= 64 ? base58Decode(address) : null;
	if (!bytes) return { ok: false, fault: 'broken' };
	const version = base58CheckVersion(bytes);
	if (version !== null) {
		const rails = BASE58_RAILS[version];
		return rails ? { ok: true, rails, checked: true } : { ok: false, fault: 'broken' };
	}
	if (bytes.length === 32 && SOLANA_ADDRESS.test(address)) return { ok: true, rails: ['solana'], checked: false };
	return { ok: false, fault: BASE58CHECK_SHAPE.test(address) ? 'typo' : 'broken' };
}

/** Whether an address can be registered under this network, and if not, why. */
export function verifyAddressFit(rail: string, value: string): AddressFit {
	const reading = readVerifyAddress(value);
	if (!reading.ok) return { ok: false, why: 'format', fault: reading.fault };
	return (reading.rails as readonly string[]).includes(rail)
		? { ok: true, checked: reading.checked }
		: { ok: false, why: 'network', rails: reading.rails };
}

/** The networks' names, in the order given. */
export const railNames = (rails: readonly VerifyRail[]): string[] => rails.map((r) => CHAINS[r].name);
