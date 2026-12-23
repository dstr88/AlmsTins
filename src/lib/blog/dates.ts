/** Blog dates are stored as YYYY-MM-DD and shown as "November 6, 2026" (American English). */

const MONTHS = [
	'January', 'February', 'March', 'April', 'May', 'June',
	'July', 'August', 'September', 'October', 'November', 'December',
];

export function blogDateLabel(iso: string): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
	if (!m) throw new Error(`blog date: bad date "${iso}"`);
	const month = MONTHS[Number(m[2]) - 1];
	if (!month) throw new Error(`blog date: bad month in "${iso}"`);
	return `${month} ${Number(m[3])}, ${m[1]}`;
}

/** RFC 822 date for RSS, at midnight UTC. */
export function rssDate(iso: string): string {
	return new Date(`${iso}T00:00:00Z`).toUTCString();
}
