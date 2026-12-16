/**
 * Local mirror of the large exact-match phishing blocklists (MetaMask
 * eth-phishing-detect, ScamSniffer) in Postgres.
 *
 * Why DB instead of the in-memory Sets: (1) it survives deploys, so a redeploy
 * doesn't re-download hundreds of thousands of domains from GitHub on every cold
 * start; (2) it keeps ~540K domains out of process RAM; (3) it's the foundation
 * the Google Safe Browsing mirror (millions of hash prefixes — far too big for
 * RAM) drops onto. A check is one indexed point-lookup, and the scan cache sits
 * in front so repeat checks never even reach this table.
 *
 * This is PUBLIC blocklist data (malicious domains) — not user data — so it is
 * global (no tenant scoping) and stored in the clear; that's the whole point.
 *
 * OpenPhish is intentionally NOT mirrored here: its feed is small and its match
 * is a substring test (not exact-domain), which doesn't fit an indexed lookup —
 * it stays in-memory in the checker.
 */
import crypto from 'node:crypto';
import { db } from '@/lib/db';
import { EVM_ADDRESS_ANY_PREFIX } from '@/lib/addressFormats';

const METAMASK_URL    = 'https://raw.githubusercontent.com/MetaMask/eth-phishing-detect/main/src/config.json';
const SCAMSNIFFER_URL = 'https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json';
// OFAC SDN sanctioned addresses (community mirror of the official list, one address per line).
// Mirrored locally so the wallet-checker's `sanctioned` flag survives a GoPlus outage with zero
// live dependency — an indexed lookup that can't be "down". The mirror publishes one file per
// currency name OFAC uses, and the name is NOT the chain: the USDT file holds Tron, EVM and
// Bitcoin addresses, most of them in no other file. So every file is loaded, and the format is
// read per line (ofacEntries), never assumed from the file's name. Each file is an INDEPENDENT
// source so one flaky fetch never drops another's coverage. All share kind='sanctioned' so the
// lookup is chain-agnostic.
const OFAC_REPO = '0xB10C/ofac-sanctioned-digital-currency-addresses';
const OFAC_BASE = `https://raw.githubusercontent.com/${OFAC_REPO}/lists`;
const OFAC_LISTING_URL = `https://api.github.com/repos/${OFAC_REPO}/contents?ref=lists`;
/** Every currency file the mirror publishes. unloadedOfacFiles reports one that is missing here. */
export const OFAC_CODES: readonly string[] = [
	'ARB', 'BCH', 'BSC', 'BSV', 'BTG', 'DASH', 'ETC', 'ETH', 'LTC',
	'SOL', 'TRX', 'USDC', 'USDT', 'XBT', 'XMR', 'XRP', 'XVG', 'ZEC',
];
const ofacFile = (code: string): string => `sanctioned_addresses_${code}.txt`;
/** The threat_meta source of one file. warmCache.ts reads refreshed_at for every `ofac_` source. */
const ofacSource = (code: string): string => `ofac_${code}`;
const FETCH_TIMEOUT_MS = 45_000;
const STALE_MS         = 6 * 60 * 60 * 1000; // refresh a source once its mirror is older than 6h
const INSERT_CHUNK     = 1000;               // rows per multi-row INSERT (×3 params, well under PG's limit)

let tablesReady: Promise<void> | null = null;
function ensureTables(): Promise<void> {
	if (!tablesReady) {
		tablesReady = db
			.execute({
				sql: `CREATE TABLE IF NOT EXISTS threat_entries (
				        source TEXT NOT NULL,
				        kind   TEXT NOT NULL,
				        value  TEXT NOT NULL,
				        PRIMARY KEY (source, kind, value)
				      )`,
			})
			.then(() => db.execute({ sql: `CREATE INDEX IF NOT EXISTS threat_entries_value_idx ON threat_entries (value)` }))
			.then(() =>
				db.execute({
					sql: `CREATE TABLE IF NOT EXISTS threat_meta (
					        source       TEXT PRIMARY KEY,
					        content_hash TEXT,
					        entry_count  INTEGER NOT NULL DEFAULT 0,
					        refreshed_at TEXT NOT NULL
					      )`,
				}),
			)
			.then(() => {})
			.catch((e) => {
				tablesReady = null;
				throw e;
			});
	}
	return tablesReady;
}

