// Read-only count: how many addresses Almstins already stores are among the sanctioned addresses
// it did not load before December 16, 2026? NOT run by db:migrate, changes nothing, has no --apply.
//
//   node --env-file=.env src/scripts/countNewlyListedSanctions.mjs
//
// Why: only 8 of the OFAC mirror's 18 files were loaded (src/lib/threatLists.ts), so an address
// listed only in one of the other ten came back with no sanctions match. This says whether any of
// them were registered or checked in that time.
//
// It downloads the 18 public files from GitHub (nothing about Almstins or its users is sent), works
// out which addresses were in none of the original 8, and counts the stored rows that hold one:
//   - Verify: registered destinations, and the addresses of verified entities
//   - Agentics: destinations, agent wallets, checks, and transfers
// Counts only: never an address, a label, a tenant or an account id.
//
// The public checkers' log is left out by default. It holds salted one-way hashes, so counting it
// means hashing each listed address and comparing. --include-public-checks does that, and needs the
// LOG_SALT the server uses.
//
// It reads the files itself, so it gives the same answer before and after the deploy. Runs inside a
// READ ONLY transaction that is rolled back.
import crypto from 'node:crypto';
import pg from 'pg';
import { EVM_ADDRESS_ANY_PREFIX } from '../lib/addressFormats.ts';

if (process.argv.includes('--apply')) {
	console.error('This script is read-only; there is nothing to apply.');
	process.exit(2);
}
const url = process.env.DATABASE_URL;
if (!url) {
	console.error('Missing DATABASE_URL');
	process.exit(1);
}
const includePublic = process.argv.includes('--include-public-checks');
const salt = process.env.LOG_SALT;
if (includePublic && !salt) {
	console.error('--include-public-checks needs LOG_SALT, the same value the server uses.');
	process.exit(1);
}

const BASE = 'https://raw.githubusercontent.com/0xB10C/ofac-sanctioned-digital-currency-addresses/lists';
const LOADED_BEFORE = ['ARB', 'BSC', 'ETC', 'ETH', 'LTC', 'SOL', 'TRX', 'XBT'];
const ADDED = ['BCH', 'BSV', 'BTG', 'DASH', 'USDC', 'USDT', 'XMR', 'XRP', 'XVG', 'ZEC'];

/** EVM addresses in lower case, everything else as published: how the app compares them. */
const norm = (a) => (EVM_ADDRESS_ANY_PREFIX.test(a) ? a.toLowerCase() : a);

async function published(code) {
	const res = await fetch(`${BASE}/sanctioned_addresses_${code}.txt`, { signal: AbortSignal.timeout(45_000) });
	if (!res.ok) throw new Error(`could not download the ${code} file (HTTP ${res.status})`);
	return (await res.text()).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}

// A file that cannot be read stops the script: a partial list would give a count that is too low.
const before = new Set((await Promise.all(LOADED_BEFORE.map(published))).flat().map(norm));
const asPublished = (await Promise.all(ADDED.map(published))).flat().filter((a) => !before.has(norm(a)));
const added = [...new Set(asPublished.map(norm))];
console.log(`${added.length} listed addresses were not loaded before.\n`);

const TARGETS = [
	['Verify: registered destinations', 'verify_destinations', 'value', "kind = 'address'"],
	['Verify: addresses of verified entities', 'verified_address_mirror', 'address', 'true'],
	['Agentics: registered destinations', 'agent_destinations', 'address', 'true'],
	['Agentics: agent wallets', 'agent_wallets', 'address', 'true'],
	['Agentics: checks', 'agent_events', 'address', "kind = 'checked'"],
	['Agentics: transfers', 'agent_events', 'address', "kind = 'transaction'"],
];

const isLocal = /@(localhost|127\.0\.0\.1|\[::1\])/.test(url);
const c = new pg.Client({ connectionString: url, ssl: isLocal ? false : { rejectUnauthorized: false } });
await c.connect();

let failed = false;
try {
	await c.query('BEGIN READ ONLY');
	const exists = async (table) => (await c.query('SELECT to_regclass($1) IS NOT NULL AS ok', [table])).rows[0].ok;

	let total = 0;
	for (const [label, table, column, where] of TARGETS) {
		if (!(await exists(table))) {
			console.log(`${label}: the table does not exist here, not counted`);
			continue;
		}
		const r = await c.query(
			`SELECT count(*)::int AS rows,
			        (count(*) FILTER (WHERE ${column} = ANY($1) OR lower(${column}) = ANY($2)))::int AS hits
			   FROM ${table} WHERE ${where}`,
			[added, added.filter((a) => a.startsWith('0x'))],
		);
		total += r.rows[0].hits;
		console.log(`${label}: ${r.rows[0].hits} of ${r.rows[0].rows} rows`);
	}

	if (!includePublic) {
		console.log('Public checkers: not counted (see --include-public-checks)');
	} else if (!(await exists('check_log'))) {
		console.log('Public checkers: the table does not exist here, not counted');
	} else {
		// The log hashes the address as it was typed, so both the published and the lower case form are tried.
		const hashes = [...new Set([...asPublished, ...added])].map((a) => crypto.createHmac('sha256', salt).update(a).digest('hex'));
		const r = await c.query(
			`SELECT count(*)::int AS rows, (count(*) FILTER (WHERE subject_hash = ANY($1)))::int AS hits
			   FROM check_log WHERE kind = 'wallet'`,
			[hashes],
		);
		total += r.rows[0].hits;
		console.log(`Public checkers: ${r.rows[0].hits} of ${r.rows[0].rows} rows`);
	}

	console.log(`\nRESULT: ${total} stored row(s) hold an address that was listed but not loaded.`);
	console.log('A table that shows 0 rows in all may be one this database user cannot read; use the owner connection.');
} catch (e) {
	failed = true;
	console.error('FAILED:', e.message);
} finally {
	await c.query('ROLLBACK').catch(() => {});
	await c.end();
}
process.exit(failed ? 1 : 0);
