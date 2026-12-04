import type { APIRoute } from 'astro';
import { db } from '../../lib/db';
import { requireTenantSession } from '../../lib/requireTenantSession';
import { canonicalAddress } from '../../lib/wallets-service';
import { normalizeLabelCategory } from '../../lib/addressLabelCategory';
import { json } from '@/lib/http';
import { saveLookalike, SOURCE_RELEASED } from '@/lib/addressPoisoning';
import { clearQuarantineMark } from '@/lib/quarantine';
import { ensureDoNotSendColumn } from '@/lib/addressLabels/server/doNotSendColumn';
import { isMarkedDoNotSend } from '@/lib/addressLabels/doNotSend';

export const prerender = false;

/**
 * Whether the do_not_send column is there (src/lib/addressLabels/server/doNotSendColumn.ts). A
 * failure to add it never breaks the address book: the routes fall back to the columns they had.
 */
async function doNotSendReady(): Promise<boolean> {
	return ensureDoNotSendColumn().then(() => true).catch((err) => {
		console.warn('[address-labels] do_not_send column not ready', err instanceof Error ? err.message.slice(0, 120) : 'unknown');
		return false;
	});
}

/** A row as the page reads it: do_not_send as a boolean, false when the column is not there. */
function withMark(row: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
	return row ? { ...row, do_not_send: isMarkedDoNotSend(row.do_not_send) } : row;
}

// GET  /api/address-labels  — list all user-created labels for this tenant
export const GET: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return new Response('Unauthorized', { status: 401 });
	const { tenantId } = session;

	const mark = (await doNotSendReady()) ? ', do_not_send' : '';
	const result = await db.execute({
		sql: `SELECT id, address, label, source, category, chain, notes, phone_number, created_at${mark}
		      FROM address_labels
		      WHERE tenant_id = ?
		      ORDER BY created_at DESC`,
		args: [tenantId],
	});

	return json((result.rows as Record<string, unknown>[]).map(withMark));
};

