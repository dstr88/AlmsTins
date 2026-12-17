/**
 * An exchange or an imported account: a card with its last record and connections, then its most
 * recently used address, and the rest behind "Show more" (owner decision, Dec 17, 2026):
 * each address that belongs to the exchange in a red border, and any address Almstins thinks may be
 * the exchange's, for the user to confirm. No address here has a QR icon: coins sent to an
 * exchange's address are the exchange's to credit, and the right address is the one it shows now.
 */

import React, { useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getAddressBook } from '@/i18n/components/addressBook';
import { LookalikePrompt, type LookalikeMatch } from '@/components/poisoning/LookalikePrompt';
import { VerifyLabelBadge } from '@/components/verify/labels/VerifyLabelBadge';
import type { DirectoryEntry, ExchangeGroup } from '@/lib/addressLabels/directory';
import type { ExchangeAddressGuess } from '@/lib/addressLabels/exchangeAddresses';
import { formatDate, formatQty } from '@/lib/format';
import { EntryFacts, entryName, listNames, shownAddress, type OpenEntry } from './EntryCard';
import type { SaveInput, SaveResult } from './useAddressBook';

function ExchangeAddress({ entry, group, onOpen }: { entry: DirectoryEntry; group: ExchangeGroup; onOpen: OpenEntry }) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const address = shownAddress(entry.address);
	return (
		<li className="ab-exaddr">
			<div className="ab-card__head">
				<button type="button" className="ab-address" onClick={() => onOpen(entry)} aria-label={t.openEntry(`${entryName(entry)}, ${address}`)}>{address}</button>
				{entry.name && entry.name !== group.name && <span className="ab-exaddr__name">{entry.name}</span>}
				{entry.badge && <VerifyLabelBadge label={entry.badge} lang={lang} />}
			</div>
			<p className="ab-exaddr__owner">{t.belongsTo(group.exchange)}</p>
			<p className="ab-exaddr__advice">{entry.sent > 0 ? t.youSentHere(group.exchange) : entry.received > 0 ? t.onlyPaidYou : t.noTransfersHere(group.exchange)}</p>
			<EntryFacts entry={entry} t={t} lang={lang} />
		</li>
	);
}

/** "Is this your Coinbase address?" Nothing is saved until the user says yes. */
function Guess({ guess, group, save, onNo }: {
	guess: ExchangeAddressGuess;
	group: ExchangeGroup;
	save: (input: SaveInput) => Promise<SaveResult>;
	onNo: (address: string) => void;
}) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const exchange = group.exchange ?? group.name;
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const [lookalike, setLookalike] = useState<LookalikeMatch | null>(null);

	async function yes(confirmLookalike = false) {
		setBusy(true);
		setFailed(false);
		const done = await save({ address: guess.address, label: group.name, category: 'exchange', chain: null, notes: null, phoneNumber: null, confirmLookalike });
		if (done.ok) return; // it is now one of the exchange's addresses, and this question is gone
		setBusy(false);
		if (done.lookalike) setLookalike(done.lookalike);
		else setFailed(true);
	}

	const amount = `${formatQty(guess.amount)} ${guess.asset}`;
	const date = formatDate(guess.at, lang, { timeZone: 'UTC' });
	return (
		<li className="ab-guess">
			<p className="ab-guess__title">{t.guessTitle(exchange)}</p>
			<code className="ab-guess__address">{guess.address}</code>
			<p className="ab-facts">{(guess.direction === 'out' ? t.guessSent : t.guessReceived)(amount, date, exchange)}</p>
			{lookalike ? (
				<LookalikePrompt entered={guess.address} match={lookalike} busy={busy} onCancel={() => setLookalike(null)} onSaveAnyway={() => void yes(true)} />
			) : (
				<div className="ab-actions">
					<button type="button" className="ab-btn ab-btn--accent" disabled={busy} onClick={() => void yes()}>{t.guessYes}</button>
					<button type="button" className="ab-btn" disabled={busy} onClick={() => onNo(guess.address)}>{t.guessNo}</button>
				</div>
			)}
			{failed && <p className="ab-status ab-status--bad" role="alert">{t.actionFailed}</p>}
		</li>
	);
}

/** Addresses shown in a row before "Show more". */
const FIRST = 1;

export function ExchangeRow({ group, known, showAll, onOpen, onAdd, onNotMine, save }: {
	group: ExchangeGroup;
	/** Whether the history could be read: without it "No address found" would be untrue. */
	known: boolean;
	/** Nothing behind "Show more": what a search found may be there. */
	showAll: boolean;
	onOpen: OpenEntry;
	onAdd: (group: ExchangeGroup) => void;
	onNotMine: (address: string) => void;
	save: (input: SaveInput) => Promise<SaveResult>;
}) {
	const lang = getClientLang();
	const t = getAddressBook(lang);
	const a = group.account;
	const [expanded, setExpanded] = useState(false);
	const open = expanded || showAll;
	const addresses = open ? group.addresses : group.addresses.slice(0, FIRST);
	const guesses = open ? group.guesses : group.guesses.slice(0, FIRST - addresses.length);
	const total = group.addresses.length + group.guesses.length;
	const toConfirm = group.guesses.length - guesses.length;
	return (
		<li className="ab-exchange">
			<div className="ab-exchange__head">
				<h3 className="ab-exchange__name">{group.name}</h3>
				{a && known && (
					<p className="ab-facts">
						{a.count === 0 ? t.noRecords : <>{a.lastAt && <>{t.lastRecord(formatDate(a.lastAt, lang, { timeZone: 'UTC' }))} · </>}{t.records(a.count)}</>}
					</p>
				)}
			</div>
			{group.out.length > 0 && <p className="ab-links">{t.paidFrom(listNames(group.out, t, lang))}</p>}
			{group.in.length > 0 && <p className="ab-links">{t.sendsTo(listNames(group.in, t, lang))}</p>}
			{group.selfCustody ? (
				<p className="ab-facts">{t.selfCustody(group.exchange ?? group.name)}</p>
			) : (
				<>
					{(group.addresses.length > 0 || group.guesses.length > 0) && (
						<ul className="ab-exchange__addresses">
							{addresses.map((e) => <ExchangeAddress key={e.id} entry={e} group={group} onOpen={onOpen} />)}
							{guesses.map((g) => <Guess key={g.address} guess={g} group={group} save={save} onNo={onNotMine} />)}
						</ul>
					)}
					<div className="ab-actions">
						{known && group.addresses.length === 0 && group.guesses.length === 0 && <span className="ab-facts">{t.noAddressFound}</span>}
						{total > FIRST && !showAll && (
							<button type="button" className="ab-btn" aria-expanded={open} onClick={() => setExpanded(!open)}>
								{open ? t.showLess : <>{t.showMore(total - FIRST)}{toConfirm > 0 && <> · {t.toConfirm(toConfirm)}</>}</>}
							</button>
						)}
						<button type="button" className="ab-btn" onClick={() => onAdd(group)}>{t.addAnAddress}</button>
					</div>
				</>
			)}
		</li>
	);
}
