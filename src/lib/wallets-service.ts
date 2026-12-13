import { DEFAULT_ERC20_CHAINS } from './constants';
import { BECH32_ADDRESS, EVM_ADDRESS, TRON_ADDRESS } from './addressFormats';
import { segwitVerdict, type SegwitVerdict } from './segwitAddress';

export type WalletRow = Record<string, any>;

export function sanitizeAddress(input: unknown): string | null {
	if (typeof input !== 'string') return null;
	const value = input.trim();
	const lower = value.toLowerCase();
	// EVM address: 0x + 40 hex chars
	if (EVM_ADDRESS.test(lower)) return lower;
	// Sui address: 0x + 1–64 hex chars → canonicalize to 0x + 64 chars
	if (/^0x[a-f0-9]{1,64}$/.test(lower)) return '0x' + lower.slice(2).padStart(64, '0');
	// Bitcoin native SegWit bech32 (bc1q...) and Taproot bech32m (bc1p...)
	if (/^bc1[a-z0-9]{6,87}$/.test(lower)) return lower;
	// Bitcoin legacy P2PKH (1...) and P2SH (3...) — case-sensitive Base58, preserve original case
	if (/^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(value)) return value;
	// Litecoin native SegWit bech32 (ltc1q...) and Taproot bech32m (ltc1p...)
	if (/^ltc1[a-z0-9]{6,87}$/.test(lower)) return lower;
	// Tron (T + 33 base58) also fits the Solana pattern below. A Tron wallet is added only through
	// its own path (POST /api/wallets checks the checksum and tags it Tron), so this generic check
	// refuses it rather than store it as a Solana wallet or change a wallet into one.
	if (TRON_ADDRESS.test(value)) return null;
	// Solana — base58 public key, 32–44 chars from the base58 alphabet
	if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return value;
	return null;
}

/**
 * Why a wallet address that sanitizeAddress() accepted as bc1…/ltc1… can't be added, or null when
 * it can (src/lib/segwitAddress.ts). Adding a wallet is stricter than Verify: a version not in use
 * yet (2 to 16) is refused too, since no wallet makes those addresses today. `raw` is what the
 * user typed, before sanitizeAddress() lowercased it (mixed case is itself a broken address).
 * A value sanitizeAddress() took as segwit that doesn't decode at all (a character outside the
 * bech32 alphabet, such as "b", "i", "o" or "1" after the prefix) is broken.
 */
export function walletAddressFormatProblem(raw: unknown, sanitized: string): Exclude<SegwitVerdict, 'ok'> | null {
	if (!/^(bc|ltc)1/.test(sanitized)) return null;
	const verdict = segwitVerdict(raw) ?? 'broken';
	return verdict === 'ok' ? null : verdict;
}

/**
 * How an address is stored and compared. EVM hex and bech32 (bc1…, ltc1…) are case-insensitive,
 * so they are lowercased. Base58 (Bitcoin legacy 1…, P2SH 3…, Solana) is case-sensitive:
 * lowercasing one makes a different, invalid address, so it is kept exactly as given.
 */
export function canonicalAddress(input: string): string {
	const value = String(input ?? '').trim();
	const lower = value.toLowerCase();
	if (/^0x[0-9a-f]+$/.test(lower)) return lower;
	// bech32 is all-lower or all-upper, never mixed; a mixed-case string is base58 that happens to start with "bc1".
	if (BECH32_ADDRESS.test(lower) && (value === lower || value === value.toUpperCase())) return lower;
	return value;
}

export function sanitizeSuiAddress(input: unknown): string | null {
	if (typeof input !== 'string') return null;
	const value = input.trim().toLowerCase();
	if (!/^0x[a-f0-9]{1,64}$/.test(value)) return null;
	return '0x' + value.slice(2).padStart(64, '0');
}

/**
 * The chains field of a wallet request (an array, or a comma-separated string), trimmed, at most
 * six, or the default EVM chains when it names none. Names are kept as given; this is not
 * chains.normalizeChain.
 */
export function parseWalletChains(input: unknown): string[] {
	if (Array.isArray(input)) {
		const cleaned = input
			.map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
			.filter(Boolean)
			.slice(0, 6);
		return cleaned.length ? cleaned : [...DEFAULT_ERC20_CHAINS];
	}

	if (typeof input === 'string') {
		const parsed = input
			.split(',')
			.map((entry) => entry.trim())
			.filter(Boolean)
			.slice(0, 6);
		return parsed.length ? parsed : [...DEFAULT_ERC20_CHAINS];
	}

	return [...DEFAULT_ERC20_CHAINS];
}

export function transformWalletRow(row: WalletRow) {
	return {
		id: row.id,
		address: row.address,
		label: row.label,
		isDefault: Boolean(row.is_default),
		createdAt: row.created_at,
		chains: safeParseChains(row.chains),
		walletType: (row.wallet_type ?? 'onchain') as 'onchain' | 'custom',
	};
}

export function safeParseChains(value: unknown) {
	if (typeof value !== 'string') return [...DEFAULT_ERC20_CHAINS];
	try {
		const parsed = JSON.parse(value);
		if (!Array.isArray(parsed)) return [...DEFAULT_ERC20_CHAINS];
		return parsed.length ? parsed : [...DEFAULT_ERC20_CHAINS];
	} catch {
		return [...DEFAULT_ERC20_CHAINS];
	}
}
