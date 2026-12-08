/**
 * A stand-in for the European Central Bank's rate history file (eurofxref-hist.xml), in the
 * file's own shape: newest day first, one <Cube time> per business day, weekends left out.
 * Every rate here is invented.
 */

type Rates = Record<string, number>;

export const DEFAULT_RATES: Rates = {
	USD: 1.1, JPY: 150, CZK: 25, DKK: 7.45, GBP: 0.85, SEK: 11, CHF: 0.95, NOK: 11.5, AUD: 1.6, CAD: 1.45,
};

const DAY_MS = 86_400_000;

/**
 * `businessDays` days starting at `from` (YYYY-MM-DD), each with DEFAULT_RATES unless `overrides`
 * names the day. A day in `closed` is left out, as a bank holiday is.
 */
export function ecbHistoryXml(opts: { from?: string; businessDays?: number; overrides?: Record<string, Rates>; closed?: string[] } = {}): string {
	const { from = '2020-01-01', businessDays = 1100, overrides = {}, closed = [] } = opts;
	const days: string[] = [];
	let t = Date.parse(`${from}T00:00:00Z`);
	let count = 0;
	while (count < businessDays) {
		const d = new Date(t);
		const day = d.toISOString().slice(0, 10);
		const weekday = d.getUTCDay();
		if (weekday !== 0 && weekday !== 6) {
			count++;
			if (!closed.includes(day)) {
				const rates = { ...DEFAULT_RATES, ...(overrides[day] ?? {}) };
				const cubes = Object.entries(rates).map(([c, r]) => `<Cube currency="${c}" rate="${r}"/>`).join('');
				days.push(`<Cube time="${day}">${cubes}</Cube>`);
			}
		}
		t += DAY_MS;
	}
	return '<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" '
		+ 'xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref"><gesmes:subject>Reference rates</gesmes:subject>'
		+ `<Cube>${days.reverse().join('')}</Cube></gesmes:Envelope>`;
}
