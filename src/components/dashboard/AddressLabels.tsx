/**
 * The Addresses page: every address in the user's history, most used first, in sections
 * (src/lib/addressLabels/directory.ts). This is the one place an address is named; every other
 * screen links here (src/lib/addressLabels/addressLink.ts). From the top (owner decision, Dec 17, 2026):
 *
 *   0. The search, and "Sync addresses now" (SyncAddresses.tsx).
 *   1. Your wallets on the left and exchanges on the right; on a phone, your wallets first.
 *   2. The people and wallets the user named.
 *   3. Folded closed: addresses not named yet, why naming them helps, and apps.
 *   4. The history download, then the Danger zone, always last.
 *
 * A wallet's Details window (WalletDetails.tsx) holds everything about it; the address window
 * (AddressDetailsModal.tsx) holds the QR code and everything about an address. The pieces are in ./addressBook/.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { getAddressLabels } from '@/i18n/components/addressLabels';
import { getWallets } from '@/i18n/dashboard/wallets';
import { getWalletOverview } from '@/i18n/components/walletOverview';
import { QuarantinePrompt } from '@/components/poisoning/QuarantinePrompt';
import { addressFromHash, walletFromHash } from '@/lib/addressLabels/addressLink';
import { allEntries, buildAddressBook, entryFor, searchSections, EMPTY_DIRECTORY, type AddressLabel, type DirectoryData, type DirectoryEntry } from '@/lib/addressLabels/directory';
import { countsOnButton, type QuarantineEntry } from '@/lib/quarantineEntry';
import { AddressDetailsModal } from './AddressDetailsModal';
import { AddAddressWindow, type FormSeed } from './addressBook/AddressForm';
import { AddWalletWindow } from './addressBook/AddWalletWindow';
import { DangerZone } from './addressBook/DangerZone';
import { codeOf, dismiss, readDismissed } from './addressBook/dismissedGuesses';
import { EntryCard } from './addressBook/EntryCard';
import { ExchangeRow } from './addressBook/ExchangeRow';
import { SyncAddresses } from './addressBook/SyncAddresses';
import { useAddressBook } from './addressBook/useAddressBook';
import { useWallets, type OwnWallet } from './addressBook/useWallets';
import { WalletCard } from './addressBook/WalletCard';
import { WalletDetails } from './addressBook/WalletDetails';
import { WhyName } from './addressBook/WhyName';
import { useWalletRisks } from '@/components/walletRisks/riskEvents';
import type { WalletRiskView } from '@/lib/walletRisks/rules';
import '@/components/poisoning/quarantine.css';
import '@/components/poisoning/poisonWarning.css';
import './doNotSend.css';
import './addressBook/addressBook.css';

export type { AddressLabel };

type Props = {
	labels: AddressLabel[];
	/** The user's tracked wallets. */
	wallets?: OwnWallet[];
	/** The quarantine (src/lib/quarantine.ts): the Danger zone, and the link to the rest. */
	quarantine?: QuarantineEntry[];
	/** False when the quarantine couldn't be read, so an empty one says nothing about look-alikes. */
	quarantineKnown?: boolean;
	/** What the account's history says about every address (addressDirectory.ts). */
	directory?: DirectoryData;
	/** Security warnings on the user's own wallets (src/lib/walletRisks), or null when they couldn't be read. */
	risks?: WalletRiskView[] | null;
	/** The history download, drawn by the page (its `download` slot), so the Danger zone can still come last. */
	download?: React.ReactNode;
};

const NO_QUARANTINE: QuarantineEntry[] = [];
/** Cards shown in a long section before "Show more". */
const PAGE = { own: 12, named: 20, unnamed: 10, apps: 12 };

function Section({ id, title, intro, action, children }: { id: string; title: string; intro: string; action?: React.ReactNode; children: React.ReactNode }) {
	return (
		<section className="ab-section" aria-labelledby={id}>
			<div className="ab-section__head">
				<h2 id={id} className="ab-section__title">{title}</h2>
				{action}
			</div>
			<p className="ab-section__intro">{intro}</p>
			{children}
		</section>
	);
}

/** A section folded closed until it is opened. A search opens it, since what was found may be inside. */
function Fold({ id, title, count, forced = false, children }: { id: string; title: string; count?: number; forced?: boolean; children: React.ReactNode }) {
	const [open, setOpen] = useState(false);
	return (
		<details className="ab-fold" open={open || forced} onToggle={(e) => { if (!forced) setOpen(e.currentTarget.open); }}>
			<summary><h2 id={id} className="ab-section__title">{title}</h2>{count !== undefined && <span className="ab-fold__count">{count}</span>}</summary>
			<div className="ab-fold__body">{children}</div>
		</details>
	);
}

/** A list that shows its first entries, then more on request. */
function Entries({ entries, first, className = 'ab-grid', card }: { entries: DirectoryEntry[]; first: number; className?: string; card: (e: DirectoryEntry) => React.ReactNode }) {
	const t = getAddressBook(getClientLang());
	const [shown, setShown] = useState(first);
	const left = entries.length - shown;
	const step = Math.max(first, 20);
	return (
		<>
			<ul className={className}>{entries.slice(0, shown).map(card)}</ul>
			{left > 0 && <button type="button" className="ab-btn ab-more" onClick={() => setShown(shown + step)}>{t.showMore(Math.min(left, step))}</button>}
		</>
	);
}

