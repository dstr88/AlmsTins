/**
 * Has Tether frozen this Tron address?
 *
 * Tether, the company behind USDT, can freeze an address: USDT held there can no longer be sent. Its
 * USDT contract on Tron answers the question for any address, to anyone, with the read-only function
 * isBlackListed(address). This asks that contract through TronGrid. No wallet, no signing, no fee.
 *
 * Three answers, never mixed up:
 *   frozen      the contract said true
 *   not_frozen  the contract said false. A fact about Tether's list and nothing else: a scam address
 *               Tether hasn't acted on yet is not on it.
 *   unread      we don't know: TronGrid failed, its answer wasn't a whole true or false, or the address
 *               is mistyped. Never to be shown or counted as "not frozen".
 *
 * A mistyped address (wrong checksum) is never asked about. Failed reads are not remembered. The
 * address is never logged.
 *
 * Measured Dec 19, 2026: the contract had 15 of 15 Tron addresses picked at random from the public copy
 * of the U.S. sanctions list, and not the two large ordinary addresses tried.
 */

import { cleanProviderMessage, logReadFailure, type ReadFailureKind } from '@/lib/activityReadLog';
import { tronAddressParameter } from './address';
import { TRON_USDT_CONTRACT } from './assets';
import { TronUnavailableError, tronPost, type TronRequestOptions } from './client';

export type TetherFreeze = 'frozen' | 'not_frozen' | 'unread';

/** The first four bytes of the hash of "isBlackListed(address)": how the call names the function. */
const IS_BLACKLISTED_SELECTOR = 'e47d6060';

/** A person or an agent is waiting, so this gives up sooner than a wallet sync: about 8 s with its retry. */
const CALL_TIMEOUT_MS = 3_500;
const RETRY_PAUSE_MS = 1_000;

/**
 * How long an answer is reused. "Not frozen" only long enough to absorb a burst of the same question,
 * because a freeze can come at any moment; "frozen" longer, because a freeze is rarely lifted.
 */
export const NOT_FROZEN_TTL_MS = 60_000;
export const FROZEN_TTL_MS = 10 * 60_000;
const CACHE_MAX = 500;

const remembered = new Map<string, { answer: 'frozen' | 'not_frozen'; until: number }>();
const asking = new Map<string, Promise<TetherFreeze>>();

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The call data TronGrid repeats in its answer, when it does. */
function echoedCall(json: Record<string, unknown>): string | null {
	const raw = isObj(json.transaction) && isObj(json.transaction.raw_data) ? json.transaction.raw_data : null;
	const contract = raw && Array.isArray(raw.contract) ? raw.contract[0] : null;
	const value = isObj(contract) && isObj(contract.parameter) && isObj(contract.parameter.value) ? contract.parameter.value : null;
	return value && typeof value.data === 'string' ? value.data.toLowerCase() : null;
}

/**
 * The contract's answer in one TronGrid reply. Pure. Only a whole, well-formed true or false counts:
 * the call succeeded, with no error beside it, and returned exactly one 32-byte value that is 0 or 1.
 * A reply that repeats a different call than the one asked is not an answer to it.
 */
export function parseTetherFreeze(json: unknown, parameter: string): TetherFreeze {
	if (!isObj(json) || !isObj(json.result)) return 'unread';
	if (json.result.result !== true || json.result.code !== undefined || json.result.message !== undefined) return 'unread';
	const values = json.constant_result;
	if (!Array.isArray(values) || values.length !== 1 || typeof values[0] !== 'string') return 'unread';
	const echoed = echoedCall(json);
	if (echoed !== null && echoed !== `${IS_BLACKLISTED_SELECTOR}${parameter}`) return 'unread';
	if (/^0{63}1$/.test(values[0])) return 'frozen';
	if (/^0{64}$/.test(values[0])) return 'not_frozen';
	return 'unread';
}

async function ask(address: string, parameter: string, opts: TronRequestOptions): Promise<TetherFreeze> {
	let detail = 'answer was not a true or a false';
	let kind: ReadFailureKind = 'answered';
	try {
		const json = await tronPost('/wallet/triggerconstantcontract', {
			// A read-only call still names a caller; Tether's own contract is as good as any.
			owner_address: TRON_USDT_CONTRACT,
			contract_address: TRON_USDT_CONTRACT,
			function_selector: 'isBlackListed(address)',
			parameter,
			visible: true,
		}, { timeoutMs: CALL_TIMEOUT_MS, retryPauseMs: RETRY_PAUSE_MS, ...opts });
		const answer = parseTetherFreeze(json, parameter);
		if (answer !== 'unread') return answer;
	} catch (err) {
		detail = err instanceof Error ? err.message : 'unknown error';
		kind = err instanceof TronUnavailableError && err.status !== null ? 'http' : 'no_answer';
	}
	logReadFailure({ chain: 'tron', service: 'trongrid', what: 'tether freeze', kind, detail: cleanProviderMessage(detail, [address, parameter]) });
	return 'unread';
}

/** Asks Tether's contract about one Tron address. Never throws; anything short of an answer is 'unread'. */
export async function readTetherFreeze(value: string, opts: TronRequestOptions = {}): Promise<TetherFreeze> {
	const address = value.trim();
	const parameter = tronAddressParameter(address);
	if (!parameter) return 'unread';

	const known = remembered.get(address);
	if (known && Date.now() < known.until) return known.answer;

	const already = asking.get(address);
	if (already) return already;
	const asked = ask(address, parameter, opts)
		.then((answer) => {
			remembered.delete(address);
			if (answer !== 'unread') {
				if (remembered.size >= CACHE_MAX) remembered.delete(remembered.keys().next().value as string);
				remembered.set(address, { answer, until: Date.now() + (answer === 'frozen' ? FROZEN_TTL_MS : NOT_FROZEN_TTL_MS) });
			}
			return answer;
		})
		.finally(() => asking.delete(address));
	asking.set(address, asked);
	return asked;
}

/** Forgets every remembered answer. For tests. */
export function _resetTetherFreeze(): void {
	remembered.clear();
	asking.clear();
}
