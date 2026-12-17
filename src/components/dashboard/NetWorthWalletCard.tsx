import React, { useEffect, useState } from 'react';
import { getClientLang } from '@/lib/i18n/clientLang';
import { getNetWorthWalletCard } from '@/i18n/components/netWorthWalletCard';
import { formatUsd } from '@/lib/format';
import { shortenAddress } from '@/lib/addressDisplay';
import { AddressBookLink } from '@/components/ui/AddressBookLink';
import WalletChainPicker from './WalletChainPicker';
import { hasChainPicker } from '@/lib/walletChainPicker';

type Token = {
	tokenSymbol: string;
	chain: string;
	amount: number;
	usdValue: number;
};

type TokensResponse = { ok: true; walletId: string; tokens: Token[] } | { ok: false; error: string; message?: string };

interface Props {
	walletId: string;
	walletLabel: string;
	walletAddress?: string;
}

export default function NetWorthWalletCard({ walletId, walletLabel, walletAddress }: Props) {
	const [tokens, setTokens] = useState<Token[] | null>(null);
	const [totalUsd, setTotalUsd] = useState<number>(0);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	// The wallet's chain list, for the picker; bumped after a save so the balances re-read with the new list.
	const [chains, setChains] = useState<string[] | null>(null);
	const [refreshKey, setRefreshKey] = useState(0);
	const t = getNetWorthWalletCard(getClientLang());

	useEffect(() => {
		let cancelled = false;

		async function load() {
			if (cancelled) return;
			setLoading(true);
			setError(null);
			setTokens(null);

			try {
				const res = await fetch(refreshKey
					? `/api/wallets/${walletId}/tokens?refreshMissing=1&force=1`
					: `/api/wallets/${walletId}/tokens`);

				if (res.status === 404) {
					console.warn('[NetWorthWalletCard] No tokens for wallet', walletId);
					if (!cancelled) {
						setTokens([]);
						setError(null);
						setLoading(false);
					}
					return;
				}

				if (!res.ok) {
					throw new Error(`HTTP ${res.status}`);
				}

				const data = await res.json();
				console.log('[NetWorthWalletCard] tokens response', data);
				const list = Array.isArray(data.tokens) ? data.tokens : [];
				if (!cancelled) {
					setTokens(list);
					setError(null);
				}
			} catch (err: any) {
				if (cancelled) return;
				console.error('[NetWorthWalletCard] failed to load tokens', err);
				setError(err.message ?? 'Failed to load');
				setTokens([]);
			} finally {
				if (!cancelled) setLoading(false);
			}
		}

		load();
		return () => {
			cancelled = true;
		};
	}, [walletId, refreshKey]);

	useEffect(() => {
		if (!hasChainPicker(walletAddress)) return;
		let cancelled = false;
		fetch(`/api/wallets/${walletId}`)
			.then((res) => (res.ok ? res.json() : null))
			.then((data) => {
				if (!cancelled && Array.isArray(data?.chains)) setChains(data.chains);
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [walletId, walletAddress]);

	useEffect(() => {
		if (!tokens) return;
		const sum = tokens.reduce((acc, t) => acc + (typeof t.usdValue === 'number' ? t.usdValue : 0), 0);
		setTotalUsd(sum);
		console.log('[NetWorthWalletCard] computed totalUsd', sum);
	}, [tokens]);

	

	const shortAddr = walletAddress ? shortenAddress(walletAddress) : '';
	const displayLabel = walletLabel || (walletAddress ? walletAddress.slice(-5) : walletId);

	return (
		<div className="wallet-card" style={{ border: '1px solid var(--border-bright)', borderRadius: '12px', padding: '1rem' }}>
			<div className="wallet-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
				<h3 className="wallet-title" style={{ margin: 0 }}>
					{displayLabel}
					{shortAddr ? (
						<>
							{' · '}
							<span className="wallet-address" style={{ opacity: 0.8, fontSize: '0.9rem' }}>
								<AddressBookLink address={walletAddress}>{shortAddr}</AddressBookLink>
							</span>
						</>
					) : null}
				</h3>
			</div>

			{chains && hasChainPicker(walletAddress) && (
				<WalletChainPicker
					walletId={walletId}
					chains={chains}
					onSaved={(saved) => {
						setChains(saved);
						setRefreshKey((k) => k + 1);
					}}
				/>
			)}
			{loading && <p style={{ margin: '0.5rem 0' }}>{t.loadingBalances}</p>}

			{error && (
				<p style={{ margin: '0.5rem 0', color: 'var(--loss)' }}>
					{t.errorPrefix}{error}
				</p>
			)}

			{!loading && !error && (
				<>
					<p className="wallet-card-total" style={{ fontWeight: 700, margin: '0.5rem 0' }}>
						{t.totalPrefix}{formatUsd(totalUsd)}
					</p>

					<table className="wallet-card-table" style={{ width: '100%', fontSize: '0.9rem', borderSpacing: 0 }}>
						<thead>
							<tr>
								<th style={{ textAlign: 'left', padding: '4px 0' }}>{t.colToken}</th>
								<th style={{ textAlign: 'left', padding: '4px 0' }}>{t.colChain}</th>
								<th style={{ textAlign: 'right', padding: '4px 0' }}>{t.colAmount}</th>
								<th style={{ textAlign: 'right', padding: '4px 0' }}>{t.colUsd}</th>
							</tr>
						</thead>
						<tbody>
							{tokens && tokens.length > 0 ? (
								tokens.map((t, idx) => (
									<tr key={`${t.chain}-${t.tokenSymbol}-${idx}`}>
										<td style={{ padding: '4px 0' }}>{t.tokenSymbol}</td>
										<td style={{ padding: '4px 0' }}>{t.chain}</td>
										<td style={{ padding: '4px 0', textAlign: 'right' }}>{t.amount}</td>
										<td style={{ padding: '4px 0', textAlign: 'right' }}>{formatUsd(t.usdValue)}</td>
									</tr>
								))
							) : (
								<tr>
									<td colSpan={4} style={{ padding: '6px 0', opacity: 0.75 }}>
										{t.noTokens}
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</>
			)}
		</div>
	);
}

