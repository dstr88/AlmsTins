import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { QuarantineEntry } from '../../src/lib/quarantineEntry';

/**
 * The Addresses page is drawn on the server (UTC) and again in the browser (the reader's zone). A
 * date in the reader's zone made the two differ, so React threw the server's page away and drew it again.
 */

(globalThis as Record<string, unknown>).React = React; // some components rely on the app's automatic JSX
const ZONE = process.env.TZ;
afterEach(() => { if (ZONE === undefined) delete process.env.TZ; else process.env.TZ = ZONE; });

const SAM = `0xabcd${'1'.repeat(32)}9876`;
const LATE = '2026-10-30T02:30:00Z'; // still October 29 in New York
const label = { id: 'l1', address: SAM, label: 'Sam', source: 'user', category: 'counterparty', chain: null, notes: null, phone_number: null, do_not_send: 0 };
const quarantine: QuarantineEntry[] = [
	{ address: `0xabcd${'7'.repeat(32)}9876`, signal: 'both', imitates: { address: SAM, label: 'Sam' }, byUser: false, firstAt: LATE, transfers: 3, usdIn: 0, wallets: [] },
	{ address: `0x${'6'.repeat(40)}`, signal: null, imitates: null, byUser: true, firstAt: LATE, transfers: 1, usdIn: 0, wallets: [], quarantinedAt: LATE },
];

/** The page's HTML as a process in this time zone draws it. */
async function draw(zone: string): Promise<string> {
	process.env.TZ = zone;
	vi.resetModules();
	const { AddressLabels } = await import('../../src/components/dashboard/AddressLabels');
	const { EMPTY_DIRECTORY } = await import('../../src/lib/addressLabels/directory');
	const wallets = [{ id: 'w1', address: `0x${'c'.repeat(40)}`, label: 'Main', chains: ['ethereum'], ownerLabel: null }];
	const directory = {
		...EMPTY_DIRECTORY, known: true,
		wallets: [{ id: 'w1', address: wallets[0].address, label: 'Main', count: 2, lastAt: LATE }],
		accounts: [{ key: 'cex:coinbase:a', source: 'coinbase', exchange: 'Coinbase', name: 'Coinbase', count: 5, lastAt: LATE }],
	};
	return renderToString(createElement(AddressLabels, { labels: [label], wallets, quarantine, directory } as never));
}

describe('the Addresses page', () => {
	it('is the same on the server and in a browser in any time zone', async () => {
		const server = await draw('UTC');
		expect(server).toContain('Oct 30, 2026');
		expect(await draw('America/New_York')).toBe(server);
		expect(await draw('Asia/Tokyo')).toBe(server);
	}, 30_000);
});
