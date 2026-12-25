/**
 * The security warnings on one of the user's own wallets: what each risk is, what to do, and where.
 * Red first. Used by a wallet's Details, the address window, the checker and the Vault, so the
 * four always say the same. Rules: src/lib/walletRisks/rules.ts. Wording: src/i18n/walletRisks.ts.
 */

import React, { useState } from 'react';
import { getWalletRisks, riskChainName } from '@/i18n/walletRisks';
import type { Lang } from '@/lib/i18n/locale';
import { explorerAddressUrl, revokeCashUrl } from '@/lib/approvals/links';
import { formatDate } from '@/lib/format';
import type { WalletRisk, WalletRiskView } from '@/lib/walletRisks/rules';
import { answerQuestion } from './riskEvents';
import { FoldedToCancelList, ToCancelList } from './ToCancel';
import './walletRisks.css';

function RiskLinks({ risk, address, lang }: { risk: WalletRisk; address: string; lang: Lang }) {
	const t = getWalletRisks(lang);
	const revoke = risk.code === 'approval' ? [risk.chain] : risk.code === 'revoke_first' ? risk.chains : [];
	if (!revoke.length && risk.code !== 'delegation') return null;
	return (
		<p className="wrisk__links">
			{revoke.map((c) => <a key={c} href={revokeCashUrl(c, address)} target="_blank" rel="noopener noreferrer">{t.revokeLink(riskChainName(c))} ↗</a>)}
			{(risk.code === 'delegation' || risk.code === 'approval') && (
				<a href={explorerAddressUrl(risk.chain, risk.contract)} target="_blank" rel="noopener noreferrer">{t.contractLink} ↗</a>
			)}
		</p>
	);
}

/**
 * The boxes: one for the red risks, one for the amber ones. Nothing when there are none. `foldList`
 * keeps a long list of approvals closed until the user opens it.
 */
export function RiskBoxes({ view, lang, level, foldList = false }: { view: WalletRiskView; lang: Lang; level?: WalletRisk['level']; foldList?: boolean }) {
	const t = getWalletRisks(lang);
	return (
		<>
			{(['red', 'amber'] as const).map((lv) => {
				const risks = view.risks.filter((r) => r.level === lv && (!level || level === lv));
				if (!risks.length) return null;
				return (
					<div key={lv} className={`wrisk wrisk--${lv}`} role={lv === 'red' ? 'alert' : 'note'}>
						<p className="wrisk__title"><span aria-hidden="true">⚠ </span>{lv === 'red' ? t.redTitle : t.amberTitle}</p>
						<ul className="wrisk__list">
							{risks.map((r) => {
								const { what, fix } = t.risk(r);
								return (
									<li key={r.key}>
										<p>{what}</p>
										{r.code === 'revoke_first' && (foldList ? <FoldedToCancelList risk={r} lang={lang} /> : <ToCancelList risk={r} lang={lang} />)}
										<p className="wrisk__fix">{fix}</p>
										<RiskLinks risk={r} address={view.address} lang={lang} />
									</li>
								);
							})}
						</ul>
						{lv === 'red' && <p className="wrisk__small">{t.cantStop}</p>}
					</div>
				);
			})}
		</>
	);
}

/** "Was this wallet made on a website or in a browser?", and the answer once there is one. */
export function BrowserQuestion({ view, lang }: { view: WalletRiskView; lang: Lang }) {
	const t = getWalletRisks(lang);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	if (!view.browser) return null;
	async function answer(a: 'yes' | 'no' | null) {
		setBusy(true);
		setFailed(!(await answerQuestion(view.walletId, a)));
		setBusy(false);
	}
	const failure = failed && <p className="wrisk__small" role="alert">{t.saveFailed}</p>;
	if (view.browser !== 'ask') {
		return (
			<div className="wrisk-answer">
				<p>
					{view.browser === 'yes' ? t.answeredYes : t.answeredNo}{' '}
					<button type="button" className="wrisk__link" disabled={busy} onClick={() => answer(null)}>{t.changeAnswer}</button>
				</p>
				{failure}
			</div>
		);
	}
	return (
		<div className="wrisk wrisk--ask" role="group" aria-label={t.question}>
			<p className="wrisk__title">{t.question}</p>
			<p>{t.questionWhy}</p>
			<div className="wrisk__buttons">
				<button type="button" disabled={busy} onClick={() => answer('yes')}>{t.yes}</button>
				<button type="button" disabled={busy} onClick={() => answer('no')}>{t.no}</button>
			</div>
			{failure}
		</div>
	);
}

/** When the wallet was checked and what is missing. Says plainly that no warning is not an all-clear. */
export function RiskStatus({ view, lang }: { view: WalletRiskView; lang: Lang }) {
	const t = getWalletRisks(lang);
	return (
		<div className="wrisk-status">
			{view.checkedAt === null ? <p>{t.notChecked}</p> : view.risks.length === 0 && <p>{t.noWarning(formatDate(view.checkedAt, lang))}</p>}
			{view.unfinished.length > 0 && <p>{t.unfinished(new Intl.ListFormat(lang, { type: 'conjunction' }).format(view.unfinished.map(riskChainName)))}</p>}
		</div>
	);
}

/** Everything about one wallet: the warnings, the question and the state of the last check. */
export function WalletRiskNotice({ view, lang }: { view: WalletRiskView; lang: Lang }) {
	return (
		<>
			<RiskBoxes view={view} lang={lang} />
			<BrowserQuestion view={view} lang={lang} />
			<RiskStatus view={view} lang={lang} />
		</>
	);
}
