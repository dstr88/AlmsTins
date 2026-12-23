import type { APIRoute } from 'astro';
import { requireTenantSession } from '../../lib/requireTenantSession';
import { json } from '@/lib/http';
import { loadQuarantine, quarantineAddress, type QuarantineRefusal } from '../../lib/quarantine';
import { readNote, readReason } from '../../lib/quarantineReasons';

export const prerender = false;

// Quarantine (src/lib/quarantine.ts).
//
// GET  /api/address-quarantine   the account's quarantine
// POST /api/address-quarantine   { labelId } an address book entry, or { address } from a transaction
//                                screen, with an optional reason (src/lib/quarantineReasons.ts) and
//                                note; answers with the quarantine as it now stands. Refusals carry
//                                `error`: not_found, not_an_address or own_wallet.
// Releasing an address goes through POST /api/address-labels with fromQuarantine: true.

const REFUSALS: Record<QuarantineRefusal, { status: number; message: string }> = {
	not_found: { status: 404, message: 'Not found' },
	not_an_address: { status: 400, message: 'That is not a blockchain address' },
	own_wallet: { status: 409, message: 'That is one of your own wallets' },
};

export const GET: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return new Response('Unauthorized', { status: 401 });
	return json({ quarantine: await loadQuarantine(session.tenantId) });
};

export const POST: APIRoute = async ({ request }) => {
	const session = await requireTenantSession(request);
	if (!session) return new Response('Unauthorized', { status: 401 });
	const { tenantId } = session;

	const body = await request.json().catch(() => ({}));
	const labelId = typeof body?.labelId === 'string' ? body.labelId.trim() : '';
	const typed = typeof body?.address === 'string' ? body.address.replace(/\s+/g, '') : '';
	if (!labelId && !typed) return json({ error: true, message: 'labelId or address is required' }, 400);
	// Letters and digits only, and no longer than any address (Sui, 66), before its shape is read.
	if (!labelId && !/^[A-Za-z0-9]{1,100}$/.test(typed)) return json({ error: 'not_an_address', message: REFUSALS.not_an_address.message }, 400);

	try {
		const done = await quarantineAddress(tenantId, labelId ? { labelId } : { address: typed }, {
			reason: readReason(body?.reason),
			note: readNote(body?.note),
		});
		if (!done.ok) return json({ error: done.why, message: REFUSALS[done.why].message }, REFUSALS[done.why].status);
		return json({ address: done.address, quarantine: await loadQuarantine(tenantId) });
	} catch (e) {
		console.error('[address-quarantine]', e instanceof Error ? e.message : 'failed');
		return json({ error: true, message: 'Unable to quarantine the address' }, 500);
	}
};