// POST /api/address-labels  — create a user label (private to this account)
export const POST: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return new Response('Unauthorized', { status: 401 });
	const { tenantId } = session;

	const body = await request.json();
	// EVM and bech32 lowercased; base58 (Bitcoin 1…/3…, Solana) kept exact, since lowercasing it
	// makes a different address that no wallet or transaction will ever match.
	const address  = typeof body.address  === 'string' ? canonicalAddress(body.address.replace(/\s+/g, '')) : '';
	const label    = typeof body.label    === 'string' ? body.label.trim() : '';
	const category    = normalizeLabelCategory(body.category);
	const chain       = typeof body.chain       === 'string' ? body.chain.trim()       : null;
	const notes       = typeof body.notes       === 'string' ? body.notes.trim()       : null;
	const phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : null;
	// "Do not send": set only when the caller says so; a save that leaves it out keeps the mark.
	const doNotSend   = typeof body.doNotSend === 'boolean' ? body.doNotSend : undefined;

	if (!address) return json({ error: true, message: 'Address is required' }, 400);
	if (!label)   return json({ error: true, message: 'Label is required' }, 400);

	const id = crypto.randomUUID();

	// Normalise phone to null so COALESCE(phone_number, '') comparison is consistent
	const phone = phoneNumber || null;

	// Released from quarantine (phase 4): the user already answered "Are you sure?" with the
	// differences in front of them, so the look-alike question is not asked again. The entry is
	// saved with its own source, so it stays on record that they overrode the warning.
	const fromQuarantine = body.fromQuarantine === true;
	const source = fromQuarantine ? SOURCE_RELEASED : 'user';

	try {
		// A new address that looks like one the user saved (same first 4 and last 4 characters,
		// src/lib/addressPoisoning.ts) is not saved until the user confirms it: 409 with the entry it
		// looks like, then the form asks "Did you mean …?" and resends with confirmLookalike: true.
		if (body.confirmLookalike !== true && !fromQuarantine) {
			const bookRes = await db.execute({
				sql: 'SELECT address, label, source FROM address_labels WHERE tenant_id = ?',
				args: [tenantId],
			});
			const book = (bookRes.rows as Record<string, unknown>[]).map((r) => ({
				address: String(r.address ?? ''),
				label: String(r.label ?? ''),
				source: r.source == null ? null : String(r.source),
			}));
			const imitates = saveLookalike(address, book);
			if (imitates) {
				return json(
					{
						error: true,
						lookalike: { address: imitates.address, label: imitates.label },
						message: 'This address looks like one in your address book.',
					},
					409,
				);
			}
		}

		// Unique key is (tenant_id, address, COALESCE(phone_number, ''))
		// — same address + same phone = update; same address + different phone = new row.
		// Matched case-insensitively so a label saved lowercased before base58 kept its case is
		// updated (and its address corrected) rather than duplicated.
		const existing = await db.execute({
			sql: `SELECT id FROM address_labels
			      WHERE tenant_id = ? AND lower(address) = lower(?) AND COALESCE(phone_number, '') = ?
			      ORDER BY CASE WHEN address = ? THEN 0 ELSE 1 END
			      LIMIT 1`,
			args: [tenantId, address, phone ?? '', address],
		});

		const markReady = await doNotSendReady();
		const setMark = markReady && doNotSend !== undefined;
		if (existing.rows.length > 0) {
			await db.execute({
				sql: `UPDATE address_labels
				      SET address = ?, label = ?, source = ?, category = ?, chain = ?, notes = ?, phone_number = ?,${setMark ? ' do_not_send = ?,' : ''}
				          updated_at = to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
				      WHERE id = ? AND tenant_id = ?`,
				args: [address, label, source, category, chain, notes, phone, ...(setMark ? [doNotSend ? 1 : 0] : []), String(existing.rows[0].id), tenantId],
			});
		} else {
			await db.execute({
				sql: `INSERT INTO address_labels (id, tenant_id, address, label, source, category, chain, notes, phone_number${setMark ? ', do_not_send' : ''})
				      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?${setMark ? ', ?' : ''})`,
				args: [id, tenantId, address, label, source, category, chain, notes, phone, ...(setMark ? [doNotSend ? 1 : 0] : [])],
			});
		}

		// A label stays in this account. It used to count as a cross-account vote that
		// promoted matching labels to every user; that built an address-to-name list out of
		// private labels, so it was removed (privacy policy v1.2, 2026-10-10).
		// src/scripts/removeSharedLabelVotes.mjs deletes the old votes and shared labels.

		if (fromQuarantine) await clearQuarantineMark(tenantId, address);

		const row = await db.execute({
			sql: `SELECT id, address, label, source, category, chain, notes, phone_number, created_at${markReady ? ', do_not_send' : ''} FROM address_labels
			      WHERE tenant_id = ? AND address = ? AND COALESCE(phone_number, '') = ? LIMIT 1`,
			args: [tenantId, address, phone ?? ''],
		});

		return json(withMark(row.rows[0] as Record<string, unknown> | undefined), 201);
	} catch (e) {
		console.error('Failed to save address label', e);
		return json({ error: true, message: 'Unable to save label' }, 500);
	}
};

// PATCH /api/address-labels  { id, doNotSend } — put the "Do not send" mark on a saved address, or take it off.
export const PATCH: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return new Response('Unauthorized', { status: 401 });
	const { tenantId } = session;

	const body = await request.json().catch(() => ({}));
	const id = typeof body?.id === 'string' ? body.id : '';
	if (!id) return json({ error: true, message: 'id is required' }, 400);
	if (typeof body?.doNotSend !== 'boolean') return json({ error: true, message: 'doNotSend must be true or false' }, 400);
	if (!(await doNotSendReady())) return json({ error: true, message: 'Unable to save the mark right now. Try again in a minute.' }, 503);

	const updated = await db.execute({
		sql: `UPDATE address_labels
		      SET do_not_send = ?, updated_at = to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
		      WHERE id = ? AND tenant_id = ?
		      RETURNING id, address, label, source, category, chain, notes, phone_number, created_at, do_not_send`,
		args: [body.doNotSend ? 1 : 0, id, tenantId],
	});
	const row = updated.rows[0] as Record<string, unknown> | undefined;
	if (!row) return json({ error: true, message: 'Label not found' }, 404);
	return json(withMark(row));
};

// DELETE /api/address-labels?id=…
export const DELETE: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return new Response('Unauthorized', { status: 401 });
	const { tenantId } = session;

	const id = new URL(request.url).searchParams.get('id');
	if (!id) return json({ error: true, message: 'id is required' }, 400);

	await db.execute({
		sql: `DELETE FROM address_labels WHERE id = ? AND tenant_id = ?`,
		args: [id, tenantId],
	});

	return new Response(null, { status: 204 });
};
