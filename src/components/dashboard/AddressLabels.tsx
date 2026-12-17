/**
 * The address book on the Addresses page: every address in the user's history, most used first, in
 * sections (src/lib/addressLabels/directory.ts). This is the one place an address is named; every
 * other screen links here (src/lib/addressLabels/addressLink.ts). The pieces are in ./addressBook/.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { QuarantinePrompt } from '@/components/poisoning/QuarantinePrompt';
import { addressFromHash } from '@/lib/addressLabels/addressLink';
import { allEntries, buildAddressBook, entryFor, searchSections, EMPTY_DIRECTORY, type AddressLabel, type DirectoryData, type DirectoryEntry } from '@/lib/addressLabels/directory';
import type { QuarantineEntry } from '@/lib/quarantineEntry';
import { AddressDetailsModal } from './AddressDetailsModal';
import { AddressForm, type FormSeed } from './addressBook/AddressForm';
import { DangerZone } from './addressBook/DangerZone';
import { codeOf, dismiss, readDismissed } from './addressBook/dismissedGuesses';
import { EntryCard } from './addressBook/EntryCard';
import { ExchangeRow } from './addressBook/ExchangeRow';
import { useAddressBook } from './addressBook/useAddressBook';
import { useWalletRisks } from '@/components/walletRisks/riskEvents';
import type { WalletRiskView } from '@/lib/walletRisks/rules';
import '@/components/poisoning/quarantine.css';
import '@/components/poisoning/poisonWarning.css';
import './doNotSend.css';
import './addressBook/addressBook.css';

export type { AddressLabel };

type Props = {
	labels: AddressLabel[];
	/** The quarantine (src/lib/quarantine.ts): the Danger zone, and the link to the rest. */
	quarantine?: QuarantineEntry[];
	/** What the account's history says about every address (addressDirectory.ts). */
	directory?: DirectoryData;
	/** Security warnings on the user's own wallets (src/lib/walletRisks), or null when they couldn't be read. */
	risks?: WalletRiskView[] | null;
};

const NO_QUARANTINE: QuarantineEntry[] = [];
/** Cards shown in a long section before "Show more". */
const PAGE = { wallets: 40, unnamed: 10, apps: 12 };

function Section({ id, title, intro, children }: { id: string; title: string; intro: string; children: React.ReactNode }) {
	return (
		<section className="ab-section" aria-labelledby={id}>
			<h3 id={id} className="ab-section__title">{title}</h3>
			<p className="ab-section__intro">{intro}</p>
			{children}
		</section>
	);
}

/** A list that shows its first entries, then more on request. */
function Entries({ entries, first, wide = false, warned, onOpen }: { entries: DirectoryEntry[]; first: number; wide?: boolean; warned?: ReadonlySet<string>; onOpen: (e: DirectoryEntry, editing?: boolean) => void }) {
	const t = getAddressBook(getClientLang());
	const [shown, setShown] = useState(first);
	const left = entries.length - shown;
	return (
		<>
			<ul className={wide ? 'ab-rows' : 'ab-grid'}>
				{entries.slice(0, shown).map((e) => <EntryCard key={e.id} entry={e} wide={wide} warned={!!e.walletId && !!warned?.has(e.walletId)} onOpen={onOpen} />)}
			</ul>
			{left > 0 && (
				<button type="button" className="ab-btn ab-more" onClick={() => setShown(shown + Math.max(first, 20))}>
					{t.showMore(Math.min(left, Math.max(first, 20)))}
				</button>
			)}
		</>
	);
}