// Cached "does the mirror have any data?" so a lookup can report warming-up
// cheaply without a COUNT on every check. Set true after a successful load.
let populated: boolean | null = null;
// The same question for the OFAC rows alone: the domain lists loading says nothing about
// whether any sanctions list has. Only a positive answer is cached.
let sanctionsPopulated = false;

function sha256(s: string): string {
	return crypto.createHash('sha256').update(s).digest('hex');
}

async function fetchText(url: string): Promise<string> {
	const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	return res.text();
}

async function getMeta(source: string): Promise<{ content_hash: string | null; refreshed_at: string | null } | null> {
	const r = await db.execute({ sql: `SELECT content_hash, refreshed_at FROM threat_meta WHERE source = ?`, args: [source] });
	return (r.rows[0] as any) ?? null;
}

/**
 * Replace all rows for a source atomically (DELETE + chunked INSERT + meta
 * upsert in ONE transaction), so a reader never sees a half-loaded list.
 */
async function replaceSource(source: string, entries: Array<{ kind: string; value: string }>, contentHash: string): Promise<void> {
	const stmts: Array<{ sql: string; args: (string | number)[] }> = [
		{ sql: `DELETE FROM threat_entries WHERE source = ?`, args: [source] },
	];
	for (let i = 0; i < entries.length; i += INSERT_CHUNK) {
		const chunk = entries.slice(i, i + INSERT_CHUNK);
		const placeholders = chunk.map(() => '(?, ?, ?)').join(',');
		const args: (string | number)[] = [];
		for (const e of chunk) args.push(source, e.kind, e.value);
		stmts.push({
			sql: `INSERT INTO threat_entries (source, kind, value) VALUES ${placeholders} ON CONFLICT DO NOTHING`,
			args,
		});
	}
	stmts.push({
		sql: `INSERT INTO threat_meta (source, content_hash, entry_count, refreshed_at)
		      VALUES (?, ?, ?, ?)
		      ON CONFLICT (source) DO UPDATE SET
		        content_hash = excluded.content_hash,
		        entry_count  = excluded.entry_count,
		        refreshed_at = excluded.refreshed_at`,
		args: [source, contentHash, entries.length, new Date().toISOString()],
	});
	await db.batch(stmts);
	populated = true;
}

export type ThreatRefreshResult = Record<string, number | 'unchanged' | 'error'>;

/**
 * The addresses in one OFAC file. The format is decided per line: an EVM address, in any letter
 * case, is stored lowercased; anything else is case-sensitive and kept exactly as published, with
 * a loose sanity filter. Blank lines and comments are skipped.
 */
export function ofacEntries(text: string): Array<{ kind: string; value: string }> {
	const entries: Array<{ kind: string; value: string }> = [];
	for (const line of text.split('\n')) {
		const raw = line.trim();
		if (!raw || raw.startsWith('#')) continue;
		if (EVM_ADDRESS_ANY_PREFIX.test(raw)) entries.push({ kind: 'sanctioned', value: raw.toLowerCase() });
		else if (!/\s/.test(raw) && raw.length >= 16 && raw.length <= 128) entries.push({ kind: 'sanctioned', value: raw });
	}
	return entries;
}

/**
 * The currency files the mirror publishes that OFAC_CODES does not load; empty when none are
 * missing. OFAC can start using a new currency name at any time, and its addresses would
 * otherwise be missing here with nothing to show for it. Throws when the listing cannot be read
 * or holds no list files, so "could not look" is never read as "nothing missing".
 */
export async function unloadedOfacFiles(): Promise<string[]> {
	const files = JSON.parse(await fetchText(OFAC_LISTING_URL)) as Array<{ name?: unknown }>;
	const published = files.map((f) => String(f?.name ?? '')).filter((n) => /^sanctioned_addresses_.+\.txt$/.test(n));
	if (published.length === 0) throw new Error('the listing holds no list files');
	const loaded = new Set(OFAC_CODES.map(ofacFile));
	return published.filter((n) => !loaded.has(n));
}

