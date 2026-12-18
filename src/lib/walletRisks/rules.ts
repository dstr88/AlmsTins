/**
 * Security risks on the user's OWN wallets, shown before anyone sends coins there and while coins
 * are there (plan of Dec 17, 2026). Pure: the facts come from the scheduled check, the approvals
 * check and the Bitcoin and Litecoin sync (./server/), and these rules turn them into warnings.
 *
 * Red: coins there could be taken, so move them or fix it first.
 *   - the wallet runs the code of a contract the checker's sources flag (an EIP-7702 delegation)
 *   - an approval is in force for a contract those sources flag
 *   - a Bitcoin or Litecoin wallet first used before 2016 that its owner says was made on a website
 *     or in a browser: some of that software made keys that can be guessed
 * Amber: worth fixing, no hurry.
 *   - any other "Revoke first" approval (src/lib/approvals/flags.ts)
 *   - a Bitcoin or Litecoin address whose public key is already visible and still holds coins
 *
 * A wallet with no warning is not called safe, here or anywhere: a network that couldn't be read is
 * `unfinished`, a wallet nobody checked says so, and the old-wallet question stays open until it is
 * answered. A fact read earlier is kept when a later read fails, so an outage never clears a warning.
 */

import { APPROVAL_CHAINS, type ApprovalChain } from '@/lib/chains';
import { addressNetwork } from '@/lib/addressNetwork';
import type { ApprovalKind, ApprovalSpender, ApprovalsReport, StandingApproval } from '@/lib/approvals/types';

/** What one read of a wallet's code said on one chain. */
export interface DelegationFact {
	/** The run that read it (ISO). Equal to the state's delegationsAt when the newest run read it. */
	at: string;
	/** The contract whose code the wallet runs, or null for none. */
	contract: string | null;
	name: string | null;
	flagged: boolean;
	/** Every checker source answered about the contract (true when there is no contract). */
	checked: boolean;
}

export interface FlaggedApproval {
	/** The approval's id in the report (chain, kind, token, spender). */
	id: string;
	token: string;
	contract: string;
	name: string | null;
}

/**
 * One "Revoke first" approval no source flags (an amber warning), kept so the warning can say who
 * holds it and what it can take (owner decision, Dec 17, 2026). `name` is the contract's public name
 * (the known-contracts list or the explorer's verified name), never a person.
 */
export interface ApprovalToCancel {
	/** The approval's id in the report (chain, kind, token, spender). */
	id: string;
	kind: ApprovalKind;
	/** The token's symbol, or for an NFT approval the collection's name; the token's address when it has neither. */
	token: string;
	/** For a single NFT: its id. */
	tokenId: string | null;
	/** The contract that can spend. */
	contract: string;
	name: string | null;
	/** An unlimited amount or a whole collection. */
	all: boolean;
	/** The amount in whole tokens, when it is limited and known. */
	amount: string | null;
	/** Months since the contract last did anything, when that is a reason. */
	inactiveMonths: number | null;
	/** When the approval was given (ISO). */
	givenAt: string | null;
}

export type ChainApprovalToCancel = ApprovalToCancel & { chain: ApprovalChain };

/** At most this many are kept per network; the count is kept in full. */
export const TO_CANCEL_CAP = 50;

/** What one approvals read said on one chain. */
export interface ApprovalFact {
	at: string;
	/** Every approval on the chain was read and looked up. */
	complete: boolean;
	flagged: FlaggedApproval[];
	/** The other approvals in "Revoke first". */
	revokeFirst: number;
	/** Those approvals, one by one (up to TO_CANCEL_CAP). Missing on a check stored before Dec 17, 2026. */
	toCancel?: ApprovalToCancel[];
}

/** A Bitcoin or Litecoin address, from the answer the wallet's own sync receives. */
export interface KeyFact {
	at: string;
	/** Coins were spent from it, which puts its public key on the chain. */
	spent: boolean;
	balanceSats: number;
}

