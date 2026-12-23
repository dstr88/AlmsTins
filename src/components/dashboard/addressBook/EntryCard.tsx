/**
 * One address in the book that isn't one of the user's own wallets (WalletCard.tsx): its name, the
 * address, when it was last used, and which of the user's wallets dealt with it. The name, the
 * address and QR all open its window.
 */

import React from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook, type AddressBookLocale } from '@/i18n/components/addressBook';
import { getQuarantine } from '@/i18n/components/quarantine';
import { shortenAddress } from '@/lib/addressDisplay';
import { isNullAddress, type DirectoryEntry } from '@/lib/addressLabels/directory';
import { SOURCE_RELEASED } from '@/lib/addressPoisoning';
import { isKnownTokenContract } from '@/lib/knownContracts';
import { formatDate } from '@/lib/format';
import type { Lang } from '@/lib/i18n/locale';
import { VerifyLabelBadge } from '@/components/verify/labels/VerifyLabelBadge';
import { NETWORK_NAME } from '@/lib/walletNetwork';
import { networkName } from './categoryOptions';
import { CopyPill, QrPill } from './Pills';

export type OpenEntry = (entry: DirectoryEntry, editing?: boolean) => void;

/** Names listed before "and 3 more". */
const NAMES_SHOWN = 3;

export function listNames(names: readonly string[], t: AddressBookLocale, lang: Lang): string {
	const unique = [...new Set(names)];
	const shown = unique.length > NAMES_SHOWN + 1 ? [...unique.slice(0, NAMES_SHOWN), t.andMore(unique.length - NAMES_SHOWN)] : unique;
	return new Intl.ListFormat(lang, { type: 'conjunction' }).format(shown);
}

/** An address as shown on the page: shortened, or nothing for a wallet that has none of its own. */
export function shownAddress(address: string): string {
	return address.startsWith('custom_') ? '' : shortenAddress(address);
}

/** The name to say for an entry, in a button's label. */
export const entryName = (e: DirectoryEntry) => e.name || shortenAddress(e.address);

/** Last used, how often, and the connections. */
export function EntryFacts({ entry, t, lang }: { entry: DirectoryEntry; t: AddressBookLocale; lang: Lang }) {
	if (entry.count === null) return null;
	const moved = entry.sent + entry.received;
	const times = entry.walletId ? t.transfers(entry.count) : moved > 0 ? t.transfers(moved) : t.callsOnly(entry.calls);
	const own = !!entry.walletId;
	return (
		<>
			<p className="ab-facts">
				{entry.count === 0 ? t.neverUsed : <>{entry.lastAt && <>{t.lastUsed(formatDate(entry.lastAt, lang, { timeZone: 'UTC' }))} · </>}{times}</>}
			</p>
			{entry.out.length > 0 && <p className="ab-links">{(own ? t.sendsTo : t.youPayFrom)(listNames(entry.out, t, lang))}</p>}
			{entry.in.length > 0 && <p className="ab-links">{(own ? t.paidFrom : t.paysYou)(listNames(entry.in, t, lang))}</p>}
		</>
	);
}

export function EntryCard({ entry, onOpen }: { entry: DirectoryEntry; onOpen: OpenEntry }) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const address = shownAddress(entry.address);
	const name = entryName(entry);
	// Copy and QR are made to be paid, so only an address coins are meant for has them.
	const payable = !!entry.network && (entry.kind === 'saved' || entry.kind === 'unnamed');
	const network = entry.label?.chain ? networkName(entry.label.chain) : entry.network ? NETWORK_NAME[entry.network] : null;
	return (
		<li className="ab-card">
			<div className="ab-card__head">
				<button type="button" className="ab-card__name" onClick={() => onOpen(entry)} aria-label={t.openEntry(name)}>
					{entry.name || <span className="ab-card__unnamed">{t.noName}</span>}
				</button>
				{network && <span className="ab-pill">{network}</span>}
				{entry.badge && <VerifyLabelBadge label={entry.badge} lang={lang} />}
				{entry.label?.source === SOURCE_RELEASED && <span className="q-released-badge">{getQuarantine(lang).releasedBadge}</span>}
			</div>
			{address && <button type="button" className="ab-address" onClick={() => onOpen(entry)} aria-label={t.openEntry(`${name}, ${address}`)}>{address}</button>}
			{entry.label?.phone_number && <p className="ab-phone">{entry.label.phone_number}</p>}
			{entry.kind === 'app' && isNullAddress(entry.address) && <p className="ab-facts">{t.nullAddress}</p>}
			{entry.kind === 'app' && isKnownTokenContract(entry.address) && <p className="ab-facts">{t.tokenContract}</p>}
			<EntryFacts entry={entry} t={t} lang={lang} />
			{payable && (
				<div className="ab-acts">
					{/* An address nobody named yet is for naming first, so it has no quick Copy. */}
					{entry.kind === 'unnamed'
						? <button type="button" className="ab-act" onClick={() => onOpen(entry, true)}>{t.addName}</button>
						: <CopyPill address={entry.address} />}
					<QrPill name={name} onClick={() => onOpen(entry)} />
				</div>
			)}
		</li>
	);
}