/**
 * Fetch each source and reload it ONLY if its content changed since last time
 * (hash-gated), so the expensive 500K-row reload happens at the list's real
 * change cadence, not on every cron tick. Never throws — per-source failures are
 * isolated and reported.
 */
export async function refreshThreatLists(opts?: { force?: boolean }): Promise<ThreatRefreshResult> {
	await ensureTables();
	const out: ThreatRefreshResult = {};

	// MetaMask — { blacklist: string[], whitelist: string[] }
	try {
		const text = await fetchText(METAMASK_URL);
		const hash = sha256(text);
		const meta = await getMeta('metamask');
		if (!opts?.force && meta?.content_hash === hash) {
			out.metamask = 'unchanged';
		} else {
			const cfg = JSON.parse(text);
			const entries: Array<{ kind: string; value: string }> = [];
			for (const d of (cfg.blacklist ?? []) as string[]) entries.push({ kind: 'blacklist', value: String(d).toLowerCase() });
			for (const d of (cfg.whitelist ?? []) as string[]) entries.push({ kind: 'whitelist', value: String(d).toLowerCase() });
			await replaceSource('metamask', entries, hash);
			out.metamask = entries.length;
		}
	} catch (e) {
		console.error('[threatLists] metamask refresh failed:', e instanceof Error ? e.message : e);
		out.metamask = 'error';
	}

	// ScamSniffer — string[] of domains
	try {
		const text = await fetchText(SCAMSNIFFER_URL);
		const hash = sha256(text);
		const meta = await getMeta('scamsniffer');
		if (!opts?.force && meta?.content_hash === hash) {
			out.scamsniffer = 'unchanged';
		} else {
			const arr = JSON.parse(text) as string[];
			const entries = arr.map((d) => ({ kind: 'blacklist', value: String(d).toLowerCase() }));
			await replaceSource('scamsniffer', entries, hash);
			out.scamsniffer = entries.length;
		}
	} catch (e) {
		console.error('[threatLists] scamsniffer refresh failed:', e instanceof Error ? e.message : e);
		out.scamsniffer = 'error';
	}

	// OFAC — one independent source per file (kind='sanctioned'). A per-file fetch failure is
	// isolated: it keeps that file's prior rows (never shrinks the list on a transient blip) and
	// never touches the others. Redundant, always-on backstop for the GoPlus `sanctioned` flag.
	for (const code of OFAC_CODES) {
		const key = ofacSource(code);
		try {
			const text = await fetchText(`${OFAC_BASE}/${ofacFile(code)}`);
			const hash = sha256(text);
			const meta = await getMeta(key);
			if (!opts?.force && meta?.content_hash === hash) {
				out[key] = 'unchanged';
			} else {
				const entries = ofacEntries(text);
				await replaceSource(key, entries, hash);
				out[key] = entries.length;
			}
		} catch (e) {
			console.error(`[threatLists] ${key} refresh failed:`, e instanceof Error ? e.message : e);
			out[key] = 'error';
		}
	}

	return out;
}

// Self-heal: fire-and-forget staleness check, debounced so it runs at most once
// per window regardless of request volume. Keeps the mirror fresh WITHOUT
// depending on an external cron being scheduled — but the cron endpoint can
// still drive it. Persisted meta means a normal redeploy (mirror already fresh)
// does NOT re-download; only a genuinely stale/empty mirror triggers a fetch.
// Nothing calls this today (December 2026): the refresh-threat-lists cron is the only driver, and
// it loads a newly added OFAC file on its next run.
const STALE_CHECK_DEBOUNCE_MS = 30 * 60 * 1000;
let staleCheckInFlight = false;
let lastStaleCheckAt = 0;
export function refreshThreatListsIfStale(): void {
	const now = Date.now();
	if (staleCheckInFlight || now - lastStaleCheckAt < STALE_CHECK_DEBOUNCE_MS) return;
	staleCheckInFlight = true;
	lastStaleCheckAt = now;
	void (async () => {
		try {
			await ensureTables();
			const [mm, ss, of] = await Promise.all([getMeta('metamask'), getMeta('scamsniffer'), getMeta(ofacSource('ETH'))]);
			// A file added to OFAC_CODES has no row until it first loads, however fresh the others are.
			const ofac = await Promise.all(OFAC_CODES.map((code) => getMeta(ofacSource(code))));
			const ofacMissing = ofac.some((m) => m === null);
			const isStale = (m: { refreshed_at: string | null } | null) =>
				!m?.refreshed_at || Date.now() - Date.parse(m.refreshed_at) > STALE_MS;
			if (isStale(mm) || isStale(of) || isStale(ss) || ofacMissing) {
				await refreshThreatLists();
			} else {
				populated = true;
			}
		} catch (e) {
			console.warn('[threatLists] stale check failed:', e instanceof Error ? e.message : e);
		} finally {
			staleCheckInFlight = false;
		}
	})();
}