export type BrowserAnswer = 'yes' | 'no';
export type PerChain<T> = Partial<Record<ApprovalChain, T>>;

/** Everything stored about one wallet (wallet_risk_checks). */
export interface RiskState {
	delegations: PerChain<DelegationFact>;
	/** The last run that tried to read the wallet's code (ISO), whether or not every chain answered. */
	delegationsAt: string | null;
	approvals: PerChain<ApprovalFact>;
	approvalsAt: string | null;
	key: KeyFact | null;
	/** When a Bitcoin or Litecoin wallet was first used (ISO), from its own history. */
	firstUsedAt: string | null;
	browser: BrowserAnswer | null;
	/** The red risks the user was already told about by email. */
	told: string[];
}

export const EMPTY_RISK_STATE: RiskState = {
	delegations: {}, delegationsAt: null, approvals: {}, approvalsAt: null, key: null, firstUsedAt: null, browser: null, told: [],
};

export type RiskLevel = 'red' | 'amber';

export type WalletRisk =
	| { key: string; level: 'red'; code: 'delegation'; chain: ApprovalChain; contract: string; name: string | null }
	| { key: string; level: 'red'; code: 'approval'; chain: ApprovalChain; contract: string; name: string | null; tokens: string[] }
	| { key: 'browser'; level: 'red'; code: 'browser' }
	| {
		key: 'revoke_first'; level: 'amber'; code: 'revoke_first'; chains: ApprovalChain[]; count: number;
		/** Each approval, or null when a stored check has only the count (it is checked again soon). */
		items: ChainApprovalToCancel[] | null;
	}
	| { key: 'key_visible'; level: 'amber'; code: 'key_visible' };

/** Browser wallets made weak keys between 2011 and 2015. */
export const BROWSER_WALLET_BEFORE = '2016-01-01';

/** A Taproot address is its public key, so the key is visible before anything is spent. */
const TAPROOT = /^(bc1p|ltc1p)/i;

export const isUtxoAddress = (address: string): boolean => {
	const n = addressNetwork(address);
	return n === 'btc' || n === 'ltc';
};

/** Whether the public key is on the chain while coins are still there. */
export function keyVisible(address: string, key: KeyFact | null): boolean {
	return !!key && key.balanceSats > 0 && (key.spent || TAPROOT.test(address));
}

/** Whether to ask how the wallet was made: Bitcoin and Litecoin, first used before 2016. */
export function asksBrowserQuestion(address: string, firstUsed: string | null): boolean {
	return isUtxoAddress(address) && !!firstUsed && firstUsed.slice(0, 10) < BROWSER_WALLET_BEFORE;
}

/** The warnings for one wallet, red first. */
export function risksOf(address: string, state: RiskState): WalletRisk[] {
	const red: WalletRisk[] = [];
	for (const chain of APPROVAL_CHAINS) {
		const d = state.delegations[chain];
		if (d?.contract && d.flagged) red.push({ key: `delegation:${chain}:${d.contract}`, level: 'red', code: 'delegation', chain, contract: d.contract, name: d.name });
	}
	let revokeFirst = 0;
	const revokeChains: ApprovalChain[] = [];
	let items: ChainApprovalToCancel[] | null = [];
	for (const chain of APPROVAL_CHAINS) {
		const a = state.approvals[chain];
		if (!a) continue;
		const byContract = new Map<string, FlaggedApproval[]>();
		for (const f of a.flagged) byContract.set(f.contract, [...(byContract.get(f.contract) ?? []), f]);
		for (const [contract, list] of byContract) {
			red.push({ key: `approval:${chain}:${contract}`, level: 'red', code: 'approval', chain, contract, name: list[0].name, tokens: [...new Set(list.map((f) => f.token))] });
		}
		if (a.revokeFirst > 0) {
			revokeFirst += a.revokeFirst;
			revokeChains.push(chain);
			items = a.toCancel && items ? [...items, ...a.toCancel.map((i) => ({ ...i, chain }))] : null;
		}
	}
	if (state.browser === 'yes' && isUtxoAddress(address)) red.push({ key: 'browser', level: 'red', code: 'browser' });

	const amber: WalletRisk[] = [];
	if (revokeFirst > 0) amber.push({ key: 'revoke_first', level: 'amber', code: 'revoke_first', chains: revokeChains, count: revokeFirst, items });
	if (keyVisible(address, state.key)) amber.push({ key: 'key_visible', level: 'amber', code: 'key_visible' });
	return [...red, ...amber];
}

