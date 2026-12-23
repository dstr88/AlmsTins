/**
 * Tether's freeze list in the public wallet checker: the notice above the result for a Tron address.
 * Red when Tether has frozen it, amber when the list could not be read, and nothing when the list
 * was read and the address isn't on it (the Safety tab's row says so, in plain gray: "not frozen"
 * is not an all-clear). Read by src/lib/tron/tetherFreeze.ts through /api/wallet-check.
 */

import React from 'react';
import type { WalletCheckResult } from '@/lib/walletChecker';
import { getCheckerTetherFreeze } from '@/i18n/components/checkerTetherFreeze';
import type { Lang } from '@/lib/i18n/locale';
import './poisoning/poisonWarning.css';
import './CheckerTetherFreeze.css';

type FreezeFacts = Pick<WalletCheckResult, 'flags' | 'coverage'>;

/** What the result says about the freeze list; null when it was not asked (any chain but Tron). */
export function tetherFreezeState(result: FreezeFacts | null | undefined): 'frozen' | 'not_frozen' | 'unread' | null {
	if (result?.flags?.tetherFrozen === true) return 'frozen';
	const coverage = result?.coverage?.tetherFreeze;
	return coverage === 'ran' ? 'not_frozen' : coverage === 'error' ? 'unread' : null;
}

export function CheckerTetherFreeze({ result, lang }: { result: FreezeFacts; lang: Lang }) {
	const state = tetherFreezeState(result);
	if (state !== 'frozen' && state !== 'unread') return null;
	const t = getCheckerTetherFreeze(lang);
	const frozen = state === 'frozen';

	return (
		<div className={`poison-warning${frozen ? ' poison-warning--red' : ''} checker-freeze`} role="alert">
			<p className="checker-freeze__title">
				<span className="poison-warning__lead">⚠ </span>
				{frozen ? t.frozen : t.unreadTitle}
			</p>
			<p className="checker-freeze__text">{frozen ? t.frozenBody : t.unreadBody}</p>
			{frozen && <p className="checker-freeze__note">{t.frozenWhy}</p>}
		</div>
	);
}
