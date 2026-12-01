/**
 * How the milestone desk says where a signed record's Bitcoin timestamp stands, in the trail
 * lines (" · …" after a date). A record carries `anchored` (a receipt is stored) and
 * `anchoredAt` (the block time, once the anchor cron has recorded the confirmation). Pure.
 */
import { anchorDay, anchorStateOf, type AnchorFields } from '@/lib/receivables/anchorView';

/** Pending: stamped, waiting for a block. */
export const CAIRN_STAMP_PENDING = ' · stamped to Bitcoin, pending a block';
/** Confirmed: {day} is the block date, YYYY-MM-DD. */
export const CAIRN_STAMP_CONFIRMED = ' · Bitcoin block date {day}';

/** The trail suffix for a record's timestamp, or '' when it has none yet. */
export function cairnStampNote(rec: AnchorFields): string {
	const state = anchorStateOf(rec);
	if (state === 'confirmed') return CAIRN_STAMP_CONFIRMED.replace('{day}', anchorDay(rec));
	if (state === 'pending') return CAIRN_STAMP_PENDING;
	return '';
}
