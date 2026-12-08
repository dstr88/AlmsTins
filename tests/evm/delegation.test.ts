import { describe, expect, it } from 'vitest';
import { delegateOf, parseAccountCode } from '@/lib/evm/delegation';

/**
 * EIP-7702 delegation read from an account's code (src/lib/evm/delegation.ts). Pure; every
 * address here is invented.
 */

const DELEGATE = '0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B';
const DESIGNATOR = `0xef0100${DELEGATE.slice(2)}`;

describe('reading a delegation from account code', () => {
	it('no code is an ordinary wallet with no delegation', () => {
		expect(parseAccountCode('0x')).toEqual({ kind: 'none' });
		expect(parseAccountCode('0x0')).toEqual({ kind: 'none' });
		expect(delegateOf('0x')).toBeNull();
	});

	it('0xef0100 + 20 bytes is a delegation, and names the contract in lowercase', () => {
		expect(parseAccountCode(DESIGNATOR)).toEqual({ kind: 'delegated', delegate: DELEGATE.toLowerCase() });
		expect(delegateOf(DESIGNATOR.toUpperCase().replace('0X', '0x'))).toBe(DELEGATE.toLowerCase());
	});

	it('any other code is a contract, not a delegation', () => {
		expect(parseAccountCode('0x608060405234801561001057600080fd5b50')).toEqual({ kind: 'contract' });
		expect(delegateOf('0x608060405234801561001057600080fd5b50')).toBeNull();
	});

	it('the marker with the wrong length is not read as a delegation', () => {
		expect(parseAccountCode(`${DESIGNATOR}00`)).toEqual({ kind: 'contract' });
		expect(parseAccountCode(DESIGNATOR.slice(0, -2))).toEqual({ kind: 'contract' });
		expect(parseAccountCode('0xef0100')).toEqual({ kind: 'contract' });
	});

	it('a designator for the zero address is a cleared delegation', () => {
		expect(parseAccountCode(`0xef0100${'0'.repeat(40)}`)).toEqual({ kind: 'none' });
	});

	it('an answer that is not hex was not read: undefined, never "none"', () => {
		for (const bad of [null, undefined, '', 'error', 42, '0xzz', {}]) {
			expect(parseAccountCode(bad)).toBeNull();
			expect(delegateOf(bad)).toBeUndefined();
		}
	});
});
