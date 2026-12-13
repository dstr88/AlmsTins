/**
 * What a bc1…/ltc1… address's own format says about paying it (src/lib/segwitAddress.ts): a typo,
 * a broken address, one anyone can take coins from (the Dec 2026 $1.1M loss), or a version Bitcoin
 * doesn't use yet. Read in the browser from the address alone, so nothing extra is sent anywhere.
 * Renders nothing for a good address or anything that isn't a segwit address.
 *
 * One component for every screen that takes an address (Donnie, Dec 13, 2026): the wallet checker,
 * Verify's first-run card and its add form. Words in src/i18n/components/addressFormat.ts, look in
 * poisonWarning.css (the red warning people already know from look-alikes and "Do not send").
 */

import React from 'react';
import { readSegwitAddress } from '@/lib/segwitAddress';
import { getAddressFormat } from '@/i18n/components/addressFormat';
import type { Lang } from '@/lib/i18n/locale';
import './poisonWarning.css';

export function AddressFormatWarning({ address, lang, compact = false }: {
	address: string;
	lang: Lang;
	/** Under a form field: a smaller box with no outer margin. */
	compact?: boolean;
}) {
	const reading = readSegwitAddress(address);
	if (!reading || reading.verdict === 'ok') return null;
	const t = getAddressFormat(lang);
	const red = reading.verdict !== 'unused-version';
	const classes = [
		'poison-warning',
		red ? 'poison-warning--red' : '',
		'address-format-warning',
		red ? 'address-format-warning--stop' : '',
		compact ? 'address-format-warning--compact' : '',
	].filter(Boolean).join(' ');

	return (
		<div className={classes} role={red ? 'alert' : 'status'} data-verdict={reading.verdict}>
			<p className="address-format-warning__title">
				<span className="poison-warning__lead">{red ? '⛔ ' : '⚠ '}</span>
				{t.title[reading.verdict]}
			</p>
			<p className="address-format-warning__body">{t.body[reading.verdict]}</p>
		</div>
	);
}