export function AddressLabels({ labels: initial, quarantine: initialQuarantine = NO_QUARANTINE, directory = EMPTY_DIRECTORY, risks: initialRisks = null }: Props) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const book = useAddressBook(initial, initialQuarantine);
	const risks = useWalletRisks(initialRisks);
	const warned = useMemo(() => new Set((risks ?? []).filter((v) => v.risks.some((r) => r.level === 'red')).map((v) => v.walletId)), [risks]);
	const [query, setQuery] = useState('');
	const [seed, setSeed] = useState<FormSeed | null>(null);
	const [dismissed, setDismissed] = useState<Set<string>>(new Set());
	useEffect(() => setDismissed(readDismissed()), []);

	const sections = useMemo(
		() => buildAddressBook({
			labels: book.labels,
			quarantine: book.quarantine,
			data: { ...directory, guesses: directory.guesses.filter((g) => !dismissed.has(codeOf(g.address))) },
		}),
		[book.labels, book.quarantine, directory, dismissed],
	);
	const shown = useMemo(() => searchSections(sections, query), [sections, query]);

	// The open window follows the entry's id, so a rename or a mark shows in it at once.
	const [open, setOpen] = useState<{ entry: DirectoryEntry; editing: boolean } | null>(null);
	const [asking, setAsking] = useState<DirectoryEntry | null>(null);
	const current = open ? entryNow(open.entry) : null;
	function entryNow(e: DirectoryEntry): DirectoryEntry {
		return allEntries(sections).find((x) => x.id === e.id) ?? entryFor(sections, e.address) ?? e;
	}
	const openEntry = (entry: DirectoryEntry, editing = false) => setOpen({ entry, editing });
	function close() {
		setOpen(null);
		// Keeps the page where it is, and lets the same link be followed again.
		if (addressFromHash(window.location.hash)) window.history.replaceState(null, '', window.location.pathname + window.location.search);
	}

	// A link from another screen: /dashboard/wallets#address=… opens that address's window.
	useEffect(() => {
		function follow() {
			const address = addressFromHash(window.location.hash);
			const entry = address ? entryFor(sections, address) : null;
			if (entry) setOpen({ entry, editing: false });
		}
		follow();
		window.addEventListener('hashchange', follow);
		return () => window.removeEventListener('hashchange', follow);
		// Only the first arrangement matters here; later ones are found again by entryNow.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const nothing = shown.wallets.length + shown.unnamed.length + shown.exchanges.length + shown.apps.length + shown.danger.length === 0;
	const searching = query.trim() !== '';

	return (
		<div className="ab" id="address-book">
			<header>
				<p className="ab-eyebrow">{t.eyebrow}</p>
				<h2 className="ab-title">{t.heading}</h2>
				<p className="ab-section__intro">{t.description}</p>
			</header>

			<input className="ab-input ab-search" type="search" aria-label={t.searchLabel} placeholder={t.searchPlaceholder} value={query} onChange={(e) => setQuery(e.target.value)} />
			<AddressForm save={book.save} seed={seed} />

			{!directory.known && <p className="ab-note" role="status">{directory.tooLarge ? t.historyTooLarge : t.historyFailed}</p>}
			{searching && nothing && <p className="ab-section__intro" role="status">{t.searchEmpty}</p>}

			{(shown.wallets.length > 0 || !searching) && (
				<Section id="ab-wallets" title={t.walletsHeading} intro={t.walletsIntro}>
					{shown.wallets.length === 0 ? <p className="ab-empty">{t.walletsEmpty}</p> : <Entries entries={shown.wallets} first={PAGE.wallets} warned={warned} onOpen={openEntry} />}
				</Section>
			)}
			{shown.unnamed.length > 0 && (
				<Section id="ab-unnamed" title={t.unnamedHeading} intro={t.unnamedIntro}>
					<Entries entries={shown.unnamed} first={PAGE.unnamed} onOpen={openEntry} />
					{directory.unnamedLeftOut > 0 && !searching && <p className="ab-facts">{t.unnamedLeftOut(directory.unnamedLeftOut)}</p>}
				</Section>
			)}
			{shown.exchanges.length > 0 && (
				<Section id="ab-exchanges" title={t.exchangesHeading} intro={t.exchangesIntro}>
					<ul className="ab-rows">
						{shown.exchanges.map((g) => (
							<ExchangeRow
								key={g.id}
								group={g}
								known={directory.known}
								onOpen={openEntry}
								onAdd={(group) => setSeed((s) => ({ label: group.name, category: 'exchange', n: (s?.n ?? 0) + 1 }))}
								onNotMine={(address) => setDismissed(dismiss(address))}
								save={book.save}
							/>
						))}
					</ul>
				</Section>
			)}
			{shown.apps.length > 0 && (
				<Section id="ab-apps" title={t.appsHeading} intro={t.appsIntro}>
					<Entries entries={shown.apps} first={PAGE.apps} wide onOpen={openEntry} />
				</Section>
			)}
			<DangerZone entries={shown.danger} dustCount={sections.dust.length} quarantined={book.quarantine.length} onOpen={openEntry} />

			{asking && (
				<QuarantinePrompt
					target={{ address: asking.address, labelId: asking.label?.id, label: asking.label?.label }}
					onClose={() => setAsking(null)}
					onMoved={(address, list) => {
						setAsking(null);
						close();
						book.movedToQuarantine(address, list);
					}}
				/>
			)}
			{open && current && (
				<AddressDetailsModal
					key={open.entry.id}
					entry={current}
					risk={risks === null ? 'failed' : risks.find((v) => v.walletId === current.walletId) ?? null}
					startEditing={open.editing}
					onClose={close}
					handlers={{ save: book.save, setDoNotSend: book.setDoNotSend, remove: book.remove, askQuarantine: setAsking }}
				/>
			)}
		</div>
	);
}

export default AddressLabels;
