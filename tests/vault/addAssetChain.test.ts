import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { EVM_ADDRESS, LITECOIN_LEGACY_ADDRESS, SOLANA_ADDRESS, TRON_ADDRESS } from '../../src/lib/addressFormats';
import { DEFAULT_WALLET_CHAINS } from '../../src/lib/chains';
import { ADDED_WALLET_KEY } from '../../src/lib/vault/addedWallet';
import { sanitizeAddress } from '../../src/lib/wallets-service';

/**
 * The network the Vault's Add form saves a wallet under. Until December 2026 an older Litecoin
 * address (L… or M…) was taken for Solana, and choosing Litecoin by hand switched back to Solana.
 * Runs the form's own inline script against a small stand-in for the page. Addresses are invented
 * and only have each network's shape, except the Tron and Solana ones, which are public contracts.
 */

const source = readFileSync(path.resolve(__dirname, '../../src/components/dashboard/AddAssetTin.astro'), 'utf8');
const script = source.match(/<script is:inline>\n([\s\S]*?)<\/script>/)![1];

const LTC_L = `L${'Ex4mp'.repeat(6)}abc`;
const LTC_M = `M${LTC_L.slice(1)}`;
const LTC_SEGWIT = `ltc1q${'w7'.repeat(19)}`;
const BTC_LEGACY = `1${'ex4mp'.repeat(6)}abc`;
const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const SOLANA = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
const SOLANA_L = `L${SOLANA.slice(1)}`;
const EVM = `0x${'ab12'.repeat(10)}`;

function element(value = '') {
	const listeners: Record<string, ((e: unknown) => void)[]> = {};
	const classes = new Set<string>();
	return {
		value, textContent: '', placeholder: '', disabled: false, style: {} as Record<string, string>,
		dataset: {} as Record<string, string>,
		classes,
		classList: { toggle(name: string, on?: boolean) { if (on) classes.add(name); else classes.delete(name); } },
		addEventListener(type: string, fn: (e: unknown) => void) { (listeners[type] ??= []).push(fn); },
		fire(type: string) { (listeners[type] ?? []).forEach((fn) => fn({ type })); },
	};
}

type Answer = { status: number; body: unknown };

function openForm(answer?: Answer) {
	const select = element('bitcoin');
	const input = element();
	const button = element();
	const hint = element();
	const message = element();
	const parts: Record<string, unknown> = {
		'[data-add-chain]': select, '[data-add-address]': input, '[data-add-submit]': button,
		'[data-add-message]': message, '[data-chain-hint]': hint,
	};
	const tin = {
		...element(),
		dataset: {
			evmAddress: EVM_ADDRESS.source, litecoinLegacyAddress: LITECOIN_LEGACY_ADDRESS.source,
			tronAddress: TRON_ADDRESS.source, defaultChains: JSON.stringify(DEFAULT_WALLET_CHAINS),
			addedWalletKey: ADDED_WALLET_KEY,
		},
		querySelector: (s: string) => parts[s] ?? null,
		querySelectorAll: () => [],
	};
	const document = { readyState: 'complete', cookie: '', querySelector: (s: string) => (s === '.add-tin' ? tin : null), getElementById: () => null, addEventListener() {} };
	const fetch = vi.fn((_url: string, init?: { body: string }) =>
		init && answer
			? Promise.resolve({ ok: answer.status < 400, status: answer.status, json: () => (answer.body === undefined ? Promise.reject(new Error('not JSON')) : Promise.resolve(answer.body)) })
			: new Promise(() => {}));
	const stored = new Map<string, string>();
	const reload = vi.fn();
	const sessionStorage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) };
	new Function('window', 'document', 'fetch', 'sessionStorage', script)({ location: { reload } }, document, fetch, sessionStorage);
	return {
		select, input, hint, message, button, stored, reload,
		type(address: string) { input.value = address; input.fire('input'); },
		pick(chain: string) { select.value = chain; select.fire('change'); },
		/** Presses Add and returns the chains sent to the server. */
		add(): string[] {
			button.fire('click');
			return JSON.parse(fetch.mock.calls.find(([, init]) => init)![1]!.body).chains;
		},
	};
}

