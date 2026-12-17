/**
 * One address in the book: its name, whose it is, the address, when it was last used, and which of
 * the user's own wallets dealt with it. The name, the address and the QR icon all open its window.
 * Used as a card in the two-column grid and, with `wide`, as a full-width row.
 */

import React from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook, type AddressBookLocale } from '@/i18n/components/addressBook';
import { getQuarantine } from '@/i18n/components/quarantine';
import { getWalletRisks } from '@/i18n/walletRisks';
import { shortenAddress } from '@/lib/addressDisplay';
import { isNullAddress, type DirectoryEntry } from '@/lib/addressLabels/directory';
import { SOURCE_RELEASED } from '@/lib/addressPoisoning';
import { isKnownTokenContract } from '@/lib/knownContracts';
import { formatDate } from '@/lib/format';
import type { Lang } from '@/lib/i18n/locale';
import { VerifyLabelBadge } from '@/components/verify/labels/VerifyLabelBadge';
import { networkName } from './categoryOptions';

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

const NETWORK_TEXT: Record<string, string> = { evm: 'EVM', btc: 'Bitcoin', ltc: 'Litecoin', sol: 'Solana', sui: 'Sui', trx: 'Tron' };

export function QrIcon() {
	return (
		<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
			<rect x="3" y="3" width="7" height="7" />
			<rect x="14" y="3" width="7" height="7" />
			<rect x="3" y="14" width="7" height="7" />
			<path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1" />
		</svg>
	);
}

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

export function EntryCard({ entry, onOpen, wide = false, warned = false }: { entry: DirectoryEntry; onOpen: OpenEntry; wide?: boolean; /** One of the user's wallets with a red security warning. */ warned?: boolean }) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const address = shownAddress(entry.address);
	const name = entryName(entry);
	// A QR code is made to be paid, so only an address coins are meant for has one.
	const qr = !!entry.network && (entry.kind === 'own' || entry.kind === 'saved' || entry.kind === 'unnamed');
	const network = entry.label?.chain ? networkName(entry.label.chain) : entry.network ? NETWORK_TEXT[entry.network] : null;
	return (
		<li className={`ab-card${wide ? ' ab-card--wide' : ''}`}>
			<div className="ab-card__head">
				<button type="button" className="ab-card__name" onClick={() => onOpen(entry)} aria-label={t.openEntry(name)}>
					{entry.name || <span className="ab-card__unnamed">{t.noName}</span>}
				</button>
				{entry.kind === 'own' && <span className="ab-pill ab-pill--own">{t.yours}</span>}
				{warned && <span className="ab-pill ab-pill--red">⚠ {getWalletRisks(lang).pill}</span>}
				{network && <span className="ab-pill">{network}</span>}
				{entry.badge && <VerifyLabelBadge label={entry.badge} lang={lang} />}
				{entry.label?.source === SOURCE_RELEASED && <span className="q-released-badge">{getQuarantine(lang).releasedBadge}</span>}
			</div>
			{address && (
				<div className="ab-card__address">
					<button type="button" className="ab-address" onClick={() => onOpen(entry)} aria-label={t.openEntry(`${name}, ${address}`)}>{address}</button>
					{qr && (
						<button type="button" className="ab-qr" onClick={() => onOpen(entry)} aria-label={t.showQr(name)} title={t.showQr(name)}>
							<QrIcon />
						</button>
					)}
				</div>
			)}
			{entry.label?.phone_number && <p className="ab-phone">{entry.label.phone_number}</p>}
			{entry.kind === 'app' && isNullAddress(entry.address) && <p className="ab-facts">{t.nullAddress}</p>}
			{entry.kind === 'app' && isKnownTokenContract(entry.address) && <p className="ab-facts">{t.tokenContract}</p>}
			<EntryFacts entry={entry} t={t} lang={lang} />
			{entry.kind === 'unnamed' && (
				<button type="button" className="ab-btn ab-card__action" onClick={() => onOpen(entry, true)}>{t.addName}</button>
			)}
		</li>
	);
}
