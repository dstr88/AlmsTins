import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { showMessagesChrome } from '../../src/lib/messagesChrome';

/**
 * Nothing from Messages on PetroTins, for now (Donnie, Dec 3, 2026): the pill, its badge and
 * unread fetch, and the two dialogs stay off every PetroTins page, whether it renders through
 * Layout.astro (/dashboard/petro-tins, /dashboard/petro-tins/upgrade) or through PetroTins' own
 * layouts (/petro-tins/*), and off the TradfiTins domain. The demo sample and the copy name no
 * PetroTins message.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

describe('showMessagesChrome', () => {
	it('is off on every PetroTins path, signed in or in the demo', () => {
		for (const pathname of [
			'/petro-tins',
			'/petro-tins/',
			'/petro-tins/docs',
			'/dashboard/petro-tins',
			'/dashboard/petro-tins/',
			'/dashboard/petro-tins/upgrade',
			'/Dashboard/Petro-Tins/upgrade',
			'/dashboard/petro-tins?tab=budget',
		]) {
			expect(showMessagesChrome({ hasUser: true, isDemo: false, pathname }), pathname).toBe(false);
			expect(showMessagesChrome({ hasUser: false, isDemo: true, pathname }), pathname).toBe(false);
		}
	});

	it('is off on the TradfiTins domain whatever the path', () => {
		expect(showMessagesChrome({ hasUser: true, isDemo: false, pathname: '/dashboard/vault', isTradfiDomain: true })).toBe(false);
	});

	it('is on for a signed-in member or the demo elsewhere, and off for a visitor', () => {
		for (const pathname of ['/dashboard/vault', '/dashboard/alerts', '/dashboard/research', '/wallet-checker']) {
			expect(showMessagesChrome({ hasUser: true, isDemo: false, pathname })).toBe(true);
			expect(showMessagesChrome({ hasUser: false, isDemo: true, pathname })).toBe(true);
			expect(showMessagesChrome({ hasUser: false, isDemo: false, pathname })).toBe(false);
		}
	});
});

describe('the layouts', () => {
	it('Layout.astro renders the pill, the dialogs and both scripts only behind showMessagesChrome', () => {
		const layout = read('src/layouts/Layout.astro');
		expect(layout).toContain("import { showMessagesChrome } from '@/lib/messagesChrome';");
		expect(layout).toMatch(/const showMessages = showMessagesChrome\(\{ hasUser: Boolean\(user\), isDemo, pathname: currentPath, isTradfiDomain \}\);/);
		// isTradfiDomain is declared before it is read.
		expect(layout.indexOf('const isTradfiDomain')).toBeLessThan(layout.indexOf('const showMessages'));
		// Every Messages block is inside a {showMessages && ( ... )} guard: the pill, the two dialogs,
		// the i18n script and the module script that fetches /api/messages/unread. Each guarded block
		// ends with its own ")}" at the block's indentation (the markup block at two tabs, a script
		// block at the line start); the marker must come before that end.
		const chunks = layout.split('{showMessages && (');
		expect(chunks.length).toBeGreaterThanOrEqual(4);
		for (const marker of ['id="messages-pill"', 'id="messages-dialog"', 'id="message-window"', '__messagesI18n = messagesI18n', "fetch('/api/messages/unread')"]) {
			const i = chunks.findIndex((c, n) => n > 0 && c.includes(marker));
			expect(i, `${marker} is inside a showMessages block`).toBeGreaterThan(0);
			const chunk = chunks[i];
			const end = Math.min(...['\n\t\t)}', '\n)}'].map((e) => chunk.indexOf(e)).filter((n) => n > -1));
			expect(chunk.indexOf(marker), `${marker} comes before its block closes`).toBeLessThan(end);
		}
		expect(chunks[0], 'nothing of Messages renders before the first guard').not.toMatch(/messages-pill|messages-dialog|message-window|\/api\/messages/);
	});

	it('the PetroTins layouts carry none of the Messages chrome', () => {
		for (const rel of ['src/layouts/PetroTinsLayout.astro', 'src/layouts/PetroTinsLegalLayout.astro']) {
			const text = read(rel);
			expect(text, rel).not.toMatch(/messages-pill|messages-dialog|message-window|\/api\/messages|messagesInbox|messagesChrome/);
		}
	});

	it('the PetroTins pages under Layout.astro are the paths the rule excludes', () => {
		// Keeps the test honest about which pages render through Layout.astro.
		expect(read('src/pages/dashboard/petro-tins.astro')).toMatch(/import Layout from '\.\.\/\.\.\/layouts\/Layout\.astro'/);
		expect(read('src/pages/dashboard/petro-tins/upgrade.astro')).toMatch(/import Layout from '\.\.\/\.\.\/\.\.\/layouts\/Layout\.astro'/);
	});
});

describe('no PetroTins message or copy', () => {
	it('the demo sample, the inbox module, the renderer, the copy and the endpoints never say PetroTins', () => {
		for (const rel of [
			'src/lib/demoAccountMessages.ts',
			'src/lib/messagesInbox.ts',
			'src/lib/messagesInboxRender.ts',
			'src/i18n/dashboard/messages.ts',
			'src/pages/api/messages/index.ts',
			'src/pages/api/messages/[id].ts',
			'src/pages/api/messages/read-all.ts',
			'src/pages/api/messages/unread.ts',
		]) {
			expect(read(rel), rel).not.toMatch(/petro/i);
		}
	});
});
