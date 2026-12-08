import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { en, es } from '@/i18n/dashboard/walletApprovals';
import { buildReport } from '@/lib/approvals/index';
import { buildDelegation } from '@/lib/approvals/delegation';
import type { ApprovalSpender, ApprovalsReport } from '@/lib/approvals/types';

/**
 * The Delegation block above the approvals list (DelegationBlock in WalletApprovals.tsx): what the
 * page says for a delegation found, for none, and for a network whose code couldn't be read.
 * Every address here is invented.
 */

// index.ts reaches the checker's OFAC mirror, which imports the database client: stubbed, never called.
vi.mock('@/lib/db', () => ({ db: { execute: async () => ({ rows: [] }), batch: async () => [] } }));
vi.mock('@/lib/i18n/clientLang', () => ({ getClientLang: () => 'en' }));

const OWNER = '0x1111111111111111111111111111111111111111';
const DELEGATE = `0x${'cd'.repeat(20)}`;
const NOW = Date.parse('2026-12-08T00:00:00Z');
const contract = (hits: string[], complete = true): ApprovalSpender =>
	({ address: DELEGATE, name: null, nameSource: null, lastActiveAt: null, lastActiveRead: true, checker: { hits, complete, goplus: true } });
const read = (item: ReturnType<typeof buildDelegation> | null = null) => ({ status: 'read' as const, approvals: [], delegation: { status: 'read' as const, item } });
const unread = { status: 'read' as const, approvals: [] };

describe('<DelegationBlock>', () => {
	let Block: (p: { report: ApprovalsReport; t: typeof en }) => React.ReactElement | null;
	beforeAll(async () => {
		(globalThis as any).React = React;
		Block = (await import('@/components/dashboard/WalletApprovals')).DelegationBlock as never;
	});
	const render = (report: ApprovalsReport, t = en) => renderToStaticMarkup(React.createElement(Block, { report, t }));

	it('none found: names the networks read, and draws no alarm', () => {
		const html = render(buildReport('w', OWNER, [read(), read(), read(), read()], NOW));
		expect(html).toContain('No delegation found on Ethereum, Polygon, Avalanche, Arbitrum.');
		expect(html).not.toContain('wa-deleg--found');
		expect(html).not.toContain(en.delegationLead);
	});

	it('a network whose code could not be read is said so, never folded into "none"', () => {
		const html = render(buildReport('w', OWNER, [read(), read(), unread, read()], NOW));
		expect(html).toContain('No delegation found on Ethereum, Polygon, Arbitrum.');
		expect(html).toContain('The delegation couldn’t be read on Avalanche. That doesn’t mean there is none.');
	});

	it('a delegation found: what it is, the contract, how to clear it, what to do if it is not yours', () => {
		const html = render(buildReport('w', OWNER, [read(buildDelegation('ethereum', contract([]))), read(), read(), read()], NOW));
		expect(html).toContain('wa-deleg--found');
		expect(html).toContain(en.delegationLead);
		expect(html).toContain('No flag. Still a risk until you clear it.');
		expect(html).toContain(`https://etherscan.io/address/${DELEGATE}`);
		expect(html).toContain('See the contract on Etherscan');
		expect(html).toContain('Almstins never asks you to sign anything.');
		expect(html).toContain('treat this wallet’s key as exposed');
		// The other networks still say what was read there.
		expect(html).toContain('No delegation found on Polygon, Avalanche, Arbitrum.');
	});

	it('a flagged contract says why, in words, in the "Revoke first" style', () => {
		const html = render(buildReport('w', OWNER, [read(), read(buildDelegation('polygon', contract(['stealingAttack'], false))), read(), read()], NOW));
		expect(html).toContain('wa-item--revoke_first');
		expect(html).toContain('The wallet checker&#x27;s sources flag this contract: theft');
		expect(html).toContain(en.checkerIncomplete.replace(/'/g, '&#x27;'));
	});

	it('a report from before delegations were read shows nothing, and it is written in Spanish too', () => {
		const old = { ...buildReport('w', OWNER, [read(), read(), read(), read()], NOW) } as Partial<ApprovalsReport>;
		delete old.delegations;
		expect(render(old as ApprovalsReport)).toBe('');
		expect(render(buildReport('w', OWNER, [read(buildDelegation('arbitrum', contract([]))), read(), read(), read()], NOW), es)).toContain('Esta wallet delegó en un contrato');
	});
});
