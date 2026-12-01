import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CalendarUnavailableError, OTS_HEADER_MAGIC } from '../../src/lib/otsStamp';
import { parseTimestamp, pendingNodes, serializeTimestamp } from '../../src/lib/otsTree';
import { bitcoinAttestations } from '../../src/lib/otsBitcoin';
import { OpenTimestampsAnchor } from '../../src/lib/rwaProof/anchorOpenTimestamps';

/**
 * The receivables anchor on Almstins' own OpenTimestamps code. Calendars and the block explorer are
 * fakes; the fixture is a real pending proof from the live calendar.
 */
const FIXTURE = readFileSync(path.resolve(__dirname, '../fixtures/ots/sample-pending.ots'));
const HEAD = OTS_HEADER_MAGIC.length + 2 + 32;
const BITCOIN_TAG = Buffer.from('0588960d73d71901', 'hex');
const HEIGHT_1000 = Buffer.from([0xe8, 0x07]);
const BLOCK_TIME = 1_700_000_000;

const DIGEST = 'ab'.repeat(32);
const NONCE = Buffer.alloc(16, 9);
const TIP = createHash('sha256').update(Buffer.concat([Buffer.from(DIGEST, 'hex'), NONCE])).digest();
const CAL_A = 'https://a.pool.opentimestamps.org';
const CAL_B = 'https://b.pool.opentimestamps.org';

const pendingAnswer = (msg: Buffer, uri: string): Buffer =>
	serializeTimestamp({ msg, attestations: [{ kind: 'pending', uri }], ops: [] });
const readyAnswer = (msg: Buffer): Buffer =>
	serializeTimestamp({ msg, attestations: [{ kind: 'other', tag: BITCOIN_TAG, payload: HEIGHT_1000 }], ops: [] });

interface World {
	/** Calendar POST /digest answers, by calendar. */
	stamp?: Record<string, { status: number; body?: Buffer }>;
	/** Calendar GET /timestamp/<msg> answers. */
	upgrade?: (url: string) => { status: number; body?: Buffer };
	/** The Merkle root the explorer reports for block 1000. */
	merkleRoot?: string;
}

function fake(world: World) {
	const seen: { url: string; body?: Buffer }[] = [];
	const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input);
		seen.push({ url, body: init?.body ? Buffer.from(init.body as Uint8Array) : undefined });
		if (url.endsWith('/digest')) {
			const cal = url.slice(0, -'/digest'.length);
			const out = world.stamp?.[cal] ?? { status: 503 };
			return new Response(new Uint8Array(out.body ?? Buffer.alloc(0)), { status: out.status });
		}
		if (url.includes('/timestamp/')) {
			const out = world.upgrade?.(url) ?? { status: 404 };
			return new Response(new Uint8Array(out.body ?? Buffer.alloc(0)), { status: out.status });
		}
		if (url.includes('/block-height/')) return new Response('0'.repeat(64));
		if (url.includes('/block/')) return new Response(JSON.stringify({ merkle_root: world.merkleRoot ?? '00'.repeat(32), timestamp: BLOCK_TIME }));
		return new Response('', { status: 404 });
	}) as typeof fetch;
	return { fetchImpl, seen };
}

const anchorWith = (world: World) => {
	const f = fake(world);
	return { anchor: new OpenTimestampsAnchor({ fetchImpl: f.fetchImpl, calendars: [CAL_A, CAL_B], nonce: () => NONCE }), seen: f.seen };
};

const bothAnswer: World = {
	stamp: {
		[CAL_A]: { status: 200, body: pendingAnswer(TIP, 'https://alice.btc.calendar.opentimestamps.org') },
		[CAL_B]: { status: 200, body: pendingAnswer(TIP, 'https://bob.btc.calendar.opentimestamps.org') },
	},
};