/** A stored check counted approvals to cancel but didn't keep which ones: check it again soon. */
export const approvalNamesMissing = (state: RiskState): boolean =>
	APPROVAL_CHAINS.some((chain) => {
		const a = state.approvals[chain];
		return !!a && a.revokeFirst > 0 && !a.toCancel;
	});

/** The chains where the newest check of the wallet couldn't read or look up everything. */
export function unfinishedChains(state: RiskState): ApprovalChain[] {
	return APPROVAL_CHAINS.filter((chain) => {
		const d = state.delegations[chain];
		if (state.delegationsAt && (!d || d.at !== state.delegationsAt || !d.checked)) return true;
		const a = state.approvals[chain];
		return !!state.approvalsAt && (!a || a.at !== state.approvalsAt || !a.complete);
	});
}

// ── From an approvals report ──────────────────────────────────────────────────

const answered = (s: ApprovalSpender): boolean => !!s.checker && (s.checker.complete || s.checker.hits.length > 0);
const isFlagged = (s: ApprovalSpender): boolean => !!s.checker && s.checker.hits.length > 0;

/** What a delegation read says, given what was known before: an unanswered lookup never clears a flag. */
export function delegationFact(contract: ApprovalSpender | null, at: string, before: DelegationFact | undefined): DelegationFact {
	if (!contract) return { at, contract: null, name: null, flagged: false, checked: true };
	const same = before?.contract === contract.address;
	const ok = answered(contract);
	return {
		at,
		contract: contract.address,
		name: contract.name ?? (same ? before!.name : null),
		flagged: isFlagged(contract) || (!ok && same && before!.flagged),
		checked: ok,
	};
}

const tokenName = (a: StandingApproval): string => a.token.symbol || a.token.name || a.token.address;
const collectionName = (a: StandingApproval): string => a.token.name || a.token.symbol || a.token.address;

/** One "Revoke first" approval as the warning keeps it. */
export function toCancelOf(a: StandingApproval): ApprovalToCancel {
	const nft = a.kind === 'nft_all' || a.kind === 'nft_one';
	const all = a.kind === 'nft_all' || (a.kind !== 'nft_one' && a.unlimited);
	const inactive = a.reasons.find((r) => r.code === 'inactive');
	return {
		id: a.id,
		kind: a.kind,
		token: nft ? collectionName(a) : tokenName(a),
		tokenId: a.kind === 'nft_one' ? a.tokenId : null,
		contract: a.spender.address,
		name: a.spender.name,
		all,
		amount: all || nft ? null : a.amountText,
		inactiveMonths: inactive && inactive.code === 'inactive' ? inactive.months : null,
		givenAt: a.givenAt,
	};
}

/** The delegations in a report, chain by chain. A chain it couldn't read keeps what was known. */
export function delegationsFromReport(report: ApprovalsReport, before: PerChain<DelegationFact>): PerChain<DelegationFact> {
	const out: PerChain<DelegationFact> = { ...before };
	for (const { chain, delegation } of report.chains) {
		if (delegation !== 'read') continue;
		const item = report.delegations.find((d) => d.chain === chain);
		out[chain] = delegationFact(item?.delegate ?? null, report.checkedAt, before[chain]);
	}
	return out;
}