const NO_WALLETS: OwnWallet[] = [];

export function AddressLabels({ labels: initial, wallets: initialWallets = NO_WALLETS, quarantine: initialQuarantine = NO_QUARANTINE, quarantineKnown = true, directory = EMPTY_DIRECTORY, risks: initialRisks = null, download }: Props) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const book = useAddressBook(initial, initialQuarantine);
	const own = useWallets(initialWallets);
	const risks = useWalletRisks(initialRisks);
	const riskOf = (walletId: string | null) => (risks ?? []).find((v) => v.walletId === walletId);
	const [query, setQuery] = useState('');
	const [status, setStatus] = useState<string | null>(null);
	const [dismissed, setDismissed] = useState<Set<string>>(new Set());
	useEffect(() => setDismissed(readDismissed()), []);

	const sections = useMemo(() => {
		// The wallets as they are now, so one added, renamed or deleted shows at once, with what the history says about each.
		const use = new Map(directory.wallets.map((w) => [w.id, w]));
		const wallets = own.wallets.map((w) => ({ id: w.id, address: w.address, label: w.label, count: use.get(w.id)?.count ?? 0, lastAt: use.get(w.id)?.lastAt ?? '' }));
		return buildAddressBook({
			labels: book.labels,
			quarantine: book.quarantine,
			data: { ...directory, wallets, guesses: directory.guesses.filter((g) => !dismissed.has(codeOf(g.address))) },
		});
	}, [book.labels, book.quarantine, own.wallets, directory, dismissed]);
	const shown = useMemo(() => searchSections(sections, query), [sections, query]);
	const yours = shown.wallets.filter((e) => e.kind === 'own');
	const named = shown.wallets.filter((e) => e.kind !== 'own');

	// The open windows follow their entry's id, so a rename or a mark shows in them at once.
	const [open, setOpen] = useState<{ entry: DirectoryEntry; editing: boolean } | null>(null);
	const [walletId, setWalletId] = useState<string | null>(null);
	const [adding, setAdding] = useState<'wallet' | FormSeed | null>(null);
	const [asking, setAsking] = useState<DirectoryEntry | null>(null);
	const current = open ? entryNow(open.entry) : null;
	const wallet = walletId ? own.wallets.find((w) => w.id === walletId) ?? null : null;
	function entryNow(e: DirectoryEntry): DirectoryEntry {
		return allEntries(sections).find((x) => x.id === e.id) ?? entryFor(sections, e.address) ?? e;
	}
	const walletEntry = (id: string) => allEntries(sections).find((e) => e.walletId === id) ?? null;
	const openEntry = (entry: DirectoryEntry, editing = false) => setOpen({ entry, editing });
	/** Details: a tracked wallet's own window, and the address's window for any other address of the user's. */
	const openDetails = (entry: DirectoryEntry) => (entry.walletId ? setWalletId(entry.walletId) : openEntry(entry));
	// Keeps the page where it is, and lets the same link be followed again.
	function forgetLink() {
		const { hash, pathname, search } = window.location;
		if (addressFromHash(hash) || walletFromHash(hash)) window.history.replaceState(null, '', pathname + search);
	}
	function close() {
		setOpen(null);
		forgetLink();
	}
	function closeWallet() {
		setWalletId(null);
		forgetLink();
	}
	const add = (what: 'wallet' | FormSeed) => {
		setStatus(null);
		setAdding(what);
	};
	const added = (text: string) => {
		setAdding(null);
		setStatus(text);
	};

	// A link from another screen opens a window: #address=… that address's, #wallet-… that wallet's Details.
	useEffect(() => {
		function follow() {
			const address = addressFromHash(window.location.hash);
			const entry = address ? entryFor(sections, address) : null;
			const id = walletFromHash(window.location.hash);
			if (entry) setOpen({ entry, editing: false });
			else if (id) setWalletId(id); // not one of this account's wallets: nothing opens
		}
		follow();
		window.addEventListener('hashchange', follow);
		return () => window.removeEventListener('hashchange', follow);
		// Only the first arrangement matters here; later ones are found again by entryNow.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const nothing = shown.wallets.length + shown.unnamed.length + shown.exchanges.length + shown.apps.length + shown.danger.length === 0;
	const searching = query.trim() !== '';
	const card = (e: DirectoryEntry) => <EntryCard key={e.id} entry={e} onOpen={openEntry} />;

	return (
		<div className="ab" id="address-book">
			<header className="ab-header">
				<h1 className="ab-title">{t.heading}</h1>
				<p className="ab-section__intro">{t.description}</p>
				<input className="ab-input ab-search" type="search" aria-label={t.searchLabel} placeholder={t.searchPlaceholder} value={query} onChange={(e) => setQuery(e.target.value)} />
				{own.wallets.length > 0 && (
					<SyncAddresses
						wallets={own.wallets}
						lookalikes={{ checked: directory.known && quarantineKnown, tooLarge: directory.tooLarge, codes: book.quarantine.filter(countsOnButton).map((e) => codeOf(e.address)) }}
						busy={Boolean(open || walletId || adding || asking)}
						onSeeDanger={() => setQuery('')}
					/>
				)}
			</header>

			{status && <p className="ab-status ab-status--good" role="status">✓ {status}</p>}
			{!directory.known && <p className="ab-note" role="status">{directory.tooLarge ? t.historyTooLarge : t.historyFailed}</p>}
			{searching && nothing && <p className="ab-section__intro" role="status">{t.searchEmpty}</p>}

			<div className={`ab-top${shown.exchanges.length > 0 && (yours.length > 0 || !searching) ? ' ab-top--two' : ''}`}>
				{(yours.length > 0 || !searching) && (
					<Section id="ab-yours" title={t.yoursHeading} intro={t.yoursIntro} action={<button type="button" className="ab-btn ab-btn--accent" onClick={() => add('wallet')}>+ {t.addWallet}</button>}>
						{yours.length === 0 ? <p className="ab-empty">{t.yoursEmpty}</p> : (
							<Entries
								entries={yours}
								first={PAGE.own}
								card={(e) => (
									<WalletCard
										key={e.id}
										entry={e}
										chains={own.wallets.find((w) => w.id === e.walletId)?.chains}
										risk={riskOf(e.walletId)}
										onDetails={() => openDetails(e)}
										onQr={() => openEntry(e)}
									/>
								)}
							/>
						)}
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
									showAll={searching}
									onOpen={openEntry}
									onAdd={(group) => add({ label: group.name, category: 'exchange' })}
									onNotMine={(address) => setDismissed(dismiss(address))}
									save={book.save}
								/>
							))}
						</ul>
					</Section>
				)}
			</div>

			{(named.length > 0 || !searching) && (
				<Section id="ab-named" title={t.namedHeading} intro={t.namedIntro} action={<button type="button" className="ab-btn ab-btn--accent" onClick={() => add({})}>+ {t.addAnAddress}</button>}>
					{named.length === 0 ? <p className="ab-empty">{t.namedEmpty}</p> : <Entries entries={named} first={PAGE.named} card={card} />}
				</Section>
			)}

			<div className="ab-folds">
				{shown.unnamed.length > 0 && (
					<Fold id="ab-unnamed" title={t.unnamedHeading} count={shown.unnamed.length + (searching ? 0 : directory.unnamedLeftOut)} forced={searching}>
						<p className="ab-section__intro">{t.unnamedIntro}</p>
						<Entries entries={shown.unnamed} first={PAGE.unnamed} card={card} />
						{directory.unnamedLeftOut > 0 && !searching && <p className="ab-facts">{t.unnamedLeftOut(directory.unnamedLeftOut)}</p>}
					</Fold>
				)}
				{!searching && <Fold id="ab-why" title={getWallets(lang).whyLabelTitle}><WhyName /></Fold>}
				{shown.apps.length > 0 && (
					<Fold id="ab-apps" title={t.appsHeading} count={shown.apps.length} forced={searching}>
						<p className="ab-section__intro">{t.appsIntro}</p>
						<Entries entries={shown.apps} first={PAGE.apps} card={card} />
					</Fold>
				)}
			</div>

			{download}

			{/* Always the last thing on the page. */}
			<DangerZone entries={shown.danger} dustCount={sections.dust.length} quarantined={book.quarantine.length} onOpen={openEntry} />

			{adding === 'wallet' && <AddWalletWindow add={own.add} onAdded={() => added(getWalletOverview(lang).addStatusAdded)} onClose={() => setAdding(null)} />}
			{adding && adding !== 'wallet' && <AddAddressWindow save={book.save} seed={adding} onSaved={() => added(getAddressLabels(lang).statusSaved)} onClose={() => setAdding(null)} />}
			{wallet && (
				<WalletDetails
					key={wallet.id}
					wallet={wallet}
					entry={walletEntry(wallet.id)}
					risk={risks === null ? 'failed' : riskOf(wallet.id) ?? null}
					quarantine={book.quarantine}
					rename={own.rename}
					remove={own.remove}
					onQr={() => { const e = walletEntry(wallet.id); if (e) openEntry(e); }}
					onDeleted={() => { closeWallet(); setStatus(getWalletOverview(lang).statusDeleted); }}
					onClose={closeWallet}
				/>
			)}
			{open && current && (
				<AddressDetailsModal
					key={open.entry.id}
					entry={current}
					risk={risks === null ? 'failed' : riskOf(current.walletId) ?? null}
					startEditing={open.editing}
					onClose={close}
					handlers={{
						save: book.save, setDoNotSend: book.setDoNotSend, remove: book.remove, askQuarantine: setAsking,
						openWallet: (id) => { close(); setWalletId(id); },
					}}
				/>
			)}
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
		</div>
	);
}

export default AddressLabels;
