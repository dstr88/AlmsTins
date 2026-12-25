/**
 * The approvals behind an amber "Revoke first" warning, one by one: who holds each (the contract's
 * public name, or its short address), what it can take and where, why it should go first and when
 * it was given (owner decision, Dec 17, 2026). Used by the warning box and by the pill on a wallet
 * card. Dates are drawn in UTC, so the server and the browser draw the same text.
 */

import React from 'react';
import { getWalletRisks } from '@/i18n/walletRisks';
import type { Lang } from '@/lib/i18n/locale';
import { shortenAddress } from '@/lib/addressDisplay';
import { explorerAddressUrl } from '@/lib/approvals/links';
import type { ChainApprovalToCancel, WalletRisk } from '@/lib/walletRisks/rules';
import './walletRisks.css';

type RevokeFirst = Extract<WalletRisk, { code: 'revoke_first' }>;

export const contractName = (i: ChainApprovalToCancel, lang: Lang): string =>
	i.name || getWalletRisks(lang).unnamedContract(shortenAddress(i.contract));

/** How many the list leaves out: the count is kept in full, the list up to a cap per network. */
const leftOut = (r: RevokeFirst, shown: number): number => Math.max(0, r.count - shown);

/** The full list, in a wallet's warning box. */
export function ToCancelList({ risk, lang }: { risk: RevokeFirst; lang: Lang }) {
	const t = getWalletRisks(lang);
	if (!risk.items) return <p className="wrisk__small">{t.namesMissing}</p>;
	const more = leftOut(risk, risk.items.length);
	return (
		<ul className="wrisk__cancel">
			{risk.items.map((i) => (
				<li key={`${i.chain}:${i.id}`}>
					<a href={explorerAddressUrl(i.chain, i.contract)} target="_blank" rel="noopener noreferrer">{contractName(i, lang)}</a>{' '}
					{t.canTake(i)}
					<span className="wrisk__why">{t.why(i)}</span>
				</li>
			))}
			{more > 0 && <li className="wrisk__more">{t.moreToCancel(more)}</li>}
		</ul>
	);
}

/** The same list, closed until the user opens it, where something else on the screen matters more. */
export function FoldedToCancelList({ risk, lang }: { risk: RevokeFirst; lang: Lang }) {
	if (!risk.items) return <ToCancelList risk={risk} lang={lang} />;
	return (
		<details className="wrisk__fold">
			<summary>{getWalletRisks(lang).showList}</summary>
			<ToCancelList risk={risk} lang={lang} />
		</details>
	);
}

/** At most this many in the pill's hover list. */
export const TIP_ITEMS = 5;

/** The short lines a wallet card's pill shows on hover: who, and what it can take. */
export function tipLines(risk: WalletRisk, lang: Lang): string[] {
	const t = getWalletRisks(lang);
	if (risk.code === 'revoke_first') {
		if (!risk.items) return [t.namesMissing];
		const lines = risk.items.slice(0, TIP_ITEMS).map((i) => `${contractName(i, lang)} ${t.canTake(i)}`);
		const more = leftOut(risk, Math.min(TIP_ITEMS, risk.items.length));
		return more > 0 ? [...lines, t.moreToCancel(more)] : lines;
	}
	return [t.risk(risk).what];
}

/**
 * The amber pill on a wallet card. It says what the warning is ("3 approvals to cancel"), lists
 * them on hover or keyboard focus, and opens the wallet's Details when pressed (a phone has no
 * hover, so a tap goes straight to the list).
 */
export function AmberPill({ risks, walletId, lang, onOpen }: { risks: readonly WalletRisk[]; walletId: string; lang: Lang; onOpen: () => void }) {
	const t = getWalletRisks(lang);
	const amber = risks.filter((r) => r.level === 'amber');
	if (!amber.length) return null;
	const tipId = `wrisk-tip-${walletId}`;
	return (
		<span className="wrisk-pill">
			<button type="button" className="ab-pill ab-pill--amber wrisk-pill__btn" aria-describedby={tipId} onClick={onOpen}>
				{amber.map((r) => t.amberPill(r)).join(' · ')}
			</button>
			<span role="tooltip" id={tipId} className="wrisk-pill__tip">
				{amber.flatMap((r) => tipLines(r, lang)).map((line, n) => <span key={n} className="wrisk-pill__line">{line}</span>)}
			</span>
		</span>
	);
}