/** The approvals in a report, chain by chain. A chain it couldn't read keeps what was known. */
export function approvalsFromReport(report: ApprovalsReport, before: PerChain<ApprovalFact>): PerChain<ApprovalFact> {
	const out: PerChain<ApprovalFact> = { ...before };
	for (const { chain, status } of report.chains) {
		if (status !== 'read' && status !== 'partial') continue;
		const here = report.approvals.filter((a) => a.chain === chain);
		const byId = new Map(here.map((a) => [a.id, a]));
		const flagged: FlaggedApproval[] = here
			.filter((a) => a.group !== 'unknown' && isFlagged(a.spender))
			.map((a) => ({ id: a.id, token: tokenName(a), contract: a.spender.address, name: a.spender.name }));
		const seen = new Set(flagged.map((f) => f.id));
		for (const old of before[chain]?.flagged ?? []) {
			if (seen.has(old.id)) continue;
			const now = byId.get(old.id);
			// Gone from a full read: canceled. Not looked up again, or the read was cut short: still there.
			if (now ? now.group === 'unknown' || !answered(now.spender) : status === 'partial') flagged.push(old);
		}
		const kept = new Set(flagged.map((f) => f.id));
		const toCancel = here.filter((a) => a.group === 'revoke_first' && !kept.has(a.id));
		out[chain] = {
			at: report.checkedAt,
			complete: status === 'read' && here.every((a) => a.group !== 'unknown' && answered(a.spender)),
			flagged,
			revokeFirst: toCancel.length,
			toCancel: toCancel.slice(0, TO_CANCEL_CAP).map(toCancelOf),
		};
	}
	return out;
}

// ── What a page shows ─────────────────────────────────────────────────────────

export interface WalletRiskView {
	walletId: string;
	address: string;
	/** The user's name for the wallet. */
	label: string | null;
	risks: WalletRisk[];
	/** The old-wallet question: not asked, waiting for an answer, or what was answered. */
	browser: 'ask' | BrowserAnswer | null;
	/** When the newest check ran (ISO), or null when the wallet was never checked. */
	checkedAt: string | null;
	unfinished: ApprovalChain[];
	/** What the wallet held when its balance was last read, in dollars; null when that isn't known. */
	fundsUsd: number | null;
	/** Whether coins are there now, as far as the last balance says. */
	hasFunds: boolean;
}

/** Below this a balance is dust: no Vault warning and no email. */
export const FUNDS_MIN_USD = 1;

export function viewOf(
	wallet: { id: string; address: string; label: string | null },
	state: RiskState,
	fundsUsd: number | null,
): WalletRiskView {
	const utxo = isUtxoAddress(wallet.address);
	const asks = asksBrowserQuestion(wallet.address, state.firstUsedAt);
	const times = utxo ? [state.key?.at] : [state.delegationsAt, state.approvalsAt];
	return {
		walletId: wallet.id,
		address: wallet.address,
		label: wallet.label,
		risks: risksOf(wallet.address, state),
		browser: utxo ? state.browser ?? (asks ? 'ask' : null) : null,
		checkedAt: times.filter((x): x is string => !!x).sort().pop() ?? null,
		unfinished: utxo ? [] : unfinishedChains(state),
		fundsUsd,
		hasFunds: (fundsUsd ?? 0) >= FUNDS_MIN_USD || (utxo && !fundsUsd && (state.key?.balanceSats ?? 0) > 0),
	};
}

/** The chains the newest approvals check got no answer from: worth asking again before the week is up. */
export const approvalsUnread = (state: RiskState): boolean =>
	!!state.approvalsAt && APPROVAL_CHAINS.some((c) => state.approvals[c]?.at !== state.approvalsAt);

/**
 * The red risks an email is owed for: not told before, and not the one the user reported by
 * answering the old-wallet question, since the page showed the warning as they answered.
 */
export const risksToTell = (risks: readonly WalletRisk[], told: readonly string[]): WalletRisk[] =>
	redRisks(risks).filter((r) => r.code !== 'browser' && !told.includes(r.key));

export const redRisks = (risks: readonly WalletRisk[]): WalletRisk[] => risks.filter((r) => r.level === 'red');