describe('stamping', () => {
	it('sends only the salted hash to every calendar and keeps each answer', async () => {
		const { anchor, seen } = anchorWith(bothAnswer);
		const receipt = await anchor.stamp(DIGEST);
		expect(receipt).toMatchObject({ type: 'opentimestamps', digest: DIGEST, anchoredAt: null });

		const posts = seen.filter((s) => s.url.endsWith('/digest'));
		expect(posts.map((p) => p.url).sort()).toEqual([`${CAL_A}/digest`, `${CAL_B}/digest`]);
		for (const p of posts) {
			expect(p.body?.equals(TIP)).toBe(true);
			expect(p.body?.equals(Buffer.from(DIGEST, 'hex'))).toBe(false);
		}

		const ots = Buffer.from(receipt.receipt, 'base64');
		expect(ots.subarray(0, OTS_HEADER_MAGIC.length).equals(OTS_HEADER_MAGIC)).toBe(true);
		expect(ots.subarray(OTS_HEADER_MAGIC.length + 2, HEAD).toString('hex')).toBe(DIGEST);
		const uris = pendingNodes(parseTimestamp(ots.subarray(HEAD), Buffer.from(DIGEST, 'hex')))
			.flatMap((n) => n.attestations.flatMap((a) => (a.kind === 'pending' ? [a.uri] : [])))
			.sort();
		expect(uris).toEqual(['https://alice.btc.calendar.opentimestamps.org', 'https://bob.btc.calendar.opentimestamps.org']);
	});

	it('still stamps when one calendar is down', async () => {
		const { anchor } = anchorWith({ stamp: { [CAL_A]: { status: 503 }, [CAL_B]: bothAnswer.stamp![CAL_B] } });
		const receipt = await anchor.stamp(DIGEST);
		expect((await anchor.verify(DIGEST, receipt)).ok).toBe(true);
	});

	it('fails when no calendar answers, so the caller can retry', async () => {
		const { anchor } = anchorWith({ stamp: { [CAL_A]: { status: 503 }, [CAL_B]: { status: 200, body: Buffer.from([0x99]) } } });
		await expect(anchor.stamp(DIGEST)).rejects.toBeInstanceOf(CalendarUnavailableError);
	});

	it('refuses a digest that is not 64 hex characters', async () => {
		const { anchor } = anchorWith(bothAnswer);
		await expect(anchor.stamp('abc')).rejects.toThrow();
	});
});

describe('upgrading and verifying', () => {
	const confirmed: World = {
		...bothAnswer,
		upgrade: (url) => (url.includes('alice') && url.endsWith(TIP.toString('hex')) ? { status: 200, body: readyAnswer(TIP) } : { status: 404 }),
		merkleRoot: Buffer.from(TIP).reverse().toString('hex'),
	};

	it('leaves a pending receipt pending while the calendars have nothing yet', async () => {
		const { anchor } = anchorWith(bothAnswer);
		const receipt = await anchor.stamp(DIGEST);
		const after = await anchor.upgrade(receipt);
		expect(after).toEqual(receipt);
		expect(await anchor.verify(DIGEST, after)).toEqual({ ok: true, anchoredAt: null });
	});

	it('takes the Bitcoin block time once a calendar has confirmed it', async () => {
		const { anchor } = anchorWith(confirmed);
		const receipt = await anchor.stamp(DIGEST);
		const after = await anchor.upgrade(receipt);
		const at = new Date(BLOCK_TIME * 1000).toISOString();
		expect(after.anchoredAt).toBe(at);
		expect(bitcoinAttestations(Buffer.from(after.receipt, 'base64')).map((a) => a.height)).toEqual([1000]);
		expect(await anchor.verify(DIGEST, after)).toEqual({ ok: true, anchoredAt: at });
	});

	it('gives no time when the block does not match the proof', async () => {
		const { anchor } = anchorWith({ ...confirmed, merkleRoot: '11'.repeat(32) });
		const after = await anchor.upgrade(await anchor.stamp(DIGEST));
		expect(after.anchoredAt).toBeNull();
	});

	it('refuses a receipt for another digest, or one that is not a proof', async () => {
		const { anchor } = anchorWith(bothAnswer);
		const receipt = await anchor.stamp(DIGEST);
		expect(await anchor.verify('cd'.repeat(32), receipt)).toEqual({ ok: false, anchoredAt: null });
		expect(await anchor.verify(DIGEST, { ...receipt, digest: 'cd'.repeat(32) })).toEqual({ ok: false, anchoredAt: null });
		expect(await anchor.verify(DIGEST, { ...receipt, receipt: 'cGVuZGluZw==' })).toEqual({ ok: false, anchoredAt: null });
		await expect(anchor.upgrade({ ...receipt, receipt: 'cGVuZGluZw==' })).rejects.toThrow();
	});

	it('reads a real pending proof from the live calendar', async () => {
		const digest = FIXTURE.subarray(OTS_HEADER_MAGIC.length + 2, HEAD).toString('hex');
		const { anchor } = anchorWith({});
		const receipt = { type: 'opentimestamps', digest, receipt: FIXTURE.toString('base64'), anchoredAt: null };
		expect(await anchor.verify(digest, receipt)).toEqual({ ok: true, anchoredAt: null });
		expect(await anchor.upgrade(receipt)).toEqual(receipt);
	});

	it('leaves other anchor types alone', async () => {
		const { anchor } = anchorWith({});
		const other = { type: 'local-merkle', digest: DIGEST, receipt: 'eA==', anchoredAt: null };
		expect(await anchor.upgrade(other)).toBe(other);
		expect((await anchor.verify(DIGEST, other)).ok).toBe(false);
	});
});
