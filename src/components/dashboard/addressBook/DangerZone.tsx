/**
 * The Danger zone: addresses the user should not send to. Look-alikes of saved addresses, shown in
 * full with the characters that differ in red; addresses the user quarantined; and addresses they
 * marked "Do not send". No QR icon, no copy button and no "Add a name" here: the way out is the
 * Quarantine page, which asks first. Addresses that only ever sent tiny amounts stay there too.
 */

import React from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { getDoNotSend } from '@/i18n/components/doNotSend';
import { getQuarantine } from '@/i18n/components/quarantine';
import { DiffLine } from '@/components/poisoning/LookalikePrompt';
import { metaOf, reasonOf } from '@/components/poisoning/quarantineText';
import { differingPositions } from '@/lib/addressPoisoning';
import type { DirectoryEntry } from '@/lib/addressLabels/directory';
import { EntryFacts, entryName, type OpenEntry } from './EntryCard';

function DangerRow({ entry, onOpen }: { entry: DirectoryEntry; onOpen: OpenEntry }) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const dT = getDoNotSend(lang);
	const qT = getQuarantine(lang);
	const q = entry.quarantine;
	return (
		<li className="ab-danger__row">
			<div className="ab-card__head">
				{(entry.name || q?.saved) && <span className="ab-danger__name">{entry.name ?? qT.wasSavedAs(q!.saved!.label)}</span>}
				{entry.walletId && <span className="ab-pill ab-pill--own">{t.yours}</span>}
				{(entry.label?.do_not_send || q?.saved?.doNotSend) && <span className="dns-pill">⛔ {dT.pill}</span>}
			</div>
			{q?.imitates ? (
				<DiffLine value={entry.address} marks={differingPositions(entry.address, q.imitates.address)} />
			) : (
				<code className="ab-danger__address">{entry.address}</code>
			)}
			{q && <p className="ab-danger__reason">{q.byUser ? '☠ ' : '⚠ '}{reasonOf(qT, q)}</p>}
			{q?.note && <p className="ab-links">{qT.yourNote}: {q.note}</p>}
			{entry.label?.notes && <p className="ab-links">{entry.label.notes}</p>}
			{q ? <p className="ab-facts">{metaOf(qT, q, lang)}</p> : <EntryFacts entry={entry} t={t} lang={lang} />}
			<button type="button" className="ab-btn ab-card__action" onClick={() => onOpen(entry)} aria-label={t.openEntry(entryName(entry))}>
				{t.details}
			</button>
		</li>
	);
}

export function DangerZone({ entries, dustCount, quarantined, onOpen }: {
	entries: DirectoryEntry[];
	dustCount: number;
	/** Addresses in quarantine of any kind, for the link. */
	quarantined: number;
	onOpen: OpenEntry;
}) {
	const t = getAddressBook(getClientLang());
	if (entries.length === 0 && quarantined === 0) return null;
	const link = quarantined > 0 && (
		<a className="q-link" href="/dashboard/quarantine">{dustCount > 0 ? t.dustLink(dustCount) : t.openQuarantine} →</a>
	);
	if (entries.length === 0) return link || null;
	return (
		<section className="ab-danger" aria-labelledby="ab-danger-title">
			<h3 id="ab-danger-title" className="ab-danger__title"><span aria-hidden="true">⚠ </span>{t.dangerHeading}</h3>
			<p className="ab-section__intro">{t.dangerIntro}</p>
			<ul className="ab-danger__list">{entries.map((e) => <DangerRow key={e.id} entry={e} onOpen={onOpen} />)}</ul>
			{link}
		</section>
	);
}
