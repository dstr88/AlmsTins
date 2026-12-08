/**
 * EIP-7702 delegation, read from an account's code. Pure: no imports and no I/O, so the server
 * (evmActivity.ts, src/lib/approvals) and the browser share one rule.
 *
 * Since Ethereum's Pectra upgrade (May 2025) a wallet can sign one authorization that makes its
 * address run a contract's code. The chain then stores, as the wallet's own code, a 23-byte
 * "delegation designator": the three bytes 0xef0100 followed by the contract's 20-byte address.
 * No ordinary contract can hold that code (EIP-3541 refuses code that starts with 0xef), so the
 * marker is unambiguous: exactly 0xef0100 + 40 hex characters means delegated, and to whom.
 * Delegating to the zero address clears the code, so a cleared delegation reads as no code.
 *
 * One eth_getCode read per chain answers it. A delegation is set per chain: an address can be
 * delegated on one network and not on another.
 *
 * Honesty rule: a read that did not happen is `undefined` ("couldn't be read"), never "none".
 * An authorization that was signed but that nobody has submitted yet is not on the chain, so
 * no read can see it.
 */

const DESIGNATOR = /^0xef0100([0-9a-f]{40})$/i;
const NO_CODE = /^0x0*$/i;
const HEX = /^0x[0-9a-f]*$/i;
const ZERO_ADDRESS = `0x${'0'.repeat(40)}`;

export type AccountCode =
	/** No code: an ordinary wallet (an externally owned account) with no delegation. */
	| { kind: 'none' }
	/** The address runs this contract's code (lowercase address). */
	| { kind: 'delegated'; delegate: string }
	/** Any other code: a contract (a Safe, a token, a router). Delegation does not apply to it. */
	| { kind: 'contract' };

/** What an eth_getCode answer says about the account. Null when the answer is not hex at all. */
export function parseAccountCode(code: unknown): AccountCode | null {
	if (typeof code !== 'string') return null;
	const hex = code.trim();
	if (!HEX.test(hex)) return null;
	if (NO_CODE.test(hex)) return { kind: 'none' };
	const m = DESIGNATOR.exec(hex);
	if (!m) return { kind: 'contract' };
	const delegate = `0x${m[1].toLowerCase()}`;
	// The chain never stores a designator for the zero address (it clears the code instead).
	return delegate === ZERO_ADDRESS ? { kind: 'none' } : { kind: 'delegated', delegate };
}

/**
 * The contract an address has delegated to, from its code: the delegate's address, null when the
 * code was read and holds no delegation (an ordinary wallet, or a contract), undefined when the
 * code could not be read.
 */
export function delegateOf(code: unknown): string | null | undefined {
	const parsed = parseAccountCode(code);
	if (!parsed) return undefined;
	return parsed.kind === 'delegated' ? parsed.delegate : null;
}