export type DomainThreatLookup = {
	ready: boolean; // false → mirror not populated yet (checker shows "warming up")
	metamaskWhitelist: boolean;
	metamaskBlacklist: boolean;
	scamsniffer: boolean;
};

/**
 * Is this address on the locally-mirrored OFAC sanctions list? One indexed lookup.
 * A redundant, always-on backstop for the wallet-checker's `sanctioned` flag: even if GoPlus is
 * down, sanctions screening still works with zero live dependency. Covers every file the mirror publishes
 * (EVM matched lowercased, other chains matched exact).
 *
 * true = on the list, false = looked up and not on it, null = NOT CHECKED: the database could
 * not be read, or no OFAC rows have loaded yet. Never throws. A caller must treat null as a
 * limited check, never as a clean answer (walletChecker sets coverage.sanctions = 'error').
 */
export async function lookupSanctionedAddress(address: string): Promise<boolean | null> {
	try {
		await ensureTables();
		if (!sanctionsPopulated) {
			const probe = await db.execute({ sql: `SELECT 1 FROM threat_entries WHERE kind = 'sanctioned' LIMIT 1` });
			if (probe.rows.length === 0) return null;
			sanctionsPopulated = true;
		}
		// kind='sanctioned' spans every OFAC file. Match the exact value (case-sensitive
		// chains: BTC/LTC/SOL/TRX…) and the lowercased value (EVM, stored lowercased) in one lookup.
		const r = await db.execute({
			sql: `SELECT 1 FROM threat_entries WHERE kind = 'sanctioned' AND value IN (?, ?) LIMIT 1`,
			args: [address, address.toLowerCase()],
		});
		return r.rows.length > 0;
	} catch (e) {
		console.warn('[threatLists] sanctions lookup failed:', e instanceof Error ? e.message : e);
		return null;
	}
}

/** One indexed lookup: which mirrored lists flag this domain. Fail-soft. */
export async function lookupDomainThreats(domain: string): Promise<DomainThreatLookup> {
	const empty: DomainThreatLookup = { ready: false, metamaskWhitelist: false, metamaskBlacklist: false, scamsniffer: false };
	try {
		await ensureTables();
		if (populated === null) {
			const probe = await db.execute({ sql: `SELECT 1 FROM threat_entries LIMIT 1` });
			populated = probe.rows.length > 0;
		}
		if (!populated) return empty;

		const r = await db.execute({
			sql: `SELECT source, kind FROM threat_entries WHERE value = ?`,
			args: [domain.toLowerCase()],
		});
		let mmW = false, mmB = false, ss = false;
		for (const row of r.rows as unknown as Array<{ source: string; kind: string }>) {
			if (row.source === 'metamask' && row.kind === 'whitelist') mmW = true;
			else if (row.source === 'metamask' && row.kind === 'blacklist') mmB = true;
			else if (row.source === 'scamsniffer') ss = true;
		}
		return { ready: true, metamaskWhitelist: mmW, metamaskBlacklist: mmB, scamsniffer: ss };
	} catch (e) {
		console.warn('[threatLists] lookup failed:', e instanceof Error ? e.message : e);
		return empty;
	}
}