describe('the network the Add form picks', () => {
	it.each([
		['an L… address', LTC_L, ['litecoin']],
		['an M… address', LTC_M, ['litecoin']],
		['an ltc1… address', LTC_SEGWIT, ['litecoin']],
		['an older Bitcoin address', BTC_LEGACY, ['bitcoin']],
		['a Tron address', TRON, ['tron']],
		['a Solana address', SOLANA, ['solana']],
		['a Solana address that starts with L', SOLANA_L, ['solana']],
		['an EVM address', EVM, [...DEFAULT_WALLET_CHAINS]],
	])('%s', (_name, address, chains) => {
		const form = openForm();
		form.type(address);
		expect(form.add()).toEqual(chains);
	});

	it('the form gets the Litecoin pattern from addressFormats.ts', () => {
		expect(source).toContain('data-litecoin-legacy-address={LITECOIN_LEGACY_ADDRESS.source}');
		expect(SOLANA_ADDRESS.test(LTC_L)).toBe(true); // why the order matters
	});

	it('the server stores an older Litecoin address as typed', () => {
		expect(sanitizeAddress(LTC_L)).toBe(LTC_L);
		expect(sanitizeAddress(LTC_M)).toBe(LTC_M);
	});
});

describe('a network picked by hand', () => {
	it('stays when the address could be on it, picked before or after pasting', () => {
		const before = openForm();
		before.pick('litecoin');
		before.type(LTC_L);
		expect(before.add()).toEqual(['litecoin']);

		const after = openForm();
		after.type(LTC_L);
		after.pick('solana');
		expect(after.hint.textContent).toBe(''); // no leftover "Auto-detected: Litecoin"
		expect(after.add()).toEqual(['solana']);
	});

	it('gives way when the address cannot be on it', () => {
		const form = openForm();
		form.pick('litecoin');
		form.type(EVM);
		expect(form.select.value).toBe('ethereum');
	});

	it('Litecoin shows a Litecoin example in the empty field', () => {
		const form = openForm();
		form.pick('litecoin');
		expect(form.input.placeholder).toContain('ltc1');
	});
});

describe('after pressing Add', () => {
	const press = async (answer: Answer) => {
		const form = openForm(answer);
		form.type(EVM);
		form.add();
		await new Promise((done) => setTimeout(done, 0));
		return form;
	};

	it('keeps the new wallet for the reload, so the page can say which one was added', async () => {
		const form = await press({ status: 201, body: { id: 'w1' } });
		expect(form.stored.get(ADDED_WALLET_KEY)).toBe('w1');
		expect(form.reload).toHaveBeenCalledOnce();
		expect(source).toContain('data-added-wallet-key={ADDED_WALLET_KEY}');
	});

	it.each([
		['an answer that is not JSON', { status: 200, body: undefined }, 'Unable to add wallet.'],
		['an answer without a wallet', { status: 200, body: {} }, 'Unable to add wallet.'],
		['an address already tracked', { status: 409, body: { message: 'That address is already being tracked.' } }, 'That address is already being tracked.'],
		['a refused address', { status: 400, body: { message: 'Not a valid address.' } }, 'Not a valid address.'],
	])('%s is an error in the larger text, with no reload', async (_name, answer, text) => {
		const form = await press(answer);
		expect(form.message.textContent).toBe(text);
		expect(form.message.classes.has('add-tin__error-msg')).toBe(true);
		expect(form.reload).not.toHaveBeenCalled();
		expect(form.button.disabled).toBe(false);
	});

	it('a full plan shows the plan message, not an error', async () => {
		const form = await press({ status: 402, body: { message: 'Plan full.' } });
		expect([...form.message.classes]).toEqual(['add-tin__limit-msg']);
	});
});
