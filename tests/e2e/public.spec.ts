import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Public page smoke tests — no authentication required. Run on every push and
 * every 6h against the live site.
 *
 * Kept deliberately ROBUST: assert only stable, visible public content (the
 * homepage hub + the public tool pages). The hub redesign moved the actual
 * sign-in controls into a dropdown pill, so we no longer assert on the auth
 * form internals here — that belongs in an authenticated/interaction test.
 */

test.describe('Homepage hub', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/login');
		// The hub hero <h1> is the stable anchor that the page has rendered.
		await expect(page.locator('h1').first()).toBeVisible({ timeout: 15000 });
	});

	test('loads with the Almstins title', async ({ page }) => {
		await expect(page).toHaveTitle(/almstins/i);
	});

	test('shows the three product doors', async ({ page }) => {
		await expect(page.getByRole('heading', { name: /wallet checker/i }).first()).toBeVisible();
		await expect(page.getByRole('heading', { name: /wallet watcher/i }).first()).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Verify', exact: true }).first()).toBeVisible();
	});
});

test.describe('Public tool pages stay public (no login redirect)', () => {
	test('wallet checker loads', async ({ page }) => {
		await page.goto('/wallet-checker');
		await expect(page).not.toHaveURL(/\/login/);
		await expect(page).toHaveURL(/wallet-checker/);
	});

	test('verify loads', async ({ page }) => {
		await page.goto('/verify');
		await expect(page).not.toHaveURL(/\/login/);
		await expect(page).toHaveURL(/\/verify/);
	});
});

/**
 * The three free checkers are the first page many visitors open, and a fast visitor pastes an
 * address before the page's scripts have loaded. The browser keeps that text in the box, but React
 * never heard about it, so the Check button stayed gray (src/components/ui/useEarlyText.ts).
 *
 * Each test holds the scripts back, types, then lets them load. The check's own endpoints are
 * answered here, so no run asks the live site or its data providers anything.
 */
test.describe('Text entered before the page has loaded', () => {
	const EARLY = '0x00000000000000000000000000000000000000a1';
	const LATER = '0x00000000000000000000000000000000000000c3';
	const FROM_URL = '0x00000000000000000000000000000000000000b2';
	const CHECK_ENDPOINTS = /\/api\/(verify\/lookup|wallet-check|wallet-activity|dapp-check)\b/;

	/** Opens `path` with its scripts held back; `load()` lets them through and waits for the checker. */
	async function openHeld(page: Page, path: string, box: string) {
		const asked: string[] = [];
		await page.route(CHECK_ENDPOINTS, (route) => {
			const request = route.request();
			asked.push(decodeURIComponent(request.url()) + (request.postData() ?? ''));
			return route.fulfill({ status: 503, json: { ok: false, error: 'stubbed by the test' } });
		});

		let release = () => {};
		const held = new Promise<void>((resolve) => { release = resolve; });
		await page.route('**/*', async (route) => {
			if (route.request().resourceType() === 'script') await held;
			return route.fallback();
		});

		// 'commit': the later load events wait for the very scripts being held.
		await page.goto(path, { waitUntil: 'commit' });
		const field = page.locator(box);
		const island = page.locator('astro-island', { has: field });
		await expect(field).toBeVisible();
		await expect(island).toHaveAttribute('ssr');

		const load = async () => {
			release();
			// Astro drops `ssr` from the island once React has taken it over.
			await expect(island).not.toHaveAttribute('ssr', { timeout: 15000 });
		};
		return { field, load, asked };
	}

	const CHECKERS = [
		{ name: 'verify scanner', path: '/verify/scan', box: '.vs__input', button: '.vs__btn' },
		{ name: 'wallet checker', path: '/wallet-checker', box: '#wallet-input', button: 'astro-island:has(#wallet-input) button:has-text("Check Wallet")' },
		{ name: 'verify page', path: '/verify', box: '#vcf-value', button: '.vcf__btn' },
	];

	for (const { name, path, box, button } of CHECKERS) {
		test(`${name}: the button checks it and the text stays in the box`, async ({ page }) => {
			const { field, load, asked } = await openHeld(page, path, box);
			await field.fill(EARLY);
			await load();

			await expect(field).toHaveValue(EARLY);
			await expect(page.locator(button)).toBeEnabled();
			expect(asked, 'nothing is checked before the button is pressed').toEqual([]);

			await page.locator(button).click();
			await expect.poll(() => asked.length).toBeGreaterThan(0);
			for (const request of asked) expect(request).toContain(EARLY);
			await expect(field).toHaveValue(EARLY);

			// From here the box works as usual: what is typed now replaces the early text.
			await expect(page.locator(button)).toBeEnabled();
			asked.length = 0;
			await field.fill(LATER);
			await page.locator(button).click();
			await expect.poll(() => asked.length).toBeGreaterThan(0);
			for (const request of asked) expect(request).toContain(LATER);
			await expect(field).toHaveValue(LATER);
		});
	}

	for (const { name, path, box } of CHECKERS.slice(0, 2)) {
		test(`${name}: an address from the link is still the one checked`, async ({ page }) => {
			const { field, load, asked } = await openHeld(page, `${path}?address=${FROM_URL}`, box);
			await load();
			await expect.poll(() => asked.length).toBeGreaterThan(0);
			for (const request of asked) expect(request).toContain(FROM_URL);
			await expect(field).toHaveValue(FROM_URL);
		});
	}
});
