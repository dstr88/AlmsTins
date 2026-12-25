/**
 * What a scanned QR code holds, for the screens that add a wallet by its public address. Pure text
 * in, answer out: nothing is sent, stored or logged here, and an answer that is not an address never
 * carries the scanned text, so a caller cannot show or save a secret by accident.
 *
 * The camera itself is src/lib/qrCamera.ts; decoding a picture is src/lib/qrScan.ts.
 */
import {
	BASE58_CHAR,
	BECH32_PREFIX,
	EVM_ADDRESS_ANY_PREFIX,
	LITECOIN_LEGACY_ADDRESS,
	SOLANA_ADDRESS,
	SUI_ADDRESS,
	TRON_ADDRESS,
	bech32Pattern,
} from '@/lib/addressFormats';

export type WalletQrProblem =
	/** A recovery phrase or a private key. */
	| 'secret'
	/** 0x and 64 hex digits: a Sui address and an EVM private key look the same. */
	| 'maybe-secret'
	/** A Lightning invoice or link, which is a request for one payment and not a wallet. */
	| 'lightning'
	/** A web link. */
	| 'website'
	/** Anything else, including networks the Vault does not read. */
	| 'unsupported';

export type WalletQr = { ok: true; address: string } | { ok: false; problem: WalletQrProblem };

type Family = 'evm' | 'bitcoin' | 'litecoin' | 'solana' | 'tron' | 'sui';

/** The payment-link prefixes read, and the one kind of address each may hold. */
const SCHEMES: Record<string, Family> = {
	ethereum: 'evm',
	avalanche: 'evm',
	polygon: 'evm',
	arbitrum: 'evm',
	bitcoin: 'bitcoin',
	litecoin: 'litecoin',
	solana: 'solana',
	tron: 'tron',
	sui: 'sui',
};

const BITCOIN_LEGACY = new RegExp(`^[13]${BASE58_CHAR}{25,34}$`);
const BITCOIN_SEGWIT = bech32Pattern('bc');
const LITECOIN_SEGWIT = bech32Pattern('ltc');

const no = (problem: WalletQrProblem): WalletQr => ({ ok: false, problem });

/** Segwit codes are often written in capitals to make a smaller QR; mixed case is a broken address. */
function segwit(text: string, pattern: RegExp): string | null {
	const lower = text.toLowerCase();
	return pattern.test(lower) && (text === lower || text === text.toUpperCase()) ? lower : null;
}

/** The address when the text is exactly one, and which kind it is. Tron and Litecoin come before Solana, whose shape they share. */
function exactAddress(text: string): { family: Family; address: string } | null {
	if (EVM_ADDRESS_ANY_PREFIX.test(text)) return { family: 'evm', address: `0x${text.slice(2)}` };
	const btc = segwit(text, BITCOIN_SEGWIT) ?? (BITCOIN_LEGACY.test(text) ? text : null);
	if (btc) return { family: 'bitcoin', address: btc };
	const ltc = segwit(text, LITECOIN_SEGWIT) ?? (LITECOIN_LEGACY_ADDRESS.test(text) ? text : null);
	if (ltc) return { family: 'litecoin', address: ltc };
	// A broken segwit address, or one of a test network, can have Solana's shape.
	if (BECH32_PREFIX.test(text)) return null;
	if (TRON_ADDRESS.test(text)) return { family: 'tron', address: text };
	if (SOLANA_ADDRESS.test(text)) return { family: 'solana', address: text };
	if (SUI_ADDRESS.test(text)) return { family: 'sui', address: text };
	return null;
}

/** Whether the text has the shape of a recovery phrase or a private key, in the forms wallets print as QR codes. */
function isSecret(text: string): boolean {
	const words = text.split(/[\s,]+/).filter(Boolean);
	// A recovery phrase: 12 to 33 plain words, in any language.
	if (words.length >= 12 && words.length <= 33 && words.every((w) => /^[\p{L}\p{M}]+$/u.test(w))) return true;
	// SeedQR: the same phrase as four digits a word.
	if (/^\d+$/.test(text) && [48, 60, 72, 84, 96].includes(text.length)) return true;
	// A key as 64 hex digits, the way EVM wallets export it.
	if (/^[0-9a-f]{64}$/i.test(text)) return true;
	// Bitcoin and Litecoin keys (WIF, 51 or 52), a password-protected key (6P…, 58), a Solana key (86 to 88).
	if (new RegExp(`^${BASE58_CHAR}+$`).test(text) && ([51, 52, 86, 87, 88].includes(text.length) || /^6P.{56}$/.test(text))) return true;
	// Extended private keys (xprv, yprv, zprv, Ltpv…) and a Sui key.
	if (/^(?:[xyztuv]prv|Lt[mp]v)[1-9A-Za-z]{50,}$/i.test(text) || /^suiprivkey1/i.test(text)) return true;
	// A Solana key file: a list of 64 numbers.
	return /^\[\s*\d{1,3}(?:\s*,\s*\d{1,3}){31,63}\s*\]$/.test(text);
}

/**
 * The wallet in an Ethereum-style payment link (EIP-681). In a token payment the address after the
 * colon is the token's own contract; the wallet is the `address` the transfer goes to.
 */
function evmTarget(rest: string): string | null {
	const [path, query = ''] = rest.split('?');
	const [target, action] = path.replace(/^pay-/i, '').split('/');
	if (!action) return target.split('@')[0];
	return action === 'transfer' ? new URLSearchParams(query).get('address') : null;
}

/** Reads one QR code's text. */
export function readWalletQr(payload: string): WalletQr {
	const text = String(payload ?? '').trim();
	if (!text) return no('unsupported');

	const [, prefix = '', body = ''] = text.match(/^([a-z][a-z0-9+.-]*):(.*)$/is) ?? [];
	const scheme = prefix.toLowerCase();
	// A secret stays a secret behind a prefix too.
	if (isSecret(text) || (body && isSecret(body.replace(/^\/\//, '')))) return no('secret');
	if (scheme === 'http' || scheme === 'https' || /^www\./i.test(text)) return no('website');
	if (scheme === 'lightning' || /^(?:lnurl|ln(?:bc|tb|bcrt)\d*)[a-z0-9]{20,}$/i.test(text)) return no('lightning');

	if (scheme) {
		const family = Object.hasOwn(SCHEMES, scheme) ? SCHEMES[scheme] : null;
		if (!family) return no('unsupported');
		const rest = body.replace(/^\/\//, '');
		const target = family === 'evm' ? evmTarget(rest) : rest.split('?')[0];
		const found = target ? exactAddress(target.trim()) : null;
		if (found?.family === family) return { ok: true, address: found.address };
		return no(/[?&]lightning=/i.test(rest) ? 'lightning' : 'unsupported');
	}

	const found = exactAddress(text);
	if (!found) return no('unsupported');
	return found.family === 'sui' ? no('maybe-secret') : { ok: true, address: found.address };
}
