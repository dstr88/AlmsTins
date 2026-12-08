/**
 * EIP-7702 delegation in the public wallet checker: a notice above the result when the address
 * runs a contract's code on a chain that was read, and the per-chain lines in the Activity tab.
 *
 * The facts come from /api/wallet-activity (src/lib/evmActivity.ts reads the address's code;
 * src/lib/walletChecker.ts asks the checker's sources about each contract). A delegation is a
 * fact about the address and never part of the verdict. Red when the checker's sources flag the
 * contract, amber otherwise; nothing here is drawn as fine, and a chain that was not read is
 * said so, never shown as "none".
 */

import React from 'react';
import { CopyButton } from '@/components/ui/CopyButton';
import PoweredByGoPlus from '@/components/PoweredByGoPlus';
import { shortenAddress } from '@/lib/addressDisplay';
import { approvalCheckerName, explorerAddressUrl } from '@/lib/approvals/links';
import { APPROVAL_CHAINS, type ApprovalChain } from '@/lib/chains';
import { delegationSummary, type ActivityChain, type WalletActivity } from '@/lib/walletActivity';
import { getCheckerDelegation } from '@/i18n/components/checkerDelegation';
import { getWalletApprovals } from '@/i18n/dashboard/walletApprovals';
import type { Lang } from '@/lib/i18n/locale';
import './poisoning/poisonWarning.css';
import './CheckerDelegation.css';

const isExplorerChain = (id: string): id is ApprovalChain => (APPROVAL_CHAINS as readonly string[]).includes(id);
const names = (list: ActivityChain[]) => list.map((c) => c.name).join(', ');

/** The notice above the result. Renders nothing when no delegation was found. */
export function CheckerDelegation({ activity, lang, poweredByGoPlus }: {
	activity: WalletActivity | null | undefined;
	lang: Lang;
	/** The GoPlus credit's wording (the checker's own string), shown when GoPlus answered for a contract. */
	poweredByGoPlus: string;
}) {
	const { found } = delegationSummary(activity?.chains);
	if (found.length === 0) return null;
	const t = getCheckerDelegation(lang);
	const hitWords = getWalletApprovals(lang).checkerHit;
	const flagged = found.some((c) => c.delegation.hits.length > 0);

	return (
		<div className={`poison-warning${flagged ? ' poison-warning--red' : ''} checker-delegation`} role="alert">
			<p className="checker-delegation__title">
				<span className="poison-warning__lead">⚠ </span>
				{t.title}
			</p>
			<p className="checker-delegation__text">{t.body(names(found))}</p>
			<ul className="checker-delegation__list">
				{found.map((c) => {
					const d = c.delegation;
					return (
						<li key={c.id} className="checker-delegation__item">
							<span className="checker-delegation__chain">{t.onChain(c.name)}</span>
							<span className="checker-delegation__contract">
								{t.contractLabel}: <code>{d.delegate}</code>
								<CopyButton value={d.delegate} variant="icon" />
								{isExplorerChain(c.id) && (
									<a href={explorerAddressUrl(c.id, d.delegate)} target="_blank" rel="noopener noreferrer">
										{t.viewOn(approvalCheckerName(c.id))}
									</a>
								)}
							</span>
							<span className="checker-delegation__check">
								{d.hits.length > 0
									? t.flagged(d.hits.map((h) => hitWords[h] ?? h).join(', '))
									: d.checked ? t.noReport : t.notFullyChecked}
							</span>
						</li>
					);
				})}
			</ul>
			<p className="checker-delegation__text">{t.own}</p>
			<p className="checker-delegation__note">{t.fact}</p>
			{found.some((c) => c.delegation.goplus) && <PoweredByGoPlus label={poweredByGoPlus} />}
		</div>
	);
}

/** The Activity tab's delegation lines: where one was found, where none was, and where it could not be read. */
export function ActivityDelegations({ chains, lang }: { chains: ActivityChain[]; lang: Lang }) {
	const { found, none, unread } = delegationSummary(chains);
	if (found.length === 0 && none.length === 0 && unread.length === 0) return null;
	const t = getCheckerDelegation(lang);
	return (
		<div className="wallet-activity__chains">
			<p className="wallet-activity__heading">{t.panelHeading}</p>
			{found.length > 0 && (
				<ul className="wallet-activity__chain-list">
					{found.map((c) => (
						<li key={c.id} className="wallet-activity__chain activity-delegation__found">
							{t.panelFound(c.name, shortenAddress(c.delegation.delegate))}
						</li>
					))}
				</ul>
			)}
			{none.length > 0 && <p className="wallet-activity__not-checked">{t.panelNone(names(none))}</p>}
			{unread.length > 0 && <p className="wallet-activity__not-checked">{t.panelUnread(names(unread))}</p>}
			<p className="wallet-activity__source">{t.panelNote}</p>
		</div>
	);
}

export default CheckerDelegation;
