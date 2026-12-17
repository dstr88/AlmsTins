/** The category and network choices of a saved address, shared by the add form and the edit form. */

import React from 'react';
import type { AddressLabelsLocale } from '@/i18n/components/addressLabels';
import { ADDRESS_BOOK_CHAINS, CHAINS, type ChainId } from '@/lib/chains';

export function networkName(chain: string): string {
	return Object.hasOwn(CHAINS, chain) ? CHAINS[chain as ChainId].name : chain;
}

export function CategorySelect({ value, onChange, t, id }: { value: string; onChange: (v: string) => void; t: AddressLabelsLocale; id?: string }) {
	return (
		<select id={id} className="ab-input ab-input--category" aria-label={t.details.fieldCategory} value={value} onChange={(e) => onChange(e.target.value)}>
			<option value="counterparty">{t.catCounterparty}</option>
			<option value="defi">{t.catDefiProtocol}</option>
			<option value="exchange">{t.catExchange}</option>
			<option value="own_wallet">{t.catPersonalWallet}</option>
			<option value="bridge">{t.catBridge}</option>
			<option value="other">{t.catOther}</option>
		</select>
	);
}

export function NetworkSelect({ value, onChange, t }: { value: string; onChange: (v: string) => void; t: AddressLabelsLocale }) {
	// A saved network that isn't one of the choices stays a choice, so an edit never drops it.
	const known = (ADDRESS_BOOK_CHAINS as readonly string[]).includes(value) || value === '';
	return (
		<select className="ab-input ab-input--network" aria-label={t.details.fieldChain} value={value} onChange={(e) => onChange(e.target.value)}>
			<option value="">{t.allChains}</option>
			{ADDRESS_BOOK_CHAINS.map((c) => <option key={c} value={c}>{networkName(c)}</option>)}
			{!known && <option value={value}>{networkName(value)}</option>}
		</select>
	);
}
